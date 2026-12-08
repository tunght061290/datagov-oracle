"""
Classify the views a full run could not (re)create, against the backup taken before the run.
  python -I fullrun_errors.py <state_dir> <backup_dir>
Classes:
  SAME_SQL_WAS_VALID    the generated SQL equals the stored one and the old view was VALID: a source table/view
                        changed since (the PL/SQL generator would fail the same way); the old view is still in place
  SAME_SQL_WAS_INVALID  same SQL, and the old view was already INVALID / missing: never worked
  SQL_CHANGED           the generated SQL differs from the stored one (calcmap edited, metadata drift, version)
  NO_STORED_SQL         nothing stored before (view generated for the first time)
"""
from __future__ import annotations

import collections
import gzip
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.stdout.reconfigure(encoding="utf-8")

from Ora2SrCompiler.cli import Config, ora_connect  # noqa: E402


def rows(path: Path):
    with gzip.open(path, "rt", encoding="utf-8") as f:
        for line in f:
            yield json.loads(line)


def main() -> int:
    state_dir, backup = Path(sys.argv[1]), Path(sys.argv[2])
    last = {}
    for line in open(state_dir / "events.jsonl", encoding="utf-8"):
        e = json.loads(line)
        if "purpose" in e:
            last[e["purpose"]] = e
    failed = {(p, v): err for p, e in last.items() for v, (st, err) in (e.get("views") or {}).items() if st != "CREATED"}
    old_status = {r["OBJECT_NAME"]: r["STATUS"] for r in rows(backup / "VIEW_STATUS.jsonl.gz")}
    old_reg = {}
    for r in rows(backup / "PARGEN_AUTO_VIEW_REGISTRY001.jsonl.gz"):
        old_reg[r["VIEW_CODE"]] = r["SQL_CODE"]
    want = {old_reg.get(v) for _, v in failed} - {None}
    old_gen = {r["MYCODE"]: r["MYVALUE"] for r in rows(backup / "ALLTB_CODE2VARCHAR001.jsonl.gz") if r["MYCODE"] in want}
    conn = ora_connect(Config())
    cur = conn.cursor()
    cur.execute("SET TRANSACTION READ ONLY")
    out = collections.Counter()
    by_err = collections.defaultdict(collections.Counter)
    detail = []
    for (p, v), err in sorted(failed.items()):
        cur.execute("SELECT MYVALUE FROM ALLTB_CODE2VARCHAR001 WHERE MYCODE = (SELECT SQL_CODE FROM PARGEN_AUTO_VIEW_REGISTRY001 "
                    "WHERE VIEW_CODE = :1 AND MODULE_CODE = 'MATRIX' AND ROWNUM = 1)", [v])
        r = cur.fetchone()
        new_sql = r[0] if r else None
        prev = old_gen.get(old_reg.get(v))
        if prev is None:
            cls = "NO_STORED_SQL"
        elif (new_sql or "").strip() == (prev or "").strip():
            cls = "SAME_SQL_WAS_VALID" if old_status.get(v) == "VALID" else "SAME_SQL_WAS_INVALID"
        else:
            cls = "SQL_CHANGED"
        code = re.sub(r'"[^"]*"', '"x"', (err or "")[:60])
        out[cls] += 1
        by_err[cls][code] += 1
        detail.append({"purpose": p, "view": v, "class": cls, "error": err, "old_view_status": old_status.get(v)})
    conn.rollback()
    conn.close()
    (state_dir / "gen_errors.json").write_text(json.dumps({"counts": out, "by_error": by_err, "views": detail},
                                                          ensure_ascii=False, indent=1, default=dict), encoding="utf-8")
    print(json.dumps({"failed_views": len(failed), "classes": out, "by_error": {k: dict(v.most_common(6)) for k, v in by_err.items()}},
                     ensure_ascii=False, indent=1, default=dict))
    return 0


if __name__ == "__main__":
    sys.exit(main())
