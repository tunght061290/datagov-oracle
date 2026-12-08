CREATE OR REPLACE PROCEDURE               "PR_UPDATE_ALLTBCLOB002"(pPurpose_code in varchar,
                                                     pView_code    in varchar,
                                                     pCODE         IN varchar2,
                                                     pCLOB         IN CLOB) is
  PRAGMA AUTONOMOUS_TRANSACTION;
  L_VARVALUE VARCHAR2(32000);
  L_CLOB     CLOB := pCLOB;
  L_ERROR    VARCHAR2(32000) := '';
  l_MYID     NUMBER(30) := IDSERIAL_SEQ001.NEXTVAL;
BEGIN
  IF DBMS_LOB.GETLENGTH(L_CLOB) > 31999 THEN
    L_CLOB := REGEXP_REPLACE(L_CLOB, ',[[:space:]]+', ',');
    L_CLOB := REGEXP_REPLACE(L_CLOB, '[[:space:]]+AS[[:space:]]+', ' AS ');
    L_CLOB := REGEXP_REPLACE(L_CLOB, '[[:space:]]+FROM[[:space:]]+', ' FROM ');
    L_CLOB := REGEXP_REPLACE(L_CLOB, '[[:space:]]+UNION[[:space:]]+ALL[[:space:]]+SELECT[[:space:]]+', CHR(10) || 'UNION ALL' || CHR(10) || 'SELECT ');
  END IF;

  L_VARVALUE := DBMS_LOB.SUBSTR(L_CLOB, 31999, 1);
  delete from ALLTB_CODE2VARCHAR001_ORG where VIEW_CODE = pView_code;
  insert into ALLTB_CODE2VARCHAR001_ORG
    (PURPOSE_CODE, VIEW_CODE, MYCODE, MYVALUE)
  values
    (pPurpose_code, pView_code, pCODE, L_VARVALUE);
  commit;

EXCEPTION
  WHEN OTHERS THEN
    L_ERROR := SUBSTR(SQLERRM, 1, 32000);
    delete from LOGTB_CLOB_ERROR where MYCODE = pCODE;
    insert  
    into LOGTB_CLOB_ERROR
      (MYID, MYTIME, MYCODE, MYERROR)
    values
      (l_MYID, CURRENT_TIMESTAMP, pCODE, L_ERROR);
    commit;
END;
/
