"""
Unit tests for executor.py (StarRocks load = StateInsertData port) and fullrun.State. No database:
    python tests/test_executor.py
"""
from __future__ import annotations

import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
sys.stdout.reconfigure(encoding="utf-8")

from Ora2SrCompiler import executor as ex  # noqa: E402

passed = 0


def check(name, cond, detail=""):
    global passed
    assert cond, f"{name} FAILED {detail}"
    passed += 1
    print(f"  ok  {name}")


class FakeCursor:
    """Records statements; answers information_schema lookups from `tables`."""

    def __init__(self, tables=()):
        self.tables = set(tables)
        self.sql = []
        self._row = None

    def execute(self, sql, params=None):
        self.sql.append(sql)
        if "information_schema.TABLES" in sql:
            t = params[1]
            hit = next((x for x in self.tables if x.lower() == t.lower()), None)
            self._row = (hit,) if hit else None

    def fetchone(self):
        return self._row


def run_all_tests():
    print("executor.py unit tests")
    with tempfile.TemporaryDirectory() as d:
        p = Path(d) / "ParamJdbc.properties"
        p.write_text("# x\nstarrocks.sessionInitSql=SET time_zone = '+07:00', enable_recursive_cte = true\nother=1\n", encoding="utf-8")
        check("INIT_SQL_FROM_PROPERTIES", ex.session_init_sql(str(p)) == "SET time_zone = '+07:00', enable_recursive_cte = true")
        check("INIT_SQL_DEFAULT", ex.session_init_sql(str(Path(d) / "missing.properties")) == ex.DEFAULT_INIT_SQL)

    # existing table: CTAS into __STG then SWAP (the live table keeps its real case-sensitive name)
    c = FakeCursor(tables={"TBENGEN_01"})
    t = ex.atomic_publish(c, "db", "tbengen_01", " SELECT 1 X ")
    check("PUBLISH_TARGET_REAL_NAME", t == "TBENGEN_01")
    check("PUBLISH_SWAP", any("SWAP WITH `TBENGEN_01__STG`" in s for s in c.sql) and c.sql[-1].startswith("DROP TABLE IF EXISTS `db`.`TBENGEN_01__STG`"))
    check("PUBLISH_CTAS_WRAPS", any("CREATE TABLE `db`.`TBENGEN_01__STG` AS SELECT * FROM ( SELECT 1 X ) AS `_atomic_src`" in s for s in c.sql))
    # new table: CTAS into __STG then RENAME
    c = FakeCursor()
    t = ex.atomic_publish(c, "db", "TBENGEN_02", "SELECT 1")
    check("PUBLISH_NEW_RENAME", t == "TBENGEN_02" and c.sql[-1] == "ALTER TABLE `db`.`TBENGEN_02__STG` RENAME `TBENGEN_02`")

    # CTAS refused because a column keeps an aggregate type: explicit staging table, strings widened, key = first
    # key-eligible column, then INSERT ... SELECT
    class AggCursor(FakeCursor):
        def execute(self, sql, params=None):
            if sql.startswith("CREATE TABLE") and " AS SELECT " in sql:
                self.sql.append(sql)
                raise RuntimeError("(1064, 'Getting analyzing error. Detail message: DUP_KEYS table should not specify aggregate type for non-key column[ma_dv].')")
            super().execute(sql, params)

        def fetchall(self):
            return [("amount", "double"), ("ma_dv", "varchar(1)"), ("level_", "tinyint(4)")]

    c = AggCursor()
    t = ex.atomic_publish(c, "db", "TBENGEN_03", "SELECT 1")
    ddl = next(s for s in c.sql if s.startswith("CREATE TABLE `db`.`TBENGEN_03__STG` ("))
    check("FALLBACK_DDL", "`ma_dv` varchar(65533) NULL" in ddl and "DUPLICATE KEY(`ma_dv`)" in ddl and "DISTRIBUTED BY RANDOM" in ddl, ddl)
    check("FALLBACK_INSERT", any(s.startswith("INSERT INTO `db`.`TBENGEN_03__STG` SELECT * FROM ( SELECT 1 )") for s in c.sql))
    check("FALLBACK_TEMP_VIEW_DROPPED", sum(1 for s in c.sql if s.startswith("DROP VIEW IF EXISTS `db`.`TBENGEN_03__STG__V`")) == 2)
    check("FALLBACK_RENAME", t == "TBENGEN_03" and c.sql[-1] == "ALTER TABLE `db`.`TBENGEN_03__STG` RENAME `TBENGEN_03`")

    class OtherErr(FakeCursor):
        def execute(self, sql, params=None):
            if sql.startswith("CREATE TABLE") and " AS SELECT " in sql:
                raise RuntimeError("Unknown column x")
            super().execute(sql, params)
    try:
        ex.atomic_publish(OtherErr(), "db", "T", "SELECT 1")
        check("OTHER_ERRORS_RAISE", False)
    except RuntimeError:
        check("OTHER_ERRORS_RAISE", True)

    # dynamic variables (catalog.py): MySQL date formats with literal digits, TO_CHAR scan with nested calls
    from Ora2SrCompiler.catalog import _quote_format_digits as qfd, lake_expr_to_oracle
    check("FMT_DIGITS_QUOTED", qfd("TO_CHAR(X, 'YYYYMM01')") == "TO_CHAR(X, 'YYYYMM\"01\"')")
    check("FMT_HH24_KEPT", qfd("TO_CHAR(SYSDATE, 'YYYYMMDD HH24:MI')") == "TO_CHAR(SYSDATE, 'YYYYMMDD HH24:MI')")
    check("FMT_NESTED", qfd("NVL(TO_CHAR(F(G(1,2),'x'), 'MM01'), '0')") == "NVL(TO_CHAR(F(G(1,2),'x'), 'MM\"01\"'), '0')")
    check("FMT_LAKE_EXPR", lake_expr_to_oracle("DATE_FORMAT(DATE_ADD(TO_DATE(20261118,'YYYYMMDD'), INTERVAL -1 MONTH), '%Y%m01')")
          .endswith("'YYYYMM\"01\"')"))

    from Ora2SrCompiler.fullrun import State
    with tempfile.TemporaryDirectory() as d:
        st = State(Path(d))
        st.set_view("VW_A", convert="VERIFIED")
        st.set_purpose("P", gen="DONE")
        st.save()
        st.events.close()
        st2 = State(Path(d))
        check("STATE_RESUMES", st2.data["views"]["VW_A"]["convert"] == "VERIFIED" and st2.data["purposes"]["P"]["gen"] == "DONE")
        st2.events.close()
    print(f"\nALL {passed} EXECUTOR TESTS PASSED")


if __name__ == "__main__":
    run_all_tests()
