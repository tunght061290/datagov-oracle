"""
viewgen_diff.py - read-only equality harness: the Python generator (viewgen.py) against what
PR_ENGINE_CALCMAP_VIEW001_NEW stored for every purpose (registry SQL_CODE / EXECUTE_LEVEL, ALLTB_CODE2VARCHAR001_ORG,
ALLTB_CODE2VARCHAR001, ALLTB_CODE2CLOB).

Each purpose is generated in the mode of the procedure that produced its stored rows (v1 before 2026-11-19 08:07:41,
v2 after), from the tree that run used (PARGEN_TREE_ENGINE_CALC_MAP000ORG) and with its non-deterministic choices
(LOG_ROOT_TABLE / LOG_ALIAS_MAP). Purposes whose calcmap rows changed after that run are reported separately:
the stored SQL then describes an older calcmap.
"""
from __future__ import annotations

import collections
import datetime as dt
import json
import re
import time
from typing import Dict, List, Optional

from .viewgen import SEP_JOIN_AND, GenData, PurposeGenerator, build_tree, hints_from_logs, nul

V2_DEPLOYED_AT = dt.datetime(2026, 11, 19, 8, 7, 41)
# PR_ENGINE_CALCMAP_VIEW001 (the older generator behind menu PR_MENURULE_GENENGINECALC001) joins conditions with this
OLD_SEP_JOIN_AND = "\n" + " " * 44 + "AND "
_WS = re.compile(r"\s+")


def _lob(v):
    if v is None:
        return None
    return v.read() if hasattr(v, "read") else v


def _chunks(seq, n=900):
    seq = list(seq)
    for i in range(0, len(seq), n):
        yield seq[i:i + n]


def load_stored(cur, purposes: List[str]) -> Dict[str, dict]:
    pset = set(purposes)
    cur.execute("SELECT PURPOSE_CODE, VIEW_CODE, EXECUTE_LEVEL, SQL_CODE, VIEW_STATUS, MYTIME "
                "FROM PARGEN_AUTO_VIEW_REGISTRY001 WHERE MODULE_CODE = 'MATRIX'")
    reg: Dict[str, List[dict]] = collections.defaultdict(list)
    for p, v, lvl, code, status, mt in cur.fetchall():
        if p in pset:
            reg[p].append({"view": v, "level": lvl, "code": code, "status": status, "mytime": mt})
    views = sorted({r["view"] for rows in reg.values() for r in rows if r["view"]})
    codes = sorted({r["code"] for rows in reg.values() for r in rows if r["code"]})
    org: Dict[str, List[tuple]] = collections.defaultdict(list)
    for ch in _chunks(views):
        cur.execute(f"SELECT VIEW_CODE, MYCODE, MYVALUE, PURPOSE_CODE FROM ALLTB_CODE2VARCHAR001_ORG "
                    f"WHERE VIEW_CODE IN ({','.join(':%d' % (i + 1) for i in range(len(ch)))})", ch)
        for v, code, val, p in cur.fetchall():
            org[v].append((code, _lob(val), p))
    gen: Dict[str, str] = {}
    clob: Dict[str, str] = {}
    for ch in _chunks(codes):
        binds = ",".join(":%d" % (i + 1) for i in range(len(ch)))
        cur.execute(f"SELECT MYCODE, MYVALUE FROM ALLTB_CODE2VARCHAR001 WHERE MYCODE IN ({binds})", ch)
        gen.update({c: _lob(v) for c, v in cur.fetchall()})
        cur.execute(f"SELECT MYCODE, MYCLOB FROM ALLTB_CODE2CLOB WHERE MYCODE IN ({binds})", ch)
        clob.update({c: _lob(v) for c, v in cur.fetchall()})
    return {"registry": reg, "org": org, "gen": gen, "clob": clob}


def first_diff(a: Optional[str], b: Optional[str], ctx: int = 60) -> dict:
    a, b = a or "", b or ""
    n = min(len(a), len(b))
    i = next((k for k in range(n) if a[k] != b[k]), n)
    return {"pos": i, "len": [len(a), len(b)], "python": a[max(0, i - ctx): i + ctx], "stored": b[max(0, i - ctx): i + ctx]}


def same(a: Optional[str], b: Optional[str]) -> bool:
    return (nul(a) or "") == (nul(b) or "")


def same_ws(a: Optional[str], b: Optional[str]) -> bool:
    return _WS.sub(" ", (a or "")).strip() == _WS.sub(" ", (b or "")).strip()


def _wildcard_match(pattern_text: str, stored: Optional[str]) -> bool:
    """pattern_text = Python SQL generated with SENTINEL at every substitution (and leftover @@X@@ codes):
    does the stored SQL equal it for SOME values at those places?"""
    if stored is None:
        return False
    parts = re.split(r"\x00+|@@[^@\s]+@@", pattern_text)
    if len(parts) == 1:
        return pattern_text == stored
    rx = ".*?".join(re.escape(x) for x in parts)
    try:
        return re.fullmatch(rx, stored, re.S) is not None
    except re.error:
        return False


def compare_purpose(data: GenData, stored: Dict[str, dict], p: str, mode: Optional[str] = None,
                    use_stored_tree: bool = True) -> dict:
    regs = stored["registry"].get(p, [])
    res = {"purpose": p, "views": [], "issues": []}
    rows = data.calc_by_purpose.get(p, [])
    if not regs:
        res["category"] = "NO_REGISTRY"
        return res
    gen_time = min((r["mytime"] for r in regs if r["mytime"]), default=None)
    res["mode"] = m = mode or ("v2" if gen_time and gen_time >= V2_DEPLOYED_AT else "v1")
    last_gen = max((r["mytime"] for r in regs if r["mytime"]), default=None)
    edited = [r for r in rows if last_gen and ((r.mytime and r.mytime > last_gen) or (r.updated_time and r.updated_time > last_gen))]
    res["calcmap_edited_after_gen"] = bool(edited)
    built = build_tree(rows)
    tree = data.stored_tree.get(p) if use_stored_tree else None
    res["tree_source"] = "stored" if tree else "rebuilt"
    if tree:
        res["tree_matches_calcmap"] = sorted(map(tuple, tree), key=str) == sorted(built, key=str)
    else:
        tree = built
    hints = hints_from_logs(data, p)
    out = PurposeGenerator(data, p, m, hints, tree=tree).run()
    pattern_views = None
    tables = {x for r in rows for x in ((r.table_from or "").strip().upper(), (r.table_to or "").strip().upper()) if x and x != "DUAL"}
    missing_meta = sorted(t for t in tables if not data.table_columns(t))
    if missing_meta:
        res["missing_meta_tables"] = missing_meta[:10]
    res["notes"] = out.notes[:10]
    if out.error:
        res["python_error"] = out.error
    pyv = {v.view_code: v for v in out.views}
    stored_views = {r["view"] for r in regs}
    for v in sorted(set(pyv) - stored_views, key=str):
        res["issues"].append(f"PY_ONLY_VIEW:{v}")
    ok_all = True
    for r in regs:
        vc = r["view"]
        pv = pyv.get(vc)
        d = {"view": vc}
        if pv is None:
            d["missing_in_python"] = True
            ok_all = False
            res["views"].append(d)
            continue
        d["rule_ok"] = pv.rule_name == r["code"]
        d["level_ok"] = r["level"] is not None and int(r["level"]) == pv.execute_level
        orgs = stored["org"].get(vc, [])
        org_val = next((o[1] for o in orgs if o[0] == r["code"]), orgs[0][1] if orgs else None)
        d["org_ok"] = same(pv.varchar002, org_val) if orgs else None
        if orgs and not d["org_ok"]:
            d["org_ws_ok"] = same_ws(pv.varchar002, org_val)
            d["org_diff"] = first_diff(pv.varchar002, org_val)
            if pattern_views is None:
                pg = PurposeGenerator(data, p, m, hints, tree=tree)
                pg.sentinel = True
                pattern_views = {v.view_code: v for v in pg.run().views}
            pat = pattern_views.get(vc)
            ov = org_val or ""
            if pat is not None and _wildcard_match(pat.varchar002, ov):
                d["org_class"] = "VALUES_ONLY"  # v1 copied substituted WHERE/HAVING text into the template
            elif pat is not None and _wildcard_match(pat.varchar002.replace(SEP_JOIN_AND, OLD_SEP_JOIN_AND), ov):
                d["org_class"] = "OLD_GENERATOR"
            elif missing_meta:
                d["org_class"] = "METADATA_DRIFT"
            elif OLD_SEP_JOIN_AND in ov and SEP_JOIN_AND not in ov:
                d["org_class"] = "OLD_GENERATOR_OTHER"  # an earlier version (before the 15/12/2025 JOIN rework)
            else:
                d["org_class"] = "STRUCTURE"
        g = stored["gen"].get(r["code"])
        cl = stored["clob"].get(r["code"])
        d["gen_ok"] = same(pv.varchar001, g) if g is not None else None
        if g is not None and not d["gen_ok"]:
            d["gen_ws_ok"] = same_ws(pv.varchar001, g)
            d["gen_diff"] = first_diff(pv.varchar001, g)
            if pattern_views is None:
                pg = PurposeGenerator(data, p, m, hints, tree=tree)
                pg.sentinel = True
                pattern_views = {v.view_code: v for v in pg.run().views}
            pat = pattern_views.get(vc)
            if pat is not None and _wildcard_match(pat.varchar001, g):
                d["gen_class"] = "VALUES_ONLY"  # same SQL, other keyword / DYNAMIC_SYSTEMVAR values at that time
            elif pat is not None and _wildcard_match(pat.varchar001.replace(SEP_JOIN_AND, OLD_SEP_JOIN_AND), g):
                d["gen_class"] = "OLD_GENERATOR"  # written by PR_ENGINE_CALCMAP_VIEW001 (menu 001), same logic
            elif cl is not None and not same(varchar_copy_safe(cl), g):
                d["gen_class"] = "GEN_REWRITTEN"  # ALLTB_CODE2VARCHAR001 no longer equals the CLOB written with it
            elif missing_meta:
                d["gen_class"] = "METADATA_DRIFT"  # an input table/view has no columns today (dropped / invalid)
            elif OLD_SEP_JOIN_AND in g and SEP_JOIN_AND not in g:
                d["gen_class"] = "OLD_GENERATOR_OTHER"
            else:
                d["gen_class"] = "STRUCTURE"
        d["clob_ok"] = same(pv.clob001, cl) if cl is not None else None
        if cl is not None and not d["clob_ok"] and pattern_views is not None and vc in pattern_views:
            if _wildcard_match(pattern_views[vc].clob001, cl):
                d["clob_class"] = "VALUES_ONLY"
        for k in ("rule_ok", "level_ok", "org_ok", "gen_ok", "clob_ok"):
            if d.get(k) is False:
                ok_all = False
        res["views"].append(d)
    stale = (res["calcmap_edited_after_gen"] or res.get("tree_matches_calcmap") is False
             or any(v.get("missing_in_python") for v in res["views"]) or bool(res["issues"]))
    res["stale"] = stale
    drift = ("VALUES_ONLY", "GEN_REWRITTEN", "OLD_GENERATOR")
    explained = drift + ("METADATA_DRIFT", "OLD_GENERATOR_OTHER")
    live = [v for v in res["views"] if not v.get("missing_in_python")]

    def ok_with(v, allowed):
        return (v.get("rule_ok") and v.get("level_ok")
                and (v.get("org_ok") is not False or v.get("org_class") in allowed)
                and (v.get("gen_ok") is not False or v.get("gen_class") in allowed)
                and (v.get("clob_ok") is not False or v.get("clob_class") == "VALUES_ONLY" or v.get("gen_class") in allowed))

    clean = not any(v.get("missing_in_python") for v in res["views"]) and not res["issues"]
    # counterfactual: input tables that are not in VW_GET_DES_METADATA today (ALLTB_DEF_TABLEMAP is re-synced) but
    # exist. If generating as if they were in it reproduces the stored SQL, the difference is that membership only.
    not_des = sorted(t for t in tables if t not in data.des_tables and data.table_columns(t))
    if clean and not ok_all and not_des and not all(ok_with(v, drift) for v in live):
        saved = set(data.des_tables)
        try:
            data.des_tables.update(not_des)
            cf = compare_purpose(data, stored, p, mode, use_stored_tree)
        finally:
            data.des_tables.clear()
            data.des_tables.update(saved)
        if cf.get("category") in ("EXACT", "EXACT_BUT_DRIFT"):
            res["category"] = "DES_METADATA_DRIFT"
            res["des_metadata_tables"] = not_des[:10]
            return res
    if clean and not ok_all and not all(ok_with(v, drift) for v in live) and not mode:
        # counterfactual 2: the December 2025 procedure (alias lookup without FIELD_SEQ)
        if m == "v1":
            cf = compare_purpose(data, stored, p, "v0", use_stored_tree)
            if cf.get("category") in ("EXACT", "EXACT_BUT_DRIFT"):
                res["category"] = "OLD_VERSION_V0"
                return res
        # counterfactual 3: columns whose type is UNDEFINED today (views recreated without resolvable types) were DATE
        undef = {t: cols for t in tables for cols in [data.table_columns(t)] if any(dt_ == "UNDEFINED" for _, dt_, _ in cols)}
        if undef:
            saved = {t: list(cols) for t, cols in undef.items()}
            try:
                for t, cols in undef.items():
                    data.columns[t] = [(cn, "DATE" if dt_ == "UNDEFINED" else dt_, cid) for cn, dt_, cid in cols]
                cf = compare_purpose(data, stored, p, m, use_stored_tree)
            finally:
                data.columns.update(saved)
            if cf.get("category") in ("EXACT", "EXACT_BUT_DRIFT"):
                res["category"] = "UNDEFINED_TYPE_DRIFT"
                res["undefined_type_tables"] = sorted(undef)[:10]
                return res
    if out.error:
        res["category"] = "PY_ERROR"
    elif ok_all and clean:
        res["category"] = "EXACT"
    elif clean and all(ok_with(v, drift) for v in live):
        res["category"] = "EXACT_BUT_DRIFT"  # every difference is a value of that time, a rewrite or menu 001
    elif stale:
        res["category"] = "STALE"  # calcmap changed after the stored run: the stored SQL describes another calcmap
    elif clean and all(ok_with(v, explained) for v in live):
        res["category"] = "EXPLAINED"  # an older generator version, or input tables that no longer have columns
    else:
        res["category"] = "DIFF"
    return res


def varchar_copy_safe(clob: Optional[str]) -> str:
    from .viewgen import varchar_copy
    return varchar_copy(clob or "")


def run_diff(cur, purposes: Optional[List[str]] = None, limit: int = 0, mode: Optional[str] = None,
             out_path: Optional[str] = None, progress: bool = True) -> dict:
    t0 = time.time()
    data = GenData(cur)
    data.load_all()
    allp = sorted(p for p in data.calc_by_purpose if p)
    if purposes:
        want = set(purposes)
        allp = [p for p in allp if p in want]
    if limit:
        allp = allp[:limit]
    stored = load_stored(cur, allp)
    if progress:
        print(f"loaded in {time.time() - t0:.1f}s: {len(allp)} purposes, {len(data.columns)} tables with columns")
    results = []
    cats = collections.Counter()
    cats_fresh = collections.Counter()
    field_fail = collections.Counter()
    for i, p in enumerate(allp, 1):
        try:
            r = compare_purpose(data, stored, p, mode)
        except Exception as e:  # noqa: BLE001 - a crash is a port bug: report it, keep going
            r = {"purpose": p, "category": "PY_CRASH", "error": f"{type(e).__name__}: {e}"}
        results.append(r)
        cats[r["category"]] += 1
        if not r.get("calcmap_edited_after_gen"):
            cats_fresh[r["category"]] += 1
        for v in r.get("views", []):
            for k in ("rule_ok", "level_ok", "org_ok", "gen_ok", "clob_ok"):
                if v.get(k) is False:
                    field_fail[k] += 1
                    if k in ("org_ok", "gen_ok") and v.get(k.replace("_ok", "_ws_ok")):
                        field_fail[k.replace("_ok", "_ws_only")] += 1
            if v.get("missing_in_python"):
                field_fail["missing_in_python"] += 1
            if v.get("gen_class"):
                field_fail["gen_class:" + v["gen_class"]] += 1
        if progress and (i % 1000 == 0 or i == len(allp)):
            print(f"  [{i}/{len(allp)}] {dict(cats)}")
    summary = {
        "purposes": len(allp),
        "categories": dict(cats),
        "categories_calcmap_unchanged": dict(cats_fresh),
        "field_failures": dict(field_fail),
        "modes": dict(collections.Counter(r.get("mode") for r in results)),
        "elapsed_sec": round(time.time() - t0, 1),
    }
    if out_path:
        with open(out_path, "w", encoding="utf-8") as f:
            json.dump({"summary": summary, "results": results}, f, ensure_ascii=False, indent=1, default=str)
    return summary
