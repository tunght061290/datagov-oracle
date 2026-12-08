-- DataGov hardening (2026-11-20). Idempotent. Rollback: 97_rollback_hardening.sql (step 1 cannot be undone, on purpose).
--  1. personal data: drop the unmasked samples of the PII scanner and make sure no writer can store them again
--  2. DICT_SYSTEM001 may not hold credentials (CHECK instead of DROP COLUMN: the grid addresses columns by position)
--  3. DG_SETTING: governance switches read by Java (default approval for menu tables, table-rights audit mode, ...)
--  4. DG_AUTHZ_LOG: table-level rights audit (who touched which table outside the role's menus), one row per day/user/table/action
--  5. permission tables need an ADMIN's approval; FREQ_RUN_FINAL_VIEW too (its side steps grant dataset permissions)
--  6. change requests can carry "pre steps" (special missions that must run right before the save, e.g. DeleteFreqDataset)
--  7. 10 empty tables without any menu, view, PL/SQL or code reference become READ ONLY (frozen, reversible)

-- 1 ---------------------------------------------------------------------------------------------------------------
UPDATE DS_PII_SCAN_RESULTS SET SAMPLE_VALUE_UNMASKED = NULL WHERE SAMPLE_VALUE_UNMASKED IS NOT NULL;
UPDATE DS_PII_SCAN_RESULT SET SAMPLE_VALUE_UNMASKED = NULL WHERE SAMPLE_VALUE_UNMASKED IS NOT NULL;
COMMIT;
/
BEGIN
  EXECUTE IMMEDIATE q'[
CREATE OR REPLACE TRIGGER TRG_PII_RESULTS_NO_RAW
BEFORE INSERT OR UPDATE ON DS_PII_SCAN_RESULTS FOR EACH ROW
BEGIN
  -- Luật BVDLCN 91/2025: the catalog keeps masked samples only (SAMPLE_VALUE)
  :NEW.SAMPLE_VALUE_UNMASKED := NULL;
END;]';
  EXECUTE IMMEDIATE q'[
CREATE OR REPLACE TRIGGER TRG_PII_RESULT_NO_RAW
BEFORE INSERT OR UPDATE ON DS_PII_SCAN_RESULT FOR EACH ROW
BEGIN
  :NEW.SAMPLE_VALUE_UNMASKED := NULL;
END;]';
END;
/

-- 2 ---------------------------------------------------------------------------------------------------------------
DECLARE n NUMBER;
BEGIN
  SELECT COUNT(*) INTO n FROM user_constraints WHERE table_name = 'DICT_SYSTEM001' AND constraint_name = 'CK_DICT_SYSTEM001_NO_CRED';
  IF n = 0 THEN
    EXECUTE IMMEDIATE q'[ALTER TABLE DICT_SYSTEM001 ADD CONSTRAINT CK_DICT_SYSTEM001_NO_CRED CHECK (USERNAME IS NULL AND PASS IS NULL)]';
  END IF;
END;
/

-- 3 ---------------------------------------------------------------------------------------------------------------
DECLARE n NUMBER;
BEGIN
  SELECT COUNT(*) INTO n FROM user_tables WHERE table_name = 'DG_SETTING';
  IF n = 0 THEN
    EXECUTE IMMEDIATE q'[
      CREATE TABLE DG_SETTING (
        SETTING_KEY   VARCHAR2(60)   NOT NULL,
        SETTING_VALUE VARCHAR2(400),
        NOTE          VARCHAR2(1000),
        UPDATED_USER  VARCHAR2(100),
        UPDATED_TIME  TIMESTAMP DEFAULT SYSTIMESTAMP,
        CONSTRAINT PK_DG_SETTING PRIMARY KEY (SETTING_KEY)
      )]';
    EXECUTE IMMEDIATE q'[COMMENT ON TABLE DG_SETTING IS 'DataGov governance switches (read by Java GovernanceService, cached 15 s)']';
  END IF;
END;
/
MERGE INTO DG_SETTING s USING (
  SELECT 'DEFAULT_GATE' k, 'N' v, 'Y = mọi bảng có menu dạng TABLE cần phê duyệt khi lưu (trừ bảng có dòng ENABLED=N trong DG_APPROVAL_GATE)' n FROM dual
  UNION ALL SELECT 'DEFAULT_CHECKERS', 'ADMIN,VNPT_ADMIN,VNPT_STEWARD', 'Vai trò duyệt mặc định' FROM dual
  UNION ALL SELECT 'AUTHZ_MODE', 'LOG', 'LOG = chỉ ghi nhật ký truy cập bảng ngoài quyền; ENFORCE = chặn thao tác ghi' FROM dual
  UNION ALL SELECT 'EMERGENCY_MAX_MINUTES', '60', 'Thời gian tối đa của chế độ khẩn cấp (ADMIN lưu trực tiếp, có ghi nhật ký)' FROM dual
) x ON (s.SETTING_KEY = x.k)
WHEN NOT MATCHED THEN INSERT (SETTING_KEY, SETTING_VALUE, NOTE, UPDATED_USER) VALUES (x.k, x.v, x.n, 'DG_HARDEN_20261120');
COMMIT;
/

-- 4 ---------------------------------------------------------------------------------------------------------------
DECLARE n NUMBER;
BEGIN
  SELECT COUNT(*) INTO n FROM user_tables WHERE table_name = 'DG_AUTHZ_LOG';
  IF n = 0 THEN
    EXECUTE IMMEDIATE q'[
      CREATE TABLE DG_AUTHZ_LOG (
        LOG_DATE    DATE          NOT NULL,
        USER_CODE   VARCHAR2(100) NOT NULL,
        ROLE_CODE   VARCHAR2(60),
        TABLE_NAME  VARCHAR2(128) NOT NULL,
        ACTION      VARCHAR2(20)  NOT NULL,
        HITS        NUMBER        DEFAULT 0 NOT NULL,
        BLOCKED     NUMBER        DEFAULT 0 NOT NULL,
        FIRST_SEEN  TIMESTAMP,
        LAST_SEEN   TIMESTAMP,
        CONSTRAINT PK_DG_AUTHZ_LOG PRIMARY KEY (LOG_DATE, USER_CODE, TABLE_NAME, ACTION)
      )]';
    EXECUTE IMMEDIATE q'[COMMENT ON TABLE DG_AUTHZ_LOG IS 'DataGov: requests on tables that are not in the role menus (VWSEC_ONLYROLE_MENUTABLES); aggregated per day']';
  END IF;
END;
/

-- 5 ---------------------------------------------------------------------------------------------------------------
MERGE INTO DG_APPROVAL_GATE g USING (
  SELECT column_value t FROM TABLE(sys.odcivarchar2list(
    'SECTB_USER_DEF', 'SECTB_ROLE_DEF', 'SECTB_ROLE_PRIVILEGES', 'SECTB_GROUP_PRIVILEGES', 'SECTB_USER_GROUP_PRIVILEGES',
    'SEC_ROLEDEF', 'SEC_ROLETABLE', 'SEC_ROLEFIELD', 'SEC_USER_ROLES', 'SEC_PERM_TABLES', 'SEC_PERM_COLUMNS',
    'PARTB_MENU_DEF', 'PARTB_MENUTAB_TABLES001', 'PARTB_MENUFUNCTION_RULEPROC', 'PARTB_MENUROLE_AUTHSTATUS001',
    'FREQ_RUN_FINAL_VIEW'))
) s ON (g.TABLE_CODE = s.t)
WHEN NOT MATCHED THEN INSERT (TABLE_CODE, ENABLED, CHECKER_ROLES, ALLOW_SELF, NOTE, UPDATED_USER)
  -- inserted switched off; 04_enable_policy.sql turns them on together with the Java build that has the ADMIN emergency mode
  VALUES (s.t, 'N', 'ADMIN', 'N', 'Bảng phân quyền: chỉ ADMIN khác người đề xuất được duyệt', 'DG_HARDEN_20261120');
COMMIT;
/

-- 6 ---------------------------------------------------------------------------------------------------------------
DECLARE n NUMBER;
BEGIN
  SELECT COUNT(*) INTO n FROM user_tab_columns WHERE table_name = 'DICT_CHANGE_REQUEST' AND column_name = 'PRE_PAYLOAD_JSON';
  IF n = 0 THEN
    EXECUTE IMMEDIATE 'ALTER TABLE DICT_CHANGE_REQUEST ADD (PRE_PAYLOAD_JSON CLOB)';
  END IF;
END;
/

-- 7 ---------------------------------------------------------------------------------------------------------------
DECLARE
  PROCEDURE freeze(p VARCHAR2) IS
    n NUMBER;
    r VARCHAR2(3);
  BEGIN
    SELECT COUNT(*) INTO n FROM user_tables WHERE table_name = p;
    IF n = 0 THEN RETURN; END IF;
    EXECUTE IMMEDIATE 'SELECT COUNT(*) FROM ' || p INTO n;
    SELECT read_only INTO r FROM user_tables WHERE table_name = p;
    IF n = 0 AND r = 'NO' THEN
      EXECUTE IMMEDIATE 'ALTER TABLE ' || p || ' READ ONLY';
    END IF;
  END;
BEGIN
  freeze('DICT_FIELDS0011'); freeze('DICT_GLOSSARY_FIELDS001'); freeze('DICTIONARY_TABLEMAP001'); freeze('DICTIONARY_FIELDMAP001');
  freeze('DICT_SYSTEM'); freeze('DICT_SYSTEM002'); freeze('DICT_TAXONOMY_DOMAIN001'); freeze('DICT_COLUMNS001_001');
  freeze('DICT_COLUMNS001_MENU'); freeze('DQ_BUSINESS_RULE_NEW');
END;
/
