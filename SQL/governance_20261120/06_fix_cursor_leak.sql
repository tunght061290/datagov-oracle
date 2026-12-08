-- 2026-11-21 DataGov: PR_QUERY2FLDLST / PR_QUERY2FLDARR opened a DBMS_SQL cursor and never closed it. PR_QUERY2FLDLST runs for every
-- grid / catalog query (PR_QUERY_FRJSON009), so each pooled session gained one open cursor per query until
-- ORA-01000 (open_cursors = 300) broke saves and approvals. Only change: dbms_sql.close_cursor on both exits.
-- Rollback: 95_rollback_cursor_leak.sql (the original source).
-- Applied with: venv31317/Scripts/python.exe SQL/governance_20261120/run_sql.py SQL/governance_20261120/06_fix_cursor_leak.sql
CREATE OR REPLACE PROCEDURE "PR_QUERY2FLDLST"
(
    p_query in CLOB,
    p_outArr out JSON_ARRAY_T,
    p_outSQL out CLOB
)
  is
      --l_output        utl_file.file_type;
      l_theCursor     integer default dbms_sql.open_cursor;
      l_columnValue   varchar2(30000);
      l_status        integer;
      l_query         varchar2(30000)
                      default p_query;
      l_colCnt        number := 0;
      l_separator     varchar2(10):=' ';
      l_descTbl       dbms_sql.desc_tab;
      --l_limit         number:=25000;
      l_buffer        varchar2(30000);

      l_JsonObj001    Json_Object_t:=Json_Object_t();
      l_JsonArr001    Json_Array_t:=Json_Array_t();
      l_SQL001        varchar2(30000);
      l_SQL002        varchar2(30000);
      l_SQL003        varchar2(30000);
      l_SQL004        varchar2(30000);
      l_SQL005        varchar2(30000);

      l_FieldName     varchar2(30000);
      l_FieldType     varchar2(30000);
      l_Index         number;
      l_MaxLen        number :=25000;
      l_MaxIdx        number :=10;
      l_EOF           number :=0;
      l_new_SQL       varchar2(30000);
      l_new_sep       varchar2(1000):='';
      l_prevIdx       number;
      l_temp          varchar2(4000);
      L_CLOB001       CLOB := ' ';
      L_CLOB002       CLOB := ' ';
      L_CLOB003       CLOB := ' ';
      L_CLOB004       CLOB := ' ';
      L_CLOB005       CLOB := ' ';
      l_errorNo number(30,2):=0;
  begin
      dbms_sql.parse(  l_theCursor,  l_query, dbms_sql.native );
      dbms_sql.describe_columns( l_theCursor, l_colCnt, l_descTbl );
      l_errorNo:=0.1;
      l_new_SQL:='';
      dbms_output.put_line('PR_QUERY2FLDLST~Star!');
      --L_CLOB001:= 'SELECT json_arrayagg(json_object( ';
      L_CLOB001:= 'SELECT json_object( ';
      for i in 1 .. l_colCnt loop
          l_errorNo:=l_errorNo+0.1;
          l_FieldName:=l_descTbl(i).col_name;
          if l_descTbl(i).col_type =12  then --date
            l_FieldType:='DATE';
          elsif l_descTbl(i).col_type =2  then --number
            l_FieldType:='NUMBER';
          else
            l_FieldType:='VARCHAR2';
          end if;
          l_JsonObj001:=Json_Object_T('{"FieldName":"'||l_FieldName||'","FieldType":"'||l_FieldType||'"}');
          l_JsonArr001.append (l_JsonObj001);
          if l_descTbl(i).col_type =12  then --date
            l_FieldName:='TO_CHAR('||l_FieldName||',''YYYY-MM-DD'')';
          elsif l_descTbl(i).col_type =2  then --number
            l_FieldName:='TO_CHAR('||l_FieldName||')';
          END IF;
          l_new_SQL:=l_separator||' '''||(i-1)||''' value '||l_FieldName;
          DBMS_LOB.APPEND(L_CLOB001,l_new_SQL);
          l_separator:= ' , ';
      end loop;
      l_errorNo:=10;
      DBMS_LOB.APPEND(L_CLOB001,
      --') returning CLOB
      '
        RETURNING CLOB) RETURN_FIELD
      ');
      p_outArr:=l_JsonArr001;
      p_outSQL:=L_CLOB001;

      -- 20261121: close the DBMS_SQL cursor (it was left open: one leaked cursor per query -> ORA-01000)
      dbms_sql.close_cursor(l_theCursor);
  exception
      when others then
          if dbms_sql.is_open(l_theCursor) then dbms_sql.close_cursor(l_theCursor); end if;
          dbms_output.put_line('PR_QUERY2FLDLST~Error:'||SQLERRM);
  end;
/

CREATE OR REPLACE PROCEDURE "PR_QUERY2FLDARR"
(
    p_query in CLOB,
    p_outArr out JSON_ARRAY_T,
    p_outSQL out CLOB
)
  is
      --l_output        utl_file.file_type;
      l_theCursor     integer default dbms_sql.open_cursor;
      l_columnValue   varchar2(30000);
      l_status        integer;
      l_query         varchar2(30000)
                      default p_query;
      l_colCnt        number := 0;
      l_separator     varchar2(10):=' ';
      l_descTbl       dbms_sql.desc_tab;
      --l_limit         number:=25000;
      l_buffer        varchar2(30000);

      l_JsonObj001    Json_Object_t:=Json_Object_t();
      l_JsonArr001    Json_Array_t:=Json_Array_t();
      l_SQL001        varchar2(30000);
      l_SQL002        varchar2(30000);
      l_SQL003        varchar2(30000);
      l_SQL004        varchar2(30000);
      l_SQL005        varchar2(30000);

      l_FieldName     varchar2(30000);
      l_FieldType     varchar2(30000);
      l_Index         number;
      l_MaxLen        number :=25000;
      l_MaxIdx        number :=10;
      l_EOF           number :=0;
      l_new_SQL       varchar2(30000);
      l_new_sep       varchar2(1000):='';
      l_prevIdx       number;
      l_temp          varchar2(4000);
      L_CLOB001       CLOB := ' ';
      L_CLOB002       CLOB := ' ';
      L_CLOB003       CLOB := ' ';
      L_CLOB004       CLOB := ' ';
      L_CLOB005       CLOB := ' ';
      l_errorNo number(30,2):=0;
  begin

      dbms_sql.parse(  l_theCursor,  l_query, dbms_sql.native );
      dbms_sql.describe_columns( l_theCursor, l_colCnt, l_descTbl );
      l_errorNo:=0.1;
      l_new_SQL:='';
      dbms_output.put_line('PR_QUERY2FLDARR~Star!');
      --L_CLOB001:= 'SELECT json_arrayagg(json_object( ';
      L_CLOB001:= 'SELECT json_array( '; 
      for i in 1 .. l_colCnt loop
          l_errorNo:=l_errorNo+0.1;  
          l_FieldName:=l_descTbl(i).col_name;
          if l_descTbl(i).col_type =12  then --date
            l_FieldType:='DATE';
          elsif l_descTbl(i).col_type =2  then --number
            l_FieldType:='NUMBER';
          else
            l_FieldType:='VARCHAR2';
          end if;
          l_JsonObj001:=Json_Object_T('{"FieldName":"'||l_FieldName||'","FieldType":"'||l_FieldType||'"}');
          l_JsonArr001.append (l_JsonObj001);
          if l_descTbl(i).col_type =12  then --date
            l_FieldName:='TO_CHAR('||l_FieldName||',''YYYY-MM-DD'')';
          elsif l_descTbl(i).col_type =2  then --number
            l_FieldName:='TO_CHAR('||l_FieldName||')';
          END IF;  
          l_new_SQL:=l_separator||' '||'NVL('||l_FieldName||','' '')';
          DBMS_LOB.APPEND(L_CLOB001,l_new_SQL);
          l_separator:= ' , ';
      end loop;
      l_errorNo:=10;
      DBMS_LOB.APPEND(L_CLOB001,
      --') returning CLOB
      '
      ) RETURN_FIELD
      ');  
      p_outArr:=l_JsonArr001;
      p_outSQL:=L_CLOB001;

      -- 20261121: close the DBMS_SQL cursor (it was left open: one leaked cursor per query -> ORA-01000)
      dbms_sql.close_cursor(l_theCursor);
  exception
      when others then
          if dbms_sql.is_open(l_theCursor) then dbms_sql.close_cursor(l_theCursor); end if;
          dbms_output.put_line('PR_QUERY2FLDARR~Error:'||SQLERRM);
  end;
/
