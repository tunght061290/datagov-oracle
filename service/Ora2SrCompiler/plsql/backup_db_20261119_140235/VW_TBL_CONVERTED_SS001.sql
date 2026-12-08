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
