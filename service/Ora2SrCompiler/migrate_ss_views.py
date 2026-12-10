"""
Migrate physical SingleStore VIEWs (information_schema.views) from SingleStore
to StarRocks 4.1.8 (`vnptraw_daily`), rewriting SingleStore-specific syntax
(e.g. `!:>longtext CHARACTER SET utf8 COLLATE ...`, `AS UNSIGNED`, `CONVERT(... USING ...)`),
syncing any missing raw base table schemas from SingleStore, ordering topologically,
and verifying every created view with `SELECT * FROM ... LIMIT 0`.
"""
from __future__ import annotations

import json
import os
import re
import sys
import time
from collections import Counter, defaultdict
from pathlib import Path
from typing import Dict, List, Optional, Set, Tuple

import pymysql
import sqlglot
from sqlglot import exp

sys.path.insert(0, r"c:\app_datagov\service")
from Ora2SrCompiler.cli import Config, sr_connect

SS_HOST = "10.144.101.139"
SS_PORT = 3306
SS_USER = os.environ.get("ORA2SR_SINGLESTORE_USER", "")
SS_PASS = os.environ.get("ORA2SR_SINGLESTORE_PASSWORD", "")
SS_DB = "vnptraw_daily"


def ss_connect():
    return pymysql.connect(
        host=SS_HOST, port=SS_PORT, user=SS_USER, password=SS_PASS,
        database=SS_DB, charset="utf8mb4", connect_timeout=15, read_timeout=60,
    )


# Map SingleStore !:>type to StarRocks SQL types
_SS_TYPE_MAP = {
    "LONGTEXT": "VARCHAR",
    "MEDIUMTEXT": "VARCHAR",
    "TEXT": "VARCHAR",
    "TINYTEXT": "VARCHAR",
    "CHAR": "VARCHAR",
    "VARCHAR": "VARCHAR",
    "BIGINT": "BIGINT",
    "INT": "INT",
    "INTEGER": "INT",
    "SMALLINT": "SMALLINT",
    "TINYINT": "TINYINT",
    "DOUBLE": "DOUBLE",
    "FLOAT": "DOUBLE",
    "DECIMAL": "DECIMAL(38,6)",
    "DATE": "DATE",
    "DATETIME": "DATETIME",
    "TIMESTAMP": "DATETIME",
    "SIGNED": "BIGINT",
    "UNSIGNED": "BIGINT",
}


def _rewrite_ss_bang_cast(sql: str) -> str:
    """
    Rewrite SingleStore's `(expr !:>type[(args)] [CHARACTER SET ...] [COLLATE ...])`
    or `col!:>type` into standard `CAST(expr AS sr_type)`.
    """
    # Pattern 1: parenthesized expression followed by !:>type
    # First normalize `!:>` followed by type + optional (len/prec) + optional CHARACTER SET / COLLATE
    cast_op_re = re.compile(
        r"!?:>\s*([a-zA-Z]+)(\s*\(\s*[0-9,\s]+\s*\))?"
        r"(?:\s+UNSIGNED|\s+SIGNED)?"
        r"(?:\s+CHARACTER\s+SET\s+[a-zA-Z0-9_]+)?"
        r"(?:\s+COLLATE\s+[a-zA-Z0-9_]+)?"
        r"(?:\s+(?:NOT\s+)?NULL)?",
        re.IGNORECASE,
    )

    def _map_type(tname: str, targs: Optional[str]) -> str:
        tu = tname.upper()
        if tu in ("DECIMAL", "NUMERIC") and targs:
            return f"DECIMAL{targs.strip()}"
        if tu in ("VARCHAR", "CHAR") and targs:
            return "VARCHAR"
        return _SS_TYPE_MAP.get(tu, "VARCHAR")

    # Repeatedly find leftmost `!:>` and wrap its LHS operand cleanly
    out = sql
    for _ in range(500):
        m = cast_op_re.search(out)
        if not m:
            break
        sr_t = _map_type(m.group(1), m.group(2))
        pos = m.start()
        # Walk backwards skipping whitespace to find the LHS expression
        i = pos - 1
        while i >= 0 and out[i].isspace():
            i -= 1
        if i < 0:
            break
        if out[i] == ")":
            depth = 1
            j = i - 1
            in_sq = False
            while j >= 0 and depth > 0:
                ch = out[j]
                if ch == "'":
                    in_sq = not in_sq
                elif not in_sq:
                    if ch == ")":
                        depth += 1
                    elif ch == "(":
                        depth -= 1
                j -= 1
            lhs_start = j + 1
            # Include function name immediately before '(' if present
            k = lhs_start - 1
            while k >= 0 and (out[k].isalnum() or out[k] in "_`$."):
                k -= 1
            if k + 1 < lhs_start and out[k + 1:lhs_start].strip() and out[k + 1:lhs_start].upper() not in ("SELECT", "WHERE", "AND", "OR", "CASE", "WHEN", "THEN", "ELSE", "ON", "IN", "AS", "NOT", "FROM"):
                lhs_start = k + 1
        elif out[i] == "'":
            j = i - 1
            while j >= 0:
                if out[j] == "'":
                    if j > 0 and out[j - 1] in ("\\", "'"):
                        j -= 2
                        continue
                    break
                j -= 1
            lhs_start = max(0, j)
        else:
            j = i
            while j >= 0 and (out[j].isalnum() or out[j] in "_`$."):
                j -= 1
            lhs_start = j + 1
        lhs = out[lhs_start:pos].strip()
        out = out[:lhs_start] + f"CAST({lhs} AS {sr_t})" + out[m.end():]
    return out


def translate_ss_view_sql(raw_sql: str, target_db: str = "vnptraw_daily") -> Tuple[str, Set[str]]:
    """Translate a SingleStore VIEW_DEFINITION into StarRocks 4.1.8 SQL + return referenced table names."""
    s = raw_sql.strip()
    # 1. Strip SingleStore !:> cast operators
    s = _rewrite_ss_bang_cast(s)
    # 2. Strip leftover CHARACTER SET / COLLATE clauses & charset introducers (_utf8mb4'...')
    s = re.sub(r"\bCHARACTER\s+SET\s+[a-zA-Z0-9_]+", "", s, flags=re.I)
    s = re.sub(r"\bCOLLATE\s+[a-zA-Z0-9_]+", "", s, flags=re.I)
    s = re.sub(r"\b_utf8(?:mb4)?\s*'", "'", s, flags=re.I)
    # 3. SingleStore CONVERT(x USING utf8...) -> CAST(x AS VARCHAR)
    s = re.sub(r"\bCONVERT\s*\(\s*([^,()]+?)\s+USING\s+[a-zA-Z0-9_]+\s*\)", r"CAST(\1 AS VARCHAR)", s, flags=re.I)
    # 4. CAST(... AS UNSIGNED [INTEGER]) / SIGNED [INTEGER] / CHAR[(N)] -> BIGINT / VARCHAR
    s = re.sub(r"\bAS\s+UNSIGNED(?:\s+INTEGER)?\b", "AS BIGINT", s, flags=re.I)
    s = re.sub(r"\bAS\s+SIGNED(?:\s+INTEGER)?\b", "AS BIGINT", s, flags=re.I)
    s = re.sub(r"\bAS\s+CHAR\s*(?:\(\s*\d+\s*\))?", "AS VARCHAR", s, flags=re.I)
    # 5. Strip SingleStore hints like /*+ ... */
    s = re.sub(r"/\*\+.*?\*/", "", s, flags=re.DOTALL)
    # 6. Rewrite legacy `vnptraw_daily`.`tbl` or bare tables via sqlglot mysql -> starrocks
    refs: Set[str] = set()
    try:
        tree = sqlglot.parse_one(s, read="mysql")
        ctes = {c.alias.upper() for c in tree.find_all(exp.CTE) if c.alias}
        for tbl in tree.find_all(exp.Table):
            tname = tbl.name.upper()
            if not tname or tname == "DUAL" or tname in ctes:
                continue
            db_part = (tbl.db or "").upper()
            if not db_part or db_part == target_db.upper():
                tbl.set("db", exp.Identifier(this=target_db, quoted=True))
                refs.add(tname)
            else:
                refs.add(f"{db_part}.{tname}")
        # Rewrite Cast to UNSIGNED/CHAR/TEXT if sqlglot parsed any
        for cast in tree.find_all(exp.Cast):
            to_sql = cast.to.sql("mysql").upper()
            if "UNSIGNED" in to_sql or "SIGNED" in to_sql:
                cast.set("to", exp.DataType.build("BIGINT"))
            elif any(k in to_sql for k in ("CHAR", "TEXT")):
                cast.set("to", exp.DataType.build("VARCHAR"))
        # Rewrite ToChar / TimeToStr / ToDate / Trunc / JSON_EXTRACT_* for StarRocks
        def _ora_to_sr_fmt(f: str) -> str:
            if "%" in f:
                return f
            out_f = f.upper()
            for k, v in [
                ("YYYY", "%Y"), ("YY", "%y"), ("MM", "%m"), ("DD", "%d"),
                ("HH24", "%H"), ("HH12", "%h"), ("HH", "%H"), ("MI", "%i"), ("SS", "%s"),
            ]:
                out_f = out_f.replace(k, v)
            return out_f

        for tc in list(tree.find_all(exp.ToChar)):
            fmt = tc.args.get("format")
            if fmt is not None and isinstance(fmt, exp.Literal) and fmt.is_string:
                sr_f = _ora_to_sr_fmt(fmt.this)
                tc.replace(exp.Anonymous(this="DATE_FORMAT", expressions=[tc.this.copy(), exp.Literal.string(sr_f)]))
            else:
                tc.replace(exp.Cast(this=tc.this.copy(), to=exp.DataType.build("VARCHAR")))

        for fn in list(tree.find_all(exp.Anonymous)):
            fu = str(fn.this).upper()
            if fu == "JSON_EXTRACT_STRING":
                fn.set("this", "GET_JSON_STRING")
            elif fu == "JSON_EXTRACT_DOUBLE":
                fn.set("this", "GET_JSON_DOUBLE")
            elif fu == "JSON_EXTRACT_BIGINT":
                fn.set("this", "GET_JSON_INT")
            elif fu == "TO_CHAR" and len(fn.expressions) == 2 and isinstance(fn.expressions[1], exp.Literal):
                fn.set("this", "DATE_FORMAT")
                fn.expressions[1].set("this", _ora_to_sr_fmt(fn.expressions[1].this))
            elif fu == "TO_DATE" and len(fn.expressions) == 2 and isinstance(fn.expressions[1], exp.Literal):
                fn.set("this", "STR_TO_DATE")
                fn.expressions[1].set("this", _ora_to_sr_fmt(fn.expressions[1].this))
            elif fu == "TRUNC" and len(fn.expressions) == 2 and isinstance(fn.expressions[1], exp.Literal) and fn.expressions[1].is_string:
                u = fn.expressions[1].this.strip().upper()
                umap = {"DD": "day", "DDD": "day", "MM": "month", "YYYY": "year", "HH": "hour", "HH24": "hour"}
                if u in umap:
                    fn.replace(exp.Anonymous(this="DATE_TRUNC", expressions=[exp.Literal.string(umap[u]), fn.expressions[0].copy()]))
        sr_sql = tree.sql(dialect="starrocks", identify=True)
        return sr_sql, refs
    except Exception:
        # Fallback regex ref extraction
        for m in re.finditer(r"\b(?:FROM|JOIN)\s+(?:`?vnptraw_daily`?\.)?`?([A-Za-z_][A-Za-z0-9_]*)`?", s, re.I):
            refs.add(m.group(1).upper())
        return s, refs


def _ss_col_to_sr_type(data_type: str, col_type: str, char_len, num_prec, num_scale) -> str:
    dt = (data_type or "").lower()
    if dt in ("tinyint", "smallint", "int", "integer", "mediumint"):
        return "INT"
    if dt == "bigint":
        return "BIGINT"
    if dt in ("float", "double", "real"):
        return "DOUBLE"
    if dt in ("decimal", "numeric"):
        p = int(num_prec or 38)
        sc = int(num_scale or 6)
        p = max(1, min(38, p))
        sc = max(0, min(p, sc))
        return f"DECIMAL({p},{sc})"
    if dt == "date":
        return "DATE"
    if dt in ("datetime", "timestamp"):
        return "DATETIME"
    if dt in ("varchar", "char"):
        ln = int(char_len or 255)
        sr_ln = min(65533, max(64, ln * 3))
        return f"VARCHAR({sr_ln})"
    if dt in ("text", "mediumtext", "longtext", "tinytext", "json", "blob", "longblob"):
        return "STRING"
    return "STRING"


def sync_missing_base_tables(ss_conn, sr_conn, missing_tables: Set[str], sample_rows: int = 200) -> Dict[str, str]:
    """For base tables that exist on SingleStore but are missing on StarRocks, create schema + optional sample rows."""
    results: Dict[str, str] = {}
    if not missing_tables:
        return results
    ssc = ss_conn.cursor()
    src = sr_conn.cursor()

    # Check which ones are real BASE TABLEs on SingleStore
    placeholders = ",".join(["%s"] * len(missing_tables))
    ssc.execute(
        f"SELECT UPPER(TABLE_NAME) FROM information_schema.tables "
        f"WHERE table_schema=%s AND table_type='BASE TABLE' AND UPPER(TABLE_NAME) IN ({placeholders})",
        [SS_DB] + list(missing_tables),
    )
    ss_base_tables = {r[0] for r in ssc.fetchall()}
    for t in sorted(ss_base_tables):
        try:
            ssc.execute(
                "SELECT COLUMN_NAME, DATA_TYPE, COLUMN_TYPE, CHARACTER_MAXIMUM_LENGTH, NUMERIC_PRECISION, NUMERIC_SCALE "
                "FROM information_schema.columns WHERE table_schema=%s AND UPPER(table_name)=%s ORDER BY ORDINAL_POSITION",
                (SS_DB, t),
            )
            cols = ssc.fetchall()
            if not cols:
                continue
            col_defs = []
            col_names = []
            for cname, dt, ctype, clen, nprec, nscale in cols:
                sr_t = _ss_col_to_sr_type(dt, ctype, clen, nprec, nscale)
                col_defs.append(f"`{cname}` {sr_t} NULL")
                col_names.append(cname)
            first_col = col_names[0]
            ddl = (
                f"CREATE TABLE IF NOT EXISTS `vnptraw_daily`.`{t}` (\n  "
                + ",\n  ".join(col_defs)
                + f"\n) ENGINE=OLAP DUPLICATE KEY(`{first_col}`) DISTRIBUTED BY HASH(`{first_col}`) BUCKETS 4 "
                "PROPERTIES ('replication_num' = '1')"
            )
            src.execute(ddl)
            # Copy sample rows if requested
            rows_copied = 0
            if sample_rows > 0:
                try:
                    ssc.execute(f"SELECT {', '.join(f'`{c}`' for c in col_names)} FROM `{SS_DB}`.`{t}` LIMIT {sample_rows}")
                    rows = ssc.fetchall()
                    if rows:
                        ph = ",".join(["%s"] * len(col_names))
                        ins = f"INSERT INTO `vnptraw_daily`.`{t}` ({', '.join(f'`{c}`' for c in col_names)}) VALUES ({ph})"
                        # Batch insert in chunks of 50
                        for i in range(0, len(rows), 50):
                            chunk = rows[i:i + 50]
                            src.executemany(ins, chunk)
                        rows_copied = len(rows)
                except Exception:
                    pass
            results[t] = f"CREATED(rows={rows_copied})"
        except Exception as e:
            results[t] = f"ERR:{str(e)[:120]}"
    return results


def main():
    t0 = time.time()
    cfg = Config()
    ss = ss_connect()
    sr = sr_connect(cfg, "vnptraw_daily")
    try:
        ssc = ss.cursor()
        src = sr.cursor()

        # 1. Existing tables & views on StarRocks vnptraw_daily
        src.execute("SELECT UPPER(TABLE_NAME), TABLE_TYPE FROM information_schema.tables WHERE table_schema='vnptraw_daily'")
        sr_existing = dict(src.fetchall())

        # 2. Fetch all physical views from SingleStore
        ssc.execute("SELECT UPPER(TABLE_NAME), VIEW_DEFINITION FROM information_schema.views WHERE table_schema=%s ORDER BY TABLE_NAME", (SS_DB,))
        ss_views_raw = [(r[0], r[1] or "") for r in ssc.fetchall()]

        to_migrate: Dict[str, str] = {}
        already_exists = []
        for vname, vdef in ss_views_raw:
            if vname in sr_existing:
                already_exists.append((vname, sr_existing[vname]))
            else:
                to_migrate[vname] = vdef

        print(f"SingleStore views total={len(ss_views_raw)}, already_on_SR={len(already_exists)}, to_migrate={len(to_migrate)}")

        # 3. Translate all views & collect referenced tables
        translated: Dict[str, Tuple[str, Set[str]]] = {}
        all_missing_refs: Set[str] = set()
        for vname, vdef in to_migrate.items():
            sr_sql, refs = translate_ss_view_sql(vdef, "vnptraw_daily")
            translated[vname] = (sr_sql, refs)
            for r in refs:
                if "." not in r and r not in sr_existing and r not in to_migrate:
                    all_missing_refs.add(r)

        print(f"Missing non-view base tables referenced by SS views: {len(all_missing_refs)}")
        base_sync = sync_missing_base_tables(ss, sr, all_missing_refs, sample_rows=200)
        created_bases = [k for k, v in base_sync.items() if v.startswith("CREATED")]
        print(f"Synced missing base tables from SingleStore -> StarRocks: {len(created_bases)}/{len(all_missing_refs)}")

        # 4. Multi-pass topological creation (up to 6 passes so view-over-view resolves cleanly!)
        remaining = list(sorted(to_migrate.keys()))
        created: List[str] = []
        failed_map: Dict[str, str] = {}

        for pass_num in range(1, 7):
            next_rem = []
            progressed = 0
            for vname in remaining:
                sr_sql, _refs = translated[vname]
                try:
                    src.execute(f"CREATE OR REPLACE VIEW `vnptraw_daily`.`{vname}` AS {sr_sql}")
                    # Verify immediately with LIMIT 0
                    src.execute(f"SELECT * FROM `vnptraw_daily`.`{vname}` LIMIT 0")
                    src.fetchall()
                    created.append(vname)
                    failed_map.pop(vname, None)
                    progressed += 1
                except Exception as e:
                    # Drop broken view if CREATE succeeded but LIMIT 0 failed
                    try:
                        src.execute(f"DROP VIEW IF EXISTS `vnptraw_daily`.`{vname}`")
                    except Exception:
                        pass
                    failed_map[vname] = str(e)
                    next_rem.append(vname)
            print(f"  Pass {pass_num}: created+verified={progressed}, remaining={len(next_rem)}")
            remaining = next_rem
            if progressed == 0 or not remaining:
                break

        # Summarize failure reasons
        reason_counts = Counter()
        for v, err in failed_map.items():
            m_tbl = re.search(r"Unknown table '([^']+)'|Table '([^']+)' does not exist", err)
            m_col = re.search(r"Column '([^']+)' cannot be resolved", err)
            m_fn = re.search(r"No matching function with signature: ([a-zA-Z0-9_]+)", err)
            if m_tbl:
                reason_counts["MISSING_UPSTREAM_TABLE"] += 1
            elif m_col:
                reason_counts["MISSING_COLUMN"] += 1
            elif m_fn:
                reason_counts[f"FUNC:{m_fn.group(1)}"] += 1
            elif "cannot be resolved" in err:
                reason_counts["UNRESOLVED_REF"] += 1
            else:
                reason_counts[err[:70]] += 1

        report = {
            "elapsed_sec": round(time.time() - t0, 1),
            "ss_views_total": len(ss_views_raw),
            "already_on_sr": len(already_exists),
            "base_tables_synced_from_ss": len(created_bases),
            "created_and_verified": len(created),
            "failed_count": len(failed_map),
            "failure_summary": dict(reason_counts.most_common(15)),
            "sample_failures": [{"view": k, "error": v[:220]} for k, v in list(failed_map.items())[:15]],
        }
        out_path = Path(r"C:\Users\Administrator\.gemini\antigravity\brain\7fb573d8-60af-4b39-9f61-180f334a880e\scratch\ss_views_migration_report.json")
        out_path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        print("\n=== MIGRATION SUMMARY ===")
        print(json.dumps(report, ensure_ascii=False, indent=2))
    finally:
        ss.close()
        sr.close()


if __name__ == "__main__":
    main()
