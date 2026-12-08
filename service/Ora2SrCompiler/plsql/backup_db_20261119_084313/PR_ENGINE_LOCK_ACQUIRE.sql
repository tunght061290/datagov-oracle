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
