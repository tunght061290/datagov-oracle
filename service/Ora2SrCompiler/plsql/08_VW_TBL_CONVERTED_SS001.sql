-- =====================================================================================================
-- 08_VW_TBL_CONVERTED_SS001.sql — fail-closed executor input on 204 / StarRocks (audit 2026-11-18, finding P0-2)
--
-- Deployed version (2026-11-18):
--   CASE WHEN sr.sr_sql IS NOT NULL THEN <SR_ARTIFACT VERIFIED+cutover>
--        WHEN b.sql_singlestore_replace_new IS NULL THEN a.sql_singlestore      <- regex SingleStore SQL
--        ELSE b.sql_singlestore_replace_new END                                  <- regex SingleStore SQL
-- => every view that Ora2SrCompiler did NOT verify silently fell back to the regex conversion written for
--    SingleStore and was executed on StarRocks (plan invariant I2: only VERIFIED SQL is published).
--
-- This version exposes ONLY SR_ARTIFACT SQL that is IS_ACTIVE='Y', STATUS='VERIFIED', CUTOVER_FLAG='Y' and fits
-- VARCHAR2(32000) (the compiler refuses longer SQL). Anything else -> SQL_SINGLESTORE IS NULL:
--   * StateInsertData fails the view with "No VERIFIED StarRocks SQL" and skips its dependants,
--   * ExecuteSqlTree001.processRunViewsToSS logs "Convert view khong thanh cong".
-- The LEFT JOIN on TBL_CONVERTED_SS001_FINAL_002 is removed: it was only used for the fallback and could return
-- several rows per view (SELECT DISTINCT over three columns).
--
-- ONLY for the StarRocks environment (Oracle 204). Do not deploy on the SingleStore environment (Oracle .61).
-- Rollback: backup_db_20261118/VW_TBL_CONVERTED_SS001.view.sql
-- =====================================================================================================
CREATE OR REPLACE VIEW VW_TBL_CONVERTED_SS001 AS
SELECT a.id,
       a.mylevel,
       a.view_code,
       a.is_table,
       a.name_table,
       a.create_table_sql,
       a.sql_singlestore AS final_sql_code,
       CASE
         WHEN sr.sr_sql IS NOT NULL AND DBMS_LOB.GETLENGTH(sr.sr_sql) <= 32000 THEN
          CAST(DBMS_LOB.SUBSTR(sr.sr_sql, 32000, 1) AS VARCHAR2(32000))
       END sql_singlestore,
       1 AS status,
       CAST(NULL AS VARCHAR2(1000)) AS error_message,
       0 AS flag_replace_genview,
       a.flag_insert_data_tblgen,
       a.flag_change_col,
       CAST(NULL AS TIMESTAMP(6)) AS execute_at,
       a.priority
  FROM TBL_CONVERTED_SS001 a
  LEFT JOIN (SELECT view_code, sr_sql
               FROM SR_ARTIFACT
              WHERE is_active = 'Y'
                AND cutover_flag = 'Y'
                AND status = 'VERIFIED') sr
    ON a.view_code = sr.view_code;
