"""
Unit tests for viewgen.py (Python port of PR_ENGINE_CALCMAP_VIEW001_NEW). No database:  python tests/test_viewgen.py
The port itself is validated against the stored output of all 7,252 purposes by `cli.py gen-diff`.
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
sys.stdout.reconfigure(encoding="utf-8")

from Ora2SrCompiler import viewgen as vg  # noqa: E402
from Ora2SrCompiler.viewgen import CalcRow, GenData, GenError, PurposeGenerator  # noqa: E402

passed = 0


def check(name, cond, detail=""):
    global passed
    assert cond, f"{name} FAILED {detail}"
    passed += 1
    print(f"  ok  {name}")


def row(myid, seq, ftype, tfrom=None, tto=None, ffrom=None, fto=None, formula=None, dest="VW_P", purpose="P", alias=None):
    return CalcRow((0, 0, myid), myid, None, purpose, None, seq, ftype, alias, None, tfrom, tto, ffrom, fto, formula, None, dest)


def fake_data(rows, columns, keywords=(), sysvars=()):
    d = GenData(None)
    d.lov = [("SUM", 1), ("SELECT", 2), ("GROUP BY", 3), ("GROUPBY", 3), ("LEFT JOIN", 4), ("INNER JOIN", 4),
             ("WHERE", 6), ("HAVING", 7), ("ORDER BY", 7), ("UNION ALL", 8), ("UNIONALL", 8), ("UNION", 9)]
    d.keywords = list(keywords)
    d.sysvars = list(sysvars)
    d.columns = {t: [(c, dt, i + 1) for i, (c, dt) in enumerate(cols)] for t, cols in columns.items()}
    d.des_tables = set(columns)
    for r in rows:
        d.calc_by_purpose.setdefault(r.purpose_code, []).append(r)
    return d


def run_all_tests():
    print("viewgen.py unit tests")
    # Oracle semantics
    check("NUL_EMPTY", vg.nul("") is None and vg.nul(" ") == " ")
    check("TRIM_BLANK_IS_NULL", vg.o_trim("   ") is None and vg.o_trim(" a\t") == "a\t")
    check("NVL_SPACE_NOT_NULL", vg.o_nvl(" ", "*") == " " and vg.o_nvl("", "*") == "*")
    check("NE_NULL_UNKNOWN", not vg.o_ne(None, "X") and not vg.o_eq(None, None))
    check("LIKE", vg.like("LEFT JOIN", "%JOIN%") and not vg.like(None, "%") and vg.like("UNION ALL", "%UNION%ALL%")
          and not vg.like("UNION ALL", "%UNION"))
    check("INSTR", vg.instr("a,b", ",") == 2 and vg.instr("ab", ",") == 0 and vg.instr(None, ",") is None)
    check("SEQ4", vg.seq4(1) == "0001" and vg.seq4(12) == "0012")
    check("DUAL_ALIAS", vg.remove_dual_alias(" FROM DUAL\n A  JOIN dual B1 ON") == " FROM DUAL  JOIN DUAL ON")
    long_sql = "SELECT " + ",   ".join(f"COL{i} AS   C{i}" for i in range(3000)) + "   FROM   T"
    v = vg.varchar_copy(long_sql)
    check("VARCHAR_COMPACT", len(long_sql) > 31999 and ",COL1 AS C1" in v and len(v) <= 31999)
    check("VARCHAR_SHORT_UNTOUCHED", vg.varchar_copy("A ,  B") == "A ,  B")
    check("LITERALS", vg.SEP_JOIN_AND == " \n" + " " * 62 + "AND " and vg.SEP_WHERE_AND.startswith("\n" + " " * 44))

    # VWPARA_ENGINE_CALCMAP002_TEST pieces
    d0 = fake_data([], {})
    check("LOV_GROUPBY_DEDUP", vg.lov_seqs(d0, "GROUP BY") == [3])
    check("LOV_NORMALIZED", vg.lov_seqs(d0, "Group-By") == [3] and vg.lov_seqs(d0, "union all") == [8])
    check("LOV_EXACT_ONLY", vg.lov_seqs(d0, "left join") == [] and vg.lov_seqs(d0, "ALL_SELECT") == [])
    # C is the TO of a JOIN (C2->C), so it is no start table: C is reached only through the SELECT row B->C
    j = [row(1, 1, "LEFT JOIN", "A", "B", "X", "X"), row(2, 2, "SELECT", "B", "C"), row(3, 3, "LEFT JOIN", "C", "D", "Y", "Y"),
         row(4, 4, "LEFT JOIN", "D", "D", "Z", "Z"), row(5, 5, "LEFT JOIN", "A", "E", None, "W"),
         row(6, 6, "LEFT JOIN", "C", "C2", "K", "K"), row(7, 7, "LEFT JOIN", "C2", "C", "K", "K")]
    roj = vg.run_order_join(j)
    check("ROJ_START", roj[id(j[0])] == 1)
    check("ROJ_THROUGH_NON_JOIN", roj[id(j[2])] == 3, roj[id(j[2])])  # A->B (join), B->C (select), C->D
    check("ROJ_CYCLE", roj[id(j[5])] == 3 and roj[id(j[6])] == 4, (roj[id(j[5])], roj[id(j[6])]))
    j2 = [row(1, 1, "LEFT JOIN", "A", "B", "X", "X"), row(2, 2, "LEFT JOIN", "C", "D", "Y", "Y")]
    check("ROJ_SECOND_START", vg.run_order_join(j2)[id(j2[1])] == 1)  # C is no TABLE_TO: a start table of its own
    check("ROJ_SELF_LOOP_ZERO", roj[id(j[3])] == 0)
    check("ROJ_NULL_FIELD_ZERO", roj[id(j[4])] == 0)

    # tree and run order
    t = vg.build_tree([row(1, 1, "LEFT JOIN", "T1", "T2", dest="V1"), row(2, 1, "SUM", "V1", dest="V2")])
    check("TREE_ROOTS", ("T1", None, "ROOT") in t and ("T2", None, "ROOT") in t and ("V1", None, "ROOT") not in t)
    ro = vg.run_orders(t)
    check("RUN_ORDER_CHILD_FIRST", ro["V1"] < ro["V2"] and "T1" not in ro, ro)

    # a JOIN / SUM / WHERE / GROUP purpose, v2
    rows = [row(10, 1, "SUM", "T1", formula="A.ID, SUM(b.AMT) AMT"),
            row(11, 2, "LEFT JOIN", "T1", "T2", "ID", "ID"),
            row(12, 3, "WHERE", "T1", formula="A.KY = '@@KY@@'"),
            row(13, 4, "WHERE", "T1", formula="A.ID > @@MIN@@"),
            row(14, 5, "GROUP BY", "T1", formula="A.ID")]
    cols = {"T1": [("ID", "NUMBER"), ("KY", "VARCHAR2")], "T2": [("ID", "NUMBER"), ("AMT", "NUMBER")], "VW_P": [("ID", "NUMBER")]}
    sysv = [("@@KY@@", "202611"), ("@@MIN@@", "0")]
    out = PurposeGenerator(fake_data(rows, cols, sysvars=sysv), "P", "v2").run()
    check("GEN_NO_ERROR", out.error is None and len(out.views) == 1, out.error)
    v = out.views[0]
    check("GEN_RULE", v.rule_name == "AUTOGEN~ENGINECALC~P~0001~0005~VW_P" and v.execute_level == 1)
    check("GEN_SUM_ALIAS", v.clob001.startswith(" SELECT  A.ID, SUM(B1.AMT) AMT "), repr(v.clob001[:60]))
    check("GEN_FROM_ROOT", " FROM T1 A " in v.clob001)
    check("GEN_JOIN", "LEFT JOIN T2 B1\n" in v.clob001 and "A.ID=B1.ID" in v.clob001)
    check("GEN_WHERE_VALUES", "A.KY = '202611'" in v.clob001 and "A.ID > 0" in v.clob001)
    check("GEN_GROUP", v.clob001.rstrip().endswith("GROUP BY A.ID"))
    check("TEMPLATE_KEEPS_VARS", "'@@KY@@'" in v.clob002 and "@@MIN@@" in v.clob002, v.clob002)
    check("ALIAS_LOG", [(a[3], a[5]) for a in out.alias_rows] == [("T1", "A"), ("T2", "B1")] and out.root_rows == [("P", "VW_P", "T1")])
    # v1: the template copied the substituted WHERE001 (the P1-6 finding)
    out1 = PurposeGenerator(fake_data(rows, cols, sysvars=sysv), "P", "v1").run()
    check("V1_TEMPLATE_FROZE_VALUES", "A.KY = '202611'" in out1.views[0].clob002 and "@@MIN@@" in out1.views[0].clob002)
    check("V1_V2_SAME_VIEW_SQL", out1.views[0].clob001 == v.clob001)
    # sentinel mode (harness): values become wildcards
    g = PurposeGenerator(fake_data(rows, cols, sysvars=sysv), "P", "v2")
    g.sentinel = True
    check("SENTINEL", vg.SENTINEL in g.run().views[0].clob001)

    # FN_ADD_ALIAS
    g = PurposeGenerator(fake_data([], {"T": [("ID", "NUMBER")]}), "P", "v2")
    check("ADD_ALIAS_DOT", g.fn_add_alias(1, "B1", "X.ID", "T") == "X.ID")
    check("ADD_ALIAS_FLAG", g.fn_add_alias(1, "B1", "ID", "T") == "B1.ID")
    check("ADD_ALIAS_FUNC_V2", g.fn_add_alias(1, "B1", "NVL(ID, 0)", "T") == "NVL(B1.ID, 0)")
    check("ADD_ALIAS_FUNC_V2_STANDALONE", g.fn_add_alias(1, "B1", "NVL(ID, ID_X)", "T") == "NVL(B1.ID, ID_X)")
    check("ADD_ALIAS_ZERO_EXISTS", g.fn_add_alias(0, "B1", "ID", "T") == "B1.ID" and g.fn_add_alias(0, "B1", "NOPE", "T") == "NOPE")
    check("ADD_ALIAS_NULL_FLAG", g.fn_add_alias(None, "B1", "ID", "T") == "ID")
    check("ADD_ALIAS_NULL_ALIAS", g.fn_add_alias(1, None, "ID", "T") == ".ID")
    g1 = PurposeGenerator(fake_data([], {"T": [("ID", "NUMBER")]}), "P", "v1")
    check("ADD_ALIAS_FUNC_V1_REPLACE", g1.fn_add_alias(1, "B1", "NVL(ID, ID_X)", "T") == "NVL(B1.ID, B1.ID_X)")
    check("ORG_V1_NULL_ALIAS_DOT", g1.fn_standard_select001_org(None, "b.X") == ".X" and g.fn_standard_select001_org(None, "b.X") == "b.X")
    check("STD_V2_STANDALONE_B", g.fn_standard_select001("B1", "b.X + tb.Y") == "B1.X + tb.Y")

    # SELECT INTO with several rows stops the whole purpose
    g.alias_db = [("P", "VW_P", None, "T", 0, "A"), ("P", "VW_P", None, "T", 1, "B")]
    try:
        g.fn_get_alias_new("VW_P", "X", "T", "P", 9)
        check("TOO_MANY_ROWS", False)
    except GenError:
        check("TOO_MANY_ROWS", True)
    check("V2_DESC_NULLS_FIRST", PurposeGenerator._desc_first([(0, 0, 0, 0, 3, "a"), (0, 0, 0, 0, None, "n")])[5] == "n")

    # placeholders (viewcreate): sanitised types, built under a temp name, the old table kept when the new one fails
    from Ora2SrCompiler import viewcreate as vc
    ddl = vc.placeholder_ddl_from_columns("TB", [("A", "VARCHAR2", 0, 0, "B", None, None), ("B", "UNDEFINED", 0, 0, None, None, None),
                                                 ("C", "NUMBER", 22, 0, None, None, 0), ("D", "VARCHAR2", 40, 10, "C", None, None)])
    check("PH_DDL_SANITISED", ddl == 'CREATE TABLE TB ("A" VARCHAR2(1), "B" VARCHAR2(4000), "C" NUMBER(*,0), "D" VARCHAR2(10 CHAR))', ddl)

    class PhCursor:
        def __init__(self, status, cols, tables, fail_create=False):
            self.status, self.cols, self.tables, self.fail_create, self.sql, self._r = status, cols, set(tables), fail_create, [], None

        def execute(self, sql, params=None):
            self.sql.append(sql)
            if "FROM USER_OBJECTS" in sql:
                self._r = [(self.status,)] if self.status else []
            elif "FROM USER_TAB_COLUMNS" in sql:
                self._r = list(self.cols)
            elif "FROM USER_TABLES" in sql:
                self._r = [(1 if params[0] in self.tables else 0,)]
            elif sql.startswith("CREATE TABLE"):
                if self.fail_create:
                    raise RuntimeError("ORA-01723: zero-length columns are not allowed")
                self.tables.add(sql.split()[2])
            elif sql.startswith("DROP TABLE"):
                t = sql.split()[2]
                if t not in self.tables:
                    raise RuntimeError("ORA-00942: table or view does not exist")
                self.tables.discard(t)
            elif sql.startswith("ALTER TABLE"):
                p = sql.split()
                self.tables.discard(p[2])
                self.tables.add(p[5])

        def fetchone(self):
            return self._r[0] if self._r else None

        def fetchall(self):
            return self._r

    good = [("X", "NUMBER", 22, 0, None, None, None)]
    c = PhCursor("VALID", good, {"TBENGEN_1"})
    check("PH_SWAP", vc.rebuild_placeholder(c, "VW_C", "TBENGEN_1", vc.StepLog(True)) and c.tables == {"TBENGEN_1"}
          and c.sql.index("DROP TABLE TBENGEN_1 PURGE") > next(i for i, s in enumerate(c.sql) if s.startswith("CREATE TABLE TBENGEN_1_N")))
    c = PhCursor("VALID", good, {"TBENGEN_1"}, fail_create=True)
    check("PH_KEEP_ON_FAILED_CREATE", not vc.rebuild_placeholder(c, "VW_C", "TBENGEN_1", vc.StepLog(True)) and c.tables == {"TBENGEN_1"}
          and not any(s == "DROP TABLE TBENGEN_1 PURGE" for s in c.sql))
    c = PhCursor("INVALID", [("X", "UNDEFINED", 0, 0, None, None, None)], {"TBENGEN_1"})
    check("PH_KEEP_INVALID_CHILD", not vc.rebuild_placeholder(c, "VW_C", "TBENGEN_1", vc.StepLog(True))
          and 'ALTER VIEW "VW_C" COMPILE' in c.sql and c.tables == {"TBENGEN_1"})
    c = PhCursor("VALID", good, set())
    check("PH_CREATE_MISSING", vc.rebuild_placeholder(c, "VW_C", "TBENGEN_1", vc.StepLog(True)) and c.tables == {"TBENGEN_1"})

    print(f"\nALL {passed} VIEWGEN TESTS PASSED")


if __name__ == "__main__":
    run_all_tests()
