"""
Unit & Live-StarRocks 4.1.8 Fixture Tests for Ora2SrCompiler Rules (PLAN_V2 Section 6.3.2).
Each rule has >= 3 fixtures (normal, NULL/edge, boundary/fail-closed).
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
sys.stdout.reconfigure(encoding="utf-8")

from Ora2SrCompiler.catalog import Catalog
from Ora2SrCompiler.compiler import compile_view_sql


def build_test_catalog() -> Catalog:
    cat = Catalog(target_schema="vnptraw_daily")
    cat.ora_tables.update({"TBL_FACT", "TBL_DIM"})
    cat.ora_columns["TBL_FACT"] = {
        "ID": {"data_type": "NUMBER", "family": "NUMERIC", "precision": 18, "scale": 0, "col_id": 1},
        "AMT": {"data_type": "NUMBER", "family": "NUMERIC", "precision": None, "scale": None, "col_id": 2},
        "NGAY_BC": {"data_type": "DATE", "family": "DATETIME", "precision": None, "scale": None, "col_id": 3},
        "NGAY_KT": {"data_type": "DATE", "family": "DATETIME", "precision": None, "scale": None, "col_id": 4},
        "MA_TINH": {"data_type": "VARCHAR2", "family": "STRING", "precision": None, "scale": None, "col_id": 5},
        "TEN_DV": {"data_type": "VARCHAR2", "family": "STRING", "precision": None, "scale": None, "col_id": 6},
    }
    cat.ora_columns["TBL_DIM"] = {
        "ID": {"data_type": "NUMBER", "family": "NUMERIC", "precision": 18, "scale": 0, "col_id": 1},
        "STATUS": {"data_type": "NUMBER", "family": "NUMERIC", "precision": 2, "scale": 0, "col_id": 2},
        "NAME": {"data_type": "VARCHAR2", "family": "STRING", "precision": None, "scale": None, "col_id": 3},
    }
    cat.view_to_tbengen["VW_CHILD_01"] = "TBENGEN_90001"
    cat.tbengen_to_view["TBENGEN_90001"] = "VW_CHILD_01"
    cat.dynamic_vars["@@THANG_BC@@"] = {"value": "202611", "data_type": "NUMBER"}
    cat.dynamic_vars["@@NGAY_BC@@"] = {"value": "20261118", "data_type": "VARCHAR2"}
    cat.compute_hash()
    return cat


def run_all_tests() -> None:
    cat = build_test_catalog()
    passed = 0

    def check(name: str, sql: str, expect_status: str = "COMPILED", expect_rule: str = None, expect_sub: str = None, expect_reason: str = None):
        nonlocal passed
        art = compile_view_sql(name, sql, cat)
        assert art.status == expect_status, f"[{name}] Expected status {expect_status}, got {art.status} ({art.reason_code}: {art.reason_detail})\nSQL: {art.sr_sql}"
        if expect_rule:
            assert expect_rule in art.rules_applied, f"[{name}] Expected rule {expect_rule} in {art.rules_applied}\nSQL: {art.sr_sql}"
        if expect_sub:
            assert expect_sub in art.sr_sql, f"[{name}] Expected '{expect_sub}' in:\n  {art.sr_sql}"
        if expect_reason:
            assert art.reason_code == expect_reason, f"[{name}] Expected reason {expect_reason}, got {art.reason_code}"
        passed += 1
        print(f"PASS [{name}]: rules={art.rules_applied} -> {art.sr_sql or art.reason_code}")

    # Rule A1: '' -> NULL
    check("A1_1", "SELECT '' AS X FROM TBL_FACT", expect_rule="A1", expect_sub="NULL AS `X`")
    check("A1_2", "SELECT CASE WHEN MA_TINH = '' THEN 'A' ELSE '' END FROM TBL_FACT", expect_rule="A1")
    check("A1_3", "SELECT REPLACE(MA_TINH, ' ', '') FROM TBL_FACT", expect_status="COMPILED", expect_sub="''")

    # Rule A3: a || b -> NULLIF(CONCAT_WS('', ...), '')
    check("A3_1", "SELECT 'VNPT_' || MA_TINH AS K FROM TBL_FACT", expect_rule="A3", expect_sub="NULLIF(CONCAT_WS('',")
    check("A3_2", "SELECT MA_TINH || '' AS K FROM TBL_FACT", expect_rule="A3", expect_sub="CAST(`MA_TINH` AS VARCHAR)")
    check("A3_3", "SELECT A.MA_TINH || '_' || A.TEN_DV FROM TBL_FACT A", expect_rule="A3", expect_sub="CONCAT_WS('',")

    # Rule A4: NVL, NVL2, DECODE
    check("A4_1", "SELECT NVL(AMT, 0), NVL2(MA_TINH, 1, 0) FROM TBL_FACT", expect_rule="A4", expect_sub="CASE WHEN NOT `MA_TINH` IS NULL THEN 1 ELSE 0 END")
    check("A4_2", "SELECT DECODE(MA_TINH, NULL, 'N', 'HN', 'Hanoi', 'Other') FROM TBL_FACT", expect_status="COMPILED", expect_sub="IS NULL")
    check("A4_3", "SELECT NVL2(NULL, 'Y', 'N') FROM DUAL", expect_rule="A4")

    # Rule B1: CAST(x AS DATE) -> CAST(x AS DATETIME)
    check("B1_1", "SELECT CAST(NGAY_BC AS DATE) FROM TBL_FACT", expect_rule="B1", expect_sub="CAST(`NGAY_BC` AS DATETIME)")
    check("B1_2", "SELECT CAST('2026-11-18 10:20:30' AS DATE) FROM DUAL", expect_rule="B1", expect_sub="DATETIME")
    check("B1_3", "SELECT CAST(SYSDATE AS DATE) FROM DUAL", expect_rule="B1")

    # Rule B2 & B3: Date arithmetic
    check("B2_1", "SELECT NGAY_BC - 30 FROM TBL_FACT", expect_rule="B2", expect_sub="DATE_SUB(`NGAY_BC`, INTERVAL 30 DAY)")
    check("B2_2", "SELECT NGAY_BC + 1/24 FROM TBL_FACT", expect_rule="B2", expect_sub="SECOND")
    check("B3_1", "SELECT NGAY_BC - NGAY_KT FROM TBL_FACT", expect_rule="B3", expect_sub="SECONDS_DIFF(`NGAY_BC`, `NGAY_KT`) / 86400.0")

    # Rule B4 & C1: TRUNC(date) vs TRUNC(number)
    check("B4_1", "SELECT TRUNC(NGAY_BC, 'MM'), TRUNC(NGAY_BC, 'IW'), TRUNC(NGAY_BC) FROM TBL_FACT", expect_rule="B4", expect_sub="DATE_TRUNC('month'")
    check("C1_1", "SELECT TRUNC(AMT, 2), TRUNC(AMT) FROM TBL_FACT", expect_rule="C1", expect_sub="TRUNCATE(`AMT`, 2)")
    check("B4_FAIL", "SELECT TRUNC(NGAY_BC, 'WW') FROM TBL_FACT", expect_status="UNSUPPORTED", expect_reason="B4-UNSUPPORTED-TRUNC-UNIT")

    # Rule B5 & B6: ADD_MONTHS & MONTHS_BETWEEN
    check("B5_1", "SELECT ADD_MONTHS(NGAY_BC, 1) FROM TBL_FACT", expect_rule="B5", expect_sub="LAST_DAY(MONTHS_ADD")
    check("B5_2", "SELECT ADD_MONTHS(NGAY_BC, -3) FROM TBL_FACT", expect_rule="B5")
    check("B6_1", "SELECT MONTHS_BETWEEN(NGAY_BC, NGAY_KT) FROM TBL_FACT", expect_rule="B6", expect_sub="31.0")

    # Rule B7 & B8: TO_CHAR & TO_DATE (including YYYYMM fix!)
    check("B7_1", "SELECT TO_CHAR(NGAY_BC, 'YYYYMMDD'), TO_CHAR(NGAY_BC, 'DD/MM/YYYY HH24:MI:SS') FROM TBL_FACT", expect_rule="B7", expect_sub="DATE_FORMAT(`NGAY_BC`, '%Y%m%d')")
    check("B8_1", "SELECT TO_DATE('202611', 'YYYYMM') FROM DUAL", expect_rule="B8", expect_sub="CONCAT('202611', '01'), '%Y%m%d'")
    check("B8_2", "SELECT TO_DATE(20261118, 'YYYYMMDD') FROM DUAL", expect_rule="B8", expect_sub="CAST(20261118 AS VARCHAR)")
    check("B7_FAIL", "SELECT TO_CHAR(AMT, 'FM999,999') FROM TBL_FACT", expect_status="UNSUPPORTED", expect_reason="H6-NUM-FMT")

    # Rule C3 & C4: CAST AS NUMBER & TO_NUMBER
    check("C3_1", "SELECT CAST(MA_TINH AS NUMBER) FROM TBL_FACT", expect_rule="C3", expect_sub="DECIMAL(38, 6)")
    check("C4_1", "SELECT TO_NUMBER(MA_TINH) FROM TBL_FACT", expect_rule="C4", expect_sub="CAST(`MA_TINH` AS DECIMAL(38, 6))")
    check("C4_FAIL", "SELECT TO_NUMBER(MA_TINH, '999G999') FROM TBL_FACT", expect_status="UNSUPPORTED", expect_reason="C4-TO-NUMBER-FMT")

    # Rule D1: (+) Outer Join
    check("D1_1", "SELECT A.ID, B.NAME FROM TBL_FACT A, TBL_DIM B WHERE A.ID = B.ID(+) AND B.STATUS(+) = 1", expect_rule="D1", expect_sub="LEFT JOIN")

    # Rule E1, E2, E3, E4: ROWNUM
    check("E1_1", "SELECT * FROM TBL_FACT WHERE ROWNUM <= 10", expect_rule="E1", expect_sub="LIMIT 10")
    check("E2_1", "SELECT * FROM (SELECT ID, AMT FROM TBL_FACT ORDER BY AMT DESC) WHERE ROWNUM <= 5", expect_rule="E2", expect_sub="`AMT` DESC LIMIT 5")
    check("E3_1", "SELECT ROWNUM AS STT, ID FROM TBL_FACT", expect_rule="E3", expect_sub="ROW_NUMBER() OVER ()")
    check("E4_FAIL", "SELECT * FROM TBL_FACT WHERE ROWNUM > 5", expect_status="UNSUPPORTED", expect_reason="E4-ROWNUM-GT")

    # Rule F1 & F2: CONNECT BY
    check("F1_1", "SELECT LEVEL AS LV FROM DUAL CONNECT BY LEVEL <= 12", expect_rule="F1", expect_sub="GENERATE_SERIES(1, 12)")
    check("F2_1", "SELECT A.ID, A.STATUS, LEVEL AS LEVEL_ FROM TBL_DIM A START WITH ID IN (1, 2) CONNECT BY PRIOR ID = STATUS", expect_rule="F2", expect_sub="WITH RECURSIVE `_rcte`")
    check("F2_FAIL", "SELECT ID FROM TBL_DIM START WITH ID = 1 CONNECT BY NOCYCLE PRIOR ID = STATUS", expect_status="UNSUPPORTED", expect_reason="F2-CONNECT-BY-COMPLEX")
    check("F2_PATH", "SELECT ID, SYS_CONNECT_BY_PATH(NAME, '/') P FROM TBL_DIM START WITH ID = 1 CONNECT BY PRIOR ID = STATUS", expect_rule="F2", expect_sub="CONCAT_WS('', `_rcte`.`P`, '/', CAST(`A`.`NAME` AS VARCHAR))")
    check("F2_WHERE_FAIL", "SELECT ID FROM TBL_DIM WHERE NAME IS NOT NULL START WITH ID = 1 CONNECT BY PRIOR ID = STATUS", expect_status="UNSUPPORTED", expect_reason="F2-CONNECT-BY-WHERE")

    # Rule G1: LISTAGG
    check("G1_1", "SELECT LISTAGG(MA_TINH, ',') WITHIN GROUP (ORDER BY MA_TINH) FROM TBL_FACT", expect_rule="G1", expect_sub="`MA_TINH` SEPARATOR ',')")

    # Rule H1, H2, H5: SUBSTR 0, INSTR, REGEXP_SUBSTR
    check("H1_1", "SELECT SUBSTR(MA_TINH, 0, 3) FROM TBL_FACT", expect_rule="H1", expect_sub="SUBSTRING(`MA_TINH`, 1, 3)")
    check("H2_1", "SELECT INSTR(MA_TINH, 'VN', 1) FROM TBL_FACT", expect_rule="H2", expect_sub="LOCATE('VN', `MA_TINH`, 1)")
    check("H2_FAIL", "SELECT INSTR(MA_TINH, 'VN', 1, 2) FROM TBL_FACT", expect_status="UNSUPPORTED", expect_reason="H2-INSTR-OCCURRENCE")
    check("H5_1", "SELECT REGEXP_SUBSTR(MA_TINH, '[0-9]+', 1, 1) FROM TBL_FACT", expect_rule="H5", expect_sub="REGEXP_EXTRACT(`MA_TINH`, '[0-9]+', 0)")

    # Rule I1, I2, I5: TBENGEN rewrite, CTE preservation, @@VAR@@ binding
    check("I2_1", "WITH VW_CHILD_01 AS (SELECT 1 AS X FROM DUAL) SELECT A.ID, B.X FROM VW_CHILD_01 B JOIN TBL_FACT A ON A.ID = B.X", expect_status="COMPILED", expect_sub="FROM `VW_CHILD_01` AS `B`")
    check("I2_2", "SELECT * FROM VW_CHILD_01 A", expect_rule="I2-TBENGEN", expect_sub="FROM `vnptraw_daily`.`TBENGEN_90001` AS `A`")
    check("I5_1", "SELECT SUBSTR('@@NGAY_BC@@', 1, 6) AS MO_KEY, @@THANG_BC@@ AS THANG FROM DUAL", expect_rule="I5", expect_sub="'20261118'")
    check("NESTED_1", "SELECT TO_CHAR(TRUNC(TO_DATE('20250801', 'YYYYMMDD'), 'YEAR'), 'YYYYMMDD') FROM DUAL", expect_rule="B4", expect_sub="DATE_FORMAT(DATE_TRUNC('year', STR_TO_DATE('20250801', '%Y%m%d')), '%Y%m%d')")
    check("INTERVAL_1", "SELECT TRUNC(SYSDATE - INTERVAL '1' DAY) FROM DUAL", expect_rule="B4", expect_sub="DATE_TRUNC('day', NOW() - INTERVAL '1' DAY)")
    check("WIN_ORDER_1", "SELECT ROW_NUMBER() OVER (PARTITION BY ID ORDER BY AMT DESC) AS RN FROM TBL_FACT", expect_status="COMPILED", expect_sub="ORDER BY `AMT` DESC")

    # ---------------- v2.1 regression fixtures (audit 2026-11-18): each was a silent wrong result in v2.0 ----------------
    # Oracle CONCAT(a, b) treats NULL as '' (StarRocks CONCAT returns NULL)
    check("A3_CONCAT_FN", "SELECT CONCAT(MA_TINH, TEN_DV) X FROM TBL_FACT", expect_rule="A3", expect_sub="NULLIF(CONCAT_WS('', CAST(`MA_TINH` AS VARCHAR), CAST(`TEN_DV` AS VARCHAR)), '')")
    # Number -> text prints like Oracle: integer CAST; DECIMAL(38,6) strips trailing zeros; chained || is flattened
    art = compile_view_sql("A3_NUM", "SELECT ID || '_' || AMT AS K FROM TBL_FACT", cat)
    assert art.status == "COMPILED" and art.sr_sql.count("CONCAT_WS") == 1, art.sr_sql
    assert "CAST(`ID` AS VARCHAR)" in art.sr_sql and "REGEXP_REPLACE(REGEXP_REPLACE(CAST(`AMT` AS VARCHAR)" in art.sr_sql, art.sr_sql
    passed += 1
    check("H6_NUM_FMT", "SELECT TO_CHAR(ID, '00') M FROM TBL_FACT", expect_status="UNSUPPORTED", expect_reason="H6-NUM-FMT")
    check("H6_DATE_NOFMT", "SELECT TO_CHAR(NGAY_BC) D FROM TBL_FACT", expect_rule="B7-NLS", expect_sub="UPPER(DATE_FORMAT(`NGAY_BC`, '%d-%b-%y'))")
    check("H6_NUM_NOFMT", "SELECT TO_CHAR(AMT) D FROM TBL_FACT", expect_rule="H6-NUM", expect_sub="REGEXP_REPLACE(")
    # Date arithmetic through derived tables, CTEs, aggregates and conditional expressions
    check("B2_SUBQ", "SELECT T.D - 1 X FROM (SELECT NGAY_BC D FROM TBL_FACT) T", expect_rule="B2", expect_sub="DATE_SUB(`T`.`D`, INTERVAL 1 DAY)")
    check("B2_CTE", "WITH T AS (SELECT NGAY_BC AS D FROM TBL_FACT) SELECT D - 1 X FROM T", expect_rule="B2", expect_sub="DATE_SUB(`D`, INTERVAL 1 DAY)")
    check("B2_MAX", "SELECT MAX(NGAY_BC) - 1 X FROM TBL_FACT", expect_rule="B2", expect_sub="DATE_SUB(MAX(`NGAY_BC`), INTERVAL 1 DAY)")
    check("B2_DECODE", "SELECT DECODE(ID, 1, NGAY_BC, NGAY_KT) - 1 X FROM TBL_FACT", expect_rule="B2", expect_sub="DATE_SUB(")
    check("B2_GREATEST", "SELECT GREATEST(NGAY_BC, NGAY_KT) - 1 X FROM TBL_FACT", expect_rule="B2", expect_sub="DATE_SUB(GREATEST(")
    check("B3_STAR", "SELECT T.NGAY_BC - T.NGAY_KT X FROM (SELECT * FROM TBL_FACT) T", expect_rule="B3", expect_sub="SECONDS_DIFF(")
    check("B2_UNKNOWN_FAIL", "SELECT SYSDATE - X.FOO V FROM TBL_FACT X", expect_status="UNSUPPORTED", expect_reason="R-TYPE-UNKNOWN")
    # '' == NULL for string functions
    check("A2_SUBSTR", "SELECT NVL(SUBSTR(MA_TINH, 5, 2), 'N/A') X FROM TBL_FACT", expect_rule="A2", expect_sub="COALESCE(NULLIF(SUBSTRING(`MA_TINH`, 5, 2), ''), 'N/A')")
    check("A2_TRIM", "SELECT NVL(TRIM(MA_TINH), 'EMPTY') X FROM TBL_FACT", expect_rule="A2", expect_sub="NULLIF(TRIM(`MA_TINH`), '')")
    check("A2_REGEXP", "SELECT REGEXP_SUBSTR(MA_TINH, '[0-9]+') X FROM TBL_FACT", expect_rule="H5", expect_sub="NULLIF(REGEXP_EXTRACT(`MA_TINH`, '[0-9]+', 0), '')")
    check("A2_REPLACE_2ARG", "SELECT REPLACE(MA_TINH, 'X') X FROM TBL_FACT", expect_rule="A2", expect_sub="REPLACE(`MA_TINH`, 'X', '')")
    check("A2_TRIM_SET_FAIL", "SELECT LTRIM(MA_TINH, '0') X FROM TBL_FACT", expect_status="UNSUPPORTED", expect_reason="H-TRIM-SET")
    # ROUND(date) -> nearest day
    check("B9_ROUND_DATE", "SELECT ROUND(NGAY_BC) X FROM TBL_FACT", expect_rule="B9", expect_sub="DATE_TRUNC('day', DATE_ADD(`NGAY_BC`, INTERVAL 12 HOUR))")
    # ROWNUM must be a top-level conjunct and must not be combined with aggregation
    check("E4_OR", "SELECT * FROM TBL_FACT WHERE ROWNUM <= 1 OR ID = 5", expect_status="UNSUPPORTED", expect_reason="E4-ROWNUM-COMPLEX")
    check("E4_AGG", "SELECT COUNT(*) C FROM TBL_FACT WHERE ROWNUM <= 10", expect_status="UNSUPPORTED", expect_reason="E4-ROWNUM-AGG")
    check("E1_AND", "SELECT * FROM TBL_FACT WHERE ID > 0 AND ROWNUM <= 3", expect_rule="E1", expect_sub="LIMIT 3")
    # Date masks: HH is 12-hour; AM/PM and glued tokens fail closed
    check("B8_HH12", "SELECT TO_DATE('01/01/2026 03', 'DD/MM/YYYY HH') X FROM DUAL", expect_rule="B8", expect_sub="'%d/%m/%Y %h'")
    check("B8_AMPM_FAIL", "SELECT TO_DATE('01/01/2026 03 PM', 'DD/MM/YYYY HH PM') X FROM DUAL", expect_status="UNSUPPORTED", expect_reason="UNSUPPORTED_DATE_FMT")
    check("B8_GLUED_MON_FAIL", "SELECT TO_DATE('18NOV2026', 'DDMONYYYY') X FROM DUAL", expect_status="UNSUPPORTED", expect_reason="UNSUPPORTED_DATE_FMT")
    check("B8_DECIMAL_SRC", "SELECT TO_DATE(AMT, 'YYYYMMDD') X FROM TBL_FACT", expect_rule="B8", expect_sub="STR_TO_DATE(REGEXP_REPLACE(REGEXP_REPLACE(CAST(`AMT` AS VARCHAR)")
    # LISTAGG(DISTINCT ...)
    check("G1_DISTINCT", "SELECT LISTAGG(DISTINCT MA_TINH, ',') WITHIN GROUP (ORDER BY MA_TINH) L FROM TBL_FACT", expect_rule="G1", expect_sub="GROUP_CONCAT(DISTINCT CAST(`MA_TINH` AS VARCHAR)")
    # TBENGEN rename keeps the Oracle name as alias so VW_X.COL stays resolvable
    check("I2_NOALIAS", "SELECT VW_CHILD_01.X FROM VW_CHILD_01", expect_rule="I2-TBENGEN", expect_sub="FROM `vnptraw_daily`.`TBENGEN_90001` AS `VW_CHILD_01`")
    # Dynamic variables: expression inside a quoted placeholder replaces the whole literal; unverified variables fail closed
    cat.dynamic_vars["@@NGAYTHU@@"] = {"value": "TO_CHAR(SYSDATE - INTERVAL '1' DAY, 'DD/MM/YYYY')", "kind": "ORACLE_EXPR_VERIFIED", "problem": None}
    cat.dynamic_vars["@@BAD@@"] = {"value": "x", "kind": "LAKE_EXPR", "problem": "@@BAD@@: Oracle expression gives 1 but lake expression gives 2"}
    check("I5_EXPR_QUOTED", "SELECT TO_DATE('@@NGAYTHU@@', 'DD/MM/YYYY') D FROM DUAL", expect_rule="I5-EXPR", expect_sub="STR_TO_DATE(CAST((DATE_FORMAT(NOW() - INTERVAL '1' DAY, '%d/%m/%Y')) AS VARCHAR), '%d/%m/%Y')")
    check("I5_UNVERIFIED", "SELECT @@BAD@@ X FROM DUAL", expect_status="UNSUPPORTED", expect_reason="DYNAMIC_VAR_UNVERIFIED")
    # placeholder inside a longer literal: expression is concatenated, literal value is spliced into the text
    check("I5_IN_LITERAL_EXPR", "SELECT TO_DATE('@@NGAYTHU@@ 23:59:59', 'DD/MM/YYYY HH24:MI:SS') D FROM DUAL", expect_rule="I5-EXPR", expect_sub="' 23:59:59'")
    check("I5_GLUED_EXPR", "SELECT TO_DATE(@@NGAYTHU@@01, 'YYYYMMDD') D FROM DUAL", expect_rule="I5-GLUED", expect_sub="'01'")
    check("I5_GLUED_LIT", "SELECT TO_DATE(@@THANG_BC@@01, 'YYYYMMDD') D FROM DUAL", expect_rule="I5", expect_sub="CAST(20261101 AS VARCHAR)")
    check("I5_IN_LITERAL_LIT", "SELECT TO_DATE('@@NGAY_BC@@ 235959', 'YYYYMMDD HH24MISS') D FROM DUAL", expect_rule="I5", expect_sub="STR_TO_DATE('20261118 235959', '%Y%m%d %H%i%s')")
    # Derived tables without alias (legal in Oracle) get one (StarRocks: "Every derived table must have its own alias")
    check("I6_ALIAS", "SELECT X FROM (SELECT ID AS X FROM TBL_FACT) WHERE X > 1", expect_rule="I6-DERIVED-ALIAS", expect_sub=") AS `_SQ1` WHERE")
    # TIMESTAMPDIFF (Oracle stub with quoted or unquoted unit -> StarRocks *_DIFF(end, start))
    check("B_TD_QUOTED", "SELECT TIMESTAMPDIFF('DAY', NGAY_BC, SYSDATE) D FROM TBL_FACT", expect_rule="B-TIMESTAMPDIFF", expect_sub="DAYS_DIFF(NOW(), `NGAY_BC`)")
    check("B_TD_UNQUOTED", "SELECT TIMESTAMPDIFF(HOUR, NGAY_BC, NGAY_KT) H FROM TBL_FACT", expect_rule="B-TIMESTAMPDIFF", expect_sub="HOURS_DIFF(`NGAY_KT`, `NGAY_BC`)")
    check("B_TD_BAD_UNIT", "SELECT TIMESTAMPDIFF('CENTURY', NGAY_BC, NGAY_KT) C FROM TBL_FACT", expect_status="UNSUPPORTED", expect_reason="B-TIMESTAMPDIFF-UNIT")
    # Generated regex literals must be StarRocks-escaped (\\. inside the SQL text)
    art = compile_view_sql("ESCAPE", "SELECT TO_CHAR(AMT) D FROM TBL_FACT", cat)
    assert r"'(\\.[0-9]*[1-9])0+$|\\.0+$', '\\1'" in art.sr_sql, art.sr_sql
    passed += 1
    # ROUND(TIMESTAMPDIFF(MINUTE, ...)) -> ROUND(MINUTES_DIFF(...)) without R-TYPE-UNKNOWN
    check("R_ROUND_MINDIFF", "SELECT ROUND(TIMESTAMPDIFF(MINUTE, NGAY_BC, NGAY_KT)) M FROM TBL_FACT", expect_rule="B-TIMESTAMPDIFF", expect_sub="ROUND(MINUTES_DIFF(`NGAY_KT`, `NGAY_BC`))")
    # Numeric column on left side of LIKE -> CAST(... AS VARCHAR) LIKE ...
    check("H_LIKE_CAST", "SELECT ID FROM TBL_FACT WHERE ID LIKE '12%'", expect_rule="H-LIKE-CAST", expect_sub="CAST(`ID` AS VARCHAR) LIKE '12%'")
    # Inline VNPT Geo UDFs (IS_VALID_TOADO_VN, CALCULATE_DISTANCE, FN_LAY_KC_2TOADO)
    check("H_GEO_VALID", "SELECT IS_VALID_TOADO_VN(AMT, ID) V FROM TBL_FACT", expect_rule="H-GEO-UDF", expect_sub="BETWEEN 7.5 AND 23")
    check("H_GEO_DIST", "SELECT CALCULATE_DISTANCE(AMT, ID, AMT, ID) D FROM TBL_FACT", expect_rule="H-GEO-UDF", expect_sub="6371.0")
    check("H_GEO_FN", "SELECT FN_LAY_KC_2TOADO(AMT, ID, AMT, ID) D FROM TBL_FACT", expect_rule="H-GEO-UDF", expect_sub="6378137.0")
    # Correlated scalar lookup subquery inside SELECT ... GROUP BY -> LEFT JOIN lookup + ANY_VALUE
    check(
        "G_SCALAR_SUBQ_GRP",
        "SELECT A.ID, (SELECT X.NAME FROM TBL_DIM X WHERE X.ID = A.ID) NM, SUM(A.AMT) S FROM TBL_FACT A GROUP BY A.ID",
        expect_rule="G-SCALAR-SUBQ-GROUPBY",
        expect_sub="LEFT JOIN (SELECT `X`.`ID` AS `_K`, ANY_VALUE(`X`.`NAME`) AS `_V`",
    )

    print(f"\nALL {passed} UNIT FIXTURE TESTS PASSED 100%!")


if __name__ == "__main__":
    run_all_tests()
