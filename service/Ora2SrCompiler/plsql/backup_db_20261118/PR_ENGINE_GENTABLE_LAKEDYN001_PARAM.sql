CREATE OR REPLACE PROCEDURE             PR_ENGINE_GENTABLE_LAKEDYN001_PARAM(L_VIEWCODE VARCHAR2) IS

  TYPE TYPARR_GEN_TBL001 IS TABLE OF TBL_CONVERTED_SS001_FINAL_002%ROWTYPE;
  L_ARR_GEN_TBL001 TYPARR_GEN_TBL001;

  TYPE TYPARR_PARENT IS TABLE OF VARCHAR2(200);
  L_ARR_PARENT TYPARR_PARENT;

  L_PARENT       VARCHAR2(200);
  L_SQL_ORIGIN   CLOB;
  L_SQL_REPLACED CLOB;

BEGIN

  --delete
  delete from TBL_CONVERTED_SS001_FINAL_002 a
   where a.parent_table = L_VIEWCODE;
  commit;
  INSERT INTO TBL_CONVERTED_SS001_FINAL_002
    (mylevel,
     table_code,
     name_table,
     parent_table,
     final_sql_code,
     sql_singlestore,
     is_processed,
     sql_singlestore_replace,
     status)
    SELECT A.*,
           A.SQL_SINGLESTORE AS SQL_SINGLESTORE_REPLACE,
           CAST(NULL AS VARCHAR(255)) AS STATUS
      FROM VW_GENSQL_CREATE_TABLE002 A
     WHERE parent_table = L_VIEWCODE;
  commit;

  -- Get all
  SELECT *
    BULK COLLECT
    INTO L_ARR_GEN_TBL001
    FROM TBL_CONVERTED_SS001_FINAL_002
   WHERE parent_table = L_VIEWCODE;

  -- distinct parent_table
  SELECT DISTINCT parent_table
    BULK COLLECT
    INTO L_ARR_PARENT
    FROM TBL_CONVERTED_SS001_FINAL_002
   WHERE parent_table = L_VIEWCODE;

  --
  FOR I IN 1 .. L_ARR_PARENT.COUNT LOOP
    L_PARENT := L_ARR_PARENT(I);

    -- Lay SQL cua parent_table
    SELECT sql_singlestore
      INTO L_SQL_ORIGIN
      FROM TBL_CONVERTED_SS001_FINAL_002
     WHERE parent_table = L_PARENT
       AND ROWNUM = 1;

    -- gan chuoi replace
    L_SQL_REPLACED := L_SQL_ORIGIN;

    -- Loop  table_code thuoc parent_table
    FOR K IN 1 .. L_ARR_GEN_TBL001.COUNT LOOP
      IF L_ARR_GEN_TBL001(K).parent_table = L_PARENT THEN

       -- PR_LOB2LOB_REPLACE002(L_SQL_REPLACED,
      --                        L_ARR_GEN_TBL001(K).TABLE_CODE,
       --                       L_ARR_GEN_TBL001(K).NAME_TABLE || ' ');
                              
        L_SQL_REPLACED := REGEXP_REPLACE(L_SQL_REPLACED,
                            '(^|\W)' || L_ARR_GEN_TBL001(K).TABLE_CODE ||
                            '($|\W)',
                            '\1' || L_ARR_GEN_TBL001(K).NAME_TABLE || '\2');
        -- END ---
      END IF;
    END LOOP;

    -- update
    FOR K IN 1 .. L_ARR_GEN_TBL001.COUNT LOOP
      IF L_ARR_GEN_TBL001(K).parent_table = L_PARENT THEN
        UPDATE TBL_CONVERTED_SS001_FINAL_002
           SET sql_singlestore_replace     = 'CREATE VIEW ' || parent_table ||
                                             ' AS ' || CHR(10) ||
                                             L_SQL_REPLACED,
               sql_singlestore_replace_NEW = L_SQL_REPLACED
         WHERE table_code = L_ARR_GEN_TBL001(K).table_code
           AND parent_table = L_PARENT;
         commit;  
      END IF;
    END LOOP;

    COMMIT;

  END LOOP;

EXCEPTION
  WHEN OTHERS THEN
    ROLLBACK;
    DBMS_OUTPUT.PUT_LINE('ERROR: ' || SQLERRM);
END;
/
