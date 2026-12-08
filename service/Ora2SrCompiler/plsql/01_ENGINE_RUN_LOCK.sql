-- =====================================================================================================
-- 01_ENGINE_RUN_LOCK.sql — serialize view generation (audit 2026-11-18, finding P2-1)
--
-- Why: the generator works through shared work tables that every run empties first
--   PR_ENGINE_CALCMAP_VIEW001_NEW : TMTREE_RECON_TABLEFIELD_MAP001_NEW, TM_PARATB_ENGINE_CALCMAP001,
--                                   TM_RECON_TABLEFIELD_MAP001_NEW (VWPARA_ENGINE_CALCMAP002_TEST reads
--                                   TM_PARATB_ENGINE_CALCMAP001 without a PURPOSE_CODE filter)
--   PR_CONVERT_ORA_SS_002         : TBL_FINAL_SQL_TREE
-- Two sessions generating at the same time (UI + batch, two users) silently build SQL from each other's rows.
--
-- DBMS_LOCK is granted to this schema only through EXECUTE_CATALOG_ROLE, which definer-rights PL/SQL cannot use,
-- so the lock is a lease row updated in autonomous transactions. A crashed session's lease expires after
-- p_lease_min minutes. DBMS_SESSION.SLEEP is available to PUBLIC on 19c.
-- =====================================================================================================

CREATE TABLE ENGINE_RUN_LOCK (
  LOCK_NAME   VARCHAR2(100) PRIMARY KEY,
  OWNER_SID   NUMBER,
  OWNER_INFO  VARCHAR2(400),
  LOCKED_AT   TIMESTAMP
);

INSERT INTO ENGINE_RUN_LOCK (LOCK_NAME) VALUES ('CALCMAP_GEN');
INSERT INTO ENGINE_RUN_LOCK (LOCK_NAME) VALUES ('VIEW_CREATE');
INSERT INTO ENGINE_RUN_LOCK (LOCK_NAME) VALUES ('CONVERT_SS');
COMMIT;

CREATE OR REPLACE PROCEDURE PR_ENGINE_LOCK_ACQUIRE(p_name      IN VARCHAR2,
                                                   p_wait_sec  IN NUMBER DEFAULT 900,
                                                   p_lease_min IN NUMBER DEFAULT 120) IS
  PRAGMA AUTONOMOUS_TRANSACTION;
  l_sid      NUMBER := TO_NUMBER(SYS_CONTEXT('USERENV', 'SID'));
  l_deadline TIMESTAMP := SYSTIMESTAMP + NUMTODSINTERVAL(p_wait_sec, 'SECOND');
  l_rows     NUMBER;
BEGIN
  LOOP
    UPDATE ENGINE_RUN_LOCK
       SET OWNER_SID  = l_sid,
           OWNER_INFO = SUBSTR(SYS_CONTEXT('USERENV', 'MODULE') || ' / ' || SYS_CONTEXT('USERENV', 'OS_USER') ||
                               ' / ' || SYS_CONTEXT('USERENV', 'HOST'), 1, 400),
           LOCKED_AT  = SYSTIMESTAMP
     WHERE LOCK_NAME = p_name
       AND (OWNER_SID IS NULL
            OR OWNER_SID = l_sid
            OR LOCKED_AT < SYSTIMESTAMP - NUMTODSINTERVAL(p_lease_min, 'MINUTE'));
    l_rows := SQL%ROWCOUNT;
    COMMIT;
    EXIT WHEN l_rows = 1;
    IF SYSTIMESTAMP > l_deadline THEN
      RAISE_APPLICATION_ERROR(-20901, 'ENGINE_RUN_LOCK ' || p_name || ' is held by another session; retry later');
    END IF;
    DBMS_SESSION.SLEEP(2);
  END LOOP;
END PR_ENGINE_LOCK_ACQUIRE;
/

CREATE OR REPLACE PROCEDURE PR_ENGINE_LOCK_RELEASE(p_name IN VARCHAR2) IS
  PRAGMA AUTONOMOUS_TRANSACTION;
BEGIN
  UPDATE ENGINE_RUN_LOCK
     SET OWNER_SID = NULL, OWNER_INFO = NULL, LOCKED_AT = NULL
   WHERE LOCK_NAME = p_name
     AND OWNER_SID = TO_NUMBER(SYS_CONTEXT('USERENV', 'SID'));
  COMMIT;
END PR_ENGINE_LOCK_RELEASE;
/
