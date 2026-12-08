"""
Unit tests for convert.py (Python replacement of PR_CONVERT_ORA_SS_002 / GENTREEDYN / PR_CONVERT_SS001 / LAKEDYN
on the StarRocks path). No database needed:  python tests/test_convert.py
"""
from __future__ import annotations

import datetime as dt
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
sys.stdout.reconfigure(encoding="utf-8")

from Ora2SrCompiler.convert import (  # noqa: E402
    CalcmapGraph,
    ConvertedRow,
    build_converted_row,
    create_table_sql,
    diff_converted,
    formula_tables,
    is_valid_view_code,
    plan_tbengen,
    resolve_name_table,
    ui_tree_job,
)

# (PURPOSE_CODE, MYID, DESTINATION_VIEW, TABLE_FROM, TABLE_TO, FIELD_FORMULA-if-SELECT..FROM)
ROWS = [
    ("P1", 10, "VW_1", "DB_T1", None, None),
    ("P1", 11, "VW_1", "DB_T1", "DUAL", None),
    ("P2", 3, "VW_2", "VW_1", "DB_T2", None),
    ("P2", 21, " vw_2 ", "VW_1", None, None),  # untrimmed / lower case spelling of the same view
    ("P3", 30, "VW_3", "DB_T3", None, "(SELECT MAX(X) FROM VW_2 A\n JOIN\tSCH.DB_T4 B ON A.ID = B.ID)"),
    ("P4", 40, "VW_4", "VW_5", None, None),
    ("P5", 50, "VW_5", "VW_4", None, None),  # cycle VW_4 <-> VW_5
    ("PX", 60, "VW_X", "DB_T1", None, None),
    ("px", 61, "VW_X", "DB_T1", None, None),  # two purposes differing only by case
]

passed = 0


def check(name, cond, detail=""):
    global passed
    assert cond, f"{name} FAILED {detail}"
    passed += 1
    print(f"  ok  {name}")


def run_all_tests():
    print("convert.py unit tests")
    # formula_tables: the PL/SQL regex (FROM|JOIN)\s+([A-Z0-9_.]+) on the upper-cased, de-tabbed formula
    check("FT_BASIC", formula_tables("(select a from db_x x join sch.db_y y on 1=1)") == ["DB_X", "DB_Y"])
    check("FT_NO_SELECT", formula_tables("NVL(A.X, 0) + B.Y") == [])
    check("FT_NEWLINE_TAB", formula_tables("SELECT 1 FROM\n\tDB_Z") == ["DB_Z"])
    check("FT_NONE", formula_tables(None) == [])

    g = CalcmapGraph(ROWS)
    check("G_PURPOSES", g.purposes("VW_2") == ["P2"], g.purposes("VW_2"))
    check("G_DOUBLE_PURPOSE_CASE", g.purposes("VW_X") == ["PX", "px"])
    check("G_CHILDREN", g.children("VW_3") == {"DB_T3", "VW_2", "DB_T4"}, g.children("VW_3"))
    check("G_CHILDREN_NO_DUAL", "DUAL" not in g.children("VW_1"))
    check("G_HEIGHT_BASE", g.height("DB_T1") == 0)
    check("G_HEIGHT_1", g.height("VW_1") == 1)
    check("G_HEIGHT_2", g.height(" vw_2 ") == 2)
    check("G_HEIGHT_FORMULA", g.height("VW_3") == 3, g.height("VW_3"))
    h4 = g.height("VW_4")
    check("G_CYCLE_TERMINATES", h4 >= 1 and g.cycles, (h4, g.cycles))
    check("G_PURPOSE_ORDER_BY_MYID", [r.myid for r in g.rows_by_purpose["P2"]] == ["3", "21"])

    # plan_tbengen = PR_ENGINE_MAPTABLEDYN001_PARAM: FROM, TO, DEST of every row that has no LISTDYN entry yet
    plan = plan_tbengen(g, "P1", {"DB_T1": [(1, "DB_T1", "TBENGEN_0000000001")]})
    check("TB_PLAN_NAMES", [(a.engine_table_name, a.engine_table_type) for a in plan] == [("VW_1", "DEST"), ("DUAL", "TO")],
          [(a.engine_table_name, a.engine_table_type) for a in plan])
    check("TB_PLAN_DUAL", [a.is_dual for a in plan] == [False, True])
    plan2 = plan_tbengen(g, "P2", {})
    check("TB_PLAN_DEDUP_TRIM", [a.engine_table_name for a in plan2] == ["VW_1", "DB_T2", "VW_2"],
          [a.engine_table_name for a in plan2])
    check("TB_PLAN_NOTHING", plan_tbengen(g, "P1", {"DB_T1": [1], "VW_1": [1], "DUAL": [1]}) == [])

    # resolve_name_table: TBL_CONVERTED_SS001.NAME_TABLE wins (the catalog maps consumers with it)
    ld = {"VW_1": [(5, "VW_1", "TBENGEN_A"), (2, " VW_1", "TBENGEN_B")]}
    check("NT_CONVERTED_WINS", resolve_name_table("VW_1", "tbengen_c ", ld) == "TBENGEN_C")
    check("NT_LISTDYN_FIRST", resolve_name_table("VW_1", None, ld) == "TBENGEN_A")
    check("NT_MISSING", resolve_name_table("VW_9", None, ld) is None)

    # TBL_CONVERTED_SS001 row
    check("CTS_FORMAT", create_table_sql("TBENGEN_1", "VW_x") == "CREATE TABLE  TBENGEN_1 AS SELECT * FROM  VW_X")
    w = []
    r = build_converted_row("VW_1", "TBENGEN_1", 2, "  SELECT 1 FROM DUAL \n", "SELECT 1", False, None, w)
    check("ROW_UNVERIFIED_NO_SQL", r.sql_singlestore is None and r.final_sql_code == "SELECT 1 FROM DUAL" and not w)
    r = build_converted_row("VW_1", "TBENGEN_1", 2, "SELECT 1", "SELECT 'Đ'" + " " * 31995, True, None, w)
    check("ROW_TOO_LONG_BYTES", r.sql_singlestore is None and any("SQL_SINGLESTORE" in x for x in w), w)
    w = []
    r = build_converted_row("VW_1", "TBENGEN_1", 2, "SELECT 1", "SELECT 1", True, None, w)
    check("ROW_VERIFIED_SQL", r.sql_singlestore == "SELECT 1" and not w)

    t = dt.datetime(2026, 11, 19, 9, 0, 0)
    new = ConvertedRow(2, "VW_1", "TBENGEN_1", create_table_sql("TBENGEN_1", "VW_1"), "S", "S", t)
    old = {"mylevel": 2, "name_table": "TBENGEN_1", "create_table_sql": new.create_table_sql,
           "created_view_date": t.replace(microsecond=660000), "has_sql": 1}
    check("DIFF_SAME_SECOND", diff_converted(old, new) == {}, diff_converted(old, new))
    old["mylevel"] = 1
    check("DIFF_MYLEVEL", diff_converted(old, new) == {"mylevel": ("1", "2")})
    check("DIFF_INSERT", diff_converted(None, new) == {"_row": ("missing", "insert")})

    # job action interpolation
    check("VC_NATIONAL_OK", is_valid_view_code("VW_MASTER_HH_CTHD_STG_TB_CTHĐ_HVC_TMP"))
    check("VC_QUOTE_REJECTED", not is_valid_view_code("VW_X'); DROP TABLE T; --"))
    check("VC_SPACE_REJECTED", not is_valid_view_code("VW X"))
    job, action = ui_tree_job("VW_1")
    check("JOB_TEXT", job == "JOBGENTREE_VW_1" and action == "BEGIN PR_INSERT_LISTTREE_VIEW_ONE('VW_1'); END;")
    try:
        ui_tree_job("VW_1'")
        check("JOB_REJECTS_QUOTE", False)
    except ValueError:
        check("JOB_REJECTS_QUOTE", True)

    print(f"\nALL {passed} CONVERT TESTS PASSED")


if __name__ == "__main__":
    run_all_tests()
