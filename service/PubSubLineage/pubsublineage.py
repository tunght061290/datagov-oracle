from sqllineage.runner import LineageRunner, LineageLevel
import json
import redis
import oracledb
import os
import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from log_handle import LogHandle
from dotenv import load_dotenv
from sqlglot import parse_one
from sqlglot.expressions import CTE, With, Select, Alias, Column, Table, Star


KEY_STATEMENT = ['create ','insert ']


def get_metadata(list_tables, cursor):
    metadata = {}
    for table_name in list_tables:
        cols = []
        table_name_str = table_name.__str__()
        # sqllineage uses <default> as a placeholder schema when none is specified; strip it
        if table_name_str.lower().startswith('<default>.'):
            table_name_str = table_name_str[len('<default>.'):]
        parts = table_name_str.split('.')
        table_code = parts[-1].upper()
        owner = parts[-2].upper() if len(parts) > 1 else None
        table_code_lower = table_code.lower()

        # Try to query Oracle standard dictionary views (ALL_TAB_COLS / USER_TAB_COLS)
        # filtered to ensure the object is a TABLE or VIEW
        try:
            if owner:
                sql = """
                    SELECT c.COLUMN_NAME 
                    FROM ALL_TAB_COLS c
                    JOIN ALL_OBJECTS o ON o.OWNER = c.OWNER AND o.OBJECT_NAME = c.TABLE_NAME
                    WHERE o.OBJECT_TYPE IN ('TABLE', 'VIEW')
                    AND c.OWNER = :owner AND LOWER(c.TABLE_NAME) = :table_code 
                    ORDER BY c.COLUMN_ID
                """
                cursor.execute(sql, {"owner": owner, "table_code": table_code_lower})
            else:
                sql = """
                    SELECT c.COLUMN_NAME 
                    FROM USER_TAB_COLS c
                    JOIN USER_OBJECTS o ON o.OBJECT_NAME = c.TABLE_NAME
                    WHERE o.OBJECT_TYPE IN ('TABLE', 'VIEW')
                    AND LOWER(c.TABLE_NAME) = :table_code 
                    ORDER BY c.COLUMN_ID
                """
                cursor.execute(sql, {"table_code": table_code_lower})
            
            for row in cursor:
                cols.append(row[0].lower())
        except Exception:
            cols = []
            
        # Fallback to ALLTB_DEF_ALLTABLES001
        if not cols:
            try:
                sql = """
                    SELECT 
                        TABLE_CODE, 
                        FIELD_CODE  
                    FROM user_objects a 
                    JOIN ALLTB_DEF_ALLTABLES001 b ON b.table_code = a.object_name 
                    WHERE object_type in ('TABLE', 'VIEW')
                    AND LOWER(TABLE_CODE) = :table_code
                """
                cursor.execute(sql, {"table_code": table_code_lower})
                for row in cursor:
                    table_code_res, field_code = row
                    cols.append(field_code.lower())
            except Exception:
                pass
        
        metadata[table_name_str] = cols

    print("get metadata: ", metadata)    
    return metadata


def clean_table_name(name):
    if not name:
        return name
    if name.lower().startswith('<default>.'):
        return name[len('<default>.'):]
    return name


def remap_message_tables(message, cursor):
    data_out = message.get("Data", {})
    if not data_out:
        return message
        
    lineage_tbl = data_out.get("lineage_tbl", [])
    lineage_col = data_out.get("lineage_col", [])
    metadata = data_out.get("metadata", {})
    lineage_final = message.get("LineageView", {})
    
    # Collect all unique table names
    all_tables = set()
    
    # 1. From metadata keys
    for t in metadata.keys():
        all_tables.add(clean_table_name(t))
        
    # 2. From lineage_tbl nodes and edges
    for elem in lineage_tbl:
        d = elem.get("data", {})
        if d:
            # Nodes
            if "id" in d and "source" not in d and "target" not in d:
                all_tables.add(clean_table_name(d["id"]))
            # Edges
            if "source" in d:
                all_tables.add(clean_table_name(d["source"]))
            if "target" in d:
                all_tables.add(clean_table_name(d["target"]))
                
    # 3. From lineage_col parent fields
    for elem in lineage_col:
        d = elem.get("data", {})
        if d and "parent" in d:
            all_tables.add(clean_table_name(d["parent"]))
            
    # Build mapping by querying database
    table_map = {}
    for t_str in all_tables:
        parts = t_str.split('.')
        table_code = parts[-1].upper()
        new_name = t_str
        try:
            cursor.execute(
                "SELECT SOURCE_SYSTEM, SOURCE_SCHEMA FROM ALLTB_DEF_TABLEMAP WHERE UPPER(TABLE_CODE) = :table_code",
                {"table_code": table_code}
            )
            row = cursor.fetchone()
            if row:
                source_system = row[0]
                source_schema = row[1]
                sys_str = source_system.strip() if (source_system and isinstance(source_system, str)) else ""
                sch_str = source_schema.strip() if (source_schema and isinstance(source_schema, str)) else ""
                if sys_str or sch_str:
                    new_name = f"{t_str} ({sys_str}, {sch_str})"
        except Exception:
            pass
        table_map[t_str.upper()] = new_name
        
    def map_name(name):
        if not name:
            return name
        cleaned = clean_table_name(name)
        # Case-insensitive lookup in table_map
        mapped = table_map.get(cleaned.upper())
        if not mapped:
            mapped = cleaned
            
        if name.lower().startswith('<default>.'):
            # Preserve the original prefix's case exactly
            prefix = name[:10]
            # Replace the table part with the mapped name (which might be lowercase from sqllineage)
            # Ensure the output matches the mapped case
            return f"{prefix}{mapped}"
        return mapped
        
    def map_column_id(col_id):
        if not col_id:
            return col_id
        parts = col_id.rsplit(".", 1)
        if len(parts) == 2:
            return map_name(parts[0]) + "." + parts[1]
        return col_id
        
    # Apply mapping to lineage_tbl
    for elem in lineage_tbl:
        d = elem.get("data", {})
        if d:
            if "id" in d and "source" not in d and "target" not in d:
                d["id"] = map_name(d["id"])
                if "label" in d:
                    d["label"] = map_name(d["label"])
            elif "source" in d and "target" in d:
                d["source"] = map_name(d["source"])
                d["target"] = map_name(d["target"])
                if "id" in d:
                    d["id"] = map_name(d["source"]) + "->" + map_name(d["target"])
                    
    # Apply mapping to lineage_col
    for elem in lineage_col:
        d = elem.get("data", {})
        if d:
            if "parent" in d:
                d["parent"] = map_name(d["parent"])
            if "id" in d:
                if "source" not in d and "target" not in d:
                    d["id"] = map_column_id(d["id"])
                else:
                    d["source"] = map_column_id(d["source"])
                    d["target"] = map_column_id(d["target"])
                    if "id" in d:
                        d["id"] = map_column_id(d["source"]) + "->" + map_column_id(d["target"])
                        
    # Apply mapping to metadata
    metadata_new = {}
    for tbl, cols in metadata.items():
        metadata_new[map_name(tbl)] = cols
    data_out["metadata"] = metadata_new
    
    # Apply mapping to lineage_final
    if lineage_final:
        data_list = lineage_final.get("Data", [])
        for row in data_list:
            if isinstance(row, dict):
                if "0" in row:
                    row["0"] = map_name(row["0"])
                if "1" in row:
                    row["1"] = map_name(row["1"])
                    
        logic = lineage_final.get("Logic", {})
        logic_new = {}
        for tbl, cols_dict in logic.items():
            logic_new[map_name(tbl)] = cols_dict
        lineage_final["Logic"] = logic_new
        
    return message


def update_pasre_lineage(sql_code, lineage):
    sql = """
        UPDATE TBL_SQL_LINEAGE001
        SET STATUS = :status, SQL_PARSER = :sql_parser
        WHERE SQL_CODE = :sql_code
    """
    cursor.execute(sql, {
        "sql_code": sql_code,
        "sql_parser": lineage,
        "status": 1
    })

def extract_table_aliases(expr):
    alias_map = {}
    for table in expr.find_all(Table):
        if not isinstance(expr, Select) or table.find_ancestor(Select) == expr:
            name = table.name.upper()
            alias = table.alias.upper() if table.alias else name
            alias_map[alias] = name
    return alias_map

def resolve_column(col_expr, alias_map, default_table=None):
    table = col_expr.table.upper() if col_expr.table else (default_table.upper() if default_table else None)
    col = col_expr.name.upper()
    if table and table in alias_map:
        return f"{alias_map[table]}.{col}"
    elif table:
        return f"{table}.{col}"
    elif default_table:
        return f"{default_table.upper()}.{col}"
    else:
        return col

def extract_columns_dict(select_expr: Select, alias_map, active_schemas, default_table=None):
    result = {}
    for expr in select_expr.expressions:
        if isinstance(expr, Star):
            tables_to_expand = []
            if alias_map:
                tables_to_expand = list(alias_map.keys())
            elif default_table:
                tables_to_expand = [default_table]
            for table_alias in tables_to_expand:
                real_table = alias_map.get(table_alias, table_alias).upper()
                cols = active_schemas.get(real_table, [])
                for col in cols:
                    col_upper = col.upper()
                    resolved = f"{real_table}.{col_upper}"
                    result[col_upper] = resolved
        elif isinstance(expr, Column) and isinstance(expr.this, Star):
            table_alias = expr.table.upper()
            real_table = alias_map.get(table_alias, table_alias).upper()
            cols = active_schemas.get(real_table, [])
            for col in cols:
                col_upper = col.upper()
                resolved = f"{real_table}.{col_upper}"
                result[col_upper] = resolved
        elif isinstance(expr, Alias):
            alias = expr.alias.upper()
            logic_expr = expr.this
            logic_str = logic_expr.sql()
            resolved_columns = [resolve_column(c, alias_map, default_table) for c in logic_expr.find_all(Column)]
            for old, new in zip(logic_expr.find_all(Column), resolved_columns):
                logic_str = logic_str.replace(old.sql(), new)
            result[alias] = logic_str
        elif isinstance(expr, Column):
            resolved = resolve_column(expr, alias_map, default_table)
            result[expr.name.upper()] = resolved
        else:
            logic_str = expr.sql()
            resolved_columns = [resolve_column(c, alias_map, default_table) for c in expr.find_all(Column)]
            for old, new in zip(expr.find_all(Column), resolved_columns):
                logic_str = logic_str.replace(old.sql(), new)
            key = f"EXPR_{len(result)+1}"
            result[key] = logic_str
    return result

def logic_calc(sql, metadata=None):
    tree = parse_one(sql)
    output = {}
    active_schemas = {}
    if metadata:
        for tbl, cols in metadata.items():
            tbl_upper = str(tbl).upper()
            cols_upper = [c.upper() for c in cols]
            active_schemas[tbl_upper] = cols_upper
            short_name = tbl_upper.split('.')[-1]
            active_schemas[short_name] = cols_upper

    with_clause = tree.find(With)
    if with_clause:
        for cte in with_clause.find_all(CTE):
            cte_name = cte.alias_or_name.upper()
            select_expr = cte.this
            if isinstance(select_expr, Select):
                alias_map = extract_table_aliases(select_expr)
                from_table_expr = select_expr.args.get("from")
                cte_default_table = None
                if from_table_expr:
                    for table in from_table_expr.find_all(Table):
                        cte_default_table = table.name.upper()
                        break
                cte_cols_dict = extract_columns_dict(select_expr, alias_map, active_schemas, cte_default_table)
                output[cte_name] = cte_cols_dict
                active_schemas[cte_name] = list(cte_cols_dict.keys())

    select_final = tree.args.get("expression")
    if select_final is None and isinstance(tree, Select):
        select_final = tree

    if isinstance(select_final, Select):
        alias_map = extract_table_aliases(select_final)
        from_table_expr = select_final.args.get("from")
        table_expr = tree.args.get("this").sql().upper() if tree.args.get("this") else "RESULT"
        default_table = None
        if from_table_expr:
            for table in from_table_expr.find_all(Table):
                name = table.name.upper()
                alias = table.alias.upper() if table.alias else name
                alias_map[alias] = name
                default_table = name
        output[table_expr] = extract_columns_dict(select_final, alias_map, active_schemas, default_table)
    return output

def is_constant_count(expr: str) -> bool:
    """
    Trả về True nếu expression là COUNT không phụ thuộc vào cột nào của bảng nguồn:
      COUNT(*), COUNT(1), COUNT(0), COUNT('abc'), COUNT("abc")
    Những trường hợp này chỉ nên hiện cột count ở view đích,
    không tạo edge lineage từ bảng nguồn.
    """
    if not expr:
        return False
    import re
    pattern = r"(?i)^COUNT\(\s*(\*|\d+|'[^']*'|\"[^\"]*\")\s*\)$"
    return bool(re.match(pattern, expr.strip()))


def build_lineage(lineage_col, sql_query, metadata=None):
    data_convert = []
    logic = logic_calc(sql_query, metadata)

    # Theo doi nhung cot dich da duoc ghi nhan qua lineage_col
    # de bo sung sau cac cot bi sqllineage bo qua hoan toan (vd: COUNT(1))
    covered_targets = set()  # "TABLE_TO_KEY.FIELD_TO" uppercase

    for col in lineage_col:
        data = col.get('data')
        if 'source' in data and 'target' in data:
            source = data.get('source').upper()
            target = data.get('target').upper()
            table_from = source[0:len(source) - len(source.split('.')[-1]) - 1]
            table_to = target[0:len(target) - len(target.split('.')[-1]) - 1]
            field_from = source.split('.')[-1]
            field_to = target.split('.')[-1]
            table_to_key = table_to.split('.')[-1].upper()

            # When sqllineage cannot resolve SELECT *, it returns column = "*"
            # Expand wildcards using Logic dict
            if field_to == '*' or field_from == '*':
                cols_dict = logic.get(table_to_key, {})
                for col_name, expr in cols_dict.items():
                    covered_targets.add(f"{table_to_key}.{col_name.upper()}")
                    # COUNT(*) / COUNT(1) / COUNT(hang so): khong co source column thuc su
                    # chi ghi nhan cot dich, de trong source de frontend khong ve edge tu B
                    if is_constant_count(expr):
                        element = {
                            "0": "",
                            "1": table_to,
                            "2": "",
                            "3": col_name,
                            "4": expr
                        }
                        data_convert.append(element)
                        continue

                    # Parse source table/column from simple TABLE.COLUMN expressions
                    expr_parts = expr.split('.')
                    if len(expr_parts) == 2 and ' ' not in expr:
                        src_table, src_col = expr_parts
                    else:
                        # Complex expression: use table_from as source table
                        src_table = table_from
                        src_col = col_name
                    element = {
                        "0": src_table,
                        "1": table_to,
                        "2": src_col,
                        "3": col_name,
                        "4": expr
                    }
                    data_convert.append(element)
            else:
                covered_targets.add(f"{table_to_key}.{field_to.upper()}")
                # Normal column entry: lookup expression in logic
                expression = logic.get(table_to_key, {}).get(field_to.upper(), "")

                # COUNT(*) / COUNT(1) / COUNT(hang so): khong co source column thuc su
                # chi ghi nhan cot dich, de trong source de frontend khong ve edge tu B
                if is_constant_count(expression):
                    element = {
                        "0": "",
                        "1": table_to,
                        "2": "",
                        "3": field_to,
                        "4": expression
                    }
                    data_convert.append(element)
                    continue

                element = {
                    "0": table_from,
                    "1": table_to,
                    "2": field_from,
                    "3": field_to,
                    "4": expression
                }
                data_convert.append(element)

    # Post-pass: bo sung cac cot bi sqllineage bo qua hoan toan (vd: COUNT(1), COUNT(0))
    # sqllineage khong tao edge va khong tao node cho nhung cot nay,
    # nen chung khong xuat hien trong lineage_col du logic dict co day du.
    # Bo qua key 'RESULT' - fallback cua logic_calc khi SQL khong co CREATE VIEW,
    # khong phai ten bang thuc, neu giu lai se tao record thua.
    for tbl_key, cols_dict in logic.items():
        if tbl_key.upper() == "RESULT":
            continue
        for col_name, expr in cols_dict.items():
            target_key = f"{tbl_key.upper()}.{col_name.upper()}"
            if target_key not in covered_targets and is_constant_count(expr):
                element = {
                    "0": "",
                    "1": tbl_key,
                    "2": "",
                    "3": col_name,
                    "4": expr
                }
                data_convert.append(element)

    lineage_view = {
        "FieldList": [
            {"FieldName": "TABLE_FROM", "FieldType": "VARCHAR2"},
            {"FieldName": "TABLE_TO", "FieldType": "VARCHAR2"},
            {"FieldName": "FIELD_FROM", "FieldType": "VARCHAR2"},
            {"FieldName": "FIELD_TO", "FieldType": "VARCHAR2"},
            {"FieldName": "EXPRESSION", "FieldType": "VARCHAR2"}
        ],
        "Data": data_convert,
        "Logic": logic
    }
    return lineage_view




if __name__ == "__main__":
    print("Starting service PubSubLineage...")
    load_dotenv()
    channel_in = os.getenv('CHANNEL_IN')
    channel_out = os.getenv('CHANNEL_OUT')
    db_user = os.getenv('DB_USER')
    db_password = os.getenv('DB_PASSWORD')
    db_uri = os.getenv('DB_URI')
    redis_host = os.getenv('REDIS_HOST')
    redis_port = os.getenv('REDIS_PORT')
    log_dir = os.getenv('LOG_DIR')

    logger = LogHandle(log_dir)
    conn = oracledb.connect(user=db_user, password=db_password,
                            dsn=db_uri)
    cursor = conn.cursor()
    r = redis.Redis(host=redis_host, port=6379, db=0)
    pubsub = r.pubsub()
    pubsub.subscribe(channel_in)
    logger.info(f"start subscribing to channel {channel_in}")
    print(f"Start subscribing to channel {channel_in}")
    for message in pubsub.listen():
        if message['type'] == 'message':
            try:
                data = json.loads(message['data'].decode())
                logger.info(f"received message: {data}")
                user_header = data.get('UserHeader')
                data_json = data.get('Data')
                sql_code = data_json.get("0")
                sql_val = data_json.get('1')
                if sql_val is not None:
                    if any(key in sql_val.lower() for key in KEY_STATEMENT):
                        sql_query = sql_val
                    else:
                        sql_query = f"create view VW_{sql_code} as {sql_val}"
                else:
                    cursor.execute(
                        "select final_sql_singlestore_group from VWPAR_AUTO_VIEW_INSERT003 where purpose_code = :sql_code",
                        {"sql_code": sql_code}
                    )
                    row = cursor.fetchone()
                    if row and row[0] is not None:
                        val = row[0]
                        if hasattr(val, 'read'):
                            sql_query = val.read()
                        else:
                            sql_query = val
                    else:
                        raise ValueError(f"final_sql_singlestore_group not found or is null in VWPAR_AUTO_VIEW_INSERT003 for purpose_code: {sql_code}")
                logger.info(f"sql_code: {sql_code}")
                logger.info(f"sql_query: {sql_query}")
                result = LineageRunner(sql_query, dialect='oracle')
                lineage_col = result.to_cytoscape(LineageLevel.COLUMN)
                lineage_tbl = result.to_cytoscape(LineageLevel.TABLE)
                list_source_tables = result.source_tables
                metadata = get_metadata(list_source_tables, cursor)
                lineage_final = build_lineage(lineage_col, sql_query, metadata)
                data_out = {
                    "lineage_tbl": lineage_tbl,
                    "lineage_col": lineage_col,
                    "metadata": metadata,
                    "sql_code": sql_code,
                    "sql": sql_query
                }
                message_out = {
                    "UserHeader": user_header,
                    "Data": data_out,
                    "LineageView": lineage_final,
                }
                message_out = remap_message_tables(message_out, cursor)
                r.publish(channel_out, json.dumps(message_out))
                logger.info(f"published message success to channel: {channel_out}")
                print(f"Published message success to channel: {channel_out}")
                logger.info(f"message_out {json.dumps(message_out)}")
                update_pasre_lineage(sql_code, json.dumps(message_out))
                logger.info("update status parser success")
            except Exception as e:
                logger.exception(f"Unexpected error occurred: {e}")
                print(f"Unexpected error occurred: {e}")
                data = json.loads(message['data'].decode())
                user_header = data.get('UserHeader')
                error_message = {
                    "UserHeader": user_header,
                    "error": str(e),
                }
                r.publish(channel_out, json.dumps(error_message))
                print(f"Published error message success to channel: {channel_out}")
                logger.info(f"error_message {json.dumps(error_message)}")
            finally:
                print(f"Commited message success to channel: {channel_out}")
                logger.info(f"Commited message success to channel: {channel_out}")
                conn.commit()