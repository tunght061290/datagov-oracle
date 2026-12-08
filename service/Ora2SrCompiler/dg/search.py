"""Fast unified search across StarRocks columns, SQL Studio models/views, and shared @@ variables.

Reads strictly from in-memory catalog & lineage graph caches (sub-5ms response, zero DB load).
Used by the DataGov global search bar to complement client-side asset/glossary search.
"""
from __future__ import annotations

import re
import unicodedata
from typing import List, Tuple

from .core import route


def _fold(s: str) -> str:
    if not s:
        return ""
    s = unicodedata.normalize("NFD", str(s))
    s = "".join(ch for ch in s if unicodedata.category(ch) != "Mn")
    return s.replace("đ", "d").replace("Đ", "D").lower()


def _subseq_score(needle: str, hay: str) -> int:
    """Lightweight typo/acronym subsequence match (e.g. 'dtdt' -> 'doanh_thu_di_dong')."""
    if not needle or len(needle) < 2 or not hay:
        return 0
    ni = 0
    nlen = len(needle)
    first = -1
    for i, ch in enumerate(hay):
        if ch == needle[ni]:
            if first < 0:
                first = i
            ni += 1
            if ni == nlen:
                span = i - first + 1
                return max(4, 18 - (span - nlen))
    return 0


def _score(tokens: List[str], full_q: str, primary: str, secondary: str = "") -> int:
    p = _fold(primary)
    s = _fold(secondary)
    hay = p + " " + s
    if all(t in hay for t in tokens):
        sc = 10
        if p == full_q:
            sc += 120
        elif p.startswith(full_q):
            sc += 70
        elif full_q in p:
            sc += 40
        elif full_q in s:
            sc += 20
        for t in tokens:
            if t in p:
                sc += 8
            elif t in s:
                sc += 4
        return sc
    if len(tokens) == 1 and len(full_q) >= 3:
        return _subseq_score(full_q, p)
    return 0


@route("GET", "/search")
def search(ctx):
    q_raw = ctx.arg("q", "", maxlen=120).strip()
    kind = ctx.arg("type", "all", maxlen=20).lower()
    limit = ctx.int_arg("limit", 12, 1, 50)
    if len(q_raw) < 2:
        return {"ok": True, "columns": [], "models": [], "vars": []}

    fq = _fold(q_raw)
    toks = [t for t in re.split(r"\s+", fq) if t]
    if not toks:
        return {"ok": True, "columns": [], "models": [], "vars": []}

    cat = ctx.state.get_catalog()
    g = ctx.state.get_graph()

    col_hits: List[Tuple[int, dict]] = []
    if kind in ("all", "col", "column"):
        sr_cols = getattr(cat, "sr_columns", None) or {}
        for tbl, cols in sr_cols.items():
            if not tbl or tbl.startswith("TBENGEN_") or not isinstance(cols, dict):
                continue
            for col_name, col_type in cols.items():
                sc = _score(toks, fq, col_name, tbl)
                if sc <= 0:
                    continue
                # Slight boost when query matches column name directly rather than only table name
                if fq in _fold(col_name):
                    sc += 15
                ctype = (
                    (col_type.get("column_type") or col_type.get("data_type") or "")
                    if isinstance(col_type, dict)
                    else str(col_type or "")
                )
                col_hits.append((sc, {
                    "table": tbl,
                    "column": col_name,
                    "type": str(ctype),
                }))
        col_hits.sort(key=lambda x: (-x[0], x[1]["column"], x[1]["table"]))

    model_hits: List[Tuple[int, dict]] = []
    if kind in ("all", "model"):
        model_info = getattr(g, "model_info", None) or {}
        for vc, info in model_info.items():
            if not isinstance(info, dict):
                continue
            sec = " ".join(filter(None, [
                str(info.get("purpose_code") or ""),
                str(info.get("pipeline_group") or ""),
                str(info.get("publish_target") or ""),
                str(info.get("legacy_view_code") or ""),
                str(info.get("updated_user") or ""),
            ]))
            sc = _score(toks, fq, vc, sec)
            if sc <= 0:
                continue
            src_mode = str(info.get("source_mode") or "SQL_EDITOR")
            if vc.startswith("RPT_"):
                sc += 10
            model_hits.append((sc, {
                "view_code": vc,
                "source_mode": src_mode,
                "pipeline_group": str(info.get("pipeline_group") or ""),
                "publish_target": str(info.get("publish_target") or ""),
                "status": str(info.get("status") or ""),
                "table": str(info.get("target_table") or vc),
                "up": len(g.parents_of.get(vc, ())),
                "down": len(g.children_of.get(vc, ())),
            }))
        model_hits.sort(key=lambda x: (-x[0], x[1]["view_code"]))

    var_hits: List[Tuple[int, dict]] = []
    if kind in ("all", "var"):
        dvars = getattr(cat, "dynamic_vars", None) or {}
        for tok, vinfo in dvars.items():
            inner = tok[2:-2].strip() if tok.startswith("@@") and tok.endswith("@@") else tok.strip()
            if not inner:
                continue
            val = vinfo.get("value") if isinstance(vinfo, dict) else vinfo
            sc = _score(toks, fq, inner, f"{tok} {val or ''}")
            if sc <= 0:
                continue
            var_hits.append((sc, {
                "token": tok,
                "name": inner,
                "value": "" if val is None else str(val)[:120],
                "kind": vinfo.get("kind") if isinstance(vinfo, dict) else "LITERAL",
            }))
        var_hits.sort(key=lambda x: (-x[0], x[1]["name"]))

    return {
        "ok": True,
        "columns": [x[1] for x in col_hits[:limit]],
        "columns_total": len(col_hits),
        "models": [x[1] for x in model_hits[:limit]],
        "models_total": len(model_hits),
        "vars": [x[1] for x in var_hits[:limit]],
        "vars_total": len(var_hits),
    }
