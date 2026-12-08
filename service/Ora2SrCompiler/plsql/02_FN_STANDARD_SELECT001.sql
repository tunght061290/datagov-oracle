-- =====================================================================================================
-- 02_FN_STANDARD_SELECT001.sql — alias substitution hardening (audit 2026-11-18, finding P3-1)
--
-- 1. REPLACE(x, 'b.', alias||'.') also rewrote the tail of identifiers (TB.COL -> TB1.COL, SUB.X -> SUB1.X).
--    Now only a standalone "b." / "B." is replaced. Checked on 204: 0 calcmap rows contain such identifiers,
--    so generated SQL is unchanged for current data.
-- 2. FN_STANDARD_SELECT001_ORG replaced 'b.' with '.' when called with a NULL alias (join fields), corrupting the
--    ALLTB_CODE2VARCHAR001_ORG template. Now guarded like FN_STANDARD_SELECT001. (0 rows affected today.)
-- Variable substitution logic of FN_STANDARD_SELECT001 is unchanged.
-- =====================================================================================================

CREATE OR REPLACE FUNCTION FN_STANDARD_SELECT001 (pALIAS IN VARCHAR2, pSELECT CLOB) RETURN VARCHAR2 AS
    L_RET VARCHAR2(32000) := pSELECT;
    L_ALIAS VARCHAR2(4000) := UPPER(TRIM(pALIAS));
    TYPE LTYP_ARR_ALLCODE IS TABLE OF PARTB_STATIC_ALLCODES%ROWTYPE;
    L_ARR_ALLCODE001 LTYP_ARR_ALLCODE;

    -- HaiTT 19/01/2026: View chua @@keyword@@
    TYPE LTYP_ARR_ALL_KEYWORD IS TABLE OF VW_TBL_KEYWORD_GROUP%ROWTYPE;
    L_ARR_ALL_KEYWORD LTYP_ARR_ALL_KEYWORD;

    L_OLD_RET   VARCHAR2(32000);
    LOOP_COUNT  NUMBER := 0;
BEGIN
    IF L_ALIAS IS NOT NULL THEN
       -- standalone alias only: not preceded by an identifier character, a dot or a double quote
       L_RET := REGEXP_REPLACE(L_RET, '(^|[^A-Za-z0-9_$#".])[bB]\.', '\1' || L_ALIAS || '.');
    END IF;

    -- HaiTT 19/01/2026: replace bien @@ keyword
    SELECT * BULK COLLECT INTO L_ARR_ALL_KEYWORD FROM VW_TBL_KEYWORD_GROUP;
    FOR I IN 1..L_ARR_ALL_KEYWORD.COUNT
    LOOP
        L_RET := REPLACE(L_RET, L_ARR_ALL_KEYWORD(I).LOV_CODE, L_ARR_ALL_KEYWORD(I).LOV_VALUE);
    END LOOP;

    SELECT * BULK COLLECT INTO L_ARR_ALLCODE001 FROM PARTB_STATIC_ALLCODES WHERE PURPOSE_CODE = 'DYNAMIC_SYSTEMVAR';

    LOOP
        LOOP_COUNT := LOOP_COUNT + 1;
        L_OLD_RET := L_RET;
        FOR I IN 1 .. L_ARR_ALLCODE001.COUNT
        LOOP
            L_RET := REPLACE(L_RET, L_ARR_ALLCODE001(I).LOV_CODE, L_ARR_ALLCODE001(I).LOV_VALUE);
        END LOOP;
        EXIT WHEN L_RET = L_OLD_RET OR LOOP_COUNT > 4;
    END LOOP;

    RETURN L_RET;
EXCEPTION
    WHEN OTHERS THEN
        DBMS_OUTPUT.put_line('ERROR=' || SQLERRM);
        RETURN L_RET;
END;
/

CREATE OR REPLACE FUNCTION FN_STANDARD_SELECT001_ORG (pALIAS IN VARCHAR2, pSELECT CLOB) RETURN VARCHAR2 AS
    L_RET CLOB := pSELECT;
    L_ALIAS VARCHAR2(4000) := UPPER(TRIM(pALIAS));
BEGIN
    IF L_ALIAS IS NOT NULL THEN
       L_RET := REGEXP_REPLACE(L_RET, '(^|[^A-Za-z0-9_$#".])[bB]\.', '\1' || L_ALIAS || '.');
    END IF;
    RETURN L_RET;
EXCEPTION
    WHEN OTHERS THEN
        DBMS_OUTPUT.put_line('ERROR=' || SQLERRM);
        RETURN L_RET;
END;
/
