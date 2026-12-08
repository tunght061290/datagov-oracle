CREATE OR REPLACE PROCEDURE               "PR_UPDATE_ALLTBCLOB001" (pCODE IN varchar2,pCLOB IN CLOB) is
PRAGMA AUTONOMOUS_TRANSACTION;
L_VARVALUE VARCHAR2(32000);
L_CLOB CLOB := pCLOB;
L_ERROR VARCHAR2(32000):='';
l_MYID NUMBER(30):=IDSERIAL_SEQ001.NEXTVAL;
BEGIN
   
    delete from ALLTB_CODE2CLOB where MYCODE=pCODE; 
    commit;
    insert  into ALLTB_CODE2CLOB (MYCODE,MYCLOB) values (pCODE,pCLOB);
    commit;

    IF DBMS_LOB.GETLENGTH(L_CLOB) > 31999 THEN
      L_CLOB := REGEXP_REPLACE(L_CLOB, ',[[:space:]]+', ',');
      L_CLOB := REGEXP_REPLACE(L_CLOB, '[[:space:]]+AS[[:space:]]+', ' AS ');
      L_CLOB := REGEXP_REPLACE(L_CLOB, '[[:space:]]+FROM[[:space:]]+', ' FROM ');
      L_CLOB := REGEXP_REPLACE(L_CLOB, '[[:space:]]+UNION[[:space:]]+ALL[[:space:]]+SELECT[[:space:]]+', CHR(10) || 'UNION ALL' || CHR(10) || 'SELECT ');
    END IF;

    L_VARVALUE:=DBMS_LOB.SUBSTR(L_CLOB,31999,1);
    delete from ALLTB_CODE2VARCHAR001 where  MYCODE= pCODE;
    commit;
    insert  into ALLTB_CODE2VARCHAR001 (MYCODE,MYVALUE) values (pCODE,L_VARVALUE);
    commit;    

EXCEPTION 
    WHEN OTHERS THEN
       L_ERROR := SUBSTR(SQLERRM, 1, 32000);

        BEGIN
            DELETE FROM LOGTB_CLOB_ERROR WHERE MYCODE = pCODE;
            INSERT INTO LOGTB_CLOB_ERROR (MYID, MYTIME, MYCODE, MYERROR)
            VALUES (l_MYID, CURRENT_TIMESTAMP, pCODE, L_ERROR);
            COMMIT;
        EXCEPTION
            WHEN OTHERS THEN
                NULL; -- Tranh loi trong phan ghi log
        END; 
END;
/
