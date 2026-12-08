"""Masking of personal data in query results (SQL Workspace, preview of a transform model).

Which columns are personal data (per lake table, i.e. DICT_COLUMNS001.TARGET_TABLE = DS_PII_SCAN_RESULTS.FQN):
  1. the steward's decision in the column dictionary wins: DATA_TAG = NONE -> not personal data;
     DATA_TAG = BASIC / SENSITIVE -> personal data (MASKING_POLICY may name a policy explicitly);
  2. otherwise the scanner's finding with risk HIGH or MEDIUM (type = PII_SUBTYPE) - privacy by default;
  3. otherwise a column name such as EMAIL / *_EMAIL.
How: DG_MASK_POLICY binds a type (or * = any personal data) to a mask; roles listed in BYPASS_ROLES see clear values.
An output column is masked when any column it is computed from is personal data (sqlglot lineage); COUNT(...) is
not masked (it reveals no value). When lineage cannot be worked out, output columns are matched by name.
"""
from __future__ import annotations

import hashlib
import re
from functools import lru_cache
from typing import Dict, Iterable, List, Optional, Set, Tuple

import sqlglot
from sqlglot import exp
from sqlglot.lineage import lineage as sg_lineage
from sqlglot.optimizer.qualify import qualify

from . import core

MASK = "••••••"
TYPES = {
    "FULL": "Che toàn bộ", "KEEP_LAST": "Giữ N ký tự cuối", "KEEP_FIRST": "Giữ N ký tự đầu", "INITIALS": "Giữ chữ cái đầu",
    "EMAIL": "Email: ký tự đầu + tên miền", "YEAR_ONLY": "Chỉ giữ năm", "HASH": "Mã băm (so khớp được, không đọc được)",
    "NULLIFY": "Để trống",
}
# column names that are personal data in VNPT systems (the scanner only covered source systems: of the ~8,000 lake
# tables only ~130 were scanned). Recognised by name = masked by default until a steward marks the column NONE.
NAME_HINTS = [
    (re.compile(r"(^|_)E?MAIL(_?ADDR(ESS)?)?($|_)", re.I), "email"),
    (re.compile(r"(^|_)(SO_?DT|SDT|SO_?DIEN_?THOAI|DIEN_?THOAI|PHONE|MOBILE|DTDD|SO_?MAY_?LIEN_?HE|SDT_?LIEN_?HE)($|_)", re.I), "phone_number"),
    (re.compile(r"(^|_)(CMND|CCCD|CMT|SO_?GT|SO_?GIAY_?TO|SO_?CMND|SO_?CCCD|SO_?DINH_?DANH|IDENTIFICATION)($|_)", re.I), "national_id_card"),
    (re.compile(r"(^|_)(HO_?CHIEU|PASSPORT)($|_)", re.I), "passport_number"),
    (re.compile(r"(^|_)(MA_?SO_?THUE|MST)($|_)", re.I), "tax_id_number"),
    (re.compile(r"(^|_)(HO_?TEN|TEN_?KH|TEN_?KHACH_?HANG|TEN_?TB|TEN_?THUE_?BAO|FULL_?NAME|TEN_?NGUOI_?(LIEN_?HE|DAI_?DIEN)|TEN_?CHU_?(TB|HD)|TEN_?NV|TEN_?NHAN_?VIEN|HO_?TEN_?NV)($|_)", re.I), "person_name"),
    (re.compile(r"(^|_)(DIA_?CHI(_?(KH|TB|LIEN_?HE|THUONG_?TRU|TAM_?TRU|NHA))?|ADDRESS)($|_)", re.I), "home_address"),
    (re.compile(r"(^|_)(NGAY_?SINH|NGAY_?SN|BIRTH_?DATE|DATE_?OF_?BIRTH|DOB)($|_)", re.I), "date_of_birth"),
]


@lru_cache(maxsize=65536)
def name_hint(col: str) -> str:
    for rx, sub in NAME_HINTS:
        if rx.search(col):
            return sub
    return ""
IGNORED_SUBTYPES = {"", "null", "contract_date"}

_policies = core.TTL(60)
_tables = core.TTL(600)


def policies() -> List[dict]:
    def load():
        with core.ora() as c:
            rows = core.fetch(c.cursor(), "SELECT ROWIDTOCHAR(ROWID) rid, POLICY_CODE, POLICY_NAME, APPLIES_TO, MASK_TYPE, KEEP_N,"
                                          " BYPASS_ROLES, ACTIVE, PRIORITY, DESCRIPTION, UPDATED_USER, UPDATED_TIME, CREATED_USER"
                                          " FROM DG_MASK_POLICY ORDER BY PRIORITY, POLICY_CODE")
        for r in rows:
            r["applies"] = [x.strip().lower() for x in (r.get("applies_to") or "").split(",") if x.strip()]
            r["bypass"] = [x.strip().upper() for x in (r.get("bypass_roles") or "").split(",") if x.strip()]
        return rows
    return _policies.get("all", load)


def clear_cache() -> None:
    _policies.clear()
    _tables.clear()


def mask_value(v, mtype: str, keep: Optional[int] = None):
    if v is None:
        return None
    s = str(v)
    if mtype == "NULLIFY":
        return None
    if s == "":
        return s
    n = int(keep or 0)
    if mtype == "KEEP_LAST":
        n = n or 4
        return "•" * min(8, max(3, len(s) - n)) + s[-n:] if len(s) > n else "•••"
    if mtype == "KEEP_FIRST":
        n = n or 1
        return s[:n] + "•" * min(8, max(3, len(s) - n)) if len(s) > n else "•••"
    if mtype == "INITIALS":
        words = [w for w in re.split(r"\s+", s.strip()) if w]
        return " ".join(w[0].upper() + "." for w in words) if words else MASK
    if mtype == "EMAIL":
        if "@" in s:
            local, dom = s.split("@", 1)
            return (local[:1] or "•") + "•••@" + dom
        return MASK
    if mtype == "YEAR_ONLY":
        m = re.search(r"(19|20)\d{2}", s)
        return m.group(0) if m else MASK
    if mtype == "HASH":
        return hashlib.sha256(s.encode("utf-8")).hexdigest()[:12]
    return MASK


def pii_columns(tables: Iterable[str]) -> Dict[str, Dict[str, dict]]:
    """{TABLE: {COLUMN: {"type": subtype, "source": "confirmed"|"scan"|"name", "policy": explicit code}}}"""
    out: Dict[str, Dict[str, dict]] = {}
    todo = []
    for t in {str(t).upper() for t in tables if t}:
        hit = _tables.peek(("t", t))
        if hit is None:
            todo.append(t)
        else:
            out[t] = hit
    for i in range(0, len(todo), 200):
        chunk = todo[i:i + 200]
        found = _load(chunk)
        for t in chunk:
            cols = found.get(t, {})
            _tables.put(("t", t), cols)
            out[t] = cols
    return out


def _load(tables: List[str]) -> Dict[str, Dict[str, dict]]:
    res: Dict[str, Dict[str, dict]] = {t: {} for t in tables}
    binds = {f"t{i}": t for i, t in enumerate(tables)}
    inlist = ", ".join(":" + k for k in binds)
    codes = {p["policy_code"] for p in policies()}
    with core.ora() as c:
        cur = c.cursor()
        cur.execute(f"SELECT UPPER(FQN), UPPER(COLUMN_NAME), MAX(PII_SUBTYPE) KEEP (DENSE_RANK FIRST ORDER BY DECODE(RISK_LEVEL,'HIGH',1,'MEDIUM',2,3)),"
                    f" MIN(DECODE(RISK_LEVEL,'HIGH',1,'MEDIUM',2,3)) FROM DS_PII_SCAN_RESULTS"
                    f" WHERE UPPER(FQN) IN ({inlist}) AND RISK_LEVEL IN ('HIGH','MEDIUM') GROUP BY UPPER(FQN), UPPER(COLUMN_NAME)", binds)
        for t, col, sub, _ in cur:
            sub = (sub or "").strip().lower()
            if sub in IGNORED_SUBTYPES:
                continue
            res.setdefault(t, {})[col] = {"type": sub, "source": "scan", "policy": None}
        cur.execute(f"SELECT UPPER(TARGET_TABLE), UPPER(COLUMN_NAME), MAX(DATA_TAG), MAX(MASKING_POLICY) FROM DICT_COLUMNS001"
                    f" WHERE UPPER(TARGET_TABLE) IN ({inlist}) AND (DATA_TAG IS NOT NULL OR MASKING_POLICY IS NOT NULL)"
                    f" GROUP BY UPPER(TARGET_TABLE), UPPER(COLUMN_NAME)", binds)
        for t, col, tag, pol in cur:
            tag = (tag or "").upper()
            pol = (pol or "").strip().upper()
            cols = res.setdefault(t, {})
            if tag == "NONE":
                cols.pop(col, None)
                cols.setdefault("__none__", {})[col] = True
                continue
            if tag in ("BASIC", "SENSITIVE") or pol in codes:
                prev = cols.get(col) or {"type": ""}
                cols[col] = {"type": prev.get("type") or "", "source": "confirmed", "policy": pol if pol in codes else None, "tag": tag}
        # steward decisions on lake columns (DG_COLUMN_PII) win over everything above
        cur.execute(f"SELECT TABLE_NAME, COLUMN_NAME, DECISION, PII_CLASS, PII_TYPE, POLICY_CODE FROM DG_COLUMN_PII"
                    f" WHERE TABLE_NAME IN ({inlist})", binds)
        for t, col, dec, cls, typ, pol in cur:
            cols = res.setdefault(t, {})
            none = cols.setdefault("__none__", {})
            if dec == "NONE":
                cols.pop(col, None)
                none[col] = True
                continue
            none.pop(col, None)
            prev = cols.get(col) or {}
            cols[col] = {"type": (typ or prev.get("type") or "").lower(), "source": "confirmed",
                         "policy": (pol or "").upper() if (pol or "").upper() in codes else None, "tag": cls or "BASIC"}
    return res


def policy_for(col: dict) -> Optional[dict]:
    act = [p for p in policies() if (p.get("active") or "Y") == "Y"]
    if col.get("policy"):
        for p in act:
            if p["policy_code"] == col["policy"]:
                return p
    t = (col.get("type") or "").lower()
    best = None
    for p in act:
        if (t and t in p["applies"]) or "*" in p["applies"]:
            if best is None or (t in p["applies"] and "*" in best["applies"]) or \
                    (("*" in p["applies"]) == ("*" in best["applies"]) and p["priority"] < best["priority"]):
                best = p
    return best


def bypasses(policy: dict, role: str) -> bool:
    return (role or "").upper() in policy.get("bypass", [])


def _name_pii(tables_cols: Dict[str, Dict[str, dict]], all_cols: Dict[str, Iterable[str]]) -> None:
    """add columns recognised by their name (EMAIL) to tables_cols unless the steward said NONE"""
    for t, cols in all_cols.items():
        none = tables_cols.get(t, {}).get("__none__", {})
        for c in cols:
            cu = c.upper()
            if cu in tables_cols.get(t, {}) or cu in none:
                continue
            sub = name_hint(cu)
            if sub:
                tables_cols.setdefault(t, {})[cu] = {"type": sub, "source": "name", "policy": None}


def referenced_tables(sql: str, dialect: str = "starrocks") -> Tuple[Optional[exp.Expression], Set[str]]:
    try:
        tree = sqlglot.parse_one(sql, read=dialect)
    except Exception:
        return None, set(m.upper() for m in re.findall(r"(?:FROM|JOIN)\s+(?:`?\w+`?\.)?`?(\w+)`?", sql, re.I))
    ctes = {c.alias_or_name.upper() for c in tree.find_all(exp.CTE)}
    return tree, {t.name.upper() for t in tree.find_all(exp.Table) if t.name and t.name.upper() not in ctes}


def plan(sql_sr: str, out_cols: List[str], role: str, cat, dialect: str = "starrocks") -> dict:
    """which output columns to mask, with which policy: {"cols": {index: {...}}, "mode": "lineage"|"name"|"none"}"""
    tree, tables = referenced_tables(sql_sr, dialect)
    pii = {t: dict(v) for t, v in pii_columns(tables).items()}   # copies: name hints must not land in the cache
    sr_cols = {t: list((cat.sr_columns.get(t) or {}).keys()) for t in tables}
    _name_pii(pii, sr_cols)
    flat: Dict[Tuple[str, str], dict] = {(t, c): v for t, cols in pii.items() for c, v in cols.items() if c != "__none__"}
    if not flat:
        return {"cols": {}, "mode": "none", "tables": sorted(tables)}
    result: Dict[int, dict] = {}
    mode = "name"
    sources: Optional[List[Optional[Set[Tuple[str, str]]]]] = None
    if tree is not None:
        try:
            sources = _lineage(tree, out_cols, sr_cols, dialect)
            mode = "lineage"
        except Exception as e:
            core.LOG.info("masking lineage fallback (%s)", str(e)[:200])
    names = {}
    for (t, c), v in flat.items():
        names.setdefault(c, v)
    for i, name in enumerate(out_cols):
        hits: List[dict] = []
        src = sources[i] if sources is not None and i < len(sources) else None
        if src is None:
            v = names.get(str(name).upper())
            if v:
                hits.append(v)
        else:
            hits = [names[s[1]] if s[0] == "*" and s[1] in names else flat.get(s) for s in src]
            hits = [h for h in hits if h]
        best = None
        for h in hits:
            p = policy_for(h)
            if p and (best is None or p["priority"] < best[1]["priority"]):
                best = (h, p)
        if best and not bypasses(best[1], role):
            result[i] = {"policy": best[1]["policy_code"], "policy_name": best[1]["policy_name"], "mask_type": best[1]["mask_type"],
                         "keep": best[1].get("keep_n"), "pii_type": best[0].get("type") or "", "source": best[0].get("source")}
    return {"cols": result, "mode": mode, "tables": sorted(tables)}


def _lineage(tree: exp.Expression, out_cols: List[str], sr_cols: Dict[str, List[str]], dialect: str):
    tree = tree.copy()
    for t in tree.find_all(exp.Table):
        if t.args.get("db") is not None:
            t.set("db", None)
        if t.args.get("catalog") is not None:
            t.set("catalog", None)
    # StarRocks identifiers are case-sensitive for sqlglot: the schema keeps the lake's own (upper) case
    schema = {t: {str(c).upper(): "VARCHAR" for c in cols} for t, cols in sr_cols.items() if cols}
    q = qualify(tree, schema=schema, dialect=dialect, validate_qualify_columns=False, identify=False)
    sel = q.selects if hasattr(q, "selects") else []
    out: List[Optional[Set[Tuple[str, str]]]] = []
    for i, name in enumerate(out_cols):
        proj = sel[i] if i < len(sel) else None
        if proj is not None:
            inner = proj.this if isinstance(proj, exp.Alias) else proj
            if isinstance(inner, exp.Count):
                out.append(set())
                continue
        try:
            node = sg_lineage(proj.alias_or_name if proj is not None else str(name), q, schema=schema, dialect=dialect)
        except Exception:
            out.append(None)
            continue
        leaves: Set[Tuple[str, str]] = set()
        for n in node.walk():
            if n.downstream:
                continue
            col = n.name.split(".")[-1].strip('"`').upper()
            src = n.source
            # a leaf whose table could not be resolved still names a column: match it on every referenced table
            leaves.add((src.name.upper(), col) if isinstance(src, exp.Table) and src.name else ("*", col))
        out.append(leaves)
    return out


def apply(rows: List[list], masked: Dict[int, dict]) -> List[list]:
    if not masked:
        return rows
    out = []
    for r in rows:
        r = list(r)
        for i, m in masked.items():
            if i < len(r):
                r[i] = mask_value(r[i], m["mask_type"], m.get("keep"))
        out.append(r)
    return out
