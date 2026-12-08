-- ============================================================================
-- DataGov v5 Platform Cleanup Script (2026-11-26)
-- Target schema: DATAGOV (Oracle)
--
-- EXECUTION LOG (2026-11-26, 100%-confidence subset already executed):
--   [DONE] Section A: Retired 47 legacy PARTB_MENU_DEF rows, 7 empty legacy
--          parent menu headers, 182 SECTB_ROLE_PRIVILEGES menu grants, and
--          marked 10 SingleStore rows in SYNC_TBL_GOV_AND_LAKE as RETIRED
--          (SYNC_FREQUENCY = NULL).
--          Backup & rollback: E:\DATAGOV_ARCHIVE\app_datagov_cleanup_20261126\
--            - oracle_section_a_backup.json
--            - rollback_section_a.sql
--   [DONE] Section C-Safe: Dropped 250 zero-dependency, zero-FK, zero-code-ref
--          backup/old/tmp/test tables (~6,997.3 MB reclaimed, 0 errors).
--          Manifest: E:\DATAGOV_ARCHIVE\app_datagov_cleanup_20261126\dropped_zero_dep_tables.json
--   [DONE/IN-PROGRESS] Section B: PURGE USER_RECYCLEBIN (~802.8 MB) and drop
--          109,257 disabled legacy scheduler jobs (JOB_SYN_ALLTB_*,
--          RUN_JAR_SYNC_ALLTB_*, JOB_GEN_PURPOSE_ERR_*).
--
-- REMAINING (SECTION C-DEFERRED - REQUIRES LEGACY VIEW / PLSQL DECOMMISSION):
--   The tables below still have active Oracle USER_DEPENDENCIES (old VW_* views
--   and legacy PL/SQL packages/procedures) or legacy Java references, so they
--   were NOT dropped during the 100%-confidence cleanup:
--     - PARATB_ENGINE_CALCMAP001 (16 MB, 51 view deps, 35 plsql deps)
--     - PARGENTB_TABLE_LISTDYN001 (16 MB, 17 view deps, 10 plsql deps)
--     - TBL_CONVERTED_SS001 (155 MB, 7 view deps, 10 plsql deps)
--     - TBL_CONVERTED_SS001_FINAL_002 (518 MB, 4 plsql deps)
--     - ALLTB_CODE2VARCHAR001_ORG (2,069 MB, 5 view deps, 2 plsql deps)
--     - ALLTB_CODE2VARCHAR001 (232 MB, 10 view deps, 2 plsql deps)
--     - TBL_GETALL_TREE_ALL (576 MB, 3 view deps, 3 plsql deps)
--     - TBL_GETALL_TREE (161 MB, 5 view deps, 1 plsql dep)
--     - TB_METACALMAP_* / TB_CALCHK_* / THTREE_* (~6.7 GB, view/plsql deps)
--     - TBENGEN* (31 empty tables, referenced by legacy Oracle VW_* views)
--
--   NEVER DROP active v5 tables:
--     DG_*, PARTB_STATIC_ALLCODES, PARTB_STATIC_ALLCODES_PRO,
--     SECTB_USER_DEF, SECTB_ROLE_DEF, SECTB_ROLE_PRIVILEGES,
--     ALLTB_DEF_ALLTABLES001, ALLTB_DEF_TABLEMAP, DICT_COLUMNS001,
--     TBL_BUSINESS_GLOSSARY, TBL_KEYWORD_GROUP, VW_TBL_KEYWORD_GROUP,
--     TBL_KPI_KEY_COLUMN_JOIN, TBL_TABLE_DICTIONARY, METADATA_TABLE,
--     METADATA_VIEW, METADATA_NHANSU,
--     SR_ARTIFACT, SR_VERIFY_RESULT, SR_VAR_SNAPSHOT.
-- ============================================================================

-- Deferred cleanup template (uncomment ONLY after retiring legacy Oracle VW_*
-- views and PL/SQL CalcMap/SingleStore procedures):
/*
DECLARE
  v_dropped NUMBER := 0;
BEGIN
  FOR r IN (
    SELECT table_name
      FROM user_tables
     WHERE (table_name LIKE 'TB_METACALMAP_%'
         OR table_name LIKE 'TB_CALCHK_%'
         OR table_name LIKE 'THTREE_%'
         OR table_name LIKE 'ALLTB_CODE2%'
         OR table_name LIKE 'TBL_CONVERTED_SS%'
         OR table_name LIKE 'TBL_GETALL_TREE%'
         OR table_name LIKE 'TBENGEN%'
         OR table_name IN ('PARATB_ENGINE_CALCMAP001', 'PARGENTB_TABLE_LISTDYN001', 'PARAMTB_RMPAR_JOBSCHEDULER001', 'PARGEN_AUTO_FUNCTION001'))
       AND table_name NOT IN ('DICT_COLUMNS001', 'ALLTB_DEF_ALLTABLES001', 'ALLTB_DEF_TABLEMAP')
  ) LOOP
    BEGIN
      EXECUTE IMMEDIATE 'DROP TABLE "' || r.table_name || '" CASCADE CONSTRAINTS PURGE';
      v_dropped := v_dropped + 1;
    EXCEPTION
      WHEN OTHERS THEN
        DBMS_OUTPUT.PUT_LINE('SKIP ' || r.table_name || ': ' || SQLERRM);
    END;
  END LOOP;
  DBMS_OUTPUT.PUT_LINE('Dropped deferred legacy tables: ' || v_dropped);
END;
/
*/
