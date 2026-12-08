-- DataGov governance phase 1 (2026-11-20): maker/checker for every save on a "gated" table.
-- Java MultiRun stores the original save message as a change request instead of executing it; an authorised
-- checker approves -> the same message is replayed through the normal pipeline (all post-save hooks run).
-- Idempotent: safe to run twice. Rollback: 99_rollback.sql.

-- 1) which tables need approval (one row per table code as sent by the UI in UserHeader.TableName)
DECLARE n NUMBER;
BEGIN
  SELECT COUNT(*) INTO n FROM user_tables WHERE table_name = 'DG_APPROVAL_GATE';
  IF n = 0 THEN
    EXECUTE IMMEDIATE q'[
      CREATE TABLE DG_APPROVAL_GATE (
        TABLE_CODE     VARCHAR2(128) NOT NULL,
        ENABLED        CHAR(1)       DEFAULT 'Y' NOT NULL,
        CHECKER_ROLES  VARCHAR2(400) DEFAULT 'ADMIN,VNPT_STEWARD' NOT NULL,
        ALLOW_SELF     CHAR(1)       DEFAULT 'N' NOT NULL,
        NOTE           VARCHAR2(1000),
        UPDATED_USER   VARCHAR2(100),
        UPDATED_TIME   TIMESTAMP     DEFAULT SYSTIMESTAMP,
        CONSTRAINT PK_DG_APPROVAL_GATE PRIMARY KEY (TABLE_CODE),
        CONSTRAINT CK_DG_GATE_ENABLED CHECK (ENABLED IN ('Y','N')),
        CONSTRAINT CK_DG_GATE_SELF CHECK (ALLOW_SELF IN ('Y','N'))
      )]';
    EXECUTE IMMEDIATE q'[COMMENT ON TABLE DG_APPROVAL_GATE IS 'DataGov maker/checker: saves on these tables become change requests (DICT_CHANGE_REQUEST) until approved']';
  END IF;
END;
/

-- 2) change requests: reuse the (empty, unused) DICT_CHANGE_REQUEST, add what replaying a save needs
DECLARE
  PROCEDURE add_col(p_col VARCHAR2, p_def VARCHAR2) IS
    n NUMBER;
  BEGIN
    SELECT COUNT(*) INTO n FROM user_tab_columns WHERE table_name = 'DICT_CHANGE_REQUEST' AND column_name = p_col;
    IF n = 0 THEN
      EXECUTE IMMEDIATE 'ALTER TABLE DICT_CHANGE_REQUEST ADD (' || p_col || ' ' || p_def || ')';
    END IF;
  END;
BEGIN
  add_col('TARGET_TABLE',   'VARCHAR2(128)');
  add_col('CR_ACTION',      'VARCHAR2(20)');
  add_col('MENU_CODE',      'VARCHAR2(200)');
  add_col('ROW_COUNT',      'NUMBER');
  add_col('PAYLOAD_JSON',   'CLOB');
  add_col('DIFF_JSON',      'CLOB');
  add_col('REVIEW_COMMENT', 'VARCHAR2(2000)');
  add_col('APPLIED_AT',     'TIMESTAMP');
  add_col('APPLY_RESULT',   'CLOB');
END;
/

DECLARE n NUMBER;
BEGIN
  SELECT COUNT(*) INTO n FROM user_indexes WHERE index_name = 'IX_DICT_CR_STATUS';
  IF n = 0 THEN
    EXECUTE IMMEDIATE 'CREATE INDEX IX_DICT_CR_STATUS ON DICT_CHANGE_REQUEST (CR_STATUS, TARGET_TABLE)';
  END IF;
END;
/

-- 3) test fixtures (accounts DGT_*, scratch table DGT_GOV_TEST and its gate) are NOT part of the schema:
--    ops\e2e\test_fixtures.py create | drop
