"""
Deploy / roll back the 2026-11-19 additions on Oracle 204 (StarRocks environment only).

  python -I deploy_plsql_v3.py                     # dry run: lists the statements, executes nothing
  python -I deploy_plsql_v3.py --execute           # backup -> 09 (freshness guard) + 10 (generation queue)
  python -I deploy_plsql_v3.py --execute --only 09 # just one of them
  python -I deploy_plsql_v3.py --rollback --execute --backup backup_db_<ts>   # restore what that run saved

09_VW_TBL_CONVERTED_SS001_FRESHNESS.sql  the executor only gets SR SQL compiled after the view's last generation
10_ENGINE_GEN_QUEUE.sql                  ENGINE_SWITCH + ENGINE_GEN_REQUEST + PR_GENVIEWCODE_JOB001 with the switch
                                         (VIEW_GENERATOR = 'PLSQL' after deploy: behaviour unchanged until flipped)
After the deploy the script checks USER_ERRORS and that VW_TBL_CONVERTED_SS001 still returns the same views with SQL.
"""
from __future__ import annotations

import argparse
import datetime as dt
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1]))
sys.path.insert(0, str(HERE))
sys.stdout.reconfigure(encoding="utf-8")

from Ora2SrCompiler.cli import Config, ora_connect  # noqa: E402
from deploy_plsql_v2 import run_file  # noqa: E402

FILES = {"09": "09_VW_TBL_CONVERTED_SS001_FRESHNESS.sql", "10": "10_ENGINE_GEN_QUEUE.sql", "11": "11_PR_ENGINE_CALCMAP_VIEW001_NEW_V3.sql"}


def views_with_sql(cur) -> set:
    cur.execute("SELECT VIEW_CODE FROM VW_TBL_CONVERTED_SS001 WHERE SQL_SINGLESTORE IS NOT NULL")
    return {r[0] for r in cur.fetchall()}


def backup(cur, out: Path) -> None:
    out.mkdir(parents=True, exist_ok=True)
    cur.execute("SELECT TEXT FROM USER_VIEWS WHERE VIEW_NAME = 'VW_TBL_CONVERTED_SS001'")
    r = cur.fetchone()
    if r:
        (out / "VW_TBL_CONVERTED_SS001.sql").write_text("CREATE OR REPLACE VIEW VW_TBL_CONVERTED_SS001 AS\n" + r[0].rstrip() + ";\n",
                                                       encoding="utf-8")
    cur.execute("SELECT TEXT FROM USER_SOURCE WHERE NAME = 'PR_GENVIEWCODE_JOB001' ORDER BY LINE")
    src = "".join(x[0] or "" for x in cur.fetchall())
    if src:
        (out / "PR_GENVIEWCODE_JOB001.sql").write_text("CREATE OR REPLACE " + src.rstrip() + "\n/\n", encoding="utf-8")
    cur.execute("SELECT TEXT FROM USER_SOURCE WHERE NAME = 'PR_ENGINE_CALCMAP_VIEW001_NEW' ORDER BY LINE")
    src = "".join(x[0] or "" for x in cur.fetchall())
    if src:
        (out / "PR_ENGINE_CALCMAP_VIEW001_NEW.sql").write_text("CREATE OR REPLACE " + src.rstrip() + "\n/\n", encoding="utf-8")
    print(f"backup written to {out}")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--execute", action="store_true")
    ap.add_argument("--only", choices=sorted(FILES), default=None)
    ap.add_argument("--rollback", action="store_true")
    ap.add_argument("--backup", default=None, help="backup folder to restore with --rollback")
    ap.add_argument("--config", default=None)
    args = ap.parse_args()
    conn = ora_connect(Config(args.config))
    conn.call_timeout = 600000
    cur = conn.cursor()
    try:
        before = views_with_sql(cur)
        if args.rollback:
            if not args.backup:
                raise SystemExit("--rollback needs --backup <folder>")
            for f in ("VW_TBL_CONVERTED_SS001.sql", "PR_GENVIEWCODE_JOB001.sql", "PR_ENGINE_CALCMAP_VIEW001_NEW.sql"):
                p = HERE / args.backup / f
                if p.exists():
                    print(f"== restore {f}")
                    run_file(cur, p, args.execute)
        else:
            if args.execute:
                backup(cur, HERE / f"backup_db_{dt.datetime.now():%Y%m%d_%H%M%S}")
            for key in ([args.only] if args.only else sorted(FILES)):
                print(f"== {FILES[key]}")
                run_file(cur, HERE / FILES[key], args.execute)
        if not args.execute:
            print("dry run only; add --execute to apply")
            return 0
        conn.commit()
        cur.execute("SELECT NAME, TYPE, LINE, TEXT FROM USER_ERRORS WHERE NAME IN ('PR_GENVIEWCODE_JOB001', 'VW_TBL_CONVERTED_SS001', 'PR_ENGINE_CALCMAP_VIEW001_NEW')")
        errs = cur.fetchall()
        for e in errs:
            print("  ERROR", e)
        after = views_with_sql(cur)
        print(f"views with StarRocks SQL: before={len(before)} after={len(after)} lost={sorted(before - after)[:20]}")
        ok = not errs
        print("RESULT:", "OK" if ok else "ERRORS (see above); consider --rollback")
        return 0 if ok else 1
    finally:
        conn.close()


if __name__ == "__main__":
    sys.exit(main())
