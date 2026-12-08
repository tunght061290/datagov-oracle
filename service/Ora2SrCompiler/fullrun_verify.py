"""
Read-only end-state check of every destination view of PARATB_ENGINE_CALCMAP001 after a full run.
  python -I fullrun_verify.py <state_dir> [--since "2026-11-19 13:45"] [--backup C:\app_datagov\backup\fullrun_20261119]
Writes <state_dir>/verify_views.csv and verify_summary.json. With the pre-run backup, every view also gets its state
before the run (Oracle view status, active artifact) and the summary counts the transitions (improved / regressed).
"""
from __future__ import annotations

import argparse
import collections
import csv
import datetime as dt
import gzip
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.stdout.reconfigure(encoding="utf-8")

from Ora2SrCompiler.cli import Config, ora_connect, sr_connect  # noqa: E402
from Ora2SrCompiler.convert import CalcmapGraph  # noqa: E402


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("state_dir")
    ap.add_argument("--since", default=None)
    ap.add_argument("--backup", default=r"C:\app_datagov\backup\fullrun_20261119")
    args = ap.parse_args()
    out = Path(args.state_dir)
    since = dt.datetime.fromisoformat(args.since) if args.since else None
    cfg = Config()
    conn = ora_connect(cfg)
    conn.call_timeout = 600000
    cur = conn.cursor()
    cur.execute("SET TRANSACTION READ ONLY")
    g = CalcmapGraph.load(cur)
    views = sorted(g.rows_by_dest)
    q = lambda s: (cur.execute(s), cur.fetchall())[1]  # noqa: E731
    ora_view = {n: (st, ddl) for n, st, ddl in q("SELECT OBJECT_NAME, STATUS, LAST_DDL_TIME FROM USER_OBJECTS WHERE OBJECT_TYPE = 'VIEW'")}
    reg = {}
    for vc, st, mt in q("SELECT VIEW_CODE, VIEW_STATUS, MYTIME FROM PARGEN_AUTO_VIEW_REGISTRY001 WHERE MODULE_CODE = 'MATRIX' ORDER BY MYTIME NULLS FIRST"):
        reg[(vc or "").strip().upper()] = (st, mt)
    art = {vc: (st, rc, cut, ca) for vc, st, rc, cut, ca in q("SELECT VIEW_CODE, STATUS, REASON_CODE, CUTOVER_FLAG, CREATED_AT FROM SR_ARTIFACT WHERE IS_ACTIVE = 'Y'")}
    conv = {vc: (nt, it) for vc, nt, it in q("SELECT VIEW_CODE, NAME_TABLE, IS_TABLE FROM TBL_CONVERTED_SS001")}
    exposed = {vc for (vc,) in q("SELECT VIEW_CODE FROM VW_TBL_CONVERTED_SS001 WHERE SQL_SINGLESTORE IS NOT NULL")}
    loadlog = {vc: (st, cnt, t) for vc, st, cnt, t in q("SELECT VIEW_CODE, STATUS, TABLE_COUNT, INSERT_TIME FROM TBL_INSERT_COUNT_LOG")}
    conn.rollback()
    conn.close()
    sr = sr_connect(cfg)
    scur = sr.cursor()
    scur.execute("SELECT UPPER(TABLE_NAME), TABLE_ROWS, UPDATE_TIME FROM information_schema.tables WHERE TABLE_SCHEMA = %s AND TABLE_TYPE = 'BASE TABLE'", (cfg.sr_db,))
    srt = {t: (rows, ut) for t, rows, ut in scur.fetchall()}
    sr.close()

    def bk(name):
        p = Path(args.backup) / name
        if not p.exists():
            return []
        with gzip.open(p, "rt", encoding="utf-8") as f:
            return [json.loads(x) for x in f]
    ora_before = {r["OBJECT_NAME"]: r["STATUS"] for r in bk("VIEW_STATUS.jsonl.gz")}
    art_before = {}
    for r in bk("SR_ARTIFACT_ACTIVE.jsonl.gz"):
        art_before[(r.get("VIEW_CODE") or "").upper()] = (r.get("STATUS"), r.get("CUTOVER_FLAG"))

    rows = []
    c = collections.Counter()
    for v in views:
        st_o, ddl = ora_view.get(v, (None, None))
        rs, rmt = reg.get(v, (None, None))
        a = art.get(v)
        nt, it = conv.get(v, (None, None))
        ll = loadlog.get(v)
        sr_has = bool(nt) and nt.upper() in srt
        loaded_now = bool(ll and ll[0] == "SUCCESS" and (since is None or (ll[2] and ll[2] >= since)))
        ok = bool(st_o == "VALID" and a and a[0] == "VERIFIED" and a[2] == "Y" and v in exposed and sr_has and loaded_now)
        ab = art_before.get(v)
        ok_before = bool(ora_before.get(v) == "VALID" and ab and ab[0] == "VERIFIED" and ab[1] == "Y")
        ok_after = bool(st_o == "VALID" and a and a[0] == "VERIFIED" and a[2] == "Y")
        regen_now = bool(ddl and since and ddl >= since)
        row = {"view": v, "height": g.height(v), "oracle_view": st_o, "regenerated": regen_now,
               "registry": (rs or "")[:60], "artifact": a[0] if a else None, "reason": (a[1] if a else None),
               "cutover": a[2] if a else None, "exposed_to_executor": v in exposed, "tbengen": nt,
               "sr_table_exists": sr_has, "load": ll[0] if ll else None, "rows": ll[1] if ll else None,
               "loaded_this_run": loaded_now, "END_TO_END_OK": ok,
               "oracle_view_before": ora_before.get(v), "artifact_before": ab[0] if ab else None,
               "transition": ("KEPT_OK" if ok_before and ok_after else "IMPROVED" if ok_after else
                              "REGRESSED" if ok_before else "STILL_NOT_OK")}
        rows.append(row)
        c["views"] += 1
        c["END_TO_END_OK"] += ok
        c["oracle_view_VALID"] += st_o == "VALID"
        c["registry_Y"] += rs == "Y"
        c["artifact_VERIFIED_cutover"] += bool(a and a[0] == "VERIFIED" and a[2] == "Y")
        c["exposed_to_executor"] += v in exposed
        c["sr_table_exists"] += sr_has
        c["loaded_this_run"] += loaded_now
        c["regenerated_this_run"] += regen_now
    with open(out / "verify_views.csv", "w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        w.writeheader()
        w.writerows(rows)
    reasons = collections.Counter((r["reason"] or "-").split(":")[0] for r in rows if r["artifact"] != "VERIFIED")
    summary = {"counts": dict(c), "artifact_status": dict(collections.Counter(r["artifact"] for r in rows)),
               "not_verified_reasons": dict(reasons.most_common(25)),
               "registry_status": dict(collections.Counter(("ERROR" if (r["registry"] or "").startswith("ERROR") else r["registry"]) for r in rows)),
               "load_status": dict(collections.Counter(r["load"] for r in rows)),
               "transition_vs_backup": dict(collections.Counter(r["transition"] for r in rows)),
               "regressed": [r["view"] for r in rows if r["transition"] == "REGRESSED"][:200]}
    (out / "verify_summary.json").write_text(json.dumps(summary, ensure_ascii=False, indent=1), encoding="utf-8")
    print(json.dumps(summary, ensure_ascii=False, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main())
