-- =====================================================================================================
-- 05_PR_ENGINE_CALCMAP_VIEW001_NEW.sql — v2 (audit 2026-11-18). Base: source deployed on 204 on 2026-11-18.
-- The Oracle view SQL (L_CLOB_*001) is generated exactly as before for single-view purposes. Changes:
--  P2-1  One run at a time (ENGINE_RUN_LOCK 'CALCMAP_GEN'): TM_*/TMTREE_* work tables are emptied by each run.
--  P2-2  27 debug statements removed: chk_alias_*, chk_bug_call*, SH_*, PR_UPDATE_ALLTBCLOB00111 (each one an
--        autonomous DELETE+INSERT+COMMIT, some inside the per-row loop) and DBMS_OUTPUT.PUT_LINE(<CLOB>), which
--        raises ORA-06502 as soon as the generated SQL exceeds 32767 characters.
--  P2-4  Debug copy into TMTREE_RECON_TABLEFIELD_MAP001_NEW_BK081026 removed (8224 rows, never read).
--  P2-5  ALLTB_CODE2CLOB cleanup uses the exact 'AUTOGEN~ENGINECALC~<purpose>~' prefix (LIKE '<purpose>%' also
--        deleted rows of purposes sharing the prefix, and '_' matched any character).
--  P1-6  @@VAR@@ template (L_CLOB_*002 -> ALLTB_CODE2VARCHAR001_ORG): WHERE / HAVING / SELECT-in-GROUP were copied
--        from the substituted *001 text, freezing the values of earlier rows. Now built independently.
--  P3-3  Multi-view purposes: the intermediate flush appended WHERE001/GROUP001 to the template, never emitted
--        CONNECT BY / ORDER BY, and reset L_CLOB_LEVEL001/002 to ' SELECT '.
-- =====================================================================================================
CREATE OR REPLACE PROCEDURE "PR_ENGINE_CALCMAP_VIEW001_NEW"(pPURPOSE_CODE in varchar2) is
  TYPE TYPCOLL_CHARCHAR001 IS TABLE OF VARCHAR2(4000) INDEX BY VARCHAR2(4000);
  L_COLL_CHARCHAR001 TYPCOLL_CHARCHAR001;

  -- TYPE TYPARR_GRP_MAP001 IS TABLE OF VWGRP_ENGINE_CALC_MAP001%ROWTYPE;
  --  L_ARR_GRP_MAP001 TYPARR_GRP_MAP001;

  TYPE t_alias_map IS RECORD(
    destination_view VARCHAR2(500),
    table_from       VARCHAR2(500),
    table_to         VARCHAR2(500),
    field_seq        NUMBER,
    alias            VARCHAR2(10));
  TYPE t_arr_alias_map IS TABLE OF t_alias_map INDEX BY BINARY_INTEGER;
  L_ARR_ALIAS_MAP t_arr_alias_map;
  l_b_alias_index PLS_INTEGER := 1;
  --l_b_alias_seq   PLS_INTEGER := 1;
  idx             PLS_INTEGER := 1;

  TYPE TYPARR_GRP_MAP001 IS TABLE OF VWGRP_ENGINE_CALC_MAP001_2%ROWTYPE;
  L_ARR_GRP_MAP001 TYPARR_GRP_MAP001;

  TYPE TYPARR_TREE_MAP001 IS TABLE OF VWTREE_ENGINE_CALC_MAP001%ROWTYPE;
  --L_ARR_TREE_MAP001 TYPARR_TREE_MAP001;
  TYPE TYPARR_COLS001 IS TABLE OF VW_GET_DES_METADATA%ROWTYPE;
  L_ARR_COLS001 TYPARR_COLS001;
  TYPE TYPARR_PAR_MAP001 IS TABLE OF TM_RECON_TABLEFIELD_MAP001_NEW%ROWTYPE;
  L_ARR_PAR_MAP001        TYPARR_PAR_MAP001;
  L_PURPOSE_CODE          VARCHAR2(200) := pPURPOSE_CODE;
  L_DESTINATION_VIEW      VARCHAR2(32767) := '';
  L_PREV_DESTINATION_VIEW VARCHAR2(4000) := '';
  L_TABLE_TO              VARCHAR2(4000) := '';
  L_PREV_TABLE_TO         VARCHAR2(4000) := '';
  L_TABLE_FROM            VARCHAR2(4000) := '';
  L_PREV_TABLE_FROM       VARCHAR2(4000) := '';

  L_CLOB_LEVEL001         CLOB := ' ';
  L_CLOB_JOIN001          CLOB := ' ';
  L_CLOB_JOIN002          CLOB := ' ';
  L_CLOB_JOIN003          CLOB := ' ';
  L_CLOB_WHERE001         CLOB := ' ';
  --UPDATE151225
  L_CLOB_JOIN001_ORG          CLOB := ' ';


  L_COUNT_UNION       NUMBER(30) := 0;
  ---add bien de lay cau lenh goc start
  L_CLOB_SELECT002 CLOB := ' ';
  L_CLOB_GROUP002  CLOB := '  ';
  L_CLOB_ORDER002  CLOB := '  ';
  L_CLOB_SUM002    CLOB := ' SELECT ';
  L_CLOB_WHERE002  CLOB := ' ';
  L_RULE_NAME_ORG  VARCHAR2(32767);
  L_CLOB_LEVEL002  CLOB := ' ';
  ---add bien de lay cau lenh goc end

  L_CLOB_SELECT001   CLOB := ' ';
  L_CLOB_GROUP001    CLOB := '  ';
  L_CLOB_ORDER001    CLOB := '  ';
  L_CLOB_SUM001      CLOB := ' SELECT ';
  L_COUNT_LEVEL      NUMBER(30) := 0;
  L_COUNT_JOIN_VIEW  NUMBER(30) := 0;
  L_COUNT_JOIN_LEG   NUMBER(30) := 0;
  L_COUNT_JOIN       NUMBER(30) := 0;
  L_COUNT_SELECT     NUMBER(30) := 0;
  L_COUNT_SUM        NUMBER(30) := 0;
  L_COUNT_GROUP      NUMBER(30) := 0;
  L_COUNT_ORDER      NUMBER(30) := 0;
  L_SEP_WHERE        VARCHAR2(4000) := ' WHERE ';
  L_SEP_JOIN         VARCHAR2(4000) := ' ';
  L_SEP_LEVEL        VARCHAR2(4000) := ' ';
  L_TEMP_JOIN        VARCHAR2(4000) := ' ';
  L_TYPE_JOIN        VARCHAR2(4000) := ' ';
  L_PREV_TYPE_JOIN   VARCHAR2(4000) := ' ';
  L_SEP_GROUP        VARCHAR2(4000) := ' ';
  L_SEP_SELECT       VARCHAR2(4000) := ' ';
  L_SEP_UNION        VARCHAR2(4000) := ' ';
  L_SEP_SUM          VARCHAR2(4000) := ' ';
  L_RULE_NAME        VARCHAR2(32767);

  L_VIEW_LEVEL       NUMBER(30) := 1;
  L_ALIAS            VARCHAR2(4000) := ' ';
  L_PREV_ALIAS       VARCHAR2(4000) := ' ';
  L_FIELDSEQ         VARCHAR2(4000) := ' ';
  L_VIEWSEQ          VARCHAR2(4000) := ' ';
  L_FIELD_FORMULA    CLOB;
  L_FIELDLIST001     VARCHAR2(32000) := ' ';
  L_FIELDLIST002     VARCHAR2(32000) := ' ';

  L_TABLELIST001     VARCHAR2(32000) := ' ';
  L_MYALIAS001       VARCHAR2(4000) := ' ';
  L_LAYER001         NUMBER(30) := 0;
  L_COLUMN_CHAR001   VARCHAR2(32000) := ' ';


  L_ERROR_CODE       VARCHAR2(4000) := '';
  L_DATACOUNT        NUMBER(30);
  L_TABLELIST002     VARCHAR2(32000);
  L_FROMFLAG         NUMBER := 0;


  L_COUNT_TYPE       NUMBER;
  L_COUNT_TYPE_GROUP NUMBER;
  CNT_FF_JOIN        NUMBER;
  CNT_FTO_JOIN       NUMBER;
  L_ERROR            NUMBER(30, 5) := 0;

  l_root_table VARCHAR2(500);
  L_ALIAS_JOIN_FROM  VARCHAR2(500);
  L_ALIAS_JOIN_TO  VARCHAR2(500);
  l_real_table_to  VARCHAR2(500);
  l_real_table_from  VARCHAR2(500);
  l_desview        VARCHAR2(500);
  TYPE arr_varchar IS TABLE OF VARCHAR2(500);
l_arr_desview arr_varchar;
  TYPE T_STR_SET IS TABLE OF VARCHAR2(100) INDEX BY VARCHAR2(100);
  L_TBL_EXIST T_STR_SET;
  L_ALIAS_COUNTER NUMBER(30) :=0;



  -- ***** Bien xu ly Union *****
  L_FROM_KEY          VARCHAR2(4000);
  L_FROM_KEY_LIST     CLOB;
  L_TO_KEY            VARCHAR2(4000);
  L_TO_KEY_LIST       CLOB;
  L_COMBINED_KEY_LIST CLOB;


  --
  L_FIELD_SEQ         VARCHAR2(100);
  L_PREV_FIELD_SEQ    VARCHAR2(100);
BEGIN
  -- v2 (audit 2026-11-18): the TM_*/TMTREE_* work tables below are emptied by every run and
  -- VWPARA_ENGINE_CALCMAP002_TEST reads TM_PARATB_ENGINE_CALCMAP001 without a purpose filter -> one run at a time.
  PR_ENGINE_LOCK_ACQUIRE('CALCMAP_GEN');

  UPDATE PARATB_ENGINE_CALCMAP001
     SET MYTIME = NVL(MYTIME, CURRENT_TIMESTAMP),
         MYID   = NVL(MYID, IDSERIAL_SEQ001.NEXTVAL)
   WHERE PURPOSE_CODE = L_PURPOSE_CODE
     AND (MYTIME IS NULL OR MYID IS NULL);
  COMMIT;

  --PR_LOG_PROCESS001('B','COMPILE~'||L_PURPOSE_CODE);

  --PR_LOG_PROCESS001('I','COMPILE~'||L_PURPOSE_CODE||'~DONE TREE');
  --SELECT MAX(SQL_SELECT) INTO L_MAINID_CODE FROM PARTB_RULE_TABLE_MAP WHERE PURPOSE_CODE=L_PURPOSE_CODE AND ROWNUM=1;
  --L_MAINID_CODE:=UPPER(TRIM(L_MAINID_CODE));
  --DELETE FROM TH_RECON_TABLEFIELD_MAP001 WHERE PURPOSE_CODE=L_PURPOSE_CODE;
  -- DELETE FROM THTREE_RECON_TABLEFIELD_MAP001 WHERE PURPOSE_CODE=L_PURPOSE_CODE;
  -- COMMIT;
  L_ERROR := 1;
  /*DELETE FROM TMTREE_RECON_TABLEFIELD_MAP001;
  INSERT INTO TMTREE_RECON_TABLEFIELD_MAP001 SELECT * FROM VWTREE_ENGINE_CALC_MAP001 WHERE PURPOSE_CODE=L_PURPOSE_CODE AND
      FLAG_IS_LEAF=1;*/

  --HTT fix gen view lan luot theo thu tu cha con theo tung purpose_code start
  DELETE FROM TMTREE_RECON_TABLEFIELD_MAP001_NEW;
  INSERT INTO TMTREE_RECON_TABLEFIELD_MAP001_NEW
    SELECT *
      FROM VWTREE_ENGINE_CALC_MAP001_TEST
     WHERE PURPOSE_CODE = L_PURPOSE_CODE;
  -- v2: removed the debug copy into TMTREE_RECON_TABLEFIELD_MAP001_NEW_BK081026 (grew on every run, never read)
  COMMIT;
  --
 DELETE FROM  TM_PARATB_ENGINE_CALCMAP001 ;
   INSERT INTO TM_PARATB_ENGINE_CALCMAP001
   SELECT * FROM PARATB_ENGINE_CALCMAP001 A where purpose_code=L_PURPOSE_CODE;
  commit;

  L_ERROR := 1.1;
  -- INSERT INTO THTREE_RECON_TABLEFIELD_MAP001 SELECT 0,A.* FROM TMTREE_RECON_TABLEFIELD_MAP001 A;
  DELETE FROM TM_RECON_TABLEFIELD_MAP001_NEW;
  COMMIT;
  L_ERROR := 1.2;
  INSERT INTO TM_RECON_TABLEFIELD_MAP001_NEW
    SELECT A.MYID,
           A.MYTIME,
           UPPER(A.PURPOSE_CODE),
           A.LOV_SEQ,
           UPPER(TRIM(A.FIELD_TYPE)),
           UPPER(TRIM(A.FIELD_ALIAS)),
           A.FIELD_DESC,
           UPPER(TRIM(A.TABLE_FROM)),
           UPPER(TRIM(A.TABLE_TO)),
            (A.FIELD_FROM),
            (A.FIELD_TO),
           A.FIELD_FORMULA,
           A.STATUS,
           A.DESTINATION_VIEW,
           b.run_order,
           a.RUN_ORDER_JOIN,
           A.FIELD_SEQ
      FROM VWPARA_ENGINE_CALCMAP002_TEST        A,
           TMTREE_RECON_TABLEFIELD_MAP001_NEW B
     WHERE A.PURPOSE_CODE = B.PURPOSE_CODE
       AND A.DESTINATION_VIEW = B.PARENT_TABLE
    ORDER BY field_seq,run_order,LOV_SEQ,run_order_join
    --ORDER BY b.run_order,a.RUN_ORDER_JOIN,LOV_SEQ,UPPER(TRIM(A.TABLE_FROM)),UPPER(TRIM(A.TABLE_TO))
    ;
    COMMIT;
  L_ERROR := 2;
  --INSERT INTO TH_RECON_TABLEFIELD_MAP001 SELECT 0,A.* FROM TM_RECON_TABLEFIELD_MAP001 A;
  SELECT *
    BULK COLLECT
    INTO L_ARR_PAR_MAP001
    FROM TM_RECON_TABLEFIELD_MAP001_NEW A
  --ORDER BY a.run_order,a.RUN_ORDER_JOIN, UPPER(TRIM(A.TABLE_FROM)),UPPER(TRIM(A.TABLE_TO))
   ORDER BY field_seq,run_order,LOV_SEQ,run_order_join, UPPER(TRIM(A.TABLE_FROM)),UPPER(TRIM(A.TABLE_TO)),myid

  ;

  L_ERROR := 3;
  --HTT fix gen view lan luot theo thu tu cha con theo tung purpose_code end
  ---TUNGHT ADD COUNT FIELD_TYPE TO CHECK START

  SELECT COUNT(*)
    INTO L_COUNT_TYPE
    FROM (SELECT DISTINCT FIELD_TYPE
            FROM VWPARA_ENGINE_CALCMAP002 A
           WHERE PURPOSE_CODE = pPURPOSE_CODE) A
   WHERE FIELD_TYPE LIKE '%JOIN%'
      OR FIELD_TYPE = 'SELECT';

  --
  L_ERROR := 4;
  WITH T1 AS
   (SELECT COUNT(*) CNT_JOIN,
           PURPOSE_CODE,
           FIELD_TYPE,
           TABLE_FROM,
           TABLE_TO,
           A.DESTINATION_VIEW
      FROM (SELECT DISTINCT PURPOSE_CODE,
                            FIELD_TYPE,
                            TABLE_FROM,
                            TABLE_TO,
                            A.DESTINATION_VIEW
              FROM VWPARA_ENGINE_CALCMAP002 A
             WHERE PURPOSE_CODE = pPURPOSE_CODE
               AND FIELD_TYPE LIKE '%JOIN%') A
     GROUP BY PURPOSE_CODE,
              FIELD_TYPE,
              TABLE_FROM,
              TABLE_TO,
              A.DESTINATION_VIEW)
  SELECT COUNT(FIELD_FROM), COUNT(FIELD_TO)
    INTO CNT_FF_JOIN, CNT_FTO_JOIN
    FROM VWPARA_ENGINE_CALCMAP002 A, T1 B
   WHERE A.PURPOSE_CODE = B.PURPOSE_CODE
     AND A.FIELD_TYPE LIKE '%JOIN%'
     AND CNT_JOIN = 1;

  ---TUNGHT ADD COUNT FIELD_TYPE TO CHECK END
  L_ERROR      := 5;
  L_ALIAS      := 'B1';
  L_PREV_ALIAS := 'B1';
  -- v2: exact prefix incl. the '~' delimiter. LIKE 'AUTOGEN~ENGINECALC~' || P || '%' also deleted the code rows of
  -- every purpose whose name starts with P (COE_A -> COE_A_1, COE_A_TMP, ...) and treated '_' as a wildcard.
  DELETE FROM ALLTB_CODE2CLOB
   WHERE SUBSTR(MYCODE, 1, LENGTH('AUTOGEN~ENGINECALC~' || L_PURPOSE_CODE || '~')) = 'AUTOGEN~ENGINECALC~' || L_PURPOSE_CODE || '~';
  DELETE FROM PARGEN_AUTO_VIEW_REGISTRY001
   WHERE PURPOSE_CODE = L_PURPOSE_CODE;
  /*DELETE FROM LOGTB_GENMATRIX_TBLFLD001
   WHERE PURPOSE_CODE = L_PURPOSE_CODE;
  COMMIT;*/
  L_ERROR := 6;


------

 delete from LOG_ALIAS_MAP a where a.purpose_code=l_purpose_code;
 commit;

 delete from LOG_ROOT_TABLE a where a.purpose_code=l_purpose_code;
 commit;

  -- 1.  DISTINCT DESTINATION_VIEW cho PURPOSE_CODE
SELECT DISTINCT destination_view
  BULK COLLECT INTO l_arr_desview
  FROM VWGRP_ENGINE_CALC_MAP001_2
 WHERE purpose_code = l_purpose_code
   AND TRIM(table_to) IS NOT NULL;

-- 2. LOOP VIEW
FOR i IN 1 .. l_arr_desview.COUNT LOOP
  l_desview := l_arr_desview(i);

  -- 2.1 LAY DONG JOIN
  SELECT *
    BULK COLLECT INTO l_arr_grp_map001
    FROM (
      SELECT *
        FROM VWGRP_ENGINE_CALC_MAP001_2
       WHERE PURPOSE_CODE = l_purpose_code
         AND TRIM(table_to) IS NOT NULL
         AND destination_view = l_desview
         AND ROWID IN (SELECT MIN(ROWID)
                         FROM VWGRP_ENGINE_CALC_MAP001_2
                        WHERE PURPOSE_CODE = l_purpose_code
                          AND TRIM(table_to) IS NOT NULL
                          AND destination_view = l_desview
                        GROUP BY table_from, table_to, destination_view
                        , field_seq
                        )
      ORDER BY field_seq, myid asc
    );



  -- 2.2 LAY RA BANG ROOT
  BEGIN


    /*SELECT table_from
      INTO l_root_table
      FROM (
        SELECT DISTINCT table_from
          FROM VWGRP_ENGINE_CALC_MAP001_2
         WHERE purpose_code = l_purpose_code
           AND TRIM(table_to) IS NOT NULL
           AND destination_view = l_desview
           AND table_from NOT IN (
                SELECT DISTINCT table_to
                  FROM VWGRP_ENGINE_CALC_MAP001_2
                 WHERE purpose_code = l_purpose_code
                   AND TRIM(table_to) IS NOT NULL
                   AND destination_view = l_desview
           )
        FETCH FIRST 1 ROWS ONLY
      );*/
      WITH filtered AS
       (SELECT table_from, table_to, destination_view
          FROM VWGRP_ENGINE_CALC_MAP001_2
         WHERE purpose_code = l_purpose_code
           AND TRIM(table_to) IS NOT NULL
           AND destination_view = l_desview),
      roots AS
       (SELECT DISTINCT f.table_from
          FROM filtered f
         WHERE NOT EXISTS (
                --
                SELECT 1
                  FROM filtered i
                 WHERE i.table_to = f.table_from
                   AND i.table_from <> i.table_to))
      SELECT table_from INTO l_root_table FROM roots WHERE ROWNUM = 1;
-----------------
  INSERT INTO  LOG_ROOT_TABLE (PURPOSE_CODE,
       DESTINATION_VIEW,
       ROOT_TABLE )
  VALUES
      (l_purpose_code,
       l_desview,
       l_root_table);
  COMMIT;



  EXCEPTION
    WHEN NO_DATA_FOUND THEN
      l_root_table := NULL;
  END;

  -- 2.3 ADD alias A cho root table
  IF l_root_table IS NOT NULL AND l_arr_grp_map001.COUNT > 0 THEN
    idx := idx + 1;
    L_ARR_ALIAS_MAP(idx).destination_view := l_desview;
    L_ARR_ALIAS_MAP(idx).table_from := NULL;
    L_ARR_ALIAS_MAP(idx).table_to := UPPER(l_root_table);
    L_ARR_ALIAS_MAP(idx).field_seq := 0;
    L_ARR_ALIAS_MAP(idx).alias := 'A';

    INSERT INTO LOG_ALIAS_MAP
      (PURPOSE_CODE,
       DESTINATION_VIEW,
       TABLE_FROM,
       TABLE_TO,
       FIELD_SEQ,
       ALIAS)
    VALUES
      (l_purpose_code,
       UPPER(L_ARR_ALIAS_MAP(idx).destination_view),
       UPPER(L_ARR_ALIAS_MAP(idx).table_from),
       UPPER(L_ARR_ALIAS_MAP(idx).table_to),
       L_ARR_ALIAS_MAP(idx).field_seq,
       L_ARR_ALIAS_MAP(idx).alias);
    idx := idx + 1;
    commit;
    l_b_alias_index := 1;
  END IF;

  -- 2.4 ADD alias B1, B2
  FOR k IN 1 .. l_arr_grp_map001.COUNT LOOP
    -- SKIP
    IF l_arr_grp_map001(k).table_to = l_root_table AND
       (l_arr_grp_map001(k).table_from IS NULL OR l_arr_grp_map001(k).field_seq = 0) THEN
      CONTINUE;
    END IF;

    idx := idx + 1;
    L_ARR_ALIAS_MAP(idx).destination_view := UPPER(l_arr_grp_map001(k).destination_view);
    L_ARR_ALIAS_MAP(idx).table_from := UPPER(l_arr_grp_map001(k).table_from);
    L_ARR_ALIAS_MAP(idx).table_to := UPPER(l_arr_grp_map001(k).table_to);
    L_ARR_ALIAS_MAP(idx).field_seq := l_arr_grp_map001(k).field_seq;
    L_ARR_ALIAS_MAP(idx).alias := 'B' || TO_CHAR(l_b_alias_index);

    INSERT INTO LOG_ALIAS_MAP
      (PURPOSE_CODE,
       DESTINATION_VIEW,
       TABLE_FROM,
       TABLE_TO,
       FIELD_SEQ,
       ALIAS)
    VALUES
      (l_purpose_code,
       UPPER(L_ARR_ALIAS_MAP(idx).destination_view),
       UPPER(L_ARR_ALIAS_MAP(idx).table_from),
       UPPER(L_ARR_ALIAS_MAP(idx).table_to),
       L_ARR_ALIAS_MAP(idx).field_seq,
       L_ARR_ALIAS_MAP(idx).alias);
    idx := idx + 1;
    commit;

    l_b_alias_index := l_b_alias_index + 1;
  END LOOP;

END LOOP; --






  -----
  L_ERROR := 7;
  --WHILE L_ARR_PAR_MAP001.COUNT>0
  --LOOP
  L_LAYER001        := L_LAYER001 + 1;
  L_COUNT_JOIN_VIEW := 0;
  L_ERROR           := 7.1;
  IF L_ARR_PAR_MAP001.COUNT > 0 AND
     UPPER(L_ARR_PAR_MAP001(1).FIELD_TYPE) LIKE '%UNION%' THEN

    L_TABLELIST002   := '*';
    L_SEP_SELECT     := ' ';
    L_CLOB_SELECT001 := ' SELECT ' || CHR(10);

    --add 1
    L_CLOB_SELECT002:=' SELECT '||CHR(10);

    L_SEP_UNION := ' ';


    -- ***** KH?I T?O DANH SÁCH KI?M TRA TRÙNG *****
    L_FROM_KEY_LIST := '*';
    L_TO_KEY_LIST := '*';
    L_COMBINED_KEY_LIST := '*';  -- Danh sách chung cho c? FROM và TO


    FOR I IN 1 .. L_ARR_PAR_MAP001.COUNT LOOP
      -----
      L_ERROR            := 7.11;
      L_FROMFLAG         := 0;
      L_VIEWSEQ          := SUBSTR(TO_CHAR(10000 + L_VIEW_LEVEL), 2, 4);
      L_FIELDSEQ         := SUBSTR(TO_CHAR(10000 + I - 1), 2, 4);
      L_DESTINATION_VIEW := L_ARR_PAR_MAP001(I).DESTINATION_VIEW;
      L_TABLE_TO         := L_ARR_PAR_MAP001(I).TABLE_TO;
      L_TABLE_FROM       := L_ARR_PAR_MAP001(I).TABLE_FROM;
      L_TYPE_JOIN        := L_ARR_PAR_MAP001(I).FIELD_TYPE;
      L_ALIAS            := ' A';

      DBMS_LOB.APPEND(L_CLOB_SELECT001, L_SEP_UNION);
      DBMS_LOB.APPEND(L_CLOB_SELECT002, L_SEP_UNION);

      ---TUNGHT ADD UNION NEW TO CHECK bang le START

      IF (  L_COUNT_UNION>=1 AND
            UPPER(TRIM(NVL(L_TABLE_TO,'*')))!=UPPER(TRIM(NVL(L_PREV_TABLE_TO,'*'))) AND
            (UPPER(TRIM(NVL(L_TABLE_FROM,'*')))=UPPER(TRIM(NVL(L_PREV_TABLE_FROM,'*'))) OR
             UPPER(TRIM(NVL(L_TABLE_FROM,'*')))=UPPER(TRIM(NVL(L_PREV_TABLE_TO,'*')))
            ) AND TRIM(L_ARR_PAR_MAP001(I).FIELD_TO) IS NOT NULL

         ) THEN

        L_TABLELIST001 := UPPER(TRIM(L_ARR_PAR_MAP001(I).TABLE_TO));
        L_FIELDLIST001 := FN_STANDARD_SELECT001(
                            NULL,
                            TRIM(L_ARR_PAR_MAP001(I).FIELD_TO));


        -- ***** check trung CHO DÒNG LE *****
        L_TO_KEY := L_TABLELIST001 || '|' || L_FIELDLIST001;

        IF DBMS_LOB.INSTR(L_COMBINED_KEY_LIST, '*' || L_TO_KEY || '*') = 0 THEN
            -- add List
            L_COMBINED_KEY_LIST := L_COMBINED_KEY_LIST || L_TO_KEY || '*';

            L_SEP_SELECT   := ' ';
            L_TABLELIST002 := L_TABLELIST002 || L_TABLELIST001 || '*';

            DBMS_LOB.APPEND(L_CLOB_SELECT001, L_FIELDLIST001);
            DBMS_LOB.APPEND(L_CLOB_SELECT001,
                            ' FROM ' || L_TABLELIST001 || CHR(10) || L_ALIAS);

            L_SEP_SELECT := ' ';


            --add ORG VALUE 2
            L_FIELDLIST002 := TRIM(L_ARR_PAR_MAP001(I).FIELD_TO);
            DBMS_LOB.APPEND(L_CLOB_SELECT002, L_FIELDLIST002);
            DBMS_LOB.APPEND(L_CLOB_SELECT002,
                            ' FROM ' || L_TABLELIST001 || CHR(10) || ' A ');

        END IF;

        

        L_PREV_TABLE_TO:=L_TABLE_TO;
        L_PREV_TABLE_FROM:=L_TABLE_FROM;
        L_COUNT_UNION:=0;



        CONTINUE;
       ELSIF
         (  L_COUNT_UNION>=1 AND
            UPPER(TRIM(NVL(L_TABLE_TO,'*')))!=UPPER(TRIM(NVL(L_PREV_TABLE_TO,'*'))) AND

            ( UPPER(TRIM(NVL(L_TABLE_FROM,'*')))=UPPER(TRIM(NVL(L_PREV_TABLE_FROM,'*'))) OR
              UPPER(TRIM(NVL(L_TABLE_FROM,'*')))=UPPER(TRIM(NVL(L_PREV_TABLE_TO,'*')))
            )
            AND TRIM(L_ARR_PAR_MAP001(I).FIELD_TO) IS   NULL

         ) THEN
        L_TABLELIST001 := UPPER(TRIM(L_ARR_PAR_MAP001(I).TABLE_TO));

        -- ***** THÊM CHECK TRÙNG CHO DÒNG LE (FIELD NULL) *****
        L_TO_KEY := L_TABLELIST001 || '|*';

        IF DBMS_LOB.INSTR(L_COMBINED_KEY_LIST, '*' || L_TO_KEY || '*') = 0 THEN
            -- Thêm vào danh sách
            L_COMBINED_KEY_LIST := L_COMBINED_KEY_LIST || L_TO_KEY || '*';

            L_SEP_SELECT   := ' ';
            L_TABLELIST002 := L_TABLELIST002 || L_TABLELIST001 || '*';

            SELECT *
              BULK COLLECT
              INTO L_ARR_COLS001
              FROM VW_GET_DES_METADATA A
             WHERE TABLE_NAME = L_TABLELIST001
             ORDER BY COLUMN_NAME;

            FOR J IN 1 .. L_ARR_COLS001.COUNT LOOP
              DBMS_LOB.APPEND(L_CLOB_SELECT001, L_SEP_SELECT);
              DBMS_LOB.APPEND(L_CLOB_SELECT002, L_SEP_SELECT);

              L_COLUMN_CHAR001 :=
               CASE

                                    WHEN L_ARR_COLS001(J).DATA_TYPE LIKE '%DATE%' THEN
                                     L_ALIAS || '.' ||
                                     TRIM(L_ARR_COLS001(J).COLUMN_NAME)
                                    ELSE
                                     L_ALIAS || '.' ||
                                     TRIM(L_ARR_COLS001(J).COLUMN_NAME) || ' ' ||
                                     TRIM(L_ARR_COLS001(J).COLUMN_NAME)

                                  END;

              DBMS_LOB.APPEND(L_CLOB_SELECT001, L_COLUMN_CHAR001);
              DBMS_LOB.APPEND(L_CLOB_SELECT002, L_COLUMN_CHAR001);


              L_SEP_SELECT := '  ,  ';

            END LOOP;

            DBMS_LOB.APPEND(L_CLOB_SELECT001,
                            ' FROM ' || L_TABLELIST001 || CHR(10) || L_ALIAS);
            DBMS_LOB.APPEND(L_CLOB_SELECT002,
                            ' FROM ' || L_TABLELIST001 || CHR(10) || L_ALIAS);

            L_SEP_SELECT := ' ';

        END IF;

        L_PREV_TABLE_TO:=L_TABLE_TO;
        L_PREV_TABLE_FROM:=L_TABLE_FROM;
        L_COUNT_UNION:=0;

       CONTINUE;
       END IF;


      ---TUNGHT ADD UNION NEW TO CHECK bang le  END

       IF (   UPPER(L_ARR_PAR_MAP001(I).FIELD_TYPE) LIKE '%UNION%'
       AND TRIM(L_ARR_PAR_MAP001(I).FIELD_FROM) IS NOT NULL
       AND TRIM(L_ARR_PAR_MAP001(I).TABLE_FROM) IS NOT NULL
       )
       THEN
    L_TABLELIST001 := UPPER(TRIM(L_ARR_PAR_MAP001(I).TABLE_FROM));
    L_FIELDLIST001 := FN_STANDARD_SELECT001(NULL,
                          TRIM(L_ARR_PAR_MAP001(I).FIELD_FROM));

    -- KEY de tránh trùng FROM: cùng TABLE_FROM + FIELD_FROM
    L_FROM_KEY := L_TABLELIST001 || '|' || L_FIELDLIST001;

    -- ***** CHECK TRÙNG  DANH SÁCH CHUNG *****
    L_FROM_KEY := L_TABLELIST001 || '|' || L_FIELDLIST001;

    IF DBMS_LOB.INSTR(L_COMBINED_KEY_LIST, '*' || L_FROM_KEY || '*') = 0 THEN
        -- Thêm vào danh sách chung
        L_COMBINED_KEY_LIST := L_COMBINED_KEY_LIST || L_FROM_KEY || '*';
        L_FROM_KEY_LIST := L_FROM_KEY_LIST || L_FROM_KEY || '*';

        L_COUNT_UNION := L_COUNT_UNION + 1;
        L_FROMFLAG    := 1;
        L_SEP_SELECT  := ' ';

        L_TABLELIST002 := L_TABLELIST002 || L_TABLELIST001 || '*';
        L_MYALIAS001   := ' A';

        DBMS_LOB.APPEND(L_CLOB_SELECT001, L_FIELDLIST001);

        -- Append original field
        L_FIELDLIST002 := TRIM(L_ARR_PAR_MAP001(I).FIELD_FROM);
        DBMS_LOB.APPEND(L_CLOB_SELECT002, L_FIELDLIST002);
        DBMS_LOB.APPEND(L_CLOB_SELECT002,
                        ' FROM ' || L_TABLELIST001 || CHR(10) || ' A ');

        DBMS_LOB.APPEND(L_CLOB_SELECT001,
                        ' FROM ' || L_TABLELIST001 || CHR(10) || ' A ');
        L_SEP_SELECT := ' ';
    END IF;





        --TUNGHT ADD SELECT * WHEN UNION  WITH TYPE =FROM START
        -- ***** XU LÝ FIELD_FROM IS NULL - CÓ KI?M TRA TRÙNG *****
      ELSIF (UPPER(L_ARR_PAR_MAP001(I).FIELD_TYPE) LIKE '%UNION%' AND
            (TRIM(L_ARR_PAR_MAP001(I).FIELD_FROM) IS NULL AND
            TRIM(L_ARR_PAR_MAP001(I).TABLE_FROM) IS NOT NULL)

            ) THEN

        L_TABLELIST001 := UPPER(TRIM(L_ARR_PAR_MAP001(I).TABLE_FROM));

        -- ***** TAO KEY CHO CASE SELECT * *****
        L_FROM_KEY := L_TABLELIST001 || '|*';

        -- ***** CHECK TRÙNG *****
        IF DBMS_LOB.INSTR(L_COMBINED_KEY_LIST, '*' || L_FROM_KEY || '*') = 0 THEN
            -- Thêm vào danh sách chung
            L_COMBINED_KEY_LIST := L_COMBINED_KEY_LIST || L_FROM_KEY || '*';

            L_COUNT_UNION:=L_COUNT_UNION+1;

            L_FROMFLAG     := 1;
            L_SEP_SELECT   := ' ';
            L_TABLELIST002 := L_TABLELIST002 || L_TABLELIST001 || '*';
            L_MYALIAS001   := ' A';

            SELECT *
              BULK COLLECT
              INTO L_ARR_COLS001
              FROM VW_GET_DES_METADATA A
             WHERE TABLE_NAME = L_TABLELIST001
             ORDER BY COLUMN_NAME;
            dbms_output.put_line('L_ARR_COLS001:' || L_ARR_COLS001.COUNT);

            FOR J IN 1 .. L_ARR_COLS001.COUNT LOOP
              DBMS_LOB.APPEND(L_CLOB_SELECT001, L_SEP_SELECT);
              DBMS_LOB.APPEND(L_CLOB_SELECT002, L_SEP_SELECT);
              L_COLUMN_CHAR001 :=
               CASE

                                    WHEN L_ARR_COLS001(J).DATA_TYPE LIKE '%DATE%' THEN
                                     L_MYALIAS001 || '.' ||
                                     TRIM(L_ARR_COLS001(J).COLUMN_NAME)
                                    ELSE
                                     L_MYALIAS001 || '.' ||
                                     TRIM(L_ARR_COLS001(J).COLUMN_NAME) || ' ' ||
                                     TRIM(L_ARR_COLS001(J).COLUMN_NAME)

                                  END;
              DBMS_LOB.APPEND(L_CLOB_SELECT001, L_COLUMN_CHAR001);
              DBMS_LOB.APPEND(L_CLOB_SELECT002, L_COLUMN_CHAR001);
              L_SEP_SELECT := '  ,  ';
            END LOOP;
            DBMS_LOB.APPEND(L_CLOB_SELECT001,
                            ' FROM ' || L_TABLELIST001 || CHR(10) || ' A ');
            DBMS_LOB.APPEND(L_CLOB_SELECT002,
                            ' FROM ' || L_TABLELIST001 || CHR(10) || ' A ');
            L_SEP_SELECT := ' ';
        END IF;  -- ***** K?T THÚC KI?M TRA TRÙNG *****
        --TUNGHT ADD SELECT * WHEN UNION WITH TYPE =FROM END
      END IF;
      ---



      -- ***** XU LY FIELD_TO NOT NULL - CHECK VOI COMBINED_KEY_LIST *****
      IF (UPPER(L_ARR_PAR_MAP001(I).FIELD_TYPE) LIKE '%UNION%' AND
         (TRIM(L_ARR_PAR_MAP001(I).FIELD_TO) IS NOT NULL AND
         TRIM(L_ARR_PAR_MAP001(I).TABLE_TO) IS NOT NULL) AND
         INSTR(L_TABLELIST002, '*' || L_TABLELIST001 || '*') >= 0) THEN

         L_COUNT_UNION:=L_COUNT_UNION+1;

        --  TABLE_TO và FIELD_TO
        L_TABLELIST001 := UPPER(TRIM(L_ARR_PAR_MAP001(I).TABLE_TO));
        L_FIELDLIST001 := FN_STANDARD_SELECT001(NULL,TRIM(L_ARR_PAR_MAP001(I).FIELD_TO));

        -- ***** CHECK DANH SÁCH CHUNG *****
        L_TO_KEY := L_TABLELIST001 || '|' || L_FIELDLIST001;

        --
        IF DBMS_LOB.INSTR(L_COMBINED_KEY_LIST, '*' || L_TO_KEY || '*') = 0 THEN
            -- COMBINE KEY
            L_COMBINED_KEY_LIST := L_COMBINED_KEY_LIST || L_TO_KEY || '*';
            L_TO_KEY_LIST := L_TO_KEY_LIST || L_TO_KEY || '*';

            IF L_FROMFLAG >= 1 THEN
              IF L_TYPE_JOIN LIKE '%UNION' THEN
                L_SEP_UNION := CHR(10) || ' UNION ' || CHR(10) || 'SELECT ' ||
                               CHR(10);
              ELSIF L_TYPE_JOIN LIKE '%UNION%ALL%' THEN
                L_SEP_UNION := CHR(10) || ' UNION ALL ' || CHR(10) || 'SELECT ' ||
                               CHR(10);
              END IF;

              -- Append to L_CLOB_SELECT001
              DBMS_LOB.APPEND(L_CLOB_SELECT001, L_SEP_UNION);
              -- Append to L_CLOB_SELECT002
              DBMS_LOB.APPEND(L_CLOB_SELECT002, L_SEP_UNION);
            END IF;

            L_SEP_SELECT   := ' ';
            L_TABLELIST002 := L_TABLELIST002 || L_TABLELIST001 || '*';
            L_MYALIAS001   := ' B';

            DBMS_LOB.APPEND(L_CLOB_SELECT001, L_FIELDLIST001);


            --add ORG VALUE 2
            L_FIELDLIST002 := TRIM(L_ARR_PAR_MAP001(I).FIELD_TO);
            DBMS_LOB.APPEND(L_CLOB_SELECT002, L_FIELDLIST002);
            DBMS_LOB.APPEND(L_CLOB_SELECT002,
                            ' FROM ' || L_TABLELIST001 || CHR(10) || ' B ');


            DBMS_LOB.APPEND(L_CLOB_SELECT001,
                            ' FROM ' || L_TABLELIST001 || CHR(10) || ' B ');

            L_SEP_SELECT := ' ';
        END IF;


        --TUNGHT ADD SELECT * WHEN UNION WITH TYPE =TO START
       -- ***** XU LY FIELD_TO IS NULL - *****
      ELSIF (UPPER(L_ARR_PAR_MAP001(I).FIELD_TYPE) LIKE '%UNION%' AND
            (TRIM(L_ARR_PAR_MAP001(I).FIELD_TO) IS NULL AND
            TRIM(L_ARR_PAR_MAP001(I).TABLE_TO) IS NOT NULL)

            ) THEN

        L_TABLELIST001 := UPPER(TRIM(L_ARR_PAR_MAP001(I).TABLE_TO));

        -- *****   * *****
        L_TO_KEY := L_TABLELIST001 || '|*';

        -- *****   *****
        IF DBMS_LOB.INSTR(L_COMBINED_KEY_LIST, '*' || L_TO_KEY || '*') = 0 THEN
            -- Thêm vào danh sách chung
            L_COMBINED_KEY_LIST := L_COMBINED_KEY_LIST || L_TO_KEY || '*';

            L_COUNT_UNION:=L_COUNT_UNION+1;


            IF L_FROMFLAG >= 1 THEN
              IF L_TYPE_JOIN LIKE '%UNION' THEN
                L_SEP_UNION := CHR(10) || ' UNION ' || CHR(10) || 'SELECT ' ||
                               CHR(10);
              ELSIF L_TYPE_JOIN LIKE '%UNION%ALL%' THEN
                L_SEP_UNION := CHR(10) || ' UNION ALL ' || CHR(10) || 'SELECT ' ||
                               CHR(10);
              END IF;

              -- Append to L_CLOB_SELECT001
              DBMS_LOB.APPEND(L_CLOB_SELECT001, L_SEP_UNION);

              -- Append to L_CLOB_SELECT002
              DBMS_LOB.APPEND(L_CLOB_SELECT002, L_SEP_UNION);
              
            END IF;

            L_SEP_SELECT   := ' ';
            L_TABLELIST002 := L_TABLELIST002 || L_TABLELIST001 || '*';
            L_MYALIAS001   := ' B';

            SELECT *
              BULK COLLECT
              INTO L_ARR_COLS001
              FROM VW_GET_DES_METADATA A
             WHERE TABLE_NAME = L_TABLELIST001
             ORDER BY COLUMN_NAME;

            FOR J IN 1 .. L_ARR_COLS001.COUNT LOOP
              DBMS_LOB.APPEND(L_CLOB_SELECT001, L_SEP_SELECT);
              DBMS_LOB.APPEND(L_CLOB_SELECT002, L_SEP_SELECT);

              L_COLUMN_CHAR001 :=
               CASE

                                    WHEN L_ARR_COLS001(J).DATA_TYPE LIKE '%DATE%' THEN
                                     L_MYALIAS001 || '.' ||
                                     TRIM(L_ARR_COLS001(J).COLUMN_NAME)
                                    ELSE
                                     L_MYALIAS001 || '.' ||
                                     TRIM(L_ARR_COLS001(J).COLUMN_NAME) || ' ' ||
                                     TRIM(L_ARR_COLS001(J).COLUMN_NAME)

                                  END;

              DBMS_LOB.APPEND(L_CLOB_SELECT001, L_COLUMN_CHAR001);
              DBMS_LOB.APPEND(L_CLOB_SELECT002, L_COLUMN_CHAR001);

              L_SEP_SELECT := '  ,  ';
            END LOOP;

            DBMS_LOB.APPEND(L_CLOB_SELECT001,
                            ' FROM ' || L_TABLELIST001 || CHR(10) || ' B ');
            DBMS_LOB.APPEND(L_CLOB_SELECT002,
                            ' FROM ' || L_TABLELIST001 || CHR(10) || ' B ');

            L_SEP_SELECT := ' ';



        END IF;  -- ***** END CHECK TRÙNG *****
        --TUNGHT ADD SELECT * WHEN UNION UNION WITH TYPE =TO END
      END IF;


      L_PREV_TABLE_TO         := L_TABLE_TO;
      L_PREV_TABLE_FROM       := L_TABLE_FROM;

    END LOOP;

    --xp update
    L_ERROR                 := 8;
    L_PREV_DESTINATION_VIEW := L_DESTINATION_VIEW;
    L_RULE_NAME             := 'AUTOGEN~ENGINECALC~' || L_PURPOSE_CODE || '~' ||
                               L_VIEWSEQ || '~' || L_FIELDSEQ || '~' ||
                               L_PREV_DESTINATION_VIEW;
    --GET RULE VIEW GOC

    L_RULE_NAME_ORG := 'AUTOGEN~ENGINECALC~' || L_PURPOSE_CODE || '~' ||
                       L_VIEWSEQ || '~' || L_FIELDSEQ || '~' ||
                       L_PREV_DESTINATION_VIEW;


    PR_UPDATE_AUTOVIEW_REG001('MATRIX',
                              L_PURPOSE_CODE,
                              L_VIEW_LEVEL,
                              L_PREV_DESTINATION_VIEW,
                              L_RULE_NAME,
                              'O');



    L_CLOB_SELECT002 := REGEXP_REPLACE( L_CLOB_SELECT002, '([Ff][Rr][Oo][Mm]|[Jj][Oo][Ii][Nn])[[:space:]]+[Dd][Uu][Aa][Ll][[:space:]]+[A-Za-z0-9_]+', '\1 DUAL');
    L_CLOB_SELECT001 := REGEXP_REPLACE( L_CLOB_SELECT001, '([Ff][Rr][Oo][Mm]|[Jj][Oo][Ii][Nn])[[:space:]]+[Dd][Uu][Aa][Ll][[:space:]]+[A-Za-z0-9_]+', '\1 DUAL');

    PR_UPDATE_ALLTBCLOB001(L_RULE_NAME, L_CLOB_SELECT001);
    
    --ADD VAO BANG LOG
    PR_UPDATE_ALLTBCLOB002(L_PURPOSE_CODE,
                           L_PREV_DESTINATION_VIEW,
                           L_RULE_NAME_ORG,
                           L_CLOB_SELECT002);



    L_ERROR           := 9;
    L_COUNT_JOIN_VIEW := 0;
    L_COUNT_JOIN      := 0;
    L_COUNT_SELECT    := 0;
    L_COUNT_JOIN_LEG  := 0;
    L_COUNT_SUM       := 0;
    L_SEP_JOIN        := ' ';
    L_SEP_SELECT      := ' ';
    L_SEP_SUM         := ' ';
    L_SEP_WHERE       := ' WHERE ';
    L_COUNT_JOIN_LEG  := 0;
    L_CLOB_JOIN001    := ' ';
      --UPDATE151225
    L_CLOB_JOIN001_ORG   := ' ';
    L_CLOB_JOIN002    := ' ';
    L_CLOB_JOIN003    := ' ';
    --L_CLOB_SELECT001  := ' ';
    L_CLOB_GROUP001   := '  ';
    L_CLOB_ORDER001   := ' ';
    L_CLOB_SUM001     := ' SELECT ';
    L_CLOB_WHERE001   := ' ';

    ---add bien de lay cau lenh goc start
    L_CLOB_SELECT002 := ' ';
    L_CLOB_GROUP002  := '  ';
    L_CLOB_ORDER002  := ' ';
    L_CLOB_SUM002    := ' SELECT ';
    L_CLOB_WHERE002  := ' ';
    ---add bien de lay cau lenh goc end

    L_VIEW_LEVEL    := L_VIEW_LEVEL + 1;
    L_PREV_TABLE_TO := ' ';
    COMMIT;

  ELSE
    L_ERROR := 10;
    L_PREV_FIELD_SEQ := NULL;
    -----CASE TYPE <> 'UNION'
    FOR I IN 1 .. L_ARR_PAR_MAP001.COUNT LOOP
      -- L_FIELD_FORMULA:=TO_CLOB(L_ARR_PAR_MAP001(I).FIELD_FORMULA);
      L_VIEWSEQ          := SUBSTR(TO_CHAR(10000 + L_VIEW_LEVEL), 2, 4);
      L_FIELDSEQ         := SUBSTR(TO_CHAR(10000 + I - 1), 2, 4);
      L_DESTINATION_VIEW := L_ARR_PAR_MAP001(I).DESTINATION_VIEW;
      L_TABLE_TO         := L_ARR_PAR_MAP001(I).TABLE_TO;
      L_TABLE_FROM       := L_ARR_PAR_MAP001(I).TABLE_FROM;
      L_TYPE_JOIN        := L_ARR_PAR_MAP001(I).FIELD_TYPE;
      L_ALIAS            := 'B1';
      L_COUNT_TYPE_GROUP := 0;
      --
      L_FIELD_SEQ        := L_ARR_PAR_MAP001(I).field_seq;

      ---COUNT FIELD_TYPE = GROUP START
      SELECT COUNT(*)
        INTO L_COUNT_TYPE_GROUP
        FROM (SELECT DISTINCT FIELD_TYPE
                FROM VWPARA_ENGINE_CALCMAP002 A
               WHERE PURPOSE_CODE = pPURPOSE_CODE
                 AND A.DESTINATION_VIEW = L_DESTINATION_VIEW) A
       WHERE FIELD_TYPE LIKE '%JOIN%'
          OR FIELD_TYPE LIKE '%GROUP%';

      BEGIN

        FOR J IN l_arr_alias_map.FIRST .. l_arr_alias_map.LAST LOOP
          IF l_arr_alias_map.EXISTS(J) THEN
            IF l_arr_alias_map(J).destination_view = L_DESTINATION_VIEW 
              AND l_arr_alias_map(J).table_to = L_TABLE_TO 
              AND l_arr_alias_map(J).table_from = L_TABLE_FROM
              --
              AND l_arr_alias_map(J).field_seq = L_FIELD_SEQ
                THEN
              L_ALIAS := l_arr_alias_map(J).alias;
              EXIT;
            END IF;

          END IF;
        END LOOP;
        IF L_ALIAS IS NULL THEN
          --
          L_ALIAS := 'B1';

        END IF;

      EXCEPTION
        WHEN OTHERS THEN
          L_ALIAS := 'B1';
      END;

                L_RULE_NAME:='AUTOGEN~ENGINECALC~'||L_PURPOSE_CODE||'~'||L_VIEWSEQ||'~'||L_FIELDSEQ||'~'||L_PREV_DESTINATION_VIEW;
                --GET RULE VIEW GOC
                L_RULE_NAME_ORG:='AUTOGEN~ENGINECALC~'||L_PURPOSE_CODE||'~'||L_VIEWSEQ||'~'||L_FIELDSEQ||'~'||L_PREV_DESTINATION_VIEW;

                IF (
                      L_COUNT_JOIN_LEG >= 1 AND
                      (
                          UPPER(TRIM(NVL(L_TABLE_TO,'*'))) != UPPER(TRIM(NVL(L_PREV_TABLE_TO,'*')))
                          OR
                          (L_FIELD_SEQ IS NOT NULL AND L_PREV_FIELD_SEQ IS NOT NULL AND L_FIELD_SEQ != L_PREV_FIELD_SEQ)
                      )
                  ) THEN


                    L_TEMP_JOIN:= CHR(10)||'                            '||L_PREV_TYPE_JOIN||' '||UPPER(TRIM(L_PREV_TABLE_TO))||' '||L_PREV_ALIAS||CHR(10)||
                        '               ON '||'
                                              ';

                    DBMS_LOB.APPEND(L_CLOB_JOIN002,L_TEMP_JOIN);

                    --ADD JOIN GOC
                    DBMS_LOB.APPEND(L_CLOB_JOIN003,L_TEMP_JOIN);
                    --update151225
                    DBMS_LOB.APPEND(L_CLOB_JOIN003,L_CLOB_JOIN001_ORG);
                    --L_CLOB_JOIN003 :=L_CLOB_JOIN001 ;

                    DBMS_LOB.APPEND(L_CLOB_JOIN002,FN_PARAM_JOIN(L_CLOB_JOIN001));

                    L_CLOB_JOIN001:=' ';
                    --update151225
                    L_CLOB_JOIN001_ORG:=' ';
                    L_PREV_TABLE_TO:=L_TABLE_TO;
                    L_COUNT_JOIN_VIEW:=L_COUNT_JOIN_VIEW+1;
                    L_COUNT_JOIN_LEG:=0;
                    L_SEP_JOIN:= ' ';
                    --
                    L_PREV_FIELD_SEQ  := L_FIELD_SEQ;
                END IF;

                ---HTT ADD CASE JOIN L_TABLE_FROM <> L_PREV_TABLE_FROM  AND L_TABLE_TO =L_PREV_TABLE_TO START
                IF (
                      L_COUNT_JOIN_LEG >= 1 AND
                      (
                          UPPER(TRIM(NVL(L_TABLE_FROM,'*'))) <> UPPER(TRIM(NVL(L_PREV_TABLE_FROM,'*')))
                          OR
                          (L_FIELD_SEQ IS NOT NULL AND L_PREV_FIELD_SEQ IS NOT NULL AND L_FIELD_SEQ != L_PREV_FIELD_SEQ)
                      )
                      AND
                      UPPER(TRIM(NVL(L_TABLE_TO,'*'))) = UPPER(TRIM(NVL(L_PREV_TABLE_TO,'*')))
                  ) THEN


                    L_TEMP_JOIN:= CHR(10)||'                            '||L_PREV_TYPE_JOIN||' '||UPPER(TRIM(L_PREV_TABLE_TO))||' '||L_PREV_ALIAS||CHR(10)||
                        '               ON '||'
                                              ';

                    DBMS_LOB.APPEND(L_CLOB_JOIN002,L_TEMP_JOIN);

                    --ADD JOIN GOC
                    DBMS_LOB.APPEND(L_CLOB_JOIN003,L_TEMP_JOIN);
                    --update151225
                    DBMS_LOB.APPEND(L_CLOB_JOIN003,L_CLOB_JOIN001_ORG);
                    --L_CLOB_JOIN003 :=L_CLOB_JOIN001 ;

                    DBMS_LOB.APPEND(L_CLOB_JOIN002,FN_PARAM_JOIN(L_CLOB_JOIN001));




                    L_CLOB_JOIN001:=' ';
                    --update151225
                    L_CLOB_JOIN001_ORG:=' ';
                    L_PREV_TABLE_TO:=L_TABLE_TO;
                    L_COUNT_JOIN_VIEW:=L_COUNT_JOIN_VIEW+1;
                    L_COUNT_JOIN_LEG:=0;
                    L_SEP_JOIN:= ' ';
                    --
                    L_PREV_FIELD_SEQ  := L_FIELD_SEQ;
                END IF;
                ---HTT ADD CASE JOIN L_TABLE_FROM <> L_PREV_TABLE_FROM  AND L_TABLE_TO =L_PREV_TABLE_TO END
              --  PR_UPDATE_ALLTBCLOB001('chk_bug_call_0',I);
                IF (I>1 AND NVL(L_PREV_DESTINATION_VIEW,'*')<> NVL(L_DESTINATION_VIEW,'*')) THEN

                    IF l_root_table is null then
                      DBMS_LOB.APPEND(L_CLOB_SELECT001,' FROM '||UPPER(TRIM(L_PREV_TABLE_FROM))||' A ');
                    ELSE
                      --DBMS_LOB.APPEND(L_CLOB_SELECT001,' FROM '||UPPER(TRIM(l_root_table))||' A ');
                      DBMS_LOB.APPEND(L_CLOB_SELECT001,' FROM '||UPPER(TRIM(FN_GET_ROOTTBL(L_PURPOSE_CODE,L_PREV_DESTINATION_VIEW)))||' A ');
                    END IF;

                   --add 5
                   -- DBMS_LOB.APPEND(L_CLOB_SELECT002,' FROM '||UPPER(TRIM(L_PREV_TABLE_FROM))||' A ');
                   IF l_root_table is null then
                     DBMS_LOB.APPEND(L_CLOB_SELECT002,' FROM '||UPPER(TRIM(L_PREV_TABLE_FROM))||' A ');
                   ELSE
                    DBMS_LOB.APPEND(L_CLOB_SELECT002,' FROM '||UPPER(TRIM(FN_GET_ROOTTBL(L_PURPOSE_CODE,L_PREV_DESTINATION_VIEW)))||' A ');
                   END IF;

                    IF L_COUNT_JOIN_VIEW >0  THEN
                        DBMS_LOB.APPEND(L_CLOB_SELECT001,L_CLOB_JOIN002);
                        --
                        DBMS_LOB.APPEND(L_CLOB_SELECT002,L_CLOB_JOIN003);
                    END IF;

                    IF L_COUNT_SELECT>0 AND L_COUNT_SUM>0 THEN
                        DBMS_LOB.APPEND(L_CLOB_SUM001,' , ');
                        --
                        DBMS_LOB.APPEND(L_CLOB_SUM002,' , ');
                    END IF;

                    DBMS_LOB.APPEND(L_CLOB_SUM001,L_CLOB_SELECT001);
                    --add
                    DBMS_LOB.APPEND(L_CLOB_SUM002,L_CLOB_SELECT002);
                    L_CLOB_SELECT002:=    L_CLOB_SUM002;


                    --
                    L_CLOB_SELECT001:=    L_CLOB_SUM001;
                    DBMS_OUTPUT.put_line('END LINE~L_COUNT_SELECT='||L_COUNT_SELECT||'~L_COUNT_SUM='||L_COUNT_SUM||'~L_COUNT_GROUP='||L_COUNT_GROUP||'~L_CLOB_SELECT001='||dbms_lob.substr(L_CLOB_SELECT001,3999,1)||'~L_CLOB_GROUP001='||dbms_lob.substr(L_CLOB_GROUP001,3999,1));
                    IF L_CLOB_WHERE001<>' ' THEN
                        DBMS_LOB.APPEND(L_CLOB_SELECT001,L_CLOB_WHERE001);
                        -- v2: the template gets the template WHERE (was L_CLOB_WHERE001 = values already substituted)
                        DBMS_LOB.APPEND(L_CLOB_SELECT002,L_CLOB_WHERE002);
                    END IF;


                    IF L_COUNT_GROUP>0 THEN
                        DBMS_LOB.APPEND(L_CLOB_SELECT001,L_CLOB_GROUP001);
                        DBMS_LOB.APPEND(L_CLOB_SELECT002,L_CLOB_GROUP002);
                    END IF;

                    -- v2: CONNECT BY / ORDER BY were only emitted for the LAST view of a purpose (final branch)
                    IF L_COUNT_LEVEL>0 THEN
                        DBMS_LOB.APPEND(L_CLOB_SELECT001,L_CLOB_LEVEL001);
                        DBMS_LOB.APPEND(L_CLOB_SELECT002,L_CLOB_LEVEL002);
                    END IF;
                    IF L_COUNT_ORDER>0 THEN
                        DBMS_LOB.APPEND(L_CLOB_SELECT001,L_CLOB_ORDER001);
                        DBMS_LOB.APPEND(L_CLOB_SELECT002,L_CLOB_ORDER002);
                    END IF;
                    PR_UPDATE_AUTOVIEW_REG001('MATRIX',L_PURPOSE_CODE,L_VIEW_LEVEL,L_PREV_DESTINATION_VIEW,L_RULE_NAME,'O');

                    --add
                    L_RULE_NAME_ORG:=L_RULE_NAME;
                    --L_CLOB_SELECT002:= L_CLOB_SELECT001;
                    --
                    PR_UPDATE_ALLTBCLOB002(L_PURPOSE_CODE,L_PREV_DESTINATION_VIEW,L_RULE_NAME_ORG,L_CLOB_SELECT002);
                    --
                    PR_UPDATE_ALLTBCLOB001(L_RULE_NAME,L_CLOB_SELECT001);

                    /*
                    L_FINALSQL:='CREATE OR REPLACE VIEW  '||L_PREV_DESTINATION_VIEW||' AS ';
                    DBMS_LOB.APPEND(L_FINALSQL,L_CLOB_SELECT001);
                    BEGIN
                        EXECUTE IMMEDIATE L_FINALSQL;
                    EXCEPTION
                    WHEN OTHERS THEN
                        NULL;
                    END;
                    */
                    L_COUNT_JOIN_VIEW:=0;
                    L_COUNT_JOIN:=0;
                    L_COUNT_SELECT:=0;
                    L_COUNT_JOIN_LEG:=0;
                    L_COUNT_SUM:=0;
                    L_COUNT_LEVEL:=0;
                    L_SEP_JOIN:= ' ';
                    L_SEP_SELECT:= ' ';
                    L_SEP_SUM:= ' ';
                    L_SEP_LEVEL:= ' ';
                    L_SEP_WHERE:=' WHERE ';
                    L_COUNT_JOIN_LEG:=0;
                    L_CLOB_JOIN001:=' ';
                    L_CLOB_JOIN002:=' ';
                    L_CLOB_JOIN003:=' ';
                    L_CLOB_SELECT001:=' ';
                    --update151225
                    L_CLOB_JOIN001_ORG:=' ';
                    --add rong
                    ---add bien de lay cau lenh goc start
                    L_CLOB_SELECT002:=  ' ';
                    L_CLOB_GROUP002:=   '  ';
                    L_CLOB_ORDER002:=   ' ';
                    L_CLOB_SUM002:=    ' SELECT ';
                    L_CLOB_WHERE002:=  ' ';
                    L_CLOB_LEVEL002:=' ';   -- v2: was ' SELECT ', which prefixed the next view's CONNECT BY clause with SELECT
                    ---add bien de lay cau lenh goc end


                    L_CLOB_GROUP001:='  ';
                    L_CLOB_ORDER001:=' ';
                    L_CLOB_SUM001:=' SELECT ';
                    L_CLOB_LEVEL001:=' ';   -- v2: same as above
                    L_CLOB_WHERE001:=' ';
                    L_COUNT_GROUP:=0;
                    L_COUNT_ORDER:=0;
                    L_VIEW_LEVEL:=L_VIEW_LEVEL+1;
                    L_PREV_TABLE_TO:=' ';
                    L_PREV_FIELD_SEQ := NULL;
                    COMMIT;
                END IF;





                IF
                    L_ARR_PAR_MAP001(I).FIELD_TYPE='SELECT' AND
                    (
                        (
                            TRIM(L_ARR_PAR_MAP001(I).FIELD_TO) IS NOT NULL AND TRIM(L_ARR_PAR_MAP001(I).TABLE_TO) IS NOT NULL
                        )
                    )
                     THEN
                        L_COUNT_SELECT:=L_COUNT_SELECT+1;

                        L_TABLELIST001:=UPPER(TRIM(L_ARR_PAR_MAP001(I).TABLE_TO));
                        L_FIELDLIST001:=UPPER(TRIM(L_ARR_PAR_MAP001(I).FIELD_TO));
                        L_MYALIAS001:=L_ALIAS;
                        /*IF UPPER(TRIM(L_ARR_PAR_MAP001(I).TABLE_TO))=UPPER(TRIM(L_ARR_PAR_MAP001(I).TABLE_FROM)) THEN
                            L_MYALIAS001:='A';
                        END IF;*/
                        L_FIELDLIST001:=REPLACE(REPLACE(L_FIELDLIST001,' ',''),'    ','');
                        SELECT * BULK COLLECT INTO L_ARR_COLS001 FROM VW_GET_DES_METADATA A WHERE
                            TABLE_NAME=L_TABLELIST001 AND
                            INSTR(','||L_FIELDLIST001||',',','||A.COLUMN_NAME||',')>0 /*AND
                            NOT EXISTS
                             (
                                SELECT 1 FROM LOGTB_GENMATRIX_TBLFLD001 B WHERE B.PURPOSE_CODE=L_PURPOSE_CODE AND A.COLUMN_NAME=B.FIELD_CODE AND TABLE_CODE=L_DESTINATION_VIEW
                             )*/;
                       -- DBMS_OUTPUT.put_line('TO SELECT:L_TABLELIST001='||L_TABLELIST001||'~L_MYALIAS001='||L_MYALIAS001||'~L_FIELDLIST001='||L_FIELDLIST001||'~L_ARR_COLS001.COUNT='||L_ARR_COLS001.COUNT);

                        FOR J IN 1..L_ARR_COLS001.COUNT
                        LOOP
                            DBMS_LOB.APPEND(L_CLOB_SELECT001,L_SEP_SELECT);
                            --add
                            DBMS_LOB.APPEND(L_CLOB_SELECT002,L_SEP_SELECT);
                            L_COLUMN_CHAR001:=

                                CASE


                                    WHEN L_ARR_COLS001(J).DATA_TYPE LIKE '%DATE%' THEN
                                        L_MYALIAS001||'.'||TRIM(L_ARR_COLS001(J).COLUMN_NAME)

                                    ELSE
                                       L_MYALIAS001||'.'||TRIM(L_ARR_COLS001(J).COLUMN_NAME)|| ' ' || TRIM(L_ARR_COLS001(J).COLUMN_NAME)
                                END;

                            DBMS_LOB.APPEND(L_CLOB_SELECT001,L_COLUMN_CHAR001);
                            --add
                            DBMS_LOB.APPEND(L_CLOB_SELECT002,L_COLUMN_CHAR001);

                            INSERT INTO  LOGTB_GENMATRIX_TBLFLD001(MYID,MYTIME,PURPOSE_CODE,EXECUTE_LEVEL,FIELD_TYPE,TABLE_CODE,FIELD_CODE)
                            VALUES
                            (
                                IDSERIAL_SEQ001.NEXTVAL ,CURRENT_TIMESTAMP,L_PURPOSE_CODE,L_VIEW_LEVEL,'TO',L_DESTINATION_VIEW,TRIM(L_ARR_COLS001(J).COLUMN_NAME)
                            );
                            L_SEP_SELECT:='  ,  ';

                        END LOOP;


                            --add 2
                            --L_CLOB_SELECT002 := L_CLOB_SELECT001;


                END IF;



                IF
                    TRIM(L_ARR_PAR_MAP001(I).FIELD_TYPE)='SELECT' AND
                    (
                        (
                            TRIM(L_ARR_PAR_MAP001(I).FIELD_FROM) IS NOT NULL AND TRIM(L_ARR_PAR_MAP001(I).TABLE_FROM) IS NOT NULL
                        )
                    )
                     THEN
                        L_COUNT_SELECT:=L_COUNT_SELECT+1;

                        L_TABLELIST001:=UPPER(TRIM(L_ARR_PAR_MAP001(I).TABLE_FROM));
                        L_FIELDLIST001:=UPPER(TRIM(L_ARR_PAR_MAP001(I).FIELD_FROM));
                        --L_MYALIAS001:='A';
                       --   alias cho table_from
                        L_ALIAS_JOIN_FROM := FN_GET_ALIAS_NEW(
                            L_ARR_PAR_MAP001(I).DESTINATION_VIEW,
                            L_ARR_PAR_MAP001(I).TABLE_FROM,
                            L_ARR_PAR_MAP001(I).TABLE_FROM,
                            L_ARR_PAR_MAP001(I).PURPOSE_CODE,
                            L_ARR_PAR_MAP001(I).FIELD_SEQ
                        );

                        IF L_ALIAS_JOIN_FROM IS NULL THEN
                           L_MYALIAS001:='A';
                        ELSE
                           L_MYALIAS001:=L_ALIAS_JOIN_FROM;
                        END IF;

                        L_FIELDLIST001:=REPLACE(REPLACE(L_FIELDLIST001,' ',''),'    ','');

                        SELECT * BULK COLLECT INTO L_ARR_COLS001 FROM VW_GET_DES_METADATA A WHERE
                            TABLE_NAME=L_TABLELIST001 AND
                            INSTR(','||L_FIELDLIST001||',',','||A.COLUMN_NAME||',')>0  ;

                        FOR J IN 1..L_ARR_COLS001.COUNT
                        LOOP
                            DBMS_LOB.APPEND(L_CLOB_SELECT001,L_SEP_SELECT);

                            --
                            DBMS_LOB.APPEND(L_CLOB_SELECT002,L_SEP_SELECT);
                            L_COLUMN_CHAR001:=
                                CASE

                                    WHEN L_ARR_COLS001(J).DATA_TYPE LIKE '%DATE%' THEN
                                        L_MYALIAS001||'.'||TRIM(L_ARR_COLS001(J).COLUMN_NAME)
                                    ELSE
                                       L_MYALIAS001||'.'||TRIM(L_ARR_COLS001(J).COLUMN_NAME)|| ' ' || TRIM(L_ARR_COLS001(J).COLUMN_NAME)

                                END;
                            DBMS_LOB.APPEND(L_CLOB_SELECT001,L_COLUMN_CHAR001);
                            --add
                            DBMS_LOB.APPEND(L_CLOB_SELECT002,L_COLUMN_CHAR001);


                            INSERT INTO  LOGTB_GENMATRIX_TBLFLD001(MYID,MYTIME,PURPOSE_CODE,EXECUTE_LEVEL,FIELD_TYPE,TABLE_CODE,FIELD_CODE)
                            VALUES
                            (
                                IDSERIAL_SEQ001.NEXTVAL ,CURRENT_TIMESTAMP,L_PURPOSE_CODE,L_VIEW_LEVEL,'FROM',L_DESTINATION_VIEW,TRIM(L_ARR_COLS001(J).COLUMN_NAME)
                            );
                            L_SEP_SELECT:='  ,  ';
                        END LOOP;


                END IF;


                IF      TRIM(L_ARR_PAR_MAP001(I).FIELD_TYPE) LIKE '%GROUP%BY%'
                        AND TRIM(L_ARR_PAR_MAP001(I).TABLE_FROM) IS NOT NULL
                        AND TRIM(TO_CLOB(L_ARR_PAR_MAP001(I).FIELD_FORMULA)) IS NOT NULL
                THEN


                    L_COUNT_GROUP:=L_COUNT_GROUP+1;

                    DBMS_LOB.APPEND(L_CLOB_GROUP001,L_SEP_SELECT);
                     --TUNGHT ADD TO GET ALIAS FO GROUP BY START
                    IF  L_COUNT_SUM =0 AND L_COUNT_SELECT = 0 THEN
                      DBMS_LOB.APPEND(L_CLOB_SELECT001,L_SEP_SELECT);
                      IF INSTR(TO_CLOB(L_ARR_PAR_MAP001(I).FIELD_FORMULA),',') =0 AND L_ARR_PAR_MAP001(I).FIELD_ALIAS IS NOT NULL THEN

                         --LENH GOC 0 (v2: built independently, not copied from the substituted SELECT001)
                         DBMS_LOB.APPEND(L_CLOB_SELECT002, L_SEP_SELECT);
                         DBMS_LOB.APPEND(L_CLOB_SELECT002,   FN_STANDARD_SELECT001_ORG(L_ALIAS,TO_CLOB(L_ARR_PAR_MAP001(I).FIELD_FORMULA))||' '
                         || L_ARR_PAR_MAP001(I).FIELD_ALIAS);
                        
            
                         --
                         DBMS_LOB.APPEND(L_CLOB_SELECT001,   FN_STANDARD_SELECT001(L_ALIAS,TO_CLOB(L_ARR_PAR_MAP001(I).FIELD_FORMULA))||' '
                         || L_ARR_PAR_MAP001(I).FIELD_ALIAS);

                      ELSE
                        --LENH GOC 1 (v2: built independently)
                         DBMS_LOB.APPEND(L_CLOB_SELECT002, L_SEP_SELECT);
                         DBMS_LOB.APPEND(L_CLOB_SELECT002,    FN_STANDARD_SELECT001_ORG(L_ALIAS,TO_CLOB(L_ARR_PAR_MAP001(I).FIELD_FORMULA)) ||' ');
                        --
                         DBMS_LOB.APPEND(L_CLOB_SELECT001,   FN_STANDARD_SELECT001(L_ALIAS,TO_CLOB(L_ARR_PAR_MAP001(I).FIELD_FORMULA)) ||' ');

                      END IF;
                    L_COUNT_SELECT:=L_COUNT_SELECT+1;
                    L_SEP_SELECT:='  ,  ';
                    END IF;
                    L_CLOB_GROUP001:=' GROUP BY ';
                    L_SEP_SELECT:='  ,  ';
                    --LENH GOC 2
                    L_CLOB_GROUP002 := L_CLOB_GROUP001;
                    DBMS_LOB.APPEND(L_CLOB_GROUP002,   FN_STANDARD_SELECT001_ORG(L_ALIAS,TO_CLOB(L_ARR_PAR_MAP001(I).FIELD_FORMULA)) ||' ');
                    --

                    DBMS_LOB.APPEND(L_CLOB_GROUP001,    FN_STANDARD_SELECT001(L_ALIAS,TO_CLOB(L_ARR_PAR_MAP001(I).FIELD_FORMULA)) ||' ');
                    
                END IF;

                IF      TRIM(L_ARR_PAR_MAP001(I).FIELD_TYPE) LIKE'%ORDER%BY%'
                        AND TRIM(L_ARR_PAR_MAP001(I).TABLE_FROM) IS NOT NULL
                        AND TRIM(TO_CLOB(L_ARR_PAR_MAP001(I).FIELD_FORMULA)) IS NOT NULL
                THEN
                    L_COUNT_ORDER :=L_COUNT_ORDER+1;
                    L_CLOB_ORDER001:=' ORDER BY ';

                    --LENH GOC 3
                    L_CLOB_ORDER002 := L_CLOB_ORDER001;
                    DBMS_LOB.APPEND(L_CLOB_ORDER002,  FN_STANDARD_SELECT001_ORG(L_ALIAS,TO_CLOB(L_ARR_PAR_MAP001(I).FIELD_FORMULA)) ||' ');


                    DBMS_LOB.APPEND(L_CLOB_ORDER001,FN_STANDARD_SELECT001(L_ALIAS,TO_CLOB(L_ARR_PAR_MAP001(I).FIELD_FORMULA)) ||' ');
                END IF;
                IF      TRIM(L_ARR_PAR_MAP001(I).FIELD_TYPE)='HAVING'
                        AND TRIM(L_ARR_PAR_MAP001(I).TABLE_FROM) IS NOT NULL
                        AND TRIM(TO_CLOB(L_ARR_PAR_MAP001(I).FIELD_FORMULA)) IS NOT NULL
                THEN
                    DBMS_LOB.APPEND(L_CLOB_GROUP001,CHR(10)||' HAVING '||CHR(10));
                    --LENH GOC 4 (v2: keep the template GROUP BY; copying GROUP001 froze its @@VAR@@ values)
                    DBMS_LOB.APPEND(L_CLOB_GROUP002,CHR(10)||' HAVING '||CHR(10));
                    DBMS_LOB.APPEND(L_CLOB_GROUP002,FN_STANDARD_SELECT001_ORG(L_ALIAS,TO_CLOB(L_ARR_PAR_MAP001(I).FIELD_FORMULA)) ||' ');
                    --


                    DBMS_LOB.APPEND(L_CLOB_GROUP001,FN_STANDARD_SELECT001(L_ALIAS,TO_CLOB(L_ARR_PAR_MAP001(I).FIELD_FORMULA)) ||' ');
                END IF;
                IF      TRIM(L_ARR_PAR_MAP001(I).FIELD_TYPE)='SUM'
                        AND TRIM(L_ARR_PAR_MAP001(I).TABLE_FROM) IS NOT NULL
                        AND TRIM(TO_CLOB(L_ARR_PAR_MAP001(I).FIELD_FORMULA)) IS NOT NULL
                THEN
                    L_COUNT_SUM:=L_COUNT_SUM+1;
                    DBMS_LOB.APPEND(L_CLOB_SUM001,L_SEP_SUM);
                    --
                    DBMS_LOB.APPEND(L_CLOB_SUM002,L_SEP_SUM);
                    ---TUNGHT FIX GET ALL FIELDS WHEN SELECT * OR DISTINCT WITH TYPE =SUM START
                    --DBMS_LOB.APPEND(L_CLOB_SUM001,FN_STANDARD_SELECT001(L_ALIAS,TO_CLOB(L_ARR_PAR_MAP001(I).FIELD_FORMULA))||L_ARR_PAR_MAP001(I).FIELD_ALIAS);




                    IF TO_CLOB(L_ARR_PAR_MAP001(I).FIELD_FORMULA) LIKE '%*%' OR UPPER(TO_CLOB(L_ARR_PAR_MAP001(I).FIELD_FORMULA)) LIKE '%DISTINCT%'
                      OR INSTR(TRIM(TO_CLOB(L_ARR_PAR_MAP001(I).FIELD_FORMULA)), ',') >0  THEN
                          --LENH GOC 6
                         -- L_CLOB_SUM002 := L_CLOB_SUM001;
                          DBMS_LOB.APPEND(L_CLOB_SUM002,FN_STANDARD_SELECT001_ORG(L_ALIAS,TO_CLOB(L_ARR_PAR_MAP001(I).FIELD_FORMULA)) ||' '||L_ARR_PAR_MAP001(I).FIELD_ALIAS ||' ');
                          --



                         DBMS_LOB.APPEND(L_CLOB_SUM001,FN_STANDARD_SELECT001(L_ALIAS,TO_CLOB(L_ARR_PAR_MAP001(I).FIELD_FORMULA)) ||' '||L_ARR_PAR_MAP001(I).FIELD_ALIAS ||' ');
                    ELSE
                         --LENH GOC 7
                         -- L_CLOB_SUM002 := L_CLOB_SUM001;
                          DBMS_LOB.APPEND(L_CLOB_SUM002, FN_STANDARD_SELECT001_ORG(L_ALIAS,TO_CLOB(L_ARR_PAR_MAP001(I).FIELD_FORMULA)) ||' '||L_ARR_PAR_MAP001(I).FIELD_ALIAS ||' ');
                          --
                         DBMS_LOB.APPEND(L_CLOB_SUM001,FN_STANDARD_SELECT001(L_ALIAS,TO_CLOB(L_ARR_PAR_MAP001(I).FIELD_FORMULA))||' '||L_ARR_PAR_MAP001(I).FIELD_ALIAS ||' ');

                    END IF;
                   -- DBMS_OUTPUT.put_line('SH_L_CLOB_SUM001='||L_CLOB_SUM001);
                    ---TUNGHT FIX GET ALL FIELDS WHEN SELECT * OR DISTINCT WITH TYPE =SUM END

                    L_SEP_SUM:='  ,  ';

                END IF;
                
                ----TUNGHT ADD NEW FIELD TYPE CONNECT BY PRIOR START
                IF      L_ARR_PAR_MAP001(I).FIELD_TYPE='CONNECT BY PRIOR'
                        AND TRIM(L_ARR_PAR_MAP001(I).TABLE_FROM) IS NOT NULL
                        AND TRIM(TO_CLOB(L_ARR_PAR_MAP001(I).FIELD_FORMULA)) IS NOT NULL
                THEN
                    L_COUNT_LEVEL:=L_COUNT_LEVEL+1;
                    L_SEP_SELECT:='  ,  ';
                    DBMS_LOB.APPEND(L_CLOB_SELECT001,', LEVEL AS LEVEL_');
                    --
                    DBMS_LOB.APPEND(L_CLOB_SELECT002,', LEVEL AS LEVEL_');
                    --TUNGHT ADD TO GET ALIAS FO GROUP BY START
                    IF  L_COUNT_SUM =0 AND L_COUNT_SELECT = 0 THEN
                         IF TRIM(L_ARR_PAR_MAP001(I).FIELD_FROM) IS NOT NULL  THEN
                            DBMS_LOB.APPEND(L_CLOB_SELECT001,L_SEP_SELECT||TRIM(L_ARR_PAR_MAP001(I).FIELD_FROM)  );
                            --
                            DBMS_LOB.APPEND(L_CLOB_SELECT002,L_SEP_SELECT||TRIM(L_ARR_PAR_MAP001(I).FIELD_FROM)  );
                         END IF;
                         IF TRIM(L_ARR_PAR_MAP001(I).FIELD_TO) IS NOT NULL AND TRIM(L_ARR_PAR_MAP001(I).TABLE_TO) IS NOT NULL THEN

                            DBMS_LOB.APPEND(L_CLOB_SELECT001,L_SEP_SELECT||TRIM(L_ARR_PAR_MAP001(I).FIELD_TO)  );
                            --
                            DBMS_LOB.APPEND(L_CLOB_SELECT002,L_SEP_SELECT||TRIM(L_ARR_PAR_MAP001(I).FIELD_TO)  );
                         END IF;
                    L_COUNT_SELECT:=L_COUNT_SELECT+1;
                    END IF;
                    --L_CLOB_LEVEL001:='';

                    DBMS_LOB.APPEND(L_CLOB_LEVEL001,    FN_STANDARD_SELECT001(L_ALIAS,TO_CLOB(L_ARR_PAR_MAP001(I).FIELD_FORMULA)) ||' ');
                    --add
                    DBMS_LOB.APPEND(L_CLOB_LEVEL002,    FN_STANDARD_SELECT001_ORG(L_ALIAS,TO_CLOB(L_ARR_PAR_MAP001(I).FIELD_FORMULA)) ||' ');

                END IF;
                ----TUNGHT ADD NEW FIELD TYPE CONNECT BY PRIOR END



                IF L_COUNT_SELECT=0 AND L_ARR_PAR_MAP001(I).FIELD_TYPE='ALL_SELECT' AND TRIM(TO_CLOB(L_ARR_PAR_MAP001(I).FIELD_FORMULA)) IS NOT NULL  THEN
                    L_COUNT_SELECT:=L_COUNT_SELECT+1;
                    L_CLOB_SELECT001:=' ';
                    DBMS_LOB.APPEND(L_CLOB_SELECT001,TRIM(FN_STANDARD_SELECT001(L_ALIAS,TO_CLOB(L_ARR_PAR_MAP001(I).FIELD_FORMULA))));
                    L_SEP_SELECT:='  ,  ';
                 ----TUNGHT ADD TO SELECT ALL WHEN JOIN START
                ELSIF L_COUNT_SELECT>=0 AND L_COUNT_SUM=0 AND UPPER(TRIM(L_ARR_PAR_MAP001(I).FIELD_TYPE))  LIKE '%JOIN%'
                      AND L_COUNT_TYPE_GROUP <2
                      --AND L_PREV_DESTINATION_VIEW <> L_DESTINATION_VIEW
                      AND   L_COUNT_TYPE <2 AND CNT_FF_JOIN  < 2 AND CNT_FTO_JOIN < 2
                  THEN
                    --DBMS_OUTPUT.put_line('STRANGE CASE='||L_PREV_DESTINATION_VIEW||'~L_ARR_PAR_MAP001('||I||').MYID='||L_ARR_PAR_MAP001(I).MYID);
                    L_COUNT_SELECT:=L_COUNT_SELECT+1;
                    L_CLOB_SELECT001:=' A.* ';
                    --
                    L_CLOB_SELECT002:=' A.* ';
                    SELECT * BULK COLLECT INTO L_ARR_COLS001 FROM VW_GET_DES_METADATA A WHERE
                        TABLE_NAME=UPPER(TRIM(L_ARR_PAR_MAP001(I).TABLE_TO)) AND
                        NOT EXISTS
                         (
                            SELECT 1 FROM VW_GET_DES_METADATA B WHERE B.TABLE_NAME=UPPER(TRIM(L_ARR_PAR_MAP001(I).TABLE_FROM)) AND A.COLUMN_NAME=B.COLUMN_NAME
                         );
                    L_SEP_SELECT:='  ,  ';
                    FOR J IN 1..L_ARR_COLS001.COUNT
                    LOOP
                        DBMS_LOB.APPEND(L_CLOB_SELECT001,L_SEP_SELECT);
                        DBMS_LOB.APPEND(L_CLOB_SELECT001,L_ALIAS||'.'||TRIM(L_ARR_COLS001(J).COLUMN_NAME));
                        --
                        DBMS_LOB.APPEND(L_CLOB_SELECT002,L_SEP_SELECT);
                        DBMS_LOB.APPEND(L_CLOB_SELECT002,L_ALIAS||'.'||TRIM(L_ARR_COLS001(J).COLUMN_NAME));
                    END LOOP;

                 --add 3
                 ---L_CLOB_SELECT002 := L_CLOB_SELECT001;

                 ELSIF L_COUNT_SELECT>=0 AND L_COUNT_SUM=0
                       AND UPPER(TRIM(L_ARR_PAR_MAP001(I).FIELD_TYPE))  LIKE '%JOIN%'  AND   L_COUNT_TYPE <2
                       AND L_COUNT_TYPE_GROUP <2
                       --AND L_PREV_DESTINATION_VIEW <> L_DESTINATION_VIEW
                       AND CNT_FF_JOIN  >=2 AND CNT_FTO_JOIN >=2
                THEN
                --DBMS_OUTPUT.put_line('STRANGE CASE='||L_PREV_DESTINATION_VIEW||'~L_ARR_PAR_MAP001('||I||').MYID='||L_ARR_PAR_MAP001(I).MYID);
                    L_COUNT_SELECT:=L_COUNT_SELECT+1;
                    L_CLOB_SELECT001:=' A.* ';
                    --
                    L_CLOB_SELECT002:=' A.* ';
                    SELECT * BULK COLLECT INTO L_ARR_COLS001 FROM VW_GET_DES_METADATA A WHERE
                        TABLE_NAME=UPPER(TRIM(L_ARR_PAR_MAP001(I).TABLE_TO)) AND
                        NOT EXISTS
                         (
                            SELECT 1 FROM VW_GET_DES_METADATA B WHERE B.TABLE_NAME=UPPER(TRIM(L_ARR_PAR_MAP001(I).TABLE_FROM)) AND A.COLUMN_NAME=B.COLUMN_NAME
                         );
                    L_SEP_SELECT:='  ,  ';

                    FOR J IN 1..L_ARR_COLS001.COUNT
                    LOOP
                        DBMS_LOB.APPEND(L_CLOB_SELECT001,L_SEP_SELECT);
                        DBMS_LOB.APPEND(L_CLOB_SELECT001,L_ALIAS||'.'||TRIM(L_ARR_COLS001(J).COLUMN_NAME));
                        --
                        DBMS_LOB.APPEND(L_CLOB_SELECT002,L_SEP_SELECT);
                        DBMS_LOB.APPEND(L_CLOB_SELECT002,L_ALIAS||'.'||TRIM(L_ARR_COLS001(J).COLUMN_NAME));
                    END LOOP;

                ----TUNGHT ADD TO SELECT ALL WHEN JOIN END

                END IF;

 
         --HTT fix auto fill alias field from, field to include () START
              IF TRIM(L_ARR_PAR_MAP001(I).FIELD_TYPE) LIKE '%JOIN%'
                  AND TRIM(L_ARR_PAR_MAP001(I).FIELD_FROM) IS NOT NULL
                  AND TRIM(L_ARR_PAR_MAP001(I).FIELD_TO) IS NOT NULL
                  AND TRIM(L_ARR_PAR_MAP001(I).TABLE_FROM) IS NOT NULL
                  AND TRIM(L_ARR_PAR_MAP001(I).TABLE_TO) IS NOT NULL
              THEN
                  
                  -- (Nếu user không nhập FIELD_SEQ, tạm dùng Index I của mảng)
                  DECLARE
                      L_CURRENT_SEQ NUMBER;
                  BEGIN
                      L_CURRENT_SEQ := L_ARR_PAR_MAP001(I).FIELD_SEQ;

                      L_COUNT_JOIN := L_COUNT_JOIN + 1;
                      L_PREV_TYPE_JOIN := L_TYPE_JOIN;
                      L_COUNT_JOIN_LEG := L_COUNT_JOIN_LEG + 1;
                      
                      DBMS_LOB.APPEND(L_CLOB_JOIN001, L_SEP_JOIN);
                      --update 151225
                      DBMS_LOB.APPEND(L_CLOB_JOIN001_ORG, L_SEP_JOIN);

                      FOR K IN (
                          SELECT
                              SUM(CASE WHEN (A.TABLE_NAME = UPPER(TRIM(L_ARR_PAR_MAP001(I).TABLE_FROM)) 
                                  AND (A.COLUMN_NAME = UPPER(TRIM(L_ARR_PAR_MAP001(I).FIELD_FROM)) 
                                       OR A.COLUMN_NAME = REGEXP_SUBSTR(UPPER(TRIM(L_ARR_PAR_MAP001(I).FIELD_FROM)), '\(([^,)]+)', 1, 1, NULL, 1))) 
                                  THEN 1 ELSE 0 END) FLAG_FROM,
                              SUM(CASE WHEN (A.TABLE_NAME = UPPER(TRIM(L_ARR_PAR_MAP001(I).TABLE_TO)) 
                                  AND (A.COLUMN_NAME = UPPER(TRIM(L_ARR_PAR_MAP001(I).FIELD_TO)) 
                                       OR A.COLUMN_NAME = REGEXP_SUBSTR(UPPER(TRIM(L_ARR_PAR_MAP001(I).FIELD_TO)), '\(([^,)]+)', 1, 1, NULL, 1))) 
                                  THEN 1 ELSE 0 END) FLAG_TO
                          FROM VW_GET_DES_METADATA A 
                          WHERE (A.TABLE_NAME = UPPER(TRIM(L_ARR_PAR_MAP001(I).TABLE_FROM)))
                             OR (A.TABLE_NAME = UPPER(TRIM(L_ARR_PAR_MAP001(I).TABLE_TO)))
                      )
                      LOOP
                          --------------------------------------------------------------------
                          -- 1. LẤY ALIAS CHO VẾ FROM (Truyền TABLE_FROM vào tham số 3)
                          --------------------------------------------------------------------
                          IF UPPER(TRIM(L_ARR_PAR_MAP001(I).TABLE_FROM)) = UPPER(TRIM(L_ARR_PAR_MAP001(I).TABLE_TO)) THEN
                              -- SELF-JOIN: Vế FROM bắt buộc phải là Instance đã xuất hiện trước đó (field_seq < L_CURRENT_SEQ hoặc Root Table A)
                              BEGIN
                                  SELECT a.alias INTO L_ALIAS_JOIN_FROM
                                  FROM LOG_ALIAS_MAP a
                                  WHERE a.purpose_code = L_ARR_PAR_MAP001(I).PURPOSE_CODE
                                    AND a.destination_view = L_ARR_PAR_MAP001(I).DESTINATION_VIEW
                                    AND a.table_to = UPPER(TRIM(L_ARR_PAR_MAP001(I).TABLE_FROM))
                                    AND a.field_seq < L_CURRENT_SEQ
                                  ORDER BY a.field_seq DESC
                                  FETCH FIRST 1 ROW ONLY;
                              EXCEPTION WHEN NO_DATA_FOUND THEN
                                  BEGIN
                                      SELECT a.alias INTO L_ALIAS_JOIN_FROM
                                      FROM LOG_ALIAS_MAP a
                                      WHERE a.purpose_code = L_ARR_PAR_MAP001(I).PURPOSE_CODE
                                        AND a.destination_view = L_ARR_PAR_MAP001(I).DESTINATION_VIEW
                                        AND a.table_to = UPPER(TRIM(L_ARR_PAR_MAP001(I).TABLE_FROM))
                                        AND a.table_from IS NULL;
                                  EXCEPTION WHEN NO_DATA_FOUND THEN
                                      L_ALIAS_JOIN_FROM := 'A';
                                  END;
                              END;
                          ELSE
                              -- NORMAL JOIN: Giữ nguyên 100% logic hiện tại của hệ thống
                              L_ALIAS_JOIN_FROM := FN_GET_ALIAS_NEW_V2(
                                  L_ARR_PAR_MAP001(I).DESTINATION_VIEW, 
                                  NULL, 
                                  L_ARR_PAR_MAP001(I).TABLE_FROM, 
                                  L_ARR_PAR_MAP001(I).PURPOSE_CODE, 
                                  L_CURRENT_SEQ
                              );
                          END IF;

                          --------------------------------------------------------------------
                          -- 2. LẤY ALIAS CHO VẾ TO (Truyền TABLE_TO vào tham số 3)
                          --------------------------------------------------------------------
                          L_ALIAS_JOIN_TO := FN_GET_ALIAS_NEW_V2(
                              L_ARR_PAR_MAP001(I).DESTINATION_VIEW, 
                              NULL, 
                              L_ARR_PAR_MAP001(I).TABLE_TO, 
                              L_ARR_PAR_MAP001(I).PURPOSE_CODE, 
                              L_CURRENT_SEQ
                          );

                          --------------------------------------------------------------------
                          -- 3. APPEND VÀO CLOB CHÍNH (Ép NVL để triệt tiêu lỗi dấu chấm trống)
                          --------------------------------------------------------------------
                          -- Cập nhật bản ORG
                          DBMS_LOB.APPEND(L_CLOB_JOIN001_ORG, 
                              FN_ADD_ALIAS(K.FLAG_FROM, NVL(L_ALIAS_JOIN_FROM, 'A'), FN_STANDARD_SELECT001_ORG(null, TO_CLOB(L_ARR_PAR_MAP001(I).FIELD_FROM)), L_ARR_PAR_MAP001(I).TABLE_TO)
                              || '=' || 
                              FN_ADD_ALIAS(K.FLAG_TO, L_ALIAS_JOIN_TO, FN_STANDARD_SELECT001_ORG(null, TO_CLOB(L_ARR_PAR_MAP001(I).FIELD_TO)), L_ARR_PAR_MAP001(I).TABLE_FROM)
                          );

                          -- Cập nhật bản CHÍNH
                          DBMS_LOB.APPEND(L_CLOB_JOIN001, 
                              FN_ADD_ALIAS(K.FLAG_FROM, NVL(L_ALIAS_JOIN_FROM, 'A'), FN_STANDARD_SELECT001(null, TO_CLOB(L_ARR_PAR_MAP001(I).FIELD_FROM)), L_ARR_PAR_MAP001(I).TABLE_TO)
                              || '=' || 
                              FN_ADD_ALIAS(K.FLAG_TO, L_ALIAS_JOIN_TO, FN_STANDARD_SELECT001(null, TO_CLOB(L_ARR_PAR_MAP001(I).FIELD_TO)), L_ARR_PAR_MAP001(I).TABLE_FROM)
                          );

                          EXIT;
                      END LOOP;

                      L_SEP_JOIN := ' 
                                                              AND ';
                  END;  
              END IF;
              --HTT fix auto fill alias field from, field to include () END 
     

       


      IF      UPPER(TRIM(L_ARR_PAR_MAP001(I).FIELD_TYPE))='WHERE'
                        AND TRIM(L_ARR_PAR_MAP001(I).TABLE_FROM) IS NOT NULL
                        AND TRIM(TO_CLOB(L_ARR_PAR_MAP001(I).FIELD_FORMULA))   IS NOT NULL
                THEN
                    DBMS_LOB.APPEND(L_CLOB_WHERE001,L_SEP_WHERE);

                    --LENH GOC 8 (v2: previous WHERE rows of the template kept their @@VAR@@; copying WHERE001 froze them)
                    DBMS_LOB.APPEND(L_CLOB_WHERE002,L_SEP_WHERE);
                    DBMS_LOB.APPEND(L_CLOB_WHERE002,' '||TRIM(FN_STANDARD_SELECT001_ORG(L_ALIAS,TO_CLOB(L_ARR_PAR_MAP001(I).FIELD_FORMULA)) ) ||' ');
                    --



                    DBMS_LOB.APPEND(L_CLOB_WHERE001,' '||TRIM(FN_STANDARD_SELECT001(L_ALIAS,TO_CLOB(L_ARR_PAR_MAP001(I).FIELD_FORMULA)) ) ||' ');
                    L_SEP_WHERE:='
                                            AND ';


       END IF;

      L_PREV_DESTINATION_VIEW := L_DESTINATION_VIEW;
      L_PREV_TABLE_TO         := L_TABLE_TO;
      L_PREV_TABLE_FROM       := L_TABLE_FROM;
      L_PREV_ALIAS            := L_ALIAS;
      L_PREV_FIELD_SEQ        := L_FIELD_SEQ;
    END LOOP;

    -- DBMS_OUTPUT.PUT_LINE('L_DESTINATION_VIEW=== ' || L_DESTINATION_VIEW);

    IF  L_ARR_PAR_MAP001.COUNT>0 THEN

                L_VIEWSEQ:=SUBSTR(TO_CHAR(10000+L_VIEW_LEVEL),2,4);
                L_FIELDSEQ:=SUBSTR(TO_CHAR(10000+L_ARR_PAR_MAP001.COUNT),2,4);
                L_RULE_NAME:='AUTOGEN~ENGINECALC~'||L_PURPOSE_CODE||'~'||L_VIEWSEQ||'~'||L_FIELDSEQ||'~'||L_PREV_DESTINATION_VIEW;
                ---ADD BIEN RULE NAME
                L_RULE_NAME_ORG:='AUTOGEN~ENGINECALC~'||L_PURPOSE_CODE||'~'||L_VIEWSEQ||'~'||L_FIELDSEQ||'~'||L_PREV_DESTINATION_VIEW;

                IF
                (
                    L_COUNT_JOIN_LEG>=1
                ) THEN
                DBMS_OUTPUT.put_line ('WRITE FINAL JOIN');

                    L_TEMP_JOIN:= CHR(10)||'                            '||L_PREV_TYPE_JOIN||' '||UPPER(TRIM(L_PREV_TABLE_TO))||' '||L_PREV_ALIAS||CHR(10)||
                        '               ON '||'
                                              ';
                    DBMS_LOB.APPEND(L_CLOB_JOIN002,L_TEMP_JOIN);

                    --ADD JOIN GOC
                    DBMS_LOB.APPEND(L_CLOB_JOIN003,L_TEMP_JOIN);

                    DBMS_LOB.APPEND(L_CLOB_JOIN003,L_CLOB_JOIN001_ORG);

                    DBMS_LOB.APPEND(L_CLOB_JOIN002,FN_PARAM_JOIN(L_CLOB_JOIN001));



                    L_CLOB_JOIN001:=' ';
                    L_PREV_TABLE_TO:=L_TABLE_TO;
                    L_COUNT_JOIN_VIEW:=L_COUNT_JOIN_VIEW+1;
                    L_COUNT_JOIN_LEG:=0;
                    L_SEP_JOIN:= ' ';
                END IF;

                    --DBMS_LOB.APPEND(L_CLOB_SELECT001,' FROM '||UPPER(TRIM(L_PREV_TABLE_FROM))||' A ');
                     IF l_root_table is null then
                      DBMS_LOB.APPEND(L_CLOB_SELECT001,' FROM '||UPPER(TRIM(L_PREV_TABLE_FROM))||' A ');
                    ELSE
                      --DBMS_LOB.APPEND(L_CLOB_SELECT001,' FROM '||UPPER(TRIM(l_root_table))||' A ');
                      DBMS_LOB.APPEND(L_CLOB_SELECT001,' FROM '||UPPER(TRIM(FN_GET_ROOTTBL(L_PURPOSE_CODE,L_PREV_DESTINATION_VIEW)))||' A ');
                    END IF;



                    --add 5
                   -- DBMS_LOB.APPEND(L_CLOB_SELECT002,' FROM '||UPPER(TRIM(L_PREV_TABLE_FROM))||' A ');
                   IF l_root_table is null then
                     DBMS_LOB.APPEND(L_CLOB_SELECT002,' FROM '||UPPER(TRIM(L_PREV_TABLE_FROM))||' A ');
                   ELSE
                    DBMS_LOB.APPEND(L_CLOB_SELECT002,' FROM '||UPPER(TRIM(FN_GET_ROOTTBL(L_PURPOSE_CODE,L_PREV_DESTINATION_VIEW)))||' A ');
                   END IF;


                    IF L_COUNT_JOIN_VIEW >0  THEN
                        DBMS_LOB.APPEND(L_CLOB_SELECT001,L_CLOB_JOIN002);
                        --add 6
                        DBMS_LOB.APPEND(L_CLOB_SELECT002,L_CLOB_JOIN003);
                    END IF;

                    IF L_COUNT_SELECT>0 AND L_COUNT_SUM>0 THEN
                        DBMS_LOB.APPEND(L_CLOB_SUM001,' , ');
                        --
                        DBMS_LOB.APPEND(L_CLOB_SUM002,' , ');
                    END IF;
                    DBMS_LOB.APPEND(L_CLOB_SUM001,L_CLOB_SELECT001);
                    L_CLOB_SELECT001:=    L_CLOB_SUM001;
                    --add 6
                    DBMS_LOB.APPEND(L_CLOB_SUM002,L_CLOB_SELECT002);
                    L_CLOB_SELECT002:=    L_CLOB_SUM002;

                    --DBMS_OUTPUT.put_line('END LINE~L_COUNT_SELECT='||L_COUNT_SELECT||'~L_COUNT_SUM='||L_COUNT_SUM||'~L_COUNT_GROUP='||L_COUNT_GROUP||'~L_CLOB_SELECT001='||dbms_lob.substr(L_CLOB_SELECT001,3999,1)||'~L_CLOB_GROUP001='||dbms_lob.substr(L_CLOB_GROUP001,3999,1));
                    IF L_CLOB_WHERE001<>' ' THEN
                        DBMS_LOB.APPEND(L_CLOB_SELECT001,L_CLOB_WHERE001);
                        --add 7
                        DBMS_LOB.APPEND(L_CLOB_SELECT002,L_CLOB_WHERE002);

                    END IF;

                    IF L_COUNT_GROUP>0 THEN
                        DBMS_LOB.APPEND(L_CLOB_SELECT001,L_CLOB_GROUP001);
                        --add 8
                        DBMS_LOB.APPEND(L_CLOB_SELECT002,L_CLOB_GROUP002);
                    END IF;


                    ---ADD CLOB LEVEL TO CLOB SELECT
                     IF L_COUNT_LEVEL>0 THEN
                        DBMS_LOB.APPEND(L_CLOB_SELECT001,L_CLOB_LEVEL001);
                        --
                        DBMS_LOB.APPEND(L_CLOB_SELECT002,L_CLOB_LEVEL002);
                    END IF;



                    ----TUNGHT ADD APPEND ORDER BY WHEN DONT HAVE GROUP BY START
                    IF L_COUNT_ORDER>0   THEN
                        DBMS_LOB.APPEND(L_CLOB_SELECT001,L_CLOB_ORDER001);

                        --add 9
                        DBMS_LOB.APPEND(L_CLOB_SELECT002,L_CLOB_ORDER002);

                    END IF;
                    ----TUNGHT ADD APPEND ORDER BY WHEN DONT HAVE GROUP BY END

                    PR_UPDATE_AUTOVIEW_REG001('MATRIX',L_PURPOSE_CODE,L_VIEW_LEVEL,L_PREV_DESTINATION_VIEW,L_RULE_NAME,'O');

                    -- 10/10/2025: HaiTT bo alias cua cac bang DUAL
                    L_CLOB_SELECT002 := REGEXP_REPLACE( L_CLOB_SELECT002, '([Ff][Rr][Oo][Mm]|[Jj][Oo][Ii][Nn])[[:space:]]+[Dd][Uu][Aa][Ll][[:space:]]+[A-Za-z0-9_]+', '\1 DUAL');
                    L_CLOB_SELECT001 := REGEXP_REPLACE( L_CLOB_SELECT001, '([Ff][Rr][Oo][Mm]|[Jj][Oo][Ii][Nn])[[:space:]]+[Dd][Uu][Aa][Ll][[:space:]]+[A-Za-z0-9_]+', '\1 DUAL');
                    
                    --add 10

                    PR_UPDATE_ALLTBCLOB002(L_PURPOSE_CODE,L_PREV_DESTINATION_VIEW,L_RULE_NAME_ORG,L_CLOB_SELECT002);

                    --
                    PR_UPDATE_ALLTBCLOB001(L_RULE_NAME,L_CLOB_SELECT001);


                    /*
                    L_FINALSQL:='CREATE OR REPLACE VIEW  '||L_PREV_DESTINATION_VIEW||' AS ';
                    DBMS_LOB.APPEND(L_FINALSQL,L_CLOB_SELECT001);
                    BEGIN
                        EXECUTE IMMEDIATE L_FINALSQL;
                    EXCEPTION
                    WHEN OTHERS THEN
                        NULL;
                    END;
                    */
                    /*L_COUNT_JOIN_VIEW:=0;
                    L_COUNT_JOIN:=0;
                    L_COUNT_SELECT:=0;
                    L_COUNT_JOIN_LEG:=0;
                    L_COUNT_SUM:=0;
                    L_SEP_JOIN:= ' ';
                    L_SEP_SELECT:= ' ';
                    L_SEP_SUM:= ' ';
                    L_SEP_WHERE:=' WHERE ';
                    L_COUNT_JOIN_LEG:=0;
                    L_CLOB_JOIN001:=' ';
                    L_CLOB_JOIN002:=' ';
                    L_CLOB_SELECT001:=' ';
                    L_CLOB_GROUP001:=' ';
                    L_CLOB_SUM001:=' SELECT ';
                    L_CLOB_WHERE001:=' ';
                    L_VIEW_LEVEL:=L_VIEW_LEVEL+1;
                    L_PREV_TABLE_TO:=' ';

                    ---add bien de lay cau lenh goc start
                    L_CLOB_SELECT002:=  ' ';
                    L_CLOB_GROUP002:=   ' ';
                    L_CLOB_ORDER002:=   ' ';
                    L_CLOB_SUM002:=    ' SELECT ';
                    L_CLOB_WHERE002:=  ' ';
                    ---add bien de lay cau lenh goc end*/

       END IF;
  END IF;

  COMMIT;
  L_ERROR := 14;
  PR_ENGINE_LOCK_RELEASE('CALCMAP_GEN');
  --PR_LOG_PROCESS001('C','COMPILE~'||L_PURPOSE_CODE);
EXCEPTION
  WHEN OTHERS THEN
    L_ERROR_CODE := L_ERROR_CODE || ':COMPILE~' || L_ERROR || '~' ||
                    L_PURPOSE_CODE ||'FIELD FROM ' ||L_FIELDLIST002|| ' ' || L_FIELDLIST002||
                     '~ERROR=' || SQLERRM || ' @ ' || DBMS_UTILITY.FORMAT_ERROR_BACKTRACE;
    L_ERROR_CODE := SUBSTR(L_ERROR_CODE, 1, 3500);

    DBMS_OUTPUT.put_line('ERROR=' || L_ERROR_CODE);
    PR_LOG_PROCESS001('E', L_ERROR_CODE);
    PR_ENGINE_LOCK_RELEASE('CALCMAP_GEN');
END;
/
