"""
studio_monitor.py - read-only data for the SQL Studio run monitor (2026-11-19).

One source of truth for load runs: TBL_INSERT_COUNT_LOG_HIST (one row per finished load, written by the Java executor
StateInsertData, the Python executor and the Studio runner alike) + TBL_INSERT_COUNT_LOG (latest state per view,
including PROCESSING and the last error text). Studio jobs still in flight come from the server's in-memory job list.
"""
from __future__ import annotations

import datetime as dt
import math
import re
import time
from collections import Counter, defaultdict
from typing import Dict, List, Optional

_HEALTH_CACHE: Dict[str, object] = {"ts": 0.0, "val": None}

_FAIL = ("FAIL", "FAILED", "ERROR")
_SIG_RES = (
    (re.compile(r"'[^']*'"), "'…'"),
    (re.compile(r'"[^"]*"'), '"…"'),
    (re.compile(r"`[^`]*`"), "`…`"),
    (re.compile(r"\b[A-Z][A-Z0-9_]*_[A-Z0-9_]+\b"), "<obj>"),
    (re.compile(r"\d+"), "#"),
    (re.compile(r"\s+"), " "),
)


def _status(s: Optional[str]) -> str:
    u = (s or "").strip().upper()
    if u == "SUCCESS":
        return "SUCCESS"
    if u in _FAIL:
        return "FAIL"
    if u == "PROCESSING":
        return "RUNNING"
    return u or "UNKNOWN"


def _signature(msg: str) -> str:
    s = (msg or "").strip().splitlines()[0] if msg else ""
    for rx, rep in _SIG_RES:
        s = rx.sub(rep, s)
    return s.strip()[:140] or "(không có thông điệp lỗi)"


def _p(values: List[float], q: float) -> float:
    if not values:
        return 0.0
    v = sorted(values)
    k = max(0, min(len(v) - 1, int(math.ceil(q * len(v))) - 1))
    return float(v[k])


def _bucket_minutes(hours: int) -> int:
    if hours <= 6:
        return 15
    if hours <= 48:
        return 60
    return 360


def _fetch_runs(cur, since: dt.datetime, until: Optional[dt.datetime] = None, view: Optional[str] = None) -> List[dict]:
    cur.arraysize = 5000
    sql = ("SELECT VIEW_CODE, INSERT_TIME, NVL(DURATION, 0), NVL(TABLE_COUNT, 0), STATUS "
           "FROM TBL_INSERT_COUNT_LOG_HIST WHERE INSERT_TIME >= :since")
    binds: Dict[str, object] = {"since": since}
    if until is not None:
        sql += " AND INSERT_TIME < :until"
        binds["until"] = until
    if view:
        sql += " AND UPPER(VIEW_CODE) = :vc"
        binds["vc"] = view.upper()
    cur.execute(sql, binds)
    out = []
    for vc, end, dur, rows, st in cur.fetchall():
        if end is None:
            continue
        d = max(0.0, float(dur or 0))
        out.append({
            "view_code": (vc or "").upper(),
            "end": end,
            "start": end - dt.timedelta(seconds=d),
            "duration_sec": d,
            "rows": int(rows or 0),
            "status": _status(st),
        })
    return out


def _current_state(cur, view_codes: Optional[List[str]] = None) -> Dict[str, dict]:
    """Latest per-view state from TBL_INSERT_COUNT_LOG (error text lives only here)."""
    if view_codes is not None and not view_codes:
        return {}
    cur.arraysize = 5000
    sql = ("SELECT UPPER(VIEW_CODE), STATUS, LOG_INSERT_TBL, INSERT_TIME FROM TBL_INSERT_COUNT_LOG "
           "WHERE STATUS IN ('FAIL', 'FAILED', 'PROCESSING')")
    cur.execute(sql)
    out = {}
    wanted = {v.upper() for v in view_codes} if view_codes else None
    for vc, st, err, t in cur.fetchall():
        if wanted is not None and vc not in wanted:
            continue
        out[vc] = {"status": _status(st), "error": err, "time": t}
    return out


def overview(ora_conn, *, hours: int, studio_jobs: List[dict], now: Optional[dt.datetime] = None) -> dict:
    now = now or dt.datetime.now()
    hours = max(1, min(24 * 30, int(hours)))
    since = now - dt.timedelta(hours=hours)
    prev_since = since - dt.timedelta(hours=hours)
    cur = ora_conn.cursor()
    try:
        all_runs = _fetch_runs(cur, prev_since)
        runs = [r for r in all_runs if r["end"] >= since]
        prev = [r for r in all_runs if r["end"] < since]
        state = _current_state(cur)

        ok = [r for r in runs if r["status"] == "SUCCESS"]
        fail = [r for r in runs if r["status"] == "FAIL"]
        durs = [r["duration_sec"] for r in runs]
        prev_ok = sum(1 for r in prev if r["status"] == "SUCCESS")
        prev_fail = sum(1 for r in prev if r["status"] == "FAIL")

        def rate(s, f):
            return round(100.0 * s / (s + f), 1) if (s + f) else None

        kpis = {
            "runs": len(runs),
            "runs_prev": len(prev),
            "success": len(ok),
            "fail": len(fail),
            "fail_prev": prev_fail,
            "success_rate": rate(len(ok), len(fail)),
            "success_rate_prev": rate(prev_ok, prev_fail),
            "models": len({r["view_code"] for r in runs}),
            "rows": sum(r["rows"] for r in ok),
            "total_sec": round(sum(durs), 1),
            "p50_sec": _p(durs, 0.50),
            "p95_sec": _p(durs, 0.95),
        }

        # Throughput by time bucket (success / fail counts + busy seconds)
        bm = _bucket_minutes(hours)
        start_bucket = since.replace(second=0, microsecond=0)
        if bm < 60:
            start_bucket = start_bucket.replace(minute=start_bucket.minute - start_bucket.minute % bm)
        else:
            start_bucket = start_bucket.replace(minute=0)
            start_bucket = start_bucket.replace(hour=start_bucket.hour - start_bucket.hour % (bm // 60))
        n_buckets = int(math.ceil((now - start_bucket).total_seconds() / (bm * 60)))
        buckets = [{"t": (start_bucket + dt.timedelta(minutes=bm * i)).isoformat(timespec="minutes"),
                    "success": 0, "fail": 0, "sec": 0.0} for i in range(max(1, n_buckets))]
        for r in runs:
            i = int((r["end"] - start_bucket).total_seconds() // (bm * 60))
            if 0 <= i < len(buckets):
                b = buckets[i]
                if r["status"] == "SUCCESS":
                    b["success"] += 1
                elif r["status"] == "FAIL":
                    b["fail"] += 1
                b["sec"] += r["duration_sec"]
        for b in buckets:
            b["sec"] = round(b["sec"], 1)

        # Slowest models (average duration in the window)
        per_model: Dict[str, List[dict]] = defaultdict(list)
        for r in runs:
            per_model[r["view_code"]].append(r)
        slowest = []
        for vc, rs in per_model.items():
            d = [x["duration_sec"] for x in rs]
            last = max(rs, key=lambda x: x["end"])
            slowest.append({"view_code": vc, "runs": len(rs), "avg_sec": round(sum(d) / len(d), 1),
                            "max_sec": max(d), "last_status": last["status"], "last_rows": last["rows"]})
        slowest.sort(key=lambda x: (-x["avg_sec"], x["view_code"]))

        # Failures: latest failure per model in the window, grouped by error signature
        failed_models: Dict[str, dict] = {}
        for r in sorted(fail, key=lambda x: x["end"]):
            failed_models[r["view_code"]] = r
        groups: Dict[str, dict] = {}
        for vc, r in failed_models.items():
            cur_state = state.get(vc) or {}
            if cur_state.get("status") != "FAIL":
                # A later run of this model succeeded: the executor overwrote the error text
                sig, err, recovered = "Đã chạy lại thành công sau đó", "", True
            else:
                err = cur_state.get("error") or ""
                sig, recovered = _signature(err), False
            g = groups.setdefault(sig, {"signature": sig, "count": 0, "models": [], "sample": err[:1500],
                                        "last": r["end"], "recovered": recovered})
            g["count"] += 1
            if len(g["models"]) < 50:
                g["models"].append(vc)
            if r["end"] > g["last"]:
                g["last"] = r["end"]
        error_groups = sorted(groups.values(), key=lambda g: (g["recovered"], -g["count"], g["signature"]))
        kpis["fail_open"] = sum(g["count"] for g in groups.values() if not g["recovered"])
        for g in error_groups:
            g["last"] = g["last"].isoformat(timespec="seconds")

        # Running now: Studio jobs in flight + views the Java / Python executors marked PROCESSING
        running = []
        for j in studio_jobs:
            if j.get("status") != "RUNNING":
                continue
            lp = j.get("last_progress") or {}
            running.append({
                "source": "STUDIO", "job_id": j.get("job_id"), "kind": j.get("kind"),
                "view_code": j.get("view_code") or ", ".join((j.get("view_codes") or j.get("views") or [])[:3]),
                "started_at": j.get("started_at"), "requested_by": j.get("requested_by"),
                "done": lp.get("done"), "total": lp.get("total"),
                "level": lp.get("level"), "total_levels": lp.get("total_levels"),
                "current": lp.get("view_code"),
            })
        for vc, s in state.items():
            if s["status"] == "RUNNING":
                running.append({"source": "EXECUTOR", "view_code": vc, "started_at": None, "kind": "LOAD"})

        cached_h = _HEALTH_CACHE["val"]
        if cached_h is not None and time.time() - float(_HEALTH_CACHE["ts"]) < 60.0:
            health = dict(cached_h)
        else:
            cur.execute("""
                SELECT a.STATUS, a.CUTOVER_FLAG, COUNT(*)
                  FROM DG_SQL_MODEL m
                  LEFT JOIN SR_ARTIFACT a ON UPPER(a.VIEW_CODE) = UPPER(m.VIEW_CODE) AND a.IS_ACTIVE = 'Y'
                 WHERE NVL(m.IS_ACTIVE, 'Y') = 'Y'
                 GROUP BY a.STATUS, a.CUTOVER_FLAG""")
            hc = Counter()
            for st, cf, n in cur.fetchall():
                key = "READY" if (st == "VERIFIED" and cf == "Y") else (st or "COMPILED")
                hc[key] += int(n)
            health = dict(hc)
            _HEALTH_CACHE["val"] = health
            _HEALTH_CACHE["ts"] = time.time()

        cur.execute("""
            SELECT VIEW_CODE, CRON_EXPR, LAST_RUN_AT, LAST_RUN_STATUS, LAST_RUN_ROWS, LAST_RUN_SEC, UPDATED_USER
              FROM DG_SQL_MODEL WHERE IS_ACTIVE = 'Y' AND SCHEDULE_ENABLED = 'Y' ORDER BY VIEW_CODE""")
        schedules = [{
            "view_code": r[0], "cron": r[1], "last_run_at": r[2].isoformat(timespec="seconds") if r[2] else None,
            "last_status": r[3], "last_rows": r[4], "last_sec": r[5], "owner": r[6],
        } for r in cur.fetchall()]
    finally:
        cur.close()

    return {
        "ok": True,
        "generated_at": now.isoformat(timespec="seconds"),
        "hours": hours,
        "bucket_minutes": bm,
        "kpis": kpis,
        "buckets": buckets,
        "running": running,
        "slowest": slowest[:12],
        "error_groups": error_groups[:20],
        "health": dict(health),
        "schedules": schedules,
    }


def runs(ora_conn, *, hours: int, status: str = "", q: str = "", limit: int = 500,
         now: Optional[dt.datetime] = None) -> dict:
    now = now or dt.datetime.now()
    hours = max(1, min(24 * 30, int(hours)))
    cur = ora_conn.cursor()
    try:
        rs = _fetch_runs(cur, now - dt.timedelta(hours=hours))
        st = (status or "").upper()
        if st in ("SUCCESS", "FAIL"):
            rs = [r for r in rs if r["status"] == st]
        qu = (q or "").strip().upper()
        if qu:
            rs = [r for r in rs if qu in r["view_code"]]
        rs.sort(key=lambda r: r["end"], reverse=True)
        total = len(rs)
        rs = rs[:max(1, min(5000, int(limit)))]
        state = _current_state(cur, [r["view_code"] for r in rs if r["status"] == "FAIL"])
    finally:
        cur.close()
    latest_fail_seen = set()
    items = []
    for r in rs:
        err, recovered = None, None
        if r["status"] == "FAIL":
            cur_state = state.get(r["view_code"]) or {}
            recovered = cur_state.get("status") != "FAIL"
            if not recovered and r["view_code"] not in latest_fail_seen:
                latest_fail_seen.add(r["view_code"])
                err = cur_state.get("error")
        items.append({
            "view_code": r["view_code"], "start": r["start"].isoformat(timespec="seconds"),
            "end": r["end"].isoformat(timespec="seconds"), "duration_sec": r["duration_sec"],
            "rows": r["rows"], "status": r["status"], "error": err, "recovered": recovered,
        })
    return {"ok": True, "total": total, "items": items, "generated_at": now.isoformat(timespec="seconds")}


def model_detail(ora_conn, view_code: str, *, days: int = 30, tbengen: Optional[str] = None,
                 now: Optional[dt.datetime] = None) -> dict:
    now = now or dt.datetime.now()
    vc = view_code.strip().upper()
    days = max(1, min(180, int(days)))
    cur = ora_conn.cursor()
    try:
        rs = _fetch_runs(cur, now - dt.timedelta(days=days), view=vc)
        rs.sort(key=lambda r: r["end"])
        cur.execute("SELECT STATUS, LOG_INSERT_TBL, INSERT_TIME, TABLE_COUNT, DURATION FROM TBL_INSERT_COUNT_LOG "
                    "WHERE UPPER(VIEW_CODE) = :1", [vc])
        c = cur.fetchone()
        current = None if not c else {
            "status": _status(c[0]), "error": c[1], "time": c[2].isoformat(timespec="seconds") if c[2] else None,
            "rows": c[3], "duration_sec": c[4]}
        cur.execute("SELECT STATUS, ARTIFACT_VER, CREATED_AT, REASON_CODE, REASON_DETAIL, CUTOVER_FLAG FROM SR_ARTIFACT "
                    "WHERE UPPER(VIEW_CODE) = :1 AND IS_ACTIVE = 'Y'", [vc])
        a = cur.fetchone()
        artifact = None if not a else {
            "status": a[0], "version": a[1], "created_at": a[2].isoformat(timespec="seconds") if a[2] else None,
            "reason_code": a[3], "reason_detail": (a[4] or "")[:2000], "cutover": a[5] == "Y"}
        cur.execute("SELECT CRON_EXPR, SCHEDULE_ENABLED, CREATED_USER, UPDATED_USER FROM DG_SQL_MODEL "
                    "WHERE UPPER(VIEW_CODE) = :1 AND IS_ACTIVE = 'Y'", [vc])
        m = cur.fetchone()
        model = None if not m else {"cron": m[0], "schedule_enabled": m[1] == "Y", "created_user": m[2],
                                    "updated_user": m[3]}
    finally:
        cur.close()
    ok = [r for r in rs if r["status"] == "SUCCESS"]
    fail = [r for r in rs if r["status"] == "FAIL"]
    d = [r["duration_sec"] for r in rs]
    return {
        "ok": True, "view_code": vc, "days": days, "target_table": vc, "tbengen": tbengen or vc, "current": current,
        "artifact": artifact, "model": model,
        "stats": {
            "runs": len(rs), "success": len(ok), "fail": len(fail),
            "success_rate": round(100.0 * len(ok) / (len(ok) + len(fail)), 1) if (ok or fail) else None,
            "avg_sec": round(sum(d) / len(d), 1) if d else None, "p95_sec": _p(d, 0.95) if d else None,
            "last_rows": rs[-1]["rows"] if rs else None,
        },
        "runs": [{"end": r["end"].isoformat(timespec="seconds"), "duration_sec": r["duration_sec"],
                  "rows": r["rows"], "status": r["status"]} for r in rs[-200:]],
    }
