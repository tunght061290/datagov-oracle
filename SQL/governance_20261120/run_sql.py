"""Run a SQL*Plus-style script (blocks separated by a line with "/", or single statements ending with ";").
   venv313\\Scripts\\python.exe SQL\\governance_20261120\\run_sql.py SQL\\governance_20261120\\01_governance_ddl.sql
"""
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent.parent / "service" / "Ora2SrCompiler"))
from cli import Config, ora_connect  # noqa: E402


def _code(lines):
    """the lines without full-line comments"""
    return "\n".join(l for l in lines if not l.strip().startswith("--")).strip()


def statements(text):
    """Chunks are separated by lines containing only "/". A chunk whose code starts with DECLARE/BEGIN is one
    PL/SQL block; any other chunk is split into plain SQL statements at a ";" that ends a line."""
    chunks, buf = [], []
    for line in text.replace("\r\n", "\n").split("\n"):
        if line.strip() == "/":
            chunks.append(buf)
            buf = []
        else:
            buf.append(line)
    chunks.append(buf)
    for chunk in chunks:
        code = _code(chunk)
        if not code:
            continue
        if code.upper().startswith(("DECLARE", "BEGIN", "CREATE OR REPLACE")):
            # one PL/SQL unit: keep its text as written (comments inside a procedure stay in the stored source)
            lines = list(chunk)
            while lines and (not lines[0].strip() or lines[0].strip().startswith("--")):
                lines.pop(0)
            yield chr(10).join(lines).strip()
            continue
        stmt = []
        for line in code.split("\n"):
            stmt.append(line)
            if line.rstrip().endswith(";"):
                s = "\n".join(stmt).strip()[:-1].strip()
                if s:
                    yield s
                stmt = []
        if "\n".join(stmt).strip():
            yield "\n".join(stmt).strip()


def main(path):
    conn = ora_connect(Config())
    conn.call_timeout = 120000
    cur = conn.cursor()
    cur.execute("ALTER SESSION SET ddl_lock_timeout = 60")
    for i, st in enumerate(statements(Path(path).read_text(encoding="utf-8")), 1):
        first = " ".join(l for l in st.split("\n") if not l.strip().startswith("--"))[:90]
        if first.strip().upper() == "COMMIT":
            conn.commit()
            print(f"{i:2d} COMMIT")
            continue
        cur.execute(st)
        print(f"{i:2d} OK  {first}")
    conn.commit()


if __name__ == "__main__":
    main(sys.argv[1])
