-- =====================================================================================================
-- 04_FN_GET_SELECT002.sql — child view -> TBENGEN placeholder replacement (audit 2026-11-18, finding P2-3)
--
-- Base: version deployed on 204 on 2026-11-18 (already CLOB). Changes:
-- 1. No more shared work table TBL_TMP_GET_VIEW_TO_REP (DELETE all + COMMIT inside a function): the child list
--    is an inline subquery, so concurrent generations cannot overwrite each other's list.
-- 2. The placeholder DDL is built BEFORE the old table is dropped. If the child view has no columns
--    (INVALID / missing), the existing placeholder is kept instead of being dropped and not recreated
--    (which made the parent CREATE VIEW fail with ORA-00942).
-- 3. Columns are created in COLUMN_ID order, quoted, with CHAR/BYTE semantics preserved. The placeholder now has
--    the same column order as the child view, so "A.*" in a parent expands identically in Oracle and StarRocks.
-- 4. Replacement repeats until stable: a single REGEXP_REPLACE pass skipped the 2nd of two names separated by one
--    character ("VW_X,VW_X").
-- 5. Unexpected errors are raised (the old handler returned a half-replaced SQL silently).
-- =====================================================================================================

CREATE OR REPLACE FUNCTION FN_GET_SELECT002(pSELECT   CLOB,
                                            pViewcode varchar2)
  RETURN CLOB AS
  L_RET  CLOB := pSELECT;
  L_PREV CLOB;

  TYPE TYPARR_GEN_TBL001_REC IS RECORD(
    ENGINE_TABLE_NAME VARCHAR2(200),
    NAME_TABLE        VARCHAR2(200));
  TYPE TYPARR_GEN_TBL001_TAB IS TABLE OF TYPARR_GEN_TBL001_REC;
  L_ARR_GEN_TBL001 TYPARR_GEN_TBL001_TAB;
  v_ddl    CLOB;
  v_ncols  PLS_INTEGER;
  v_pass   PLS_INTEGER;
BEGIN
  SELECT DISTINCT a.ENGINE_TABLE_NAME, a.NAME_TABLE
    BULK COLLECT
    INTO L_ARR_GEN_TBL001
    FROM PARGENTB_TABLE_LISTDYN001 a
   WHERE a.ENGINE_TABLE_NAME IN (SELECT m.TABLE_FROM FROM PARATB_ENGINE_CALCMAP001 m WHERE m.DESTINATION_VIEW = pViewcode
                                 UNION
                                 SELECT m.TABLE_TO FROM PARATB_ENGINE_CALCMAP001 m WHERE m.DESTINATION_VIEW = pViewcode)
     AND NOT EXISTS (SELECT 1 FROM USER_TABLES b WHERE UPPER(a.ENGINE_TABLE_NAME) = UPPER(b.TABLE_NAME));

  FOR I IN 1 .. L_ARR_GEN_TBL001.COUNT LOOP
    IF L_ARR_GEN_TBL001(I).NAME_TABLE IS NOT NULL THEN
      -- 1) Build the placeholder DDL from the child view's columns (Oracle source tables stay empty;
      --    the placeholder only lets the parent view compile).
      v_ncols := 0;
      v_ddl := 'CREATE TABLE ' || L_ARR_GEN_TBL001(I).NAME_TABLE || ' (';
      FOR rec IN (SELECT column_name, data_type, data_length, char_length, char_used, data_precision, data_scale
                    FROM user_tab_columns
                   WHERE table_name = L_ARR_GEN_TBL001(I).ENGINE_TABLE_NAME
                   ORDER BY column_id) LOOP
        IF v_ncols > 0 THEN
          DBMS_LOB.APPEND(v_ddl, ', ');
        END IF;
        v_ncols := v_ncols + 1;
        DBMS_LOB.APPEND(v_ddl, '"' || rec.column_name || '" ');
        IF rec.data_type IN ('VARCHAR2', 'CHAR', 'NCHAR', 'NVARCHAR2') THEN
          IF rec.char_used = 'C' AND rec.data_type IN ('VARCHAR2', 'CHAR') THEN
            DBMS_LOB.APPEND(v_ddl, rec.data_type || '(' || rec.char_length || ' CHAR)');
          ELSIF rec.data_type IN ('NCHAR', 'NVARCHAR2') THEN
            DBMS_LOB.APPEND(v_ddl, rec.data_type || '(' || rec.char_length || ')');
          ELSE
            DBMS_LOB.APPEND(v_ddl, rec.data_type || '(' || rec.data_length || ')');
          END IF;
        ELSIF rec.data_type = 'NUMBER' THEN
          IF rec.data_precision IS NOT NULL AND rec.data_scale IS NOT NULL THEN
            DBMS_LOB.APPEND(v_ddl, 'NUMBER(' || rec.data_precision || ',' || rec.data_scale || ')');
          ELSIF rec.data_precision IS NULL AND rec.data_scale = 0 THEN
            DBMS_LOB.APPEND(v_ddl, 'NUMBER(*,0)');
          ELSE
            DBMS_LOB.APPEND(v_ddl, 'NUMBER');
          END IF;
        ELSIF rec.data_type = 'FLOAT' THEN
          DBMS_LOB.APPEND(v_ddl, CASE WHEN rec.data_precision IS NOT NULL THEN 'FLOAT(' || rec.data_precision || ')' ELSE 'FLOAT' END);
        ELSE
          DBMS_LOB.APPEND(v_ddl, rec.data_type);  -- DATE, TIMESTAMP(n), CLOB, BLOB, ...
        END IF;
      END LOOP;
      DBMS_LOB.APPEND(v_ddl, ')');

      -- 2) Replace the placeholder only when the new DDL is usable.
      IF v_ncols > 0 THEN
        BEGIN
          EXECUTE IMMEDIATE 'DROP TABLE ' || L_ARR_GEN_TBL001(I).NAME_TABLE || ' PURGE';
        EXCEPTION
          WHEN OTHERS THEN
            IF SQLCODE != -942 THEN
              RAISE;
            END IF;
        END;
        EXECUTE IMMEDIATE v_ddl;
      ELSE
        DBMS_OUTPUT.PUT_LINE('FN_GET_SELECT002: no columns for ' || L_ARR_GEN_TBL001(I).ENGINE_TABLE_NAME ||
                             ', keeping existing placeholder ' || L_ARR_GEN_TBL001(I).NAME_TABLE);
      END IF;

      -- 3) Replace whole-word occurrences of the child view name, until stable.
      --    (Previously also executed with a NULL NAME_TABLE, which deleted the name from the SQL.)
      v_pass := 0;
      LOOP
        v_pass := v_pass + 1;
        L_PREV := L_RET;
        L_RET := REGEXP_REPLACE(L_RET,
                                '(^|\W)' || L_ARR_GEN_TBL001(I).ENGINE_TABLE_NAME || '($|\W)',
                                '\1' || L_ARR_GEN_TBL001(I).NAME_TABLE || '\2');
        EXIT WHEN DBMS_LOB.COMPARE(L_RET, L_PREV) = 0 OR v_pass >= 5;
      END LOOP;
    END IF;
  END LOOP;
  RETURN L_RET;
END;
/
