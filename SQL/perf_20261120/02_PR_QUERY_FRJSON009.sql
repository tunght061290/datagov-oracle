CREATE OR REPLACE EDITIONABLE PROCEDURE "C##DATADMIN"."PR_QUERY_FRJSON009" (pTableType IN VARCHAR2,pJsonIn IN JSON_OBJECT_T,pJsonOut IN OUT CLOB,pTable IN VARCHAR2) AS
 type lTyp_ArrChar IS TABLE OF clob;
 l_ArrChar001   lTyp_ArrChar;
 l_JsonObj001 JSON_OBJECT_T:=pJsonIn;
 l_JsonObj002 JSON_OBJECT_T;
 l_JsonObj003 JSON_OBJECT_T;
 l_JsonObj004 JSON_OBJECT_T;
 l_JsonObj005 JSON_OBJECT_T;
 l_JsonArr001 JSON_ARRAY_T;
 l_JsonArr002 JSON_ARRAY_T;
 l_JsonArr003 JSON_ARRAY_T;
 l_JsonArr004 JSON_ARRAY_T;
 l_JsonArr005 JSON_ARRAY_T;
 l_Clob001 CLOB:=' ';
 l_Clob002 CLOB:=' ';
 l_Clob003 CLOB:=' ';
 l_Clob004 CLOB:=' ';
 l_Clob005 CLOB:=' ';
 l_Clob006 CLOB:=' ';
 l_Clob007 CLOB:=' ';
 l_Clob008 CLOB:=' ';
 l_Clob009 CLOB:=' ';
 l_Clob010 CLOB:=' ';

 l_sep varchar2(50):=' ';

 l_Char001 VARCHAR2(30000);
 l_Char002 VARCHAR2(30000);
 l_Char003 VARCHAR2(30000);
 l_Char004 VARCHAR2(30000);
 l_Char005 VARCHAR2(30000);
 -- PERF 20261120: each debug snapshot = 4 autonomous COMMITs + full result CLOB copy (+4 REGEXP passes when
 -- > 32 KB); nothing reads these keys. TRUE only while debugging. Backup: SQL/perf_20261120/backup/.
 c_debug CONSTANT BOOLEAN := FALSE;
BEGIN
    IF c_debug THEN PR_UPDATE_ALLTBCLOB001 ('SELECT.HANDLER.pJsonIn',l_JsonObj001.To_Clob); END IF;
    dbms_output.put_line('Start! PR_QUERY_FRJSON001');
    l_Clob001:=l_JsonObj001.get_clob('Select');
    l_Clob002:=l_JsonObj001.get_clob('Where');
    l_Clob003:=l_JsonObj001.get_clob('GroupBy');
    l_Clob004:=l_JsonObj001.get_clob('Having');
    l_Clob005:=l_JsonObj001.get_clob('OrderBy');
    l_Clob007:=l_JsonObj001.get_clob('Paging');
    dbms_output.put_line('PR_QUERY_FRJSON001~Get all');
   -- PR_UPDATE_ALLTBCLOB001 ('SELECT.OrderBy',l_Clob005);
    
     IF pTable='PARTB_ELT_SCHEDULER001' OR pTable='PARTB_TASK_LIST001' OR pTable='PARTB_EXTRACTOR_LIST001'  THEN
        IF DBMS_LOB.INSTR( l_Clob002, 'WHERE' )>0 THEN  
            DBMS_LOB.APPEND(l_Clob002,' AND (USERCODE='||CHR(39)||PKG_ENVVAR001.FNGET_CHAR('USERNAME')||CHR(39)||')');
        ELSE
            l_Clob002:=' WHERE USERCODE='||CHR(39)||PKG_ENVVAR001.FNGET_CHAR('USERNAME')||CHR(39);
        END IF;
    END IF;
    
    IF NVL(pTableType,'TABLE')='VIEW' THEN
        if pTable like 'VWFW%' then
            l_Clob001:=fn_Lob_Replace (l_Clob001,'a.rowid','WFW_ROWID',1,1);
        else
            l_Clob001:=fn_Lob_Replace (l_Clob001,'a.rowid','NULL',1,1);
        end if;

    END IF;

    DBMS_LOB.APPEND(l_Clob006,l_Clob001);
    --DBMS_LOB.APPEND(l_Clob006,'WHERE 1=0');
    DBMS_LOB.APPEND(l_Clob006,l_Clob003);
    DBMS_LOB.APPEND(l_Clob006,l_Clob004);
    DBMS_LOB.APPEND(l_Clob006,l_Clob005);
    IF c_debug THEN PR_UPDATE_ALLTBCLOB001 ('SELECT.QUERY',l_Clob006); END IF;

    PR_QUERY2FLDLST(l_Clob006,l_JsonArr001,l_Clob010);

    l_Clob006:=' WITH A AS
    ( '||CHR(10);
    DBMS_LOB.APPEND(l_Clob006,l_Clob001);
    DBMS_LOB.APPEND(l_Clob006,l_Clob002);
    DBMS_LOB.APPEND(l_Clob006,l_Clob003);
    DBMS_LOB.APPEND(l_Clob006,l_Clob004);
    DBMS_LOB.APPEND(l_Clob006,l_Clob005);
    DBMS_LOB.APPEND(l_Clob006,l_Clob007);
    DBMS_LOB.APPEND(l_Clob006,
    ')
     ');

    DBMS_LOB.APPEND(l_Clob006,l_Clob010);
    DBMS_LOB.APPEND(l_Clob006,' FROM A ');


     l_Clob006:=fn_Lob_Replace (l_Clob006,'@KEY@','''' || PKG_ENVVAR001.FNGET_CHAR('TABFROMROWID') || '''',1,1);

    IF c_debug THEN PR_UPDATE_ALLTBCLOB001 ('SELECT.HANDLER',l_Clob006); END IF;
    IF c_debug THEN PR_UPDATE_ALLTBCLOB001 ('ARRAY.HANDLER',l_JsonArr001.to_clob); END IF;
    BEGIN
        EXECUTE IMMEDIATE l_Clob006 BULK COLLECT INTO l_ArrChar001;
    EXCEPTION
        WHEN OTHERS THEN
            -- Behaviour unchanged (caller still gets an empty result), but the failing query is now kept,
            -- one row per table: SELECT MYCLOB FROM ALLTB_CODE2CLOB WHERE MYCODE LIKE 'SELECT.ERROR~%'
            PR_UPDATE_ALLTBCLOB001 ('SELECT.ERROR~' || SUBSTR(pTable, 1, 80),
                                    SUBSTR(SQLERRM, 1, 2000) || CHR(10) || l_Clob006);
    END;
    l_Clob008:='[';
    for i in 1.. l_ArrChar001.count
    loop
        DBMS_LOB.APPEND(l_Clob008,l_sep||l_ArrChar001(i));
        l_sep:=',';
    end loop;
    DBMS_LOB.APPEND(l_Clob008,']');
    l_Clob007:=l_JsonArr001.to_clob;
    IF c_debug THEN PR_UPDATE_ALLTBCLOB001 ('SELECT.HANDLER.l_Clob008',l_Clob008); END IF;
    l_Clob009:='{"FieldList":';
    DBMS_LOB.APPEND(l_Clob009,l_Clob007);
    DBMS_LOB.APPEND(l_Clob009,',"Data":');
    DBMS_LOB.APPEND(l_Clob009,l_Clob008);
    DBMS_LOB.APPEND(l_Clob009,'}');
    pJsonOut:=l_Clob009;  
    IF c_debug THEN PR_UPDATE_ALLTBCLOB001 ('SELECT.HANDLER.FINAL',pJsonOut); END IF;
    COMMIT;
EXCEPTION
    WHEN OTHERS THEN
        dbms_output.put_line('PR_QUERY_FRJSON002~Error:'||SQLERRM);
        -- 20261120: e.g. the table/view does not exist (PR_QUERY2FLDLST fails before the query runs)
        PR_UPDATE_ALLTBCLOB001 ('SELECT.ERROR~' || SUBSTR(pTable, 1, 80),
                                SUBSTR(SQLERRM || CHR(10) || DBMS_UTILITY.FORMAT_ERROR_BACKTRACE, 1, 4000)
                                || CHR(10) || l_Clob006);
        ROLLBACK;
END;
/
