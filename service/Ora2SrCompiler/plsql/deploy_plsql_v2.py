"""
Deploy / roll back the v2 view-generation PL/SQL on Oracle 204 (StarRocks environment only).

  python -I deploy_plsql_v2.py                 # dry run: shows what would be executed, executes nothing
  python -I deploy_plsql_v2.py --execute       # backup current source -> deploy 01..07 -> check USER_ERRORS
  python -I deploy_plsql_v2.py --execute --with-view   # also 08_VW_TBL_CONVERTED_SS001 (only after compile-batch v2.1, see README)
  python -I deploy_plsql_v2.py --rollback --execute    # restore backup_db_20261118/*.sql (+ the view)

Credentials: same ora2sr.ini / ORA2SR_* env as cli.py.
"""
from __future__ import annotations

import argparse
import datetime as dt
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1]))
sys.stdout.reconfigure(encoding="utf-8")

from Ora2SrCompiler.cli import Config, ora_connect  # noqa: E402

V2_FILES = [
    "01_ENGINE_RUN_LOCK.sql",
    "02_FN_STANDARD_SELECT001.sql",
    "03_FN_ADD_ALIAS.sql",
    "04_FN_GET_SELECT002.sql",
    "05_PR_ENGINE_CALCMAP_VIEW001_NEW.sql",
    "06_PR_ENGINE_GENENGINECALCRUN001.sql",
    "07_PR_CONVERT_ORA_SS_002.sql",
]
VIEW_FILE = "08_VW_TBL_CONVERTED_SS001.sql"
OBJECTS = [
    "FN_STANDARD_SELECT001", "FN_STANDARD_SELECT001_ORG", "FN_ADD_ALIAS", "FN_GET_SELECT002",
    "PR_ENGINE_CALCMAP_VIEW001_NEW", "PR_ENGINE_GENENGINECALCRUN001", "PR_CONVERT_ORA_SS_002",
    "PR_ENGINE_LOCK_ACQUIRE", "PR_ENGINE_LOCK_RELEASE",
]


def split_statements(text: str):
    """PL/SQL units end with a line containing only '/'; plain SQL statements end with ';' (outside PL/SQL)."""
    stmts, buf, in_plsql = [], [], False
    for line in text.splitlines():
        s = line.strip()
        if not buf and (not s or s.startswith("--")):
            continue
        if not buf and re.match(r"(?i)^CREATE\s+OR\s+REPLACE\s+(PROCEDURE|FUNCTION|PACKAGE|TRIGGER)", s):
            in_plsql = True
        if in_plsql:
            if s == "/":
                stmts.append("\n".join(buf).strip())
                buf, in_plsql = [], False
            else:
                buf.append(line)
            continue
        buf.append(line)
        if s.endswith(";"):
            stmt = "\n".join(buf).strip()
            stmts.append(stmt[:-1].strip())
            buf = []
    if buf and "".join(buf).strip():
        stmts.append("\n".join(buf).strip().rstrip(";"))
    return stmts


def backup_current(cur, out_dir: Path) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    for name in OBJECTS:
        cur.execute("SELECT TEXT FROM USER_SOURCE WHERE NAME = :1 ORDER BY TYPE, LINE", [name])
        src = "".join(r[0] or "" for r in cur.fetchall())
        if src:
            (out_dir / f"{name}.sql").write_text("CREATE OR REPLACE " + src.rstrip() + "\n/\n", encoding="utf-8")
    cur.execute("SELECT TEXT FROM USER_VIEWS WHERE VIEW_NAME = 'VW_TBL_CONVERTED_SS001'")
    r = cur.fetchone()
    if r:
        (out_dir / "VW_TBL_CONVERTED_SS001.view.sql").write_text(r[0], encoding="utf-8")
    print(f"backup written to {out_dir}")


def run_file(cur, path: Path, execute: bool) -> None:
    for stmt in split_statements(path.read_text(encoding="utf-8")):
        head = " ".join(stmt.split())[:110]
        if not execute:
            print(f"  [dry-run] {head}")
            continue
        try:
            cur.execute(stmt)
            print(f"  OK  {head}")
        except Exception as e:  # noqa: BLE001
            msg = str(e)
            if "ORA-00955" in msg or "ORA-00001" in msg:  # table / lock rows already exist
                print(f"  SKIP (exists) {head}")
                continue
            raise


def check_errors(cur) -> bool:
    cur.execute(
        "SELECT NAME, TYPE, LINE, POSITION, TEXT FROM USER_ERRORS WHERE NAME IN (" + ",".join(f"'{o}'" for o in OBJECTS) + ") ORDER BY NAME, SEQUENCE"
    )
    errs = cur.fetchall()
    for e in errs:
        print(f"  ERROR {e[0]} {e[1]} {e[2]}:{e[3]} {e[4].strip()}")
    cur.execute("SELECT OBJECT_NAME, STATUS FROM USER_OBJECTS WHERE OBJECT_NAME IN (" + ",".join(f"'{o}'" for o in OBJECTS) + ") AND OBJECT_TYPE IN ('PROCEDURE','FUNCTION')")
    for name, status in cur.fetchall():
        print(f"  {status:8} {name}")
    return not errs


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--execute", action="store_true", help="really run (default: dry run)")
    ap.add_argument("--with-view", action="store_true", help="also deploy 08_VW_TBL_CONVERTED_SS001.sql")
    ap.add_argument("--rollback", action="store_true", help="restore backup_db_20261118")
    ap.add_argument("--config", default=None)
    args = ap.parse_args()

    conn = ora_connect(Config(args.config))
    cur = conn.cursor()
    try:
        if args.rollback:
            files = [HERE / "backup_db_20261118" / f"{o}.sql" for o in OBJECTS if (HERE / "backup_db_20261118" / f"{o}.sql").exists()]
            for f in files:
                print(f"== {f.name}")
                run_file(cur, f, args.execute)
            view_bk = HERE / "backup_db_20261118" / "VW_TBL_CONVERTED_SS001.view.sql"
            if view_bk.exists():
                stmt = "CREATE OR REPLACE VIEW VW_TBL_CONVERTED_SS001 AS\n" + view_bk.read_text(encoding="utf-8")
                print("== VW_TBL_CONVERTED_SS001 (restore)")
                if args.execute:
                    cur.execute(stmt)
        else:
            if args.execute:
                backup_current(cur, HERE / f"backup_db_{dt.datetime.now():%Y%m%d_%H%M%S}")
            for name in V2_FILES + ([VIEW_FILE] if args.with_view else []):
                print(f"== {name}")
                run_file(cur, HERE / name, args.execute)
        if args.execute:
            conn.commit()
            ok = check_errors(cur)
            print("RESULT:", "compiled without errors" if ok else "COMPILATION ERRORS (see above); consider --rollback")
            return 0 if ok else 1
        print("dry run only; add --execute to apply")
        return 0
    finally:
        conn.close()


if __name__ == "__main__":
    sys.exit(main())
