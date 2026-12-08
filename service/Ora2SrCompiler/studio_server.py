"""
studio_server.py - Lightweight HTTP JSON server (127.0.0.1:8095) for DataGov v5
SQL Studio, Governance APIs, and StarRocks 4.1.8 Pipeline Runner.

Zero extra dependencies (stdlib ThreadingHTTPServer + existing Ora2SrCompiler venv313).
Reached through Node index.js /api/studio/* (which authenticates the browser and forwards the user and role) or
through the Java bridge (role SERVICE). Every request must carry the shared internal key: see studio_auth.py.
"""
from __future__ import annotations

import base64
import datetime as dt
import gzip
import hashlib
import io
import json
import logging
import os
import re
import sys
import threading
import time
import traceback
import urllib.parse
import uuid
import zipfile
import xml.etree.ElementTree as ET
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Dict, List, Optional

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.stdout.reconfigure(encoding="utf-8")

import sqlglot

from Ora2SrCompiler.cli import Config, load_catalog, ora_connect, sr_connect, sr_connect_ro
from Ora2SrCompiler.daily_runner import (
    freeze_variable_snapshot,
    run_daily_dag,
    run_view_pv,
    transform_sql,
    valid_key_list,
)
from Ora2SrCompiler import studio_monitor
from Ora2SrCompiler.studio_auth import (
    Identity,
    RoleMap,
    key_matches,
    load_or_create_internal_key,
    required_cap,
    resolve_identity,
    validate_cron,
)
from Ora2SrCompiler.studio_engine import (
    EXEC_MODES,
    MATERIALIZATIONS,
    UnifiedGraph,
    _lob,
    analyze_sql,
    compile_and_validate_studio,
    extract_column_lineage_oracle,
    preview_sql_studio,
    save_sql_model,
    statement_guard,
    validate_overrides,
)
from Ora2SrCompiler import dg  # 20261125: DataGov platform API under /api/studio/dg/*

LOG = logging.getLogger("studio_server")
HERE = Path(__file__).resolve().parent

MAX_BODY_BYTES = 40 * 1024 * 1024          # JSON body (an Excel file arrives base64-encoded)
MAX_XLSX_BYTES = 25 * 1024 * 1024          # decoded .xlsx
MAX_XLSX_UNCOMPRESSED = 200 * 1024 * 1024  # zip-bomb guard
PREVIEW_GLOBAL_SLOTS = 6
PREVIEW_PER_USER = 2
_SAFE_ID_RE = re.compile(r"^[A-Za-z0-9_\-]{1,100}$")
# View / purpose codes are bind values; existing ones contain Vietnamese letters (e.g. ...CTHĐ_HVC_TMP)
_VIEW_RE = re.compile(r"^[^\W\d_]\w{1,127}$")
_VAR_NAME_RE = re.compile(r"^[A-Z0-9_]{2,46}$")
_VAR_BAD_SQL_RE = re.compile(
    r"(;|--|/\*|\*/|\b(?:SELECT|FROM|WHERE|UNION|INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|TRUNCATE|MERGE|GRANT|REVOKE|EXEC|EXECUTE|BEGIN|DECLARE|CALL|INTO|UTL_|DBMS_|XMLTYPE|HTTPURITYPE|FILES|HDFS|S3)\b)",
    re.IGNORECASE,
)
_VAR_SAFE_FUNCS = {
    # Oracle & MySQL/StarRocks source names + sqlglot canonical AST sql_name() equivalents
    "TO_CHAR", "TO_NUMBER", "TO_DATE", "TO_TIMESTAMP", "TRUNC", "DATE_TRUNC", "TIMESTAMP_TRUNC",
    "ADD_MONTHS", "LAST_DAY", "NEXT_DAY", "MONTHS_BETWEEN", "EXTRACT",
    "NVL", "NVL2", "COALESCE", "NULLIF", "DECODE", "DECODE_CASE", "GREATEST", "LEAST",
    "SUBSTR", "SUBSTRING", "LEFT", "RIGHT", "TRIM", "LTRIM", "RTRIM", "UPPER", "LOWER", "INITCAP",
    "LPAD", "RPAD", "PAD", "REPLACE", "REGEXP_REPLACE", "CONCAT", "CONCAT_WS",
    "LENGTH", "CHAR_LENGTH", "CHARACTER_LENGTH", "INSTR", "STR_POSITION", "REVERSE",
    "ROUND", "FLOOR", "CEIL", "CEILING", "ABS", "MOD", "POWER", "SQRT", "SIGN",
    "DATE_FORMAT", "TIME_TO_STR", "STR_TO_TIME", "STR_TO_DATE", "TS_OR_DS_TO_DATE", "TS_OR_DS_TO_TIMESTAMP",
    "DATE_ADD", "DATE_SUB", "DATE_DIFF", "DATEDIFF", "TIMESTAMPDIFF", "TIMESTAMPADD", "TIMESTAMP_ADD", "TIMESTAMP_SUB",
    "YEAR", "MONTH", "DAY", "DAYOFMONTH", "DAY_OF_MONTH", "DAYOFWEEK", "DAY_OF_WEEK", "DAY_OF_YEAR",
    "QUARTER", "WEEK", "WEEK_OF_YEAR", "CURDATE", "CURRENT_DATE", "CURRENT_TIMESTAMP", "CURRENT_TIME",
    "SYSDATE", "SYSTIMESTAMP", "NOW", "UNIX_TIMESTAMP", "FROM_UNIXTIME", "UNIX_TO_TIME", "TIME_TO_UNIX",
    "IFNULL", "IF", "CAST", "TRY_CAST", "CONVERT",
}


def _validate_var_expr_ast(expr: str, dialect: str = "oracle") -> None:
    """Strictly allow only pure scalar expressions (literals, arithmetic, CASE, safe date/string functions)."""
    s = (expr or "").strip()
    if not s or _VAR_BAD_SQL_RE.search(s):
        raise HttpError(400, "Biểu thức biến chỉ được phép dùng hằng số, phép toán và hàm ngày/chuỗi cơ bản (không hỗ trợ truy vấn con hoặc đọc bảng).")
    masked = re.sub(r"@@[A-Za-z0-9_]+@@", "20261125", s)
    probe = f"SELECT ({masked}) FROM DUAL" if dialect == "oracle" else f"SELECT ({masked})"
    try:
        stmts = [x for x in sqlglot.parse(probe, read=dialect) if x is not None]
    except Exception:
        raise HttpError(400, "Biểu thức biến không đúng cú pháp SQL.")
    if len(stmts) != 1 or not isinstance(stmts[0], sqlglot.exp.Select) or len(stmts[0].expressions) != 1:
        raise HttpError(400, "Biểu thức biến phải là một giá trị đơn.")
    root = stmts[0].expressions[0]
    for node in root.walk():
        if isinstance(node, (sqlglot.exp.Select, sqlglot.exp.Subquery, sqlglot.exp.Union, sqlglot.exp.With, sqlglot.exp.Table, sqlglot.exp.Command)):
            raise HttpError(400, "Biểu thức biến không được chứa truy vấn con hoặc tham chiếu bảng.")
        if isinstance(node, sqlglot.exp.Func):
            fname = (node.name if isinstance(node, sqlglot.exp.Anonymous) else (node.sql_name() or "")).upper()
            if fname and fname not in _VAR_SAFE_FUNCS:
                raise HttpError(400, f"Hàm '{fname}' không nằm trong danh sách hàm an toàn cho biến hệ thống.")

# Built-in dynamic date presets (both Oracle & StarRocks/MySQL expressions)
VAR_PRESETS: Dict[str, Dict[str, str]] = {
    "today_yyyymmdd": {
        "label": "Hôm nay (YYYYMMDD)",
        "ora": "TO_NUMBER(TO_CHAR(SYSDATE, 'YYYYMMDD'))",
        "sr": "CAST(DATE_FORMAT(NOW(), '%Y%m%d') AS BIGINT)",
        "data_type": "NUMBER",
    },
    "yesterday_yyyymmdd": {
        "label": "Hôm qua (YYYYMMDD)",
        "ora": "TO_NUMBER(TO_CHAR(SYSDATE - 1, 'YYYYMMDD'))",
        "sr": "CAST(DATE_FORMAT(DATE_SUB(NOW(), INTERVAL 1 DAY), '%Y%m%d') AS BIGINT)",
        "data_type": "NUMBER",
    },
    "this_month_yyyymm": {
        "label": "Tháng hiện tại (YYYYMM)",
        "ora": "TO_NUMBER(TO_CHAR(SYSDATE, 'YYYYMM'))",
        "sr": "CAST(DATE_FORMAT(NOW(), '%Y%m') AS BIGINT)",
        "data_type": "NUMBER",
    },
    "prev_month_yyyymm": {
        "label": "Tháng trước (YYYYMM)",
        "ora": "TO_NUMBER(TO_CHAR(ADD_MONTHS(SYSDATE, -1), 'YYYYMM'))",
        "sr": "CAST(DATE_FORMAT(DATE_SUB(NOW(), INTERVAL 1 MONTH), '%Y%m') AS BIGINT)",
        "data_type": "NUMBER",
    },
    "month_start_yyyymmdd": {
        "label": "Đầu tháng hiện tại (YYYYMMDD)",
        "ora": "TO_NUMBER(TO_CHAR(TRUNC(SYSDATE, 'MM'), 'YYYYMMDD'))",
        "sr": "CAST(DATE_FORMAT(NOW(), '%Y%m01') AS BIGINT)",
        "data_type": "NUMBER",
    },
    "prev_month_end_yyyymmdd": {
        "label": "Cuối tháng trước (YYYYMMDD)",
        "ora": "TO_NUMBER(TO_CHAR(LAST_DAY(ADD_MONTHS(SYSDATE, -1)), 'YYYYMMDD'))",
        "sr": "CAST(DATE_FORMAT(LAST_DAY(DATE_SUB(NOW(), INTERVAL 1 MONTH)), '%Y%m%d') AS BIGINT)",
        "data_type": "NUMBER",
    },
}


def _resolve_var_spec(body: dict) -> Dict[str, str]:
    """Build validated (ora_expr, sr_expr, data_type, kind) from user input."""
    mode = str(body.get("mode") or "const").strip().lower()
    if mode == "preset":
        key = str(body.get("preset") or "").strip().lower()
        p = VAR_PRESETS.get(key)
        if not p:
            raise HttpError(400, "Mẫu ngày/tháng không hợp lệ.")
        return {"ora": p["ora"], "sr": p["sr"], "data_type": p["data_type"], "kind": "ORACLE_EXPR_VERIFIED"}

    if mode == "const":
        raw = str(body.get("value") if body.get("value") is not None else "").strip()
        if not raw:
            raise HttpError(400, "Vui lòng nhập giá trị cho biến.")
        if len(raw) > 180:
            raise HttpError(400, "Giá trị biến tối đa 180 ký tự.")
        dtype = str(body.get("data_type") or "").strip().upper()
        # Auto-detect number vs string when user leaves type blank
        if not dtype:
            dtype = "NUMBER" if re.fullmatch(r"-?\d+(\.\d+)?", raw) else "VARCHAR2"
        if dtype == "NUMBER":
            if not re.fullmatch(r"-?\d+(\.\d+)?", raw):
                raise HttpError(400, "Kiểu Số chỉ chấp nhận chữ số (ví dụ: 202611 hoặc 20261125).")
            lit = raw
        else:
            dtype = "VARCHAR2"
            if len(raw) >= 2 and raw.startswith("'") and raw.endswith("'") and "'" not in raw[1:-1].replace("''", ""):
                lit = raw
            else:
                lit = "'" + raw.replace("'", "''") + "'"
        return {"ora": lit, "sr": lit, "data_type": dtype, "kind": "LAKE_LITERAL"}

    if mode == "expr":
        ora_expr = str(body.get("expr_oracle") or body.get("value") or "").strip()
        sr_expr = str(body.get("expr_sr") or "").strip()
        if not ora_expr:
            raise HttpError(400, "Vui lòng nhập biểu thức cho biến.")
        if len(ora_expr) > 450 or len(sr_expr) > 195:
            raise HttpError(400, "Biểu thức quá dài (tối đa 195 ký tự cho biểu thức chạy dữ liệu).")
        if _VAR_BAD_SQL_RE.search(ora_expr) or (sr_expr and _VAR_BAD_SQL_RE.search(sr_expr)):
            raise HttpError(400, "Biểu thức chỉ được phép là công thức đơn giản (không chứa dấu ';', comment, truy vấn con hoặc lệnh đọc/ghi bảng).")
        _validate_var_expr_ast(ora_expr, "oracle")
        if sr_expr:
            _validate_var_expr_ast(sr_expr, "mysql")
        dtype = str(body.get("data_type") or "VARCHAR2").strip().upper()
        if dtype not in ("NUMBER", "VARCHAR2", "DATE"):
            dtype = "VARCHAR2"
        return {"ora": ora_expr, "sr": sr_expr or ora_expr, "data_type": dtype, "kind": "ORACLE_EXPR_VERIFIED"}

    raise HttpError(400, "Chế độ giá trị biến không hợp lệ.")


def _expand_known_vars(expr: str, cat) -> str:
    """Substitute existing @@VAR@@ references inside an expression for preview evaluation."""
    text = expr
    dvars = getattr(cat, "dynamic_vars", None) or {}
    for _ in range(5):
        changed = False
        for tok, info in dvars.items():
            if tok in text:
                val = info.get("value") if isinstance(info, dict) else info
                if val is not None:
                    text = text.replace(tok, str(val))
                    changed = True
        if not changed:
            break
    return text


class HttpError(Exception):
    def __init__(self, code: int, message: str, **extra):
        super().__init__(message)
        self.code = code
        self.message = message
        self.extra = extra


# ==============================================================================
# Shared Cached State (Catalog + UnifiedGraph + Live Async Job Tracker)
# ==============================================================================
class StudioState:
    def __init__(self, cfg: Config):
        self.cfg = cfg
        self._lock = threading.RLock()
        self._cat_lock = threading.Lock()
        self._graph_lock = threading.Lock()
        self._refreshing = set()
        self._cat = None
        self._cat_ts = 0.0
        self._graph = None
        self._graph_ts = 0.0
        self.jobs: Dict[str, dict] = {}
        self._jobs_lock = threading.RLock()
        self.internal_key = load_or_create_internal_key(cfg)
        self.role_map = RoleMap(cfg)
        sandbox_raw = cfg.get("studio", "sandbox_dbs", None)
        if sandbox_raw is None:
            sandbox_raw = cfg.get("safety", "sandbox_sr_db", "") + ",sr_load_sandbox"
        prod = cfg.sr_db.lower()
        self.sandbox_dbs = sorted({d.strip().lower() for d in re.split(r"[,\s]+", sandbox_raw or "")
                                   if d.strip() and d.strip().lower() != prod})
        self._preview_sem = threading.BoundedSemaphore(PREVIEW_GLOBAL_SLOTS)
        self._preview_by_user: Dict[str, int] = {}
        self._preview_lock = threading.Lock()
        self._audit_lock = threading.Lock()
        self.audit_path = Path(cfg.get("studio", "audit_log", str(HERE / "logs" / "studio_audit.jsonl")))

    # 20261126: catalog (~2 s) and graph (~1.7 s) each have their own lock, and once loaded an expired copy is still
    # returned at once while ONE background thread reloads it: no request waits for a reload (it used to every 5-10
    # minutes, and a catalog reload also blocked every graph reader). force=True still loads and waits.
    def get_catalog(self, force: bool = False):
        cat = self._cat
        if not force and cat is not None:
            if time.time() - self._cat_ts >= 600:
                self._refresh_bg("catalog", self._cat_lock, self._load_catalog)
            return cat
        with self._cat_lock:
            if not force and self._cat is not None:
                return self._cat
            return self._load_catalog(force)

    def _load_catalog(self, force: bool = False):
        oc = ora_connect(self.cfg)
        oc.call_timeout = 120000
        sc = sr_connect_ro(self.cfg)
        try:
            cat = load_catalog(self.cfg, oc, sc, no_cache=force)
            self._cat, self._cat_ts = cat, time.time()
            return cat
        finally:
            oc.close()
            sc.close()

    def get_graph(self, force: bool = False) -> UnifiedGraph:
        g = self._graph
        if not force and g is not None:
            if time.time() - self._graph_ts >= 300:
                self._refresh_bg("graph", self._graph_lock, self._load_graph)
            return g
        with self._graph_lock:
            if not force and self._graph is not None:
                return self._graph
            return self._load_graph()

    def _load_graph(self) -> UnifiedGraph:
        oc = ora_connect(self.cfg)
        oc.call_timeout = 120000
        try:
            g = UnifiedGraph().load(oc)
            self._graph, self._graph_ts = g, time.time()
            return g
        finally:
            oc.close()

    def _refresh_bg(self, name: str, lock, load) -> None:
        with self._lock:
            if name in self._refreshing:
                return
            self._refreshing.add(name)

        def run():
            try:
                with lock:
                    load()
            except Exception as e:  # keep serving the old copy, retry on a later request
                LOG.warning("background %s reload failed: %s", name, e)
            finally:
                with self._lock:
                    self._refreshing.discard(name)
        threading.Thread(target=run, name="studio-reload-" + name, daemon=True).start()

    # ---- jobs ---------------------------------------------------------------
    def create_job(self, kind: str, meta: dict) -> str:
        jid = f"JOB_{dt.datetime.now():%Y%m%d_%H%M%S}_{uuid.uuid4().hex[:6]}"
        with self._jobs_lock:
            self.jobs[jid] = {
                "job_id": jid,
                "kind": kind,
                "status": "RUNNING",
                "started_at": dt.datetime.now().isoformat(),
                "finished_at": None,
                "progress": [],
                "result": None,
                "error": None,
                **meta,
            }
            # Keep the last 200 jobs in memory, never dropping a running one
            if len(self.jobs) > 200:
                done = sorted(k for k, v in self.jobs.items() if v["status"] != "RUNNING")
                for k in done[: len(self.jobs) - 200]:
                    del self.jobs[k]
        return jid

    def try_create_job(self, kind: str, meta: dict, conflict) -> Optional[str]:
        """create_job unless conflict(job) is true for a running job (checked atomically under the same lock)."""
        with self._jobs_lock:
            for j in self.jobs.values():
                if j["status"] == "RUNNING" and conflict(j):
                    return None
            return self.create_job(kind, meta)

    def update_job_progress(self, jid: str, ev: dict) -> None:
        with self._jobs_lock:
            j = self.jobs.get(jid)
            if j is not None:
                j["last_progress"] = ev
                j["progress"].append({**ev, "ts": dt.datetime.now().strftime("%H:%M:%S")})
                if len(j["progress"]) > 200:
                    j["progress"] = j["progress"][-200:]

    def finish_job(self, jid: str, status: str, result: Any = None, error: Optional[str] = None) -> None:
        with self._jobs_lock:
            j = self.jobs.get(jid)
            if j is not None:
                j["status"] = status
                j["finished_at"] = dt.datetime.now().isoformat()
                j["result"] = result
                j["error"] = error

    def get_job(self, jid: str) -> Optional[dict]:
        with self._jobs_lock:
            j = self.jobs.get(jid)
            return json.loads(json.dumps(j, default=str)) if j else None

    def list_jobs(self, limit: int = 30) -> List[dict]:
        with self._jobs_lock:
            items = sorted(self.jobs.values(), key=lambda x: x["started_at"], reverse=True)[:limit]
            return [{k: v for k, v in it.items() if k not in ("progress", "result")} for it in items]

    # ---- preview throttling --------------------------------------------------
    def preview_slot(self, user: str):
        state = self

        class _Slot:
            def __enter__(self_inner):
                with state._preview_lock:
                    if state._preview_by_user.get(user, 0) >= PREVIEW_PER_USER:
                        raise HttpError(429, f"Bạn đang có {PREVIEW_PER_USER} truy vấn preview chạy cùng lúc, hãy đợi xong.")
                    state._preview_by_user[user] = state._preview_by_user.get(user, 0) + 1
                if not state._preview_sem.acquire(timeout=20):
                    with state._preview_lock:
                        state._preview_by_user[user] -= 1
                    raise HttpError(429, "Hệ thống đang chạy nhiều preview, hãy thử lại sau ít phút.")
                return self_inner

            def __exit__(self_inner, *exc):
                state._preview_sem.release()
                with state._preview_lock:
                    state._preview_by_user[user] = max(0, state._preview_by_user.get(user, 1) - 1)
                return False

        return _Slot()

    # ---- audit ---------------------------------------------------------------
    def audit(self, ident: Optional[Identity], action: str, **detail) -> None:
        rec = {
            "ts": dt.datetime.now().isoformat(timespec="seconds"),
            "user": ident.user if ident else None,
            "role": ident.role if ident else None,
            "tier": ident.tier if ident else None,
            "action": action,
            **detail,
        }
        line = json.dumps(rec, ensure_ascii=False, default=str)
        try:
            with self._audit_lock:
                self.audit_path.parent.mkdir(parents=True, exist_ok=True)
                with open(self.audit_path, "a", encoding="utf-8") as f:
                    f.write(line + "\n")
        except OSError as e:
            LOG.warning("audit write failed: %s (%s)", e, line)


# ==============================================================================
# Zero-Dependency XLSX Parser (Fallback if openpyxl not installed)
# ==============================================================================
def _check_xlsx_safe(data: bytes) -> None:
    if len(data) > MAX_XLSX_BYTES:
        raise HttpError(413, f"File Excel quá lớn (tối đa {MAX_XLSX_BYTES // (1024 * 1024)} MB).")
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as zf:
            total = sum(i.file_size for i in zf.infolist())
    except zipfile.BadZipFile:
        raise HttpError(400, "File không phải định dạng .xlsx hợp lệ.")
    if total > MAX_XLSX_UNCOMPRESSED:
        raise HttpError(413, "File Excel giải nén quá lớn (nghi ngờ zip bomb).")


def _parse_xlsx_bytes(data: bytes) -> List[dict]:
    """Parse first sheet of an .xlsx file into a list of dicts (header row = row 1)."""
    try:
        import openpyxl  # type: ignore

        wb = openpyxl.load_workbook(io.BytesIO(data), read_only=True, data_only=True)
        ws = wb.active
        it = ws.iter_rows(values_only=True)
        headers = [str(h).strip() if h is not None else f"COL_{i}" for i, h in enumerate(next(it, ()))]
        rows = []
        for r in it:
            if not any(v is not None and str(v).strip() != "" for v in r):
                continue
            d = {headers[i]: (r[i] if i < len(r) else None) for i in range(len(headers))}
            # Skip legacy VNPT human-description row #2 ("purpose code", "field type", ...)
            if str(d.get("PURPOSE_CODE", "")).strip().lower() == "purpose code":
                continue
            rows.append(d)
        return rows
    except ImportError:
        pass

    # Pure-stdlib OpenXML parser for .xlsx
    ns = {"s": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
    with zipfile.ZipFile(io.BytesIO(data)) as zf:
        shared: List[str] = []
        if "xl/sharedStrings.xml" in zf.namelist():
            root = ET.fromstring(zf.read("xl/sharedStrings.xml"))
            for si in root.findall("s:si", ns):
                parts = [t.text or "" for t in si.findall(".//s:t", ns)]
                shared.append("".join(parts))

        sheet_name = next((n for n in sorted(zf.namelist()) if re.match(r"xl/worksheets/sheet\d+\.xml$", n)), None)
        if not sheet_name:
            raise ValueError("Không tìm thấy sheet dữ liệu trong file Excel.")
        sroot = ET.fromstring(zf.read(sheet_name))

        def _col_idx(cell_ref: str) -> int:
            m = re.match(r"([A-Z]+)", cell_ref.upper())
            idx = 0
            for ch in (m.group(1) if m else "A"):
                idx = idx * 26 + (ord(ch) - ord("A") + 1)
            return idx - 1

        matrix: List[List[Optional[str]]] = []
        for row_el in sroot.findall(".//s:sheetData/s:row", ns):
            vals: Dict[int, str] = {}
            max_c = -1
            for c_el in row_el.findall("s:c", ns):
                ci = _col_idx(c_el.attrib.get("r", "A1"))
                max_c = max(max_c, ci)
                ctype = c_el.attrib.get("t", "")
                if ctype == "inlineStr":
                    txt = "".join(t.text or "" for t in c_el.findall(".//s:t", ns))
                else:
                    v_el = c_el.find("s:v", ns)
                    if v_el is None or v_el.text is None:
                        continue
                    if ctype == "s":
                        txt = shared[int(v_el.text)] if int(v_el.text) < len(shared) else ""
                    else:
                        txt = v_el.text
                vals[ci] = txt
            if max_c >= 0:
                matrix.append([vals.get(i) for i in range(max_c + 1)])

    if not matrix:
        return []
    headers = [str(h).strip() if h else f"COL_{i}" for i, h in enumerate(matrix[0])]
    out = []
    for r in matrix[1:]:
        if not any(v is not None and str(v).strip() != "" for v in r):
            continue
        d = {headers[i]: (r[i] if i < len(r) else None) for i in range(len(headers))}
        if str(d.get("PURPOSE_CODE", "")).strip().lower() == "purpose code":
            continue
        out.append(d)
    return out


def _template_xlsx_bytes() -> bytes:
    """Clean standards-compliant .xlsx template (pure stdlib zipfile + OpenXML)."""
    headers = [
        "PURPOSE_CODE", "SOURCE_DATA", "FIELD_SEQ", "FIELD_TYPE", "FIELD_ALIAS",
        "TABLE_FROM", "TABLE_TO", "FIELD_FROM", "FIELD_TO", "FIELD_FORMULA", "DESTINATION_VIEW",
    ]
    # Output columns are FIELD_TYPE 'SUM' rows (as in PARATB_ENGINE_CALCMAP001); 'CTE' needs the Python generator.
    samples = [
        ["DEMO_CTE_01", "ONEBSS", "1", "CTE", "CTE_TINH", "", "", "", "",
         "SELECT TINH_ID, NVL(TENTAT, 'NA') AS MA_TINH FROM ONEBSS_CSS_TINH WHERE TINH_ID <= 67",
         "VW_DEMO_CTE_01"],
        ["DEMO_CTE_01", "ONEBSS", "2", "SUM", "TINH_ID", "CTE_TINH", "", "", "",
         "CTE_TINH.TINH_ID", "VW_DEMO_CTE_01"],
        ["DEMO_CTE_01", "ONEBSS", "3", "SUM", "MA_TINH", "CTE_TINH", "", "", "",
         "CTE_TINH.MA_TINH", "VW_DEMO_CTE_01"],
    ]
    all_rows = [headers] + samples

    def _xesc(s: str) -> str:
        return str(s).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")

    sheet_rows = []
    for r_i, row in enumerate(all_rows, 1):
        cells = []
        for c_i, v in enumerate(row):
            col_ltr = chr(ord("A") + c_i)
            cells.append(f'<c r="{col_ltr}{r_i}" t="inlineStr"><is><t>{_xesc(v)}</t></is></c>')
        sheet_rows.append(f'<row r="{r_i}">{"".join(cells)}</row>')
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("[Content_Types].xml",
            '<?xml version="1.0" encoding="UTF-8"?>'
            '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
            '<Default Extension="xml" ContentType="application/xml"/>'
            '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
            '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
            '</Types>')
        zf.writestr("_rels/.rels",
            '<?xml version="1.0" encoding="UTF-8"?>'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
            '</Relationships>')
        zf.writestr("xl/workbook.xml",
            '<?xml version="1.0" encoding="UTF-8"?>'
            '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
            'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
            '<sheets><sheet name="ThamSo_DataGov" sheetId="1" r:id="rId1"/></sheets></workbook>')
        zf.writestr("xl/_rels/workbook.xml.rels",
            '<?xml version="1.0" encoding="UTF-8"?>'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
            '</Relationships>')
        zf.writestr("xl/worksheets/sheet1.xml",
            '<?xml version="1.0" encoding="UTF-8"?>'
            '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
            f'<sheetData>{"".join(sheet_rows)}</sheetData></worksheet>')
    return buf.getvalue()


# ==============================================================================
# Lightweight Background Cron Poller for Scheduled DG_SQL_MODEL Jobs
# ==============================================================================
def _cron_matches_minute(expr: str, now: dt.datetime) -> bool:
    """Minimal 5-field cron matcher (min hour dom mon dow): supports *, N, */N, a,b, a-b. Sunday = 0 or 7."""
    parts = (expr or "").strip().split()
    if len(parts) != 5:
        return False
    vals = [now.minute, now.hour, now.day, now.month, (now.weekday() + 1) % 7]

    def _match(field: str, val: int, is_dow: bool) -> bool:
        for tok in field.split(","):
            tok = tok.strip()
            if tok == "*":
                return True
            if tok.startswith("*/"):
                step = int(tok[2:])
                if step > 0 and val % step == 0:
                    return True
            elif "-" in tok:
                lo, hi = tok.split("-", 1)
                if int(lo) <= val <= int(hi) or (is_dow and val == 0 and int(lo) <= 7 <= int(hi)):
                    return True
            elif tok.isdigit() and (int(tok) == val or (is_dow and int(tok) == 7 and val == 0)):
                return True
        return False

    try:
        return all(_match(f, v, i == 4) for i, (f, v) in enumerate(zip(parts, vals)))
    except Exception:
        return False


def _start_cron_thread(state: StudioState) -> None:
    last_minute_key = ""

    def _loop():
        nonlocal last_minute_key
        while True:
            time.sleep(30)
            now = dt.datetime.now()
            mkey = now.strftime("%Y%m%d%H%M")
            if mkey == last_minute_key:
                continue
            try:
                oc = ora_connect(state.cfg)
                try:
                    cur = oc.cursor()
                    cur.execute(
                        "SELECT VIEW_CODE, CRON_EXPR FROM DG_SQL_MODEL "
                        "WHERE IS_ACTIVE = 'Y' AND SCHEDULE_ENABLED = 'Y' AND CRON_EXPR IS NOT NULL"
                    )
                    due = [vc.upper() for vc, expr in cur.fetchall() if _cron_matches_minute(expr, now)]
                    cur.close()
                finally:
                    oc.close()
                last_minute_key = mkey
                if not due:
                    continue
                jid = state.try_create_job(
                    "CRON_DAG",
                    {"views": due, "triggered_by": "schedule", "requested_by": "CRON"},
                    conflict=lambda j: j.get("kind") == "CRON_DAG" and bool(set(j.get("views") or []) & set(due)),
                )
                if jid is None:
                    LOG.info("Skipping overlapping cron DAG for %s", due)
                    continue
                state.audit(None, "cron.run", job_id=jid, views=due)

                def _run_cron(views=due, job_id=jid):
                    try:
                        # Upstream CalcMap views belong to the Java executor: only SQL Studio upstream models run here.
                        res = run_daily_dag(
                            state.cfg, view_codes=views, workers=4, upstream_scope="studio",
                            progress_cb=lambda ev: state.update_job_progress(job_id, ev),
                        )
                        state.finish_job(job_id, "SUCCESS" if not _dag_failed(res) else "PARTIAL", result=res)
                    except Exception as e:
                        LOG.exception("cron DAG failed")
                        state.finish_job(job_id, "FAIL", error=str(e))

                threading.Thread(target=_run_cron, daemon=True).start()
            except Exception:
                LOG.exception("cron poll failed")

    threading.Thread(target=_loop, daemon=True).start()


def _dag_failed(res: dict) -> bool:
    counts = (res or {}).get("counts") or {}
    return any(k != "SUCCESS" and v for k, v in counts.items())


def _str_list(v, limit: int = 2000) -> List[str]:
    if v is None:
        return []
    if isinstance(v, str):
        v = re.split(r"[,\s]+", v)
    if not isinstance(v, list):
        raise HttpError(400, "Danh sách view/purpose phải là mảng chuỗi.")
    out = []
    for x in v[:limit]:
        s = str(x).strip().upper()
        if s:
            if not _VIEW_RE.match(s):
                raise HttpError(400, f"Mã '{s[:60]}' không hợp lệ.")
            out.append(s)
    return out


def _int_arg(qs: dict, name: str, default: int, lo: int, hi: int) -> int:
    try:
        v = int((qs.get(name) or [str(default)])[0])
    except (TypeError, ValueError):
        v = default
    return max(lo, min(hi, v))


def _clamp_int(v, default: int, lo: int, hi: int) -> int:
    try:
        v = int(v)
    except (TypeError, ValueError):
        v = default
    return max(lo, min(hi, v))


# ==============================================================================
# Model write guard (who may overwrite which DG_SQL_MODEL / CalcMap view)
# ==============================================================================
def model_write_block_reason(ora_conn, vc: str, ident: Identity, graph: UnifiedGraph) -> Optional[str]:
    """None when ident may save model vc, otherwise the reason (DA may only save its own non-pipeline models)."""
    if ident.can("model.save_any"):
        return None
    if not ident.can("model.save_own"):
        return "Vai trò của bạn chỉ được xem, không được lưu model."
    cur = ora_conn.cursor()
    try:
        cur.execute(
            "SELECT CREATED_USER, SCHEDULE_ENABLED, IS_ACTIVE, NVL(PIPELINE_GROUP, 'CUSTOM') "
            "FROM DG_SQL_MODEL WHERE UPPER(VIEW_CODE) = :1",
            [vc],
        )
        m = cur.fetchone()
        if m is None:
            return None
        owner = (m[0] or "").strip().lower()
        if owner != ident.user.lower():
            return f"Model do '{m[0] or '?'}' tạo. DA chỉ được sửa model của chính mình."
        if (m[1] or "N") == "Y" or (m[3] or "CUSTOM").upper() in ("DD", "BR_T1", "BR"):
            return "Model nằm trong luồng chạy hằng ngày (production). Chỉ DE/ADMIN được sửa."
    finally:
        cur.close()
    children = sorted(graph.children_of.get(vc, set()))
    if children:
        return f"Model đang được {len(children)} model khác dùng ({', '.join(children[:3])}...). Chỉ DE/ADMIN được sửa."
    return None


# ==============================================================================
# HTTP Request Handler
# ==============================================================================
def make_handler(state: StudioState):
    class StudioHandler(BaseHTTPRequestHandler):
        server_version = "DataGovStudio"
        sys_version = ""

        def log_message(self, fmt, *args):
            pass  # keep daemon stdout clean

        # ---- plumbing ----------------------------------------------------------
        def _send_json(self, code: int, payload: Any) -> None:
            raw = json.dumps(payload, ensure_ascii=False, separators=(",", ":"), default=str).encode("utf-8")
            ae = (self.headers.get("Accept-Encoding") or "").lower()
            use_gz = len(raw) > 2048 and "gzip" in ae
            body = gzip.compress(raw, compresslevel=5) if use_gz else raw
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            if use_gz:
                self.send_header("Content-Encoding", "gzip")
                self.send_header("Vary", "Accept-Encoding")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.end_headers()
            self.wfile.write(body)

        def _read_json(self) -> dict:
            try:
                length = int(self.headers.get("Content-Length", "0") or 0)
            except ValueError:
                raise HttpError(400, "Content-Length không hợp lệ")
            if length <= 0:
                return {}
            if length > MAX_BODY_BYTES:
                raise HttpError(413, f"Yêu cầu quá lớn (tối đa {MAX_BODY_BYTES // (1024 * 1024)} MB).")
            body = self.rfile.read(length)
            try:
                data = json.loads(body.decode("utf-8"))
            except (UnicodeDecodeError, json.JSONDecodeError):
                raise HttpError(400, "Body JSON không hợp lệ")
            if not isinstance(data, dict):
                raise HttpError(400, "Body JSON phải là object")
            return data

        def _authenticate(self, method: str, path: str) -> Identity:
            if not key_matches(state.internal_key, self.headers.get("X-Studio-Internal-Key")):
                raise HttpError(401, "Yêu cầu không đi qua cổng xác thực DataGov. Hãy mở mục Biến đổi dữ liệu từ màn hình DataGov.")
            ident = resolve_identity(self.headers, state.role_map)
            if ident is None:
                raise HttpError(401, "Thiếu thông tin người dùng.")
            cap = required_cap(method, path)
            if cap is None:
                raise HttpError(404, f"Unknown endpoint {path}")
            if not ident.can(cap):
                raise HttpError(403, f"Vai trò {ident.role or '?'} ({ident.tier}) không có quyền thực hiện thao tác này.",
                                required=cap)
            return ident

        def _need(self, ident: Identity, cap: str, what: str) -> None:
            if not ident.can(cap):
                raise HttpError(403, f"Vai trò {ident.role or '?'} ({ident.tier}) không được {what}.", required=cap)

        def _target_db(self, body: dict, ident: Identity) -> Optional[str]:
            """None = production DB; a sandbox DB needs studio.sandbox_db and must be whitelisted."""
            db = str(body.get("target_db") or "").strip()
            if not db or db.lower() == state.cfg.sr_db.lower():
                return None
            if db.lower() not in state.sandbox_dbs:
                raise HttpError(400, f"target_db '{db[:64]}' không nằm trong danh sách được phép: {', '.join(state.sandbox_dbs) or '(trống)'}")
            self._need(ident, "studio.sandbox_db", "dùng database sandbox")
            return db

        def _handle(self, method: str) -> None:
            parsed = urllib.parse.urlparse(self.path)
            path = parsed.path.rstrip("/")
            ident = None
            try:
                ident = self._authenticate(method, path)
                if method == "GET":
                    self._get(path, urllib.parse.parse_qs(parsed.query), ident)
                else:
                    self._post(path, self._read_json(), ident)
            except HttpError as e:
                if e.code == 403 and ident is not None:
                    state.audit(ident, "denied", path=path, required=e.extra.get("required"), reason=e.message)
                self._send_json(e.code, {"ok": False, "error": e.message, **e.extra})
            except Exception as e:
                LOG.error("%s %s failed:\n%s", method, path, traceback.format_exc())
                self._send_json(500, {"ok": False, "error": "Lỗi xử lý hệ thống. Vui lòng thử lại hoặc liên hệ quản trị viên."})

        def do_GET(self):
            self._handle("GET")

        def do_POST(self):
            self._handle("POST")

        def do_OPTIONS(self):
            self.send_response(204)
            self.end_headers()

        def _dg(self, method: str, path: str, qs: dict, body: dict, ident: Identity) -> None:
            try:
                res = dg.dispatch(method, path, ident, state, qs, body)
            except dg.ApiError as e:
                raise HttpError(e.code, e.message)
            if isinstance(res, tuple) and res and res[0] == "file":
                _, data, ctype, name = res
                self.send_response(200)
                self.send_header("Content-Type", ctype)
                self.send_header("Content-Disposition", f'attachment; filename="{name}"')
                self.send_header("Content-Length", str(len(data)))
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                self.wfile.write(data)
                return
            self._send_json(200, res)

        # ---- GET -----------------------------------------------------------------
        def _get(self, path: str, qs: dict, ident: Identity) -> None:
            if path.startswith("/api/studio/dg/"):
                self._dg("GET", path, qs, {}, ident)
                return
            if path == "/api/studio/me":
                self._send_json(200, {
                    "ok": True, **ident.as_dict(),
                    "prod_db": state.cfg.sr_db, "sandbox_dbs": state.sandbox_dbs,
                })
                return

            if path == "/api/studio/health":
                cat = state.get_catalog()
                g = state.get_graph()
                self._send_json(200, {
                    "ok": True,
                    "service": "Ora2SrCompiler Studio & Daily Runner",
                    "sr_db": state.cfg.sr_db,
                    "sr_tables": len(cat.sr_tables),
                    "models_total": len(g.model_info),
                    "dynamic_vars": len(cat.dynamic_vars),
                    "catalog_hash": cat.catalog_hash,
                })
                return

            if path == "/api/studio/models":
                q = (qs.get("q", [""])[0] or "").strip().upper()
                mode = (qs.get("mode", [""])[0] or "").strip().upper()
                status_f = (qs.get("status", [""])[0] or "").strip().upper()
                limit = _int_arg(qs, "limit", 100, 1, 500)
                g = state.get_graph()
                items = []
                for vc, info in list(g.model_info.items()):
                    if mode and info.get("source_mode") != mode:
                        continue
                    if status_f and (info.get("status") or "").upper() != status_f:
                        continue
                    if q and (
                        q not in vc
                        and q not in (info.get("purpose_code") or "").upper()
                        and q not in (info.get("tbengen") or "").upper()
                        and q not in (info.get("updated_user") or "").upper()
                        and q not in (info.get("description") or "").upper()
                    ):
                        continue
                    items.append(info)
                items.sort(key=lambda x: (0 if x.get("source_mode") == "SQL_EDITOR" else 1, x["view_code"]))
                self._send_json(200, {"ok": True, "total": len(items), "items": items[:limit]})
                return

            if path.startswith("/api/studio/models/"):
                vc = urllib.parse.unquote(path[len("/api/studio/models/"):]).strip().upper()
                if not _VIEW_RE.match(vc):
                    raise HttpError(400, "Tên model không hợp lệ")
                self._get_model(vc, ident)
                return

            # ---- Run monitor (read-only) ----
            if path == "/api/studio/monitor/overview":
                h = _int_arg(qs, "hours", 24, 1, 720)
                if dg.core._CFG is state.cfg:
                    with dg.core.ora() as oc:
                        res = studio_monitor.overview(oc, hours=h, studio_jobs=state.list_jobs(200))
                else:
                    oc = ora_connect(state.cfg)
                    try:
                        res = studio_monitor.overview(oc, hours=h, studio_jobs=state.list_jobs(200))
                    finally:
                        oc.close()
                self._send_json(200, res)
                return

            if path == "/api/studio/monitor/runs":
                h = _int_arg(qs, "hours", 24, 1, 720)
                st_f = (qs.get("status", [""])[0] or "")
                q_f = (qs.get("q", [""])[0] or "")
                lim = _int_arg(qs, "limit", 500, 1, 5000)
                if dg.core._CFG is state.cfg:
                    with dg.core.ora() as oc:
                        res = studio_monitor.runs(oc, hours=h, status=st_f, q=q_f, limit=lim)
                else:
                    oc = ora_connect(state.cfg)
                    try:
                        res = studio_monitor.runs(oc, hours=h, status=st_f, q=q_f, limit=lim)
                    finally:
                        oc.close()
                self._send_json(200, res)
                return

            if path.startswith("/api/studio/monitor/model/"):
                vc = urllib.parse.unquote(path[len("/api/studio/monitor/model/"):]).strip().upper()
                if not _VIEW_RE.match(vc):
                    raise HttpError(400, "view_code không hợp lệ")
                tb = None
                try:
                    tb = state.get_catalog().view_to_tbengen.get(vc) or vc
                except Exception:
                    tb = vc
                days = _int_arg(qs, "days", 30, 1, 180)
                if dg.core._CFG is state.cfg:
                    with dg.core.ora() as oc:
                        res = studio_monitor.model_detail(oc, vc, days=days, tbengen=tb)
                else:
                    oc = ora_connect(state.cfg)
                    try:
                        res = studio_monitor.model_detail(oc, vc, days=days, tbengen=tb)
                    finally:
                        oc.close()
                self._send_json(200, res)
                return

            if path == "/api/studio/catalog/tables":
                q = (qs.get("q", [""])[0] or "").strip().upper()
                limit = _int_arg(qs, "limit", 80, 1, 300)
                cat = state.get_catalog()
                g = state.get_graph()
                out = []
                # Include both models (VW_*) and StarRocks base tables
                seen = set()
                for vc, info in list(g.model_info.items()):
                    if q and q not in vc and q not in (info.get("tbengen") or ""):
                        continue
                    seen.add(vc)
                    out.append({
                        "name": vc, "kind": info.get("source_mode", "CALCMAP"),
                        "tbengen": info.get("tbengen"), "status": info.get("status"),
                    })
                for tbl in sorted(cat.sr_tables.keys()):
                    if tbl in seen or tbl.startswith("TBENGEN_"):
                        continue
                    if q and q not in tbl:
                        continue
                    out.append({
                        "name": tbl, "kind": "RAW_TABLE", "tbengen": None,
                        "col_count": len(cat.sr_columns.get(tbl, {})),
                    })
                out.sort(key=lambda x: (0 if x["name"].startswith(q) and q else 1, 0 if x["kind"] == "RAW_TABLE" else 1, x["name"]))
                self._send_json(200, {"ok": True, "total": len(out), "items": out[:limit]})
                return

            if path == "/api/studio/catalog/columns":
                tbl = (qs.get("table", [""])[0] or "").strip().upper()
                cat = state.get_catalog()
                phys = (cat.view_to_tbengen.get(tbl) or tbl).upper()
                sc = sr_connect_ro(state.cfg)
                cur = sc.cursor()
                try:
                    cur.execute(
                        "SELECT COLUMN_NAME, DATA_TYPE, COLUMN_TYPE, IS_NULLABLE, COLUMN_COMMENT "
                        "FROM information_schema.columns "
                        "WHERE TABLE_SCHEMA = %s AND UPPER(TABLE_NAME) = %s ORDER BY ORDINAL_POSITION",
                        (state.cfg.sr_db, phys),
                    )
                    cols = [
                        {"name": r[0], "data_type": r[1], "column_type": r[2], "nullable": r[3] == "YES", "comment": r[4] or ""}
                        for r in cur.fetchall()
                    ]
                    self._send_json(200, {"ok": True, "table": tbl, "physical_table": phys, "columns": cols})
                finally:
                    cur.close()
                    sc.close()
                return

            if path == "/api/studio/variables":
                q = (qs.get("q", [""])[0] or "").strip().upper()
                cat = state.get_catalog()
                items = []
                for tok, vinfo in sorted(cat.dynamic_vars.items()):
                    inner = tok[2:-2].strip() if tok.startswith("@@") and tok.endswith("@@") else tok.strip()
                    if not inner or not re.fullmatch(r"[A-Za-z0-9_]+", inner):
                        continue
                    if q and q not in tok:
                        continue
                    items.append({
                        "token": tok,
                        "name": inner,
                        "value": vinfo.get("value") if isinstance(vinfo, dict) else vinfo,
                        "kind": vinfo.get("kind") if isinstance(vinfo, dict) else "LITERAL",
                        "problem": vinfo.get("problem") if isinstance(vinfo, dict) else None,
                    })
                self._send_json(200, {"ok": True, "total": len(items), "items": items})
                return

            if path == "/api/studio/dag":
                focus = (qs.get("focus", [""])[0] or "").strip().upper()
                depth = _int_arg(qs, "depth", 4, 1, 8)
                g = state.get_graph()
                dag = g.build_focused_dag(focus, depth=depth) if focus else {"nodes": [], "edges": [], "cycle_nodes": []}
                self._send_json(200, {"ok": True, "dag": dag})
                return

            if path.startswith("/api/studio/jobs/status/"):
                jid = path[len("/api/studio/jobs/status/"):].strip()
                j = state.get_job(jid)
                if not j:
                    raise HttpError(404, f"Không tìm thấy job {jid[:80]} (có thể server đã khởi động lại).")
                self._send_json(200, {"ok": True, "job": j})
                return

            if path == "/api/studio/jobs/history":
                view_f = (qs.get("view", [""])[0] or "").strip().upper()
                limit = _int_arg(qs, "limit", 80, 1, 300)
                sc = sr_connect_ro(state.cfg)
                cur = sc.cursor()
                try:
                    if view_f:
                        cur.execute(
                            "SELECT VIEW_NAME, TABLE_NAME, TOTAL_ROWS, VIEW_LEVEL, CREATE_TIME, END_TIME, "
                            "DURATION_PROCES, PHANVUNG_ID, RUNNING_ID, EXEC_MODE, STATUS, ERROR_MESSAGE "
                            "FROM HIS_RUN_VIEW WHERE UPPER(VIEW_NAME) = %s ORDER BY CREATE_TIME DESC LIMIT %s",
                            (view_f, limit),
                        )
                    else:
                        cur.execute(
                            "SELECT VIEW_NAME, TABLE_NAME, TOTAL_ROWS, VIEW_LEVEL, CREATE_TIME, END_TIME, "
                            "DURATION_PROCES, PHANVUNG_ID, RUNNING_ID, EXEC_MODE, STATUS, ERROR_MESSAGE "
                            "FROM HIS_RUN_VIEW ORDER BY CREATE_TIME DESC LIMIT %s",
                            (limit,),
                        )
                    his = [
                        {
                            "view_name": r[0], "table_name": r[1], "total_rows": r[2], "view_level": r[3],
                            "create_time": r[4].isoformat() if r[4] else None,
                            "end_time": r[5].isoformat() if r[5] else None,
                            "duration_sec": r[6], "phanvung_id": r[7], "running_id": r[8],
                            "exec_mode": r[9], "status": r[10], "error_message": r[11],
                        }
                        for r in cur.fetchall()
                    ]
                    self._send_json(200, {"ok": True, "active_jobs": state.list_jobs(20), "history": his})
                finally:
                    cur.close()
                    sc.close()
                return

            raise HttpError(404, f"Unknown endpoint {path}")

        def _get_model(self, vc: str, ident: Identity) -> None:
            oc = ora_connect(state.cfg)
            cur = oc.cursor()
            try:
                cur.execute(
                    """
                    SELECT VIEW_CODE, PURPOSE_CODE, VIEW_NAME_VI, DESCRIPTION, SOURCE_MODE, DIALECT,
                           SQL_ORACLE, MATERIALIZATION, EXEC_MODE, INCREMENTAL_KEYS, CRON_EXPR,
                           SCHEDULE_ENABLED, LAST_RUN_ID, LAST_RUN_AT, LAST_RUN_STATUS, LAST_RUN_ROWS, LAST_RUN_SEC,
                           CREATED_USER, UPDATED_USER, NVL(PIPELINE_GROUP, 'CUSTOM'), NVL(RUN_LEVEL, 1),
                           PUBLISH_TARGET, HIST_TARGET, LEGACY_VIEW_CODE, SERVICE_TYPE
                      FROM DG_SQL_MODEL WHERE UPPER(VIEW_CODE) = :1
                    """,
                    [vc],
                )
                rm = cur.fetchone()
                model_data = None
                sql_oracle = ""
                if rm:
                    sql_oracle = _lob(rm[6])
                    model_data = {
                        "view_code": rm[0], "purpose_code": rm[1], "view_name_vi": rm[2] or "",
                        "description": rm[3] or "", "source_mode": rm[4] or "SQL_EDITOR", "dialect": rm[5] or "ORACLE",
                        "materialization": rm[7] or "TABLE", "exec_mode": rm[8] or "AUTO",
                        "incremental_keys": rm[9] or "", "cron_expr": rm[10] or "",
                        "schedule_enabled": rm[11] == "Y",
                        "last_run_id": rm[12], "last_run_at": rm[13].isoformat() if rm[13] else None,
                        "last_run_status": rm[14], "last_run_rows": rm[15], "last_run_sec": rm[16],
                        "created_user": rm[17], "updated_user": rm[18],
                        "pipeline_group": (rm[19] or "CUSTOM").upper(),
                        "run_level": int(rm[20] or 1),
                        "publish_target": rm[21] or "",
                        "hist_target": rm[22] or "",
                        "legacy_view_code": rm[23] or "",
                        "service_type": rm[24] or "",
                    }

                cur.execute(
                    """
                    SELECT ORA_SQL, SR_SQL, STATUS, REASON_CODE, REASON_DETAIL, RULES_APPLIED,
                           OUTPUT_SCHEMA, ARTIFACT_VER, CUTOVER_FLAG
                      FROM SR_ARTIFACT
                     WHERE UPPER(VIEW_CODE) = :1 AND IS_ACTIVE = 'Y'
                    """,
                    [vc],
                )
                ra = cur.fetchone()
                sr_sql, art_status, reason_code, reason_detail, rules, out_schema, ver = "", None, None, None, [], [], 0
                if ra:
                    if not sql_oracle:
                        sql_oracle = _lob(ra[0])
                    sr_sql = _lob(ra[1])
                    art_status, reason_code, reason_detail = ra[2], ra[3], ra[4]
                    try:
                        rules = json.loads(_lob(ra[5]) or "[]")
                    except Exception:
                        rules = []
                    try:
                        out_schema = json.loads(_lob(ra[6]) or "[]")
                    except Exception:
                        out_schema = []
                    ver = int(ra[7] or 0)

                g = state.get_graph()
                if not model_data:
                    gi = g.model_info.get(vc, {})
                    model_data = {
                        "view_code": vc,
                        "purpose_code": gi.get("purpose_code") or vc,
                        "view_name_vi": "",
                        "description": "",
                        "source_mode": "SQL_EDITOR",
                        "dialect": "ORACLE",
                        "materialization": "TABLE",
                        "exec_mode": "AUTO",
                        "incremental_keys": "",
                        "cron_expr": "",
                        "schedule_enabled": False,
                        "pipeline_group": "CUSTOM",
                        "run_level": 1,
                        "publish_target": "",
                        "hist_target": "",
                        "legacy_view_code": "",
                        "service_type": "",
                        "created_user": None,
                        "updated_user": None,
                    }

                model_data["sql_oracle"] = sql_oracle
                model_data["sr_sql"] = sr_sql
                model_data["status"] = art_status
                model_data["reason_code"] = reason_code
                model_data["reason_detail"] = reason_detail
                model_data["rules_applied"] = rules
                model_data["output_schema"] = out_schema
                model_data["artifact_ver"] = ver
                model_data["tbengen"] = None
                model_data["target_table"] = vc
                model_data["sr_db"] = state.cfg.sr_db
                model_data["is_legacy_tbengen"] = False
                block = model_write_block_reason(oc, vc, ident, g)
                model_data["can_save"] = block is None
                model_data["save_block_reason"] = block
                self._send_json(200, {"ok": True, "model": model_data})
            finally:
                cur.close()
                oc.close()

        # ---- POST ----------------------------------------------------------------
        def _post(self, path: str, body: dict, ident: Identity) -> None:
            if path.startswith("/api/studio/dg/"):
                self._dg("POST", path, {}, body, ident)
                return
            if path == "/api/studio/analyze":
                res = analyze_sql(
                    str(body.get("sql") or ""),
                    view_code=body.get("view_code"),
                    graph=state.get_graph(),
                    cat=state.get_catalog(),
                )
                self._send_json(200, {"ok": True, **res})
                return

            if path == "/api/studio/format":
                sql = str(body.get("sql") or "")
                try:
                    formatted = sqlglot.transpile(sql, read="oracle", write="oracle", pretty=True)[0]
                    self._send_json(200, {"ok": True, "sql": formatted})
                except Exception as e:
                    self._send_json(200, {"ok": False, "sql": sql, "error": str(e).splitlines()[0]})
                return

            if path == "/api/studio/compile-validate":
                tdb = self._target_db(body, ident)
                sc = sr_connect_ro(state.cfg, tdb or state.cfg.sr_db)
                try:
                    res = compile_and_validate_studio(
                        str(body.get("sql") or ""),
                        view_code=body.get("view_code") or "_STUDIO_CHECK",
                        cfg=state.cfg,
                        cat=state.get_catalog(),
                        sr_conn=sc,
                        overrides=body.get("overrides"),
                        target_db=tdb,
                    )
                    res.pop("_artifact", None)
                    res.pop("_g2_det", None)
                    self._send_json(200, res)
                finally:
                    sc.close()
                return

            if path == "/api/studio/preview":
                tdb = self._target_db(body, ident)
                with state.preview_slot(ident.user):
                    # SELECT-only account: even a query that slipped past statement_guard cannot write
                    sc = sr_connect_ro(state.cfg, tdb or state.cfg.sr_db)
                    try:
                        res = preview_sql_studio(
                            str(body.get("sql") or ""),
                            view_code=body.get("view_code") or "_PREVIEW",
                            cfg=state.cfg,
                            cat=state.get_catalog(),
                            sr_conn=sc,
                            overrides=body.get("overrides"),
                            limit=_clamp_int(body.get("limit"), 200, 1, 1000),
                            timeout_sec=_clamp_int(body.get("timeout_sec"), 30, 5, 60),
                            target_db=tdb,
                        )
                    finally:
                        sc.close()
                # 20261125: personal data in the preview is masked like in the SQL Workspace (DG_MASK_POLICY);
                # if the masking plan cannot be worked out the rows are withheld (fail closed)
                if res.get("ok") and res.get("rows"):
                    try:
                        mplan = dg.masking.plan(res.get("sr_sql") or "", res.get("columns") or [], ident.role, state.get_catalog())
                        res["rows"] = dg.masking.apply(res["rows"], mplan["cols"])
                        res["masked_columns"] = {res["columns"][i]: m["policy_name"] for i, m in mplan["cols"].items()}
                    except Exception as e:
                        LOG.warning("preview masking failed: %s", e)
                        res.update({"rows": [], "row_count": 0, "masking_error": True,
                                    "warning": "Không xác định được cột dữ liệu cá nhân nên tạm ẩn dữ liệu xem trước."})
                state.audit(ident, "preview", view_code=body.get("view_code"), target_db=tdb,
                            ok=res.get("ok"), rows=res.get("row_count"), sr_sql=(res.get("sr_sql") or "")[:4000])
                self._send_json(200, res)
                return

            if path == "/api/studio/lineage":
                sql_txt = str(body.get("sql") or "")
                vc_txt = str(body.get("view_code") or "RESULT_VIEW").strip().upper()
                lcache = getattr(state, "_sql_lin_cache", None)
                if lcache is None:
                    lcache = state._sql_lin_cache = {}
                lkey = (vc_txt, hashlib.sha1(sql_txt.encode("utf-8", errors="ignore")).hexdigest())
                res = lcache.get(lkey)
                if res is None:
                    res = extract_column_lineage_oracle(
                        sql_txt,
                        target_view_code=vc_txt,
                        sr_conn=None,
                        sr_conn_fn=lambda: sr_connect_ro(state.cfg),
                        cat=state.get_catalog(),
                        compact_edges=True,
                    )
                    if len(lcache) > 256:
                        lcache.clear()
                    lcache[lkey] = res
                self._send_json(200, res)
                return

            if path == "/api/studio/save":
                self._post_save(body, ident)
                try:
                    dg.lineage.invalidate(str(body.get("view_code") or ""))
                    dg.transform.clear()
                except Exception:
                    pass
                return

            if path == "/api/studio/variables/preview":
                self._post_variable_preview(body, ident)
                return

            if path == "/api/studio/variables":
                self._post_variable_create(body, ident)
                return

            # ---- Daily Job Runner Endpoints ----
            if path == "/api/studio/jobs/freeze-vars":
                rid = body.get("running_id")
                if rid is not None and not _SAFE_ID_RE.match(str(rid)):
                    raise HttpError(400, "running_id chỉ gồm chữ, số, '_' và '-'")
                oc = ora_connect(state.cfg)
                sc = sr_connect(state.cfg)
                try:
                    rid, snap = freeze_variable_snapshot(oc, sc, running_id=rid)
                    state.audit(ident, "jobs.freeze_vars", running_id=rid, count=len(snap))
                    self._send_json(200, {"ok": True, "running_id": rid, "count": len(snap), "snapshot": snap})
                finally:
                    oc.close()
                    sc.close()
                return

            if path == "/api/studio/jobs/transform-sql":
                rid = body.get("running_id")
                if rid is not None and not _SAFE_ID_RE.match(str(rid)):
                    raise HttpError(400, "running_id chỉ gồm chữ, số, '_' và '-'")
                raw_sql = str(body.get("sql") or "")
                g_err = statement_guard(raw_sql)
                if g_err:
                    raise HttpError(400, g_err)
                ov_err = validate_overrides(body.get("overrides"))
                if ov_err:
                    raise HttpError(400, ov_err)
                tdb = self._target_db(body, ident)
                oc = ora_connect(state.cfg)
                sc = sr_connect(state.cfg)
                try:
                    res = transform_sql(
                        oc, sc,
                        view_name=str(body.get("view_name") or "_AD_HOC")[:120],
                        sql=raw_sql,
                        cfg=state.cfg,
                        cat=state.get_catalog(),
                        running_id=rid,
                        overrides=body.get("overrides"),
                        log_to_sr=bool(body.get("log_to_sr", True)),
                        target_db=tdb,
                    )
                    self._send_json(200, res)
                finally:
                    oc.close()
                    sc.close()
                return

            if path == "/api/studio/jobs/run-view-pv":
                self._post_run_view(body, ident)
                return

            if path == "/api/studio/jobs/daily-dag":
                self._post_daily_dag(body, ident)
                return

            if path == "/api/studio/jobs/schedule":
                self._post_schedule(body, ident)
                return

            if path == "/api/studio/refresh-cache":
                state.audit(ident, "refresh_cache")
                state.get_catalog(force=True)
                state.get_graph(force=True)
                self._send_json(200, {"ok": True})
                return

            raise HttpError(404, f"Unknown endpoint {path}")

        def _post_variable_preview(self, body: dict, ident: Identity) -> None:
            spec = _resolve_var_spec(body)
            cat = state.get_catalog()
            ora_eval_expr = _expand_known_vars(spec["ora"], cat)
            if spec["kind"] != "LAKE_LITERAL":
                _validate_var_expr_ast(ora_eval_expr, "oracle")
            preview_val = None
            oc = ora_connect(state.cfg)
            cur = oc.cursor()
            try:
                try:
                    cur.execute(f"SELECT ({ora_eval_expr}) FROM DUAL")
                    row = cur.fetchone()
                    preview_val = "" if (row is None or row[0] is None) else str(row[0])
                except Exception as e:
                    raise HttpError(400, f"Biểu thức không hợp lệ: {str(e).splitlines()[0][:240]}")
            finally:
                cur.close()
                oc.close()
            self._send_json(200, {
                "ok": True,
                "preview": preview_val,
                "expr_oracle": spec["ora"],
                "expr_sr": spec["sr"],
                "data_type": spec["data_type"],
            })

        def _post_variable_create(self, body: dict, ident: Identity) -> None:
            raw_name = str(body.get("name") or "").strip().upper()
            inner = raw_name[2:-2] if (raw_name.startswith("@@") and raw_name.endswith("@@")) else raw_name.strip("@")
            inner = re.sub(r"\s+", "_", inner)
            if not _VAR_NAME_RE.match(inner):
                raise HttpError(400, "Tên biến chỉ gồm chữ in hoa, số và dấu gạch dưới '_' (từ 2 đến 46 ký tự).")
            tok = f"@@{inner}@@"
            desc = str(body.get("desc") or "").strip()[:500]
            spec = _resolve_var_spec(body)
            cat = state.get_catalog()

            ora_eval_expr = _expand_known_vars(spec["ora"], cat)
            if spec["kind"] != "LAKE_LITERAL":
                _validate_var_expr_ast(ora_eval_expr, "oracle")
            sr_expr = spec["sr"]
            preview_val = ""
            oc = ora_connect(state.cfg)
            cur = oc.cursor()
            try:
                cur.execute(
                    "SELECT 1 FROM PARTB_STATIC_ALLCODES WHERE PURPOSE_CODE = 'DYNAMIC_SYSTEMVAR' AND UPPER(LOV_CODE) = :1 AND ROWNUM = 1",
                    [tok],
                )
                if cur.fetchone():
                    raise HttpError(409, f"Biến {tok} đã tồn tại trong hệ thống. Hãy chọn tên khác.")
                cur.execute(
                    "SELECT 1 FROM PARTB_STATIC_ALLCODES_PRO WHERE PURPOSE_CODE = 'DYNAMIC_SYSTEMVAR' AND UPPER(LOV_CODE) = :1 AND ROWNUM = 1",
                    [tok],
                )
                if cur.fetchone():
                    raise HttpError(409, f"Biến {tok} đã tồn tại trong hệ thống. Hãy chọn tên khác.")

                try:
                    cur.execute(f"SELECT ({ora_eval_expr}) FROM DUAL")
                    r0 = cur.fetchone()
                    preview_val = "" if (r0 is None or r0[0] is None) else str(r0[0])
                except Exception as e:
                    raise HttpError(400, f"Biểu thức không hợp lệ: {str(e).splitlines()[0][:240]}")

                if str(body.get("mode") or "").lower() == "expr" and not str(body.get("expr_sr") or "").strip():
                    try:
                        tr = sqlglot.transpile(f"SELECT {spec['ora']}", read="oracle", write="mysql")[0]
                        if tr.upper().startswith("SELECT "):
                            cand_sr = tr[7:].strip()
                            if len(cand_sr) <= 195:
                                sr_expr = cand_sr
                    except Exception:
                        pass

                if spec["kind"] != "LAKE_LITERAL":
                    sr_eval_expr = _expand_known_vars(sr_expr, cat)
                    _validate_var_expr_ast(sr_eval_expr, "mysql")
                    try:
                        sc = sr_connect_ro(state.cfg)
                        scur = sc.cursor()
                        try:
                            scur.execute(f"SELECT ({sr_eval_expr})")
                            scur.fetchone()
                        finally:
                            scur.close()
                            sc.close()
                    except Exception as e:
                        if not str(body.get("expr_sr") or "").strip():
                            sr_expr = preview_val if spec["data_type"] == "NUMBER" and re.fullmatch(r"-?\d+(\.\d+)?", preview_val) else ("'" + preview_val.replace("'", "''") + "'")
                        else:
                            raise HttpError(400, f"Biểu thức chạy dữ liệu chưa hợp lệ: {str(e).splitlines()[0][:240]}")

                cur.execute("SELECT NVL(MAX(MYID), 0) + 1 FROM PARTB_STATIC_ALLCODES")
                ora_id = cur.fetchone()[0]
                cur.execute(
                    """
                    INSERT INTO PARTB_STATIC_ALLCODES
                        (PURPOSE_CODE, LOV_CODE, LOV_DESC, LOV_VALUE, DATA_TYPE, MYID, MYTIME, CREATED_USER, CREATED_TIME)
                    VALUES
                        ('DYNAMIC_SYSTEMVAR', :1, :2, :3, :4, :5, SYSTIMESTAMP, :6, SYSTIMESTAMP)
                    """,
                    [tok, desc or None, spec["ora"], spec["data_type"], ora_id, ident.user],
                )

                cur.execute("SELECT NVL(MAX(MYID), 0) + 1 FROM PARTB_STATIC_ALLCODES_PRO")
                pro_id = cur.fetchone()[0]
                cur.execute(
                    """
                    INSERT INTO PARTB_STATIC_ALLCODES_PRO
                        (PURPOSE_CODE, LOV_CODE, LOV_VALUE, DATA_TYPE, STATUS, LOV_DESC, MYID, MYTIME, CREATED_USER, CREATED_TIME)
                    VALUES
                        ('DYNAMIC_SYSTEMVAR', :1, :2, :3, 1, :4, :5, SYSTIMESTAMP, :6, SYSTIMESTAMP)
                    """,
                    [tok, sr_expr[:200], spec["data_type"], desc or None, pro_id, ident.user],
                )
                oc.commit()
            except Exception:
                oc.rollback()
                raise
            finally:
                cur.close()
                oc.close()

            cat.dynamic_vars[tok] = {
                "value": spec["ora"],
                "kind": spec["kind"],
                "problem": None,
            }
            state.audit(ident, "variable.create", token=tok, data_type=spec["data_type"], value=spec["ora"][:200])
            self._send_json(200, {
                "ok": True,
                "variable": {
                    "token": tok,
                    "name": inner,
                    "value": spec["ora"],
                    "preview": preview_val,
                    "kind": spec["kind"],
                    "data_type": spec["data_type"],
                    "desc": desc,
                    "problem": None,
                },
            })

        def _post_save(self, body: dict, ident: Identity) -> None:
            vc = str(body.get("view_code") or "").strip().upper()
            if not _VIEW_RE.match(vc):
                raise HttpError(400, "Tên View chỉ được chứa chữ cái, số và dấu gạch dưới (bắt đầu bằng chữ cái).")
            materialization = str(body.get("materialization") or "TABLE").upper()
            exec_mode = str(body.get("exec_mode") or "AUTO").upper()
            if materialization not in MATERIALIZATIONS:
                raise HttpError(400, f"Kiểu nạp '{materialization[:30]}' không hợp lệ")
            if exec_mode not in EXEC_MODES:
                raise HttpError(400, f"Chế độ chạy '{exec_mode[:30]}' không hợp lệ")
            inc_keys = str(body.get("incremental_keys") or "").strip() if materialization == "INCREMENTAL" else ""
            if materialization == "INCREMENTAL" and not valid_key_list(inc_keys):
                raise HttpError(400, "Khóa nạp bù phải là danh sách tên cột (chữ, số, '_') cách nhau bởi dấu phẩy.")
            cron_expr = str(body.get("cron_expr") or "").strip()
            schedule_enabled = bool(body.get("schedule_enabled", False))
            tdb = self._target_db(body, ident)
            if tdb is not None:
                raise HttpError(400, "Lưu model chỉ ghi vào database production; dùng sandbox cho Kiểm tra / Chạy thử.")

            oc = ora_connect(state.cfg)
            try:
                graph = state.get_graph()
                block = model_write_block_reason(oc, vc, ident, graph)
                if block:
                    raise HttpError(403, block, required="model.save_any")
                if not ident.can("job.schedule"):
                    # DA: keep the schedule a DE / ADMIN set (DA cannot save a scheduled model anyway)
                    cron_expr, schedule_enabled = "", False
                elif schedule_enabled or cron_expr:
                    err = validate_cron(cron_expr)
                    if err:
                        raise HttpError(400, err)
                sc = sr_connect_ro(state.cfg)  # only the G2 LIMIT 0 check runs on StarRocks
                try:
                    res = save_sql_model(
                        view_code=vc,
                        purpose_code=str(body.get("purpose_code") or ""),
                        sql_oracle=str(body.get("sql") or ""),
                        description=str(body.get("description") or ""),
                        view_name_vi=str(body.get("view_name_vi") or ""),
                        materialization=materialization,
                        exec_mode=exec_mode,
                        incremental_keys=inc_keys,
                        cron_expr=cron_expr,
                        schedule_enabled=schedule_enabled,
                        pipeline_group=str(body.get("pipeline_group") or "CUSTOM"),
                        publish_target=str(body.get("publish_target") or ""),
                        hist_target=str(body.get("hist_target") or ""),
                        user=ident.user,
                        cfg=state.cfg,
                        cat=state.get_catalog(),
                        ora_conn=oc,
                        sr_conn=sc,
                        graph=graph,
                        target_db=None,
                    )
                finally:
                    sc.close()
            finally:
                oc.close()
            if res.get("ok"):
                state.audit(ident, "model.save", view_code=vc, artifact_ver=res.get("artifact_ver"),
                            table_name=res.get("table_name"), schedule_enabled=schedule_enabled)
            self._send_json(200 if res.get("ok") else 422, res)

        def _post_run_view(self, body: dict, ident: Identity) -> None:
            vc = str(body.get("view_code") or "").strip().upper()
            if not _VIEW_RE.match(vc):
                raise HttpError(400, "Thiếu hoặc sai view_code")
            if body.get("sql") or body.get("table_name") or body.get("provinces"):
                # Caller SQL / target table / partial province list could overwrite any table with anything
                self._need(ident, "service.override", "tự truyền SQL, bảng đích hoặc danh sách tỉnh khi chạy job")
            tdb = self._target_db(body, ident)
            overrides = body.get("overrides") or None
            if overrides is not None and not isinstance(overrides, dict):
                raise HttpError(400, "overrides phải là object {biến: giá trị}")
            if overrides and tdb is None and ident.tier not in ("ADMIN", "SERVICE"):
                raise HttpError(403, "Ghi đè biến @@VAR@@ khi nạp bảng production chỉ dành cho ADMIN. "
                                     "Hãy chọn database sandbox hoặc bỏ tham số thử nghiệm.", required="ADMIN")
            run_col = body.get("run_col")
            if run_col is not None:
                run_col = str(run_col).strip() or None
                if run_col and not valid_key_list(run_col):
                    raise HttpError(400, "run_col phải là danh sách tên cột (chữ, số, '_') cách nhau bởi dấu phẩy.")
            exec_mode = str(body.get("exec_mode") or "AUTO").upper()
            if exec_mode not in EXEC_MODES:
                raise HttpError(400, f"exec_mode '{exec_mode[:30]}' không hợp lệ")
            rid = body.get("running_id")
            if rid is not None and not _SAFE_ID_RE.match(str(rid)):
                raise HttpError(400, "running_id chỉ gồm chữ, số, '_' và '-'")
            kwargs = dict(
                view_code=vc,
                table_name=body.get("table_name"),
                sql=body.get("sql"),
                level=_clamp_int(body.get("level"), 1, 1, 10000),
                run_col=run_col,
                env=str(body.get("env") or "PROD"),
                running_id=rid,
                target_db=tdb,
                exec_mode=exec_mode,
                overrides=overrides,
                pv_workers=_clamp_int(body.get("pv_workers"), 4, 1, 8),
                provinces=body.get("provinces"),
                cat=state.get_catalog(),
            )
            is_async = bool(body.get("async", True)) or not ident.can("service.override")
            target = tdb or state.cfg.sr_db
            if not is_async:
                res = run_view_pv(state.cfg, **kwargs)
                state.audit(ident, "jobs.run_view", view_code=vc, target_db=target, status=res.status, sync=True)
                self._send_json(200, {"ok": res.status == "SUCCESS", "result": res.__dict__})
                return

            jid = state.try_create_job(
                "RUN_VIEW_PV",
                {"view_code": vc, "target_db": target, "requested_by": ident.user},
                conflict=lambda j: j.get("view_code") == vc and j.get("target_db") == target,
            )
            if jid is None:
                raise HttpError(409, f"View {vc} đang có job chạy trên {target}. Hãy đợi job đó xong.")
            state.audit(ident, "jobs.run_view", view_code=vc, target_db=target, job_id=jid,
                        exec_mode=exec_mode, run_col=run_col, overrides=overrides)

            def _bg():
                try:
                    res = run_view_pv(
                        state.cfg,
                        progress_cb=lambda ev: state.update_job_progress(jid, ev),
                        **kwargs,
                    )
                    state.finish_job(jid, res.status, result=res.__dict__, error=res.error or None)
                except Exception as e:
                    LOG.exception("run-view-pv %s failed", vc)
                    state.finish_job(jid, "FAIL", error=str(e))
            threading.Thread(target=_bg, daemon=True).start()
            self._send_json(202, {"ok": True, "job_id": jid, "status": "RUNNING"})

        def _post_daily_dag(self, body: dict, ident: Identity) -> None:
            view_codes = _str_list(body.get("view_codes"))
            purpose_codes = _str_list(body.get("purpose_codes"))
            if not view_codes and not purpose_codes:
                self._need(ident, "job.run_all", "chạy DAG toàn bộ kho (không lọc view/purpose)")
            scope = str(body.get("upstream_scope") or "all").lower()
            if scope not in ("all", "studio", "none"):
                raise HttpError(400, "upstream_scope phải là all | studio | none")
            rid = body.get("running_id")
            if rid is not None and not _SAFE_ID_RE.match(str(rid)):
                raise HttpError(400, "running_id chỉ gồm chữ, số, '_' và '-'")
            tdb = self._target_db(body, ident)
            target = tdb or state.cfg.sr_db
            jid = state.try_create_job(
                "DAILY_DAG",
                {"view_codes": view_codes, "purpose_codes": purpose_codes, "target_db": target,
                 "upstream_scope": scope, "requested_by": ident.user},
                conflict=lambda j: j.get("kind") == "DAILY_DAG",
            )
            if jid is None:
                raise HttpError(409, "Đang có một Daily DAG chạy. Mỗi lúc chỉ chạy 1 DAG; hãy đợi DAG đó xong.")
            state.audit(ident, "jobs.daily_dag", job_id=jid, view_codes=view_codes, purpose_codes=purpose_codes,
                        target_db=target, upstream_scope=scope)
            workers = _clamp_int(body.get("workers"), 4, 1, 8)
            freeze = bool(body.get("freeze_vars", True))

            def _bg_dag():
                try:
                    res = run_daily_dag(
                        state.cfg,
                        view_codes=view_codes or None,
                        purpose_codes=purpose_codes or None,
                        target_db=tdb,
                        workers=workers,
                        running_id=rid,
                        freeze_vars=freeze,
                        upstream_scope=scope,
                        progress_cb=lambda ev: state.update_job_progress(jid, ev),
                    )
                    state.finish_job(jid, "SUCCESS" if not _dag_failed(res) else "PARTIAL", result=res)
                except Exception as e:
                    LOG.exception("daily DAG failed")
                    state.finish_job(jid, "FAIL", error=str(e))
            threading.Thread(target=_bg_dag, daemon=True).start()
            self._send_json(202, {"ok": True, "job_id": jid, "status": "RUNNING"})

        def _post_schedule(self, body: dict, ident: Identity) -> None:
            vc = str(body.get("view_code") or "").strip().upper()
            if not _VIEW_RE.match(vc):
                raise HttpError(400, "Thiếu hoặc sai view_code")
            cron_expr = str(body.get("cron_expr") or "").strip()
            enabled = bool(body.get("schedule_enabled"))
            if enabled or cron_expr:
                err = validate_cron(cron_expr)
                if err:
                    raise HttpError(400, err)
            exec_mode = str(body.get("exec_mode") or "AUTO").upper()
            if exec_mode not in EXEC_MODES:
                raise HttpError(400, f"exec_mode '{exec_mode[:30]}' không hợp lệ")
            inc_keys = str(body.get("incremental_keys") or "").strip()
            if inc_keys and not valid_key_list(inc_keys):
                raise HttpError(400, "Khóa nạp bù phải là danh sách tên cột (chữ, số, '_') cách nhau bởi dấu phẩy.")
            oc = ora_connect(state.cfg)
            cur = oc.cursor()
            try:
                cur.execute(
                    """
                    UPDATE DG_SQL_MODEL
                       SET CRON_EXPR = :1, SCHEDULE_ENABLED = :2, EXEC_MODE = :3,
                           INCREMENTAL_KEYS = CASE WHEN MATERIALIZATION = 'INCREMENTAL' THEN :4 ELSE NULL END,
                           UPDATED_USER = :5, UPDATED_AT = SYSTIMESTAMP
                     WHERE UPPER(VIEW_CODE) = :6 AND IS_ACTIVE = 'Y'
                    """,
                    [cron_expr[:100], "Y" if enabled else "N", exec_mode, inc_keys[:500], ident.user, vc],
                )
                updated = cur.rowcount
                oc.commit()
            finally:
                cur.close()
                oc.close()
            if not updated:
                raise HttpError(404, f"{vc} chưa là model Biến đổi dữ liệu (DG_SQL_MODEL). Hãy Lưu model trước khi lập lịch.")
            state.audit(ident, "jobs.schedule", view_code=vc, cron_expr=cron_expr, enabled=enabled, exec_mode=exec_mode)
            g = state.get_graph()
            if vc in g.model_info:
                g.model_info[vc].update({"cron_expr": cron_expr, "schedule_enabled": enabled, "exec_mode": exec_mode})
            self._send_json(200, {"ok": True, "updated": updated})

    return StudioHandler


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    host = os.environ.get("ORA2SR_STUDIO_HOST", "127.0.0.1")
    port = int(os.environ.get("ORA2SR_STUDIO_PORT", "8095"))
    if host not in ("127.0.0.1", "localhost", "::1"):
        LOG.warning("Studio server bound to %s: only Node / Java on this host should reach it", host)
    cfg = Config()
    state = StudioState(cfg)
    print(f"Pre-loading Ora2SrCompiler Studio catalog & unified DAG graph on http://{host}:{port} ...")
    cat = state.get_catalog()
    g = state.get_graph()
    print(f"Studio ready: sr_tables={len(cat.sr_tables)}, models={len(g.model_info)}, vars={len(cat.dynamic_vars)}, "
          f"sandbox_dbs={state.sandbox_dbs}, audit={state.audit_path}")
    _start_cron_thread(state)
    dg.start(state, _cron_matches_minute)
    threading.Thread(
        target=dg.lineage.warm_top, args=(state, 30), name="studio-warm-lineage", daemon=True
    ).start()
    srv = ThreadingHTTPServer((host, port), make_handler(state))
    srv.daemon_threads = True
    srv.serve_forever()


if __name__ == "__main__":
    main()
