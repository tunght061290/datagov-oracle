-- =====================================================================================================
-- 09_VW_TBL_CONVERTED_SS001_FRESHNESS.sql — executor never runs SQL compiled from an older version of the view
-- (2026-11-19, follows 08_VW_TBL_CONVERTED_SS001.sql). NOT DEPLOYED: needs approval.
--
-- Gap: PR_ENGINE_GENENGINECALCRUN001 regenerates the Oracle view, sets VIEW_STATUS = 'Y' and runs the PL/SQL
-- SingleStore convert, but does not recompile SR_ARTIFACT. The active VERIFIED artifact still holds the StarRocks
-- SQL of the PREVIOUS view definition and 08 keeps exposing it (25-150 regenerations per day in November 2026).
--
-- Change: SR SQL is exposed only when the artifact was created at or after the view's last generation
-- (MAX(PARGEN_AUTO_VIEW_REGISTRY001.MYTIME)). A regenerated view gets SQL_SINGLESTORE = NULL until it is
-- converted again; StateInsertData then fails it with "No VERIFIED StarRocks SQL" instead of loading stale data.
-- Pair it with the sweep that recompiles regenerated views before each executor run:
--     python -I cli.py convert-view --pending executor --execute --cutover
--
-- On 2026-11-19 09:45 no active cutover artifact is older than its view's generation, so deploying this changes
-- no current result. ONLY for the StarRocks environment (Oracle 204).
-- Rollback: 08_VW_TBL_CONVERTED_SS001.sql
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
         WHEN sr.sr_sql IS NOT NULL
          AND DBMS_LOB.GETLENGTH(sr.sr_sql) <= 32000
          AND (g.last_gen IS NULL OR sr.created_at >= g.last_gen) THEN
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
  LEFT JOIN (SELECT view_code, sr_sql, created_at
               FROM SR_ARTIFACT
              WHERE is_active = 'Y'
                AND cutover_flag = 'Y'
                AND status = 'VERIFIED') sr
    ON a.view_code = sr.view_code
  -- only SUCCESSFUL generations count: a failed regeneration ('ERROR:...') leaves the previous Oracle view in place,
  -- so the artifact compiled from it stays valid (same rule as cli.py convert-view --pending)
  LEFT JOIN (SELECT view_code, MAX(mytime) AS last_gen
               FROM PARGEN_AUTO_VIEW_REGISTRY001
              WHERE view_status = 'Y'
              GROUP BY view_code) g
    ON a.view_code = g.view_code;
