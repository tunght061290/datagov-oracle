-- =====================================================================================================
-- 07_PR_CONVERT_ORA_SS_002.sql — v2 (audit 2026-11-18)
--  P2-1  TBL_FINAL_SQL_TREE is cleared for this view only (PR_CONVERT_SS001 reads WHERE TABLE_CODE = view) and the
--        procedure is serialized (ENGINE_RUN_LOCK 'CONVERT_SS'): Java calls it directly, concurrently with the engine.
--  P1-7  Errors are no longer swallowed (ROLLBACK + DBMS_OUTPUT). ExecuteSqlTree001.processConvertViewsToSS now sees
--        the failure (before, it reported success while TBL_CONVERTED_SS001 had no row for the view).
-- Note: on 204 (StarRocks) the regex output SQL_SINGLESTORE is never executed; only SR_ARTIFACT is (see 08).
--       The procedure is still needed because it maintains the TBL_CONVERTED_SS001 metadata row.
-- =====================================================================================================
CREATE OR REPLACE PROCEDURE PR_CONVERT_ORA_SS_002(VIEWCODE IN VARCHAR2) AS
  v_count NUMBER;
BEGIN
  PR_ENGINE_LOCK_ACQUIRE('CONVERT_SS');

  --GEN TREEDYN
  PR_ENGINE_GENTREEDYN001(VIEWCODE);

  DELETE FROM TBL_FINAL_SQL_TREE WHERE TABLE_CODE = VIEWCODE;
  COMMIT;
  INSERT INTO TBL_FINAL_SQL_TREE(MYLEVEL, TABLE_CODE, NAME_TABLE, CREATE_TABLE_SQL, FINAL_SQL_CODE, MYTIME)
  SELECT * FROM (
      WITH A AS (
          SELECT DISTINCT TABLE_CODE, MYLEVEL, NAME_TABLE, CREATE_TABLE_SQL
          FROM VW_CHECK_VIEW_EXISTS_CALC_TREEDYN001
      ),
      B AS (
          SELECT DISTINCT A.MYTIME, A.VIEW_CODE, A.FINAL_SQL_CODE, FINAL_SQL_CODE_ORACLE_ORG
          FROM VWPAR_AUTO_VIEW_REGISTRY001 A
          WHERE A.VIEW_STATUS = 'Y'
      )
      SELECT A.MYLEVEL, UPPER(TRIM(B.VIEW_CODE)) AS TABLE_CODE, NAME_TABLE, CREATE_TABLE_SQL,
             TRIM(B.FINAL_SQL_CODE) AS FINAL_SQL_CODE, B.MYTIME
      FROM B
      INNER JOIN A ON A.TABLE_CODE = B.VIEW_CODE
  )
  WHERE TABLE_CODE = VIEWCODE;
  COMMIT;

  SELECT COUNT(*) INTO v_count FROM TBL_FINAL_SQL_TREE WHERE TABLE_CODE = VIEWCODE;

  IF v_count = 0 THEN
    RAISE_APPLICATION_ERROR(-20911, 'PR_CONVERT_ORA_SS_002: ' || VIEWCODE ||
                            ' not found in VW_CHECK_VIEW_EXISTS_CALC_TREEDYN001 / VWPAR_AUTO_VIEW_REGISTRY001 (VIEW_STATUS=Y)');
  END IF;

  PR_CONVERT_SS001(VIEWCODE);

  PR_ENGINE_LOCK_RELEASE('CONVERT_SS');
EXCEPTION
  WHEN OTHERS THEN
    ROLLBACK;
    PR_ENGINE_LOCK_RELEASE('CONVERT_SS');
    RAISE;
END;
/
