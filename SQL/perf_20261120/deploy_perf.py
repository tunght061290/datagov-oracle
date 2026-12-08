"""Deploy / roll back the 2026-11-20 SELECT-path performance fix and measure it.

    venv313\\Scripts\\python.exe SQL\\perf_20261120\\deploy_perf.py bench      # measure only
    venv313\\Scripts\\python.exe SQL\\perf_20261120\\deploy_perf.py deploy     # bench, deploy 01+02, bench
    venv313\\Scripts\\python.exe SQL\\perf_20261120\\deploy_perf.py rollback   # restore backup/ versions

The benchmark calls PR_CRUD_HANDLER001 exactly like Java does (SELECT action, read-only queries the app itself
runs: Node's 5-minute SEC_PERM_TABLES refresh and opening PARTB_STATIC_ALLCODES, > 32 KB result).
Connection: Ora2SrCompiler ora2sr.ini ([oracle] dsn), same schema as the app.
"""
import json
import statistics
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent.parent / "service" / "Ora2SrCompiler"))
import oracledb  # noqa: E402
from cli import Config, ora_connect  # noqa: E402

OBJECTS = [("PR_QUERY_FRJSON009", "02_PR_QUERY_FRJSON009.sql"), ("PR_CRUD_HANDLER001", "01_PR_CRUD_HANDLER001.sql")]


def payload(table, select, paging=" "):
    user = {"User": "%", "TableName": table, "SocketChannel": "Data", "MyAction": "SELECT",
            "SpecialMission": "PerfBench", "SpecialMessage": {}}
    return json.dumps({"UserData": user, "ActionArray": [
        {"Select": select, "Where": " ", "GroupBy": " ", "Having": " ", "OrderBy": " ", "Paging": paging}]})


CASES = {
    "SEC_PERM_TABLES (small)": payload(
        "C##DATADMIN.SEC_PERM_TABLES",
        "SELECT cast('  ' as varchar2(100)) myrowid, SCOPE_CODE, TABLE_NAME FROM C##DATADMIN.SEC_PERM_TABLES"),
    "PARTB_STATIC_ALLCODES (4k rows)": payload(
        "PARTB_STATIC_ALLCODES", "SELECT cast('  ' as varchar2(100)) myrowid, a.* FROM PARTB_STATIC_ALLCODES a",
        " OFFSET 0 ROWS FETCH NEXT 10000 ROWS ONLY "),
}


def call_handler(cur, body):
    out = cur.var(oracledb.DB_TYPE_CLOB)
    t = time.perf_counter()
    cur.callproc("PR_CRUD_HANDLER001", ["SELECT", body, out])
    clob = out.getvalue()
    text = clob.read() if clob is not None else ""
    return (time.perf_counter() - t) * 1000, len(text)


def bench(conn, label, runs=5):
    cur = conn.cursor()
    print(f"-- benchmark {label}")
    result = {}
    for name, body in CASES.items():
        call_handler(cur, body)  # warm-up (parse, buffer cache)
        times, size = [], 0
        for _ in range(runs):
            ms, size = call_handler(cur, body)
            times.append(ms)
        result[name] = statistics.median(times)
        print(f"   {name:34s} median {result[name]:8.1f} ms  (min {min(times):.1f}, max {max(times):.1f}) "
              f"result {size / 1024:.1f} KB")
    return result


def ddl_from_file(path):
    text = path.read_text(encoding="utf-8").replace("\r\n", "\n").rstrip()
    if text.endswith("/"):
        text = text[:-1].rstrip()
    return text


def deploy(conn, files):
    cur = conn.cursor()
    cur.execute("ALTER SESSION SET ddl_lock_timeout = 60")
    for name, path in files:
        t = time.perf_counter()
        cur.execute(ddl_from_file(path))
        cur.execute("SELECT status FROM user_objects WHERE object_name = :n AND object_type = 'PROCEDURE'", n=name)
        status = cur.fetchone()[0]
        cur.execute("SELECT line, position, text FROM user_errors WHERE name = :n ORDER BY sequence", n=name)
        errs = cur.fetchall()
        print(f"   {name}: {status} in {(time.perf_counter() - t) * 1000:.0f} ms", errs or "")
        if status != "VALID":
            raise SystemExit(f"{name} is {status}: {errs} -- run 'rollback'")
    # make sure the dependent handler is compiled now, not on the next user request
    cur.execute("ALTER PROCEDURE PR_CRUD_HANDLER001 COMPILE")


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else "bench"
    conn = ora_connect(Config())
    conn.call_timeout = 120000
    if mode == "bench":
        bench(conn, "current")
    elif mode == "deploy":
        before = bench(conn, "BEFORE")
        print("-- deploy")
        deploy(conn, [(n, HERE / f) for n, f in OBJECTS])
        after = bench(conn, "AFTER")
        for k in CASES:
            print(f"   {k:34s} {before[k]:8.1f} -> {after[k]:8.1f} ms  (x{before[k] / max(after[k], 0.1):.1f})")
    elif mode == "rollback":
        print("-- rollback to backup/")
        deploy(conn, [(n, HERE / "backup" / f"{n}.sql") for n, _ in OBJECTS])
        bench(conn, "after rollback")
    else:
        raise SystemExit(__doc__)
    conn.close()


if __name__ == "__main__":
    main()
