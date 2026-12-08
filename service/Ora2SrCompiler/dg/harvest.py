"""Metadata harvest of the lake: every table / view of the StarRocks database, its columns and size, compared with the
previous harvest -> NEW / CHANGED (columns added, removed, retyped) / DROPPED. Runs on DG_SCHEDULE (HARVEST_LAKE,
default 05:30 daily) or on demand. It only writes its own tables (DG_HARVEST_*); registering a discovered table in the
catalog stays a governed proposal made from the screen.
"""
from __future__ import annotations

import datetime as dt
import hashlib
import re
import threading
import time

from . import core
from .core import ApiError, route

TECH_RE = re.compile(r"^(TBENGEN_|_|TMP_|TEMP_)|(_TMP|_TEMP|_BK\d*|_BAK\d*|_BACKUP|_OLD|_TEST|_COPY)(_\d+)?$|_BK_?\d{6,8}$", re.I)
KEEP_NEW_DAYS = 7
_RUN_LOCK = threading.Lock()


def _hash(cols) -> str:
    return hashlib.sha1("|".join(f"{c}:{t}" for c, t, _, _ in cols).encode("utf-8")).hexdigest()


def run_harvest(by: str, db: str = "") -> dict:
    if not _RUN_LOCK.acquire(blocking=False):
        raise ApiError(409, "Đang có một lần thu thập metadata chạy, hãy đợi nó xong.")
    t0 = time.time()
    run_id = None
    try:
        with core.ora(600000) as c:
            cur = c.cursor()
            rid = cur.var(int)
            cur.execute("INSERT INTO DG_HARVEST_RUN (RUN_BY, STATUS) VALUES (:1, 'RUNNING') RETURNING RUN_ID INTO :2", [by, rid])
            run_id = rid.getvalue()[0]
            c.commit()
            db = db or core._CFG.sr_db
            with core.sr(db) as sc:
                s = sc.cursor()
                s.execute("SELECT TABLE_NAME, TABLE_TYPE, CREATE_TIME, UPDATE_TIME, TABLE_ROWS, DATA_LENGTH"
                          " FROM information_schema.tables WHERE TABLE_SCHEMA = %s", (db,))
                tables = {str(r[0]).upper(): r for r in s.fetchall()}
                s.execute("SELECT TABLE_NAME, COLUMN_NAME, COLUMN_TYPE, ORDINAL_POSITION, COLUMN_COMMENT"
                          " FROM information_schema.columns WHERE TABLE_SCHEMA = %s ORDER BY TABLE_NAME, ORDINAL_POSITION", (db,))
                cols = {}
                for t, cn, ty, pos, cm in s.fetchall():
                    cols.setdefault(str(t).upper(), []).append((str(cn).upper(), str(ty), int(pos or 0), (cm or "")[:1000]))
                s.close()
            cur.execute("SELECT TABLE_NAME, COL_HASH, STATUS, FIRST_SEEN, CHANGED_AT FROM DG_HARVEST_TABLE")
            old = {r[0]: r for r in cur.fetchall()}
            baseline = not old
            now = dt.datetime.now()
            changed_cols = {}
            if old:
                need = [t for t in tables if t in old and old[t][1] != _hash(cols.get(t, []))]
                for i in range(0, len(need), 500):
                    part = need[i:i + 500]
                    binds = {f"t{k}": v for k, v in enumerate(part)}
                    cur.execute(f"SELECT TABLE_NAME, COLUMN_NAME, DATA_TYPE FROM DG_HARVEST_COLUMN WHERE TABLE_NAME IN ({', '.join(':' + k for k in binds)})", binds)
                    for t, cn, ty in cur.fetchall():
                        changed_cols.setdefault(t, {})[cn] = ty
            up_rows, col_tables, n_new, n_chg = [], [], 0, 0
            for t, r in tables.items():
                cl = cols.get(t, [])
                h = _hash(cl)
                prev = old.get(t)
                note, status, first, chg_at = None, "ACTIVE", (prev[3] if prev else now), (prev[4] if prev else None)
                if prev is None or prev[2] == "DROPPED":
                    status = "ACTIVE" if baseline else "NEW"
                    first, chg_at = now, (None if baseline else now)
                    n_new += 0 if baseline else 1
                    col_tables.append(t)
                elif prev[1] != h:
                    before = changed_cols.get(t, {})
                    after = {c: ty for c, ty, _, _ in cl}
                    add = [c for c in after if c not in before]
                    rem = [c for c in before if c not in after]
                    mod = [c for c in after if c in before and before[c] != after[c]]
                    parts = []
                    if add:
                        parts.append("Thêm cột: " + ", ".join(add[:20]) + ("…" if len(add) > 20 else ""))
                    if rem:
                        parts.append("Bỏ cột: " + ", ".join(rem[:20]) + ("…" if len(rem) > 20 else ""))
                    if mod:
                        parts.append("Đổi kiểu: " + ", ".join(f"{c} {before[c]}→{after[c]}" for c in mod[:10]))
                    note = "; ".join(parts)[:4000] or "Cấu trúc cột thay đổi"
                    status, chg_at = "CHANGED", now
                    n_chg += 1
                    col_tables.append(t)
                else:
                    status = prev[2] if prev[2] in ("NEW", "CHANGED") and chg_at and (now - chg_at).days < KEEP_NEW_DAYS else "ACTIVE"
                up_rows.append({"b_t": t, "b_sch": db, "b_ty": "VIEW" if "VIEW" in str(r[1]).upper() else "TABLE", "b_n": len(cl),
                                "b_rows": int(r[4]) if r[4] is not None else None, "b_bytes": int(r[5]) if r[5] is not None else None,
                                "b_cr": r[2], "b_upd": r[3], "b_h": h, "b_first": first, "b_now": now, "b_chg": chg_at, "b_st": status,
                                "b_note": note, "b_tech": "Y" if TECH_RE.search(t) else "N"})
            cur.executemany(
                "MERGE INTO DG_HARVEST_TABLE d USING (SELECT :b_t TABLE_NAME FROM DUAL) s ON (d.TABLE_NAME = s.TABLE_NAME)"
                " WHEN MATCHED THEN UPDATE SET SCHEMA_NAME = :b_sch, OBJ_TYPE = :b_ty, N_COLS = :b_n, ROW_COUNT = :b_rows, DATA_BYTES = :b_bytes,"
                " SR_CREATED = :b_cr, SR_UPDATED = :b_upd, COL_HASH = :b_h, LAST_SEEN = :b_now, CHANGED_AT = :b_chg, STATUS = :b_st,"
                " CHANGE_NOTE = NVL(:b_note, CASE WHEN :b_st = 'CHANGED' THEN d.CHANGE_NOTE END), TECHNICAL = :b_tech"
                " WHEN NOT MATCHED THEN INSERT (TABLE_NAME, SCHEMA_NAME, OBJ_TYPE, N_COLS, ROW_COUNT, DATA_BYTES, SR_CREATED, SR_UPDATED,"
                " COL_HASH, FIRST_SEEN, LAST_SEEN, CHANGED_AT, STATUS, CHANGE_NOTE, TECHNICAL)"
                " VALUES (:b_t, :b_sch, :b_ty, :b_n, :b_rows, :b_bytes, :b_cr, :b_upd, :b_h, :b_first, :b_now, :b_chg, :b_st, :b_note, :b_tech)", up_rows, batcherrors=False)
            gone = [t for t, r in old.items() if t not in tables and r[2] != "DROPPED"]
            if gone:
                cur.executemany("UPDATE DG_HARVEST_TABLE SET STATUS = 'DROPPED', CHANGED_AT = :2, CHANGE_NOTE = 'Không còn trên kho'"
                                " WHERE TABLE_NAME = :1", [[t, now] for t in gone])
            for i in range(0, len(col_tables), 300):
                part = col_tables[i:i + 300]
                cur.executemany("DELETE FROM DG_HARVEST_COLUMN WHERE TABLE_NAME = :1", [[t] for t in part])
                data = [[t, cn, ty, pos, cm or None] for t in part for cn, ty, pos, cm in cols.get(t, [])]
                for j in range(0, len(data), 5000):
                    cur.executemany("INSERT INTO DG_HARVEST_COLUMN (TABLE_NAME, COLUMN_NAME, DATA_TYPE, POS, COL_COMMENT)"
                                    " VALUES (:1, :2, :3, :4, :5)", data[j:j + 5000])
                c.commit()
            msg = (f"Lần đầu: ghi nhận {len(tables)} bảng/view làm mốc" if baseline else
                   f"{len(tables)} bảng/view; mới {n_new}, đổi cấu trúc {n_chg}, đã xóa {len(gone)}")
            cur.execute("UPDATE DG_HARVEST_RUN SET FINISHED_AT = SYSTIMESTAMP, STATUS = 'OK', N_TABLES = :1, N_NEW = :2, N_CHANGED = :3,"
                        " N_DROPPED = :4, MESSAGE = :5 WHERE RUN_ID = :6", [len(tables), n_new, n_chg, len(gone), msg, run_id])
            c.commit()
            if n_new or n_chg or gone:
                for role in ("ADMIN", "VNPT_STEWARD"):
                    core.notify(c, role=role, kind="HARVEST", title="Kho dữ liệu có thay đổi cấu trúc",
                                body=msg + ". Xem ở Danh mục dữ liệu > Thu thập metadata.", link_kind="page", link_id="harvest", actor=by)
        return {"ok": True, "run_id": run_id, "tables": len(tables), "new": n_new, "changed": n_chg, "dropped": len(gone),
                "baseline": baseline, "seconds": round(time.time() - t0, 1), "message": msg}
    except ApiError:
        raise
    except Exception as e:
        core.LOG.exception("harvest failed")
        if run_id:
            try:
                with core.ora() as c:
                    c.cursor().execute("UPDATE DG_HARVEST_RUN SET FINISHED_AT = SYSTIMESTAMP, STATUS = 'ERROR', MESSAGE = :1 WHERE RUN_ID = :2",
                                       [str(e)[:2000], run_id])
                    c.commit()
            except Exception:
                pass
        raise ApiError(500, "Thu thập metadata lỗi: " + str(e)[:300])
    finally:
        _COUNTS.clear()
        _REG_CACHE.clear()
        _RUN_LOCK.release()


REGISTRY =("SELECT ASSET_FQN fqn FROM DG_ASSET UNION SELECT UPPER(TRIM(I_LAKE_NAME)) FROM TBL_TABLE_DICTIONARY"
            " UNION SELECT UPPER(TRIM(LAKE_TABLE_NAME)) FROM METADATA_TABLE UNION SELECT UPPER(TRIM(VIEW_ID)) FROM METADATA_VIEW")


# 20261201: cache the 4-registry set (~950 rows, ~5ms) and filter in Python instead of Oracle NOT IN (UNION) (~440ms).
_REG_CACHE = core.TTL(60, stale=86400 * 30)
_COUNTS = core.TTL(60, stale=86400 * 30)


def _registry() -> set:
    def load():
        with core.ora() as c:
            cur = c.cursor()
            cur.arraysize = 2000
            cur.execute(REGISTRY)
            return {r[0] for r in cur if r[0]}
    return _REG_CACHE.get("r", load)


def _counts():
    reg = _registry()
    with core.ora() as c:                         # own connection: a background reload outlives the request
        cur = c.cursor()
        cur.arraysize = 5000
        cur.execute("SELECT TABLE_NAME, STATUS, TECHNICAL FROM DG_HARVEST_TABLE")
        counts = {}
        unreg = 0
        for name, st, tech in cur:
            e = counts.setdefault(st, {"all": 0, "technical": 0})
            e["all"] += 1
            if tech == "Y":
                e["technical"] += 1
            elif st != "DROPPED" and name not in reg:
                unreg += 1
        return counts, unreg


@route("GET", "/harvest/status")
def status(ctx):
    counts, unreg = _COUNTS.get("c", _counts)     # before taking the request's connection (pool of 6)
    with core.ora() as c:
        cur = c.cursor()
        runs = core.fetch(cur, "SELECT RUN_ID, STARTED_AT, FINISHED_AT, RUN_BY, STATUS, N_TABLES, N_NEW, N_CHANGED, N_DROPPED, MESSAGE"
                               " FROM DG_HARVEST_RUN ORDER BY RUN_ID DESC FETCH FIRST 10 ROWS ONLY")
        sched = core.fetch(cur, "SELECT JOB_CODE, CRON_EXPR, ENABLED, LAST_RUN_AT, LAST_STATUS, LAST_MESSAGE FROM DG_SCHEDULE WHERE JOB_TYPE = 'HARVEST'")
    return {"ok": True, "runs": runs, "counts": counts, "unregistered": unreg, "schedule": sched[0] if sched else None,
            "running": _RUN_LOCK.locked(), "can_run": ctx.steward}


@route("GET", "/harvest/changes")
def changes(ctx):
    kind = ctx.arg("kind", "new")
    where = {"new": "STATUS = 'NEW'", "changed": "STATUS = 'CHANGED'", "dropped": "STATUS = 'DROPPED'",
             "unregistered": "STATUS <> 'DROPPED'"}.get(kind)
    if not where:
        raise ApiError(400, "Loại không hợp lệ.")
    binds = {}
    if ctx.arg("technical") != "1":
        where += " AND TECHNICAL = 'N'"
    q = ctx.arg("q").upper()
    if q:
        where += " AND TABLE_NAME LIKE :q"
        binds["q"] = "%" + q + "%"
    size, page = ctx.int_arg("size", 50, 10, 200), ctx.int_arg("page", 1, 1, 10000)
    if kind == "unregistered":
        reg = _registry()
        with core.ora() as c:
            cur = c.cursor()
            cur.arraysize = 5000
            all_rows = core.fetch(cur, "SELECT TABLE_NAME, OBJ_TYPE, N_COLS, ROW_COUNT, DATA_BYTES, SR_UPDATED, FIRST_SEEN, CHANGED_AT, STATUS,"
                                       " CHANGE_NOTE, TECHNICAL, REGISTER_FLAG, REGISTER_BY FROM DG_HARVEST_TABLE h WHERE " + where +
                                  " ORDER BY NVL(CHANGED_AT, FIRST_SEEN) DESC, TABLE_NAME", binds)
        filtered = [r for r in all_rows if r["table_name"] not in reg]
        off = (page - 1) * size
        return {"ok": True, "total": len(filtered), "page": page, "size": size, "items": filtered[off:off + size]}
    with core.ora() as c:
        cur = c.cursor()
        cur.execute("SELECT COUNT(*) FROM DG_HARVEST_TABLE h WHERE " + where, binds)
        total = cur.fetchone()[0]
        rows = core.fetch(cur, "SELECT TABLE_NAME, OBJ_TYPE, N_COLS, ROW_COUNT, DATA_BYTES, SR_UPDATED, FIRST_SEEN, CHANGED_AT, STATUS,"
                               " CHANGE_NOTE, TECHNICAL, REGISTER_FLAG, REGISTER_BY FROM DG_HARVEST_TABLE h WHERE " + where +
                          " ORDER BY NVL(CHANGED_AT, FIRST_SEEN) DESC, TABLE_NAME OFFSET :o ROWS FETCH NEXT :n ROWS ONLY",
                          dict(binds, o=(page - 1) * size, n=size))
    return {"ok": True, "total": total, "page": page, "size": size, "items": rows}


@route("GET", "/harvest/table")
def table(ctx):
    t = ctx.arg("name").upper()
    with core.ora() as c:
        cur = c.cursor()
        info = core.fetch(cur, "SELECT * FROM DG_HARVEST_TABLE WHERE TABLE_NAME = :1", [t])
        cols = core.fetch(cur, "SELECT COLUMN_NAME, DATA_TYPE, POS, COL_COMMENT FROM DG_HARVEST_COLUMN WHERE TABLE_NAME = :1 ORDER BY POS", [t])
    if not info:
        raise ApiError(404, "Chưa thu thập bảng này.")
    return {"ok": True, "table": info[0], "columns": cols}


@route("POST", "/harvest/run", tier="DA")
def run_now(ctx):
    ctx.need_steward("chạy thu thập metadata")
    if _RUN_LOCK.locked():
        raise ApiError(409, "Đang có một lần thu thập chạy.")
    threading.Thread(target=lambda: _safe(ctx.user), daemon=True).start()
    ctx.state.audit(ctx.ident, "harvest.run")
    return {"ok": True, "started": True}


def _safe(by):
    try:
        run_harvest(by)
    except Exception as e:
        core.LOG.warning("harvest: %s", e)


@route("POST", "/harvest/register", tier="DA")
def register(ctx):
    """steward: make discovered tables known to the catalog registry, so their profile can be proposed (proposeAsset)"""
    ctx.need_steward("đăng ký bảng vào danh mục")
    names = [str(x).strip().upper() for x in (ctx.body.get("tables") or []) if str(x).strip()][:200]
    if not names:
        raise ApiError(400, "Chọn bảng cần đăng ký.")
    with core.ora() as c:
        cur = c.cursor()
        cur.executemany("UPDATE DG_HARVEST_TABLE SET REGISTER_FLAG = 'Y', REGISTER_BY = :1, REGISTER_AT = SYSTIMESTAMP"
                        " WHERE TABLE_NAME = :2 AND STATUS <> 'DROPPED'", [[ctx.user, n] for n in names])
        c.commit()
    _REG_CACHE.clear()
    _COUNTS.clear()
    ctx.state.audit(ctx.ident, "harvest.register", tables=names[:50])
    return {"ok": True, "tables": names}


@route("POST", "/harvest/schedule", tier="DA")
def schedule(ctx):
    ctx.need_steward("đổi lịch thu thập metadata")
    from Ora2SrCompiler.studio_auth import validate_cron
    cron = ctx.arg("cron", "30 5 * * *")
    err = validate_cron(cron)
    if err:
        raise ApiError(400, err)
    en = "Y" if ctx.body.get("enabled", True) in (True, "Y", 1, "true") else "N"
    with core.ora() as c:
        c.cursor().execute("UPDATE DG_SCHEDULE SET CRON_EXPR = :1, ENABLED = :2, UPDATED_USER = :3, UPDATED_TIME = SYSTIMESTAMP"
                           " WHERE JOB_CODE = 'HARVEST_LAKE'", [cron, en, ctx.user])
        c.commit()
    ctx.state.audit(ctx.ident, "harvest.schedule", cron=cron, enabled=en)
    return {"ok": True}
