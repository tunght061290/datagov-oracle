"""
placeholder_guard.py - check and repair the TBENGEN placeholder tables of the Oracle view chain (2026-11-19).

A parent view selects from the TBENGEN placeholder of each child view (FN_GET_SELECT002). If a placeholder is missing,
every parent that is regenerated fails with ORA-00942. The PL/SQL (and the first Python port) rebuilt a placeholder by
DROP then CREATE, so a failing CREATE (ORA-01723 / ORA-00902) lost it. viewcreate.rebuild_placeholder now builds under a
temporary name first; this module repairs what was lost before, and is run by fullrun after every height.

  python -I placeholder_guard.py [--backup <TBENGEN_PLACEHOLDER_COLUMNS.jsonl.gz>] [--execute]

Repair order for a placeholder that existed in the backup and is gone now:
  1. a stranded temporary table (<name>_N / <name>_TMP) is renamed back
  2. otherwise it is built from the current columns of its engine view, when the view is VALID
  3. otherwise it is built from the backup's columns (structure before the run)
Stranded temporary tables whose placeholder exists are dropped (they are empty CTAS WHERE 1=0 copies).
Dry-run (default) only prints the plan.
"""
from __future__ import annotations

import argparse
import collections
import gzip
import json
import re
import sys
from pathlib import Path
from typing import Dict, List, Optional, Tuple

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    from Ora2SrCompiler.viewcreate import placeholder_ddl_from_columns  # noqa: E402
else:
    from .viewcreate import placeholder_ddl_from_columns

DEFAULT_BACKUP = r"C:\app_datagov\backup\fullrun_20261119\TBENGEN_PLACEHOLDER_COLUMNS.jsonl.gz"
_TEMP_RE = re.compile(r"^(TBENGEN_\w+?)_(N|TMP)$")
_COLS = ("COLUMN_NAME", "DATA_TYPE", "DATA_LENGTH", "CHAR_LENGTH", "CHAR_USED", "DATA_PRECISION", "DATA_SCALE")


def load_backup(path: str) -> Dict[str, list]:
    by_table: Dict[str, list] = collections.defaultdict(list)
    with gzip.open(path, "rt", encoding="utf-8") as f:
        for ln in f:
            r = json.loads(ln)
            by_table[r["TABLE_NAME"]].append((r["COLUMN_ID"], tuple(r[c] for c in _COLS)))
    return {t: [c for _, c in sorted(cols)] for t, cols in by_table.items()}


def plan(conn, backup: Dict[str, list]) -> Tuple[List[tuple], List[str]]:
    """(repairs, temp tables to drop). A repair is (name, how, detail, columns-or-None).
    Placeholder names are TBENGEN_ + 10 digits (18 chars), so name[:26] + '_N' / '_TMP' keeps the full name."""
    cur = conn.cursor()
    cur.execute("SELECT TABLE_NAME FROM USER_TABLES WHERE TABLE_NAME LIKE 'TBENGEN%'")
    tables = {r[0] for r in cur.fetchall()}
    temps = {t: m.group(1) for t in tables if (m := _TEMP_RE.match(t))}
    stranded = {}
    for t in sorted(temps, key=lambda x: (not x.endswith("_N"), x)):   # prefer the newer _N build
        if temps[t] not in tables:
            stranded.setdefault(temps[t], t)
    cur.execute("SELECT NAME_TABLE, ENGINE_TABLE_NAME FROM PARGENTB_TABLE_LISTDYN001 WHERE NAME_TABLE IS NOT NULL")
    engine_of: Dict[str, str] = {}
    for n, e in cur.fetchall():
        engine_of.setdefault(n, e)
    repairs = []
    for n in sorted((set(backup) - tables) | set(stranded)):
        if n in stranded:
            repairs.append((n, "RENAME_TEMP", stranded[n], None))
            continue
        e = engine_of.get(n)
        cols: Optional[list] = None
        if e:
            cur.execute("SELECT STATUS FROM USER_OBJECTS WHERE OBJECT_NAME = :1 AND OBJECT_TYPE = 'VIEW'", [e])
            st = cur.fetchone()
            if st and st[0] == "VALID":
                cur.execute(f"SELECT {', '.join(_COLS)} FROM USER_TAB_COLUMNS WHERE TABLE_NAME = :1 ORDER BY COLUMN_ID", [e])
                cols = cur.fetchall()
                if not cols or any(c[1] == "UNDEFINED" for c in cols):
                    cols = None
        repairs.append((n, "FROM_VIEW", e, cols) if cols else (n, "FROM_BACKUP", e or "-", backup[n]))
    used = set(stranded.values())
    drop = sorted(t for t in temps if t not in used)
    return repairs, drop

def repair(conn, backup: Dict[str, list], execute: bool, log=print) -> dict:
    repairs, drop = plan(conn, backup)
    cur = conn.cursor()
    out = {"missing": len(repairs), "repaired": 0, "failed": [], "temps_dropped": 0}
    for n, how, detail, cols in repairs:
        sql = (f"ALTER TABLE {detail} RENAME TO {n}" if how == "RENAME_TEMP" else placeholder_ddl_from_columns(n, cols))
        log(f"  {'' if execute else '[plan] '}{n}: {how} ({detail})")
        if not execute:
            continue
        try:
            cur.execute(sql)
            out["repaired"] += 1
        except Exception as e:  # noqa: BLE001
            if how == "FROM_VIEW":   # the view's current types failed: fall back to the backup structure
                try:
                    cur.execute(placeholder_ddl_from_columns(n, backup[n]))
                    out["repaired"] += 1
                    continue
                except Exception as e2:  # noqa: BLE001
                    e = e2
            out["failed"].append(f"{n}: {str(e).splitlines()[0][:150]}")
    for t in drop:
        log(f"  {'' if execute else '[plan] '}DROP stranded {t}")
        if execute:
            try:
                cur.execute(f"DROP TABLE {t} PURGE")
                out["temps_dropped"] += 1
            except Exception as e:  # noqa: BLE001
                out["failed"].append(f"{t}: {str(e).splitlines()[0][:150]}")
    return out


def main() -> int:
    from Ora2SrCompiler.cli import Config, ora_connect
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser()
    ap.add_argument("--backup", default=DEFAULT_BACKUP)
    ap.add_argument("--execute", action="store_true")
    a = ap.parse_args()
    backup = load_backup(a.backup)
    conn = ora_connect(Config())
    conn.call_timeout = 120000
    try:
        res = repair(conn, backup, a.execute)
    finally:
        conn.close()
    print(json.dumps({"backup_placeholders": len(backup), **res}, ensure_ascii=False, indent=1))
    return 1 if res["failed"] else 0


if __name__ == "__main__":
    sys.exit(main())
