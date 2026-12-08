CREATE OR REPLACE FUNCTION FN_ADD_ALIAS(
    P_FLAG  NUMBER,
    P_ALIAS VARCHAR2,
    P_FIELD VARCHAR2,
    P_TABLE VARCHAR2
) RETURN VARCHAR2 AS

    v_field        VARCHAR2(100);
    v_result       VARCHAR2(4000);
    V_COUNT        NUMBER;

    -- Ghi log  
    PROCEDURE WRITE_LOG(p_message VARCHAR2) IS
    BEGIN
        INSERT INTO ENGINE_ALIAS_LOG(FUNC_NAME, LOG_MESSAGE)
        VALUES ('FN_ADD_ALIAS', p_message);
        commit;
    EXCEPTION
        WHEN OTHERS THEN
            NULL; --  
    END;

BEGIN
    --  CHECK XEM COT JOIN FIELD_FROM HOAC FIELD_TO CO TON TAI TRONG TABLE_TO HOAC TABLE_FROM KHONG
    BEGIN
      SELECT COUNT(1) INTO V_COUNT FROM    USER_TAB_COLUMNS A WHERE A.table_name=P_TABLE AND A.column_name=P_FIELD;
      
    END;

    --  
      IF UPPER(p_field) NOT LIKE UPPER('% OR %') and UPPER(p_field) NOT LIKE UPPER('% EXISTS %') THEN

       v_field := TRIM(REGEXP_SUBSTR(P_FIELD, '\(([^,)]+)', 1, 1, NULL, 1));
      END IF;
    -- 
    IF INSTR(P_FIELD, '.') > 0 THEN
        v_result := P_FIELD;
    

    --  
    ELSIF P_FLAG > 0 AND INSTR(P_FIELD, '.') = 0 AND INSTR(TRIM(P_FIELD), '(') = 0 THEN
        v_result := P_ALIAS || '.' || P_FIELD;
     

    --  
    ELSIF P_FLAG > 0 AND INSTR(P_FIELD, '.') = 0 AND INSTR(TRIM(P_FIELD), '(') > 0 THEN
        v_result := REPLACE(P_FIELD, v_field, P_ALIAS || '.' || v_field);
        WRITE_LOG('Case 3: Add alias inside function -> ' || v_result);

    --  NEU FIELD_FROM HOAC FIELD_TO KO TON TAI TRONG BANG VA FIELD_FROM HOAC FIELD_TO CO TON TAI TRONG TABLE_TO HOAC TABLE_FROM
    ELSIF P_FLAG = 0 AND V_COUNT >0 THEN
          v_result := P_ALIAS || '.' || P_FIELD;
    
    
    ELSE
        v_result := '' || P_FIELD;
      --   
    END IF;

    --  
  --  WRITE_LOG('Output: ' || v_result);

    RETURN v_result;

END;
/
