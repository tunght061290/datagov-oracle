CREATE OR REPLACE EDITIONABLE PROCEDURE "C##DATADMIN"."PR_CRUD_HANDLER001" (pAction IN VARCHAR2,pJsonIn IN CLOB,pJsonOut IN OUT CLOB) AS
 l_JsonObj001 JSON_OBJECT_T;
 l_JsonObj002 JSON_OBJECT_T;
 l_JsonObj003 JSON_OBJECT_T;
 l_JsonObj004 JSON_OBJECT_T;
 l_JsonObj005 JSON_OBJECT_T;
 l_JsonObj006 JSON_OBJECT_T;
 l_JsonObj007 JSON_OBJECT_T;
 l_JsonObj008 JSON_OBJECT_T;
 l_JsonObj009 JSON_OBJECT_T;
 l_JsonObj010 JSON_OBJECT_T;

 l_JsonArr001 JSON_ARRAY_T;
 l_JsonArr002 JSON_ARRAY_T;
 l_JsonArr003 JSON_ARRAY_T;
 l_JsonArr004 JSON_ARRAY_T;
 l_JsonArr005 JSON_ARRAY_T;
 l_Clob001 CLOB;
 l_Clob002 CLOB;
 l_Clob003 CLOB;
 l_Clob004 CLOB;
 l_Clob005 CLOB;
 l_Clob006 CLOB;
 l_Clob0010 CLOB;
 l_Clob0011 CLOB;

 l_Clob0012 CLOB;
 l_Clob0013 CLOB;

 l_Clob0014 CLOB;
 l_Clob0015 CLOB;
 l_Clob0016 CLOB;
 l_Clob0099 CLOB;
 l_TableName VARCHAR2(30000);
 l_UserName VARCHAR2(30000);
 l_SpecialMission VARCHAR2(30000);
 l_SpecialKey VARCHAR2(30000);
 l_Char001 VARCHAR2(30000);
 l_Char002 VARCHAR2(30000);
 l_Char003 VARCHAR2(30000);
 l_Char004 VARCHAR2(30000);
 l_Char005 VARCHAR2(30000);

 l_Char006 VARCHAR2(30000);
 l_Char007 VARCHAR2(30000);
 l_CharObjectType VARCHAR2(30000);
 l_sep VARCHAR2(50):=' ';
 l_JsonKey JSON_key_list;
 l_JsonKey002 JSON_key_list;
 l_JsonKey003 JSON_key_list;
 l_ArrayCount NUMBER;
 l_OrgKey VARCHAR2(50):=' ';
 l_key VARCHAR2(50):=' ';
 l_ViewName VARCHAR2(30000);
 l_query VARCHAR2(30000);
 l_RowId VARCHAR2(30000);
 --l_Item json_element_t;
 
 ---add log duration
  l_start_time TIMESTAMP;
  l_end_time TIMESTAMP;
  l_duration_sec NUMBER;
  l_error_msg VARCHAR2(1000);
  l_action    VARCHAR2(50):=' ';
 l_keylockview VARCHAR2(500);
 p_Char099 VARCHAR2(500);
 -- PERF 20261120: debug snapshots into ALLTB_CODE2CLOB cost 4 autonomous COMMITs per call and nothing reads
 -- these keys. Set TRUE (and recompile) only while debugging. Backup: SQL/perf_20261120/backup/.
 c_debug CONSTANT BOOLEAN := FALSE;

BEGIN

    l_start_time := SYSTIMESTAMP;
    l_error_msg := NULL;


    l_Char005:=PKG_ENVVAR001.FNSET_CHAR('SYS.FLAG_SYSLOG','Y');
    IF c_debug THEN
        PR_LOG_PROCESS001(
            'B',
            'CRUD_JSONIN'
        );
        PR_UPDATE_ALLTBCLOB001 ('PR.PR_CRUD_HANDLER001~pJsonIn:',pJsonIn);
        PR_LOG_PROCESS001(
            'C',
            'CRUD_JSONIN'
        );
    END IF;
    l_JsonObj001:=JSON_OBJECT_T(pJsonIn);

    IF c_debug THEN
        l_Clob0099:=l_JsonObj001.to_clob;
        PR_UPDATE_ALLTBCLOB001 ('PR.PR_CRUD_HANDLER001~getjson:',l_Clob0099);
    END IF;
    --l_JsonObj009:=l_JsonObj001.get_object('Data');
    IF l_JsonObj001.has('UserData') AND l_JsonObj001.get('UserData') IS NOT NULL AND l_JsonObj001.get('UserData').is_object THEN

--    IF l_JsonObj001.get('UserData').is_object THEN
        l_JsonObj002:=l_JsonObj001.get_object('UserData');




        l_TableName:=l_JsonObj002.get_string('TableName');
         
        l_UserName:=l_JsonObj002.get_string('User');
        l_SpecialMission:=l_JsonObj002.get_string('SpecialMission');
        IF l_SpecialMission='GetAllTableTabs' THEN
            l_JsonObj003:=l_JsonObj002.get_object('SpecialMessage');
            l_SpecialKey:=l_JsonObj003.get_string('SpecialKey');
            l_RowId:=l_JsonObj003.get_string('RowId');
            IF c_debug THEN PR_UPDATE_ALLTBCLOB001 ('PR_CRUD_HANDLER001_CHK_ERROR',l_TableName); END IF;
        END IF;
        l_UserName:=PKG_ENVVAR001.FNSET_CHAR('USERNAME',l_UserName);
        l_SpecialMission:=PKG_ENVVAR001.FNSET_CHAR('MYMISSION',l_SpecialMission);
        l_SpecialKey:=PKG_ENVVAR001.FNSET_CHAR('MYKEY',l_SpecialKey);
        l_TableName:=PKG_ENVVAR001.FNSET_CHAR('TABLENAME',l_TableName);
        l_RowId:=PKG_ENVVAR001.FNSET_CHAR('TABFROMROWID',l_RowId);
    IF c_debug THEN PR_UPDATE_ALLTBCLOB001 ('PR_CRUD_HANDLER001_l_SpecialKey',l_SpecialMission); END IF;
    END IF;

    l_CharObjectType:=NULL;
    SELECT MAX(OBJECT_TYPE) INTO l_CharObjectType  FROM USER_OBJECTS WHERE OBJECT_NAME=TRIM(UPPER(l_TableName));
    l_CharObjectType:=NVL(l_CharObjectType,'TABLE');
    IF pAction = 'UPDATE' THEN
          
        --IF l_JsonObj001.get('ActionArray').is_array THEN
        IF l_JsonObj001.has('ActionArray') AND l_JsonObj001.get('ActionArray') IS NOT NULL AND l_JsonObj001.get('ActionArray').is_array THEN
           --add050326  
          if l_TableName  = 'TBL_GEN_GROUP_VIEW' then
                 IF c_debug THEN PR_UPDATE_ALLTBCLOB001 ('PR_CRUD_HANDLER001_l_JsonObj002_0',l_JsonObj002.Stringify); END IF;
              l_keylockview := l_JsonObj002.get_string('KeyLockView');
              p_Char099:=PKG_ENVVAR001.fnSET_CHAR('KeyLockView~', l_keylockview); 
             end if; 

            l_JsonArr001:=l_JsonObj001.get_array('ActionArray');
            dbms_output.put_line('Got Array:'||l_JsonArr001.get_size);
            --l_Clob005:='[';
            FOR I IN  0..l_JsonArr001.get_size-1
            LOOP 


                IF l_JsonArr001.get(i).is_object THEN
                    l_JsonObj003:=TREAT (l_JsonArr001.get(i) AS json_object_t);
                    l_JsonKey:=l_JsonObj003.get_keys();
                    -- NGUYENLT INIT 
                    l_Clob001 := '{}';

                    FOR K in 1..l_JsonKey.count
                    LOOP
                        if l_JsonObj003.get(l_JsonKey(k)).is_object then
                            l_JsonObj004:=l_JsonObj003.get_object(l_JsonKey(k));

                            --IF  l_JsonObj004.get_keys().COUNT > 0 THEN
                                --   INSERT / UPDATE / DELETE
                                l_Char006 := l_JsonKey(K);
                               -- l_Clob003 := l_JsonObj004.to_clob;

                                IF l_Char006 = 'INSERT'   THEN
                                    l_action := 'INSERT'; 
                                    l_Clob005 := '[';
                                    --PR_UPDATE_ALLTBCLOB001('PR.PR_CRUD_HANDLER001~CLOB:', l_Clob003);
                                    PR_TABLE_INSERT001(l_TableName, l_JsonObj004, l_Clob001, l_UserName);                                       

                                    l_Clob0010 := l_JsonObj002.Stringify;
                                    l_Clob0010 := fn_Lob_Replace(l_Clob0010, '{}', l_Clob001, 1, 1);                                    
                                   
                                    dbms_output.put_line('PR.PR_CRUD_HANDLER001~Insert: l_Clob001' || l_Clob001);
                                    DBMS_LOB.APPEND(l_Clob005, l_Clob0010);
                                    DBMS_LOB.APPEND(l_Clob005, ']');
                                    COMMIT;
                                    
                                ELSIF l_Char006 = 'UPDATE'   THEN
                                    l_action := 'UPDATE';
                                    l_Clob005 := '[';
                                    dbms_output.put_line('PR.PR_CRUD_HANDLER001~Update: l_Clob001' || l_Clob001);
                                    PR_TABLE_UPDATE001(l_TableName, l_JsonObj004, l_Clob001, l_UserName);
                                    l_Clob0014 := l_JsonObj002.Stringify;
                                    l_Clob0014 := fn_Lob_Replace(l_Clob0014, '{}', l_Clob001, 1, 1);
                                    IF c_debug THEN PR_UPDATE_ALLTBCLOB001('PR_CRUD_HANDLER001_l_Clob0014', l_Clob0014); END IF;
                                    DBMS_LOB.APPEND(l_Clob005, l_Clob0014);
                                    DBMS_LOB.APPEND(l_Clob005, ']');
                                    IF c_debug THEN PR_UPDATE_ALLTBCLOB001('PR.PR_CRUD_HANDLER001~ErrorUPDATE:', l_Clob005); END IF;
                                    dbms_output.put_line('PR.PR_CRUD_HANDLER001~Update:' || l_Clob005);
                                    dbms_output.put_line('PR.PR_CRUD_HANDLER001~Update: l_Clob001' || l_Clob001);

                                    COMMIT;

                                ELSIF l_Char006 = 'DELETE'   THEN
                                    l_action := 'DELETE';
                                    IF c_debug THEN PR_UPDATE_ALLTBCLOB001('PR.PR_CRUD_HANDLER001~DELETE_TBL1', l_TableName); END IF;
                                    PR_TABLE_DELETE001(l_TableName, l_JsonObj004, l_Clob001, l_UserName);
                                    COMMIT;
                                END IF;
                              END IF;
                        --end if;
                    END LOOP;
                    

                END IF;
            END LOOP;


        END IF;

    END IF;
    dbms_output.put_line('PR.PR_CRUD_HANDLER001~:' || l_Clob005);
    
    IF pAction = 'SELECT' THEN
        l_action := 'SELECT';
        IF l_JsonObj001.get('ActionArray').is_array THEN
            l_JsonArr001:=l_JsonObj001.get_array('ActionArray');
            dbms_output.put_line('Got Array:'||l_JsonArr001.get_size);
            l_Clob005:='[';
            FOR I IN  0..l_JsonArr001.get_size-1
            LOOP
--                l_Item := l_JsonArr001.get(i);
--
--                IF l_Item IS NOT NULL AND l_Item.is_object THEN
--                    dbms_output.put_line('***');
--                    l_JsonObj003 := TREAT(l_Item AS json_object_t);
--                    PR_QUERY_FRJSON009(l_CharObjectType, l_JsonObj003, l_Clob001, l_TableName);
--
--                    DBMS_LOB.APPEND(l_Clob005, l_sep);
--                    DBMS_LOB.APPEND(l_Clob005, l_Clob001);
--                    l_sep := ' , ';
--                END IF;
                IF l_JsonArr001.get(i).is_object THEN
                    l_JsonObj003:=TREAT (l_JsonArr001.get(i) AS json_object_t);
                    PR_QUERY_FRJSON009(l_CharObjectType,l_JsonObj003,l_Clob001,l_TableName);
                    --PR_QUERY_FRJSON001(l_JsonObj003,l_Clob001);
                    DBMS_LOB.APPEND(l_Clob005,l_sep);
                    DBMS_LOB.APPEND(l_Clob005,l_Clob001);

                    l_sep:=' , ';
                END IF;
            END LOOP;
            DBMS_LOB.APPEND(l_Clob005,']');
             
        END IF;
    END IF;
    
    IF pAction = 'REPORT' THEN
        l_action := 'REPORT';
        l_Clob005:='[';
        PR_REPORT_HANDLER001 (pAction,pJsonIn,l_Clob001);
        DBMS_LOB.APPEND(l_Clob005,l_Clob001);
        DBMS_LOB.APPEND(l_Clob005,']');
    END IF;
    IF pAction = 'UPLOAD' THEN
        l_action := 'UPLOAD';
        IF l_JsonObj001.get('UserData').is_object THEN
            l_JsonObj005:=l_JsonObj001.get_object('UserData');
            IF l_JsonObj005.get('SpecialMessage').is_object THEN
              l_JsonObj006:=l_JsonObj005.get_object('SpecialMessage');
              l_TableName:=l_JsonObj006.get_string('TableName');

            END IF;
        END IF;
        l_Clob005:='[';
        PR_LOG_PROCESS001(
        'B',
        'CRUD_UPLOAD'
        );
        PR_TABLE_UPLOAD001 (l_TableName,l_JsonObj001,l_Clob001,l_UserName);
        PR_LOG_PROCESS001(
        'C',
        'CRUD_UPLOAD'
        );


        -----TUNGHT ADDED TO GET ERROR FROM DB 2AUG23 START
        dbms_output.put_line('upload~Error:'||l_Clob001);
        l_Clob0011:=l_JsonObj002.Stringify;

        l_Clob0011:=fn_Lob_Replace (l_Clob0011,'{}',l_Clob001,1,1);
        dbms_output.put_line('upload~Error final:'||l_Clob0011);

        PR_UPDATE_ALLTBCLOB001('PR.PR_TABLE_CRUD~ERRORUL~',l_Clob0011);
        DBMS_LOB.APPEND(l_Clob005,l_Clob0011);

        DBMS_LOB.APPEND(l_Clob005,']');

         -----TUNGHT ADDED TO GET ERROR FROM DB 2AUG23 END
    END IF;
    ----TUNGHT ADDED
       pJsonOut:=l_Clob005;
       

    ----TUNGHT ADDED
   ------ phongtn add check log 
	l_end_time := SYSTIMESTAMP;
  l_duration_sec := EXTRACT(SECOND FROM (l_end_time - l_start_time))
                  + EXTRACT(MINUTE FROM (l_end_time - l_start_time)) * 60
                  + EXTRACT(HOUR FROM (l_end_time - l_start_time)) * 3600
                  + EXTRACT(DAY FROM (l_end_time - l_start_time)) * 86400;  
  
  INSERT INTO TB_PROC_LOG (
      PROC_NAME, START_TIME, END_TIME, DURATION_SEC, ACTION, JSON_INPUT, JSON_OUTPUT, UserName,  ERROR_MESSAGE
  ) VALUES (
      'PR_CRUD_HANDLER001', l_start_time, l_end_time, l_duration_sec, l_action , pJsonIn, '',l_UserName,  NULL
  );

  COMMIT;  
  --dbms_output.put_line('PR_CRUD_HANDLER001~select :'||'vao day ko22'); 
	---- phongtn end check log 
EXCEPTION
    WHEN OTHERS THEN
        
    l_end_time := SYSTIMESTAMP;
    l_duration_sec := EXTRACT(SECOND FROM (l_end_time - l_start_time))
                  + EXTRACT(MINUTE FROM (l_end_time - l_start_time)) * 60
                  + EXTRACT(HOUR FROM (l_end_time - l_start_time)) * 3600
                  + EXTRACT(DAY FROM (l_end_time - l_start_time)) * 86400;
    l_error_msg := SQLERRM;

    INSERT INTO TB_PROC_LOG (
        PROC_NAME, START_TIME, END_TIME, DURATION_SEC, ACTION, JSON_INPUT, JSON_OUTPUT, UserName, ERROR_MESSAGE
    ) VALUES (
        'PR_CRUD_HANDLER001', l_start_time, l_end_time, l_duration_sec, 
        l_action
        , pJsonIn, pJsonOut,l_UserName, l_error_msg
    );

    COMMIT;
    
    
        dbms_output.put_line('PR_CRUD_HANDLER001~Error2:'||SQLERRM);
     --   PR_UPDATE_ALLTBCLOB001 ('PR.PR_CRUD_HANDLER001~Error2:',SQLERRM);

END;
/
