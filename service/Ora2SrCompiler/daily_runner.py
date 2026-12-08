"""
daily_runner.py - StarRocks 4.1.8 Daily DAG Runner & SingleStore Procedure Replacement.

Replaces SingleStore stored procedures (StarRocks has no CREATE PROCEDURE):
  1. pr_transform_sql_statistic / pr_transform_query_echo -> freeze_variable_snapshot() + transform_sql()
  2. PR_INSERT_DATA_VIEW_PV (65-province loop + incremental p_coe_run_col) -> run_view_pv()
  3. Daily topological DAG orchestration across CalcMap + SQL Studio (DG_SQL_MODEL) -> run_daily_dag()

Key StarRocks 4.1.8 guarantees:
  - Frozen variable snapshot per RUNNING_ID (no midnight drift across levels)
  - Zero partial-province downtime: all 65 provinces write to __STG first, then 1 atomic SWAP WITH
  - Incremental key replacement on DUPLICATE KEY tables via vectorized LEFT ANTI JOIN + atomic SWAP WITH
  - Compatible logging to StarRocks HIS_RUN_VIEW, TABLE_TRANSFORM_LOG, LOG_SQL_SS, TBL_SUCCESS_SQL_LOG
    and Oracle TBL_INSERT_COUNT_LOG(_HIST) & DG_SQL_MODEL.
"""
from __future__ import annotations

import collections
import datetime as dt
import json
import re
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import dataclass, field
import logging
from typing import Any, Callable, Dict, List, Optional, Tuple

from .cli import Config, load_catalog, ora_connect, sr_connect
from .compiler import compile_view_sql
from .executor import (
    _explicit_stage,
    _log_ora,
    _log_ss,
    atomic_publish,
    find_table,
    session_init_sql,
)

# Province placeholders recognized by legacy SingleStore PR_INSERT_DATA_VIEW_PV
PV_ID_TOKENS = (
    "@@COE_SPUT_P_PHANVUNG_ID@@",
    "@@COE_CD7_PHANVUNGID@@",
    "@@BRCD_PHANVUNG_ID@@",
    "@@COE_P_PHANVUNG_ID@@",
)
PV_NAME_TOKENS = (
    "@@COE_SPUT_V_MATINH@@",
    "@@COE_CD7_MATINH@@",
    "@@COE_KPI_MATINH@@",
)
_VAR_RE = re.compile(r"@@([A-Za-z0-9_]+)@@")
_KEY_LIST_RE = re.compile(r"^\s*[A-Za-z_][A-Za-z0-9_]{0,127}(\s*,\s*[A-Za-z_][A-Za-z0-9_]{0,127}){0,31}\s*$")

# Studio runs stage under their own names so they never DROP the __STG table of a concurrent Java executor load.
STUDIO_STG_SUFFIX = "__STUDIO_STG"
STUDIO_DELTA_SUFFIX = "__STUDIO_DELTA"

# One Studio load per physical table at a time (run-now, DAG and cron share this process).
_TABLE_LOCKS: Dict[str, threading.Lock] = {}
_TABLE_LOCKS_GUARD = threading.Lock()


def valid_key_list(keys: Optional[str]) -> bool:
    """Incremental keys are spliced into SQL as `identifiers`: allow only plain column names."""
    return bool(keys) and bool(_KEY_LIST_RE.match(keys))


def _try_lock_table(db: str, table: str) -> Optional[threading.Lock]:
    key = f"{db}.{table}".lower()
    with _TABLE_LOCKS_GUARD:
        lk = _TABLE_LOCKS.setdefault(key, threading.Lock())
    return lk if lk.acquire(blocking=False) else None


def _sql_str(v: str) -> str:
    return "'" + str(v).replace("\\", "\\\\").replace("'", "''") + "'"


def _transform_outside_comments(sql: str, fn) -> str:
    """Apply fn(segment) only to non-comment SQL segments, keeping -- and /* */ comments verbatim."""
    if not sql or ("--" not in sql and "/*" not in sql):
        return fn(sql)
    out: List[str] = []
    buf: List[str] = []
    i, n = 0, len(sql)
    while i < n:
        ch = sql[i]
        if ch == "'":
            j = i + 1
            while j < n:
                if sql[j] == "'":
                    if j + 1 < n and sql[j + 1] == "'":
                        j += 2
                        continue
                    j += 1
                    break
                j += 1
            buf.append(sql[i:j])
            i = j
            continue
        if ch == "-" and i + 1 < n and sql[i + 1] == "-":
            if buf:
                out.append(fn("".join(buf)))
                buf.clear()
            j = sql.find("\n", i + 2)
            end = n if j == -1 else j + 1
            out.append(sql[i:end])
            i = end
            continue
        if ch == "/" and i + 1 < n and sql[i + 1] == "*":
            if buf:
                out.append(fn("".join(buf)))
                buf.clear()
            j = sql.find("*/", i + 2)
            end = n if j == -1 else j + 2
            out.append(sql[i:end])
            i = end
            continue
        buf.append(ch)
        i += 1
    if buf:
        out.append(fn("".join(buf)))
    return "".join(out)


def has_province_placeholder(sql: str) -> bool:
    if not sql:
        return False
    from .compiler import strip_sql_comments
    u = strip_sql_comments(sql).upper()
    return (
        "PHANVUNG_ID@@" in u
        or "PHANVUNGID@@" in u
        or "TRANSFORM_PV_ID" in u
        or any(tok in u for tok in PV_ID_TOKENS)
        or any(tok in u for tok in PV_NAME_TOKENS)
    )


def _normalize_pv_placeholders(sql: str) -> str:
    def _sub(seg: str) -> str:
        out = seg
        for tok in PV_ID_TOKENS:
            out = re.sub(re.escape(tok), "TRANSFORM_PV_ID", out, flags=re.IGNORECASE)
        for tok in PV_NAME_TOKENS:
            out = re.sub(re.escape(tok), "TRANSFORM_PV_NAME", out, flags=re.IGNORECASE)
        out = re.sub(r"@@[A-Za-z0-9_]*PHANVUNG_?ID@@", "TRANSFORM_PV_ID", out, flags=re.IGNORECASE)
        return out
    return _transform_outside_comments(sql, _sub)


def _apply_session_settings(scur, init_sql: str, query_timeout: int = 3600) -> None:
    for stmt in [s.strip() for s in init_sql.split(";") if s.strip()]:
        try:
            scur.execute(stmt)
        except Exception:
            pass
    try:
        scur.execute(f"SET query_timeout = {int(query_timeout)}")
        scur.execute("SET enable_spill = true")
    except Exception:
        pass


def _log_his_run_view(
    scur,
    db: str,
    *,
    view_name: str,
    table_name: str,
    total_rows: int,
    view_level: int,
    start_time: dt.datetime,
    end_time: dt.datetime,
    pv_id: int,
    running_id: str,
    exec_mode: str,
    status: str,
    error_message: str = "",
) -> None:
    dur = round(max(0.0, (end_time - start_time).total_seconds()), 3)
    try:
        scur.execute(
            f"INSERT INTO `{db}`.`HIS_RUN_VIEW` "
            "(VIEW_NAME, TABLE_NAME, TOTAL_ROWS, VIEW_LEVEL, CREATE_TIME, END_TIME, "
            "DURATION_PROCES, PHANVUNG_ID, RUNNING_ID, EXEC_MODE, STATUS, ERROR_MESSAGE) "
            "VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)",
            (
                view_name[:255],
                table_name[:255],
                int(total_rows),
                int(view_level or 0),
                start_time.strftime("%Y-%m-%d %H:%M:%S"),
                end_time.strftime("%Y-%m-%d %H:%M:%S"),
                dur,
                int(pv_id),
                running_id[:255],
                exec_mode[:32],
                status[:32],
                (error_message or "")[:4000],
            ),
        )
    except Exception:
        pass


def _log_transform(
    scur,
    db: str,
    *,
    action: str,
    view_name: str,
    create_sql: str,
    insert_sql: str,
    error: str,
    start_time: dt.datetime,
    end_time: dt.datetime,
    running_id: str,
) -> None:
    dur = round(max(0.0, (end_time - start_time).total_seconds()), 3)
    try:
        scur.execute(
            f"INSERT INTO `{db}`.`TABLE_TRANSFORM_LOG` "
            "(ACTION, VIEW_NAME, CREATE_SQL, INSERT_SQL, ERROR, START_TIME, END_TIME, DURATION_PROCES, RUNNING_ID) "
            "VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)",
            (
                action[:64],
                (view_name or "")[:255],
                (create_sql or "")[:65000],
                (insert_sql or "")[:65000],
                (error or "SUCCESS")[:4000],
                start_time.strftime("%Y-%m-%d %H:%M:%S"),
                end_time.strftime("%Y-%m-%d %H:%M:%S"),
                dur,
                (running_id or "")[:255],
            ),
        )
    except Exception:
        pass


# ==============================================================================
# 1. Freeze Variable Snapshot (Single Source of Truth for Daily Run)
# ==============================================================================
def _eval_var_expr_on_sr(scur, expr: str) -> Tuple[Optional[str], Optional[str]]:
    """Evaluate a dynamic variable expression on StarRocks 4.1.8 (static constants pass straight through)."""
    from .catalog import _is_literal

    raw = (expr or "").strip()
    if not raw:
        return "", None
    # Pure numeric literal
    if re.fullmatch(r"-?\d+(\.\d+)?", raw):
        return raw, None
    # Pure single-quoted literal (not an expression with concatenated functions)
    if re.fullmatch(r"'[^']*'", raw):
        return raw[1:-1], None
    # Parenthesized static IN-list (e.g. "('A', 'B')" or "(1, 2)")
    if raw.startswith("(") and raw.endswith(")") and _is_literal(raw) and not re.fullmatch(r"\([\d\s+\-*/.]+\)", raw):
        return raw, None
    # Unquoted static text / timestamp constant (e.g. 'AGG', '20250322 00:00:00') with no SQL functions/keywords
    if _is_literal(raw) and not re.fullmatch(r"[\d\s+\-*/().]+", raw):
        return raw, None
    # Rewrite a couple of SingleStore/Oracle idioms if present directly in _PRO
    sr_expr = raw
    sr_expr = re.sub(r"\bSYSDATE\b", "NOW()", sr_expr, flags=re.I)
    sr_expr = re.sub(r"\bAS\s+UNSIGNED\b", "AS BIGINT", sr_expr, flags=re.I)
    # Try direct SELECT on StarRocks (skip direct attempt if Oracle-only TO_NUMBER/TO_CHAR/ADD_MONTHS is present)
    try:
        if re.search(r"\b(TO_NUMBER|TO_CHAR|TO_DATE|ADD_MONTHS|TRUNC)\s*\(", sr_expr, flags=re.I):
            raise ValueError("Oracle function requires compiler translation")
        scur.execute(f"SELECT ({sr_expr})")
        row = scur.fetchone()
        val = "" if (row is None or row[0] is None) else str(row[0])
        return val, None
    except Exception as e1:
        # Fallback: compile via Ora2SrCompiler as SELECT (<expr>) FROM DUAL
        try:
            from .catalog import Catalog

            art = compile_view_sql("_VAR_EVAL", f"SELECT ({raw}) AS V FROM DUAL", Catalog(target_schema="vnptraw_daily"))
            if art.sr_sql:
                scur.execute(art.sr_sql)
                row = scur.fetchone()
                val = "" if (row is None or row[0] is None) else str(row[0])
                return val, None
        except Exception:
            pass
        return raw, str(e1)[:500]


def freeze_variable_snapshot(
    ora_conn,
    sr_conn,
    running_id: Optional[str] = None,
    overrides: Optional[Dict[str, Any]] = None,
) -> Tuple[str, Dict[str, dict]]:
    """
    Topologically evaluate all dynamic variables from PARTB_STATIC_ALLCODES_PRO (+ VW_TBL_KEYWORD_GROUP)
    ONCE on StarRocks 4.1.8 and persist into Oracle SR_VAR_SNAPSHOT under running_id.
    Ensures 100% consistent variable values across an entire multi-hour daily pipeline run (zero SingleStore dependency!).
    """
    rid = running_id or f"RUN_{dt.datetime.now():%Y%m%d_%H%M%S}_{uuid.uuid4().hex[:6]}"
    ocur = ora_conn.cursor()
    scur = sr_conn.cursor()
    _apply_session_settings(scur, session_init_sql())

    raw_vars: Dict[str, Tuple[str, str]] = {}
    # 1. Keyword groups. SingleStore resolves @@ vars from VW_PARTB_STATIC_ALLCODES = TBL_KEYWORD_GROUP UNION
    #    PARTB_STATIC_ALLCODES_PRO minus the names that are keyword groups: a keyword group always wins, so they are
    #    applied last (step 3b). Source (DG_SETTING KEYWORD_GROUP_SOURCE): SS (default) = the synced copy of the
    #    SingleStore table on StarRocks (same numbers as today's reports), ORACLE = governance table VW_TBL_KEYWORD_GROUP.
    kw_vars: Dict[str, str] = {}
    kw_source = "SS"
    try:
        ocur.execute("SELECT SETTING_VALUE FROM DG_SETTING WHERE SETTING_KEY = 'KEYWORD_GROUP_SOURCE'")
        r = ocur.fetchone()
        if r and (r[0] or "").strip().upper() in ("SS", "ORACLE"):
            kw_source = r[0].strip().upper()
    except Exception:
        pass
    try:
        if kw_source == "SS":
            scur.execute(
                "SELECT CONCAT('@@', GROUP_NAME, '@@'), CONCAT('(', GROUP_CONCAT(CONCAT('''', GROUP_VALUE, '''') "
                "ORDER BY GROUP_VALUE SEPARATOR ','), ')') FROM `vnptraw_daily`.`TBL_KEYWORD_GROUP` "
                "WHERE GROUP_NAME IS NOT NULL AND GROUP_NAME <> '' GROUP BY GROUP_NAME"
            )
            kw_rows = scur.fetchall()
            if not kw_rows:
                raise RuntimeError("TBL_KEYWORD_GROUP on StarRocks is empty")
        else:
            ocur.execute("SELECT LOV_CODE, LOV_VALUE FROM VW_TBL_KEYWORD_GROUP WHERE LOV_CODE IS NOT NULL")
            kw_rows = ocur.fetchall()
        for code, val in kw_rows:
            if code:
                kw_vars[code.strip().upper()] = (val or "").strip()
    except Exception as e:  # noqa: BLE001
        logging.getLogger("daily_runner").warning("keyword groups from %s not read (%s), using Oracle", kw_source, e)
        try:
            ocur.execute("SELECT LOV_CODE, LOV_VALUE FROM VW_TBL_KEYWORD_GROUP WHERE LOV_CODE IS NOT NULL")
            kw_vars = {c.strip().upper(): (v or "").strip() for c, v in ocur.fetchall() if c}
        except Exception:
            pass
    # 2. Baseline from PARTB_STATIC_ALLCODES
    ocur.execute(
        "SELECT LOV_CODE, LOV_VALUE, NVL(DATA_TYPE, 'VARCHAR2') "
        "FROM PARTB_STATIC_ALLCODES WHERE PURPOSE_CODE = 'DYNAMIC_SYSTEMVAR'"
    )
    for code, val, dtype in ocur.fetchall():
        if code:
            k = code.strip().upper()
            raw_vars[k] = ((val or "").strip(), (dtype or "VARCHAR2").strip().upper())

    # 3. Authoritative StarRocks expressions from PARTB_STATIC_ALLCODES_PRO
    ocur.execute(
        "SELECT LOV_CODE, LOV_VALUE, NVL(DATA_TYPE, 'VARCHAR2') "
        "FROM PARTB_STATIC_ALLCODES_PRO WHERE PURPOSE_CODE = 'DYNAMIC_SYSTEMVAR'"
    )
    for code, val, dtype in ocur.fetchall():
        if code:
            k = code.strip().upper()
            raw_vars[k] = ((val or "").strip(), (dtype or "VARCHAR2").strip().upper())

    # 3b. Keyword groups win over PARTB_STATIC_ALLCODES(_PRO) (SingleStore VW_PARTB_STATIC_ALLCODES semantics)
    for k, v in kw_vars.items():
        raw_vars[k] = (v, "VARCHAR2")

    # 4. Caller base-date overrides (e.g., backfill / BR_T1 custom run date)
    if overrides:
        for ok, ov in overrides.items():
            tok = ok.strip().upper()
            if not tok.startswith("@@"):
                tok = f"@@{tok}@@"
            raw_vars[tok] = (str(ov).strip(), raw_vars.get(tok, ("", "VARCHAR2"))[1])

    # 5. Topological evaluation on StarRocks: base vars first -> substitute evaluated literal into dependents!
    evaluated: Dict[str, Tuple[str, Optional[str], str]] = {}
    for k, (raw_expr, _dtype) in raw_vars.items():
        if k in PV_ID_TOKENS or k in PV_NAME_TOKENS or "PHANVUNG_ID@@" in k or "PHANVUNGID@@" in k:
            evaluated[k] = (raw_expr, None, "PROVINCE_PARAM")

    for _pass in range(8):
        progressed = False
        for k, (raw_expr, _dtype) in sorted(raw_vars.items()):
            if k in evaluated:
                continue
            deps = [f"@@{m.group(1).upper()}@@" for m in _VAR_RE.finditer(raw_expr)]
            if any(d in raw_vars and d != k and d not in evaluated for d in deps):
                continue
            expr = raw_expr
            for d in deps:
                if d in evaluated:
                    dv = evaluated[d][0]
                    lit = dv if re.fullmatch(r"-?\d+(\.\d+)?", dv) else ("'" + dv.replace("'", "''") + "'")
                    expr = re.sub(re.escape(d), lambda _m, rep=lit: rep, expr, flags=re.I)
            if expr.startswith("(") and expr.endswith(")") and "," in expr:
                evaluated[k] = (expr, None, "OK")
            else:
                val, err = _eval_var_expr_on_sr(scur, expr)
                evaluated[k] = (val or "", err, "OK" if err is None else "FALLBACK_RAW")
            progressed = True
        if not progressed:
            break

    # Any cycle / unresolved var gets fallback evaluation
    for k, (raw_expr, _dtype) in raw_vars.items():
        if k not in evaluated:
            val, err = _eval_var_expr_on_sr(scur, raw_expr)
            evaluated[k] = (val or "", err, "OK" if err is None else "FALLBACK_RAW")

    snapshot: Dict[str, dict] = {}
    ocur.execute("DELETE FROM SR_VAR_SNAPSHOT WHERE RUNNING_ID = :1", [rid])
    for k, (raw_expr, dtype) in sorted(raw_vars.items()):
        val, err, st = evaluated[k]
        snapshot[k] = {
            "raw": raw_expr,
            "value": val,
            "data_type": dtype,
            "status": st,
            "error": err,
        }
        ocur.execute(
            "INSERT INTO SR_VAR_SNAPSHOT (RUNNING_ID, VAR_NAME, RAW_EXPR, RESOLVED_VAL, DATA_TYPE, STATUS, ERROR_MSG) "
            "VALUES (:1, :2, :3, :4, :5, :6, :7)",
            [rid, k[:255], raw_expr[:3900], (val or "")[:3900], dtype[:50], st[:30], (err or "")[:990]],
        )
    ora_conn.commit()
    ocur.close()
    scur.close()
    return rid, snapshot


def load_variable_snapshot(ora_conn, running_id: str) -> Dict[str, dict]:
    cur = ora_conn.cursor()
    cur.execute(
        "SELECT VAR_NAME, RAW_EXPR, RESOLVED_VAL, DATA_TYPE, STATUS, ERROR_MSG "
        "FROM SR_VAR_SNAPSHOT WHERE RUNNING_ID = :1",
        [running_id],
    )
    out = {}
    for vn, raw, val, dtype, st, err in cur.fetchall():
        out[vn.upper()] = {"raw": raw, "value": val, "data_type": dtype, "status": st, "error": err}
    cur.close()
    return out


# ==============================================================================
# 2. transform_sql — Direct Replacement for pr_transform_sql_statistic
# ==============================================================================
def _substitute_overrides(sql: str, overrides: Optional[Dict[str, Any]]) -> Tuple[str, Dict[str, str]]:
    if not overrides:
        return sql, {}
    used = {}
    def _sub(seg: str) -> str:
        out = seg
        for k, v in overrides.items():
            tok = k.upper() if k.startswith("@@") else f"@@{k.upper()}@@"
            if tok in out.upper():
                val_s = "" if v is None else str(v)
                out = re.sub(re.escape(tok), lambda _m, rep=val_s: rep, out, flags=re.IGNORECASE)
                used[tok] = val_s
        return out
    return _transform_outside_comments(sql, _sub), used


def transform_sql(
    ora_conn,
    sr_conn,
    *,
    view_name: str,
    sql: str,
    cfg: Optional[Config] = None,
    cat=None,
    running_id: Optional[str] = None,
    overrides: Optional[Dict[str, Any]] = None,
    log_to_sr: bool = True,
    target_db: Optional[str] = None,
) -> dict:
    """
    Compile Oracle SQL with @@VAR@@ placeholders -> StarRocks 4.1.8 SQL.
    Replaces SingleStore pr_transform_sql_statistic & pr_transform_query_echo.
    """
    t0 = time.time()
    start_dt = dt.datetime.now()
    cfg = cfg or Config()
    db = target_db or cfg.sr_db
    rid = running_id or f"XFORM_{start_dt:%Y%m%d_%H%M%S}"
    if cat is None:
        cat = load_catalog(cfg, ora_conn, sr_conn)

    # Merge snapshot + explicit overrides
    merged_overrides: Dict[str, Any] = {}
    if running_id:
        snap = load_variable_snapshot(ora_conn, running_id)
        for vn, info in snap.items():
            if info.get("status") == "OK":
                merged_overrides[vn] = info["value"]
    if overrides:
        merged_overrides.update(overrides)

    # Apply explicit overrides only for keys present in overrides/snapshot
    pre_sql, vars_used = _substitute_overrides(sql, merged_overrides)
    art = compile_view_sql(view_name or "_AD_HOC", pre_sql, cat)
    if art.params:
        vars_used.update(art.params)

    # Rewrite target DB prefix if running against a sandbox DB
    sr_sql = art.sr_sql or ""
    if sr_sql and db.lower() != cfg.sr_db.lower():
        sr_sql = sr_sql.replace(f"`{cfg.sr_db}`.", f"`{db}`.")

    ok = art.status in ("COMPILED", "VERIFIED") and bool(sr_sql)
    err = "" if ok else f"{art.reason_code}: {art.reason_detail}"
    end_dt = dt.datetime.now()

    if log_to_sr:
        scur = sr_conn.cursor()
        _log_transform(
            scur,
            db,
            action="SQL_STATISTIC",
            view_name=view_name or "_AD_HOC",
            create_sql=sql,
            insert_sql=sr_sql if ok else f"ERROR:{err}",
            error="SUCCESS" if ok else err,
            start_time=start_dt,
            end_time=end_dt,
            running_id=rid,
        )
        scur.close()

    return {
        "ok": ok,
        "view_name": view_name,
        "running_id": rid,
        "sr_sql": sr_sql,
        "ora_sql_bound": art.ora_sql_bound,
        "status": art.status,
        "reason_code": art.reason_code,
        "error": err,
        "rules_applied": art.rules_applied,
        "deps": art.deps,
        "vars_used": vars_used,
        "duration_sec": round(time.time() - t0, 3),
    }


# ==============================================================================
# 3. Incremental Key Publish on StarRocks 4.1.8 (for p_coe_run_col)
# ==============================================================================
def _detect_sr_table_model(scur, db: str, table: str) -> Tuple[str, Optional[str]]:
    """Return (model_type: 'PRIMARY'|'DUPLICATE'|'AGGREGATE'|'UNIQUE', partition_col or None)."""
    scur.execute(f"SHOW CREATE TABLE `{db}`.`{table}`")
    row = scur.fetchone()
    ddl = row[1] if row and len(row) > 1 else ""
    u = ddl.upper()
    model = "DUPLICATE"
    if "PRIMARY KEY(" in u:
        model = "PRIMARY"
    elif "UNIQUE KEY(" in u:
        model = "UNIQUE"
    elif "AGGREGATE KEY(" in u:
        model = "AGGREGATE"
    m_part = re.search(r"PARTITION\s+BY\s+(?:RANGE|LIST)?\s*\(\s*`?([A-Za-z0-9_]+)`?\s*\)", ddl, re.I)
    part_col = m_part.group(1).upper() if m_part else None
    return model, part_col


def _dq_gate(cfg, target: str, stg: str) -> Optional[str]:
    """20261125 data-quality gate (DG_SETTING DQ_GATE = Y): the CRITICAL rules of `target` are run on the freshly built
    staging table; a message means "do not publish" (the old data stays). Never blocks when the gate itself fails."""
    try:
        from Ora2SrCompiler.dg import core as _core, dq as _dq   # late import: dg imports this module
        if _core._CFG is None:
            _core.init(cfg)
        ok, msg, _ = _dq.gate_check(target, stg)
        return None if ok else "Chặn xuất bản (chất lượng dữ liệu): " + msg
    except Exception as e:  # noqa: BLE001
        logging.getLogger("daily_runner").warning("dq gate skipped for %s: %s", target, e)
        return None


def _incremental_publish(
    scur,
    db: str,
    target_table: str,
    delta_table: str,
    run_cols: List[str],
) -> Tuple[str, int]:
    """
    Atomically merge delta_table into target_table by key columns `run_cols`.
    Works on PRIMARY KEY tables (DELETE USING + INSERT) AND DUPLICATE KEY tables
    (vectorized LEFT ANTI JOIN rebuild + atomic SWAP WITH).
    """
    live = find_table(scur, db, target_table)
    target = live or target_table
    if not live:
        # First-ever load: simply rename delta -> target
        scur.execute(f"ALTER TABLE `{db}`.`{delta_table}` RENAME `{target}`")
        scur.execute(f"SELECT COUNT(*) FROM `{db}`.`{target}`")
        return "FIRST_LOAD_RENAME", int(scur.fetchone()[0])

    # Check delta row count (safety guard: do not silently wipe live table if delta is empty)
    scur.execute(f"SELECT COUNT(*) FROM `{db}`.`{delta_table}`")
    delta_cnt = int(scur.fetchone()[0])
    if delta_cnt == 0:
        scur.execute(f"DROP TABLE IF EXISTS `{db}`.`{delta_table}`")
        scur.execute(f"SELECT COUNT(*) FROM `{db}`.`{target}`")
        return "INCREMENTAL_NOOP_EMPTY_DELTA", int(scur.fetchone()[0])

    model_type, part_col = _detect_sr_table_model(scur, db, target)
    keys = [c.strip().strip("`") for c in run_cols if c.strip()]

    # Path A: PRIMARY KEY table -> native DELETE USING + INSERT INTO
    if model_type == "PRIMARY":
        cond = " AND ".join(f"t.`{k}` <=> d.`{k}`" for k in keys)
        scur.execute(f"DELETE FROM `{db}`.`{target}` t USING `{db}`.`{delta_table}` d WHERE {cond}")
        scur.execute(f"INSERT INTO `{db}`.`{target}` SELECT * FROM `{db}`.`{delta_table}`")
        scur.execute(f"DROP TABLE IF EXISTS `{db}`.`{delta_table}`")
        scur.execute(f"SELECT COUNT(*) FROM `{db}`.`{target}`")
        return "INCREMENTAL_PK_DELETE_INSERT", int(scur.fetchone()[0])

    # Path B: Universal Atomic Rebuild via LEFT ANTI JOIN + SWAP WITH (works on DUPLICATE KEY!)
    new_tbl = f"{target}__INCNEW"
    scur.execute(f"DROP TABLE IF EXISTS `{db}`.`{new_tbl}`")
    distinct_keys = ", ".join(f"`{k}`" for k in keys)
    anti_cond = " AND ".join(f"t.`{k}` <=> d.`{k}`" for k in keys)
    scur.execute(
        f"CREATE TABLE `{db}`.`{new_tbl}` AS "
        f"SELECT t.* FROM `{db}`.`{target}` t "
        f"LEFT ANTI JOIN (SELECT DISTINCT {distinct_keys} FROM `{db}`.`{delta_table}`) d ON {anti_cond} "
        f"UNION ALL "
        f"SELECT * FROM `{db}`.`{delta_table}`"
    )
    scur.execute(f"ALTER TABLE `{db}`.`{target}` SWAP WITH `{new_tbl}`")
    scur.execute(f"DROP TABLE IF EXISTS `{db}`.`{new_tbl}`")
    scur.execute(f"DROP TABLE IF EXISTS `{db}`.`{delta_table}`")
    scur.execute(f"SELECT COUNT(*) FROM `{db}`.`{target}`")
    return "INCREMENTAL_ATOMIC_SWAP", int(scur.fetchone()[0])


# ==============================================================================
# 4. run_view_pv — Complete StarRocks Replacement for PR_INSERT_DATA_VIEW_PV
# ==============================================================================
@dataclass
class RunViewPVResult:
    view_code: str
    table_name: str
    running_id: str
    exec_mode: str
    status: str  # SUCCESS | FAIL | SKIPPED
    total_rows: int = 0
    duration_sec: float = 0.0
    provinces_ok: int = 0
    provinces_total: int = 0
    publish_strategy: str = ""
    error: str = ""
    legacy_echo: str = ""  # "total_row|SUCCESS" matching SingleStore ECHO format


def _fetch_provinces(scur, db: str) -> List[Tuple[int, str]]:
    """Fetch VNPT province list (TINH_ID=28 first, then <67 or 97,98), matching PR_INSERT_DATA_VIEW_PV."""
    for schema in (db, "vnptraw_daily"):
        try:
            scur.execute(
                "SELECT TID, TENTAT FROM ("
                "  SELECT DISTINCT CAST(TINH_ID AS INT) AS TID, COALESCE(CAST(TENTAT AS VARCHAR), '') AS TENTAT "
                f"  FROM `{schema}`.`ONEBSS_CSS_TINH` "
                "  WHERE CAST(TINH_ID AS INT) < 67 OR CAST(TINH_ID AS INT) IN (97, 98)"
                ") _pv_t "
                "ORDER BY CASE WHEN TID = 28 THEN 0 ELSE 1 END, TID ASC"
            )
            rows = [(int(r[0]), str(r[1])) for r in scur.fetchall() if r[0] is not None]
            if rows:
                return rows
        except Exception:
            continue
    # Never fall back to a single province: a PARTITION_LOOP model would then publish 1/65 of its data as if complete.
    raise RuntimeError("Không đọc được danh sách tỉnh từ ONEBSS_CSS_TINH (bảng rỗng hoặc lỗi) - dừng để tránh nạp thiếu tỉnh")


def _bind_pv(sr_tpl: str, sentinel_id: str, pv_id: int, pv_name: str) -> str:
    """Put one province into the compiled template (sentinel id only as a whole number, name as an escaped literal)."""
    out = re.sub(r"(?<![0-9.])" + re.escape(sentinel_id) + r"(?![0-9.])", str(int(pv_id)), sr_tpl)
    return out.replace("'__PV_NAME_SENTINEL__'", _sql_str(pv_name))


def _stage_sql_into_table(scur, db: str, stg_table: str, sql: str) -> None:
    scur.execute(f"DROP TABLE IF EXISTS `{db}`.`{stg_table}`")
    try:
        scur.execute(f"CREATE TABLE `{db}`.`{stg_table}` AS SELECT * FROM ( {sql.strip()} ) AS `_pv_src`")
    except Exception as e:
        if "should not specify aggregate type" not in str(e):
            raise
        scur.execute(f"DROP TABLE IF EXISTS `{db}`.`{stg_table}`")
        _explicit_stage(scur, db, stg_table, sql)


def _fetch_view_sql_and_meta(ora_conn, view_code: str):
    """
    v5 Unified Model Metadata Reader (100% DG_SQL_MODEL + SR_ARTIFACT, zero legacy CalcMap / TBENGEN).
    Returns (table_name, sr_sql, ora_sql_template, level, incremental_keys, exec_mode, materialization, is_dg_model).
    """
    vc = view_code.strip().upper()
    cur = ora_conn.cursor()

    table_name = None
    level = 1
    inc_keys = None
    exec_mode = "AUTO"
    materialization = "TABLE"
    ora_tpl = None

    cur.execute(
        "SELECT SQL_ORACLE, EXEC_MODE, INCREMENTAL_KEYS, MATERIALIZATION, NVL(RUN_LEVEL, 1) "
        "FROM DG_SQL_MODEL WHERE UPPER(VIEW_CODE) = :1 AND IS_ACTIVE = 'Y'",
        [vc],
    )
    rm = cur.fetchone()
    is_dg_model = bool(rm)
    if rm:
        ora_tpl = rm[0].read() if hasattr(rm[0], "read") else rm[0]
        exec_mode = (rm[1] or "AUTO").upper()
        materialization = (rm[3] or "TABLE").upper()
        inc_keys = rm[2] if materialization == "INCREMENTAL" else None
        level = int(rm[4] or 1)
        table_name = vc

    sr_sql = None
    cur.execute(
        "SELECT SR_SQL, ORA_SQL FROM SR_ARTIFACT "
        "WHERE UPPER(VIEW_CODE) = :1 AND IS_ACTIVE = 'Y' AND STATUS = 'VERIFIED' AND CUTOVER_FLAG = 'Y'",
        [vc],
    )
    ra = cur.fetchone()
    if ra:
        sr_sql = ra[0].read() if hasattr(ra[0], "read") else ra[0]
        if not ora_tpl and ra[1] is not None:
            ora_tpl = ra[1].read() if hasattr(ra[1], "read") else ra[1]
    cur.close()
    return table_name, sr_sql, ora_tpl, level, inc_keys, exec_mode, materialization, is_dg_model


def run_view_pv(
    cfg: Config,
    *,
    view_code: str,
    table_name: Optional[str] = None,
    sql: Optional[str] = None,
    level: Optional[int] = None,
    run_col: Optional[str] = None,
    env: str = "PROD",
    running_id: Optional[str] = None,
    target_db: Optional[str] = None,
    exec_mode: Optional[str] = None,
    overrides: Optional[Dict[str, Any]] = None,
    pv_workers: int = 4,
    provinces: Optional[List[Tuple[int, str]]] = None,
    query_timeout: int = 3600,
    progress_cb: Optional[Callable[[dict], None]] = None,
    cat=None,
) -> RunViewPVResult:
    """
    Execute a view materialization into StarRocks 4.1.8 (`TBENGEN_*`).
    Supports:
      - SINGLE_SHOT: atomic CTAS __STG + SWAP WITH
      - PARTITION_LOOP: 65 provinces in parallel into __STG, then 1 atomic SWAP WITH (zero partial-province exposure!)
      - INCREMENTAL (run_col): atomic LEFT ANTI JOIN + SWAP WITH (DUPLICATE KEY) or DELETE USING + INSERT (PRIMARY KEY)
    """
    t0 = time.time()
    start_dt = dt.datetime.now()
    db = target_db or cfg.sr_db
    rid = running_id or f"PV_{start_dt:%Y%m%d_%H%M%S}_{uuid.uuid4().hex[:6]}"
    init_sql = session_init_sql()

    ora_conn = ora_connect(cfg)
    sr_conn = sr_connect(cfg, db)
    scur = sr_conn.cursor()
    _apply_session_settings(scur, init_sql, query_timeout)
    held_lock: Optional[threading.Lock] = None

    try:
        (meta_tbl, meta_sr_sql, meta_ora_tpl, meta_lvl, meta_inc, meta_mode,
         meta_mat, is_dg_model) = _fetch_view_sql_and_meta(ora_conn, view_code)
        target_tbl = (table_name or meta_tbl or "").strip().upper()
        eff_level = level or meta_lvl
        eff_run_col = run_col if run_col is not None else meta_inc
        eff_mode = (exec_mode or meta_mode or "AUTO").upper()

        if not target_tbl:
            return RunViewPVResult(
                view_code, "", rid, eff_mode, "SKIPPED",
                error="Thiếu tên bảng đích trên StarRocks",
                legacy_echo="-1|ERROR: NO TABLE",
            )
        is_studio_table = bool(
            is_dg_model
            and target_tbl == view_code.strip().upper()
            and re.fullmatch(r"(DM|RPT)_[A-Z0-9_]{2,61}", target_tbl)
        )
        if not is_studio_table:
            # Never SWAP over an unmanaged source table (ONEBSS_*, BILLING_*, ...) or retired TBENGEN_*:
            # only registered SQL Studio models (DM_* / RPT_*) in DG_SQL_MODEL may be published.
            return RunViewPVResult(
                view_code, target_tbl, rid, eff_mode, "FAIL",
                error=f"Bảng đích {target_tbl} không thuộc danh mục cho phép nạp (chỉ cho phép model DM_*/RPT_* trong DG_SQL_MODEL)",
                legacy_echo="-1|ERROR: BAD TABLE",
            )
        if meta_mat == "VIEW" and not sql:
            return RunViewPVResult(
                view_code, target_tbl, rid, eff_mode, "SKIPPED",
                error="MATERIALIZATION=VIEW: the model only stores its definition, no table is loaded",
                legacy_echo="-1|SKIPPED: VIEW",
            )
        if eff_run_col and eff_run_col.strip() and not valid_key_list(eff_run_col):
            return RunViewPVResult(
                view_code, target_tbl, rid, eff_mode, "FAIL",
                error=f"Invalid incremental key list: {eff_run_col[:200]}", legacy_echo="-1|ERROR: BAD KEYS",
            )
        if not sql and not meta_sr_sql:
            # Same gate as the executors: no VERIFIED + cutover artifact that is newer than the last successful view
            # generation -> do not run (not even from the Oracle template, which was never verified in that state).
            _log_his_run_view(
                scur, db, view_name=view_code, table_name=target_tbl, total_rows=-1,
                view_level=eff_level, start_time=start_dt, end_time=dt.datetime.now(),
                pv_id=0, running_id=rid, exec_mode=eff_mode, status="FAIL", error_message="NO VERIFIED ARTIFACT",
            )
            return RunViewPVResult(
                view_code, target_tbl, rid, eff_mode, "FAIL",
                error="No VERIFIED + cutover StarRocks artifact newer than the last view generation (see SR_ARTIFACT)",
                legacy_echo="-1|ERROR: NO SQL",
            )

        # Determine source SQL: caller SQL > ORA template (if province loop or snapshot/overrides) > precompiled SR_SQL
        raw_input_sql = sql
        use_pv_loop = False
        if raw_input_sql:
            use_pv_loop = (eff_mode == "PARTITION_LOOP") or (eff_mode == "AUTO" and has_province_placeholder(raw_input_sql))
        elif meta_ora_tpl and (eff_mode == "PARTITION_LOOP" or (eff_mode == "AUTO" and has_province_placeholder(meta_ora_tpl))):
            raw_input_sql = meta_ora_tpl
            use_pv_loop = True
        elif meta_ora_tpl and (overrides or running_id):
            raw_input_sql = meta_ora_tpl
        else:
            raw_input_sql = None  # already compiled + verified StarRocks SQL

        is_incremental = bool(eff_run_col and eff_run_col.strip())
        run_cols = [c.strip() for c in (eff_run_col or "").split(",") if c.strip()]
        live = find_table(scur, db, target_tbl)
        real_target = live or target_tbl
        held_lock = _try_lock_table(db, real_target)
        if held_lock is None:
            return RunViewPVResult(
                view_code, real_target, rid, eff_mode, "FAIL",
                error=f"TABLE_BUSY: another Studio load of {db}.{real_target} is running",
                legacy_echo="-1|ERROR: BUSY",
            )
        stg_tbl = f"{real_target}{STUDIO_DELTA_SUFFIX}" if is_incremental else f"{real_target}{STUDIO_STG_SUFFIX}"

        # ------------------------------------------------------------------
        # MODE A: PARTITION_LOOP (65 provinces into staging, then atomic swap)
        # ------------------------------------------------------------------
        if use_pv_loop:
            eff_mode = "PARTITION_LOOP"
            tpl_norm = _normalize_pv_placeholders(raw_input_sql or "")
            # Replace non-province @@VAR@@ and compile template once (keeping TRANSFORM_PV_ID / TRANSFORM_PV_NAME)
            # First compile with sentinel literals so Ora2SrCompiler validates & translates all Oracle functions cleanly!
            sentinel_id = "999991"
            sentinel_name = "'__PV_NAME_SENTINEL__'"
            test_sql = tpl_norm.replace("TRANSFORM_PV_ID", sentinel_id)
            test_sql = re.sub(r"'TRANSFORM_PV_NAME'|TRANSFORM_PV_NAME", sentinel_name, test_sql)
            xform = transform_sql(
                ora_conn, sr_conn, view_name=view_code, sql=test_sql,
                cfg=cfg, cat=cat, running_id=running_id, overrides=overrides,
                log_to_sr=True, target_db=db,
            )
            if not xform["ok"]:
                err = xform["error"]
                _log_his_run_view(
                    scur, db, view_name=view_code, table_name=real_target, total_rows=-2,
                    view_level=eff_level, start_time=start_dt, end_time=dt.datetime.now(),
                    pv_id=0, running_id=rid, exec_mode=eff_mode, status="FAIL", error_message=err,
                )
                return RunViewPVResult(
                    view_code, real_target, rid, eff_mode, "FAIL",
                    duration_sec=round(time.time() - t0, 2), error=err, legacy_echo=f"-2|ERROR: {err}",
                )

            sr_tpl = xform["sr_sql"]
            pv_list = provinces if provinces is not None else _fetch_provinces(scur, db)
            pv_total = len(pv_list)
            if pv_total == 0:
                err = "Không tìm thấy danh sách tỉnh để chạy phân vùng (pv_list rỗng)."
                return RunViewPVResult(
                    view_code, real_target, rid, eff_mode, "FAIL",
                    provinces_ok=0, provinces_total=0,
                    duration_sec=round(time.time() - t0, 2), error=err,
                    legacy_echo=f"-2|ERROR: {err}",
                )
            pv_ok = 0
            pv_errors: List[str] = []

            # Step 1: Run first province (TINH_ID=28) to create staging table schema & validate live execution
            first_id, first_name = pv_list[0]
            pv_start = dt.datetime.now()
            first_sql = _bind_pv(sr_tpl, sentinel_id, first_id, first_name)
            try:
                _stage_sql_into_table(scur, db, stg_tbl, first_sql)
                scur.execute(f"SELECT COUNT(*) FROM `{db}`.`{stg_tbl}`")
                r0_cnt = int(scur.fetchone()[0])
                pv_ok += 1
                _log_his_run_view(
                    scur, db, view_name=view_code, table_name=real_target, total_rows=r0_cnt,
                    view_level=eff_level, start_time=pv_start, end_time=dt.datetime.now(),
                    pv_id=first_id, running_id=rid, exec_mode=eff_mode, status="SUCCESS",
                )
                if progress_cb:
                    progress_cb({"view_code": view_code, "done": pv_ok, "total": pv_total, "pv_id": first_id, "rows": r0_cnt, "status": "SUCCESS"})
            except Exception as e:
                err = str(e).splitlines()[0][:2000]
                _log_his_run_view(
                    scur, db, view_name=view_code, table_name=real_target, total_rows=-2,
                    view_level=eff_level, start_time=pv_start, end_time=dt.datetime.now(),
                    pv_id=first_id, running_id=rid, exec_mode=eff_mode, status="FAIL", error_message=err,
                )
                scur.execute(f"DROP TABLE IF EXISTS `{db}`.`{stg_tbl}`")
                return RunViewPVResult(
                    view_code, real_target, rid, eff_mode, "FAIL",
                    provinces_ok=0, provinces_total=pv_total,
                    duration_sec=round(time.time() - t0, 2), error=f"PV {first_id}: {err}",
                    legacy_echo=f"-2|ERROR: {err}",
                )

            # Step 2: Run remaining provinces in parallel into stg_tbl with automatic retry on transient/OOM errors
            lock = threading.Lock()

            def _run_one_pv(pv_id: int, pv_name: str):
                nonlocal pv_ok
                p_t0 = dt.datetime.now()
                pv_sql = _bind_pv(sr_tpl, sentinel_id, pv_id, pv_name)
                last_err = None
                for attempt in range(3):
                    c = sr_connect(cfg, db)
                    cur = c.cursor()
                    try:
                        _apply_session_settings(cur, init_sql, query_timeout)
                        cur.execute(f"INSERT INTO `{db}`.`{stg_tbl}` SELECT * FROM ( {pv_sql.strip()} ) AS `_pv_src`")
                        rc = max(0, int(cur.rowcount or 0))
                        _log_his_run_view(
                            cur, db, view_name=view_code, table_name=real_target, total_rows=rc,
                            view_level=eff_level, start_time=p_t0, end_time=dt.datetime.now(),
                            pv_id=pv_id, running_id=rid, exec_mode=eff_mode, status="SUCCESS",
                        )
                        with lock:
                            pv_ok += 1
                            if progress_cb:
                                progress_cb({"view_code": view_code, "done": pv_ok, "total": pv_total, "pv_id": pv_id, "rows": rc, "status": "SUCCESS"})
                        return True, None
                    except Exception as e:
                        last_err = str(e).splitlines()[0][:1000]
                        if attempt < 2 and any(k in last_err.upper() for k in ("MEMORY", "OOM", "TIMEOUT", "DEADLOCK", "BUSY")):
                            time.sleep(3 * (attempt + 1))
                            continue
                        break
                    finally:
                        try:
                            cur.close()
                        except Exception:
                            pass
                        try:
                            c.close()
                        except Exception:
                            pass
                # Record failure
                try:
                    c2 = sr_connect(cfg, db)
                    try:
                        c2cur = c2.cursor()
                        try:
                            _log_his_run_view(
                                c2cur, db, view_name=view_code, table_name=real_target, total_rows=-3,
                                view_level=eff_level, start_time=p_t0, end_time=dt.datetime.now(),
                                pv_id=pv_id, running_id=rid, exec_mode=eff_mode, status="FAIL", error_message=last_err or "",
                            )
                        finally:
                            c2cur.close()
                    finally:
                        c2.close()
                except Exception:
                    pass
                with lock:
                    pv_errors.append(f"PV {pv_id}: {last_err}")
                    if progress_cb:
                        progress_cb({"view_code": view_code, "done": pv_ok, "total": pv_total, "pv_id": pv_id, "status": "FAIL", "error": last_err})
                return False, last_err

            if len(pv_list) > 1:
                with ThreadPoolExecutor(max_workers=max(1, min(pv_workers, len(pv_list) - 1))) as ex:
                    futs = [ex.submit(_run_one_pv, pid, pname) for pid, pname in pv_list[1:]]
                    for f in as_completed(futs):
                        f.result()

            if pv_errors:
                # Abort cleanly without touching production target table!
                scur.execute(f"DROP TABLE IF EXISTS `{db}`.`{stg_tbl}`")
                err_msg = f"{len(pv_errors)}/{pv_total} provinces failed: " + "; ".join(pv_errors[:3])
                return RunViewPVResult(
                    view_code, real_target, rid, eff_mode, "FAIL",
                    provinces_ok=pv_ok, provinces_total=pv_total,
                    duration_sec=round(time.time() - t0, 2), error=err_msg,
                    legacy_echo=f"-3|ERROR: {err_msg}",
                )

            # All 65/65 provinces succeeded -> ATOMIC PUBLISH (after the data-quality gate)
            gate_msg = _dq_gate(cfg, real_target, stg_tbl)
            if gate_msg:
                scur.execute(f"DROP TABLE IF EXISTS `{db}`.`{stg_tbl}`")
                raise RuntimeError(gate_msg)
            if is_incremental:
                pub_strategy, total_rows = _incremental_publish(scur, db, real_target, stg_tbl, run_cols)
            else:
                if live:
                    scur.execute(f"ALTER TABLE `{db}`.`{real_target}` SWAP WITH `{stg_tbl}`")
                    scur.execute(f"DROP TABLE IF EXISTS `{db}`.`{stg_tbl}`")
                else:
                    scur.execute(f"ALTER TABLE `{db}`.`{stg_tbl}` RENAME `{real_target}`")
                scur.execute(f"SELECT COUNT(*) FROM `{db}`.`{real_target}`")
                total_rows = int(scur.fetchone()[0])
                pub_strategy = "PV_LOOP_ATOMIC_SWAP"

            sr_sql_logged = sr_tpl

        # ------------------------------------------------------------------
        # MODE B: SINGLE_SHOT (or INCREMENTAL single-shot)
        # ------------------------------------------------------------------
        else:
            eff_mode = "INCREMENTAL" if is_incremental else "SINGLE_SHOT"
            if raw_input_sql is not None:
                xform = transform_sql(
                    ora_conn, sr_conn, view_name=view_code, sql=raw_input_sql,
                    cfg=cfg, cat=cat, running_id=running_id, overrides=overrides,
                    log_to_sr=True, target_db=db,
                )
                if not xform["ok"]:
                    err = xform["error"]
                    _log_his_run_view(
                        scur, db, view_name=view_code, table_name=real_target, total_rows=-2,
                        view_level=eff_level, start_time=start_dt, end_time=dt.datetime.now(),
                        pv_id=0, running_id=rid, exec_mode=eff_mode, status="FAIL", error_message=err,
                    )
                    return RunViewPVResult(
                        view_code, real_target, rid, eff_mode, "FAIL",
                        duration_sec=round(time.time() - t0, 2), error=err, legacy_echo=f"-2|ERROR: {err}",
                    )
                exec_sql = xform["sr_sql"]
            else:
                exec_sql = meta_sr_sql
                if db.lower() != cfg.sr_db.lower():
                    exec_sql = exec_sql.replace(f"`{cfg.sr_db}`.", f"`{db}`.")

            if is_incremental:
                _stage_sql_into_table(scur, db, stg_tbl, exec_sql)
                gate_msg = _dq_gate(cfg, real_target, stg_tbl)
                if gate_msg:
                    scur.execute(f"DROP TABLE IF EXISTS `{db}`.`{stg_tbl}`")
                    raise RuntimeError(gate_msg)
                pub_strategy, total_rows = _incremental_publish(scur, db, real_target, stg_tbl, run_cols)
            else:
                real_target = atomic_publish(scur, db, real_target, exec_sql, stg_suffix=STUDIO_STG_SUFFIX,
                                             gate=lambda stg, _t=real_target: _dq_gate(cfg, _t, stg))
                scur.execute(f"SELECT COUNT(*) FROM `{db}`.`{real_target}`")
                total_rows = int(scur.fetchone()[0])
                pub_strategy = "ATOMIC_SWAP"

            pv_ok, pv_total = 1, 1
            sr_sql_logged = exec_sql
            _log_his_run_view(
                scur, db, view_name=view_code, table_name=real_target, total_rows=total_rows,
                view_level=eff_level, start_time=start_dt, end_time=dt.datetime.now(),
                pv_id=0, running_id=rid, exec_mode=eff_mode, status="SUCCESS",
            )

        # Post-publish stats & metadata logging (only update production Oracle logs when db == prod)
        dur = round(time.time() - t0, 2)
        try:
            scur.execute(f"ANALYZE TABLE `{db}`.`{real_target}`")
        except Exception:
            pass
        if db.lower() == cfg.sr_db.lower():
            if cat is not None:
                try:
                    scur.execute(
                        "SELECT COLUMN_NAME, DATA_TYPE FROM information_schema.columns "
                        "WHERE TABLE_SCHEMA = %s AND UPPER(TABLE_NAME) = %s ORDER BY ORDINAL_POSITION",
                        (db, real_target.upper()),
                    )
                    cols = {r[0].upper(): r[1] for r in scur.fetchall()}
                    if cols:
                        cat.sr_tables[real_target.upper()] = real_target
                        cat.sr_columns[real_target.upper()] = {
                            cn: {"data_type": dt_s, "family": "STRING", "nullable": True}
                            for cn, dt_s in cols.items()
                        }
                except Exception:
                    pass
            ocur = ora_conn.cursor()
            try:
                _log_ss(scur, view_code, True, total_rows, None, eff_level, real_target, sr_sql_logged)
                _log_ora(ocur, view_code.upper(), True, total_rows, int(dur), None)
                ocur.execute(
                    """
                    UPDATE DG_SQL_MODEL
                       SET LAST_RUN_ID = :1, LAST_RUN_AT = SYSTIMESTAMP, LAST_RUN_STATUS = 'SUCCESS',
                           LAST_RUN_ROWS = :2, LAST_RUN_SEC = :3, LAST_RUN_ERROR = NULL
                     WHERE UPPER(VIEW_CODE) = :4
                    """,
                    [rid, total_rows, dur, view_code.upper()],
                )
                ora_conn.commit()
            except Exception:
                ora_conn.rollback()
            finally:
                ocur.close()

        return RunViewPVResult(
            view_code=view_code,
            table_name=real_target,
            running_id=rid,
            exec_mode=eff_mode,
            status="SUCCESS",
            total_rows=total_rows,
            duration_sec=dur,
            provinces_ok=pv_ok,
            provinces_total=pv_total,
            publish_strategy=pub_strategy,
            legacy_echo=f"{total_rows}|SUCCESS",
        )

    except Exception as e:
        err = str(e).splitlines()[0][:2000]
        dur = round(time.time() - t0, 2)
        try:
            _log_his_run_view(
                scur, db, view_name=view_code, table_name=table_name or "", total_rows=-4,
                view_level=level or 0, start_time=start_dt, end_time=dt.datetime.now(),
                pv_id=0, running_id=rid, exec_mode=exec_mode or "AUTO", status="FAIL", error_message=err,
            )
            if db.lower() == cfg.sr_db.lower():
                ocur = ora_conn.cursor()
                _log_ora(ocur, view_code.upper(), False, 0, int(dur), err)
                ocur.execute(
                    """
                    UPDATE DG_SQL_MODEL
                       SET LAST_RUN_ID = :1, LAST_RUN_AT = SYSTIMESTAMP, LAST_RUN_STATUS = 'FAIL',
                           LAST_RUN_SEC = :2, LAST_RUN_ERROR = :3
                     WHERE UPPER(VIEW_CODE) = :4
                    """,
                    [rid, dur, err[:3900], view_code.upper()],
                )
                ora_conn.commit()
                ocur.close()
        except Exception:
            pass
        return RunViewPVResult(
            view_code=view_code,
            table_name=table_name or "",
            running_id=rid,
            exec_mode=exec_mode or "AUTO",
            status="FAIL",
            duration_sec=dur,
            error=err,
            legacy_echo=f"-4|ERROR: {err}",
        )
    finally:
        if held_lock is not None:
            held_lock.release()
        try:
            scur.close()
            sr_conn.close()
        except Exception:
            pass
        try:
            ora_conn.close()
        except Exception:
            pass


# ==============================================================================
# 5. Daily Topological DAG Runner (100% DG_SQL_MODEL v5, zero CalcMap)
# ==============================================================================
def run_daily_dag(
    cfg: Config,
    *,
    view_codes: Optional[List[str]] = None,
    purpose_codes: Optional[List[str]] = None,
    pipeline_group: Optional[str] = None,
    target_db: Optional[str] = None,
    workers: int = 6,
    running_id: Optional[str] = None,
    freeze_vars: bool = True,
    overrides: Optional[Dict[str, Any]] = None,
    upstream_scope: str = "all",
    progress_cb: Optional[Callable[[dict], None]] = None,
    blocked_sources: Optional[Dict[str, str]] = None,
) -> dict:
    """
    Execute a full topological DAG batch across active verified DG_SQL_MODEL entries (DM_* / RPT_*).
    Upstream failures automatically mark downstream dependents as SKIPPED(UPSTREAM_FAILED).
    blocked_sources {TABLE: reason}: source tables whose sync is not complete for this run; a model reading one is
    SKIPPED(SOURCE_INCOMPLETE) (and so are its dependents) instead of publishing numbers computed on partial data.
    pipeline_group ALL = every daily group (DD + BR_T1 + BR) in ONE DAG, so a model shared by groups runs once.
    """
    t0 = time.time()
    ora_conn = ora_connect(cfg)
    sr_conn = sr_connect(cfg, target_db or cfg.sr_db)
    cat = load_catalog(cfg, ora_conn, sr_conn)

    if freeze_vars:
        rid, snap = freeze_variable_snapshot(ora_conn, sr_conn, running_id=running_id, overrides=overrides)
    else:
        rid = running_id or f"DAG_{dt.datetime.now():%Y%m%d_%H%M%S}"
        snap = {}

    # Gather active verified DG_SQL_MODEL views + deps (zero legacy CalcMap!)
    ocur = ora_conn.cursor()
    ocur.execute("""
        SELECT UPPER(m.VIEW_CODE), a.DEPS, UPPER(NVL(m.PIPELINE_GROUP, 'CUSTOM')), UPPER(NVL(m.PURPOSE_CODE, ''))
          FROM DG_SQL_MODEL m
          JOIN SR_ARTIFACT a
            ON UPPER(a.VIEW_CODE) = UPPER(m.VIEW_CODE)
           AND a.IS_ACTIVE = 'Y' AND a.STATUS = 'VERIFIED' AND a.CUTOVER_FLAG = 'Y'
         WHERE m.IS_ACTIVE = 'Y'
    """)
    all_deps: Dict[str, List[str]] = {}
    grp_of: Dict[str, str] = {}
    purp_of: Dict[str, str] = {}
    for vc, deps_lob, pg, pc in ocur.fetchall():
        d_raw = deps_lob.read() if hasattr(deps_lob, "read") else (deps_lob or "[]")
        try:
            all_deps[vc] = [str(x).upper() for x in json.loads(d_raw)]
        except Exception:
            all_deps[vc] = []
        grp_of[vc] = pg
        purp_of[vc] = pc

    selected = set(all_deps.keys())
    if view_codes:
        want = {v.strip().upper() for v in view_codes if v.strip()}
        queue = collections.deque(want & selected)
        expanded = set()
        while queue:
            u = queue.popleft()
            if u in expanded:
                continue
            expanded.add(u)
            if upstream_scope == "none":
                continue
            for d in all_deps.get(u, []):
                if d in selected and d not in expanded:
                    queue.append(d)
        selected = expanded
    elif pipeline_group:
        pgu = pipeline_group.strip().upper()
        if pgu == "ALL":
            want = {vc for vc, g in grp_of.items() if g in ("DD", "BR", "BR_T1")}
        elif pgu == "BR":
            # BR runs both BR and BR_T1 models in topological order
            want = {vc for vc, g in grp_of.items() if g in ("BR", "BR_T1")}
        else:
            want = {vc for vc, g in grp_of.items() if g == pgu}
        # Include any transitive upstream DG_SQL_MODEL dependencies so the group is self-contained
        queue = collections.deque(want)
        expanded = set()
        while queue:
            u = queue.popleft()
            if u in expanded:
                continue
            expanded.add(u)
            for d in all_deps.get(u, []):
                if d in selected and d not in expanded:
                    queue.append(d)
        selected = expanded
    elif purpose_codes:
        p_set = {p.strip().upper() for p in purpose_codes if p.strip()}
        selected = {vc for vc in selected if purp_of.get(vc) in p_set}

    ocur.close()
    ora_conn.close()
    sr_conn.close()

    # Compute Kahn topological levels
    in_deg = {v: 0 for v in selected}
    children = collections.defaultdict(list)
    for v in selected:
        for d in all_deps.get(v, []):
            if d in selected and d != v:
                in_deg[v] += 1
                children[d].append(v)

    levels: List[List[str]] = []
    cur_lvl = sorted(v for v, deg in in_deg.items() if deg == 0)
    seen = set()
    while cur_lvl:
        levels.append(cur_lvl)
        seen.update(cur_lvl)
        nxt = []
        for u in cur_lvl:
            for ch in children[u]:
                in_deg[ch] -= 1
                if in_deg[ch] == 0:
                    nxt.append(ch)
        cur_lvl = sorted(nxt)
    remaining = sorted(selected - seen)
    if remaining:
        levels.append(remaining)

    failed_views: set = set()
    results: Dict[str, dict] = {}
    counts = collections.Counter()

    blocked = {k.upper(): v for k, v in (blocked_sources or {}).items()}
    for lvl_idx, lvl_views in enumerate(levels, 1):
        runnable = []
        for v in lvl_views:
            bad_src = [d for d in all_deps.get(v, []) if d in blocked]
            if bad_src:
                failed_views.add(v)
                counts["SKIPPED_SOURCE"] += 1
                results[v] = {
                    "view_code": v,
                    "level": lvl_idx,
                    "status": "SKIPPED",
                    "error": "SOURCE_INCOMPLETE: " + "; ".join(f"{d} ({blocked[d][:60]})" for d in bad_src[:3]),
                }
                if progress_cb:
                    progress_cb({"running_id": rid, "level": lvl_idx, "total_levels": len(levels), **results[v]})
                continue
            bad_up = [d for d in all_deps.get(v, []) if d in failed_views]
            if bad_up:
                failed_views.add(v)
                counts["SKIPPED_UPSTREAM"] += 1
                results[v] = {
                    "view_code": v,
                    "level": lvl_idx,
                    "status": "SKIPPED",
                    "error": f"UPSTREAM_FAILED: {', '.join(bad_up[:3])}",
                }
                if progress_cb:
                    progress_cb({"running_id": rid, "level": lvl_idx, "total_levels": len(levels), **results[v]})
            else:
                runnable.append(v)

        if not runnable:
            continue

        def _exec(vc: str):
            res = run_view_pv(
                cfg, view_code=vc, level=lvl_idx, running_id=rid,
                target_db=target_db, cat=cat,
            )
            return vc, res

        with ThreadPoolExecutor(max_workers=max(1, min(workers, len(runnable)))) as ex:
            for fut in as_completed([ex.submit(_exec, v) for v in runnable]):
                vc, res = fut.result()
                results[vc] = {
                    "view_code": vc,
                    "level": lvl_idx,
                    "table_name": res.table_name,
                    "exec_mode": res.exec_mode,
                    "publish_strategy": res.publish_strategy,
                    "status": res.status,
                    "total_rows": res.total_rows,
                    "duration_sec": res.duration_sec,
                    "error": res.error,
                }
                counts[res.status] += 1
                if res.status != "SUCCESS":
                    failed_views.add(vc)
                if progress_cb:
                    progress_cb({"running_id": rid, "level": lvl_idx, "total_levels": len(levels), **results[vc]})

    return {
        "running_id": rid,
        "target_db": target_db or cfg.sr_db,
        "vars_frozen": len(snap),
        "total_views": len(selected),
        "levels": len(levels),
        "counts": dict(counts),
        "elapsed_sec": round(time.time() - t0, 2),
        "results": results,
    }


# ==============================================================================
# 6. Modern StarRocks Replacement for PR_CLEAR_REPORT + PR_SYNC_REPORT (Atomic Swap!)
# ==============================================================================
REPORT_PUBLISH_SPECS: Dict[str, dict] = {
    "REPORT_DATA_COE": {
        "cols": [
            "PHANVUNG_ID", "MATINH", "STT", "KPI_NAME", "THANG", "NGAY", "THOIGIAN_CHOT",
            "DL_NGAY", "DL_THANG", "DL_NAM", "THANG_PSC", "THANG_THU", "GHICHU", "KHDN",
            "DL_NAM_TRUOC", "LOAI_DL", "NHANVIEN_ID", "MA_NV", "TEN_NV", "LOAINV_ID",
            "LOAIDV_ID_C2", "DONVI_ID_C2", "MA_DV_C2", "TEN_DV_C2", "LOAIDV_ID_C3",
            "DONVI_ID_C3", "MA_DV_C3", "TEN_DV_C3", "KHUVUC_ID", "MA_KV", "TEN_KV",
            "SUDUNG", "THANG_KTDC",
        ],
        "expr_overrides": {},
        "has_view_name": True,
    },
    "IOC_DATA_COE": {
        "cols": [
            "MO_KEY", "DAY_KEY", "AGENT_CODE", "AGENT_DEPT_CODE", "AGENT_DEPT_ID",
            "AGENT_PARENT_ID", "AGENT_PARENT_CODE", "AGENT_PARENT_C2_ID", "AGENT_PARENT_C2_CODE",
            "KPI_NAME", "KPI_VALUE", "OWNER_NAME", "AGENT_TYPE", "MO_KEY_OTHER", "CREATE_DATE",
            "AGENT_DEPT_NAME", "KPI_VALUE_S", "KPI_VALUE_YEAR",
        ],
        "expr_overrides": {"CREATE_DATE": "NOW()"},
        "has_view_name": True,
    },
    "DD_IOC_DATA_COE": {
        "cols": [
            "MO_KEY", "DAY_KEY", "AGENT_CODE", "AGENT_DEPT_CODE", "AGENT_DEPT_ID",
            "AGENT_PARENT_ID", "AGENT_PARENT_CODE", "AGENT_PARENT_C2_ID", "AGENT_PARENT_C2_CODE",
            "KPI_NAME", "KPI_VALUE", "OWNER_NAME", "AGENT_TYPE", "MO_KEY_OTHER", "CREATE_DATE",
            "AGENT_DEPT_NAME", "KPI_VALUE_S", "KPI_VALUE_YEAR",
        ],
        "expr_overrides": {"CREATE_DATE": "NOW()"},
        "has_view_name": True,
    },
    "IOC_DATA_DAILY_COE": {
        "cols": [
            "MO_KEY", "DAY_KEY", "AGENT_CODE", "AGENT_DEPT_ID", "AGENT_DEPT_NAME", "IND_ID",
            "IOC_BSC", "IOC_KPI", "IOC_COMPLETE_RATE", "IOC_POINT", "IOC_ACCYEAR", "IOC_ACCYEAR_BSC",
            "IOC_ACCYEAR_COMPLETE_RATE", "IOC_PREYEAR_MONTH_RATE", "CREATE_DATE", "CREATE_USER",
            "IOC_DAY_KPI", "IOC_PREYEAR_ACCYEAR", "IOC_PREYEAR_ACCMONTH", "IOC_PRE_ACCMONTH",
            "AGENT_DEPT_CODE", "IOC_KPI_DC", "IOC_ACCYEAR_DC", "IOC_PREYEAR_ACCYEAR_DC",
            "IOC_PREYEAR_ACCMONTH_DC", "AGENT_TYPE", "AGENT_PARENT_ID", "AGENT_PARENT_CODE",
            "AGENT_PARENT_C2_ID", "AGENT_PARENT_C2_CODE", "IOC_MONTH_KPI", "MO_KEY_OTHER",
            "IOC_KPI_YEAR", "IOC_KPI_S", "IOC_ACCMONTH_RATE", "IOC_ACCYEAR_RATE",
            "IOC_BSC_KH_MO_COE", "IOC_BSC_TH_MO_COE", "IOC_BSC_KH_Y_COE", "IOC_BSC_TH_Y_COE",
            "PROVINCE_TYPE",
        ],
        "expr_overrides": {},
        "has_view_name": False,
    },
    "DD_IOC_DATA_DAILY_COE": {
        "cols": [
            "MO_KEY", "DAY_KEY", "AGENT_CODE", "AGENT_DEPT_ID", "AGENT_DEPT_NAME", "IND_ID",
            "IOC_BSC", "IOC_KPI", "IOC_COMPLETE_RATE", "IOC_POINT", "IOC_ACCYEAR", "IOC_ACCYEAR_BSC",
            "IOC_ACCYEAR_COMPLETE_RATE", "IOC_PREYEAR_MONTH_RATE", "CREATE_DATE", "CREATE_USER",
            "IOC_DAY_KPI", "IOC_PREYEAR_ACCYEAR", "IOC_PREYEAR_ACCMONTH", "IOC_PRE_ACCMONTH",
            "AGENT_DEPT_CODE", "IOC_KPI_DC", "IOC_ACCYEAR_DC", "IOC_PREYEAR_ACCYEAR_DC",
            "IOC_PREYEAR_ACCMONTH_DC", "AGENT_TYPE", "AGENT_PARENT_ID", "AGENT_PARENT_CODE",
            "AGENT_PARENT_C2_ID", "AGENT_PARENT_C2_CODE", "IOC_MONTH_KPI", "MO_KEY_OTHER",
            "IOC_KPI_YEAR", "IOC_KPI_S", "IOC_ACCMONTH_RATE", "IOC_ACCYEAR_RATE",
            "IOC_BSC_KH_MO_COE", "IOC_BSC_TH_MO_COE", "IOC_BSC_KH_Y_COE", "IOC_BSC_TH_Y_COE",
            "PROVINCE_TYPE",
        ],
        "expr_overrides": {},
        "has_view_name": False,
    },
    "IOC_DATA_ALL_COE": {
        "cols": [
            "MO_KEY", "DAY_KEY", "AGENT_CODE", "AGENT_DEPT_ID", "AGENT_DEPT_NAME", "IND_ID",
            "IOC_YEAR", "IOC_MONTH", "IOC_DAY", "IOC_MONTH_KPI", "SL_KY", "SL_LUYKE", "DT_KY",
            "DT_LUYKE", "THUE_KY", "THUE_LUYKE", "IOC_YEAR_KPI", "CREATE_DATE", "CREATE_USER",
            "IOC_DAY_KPI", "AGENT_DEPT_CODE", "IOC_KPI_DC", "AGENT_TYPE", "AGENT_PARENT_ID",
            "AGENT_PARENT_CODE", "AGENT_PARENT_C2_ID", "AGENT_PARENT_C2_CODE", "MO_KEY_OTHER",
            "IOC_ACCYEAR", "IOC_ACCMONTH_RATE", "IOC_ACCYEAR_RATE", "IOC_PRE_ACCMONTH",
            "IOC_PREYEAR_ACCMONTH", "IOC_KPI_YEAR", "IOC_KPI_S", "IOC_BSC", "IOC_COMPLETE_RATE",
            "IOC_POINT", "IOC_ACCYEAR_BSC", "IOC_ACCYEAR_COMPLETE_RATE", "IOC_PREYEAR_MONTH_RATE",
            "IOC_PREYEAR_ACCYEAR", "IOC_ACCYEAR_DC", "IOC_PREYEAR_ACCYEAR_DC",
            "IOC_PREYEAR_ACCMONTH_DC", "IOC_BSC_KH_MO_COE", "IOC_BSC_TH_MO_COE",
            "IOC_BSC_KH_Y_COE", "IOC_BSC_TH_Y_COE", "PROVINCE_TYPE", "IOC_KPI", "IOC_BSC_ACCYEAR",
        ],
        "expr_overrides": {},
        "has_view_name": True,
    },
    "DD_IOC_DATA_ALL_COE": {
        "cols": [
            "MO_KEY", "DAY_KEY", "AGENT_CODE", "AGENT_DEPT_ID", "AGENT_DEPT_NAME", "IND_ID",
            "IOC_YEAR", "IOC_MONTH", "IOC_DAY", "IOC_MONTH_KPI", "SL_KY", "SL_LUYKE", "DT_KY",
            "DT_LUYKE", "THUE_KY", "THUE_LUYKE", "IOC_YEAR_KPI", "CREATE_DATE", "CREATE_USER",
            "IOC_DAY_KPI", "AGENT_DEPT_CODE", "IOC_KPI_DC", "AGENT_TYPE", "AGENT_PARENT_ID",
            "AGENT_PARENT_CODE", "AGENT_PARENT_C2_ID", "AGENT_PARENT_C2_CODE", "MO_KEY_OTHER",
            "IOC_ACCYEAR", "IOC_ACCMONTH_RATE", "IOC_ACCYEAR_RATE", "IOC_PRE_ACCMONTH",
            "IOC_PREYEAR_ACCMONTH", "IOC_KPI_YEAR", "IOC_KPI_S", "IOC_BSC", "IOC_COMPLETE_RATE",
            "IOC_POINT", "IOC_ACCYEAR_BSC", "IOC_ACCYEAR_COMPLETE_RATE", "IOC_PREYEAR_MONTH_RATE",
            "IOC_PREYEAR_ACCYEAR", "IOC_ACCYEAR_DC", "IOC_PREYEAR_ACCYEAR_DC",
            "IOC_PREYEAR_ACCMONTH_DC", "IOC_BSC_KH_MO_COE", "IOC_BSC_TH_MO_COE",
            "IOC_BSC_KH_Y_COE", "IOC_BSC_TH_Y_COE", "PROVINCE_TYPE", "IOC_KPI", "IOC_BSC_ACCYEAR",
        ],
        "expr_overrides": {},
        "has_view_name": True,
    },
}

HIST_PUBLISH_SPECS: Dict[str, dict] = {
    "DD_PTM": {
        "table": "REPORT_DETAIL_KPI_MOBILE_HIST",
        "keys": ["MO_KEY", "DAY_KEY", "KPI_NAME"],
        "cols": ["MO_KEY", "DAY_KEY", "MA_NV", "KPI_NAME", "KPI_VALUE", "MSISDN", "CHUKY", "GOICUOC", "DOANH_THU_5917"],
    },
    "DD_PTM_BM": {
        "table": "REPORT_DETAIL_KPI_MOBILE_HH_HIST",
        "keys": ["MO_KEY", "KPI_NAME"],
        "cols": [
            "MO_KEY", "DAY_KEY", "HINHTHUC_HT_NHANHANG", "GEO_STATE_KEY", "MA_TTKD", "MA_PBH", "MA_TO", "MA_NV",
            "USER_THUCHIEN", "MA_DINHDANH_HS_KENH", "TEN_HOSO_KENH", "HANG_KENH", "SL_THUEBAO", "DOANH_THU_5917",
            "KPI_NAME", "KPI_TYPE", "DEV_NAME", "PROCESS_DATE", "LOAIKIT", "USER_KHOITAO", "TINHKHOITAO",
            "NGAYKHOITAO", "USER_TIEPTHI", "USER_QUANLY_TIEPTHI", "THOIGIAN_TT", "LOAI_KENH_TT", "HANG_KENH_TT",
            "KENH_BAN_TT", "USER_DANGKY_TTTB", "USER_QUANLY_DKTT", "CONGCU_DANGKY", "LOAI_KENH_DK", "HANG_KENH_DK",
            "KENH_BAN_DK", "REGISTERDATE", "NGAY_KICHHOAT_VNP", "LOAISIM", "LOAITB", "TIEN_SIM", "TIEN_HOA_MANG",
            "TIEN_GOI_CUOC", "USER_DK_GOI", "LOAI_KENH_DK_GOI", "HANG_KENH_DK_GOI", "KENH_BAN_DK_GOI",
            "TEN_GOI_CUOC", "GOICUOC", "THOIGIAN_MUAGOI", "GIAGOI", "CHUKY", "LOAIGOI", "HINHTHUC_THANHTOAN",
            "TRANGTHAI_THANHTOAN", "DIEMCHAM_THANHTOAN", "TRANGTHAI_SIM", "HOTEN_KH", "BIRTHDAY", "DIENTHOAI_LH",
            "ADDRESS", "KPI_VALUE", "MSISDN", "MADONHANG", "MALUONG", "CATALOGGOI", "METHOD_TYPE", "CHUKY_THANG",
            "TONG_TIEN_DON_HANG", "USER_DANGKY_GOI_TG", "USER_QUANLY_DK_GOI_TG", "IS_DK_GOI_KENHNGOAI",
            "MA_HANG_KENH", "TEN_HANG_KENH", "NGAY_PHAT_TRIEN_HK", "LOAI_HANG_KENH", "NGAY_PHE_DUYET", "KENH_BAN",
        ],
    },
    "BRCD": {
        "table": "REPORT_DETAIL_KPI_BROADBAND_HIST",
        "keys": ["NGAY", "THANG", "KPI_NAME"],
        "cols": [
            "NGAY", "THANG", "KPI_NAME", "MA_TB", "LOAITB_ID", "DOANHTHU", "THUONGHIEU", "MA_NV",
            "MA_DV_C2", "MA_DV_C3", "BAN_TREN_FIBER", "THOIGIAN_CHOT", "GOI_TICH_HOP", "CHUKY",
            "LOAI_GOI", "MATB_TN",
        ],
    },
}


def _record_pipeline_phase(
    ora_conn,
    running_id: str,
    pipeline_group: str,
    phase: str,
    status: str,
    *,
    total_items: int = 0,
    ok_items: int = 0,
    fail_items: int = 0,
    skip_items: int = 0,
    total_rows: int = 0,
    duration_sec: float = 0.0,
    triggered_by: str = "SCHEDULE",
    message: str = "",
    started: bool = False,
) -> None:
    cur = ora_conn.cursor()
    try:
        if started:
            cur.execute(
                "INSERT INTO DG_PIPELINE_RUN (RUNNING_ID, PIPELINE_GROUP, PHASE, STATUS, TOTAL_ITEMS, TRIGGERED_BY, MESSAGE) "
                "VALUES (:1, :2, :3, :4, :5, :6, :7)",
                [running_id[:64], pipeline_group[:30], phase[:30], status[:20], total_items, triggered_by[:120], message[:1950]],
            )
        else:
            cur.execute(
                "UPDATE DG_PIPELINE_RUN SET STATUS = :1, FINISHED_AT = SYSTIMESTAMP, DURATION_SEC = :2, "
                "TOTAL_ITEMS = :3, OK_ITEMS = :4, FAIL_ITEMS = :5, SKIP_ITEMS = :6, TOTAL_ROWS = :7, MESSAGE = :8 "
                "WHERE RUNNING_ID = :9 AND PHASE = :10",
                [status[:20], round(duration_sec, 2), total_items, ok_items, fail_items, skip_items,
                 total_rows, message[:1950], running_id[:64], phase[:30]],
            )
        ora_conn.commit()
    except Exception:
        ora_conn.rollback()
    finally:
        cur.close()


def _sr_table_cols_upper(scur, db: str, tbl: str) -> Dict[str, str]:
    scur.execute(
        "SELECT UPPER(COLUMN_NAME), COLUMN_NAME FROM information_schema.columns "
        "WHERE TABLE_SCHEMA = %s AND UPPER(TABLE_NAME) = %s",
        (db, tbl.upper()),
    )
    return {r[0]: r[1] for r in scur.fetchall()}


def _report_jobs(ora_conn, model_codes: Optional[List[str]], pipeline_group: Optional[str], col: str) -> List[Tuple[str, str, str]]:
    """[(VIEW_CODE, TARGET, LEGACY_VIEW_CODE)] of active models with `col` (PUBLISH_TARGET / HIST_TARGET) set."""
    sql = (f"SELECT UPPER(VIEW_CODE), UPPER({col}), UPPER(NVL(LEGACY_VIEW_CODE, VIEW_CODE)) "
           f"FROM DG_SQL_MODEL WHERE IS_ACTIVE = 'Y' AND {col} IS NOT NULL")
    binds: Dict[str, Any] = {}
    pgrp = (pipeline_group or "").upper()
    if model_codes is not None:
        ml = sorted({m.strip().upper() for m in model_codes if m and m.strip()})
        if not ml:
            return []
        sql += " AND UPPER(VIEW_CODE) IN (" + ",".join(f":m{i}" for i in range(len(ml))) + ")"
        binds.update({f"m{i}": v for i, v in enumerate(ml)})
    elif pgrp and pgrp != "ALL":
        if pgrp == "BR":
            sql += " AND UPPER(PIPELINE_GROUP) IN ('BR', 'BR_T1')"
        else:
            sql += " AND UPPER(PIPELINE_GROUP) = :pg"
            binds["pg"] = pgrp
    cur = ora_conn.cursor()
    cur.execute(sql + " ORDER BY 1", binds)
    rows = [(r[0], r[1], r[2]) for r in cur.fetchall()]
    cur.close()
    return rows


def sync_report_targets(
    cfg: Config,
    running_id: str,
    *,
    pipeline_group: Optional[str] = None,
    model_codes: Optional[List[str]] = None,
    target_db: Optional[str] = None,
    triggered_by: str = "PIPELINE",
    replace_all: bool = False,
) -> dict:
    """
    StarRocks replacement for PR_CLEAR_REPORT + PR_SYNC_REPORT, one atomic SWAP per target table.
      * every published row carries VIEW_NAME = the model's legacy SingleStore view code (LEGACY_VIEW_CODE, VW_*),
        exactly what PR_SYNC_REPORT writes (p_destination_view); the *_DAILY_COE tables have no VIEW_NAME;
      * replace_all (the daily ALL run) = PR_CLEAR_REPORT('ALL'): each target holds only this run's models;
        otherwise rows of other views are kept (a manual run of some models replaces only theirs);
      * the inserted row count must equal the model table's row count (PR_SYNC_REPORT logs the mismatch to
        LOG_SQL_SS; here the model counts as failed and the old rows stay).
    """
    t0 = time.time()
    db = target_db or cfg.sr_db
    pgrp = (pipeline_group or "CUSTOM").upper()
    ora_conn = ora_connect(cfg)
    sr_conn = sr_connect(cfg, db)
    scur = sr_conn.cursor()
    _apply_session_settings(scur, session_init_sql(), query_timeout=3600)
    try:
        by_target: Dict[str, List[Tuple[str, str]]] = collections.defaultdict(list)
        for vc, pt, leg in _report_jobs(ora_conn, model_codes, pipeline_group, "PUBLISH_TARGET"):
            if pt in REPORT_PUBLISH_SPECS:
                by_target[pt].append((vc, leg or vc))
        total_models = sum(len(v) for v in by_target.values())
        _record_pipeline_phase(
            ora_conn, running_id, pgrp, "SYNC_REPORT", "RUNNING", total_items=total_models, triggered_by=triggered_by,
            message=f"Tổng hợp {total_models} model vào {len(by_target)} bảng báo cáo", started=True,
        )
        ok_n = fail_n = total_rows = 0
        errors: List[str] = []
        target_stats: Dict[str, dict] = {}
        for tgt, mlist in sorted(by_target.items()):
            spec = REPORT_PUBLISH_SPECS[tgt]
            stg = f"{tgt}__PUB_STG"
            live_tgt = find_table(scur, db, tgt)
            if not live_tgt:
                errors.append(f"{tgt}: bảng đích chưa tồn tại trên StarRocks")
                fail_n += len(mlist)
                continue
            lk = _try_lock_table(db, live_tgt)
            if lk is None:
                errors.append(f"{tgt}: đang có lượt đẩy báo cáo khác")
                fail_n += len(mlist)
                continue
            try:
                tgt_cols = _sr_table_cols_upper(scur, db, live_tgt)
                has_vn = spec["has_view_name"] and "VIEW_NAME" in tgt_cols
                scur.execute(f"DROP TABLE IF EXISTS `{db}`.`{stg}`")
                scur.execute(f"CREATE TABLE `{db}`.`{stg}` LIKE `{db}`.`{live_tgt}`")
                ok_models: List[Tuple[str, str]] = []
                if not replace_all and has_vn:
                    names = sorted({v for pair in mlist for v in pair})
                    vn = tgt_cols["VIEW_NAME"]
                    scur.execute(f"INSERT INTO `{db}`.`{stg}` SELECT * FROM `{db}`.`{live_tgt}` WHERE `{vn}` IS NULL OR "
                                 f"UPPER(`{vn}`) NOT IN ({', '.join(_sql_str(v) for v in names)})")
                tgt_rows = 0
                for vc, leg in mlist:
                    m_start = dt.datetime.now()
                    live_src = find_table(scur, db, vc)
                    if not live_src:
                        fail_n += 1
                        errors.append(f"{vc}: bảng model chưa có trên StarRocks")
                        continue
                    try:
                        src_cols = _sr_table_cols_upper(scur, db, live_src)
                        ins, sel = [], []
                        for c in spec["cols"]:
                            cu = c.upper()
                            if cu not in tgt_cols:
                                continue
                            ins.append(f"`{tgt_cols[cu]}`")
                            if cu in spec["expr_overrides"]:
                                sel.append(f"{spec['expr_overrides'][cu]} AS `{c}`")
                            elif cu in src_cols:
                                sel.append(f"`{src_cols[cu]}`")
                            else:
                                sel.append(f"NULL AS `{c}`")
                        if has_vn:
                            ins.append(f"`{tgt_cols['VIEW_NAME']}`")
                            sel.append(f"{_sql_str(leg)} AS `VIEW_NAME`")
                        scur.execute(f"SELECT COUNT(*) FROM `{db}`.`{live_src}`")
                        src_cnt = int(scur.fetchone()[0])
                        scur.execute(f"INSERT INTO `{db}`.`{stg}` ({', '.join(ins)}) SELECT {', '.join(sel)} FROM `{db}`.`{live_src}`")
                        rc = int(scur.rowcount or 0)
                        if rc != src_cnt:
                            raise RuntimeError(f"đối soát lệch: chèn {rc:,} dòng, bảng model có {src_cnt:,}")
                        tgt_rows += rc
                        ok_models.append((vc, leg))
                        ok_n += 1
                        _log_his_run_view(scur, db, view_name=leg, table_name=tgt, total_rows=rc, view_level=0,
                                          start_time=m_start, end_time=dt.datetime.now(), pv_id=0, running_id=running_id,
                                          exec_mode="SYNC_REPORT", status="SUCCESS")
                    except Exception as e:  # noqa: BLE001
                        fail_n += 1
                        err_s = str(e).splitlines()[0][:300]
                        errors.append(f"{vc}->{tgt}: {err_s}")
                        _log_his_run_view(scur, db, view_name=leg, table_name=tgt, total_rows=-1, view_level=0,
                                          start_time=m_start, end_time=dt.datetime.now(), pv_id=0, running_id=running_id,
                                          exec_mode="SYNC_REPORT", status="FAIL", error_message=err_s)
                if ok_models or replace_all:
                    scur.execute(f"ALTER TABLE `{db}`.`{live_tgt}` SWAP WITH `{stg}`")
                scur.execute(f"DROP TABLE IF EXISTS `{db}`.`{stg}`")
                total_rows += tgt_rows
                target_stats[tgt] = {"models_ok": len(ok_models), "models_total": len(mlist), "rows": tgt_rows,
                                     "swapped": bool(ok_models or replace_all)}
            finally:
                lk.release()
        dur = round(time.time() - t0, 2)
        st = "OK" if fail_n == 0 else ("PARTIAL" if ok_n > 0 else "ERROR")
        msg = f"Đẩy báo cáo {ok_n}/{total_models} model ({total_rows:,} dòng) trong {dur}s" + (f" · {fail_n} lỗi" if fail_n else "")
        _record_pipeline_phase(ora_conn, running_id, pgrp, "SYNC_REPORT", st, total_items=total_models, ok_items=ok_n,
                               fail_items=fail_n, total_rows=total_rows, duration_sec=dur, triggered_by=triggered_by,
                               message=msg + ("; " + "; ".join(errors[:3]) if errors else ""))
        return {"ok": fail_n == 0, "running_id": running_id, "status": st, "total": total_models, "ok_count": ok_n,
                "fail_count": fail_n, "total_rows": total_rows, "duration_sec": dur, "targets": target_stats,
                "errors": errors[:20], "message": msg}
    finally:
        scur.close()
        sr_conn.close()
        ora_conn.close()


# ==============================================================================
# 7. StarRocks replacement for PR_SYNC_HIS (one partition-scoped merge per history table and run)
# ==============================================================================
def _hist_part_col(scur, db: str, tbl: str) -> Optional[str]:
    scur.execute(f"SHOW CREATE TABLE `{db}`.`{tbl}`")
    ddl = scur.fetchone()[1]
    m = re.search(r"PARTITION\s+BY\s*(?:RANGE|LIST)?\s*\(\s*`?([A-Za-z0-9_]+)`?\s*\)", ddl, re.I)
    return m.group(1).upper() if m else None


def sync_history_targets(
    cfg: Config,
    running_id: str,
    *,
    pipeline_group: Optional[str] = None,
    model_codes: Optional[List[str]] = None,
    target_db: Optional[str] = None,
    triggered_by: str = "PIPELINE",
) -> dict:
    """
    StarRocks replacement for PR_SYNC_HIS (DD_PTM, DD_PTM_BM, BRCD): DELETE the history rows whose keys appear in the
    new data, then INSERT the new data. Here all models of one history table are gathered in a delta table first and
    merged ONCE, rewriting only the partitions (MO_KEY / THANG) they touch (INSERT OVERWRITE with dynamic_overwrite):
    the 400M+ row history is never rebuilt and stays partitioned. Before the merge the new keys are compared with the
    rows already there (the SingleStore history copy during the parallel run) and the differences are reported.
    """
    t0 = time.time()
    db = target_db or cfg.sr_db
    pgrp = (pipeline_group or "CUSTOM").upper()
    ora_conn = ora_connect(cfg)
    sr_conn = sr_connect(cfg, db)
    scur = sr_conn.cursor()
    _apply_session_settings(scur, session_init_sql(), query_timeout=7200)
    try:
        jobs = [(vc, ht) for vc, ht, _ in _report_jobs(ora_conn, model_codes, pipeline_group, "HIST_TARGET") if ht in HIST_PUBLISH_SPECS]
        _record_pipeline_phase(ora_conn, running_id, pgrp, "SYNC_HIS", "RUNNING", total_items=len(jobs), triggered_by=triggered_by,
                               message=f"Lưu lịch sử {len(jobs)} model chi tiết", started=True)
        ok_n = fail_n = total_rows = 0
        errors: List[str] = []
        stats: Dict[str, dict] = {}
        by_type: Dict[str, List[str]] = collections.defaultdict(list)
        for vc, ht in jobs:
            by_type[ht].append(vc)
        for htype, models in sorted(by_type.items()):
            spec = HIST_PUBLISH_SPECS[htype]
            hist = find_table(scur, db, spec["table"])
            if not hist:
                fail_n += len(models)
                errors.append(f"{spec['table']}: bảng lịch sử chưa tồn tại trên StarRocks")
                continue
            lk = _try_lock_table(db, hist)
            if lk is None:
                fail_n += len(models)
                errors.append(f"{hist}: đang có lượt lưu lịch sử khác")
                continue
            delta = f"{hist}__HIS_DELTA"
            try:
                hcols = _sr_table_cols_upper(scur, db, hist)
                pcol = _hist_part_col(scur, db, hist)
                scur.execute(f"DROP TABLE IF EXISTS `{db}`.`{delta}`")
                scur.execute(f"CREATE TABLE `{db}`.`{delta}` LIKE `{db}`.`{hist}`")
                done: List[str] = []
                for vc in models:
                    m_start = dt.datetime.now()
                    src = find_table(scur, db, vc)
                    if not src:
                        fail_n += 1
                        errors.append(f"{vc}: chưa có bảng trên StarRocks")
                        continue
                    try:
                        scols = _sr_table_cols_upper(scur, db, src)
                        ins = [f"`{hcols[c.upper()]}`" for c in spec["cols"] if c.upper() in hcols]
                        sel = [(f"`{scols[c.upper()]}`" if c.upper() in scols else f"NULL AS `{c}`") for c in spec["cols"] if c.upper() in hcols]
                        scur.execute(f"INSERT INTO `{db}`.`{delta}` ({', '.join(ins)}) SELECT {', '.join(sel)} FROM `{db}`.`{src}`")
                        n = int(scur.rowcount or 0)
                        total_rows += n
                        ok_n += 1
                        done.append(vc)
                        _log_his_run_view(scur, db, view_name=vc, table_name=hist, total_rows=n, view_level=0,
                                          start_time=m_start, end_time=dt.datetime.now(), pv_id=0, running_id=running_id,
                                          exec_mode=f"SYNC_HIS:{htype}", status="SUCCESS")
                    except Exception as e:  # noqa: BLE001
                        fail_n += 1
                        err_s = str(e).splitlines()[0][:300]
                        errors.append(f"{vc}->{hist}: {err_s}")
                        _log_his_run_view(scur, db, view_name=vc, table_name=hist, total_rows=-1, view_level=0,
                                          start_time=m_start, end_time=dt.datetime.now(), pv_id=0, running_id=running_id,
                                          exec_mode=f"SYNC_HIS:{htype}", status="FAIL", error_message=err_s)
                scur.execute(f"SELECT COUNT(*) FROM `{db}`.`{delta}`")
                d_cnt = int(scur.fetchone()[0])
                if not done or d_cnt == 0:
                    stats[htype] = {"table": hist, "delta_rows": d_cnt, "merged": False}
                    continue
                keys = [k for k in spec["keys"] if k.upper() in hcols]
                kq = ", ".join(f"`{hcols[k.upper()]}`" for k in keys)
                on = " AND ".join(f"h.`{hcols[k.upper()]}` <=> d.`{hcols[k.upper()]}`" for k in keys)
                # parity with what is there now (SingleStore history copy) for the same keys
                scur.execute(f"SELECT COUNT(*) FROM `{db}`.`{hist}` h LEFT SEMI JOIN (SELECT DISTINCT {kq} FROM `{db}`.`{delta}`) d ON {on}")
                before = int(scur.fetchone()[0])
                if pcol and pcol in hcols:
                    scur.execute("SET dynamic_overwrite = true")
                    scur.execute(
                        f"INSERT OVERWRITE `{db}`.`{hist}` "
                        f"SELECT h.* FROM `{db}`.`{hist}` h LEFT ANTI JOIN (SELECT DISTINCT {kq} FROM `{db}`.`{delta}`) d ON {on} "
                        f"WHERE h.`{hcols[pcol]}` IN (SELECT DISTINCT `{hcols[pcol]}` FROM `{db}`.`{delta}`) "
                        f"UNION ALL SELECT * FROM `{db}`.`{delta}`"
                    )
                    scur.execute("SET dynamic_overwrite = false")
                    how = f"ghi đè partition theo {pcol}"
                else:
                    _incremental_publish(scur, db, hist, delta, keys)
                    how = "dựng lại bảng (không có partition)"
                scur.execute(f"SELECT COUNT(*) FROM `{db}`.`{hist}` h LEFT SEMI JOIN (SELECT DISTINCT {kq} FROM `{db}`.`{delta}`) d ON {on}")
                after = int(scur.fetchone()[0])
                if after != d_cnt:
                    raise RuntimeError(f"{hist}: sau khi gộp có {after:,} dòng cho các khóa mới, delta có {d_cnt:,}")
                stats[htype] = {"table": hist, "delta_rows": d_cnt, "rows_before_same_keys": before, "merged": True, "how": how}
            except Exception as e:  # noqa: BLE001
                fail_n += 1
                errors.append(f"{hist}: {str(e).splitlines()[0][:300]}")
            finally:
                try:
                    scur.execute("SET dynamic_overwrite = false")
                    scur.execute(f"DROP TABLE IF EXISTS `{db}`.`{delta}`")
                except Exception:
                    pass
                lk.release()
        dur = round(time.time() - t0, 2)
        st = "OK" if fail_n == 0 else ("PARTIAL" if ok_n > 0 else "ERROR")
        par = "; ".join(f"{s['table']}: {s['delta_rows']:,} dòng mới / {s.get('rows_before_same_keys', 0):,} dòng cũ cùng khóa"
                        for s in stats.values() if s.get("merged"))
        msg = f"Lưu lịch sử {ok_n}/{len(jobs)} model ({total_rows:,} dòng) trong {dur}s" + (f" · {fail_n} lỗi" if fail_n else "") + (f" · {par}" if par else "")
        _record_pipeline_phase(ora_conn, running_id, pgrp, "SYNC_HIS", st, total_items=len(jobs), ok_items=ok_n,
                               fail_items=fail_n, total_rows=total_rows, duration_sec=dur, triggered_by=triggered_by,
                               message=msg + ("; " + "; ".join(errors[:3]) if errors else ""))
        return {"ok": fail_n == 0, "running_id": running_id, "status": st, "total": len(jobs), "ok_count": ok_n,
                "fail_count": fail_n, "total_rows": total_rows, "duration_sec": dur, "tables": stats,
                "errors": errors[:20], "message": msg}
    finally:
        scur.close()
        sr_conn.close()
        ora_conn.close()


# ==============================================================================
# 8. End-to-End Daily Pipeline Orchestrator (SOURCE_SYNC -> VARS -> DAG -> REPORT -> HIS)
# ==============================================================================
_PIPELINE_LOCK = threading.Lock()


def _blocked_sources(cfg) -> Dict[str, str]:
    """Source tables whose last sync is not complete (ERROR / DEFERRED / PARTIAL / never synced)."""
    oc = ora_connect(cfg)
    try:
        cur = oc.cursor()
        cur.execute("SELECT UPPER(TABLE_NAME), NVL(LAST_SYNC_STATUS, 'PENDING'), NVL(LAST_DETAIL, LAST_ERROR) FROM DG_SOURCE_SYNC "
                    "WHERE ENABLED = 'Y' AND NVL(LAST_SYNC_STATUS, 'PENDING') NOT IN ('OK', 'UNCHANGED', 'SAMPLE')")
        return {t: f"{st}: {(d or '')[:120]}" for t, st, d in cur.fetchall()}
    finally:
        oc.close()


def run_daily_pipeline(
    cfg: Config,
    pipeline_group: str = "ALL",
    *,
    workers: int = 8,
    triggered_by: str = "SCHEDULE",
    sync_sources: bool = False,
    running_id: Optional[str] = None,
    target_db: Optional[str] = None,
    progress_cb: Optional[Callable[[dict], None]] = None,
    sync_deadline: Optional[dt.datetime] = None,
    skip_incomplete_sources: bool = True,
) -> dict:
    """
    Daily transform pipeline, one chain (no fixed-time lanes racing each other):
      1 SOURCE_SYNC (optional) -> 2 FREEZE_VARS -> 3 TRANSFORM (one DAG; ALL = DD + BR_T1 + BR, shared models run
      once) -> 4 SYNC_REPORT (= PR_CLEAR_REPORT + PR_SYNC_REPORT) -> 5 SYNC_HIS (= PR_SYNC_HIS).
    Models that read a source whose sync is incomplete are skipped (with their dependents) and reported, so no report
    is published from partial data. One pipeline at a time in this process.
    """
    t0 = time.time()
    pgrp = (pipeline_group or "ALL").strip().upper()
    rid = running_id or f"PIPE_{pgrp}_{dt.datetime.now():%Y%m%d_%H%M%S}_{uuid.uuid4().hex[:4]}"
    if not _PIPELINE_LOCK.acquire(blocking=False):
        return {"ok": False, "running_id": rid, "pipeline_group": pgrp, "message": "Đang có một luồng hằng ngày khác chạy"}
    phases: Dict[str, Any] = {}
    try:
        # a bulk load running in another process (source bootstrap / history backfill) owns the tables: a scheduled
        # run waits for the next day instead of reading half-loaded sources or merging into a table being copied
        busy_phases: List[str] = []
        try:
            oc0 = ora_connect(cfg)
            try:
                cur0 = oc0.cursor()
                cur0.execute("SELECT PHASE, RUNNING_ID FROM DG_PIPELINE_RUN WHERE STATUS = 'RUNNING' AND PHASE IN ('SOURCE_SYNC', 'HIST_BACKFILL') "
                             "AND STARTED_AT > SYSTIMESTAMP - INTERVAL '14' HOUR AND RUNNING_ID <> :1", [rid])
                busy_phases = [f"{p} ({r})" for p, r in cur0.fetchall()]
            finally:
                oc0.close()
        except Exception:
            busy_phases = []
        if busy_phases and triggered_by == "SCHEDULE":
            msg = "Bỏ qua lượt chạy theo lịch: đang có lượt nạp dữ liệu lớn chạy (" + ", ".join(busy_phases[:3]) + ")"
            try:
                from .dg import core as _dg_core
                if _dg_core._CFG is None:
                    _dg_core.init(cfg)
                with _dg_core.ora() as nc:
                    _dg_core.notify(nc, role="ADMIN", kind="PIPELINE_SKIP", title=f"Luồng hằng ngày {pgrp} chưa chạy", body=msg,
                                    link_kind="monitor", link_id=rid)
            except Exception:  # noqa: BLE001
                pass
            return {"ok": False, "running_id": rid, "pipeline_group": pgrp, "message": msg, "phases": {}}
        hist_busy = any(b.startswith("HIST_BACKFILL") for b in busy_phases)
        if sync_sources:
            from .dg import source_sync as _ssync
            groups = None if pgrp == "ALL" else (["BR", "BR_T1"] if pgrp == "BR" else [pgrp])
            phases["source_sync"] = {k: v for k, v in _ssync.run_source_sync_batch(
                cfg, groups=groups, workers=4, triggered_by=triggered_by, running_id=rid, deadline=sync_deadline).items()
                if k != "results"}
        blocked = _blocked_sources(cfg) if skip_incomplete_sources else {}

        ora_c = ora_connect(cfg)
        sr_c = sr_connect(cfg, target_db or cfg.sr_db)
        tv0 = time.time()
        try:
            _record_pipeline_phase(ora_c, rid, pgrp, "FREEZE_VARS", "RUNNING", triggered_by=triggered_by,
                                   message="Chốt biến động @@ trên StarRocks", started=True)
            _, snap = freeze_variable_snapshot(ora_c, sr_c, running_id=rid)
            ok_v = sum(1 for v in snap.values() if v.get("status") in ("OK", "PROVINCE_PARAM"))
            err_v = len(snap) - ok_v
            _record_pipeline_phase(ora_c, rid, pgrp, "FREEZE_VARS", "OK" if err_v == 0 else "PARTIAL", total_items=len(snap),
                                   ok_items=ok_v, fail_items=err_v, duration_sec=time.time() - tv0, triggered_by=triggered_by,
                                   message=f"Đã chốt {ok_v}/{len(snap)} biến @@ trên StarRocks")
            phases["freeze_vars"] = {"total": len(snap), "ok": ok_v, "error": err_v}
        finally:
            sr_c.close()
            ora_c.close()

        ora_c2 = ora_connect(cfg)
        _record_pipeline_phase(ora_c2, rid, pgrp, "TRANSFORM", "RUNNING", triggered_by=triggered_by,
                               message=f"Chạy DAG biến đổi nhóm {pgrp}" + (f" (bỏ qua model đọc {len(blocked)} bảng nguồn chưa đủ)" if blocked else ""),
                               started=True)
        ora_c2.close()
        dag_res = run_daily_dag(cfg, pipeline_group=pgrp, target_db=target_db, workers=workers, running_id=rid,
                                freeze_vars=False, progress_cb=progress_cb, blocked_sources=blocked)
        phases["transform"] = {k: v for k, v in dag_res.items() if k != "results"}
        c = dag_res.get("counts") or {}
        t_ok, t_fail = int(c.get("SUCCESS", 0)), int(c.get("FAIL", 0))
        t_src = int(c.get("SKIPPED_SOURCE", 0))
        t_skip = int(c.get("SKIPPED", 0)) + int(c.get("SKIPPED_UPSTREAM", 0)) + t_src
        results = dag_res.get("results") or {}
        t_rows = sum(int(r.get("total_rows") or 0) for r in results.values() if r.get("status") == "SUCCESS")
        t_st = "OK" if t_fail == 0 and t_skip == 0 else ("PARTIAL" if t_ok > 0 else "ERROR")
        ora_c3 = ora_connect(cfg)
        _record_pipeline_phase(
            ora_c3, rid, pgrp, "TRANSFORM", t_st, total_items=dag_res.get("total_views", 0), ok_items=t_ok, fail_items=t_fail,
            skip_items=t_skip, total_rows=t_rows, duration_sec=dag_res.get("elapsed_sec", 0.0), triggered_by=triggered_by,
            message=(f"Biến đổi {t_ok}/{dag_res.get('total_views', 0)} model ({t_rows:,} dòng) · {t_fail} lỗi · {t_skip} bỏ qua"
                     + (f" ({t_src} do bảng nguồn chưa đủ)" if t_src else "")),
        )
        ora_c3.close()
        succeeded = [vc for vc, r in results.items() if r.get("status") == "SUCCESS"]
        if succeeded:
            phases["sync_report"] = sync_report_targets(cfg, rid, pipeline_group=pgrp, model_codes=succeeded, target_db=target_db,
                                                        triggered_by=triggered_by, replace_all=(pgrp == "ALL"))
            if hist_busy:
                phases["sync_his"] = {"ok": False, "fail_count": 0, "status": "SKIPPED",
                                      "message": "Bỏ qua lưu lịch sử: bảng HIST đang được chép lại từ SingleStore"}
            else:
                phases["sync_his"] = sync_history_targets(cfg, rid, pipeline_group=pgrp, model_codes=succeeded,
                                                          target_db=target_db, triggered_by=triggered_by)
        dur = round(time.time() - t0, 2)
        rep_fail = int((phases.get("sync_report") or {}).get("fail_count", 0))
        his_fail = int((phases.get("sync_his") or {}).get("fail_count", 0))
        src_bad = (phases.get("source_sync") or {}).get("status") not in (None, "OK")
        overall_ok = t_fail == 0 and t_skip == 0 and rep_fail == 0 and his_fail == 0 and not src_bad
        summary = (f"Luồng {pgrp}: {t_ok}/{dag_res.get('total_views', 0)} model OK ({t_rows:,} dòng), {t_fail} lỗi, {t_skip} bỏ qua"
                   + (f" ({t_src} vì bảng nguồn chưa đủ)" if t_src else "")
                   + f", báo cáo lỗi={rep_fail}, lịch sử lỗi={his_fail} ({dur}s)")
        if not overall_ok:
            try:
                from .dg import core as _dg_core
                if _dg_core._CFG is None:
                    _dg_core.init(cfg)
                with _dg_core.ora() as nc:
                    for role in ("ADMIN", "VNPT_STEWARD"):
                        _dg_core.notify(nc, role=role, kind="PIPELINE_FAIL", title=f"Luồng chạy hằng ngày {pgrp} chưa trọn vẹn",
                                        body=summary, link_kind="monitor", link_id=rid)
            except Exception:  # noqa: BLE001
                logging.getLogger("daily_runner").warning("pipeline notification failed", exc_info=True)
        skipped = {vc: r.get("error") for vc, r in results.items() if r.get("status") != "SUCCESS"}
        return {"ok": overall_ok, "running_id": rid, "pipeline_group": pgrp, "duration_sec": dur, "message": summary,
                "phases": phases, "not_ok_models": dict(list(skipped.items())[:400])}
    finally:
        _PIPELINE_LOCK.release()
