"""SingleStore -> StarRocks bulk copy over the only path this host has to both clusters: the MySQL protocol.

Why this shape (measured 2026-11-26):
  * StarRocks compute nodes (10.165.13.120-123) cannot reach SingleStore (MySQL external table: "Can't connect ...
    (115)"), and their Stream Load port 8040 is closed to this host, so the cluster cannot pull the data itself.
  * Multi-row ``INSERT ... VALUES`` makes the FE parse every literal: ~940 rows/s per connection.
  * Here one batch travels as ONE string literal and the compute nodes split it (``unnest(split(...))``); mysql.exe
    reads SingleStore raw, Python only moves bytes. The SingleStore account runs in resource pool npmran (20 % CPU,
    20 % memory, 7200 s query timeout), so the SingleStore side does as little as possible: IFNULL + CONCAT only.

Encoding: field sep 0x01, row end 0x02, NULL 0x03. mysql.exe on Windows writes stdout in text mode, which inserts a
CR before every LF; removing one CR before each LF restores the exact bytes (the mapping is one-to-one), so values
keep their CR / LF. A value that contains 0x01 / 0x02 itself would break a row: StarRocks keeps only rows with the
right number of fields and the batch then fails its row count check (loud, never silent). BLOB columns -> NULL.

Work is split in chunks (MOD of a numeric column); each chunk lands in its own scratch table and is appended to the
target only when complete, so a chunk that SingleStore interrupts is simply re-run (no duplicate, no gap).

INCIDENT 27/11/2026 - read before raising any limit here: the data travels INSIDE the SQL text, and every FE parses
it and writes the WHOLE statement to fe.audit.log. The overnight bootstrap (24 MB statements, up to 8 streams per
table x 3 tables, ~1 B rows) made ~39 GB of audit per day, filled the follower FE disks, FE 10.165.13.124 died and
every DDL / INSERT of the cluster hung for hours (SELECT still worked). Hence, for every statement this module sends:
  * at most MAX_STMT_MB of data per statement and MAX_PARALLEL streams;
  * a SQL-text budget per run (set_sql_budget, DG_SETTING SOURCE_SYNC_SQL_MAX_MB): over it -> BudgetExceeded;
  * FE health (SHOW FRONTENDS every FE_CHECK_SEC): any FE not alive or journal lag > FE_MAX_JOURNAL_LAG -> FeUnhealthy,
    the whole copy stops and nothing is retried.
Bulk volumes (full loads) do NOT belong on this path: they need Stream Load (this host -> CN:8040 is closed) or a
feed the cluster pulls itself (Iceberg).
"""
from __future__ import annotations

import logging
import math
import os
import queue
import re
import subprocess
import threading
import time
from typing import Callable, List, Optional, Sequence, Tuple

LOG = logging.getLogger("dg.ss_loader")
MYSQL_EXE = os.environ.get("DG_MYSQL_EXE") or r"C:\Program Files\MySQL\MySQL Workbench 8.0 CE\mysql.exe"
RS = b"\x02"
BIN_TYPES = ("blob", "mediumblob", "longblob", "tinyblob", "binary", "varbinary", "bit", "geography", "geographypoint")
TEXT_TYPES = ("varchar", "char", "text", "mediumtext", "longtext", "tinytext", "json", "enum", "set")
_ROW_END = re.compile(rb"\x02\n")
CHUNK_ROWS = 400_000          # rows per SingleStore query (keeps each query short under the pool limits)
MAX_PARALLEL = 2              # concurrent streams per table (was 8 until the 27/11/2026 FE incident)
MAX_STMT_MB = 2               # data per INSERT statement (was 24): the FE parses and audits the whole text
DEFAULT_SQL_BUDGET_MB = 512   # SQL text one run may send (DG_SETTING SOURCE_SYNC_SQL_MAX_MB overrides)
FE_CHECK_SEC = 30
FE_MAX_JOURNAL_LAG = 5000     # replayed journal ids, leader vs slowest follower
RETRIES = 2


class LoadError(RuntimeError):
    pass


class FeUnhealthy(LoadError):
    """A StarRocks FE is down or far behind: stop writing at once (never retried)."""


class BudgetExceeded(LoadError):
    """The run sent its SQL-text budget: stop (never retried)."""


_GUARD = {"limit": DEFAULT_SQL_BUDGET_MB << 20, "used": 0, "fe_at": 0.0, "fe_ok": True, "fe_msg": ""}
_GLOCK = threading.Lock()


def set_sql_budget(limit_mb: Optional[int]) -> None:
    """Start of a run: reset the SQL-text counter (limit in MB; 0 / None = the default) and force a fresh FE check."""
    mb = int(limit_mb) if limit_mb and int(limit_mb) > 0 else DEFAULT_SQL_BUDGET_MB
    with _GLOCK:
        _GUARD.update(limit=mb << 20, used=0, fe_at=0.0, fe_ok=True, fe_msg="", budget_hit=False)


def sql_mb_used() -> float:
    return round(_GUARD["used"] / 1048576, 1)


def halted() -> Optional[str]:
    """Why this run must not start more copies (FE unhealthy / budget used up), else None."""
    with _GLOCK:
        if not _GUARD["fe_ok"]:
            return "dừng ghi vào StarRocks: " + _GUARD["fe_msg"]
        if _GUARD.get("budget_hit") or (_GUARD["limit"] and _GUARD["used"] >= _GUARD["limit"]):
            return f"đã dùng hết hạn mức {_GUARD['limit'] / 1048576:.1f} MB câu lệnh SQL của lượt này"
    return None


def fe_health(cur) -> Tuple[bool, str]:
    """(ok, problem) from SHOW FRONTENDS: every FE alive and the journal replay lag small."""
    try:
        cur.execute("SHOW FRONTENDS")
        names = [d[0] for d in cur.description]
        rows = [dict(zip(names, r)) for r in cur.fetchall()]
    except Exception as e:  # noqa: BLE001  (cannot even ask -> treat as unhealthy)
        return False, f"không đọc được SHOW FRONTENDS: {str(e)[:200]}"
    bad, ids = [], []
    for d in rows:
        if str(d.get("Alive")).lower() != "true":
            bad.append(f"FE {d.get('IP')} Alive=false (heartbeat {d.get('LastHeartbeat')}) {str(d.get('ErrMsg') or '')[:80]}".strip())
        try:
            ids.append(int(d.get("ReplayedJournalId") or 0))
        except (TypeError, ValueError):
            pass
    if len(ids) > 1 and max(ids) - min(ids) > FE_MAX_JOURNAL_LAG:
        bad.append(f"FE journal lệch {max(ids) - min(ids):,}")
    return (not bad), "; ".join(bad)


def check_fe(cur, force: bool = False) -> None:
    """Raise FeUnhealthy when an FE is down (result cached FE_CHECK_SEC; one thread asks, the others use it)."""
    now = time.time()
    with _GLOCK:
        ask = force or now - _GUARD["fe_at"] > FE_CHECK_SEC
        if ask:
            _GUARD["fe_at"] = now
    if ask:
        ok, msg = fe_health(cur)
        with _GLOCK:
            # once unhealthy, the run stays stopped (set_sql_budget at the next run clears it)
            if not ok:
                _GUARD.update(fe_ok=False, fe_msg=msg)
                LOG.error("ss_loader: StarRocks FE unhealthy, stopping writes: %s", msg)
    with _GLOCK:
        if not _GUARD["fe_ok"]:
            raise FeUnhealthy("StarRocks FE không khỏe: " + _GUARD["fe_msg"])


def _charge(cur, nbytes: int) -> None:
    """Before every data-carrying statement: FE healthy and the run's SQL budget not exceeded."""
    if nbytes > (MAX_STMT_MB * 3) << 20:          # a normal piece is <= MAX_STMT_MB + one read (+ escaping)
        raise LoadError(f"statement of {nbytes >> 20} MB is over the {MAX_STMT_MB} MB cap")
    check_fe(cur)
    with _GLOCK:
        lim = _GUARD["limit"]
        if lim and _GUARD["used"] + nbytes > lim:
            _GUARD["budget_hit"] = True
            raise BudgetExceeded(f"vượt hạn mức {lim / 1048576:.1f} MB câu lệnh SQL của lượt này "
                                 f"(đã gửi {_GUARD['used'] / 1048576:.1f} MB)")
        _GUARD["used"] += nbytes


def available() -> bool:
    return os.path.isfile(MYSQL_EXE)


def ss_select_sql(cols: Sequence[Tuple[str, str, str]], table: str, where: str = "") -> str:
    """SingleStore query that returns one pre-formatted text value per row (as cheap as possible on SingleStore)."""
    ex = []
    for name, _sr_type, raw in cols:
        ex.append("CHAR(3)" if raw in BIN_TYPES else f"IFNULL(`{name}`, CHAR(3))")
    return f"SELECT CONCAT({', CHAR(1), '.join(ex)}, CHAR(2)) FROM `{table}`" + (f" WHERE {where}" if where else "")


def sr_select_parts(cols: Sequence[Tuple[str, str, str]]) -> Tuple[bytes, bytes]:
    """(prefix, suffix) of the StarRocks SELECT that unpacks one literal; the literal goes in between."""
    exprs = []
    for i, (name, sr_type, raw) in enumerate(cols, 1):
        e = f"NULLIF(a[{i}], '\x03')"
        t = sr_type.upper()
        if not t.startswith("VARCHAR") and not t.startswith("CHAR") and t != "STRING":
            e = f"CAST({e} AS {sr_type})"
        exprs.append(f"{e} AS `{name}`")
    pre = ("SELECT " + ", ".join(exprs) + " FROM (SELECT split(unnest, '\x01') AS a FROM TABLE(unnest(split(").encode("utf-8")
    return pre, (f", '\x02')))) _dg_x WHERE array_length(a) = {len(cols)}").encode("utf-8")


def _literal(body: bytes) -> bytes:
    return b"'" + body.replace(b"\\", b"\\\\").replace(b"'", b"\\'") + b"'"


# exact fallback for a chunk whose data contains the fixed separator bytes: rows read with pymysql (binary safe), and
# per batch three control characters that do not occur in that batch are chosen as separators
_SEP_CANDIDATES = [chr(c) for c in (0x1C, 0x1D, 0x1E, 0x1F, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x0E, 0x0F, 0x10,
                                    0x11, 0x12, 0x13, 0x14, 0x15, 0x16, 0x17, 0x18, 0x19, 0x1A, 0x1B)]


def _value_literal(v) -> str:
    """One value as a StarRocks SQL literal (used by the exact fallback)."""
    if v is None:
        return "NULL"
    if isinstance(v, bool):
        return "1" if v else "0"
    if isinstance(v, float):
        return "NULL" if v != v or v in (float("inf"), float("-inf")) else repr(v)
    if isinstance(v, int) or type(v).__name__ == "Decimal":
        return str(v)
    t = _py_text(v)
    return "'" + t.replace("\\", "\\\\").replace("'", "\\'") + "'"


def _py_text(v):
    if v is None or isinstance(v, (bytes, bytearray, memoryview)):
        return None
    if hasattr(v, "hour") and hasattr(v, "strftime"):
        return v.isoformat(sep=" ")
    if hasattr(v, "strftime"):
        return v.isoformat()
    if isinstance(v, float):
        return repr(v)
    return str(v)


def _python_chunk(cfg, cols, ss_table: str, where: str, sr_db: str, scratch: str, stop: threading.Event) -> int:
    import pymysql.cursors
    from Ora2SrCompiler.cli import sr_connect, ss_connect

    ss = ss_connect(cfg)
    sr = sr_connect(cfg, sr_db)
    sr._read_timeout = 7200
    cur = ss.cursor(pymysql.cursors.SSCursor)
    sc = sr.cursor()
    n = 0
    try:
        sc.execute("SET query_timeout = 3600")
        names = ", ".join(f"`{c[0]}`" for c in cols)
        cur.execute(f"SELECT {names} FROM `{ss_table}`" + (f" WHERE {where}" if where else ""))
        while not stop.is_set():
            rows = cur.fetchmany(1000)          # keeps one statement near MAX_STMT_MB even for wide rows
            if not rows:
                break
            texts = [[None if cols[i][2] in BIN_TYPES else _py_text(v) for i, v in enumerate(r)] for r in rows]
            used = set("".join(v for r in texts for v in r if v))
            free = [ch for ch in _SEP_CANDIDATES if ch not in used][:3]
            if len(free) < 3:
                raise LoadError("no free separator character for a batch")
            fs, rs, nul = free
            packed = rs.join(fs.join(nul if v is None else v for v in r) for r in texts)
            exprs = []
            for i, (name, sr_type, raw) in enumerate(cols, 1):
                e = f"NULLIF(a[{i}], '{nul}')"
                t = sr_type.upper()
                if not t.startswith("VARCHAR") and not t.startswith("CHAR") and t != "STRING":
                    e = f"CAST({e} AS {sr_type})"
                exprs.append(f"{e} AS `{name}`")
            sql = (f"INSERT INTO `{sr_db}`.`{scratch}` ({names}) SELECT {', '.join(exprs)} FROM (SELECT split(unnest, '{fs}') AS a "
                   f"FROM TABLE(unnest(split(").encode("utf-8") + _literal(packed.encode("utf-8")) + \
                  f", '{rs}')))) _dg_x WHERE array_length(a) = {len(cols)}".encode("utf-8")
            # each batch goes through its own table: if StarRocks drops a row while unpacking, the batch is redone
            # with plain INSERT ... VALUES (every value its own literal: exact, slower, only for these rare batches)
            bt = f"{scratch}_B"[:250]
            sc.execute(f"DROP TABLE IF EXISTS `{sr_db}`.`{bt}`")
            sc.execute(f"CREATE TABLE `{sr_db}`.`{bt}` LIKE `{sr_db}`.`{scratch}`")
            try:
                _charge(sc, len(sql))
                sc.execute(sql.replace(f"INSERT INTO `{sr_db}`.`{scratch}`".encode("utf-8"), f"INSERT INTO `{sr_db}`.`{bt}`".encode("utf-8"), 1))
                got = int(sc.rowcount or 0)
                if got != len(rows):
                    sc.execute(f"TRUNCATE TABLE `{sr_db}`.`{bt}`")
                    got = 0
                    for k in range(0, len(rows), 250):
                        part = rows[k:k + 250]
                        vals = ",".join("(" + ",".join("NULL" if cols[i][2] in BIN_TYPES else _value_literal(v)
                                                       for i, v in enumerate(r)) + ")" for r in part)
                        stmt = f"INSERT INTO `{sr_db}`.`{bt}` ({names}) VALUES {vals}"
                        _charge(sc, len(stmt))
                        sc.execute(stmt)
                        got += int(sc.rowcount or 0)
                    if got != len(rows):
                        raise LoadError(f"exact fallback: sent {len(rows)} rows, StarRocks kept {got}")
                sc.execute(f"INSERT INTO `{sr_db}`.`{scratch}` SELECT * FROM `{sr_db}`.`{bt}`")
                if int(sc.rowcount or 0) != got:
                    raise LoadError("exact fallback: batch not appended completely")
            finally:
                sc.execute(f"DROP TABLE IF EXISTS `{sr_db}`.`{bt}`")
            n += got
    finally:
        for x in (cur, ss, sc, sr):
            try:
                x.close()
            except Exception:
                pass
    return n


def _stream_chunk(cfg, cols, ss_table: str, where: str, sr_db: str, scratch: str, batch_bytes: int,
                  stop: threading.Event, progress: Optional[Callable[[int], None]], counter: list, lock) -> int:
    """One SingleStore query -> scratch table. Returns rows inserted. Raises LoadError."""
    from Ora2SrCompiler.cli import sr_connect

    pre, suf = sr_select_parts(cols)
    head = (f"INSERT INTO `{sr_db}`.`{scratch}` ({', '.join('`%s`' % c[0] for c in cols)}) ").encode("utf-8") + pre
    args = [MYSQL_EXE, "-h", cfg.get("singlestore", "host"), "-P", str(cfg.get("singlestore", "port", "3306")),
            "-u", cfg.get("singlestore", "user"), "-D", cfg.get("singlestore", "db", "vnptraw_daily"),
            "--quick", "--raw", "--batch", "--skip-column-names", "--default-character-set=utf8mb4",
            "--connect-timeout=20", "-e", ss_select_sql(cols, ss_table, where)]
    env = dict(os.environ, MYSQL_PWD=cfg.get("singlestore", "password", ""))
    p = subprocess.Popen(args, stdout=subprocess.PIPE, stderr=subprocess.PIPE, env=env, bufsize=1 << 20,
                         creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    q: "queue.Queue[Optional[bytes]]" = queue.Queue(maxsize=2)
    kill = threading.Event()        # this chunk only (the shared `stop` cancels the whole copy)

    def reader():
        # The buffer always holds RAW bytes; a chunk is cut after a raw row end and converted exactly once.
        buf = b""
        text_mode: Optional[bool] = None
        end_re = None
        try:
            while not stop.is_set() and not kill.is_set():
                b = p.stdout.read(1 << 20)
                if not b:
                    break
                buf += b
                if text_mode is None and b"\x02" in buf:
                    i = buf.index(b"\x02")
                    if len(buf) > i + 1:
                        text_mode = buf[i + 1:i + 3] == b"\r\n"
                        end_re = re.compile(rb"\x02\r\n") if text_mode else _ROW_END
                if end_re is not None and len(buf) >= batch_bytes:
                    m = None
                    for m in end_re.finditer(buf, max(0, len(buf) - (4 << 20))):
                        pass
                    if m is None:
                        continue
                    piece = buf[:m.end()]
                    q.put(piece.replace(b"\r\n", b"\n") if text_mode else piece)
                    buf = buf[m.end():]
            if buf.strip(b"\r\n"):
                q.put(buf.replace(b"\r\n", b"\n") if text_mode else buf)
        finally:
            q.put(None)

    rt = threading.Thread(target=reader, daemon=True)
    rt.start()
    conn = sr_connect(cfg, sr_db)
    conn._read_timeout = 7200
    cur = conn.cursor()
    n = 0
    err: Optional[str] = None
    guard_err: Optional[LoadError] = None
    try:
        cur.execute("SET query_timeout = 3600")
        while True:
            chunk = q.get()
            if chunk is None:
                break
            if stop.is_set() or kill.is_set() or err:
                continue
            body = _ROW_END.sub(RS, chunk)
            if body.endswith(RS):
                body = body[:-1]
            rows = body.count(RS) + 1
            stmt = head + _literal(body) + suf
            _charge(cur, len(stmt))
            cur.execute(stmt)
            got = int(cur.rowcount or 0)
            if got != rows:
                err = f"sent {rows} rows, StarRocks kept {got} (a value contains a separator byte?)"
                kill.set()
                continue
            n += got
            with lock:
                counter[0] += got
            if progress:
                progress(counter[0])
    except (FeUnhealthy, BudgetExceeded) as e:
        guard_err = e
        err = err or str(e)[:400]
    except Exception as e:  # noqa: BLE001
        err = err or str(e)[:400]
    finally:
        if err or stop.is_set():
            kill.set()
            try:
                p.kill()
            except Exception:
                pass
        rt.join(timeout=60)
        try:
            p.wait(timeout=60)
        except Exception:
            p.kill()
        se = (p.stderr.read() or b"").decode("utf-8", "ignore").strip()
        try:
            cur.close()
            conn.close()
        except Exception:
            pass
    if guard_err is not None:
        raise guard_err
    if err:
        raise LoadError(err)
    if stop.is_set():
        raise LoadError("cancelled")
    if p.returncode not in (0, None):
        raise LoadError(f"mysql exit {p.returncode}: {se[:300]}")
    return n


def copy_query(cfg, *, ss_table: str, cols: Sequence[Tuple[str, str, str]], sr_db: str, sr_table: str,
               where: str = "", slice_col: Optional[str] = None, slices: int = 1, est_rows: Optional[int] = None,
               batch_mb: int = MAX_STMT_MB, progress: Optional[Callable[[int], None]] = None,
               cancel: Optional[threading.Event] = None) -> int:
    """Append `SELECT cols FROM ss_table WHERE where` (SingleStore) to sr_db.sr_table (exists, same column order).
    The work is cut in chunks by MOD(slice_col) (est_rows / CHUNK_ROWS of them, at least `slices`), run MAX_PARALLEL at
    a time; each chunk goes through its own scratch table and is retried when interrupted. Returns rows appended.
    Raises LoadError: then nothing of the failed chunk reached sr_table (complete chunks did - the caller drops its
    staging table)."""
    from Ora2SrCompiler.cli import sr_connect

    if not available():
        raise LoadError(f"mysql client not found: {MYSQL_EXE}")
    cols = list(cols)
    chunks = 1
    if slice_col:
        chunks = max(int(slices or 1), int(math.ceil((est_rows or 0) / CHUNK_ROWS)) if est_rows else int(slices or 1))
        chunks = max(1, min(chunks, 512))
    parallel = max(1, min(MAX_PARALLEL, chunks))
    stop = cancel or threading.Event()
    lock = threading.Lock()
    counter = [0]
    total = [0]
    guard: List[Optional[LoadError]] = [None]
    errors: List[str] = []
    todo: "queue.Queue[int]" = queue.Queue()
    for i in range(chunks):
        todo.put(i)
    admin = sr_connect(cfg, sr_db)
    admin._read_timeout = 7200
    acur = admin.cursor()
    alock = threading.Lock()
    batch_bytes = max(1, min(int(batch_mb or MAX_STMT_MB), MAX_STMT_MB)) << 20
    try:
        check_fe(acur, force=True)
    except LoadError:
        acur.close()
        admin.close()
        raise

    def ddl(sql: str) -> None:
        with alock:
            acur.execute(sql)

    def worker(wid: int) -> None:
        while not stop.is_set():
            try:
                i = todo.get_nowait()
            except queue.Empty:
                return
            w = where
            if chunks > 1:
                m = f"MOD(FLOOR(ABS(`{slice_col}`)), {chunks})"
                cond = f"{m} = {i}" if i else f"({m} = 0 OR `{slice_col}` IS NULL)"
                w = f"({where}) AND {cond}" if where else cond
            scratch = f"{sr_table}__C{wid}"[:250]
            last = None
            exact = False
            for attempt in range(RETRIES + 1):
                if stop.is_set():
                    return
                try:
                    ddl(f"DROP TABLE IF EXISTS `{sr_db}`.`{scratch}`")
                    ddl(f"CREATE TABLE `{sr_db}`.`{scratch}` LIKE `{sr_db}`.`{sr_table}`")
                    if exact:
                        n = _python_chunk(cfg, cols, ss_table, w, sr_db, scratch, stop)
                    else:
                        n = _stream_chunk(cfg, cols, ss_table, w, sr_db, scratch, batch_bytes, stop, progress, counter, lock)
                    with alock:
                        acur.execute(f"INSERT INTO `{sr_db}`.`{sr_table}` SELECT * FROM `{sr_db}`.`{scratch}`")
                        moved = int(acur.rowcount or 0)
                    if moved != n:
                        raise LoadError(f"chunk {i}: scratch had {n} rows, appended {moved}")
                    with lock:
                        total[0] += n
                    last = None
                    break
                except (FeUnhealthy, BudgetExceeded) as e:
                    # never retried: stop every worker of this copy now
                    last = str(e)[:300]
                    with lock:
                        guard[0] = guard[0] or e
                    break
                except Exception as e:  # noqa: BLE001
                    last = f"chunk {i}/{chunks}: {str(e)[:300]}"
                    with lock:
                        counter[0] = total[0]
                    if "separator" in str(e):
                        exact = True          # the data holds a separator byte: re-read this chunk the exact (slower) way
                    LOG.warning("ss_loader %s %s (attempt %d%s)", ss_table, last, attempt + 1, ", exact retry" if exact else "")
            try:
                ddl(f"DROP TABLE IF EXISTS `{sr_db}`.`{scratch}`")
            except Exception:
                pass
            if last:
                with lock:
                    errors.append(last)
                stop.set()
                return

    threads = [threading.Thread(target=worker, args=(k,), daemon=True, name=f"ssload-{k}") for k in range(parallel)]
    try:
        for t in threads:
            t.start()
        for t in threads:
            t.join()
    finally:
        for k in range(parallel):
            try:
                acur.execute(f"DROP TABLE IF EXISTS `{sr_db}`.`{(sr_table + '__C' + str(k))[:250]}`")
            except Exception:
                pass
        try:
            acur.close()
            admin.close()
        except Exception:
            pass
    if guard[0] is not None:
        raise guard[0]
    if errors:
        raise LoadError("; ".join(errors[:3]))
    return total[0]


def pick_slice_column(ss_cursor, table: str, cols: Sequence[Tuple[str, str, str]]) -> Optional[str]:
    """A numeric column to split the extract on: the first numeric shard-key column, else the first *_ID column."""
    numeric = {c[0].upper(): c[0] for c in cols if c[2] in ("int", "bigint", "decimal", "smallint", "mediumint", "tinyint")}
    try:
        ss_cursor.execute(f"SHOW CREATE TABLE `{table}`")
        ddl = ss_cursor.fetchone()[1]
        m = re.search(r"SHARD KEY [^(]*\(([^)]*)\)", ddl)
        if m:
            for k in re.findall(r"`([^`]+)`", m.group(1)):
                if k.upper() in numeric and k.upper() != "PHANVUNG_ID":
                    return numeric[k.upper()]
    except Exception:
        pass
    for u, n in numeric.items():
        if u.endswith("_ID") and u not in ("PHANVUNG_ID", "TINH_ID"):
            return n
    return next(iter(numeric.values()), None)
