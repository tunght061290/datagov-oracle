"""
fullrun_revert_failed.py - give back the last good generation to views whose regeneration failed in a bulk run (2026-11-19).

  python -I fullrun_revert_failed.py <state_dir> [--backup C:\app_datagov\backup\fullrun_20261119]
                                     [--since "2026-11-19 13:45"] [--execute]

When CREATE VIEW fails, the generator (PL/SQL and Python alike) has already replaced the view's text rows and marks
the registry 'ERROR:...'; the Oracle view itself stays as it was. For a view that the user regenerates from the UI this
is the right feedback. In a maintenance run nobody changed the calcmap: the failure comes from metadata that drifted
since the last generation (a dynamic variable removed or turned into an expression, a base table restructured), and
the view loses its 'Y' status (no dynamic-variable resync, convert-view refuses it, the UI shows ERROR).

This tool restores, from the pre-run backup, for every view that
  - has a registry row written since --since with VIEW_STATUS <> 'Y' ('ERROR:...' or 'O' from an interrupted run),
  - had VIEW_STATUS = 'Y' in the backup, and
  - whose Oracle view is still VALID (the last good version is intact),
the rows of the last good generation:
  PARGEN_AUTO_VIEW_REGISTRY001 (the view's row), ALLTB_CODE2CLOB, ALLTB_CODE2VARCHAR001 (by SQL_CODE),
  ALLTB_CODE2VARCHAR001_ORG (by VIEW_CODE); and for a purpose all of whose views are restored, LOG_ALIAS_MAP,
  LOG_ROOT_TABLE and PARGEN_TREE_ENGINE_CALC_MAP000ORG.
The current rows are saved first to <state_dir>/revert_<ts>/current_rows.jsonl.gz. Runs under the CALCMAP_GEN and
VIEW_CREATE leases. Afterwards `fullrun.py --phases D` converts the restored views again.
"""
from __future__ import annotations

import argparse
import collections
import datetime as dt
import gzip
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.stdout.reconfigure(encoding="utf-8")

from Ora2SrCompiler.cli import Config, ora_connect  # noqa: E402
from Ora2SrCompiler.convert import acquire_lock, release_lock  # noqa: E402

VIEW_TABLES = ("PARGEN_AUTO_VIEW_REGISTRY001", "ALLTB_CODE2CLOB", "ALLTB_CODE2VARCHAR001", "ALLTB_CODE2VARCHAR001_ORG")
PURPOSE_TABLES = ("LOG_ALIAS_MAP", "LOG_ROOT_TABLE", "PARGEN_TREE_ENGINE_CALC_MAP000ORG")


def rows(path: Path):
    with gzip.open(path, "rt", encoding="utf-8") as f:
        for ln in f:
            yield json.loads(ln)


def col_types(cur, table: str) -> dict:
    """Insertable columns and their types (GENERATED ALWAYS identity columns, e.g. LOG_ALIAS_MAP.LOG_ID, are left out)."""
    cur.execute("""SELECT c.COLUMN_NAME, c.DATA_TYPE FROM USER_TAB_COLUMNS c
                    WHERE c.TABLE_NAME = :1
                      AND NOT EXISTS (SELECT 1 FROM USER_TAB_IDENTITY_COLS i
                                       WHERE i.TABLE_NAME = c.TABLE_NAME AND i.COLUMN_NAME = c.COLUMN_NAME
                                         AND i.GENERATION_TYPE = 'ALWAYS')""", [table])
    return dict(cur.fetchall())


def _val(v, t: str):
    if v is None:
        return None
    if isinstance(v, str) and (t == "DATE" or t.startswith("TIMESTAMP")):
        return dt.datetime.fromisoformat(v)
    return v


def insert_rows(cur, table: str, types: dict, rs: list) -> None:
    import oracledb
    if not rs:
        return
    cols = [c for c in rs[0] if c in types]
    sql = f"INSERT INTO {table} ({', '.join(cols)}) VALUES ({', '.join(f':{i + 1}' for i in range(len(cols)))})"
    sizes = [oracledb.DB_TYPE_CLOB if types[c] == "CLOB" else (oracledb.DB_TYPE_TIMESTAMP if types[c].startswith("TIMESTAMP") else None)
             for c in cols]
    for r in rs:
        cur.setinputsizes(*sizes)
        cur.execute(sql, [_val(r.get(c), types[c]) for c in cols])


def fetch_dicts(cur, sql: str, params: list) -> list:
    cur.execute(sql, params)
    names = [d[0] for d in cur.description]
    out = []
    for r in cur.fetchall():
        out.append({n: (v.read() if hasattr(v, "read") else v.isoformat() if isinstance(v, (dt.datetime, dt.date)) else v)
                    for n, v in zip(names, r)})
    return out


def redo_purpose_logs(bdir: Path, result: Path, execute: bool) -> int:
    failed = [f.split(":", 1)[0].split(" ", 1)[1] for f in json.loads(result.read_text(encoding="utf-8"))["failed"]
              if f.startswith("purpose ")]
    print(f"purposes whose logs are restored again: {len(failed)}")
    if not execute:
        print("(dry-run)")
        return 0
    want = set(failed)
    conn = ora_connect(Config())
    cur = conn.cursor()
    types = {t: col_types(cur, t) for t in PURPOSE_TABLES}
    bk = {t: [r for r in rows(bdir / f"{t}.jsonl.gz") if r["PURPOSE_CODE"] in want] for t in PURPOSE_TABLES}
    lease = ora_connect(Config())
    acquire_lock(lease, 600, name="CALCMAP_GEN")
    errors = []
    try:
        for p in sorted(want):
            try:
                for t in PURPOSE_TABLES:
                    cur.execute(f"DELETE FROM {t} WHERE PURPOSE_CODE = :1", [p])
                    insert_rows(cur, t, types[t], [r for r in bk[t] if r["PURPOSE_CODE"] == p])
                conn.commit()
            except Exception as e:  # noqa: BLE001
                conn.rollback()
                errors.append(f"{p}: {str(e).splitlines()[0][:150]}")
    finally:
        release_lock(lease, "CALCMAP_GEN")
        lease.close()
        conn.close()
    print(json.dumps({"restored": len(want) - len(errors), "failed": errors}, ensure_ascii=False, indent=1))
    return 1 if errors else 0


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("state_dir")
    ap.add_argument("--backup", default=r"C:\app_datagov\backup\fullrun_20261119")
    ap.add_argument("--since", default="2026-11-19 13:45")
    ap.add_argument("--execute", action="store_true")
    ap.add_argument("--purpose-logs-of", help="result.json of an earlier run: redo only its failed purpose logs")
    a = ap.parse_args()
    if a.purpose_logs_of:
        return redo_purpose_logs(Path(a.backup), Path(a.purpose_logs_of), a.execute)
    bdir, sdir = Path(a.backup), Path(a.state_dir)
    since = dt.datetime.fromisoformat(a.since)

    conn = ora_connect(Config())
    conn.call_timeout = 600000
    cur = conn.cursor()
    cur.execute("""SELECT r.PURPOSE_CODE, r.VIEW_CODE, r.SQL_CODE, r.VIEW_STATUS, o.STATUS
                     FROM PARGEN_AUTO_VIEW_REGISTRY001 r
                     LEFT JOIN USER_OBJECTS o ON o.OBJECT_NAME = r.VIEW_CODE AND o.OBJECT_TYPE = 'VIEW'
                    WHERE r.MODULE_CODE = 'MATRIX' AND r.MYTIME >= :1 AND NVL(r.VIEW_STATUS, '-') <> 'Y'""", [since])
    now_bad = {(p, v): (code, st, ost) for p, v, code, st, ost in cur.fetchall()}
    cur.execute("SELECT PURPOSE_CODE, VIEW_CODE, VIEW_STATUS FROM PARGEN_AUTO_VIEW_REGISTRY001 WHERE MODULE_CODE = 'MATRIX'")
    reg_now_by_p = collections.defaultdict(list)
    for p, v, st in cur.fetchall():
        reg_now_by_p[p].append((v, st))

    breg = collections.defaultdict(list)
    for r in rows(bdir / "PARGEN_AUTO_VIEW_REGISTRY001.jsonl.gz"):
        if r.get("MODULE_CODE") == "MATRIX":
            breg[(r["PURPOSE_CODE"], r["VIEW_CODE"])].append(r)
    pick, skipped = {}, collections.Counter()
    for key, (code, st, ost) in now_bad.items():
        b = breg.get(key)
        if not b or not any(x.get("VIEW_STATUS") == "Y" for x in b):
            skipped["not Y before"] += 1
        elif ost != "VALID":
            skipped[f"oracle view now {ost}"] += 1
        else:
            pick[key] = b
    codes = {r["SQL_CODE"] for b in pick.values() for r in b if r.get("SQL_CODE")} | {now_bad[k][0] for k in pick if now_bad[k][0]}
    views = {k[1] for k in pick}
    full_purposes = {p for p in {k[0] for k in pick}
                     if all((p, v) in pick for v, _ in reg_now_by_p.get(p, []))}
    print(f"views to restore: {len(pick)} (skipped: {dict(skipped)}); purposes restored entirely: {len(full_purposes)}")
    for k in sorted(pick)[:15]:
        print(f"  {k[1]}: now {(now_bad[k][1] or '')[:70]}")
    if not a.execute:
        print("(dry-run)")
        conn.close()
        return 0

    bk = {
        "ALLTB_CODE2CLOB": [r for r in rows(bdir / "ALLTB_CODE2CLOB.jsonl.gz") if r["MYCODE"] in codes],
        "ALLTB_CODE2VARCHAR001": [r for r in rows(bdir / "ALLTB_CODE2VARCHAR001.jsonl.gz") if r["MYCODE"] in codes],
        "ALLTB_CODE2VARCHAR001_ORG": [r for r in rows(bdir / "ALLTB_CODE2VARCHAR001_ORG.jsonl.gz") if r["VIEW_CODE"] in views],
    }
    for t in PURPOSE_TABLES:
        bk[t] = [r for r in rows(bdir / f"{t}.jsonl.gz") if r["PURPOSE_CODE"] in full_purposes]
    types = {t: col_types(cur, t) for t in VIEW_TABLES + PURPOSE_TABLES}

    outdir = sdir / f"revert_{dt.datetime.now():%Y%m%d_%H%M%S}"
    outdir.mkdir(parents=True)
    lease = ora_connect(Config())
    for n in ("CALCMAP_GEN", "VIEW_CREATE"):
        acquire_lock(lease, 600, name=n)
    done, failed = 0, []
    try:
        with gzip.open(outdir / "current_rows.jsonl.gz", "wt", encoding="utf-8") as snap:
            def save(table, rs):
                for r in rs:
                    snap.write(json.dumps({"_table": table, **r}, ensure_ascii=False, default=str) + "\n")
            for (p, v), b in sorted(pick.items()):
                vcodes = {r["SQL_CODE"] for r in b if r.get("SQL_CODE")} | ({now_bad[(p, v)][0]} - {None})
                try:
                    cur_reg = fetch_dicts(cur, "SELECT * FROM PARGEN_AUTO_VIEW_REGISTRY001 WHERE MODULE_CODE = 'MATRIX' AND PURPOSE_CODE = :1 AND VIEW_CODE = :2", [p, v])
                    save("PARGEN_AUTO_VIEW_REGISTRY001", cur_reg)
                    cur.execute("DELETE FROM PARGEN_AUTO_VIEW_REGISTRY001 WHERE MODULE_CODE = 'MATRIX' AND PURPOSE_CODE = :1 AND VIEW_CODE = :2", [p, v])
                    insert_rows(cur, "PARGEN_AUTO_VIEW_REGISTRY001", types["PARGEN_AUTO_VIEW_REGISTRY001"], b)
                    for t in ("ALLTB_CODE2CLOB", "ALLTB_CODE2VARCHAR001"):
                        for c in vcodes:
                            save(t, fetch_dicts(cur, f"SELECT * FROM {t} WHERE MYCODE = :1", [c]))
                            cur.execute(f"DELETE FROM {t} WHERE MYCODE = :1", [c])
                            insert_rows(cur, t, types[t], [r for r in bk[t] if r["MYCODE"] == c])
                    save("ALLTB_CODE2VARCHAR001_ORG", fetch_dicts(cur, "SELECT * FROM ALLTB_CODE2VARCHAR001_ORG WHERE VIEW_CODE = :1", [v]))
                    cur.execute("DELETE FROM ALLTB_CODE2VARCHAR001_ORG WHERE VIEW_CODE = :1", [v])
                    insert_rows(cur, "ALLTB_CODE2VARCHAR001_ORG", types["ALLTB_CODE2VARCHAR001_ORG"],
                                [r for r in bk["ALLTB_CODE2VARCHAR001_ORG"] if r["VIEW_CODE"] == v])
                    conn.commit()
                    done += 1
                except Exception as e:  # noqa: BLE001
                    conn.rollback()
                    failed.append(f"{v}: {str(e).splitlines()[0][:200]}")
            for p in sorted(full_purposes):
                try:
                    for t in PURPOSE_TABLES:
                        save(t, fetch_dicts(cur, f"SELECT * FROM {t} WHERE PURPOSE_CODE = :1", [p]))
                        cur.execute(f"DELETE FROM {t} WHERE PURPOSE_CODE = :1", [p])
                        insert_rows(cur, t, types[t], [r for r in bk[t] if r["PURPOSE_CODE"] == p])
                    conn.commit()
                except Exception as e:  # noqa: BLE001
                    conn.rollback()
                    failed.append(f"purpose {p}: {str(e).splitlines()[0][:200]}")
    finally:
        for n in ("CALCMAP_GEN", "VIEW_CREATE"):
            release_lock(lease, n)
        lease.close()
    res = {"restored_views": done, "restored_purposes_logs": len(full_purposes), "failed": failed,
           "views": sorted(v for _, v in pick), "skipped": dict(skipped)}
    (outdir / "result.json").write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")
    print(json.dumps({k: v for k, v in res.items() if k != "views"}, ensure_ascii=False, indent=1))
    print(f"current rows saved in {outdir}")
    conn.close()
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
