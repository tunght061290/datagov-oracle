"""Parallel-run check: does a model on StarRocks give what SingleStore gave for the same view on the same day?

For each daily model the legacy view (DG_SQL_MODEL.LEGACY_VIEW_CODE) is looked up in SingleStore HIS_RUN_VIEW: the
TBENGEN_* table of its latest successful run of the day. Row counts are compared, and the sums of up to 6 numeric
columns present in both tables (same names). Results go to Oracle DG_PARITY_RESULT (one row per model and check run)
and are shown in Giám sát > Luồng hằng ngày. Meaningful only when both sides ran for the same run date on the same
source data (the SingleStore copy on StarRocks is complete for that model).
"""
from __future__ import annotations

import datetime as dt
import logging
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from typing import Dict, List, Optional

from . import core
from .core import ApiError, route

LOG = logging.getLogger("dg.parity")
NUMERIC = ("int", "bigint", "decimal", "double", "float", "smallint", "tinyint", "largeint", "numeric")


def _ensure_table() -> None:
    with core.ora() as c:
        cur = c.cursor()
        cur.execute("SELECT COUNT(*) FROM USER_TABLES WHERE TABLE_NAME = 'DG_PARITY_RESULT'")
        if cur.fetchone()[0] == 0:
            cur.execute("""CREATE TABLE DG_PARITY_RESULT (
                CHECK_ID     VARCHAR2(64) NOT NULL,
                VIEW_CODE    VARCHAR2(128) NOT NULL,
                LEGACY_VIEW  VARCHAR2(256),
                SR_RUN_ID    VARCHAR2(128),
                SS_TABLE     VARCHAR2(128),
                SS_RUN_AT    TIMESTAMP,
                SR_ROWS      NUMBER,
                SS_ROWS      NUMBER,
                COLS_CHECKED NUMBER,
                STATUS       VARCHAR2(20),
                DETAIL       VARCHAR2(2000),
                CHECKED_AT   TIMESTAMP DEFAULT SYSTIMESTAMP,
                CONSTRAINT PK_DG_PARITY_RESULT PRIMARY KEY (CHECK_ID, VIEW_CODE))""")
            cur.execute("COMMENT ON TABLE DG_PARITY_RESULT IS 'Đối chiếu kết quả model StarRocks với view SingleStore cùng ngày (chạy song song)'")


def _close(a, b) -> bool:
    if a is None or b is None:
        return a is None and b is None
    fa, fb = float(a), float(b)
    return abs(fa - fb) <= 1e-6 * max(1.0, abs(fa), abs(fb))


def compare_models(cfg=None, *, model_codes: Optional[List[str]] = None, group: Optional[str] = None,
                   sr_run_id: Optional[str] = None, day: Optional[dt.date] = None, workers: int = 6) -> dict:
    """Compare StarRocks model tables with the SingleStore tables of the same views (run of `day`, default today)."""
    from Ora2SrCompiler.cli import Config, ss_connect, sr_connect

    cfg = cfg or core._CFG or Config()
    _ensure_table()
    day = day or dt.date.today()
    check_id = f"PAR_{dt.datetime.now():%Y%m%d_%H%M%S}_{uuid.uuid4().hex[:4]}"
    with core.ora() as c:
        cur = c.cursor()
        sql = ("SELECT UPPER(m.VIEW_CODE), UPPER(m.LEGACY_VIEW_CODE), m.LAST_RUN_ID, m.LAST_RUN_STATUS FROM DG_SQL_MODEL m "
               "WHERE m.IS_ACTIVE = 'Y' AND m.LEGACY_VIEW_CODE IS NOT NULL")
        binds: Dict[str, str] = {}
        if model_codes:
            ml = sorted({x.strip().upper() for x in model_codes if x and x.strip()})
            sql += " AND UPPER(m.VIEW_CODE) IN (" + ",".join(f":v{i}" for i in range(len(ml))) + ")"
            binds.update({f"v{i}": v for i, v in enumerate(ml)})
        elif group:
            sql += " AND UPPER(m.PIPELINE_GROUP) IN (" + ",".join(f":g{i}" for i, _ in enumerate(group.split(","))) + ")"
            binds.update({f"g{i}": g.strip().upper() for i, g in enumerate(group.split(","))})
        if sr_run_id:
            sql += " AND m.LAST_RUN_ID = :rid"
            binds["rid"] = sr_run_id
        cur.execute(sql, binds)
        models = [(r[0], r[1], r[2], r[3]) for r in cur.fetchall()]
    ss = ss_connect(cfg)
    s = ss.cursor()
    s.execute("SELECT UPPER(VIEW_NAME), TABLE_NAME, MAX(CREATE_TIME) FROM HIS_RUN_VIEW WHERE CREATE_TIME >= %s AND CREATE_TIME < %s "
              "AND TOTAL_ROWS >= 0 AND TABLE_NAME LIKE 'TBENGEN%%' GROUP BY 1, 2", (day, day + dt.timedelta(days=1)))
    latest: Dict[str, tuple] = {}
    for vn, tn, at in s.fetchall():
        if vn not in latest or at > latest[vn][1]:
            latest[vn] = (tn, at)
    ss.close()
    local = threading.local()

    def conns():
        if not hasattr(local, "sr"):
            local.sr = sr_connect(cfg)
            local.ss = ss_connect(cfg)
        return local.sr.cursor(), local.ss.cursor()

    def one(m):
        vc, leg, rid, st = m
        out = {"view_code": vc, "legacy_view": leg, "sr_run_id": rid, "ss_table": None, "ss_run_at": None,
               "sr_rows": None, "ss_rows": None, "cols": 0, "status": "", "detail": ""}
        hit = latest.get(leg)
        if not hit:
            out.update(status="NO_SS", detail=f"SingleStore không chạy view {leg} ngày {day:%d/%m}")
            return out
        out["ss_table"], out["ss_run_at"] = hit
        if (st or "").upper() != "SUCCESS":
            out.update(status="NO_SR", detail=f"model chưa chạy thành công trên StarRocks ({st or 'chưa chạy'})")
            return out
        try:
            src, ssc = conns()
            src.execute("SELECT COLUMN_NAME, DATA_TYPE FROM information_schema.columns WHERE TABLE_SCHEMA = 'vnptraw_daily' "
                        "AND UPPER(TABLE_NAME) = %s", (vc,))
            sr_cols = {a.upper(): (a, (b or "").lower()) for a, b in src.fetchall()}
            ssc.execute("SELECT COLUMN_NAME, DATA_TYPE FROM information_schema.columns WHERE TABLE_SCHEMA = 'vnptraw_daily' "
                        "AND TABLE_NAME = %s", (hit[0],))
            ss_cols = {a.upper(): (a, (b or "").lower()) for a, b in ssc.fetchall()}
            num = [cu for cu in ss_cols if cu in sr_cols and ss_cols[cu][1] in NUMERIC and sr_cols[cu][1] in NUMERIC][:6]
            sel_sr = ", ".join(["COUNT(*)"] + [f"SUM(`{sr_cols[cu][0]}`)" for cu in num])
            sel_ss = ", ".join(["COUNT(*)"] + [f"SUM(`{ss_cols[cu][0]}`)" for cu in num])
            src.execute(f"SELECT {sel_sr} FROM `vnptraw_daily`.`{vc}`")
            a = src.fetchone()
            ssc.execute(f"SELECT {sel_ss} FROM `{hit[0]}`")
            b = ssc.fetchone()
            out.update(sr_rows=int(a[0]), ss_rows=int(b[0]), cols=len(num))
            diffs = [num[i] for i in range(len(num)) if not _close(a[i + 1], b[i + 1])]
            if a[0] != b[0]:
                out.update(status="COUNT_DIFF", detail=f"số dòng StarRocks {a[0]:,} / SingleStore {b[0]:,}"
                           + (f"; lệch tổng {', '.join(diffs[:4])}" if diffs else ""))
            elif diffs:
                out.update(status="SUM_DIFF", detail="cùng số dòng, lệch tổng cột " + ", ".join(
                    f"{num[i]} {a[i + 1]} / {b[i + 1]}" for i in range(len(num)) if num[i] in diffs[:3]))
            else:
                out.update(status="MATCH", detail=f"khớp số dòng và tổng {len(num)} cột số")
        except Exception as e:  # noqa: BLE001
            out.update(status="ERROR", detail=str(e)[:300])
        return out

    t0 = time.time()
    with ThreadPoolExecutor(max_workers=max(1, workers)) as ex:
        res = list(ex.map(one, models))
    with core.ora() as c:
        cur = c.cursor()
        cur.executemany("INSERT INTO DG_PARITY_RESULT (CHECK_ID, VIEW_CODE, LEGACY_VIEW, SR_RUN_ID, SS_TABLE, SS_RUN_AT, SR_ROWS, SS_ROWS, "
                        "COLS_CHECKED, STATUS, DETAIL) VALUES (:1, :2, :3, :4, :5, :6, :7, :8, :9, :10, :11)",
                        [[check_id, r["view_code"], r["legacy_view"], r["sr_run_id"], r["ss_table"], r["ss_run_at"], r["sr_rows"],
                          r["ss_rows"], r["cols"], r["status"], (r["detail"] or "")[:1990]] for r in res])
        c.commit()
    counts: Dict[str, int] = {}
    for r in res:
        counts[r["status"]] = counts.get(r["status"], 0) + 1
    return {"ok": True, "check_id": check_id, "day": day.isoformat(), "total": len(res), "counts": counts,
            "duration_sec": round(time.time() - t0, 1), "items": res}


@route("GET", "/pipeline/parity")
def parity_latest(ctx):
    _ensure_table()
    with core.ora() as c:
        cur = c.cursor()
        cid = ctx.arg("check_id")
        if not cid:
            cur.execute("SELECT MAX(CHECK_ID) KEEP (DENSE_RANK LAST ORDER BY CHECKED_AT) FROM DG_PARITY_RESULT")
            cid = (cur.fetchone() or [None])[0]
        if not cid:
            return {"ok": True, "check_id": None, "counts": {}, "items": []}
        rows = core.fetch(cur, "SELECT VIEW_CODE, LEGACY_VIEW, SR_RUN_ID, SS_TABLE, SS_RUN_AT, SR_ROWS, SS_ROWS, COLS_CHECKED, STATUS, "
                               "DETAIL, CHECKED_AT FROM DG_PARITY_RESULT WHERE CHECK_ID = :1 ORDER BY CASE STATUS WHEN 'MATCH' THEN 9 "
                               "ELSE 1 END, VIEW_CODE", [cid])
    counts: Dict[str, int] = {}
    for r in rows:
        counts[r["status"]] = counts.get(r["status"], 0) + 1
    return {"ok": True, "check_id": cid, "counts": counts, "items": rows}


@route("POST", "/pipeline/parity/run", tier="DE")
def parity_run(ctx):
    group = (ctx.body.get("group") or "").strip().upper() or None
    jid = ctx.state.try_create_job("PARITY", {"views": ["PARITY"], "requested_by": ctx.user},
                                   conflict=lambda j: j.get("kind") == "PARITY")
    if jid is None:
        raise ApiError(409, "Đang có một lượt đối chiếu chạy.")

    def _bg():
        try:
            r = compare_models(ctx.state.cfg, group=group)
            ctx.state.finish_job(jid, "SUCCESS", result={k: v for k, v in r.items() if k != "items"})
        except Exception as e:  # noqa: BLE001
            LOG.exception("parity failed")
            ctx.state.finish_job(jid, "FAIL", error=str(e))

    threading.Thread(target=_bg, daemon=True, name="dg-parity").start()
    return {"ok": True, "job_id": jid, "message": "Đã bắt đầu đối chiếu với SingleStore."}
