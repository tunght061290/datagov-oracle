"""DataGov v5.1 source sync (SingleStore / Iceberg -> StarRocks vnptraw_daily)
+ DDL of the 10 report / IOC / history target tables that replace PR_SYNC_REPORT and PR_SYNC_HIS.

Data path (measured 2026-11-26): the StarRocks compute nodes cannot reach SingleStore and their Stream Load port is
closed to this host, so SingleStore data travels through dg.ss_loader (SingleStore formats rows, one packed literal
per INSERT, unpacked on the compute nodes, parallel slices). Iceberg (iceberg.vnptraw_daily, same MinIO as the
cluster) is copied in-cluster wherever it holds exactly what SingleStore holds. The per-table rules are in the
"v5.1 sync engine" block below; status per table lives in Oracle DG_SOURCE_SYNC, runs in DG_PIPELINE_RUN, and the
API is /api/studio/dg/sync/* and /dg/pipeline/*.
"""
from __future__ import annotations

import datetime as dt
import json
import logging
import re
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor, as_completed
from typing import Any, Callable, Dict, List, Optional, Tuple

from . import core
from .core import ApiError, route

LOG = logging.getLogger("dg.source_sync")

_SYNC_LOCK = threading.Lock()
_SYNC_RUNNING: Dict[str, dict] = {}

# 10 final Report / IOC / Hist output tables replaced by modern publish_report_targets / publish_hist_targets
REPORT_TARGET_TABLES = (
    "REPORT_DATA_COE",
    "IOC_DATA_COE",
    "DD_IOC_DATA_COE",
    "IOC_DATA_DAILY_COE",
    "DD_IOC_DATA_DAILY_COE",
    "IOC_DATA_ALL_COE",
    "DD_IOC_DATA_ALL_COE",
)
HIST_TARGET_TABLES = (
    "REPORT_DETAIL_KPI_MOBILE_HIST",
    "REPORT_DETAIL_KPI_MOBILE_HH_HIST",
    "REPORT_DETAIL_KPI_BROADBAND_HIST",
)
ALL_OUTPUT_TARGET_TABLES = REPORT_TARGET_TABLES + HIST_TARGET_TABLES

def _ss_to_sr_type(data_type: str, col_type: str = "", char_len=None, num_prec=None, num_scale=None) -> str:
    dt_l = (data_type or "").lower().strip()
    if dt_l in ("tinyint",):
        return "TINYINT"
    if dt_l in ("smallint",):
        return "SMALLINT"
    if dt_l in ("int", "integer", "mediumint"):
        return "INT"
    if dt_l == "bigint":
        return "BIGINT"
    if dt_l in ("float", "double", "real"):
        return "DOUBLE"
    if dt_l in ("decimal", "numeric"):
        # keep the scale: DECIMAL(22,0) stays an integer ('28', not '28.000000' when turned into text)
        s = 6 if num_scale is None else int(num_scale)
        s = max(0, min(30, s))
        return f"DECIMAL(38,{s})"
    if dt_l == "date":
        return "DATE"
    if dt_l in ("datetime", "timestamp"):
        return "DATETIME"
    if dt_l in ("varchar", "char"):
        # StarRocks VARCHAR(n) counts bytes and costs nothing extra when wide: never truncate / filter a value
        ln = int(char_len or 255)
        return "VARCHAR(1048576)" if ln * 4 > 65533 else "VARCHAR(65533)"
    if dt_l in ("text", "tinytext", "mediumtext", "longtext", "json"):
        return "VARCHAR(1048576)"
    if dt_l in ("binary", "varbinary", "blob", "mediumblob", "longblob"):
        return "VARBINARY"
    return "VARCHAR(1048576)"


def _fetch_ss_columns(ssc, ss_db: str, table_name: str) -> List[Tuple[str, str, str]]:
    """Return [(col_name, sr_type, raw_data_type), ...] for a SingleStore base table or view."""
    ssc.execute(
        "SELECT COLUMN_NAME, DATA_TYPE, COLUMN_TYPE, CHARACTER_MAXIMUM_LENGTH, NUMERIC_PRECISION, NUMERIC_SCALE "
        "FROM information_schema.columns "
        "WHERE TABLE_SCHEMA = %s AND UPPER(TABLE_NAME) = %s ORDER BY ORDINAL_POSITION",
        (ss_db, table_name.upper()),
    )
    rows = ssc.fetchall()
    return [(r[0], _ss_to_sr_type(r[1], r[2], r[3], r[4], r[5]), (r[1] or "").lower()) for r in rows]


def _create_sr_table(src, db: str, table_name: str, cols: List[Tuple[str, str, str]], *,
                     partition_col: Optional[str] = None,
                     if_not_exists: bool = False,
                     force_drop: bool = False) -> None:
    if force_drop:
        src.execute(f"DROP TABLE IF EXISTS `{db}`.`{table_name}`")
    if partition_col:
        # a DATETIME column (NGAY_CN ...) would get one partition per distinct second: thousands of partitions, each one
        # FE metadata + journal work. Only period keys (DAY_KEY, THANG, DATE ...) partition a table.
        pt = next((c[1].upper() for c in cols if c[0].upper() == partition_col.upper()), "")
        if pt.startswith("DATETIME") or pt.startswith("TIMESTAMP"):
            partition_col = None
    col_defs = []
    # Note: StarRocks requires DUPLICATE KEY columns to appear FIRST in CREATE TABLE!
    # Reorder key column to front only if we're NOT preserving exact column order, OR keep order if col[0] is valid key.
    # For StarRocks 4.1.8, DUPLICATE KEY(`col1`) works as long as `col1` is the 1st column and not FLOAT/DOUBLE/STRING/VARBINARY.
    first_col, first_type, _ = cols[0]
    first_safe_type = first_type
    ft_u = first_type.upper()
    if ft_u == "STRING" or (ft_u.startswith("VARCHAR(") and int(re.sub(r"\D", "", ft_u) or "0") > 65533):
        first_safe_type = "VARCHAR(65533)"
    elif ft_u in ("DOUBLE", "FLOAT"):
        first_safe_type = "DECIMAL(38,6)"

    for idx, (cname, sr_t, _) in enumerate(cols):
        t_use = first_safe_type if idx == 0 else sr_t
        col_defs.append(f"  `{cname}` {t_use} NULL")

    ine = "IF NOT EXISTS " if if_not_exists else ""
    ddl = (
        f"CREATE TABLE {ine}`{db}`.`{table_name}` (\n"
        + ",\n".join(col_defs)
        + f"\n)\nENGINE=OLAP\nDUPLICATE KEY(`{first_col}`)\n"
    )
    if partition_col:
        ddl += f"PARTITION BY (`{partition_col}`)\n"
    ddl += "DISTRIBUTED BY RANDOM\nPROPERTIES ('replication_num' = '1')"
    try:
        src.execute(ddl)
    except Exception:
        # Fallback without partition if expression partitioning unsupported on column type
        if partition_col:
            ddl2 = (
                f"CREATE TABLE {ine}`{db}`.`{table_name}` (\n"
                + ",\n".join(col_defs)
                + f"\n)\nENGINE=OLAP\nDUPLICATE KEY(`{first_col}`)\n"
                "DISTRIBUTED BY RANDOM\nPROPERTIES ('replication_num' = '1')"
            )
            src.execute(ddl2)
        else:
            raise


def ensure_output_target_tables(cfg=None) -> Dict[str, str]:
    """Create the 10 Report / IOC / Hist target tables in StarRocks vnptraw_daily matching SingleStore schemas."""
    from Ora2SrCompiler.cli import Config, sr_connect, ss_connect
    cfg = cfg or core._CFG or Config()
    ss_db = cfg.get("singlestore", "db", "vnptraw_daily")
    sr_db = cfg.sr_db
    ss = ss_connect(cfg)
    sr = sr_connect(cfg, sr_db)
    results: Dict[str, str] = {}
    try:
        ssc, src = ss.cursor(), sr.cursor()
        src.execute("SELECT UPPER(TABLE_NAME) FROM information_schema.tables WHERE TABLE_SCHEMA=%s", (sr_db,))
        existing = {r[0] for r in src.fetchall()}

        for tbl in ALL_OUTPUT_TARGET_TABLES:
            if tbl.upper() in existing:
                results[tbl] = "EXISTS"
                continue
            cols = _fetch_ss_columns(ssc, ss_db, tbl)
            if not cols:
                results[tbl] = "MISSING_ON_SS"
                continue
            col_names_u = {c[0].upper() for c in cols}
            # Partition history tables by MO_KEY / THANG for fast partition-scoped PR_SYNC_HIS!
            part_col = None
            if tbl in HIST_TARGET_TABLES:
                if "MO_KEY" in col_names_u:
                    part_col = next(c[0] for c in cols if c[0].upper() == "MO_KEY")
                elif "THANG" in col_names_u:
                    part_col = next(c[0] for c in cols if c[0].upper() == "THANG")
            _create_sr_table(src, sr_db, tbl, cols, partition_col=part_col, if_not_exists=True)
            results[tbl] = f"CREATED(cols={len(cols)},part={part_col or 'none'})"
    finally:
        ss.close()
        sr.close()
    return results


# =====================================================================================================================
# v5.1 sync engine (2026-11-26). Per table and per run:
#   FULL       whole table. Source = Iceberg when it holds exactly what SingleStore holds (same row count, same newest
#              change time, every column present), else SingleStore through dg.ss_loader. Unchanged tables are skipped.
#   PARTITION  table split on DATE_COLUMN (DAY_KEY, MO_KEY, KY_CUOC ...): only the keys the models read
#              (dg.source_needs, evaluated for today) plus the WINDOW_DAYS newest keys; per key the row counts of
#              SingleStore / StarRocks / Iceberg decide skip / in-cluster copy / SingleStore copy. Keys left over from
#              older loads that no longer match SingleStore are removed, so every key present on StarRocks is complete.
# Every load is verified (rows on StarRocks == rows on SingleStore) before it replaces live data; a failed or
# over-budget table keeps its previous data and is reported (DEFERRED / ERROR), never half-loaded.
# =====================================================================================================================
from . import ss_loader as _ssl          # noqa: E402
from . import source_needs as _needs     # noqa: E402

CHANGE_COLS = ("NGAY_CN", "NGAY_CAPNHAT", "UPDATED_AT", "NGAY_UPDATE", "NGAY_SUA", "LAST_UPDATE")
NUMERIC_RAW = ("int", "bigint", "decimal", "numeric", "smallint", "mediumint", "tinyint", "double", "float")
DEFAULT_SS_BUDGET = 40_000_000        # rows one table may pull from SingleStore in one run
DEFAULT_SLICES = 8
DEFAULT_SAMPLE_ROWS = 2000            # DG_SETTING SOURCE_SYNC_SAMPLE_ROWS
SMALL_TABLE = 300_000                 # below this a FULL table is simply reloaded from SingleStore
_ICE_TABLES: Dict[str, str] = {}
_ICE_LOCK = threading.Lock()
_SS_STREAMS = threading.BoundedSemaphore(3)   # tables copying from SingleStore at the same time


def _ice_tables(src, refresh: bool = False) -> Dict[str, str]:
    with _ICE_LOCK:
        if refresh or not _ICE_TABLES:
            try:
                src.execute("SHOW TABLES FROM iceberg.`vnptraw_daily`")
                _ICE_TABLES.clear()
                _ICE_TABLES.update({r[0].upper(): r[0] for r in src.fetchall()})
            except Exception as e:  # noqa: BLE001
                LOG.warning("iceberg catalog not readable: %s", e)
        return dict(_ICE_TABLES)


def _lit(v: str, raw_type: str) -> str:
    if raw_type in NUMERIC_RAW and re.fullmatch(r"-?\d+(\.\d+)?", v or ""):
        return v
    return "'" + str(v).replace("\\", "\\\\").replace("'", "''") + "'"


def _sr_columns(src, db: str, tbl: str) -> List[Tuple[str, str]]:
    src.execute("SELECT COLUMN_NAME, COLUMN_TYPE FROM information_schema.columns WHERE TABLE_SCHEMA=%s AND UPPER(TABLE_NAME)=%s "
                "ORDER BY ORDINAL_POSITION", (db, tbl.upper()))
    return [(r[0], r[1]) for r in src.fetchall()]


def _live(src, db: str, tbl: str) -> Optional[Tuple[str, str]]:
    src.execute("SELECT TABLE_NAME, TABLE_TYPE FROM information_schema.tables WHERE TABLE_SCHEMA=%s AND UPPER(TABLE_NAME)=%s LIMIT 1",
                (db, tbl.upper()))
    r = src.fetchone()
    return (r[0], r[1]) if r else None


def _counts(cur, from_sql: str, pcol: str, keys: Optional[List[str]] = None, raw: str = "") -> Dict[str, int]:
    w = ""
    if keys is not None:
        if not keys:
            return {}
        w = f" WHERE `{pcol}` IN ({', '.join(_lit(k, raw) for k in keys)})"
    cur.execute(f"SELECT `{pcol}`, COUNT(*) FROM {from_sql}{w} GROUP BY `{pcol}`")
    out: Dict[str, int] = {}
    for k, n in cur.fetchall():
        nk = _needs.norm_key(k)
        out[nk] = out.get(nk, 0) + int(n)
    return out


def _swap_in(src, db: str, tbl: str, stg: str, live: Optional[Tuple[str, str]]) -> None:
    if live and live[1] == "VIEW":
        src.execute(f"DROP VIEW IF EXISTS `{db}`.`{live[0]}`")
        live = None
    if live:
        src.execute(f"ALTER TABLE `{db}`.`{live[0]}` SWAP WITH `{stg}`")
        src.execute(f"DROP TABLE IF EXISTS `{db}`.`{stg}`")
    else:
        src.execute(f"ALTER TABLE `{db}`.`{stg}` RENAME `{tbl}`")


def _copy_from_iceberg(src, db: str, stg: str, ice_name: str, cols, where: str = "") -> int:
    _ssl.check_fe(src)          # no big server-side INSERT while an FE is down (27/11/2026 incident)
    names = ", ".join(f"`{c[0]}`" for c in cols)
    src.execute(f"INSERT INTO `{db}`.`{stg}` ({names}) SELECT {names} FROM iceberg.`vnptraw_daily`.`{ice_name}`"
                + (f" WHERE {where}" if where else ""))
    return int(src.rowcount or 0)


_QUIET = {"at": 0.0, "win": None}


def _quiet_window() -> Optional[Tuple[dt.time, dt.time]]:
    """DG_SETTING SOURCE_SYNC_QUIET_HOURS 'HH:MM-HH:MM' (default 00:25-03:15 = the SingleStore daily run): no new
    SingleStore extract starts inside it, so the old pipeline keeps its machine while both run in parallel."""
    if time.time() - _QUIET["at"] > 300:
        val = "00:25-03:15"
        try:
            with core.ora() as c:
                cur = c.cursor()
                cur.execute("SELECT SETTING_VALUE FROM DG_SETTING WHERE SETTING_KEY = 'SOURCE_SYNC_QUIET_HOURS'")
                r = cur.fetchone()
                if r is not None:
                    val = (r[0] or "").strip()
        except Exception:
            pass
        win = None
        m = re.fullmatch(r"(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})", val or "")
        if m:
            win = (dt.time(int(m.group(1)), int(m.group(2))), dt.time(int(m.group(3)), int(m.group(4))))
        _QUIET.update(at=time.time(), win=win)
    return _QUIET["win"]


def _wait_quiet(deadline: Optional[dt.datetime] = None) -> None:
    while True:
        win = _quiet_window()
        if not win:
            return
        now = dt.datetime.now().time()
        inside = (win[0] <= now < win[1]) if win[0] <= win[1] else (now >= win[0] or now < win[1])
        if not inside or (deadline and dt.datetime.now() >= deadline):
            return
        time.sleep(30)


def _copy_from_ss(cfg, ssc, tbl: str, cols, db: str, stg: str, where: str = "", slices: int = DEFAULT_SLICES,
                  slice_col: Optional[str] = None, est_rows: Optional[int] = None) -> int:
    _wait_quiet()
    small = est_rows is not None and est_rows <= SMALL_TABLE
    with _SS_STREAMS:
        return _ssl.copy_query(cfg, ss_table=tbl, cols=cols, sr_db=db, sr_table=stg, where=where,
                               slice_col=None if small else slice_col, slices=1 if small else slices, est_rows=est_rows)


INC_KEY_TYPES = ("int", "bigint", "decimal", "smallint", "mediumint", "tinyint")


def _shard_key(ssc, tbl: str) -> List[str]:
    try:
        ssc.execute(f"SHOW CREATE TABLE `{tbl}`")
        ddl = ssc.fetchone()[1]
        m = re.search(r"SHARD KEY [^(]*\(([^)]*)\)", ddl)
        return [k.upper() for k in re.findall(r"`([^`]+)`", m.group(1))] if m else []
    except Exception:
        return []


def _bucket_stats(cur, from_sql: str, bucket_expr: str, sums: List[str]) -> Dict[str, tuple]:
    sel = ", ".join([f"{bucket_expr} AS b", "COUNT(*)"] + [f"SUM(`{c}`)" for c in sums])
    cur.execute(f"SELECT {sel} FROM {from_sql} GROUP BY {bucket_expr}")
    return {_needs.norm_key(r[0]) if r[0] is not None else "<NULL>": tuple(r[1:]) for r in cur.fetchall()}


def _same_stats(a: Optional[tuple], b: Optional[tuple]) -> bool:
    if a is None or b is None:
        return a is None and b is None
    if int(a[0]) != int(b[0]):
        return False
    for x, y in zip(a[1:], b[1:]):
        if x is None or y is None:
            if (x is None) != (y is None) and int(a[0]) > 0:
                return False
            continue
        fx, fy = float(x), float(y)
        if abs(fx - fy) > 1e-6 * max(1.0, abs(fx), abs(fy)):
            return False
    return True


def _incremental_sync(cfg, src, ssc, *, tbl: str, db: str, cols, raw: Dict[str, str], chg: Optional[str],
                      live: Optional[Tuple[str, str]], ice_name: Optional[str], ice_cols_ok: bool, budget: int,
                      overlap_days: int, key_columns: Optional[str], plan_only: bool, res: Dict[str, Any]) -> Optional[dict]:
    """INCREMENTAL: StarRocks PRIMARY KEY table on the SingleStore shard key. First build = Iceberg base (in-cluster)
    + every SingleStore row changed since the base (NGAY_CN); afterwards only the rows changed since the last run.
    Then a reconcile per bucket (PHANVUNG_ID, else MOD of the first key): count + sums of numeric columns on both
    sides; a bucket that differs (rows deleted at the source, rows without NGAY_CN changed) is reloaded from
    SingleStore. Published only when every bucket matches. Returns None when the table is not eligible (the caller
    falls back to FULL)."""
    keys = [k.strip().upper() for k in (key_columns or "").split(",") if k.strip()] or _shard_key(ssc, tbl)
    if not chg or not keys or any(k not in raw or raw[k] not in INC_KEY_TYPES for k in keys):
        return None
    ssc.execute("SELECT COLUMN_NAME, NUMERIC_SCALE FROM information_schema.columns WHERE TABLE_SCHEMA = %s AND UPPER(TABLE_NAME) = %s",
                (cfg.get("singlestore", "db", "vnptraw_daily"), tbl))
    scale = {a.upper(): b for a, b in ssc.fetchall()}
    if any((scale.get(k) or 0) != 0 for k in keys):
        return None
    cmap = {c[0].upper(): c for c in cols}
    layout = [cmap[k] for k in keys] + [c for c in cols if c[0].upper() not in keys]
    kn = [cmap[k][0] for k in keys]
    sums = [c[0] for c in cols if c[0].upper() not in keys and c[2] in ("decimal", "int", "bigint", "double", "float")][:3]
    bucket = "PHANVUNG_ID" if "PHANVUNG_ID" in raw else None
    b_expr = f"`{cmap[bucket][0]}`" if bucket else f"MOD(FLOOR(ABS(`{kn[-1]}`)), 32)"
    overlap = max(1, int(overlap_days or 2))
    res["mode"] = "INCREMENTAL"
    stg = res.get("_stg") or f"{tbl}__SYNC_STG_{uuid.uuid4().hex[:6]}"

    def is_pk(name: str) -> bool:
        src.execute(f"SHOW CREATE TABLE `{db}`.`{name}`")
        ddl = src.fetchone()[1]
        m = re.search(r"PRIMARY KEY\(([^)]*)\)", ddl)
        if not m:
            return False
        if [k.upper() for k in re.findall(r"`([^`]+)`", m.group(1))] != keys:
            return False
        return [c[0].upper() for c in _sr_columns(src, db, name)] == [c[0].upper() for c in layout]

    def create_pk(name: str) -> None:
        defs = []
        for n, t, rw in layout:
            if n.upper() in keys:
                defs.append(f"`{n}` LARGEINT NOT NULL")
            else:
                defs.append(f"`{n}` {t} NULL")
        src.execute(f"DROP TABLE IF EXISTS `{db}`.`{name}`")
        src.execute(f"CREATE TABLE `{db}`.`{name}` (\n  " + ",\n  ".join(defs) + f"\n) ENGINE=OLAP PRIMARY KEY({', '.join(f'`{k}`' for k in kn)})"
                    f" DISTRIBUTED BY HASH({', '.join(f'`{k}`' for k in kn)}) PROPERTIES ('replication_num' = '1')")

    def ss_count(where: str = "") -> int:
        ssc.execute(f"SELECT COUNT(*) FROM `{tbl}`" + (f" WHERE {where}" if where else ""))
        return int(ssc.fetchone()[0])

    def copy_ss(target: str, where: str, est: int) -> int:
        return _copy_from_ss(cfg, ssc, tbl, layout, db, target, where=where, slices=DEFAULT_SLICES,
                             slice_col=_ssl.pick_slice_column(ssc, tbl, cols), est_rows=est)

    def reconcile(target: str, allow_rows: int) -> Tuple[List[str], int]:
        ss_b = _bucket_stats(ssc, f"`{tbl}`", b_expr, sums)
        sr_b = _bucket_stats(src, f"`{db}`.`{target}`", b_expr, sums)
        bad = sorted({b for b in set(ss_b) | set(sr_b) if not _same_stats(ss_b.get(b), sr_b.get(b))})
        fixed = 0
        rows_fix = sum(int(ss_b.get(b, (0,))[0]) for b in bad)
        if not bad or rows_fix > allow_rows:
            return bad, 0
        for b in bad:
            cond = f"{b_expr} IS NULL" if b == "<NULL>" else f"{b_expr} = {_lit(b, 'decimal')}"
            src.execute(f"DELETE FROM `{db}`.`{target}` WHERE {cond}")
            n_b = int(ss_b.get(b, (0,))[0])
            if n_b:
                copy_ss(target, cond, n_b)
            fixed += n_b
        ss_b = _bucket_stats(ssc, f"`{tbl}`", b_expr, sums)
        sr_b = _bucket_stats(src, f"`{db}`.`{target}`", b_expr, sums)
        return sorted({b for b in set(ss_b) | set(sr_b) if not _same_stats(ss_b.get(b), sr_b.get(b))}), fixed

    ss_cnt = ss_count()
    res["ss_rows"] = ss_cnt
    if ss_count(" OR ".join(f"`{k}` IS NULL" for k in kn)):
        return None          # keys with NULL cannot be a primary key
    live_pk = bool(live) and live[1] != "VIEW" and is_pk(live[0])
    now_sql = "NOW()"
    if live_pk:
        src.execute(f"SELECT MAX(`{cmap[chg][0]}`) FROM `{db}`.`{live[0]}` WHERE `{cmap[chg][0]}` <= {now_sql}")
        wm = src.fetchone()[0]
        target, base = live[0], "SR"
    else:
        wm, target, base = None, stg, None
        if ice_name and ice_cols_ok:
            base = "ICEBERG"
        elif ss_cnt > budget:
            res.update(ok=False, status="DEFERRED", source="SS", detail=f"cần chép {ss_cnt:,} dòng từ SingleStore (không có Iceberg làm nền, vượt hạn mức {budget:,}/lần)")
            return res
    if plan_only:
        res.update(ok=True, status="PLAN", source=base or "SS")
        return res
    if not live_pk:
        create_pk(stg)
        if base == "ICEBERG":
            names = ", ".join(f"`{c[0]}`" for c in layout)
            src.execute(f"INSERT INTO `{db}`.`{stg}` ({names}) SELECT {names} FROM iceberg.`vnptraw_daily`.`{ice_name}` "
                        f"WHERE {' AND '.join(f'`{k}` IS NOT NULL' for k in kn)}")
            src.execute(f"SELECT MAX(`{cmap[chg][0]}`) FROM `{db}`.`{stg}` WHERE `{cmap[chg][0]}` <= {now_sql}")
            wm = src.fetchone()[0]
        else:
            copy_ss(stg, "", ss_cnt)
    delta_n = 0
    if wm is not None:
        since = (wm - dt.timedelta(days=overlap)).strftime("%Y-%m-%d %H:%M:%S") if hasattr(wm, "strftime") else str(wm)
        dw = f"`{cmap[chg][0]}` >= '{since}'"
        delta_n = ss_count(dw)
        lim = budget * (3 if not live_pk else 1)
        if delta_n > lim:
            src.execute(f"DROP TABLE IF EXISTS `{db}`.`{stg}`")
            res.update(ok=False, status="DEFERRED", source=base or "SS",
                       detail=f"{delta_n:,} dòng thay đổi từ {since} vượt hạn mức {lim:,}; giữ dữ liệu cũ")
            return res
        if delta_n:
            copy_ss(target, dw, delta_n)
    bad, fixed = reconcile(target, budget)
    src.execute(f"SELECT COUNT(*) FROM `{db}`.`{target}`")
    got = int(src.fetchone()[0])
    ss_now = ss_count()
    if bad or got != ss_now:
        res.update(ok=False, status="PARTIAL" if live_pk else "ERROR", rows=got, source=base or "SS",
                   detail=f"lệch {len(bad)} nhóm {bucket or 'MOD(khóa)'} sau khi nạp ({got:,} / SingleStore {ss_now:,} dòng)"
                          + ("" if live_pk else "; giữ dữ liệu cũ"))
        if not live_pk:
            src.execute(f"DROP TABLE IF EXISTS `{db}`.`{stg}`")
        return res
    if not live_pk:
        _swap_in(src, db, tbl, stg, live)
    res.update(ok=True, status="OK", rows=got, loaded=delta_n + fixed + (0 if live_pk else got), source=(base + "+SS") if base and base != "SR" else "SS",
               detail=(f"{'dựng mới từ ' + base + ' + ' if not live_pk and base else ''}{delta_n:,} dòng thay đổi từ SingleStore"
                       + (f", nạp lại {fixed:,} dòng ở nhóm lệch" if fixed else "") + f"; {got:,} dòng = SingleStore, khớp tổng theo {bucket or 'nhóm khóa'}"))
    return res


def sync_one_table(
    cfg,
    table_name: str,
    *,
    sync_mode: str = "FULL",
    source_catalog: str = "SINGLESTORE",
    date_column: Optional[str] = None,
    window_days: int = 3,
    need=None,
    ss_budget_rows: Optional[int] = None,
    slices: int = DEFAULT_SLICES,
    plan_only: bool = False,
    key_columns: Optional[str] = None,
    sample_rows: Optional[int] = None,
    ss_est_rows: Optional[int] = None,
    batch_size: int = 0,           # kept for old callers
    max_rows: Optional[int] = None,  # kept for old callers (ignored: never sample)
) -> dict:
    """Sync one source table into StarRocks `vnptraw_daily.<table>` (see the engine notes above)."""
    from Ora2SrCompiler.cli import sr_connect, ss_connect

    t0 = time.time()
    tbl = table_name.strip().upper()
    db = cfg.sr_db
    ss_db = cfg.get("singlestore", "db", "vnptraw_daily")
    mode = (sync_mode or "FULL").upper()
    mode = {"SS_FULL": "FULL", "ICEBERG_SYNC": "FULL", "SS_WINDOW": "PARTITION"}.get(mode, mode)
    budget = int(ss_budget_rows or DEFAULT_SS_BUDGET)
    # per-run staging name: a staging table still locked by an interrupted load never blocks the next run
    stg = f"{tbl}__SYNC_STG_{uuid.uuid4().hex[:6]}"
    res: Dict[str, Any] = {"ok": False, "table": tbl, "mode": mode, "rows": 0, "status": "ERROR", "source": None, "_stg": stg}
    sr = sr_connect(cfg, db)
    sr._read_timeout = 7200      # in-cluster copies of 100M+ rows outlast the 300 s client default
    src = sr.cursor()
    ss = ss_connect(cfg)
    ssc = ss.cursor()
    try:
        if not plan_only:
            _ssl.check_fe(src)  # before any DDL: with an FE down every CREATE / INSERT / DROP hangs (27/11/2026)
        src.execute("SET query_timeout = 7200")
        src.execute("SET enable_insert_strict = true")
        cols = _fetch_ss_columns(ssc, ss_db, tbl)
        if not cols:
            raise RuntimeError(f"Không tìm thấy bảng/view {tbl} trên SingleStore {ss_db}")
        raw = {c[0].upper(): c[2] for c in cols}
        col_u = [c[0].upper() for c in cols]
        chg = next((c for c in CHANGE_COLS if c in raw and raw[c] in ("datetime", "timestamp", "date")), None)
        live = _live(src, db, tbl)
        live_def = _sr_columns(src, db, tbl) if live and live[1] != "VIEW" else []
        live_cols = [c[0].upper() for c in live_def]
        schema_ok = bool(live_cols) and live_cols == col_u
        if schema_ok:
            # same columns but narrower / different types (tables made by older loaders): rebuild instead of merging
            want = {c[0].upper(): c[1].upper() for c in cols}
            for idx, (name, ctype) in enumerate(live_def):
                if idx == 0:
                    continue    # the DUPLICATE KEY column is deliberately re-typed by _create_sr_table
                lt, wt = (ctype or "").upper(), want.get(name.upper(), "")
                lv = re.match(r"VARCHAR\((\d+)\)", lt)
                wv = re.match(r"VARCHAR\((\d+)\)", wt)
                if lv and wv:
                    if int(lv.group(1)) < int(wv.group(1)):
                        schema_ok = False
                        break
                elif lt.startswith("DECIMAL") and wt.startswith("DECIMAL"):
                    ls_, ws_ = re.findall(r"\d+", lt)[-1:], re.findall(r"\d+", wt)[-1:]
                    if ls_ != ws_:          # other scale (old loaders made every DECIMAL(p,0) a DECIMAL(38,6))
                        schema_ok = False
                        break
                elif lt.split("(")[0] != wt.split("(")[0]:
                    schema_ok = False
                    break
        ice_name = _ice_tables(src).get(tbl)
        ice_cols_ok = False
        if ice_name:
            try:
                src.execute(f"DESC iceberg.`vnptraw_daily`.`{ice_name}`")
                ice_cols = {r[0].upper() for r in src.fetchall()}
                ice_cols_ok = set(col_u) <= ice_cols
            except Exception:
                ice_cols_ok = False
        pcol = (date_column or "").strip().upper() or None
        if mode == "PARTITION" and (not pcol or pcol not in raw):
            mode = "FULL"
        res["mode"] = mode
        # (the staging table is dropped right before it is (re)created, only when something is loaded)

        # ------------------------------------------------------------------ SAMPLE (sample data only, 27/11/2026)
        if mode == "SAMPLE":
            n_want = max(1, int(sample_rows or DEFAULT_SAMPLE_ROWS))
            if live_cols and live_cols == col_u:     # same columns: a table that already holds data is kept as is
                src.execute(f"SELECT COUNT(*) FROM `{db}`.`{live[0]}`")
                have = int(src.fetchone()[0])
                if have >= n_want or (have > 0 and ss_est_rows is not None and have >= int(ss_est_rows)):
                    res.update(ok=True, status="SAMPLE", rows=have, source="-",
                               detail=f"đã có {have:,} dòng (≥ mẫu {n_want:,}): giữ nguyên, không chép lại")
                    return res
            cond = "1=1"
            if pcol and pcol in raw and raw[pcol] in ("datetime", "timestamp"):
                # a change timestamp (NGAY_CN), not a period key: MAX() is one second (1 row) or a junk date
                # (6201-06-03) -> rows changed in the last 30 days, not in the future
                cond = f"`{pcol}` >= DATE_SUB(NOW(), INTERVAL 30 DAY) AND `{pcol}` <= NOW()"
            elif pcol and pcol in raw:
                ssc.execute(f"SELECT MAX(`{pcol}`) FROM `{tbl}`")
                mk = ssc.fetchone()[0]
                if mk is not None:
                    cond = f"`{pcol}` = {_lit(_needs.norm_key(mk), raw[pcol])}"
            ssc.execute(f"SELECT COUNT(*) FROM (SELECT 1 FROM `{tbl}` WHERE {cond} LIMIT {n_want}) x")
            expect = int(ssc.fetchone()[0])
            if expect < n_want and cond != "1=1":
                cond = "1=1"            # the newest period / window is too small: any n_want rows
                ssc.execute(f"SELECT COUNT(*) FROM (SELECT 1 FROM `{tbl}` LIMIT {n_want}) x")
                expect = int(ssc.fetchone()[0])
            if plan_only:
                res.update(ok=True, status="PLAN", source="SS", plan_rows=expect)
                return res
            pc = next((c[0] for c in cols if c[0].upper() == pcol), None) if pcol else None
            _create_sr_table(src, db, stg, cols, force_drop=True, partition_col=pc)
            _copy_from_ss(cfg, ssc, tbl, cols, db, stg, where=f"{cond} LIMIT {n_want}", slices=1, slice_col=None, est_rows=expect)
            src.execute(f"SELECT COUNT(*) FROM `{db}`.`{stg}`")
            got = int(src.fetchone()[0])
            if got != expect:
                raise RuntimeError(f"mẫu lệch số dòng: StarRocks {got:,}, SingleStore {expect:,}")
            _swap_in(src, db, tbl, stg, live)
            res.update(ok=True, status="SAMPLE", rows=got, loaded=got, source="SS",
                       detail=f"dữ liệu mẫu {got:,} dòng" + (f" ({cond})" if cond != "1=1" else ""))
            return res

        # ------------------------------------------------------------------ INCREMENTAL
        if mode == "INCREMENTAL":
            inc_chg = pcol if pcol and pcol in raw else chg
            try:
                r = _incremental_sync(cfg, src, ssc, tbl=tbl, db=db, cols=cols, raw=raw, chg=inc_chg, live=live, ice_name=ice_name,
                                      ice_cols_ok=ice_cols_ok, budget=budget, overlap_days=window_days, key_columns=key_columns,
                                      plan_only=plan_only, res=res)
            except _ssl.LoadError as e:
                # the primary key collapsed rows: the SingleStore shard key is not unique for this table
                if "kept" not in str(e) and "appended" not in str(e):
                    raise
                src.execute(f"DROP TABLE IF EXISTS `{db}`.`{stg}`")
                LOG.warning("%s: shard key not unique, incremental refused (%s)", tbl, e)
                r = None
                res["detail_pre"] = "khóa shard trên SingleStore có dòng trùng: không nạp tăng dần được, chép toàn bảng"
            if r is not None:
                return r
            mode = res["mode"] = "FULL"
            res.setdefault("detail_pre", "không đủ điều kiện nạp tăng dần (khóa / cột NGAY_CN): chép toàn bảng")

        # ------------------------------------------------------------------ FULL
        if mode == "FULL":
            sel = "COUNT(*)" + (f", MAX(`{chg}`)" if chg else ", NULL")
            ssc.execute(f"SELECT {sel} FROM `{tbl}`")
            ss_cnt, ss_chg = ssc.fetchone()
            ss_cnt, ss_chg = int(ss_cnt), _needs.norm_key(ss_chg)
            res["ss_rows"] = ss_cnt
            sr_cnt = sr_chg = None
            if schema_ok:
                src.execute(f"SELECT {sel} FROM `{db}`.`{live[0]}`")
                a, b = src.fetchone()
                sr_cnt, sr_chg = int(a), _needs.norm_key(b)
            if schema_ok and sr_cnt == ss_cnt and (chg and sr_chg == ss_chg or (not chg and ss_cnt > SMALL_TABLE)):
                res.update(ok=True, status="UNCHANGED", rows=sr_cnt, source="-", detail="đã khớp SingleStore (số dòng"
                           + (", thời điểm cập nhật mới nhất" if chg else "") + ")")
                return res
            use_ice = False
            if ice_name and ice_cols_ok and ss_cnt > SMALL_TABLE:
                src.execute(f"SELECT {sel} FROM iceberg.`vnptraw_daily`.`{ice_name}`")
                a, b = src.fetchone()
                use_ice = int(a) == ss_cnt and (not chg or _needs.norm_key(b) == ss_chg)
            if not use_ice and ss_cnt > budget:
                res.update(ok=False, status="DEFERRED", source="SS", rows=sr_cnt or 0,
                           detail=(res.get("detail_pre", "") + "; " if res.get("detail_pre") else "")
                           + f"cần chép {ss_cnt:,} dòng từ SingleStore (vượt hạn mức {budget:,}/lần); giữ dữ liệu cũ")
                return res
            if plan_only:
                res.update(ok=True, status="PLAN", source="ICEBERG" if use_ice else "SS", plan_rows=ss_cnt)
                return res
            _create_sr_table(src, db, stg, cols, force_drop=True)
            if use_ice:
                n = _copy_from_iceberg(src, db, stg, ice_name, cols)
                res["source"] = "ICEBERG"
            else:
                n = _copy_from_ss(cfg, ssc, tbl, cols, db, stg, slices=slices, est_rows=ss_cnt,
                                  slice_col=_ssl.pick_slice_column(ssc, tbl, cols) if ss_cnt > SMALL_TABLE else None)
                res["source"] = "SS"
            src.execute(f"SELECT COUNT(*) FROM `{db}`.`{stg}`")
            got = int(src.fetchone()[0])
            if got != ss_cnt:
                ssc.execute(f"SELECT COUNT(*) FROM `{tbl}`")
                ss_now = int(ssc.fetchone()[0])
                if got != ss_now:
                    raise RuntimeError(f"đối soát lệch: StarRocks {got:,} dòng, SingleStore {ss_cnt:,} → {ss_now:,}")
                ss_cnt = ss_now
            _swap_in(src, db, tbl, stg, live)
            res.update(ok=True, status="OK", rows=got, ss_rows=ss_cnt, loaded=n,
                       detail=f"{res['source']}: {got:,} dòng = SingleStore")
            return res

        # ------------------------------------------------------------------ PARTITION
        praw = raw[pcol]
        ss_keys = _counts(ssc, f"`{tbl}`", pcol, raw=praw)
        res["ss_rows"] = sum(ss_keys.values())
        win = 3 if window_days is None else int(window_days)
        newest = sorted(ss_keys, key=_needs.sort_key)[-win:] if win > 0 else []
        if need is None or getattr(need, "full", False):
            needed = set(ss_keys)
            res["need"] = "toàn bộ" + (f" ({', '.join(sorted(need.full_by)[:2])})" if need is not None and need.full_by else "")
        else:
            def _distinct(where, _t=tbl, _p=pcol):
                ssc.execute(f"SELECT DISTINCT `{_p}` FROM `{_t}` WHERE {where}")
                return [r[0] for r in ssc.fetchall()]
            needed, _look = need.select(ss_keys, _distinct)
            needed = {k for k in needed if k in ss_keys}
            res["need"] = f"{len(needed)} kỳ theo model"
        needed |= set(newest)
        sr_keys = _counts(src, f"`{db}`.`{live[0]}`", pcol, raw=praw) if schema_ok else {}
        rebuild = not schema_ok
        reload_keys = sorted((k for k in needed if sr_keys.get(k) != ss_keys[k]), key=_needs.sort_key, reverse=True)
        purge = [k for k in sr_keys if k not in ss_keys or (k not in needed and sr_keys[k] != ss_keys.get(k))]
        ice_keys = _counts(src, f"iceberg.`vnptraw_daily`.`{ice_name}`", pcol, reload_keys, praw) if (ice_name and ice_cols_ok and reload_keys) else {}
        res.update(keys_needed=len(needed), keys_total=len(ss_keys), keys_reload=len(reload_keys), keys_purge=len(purge),
                   rows_needed=sum(ss_keys[k] for k in needed))
        if not reload_keys and not purge:
            res.update(ok=True, status="UNCHANGED", rows=sum(sr_keys.get(k, 0) for k in needed), source="-",
                       detail=f"{len(needed)}/{len(ss_keys)} kỳ cần dùng đã khớp SingleStore")
            return res
        plan_ice = [k for k in reload_keys if ice_keys.get(k) == ss_keys[k]]
        plan_ss = [k for k in reload_keys if k not in plan_ice]
        ss_rows_plan, take_ss, deferred = 0, [], []
        for k in plan_ss:                       # newest first
            if ss_rows_plan + ss_keys[k] <= budget or not take_ss and ss_keys[k] <= budget * 2:
                take_ss.append(k)
                ss_rows_plan += ss_keys[k]
            else:
                deferred.append(k)
        res.update(keys_ice=len(plan_ice), keys_ss=len(take_ss), keys_deferred=len(deferred), ss_rows_plan=ss_rows_plan,
                   ice_rows_plan=sum(ss_keys[k] for k in plan_ice))
        if plan_only:
            res.update(ok=True, status="PLAN", source="MIXED" if plan_ice and take_ss else ("ICEBERG" if plan_ice else "SS"))
            return res
        # keep the table partitioned on the key (StarRocks refuses DECIMAL partition columns: then unpartitioned)
        _create_sr_table(src, db, stg, cols, force_drop=True, partition_col=next(c[0] for c in cols if c[0].upper() == pcol))
        loaded_keys: List[str] = []
        bad: List[str] = []
        slice_col = _ssl.pick_slice_column(ssc, tbl, cols)
        for k in plan_ice:
            _copy_from_iceberg(src, db, stg, ice_name, cols, f"`{pcol}` = {_lit(k, praw)}")
            loaded_keys.append(k)
        for k in take_ss:
            _copy_from_ss(cfg, ssc, tbl, cols, db, stg, where=f"`{pcol}` = {_lit(k, praw)}",
                          slices=slices, slice_col=slice_col, est_rows=ss_keys[k])
            loaded_keys.append(k)
        got = _counts(src, f"`{db}`.`{stg}`", pcol, raw=praw)
        for k in loaded_keys:
            if got.get(k, 0) != ss_keys[k]:
                ssc.execute(f"SELECT COUNT(*) FROM `{tbl}` WHERE `{pcol}` = {_lit(k, praw)}")
                now_n = int(ssc.fetchone()[0])
                if got.get(k, 0) != now_n:
                    bad.append(f"{k}: StarRocks {got.get(k, 0):,} ≠ SingleStore {now_n:,}")
        if bad:
            raise RuntimeError("đối soát lệch theo kỳ: " + "; ".join(bad[:4]))
        if rebuild:
            # no usable live table: the staging table becomes the table (only complete keys in it)
            _swap_in(src, db, tbl, stg, live)
        else:
            drop_keys = sorted(set(loaded_keys) | set(purge), key=_needs.sort_key)
            if drop_keys:
                src.execute(f"DELETE FROM `{db}`.`{live[0]}` WHERE `{pcol}` IN ({', '.join(_lit(k, praw) for k in drop_keys)})")
            if loaded_keys:
                src.execute(f"INSERT INTO `{db}`.`{live[0]}` SELECT * FROM `{db}`.`{stg}`")
            src.execute(f"DROP TABLE IF EXISTS `{db}`.`{stg}`")
        final = _counts(src, f"`{db}`.`{tbl}`", pcol, raw=praw)
        miss = [k for k in loaded_keys if final.get(k, 0) != got.get(k, 0)]
        if miss:
            raise RuntimeError(f"sau khi nạp, {len(miss)} kỳ lệch số dòng (ví dụ {miss[0]})")
        n_rows = sum(got.get(k, 0) for k in loaded_keys)
        src_kind = "MIXED" if plan_ice and take_ss else ("ICEBERG" if plan_ice else "SS")
        res.update(ok=not deferred, status="OK" if not deferred else "PARTIAL", rows=sum(final.values()), loaded=n_rows,
                   source=src_kind,
                   detail=(f"{len(needed)}/{len(ss_keys)} kỳ cần dùng; nạp {len(loaded_keys)} kỳ ({n_rows:,} dòng: "
                           f"{len(plan_ice)} từ Iceberg, {len(take_ss)} từ SingleStore)"
                           + (f"; bỏ {len(purge)} kỳ cũ không khớp" if purge else "")
                           + (f"; HOÃN {len(deferred)} kỳ ({sum(ss_keys[k] for k in deferred):,} dòng) vì vượt hạn mức" if deferred else "")))
        return res
    except (_ssl.FeUnhealthy, _ssl.BudgetExceeded) as e:
        # live table untouched. FE down: no DROP now (every DDL hangs) - _drop_old_staging removes stg later
        if isinstance(e, _ssl.BudgetExceeded):
            try:
                src.execute(f"DROP TABLE IF EXISTS `{db}`.`{stg}`")
            except Exception:
                pass
        res.update(ok=False, status="DEFERRED", detail=str(e)[:1800], error=str(e)[:1800])
        return res
    except Exception as e:  # noqa: BLE001
        try:
            src.execute(f"DROP TABLE IF EXISTS `{db}`.`{stg}`")
        except Exception:
            pass
        res.update(ok=False, status="ERROR", error=str(e)[:1800])
        return res
    finally:
        res.pop("_stg", None)
        res["duration_sec"] = round(time.time() - t0, 2)
        for c in (src, sr, ssc, ss):
            try:
                c.close()
            except Exception:
                pass


def _drop_old_staging(cfg, older_than_hours: int = 6) -> int:
    """Best effort: staging / scratch tables of interrupted loads (older than N hours). A table StarRocks still
    locks (its interrupted INSERT is still running) is left for the next run."""
    from Ora2SrCompiler.cli import sr_connect
    n = 0
    try:
        c = sr_connect(cfg)
        c._read_timeout = 30
        cur = c.cursor()
        cur.execute("SELECT TABLE_NAME FROM information_schema.tables WHERE TABLE_SCHEMA = %s AND TABLE_NAME LIKE %s "
                    "AND CREATE_TIME < DATE_SUB(NOW(), INTERVAL %s HOUR)", (cfg.sr_db, r"%\_\_SYNC\_STG%", int(older_than_hours)))
        names = [r[0] for r in cur.fetchall()]
        c.close()
    except Exception:
        return 0
    for t in names:
        try:
            x = sr_connect(cfg)
            x._read_timeout = 30
            x.cursor().execute(f"DROP TABLE IF EXISTS `{cfg.sr_db}`.`{t}`")
            x.close()
            n += 1
        except Exception:
            pass
    return n


def _ensure_sync_columns() -> None:
    """v5.1 columns of DG_SOURCE_SYNC (idempotent)."""
    adds = {"LAST_SOURCE": "VARCHAR2(16)", "LAST_DETAIL": "VARCHAR2(2000)", "SS_ROWS": "NUMBER", "NEED_INFO": "VARCHAR2(2000)",
            "SS_BUDGET_ROWS": "NUMBER", "GROUPS": "VARCHAR2(64)", "KEY_COLUMNS": "VARCHAR2(400)"}
    with core.ora() as c:
        cur = c.cursor()
        cur.execute("SELECT COLUMN_NAME FROM USER_TAB_COLUMNS WHERE TABLE_NAME = 'DG_SOURCE_SYNC'")
        have = {r[0] for r in cur.fetchall()}
        for col, typ in adds.items():
            if col not in have:
                cur.execute(f"ALTER TABLE DG_SOURCE_SYNC ADD ({col} {typ})")


def run_source_sync_batch(
    cfg=None,
    *,
    tables: Optional[List[str]] = None,
    modes: Optional[List[str]] = None,
    groups: Optional[List[str]] = None,
    workers: int = 4,
    triggered_by: str = "SCHEDULE",
    running_id: Optional[str] = None,
    plan_only: bool = False,
    deadline: Optional[dt.datetime] = None,
    ss_budget_rows: Optional[int] = None,
) -> dict:
    """Run the enabled DG_SOURCE_SYNC entries (optionally only some tables / modes / pipeline groups), record status
    per table and DG_PIPELINE_RUN telemetry. `deadline`: no new table starts after it (they are reported DEFERRED)."""
    from Ora2SrCompiler.cli import Config, ora_connect, sr_connect
    cfg = cfg or core._CFG or Config()
    rid = running_id or f"SYNC_{dt.datetime.now():%Y%m%d_%H%M%S}_{uuid.uuid4().hex[:6]}"
    t0 = time.time()
    _ensure_sync_columns()
    if not plan_only:
        # one sync at a time across processes (studio scheduler, API, bootstrap script)
        with core.ora() as c:
            cur = c.cursor()
            cur.execute("SELECT RUNNING_ID, TRIGGERED_BY FROM DG_PIPELINE_RUN WHERE PHASE = 'SOURCE_SYNC' AND STATUS = 'RUNNING' "
                        "AND STARTED_AT > SYSTIMESTAMP - INTERVAL '14' HOUR AND RUNNING_ID <> :1", [rid])
            busy = cur.fetchone()
        if busy:
            return {"ok": False, "running_id": rid, "status": "BUSY", "total": 0, "counts": {}, "ok_count": 0, "fail_count": 0,
                    "total_rows": 0, "duration_sec": 0, "errors": [],
                    "message": f"Đang có lượt đồng bộ nguồn khác chạy ({busy[0]}, {busy[1]}): bỏ qua, dùng trạng thái hiện có"}
    if not plan_only:
        # 27/11/2026 incident: never start writing while an FE is down; one SQL-text budget per run
        sql_mb = None
        try:
            with core.ora() as c:
                cur = c.cursor()
                cur.execute("SELECT SETTING_VALUE FROM DG_SETTING WHERE SETTING_KEY = 'SOURCE_SYNC_SQL_MAX_MB'")
                r = cur.fetchone()
                sql_mb = int(r[0]) if r and (r[0] or "").strip().isdigit() else None
        except Exception:
            pass
        _ssl.set_sql_budget(sql_mb)
        try:
            sc0 = sr_connect(cfg)
            try:
                fe_ok, fe_msg = _ssl.fe_health(sc0.cursor())
            finally:
                sc0.close()
        except Exception as e:  # noqa: BLE001
            fe_ok, fe_msg = False, f"không kết nối được StarRocks: {str(e)[:200]}"
        if not fe_ok:
            return {"ok": False, "running_id": rid, "status": "FE_UNHEALTHY", "total": 0, "counts": {}, "ok_count": 0,
                    "fail_count": 0, "total_rows": 0, "duration_sec": 0, "errors": [fe_msg],
                    "message": f"Cụm StarRocks chưa khỏe ({fe_msg}): không đồng bộ nguồn, không ghi gì"}
        _drop_old_staging(cfg)
    with core.ora() as c:
        cur = c.cursor()
        sql = ("SELECT TABLE_NAME, SYNC_MODE, SOURCE_CATALOG, DATE_COLUMN, NVL(WINDOW_DAYS, 3), SS_BUDGET_ROWS, GROUPS, KEY_COLUMNS, "
               "NVL(SS_ROWS, SS_EST_ROWS) "
               "FROM DG_SOURCE_SYNC WHERE ENABLED = 'Y'")
        binds: Dict[str, Any] = {}
        if tables:
            t_list = sorted({t.strip().upper() for t in tables if t and t.strip()})
            sql += " AND UPPER(TABLE_NAME) IN (" + ",".join(f":t{i}" for i in range(len(t_list))) + ")"
            binds.update({f"t{i}": v for i, v in enumerate(t_list)})
        if modes:
            m_list = sorted({m.strip().upper() for m in modes if m and m.strip()})
            sql += " AND UPPER(SYNC_MODE) IN (" + ",".join(f":m{i}" for i in range(len(m_list))) + ")"
            binds.update({f"m{i}": v for i, v in enumerate(m_list)})
        sql += " ORDER BY PRIORITY ASC, NVL(SS_EST_ROWS, 0) ASC, TABLE_NAME ASC"
        cur.execute(sql, binds)
        jobs = [{"table": r[0], "mode": r[1], "catalog": r[2] or "SINGLESTORE", "date_col": r[3], "window": int(r[4] or 3),
                 "budget": r[5], "groups": r[6] or "", "keys": r[7], "ss_est": r[8]} for r in cur.fetchall()]
        if groups:
            gset = {g.strip().upper() for g in groups}
            jobs = [j for j in jobs if not j["groups"] or gset & set(j["groups"].upper().split(","))]
        # 27/11/2026: DG_SETTING SOURCE_SYNC_MODE = SAMPLE -> every table gets sample data only (the per-table modes
        # FULL / PARTITION / INCREMENTAL stay configured for later); SOURCE_SYNC_SAMPLE_ROWS = rows per table
        g_mode, g_rows = None, None
        try:
            cur.execute("SELECT SETTING_KEY, SETTING_VALUE FROM DG_SETTING WHERE SETTING_KEY IN ('SOURCE_SYNC_MODE', 'SOURCE_SYNC_SAMPLE_ROWS')")
            st_map = {k: (v or "").strip() for k, v in cur.fetchall()}
            g_mode = (st_map.get("SOURCE_SYNC_MODE") or "").upper() or None
            g_rows = int(st_map["SOURCE_SYNC_SAMPLE_ROWS"]) if (st_map.get("SOURCE_SYNC_SAMPLE_ROWS") or "").isdigit() else None
        except Exception:
            pass
        if g_mode == "SAMPLE":
            for j in jobs:
                j["mode"] = "SAMPLE"
                j["sample_rows"] = g_rows
        if not plan_only:
            cur.execute("INSERT INTO DG_PIPELINE_RUN (RUNNING_ID, PIPELINE_GROUP, PHASE, STATUS, TOTAL_ITEMS, TRIGGERED_BY, MESSAGE) "
                        "VALUES (:1, 'SOURCE_SYNC', 'SOURCE_SYNC', 'RUNNING', :2, :3, :4)",
                        [rid, len(jobs), triggered_by[:120], f"Đồng bộ {len(jobs)} bảng nguồn"])
        c.commit()

    # which partitions do the models need (once per batch)
    part_tabs = {j["table"].upper(): j["date_col"].upper() for j in jobs if (j["mode"] or "").upper() in ("PARTITION", "SS_WINDOW") and j["date_col"]}
    needs: Dict[str, Any] = {}
    if part_tabs:
        try:
            oc = ora_connect(cfg)
            oc.call_timeout = 600000
            sc = sr_connect(cfg)
            try:
                needs = _needs.analyse(oc, sc, part_tabs)
            finally:
                oc.close()
                sc.close()
        except Exception as e:  # noqa: BLE001
            LOG.warning("partition needs analysis failed, syncing partitioned tables in full: %s", e)

    counts = {"OK": 0, "UNCHANGED": 0, "SAMPLE": 0, "PARTIAL": 0, "DEFERRED": 0, "ERROR": 0, "PLAN": 0}
    total_rows = 0
    errors: List[str] = []
    results: List[dict] = []
    lock = threading.Lock()

    def _run_one(j: dict):
        if not plan_only:
            try:
                with core.ora() as c1:
                    c1.cursor().execute("UPDATE DG_SOURCE_SYNC SET LAST_SYNC_STATUS = 'RUNNING', UPDATED_AT = SYSTIMESTAMP "
                                        "WHERE UPPER(TABLE_NAME) = :1", [j["table"].upper()])
                    c1.commit()
            except Exception:
                pass
        stop_why = None if plan_only else _ssl.halted()
        if deadline and dt.datetime.now() >= deadline:
            res = {"ok": False, "table": j["table"].upper(), "mode": j["mode"], "rows": 0, "status": "DEFERRED",
                   "detail": "quá giờ cho phép của lượt đồng bộ", "duration_sec": 0}
        elif stop_why:
            res = {"ok": False, "table": j["table"].upper(), "mode": j["mode"], "rows": 0, "status": "DEFERRED",
                   "detail": stop_why, "duration_sec": 0}
        else:
            res = sync_one_table(cfg, j["table"], sync_mode=j["mode"], source_catalog=j["catalog"], date_column=j["date_col"],
                                 window_days=j["window"], need=needs.get(j["table"].upper()),
                                 ss_budget_rows=ss_budget_rows or j["budget"], plan_only=plan_only, key_columns=j["keys"],
                                 sample_rows=j.get("sample_rows"), ss_est_rows=j.get("ss_est"))
        nd = needs.get(j["table"].upper())
        if not plan_only:
            try:
                with core.ora() as c2:
                    st = res["status"]
                    c2.cursor().execute(
                        "UPDATE DG_SOURCE_SYNC SET LAST_SYNC_AT = SYSTIMESTAMP, LAST_SYNC_STATUS = :1, LAST_SYNC_ROWS = :2, "
                        "SR_ROWS = CASE WHEN :3 IN ('OK','UNCHANGED','PARTIAL','SAMPLE') THEN :4 ELSE SR_ROWS END, LAST_SYNC_SEC = :5, "
                        "LAST_ERROR = :6, LAST_SOURCE = :7, LAST_DETAIL = :8, SS_ROWS = NVL(:9, SS_ROWS), NEED_INFO = :10, "
                        "UPDATED_AT = SYSTIMESTAMP WHERE UPPER(TABLE_NAME) = :11",
                        [st, int(res.get("loaded") or 0), st, int(res.get("rows") or 0), res.get("duration_sec"),
                         (res.get("error") or "")[:1900] or None, res.get("source"), (res.get("detail") or res.get("error") or "")[:1990],
                         res.get("ss_rows"), (json.dumps(nd.as_dict(), ensure_ascii=False)[:1990] if nd is not None else res.get("need")),
                         j["table"].upper()])
                    c2.commit()
            except Exception as ex:  # noqa: BLE001
                LOG.warning("DG_SOURCE_SYNC update failed for %s: %s", j["table"], ex)
        return res

    if jobs:
        with ThreadPoolExecutor(max_workers=max(1, min(workers, len(jobs)))) as ex:
            for fut in as_completed([ex.submit(_run_one, j) for j in jobs]):
                r = fut.result()
                with lock:
                    results.append(r)
                    counts[r["status"]] = counts.get(r["status"], 0) + 1
                    total_rows += int(r.get("loaded") or 0)
                    if r["status"] in ("ERROR", "DEFERRED", "PARTIAL"):
                        errors.append(f"{r['table']}: {(r.get('error') or r.get('detail') or '')[:140]}")

    dur = round(time.time() - t0, 2)
    bad = counts["ERROR"] + counts["DEFERRED"] + counts["PARTIAL"]
    status = "OK" if bad == 0 else ("PARTIAL" if (counts["OK"] + counts["UNCHANGED"] + counts["SAMPLE"]) > 0 else "ERROR")
    msg = (f"{counts['OK']} bảng nạp mới, {counts['UNCHANGED']} đã khớp, {counts['SAMPLE']} dữ liệu mẫu, {counts['PARTIAL']} nạp một phần, "
           f"{counts['DEFERRED']} hoãn, {counts['ERROR']} lỗi / {len(jobs)} bảng ({total_rows:,} dòng) trong {dur}s"
           + ("" if plan_only else f"; {_ssl.sql_mb_used()} MB câu lệnh SQL"))
    if not plan_only:
        with core.ora() as c3:
            c3.cursor().execute(
                "UPDATE DG_PIPELINE_RUN SET STATUS = :1, FINISHED_AT = SYSTIMESTAMP, DURATION_SEC = :2, OK_ITEMS = :3, "
                "FAIL_ITEMS = :4, SKIP_ITEMS = :5, TOTAL_ROWS = :6, MESSAGE = :7 WHERE RUNNING_ID = :8 AND PHASE = 'SOURCE_SYNC'",
                [status, dur, counts["OK"] + counts["UNCHANGED"], counts["ERROR"], counts["DEFERRED"] + counts["PARTIAL"],
                 total_rows, (msg + ("; " + "; ".join(errors[:3]) if errors else ""))[:1950], rid])
            c3.commit()
    return {"ok": bad == 0, "running_id": rid, "status": status, "total": len(jobs), "counts": counts,
            "ok_count": counts["OK"] + counts["UNCHANGED"], "fail_count": counts["ERROR"], "total_rows": total_rows,
            "duration_sec": dur, "message": msg, "errors": errors[:40],
            "results": sorted(results, key=lambda r: r["table"]) if plan_only else None}


# ---------------------------------------------------------------- REST API Routes (/api/studio/dg/sync/*)
@route("GET", "/sync/tables")
def list_sync_tables(ctx):
    q = ctx.arg("q").upper()
    mode = ctx.arg("mode").upper()
    st = ctx.arg("status").upper()
    _ensure_sync_columns()
    with core.ora() as c:
        rows = core.fetch(
            c.cursor(),
            "SELECT TABLE_NAME, SYNC_MODE, SOURCE_CATALOG, DATE_COLUMN, WINDOW_DAYS, SS_EST_ROWS, NVL(SS_ROWS, SS_EST_ROWS) SS_ROWS, "
            "SR_ROWS, ENABLED, PRIORITY, GROUPS, LAST_SYNC_AT, LAST_SYNC_STATUS, LAST_SYNC_ROWS, LAST_SYNC_SEC, LAST_ERROR, "
            "LAST_SOURCE, LAST_DETAIL FROM DG_SOURCE_SYNC WHERE ENABLED = 'Y' ORDER BY PRIORITY ASC, TABLE_NAME ASC",
        )
    summary = {"total": len(rows), "ok": 0, "unchanged": 0, "partial": 0, "deferred": 0, "error": 0, "running": 0,
               "sample": 0, "pending": 0, "by_mode": {}}
    out = []
    for r in rows:
        m = (r.get("sync_mode") or "").upper()
        summary["by_mode"][m] = summary["by_mode"].get(m, 0) + 1
        ls = (r.get("last_sync_status") or "").upper()
        key = {"OK": "ok", "UNCHANGED": "unchanged", "PARTIAL": "partial", "DEFERRED": "deferred", "ERROR": "error",
               "RUNNING": "running", "SAMPLE": "sample"}.get(ls, "pending")
        summary[key] += 1
        if q and q not in (r.get("table_name") or "").upper():
            continue
        if mode and m != mode:
            continue
        if st and (ls or "PENDING") != st:
            continue
        out.append(r)
    return {"ok": True, "summary": summary, "items": out, "can_run": ctx.ident.can("job.run")}


@route("POST", "/sync/run", tier="DE")
def trigger_sync(ctx):
    tables = ctx.body.get("tables")
    if isinstance(tables, str):
        tables = [x.strip().upper() for x in tables.split(",") if x.strip()]
    modes = ctx.body.get("modes")
    workers = ctx.int_arg("workers", 4, 1, 8)
    jid = ctx.state.try_create_job(
        "SOURCE_SYNC",
        {"views": tables or ["ALL_SOURCES"], "requested_by": ctx.user},
        conflict=lambda j: j.get("kind") in ("SOURCE_SYNC", "DAILY_PIPELINE"),
    )
    if jid is None:
        raise ApiError(409, "Đang có tiến trình đồng bộ bảng nguồn chạy. Vui lòng đợi hoàn tất.")
    ctx.state.audit(ctx.ident, "dg.sync.run", job_id=jid, tables=tables or "ALL")

    def _bg():
        try:
            res = run_source_sync_batch(
                ctx.state.cfg, tables=tables, modes=modes, workers=workers, triggered_by=ctx.user, running_id=jid
            )
            ctx.state.finish_job(jid, "SUCCESS" if res["ok"] else "PARTIAL", result=res)
        except Exception as e:
            LOG.exception("source sync job failed")
            ctx.state.finish_job(jid, "FAIL", error=str(e))

    threading.Thread(target=_bg, daemon=True, name="dg-source-sync").start()
    return {"ok": True, "job_id": jid, "message": "Đã khởi chạy đồng bộ bảng nguồn ở nền."}


@route("GET", "/pipeline/runs")
def list_pipeline_runs(ctx):
    days = ctx.int_arg("days", 7, 1, 90)
    with core.ora() as c:
        rows = core.fetch(
            c.cursor(),
            "SELECT RUN_ID, RUNNING_ID, PIPELINE_GROUP, PHASE, STATUS, STARTED_AT, FINISHED_AT, "
            "DURATION_SEC, TOTAL_ITEMS, OK_ITEMS, FAIL_ITEMS, SKIP_ITEMS, TOTAL_ROWS, TRIGGERED_BY, MESSAGE "
            "FROM DG_PIPELINE_RUN WHERE STARTED_AT >= SYSTIMESTAMP - NUMTODSINTERVAL(:1, 'DAY') "
            "ORDER BY STARTED_AT DESC FETCH FIRST 300 ROWS ONLY",
            [days],
        )
    return {"ok": True, "items": rows}


@route("GET", "/pipeline/summary")
def pipeline_summary(ctx):
    """Overview of the daily chain (ALL = source sync + DD + BR_T1 + BR), the per-group manual lanes, schedules and runs."""
    with core.ora() as c:
        cur = c.cursor()
        grp_rows = core.fetch(
            cur,
            "SELECT NVL(UPPER(PIPELINE_GROUP), 'CUSTOM') grp, COUNT(*) total, "
            "SUM(CASE WHEN PUBLISH_TARGET IS NOT NULL THEN 1 ELSE 0 END) reports, "
            "SUM(CASE WHEN HIST_TARGET IS NOT NULL THEN 1 ELSE 0 END) hists, "
            "SUM(CASE WHEN UPPER(EXEC_MODE) = 'PARTITION_LOOP' THEN 1 ELSE 0 END) pv_loops, "
            "SUM(CASE WHEN UPPER(MATERIALIZATION) = 'INCREMENTAL' THEN 1 ELSE 0 END) incrementals "
            "FROM DG_SQL_MODEL WHERE IS_ACTIVE = 'Y' GROUP BY NVL(UPPER(PIPELINE_GROUP), 'CUSTOM')",
        )
        scheds = core.fetch(
            cur,
            "SELECT JOB_CODE, JOB_TYPE, TARGET, CRON_EXPR, ENABLED, LAST_RUN_AT, LAST_STATUS, LAST_MESSAGE "
            "FROM DG_SCHEDULE WHERE JOB_TYPE IN ('SOURCE_SYNC', 'PIPELINE') ORDER BY JOB_CODE",
        )
        recent = core.fetch(
            cur,
            "SELECT RUN_ID, RUNNING_ID, PIPELINE_GROUP, PHASE, STATUS, STARTED_AT, FINISHED_AT, "
            "DURATION_SEC, TOTAL_ITEMS, OK_ITEMS, FAIL_ITEMS, SKIP_ITEMS, TOTAL_ROWS, TRIGGERED_BY, MESSAGE "
            "FROM DG_PIPELINE_RUN ORDER BY STARTED_AT DESC FETCH FIRST 80 ROWS ONLY",
        )
        sync_cnt = core.fetch(
            cur,
            "SELECT NVL(LAST_SYNC_STATUS, 'PENDING') st, COUNT(*) cnt, NVL(SUM(SR_ROWS), 0) rows_sr "
            "FROM DG_SOURCE_SYNC WHERE ENABLED = 'Y' GROUP BY NVL(LAST_SYNC_STATUS, 'PENDING')",
        )
    groups = {r["grp"]: r for r in grp_rows}
    agg = {"grp": "ALL"}
    for g in ("DD", "BR_T1", "BR"):
        for k, v in (groups.get(g) or {}).items():
            if k != "grp":
                agg[k] = int(agg.get(k, 0) or 0) + int(v or 0)
    groups["ALL"] = agg
    return {
        "ok": True,
        "groups": groups,
        "schedules": scheds,
        "recent_runs": recent,
        "source_sync_counts": {r["st"]: {"count": r["cnt"], "rows": r["rows_sr"]} for r in sync_cnt},
        "can_run": ctx.ident.can("job.run"),
    }


@route("POST", "/pipeline/run", tier="DE")
def trigger_pipeline(ctx):
    pgrp = (ctx.body.get("pipeline_group") or "ALL").strip().upper()
    if pgrp not in ("DD", "BR_T1", "BR", "ALL"):
        raise ApiError(400, "Nhóm luồng không hợp lệ (chỉ hỗ trợ DD, BR_T1, BR, ALL).")
    sync_first = bool(ctx.body.get("sync_sources", pgrp == "ALL"))
    workers = ctx.int_arg("workers", 8, 1, 12)
    jid = ctx.state.try_create_job(
        "DAILY_PIPELINE",
        {"views": [f"PIPELINE:{pgrp}"], "pipeline_group": pgrp, "requested_by": ctx.user},
        conflict=lambda j: j.get("kind") in ("DAILY_PIPELINE", "SOURCE_SYNC"),
    )
    if jid is None:
        raise ApiError(409, "Đang có một luồng hằng ngày hoặc lượt đồng bộ nguồn chạy. Vui lòng đợi hoàn tất.")
    ctx.state.audit(ctx.ident, "dg.pipeline.run", job_id=jid, pipeline_group=pgrp, sync_sources=sync_first)

    def _bg():
        from Ora2SrCompiler.daily_runner import run_daily_pipeline
        try:
            res = run_daily_pipeline(
                ctx.state.cfg,
                pipeline_group=pgrp,
                workers=workers,
                triggered_by=ctx.user,
                sync_sources=sync_first,
                running_id=jid,
                progress_cb=lambda ev: ctx.state.update_job_progress(jid, ev),
            )
            ctx.state.finish_job(jid, "SUCCESS" if res.get("ok") else "PARTIAL", result=res)
        except Exception as e:
            LOG.exception("daily pipeline %s failed", pgrp)
            ctx.state.finish_job(jid, "FAIL", error=str(e))

    threading.Thread(target=_bg, daemon=True, name=f"dg-pipe-{pgrp}").start()
    return {"ok": True, "job_id": jid, "pipeline_group": pgrp, "message": f"Đã khởi chạy luồng hằng ngày {pgrp}."}


# ---------------------------------------------------------------- one-time / repair copy of the history tables
HIST_PARTITION_COLS = {
    "REPORT_DETAIL_KPI_MOBILE_HH_HIST": "MO_KEY",
    "REPORT_DETAIL_KPI_BROADBAND_HIST": "THANG",
    "REPORT_DETAIL_KPI_MOBILE_HIST": "MO_KEY",
}


def backfill_history_from_ss(cfg=None, *, tables: Optional[List[str]] = None, keys_before: Optional[str] = None,
                             triggered_by: str = "MANUAL") -> dict:
    """Copy the SingleStore history tables (PR_SYNC_HIS targets) to StarRocks month by month, every month verified by
    row count. Only months whose counts differ are copied, so it can be re-run. keys_before ('YYYYMM'): copy only
    older months, e.g. to leave the current month to the daily pipeline. Recorded as phase HIST_BACKFILL (a scheduled
    pipeline waits while it runs)."""
    from Ora2SrCompiler.cli import Config
    cfg = cfg or core._CFG or Config()
    rid = f"HISTBF_{dt.datetime.now():%Y%m%d_%H%M%S}"
    todo = [t for t in HIST_PARTITION_COLS if not tables or t in {x.upper() for x in tables}]
    _ssl.set_sql_budget(None)   # same SQL-text budget / FE gate as a sync run (27/11/2026 incident)
    with core.ora() as c:
        c.cursor().execute("INSERT INTO DG_PIPELINE_RUN (RUNNING_ID, PIPELINE_GROUP, PHASE, STATUS, TOTAL_ITEMS, TRIGGERED_BY, MESSAGE) "
                           "VALUES (:1, 'HIST', 'HIST_BACKFILL', 'RUNNING', :2, :3, :4)",
                           [rid, len(todo), triggered_by[:120], "Chép lại lịch sử từ SingleStore: " + ", ".join(todo)])
        c.commit()
    t0 = time.time()
    out: Dict[str, dict] = {}
    try:
        for t in todo:
            need = None
            if keys_before:
                class _Before:          # every key older than keys_before
                    full = False
                    full_by: set = set()

                    @staticmethod
                    def select(existing, _distinct=None):
                        return {k for k in existing if _needs.sort_key(k) < _needs.sort_key(keys_before)}, 0

                    @staticmethod
                    def as_dict():
                        return {"before": keys_before}
                need = _Before()
            out[t] = sync_one_table(cfg, t, sync_mode="PARTITION", date_column=HIST_PARTITION_COLS[t], window_days=0 if keys_before else 1,
                                    need=need, ss_budget_rows=5_000_000_000)
    finally:
        bad = [k for k, v in out.items() if v.get("status") not in ("OK", "UNCHANGED")] + [t for t in todo if t not in out]
        msg = "; ".join(f"{k}: {v.get('status')} {(v.get('detail') or v.get('error') or '')[:120]}" for k, v in out.items())
        with core.ora() as c:
            c.cursor().execute("UPDATE DG_PIPELINE_RUN SET STATUS = :1, FINISHED_AT = SYSTIMESTAMP, DURATION_SEC = :2, OK_ITEMS = :3, "
                               "FAIL_ITEMS = :4, TOTAL_ROWS = :5, MESSAGE = :6 WHERE RUNNING_ID = :7 AND PHASE = 'HIST_BACKFILL'",
                               ["OK" if not bad else "PARTIAL", round(time.time() - t0, 1), len(todo) - len(bad), len(bad),
                                sum(int(v.get("loaded") or 0) for v in out.values()), msg[:1950], rid])
            c.commit()
    return {"ok": not bad, "running_id": rid, "tables": out}
