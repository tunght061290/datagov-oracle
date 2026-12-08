"""
fullrun_rootcause.py - why each destination view did not end "VERIFIED + loaded", traced to its root view (read-only).

  python -I fullrun_rootcause.py <state_dir> [--backup C:\app_datagov\backup\fullrun_20261119]

For every view of the calcmap that is not OK at the end of the run:
  cause       its own reason (convert status + reason, or the registry error of its regeneration)
  root        the view where the problem starts: a view failing only because a child view "has errors" (ORA-04063)
              or a child is not loaded points to that child, recursively
  root_class  what is wrong at the root:
                DYNVAR_UNDEFINED     the generated SQL keeps an @@VAR@@ that PARTB_STATIC_ALLCODES no longer defines
                DYNVAR_EXPRESSION    an expression-valued variable lands inside quotes ('TO_CHAR(SYSDATE ...)')
                COLUMN_REMOVED       ORA-00904 on a column that a child placeholder had before the run (the child,
                                     or its base table, lost it: data-model drift)
                REGEN_<ORA-xxxxx>    any other CREATE VIEW error of the regenerated SQL
                SR_TYPE_MISMATCH     G2: StarRocks types differ from the Oracle contract
                UNSUPPORTED_<rule>   construct the compiler does not translate (CONNECT BY ...)
                SKIPPED_ORPHAN_LOCK  not regenerated: objects pinned by orphaned Oracle sessions
                ... (other convert reasons as they are)
  before      whether the view was OK before the run (backup: VALID Oracle view + active VERIFIED/cutover artifact)
Writes <state_dir>/rootcause_views.csv and rootcause_summary.json.
"""
from __future__ import annotations

import argparse
import collections
import csv
import gzip
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.stdout.reconfigure(encoding="utf-8")

from Ora2SrCompiler.cli import Config, ora_connect  # noqa: E402
from Ora2SrCompiler.convert import CalcmapGraph  # noqa: E402
from Ora2SrCompiler.fullrun_reset import replay  # noqa: E402

_HAS_ERRORS = re.compile(r'view "(?:[^"]+)\.([^"]+)" has errors')
_INVALID_ID = re.compile(r'ORA-00904: (?:"[^"]+"\.)?"([^"]+)": invalid identifier')
_VAR = re.compile(r"@@[A-Z0-9_]+@@", re.I)
_QUOTED_EXPR = re.compile(r"'[^']*\b(?:TO_CHAR|TO_DATE|SYSDATE|NOW|INTERVAL|CAST)\b", re.I)


def rows(path: Path):
    with gzip.open(path, "rt", encoding="utf-8") as f:
        for ln in f:
            yield json.loads(ln)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("state_dir")
    ap.add_argument("--backup", default=r"C:\app_datagov\backup\fullrun_20261119")
    a = ap.parse_args()
    sdir, bdir = Path(a.state_dir), Path(a.backup)
    st = replay(sdir)
    V, P = st["views"], st["purposes"]

    ora_before = {r["OBJECT_NAME"]: r["STATUS"] for r in rows(bdir / "VIEW_STATUS.jsonl.gz")}
    art_before = {(r["VIEW_CODE"] or "").upper(): (r["STATUS"], r["CUTOVER_FLAG"]) for r in rows(bdir / "SR_ARTIFACT_ACTIVE.jsonl.gz")}
    ph_before = collections.defaultdict(set)
    for r in rows(bdir / "TBENGEN_PLACEHOLDER_COLUMNS.jsonl.gz"):
        ph_before[r["TABLE_NAME"]].add(r["COLUMN_NAME"])

    conn = ora_connect(Config())
    conn.call_timeout = 600000
    cur = conn.cursor()
    cur.execute("SET TRANSACTION READ ONLY")
    g = CalcmapGraph.load(cur)
    cur.execute("SELECT OBJECT_NAME, STATUS FROM USER_OBJECTS WHERE OBJECT_TYPE = 'VIEW'")
    ora_now = dict(cur.fetchall())
    cur.execute("""SELECT UPPER(TRIM(r.VIEW_CODE)), r.VIEW_STATUS, c.MYVALUE FROM PARGEN_AUTO_VIEW_REGISTRY001 r
                     LEFT JOIN ALLTB_CODE2VARCHAR001 c ON c.MYCODE = r.SQL_CODE WHERE r.MODULE_CODE = 'MATRIX'""")
    reg = {v: (s, sql) for v, s, sql in cur.fetchall()}
    cur.execute("SELECT LOV_CODE FROM PARTB_STATIC_ALLCODES WHERE PURPOSE_CODE = 'DYNAMIC_SYSTEMVAR'")
    defined_vars = {(r[0] or "").upper() for r in cur.fetchall()}
    cur.execute("SELECT UPPER(TRIM(ENGINE_TABLE_NAME)), NAME_TABLE FROM PARGENTB_TABLE_LISTDYN001 WHERE NAME_TABLE IS NOT NULL")
    tbengen = {}
    for e, n in cur.fetchall():
        tbengen.setdefault(e, n)
    cur.execute("SELECT TABLE_NAME, COLUMN_NAME FROM USER_TAB_COLUMNS WHERE TABLE_NAME LIKE 'TBENGEN%'")
    ph_now = collections.defaultdict(set)
    for t, c in cur.fetchall():
        ph_now[t].add(c)
    conn.rollback()
    conn.close()

    skipped = {v.upper() for p, s in P.items() if s.get("gen") == "SKIPPED_ORPHAN_LOCK"
               for r in g.rows_by_purpose.get(p, []) for v in [r.dest]}

    def ok(v):
        s = V.get(v, {})
        return s.get("convert") == "VERIFIED" and s.get("load") == "SUCCESS"

    def own(v) -> tuple:
        """(cause, child the problem comes from or None)."""
        s = V.get(v, {})
        conv, reason, detail = s.get("convert"), s.get("reason") or "", s.get("detail") or ""
        rs, sql = reg.get(v, (None, None))
        if conv == "VERIFIED" and s.get("load") != "SUCCESS":
            le = s.get("load_error") or ""
            m = re.search(r"TBENGEN_\w+", le)
            return f"LOAD_FAIL: {le[:90]}", None
        if conv == "FAILED" and "ORA-04063" in detail:
            m = _HAS_ERRORS.search(detail)
            return "CHILD_HAS_ERRORS", (m.group(1).upper() if m else None)
        if conv == "BLOCKED" and reason == "VIEW_STATUS_NOT_Y":
            if v in skipped or (rs == "O"):
                return "SKIPPED_ORPHAN_LOCK", None
            err = (rs or "")[6:] if (rs or "").startswith("ERROR:") else (rs or "")
            if "ORA-04063" in err:
                m = _HAS_ERRORS.search(err)
                return "CHILD_HAS_ERRORS", (m.group(1).upper() if m else None)
            return f"REGEN:{err[:120]}", None
        if conv is None:
            return ("SKIPPED_ORPHAN_LOCK" if v in skipped else "NOT_PROCESSED"), None
        return f"{conv}:{reason}:{detail[:100]}", None

    def classify(v, cause) -> str:
        if cause.startswith("REGEN:"):
            err = cause[6:]
            rs, sql = reg.get(v, (None, None))
            sql = sql or ""
            undefined = [x for x in set(_VAR.findall(sql)) if x.upper() not in defined_vars]
            if undefined:
                return "DYNVAR_UNDEFINED"
            if ("ORA-00907" in err or "ORA-00936" in err or "ORA-01858" in err) and _QUOTED_EXPR.search(sql):
                return "DYNVAR_EXPRESSION"
            m = _INVALID_ID.search(err)
            if m:
                col = m.group(1).upper()
                for c in g.children(v):
                    n = tbengen.get(c)
                    if n and col in ph_before.get(n, set()) and col not in ph_now.get(n, set()):
                        return "COLUMN_REMOVED"
            code = re.search(r"ORA-\d{5}", err)
            return f"REGEN_{code.group(0) if code else 'ERR'}"
        if cause.startswith("FAILED:G2_CONTRACT_MISMATCH"):
            return "SR_TYPE_MISMATCH"
        if cause.startswith("UNSUPPORTED:"):
            return "UNSUPPORTED_" + cause.split(":")[1]
        if cause.startswith("LOAD_FAIL"):
            return "SR_LOAD_FAIL"
        return cause.split(":")[0] + ("_" + cause.split(":")[1] if cause.count(":") >= 1 and cause.split(":")[1] else "")

    out, memo = [], {}

    def root_of(v, depth=0):
        if v in memo:
            return memo[v]
        cause, child = own(v)
        if child and depth < 60 and child != v:
            r = root_of(child, depth + 1)
        else:
            r = (v, classify(v, cause))
        memo[v] = r
        return r

    views = sorted(g.rows_by_dest)
    for v in views:
        if ok(v):
            continue
        cause, child = own(v)
        rv, rc = root_of(v)
        ab = art_before.get(v)
        before_ok = bool(ora_before.get(v) == "VALID" and ab and ab[0] == "VERIFIED" and ab[1] == "Y")
        s = V.get(v, {})
        out.append({"view": v, "height": g.height(v), "convert": s.get("convert"), "load": s.get("load"),
                    "cause": cause[:200], "root_view": rv, "root_class": rc, "ok_before_run": before_ok,
                    "oracle_view_before": ora_before.get(v), "oracle_view_now": ora_now.get(v),
                    "loaded_with_previous_artifact": s.get("convert") != "VERIFIED" and s.get("load") == "SUCCESS"})
    if out:
        with open(sdir / "rootcause_views.csv", "w", newline="", encoding="utf-8-sig") as f:
            w = csv.DictWriter(f, fieldnames=list(out[0].keys()))
            w.writeheader()
            w.writerows(out)
    roots = collections.Counter(r["root_view"] for r in out)
    root_cls = {r["root_view"]: r["root_class"] for r in out}
    summary = {
        "views_total": len(views),
        "ok_verified_and_loaded": len(views) - len(out),
        "not_ok": len(out),
        "not_ok_but_loaded_with_previous_artifact": sum(r["loaded_with_previous_artifact"] for r in out),
        "by_root_class": dict(collections.Counter(r["root_class"] for r in out).most_common()),
        "regressed_by_root_class": dict(collections.Counter(r["root_class"] for r in out if r["ok_before_run"]).most_common()),
        "root_views": len(roots),
        "top_root_views": [(v, root_cls[v], n) for v, n in roots.most_common(40)],
    }
    (sdir / "rootcause_summary.json").write_text(json.dumps(summary, ensure_ascii=False, indent=1), encoding="utf-8")
    print(json.dumps({k: v for k, v in summary.items() if k != "top_root_views"}, ensure_ascii=False, indent=1))
    for v, c, n in summary["top_root_views"][:20]:
        print(f"  {n:4d}  {c:22s} {v}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
