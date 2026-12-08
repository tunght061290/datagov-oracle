select a.id,
       a.mylevel,
       a.view_code,
       a.is_table,
       a.name_table,
       a.create_table_sql,
       a.sql_singlestore as final_sql_code,
       case
         when sr.sr_sql is not null then
          CAST(DBMS_LOB.SUBSTR(sr.sr_sql, 32000, 1) AS VARCHAR2(32000))
         when b.sql_singlestore_replace_new is null then
          a.sql_singlestore
         else
          b.sql_singlestore_replace_new
       end sql_singlestore,
       1 as status,
       cast(null as varchar2(1000)) as error_message,
       0 as flag_replace_genview,
       a.flag_insert_data_tblgen,
       a.flag_change_col,
       cast(null as timestamp(6)) as execute_at,
       a.priority
  FROM TBL_CONVERTED_SS001 a
  LEFT JOIN (SELECT DISTINCT parent_table,
                             sql_singlestore_replace_new,
                             sql_singlestore_replace
               FROM TBL_CONVERTED_SS001_FINAL_002) b
    ON a.view_code = b.parent_table
  LEFT JOIN (SELECT view_code, sr_sql
               FROM SR_ARTIFACT
              WHERE is_active = 'Y' AND cutover_flag = 'Y' AND status = 'VERIFIED') sr
    ON a.view_code = sr.view_code