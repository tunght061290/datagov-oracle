-- Rollback of 01_governance_ddl.sql. Saves go straight to the tables again as soon as DG_APPROVAL_GATE is gone
-- (Java treats a missing gate table as "no gate"). Pending change requests in DICT_CHANGE_REQUEST are dropped
-- together with the added columns: export them first if they matter.
BEGIN EXECUTE IMMEDIATE 'DROP TABLE DG_APPROVAL_GATE PURGE'; EXCEPTION WHEN OTHERS THEN NULL; END;
/
BEGIN EXECUTE IMMEDIATE 'DROP TABLE DGT_GOV_TEST PURGE'; EXCEPTION WHEN OTHERS THEN NULL; END;
/
BEGIN EXECUTE IMMEDIATE 'DROP INDEX IX_DICT_CR_STATUS'; EXCEPTION WHEN OTHERS THEN NULL; END;
/
DECLARE
  PROCEDURE drop_col(p_col VARCHAR2) IS
  BEGIN EXECUTE IMMEDIATE 'ALTER TABLE DICT_CHANGE_REQUEST DROP COLUMN ' || p_col; EXCEPTION WHEN OTHERS THEN NULL; END;
BEGIN
  drop_col('TARGET_TABLE'); drop_col('CR_ACTION'); drop_col('MENU_CODE'); drop_col('ROW_COUNT');
  drop_col('PAYLOAD_JSON'); drop_col('DIFF_JSON'); drop_col('REVIEW_COMMENT'); drop_col('APPLIED_AT'); drop_col('APPLY_RESULT');
END;
/
