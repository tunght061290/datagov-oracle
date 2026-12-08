CREATE OR REPLACE PROCEDURE PR_GENVIEWCODE_JOB001 (pPURPOSE_CODE VARCHAR2) AS
    L_JOB VARCHAR2(4000):='JOBGENVIEWCODE'||IDSERIAL_SEQ001.NEXTVAL;
    L_SQL VARCHAR2(30000):=
    --
    
    
    'BEGIN      
        EXECUTE IMMEDIATE ''ALTER SESSION SET NLS_DATE_FORMAT = ''''YYYY-MM-DD HH24:MI:SS'''' '';
        EXECUTE IMMEDIATE ''ALTER SESSION SET NLS_NUMERIC_CHARACTERS = ''''.,'''' '';
        EXECUTE IMMEDIATE ''ALTER SESSION SET NLS_LANGUAGE = ''''AMERICAN'''' ''; 
        
        PR_ENGINE_CALCMAP_VIEW001_NEW('''||pPURPOSE_CODE||''');
        PR_ENGINE_GENENGINECALCRUN001('''||pPURPOSE_CODE||''');          
    END;';
    
    -- NGUYENLT~ADD LOG
    L_START_TIME     TIMESTAMP;
BEGIN
 -- EXECUTE IMMEDIATE 'ALTER SESSION FORCE PARALLEL QUERY PARALLEL 1';  
   --  EXECUTE IMMEDIATE 'ALTER SESSION SET NLS_DATE_FORMAT = ''YYYY-MM-DD HH24:MI:SS''';
   -- EXECUTE IMMEDIATE 'ALTER SESSION SET NLS_NUMERIC_CHARACTERS = ''.,''';
   -- EXECUTE IMMEDIATE 'ALTER SESSION SET NLS_LANGUAGE = ''AMERICAN''';  
   
   --XPUPDATE081026
      ---

     -- NGUYENLT~ADD LOG
        L_START_TIME := SYSTIMESTAMP;
        PR_LOG_PROCESS_CALC(pPURPOSE_CODE, 'PR_GENVIEWCODE_JOB001',
                              'Start process',
                              L_START_TIME);
       delete from paratb_engine_calcmap001 a where a.destination_view is null or purpose_code is null;
       commit;
    
            delete from PARGEN_TREE_ENGINE_CALC_MAP000ORG  where purpose_code=pPURPOSE_CODE;
       commit;
       INSERT  INTO PARGEN_TREE_ENGINE_CALC_MAP000ORG 
        SELECT * FROM VWTREE_ENGINE_CALC_MAP000ORG_NEW where purpose_code=pPURPOSE_CODE;
        commit;
            if pPURPOSE_CODE = '' or pPURPOSE_CODE is null then 
                 DBMS_OUTPUT.PUT_LINE('Row in excel upload blank!');
                 return;
             else
                 PR_CREATEJOB001(L_JOB,L_SQL,0,NULL,'COMPILE CODE') ;
            end if;
           -- update PARATB_ENGINE_CALCMAP001 set status = 1 where purpose_code = pPURPOSE_CODE; 
            -- COMMIT;
        /*BEGIN
           -- EXECUTE IMMEDIATE 'TRUNCATE TABLE PARGEN_USER_TABLES001';
            delete from PARGEN_USER_TABLES001;
            commit;
                 
             INSERT   INTO PARGEN_USER_TABLES001 
             SELECT * FROM USER_TABLES ;
            COMMIT;
       EXCEPTION
            WHEN OTHERS THEN 
                NULL;
        END; */   
        
         -- NGUYENLT~ADD LOG~BEGIN
        PR_LOG_PROCESS_CALC(pPURPOSE_CODE, 'PR_GENVIEWCODE_JOB001', 'Process completely', L_START_TIME);
EXCEPTION 
    WHEN OTHERS THEN 
        NULL;
END;
/
