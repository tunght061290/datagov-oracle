"""Cron thread of the platform jobs in DG_SCHEDULE (HARVEST, DQ_ALL, DQ_TABLE). One process only: the studio server
(set ORA2SR_DG_SCHEDULER=0 to switch it off, e.g. on a second copy)."""
from __future__ import annotations

import datetime as dt
import os
import threading
import time

from . import core, dq, harvest, source_sync

_running = set()
_lock = threading.Lock()


def _set(code: str, status: str, msg: str) -> None:
    try:
        with core.ora() as c:
            c.cursor().execute("UPDATE DG_SCHEDULE SET LAST_RUN_AT = SYSTIMESTAMP, LAST_STATUS = :1, LAST_MESSAGE = :2 WHERE JOB_CODE = :3",
                               [status, (msg or "")[:2000], code])
            c.commit()
    except Exception as e:
        core.LOG.warning("schedule status not saved: %s", e)


def _run(job: dict) -> None:
    code = job["job_code"]
    try:
        _set(code, "RUNNING", "")
        jt = (job.get("job_type") or "").upper()
        if jt == "HARVEST":
            r = harvest.run_harvest("SCHEDULE", job.get("target") or "")
        elif jt == "DQ_TABLE":
            r = dq.run_batch("SCHEDULE", job.get("target"), job.get("notify_roles") or "ADMIN,VNPT_STEWARD")
        elif jt == "SOURCE_SYNC":
            tgt = (job.get("target") or "").strip().upper()
            modes = None if tgt in ("", "ALL") else [tgt]
            r = source_sync.run_source_sync_batch(core._CFG, modes=modes, workers=6, triggered_by="SCHEDULE")
        elif jt == "PIPELINE":
            # v5.1: one chained job (TARGET ALL = source sync -> vars -> one DAG for DD+BR_T1+BR -> report -> history);
            # a group target (DD / BR_T1 / BR) runs that group only, on the sources as they are.
            from Ora2SrCompiler.daily_runner import run_daily_pipeline
            pgrp = (job.get("target") or "ALL").strip().upper()
            r = run_daily_pipeline(core._CFG, pipeline_group=pgrp, workers=8, triggered_by="SCHEDULE",
                                   sync_sources=(pgrp == "ALL"),
                                   sync_deadline=dt.datetime.now() + dt.timedelta(hours=3))
        else:
            r = dq.run_batch("SCHEDULE", None, job.get("notify_roles") or "ADMIN,VNPT_STEWARD")
        _set(code, "OK" if r.get("ok", True) else "PARTIAL", r.get("message") or "")
    except Exception as e:
        _set(code, "ERROR", getattr(e, "message", None) or str(e))
    finally:
        with _lock:
            _running.discard(code)


def start(state, cron_match) -> None:
    _cron_match["fn"] = cron_match
    if os.environ.get("ORA2SR_DG_SCHEDULER", "1") == "0":
        core.LOG.info("dg scheduler disabled by ORA2SR_DG_SCHEDULER=0")
        return
    last = {"key": ""}

    def loop():
        while True:
            time.sleep(20)
            now = dt.datetime.now()
            key = now.strftime("%Y%m%d%H%M")
            if key == last["key"]:
                continue
            last["key"] = key
            try:
                with core.ora() as c:
                    jobs = core.fetch(c.cursor(), "SELECT JOB_CODE, JOB_TYPE, TARGET, CRON_EXPR, NOTIFY_ROLES FROM DG_SCHEDULE WHERE ENABLED = 'Y'")
                for j in jobs:
                    if not cron_match(j["cron_expr"], now):
                        continue
                    with _lock:
                        if j["job_code"] in _running:
                            continue
                        _running.add(j["job_code"])
                    state.audit(None, "dg.schedule.run", job=j["job_code"])
                    threading.Thread(target=_run, args=(j,), daemon=True).start()
            except Exception:
                core.LOG.exception("dg scheduler poll failed")

    threading.Thread(target=loop, daemon=True, name="dg-scheduler").start()


# ---------------------------------------------------------------- one list of everything that runs on a schedule
from .core import route  # noqa: E402

_cron_match = {"fn": None}
_KIND_VI = {
    "MODEL": "Model biến đổi dữ liệu",
    "PIPELINE": "Luồng biến đổi hằng ngày",
    "SOURCE_SYNC": "Đồng bộ bảng nguồn",
    "HARVEST": "Thu thập metadata",
    "DQ_ALL": "Kiểm tra chất lượng (mọi quy tắc)",
    "DQ_TABLE": "Kiểm tra chất lượng (một bảng)",
}


def _next_run(expr: str, now: dt.datetime):
    fn = _cron_match["fn"]
    if not fn or not expr:
        return None
    t = now.replace(second=0, microsecond=0) + dt.timedelta(minutes=1)
    for _ in range(8 * 24 * 60):
        if fn(expr, t):
            return t
        t += dt.timedelta(minutes=1)
    return None


@route("GET", "/schedules/all")
def all_schedules(ctx):
    now = dt.datetime.now()
    with core.ora() as c:
        cur = c.cursor()
        models = core.fetch(cur, "SELECT VIEW_CODE, CRON_EXPR, SCHEDULE_ENABLED, LAST_RUN_AT, LAST_RUN_STATUS, UPDATED_USER, SUBJECT_CODE"
                                 " FROM DG_SQL_MODEL WHERE CRON_EXPR IS NOT NULL AND NVL(IS_ACTIVE,'Y') = 'Y'")
        jobs = core.fetch(cur, "SELECT JOB_CODE, JOB_TYPE, TARGET, CRON_EXPR, ENABLED, LAST_RUN_AT, LAST_STATUS, LAST_MESSAGE, UPDATED_USER FROM DG_SCHEDULE")
    items = []
    for m in models:
        on = m["schedule_enabled"] == "Y"
        items.append({"kind": "MODEL", "kind_vi": _KIND_VI["MODEL"], "name": m["view_code"], "cron": m["cron_expr"], "enabled": on,
                      "next_run": core.jsonable(_next_run(m["cron_expr"], now)) if on else None, "last_run": m["last_run_at"],
                      "last_status": m["last_run_status"], "owner": m["updated_user"], "link": "studio"})
    for j in jobs:
        on = j["enabled"] == "Y"
        jt = (j["job_type"] or "").upper()
        name = {
            "HARVEST": "Kho " + (j["target"] or ""),
            "DQ_ALL": "Mọi quy tắc đang bật",
            "SOURCE_SYNC": "Đồng bộ nguồn (" + (j["target"] or "ALL") + ")",
            "PIPELINE": "Luồng hằng ngày " + (j["target"] or ""),
        }.get(jt, j["target"] or j["job_code"])
        link = "harvest" if jt == "HARVEST" else ("monitor" if jt in ("PIPELINE", "SOURCE_SYNC") else "quality")
        items.append({"kind": jt, "kind_vi": _KIND_VI.get(jt, jt), "name": name, "code": j["job_code"],
                      "cron": j["cron_expr"], "enabled": on, "next_run": core.jsonable(_next_run(j["cron_expr"], now)) if on else None,
                      "last_run": j["last_run_at"], "last_status": j["last_status"], "last_message": j["last_message"], "owner": j["updated_user"],
                      "link": link})
    items.sort(key=lambda x: (not x["enabled"], x["next_run"] or "9999"))
    return {"ok": True, "now": core.jsonable(now), "items": items}
