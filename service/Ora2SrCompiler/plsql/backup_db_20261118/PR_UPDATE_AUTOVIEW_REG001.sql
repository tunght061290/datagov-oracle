CREATE OR REPLACE PROCEDURE "PR_UPDATE_AUTOVIEW_REG001"(pMODULE_CODE   in VARCHAR2,
                                                        pPURPOSE_CODE  in VARCHAR2,
                                                        pEXECUTE_LEVEL in NUMBER,
                                                        pVIEW_CODE     in VARCHAR2,
                                                        pSQL_CODE      in VARCHAR2,
                                                        pVIEW_STATUS   in VARCHAR2) is
 L_ERROR_CODE VARCHAR2(4000):='';
BEGIN
 -- PR_UPDATE_ALLTBCLOB001('PR_UPDATE_AUTOVIEW_REG001~ PURPOSE_CODE_1:  ', pPURPOSE_CODE || ' pVIEW_CODE: ' || pVIEW_CODE);
  
  -- PR_INSERT_LISTTREE_VIEW_ONE(pVIEW_CODE);
  /*DBMS_SCHEDULER.create_job (
        job_name        => 'JOB_INSERT_LISTTREE_VIEW_' || pVIEW_CODE,
        job_type        => 'PLSQL_BLOCK',
        job_action      => 'BEGIN PR_INSERT_LISTTREE_VIEW_ONE(''' || pVIEW_CODE || '''); END;',
        start_date      => SYSTIMESTAMP,
        enabled         => TRUE
    );*/
  
  delete from PARGEN_AUTO_VIEW_REGISTRY001
   where MODULE_CODE = pMODULE_CODE
     AND PURPOSE_CODE = pPURPOSE_CODE
     AND VIEW_CODE = pVIEW_CODE;
  COMMIT;   
  insert  
  into PARGEN_AUTO_VIEW_REGISTRY001
    (MODULE_CODE,
     PURPOSE_CODE,
     EXECUTE_LEVEL,
     VIEW_CODE,
     SQL_CODE,
     VIEW_STATUS,
     MYID,
     MYTIME,
     flag_change_col)
  values
    (pMODULE_CODE,
     pPURPOSE_CODE,
     pEXECUTE_LEVEL,
     pVIEW_CODE,
     pSQL_CODE,
     pVIEW_STATUS,
     IDSERIAL_SEQ001.NEXTVAL,
     CURRENT_TIMESTAMP,
     case when pVIEW_STATUS = 'Y' then compare_table_columns(pVIEW_CODE) else 0 end);
  commit;

  ---TUNGHT ADD GEN FUNCTION TO CHECK STATUS STATT

  IF pMODULE_CODE = 'FUNCTION' THEN
    PR_UPDATE_ALLTBCLOB001('PR_UPDATE_AUTOVIEW_REG001~ pMODULE_CODE_2:  ',
                           pMODULE_CODE || ' FUNTION_CODE: ' ||
                           pPURPOSE_CODE);
    UPDATE PARGEN_AUTO_FUNCTION001
       SET FUNTION_STATUS = pVIEW_STATUS
     WHERE FUNTION_CODE = pPURPOSE_CODE;
    COMMIT;
    delete from PARGEN_AUTO_VIEW_REGISTRY001
     where MODULE_CODE = pMODULE_CODE
       AND PURPOSE_CODE = pPURPOSE_CODE;
    insert 
    into PARGEN_AUTO_VIEW_REGISTRY001
      (MODULE_CODE,
       PURPOSE_CODE,
       EXECUTE_LEVEL,
       VIEW_CODE,
       SQL_CODE,
       VIEW_STATUS,
       MYID,
       MYTIME)
    values
      (pMODULE_CODE,
       pPURPOSE_CODE,
       pEXECUTE_LEVEL,
       pVIEW_CODE,
       pSQL_CODE,
       pVIEW_STATUS,
       IDSERIAL_SEQ001.NEXTVAL,
       CURRENT_TIMESTAMP);
    commit;
  END IF;

  ---TUNGHT ADD GEN FUNCTION TO CHECK STATUS END
  ---TUNGHT ADD GEN TABLE TO CHECK STATUS STATT
  IF pMODULE_CODE = 'TABLE' THEN
    PR_UPDATE_ALLTBCLOB001('PR_UPDATE_AUTOVIEW_REG001~ pMODULE_CODE_3:  ',
                           pMODULE_CODE || ' pPURPOSE_CODE: ' ||
                           pPURPOSE_CODE);
    UPDATE PARGEN_AUTO_TABLES001
       SET TABLE_STATUS = pVIEW_STATUS
     WHERE TABLE_NAME = pPURPOSE_CODE;
    COMMIT;
    delete from PARGEN_AUTO_VIEW_REGISTRY001
     where MODULE_CODE = pMODULE_CODE
       AND PURPOSE_CODE = pPURPOSE_CODE;
    insert 
    into PARGEN_AUTO_VIEW_REGISTRY001
      (MODULE_CODE,
       PURPOSE_CODE,
       EXECUTE_LEVEL,
       VIEW_CODE,
       SQL_CODE,
       VIEW_STATUS,
       MYID,
       MYTIME)
    values
      (pMODULE_CODE,
       pPURPOSE_CODE,
       pEXECUTE_LEVEL,
       pVIEW_CODE,
       pSQL_CODE,
       pVIEW_STATUS,
       IDSERIAL_SEQ001.NEXTVAL,
       CURRENT_TIMESTAMP);
    commit;
  END IF;

EXCEPTION
  WHEN OTHERS THEN
      L_ERROR_CODE := L_ERROR_CODE || ':COMPILE~' || pPURPOSE_CODE || '~ERROR=' || SQLERRM;
    L_ERROR_CODE := SUBSTR(L_ERROR_CODE, 1, 3500);
    
    DBMS_OUTPUT.put_line('ERROR=' || L_ERROR_CODE);
    PR_LOG_PROCESS001('E', L_ERROR_CODE);
END;
/
