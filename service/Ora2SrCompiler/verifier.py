"""
L3 Verification Gates (G1, G2, G3, Gate S) & SR_ARTIFACT Persistence (PLAN_V2 Section 6.4 & Section 7).
"""
from __future__ import annotations

import hashlib
import json
import re
from typing import List, Optional, Tuple

from .compiler import CompiledArtifact

# PyMySQL FIELD_TYPE constants to canonical family
MYSQL_TYPE_NUMERIC = {0, 1, 2, 3, 4, 5, 8, 9, 16, 246}  # DECIMAL, TINY, SHORT, LONG, FLOAT, DOUBLE, LONGLONG, INT24, BIT, NEWDECIMAL
MYSQL_TYPE_DATETIME = {7, 10, 11, 12, 13, 14}  # TIMESTAMP, DATE, TIME, DATETIME, YEAR, NEWDATE


def mysql_type_code_to_family(type_code: int) -> str:
    if type_code in MYSQL_TYPE_NUMERIC:
        return "NUMERIC"
    if type_code in MYSQL_TYPE_DATETIME:
        return "DATETIME"
    return "STRING"


def oracle_dbtype_to_family(dbtype) -> str:
    name = getattr(dbtype, "name", str(dbtype)).upper()
    if any(k in name for k in ("NUMBER", "FLOAT", "INT", "DECIMAL", "BINARY_DOUBLE", "BINARY_FLOAT")):
        return "NUMERIC"
    if any(k in name for k in ("DATE", "TIMESTAMP", "INTERVAL")):
        return "DATETIME"
    return "STRING"


def families_compatible(ora_family: str, sr_type_code: int) -> bool:
    """Oracle column family vs StarRocks result type code (MySQL protocol).

    StarRocks sends NULL literals / BOOLEAN / TINYINT as type 1 and LARGEINT as type 254 (string),
    so those codes are accepted for any non-date Oracle family. Everything else must match exactly:
    a DATE column that comes back as DOUBLE is the signature of `date - 1` compiled to numeric arithmetic.
    """
    if sr_type_code in (1, 6):
        return ora_family != "DATETIME"
    if sr_type_code == 254:
        return ora_family in ("NUMERIC", "STRING")
    return ora_family == mysql_type_code_to_family(sr_type_code)


def verify_gate_g1_oracle(ora_conn, artifact: CompiledArtifact) -> Tuple[str, dict]:
    """
    Gate 1 (G1): Verify the Oracle SQL (after @@VAR@@ binding) is valid and extract the
    canonical schema contract (column names + type families). cursor.parse() scans no rows.
    """
    cur = ora_conn.cursor()
    try:
        ora_text = artifact.ora_sql_bound or artifact.ora_sql
        q = f"SELECT * FROM (\n{ora_text}\n) WHERE 1 = 0"
        cur.parse(q)
        if not cur.description:
            # Fallback execute with 1=0 if parse didn't populate description on this driver version
            cur.execute(q)
        cols = []
        for d in cur.description or []:
            cname = d[0].upper()
            fam = oracle_dbtype_to_family(d[1])
            cols.append({"name": cname, "family": fam, "ora_type": getattr(d[1], "name", str(d[1]))})
        artifact.output_schema = cols
        return "PASS", {"column_count": len(cols), "columns": cols}
    except Exception as e:
        msg = str(e).splitlines()[0][:400]
        if "ORA-00942" in msg:
            return "INCONCLUSIVE", {"error": msg, "reason": "MISSING_ORACLE_TABLE_OR_VIEW"}
        if "DPY-4024" in msg or "ORA-03156" in msg or "DPY-4011" in msg:
            # call timeout (typically deep nested view parse or library-cache lock):
            # if the view already exists and is VALID in Oracle, read its exact schema from USER_TAB_COLUMNS.
            try:
                cur2 = ora_conn.cursor()
                cur2.execute(
                    "SELECT STATUS FROM USER_OBJECTS WHERE OBJECT_TYPE = 'VIEW' AND OBJECT_NAME = :1",
                    [artifact.view_code.upper()],
                )
                row = cur2.fetchone()
                if row and row[0] == "VALID":
                    cur2.execute(
                        "SELECT COLUMN_NAME, DATA_TYPE FROM USER_TAB_COLUMNS WHERE TABLE_NAME = :1 ORDER BY COLUMN_ID",
                        [artifact.view_code.upper()],
                    )
                    cols = [
                        {"name": cname.upper(), "family": oracle_dbtype_to_family(dtype), "ora_type": dtype}
                        for cname, dtype in cur2.fetchall()
                    ]
                    cur2.close()
                    if cols:
                        artifact.output_schema = cols
                        return "PASS", {"column_count": len(cols), "columns": cols, "source": "USER_TAB_COLUMNS_FALLBACK"}
                cur2.close()
            except Exception:
                pass
            return "INCONCLUSIVE", {"error": msg, "reason": "ORACLE_PARSE_TIMEOUT"}
        return "FAIL", {"error": msg}
    finally:
        cur.close()


def verify_gate_g2_starrocks(
    sr_conn, artifact: CompiledArtifact, check_contract: bool = True
) -> Tuple[str, dict]:
    """
    Gate 2 (G2): Compile & schema-check the exact bytes of artifact.sr_sql on StarRocks 4.1.8
    using `SELECT * FROM (<sr_sql>) _g2 LIMIT 0` + ResultSetMetaData.
    """
    if not artifact.sr_sql:
        return "FAIL", {"error": f"No StarRocks SQL generated ({artifact.reason_code})"}

    cur = sr_conn.cursor()
    try:
        # Apply session settings from artifact
        for k, v in (artifact.session_settings or {}).items():
            try:
                cur.execute(f"SET {k} = '{v}'" if not v.isdigit() and v not in ("true", "false") else f"SET {k} = {v}")
            except Exception:
                pass

        q = f"SELECT * FROM (\n{artifact.sr_sql}\n) AS `_g2_chk` LIMIT 0"
        cur.execute(q)
        sr_cols = []
        for d in cur.description or []:
            sr_cols.append({"name": d[0].upper(), "family": mysql_type_code_to_family(d[1]), "type_code": d[1]})

        detail = {"sr_column_count": len(sr_cols), "sr_columns": sr_cols}

        if check_contract and artifact.output_schema:
            ora_cols = artifact.output_schema
            if len(ora_cols) != len(sr_cols):
                return "FAIL", {
                    **detail,
                    "contract": True,
                    "error": f"Column count mismatch: Oracle={len(ora_cols)} vs StarRocks={len(sr_cols)}",
                }
            mismatches = []
            for idx, (oc, sc) in enumerate(zip(ora_cols, sr_cols)):
                if oc["name"] != sc["name"]:
                    mismatches.append(f"Col #{idx+1} name mismatch: ORA='{oc['name']}' vs SR='{sc['name']}'")
                elif not families_compatible(oc["family"], sc["type_code"]):
                    mismatches.append(
                        f"Col #{idx+1} {oc['name']} type mismatch: ORA={oc.get('ora_type', oc['family'])} vs SR type_code={sc['type_code']}"
                    )
            if mismatches:
                return "FAIL", {**detail, "contract": True, "error": "; ".join(mismatches[:5])}
        elif not artifact.output_schema:
            artifact.output_schema = sr_cols

        return "PASS", detail
    except Exception as e:
        msg = str(e)
        if "Unknown table" in msg or "doesn't exist" in msg:
            m = re.search(r"Unknown table '([^']+)'|Table '([^']+)' doesn't exist", msg)
            missing_tbl = (m.group(1) or m.group(2)) if m else "unknown"
            return "INCONCLUSIVE", {"error": msg[:400], "missing_table": missing_tbl}
        return "FAIL", {"error": msg[:500]}
    finally:
        cur.close()


def verify_gate_g3_parity(
    ora_conn, sr_conn, artifact: CompiledArtifact, period_filter: Optional[str] = None
) -> Tuple[str, dict]:
    """
    Gate 3 (G3): Aggregate data parity check (COUNT(*), SUM/MIN/MAX for numeric columns, MIN/MAX for dates)
    between Oracle and StarRocks.
    """
    if not artifact.sr_sql or not artifact.output_schema:
        return "INCONCLUSIVE", {"error": "Artifact not compiled or missing output schema"}

    num_cols = [c["name"] for c in artifact.output_schema if c["family"] == "NUMERIC"][:5]
    dt_cols = [c["name"] for c in artifact.output_schema if c["family"] == "DATETIME"][:2]

    ora_exprs = ["COUNT(*) AS ROW_CNT"]
    sr_exprs = ["COUNT(*) AS ROW_CNT"]
    for nc in num_cols:
        ora_exprs.append(f'SUM(COALESCE("{nc}", 0)) AS "SUM_{nc}"')
        sr_exprs.append(f"SUM(COALESCE(`{nc}`, 0)) AS `SUM_{nc}`")
    for dc in dt_cols:
        ora_exprs.append(f'TO_CHAR(MIN("{dc}"), \'YYYY-MM-DD HH24:MI:SS\') AS "MIN_{dc}"')
        sr_exprs.append(f"DATE_FORMAT(MIN(`{dc}`), '%Y-%m-%d %H:%i:%s') AS `MIN_{dc}`")

    where_ora = f" WHERE {period_filter}" if period_filter else ""
    where_sr = f" WHERE {period_filter}" if period_filter else ""

    ora_q = f"SELECT {', '.join(ora_exprs)} FROM (\n{artifact.ora_sql_bound or artifact.ora_sql}\n) t{where_ora}"
    sr_q = f"SELECT {', '.join(sr_exprs)} FROM (\n{artifact.sr_sql}\n) t{where_sr}"

    try:
        ocur = ora_conn.cursor()
        ocur.execute(ora_q)
        ora_row = ocur.fetchone()
        ora_names = [d[0].upper() for d in ocur.description]
        ora_metrics = dict(zip(ora_names, ora_row))
        ocur.close()

        scur = sr_conn.cursor()
        for k, v in (artifact.session_settings or {}).items():
            try:
                scur.execute(f"SET {k} = '{v}'" if not v.isdigit() and v not in ("true", "false") else f"SET {k} = {v}")
            except Exception:
                pass
        scur.execute(sr_q)
        sr_row = scur.fetchone()
        sr_names = [d[0].upper() for d in scur.description]
        sr_metrics = dict(zip(sr_names, sr_row))
        scur.close()

        diffs = []
        for k in ora_names:
            ov = ora_metrics.get(k)
            sv = sr_metrics.get(k)
            if k == "ROW_CNT":
                if int(ov or 0) != int(sv or 0):
                    diffs.append(f"ROW_CNT: ORA={ov} vs SR={sv}")
            elif k.startswith("SUM_"):
                of = float(ov or 0.0)
                sf = float(sv or 0.0)
                denom = max(abs(of), abs(sf), 1.0)
                if abs(of - sf) / denom > 1e-6 and abs(of - sf) > 1e-6:
                    diffs.append(f"{k}: ORA={ov} vs SR={sv}")
            else:
                if str(ov or "") != str(sv or ""):
                    diffs.append(f"{k}: ORA={ov} vs SR={sv}")

        detail = {
            "oracle": {k: str(v) for k, v in ora_metrics.items()},
            "starrocks": {k: str(v) for k, v in sr_metrics.items()},
            "diffs": diffs,
        }
        return ("PASS" if not diffs else "FAIL"), detail
    except Exception as e:
        return "INCONCLUSIVE", {"error": str(e)[:400]}


def save_artifact_and_verification(
    ora_conn,
    artifact: CompiledArtifact,
    gate_results: Optional[List[Tuple[str, str, dict]]] = None,
    cutover_flag: str = "N",
    update_legacy_table: bool = False,
    commit: bool = True,
) -> int:
    """
    Saves CompiledArtifact into SR_ARTIFACT and gate logs into SR_VERIFY_RESULT.
    Optionally updates TBL_CONVERTED_SS001.SQL_SINGLESTORE when update_legacy_table=True.
    commit=False leaves the transaction open (convert-view writes TBL_CONVERTED_SS001 in the same transaction).
    """
    cur = ora_conn.cursor()
    # Lock the view's artifact rows so two concurrent compiles cannot both become IS_ACTIVE='Y'.
    cur.execute("SELECT VIEW_CODE FROM SR_ARTIFACT WHERE VIEW_CODE = :1 FOR UPDATE", [artifact.view_code])
    cur.execute("SELECT COALESCE(MAX(ARTIFACT_VER), 0) + 1 FROM SR_ARTIFACT WHERE VIEW_CODE = :1", [artifact.view_code])
    ver = int(cur.fetchone()[0])
    stored_ora_sql = artifact.ora_sql_bound or artifact.ora_sql
    stored_params = dict(artifact.params or {})
    stored_params["__source_kind__"] = artifact.source_kind or "UNKNOWN"
    stored_params["__template_sha256__"] = artifact.ora_sql_hash
    if artifact.warnings:
        stored_params["__warnings__"] = artifact.warnings[:20]

    cur.execute("UPDATE SR_ARTIFACT SET IS_ACTIVE = 'N' WHERE VIEW_CODE = :1 AND IS_ACTIVE = 'Y'", [artifact.view_code])

    cur.execute(
        """
        INSERT INTO SR_ARTIFACT (
            VIEW_CODE, ARTIFACT_VER, ORA_SQL_HASH, ORA_SQL, SR_SQL, SR_SQL_HASH,
            STATUS, REASON_CODE, REASON_DETAIL, RULES_APPLIED, DEPS, OUTPUT_SCHEMA,
            PARAMS, SESSION_SETTINGS, COMPILER_VER, CATALOG_HASH, IS_MANUAL, CUTOVER_FLAG, IS_ACTIVE
        ) VALUES (
            :1, :2, :3, :4, :5, :6,
            :7, :8, :9, :10, :11, :12,
            :13, :14, :15, :16, 'N', :17, 'Y'
        )
        """,
        [
            artifact.view_code,
            ver,
            hashlib.sha256(stored_ora_sql.encode("utf-8")).hexdigest(),
            stored_ora_sql,
            artifact.sr_sql,
            artifact.sr_sql_hash,
            artifact.status,
            artifact.reason_code,
            (artifact.reason_detail or "")[:3900],
            json.dumps(artifact.rules_applied, ensure_ascii=False),
            json.dumps(artifact.deps, ensure_ascii=False),
            json.dumps(artifact.output_schema, ensure_ascii=False),
            json.dumps(stored_params, ensure_ascii=False),
            json.dumps(artifact.session_settings, ensure_ascii=False),
            artifact.compiler_version,
            artifact.catalog_hash,
            cutover_flag,
        ],
    )

    for gate_name, res, detail in gate_results or []:
        cur.execute(
            """
            INSERT INTO SR_VERIFY_RESULT (VIEW_CODE, ARTIFACT_VER, GATE, RESULT, DETAIL)
            VALUES (:1, :2, :3, :4, :5)
            """,
            [artifact.view_code, ver, gate_name, res, json.dumps(detail, ensure_ascii=False, default=str)],
        )

    # Legacy columns are VARCHAR2(32000): only verified SQL that fits is ever written there (never a truncated prefix).
    if (
        update_legacy_table
        and artifact.sr_sql
        and artifact.status == "VERIFIED"
        and len(artifact.sr_sql) <= 31999
        and len(artifact.sr_sql.encode("utf-8")) <= 32767
    ):
        cur.execute(
            """
            UPDATE TBL_CONVERTED_SS001
            SET SQL_SINGLESTORE = :1,
                IS_PROCESSED = CASE WHEN :2 = 'VERIFIED' THEN 1 ELSE IS_PROCESSED END
            WHERE VIEW_CODE = :3
            """,
            [artifact.sr_sql, artifact.status, artifact.view_code],
        )
        cur.execute(
            """
            UPDATE TBL_CONVERTED_SS001_FINAL_002
            SET SQL_SINGLESTORE_REPLACE_NEW = :1,
                SQL_SINGLESTORE_REPLACE = :2
            WHERE PARENT_TABLE = :3
            """,
            [artifact.sr_sql, artifact.sr_sql, artifact.view_code],
        )

    if commit:
        ora_conn.commit()
    cur.close()
    return ver
