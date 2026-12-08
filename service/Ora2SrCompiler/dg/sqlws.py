"""SQL Workspace: read-only ad-hoc queries on the lake (StarRocks), with personal data masked per DG_MASK_POLICY.

Two dialects: "starrocks" runs the query as written (MySQL syntax), "oracle" goes through the Oracle -> StarRocks
compiler of the transform screen. Both run on the SELECT-only account (studio_ro), one statement, LIMIT <= 1000 rows
on screen and <= 50,000 rows for a CSV export. Every run is logged in DG_SQLWS_HISTORY and in the studio audit log.
"""
from __future__ import annotations

import csv
import datetime as dt
import io
import re
import time
from typing import List, Tuple

import sqlglot
from sqlglot import exp

from Ora2SrCompiler.daily_runner import _apply_session_settings
from Ora2SrCompiler.executor import session_init_sql
from Ora2SrCompiler.studio_engine import _BLOCKED_FUNC_RE, _BLOCKED_FUNCS, preview_sql_studio, strip_sql_comments

from . import core, masking
from .core import ApiError, route

MAX_SCREEN = 1000
MAX_EXPORT = 50000
_VAR_RE = re.compile(r"@@([A-Za-z0-9_]+)@@")


def _guard_sr(sql: str) -> str:
    """the one read-only statement, without a trailing ';' (raises ApiError otherwise)"""
    s = (sql or "").strip()
    if not s:
        raise ApiError(400, "Chưa có câu SQL.")
    if len(s) > 200000:
        raise ApiError(400, "Câu SQL quá dài (tối đa 200.000 ký tự).")
    body = strip_sql_comments(s).strip().rstrip(";").strip()
    no_str = re.sub(r"'(?:''|\\'|[^'])*'", "''", body)
    if _BLOCKED_FUNC_RE.search(no_str):
        raise ApiError(400, "Không được dùng hàm đọc file / hệ thống ngoài (FILES, S3, HDFS...).")
    if ";" in no_str:
        raise ApiError(400, "Mỗi lần chỉ chạy 1 câu lệnh (bỏ dấu ; ở giữa).")
    try:
        stmts = [x for x in sqlglot.parse(body, read="starrocks") if x is not None]
    except Exception:
        stmts = None
    if stmts is not None:
        if len(stmts) != 1 or not isinstance(stmts[0], exp.Query):
            raise ApiError(400, "SQL Workspace chỉ chạy câu đọc dữ liệu: SELECT hoặc WITH ... SELECT.")
        for f in stmts[0].find_all(exp.Func):
            name = (f.name if isinstance(f, exp.Anonymous) else (f.sql_name() or "")).upper()
            if name in _BLOCKED_FUNCS:
                raise ApiError(400, f"Không được dùng hàm {name}(...).")
    elif not re.match(r"^\s*(SELECT|WITH|\()", no_str, re.I) or \
            re.search(r"\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|TRUNCATE|GRANT|REVOKE|SET|KILL|ADMIN|INSTALL)\b", no_str, re.I):
        raise ApiError(400, "SQL Workspace chỉ chạy câu đọc dữ liệu: SELECT hoặc WITH ... SELECT.")
    return body


def _bind_vars(sql: str, cat) -> Tuple[str, List[str]]:
    used = []

    def rep(m):
        code = m.group(1).upper()
        v = cat.dynamic_vars.get("@@" + code + "@@") or cat.dynamic_vars.get(code)
        if v is None:
            raise ApiError(400, f"Biến @@{code}@@ chưa được khai báo (xem mục Tham số dùng chung).")
        used.append(code)
        return str(v.get("value") or "")
    return _VAR_RE.sub(rep, sql), used


def _limited(sql: str, n: int) -> str:
    has_limit = re.search(r"\blimit\s+\d+(\s*,\s*\d+)?(\s+offset\s+\d+)?\s*$", sql, re.I)
    if has_limit:
        return f"SELECT * FROM (\n{sql}\n) AS `_ws` LIMIT {n}"
    return f"{sql}\nLIMIT {n}"


def _cell(v):
    if v is None or isinstance(v, (int, float, bool, str)):
        return v
    if isinstance(v, (dt.datetime, dt.date)):
        return v.isoformat(sep=" ") if isinstance(v, dt.datetime) else v.isoformat()
    if isinstance(v, (bytes, bytearray)):
        return f"<{len(v)} byte>"
    return str(v)


def _execute(ctx, sql: str, dialect: str, limit: int, timeout: int) -> dict:
    """run, mask, log; returns columns / rows / masking plan"""
    t0 = time.time()
    cat = ctx.state.get_catalog()
    result = {"ok": True, "dialect": dialect}
    status, err, rows, cols, sr_sql, used = "OK", None, [], [], "", []
    try:
        if dialect == "oracle":
            with ctx.state.preview_slot(ctx.user):
                with core.sr() as sc:
                    res = preview_sql_studio(sql, view_code="_SQLWS", cfg=ctx.state.cfg, cat=cat, sr_conn=sc,
                                             limit=min(limit, MAX_SCREEN), timeout_sec=min(timeout, 60))
            if not res.get("ok"):
                raise ApiError(400, res.get("error") or "Không chạy được câu SQL.")
            cols, rows, sr_sql = res["columns"], res["rows"], res.get("sr_sql") or ""
        else:
            body = _guard_sr(sql)
            body, used = _bind_vars(body, cat)
            sr_sql = body
            with ctx.state.preview_slot(ctx.user):
                with core.sr() as sc:
                    cur = sc.cursor()
                    try:
                        _apply_session_settings(cur, session_init_sql(), query_timeout=timeout)
                        cur.execute(_limited(body, limit + 1))
                        cols = [d[0] for d in (cur.description or [])]
                        rows = [[_cell(v) for v in r] for r in cur.fetchall()]
                    finally:
                        cur.close()
    except ApiError as e:
        status, err = "ERROR", e.message
    except Exception as e:
        status, err = "ERROR", str(e).splitlines()[0][:600]
    truncated = len(rows) > limit
    rows = rows[:limit]
    plan = {"cols": {}, "mode": "none", "tables": []}
    if status == "OK":
        plan = masking.plan(sr_sql, cols, ctx.role, cat)
        rows = masking.apply(rows, plan["cols"])
    ms = int((time.time() - t0) * 1000)
    _log(ctx, sql, dialect, status, len(rows), ms, plan, err)
    if status != "OK":
        raise ApiError(400, err or "Không chạy được câu SQL.")
    result.update({
        "columns": [{"name": c, "masked": plan["cols"].get(i)} for i, c in enumerate(cols)],
        "rows": rows, "row_count": len(rows), "truncated": truncated, "limit": limit, "elapsed_ms": ms,
        "sr_sql": sr_sql if dialect == "oracle" else "", "tables": plan["tables"], "variables": used,
        "masking_mode": plan["mode"],
    })
    return result


def _log(ctx, sql, dialect, status, n, ms, plan, err) -> None:
    masked = ", ".join(sorted({m["policy"] for m in plan["cols"].values()}))
    try:
        with core.ora() as c:
            cur = c.cursor()
            cur.setinputsizes(SQL_TEXT=core.oracledb.DB_TYPE_CLOB)
            cur.execute("INSERT INTO DG_SQLWS_HISTORY (USER_CODE, USER_ROLE, DIALECT, STATUS, ROW_COUNT, DURATION_MS, TABLES_USED,"
                        " MASKED_COLS, SQL_TEXT, ERROR_MESSAGE) VALUES (:u, :r, :d, :s, :n, :ms, :t, :m, :SQL_TEXT, :e)",
                        u=ctx.user, r=ctx.role, d=dialect, s=status, n=n, ms=ms, t=", ".join(plan["tables"])[:4000],
                        m=masked[:2000], SQL_TEXT=sql, e=(err or "")[:2000] or None)
            c.commit()
    except Exception as e:
        core.LOG.warning("sqlws history not written: %s", e)
    ctx.state.audit(ctx.ident, "sqlws.run", dialect=dialect, status=status, rows=n, ms=ms, tables=plan["tables"][:50],
                    masked=masked, sql=sql[:4000])


# ---------------------------------------------------------------- routes
@route("POST", "/sqlws/run", tier="DA")
def run(ctx):
    dialect = ctx.arg("dialect", "starrocks").lower()
    if dialect not in ("starrocks", "oracle"):
        raise ApiError(400, "Cú pháp phải là starrocks hoặc oracle.")
    return _execute(ctx, str(ctx.body.get("sql") or ""), dialect, ctx.int_arg("limit", 200, 1, MAX_SCREEN),
                    ctx.int_arg("timeout", 60, 5, 300))


def _csv_safe(v) -> str:
    if v is None:
        return ""
    s = str(v)
    if s and s[0] in ("=", "+", "-", "@", "\t", "\r"):
        # Allow pure negative/positive numbers like -123.45 while neutralizing Excel formulas (=CMD, +1+1, @SUM...)
        if not (s[0] in ("-", "+") and re.fullmatch(r"[+-]\d+(\.\d+)?", s)):
            return "'" + s
    return s


@route("POST", "/sqlws/export", tier="DA")
def export(ctx):
    dialect = ctx.arg("dialect", "starrocks").lower()
    if dialect not in ("starrocks", "oracle"):
        raise ApiError(400, "Cú pháp phải là starrocks hoặc oracle.")
    res = _execute(ctx, str(ctx.body.get("sql") or ""), dialect, ctx.int_arg("limit", MAX_EXPORT, 1, MAX_EXPORT), 300)
    buf = io.StringIO()
    w = csv.writer(buf, lineterminator="\r\n")
    w.writerow([_csv_safe(c["name"]) for c in res["columns"]])
    for r in res["rows"]:
        w.writerow([_csv_safe(v) for v in r])
    data = ("\ufeff" + buf.getvalue()).encode("utf-8")
    name = "sqlws_" + dt.datetime.now().strftime("%Y%m%d_%H%M%S") + ".csv"
    return ("file", data, "text/csv; charset=utf-8", name)


@route("GET", "/sqlws/columns")
def columns(ctx):
    """columns of one lake table, with the masking that applies to the caller"""
    t = ctx.arg("table").upper()
    if not re.match(r"^[A-Z0-9_$#]{1,128}$", t):
        raise ApiError(400, "Tên bảng không hợp lệ.")
    cat = ctx.state.get_catalog()
    phys = (cat.view_to_tbengen.get(t) or t).upper()
    with core.sr() as sc:
        cur = sc.cursor()
        cur.execute("SELECT COLUMN_NAME, COLUMN_TYPE, COLUMN_COMMENT FROM information_schema.columns"
                    " WHERE TABLE_SCHEMA = %s AND UPPER(TABLE_NAME) = %s ORDER BY ORDINAL_POSITION", (ctx.state.cfg.sr_db, phys))
        cols = [{"name": r[0], "type": r[1], "comment": r[2] or ""} for r in cur.fetchall()]
        cur.close()
    found = {phys: dict(masking.pii_columns([phys]).get(phys, {}))}
    masking._name_pii(found, {phys: [c["name"] for c in cols]})
    pii = found[phys]
    for c in cols:
        v = pii.get(c["name"].upper())
        if v:
            p = masking.policy_for(v)
            c["pii"] = v.get("type") or "dlcn"
            c["masked"] = bool(p and not masking.bypasses(p, ctx.role))
            c["policy"] = p["policy_name"] if p else ""
    return {"ok": True, "table": t, "physical": phys, "columns": cols}


@route("GET", "/sqlws/tables")
def tables(ctx):
    q = ctx.arg("q").upper()
    cat = ctx.state.get_catalog()
    out = []
    for t in sorted(cat.sr_tables.keys()):
        if t.startswith("TBENGEN_") or (q and q not in t):
            continue
        out.append({"name": t, "cols": len(cat.sr_columns.get(t, {}))})
        if len(out) >= ctx.int_arg("limit", 300, 1, 20000):
            break
    return {"ok": True, "items": out, "db": ctx.state.cfg.sr_db}


@route("GET", "/sqlws/history")
def history(ctx):
    allu = ctx.arg("scope") == "all" and ctx.admin
    with core.ora() as c:
        rows = core.fetch(c.cursor(), "SELECT RUN_ID, USER_CODE, RUN_AT, DIALECT, STATUS, ROW_COUNT, DURATION_MS, TABLES_USED, MASKED_COLS,"
                          " DBMS_LOB.SUBSTR(SQL_TEXT, 4000, 1) SQL_TEXT, ERROR_MESSAGE FROM DG_SQLWS_HISTORY"
                          + ("" if allu else " WHERE USER_CODE = :u") + " ORDER BY RUN_ID DESC FETCH FIRST 100 ROWS ONLY",
                          [] if allu else [ctx.user])
    return {"ok": True, "items": rows}


@route("GET", "/sqlws/saved")
def saved(ctx):
    with core.ora() as c:
        rows = core.fetch(c.cursor(), "SELECT QUERY_ID, OWNER_USER, QUERY_NAME, DIALECT, SHARED, NOTE, UPDATED_AT,"
                          " DBMS_LOB.SUBSTR(SQL_TEXT, 4000, 1) SQL_HEAD, DBMS_LOB.GETLENGTH(SQL_TEXT) SQL_LEN FROM DG_SQLWS_QUERY"
                          " WHERE OWNER_USER = :u OR SHARED = 'Y' ORDER BY UPDATED_AT DESC", [ctx.user])
    return {"ok": True, "items": rows, "me": ctx.user}


@route("GET", "/sqlws/query")
def one(ctx):
    qid = ctx.int_arg("id", 0, 0, 10 ** 12)
    with core.ora() as c:
        cur = c.cursor()
        cur.execute("SELECT QUERY_ID, OWNER_USER, QUERY_NAME, DIALECT, SHARED, NOTE, SQL_TEXT FROM DG_SQLWS_QUERY"
                    " WHERE QUERY_ID = :1 AND (OWNER_USER = :2 OR SHARED = 'Y')", [qid, ctx.user])
        r = cur.fetchone()
    if not r:
        raise ApiError(404, "Không tìm thấy câu truy vấn (hoặc chưa được chia sẻ).")
    return {"ok": True, "query_id": r[0], "owner_user": r[1], "query_name": r[2], "dialect": r[3], "shared": r[4],
            "note": r[5] or "", "sql": core.lob(r[6])}


@route("POST", "/sqlws/save")
def save(ctx):
    name = ctx.arg("name", maxlen=200)
    sql = str(ctx.body.get("sql") or "")
    if len(name) < 2:
        raise ApiError(400, "Đặt tên cho câu truy vấn (ít nhất 2 ký tự).")
    if not sql.strip() or len(sql) > 200000:
        raise ApiError(400, "Câu SQL trống hoặc quá dài.")
    dialect = "oracle" if ctx.arg("dialect") == "oracle" else "starrocks"
    shared = "Y" if ctx.body.get("shared") in (True, "Y", "true", 1) else "N"
    qid = ctx.int_arg("id", 0, 0, 10 ** 12)
    with core.ora() as c:
        cur = c.cursor()
        cur.setinputsizes(sql=core.oracledb.DB_TYPE_CLOB)
        if qid:
            cur.execute("UPDATE DG_SQLWS_QUERY SET QUERY_NAME = :n, SQL_TEXT = :sql, DIALECT = :d, SHARED = :s, NOTE = :note,"
                        " UPDATED_AT = SYSTIMESTAMP WHERE QUERY_ID = :id AND OWNER_USER = :u",
                        n=name, sql=sql, d=dialect, s=shared, note=ctx.arg("note", maxlen=1000) or None, id=qid, u=ctx.user)
            if cur.rowcount == 0:
                raise ApiError(403, "Chỉ người tạo được sửa câu truy vấn này (hãy lưu thành bản mới).")
        else:
            out = cur.var(int)
            cur.execute("INSERT INTO DG_SQLWS_QUERY (OWNER_USER, QUERY_NAME, SQL_TEXT, DIALECT, SHARED, NOTE)"
                        " VALUES (:u, :n, :sql, :d, :s, :note) RETURNING QUERY_ID INTO :out",
                        u=ctx.user, n=name, sql=sql, d=dialect, s=shared, note=ctx.arg("note", maxlen=1000) or None, out=out)
            qid = out.getvalue()[0]
        c.commit()
    ctx.state.audit(ctx.ident, "sqlws.save", query_id=qid, name=name, shared=shared)
    return {"ok": True, "id": qid}


@route("POST", "/sqlws/delete")
def delete(ctx):
    qid = ctx.int_arg("id", 0, 0, 10 ** 12)
    with core.ora() as c:
        cur = c.cursor()
        cur.execute("DELETE FROM DG_SQLWS_QUERY WHERE QUERY_ID = :1 AND (OWNER_USER = :2 OR :3 = 1)", [qid, ctx.user, 1 if ctx.admin else 0])
        n = cur.rowcount
        c.commit()
    if not n:
        raise ApiError(403, "Chỉ người tạo (hoặc ADMIN) được xóa câu truy vấn này.")
    ctx.state.audit(ctx.ident, "sqlws.delete", query_id=qid)
    return {"ok": True}
