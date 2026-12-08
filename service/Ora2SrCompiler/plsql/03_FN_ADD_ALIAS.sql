-- =====================================================================================================
-- 03_FN_ADD_ALIAS.sql — join-field alias helper hardening (audit 2026-11-18, finding P3-2)
--
-- 1. v_field VARCHAR2(100): a first argument longer than 100 chars raised ORA-06502 and aborted the whole
--    purpose generation. Now VARCHAR2(4000).
-- 2. WRITE_LOG committed inside the caller's transaction (it is called from PR_ENGINE_CALCMAP_VIEW001_NEW while
--    the generator has pending changes). Now an autonomous transaction.
-- 3. REPLACE(P_FIELD, v_field, alias||'.'||v_field) replaced every substring occurrence
--    (DECODE(ID,1,'VALID') -> ... 'VALB1.ID'). For plain identifiers only the first standalone occurrence is
--    qualified now; other shapes keep the previous behaviour.
-- =====================================================================================================

CREATE OR REPLACE FUNCTION FN_ADD_ALIAS(
    P_FLAG  NUMBER,
    P_ALIAS VARCHAR2,
    P_FIELD VARCHAR2,
    P_TABLE VARCHAR2
) RETURN VARCHAR2 AS

    v_field        VARCHAR2(4000);
    v_result       VARCHAR2(4000);
    V_COUNT        NUMBER;

    PROCEDURE WRITE_LOG(p_message VARCHAR2) IS
        PRAGMA AUTONOMOUS_TRANSACTION;
    BEGIN
        INSERT INTO ENGINE_ALIAS_LOG(FUNC_NAME, LOG_MESSAGE)
        VALUES ('FN_ADD_ALIAS', SUBSTR(p_message, 1, 4000));
        COMMIT;
    EXCEPTION
        WHEN OTHERS THEN
            ROLLBACK;
    END;

BEGIN
    -- Does the join field exist as a column of the OTHER table of the join?
    SELECT COUNT(1) INTO V_COUNT FROM USER_TAB_COLUMNS A WHERE A.table_name = P_TABLE AND A.column_name = P_FIELD;

    IF UPPER(p_field) NOT LIKE UPPER('% OR %') AND UPPER(p_field) NOT LIKE UPPER('% EXISTS %') THEN
        v_field := TRIM(REGEXP_SUBSTR(P_FIELD, '\(([^,)]+)', 1, 1, NULL, 1));
    END IF;

    IF INSTR(P_FIELD, '.') > 0 THEN
        v_result := P_FIELD;

    ELSIF P_FLAG > 0 AND INSTR(P_FIELD, '.') = 0 AND INSTR(TRIM(P_FIELD), '(') = 0 THEN
        v_result := P_ALIAS || '.' || P_FIELD;

    ELSIF P_FLAG > 0 AND INSTR(P_FIELD, '.') = 0 AND INSTR(TRIM(P_FIELD), '(') > 0 THEN
        IF v_field IS NOT NULL AND REGEXP_LIKE(v_field, '^[A-Za-z_][A-Za-z0-9_$#]*$') THEN
            -- first standalone occurrence only (not inside a longer identifier or right after a quote)
            v_result := REGEXP_REPLACE(P_FIELD,
                                       '(^|[^A-Za-z0-9_$#.''])(' || v_field || ')($|[^A-Za-z0-9_$#])',
                                       '\1' || P_ALIAS || '.\2\3', 1, 1);
        ELSE
            v_result := REPLACE(P_FIELD, v_field, P_ALIAS || '.' || v_field);
        END IF;
        WRITE_LOG('Case 3: Add alias inside function -> ' || v_result);

    ELSIF P_FLAG = 0 AND V_COUNT > 0 THEN
        v_result := P_ALIAS || '.' || P_FIELD;

    ELSE
        v_result := '' || P_FIELD;
    END IF;

    RETURN v_result;
END;
/
