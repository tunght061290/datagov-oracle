-- =====================================================================================================
-- 06_PR_ENGINE_GENENGINECALCRUN001.sql — v2 (audit 2026-11-18). Base: source deployed on 204 on 2026-11-18.
--  P2-1  One run at a time (ENGINE_RUN_LOCK 'VIEW_CREATE'); TBL_CHECKMD_VIEW_OLD/NEW cleared per view only.
--  P2-6  View SQL read from ALLTB_CODE2CLOB (full text) instead of ALLTB_CODE2VARCHAR001 (31999 chars).
--  P2-7  TBL_CONVERTED_SS001 / _FINAL_002 / TBL_GEN_GROUP_VIEW rows are deleted after CREATE VIEW succeeds.
--  P2-8  Top-level "WHEN OTHERS THEN NULL" now logs to PR_LOG_PROCESS001 (and releases the lock).
-- =====================================================================================================
CREATE OR REPLACE PROCEDURE "PR_ENGINE_GENENGINECALCRUN001"(pPURPOSE_CODE in varchar2) is
  TYPE TYPARR_VIEW_REG001 IS TABLE OF PARGEN_AUTO_VIEW_REGISTRY001%ROWTYPE;
  L_ARR_VIEW_REG001 TYPARR_VIEW_REG001;
  TYPE TYPARR_CODE001 IS TABLE OF ALLTB_CODE2CLOB%ROWTYPE;
  L_ARR_CODE001 TYPARR_CODE001;

  --tunght add TBLENGEN%
  TYPE TYPARR_PAR_MAP002 IS TABLE OF TBL_MAPPING_PARENT_VIEW%ROWTYPE;
  L_ARR_PAR_MAP002 TYPARR_PAR_MAP002;

  L_PURPOSE_CODE          VARCHAR2(200) := pPURPOSE_CODE;
  L_DESTINATION_VIEW      VARCHAR2(2000) := '';
  L_PREV_DESTINATION_VIEW VARCHAR2(2000) := '';
  L_CLOB001               CLOB := ' ';
  L_CLOB002               CLOB := ' ';
  L_CLOB003               CLOB := ' ';
  L_CLOB004               CLOB := ' ';
  L_CLOB005               CLOB := ' ';
  L_CLOB006               CLOB := ' ';
  L_CLOB_JOIN001          CLOB := ' ';
  L_CLOB_SELECT001        CLOB := ' ';
  L_COUNT_JOIN            NUMBER(30) := 0;
  L_COUNT_SELECT          NUMBER(30) := 0;
  L_SEP_JOIN              VARCHAR2(4000) := ' ';
  L_SEP_SELECT            VARCHAR2(4000) := ' ';
  L_RULE_NAME             VARCHAR2(2000);
  L_EXECUTE_LEVEL         NUMBER(30) := 0;
  L_VIEW_LEVEL            NUMBER(30) := 0;
  L_ERRM                  VARCHAR2(4000) := ' ';
  V_FIELD_ALIAS VARCHAR2(128);
   
BEGIN
  PR_ENGINE_LOCK_ACQUIRE('VIEW_CREATE');

  UPDATE PARATB_ENGINE_CALCMAP001
     SET MYTIME = NVL(MYTIME, CURRENT_TIMESTAMP),
         MYID   = NVL(MYID, IDSERIAL_SEQ001.NEXTVAL)
   WHERE PURPOSE_CODE = L_PURPOSE_CODE
     AND (MYTIME IS NULL OR MYID IS NULL);
  COMMIT;

  SELECT *
    BULK COLLECT
    INTO L_ARR_VIEW_REG001
    FROM PARGEN_AUTO_VIEW_REGISTRY001
   WHERE MODULE_CODE = 'MATRIX'
     AND PURPOSE_CODE = L_PURPOSE_CODE
   ORDER BY EXECUTE_LEVEL;

  FOR I IN 1 .. L_ARR_VIEW_REG001.COUNT LOOP
    -- v2: full CLOB first (ALLTB_CODE2VARCHAR001 is cut at 31999 chars after whitespace compaction, which can
    -- yield a truncated-but-valid SQL); the VARCHAR copy stays as fallback for rows missing in ALLTB_CODE2CLOB.
    SELECT *
      BULK COLLECT
      INTO L_ARR_CODE001
      FROM ALLTB_CODE2CLOB
     where MYCODE = L_ARR_VIEW_REG001(I).SQL_CODE;
    IF L_ARR_CODE001.COUNT = 0 THEN
      SELECT *
        BULK COLLECT
        INTO L_ARR_CODE001
        FROM ALLTB_CODE2VARCHAR001
       where MYCODE = L_ARR_VIEW_REG001(I).SQL_CODE;
    END IF;
    IF L_ARR_CODE001.COUNT > 0 THEN
      BEGIN
        L_CLOB_SELECT001 := FN_GET_SELECT002(L_ARR_CODE001    (1).MYCLOB, L_ARR_VIEW_REG001(I).VIEW_CODE);

        -- check OLD COL,TYPE VIEW (v2: per view; COMPARE_TABLE_COLUMNS filters by view anyway)
        delete from TBL_CHECKMD_VIEW_OLD
         where TRIM(UPPER(table_name)) = TRIM(UPPER(L_ARR_VIEW_REG001(I).VIEW_CODE));
        commit;
     /*   insert into TBL_CHECKMD_VIEW_OLD
          (table_name, Column_Name, Data_Type, column_id,field_alias)
          select a.table_name, a.column_name, a.data_type, a.column_id,V_FIELD_ALIAS
            from user_tab_columns a
           where a.table_name = L_ARR_VIEW_REG001(I).VIEW_CODE;*/
   
        INSERT INTO TBL_CHECKMD_VIEW_OLD
          (table_name, column_name, data_type, column_id, field_alias)
        SELECT c.table_name,
         c.column_name,
         c.data_type,
         c.column_id,
         m.field_alias
        FROM user_tab_columns c
        JOIN (
            SELECT destination_view,
                   MAX(field_alias) AS field_alias
            FROM PARATB_ENGINE_CALCMAP001
            GROUP BY destination_view
        ) m
          ON TRIM(UPPER(m.destination_view)) = TRIM(UPPER(c.table_name))
        WHERE TRIM(UPPER(c.table_name)) =  TRIM(UPPER(L_ARR_VIEW_REG001(i).view_code));
         commit;

        L_CLOB001 := ' CREATE OR REPLACE VIEW ' || L_ARR_VIEW_REG001(I).VIEW_CODE ||
                     ' AS ';
        --TUNGHT ADD REPLACE VIEW TO TBLENGEN START
        DBMS_LOB.APPEND(L_CLOB001,L_CLOB_SELECT001  );
        -- TUNGHT ADD REPLACE VIEW TO TBLENGEN END

        PR_UPDATE_ALLTBCLOB001('PR_ENGINE_GENENGINECALCRUN001_L_CLOB001',
                               L_CLOB001);
        EXECUTE IMMEDIATE L_CLOB001;

        -- v2: conversion rows are cleared only AFTER the view was created. Before, a failing CREATE VIEW left the
        -- old Oracle view in place but had already deleted its TBL_CONVERTED_SS001 row (so nothing ran on the lake).
        delete from TBL_CONVERTED_SS001_FINAL_002
         where parent_table = L_ARR_VIEW_REG001(I).VIEW_CODE;
        delete from TBL_CONVERTED_SS001
         where VIEW_CODE = L_ARR_VIEW_REG001(I).VIEW_CODE;
        delete from TBL_GEN_GROUP_VIEW
         where VIEW_CODE = L_ARR_VIEW_REG001(I).VIEW_CODE;
        commit;
      
        -- SAFE RECREATE TBENGEN% TABLE FOR THE CURRENT VIEW ITSELF
        DECLARE
          v_my_name_table  VARCHAR2(200) := NULL;
          v_tmp_table      VARCHAR2(200) := NULL;
          v_create_success BOOLEAN := FALSE;
          v_sql_recreate   VARCHAR2(32000);
        BEGIN
          BEGIN
            SELECT NAME_TABLE 
              INTO v_my_name_table
              FROM PARGENTB_TABLE_LISTDYN001
             WHERE ENGINE_TABLE_NAME = L_ARR_VIEW_REG001(I).VIEW_CODE
               AND ROWNUM = 1;
          EXCEPTION
            WHEN OTHERS THEN
              v_my_name_table := NULL;
          END;

          IF v_my_name_table IS NOT NULL THEN
            v_tmp_table := SUBSTR(v_my_name_table, 1, 26) || '_TMP';
            
            BEGIN
              EXECUTE IMMEDIATE 'DROP TABLE ' || v_tmp_table || ' PURGE';
            EXCEPTION
              WHEN OTHERS THEN NULL;
            END;

            BEGIN
              EXECUTE IMMEDIATE 'CREATE TABLE ' || v_tmp_table || ' AS SELECT * FROM ' || L_ARR_VIEW_REG001(I).VIEW_CODE || ' WHERE 1=0';
              v_create_success := TRUE;
            EXCEPTION
              WHEN OTHERS THEN
                v_create_success := FALSE;
            END;

            IF NOT v_create_success THEN
              BEGIN
                v_sql_recreate := 'CREATE TABLE ' || v_tmp_table || ' ( ';
                FOR rec IN (SELECT column_name, data_type, data_length, data_precision, data_scale
                              FROM user_tab_columns
                             WHERE table_name = L_ARR_VIEW_REG001(I).VIEW_CODE
                             ORDER BY column_id) LOOP
                  IF rec.data_type IN ('VARCHAR2', 'CHAR', 'NCHAR', 'NVARCHAR2') THEN
                    v_sql_recreate := v_sql_recreate || '"' || rec.column_name || '" ' || rec.data_type || '(' || rec.data_length || '), ';
                  ELSIF rec.data_type = 'NUMBER' THEN
                    IF rec.data_precision IS NOT NULL AND rec.data_scale IS NOT NULL THEN
                      v_sql_recreate := v_sql_recreate || '"' || rec.column_name || '" NUMBER(' || rec.data_precision || ',' || rec.data_scale || '), ';
                    ELSE
                      v_sql_recreate := v_sql_recreate || '"' || rec.column_name || '" NUMBER, ';
                    END IF;
                  ELSIF rec.data_type = 'FLOAT' THEN
                    IF rec.data_precision IS NOT NULL THEN
                      v_sql_recreate := v_sql_recreate || '"' || rec.column_name || '" FLOAT(' || rec.data_precision || '), ';
                    ELSE
                      v_sql_recreate := v_sql_recreate || '"' || rec.column_name || '" FLOAT, ';
                    END IF;
                  ELSE
                    v_sql_recreate := v_sql_recreate || '"' || rec.column_name || '" ' || rec.data_type || ', ';
                  END IF;
                END LOOP;
                v_sql_recreate := RTRIM(v_sql_recreate, ', ') || ')';
                EXECUTE IMMEDIATE v_sql_recreate;
                v_create_success := TRUE;
              EXCEPTION
                WHEN OTHERS THEN
                  v_create_success := FALSE;
              END;
            END IF;

            -- Only drop existing table and rename if temp table creation succeeded!
            IF v_create_success THEN
              BEGIN
                EXECUTE IMMEDIATE 'DROP TABLE ' || v_my_name_table || ' PURGE';
              EXCEPTION
                WHEN OTHERS THEN NULL;
              END;

              BEGIN
                EXECUTE IMMEDIATE 'ALTER TABLE ' || v_tmp_table || ' RENAME TO ' || v_my_name_table;
              EXCEPTION
                WHEN OTHERS THEN NULL;
              END;
            END IF;
          END IF;
        EXCEPTION
          WHEN OTHERS THEN
            NULL;
        END;

        -- check NEW COL,TYPE VIEW (v2: per view)
        delete from TBL_CHECKMD_VIEW_NEW
         where TRIM(UPPER(table_name)) = TRIM(UPPER(L_ARR_VIEW_REG001(I).VIEW_CODE));
        commit;
        insert into TBL_CHECKMD_VIEW_NEW
          (table_name, Column_Name, Data_Type, column_id,field_alias)
          /*select a.table_name, a.column_name, a.data_type, a.column_id
            from user_tab_columns a
           where a.table_name = L_ARR_VIEW_REG001(I).VIEW_CODE;
        commit;*/
        SELECT c.table_name,
         c.column_name,
         c.data_type,
         c.column_id,
         m.field_alias
        FROM user_tab_columns c
        JOIN (
            SELECT destination_view,
                   MAX(field_alias) AS field_alias
            FROM PARATB_ENGINE_CALCMAP001
            GROUP BY destination_view
        ) m
          ON TRIM(UPPER(m.destination_view)) = TRIM(UPPER(c.table_name))
        WHERE TRIM(UPPER(c.table_name)) =  TRIM(UPPER(L_ARR_VIEW_REG001(i).view_code));
         commit; 
        
      
        ----
      
        PR_UPDATE_AUTOVIEW_REG001('MATRIX',
                                  L_ARR_VIEW_REG001(I).PURPOSE_CODE,
                                  L_ARR_VIEW_REG001(I).EXECUTE_LEVEL,
                                  L_ARR_VIEW_REG001(I).VIEW_CODE,
                                  L_ARR_VIEW_REG001(I).SQL_CODE,
                                  'Y');
        
        pr_update_clob001_ss(L_ARR_VIEW_REG001(I).PURPOSE_CODE,
                             L_ARR_VIEW_REG001(I).VIEW_CODE,
                             L_ARR_VIEW_REG001(I).SQL_CODE,
                             L_CLOB_SELECT001);
        
        
        ---
      
        delete from TBL_INSERT_COUNT_LOG
         where view_code = L_ARR_VIEW_REG001(I).VIEW_CODE;
        commit;
      
        --GEN TREEDYN,LISTDYN,CONVERT VIEW TO SS
        PR_CONVERT_ORA_SS_002(L_ARR_VIEW_REG001(I).VIEW_CODE);
        PR_ENGINE_GENTABLE_LAKEDYN001_PARAM(L_ARR_VIEW_REG001(I).VIEW_CODE);
      --insert SQL CODE REPLACE TBLENGEN
        
        
        --GEN FINAL SQL GROUP
        --PR_GEN_SQL_OPTIMIZED001(L_ARR_VIEW_REG001(I).VIEW_CODE);
        
      EXCEPTION
        WHEN OTHERS THEN
          L_ERRM := 'ERROR:' || SUBSTR(SQLERRM, 1, 3800);
          PR_UPDATE_AUTOVIEW_REG001('MATRIX',
                                    L_ARR_VIEW_REG001(I).PURPOSE_CODE,
                                    L_ARR_VIEW_REG001(I).EXECUTE_LEVEL,
                                    L_ARR_VIEW_REG001(I).VIEW_CODE,
                                    L_ARR_VIEW_REG001(I).SQL_CODE,
                                    L_ERRM);
          --xoa log insert 
          delete from TBL_INSERT_COUNT_LOG
           where view_code = L_ARR_VIEW_REG001(I).VIEW_CODE;
          commit;
      END;
    ELSE
      PR_UPDATE_AUTOVIEW_REG001('MATRIX',
                                L_ARR_VIEW_REG001(I).PURPOSE_CODE,
                                L_ARR_VIEW_REG001(I).EXECUTE_LEVEL,
                                L_ARR_VIEW_REG001(I).VIEW_CODE,
                                L_ARR_VIEW_REG001(I).SQL_CODE,
                                'ERROR: NO SQL');
      --xoa log insert                           
      delete from TBL_INSERT_COUNT_LOG
       where view_code = L_ARR_VIEW_REG001(I).VIEW_CODE;
      commit;
    END IF;
    ---TUNGHT ADD COMMENT TO INSERT ALL DESTINATION VIEW START
    -- IF I=L_ARR_VIEW_REG001.COUNT THEN
  
    DELETE FROM ALLTB_DEF_ALLTABLES001
     WHERE TABLE_CODE in (L_ARR_VIEW_REG001(I).VIEW_CODE);
  COMMIT;
    
    INSERT 
    INTO ALLTB_DEF_ALLTABLES001
      (TABLE_CODE, SEQ, FIELD_CODE, DATA_TYPE, DATA_LENGTH, FIELD_DESC)
      SELECT TABLE_NAME TABLE_CODE,
             COLUMN_ID SEQ,
             COLUMN_NAME FIELD_CODE,
             DATA_TYPE,
             DATA_LENGTH,
             replace(lower(COLUMN_NAME), '_', ' ')
        FROM USER_TAB_COLUMNS
       WHERE TABLE_NAME IN (L_ARR_VIEW_REG001(I).VIEW_CODE);
    --  PR_UPDATE_ALLTBCLOB001('PR_ENGINE_GENENGINECALCRUN001_XP_COUNT',L_ARR_VIEW_REG001.COUNT || ', L_PURPOSE_CODE: ' || L_PURPOSE_CODE ||
    -- ', VIEW_CODE: ' || L_ARR_VIEW_REG001(I).VIEW_CODE);
   COMMIT;
  
  -- END IF;
  ---TUNGHT ADD COMMENT TO INSERT ALL DESTINATION VIEW END
  END LOOP;
  PR_ENGINE_LOCK_RELEASE('VIEW_CREATE');

EXCEPTION
  WHEN OTHERS THEN
    -- v2: was "WHEN OTHERS THEN NULL" (silent). Still not re-raised, because PR_GEN_VIEW_FROM_PURPOSE_CODE loops
    -- over all purposes and a raise would stop the whole batch; per-view errors are recorded in the registry above.
    PR_LOG_PROCESS001('E', SUBSTR('PR_ENGINE_GENENGINECALCRUN001~' || L_PURPOSE_CODE || '~ERROR=' || SQLERRM ||
                                  ' @ ' || DBMS_UTILITY.FORMAT_ERROR_BACKTRACE, 1, 3500));
    PR_ENGINE_LOCK_RELEASE('VIEW_CREATE');
END;
/
