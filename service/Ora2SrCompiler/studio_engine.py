"""
studio_engine.py - Unified SQL Studio Engine for DataGov -> StarRocks 4.1.8.

Distills best practices from DataPlatform (sql_parser, column_lineage, dag_builder, service)
without over-engineering:
  - Dialect: Oracle -> StarRocks 4.1.8 (powered by Ora2SrCompiler v2.1)
  - Zero Oracle CREATE VIEW DDL required: validates directly via StarRocks LIMIT 0 (~30ms)
    and syncs OUTPUT_SCHEMA -> SR_ARTIFACT + ALLTB_DEF_ALLTABLES001 + TBL_GETALL_TREE (<50ms)
  - Live AST analysis: refs with (start_pos, end_pos), CTE filtering, multi-level DAG tree,
    dynamic @@VAR@@ lookup, anti-patterns, duplicate-logic Jaccard >= 85% check
  - Column-level lineage via sqlglot.lineage + live StarRocks information_schema.columns
  - Seamless CalcMap (PARATB_ENGINE_CALCMAP001) read/write/Excel-import/CTE + 1-way switch-to-SQL.
"""
from __future__ import annotations

import collections
import datetime as dt
import hashlib
import json
import re
import time
from typing import Any, Dict, List, Optional, Set, Tuple

import sqlglot
from sqlglot import exp
from sqlglot.lineage import lineage as sg_lineage
from sqlglot.optimizer import qualify as sg_qualify
from sqlglot.optimizer.scope import build_scope as sg_build_scope

from .cli import Config, load_catalog, ora_connect, sr_connect
from .compiler import CompiledArtifact, compile_view_sql, strip_sql_comments
from .daily_runner import _apply_session_settings, _substitute_overrides, has_province_placeholder
from .executor import session_init_sql
from .verifier import (
    mysql_type_code_to_family,
    save_artifact_and_verification,
    verify_gate_g2_starrocks,
)

_VAR_RE = re.compile(r"@@([A-Za-z0-9_]+)@@")
_SR_LINE_COL_RE = re.compile(r"from line\s+(\d+),\s*column\s+(\d+)", re.I)
_SG_LINE_COL_RE = re.compile(r"Line\s+(\d+),\s*Col:\s*(\d+)", re.I)

# Clean single-layer naming convention for new SQL Studio models (1 model name == 1 StarRocks table name):
#   DM_*  : Data Mart / bảng dữ liệu tổng hợp, tái sử dụng
#   RPT_* : Report / bảng báo cáo, KPI đầu ra
STUDIO_MODEL_PREFIXES = ("DM_", "RPT_")
STUDIO_MODEL_NAME_RE = re.compile(r"^(DM|RPT)_[A-Z0-9_]{2,61}$")

MATERIALIZATIONS = ("TABLE", "INCREMENTAL", "VIEW")
EXEC_MODES = ("AUTO", "SINGLE_SHOT", "PARTITION_LOOP")

# StarRocks table functions that read external storage / BE local files (FILES('path'='file:///...')).
# Studio runs with the service account, so a model must never reach outside the lake tables.
_BLOCKED_FUNCS = {"FILES", "S3", "HDFS", "URL", "FILE", "LOCAL", "BROKER_LOAD", "TABLE_FUNCTION"}
_BLOCKED_FUNC_RE = re.compile(r"\b(FILES|S3|HDFS|URL|FILE|LOCAL|BROKER_LOAD|TABLE_FUNCTION)\s*\(", re.I)
_OVERRIDE_KEY_RE = re.compile(r"^(?:@@)?[A-Za-z0-9_]{2,48}(?:@@)?$")
_OVERRIDE_BAD_RE = re.compile(
    r"(;|--|/\*|\*/|\b(?:SELECT|UNION|INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|TRUNCATE|MERGE|GRANT|REVOKE|CALL|EXEC|EXECUTE|INTO|FILES|HDFS|S3)\b)",
    re.I,
)


def validate_overrides(overrides: Optional[Dict[str, Any]]) -> Optional[str]:
    """Validate runtime @@VAR@@ override map against SQL injection."""
    if not overrides:
        return None
    if not isinstance(overrides, dict):
        return "Tham số overrides phải là object {biến: giá trị}."
    if len(overrides) > 50:
        return "Tối đa 50 biến ghi đè trong một lần chạy."
    for k, v in overrides.items():
        ks = str(k or "").strip()
        if not _OVERRIDE_KEY_RE.match(ks):
            return f"Tên biến ghi đè không hợp lệ: '{ks[:40]}'."
        vs = "" if v is None else str(v).strip()
        if len(vs) > 120:
            return f"Giá trị biến ghi đè '{ks}' quá dài (tối đa 120 ký tự)."
        if _OVERRIDE_BAD_RE.search(vs):
            return f"Giá trị biến ghi đè '{ks}' chứa cú pháp không được phép."
    return None


def statement_guard(sql: str) -> Optional[str]:
    """None when sql is one read-only query; otherwise why Studio refuses it (compile / preview / save / run)."""
    if not sql or not sql.strip():
        return "SQL trống."
    no_comments = strip_sql_comments(sql)
    no_strings = re.sub(r"'(?:''|[^'])*'", "''", no_comments)
    if _BLOCKED_FUNC_RE.search(no_strings):
        return "Không được dùng hàm đọc file/hệ thống ngoài trong SQL biến đổi dữ liệu."
    body_trimmed = no_strings.strip().rstrip(";").strip()
    if ";" in body_trimmed:
        return "Chỉ được 1 câu truy vấn (phát hiện nhiều câu lệnh ngăn cách bởi ';')."
    masked = _mask_vars_for_parse(sql)
    try:
        stmts = [s for s in sqlglot.parse(masked, read="oracle") if s is not None]
    except Exception:
        stmts = None  # the compiler has its own fallbacks; it reports parse errors itself
    if stmts is not None:
        if len(stmts) != 1:
            return f"Chỉ được 1 câu truy vấn (phát hiện {len(stmts)} câu lệnh, ngăn cách bởi ';')."
        if not isinstance(stmts[0], exp.Query):
            return f"Chỉ hỗ trợ câu SELECT / WITH ... SELECT (đang là {type(stmts[0]).__name__.upper()})."
        for f in stmts[0].find_all(exp.Func):
            fname = (f.name if isinstance(f, exp.Anonymous) else (f.sql_name() or "")).upper()
            if fname in _BLOCKED_FUNCS:
                return f"Không được dùng hàm đọc file/hệ thống ngoài {fname}(...) trong SQL biến đổi dữ liệu."
    else:
        head = body_trimmed[:12].upper()
        if not (head.startswith("SELECT") or head.startswith("WITH") or head.startswith("(")):
            return "Chỉ hỗ trợ câu SELECT / WITH ... SELECT."
        if re.search(r"\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|TRUNCATE|MERGE|GRANT|REVOKE|CALL|EXEC|EXECUTE)\b", body_trimmed, re.I):
            return "Chỉ hỗ trợ câu truy vấn đọc (SELECT / WITH ... SELECT)."
    return None


_MYSQL_TYPE_NAMES = {
    0: "DECIMAL", 1: "TINYINT", 2: "SMALLINT", 3: "INT", 4: "FLOAT",
    5: "DOUBLE", 6: "NULL", 7: "TIMESTAMP", 8: "BIGINT", 9: "INT24",
    10: "DATE", 11: "TIME", 12: "DATETIME", 13: "YEAR", 14: "DATE",
    15: "VARCHAR", 16: "BIT", 246: "DECIMAL", 252: "TEXT", 253: "VARCHAR", 254: "CHAR",
}


def _lob(v) -> str:
    if v is None:
        return ""
    return v.read() if hasattr(v, "read") else str(v)


def _mask_vars_for_parse(sql: str) -> str:
    """Replace @@VAR@@ with valid Oracle identifier/numeric placeholders so sqlglot parses cleanly."""
    # Inside comments (-- / /* */) and single quotes: keep verbatim.
    # Outside quotes/comments: replace @@VAR@@ with numeric literal 20261119 so expressions parse.
    out = []
    in_sq = False
    i = 0
    n = len(sql)
    while i < n:
        ch = sql[i]
        if not in_sq and ch == "-" and i + 1 < n and sql[i + 1] == "-":
            j = sql.find("\n", i + 2)
            end = n if j == -1 else j + 1
            out.append(sql[i:end])
            i = end
            continue
        if not in_sq and ch == "/" and i + 1 < n and sql[i + 1] == "*":
            j = sql.find("*/", i + 2)
            end = n if j == -1 else j + 2
            out.append(sql[i:end])
            i = end
            continue
        if ch == "'":
            if in_sq and i + 1 < n and sql[i + 1] == "'":
                out.append("''")
                i += 2
                continue
            in_sq = not in_sq
            out.append(ch)
            i += 1
            continue
        if not in_sq and sql[i:i + 2] == "@@":
            end = sql.find("@@", i + 2)
            if end != -1:
                out.append("20261119")
                i = end + 2
                continue
        out.append(ch)
        i += 1
    return "".join(out)


def _extract_error_location(msg: str) -> Tuple[Optional[int], Optional[int]]:
    if not msg:
        return None, None
    m = _SR_LINE_COL_RE.search(msg)
    if m:
        # verify_gate_g2_starrocks wraps SQL in `SELECT * FROM (\n<sql>\n) AS _g2_chk LIMIT 0` -> offset -1 line
        return max(1, int(m.group(1)) - 1), int(m.group(2))
    m2 = _SG_LINE_COL_RE.search(msg)
    if m2:
        return int(m2.group(1)), int(m2.group(2))
    return None, None


# ==============================================================================
# Unified Dependency Graph (100% DG_SQL_MODEL ∪ SR_ARTIFACT, zero legacy CalcMap)
# ==============================================================================
class UnifiedGraph:
    """In-memory graph of ALL active DataGov v5 SQL Studio models (DM_* / RPT_*) for instant tree/DAG/lineage."""

    def __init__(self):
        self.parents_of: Dict[str, Set[str]] = collections.defaultdict(set)   # model -> upstream tables/models
        self.children_of: Dict[str, Set[str]] = collections.defaultdict(set)  # table/model -> downstream models
        self.model_info: Dict[str, dict] = {}                                 # UPPER(view_code) -> metadata
        self.loaded_at: float = 0.0

    def load(self, ora_conn) -> "UnifiedGraph":
        cur = ora_conn.cursor()
        # 1. Active SQL Studio models (DG_SQL_MODEL — single source of truth!)
        cur.execute("""
            SELECT UPPER(VIEW_CODE), UPPER(PURPOSE_CODE), SOURCE_MODE, MATERIALIZATION,
                   EXEC_MODE, INCREMENTAL_KEYS, CRON_EXPR, SCHEDULE_ENABLED,
                   LAST_RUN_STATUS, LAST_RUN_ROWS, LAST_RUN_SEC, DESCRIPTION,
                   NVL(UPDATED_USER, CREATED_USER), NVL(UPDATED_AT, CREATED_AT),
                   SUBJECT_CODE, NVL(PIPELINE_GROUP, 'CUSTOM'), NVL(RUN_LEVEL, 1),
                   PUBLISH_TARGET, HIST_TARGET, LEGACY_VIEW_CODE, SERVICE_TYPE
              FROM DG_SQL_MODEL
             WHERE IS_ACTIVE = 'Y'
        """)
        for (vc, purp, smode, mat, emode, ikeys, cron, schen, lstat, lrows, lsec, desc,
             u_by, u_at, subj, pgrp, rlvl, pub_tgt, hist_tgt, leg_vc, svc_t) in cur.fetchall():
            self.model_info[vc] = {
                "view_code": vc,
                "purpose_code": purp,
                "source_mode": smode or "SQL_EDITOR",
                "materialization": mat or "TABLE",
                "exec_mode": emode or "AUTO",
                "incremental_keys": ikeys or "",
                "cron_expr": cron or "",
                "schedule_enabled": schen == "Y",
                "last_run_status": lstat,
                "last_run_rows": int(lrows) if lrows is not None else None,
                "last_run_sec": float(lsec) if lsec is not None else None,
                "description": desc or "",
                "subject_code": subj or "",
                "pipeline_group": (pgrp or "CUSTOM").upper(),
                "run_level": int(rlvl or 1),
                "publish_target": pub_tgt or "",
                "hist_target": hist_tgt or "",
                "legacy_view_code": leg_vc or "",
                "service_type": svc_t or "",
                "status": None,
                "tbengen": None,
                "target_table": vc,
                "is_legacy_tbengen": False,
                "updated_user": str(u_by).strip() if u_by else None,
                "updated_at": u_at.isoformat() if hasattr(u_at, "isoformat") else (str(u_at) if u_at else None),
            }

        # 2. SR_ARTIFACT status + DEPS ONLY for active DG_SQL_MODEL entries
        cur.execute("""
            SELECT UPPER(VIEW_CODE), STATUS, CUTOVER_FLAG, DEPS, CREATED_AT
              FROM SR_ARTIFACT
             WHERE IS_ACTIVE = 'Y'
        """)
        for vc, st, cf, deps_lob, art_at in cur.fetchall():
            if vc not in self.model_info:
                continue
            self.model_info[vc]["status"] = st
            self.model_info[vc]["cutover"] = (cf == "Y")
            if not self.model_info[vc].get("updated_at") and art_at:
                self.model_info[vc]["updated_at"] = art_at.isoformat() if hasattr(art_at, "isoformat") else str(art_at)
            d_txt = _lob(deps_lob)
            if d_txt:
                try:
                    for d in json.loads(d_txt):
                        du = str(d).strip().upper()
                        if du and du != vc and du != "DUAL":
                            self.parents_of[vc].add(du)
                            self.children_of[du].add(vc)
                except Exception:
                    pass

        cur.close()
        self.loaded_at = time.time()
        return self

    def build_outline_tree(self, root_refs: List[str], max_depth: int = 6) -> List[dict]:
        """Build multi-level upstream tree for ModelOutline (left sidebar of SQL Studio)."""
        def _subtree(node_name: str, depth_left: int, seen: Set[str]) -> List[dict]:
            if depth_left <= 0:
                return []
            out = []
            for p in sorted(self.parents_of.get(node_name, set())):
                if p in seen:
                    continue
                info = self.model_info.get(p)
                out.append({
                    "name": p,
                    "is_model": info is not None,
                    "source_mode": info["source_mode"] if info else "RAW",
                    "status": info.get("status") if info else "TABLE",
                    "tbengen": info.get("tbengen") if info else None,
                    "children": _subtree(p, depth_left - 1, seen | {p}) if info else [],
                })
            return out

        tree = []
        seen_roots = set()
        for r in root_refs:
            ru = r.upper()
            if ru in seen_roots:
                continue
            seen_roots.add(ru)
            info = self.model_info.get(ru)
            tree.append({
                "name": ru,
                "is_model": info is not None,
                "source_mode": info["source_mode"] if info else "RAW",
                "status": info.get("status") if info else "TABLE",
                "tbengen": info.get("tbengen") if info else None,
                "children": _subtree(ru, max_depth - 1, {ru}) if info else [],
            })
        return tree

    def build_focused_dag(self, focus_view: str, extra_parents: Optional[List[str]] = None, depth: int = 4) -> dict:
        """Build focused upstream + downstream DAG around focus_view for visual DAG Tree view."""
        fv = focus_view.upper()
        depth = max(1, min(8, depth))
        nodes_set: Set[str] = {fv}
        edges_set: Set[Tuple[str, str]] = set()

        # Seed immediate parents from current unsaved SQL if provided
        local_parents = set(p.upper() for p in (extra_parents or []) if p and p.upper() != fv)
        if not local_parents:
            local_parents = set(self.parents_of.get(fv, set()))

        # Upstream BFS
        frontier = {fv}
        for step in range(depth):
            nxt = set()
            for u in frontier:
                ps = local_parents if (step == 0 and u == fv) else self.parents_of.get(u, set())
                for p in ps:
                    edges_set.add((p, u))
                    if p not in nodes_set:
                        nodes_set.add(p)
                        nxt.add(p)
            frontier = nxt
            if not frontier:
                break

        # Downstream BFS
        frontier = {fv}
        for _ in range(depth):
            nxt = set()
            for u in frontier:
                for ch in self.children_of.get(u, set()):
                    edges_set.add((u, ch))
                    if ch not in nodes_set:
                        nodes_set.add(ch)
                        nxt.add(ch)
            frontier = nxt
            if not frontier:
                break

        # Compute topological height inside the subgraph
        in_deg = {n: 0 for n in nodes_set}
        adj = collections.defaultdict(list)
        for s, t in edges_set:
            if s in nodes_set and t in nodes_set:
                adj[s].append(t)
                in_deg[t] += 1
        level_map: Dict[str, int] = {}
        q = collections.deque([(n, 0) for n in sorted(nodes_set) if in_deg[n] == 0])
        while q:
            u, lv = q.popleft()
            level_map[u] = max(level_map.get(u, 0), lv)
            for nxt_n in adj[u]:
                in_deg[nxt_n] -= 1
                if in_deg[nxt_n] == 0:
                    q.append((nxt_n, lv + 1))
        cycle_nodes = sorted(n for n in nodes_set if n not in level_map)
        for cn in cycle_nodes:
            level_map[cn] = max(level_map.values(), default=0) + 1

        nodes = []
        for n in sorted(nodes_set, key=lambda x: (level_map.get(x, 0), x)):
            info = self.model_info.get(n)
            nodes.append({
                "id": n,
                "label": n,
                "is_focus": n == fv,
                "is_model": info is not None or n == fv,
                "source_mode": (info["source_mode"] if info else ("SQL_EDITOR" if n == fv else "RAW")),
                "status": (info.get("status") if info else ("DRAFT" if n == fv else "RAW_TABLE")),
                "tbengen": info.get("tbengen") if info else None,
                "level": level_map.get(n, 0),
                "in_cycle": n in cycle_nodes,
            })

        return {
            "focus": fv,
            "nodes": nodes,
            "edges": [{"source": s, "target": t} for s, t in sorted(edges_set)],
            "cycle_nodes": cycle_nodes,
            "max_level": max(level_map.values(), default=0),
        }

    def find_duplicates(self, deps: List[str], exclude_view: Optional[str] = None, threshold: float = 0.85) -> List[dict]:
        """Jaccard >= 0.85 duplicate-logic suggestion (inspired by DataPlatform service.py)."""
        s_in = {d.upper() for d in deps if d and d.upper() != "DUAL"}
        if not s_in:
            return []
        ex = (exclude_view or "").upper()
        matches = []
        for vw, pset in self.parents_of.items():
            if vw == ex or not pset:
                continue
            inter = len(s_in & pset)
            if inter == 0:
                continue
            sim = inter / len(s_in | pset)
            if sim >= threshold:
                info = self.model_info.get(vw, {})
                matches.append({
                    "view_code": vw,
                    "similarity": round(sim * 100),
                    "source_mode": info.get("source_mode", "CALCMAP"),
                    "status": info.get("status"),
                    "shared_sources": sorted(s_in & pset),
                })
        matches.sort(key=lambda x: (-x["similarity"], x["view_code"]))
        return matches[:5]

    def compute_height(self, view_code: str, deps: List[str]) -> int:
        """Compute MYLEVEL = 1 + max(height of upstream models)."""
        memo: Dict[str, int] = {}

        def _h(v: str, seen: Set[str]) -> int:
            if v in memo:
                return memo[v]
            ps = self.parents_of.get(v, set())
            best = 0
            for p in ps:
                if p in self.model_info and p not in seen:
                    best = max(best, _h(p, seen | {p}))
            memo[v] = best + 1
            return best + 1

        vu = view_code.upper()
        best = 0
        for d in deps:
            du = d.upper()
            if du in self.model_info and du != vu:
                best = max(best, _h(du, {vu, du}))
        return best + 1


# ==============================================================================
# 1. Analyze SQL (Refs + Offsets + CTE filter + Tree + Vars + Anti-patterns)
# ==============================================================================
def analyze_sql(
    sql: str,
    *,
    view_code: Optional[str] = None,
    graph: UnifiedGraph,
    cat,
) -> dict:
    if not sql or not sql.strip():
        return {
            "refs": [], "tree": [], "dag": {"nodes": [], "edges": [], "cycle_nodes": []},
            "variables": [], "anti_patterns": [], "duplicates": [],
            "has_province_loop": False, "parse_error": None,
        }

    masked = _mask_vars_for_parse(sql)
    parse_error = None
    tree = None
    try:
        tree = sqlglot.parse_one(masked, read="oracle")
    except Exception as e:
        parse_error = str(e).splitlines()[0][:300]

    # Collect dynamic @@VAR@@ tokens outside SQL comments (-- / /* */)
    code_only = strip_sql_comments(sql)
    var_tokens = sorted(set(f"@@{m.group(1).upper()}@@" for m in _VAR_RE.finditer(code_only)))
    variables = []
    for tok in var_tokens:
        vinfo = cat.dynamic_vars.get(tok)
        variables.append({
            "token": tok,
            "name": tok[2:-2],
            "defined": vinfo is not None,
            "value": (vinfo.get("value") if isinstance(vinfo, dict) else vinfo) if vinfo else None,
            "kind": (vinfo.get("kind") if isinstance(vinfo, dict) else "LITERAL") if vinfo else "UNDEFINED",
            "problem": (vinfo.get("problem") if isinstance(vinfo, dict) else None) if vinfo else "Biến chưa khai báo trong PARTB_STATIC_ALLCODES_PRO",
        })

    refs: List[dict] = []
    anti_patterns: List[dict] = []
    seen_tables: List[str] = []

    if tree is not None:
        # Filter out CTE names (critical pattern from DataPlatform sql_parser.py!)
        cte_names: Set[str] = set()
        for cte in tree.find_all(exp.CTE):
            alias = cte.args.get("alias")
            if alias is not None and alias.this is not None:
                cte_names.add(alias.this.name.upper())

        seen_pos: Set[int] = set()
        for tbl in tree.find_all(exp.Table):
            if not tbl.this or not isinstance(tbl.this, exp.Identifier):
                continue
            tname = tbl.name.upper()
            db_name = tbl.db.upper() if tbl.db else None
            if not db_name and (tname in cte_names or tname == "DUAL"):
                continue

            info = graph.model_info.get(tname)
            tbengen = cat.view_to_tbengen.get(tname) or (info.get("tbengen") if info else None)
            exists_in_sr = (tname in cat.sr_tables) or (tbengen and tbengen.upper() in cat.sr_tables)

            # Find position in original SQL (ignoring matches inside comments; offsets preserved 1:1)
            search_str = f"{tbl.db}.{tbl.name}" if tbl.db else tbl.name
            start_pos, end_pos = -1, -1
            for m in re.finditer(r"(?<![A-Za-z0-9_])" + re.escape(search_str) + r"(?![A-Za-z0-9_])", code_only, re.I):
                if m.start() not in seen_pos:
                    seen_pos.add(m.start())
                    start_pos, end_pos = m.start(), m.end()
                    break

            refs.append({
                "table": tname,
                "schema": db_name,
                "fqn": search_str,
                "start_pos": start_pos,
                "end_pos": end_pos,
                "is_model": info is not None,
                "source_mode": info["source_mode"] if info else "RAW",
                "status": info.get("status") if info else ("OK" if exists_in_sr else "MISSING_SR"),
                "tbengen": tbengen,
                "exists_in_sr": bool(exists_in_sr),
            })
            if tname not in seen_tables:
                seen_tables.append(tname)

        # Anti-patterns (fast, helpful hints for Monaco yellow squiggles)
        if any(isinstance(s, exp.Star) for s in tree.find_all(exp.Star)):
            # Only flag SELECT * in outer projection (not COUNT(*))
            top_sel = tree if isinstance(tree, exp.Select) else tree.find(exp.Select)
            if top_sel and any(isinstance(e, exp.Star) for e in top_sel.expressions):
                anti_patterns.append({
                    "code": "SELECT_STAR",
                    "severity": "warning",
                    "message": "Tránh dùng SELECT * ở tầng ngoài cùng để hợp đồng cột (Schema Contract) ổn định khi bảng nguồn thêm cột.",
                })
        for sq in tree.find_all(exp.Subquery):
            if sq.parent and isinstance(sq.parent, (exp.From, exp.Join)) and not sq.alias:
                anti_patterns.append({
                    "code": "DERIVED_NO_ALIAS",
                    "severity": "info",
                    "message": "Subquery trong FROM/JOIN chưa có alias — Ora2SrCompiler sẽ tự bổ sung AS `_SQ1` cho StarRocks.",
                })
                break

    for v in variables:
        if not v["defined"] or v["problem"]:
            anti_patterns.append({
                "code": "DYNAMIC_VAR_WARN",
                "severity": "warning",
                "message": f"Biến {v['token']}: {v['problem']}",
            })

    missing_sr = [r["table"] for r in refs if not r["exists_in_sr"]]
    for mt in sorted(set(missing_sr)):
        anti_patterns.append({
            "code": "TABLE_NOT_IN_SR",
            "severity": "error",
            "message": f"Bảng/View '{mt}' chưa có trong StarRocks `vnptraw_daily`.",
        })

    outline_tree = graph.build_outline_tree(seen_tables, max_depth=6)
    dag = graph.build_focused_dag(view_code or "_DRAFT_MODEL", extra_parents=seen_tables, depth=4)
    duplicates = graph.find_duplicates(seen_tables, exclude_view=view_code)

    return {
        "refs": refs,
        "tree": outline_tree,
        "dag": dag,
        "variables": variables,
        "anti_patterns": anti_patterns,
        "duplicates": duplicates,
        "has_province_loop": has_province_placeholder(sql),
        "parse_error": parse_error,
    }


# ==============================================================================
# 2. Compile & Validate on StarRocks 4.1.8 (ZERO Oracle CREATE VIEW!)
# ==============================================================================
def compile_and_validate_studio(
    sql: str,
    *,
    view_code: str = "_STUDIO_CHECK",
    cfg: Config,
    cat,
    sr_conn,
    overrides: Optional[Dict[str, Any]] = None,
    target_db: Optional[str] = None,
) -> dict:
    t0 = time.time()
    db = target_db or cfg.sr_db
    if overrides is not None and not isinstance(overrides, dict):
        overrides = None
    ov_err = validate_overrides(overrides)
    if ov_err:
        return {
            "ok": False, "status": "REJECTED", "reason_code": "INVALID_OVERRIDE", "error": ov_err,
            "line": None, "column": None, "sr_sql": "", "rules_applied": [], "deps": [], "params": {},
            "output_schema": [], "is_province_loop": False, "elapsed_ms": round((time.time() - t0) * 1000, 1),
        }
    guard = statement_guard(sql)
    if guard:
        return {
            "ok": False, "status": "REJECTED", "reason_code": "STATEMENT_NOT_ALLOWED", "error": guard,
            "line": None, "column": None, "sr_sql": "", "rules_applied": [], "deps": [], "params": {},
            "output_schema": [], "is_province_loop": False, "elapsed_ms": round((time.time() - t0) * 1000, 1),
        }
    pre_sql, used_overrides = _substitute_overrides(sql, overrides)
    if used_overrides:
        guard2 = statement_guard(pre_sql)
        if guard2:
            return {
                "ok": False, "status": "REJECTED", "reason_code": "STATEMENT_NOT_ALLOWED", "error": guard2,
                "line": None, "column": None, "sr_sql": "", "rules_applied": [], "deps": [], "params": {},
                "output_schema": [], "is_province_loop": False, "elapsed_ms": round((time.time() - t0) * 1000, 1),
            }

    # If SQL has province placeholders, substitute TINH_ID=28 / 'HNI' temporarily so Gate G2 can validate schema!
    is_pv_loop = has_province_placeholder(pre_sql)
    if is_pv_loop:
        from .daily_runner import _normalize_pv_placeholders

        pre_sql = _normalize_pv_placeholders(pre_sql)
        pre_sql = pre_sql.replace("TRANSFORM_PV_ID", "28")
        pre_sql = re.sub(r"'TRANSFORM_PV_NAME'|TRANSFORM_PV_NAME", "'HNI'", pre_sql)

    art = compile_view_sql(view_code.upper(), pre_sql, cat)
    art.source_kind = "SQL_EDITOR"
    if art.sr_sql and _BLOCKED_FUNC_RE.search(art.sr_sql):
        return {
            "ok": False, "status": "REJECTED", "reason_code": "STATEMENT_NOT_ALLOWED",
            "error": "SQL sau biên dịch dùng hàm đọc file/hệ thống ngoài (FILES/HDFS) — không được phép.",
            "line": None, "column": None, "sr_sql": "", "rules_applied": art.rules_applied, "deps": art.deps,
            "params": {}, "output_schema": [], "is_province_loop": is_pv_loop,
            "elapsed_ms": round((time.time() - t0) * 1000, 1),
        }

    if art.status != "COMPILED" or not art.sr_sql:
        line, col = _extract_error_location(art.reason_detail or "")
        return {
            "ok": False,
            "status": art.status,
            "reason_code": art.reason_code,
            "error": art.reason_detail,
            "line": line,
            "column": col,
            "sr_sql": art.sr_sql or "",
            "rules_applied": art.rules_applied,
            "deps": art.deps,
            "params": {**art.params, **used_overrides},
            "output_schema": [],
            "is_province_loop": is_pv_loop,
            "elapsed_ms": round((time.time() - t0) * 1000, 1),
        }

    # Rewrite DB name if validating against sandbox
    if db.lower() != cfg.sr_db.lower():
        art.sr_sql = art.sr_sql.replace(f"`{cfg.sr_db}`.", f"`{db}`.")

    # Gate G2 directly on StarRocks 4.1.8 (LIMIT 0 -> ~30ms, ZERO Oracle DDL!)
    g2_res, g2_det = verify_gate_g2_starrocks(sr_conn, art, check_contract=False)
    if g2_res == "PASS":
        art.status = "VERIFIED"
        schema_out = []
        for c in g2_det.get("sr_columns", []):
            tc = c.get("type_code", 253)
            schema_out.append({
                "name": c["name"],
                "family": c["family"],
                "sr_type": _MYSQL_TYPE_NAMES.get(tc, f"TYPE_{tc}"),
                "type_code": tc,
            })
        art.output_schema = schema_out
        return {
            "ok": True,
            "status": "VERIFIED",
            "reason_code": None,
            "error": None,
            "line": None,
            "column": None,
            "sr_sql": art.sr_sql,
            "rules_applied": art.rules_applied,
            "deps": art.deps,
            "params": {**art.params, **used_overrides},
            "output_schema": schema_out,
            "is_province_loop": is_pv_loop,
            "elapsed_ms": round((time.time() - t0) * 1000, 1),
            "_artifact": art,
            "_g2_det": g2_det,
        }

    err_msg = g2_det.get("error", "StarRocks validation failed")
    line, col = _extract_error_location(err_msg)
    return {
        "ok": False,
        "status": "FAILED" if g2_res == "FAIL" else "COMPILED",
        "reason_code": f"MISSING_TABLE:{g2_det.get('missing_table', '')}" if g2_res == "INCONCLUSIVE" else "G2_COMPILE_FAIL",
        "error": err_msg,
        "line": line,
        "column": col,
        "sr_sql": art.sr_sql,
        "rules_applied": art.rules_applied,
        "deps": art.deps,
        "params": {**art.params, **used_overrides},
        "output_schema": [],
        "is_province_loop": is_pv_loop,
        "elapsed_ms": round((time.time() - t0) * 1000, 1),
    }


# ==============================================================================
# 3. Column-Level Lineage (sqlglot.lineage + Real StarRocks Schema)
# ==============================================================================
def _fetch_schema_for_tables(
    tables: Set[str],
    sr_conn=None,
    cat=None,
    sr_conn_fn=None,
) -> Dict[str, Dict[str, str]]:
    """Build {TABLE_NAME: {COL_NAME: TYPE}} from in-memory catalog FIRST (0 ms, 0 DB I/O),
    falling back to StarRocks information_schema ONLY for tables missing from cat.sr_columns."""
    schema: Dict[str, Dict[str, str]] = {}
    if not tables:
        return schema

    view_map = getattr(cat, "view_to_tbengen", None) or {}
    sr_cols_mem = getattr(cat, "sr_columns", None) or {}
    ora_cols_mem = getattr(cat, "ora_columns", None) or {}

    logical_to_phys: Dict[str, str] = {}
    missing_phys: List[str] = []
    seen_missing: Set[str] = set()
    for t in tables:
        tu = t.upper()
        phys = (view_map.get(tu) or tu).upper()
        logical_to_phys[tu] = phys
        cached_cols = sr_cols_mem.get(phys) or sr_cols_mem.get(tu)
        if cached_cols:
            if isinstance(cached_cols, dict):
                schema[tu] = {str(c).upper(): str(dt_v or "VARCHAR").upper() for c, dt_v in cached_cols.items()}
            else:
                schema[tu] = {str(c).upper(): "VARCHAR" for c in cached_cols}
        elif phys not in seen_missing:
            seen_missing.add(phys)
            missing_phys.append(phys)

    # Query StarRocks information_schema ONLY for tables absent from in-memory catalog
    sr_cols_by_phys: Dict[str, Dict[str, str]] = collections.defaultdict(dict)
    if missing_phys and (sr_conn is not None or sr_conn_fn is not None):
        owned_conn = None
        conn = sr_conn
        try:
            if conn is None and sr_conn_fn is not None:
                owned_conn = sr_conn_fn()
                conn = owned_conn
            if conn is not None:
                scur = conn.cursor()
                try:
                    target_db = getattr(cat, "target_schema", "vnptraw_daily")
                    for i in range(0, len(missing_phys), 200):
                        batch = missing_phys[i:i + 200]
                        ph = ",".join(["%s"] * len(batch))
                        scur.execute(
                            f"SELECT UPPER(TABLE_NAME), UPPER(COLUMN_NAME), UPPER(DATA_TYPE) "
                            f"FROM information_schema.columns "
                            f"WHERE TABLE_SCHEMA = %s AND UPPER(TABLE_NAME) IN ({ph}) "
                            f"ORDER BY ORDINAL_POSITION",
                            [target_db] + batch,
                        )
                        for tn, cn, dt_name in scur.fetchall():
                            sr_cols_by_phys[tn][cn] = dt_name
                finally:
                    scur.close()
        except Exception:
            pass
        finally:
            if owned_conn is not None:
                try:
                    owned_conn.close()
                except Exception:
                    pass

    for logical, phys in logical_to_phys.items():
        if logical in schema:
            continue
        cols = sr_cols_by_phys.get(phys)
        if not cols:
            ora_cols = ora_cols_mem.get(logical)
            if isinstance(ora_cols, dict) and ora_cols:
                cols = {
                    c.upper(): str(info.get("data_type", "VARCHAR") if isinstance(info, dict) else (info[0] if isinstance(info, (list, tuple)) and info else info))
                    for c, info in ora_cols.items()
                }
        if cols:
            schema[logical] = dict(cols)
    return schema


def _walk_lineage_leaves(node, expr_chain: List[str]) -> List[Tuple[str, str, str]]:
    """Walk sqlglot lineage Node tree -> list of (source_table, source_col, transform_type)."""
    leaves = []
    downstream = getattr(node, "downstream", None) or []
    if downstream:
        for ch in downstream:
            leaves.extend(_walk_lineage_leaves(ch, expr_chain))
        return leaves

    src = getattr(node, "source", None)
    if not isinstance(src, exp.Table):
        return leaves
    tbl_name = src.name.upper()
    raw_name = getattr(node, "name", "") or ""
    col_name = raw_name.split(".")[-1].strip('"`').upper()
    if tbl_name and col_name:
        leaves.append((tbl_name, col_name, "direct"))
    return leaves


def extract_column_lineage_oracle(
    sql: str,
    *,
    target_view_code: str = "RESULT_VIEW",
    sr_conn=None,
    sr_conn_fn=None,
    cat=None,
    compact_edges: bool = False,
) -> dict:
    """
    Extract accurate column-level lineage for Oracle SQL (supporting CTEs, SELECT *, UNION ALL,
    subqueries, expressions) using single-pass sqlglot qualify + build_scope + cached RAM schema.
    35x-67x faster than calling sqlglot.lineage(sql=raw_str) per column.
    """
    target = (target_view_code or "RESULT_VIEW").upper()
    masked = _mask_vars_for_parse(sql)
    try:
        tree = sqlglot.parse_one(masked, read="oracle")
    except Exception as e:
        return {"ok": False, "error": f"Parse error: {str(e).splitlines()[0]}", "edges": [], "target_columns": [], "source_tables": {}}

    if not isinstance(tree, exp.Query):
        return {"ok": False, "error": "SQL phải là câu lệnh SELECT hoặc WITH ... SELECT", "edges": [], "target_columns": [], "source_tables": {}}

    cte_names = {cte.alias_or_name.upper() for cte in tree.find_all(exp.CTE) if cte.alias_or_name}
    referenced = {
        t.name.upper()
        for t in tree.find_all(exp.Table)
        if isinstance(t.this, exp.Identifier) and t.name.upper() not in cte_names and t.name.upper() != "DUAL"
    }
    schema = _fetch_schema_for_tables(referenced, sr_conn=sr_conn, cat=cat, sr_conn_fn=sr_conn_fn)

    # Expand output columns (including SELECT * via schema)
    top_sel = tree if isinstance(tree, exp.Select) else tree.find(exp.Select)
    if top_sel is None:
        return {"ok": False, "error": "Không tìm thấy mệnh đề SELECT", "edges": [], "target_columns": [], "source_tables": schema}

    out_cols: List[Tuple[str, str, exp.Expression]] = []
    # Map alias -> real table in top_sel for SELECT * / a.*
    top_aliases: Dict[str, str] = {}
    for t in top_sel.find_all(exp.Table):
        if t.find_ancestor(exp.Select) == top_sel:
            tn = t.name.upper()
            al = (t.alias or tn).upper()
            top_aliases[al] = tn

    for idx, proj in enumerate(top_sel.expressions, 1):
        if isinstance(proj, exp.Star):
            for _al, tn in top_aliases.items():
                for cname in schema.get(tn, {}):
                    out_cols.append((cname, f"{tn}.{cname}", exp.column(cname, table=tn)))
        elif isinstance(proj, exp.Column) and isinstance(proj.this, exp.Star):
            al = (proj.table or "").upper()
            tn = top_aliases.get(al, al)
            for cname in schema.get(tn, {}):
                out_cols.append((cname, f"{tn}.{cname}", exp.column(cname, table=tn)))
        elif isinstance(proj, exp.Alias):
            out_cols.append((proj.alias.upper(), proj.this.sql(dialect="oracle"), proj.this))
        elif isinstance(proj, exp.Column):
            out_cols.append((proj.name.upper(), proj.sql(dialect="oracle"), proj))
        else:
            out_cols.append((f"EXPR_{idx}", proj.sql(dialect="oracle"), proj))

    edges: List[dict] = []
    target_columns: List[dict] = []
    warnings: List[str] = []
    seen_edge: Set[Tuple[str, str, str]] = set()
    fallback_count = 0

    # Qualify & build_scope ONCE for the entire query (not once per output column!)
    sg_schema = {t: dict(cols) for t, cols in schema.items()}
    qtree = None
    root_scope = None
    try:
        qtree = sg_qualify.qualify(
            tree,
            dialect="oracle",
            schema=sg_schema,
            validate_qualify_columns=False,
            identify=False,
        )
        root_scope = sg_build_scope(qtree)
    except Exception:
        qtree = None
        root_scope = None

    for col_name, expr_sql, expr_node in out_cols:
        is_direct_col = isinstance(expr_node, exp.Column)
        is_agg = bool(expr_node.find(exp.AggFunc))
        ttype = "direct" if is_direct_col else ("aggregate" if is_agg else "expression")
        target_columns.append({"name": col_name, "expression": expr_sql, "transform_type": ttype})

        col_sources: List[Tuple[str, str]] = []
        try:
            if qtree is not None and root_scope is not None:
                node = sg_lineage(
                    col_name,
                    sql=qtree,
                    scope=root_scope,
                    dialect="oracle",
                    trim_selects=False,
                    copy=False,
                )
            else:
                node = sg_lineage(col_name, sql=masked, schema=sg_schema, dialect="oracle")
            for stbl, scol, _ in _walk_lineage_leaves(node, []):
                if stbl != "DUAL" and stbl not in cte_names:
                    col_sources.append((stbl, scol))
        except Exception:
            fallback_count += 1
            # AST fallback: collect Column nodes referenced inside expr_node
            for c_ref in expr_node.find_all(exp.Column):
                c_tbl = (c_ref.table or "").upper()
                real_tbl = top_aliases.get(c_tbl, c_tbl) if c_tbl else (next(iter(referenced), "") if len(referenced) == 1 else "")
                if real_tbl and real_tbl not in cte_names:
                    col_sources.append((real_tbl, c_ref.name.upper()))

        if not col_sources:
            e_obj = {
                "source_table": "",
                "source_column": "",
                "target_table": target,
                "target_column": col_name,
                "transform_type": "constant" if not is_agg else "aggregate",
            }
            if not compact_edges:
                e_obj["expression"] = expr_sql
            edges.append(e_obj)
        else:
            for stbl, scol in col_sources:
                ekey = (stbl, scol, col_name)
                if ekey in seen_edge:
                    continue
                seen_edge.add(ekey)
                e_obj = {
                    "source_table": stbl,
                    "source_column": scol,
                    "target_table": target,
                    "target_column": col_name,
                    "transform_type": ttype,
                }
                if not compact_edges:
                    e_obj["expression"] = expr_sql
                edges.append(e_obj)

    if fallback_count > 0:
        warnings.append(f"partial_column_fallback:{fallback_count}")

    # Build source tables column sets actually referenced (plus full schema)
    used_src_tables: Dict[str, List[str]] = collections.defaultdict(list)
    for e in edges:
        st, sc = e["source_table"], e["source_column"]
        if st and sc and sc not in used_src_tables[st]:
            used_src_tables[st].append(sc)

    return {
        "ok": True,
        "target_view": target,
        "edges": edges,
        "target_columns": target_columns,
        "source_tables": dict(used_src_tables),
        "schema_tables": {t: list(cols.keys()) for t, cols in schema.items()},
        "warnings": warnings,
    }


# ==============================================================================
# 4. Preview Query on StarRocks 4.1.8 (Read-Only, LIMIT capped, Timeout capped)
# ==============================================================================
def preview_sql_studio(
    sql: str,
    *,
    view_code: str = "_PREVIEW",
    cfg: Config,
    cat,
    sr_conn,
    overrides: Optional[Dict[str, Any]] = None,
    limit: int = 200,
    timeout_sec: int = 30,
    target_db: Optional[str] = None,
) -> dict:
    t0 = time.time()
    limit = max(1, min(1000, int(limit or 200)))
    timeout_sec = max(5, min(60, int(timeout_sec or 30)))

    chk = compile_and_validate_studio(
        sql, view_code=view_code, cfg=cfg, cat=cat, sr_conn=sr_conn,
        overrides=overrides, target_db=target_db,
    )
    if not chk["ok"]:
        return {
            "ok": False, "error": chk["error"], "line": chk["line"], "column": chk["column"],
            "sr_sql": chk["sr_sql"], "columns": [], "rows": [], "row_count": 0,
            "elapsed_ms": chk["elapsed_ms"],
        }

    scur = sr_conn.cursor()
    try:
        _apply_session_settings(scur, session_init_sql(), query_timeout=timeout_sec)
        scur.execute(f"SELECT * FROM (\n{chk['sr_sql']}\n) AS `_studio_pv` LIMIT {limit}")
        cols = [d[0] for d in (scur.description or [])]
        raw_rows = scur.fetchall()
        rows = []
        for r in raw_rows:
            rows.append([
                v.isoformat() if isinstance(v, (dt.datetime, dt.date))
                else (str(v) if not isinstance(v, (int, float, bool, str, type(None))) else v)
                for v in r
            ])
        return {
            "ok": True,
            "columns": cols,
            "output_schema": chk["output_schema"],
            "rows": rows,
            "row_count": len(rows),
            "limit": limit,
            "sr_sql": chk["sr_sql"],
            "rules_applied": chk["rules_applied"],
            "elapsed_ms": round((time.time() - t0) * 1000, 1),
        }
    except Exception as e:
        msg = str(e).splitlines()[0][:500]
        return {
            "ok": False, "error": msg, "sr_sql": chk["sr_sql"],
            "columns": [], "rows": [], "row_count": 0,
            "elapsed_ms": round((time.time() - t0) * 1000, 1),
        }
    finally:
        scur.close()


# ==============================================================================
# 5. Save SQL Studio Model Straight to StarRocks Metadata (ZERO Oracle CREATE VIEW!)
# ==============================================================================
def _sync_def_alltables(cur, view_code: str, output_schema: List[dict]) -> None:
    """Sync verified column metadata into ALLTB_DEF_ALLTABLES001 (pure DML, ZERO Oracle DDL!)."""
    if not output_schema:
        return
    vc = view_code.upper()
    cur.execute("DELETE FROM ALLTB_DEF_ALLTABLES001 WHERE UPPER(TABLE_CODE) = :1", [vc])
    for idx, c in enumerate(output_schema, 1):
        cname = c["name"][:128]
        ctype = c.get("sr_type", c.get("family", "VARCHAR"))[:64]
        cur.execute(
            """
            INSERT INTO ALLTB_DEF_ALLTABLES001 (TABLE_CODE, SEQ, FIELD_CODE, FIELD_DESC, DATA_TYPE)
            VALUES (:1, :2, :3, :4, :5)
            """,
            [vc, idx, cname, cname, ctype],
        )


def save_sql_model(
    *,
    view_code: str,
    purpose_code: str,
    sql_oracle: str,
    description: str = "",
    view_name_vi: str = "",
    materialization: str = "TABLE",
    exec_mode: str = "AUTO",
    incremental_keys: str = "",
    cron_expr: str = "",
    schedule_enabled: bool = False,
    pipeline_group: str = "CUSTOM",
    publish_target: str = "",
    hist_target: str = "",
    user: str = "STUDIO_USER",
    cfg: Config,
    cat,
    ora_conn,
    sr_conn,
    graph: UnifiedGraph,
    target_db: Optional[str] = None,
) -> dict:
    """
    Validate on StarRocks 4.1.8 (LIMIT 0) and save model metadata cleanly (v5 unified DM_*/RPT_* only).
    StarRocks physical table == model name (zero TBENGEN_*, zero CalcMap writes).
    """
    vc = view_code.strip().upper()
    pc = (purpose_code or vc).strip().upper()
    if not STUDIO_MODEL_NAME_RE.fullmatch(vc):
        return {
            "ok": False,
            "error": (
                "Tên model phải bắt đầu bằng DM_ (xử lý trung gian) hoặc RPT_ (kết quả báo cáo cuối), "
                "gồm chữ IN HOA, số, dấu '_' và dài tối đa 64 ký tự (VD: DM_COE_DOANHTHU_FIBER hoặc RPT_BRCD_KPI_THANG)."
            ),
        }
    if not re.fullmatch(r"[\w\-.]{1,200}", pc):
        return {"ok": False, "error": "Purpose Code chỉ được chứa chữ cái, số, '_', '-', '.'."}
    materialization = (materialization or "TABLE").strip().upper()
    exec_mode = (exec_mode or "AUTO").strip().upper()
    if materialization not in MATERIALIZATIONS or exec_mode not in EXEC_MODES:
        return {"ok": False, "error": f"Kiểu nạp / chế độ chạy không hợp lệ ({materialization}, {exec_mode})."}
    if materialization != "INCREMENTAL":
        incremental_keys = ""
    pgrp = (pipeline_group or "CUSTOM").strip().upper()
    if pgrp not in ("DD", "BR_T1", "BR", "CUSTOM"):
        pgrp = "CUSTOM"
    pub_tgt = (publish_target or "").strip().upper() or None
    hist_tgt = (hist_target or "").strip().upper() or None

    pre_cur = ora_conn.cursor()
    try:
        pre_cur.execute("SELECT COUNT(*) FROM DG_SQL_MODEL WHERE UPPER(VIEW_CODE) = :1", [vc])
        exists_in_dg = pre_cur.fetchone()[0] > 0
    finally:
        pre_cur.close()

    # Guard against clobbering an unmanaged pre-existing table/view in StarRocks
    if not exists_in_dg:
        scur = sr_conn.cursor()
        try:
            scur.execute(
                "SELECT TABLE_TYPE FROM information_schema.tables "
                "WHERE TABLE_SCHEMA = %s AND UPPER(TABLE_NAME) = %s LIMIT 1",
                (target_db or cfg.sr_db, vc),
            )
            hit = scur.fetchone()
            if hit:
                return {
                    "ok": False,
                    "error": (
                        f"Tên '{vc}' đã tồn tại sẵn trên StarRocks ({hit[0]}, không phải model Biến đổi dữ liệu). "
                        "Hãy chọn tên model khác để tránh ghi đè dữ liệu sẵn có."
                    ),
                }
        finally:
            scur.close()

    chk = compile_and_validate_studio(
        sql_oracle, view_code=vc, cfg=cfg, cat=cat, sr_conn=sr_conn, target_db=target_db,
    )
    if not chk["ok"]:
        return {
            "ok": False,
            "error": chk["error"],
            "reason_code": chk["reason_code"],
            "line": chk["line"],
            "column": chk["column"],
            "sr_sql": chk["sr_sql"],
        }

    art: CompiledArtifact = chk["_artifact"]
    art.ora_sql = sql_oracle
    art.ora_sql_hash = hashlib.sha256(sql_oracle.encode("utf-8")).hexdigest()[:32]
    gates = [("G2", "PASS", chk["_g2_det"])]
    target_tbl = vc
    mylevel = graph.compute_height(vc, art.deps)

    cur = ora_conn.cursor()
    try:
        if exists_in_dg:
            cur.execute(
                """
                UPDATE DG_SQL_MODEL
                   SET PURPOSE_CODE = :1, VIEW_NAME_VI = :2, DESCRIPTION = :3,
                       SQL_ORACLE = :4, MATERIALIZATION = :5, EXEC_MODE = :6,
                       INCREMENTAL_KEYS = :7, CRON_EXPR = :8, SCHEDULE_ENABLED = :9,
                       PIPELINE_GROUP = :10, RUN_LEVEL = :11, PUBLISH_TARGET = :12, HIST_TARGET = :13,
                       IS_ACTIVE = 'Y', UPDATED_USER = :14, UPDATED_AT = SYSTIMESTAMP
                 WHERE UPPER(VIEW_CODE) = :15
                """,
                [
                    pc, view_name_vi[:500], description[:2000], sql_oracle,
                    materialization.upper()[:30], exec_mode.upper()[:30],
                    (incremental_keys or "").strip()[:500], (cron_expr or "").strip()[:100],
                    "Y" if schedule_enabled else "N", pgrp[:30], mylevel,
                    pub_tgt[:64] if pub_tgt else None, hist_tgt[:64] if hist_tgt else None,
                    user[:128], vc,
                ],
            )
        else:
            cur.execute(
                """
                INSERT INTO DG_SQL_MODEL (
                    VIEW_CODE, PURPOSE_CODE, VIEW_NAME_VI, DESCRIPTION, SOURCE_MODE, DIALECT,
                    SQL_ORACLE, MATERIALIZATION, EXEC_MODE, INCREMENTAL_KEYS, CRON_EXPR,
                    SCHEDULE_ENABLED, PIPELINE_GROUP, RUN_LEVEL, PUBLISH_TARGET, HIST_TARGET,
                    IS_ACTIVE, CREATED_USER, UPDATED_USER
                ) VALUES (:1, :2, :3, :4, 'SQL_EDITOR', 'ORACLE', :5, :6, :7, :8, :9, :10, :11, :12, :13, :14, 'Y', :15, :16)
                """,
                [
                    vc, pc, view_name_vi[:500], description[:2000], sql_oracle,
                    materialization.upper()[:30], exec_mode.upper()[:30],
                    (incremental_keys or "").strip()[:500], (cron_expr or "").strip()[:100],
                    "Y" if schedule_enabled else "N", pgrp[:30], mylevel,
                    pub_tgt[:64] if pub_tgt else None, hist_tgt[:64] if hist_tgt else None,
                    user[:128], user[:128],
                ],
            )

        ver = save_artifact_and_verification(
            ora_conn, art, gates, cutover_flag="Y", update_legacy_table=False, commit=False,
        )
        _sync_def_alltables(cur, vc, chk["output_schema"])
        ora_conn.commit()
    except Exception as e:
        ora_conn.rollback()
        return {"ok": False, "error": f"Lỗi lưu DB: {str(e).splitlines()[0]}"}
    finally:
        cur.close()

    # Update live graph in memory
    graph.model_info[vc] = {
        "view_code": vc, "purpose_code": pc, "source_mode": "SQL_EDITOR",
        "materialization": materialization.upper(), "exec_mode": exec_mode.upper(),
        "incremental_keys": incremental_keys, "cron_expr": cron_expr,
        "schedule_enabled": schedule_enabled, "description": description[:2000],
        "pipeline_group": pgrp, "run_level": mylevel,
        "publish_target": pub_tgt or "", "hist_target": hist_tgt or "",
        "status": "VERIFIED",
        "tbengen": None,
        "target_table": target_tbl,
        "is_legacy_tbengen": False,
        "updated_user": user[:128],
        "updated_at": dt.datetime.now().isoformat(),
    }
    old_parents = graph.parents_of.get(vc, set())
    new_parents = {d.upper() for d in art.deps if d.upper() != vc}
    for old_p in old_parents - new_parents:
        if old_p in graph.children_of:
            graph.children_of[old_p].discard(vc)
    graph.parents_of[vc] = new_parents
    for d in new_parents:
        graph.children_of[d].add(vc)

    return {
        "ok": True,
        "view_code": vc,
        "purpose_code": pc,
        "table_name": target_tbl,
        "target_table": target_tbl,
        "sr_db": cfg.sr_db,
        "is_legacy_tbengen": False,
        "artifact_ver": ver,
        "mylevel": mylevel,
        "pipeline_group": pgrp,
        "publish_target": pub_tgt or "",
        "hist_target": hist_tgt or "",
        "status": "VERIFIED",
        "sr_sql": art.sr_sql,
        "rules_applied": art.rules_applied,
        "deps": art.deps,
        "output_schema": chk["output_schema"],
        "is_province_loop": chk["is_province_loop"],
    }
