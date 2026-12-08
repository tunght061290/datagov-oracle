"""Data quality on a schedule, alerts, and the blocking gate before a transform model is published.

A rule is a row of DS_DQ_TECHNICAL_RULE with its generated violation SQL (written by the Java rule form). Running it
counts the rows of the table and the violating rows on the lake (read-only account) and logs DG_DQ_RUN +
DS_DQ_SUMMARY exactly like a run from the screen. Schedules: DG_SCHEDULE (DQ_ALL, DQ_TABLE). Gate: when
DG_SETTING DQ_GATE = Y, the daily runner checks the CRITICAL rules of a model's table on the freshly built staging
table and keeps the old data if any rule fails.
"""
from __future__ import annotations

import re
import threading
import time
from typing import Dict, List, Optional, Tuple

from . import core
from .core import ApiError, route

_SELECT_RE = re.compile(r"^\s*(SELECT|WITH)\b", re.I)
_WRITE_RE = re.compile(r"\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|TRUNCATE|GRANT|REVOKE|SET|CALL|EXEC|EXECUTE|INTO\s+OUTFILE|LOAD_FILE)\b", re.I)
_RUNS = threading.Semaphore(2)
_BATCH = threading.Lock()
SEV_VI = {"CRITICAL": "Nghiêm trọng", "HIGH": "Cao", "MEDIUM": "Trung bình", "LOW": "Thấp"}


def _select_only(sql: str) -> str:
    s = (sql or "").strip().rstrip(";").strip()
    if not _SELECT_RE.match(s) or ";" in s or "--" in s or "/*" in s or _WRITE_RE.search(s):
        raise ApiError(400, "Câu SQL của quy tắc không phải một câu SELECT an toàn.")
    return s


def _rules(where: str = "", binds=None) -> List[dict]:
    with core.ora() as c:
        rows = core.fetch(c.cursor(), "SELECT MA_RULE, UPPER(TEN_BANG) TEN_BANG, UPPER(TEN_TRUONG) TEN_TRUONG, MUC_DO_NGHIEM_TRONG, CHIEU_CL_VI,"
                          " RULE_NGHIEP_VU, LOAI_RULE_KY_THUAT, DIEU_KIEN_LOC_NGUON, DBMS_LOB.SUBSTR(SQL_PHAT_HIEN_VI_PHAM, 4000, 1) SQL_VP"
                          " FROM DS_DQ_TECHNICAL_RULE WHERE NVL(TRANG_THAI,'1') IN ('1','Y') " + where + " ORDER BY TEN_BANG, MA_RULE", binds or [])
    return rows


def _count(sc, sql: str) -> int:
    cur = sc.cursor()
    try:
        cur.execute("SET query_timeout = 300")
        cur.execute(sql)
        r = cur.fetchone()
        return int(r[0] or 0) if r else 0
    finally:
        cur.close()


def run_rule(rule: dict, by: str, table_override: Optional[str] = None) -> dict:
    """runs one rule; with table_override (staging table) nothing is logged - used by the publish gate"""
    db = core._CFG.sr_db
    table = rule["ten_bang"]
    sql = _select_only(rule.get("sql_vp") or "")
    flt = (rule.get("dieu_kien_loc_nguon") or "").strip()
    if table_override:
        sql = re.sub(rf"(`?{re.escape(db)}`?\s*\.\s*)?`?\b{re.escape(table)}\b`?", f"{db}.{table_override}", sql, flags=re.I)
    target = f"{db}.{table_override or table}"
    t0 = time.time()
    with _RUNS:
        with core.sr() as sc:
            try:
                total = 1 if (rule.get("loai_rule_ky_thuat") == "freshness") else _count(
                    sc, f"SELECT COUNT(*) FROM {target}" + (f" WHERE ({flt})" if flt else ""))
                invalid = _count(sc, f"SELECT COUNT(*) FROM (\n{sql}\n) v")
                err = None
            except Exception as e:
                total, invalid, err = None, None, str(e).splitlines()[0][:600]
    ms = int((time.time() - t0) * 1000)
    pct = None if total is None else (100.0 if total <= 0 else max(0.0, round((total - min(invalid, total)) * 100.0 / total, 2)))
    res = {"code": rule["ma_rule"], "table": table, "field": rule.get("ten_truong"), "severity": rule.get("muc_do_nghiem_trong"),
           "total": total, "invalid": invalid, "valid_pct": pct, "ms": ms, "error": err,
           "passed": err is None and (invalid or 0) == 0}
    if not table_override:
        _log(res, rule, by)
    return res


def _log(res: dict, rule: dict, by: str) -> None:
    try:
        with core.ora() as c:
            cur = c.cursor()
            cur.execute("INSERT INTO DG_DQ_RUN (RULE_CODE, TABLE_NAME, FIELD_NAME, RUN_BY, STATUS, TOTAL_RECORDS, INVALID_RECORDS,"
                        " VALID_RATE_PCT, DURATION_MS, ERROR_MESSAGE) VALUES (:1, :2, :3, :4, :5, :6, :7, :8, :9, :10)",
                        [res["code"][:300], res["table"][:200], (res["field"] or "")[:200], by[:100], "ERROR" if res["error"] else "OK",
                         res["total"], res["invalid"], res["valid_pct"], res["ms"], res["error"]])
            if not res["error"]:
                total, bad = res["total"] or 0, min(res["invalid"] or 0, res["total"] or 0)
                cur.execute("INSERT INTO DS_DQ_SUMMARY (ID, DATABASE_NAME, TABLE_NAME, FIELD_NAME, TOTAL_RECORDS, VALID_RECORDS, INVALID_RECORDS,"
                            " VALID_RATE_PCT, INVALID_RATE_PCT, RULE_TYPE, BUSINESS_RULE, QUALITY_DIMENSION, CHECK_DATE)"
                            " SELECT NVL(MAX(ID), 0) + 1, :1, :2, :3, :4, :5, :6, :7, :8, :9, :10, :11, SYSTIMESTAMP FROM DS_DQ_SUMMARY",
                            [core._CFG.sr_db, res["table"], (res["field"] or "")[:100], total, total - bad, res["invalid"], res["valid_pct"],
                             round(100 - (res["valid_pct"] or 0), 2), (rule.get("loai_rule_ky_thuat") or "")[:50],
                             (rule.get("rule_nghiep_vu") or "")[:1000], (rule.get("chieu_cl_vi") or "")[:100]])
            c.commit()
    except Exception as e:
        core.LOG.warning("dq log failed for %s: %s", res.get("code"), e)


def run_batch(by: str, table: Optional[str] = None, notify_roles: str = "ADMIN,VNPT_STEWARD") -> dict:
    if not _BATCH.acquire(blocking=False):
        raise ApiError(409, "Đang có một lượt chạy quy tắc chất lượng hàng loạt.")
    try:
        rules = _rules("AND UPPER(TEN_BANG) = :1", [table.upper()]) if table else _rules()
        out = [run_rule(r, by) for r in rules]
        failed = [r for r in out if not r["passed"]]
        bad_crit = [r for r in failed if r["severity"] in ("CRITICAL", "HIGH") and not r["error"]]
        errors = [r for r in out if r["error"]]
        msg = f"{len(out)} quy tắc{' của ' + table if table else ''}: đạt {len(out) - len(failed)}, không đạt {len(failed) - len(errors)}, lỗi {len(errors)}"
        if failed:
            body = msg + ". " + "; ".join(f"{r['table']}.{r['field']}: {r['invalid']} dòng vi phạm" for r in bad_crit[:6])
            with core.ora() as c:
                for role in [x.strip() for x in (notify_roles or "").split(",") if x.strip()]:
                    core.notify(c, role=role, kind="DQ_ALERT", title=("Cảnh báo chất lượng: " if bad_crit else "Kết quả kiểm tra chất lượng: ")
                                + f"{len(failed)} quy tắc không đạt", body=body, link_kind="page", link_id="quality", actor=by)
        return {"ok": True, "total": len(out), "failed": len(failed), "errors": len(errors), "message": msg, "results": out}
    finally:
        _BATCH.release()


def gate_enabled() -> bool:
    try:
        with core.ora() as c:
            cur = c.cursor()
            cur.execute("SELECT SETTING_VALUE FROM DG_SETTING WHERE SETTING_KEY = 'DQ_GATE'")
            r = cur.fetchone()
            return bool(r and (r[0] or "").upper() == "Y")
    except Exception:
        return False


def gate_check(target_table: str, staging_table: str) -> Tuple[bool, str, List[dict]]:
    """CRITICAL rules of target_table, run on staging_table. (ok, message, results)"""
    if not gate_enabled():
        return True, "", []
    rules = [r for r in _rules("AND UPPER(TEN_BANG) = :1", [target_table.upper()]) if (r.get("muc_do_nghiem_trong") or "") == "CRITICAL"]
    if not rules:
        return True, "", []
    res = [run_rule(r, "DQ_GATE", table_override=staging_table) for r in rules]
    bad = [r for r in res if not r["passed"]]
    if not bad:
        return True, f"{len(res)} quy tắc chặn đều đạt", res
    msg = "Không xuất bản vì quy tắc chất lượng mức Nghiêm trọng không đạt: " + "; ".join(
        f"{r['field']}: {r['error'] or str(r['invalid']) + ' dòng vi phạm'}" for r in bad[:5])
    return False, msg, res


# ---------------------------------------------------------------- routes
@route("GET", "/dq/schedules")
def schedules(ctx):
    with core.ora() as c:
        cur = c.cursor()
        rows = core.fetch(cur, "SELECT JOB_CODE, JOB_TYPE, TARGET, CRON_EXPR, ENABLED, BLOCKING, NOTIFY_ROLES, NOTE, LAST_RUN_AT, LAST_STATUS,"
                               " LAST_MESSAGE, UPDATED_USER, UPDATED_TIME FROM DG_SCHEDULE WHERE JOB_TYPE LIKE 'DQ%' ORDER BY JOB_CODE")
        cur.execute("SELECT SETTING_VALUE FROM DG_SETTING WHERE SETTING_KEY = 'DQ_GATE'")
        g = cur.fetchone()
        runs = core.fetch(cur, "SELECT RUN_AT, RUN_BY, RULE_CODE, TABLE_NAME, FIELD_NAME, STATUS, TOTAL_RECORDS, INVALID_RECORDS, VALID_RATE_PCT"
                               " FROM DG_DQ_RUN ORDER BY RUN_AT DESC FETCH FIRST 30 ROWS ONLY")
    return {"ok": True, "items": rows, "gate": bool(g and (g[0] or "") == "Y"), "recent": runs, "can_edit": ctx.steward,
            "running": _BATCH.locked()}


@route("POST", "/dq/schedule", tier="DA")
def save_schedule(ctx):
    ctx.need_steward("đặt lịch kiểm tra chất lượng")
    from Ora2SrCompiler.studio_auth import validate_cron
    kind = ctx.arg("type", "DQ_ALL").upper()
    if kind not in ("DQ_ALL", "DQ_TABLE"):
        raise ApiError(400, "Loại lịch không hợp lệ.")
    target = ctx.arg("target").upper() if kind == "DQ_TABLE" else None
    if kind == "DQ_TABLE" and not re.match(r"^[A-Z0-9_$#]{1,128}$", target or ""):
        raise ApiError(400, "Chọn bảng.")
    cron = ctx.arg("cron", "0 7 * * *")
    err = validate_cron(cron)
    if err:
        raise ApiError(400, err)
    code = ctx.arg("job_code").upper() or ("DQ_ALL_DAILY" if kind == "DQ_ALL" else ("DQ_T_" + target)[:120])
    enabled = "Y" if ctx.body.get("enabled", True) in (True, "Y", 1, "true") else "N"
    roles = ",".join(x.strip().upper() for x in ctx.arg("notify_roles", "ADMIN,VNPT_STEWARD").split(",") if x.strip())[:400]
    with core.ora() as c:
        cur = c.cursor()
        cur.execute("MERGE INTO DG_SCHEDULE d USING (SELECT :code JOB_CODE FROM DUAL) s ON (d.JOB_CODE = s.JOB_CODE)"
                    " WHEN MATCHED THEN UPDATE SET JOB_TYPE = :k, TARGET = :t, CRON_EXPR = :cron, ENABLED = :en, NOTIFY_ROLES = :roles,"
                    " UPDATED_USER = :u, UPDATED_TIME = SYSTIMESTAMP"
                    " WHEN NOT MATCHED THEN INSERT (JOB_CODE, JOB_TYPE, TARGET, CRON_EXPR, ENABLED, NOTIFY_ROLES, UPDATED_USER)"
                    " VALUES (:code, :k, :t, :cron, :en, :roles, :u)",
                    code=code, k=kind, t=target, cron=cron, en=enabled, roles=roles, u=ctx.user)
        c.commit()
    ctx.state.audit(ctx.ident, "dq.schedule", job=code, cron=cron, enabled=enabled)
    return {"ok": True, "job_code": code}


@route("POST", "/dq/schedule-delete", tier="DA")
def delete_schedule(ctx):
    ctx.need_steward("xóa lịch")
    code = ctx.arg("job_code").upper()
    with core.ora() as c:
        cur = c.cursor()
        cur.execute("DELETE FROM DG_SCHEDULE WHERE JOB_CODE = :1 AND JOB_TYPE LIKE 'DQ%'", [code])
        c.commit()
    return {"ok": True}


@route("POST", "/dq/gate", tier="DA")
def set_gate(ctx):
    ctx.need_admin("bật / tắt chặn nạp theo chất lượng")
    on = "Y" if ctx.body.get("enabled") in (True, "Y", 1, "true") else "N"
    with core.ora() as c:
        cur = c.cursor()
        cur.execute("MERGE INTO DG_SETTING d USING (SELECT 'DQ_GATE' k FROM DUAL) s ON (d.SETTING_KEY = s.k)"
                    " WHEN MATCHED THEN UPDATE SET SETTING_VALUE = :v, UPDATED_USER = :u, UPDATED_TIME = SYSTIMESTAMP"
                    " WHEN NOT MATCHED THEN INSERT (SETTING_KEY, SETTING_VALUE, NOTE, UPDATED_USER, UPDATED_TIME)"
                    " VALUES ('DQ_GATE', :v, 'Chặn xuất bản model khi quy tắc chất lượng mức Nghiêm trọng không đạt', :u, SYSTIMESTAMP)",
                    v=on, u=ctx.user)
        c.commit()
    ctx.state.audit(ctx.ident, "dq.gate", enabled=on)
    return {"ok": True, "gate": on == "Y"}


@route("POST", "/dq/run-now", tier="DA")
def run_now(ctx):
    ctx.need_steward("chạy hàng loạt quy tắc chất lượng")
    table = ctx.arg("table").upper() or None
    if _BATCH.locked():
        raise ApiError(409, "Đang có một lượt chạy quy tắc chất lượng hàng loạt.")
    threading.Thread(target=lambda: _safe(ctx.user, table), daemon=True).start()
    ctx.state.audit(ctx.ident, "dq.run_now", table=table)
    return {"ok": True, "started": True}


def _safe(by, table):
    try:
        run_batch(by, table)
    except Exception as e:
        core.LOG.warning("dq batch: %s", e)
