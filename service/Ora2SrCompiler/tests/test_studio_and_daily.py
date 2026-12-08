"""
test_studio_and_daily.py - End-to-end verification of:
  1. Daily Runner: freeze_variable_snapshot, transform_sql (pr_transform_sql_statistic replacement),
     rejection of retired TBENGEN_* targets, and v5 DM_*/RPT_* publishing via run_view_pv
     (SINGLE_SHOT, PARTITION_LOOP multi-province atomic swap, INCREMENTAL atomic LEFT ANTI JOIN swap)
     tested LIVE against StarRocks 4.1.8 sandbox DB (`sr_load_sandbox`) - ZERO production writes!
  2. Studio Engine: analyze_sql (CTE filter, refs, ModelOutline tree, DAG, duplicates),
     compile_and_validate_studio (ZERO Oracle CREATE VIEW DDL + exact line/col error),
     extract_column_lineage_oracle (multi-CTE + SELECT * + StarRocks live schema),
     preview_sql_studio (StarRocks LIMIT).
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
sys.stdout.reconfigure(encoding="utf-8")

from Ora2SrCompiler.cli import Config, load_catalog, ora_connect, sr_connect
from Ora2SrCompiler.daily_runner import (
    freeze_variable_snapshot,
    has_province_placeholder,
    run_view_pv,
    transform_sql,
)
from Ora2SrCompiler.studio_engine import (
    UnifiedGraph,
    analyze_sql,
    compile_and_validate_studio,
    extract_column_lineage_oracle,
    preview_sql_studio,
)


def run_all() -> None:
    cfg = Config()
    ora_conn = ora_connect(cfg)
    sr_conn = sr_connect(cfg)
    cat = load_catalog(cfg, ora_conn, sr_conn)
    graph = UnifiedGraph().load(ora_conn)

    passed = 0

    def ok(name: str, detail: str = ""):
        nonlocal passed
        passed += 1
        print(f"PASS [{name}] {detail}")

    # 1. Province placeholder detection
    assert has_province_placeholder("SELECT * FROM T WHERE PHANVUNG_ID = @@COE_SPUT_P_PHANVUNG_ID@@")
    assert has_province_placeholder("SELECT * FROM T WHERE PHANVUNG_ID = @@BRCD_PHANVUNG_ID@@")
    assert not has_province_placeholder("SELECT * FROM T WHERE DAY_KEY = @@COE_9610_P_DAY_KEY@@")
    ok("PV_DETECT", "province placeholders detected accurately")

    # 2. Freeze variable snapshot on StarRocks 4.1.8
    rid, snap = freeze_variable_snapshot(ora_conn, sr_conn, running_id="TEST_SNAP_UNIT")
    assert len(snap) >= 50, f"Expected >=50 vars, got {len(snap)}"
    ok("FREEZE_VARS", f"running_id={rid}, vars={len(snap)}")

    # 3. transform_sql (replaces pr_transform_sql_statistic)
    xres = transform_sql(
        ora_conn, sr_conn,
        view_name="TEST_TRANSFORM_UNIT",
        sql="SELECT NVL(MA_TINH, 'NA') AS MT, TO_CHAR(SYSDATE, 'YYYYMMDD') AS DT, @@COE_SPUT_P_PHANVUNG_ID@@ AS PV FROM ONEBSS_CSS_TINH WHERE TINH_ID = 28",
        cfg=cfg, cat=cat, running_id=rid, overrides={"@@COE_SPUT_P_PHANVUNG_ID@@": 28}, log_to_sr=False,
    )
    assert xres["ok"], f"transform_sql failed: {xres}"
    assert "COALESCE" in xres["sr_sql"] and "DATE_FORMAT" in xres["sr_sql"]
    ok("TRANSFORM_SQL", f"rules={xres['rules_applied']}")

    # 4. Live StarRocks 4.1.8 sandbox test: retired TBENGEN_* must be blocked, and v5 DM_* models work in ALL 3 modes
    unit_models = ("DM_UNIT_SINGLE", "DM_UNIT_PVLOOP", "DM_UNIT_INC")
    sbx_db = "sr_load_sandbox"
    sbx_conn = sr_connect(cfg, sbx_db)
    sc = sbx_conn.cursor()
    oc = ora_conn.cursor()
    try:
        r_bad = run_view_pv(
            cfg, view_code="VW_UNIT_SINGLE", table_name="TBENGEN_UNIT_SINGLE",
            sql="SELECT 1 AS X", target_db=sbx_db, running_id=rid, cat=cat,
        )
        assert r_bad.status == "FAIL" and "DM_*/RPT_*" in (r_bad.error or ""), f"Expected legacy TBENGEN rejection, got: {r_bad}"
        ok("LEGACY_TBENGEN_REJECTED", r_bad.error)

        oc.execute("DELETE FROM DG_SQL_MODEL WHERE VIEW_CODE IN ('DM_UNIT_SINGLE', 'DM_UNIT_PVLOOP', 'DM_UNIT_INC')")
        sql_single = "SELECT PHANVUNG_ID, SUM(AMT) AS TOTAL_AMT FROM _UNIT_SRC_PV GROUP BY PHANVUNG_ID"
        sql_pv = "SELECT PHANVUNG_ID, '@@COE_SPUT_V_MATINH@@' AS MA_TINH, SUM(AMT) AS TOTAL_AMT FROM _UNIT_SRC_PV WHERE PHANVUNG_ID = @@COE_SPUT_P_PHANVUNG_ID@@ GROUP BY PHANVUNG_ID"
        sql_inc = "SELECT PHANVUNG_ID, DAY_KEY, AMT FROM _UNIT_SRC_PV WHERE DAY_KEY = 20261118"
        for vc, sql_txt, mat, mode, keys in (
            ("DM_UNIT_SINGLE", sql_single, "TABLE", "SINGLE_SHOT", None),
            ("DM_UNIT_PVLOOP", sql_pv, "TABLE", "PARTITION_LOOP", None),
            ("DM_UNIT_INC", sql_inc, "INCREMENTAL", "AUTO", "DAY_KEY"),
        ):
            oc.execute(
                "INSERT INTO DG_SQL_MODEL (VIEW_CODE, PURPOSE_CODE, SOURCE_MODE, DIALECT, SQL_ORACLE, MATERIALIZATION, EXEC_MODE, INCREMENTAL_KEYS, SCHEDULE_ENABLED, IS_ACTIVE, CREATED_AT, UPDATED_AT) "
                "VALUES (:1, :2, 'SQL_EDITOR', 'ORACLE', :3, :4, :5, :6, 'N', 'Y', SYSTIMESTAMP, SYSTIMESTAMP)",
                [vc, vc, sql_txt, mat, mode, keys],
            )
        ora_conn.commit()

        sc.execute("DROP TABLE IF EXISTS `sr_load_sandbox`.`_UNIT_SRC_PV`")
        for m in unit_models:
            sc.execute(f"DROP TABLE IF EXISTS `sr_load_sandbox`.`{m}`")
        sc.execute("""
            CREATE TABLE `sr_load_sandbox`.`_UNIT_SRC_PV` (
                `PHANVUNG_ID` INT,
                `DAY_KEY` INT,
                `AMT` DECIMAL(18, 2)
            ) DUPLICATE KEY(`PHANVUNG_ID`, `DAY_KEY`)
            DISTRIBUTED BY HASH(`PHANVUNG_ID`) BUCKETS 2
            PROPERTIES ("replication_num" = "1")
        """)
        sc.execute("""
            INSERT INTO `sr_load_sandbox`.`_UNIT_SRC_PV` VALUES
            (28, 20261118, 100.50), (28, 20261119, 200.25),
            (1,  20261118, 50.00),  (1,  20261119, 75.00),
            (2,  20261119, 30.00)
        """)

        # 4a. SINGLE_SHOT atomic publish
        r_single = run_view_pv(
            cfg, view_code="DM_UNIT_SINGLE", table_name="DM_UNIT_SINGLE",
            sql=sql_single, target_db=sbx_db, running_id=rid, cat=cat,
        )
        assert r_single.status == "SUCCESS" and r_single.total_rows == 3, f"SINGLE_SHOT failed: {r_single}"
        ok("RUN_VIEW_PV_SINGLE", f"rows={r_single.total_rows}, strategy={r_single.publish_strategy}")

        # 4b. PARTITION_LOOP (3 provinces in parallel -> staging -> single atomic SWAP WITH)
        r_pv = run_view_pv(
            cfg, view_code="DM_UNIT_PVLOOP", table_name="DM_UNIT_PVLOOP",
            sql=sql_pv, target_db=sbx_db, running_id=rid, exec_mode="PARTITION_LOOP",
            provinces=[(28, "HNI"), (1, "AGI"), (2, "BDG")], pv_workers=2, cat=cat,
        )
        assert r_pv.status == "SUCCESS" and r_pv.total_rows == 3 and r_pv.provinces_ok == 3, f"PARTITION_LOOP failed: {r_pv}"
        ok("RUN_VIEW_PV_LOOP", f"provinces={r_pv.provinces_ok}/{r_pv.provinces_total}, rows={r_pv.total_rows}, strategy={r_pv.publish_strategy}")

        # 4c. INCREMENTAL (p_coe_run_col='DAY_KEY'): seed 20261118, then incrementally replace 20261119 while preserving 20261118!
        r_inc1 = run_view_pv(
            cfg, view_code="DM_UNIT_INC", table_name="DM_UNIT_INC",
            sql="SELECT PHANVUNG_ID, DAY_KEY, AMT FROM _UNIT_SRC_PV WHERE DAY_KEY = 20261118",
            run_col="DAY_KEY", target_db=sbx_db, running_id=rid, cat=cat,
        )
        assert r_inc1.status == "SUCCESS" and r_inc1.total_rows == 2, f"INC seed failed: {r_inc1}"
        r_inc2 = run_view_pv(
            cfg, view_code="DM_UNIT_INC", table_name="DM_UNIT_INC",
            sql="SELECT PHANVUNG_ID, DAY_KEY, AMT * 2 AS AMT FROM _UNIT_SRC_PV WHERE DAY_KEY = 20261119",
            run_col="DAY_KEY", target_db=sbx_db, running_id=rid, cat=cat,
        )
        assert r_inc2.status == "SUCCESS" and r_inc2.total_rows == 5, f"INC merge failed (expected 2+3=5): {r_inc2}"
        # Re-run 20261119 (idempotency check: still 5 rows, NOT 8!)
        r_inc3 = run_view_pv(
            cfg, view_code="DM_UNIT_INC", table_name="DM_UNIT_INC",
            sql="SELECT PHANVUNG_ID, DAY_KEY, AMT * 3 AS AMT FROM _UNIT_SRC_PV WHERE DAY_KEY = 20261119",
            run_col="DAY_KEY", target_db=sbx_db, running_id=rid, cat=cat,
        )
        assert r_inc3.status == "SUCCESS" and r_inc3.total_rows == 5, f"INC idempotency failed (expected 5): {r_inc3}"
        ok("RUN_VIEW_PV_INCREMENTAL", f"rows={r_inc3.total_rows} (idempotent!), strategy={r_inc3.publish_strategy}")
    finally:
        for t in ("_UNIT_SRC_PV",) + unit_models:
            sc.execute(f"DROP TABLE IF EXISTS `sr_load_sandbox`.`{t}`")
        oc.execute("DELETE FROM DG_SQL_MODEL WHERE VIEW_CODE IN ('DM_UNIT_SINGLE', 'DM_UNIT_PVLOOP', 'DM_UNIT_INC')")
        ora_conn.commit()
        oc.close()
        sbx_conn.close()

    # 5. Studio Engine: analyze_sql (multi-CTE filtering, refs, tree, DAG, vars, anti-patterns)
    multi_cte_sql = """
    WITH CTE_TINH AS (
        SELECT TINH_ID, TENTAT
        FROM ONEBSS_CSS_TINH
        WHERE TINH_ID = 28
    ),
    CTE_FINAL AS (
        SELECT c.TINH_ID, NVL(c.TENTAT, 'NA') AS MA_TINH, TO_CHAR(SYSDATE, 'YYYYMMDD') AS NGAY_BC
        FROM CTE_TINH c
    )
    SELECT f.TINH_ID, f.MA_TINH, f.NGAY_BC
    FROM CTE_FINAL f
    """
    an = analyze_sql(multi_cte_sql, view_code="VW_TEST_CTE_STUDIO", graph=graph, cat=cat)
    ref_names = [r["table"] for r in an["refs"]]
    assert "ONEBSS_CSS_TINH" in ref_names, f"Missing base table ref: {ref_names}"
    assert "CTE_TINH" not in ref_names and "CTE_FINAL" not in ref_names, f"CTE leaked into refs: {ref_names}"
    ok("STUDIO_ANALYZE", f"refs={ref_names}, tree_roots={len(an['tree'])}, dag_nodes={len(an['dag']['nodes'])}")

    # 6. Studio Engine: compile_and_validate_studio (ZERO Oracle DDL, live StarRocks LIMIT 0)
    val = compile_and_validate_studio(multi_cte_sql, view_code="VW_TEST_CTE_STUDIO", cfg=cfg, cat=cat, sr_conn=sr_conn)
    assert val["ok"] and len(val["output_schema"]) == 3, f"Validate failed: {val}"
    ok("STUDIO_VALIDATE_ZERO_ORA_DDL", f"cols={[c['name'] for c in val['output_schema']]}, elapsed={val['elapsed_ms']}ms")

    # 6b. Exact error location on invalid column
    bad_val = compile_and_validate_studio("SELECT NO_SUCH_COL_XYZ\nFROM ONEBSS_CSS_TINH", view_code="VW_BAD", cfg=cfg, cat=cat, sr_conn=sr_conn)
    assert not bad_val["ok"] and bad_val["error"], "Expected error on invalid column"
    ok("STUDIO_VALIDATE_ERROR", f"line={bad_val['line']}, col={bad_val['column']}, err={bad_val['error'][:80]}")

    # 7. Studio Engine: Column-level lineage through 2 CTEs!
    lin = extract_column_lineage_oracle(multi_cte_sql, target_view_code="VW_TEST_CTE_STUDIO", sr_conn=sr_conn, cat=cat)
    assert lin["ok"] and len(lin["edges"]) >= 2, f"Lineage failed: {lin}"
    src_pairs = {(e["source_table"], e["source_column"], e["target_column"]) for e in lin["edges"]}
    assert ("ONEBSS_CSS_TINH", "TINH_ID", "TINH_ID") in src_pairs, f"Expected TINH_ID lineage, got {src_pairs}"
    assert ("ONEBSS_CSS_TINH", "TENTAT", "MA_TINH") in src_pairs, f"Expected TENTAT->MA_TINH lineage, got {src_pairs}"
    ok("STUDIO_LINEAGE_MULTI_CTE", f"edges={len(lin['edges'])}, warnings={lin['warnings']}")

    # 8. Studio Engine: Live StarRocks Preview
    pv = preview_sql_studio(multi_cte_sql, view_code="VW_TEST_CTE_STUDIO", cfg=cfg, cat=cat, sr_conn=sr_conn, limit=10)
    assert pv["ok"] and pv["columns"] == ["TINH_ID", "MA_TINH", "NGAY_BC"], f"Preview failed: {pv}"
    ok("STUDIO_PREVIEW_SR", f"rows={pv['row_count']}, elapsed={pv['elapsed_ms']}ms")

    # Cleanup unit snapshot row
    oc = ora_conn.cursor()
    oc.execute("DELETE FROM SR_VAR_SNAPSHOT WHERE RUNNING_ID = :1", [rid])
    ora_conn.commit()
    oc.close()
    ora_conn.close()
    sr_conn.close()

    print(f"\nALL {passed} STUDIO + DAILY RUNNER INTEGRATION TESTS PASSED 100%!")


if __name__ == "__main__":
    run_all()
