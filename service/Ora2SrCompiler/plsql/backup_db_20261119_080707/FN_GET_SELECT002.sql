CREATE OR REPLACE FUNCTION FN_GET_SELECT002(pSELECT   CLOB,
                                            pViewcode varchar2)
  RETURN CLOB AS
  L_RET CLOB := pSELECT;

  TYPE TYPARR_GEN_TBL001 IS TABLE OF VARCHAR2(200);
  TYPE TYPARR_GEN_TBL001_REC IS RECORD(
    ENGINE_TABLE_NAME VARCHAR2(200),
    NAME_TABLE        VARCHAR2(200));
  TYPE TYPARR_GEN_TBL001_TAB IS TABLE OF TYPARR_GEN_TBL001_REC;
  L_ARR_GEN_TBL001 TYPARR_GEN_TBL001_TAB;
  v_sql            CLOB;
  v_dummy          number;
BEGIN
  ----Lay ra cac view

  delete from TBL_TMP_GET_VIEW_TO_REP;
  commit;

  INSERT INTO TBL_TMP_GET_VIEW_TO_REP
    SELECT DISTINCT table_name
      FROM (SELECT table_from AS table_name
              FROM paratb_engine_calcmap001
             WHERE destination_view = pViewcode
            
            UNION ALL
            
            SELECT table_to AS table_name
              FROM paratb_engine_calcmap001
             WHERE destination_view = pViewcode);
  COMMIT;

  -------
  SELECT DISTINCT ENGINE_TABLE_NAME, NAME_TABLE
    BULK COLLECT
    INTO L_ARR_GEN_TBL001
    FROM PARGENTB_TABLE_LISTDYN001 a
   WHERE a.engine_table_name IN
         (SELECT table_name FROM TBL_TMP_GET_VIEW_TO_REP)
     AND NOT EXISTS
   (SELECT 1
            FROM user_tables b
           WHERE UPPER(a.engine_table_name) = UPPER(b.table_name));

  -- REPLACE
  FOR I IN 1 .. L_ARR_GEN_TBL001.COUNT LOOP
    -- L_RET := REGEXP_REPLACE(L_RET,'.*' || L_ARR_GEN_TBL001(I).ENGINE_TABLE_NAME || '.*',L_ARR_GEN_TBL001(I).NAME_TABLE);
    --  L_RET := REGEXP_REPLACE( L_RET, '(\s|^)(VW_GHTT_TEMP_CT_BIEU1_RP_V1)(.*?)(\s|$)', '\1' || L_ARR_GEN_TBL001(I).NAME_TABLE
  
    IF L_ARR_GEN_TBL001(I).NAME_TABLE IS NOT NULL THEN
    
      --TAO BANG TBLENGEN%
      BEGIN
        EXECUTE IMMEDIATE 'DROP TABLE  ' || L_ARR_GEN_TBL001(I).NAME_TABLE;
        v_sql := 'CREATE TABLE ' || L_ARR_GEN_TBL001(I).NAME_TABLE || ' ( ';
      
        FOR rec IN (SELECT column_name,
                           data_type,
                           data_length,
                           data_precision,
                           data_scale
                      FROM user_tab_columns
                     WHERE table_name = L_ARR_GEN_TBL001(I).ENGINE_TABLE_NAME) LOOP
          --
        
          IF rec.data_type IN ('VARCHAR2', 'CHAR', 'NCHAR', 'NVARCHAR2') THEN
            v_sql := v_sql || rec.column_name || ' ' || rec.data_type || '(' ||
                     rec.data_length || '), ';
          ELSIF rec.data_type = 'NUMBER' THEN
            IF rec.data_precision IS NOT NULL AND
               rec.data_scale IS NOT NULL THEN
              v_sql := v_sql || rec.column_name || ' NUMBER(' ||
                       rec.data_precision || ',' || rec.data_scale || '), ';
            ELSE
              v_sql := v_sql || rec.column_name || ' NUMBER, ';
            END IF;
          ELSIF rec.data_type = 'FLOAT' THEN
            IF rec.data_precision IS NOT NULL THEN
              v_sql := v_sql || rec.column_name || ' FLOAT(' ||
                       rec.data_precision || '), ';
            ELSE
              v_sql := v_sql || rec.column_name || ' FLOAT, ';
            END IF;
          ELSE
            -- default case: DATE, TIMESTAMP, CLOB, BLOB, etc.
            v_sql := v_sql || rec.column_name || ' ' || rec.data_type || ', ';
          END IF;
        
        END LOOP;
      
        --
        v_sql := RTRIM(v_sql, ', ') || ')';
        DBMS_OUTPUT.PUT_LINE(v_sql);
        EXECUTE IMMEDIATE v_sql;
      
        --
        -- DBMS_OUTPUT.PUT_LINE(v_sql);
        --PR_UPDATE_CLOB001_SS('PR_ENGINE_GENENGINECALCRUN001_GENTBL',
        --                     v_sql,
        --                     L_ARR_GEN_TBL001(I).NAME_TABLE);
      EXCEPTION
        WHEN OTHERS THEN
          DBMS_OUTPUT.PUT_LINE('TEN BANG TBLENGE: ' || L_ARR_GEN_TBL001(I).NAME_TABLE ||
                               ' VA TEN VIEW TUONG UNG ' || L_ARR_GEN_TBL001(I).ENGINE_TABLE_NAME);
          IF SQLCODE = -942 THEN
            -- ORA-00942: table or view does not exist
            v_sql := 'CREATE TABLE ' || L_ARR_GEN_TBL001(I).NAME_TABLE ||
                     ' ( ';
          
            FOR rec IN (SELECT column_name,
                               data_type,
                               data_length,
                               data_precision,
                               data_scale
                          FROM user_tab_columns
                         WHERE table_name = L_ARR_GEN_TBL001(I).ENGINE_TABLE_NAME) LOOP
              --
            
              IF rec.data_type IN
                 ('VARCHAR2', 'CHAR', 'NCHAR', 'NVARCHAR2') THEN
                v_sql := v_sql || rec.column_name || ' ' || rec.data_type || '(' ||
                         rec.data_length || '), ';
              ELSIF rec.data_type = 'NUMBER' THEN
                IF rec.data_precision IS NOT NULL AND
                   rec.data_scale IS NOT NULL THEN
                  v_sql := v_sql || rec.column_name || ' NUMBER(' ||
                           rec.data_precision || ',' || rec.data_scale ||
                           '), ';
                ELSE
                  v_sql := v_sql || rec.column_name || ' NUMBER, ';
                END IF;
              ELSIF rec.data_type = 'FLOAT' THEN
                IF rec.data_precision IS NOT NULL THEN
                  v_sql := v_sql || rec.column_name || ' FLOAT(' ||
                           rec.data_precision || '), ';
                ELSE
                  v_sql := v_sql || rec.column_name || ' FLOAT, ';
                END IF;
              ELSE
                -- default case: DATE, TIMESTAMP, CLOB, BLOB, etc.
                v_sql := v_sql || rec.column_name || ' ' || rec.data_type || ', ';
              END IF;
            
            END LOOP;
          
            --
            v_sql := RTRIM(v_sql, ', ') || ')';
            DBMS_OUTPUT.PUT_LINE(v_sql);
            EXECUTE IMMEDIATE v_sql;
          
            --
            -- DBMS_OUTPUT.PUT_LINE(v_sql);
            --PR_UPDATE_CLOB001_SS('PR_ENGINE_GENENGINECALCRUN001_GENTBL',
            --                     v_sql,
             --                    L_ARR_GEN_TBL001(I).NAME_TABLE);
          END IF;
      END;
    
    END IF;
  
    L_RET := REGEXP_REPLACE(L_RET,
                            '(^|\W)' || L_ARR_GEN_TBL001(I).ENGINE_TABLE_NAME ||
                            '($|\W)',
                            '\1' || L_ARR_GEN_TBL001(I).NAME_TABLE || '\2');
  
  --L_RET := REPLACE(L_RET, L_ARR_GEN_TBL001(I).ENGINE_TABLE_NAME, L_ARR_GEN_TBL001(I).NAME_TABLE);
  END LOOP;
  DBMS_OUTPUT.PUT_LINE('CAU LENH TAO VIEW SAU REPLACE: ' || L_RET);
  RETURN L_RET;

EXCEPTION
  WHEN OTHERS THEN
    DBMS_OUTPUT.put_line('ERROR=' || SQLERRM);
    RETURN L_RET;
END;
/
