import sys, json
sys.path.insert(0, r"C:\app_datagov\service")
from Ora2SrCompiler.cli import Config, ora_connect, sr_connect
cfg = Config(); o = ora_connect(cfg); o.call_timeout = 120000; c = o.cursor()
mode = sys.argv[1] if len(sys.argv) > 1 else "check"
c.execute("SELECT TABLE_NAME, NUM_ROWS FROM USER_TABLES WHERE TABLE_NAME LIKE 'TBENGEN%' ORDER BY 1")
tabs = c.fetchall()
print("oracle TBENGEN tables:", len(tabs))
rows = {}
for t, _ in tabs:
    c.execute(f'SELECT COUNT(*) FROM "{t}"'); rows[t] = c.fetchone()[0]
print("non-empty:", {t: n for t, n in rows.items() if n})
c.execute("""SELECT NAME, TYPE, REFERENCED_NAME FROM USER_DEPENDENCIES WHERE REFERENCED_NAME LIKE 'TBENGEN%' AND REFERENCED_TYPE = 'TABLE'
             ORDER BY 1""")
deps = c.fetchall()
print("dependent objects:", len(deps))
for d in deps[:40]:
    print("  ", d)
c.execute("SELECT SYNONYM_NAME, TABLE_NAME FROM USER_SYNONYMS WHERE TABLE_NAME LIKE 'TBENGEN%'")
print("synonyms:", c.fetchall()[:20])
c.execute("SELECT COUNT(*) FROM USER_CONSTRAINTS WHERE R_CONSTRAINT_NAME IN (SELECT CONSTRAINT_NAME FROM USER_CONSTRAINTS WHERE TABLE_NAME LIKE 'TBENGEN%')")
print("FKs pointing at them:", c.fetchone()[0])
sr = sr_connect(cfg).cursor()
sr.execute("SELECT COUNT(*) FROM information_schema.tables WHERE TABLE_SCHEMA='vnptraw_daily' AND UPPER(TABLE_NAME) LIKE 'TBENGEN%'")
print("starrocks TBENGEN tables:", sr.fetchone()[0])
if mode == "drop":
    nonempty = [t for t, n in rows.items() if n]
    if nonempty:
        print("REFUSING: non-empty tables", nonempty); sys.exit(1)
    done = []
    for t, _ in tabs:
        c.execute(f'DROP TABLE "{t}"')   # no PURGE: FLASHBACK TABLE ... TO BEFORE DROP can restore
        done.append(t)
    print("dropped (recycle bin, restorable):", len(done))
    json.dump(done, open(sys.argv[2], "w"))
    c.execute("SELECT COUNT(*) FROM USER_OBJECTS WHERE STATUS = 'INVALID'"); print("invalid objects now:", c.fetchone()[0])
