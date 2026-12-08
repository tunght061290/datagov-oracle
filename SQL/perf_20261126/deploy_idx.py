"""2026-11-26 read-path indexes for the workspace pages (measured on staging + 204, see ops/README.md "Hiệu năng 26/11").

    venv31317\\Scripts\\python.exe SQL\\perf_20261126\\deploy_idx.py bench      # measure only
    venv31317\\Scripts\\python.exe SQL\\perf_20261126\\deploy_idx.py deploy     # bench, create indexes + stats, bench
    venv31317\\Scripts\\python.exe SQL\\perf_20261126\\deploy_idx.py rollback   # drop the indexes again

The Java workspace looks columns and dictionary rows up by UPPER(name); none of these tables had an index on that
expression, so every asset / data-tab / column-editor open scanned them:
  ALLTB_DEF_ALLTABLES001 (1.16 M rows) UPPER(TABLE_CODE)   - table(), rows(), preview(): 300 ms ADMIN, ~590 ms via the role view
  DICT_COLUMNS001        (156 k rows)  UPPER(TARGET_TABLE) - assetDetail(), suggest(), column editor
  (DS_PII_SCAN_RESULTS UPPER(FQN), 47 ms: FQN is too long for an index key - ORA-01450 - not indexed)
Function-based indexes change no result, only the plan. Built ONLINE (no DML lock). Connection: ora2sr.ini, same schema as the app.
"""
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent.parent / "service" / "Ora2SrCompiler"))
from cli import Config, ora_connect  # noqa: E402

INDEXES = [
    ("DG_IX_ALLTABLES_UTC", "ALLTB_DEF_ALLTABLES001", "UPPER(TABLE_CODE)"),
    ("DG_IX_DICTCOL_UTT", "DICT_COLUMNS001", "UPPER(TARGET_TABLE)"),
    # DS_PII_SCAN_RESULTS UPPER(FQN) (47 ms scan): FQN is too long for an index key (ORA-01450), left as is
]

BENCH = [
    ("asset columns, ADMIN", "SELECT FIELD_CODE, MAX(FIELD_DESC) FROM ALLTB_DEF_ALLTABLES001 WHERE UPPER(TABLE_CODE) IN (:a, :a) GROUP BY FIELD_CODE ORDER BY MIN(SEQ)"),
    ("asset columns, role", "SELECT FIELD_CODE, MAX(FIELD_DESC) FROM VWSEC_ONLYROLE_MENUFIELDS WHERE ROLE_CODE = 'VNPT_PARAM' AND UPPER(TABLE_CODE) IN (:a, :a) GROUP BY FIELD_CODE ORDER BY MIN(SEQ)"),
    ("dictionary columns", "SELECT COLUMN_NAME, MAX(DATA_TYPE) FROM DICT_COLUMNS001 WHERE UPPER(TARGET_TABLE) = :a GROUP BY COLUMN_NAME"),
    ("scanner findings", "SELECT COLUMN_NAME, MAX(PII_TAG) FROM DS_PII_SCAN_RESULTS WHERE UPPER(FQN) = :a GROUP BY COLUMN_NAME"),
    ("suggest columns", "SELECT COLUMN_NAME, MAX(COLUMN_DESC) FROM DICT_COLUMNS001 WHERE UPPER(TARGET_TABLE) = :a GROUP BY COLUMN_NAME"
                        " UNION SELECT FIELD_CODE, MAX(FIELD_DESC) FROM ALLTB_DEF_ALLTABLES001 WHERE TABLE_CODE = :a GROUP BY FIELD_CODE"),
]
SAMPLES = ["ONEBSS_ADMIN_NHANVIEN", "PARTB_MENUROLE_AUTHSTATUS001", "BILLING_BILLING_VNP_SERVICE"]


def bench(cur, label):
    print(f"--- {label}")
    for name, sql in BENCH:
        best = 1e9
        for a in SAMPLES:
            for _ in range(2):
                t = time.perf_counter()
                cur.execute(sql, a=a)
                cur.fetchall()
                best = min(best, time.perf_counter() - t)
        print(f"  {name:24s} {best * 1000:7.0f} ms (best of {len(SAMPLES) * 2})")


def existing(cur):
    cur.execute("SELECT INDEX_NAME FROM USER_INDEXES WHERE INDEX_NAME IN (" + ",".join("'" + i[0] + "'" for i in INDEXES) + ")")
    return {r[0] for r in cur}


def main(mode):
    c = ora_connect(Config())
    c.call_timeout = 900000
    cur = c.cursor()
    if mode == "bench":
        bench(cur, "now")
        return
    if mode == "rollback":
        for name in sorted(existing(cur)):
            cur.execute(f"DROP INDEX {name}")
            print("dropped", name)
        bench(cur, "after rollback")
        return
    bench(cur, "before")
    have = existing(cur)
    for name, table, expr in INDEXES:
        if name in have:
            print("exists ", name)
            continue
        t = time.perf_counter()
        cur.execute(f"CREATE INDEX {name} ON {table} ({expr}) ONLINE")
        # stats of the hidden virtual column, so the optimizer knows how selective the expression is
        cur.execute("BEGIN DBMS_STATS.GATHER_TABLE_STATS(USER, :t, method_opt => 'FOR ALL HIDDEN COLUMNS SIZE AUTO', cascade => TRUE, no_invalidate => FALSE); END;", t=table)
        print(f"created {name} on {table}({expr}) in {time.perf_counter() - t:.1f} s")
    bench(cur, "after")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "bench")
