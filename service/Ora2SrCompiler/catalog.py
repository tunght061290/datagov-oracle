"""
L0 Source Data Contract & Unified Schema Catalog Loader (Oracle 204 + StarRocks 4.1.8).
"""
from __future__ import annotations

import decimal
import hashlib
import json
import os
import pickle
import re
import time
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Set, Tuple


def oracle_to_starrocks_type(
    ora_type: str,
    precision: Optional[int],
    scale: Optional[int],
    char_length: Optional[int] = None,
    data_length: Optional[int] = None,
    profiled_scale: Optional[int] = None,
) -> Tuple[str, str]:
    """
    L0 Unified Type Mapping Contract (PLAN_V2 Section 6.1).
    Returns (starrocks_type, decision_source).
    """
    t = (ora_type or "VARCHAR2").upper().strip()
    if t.startswith("TIMESTAMP"):
        return "DATETIME", "RULE"
    if t == "DATE":
        # Never map Oracle DATE to StarRocks DATE (which strips time)
        return "DATETIME", "RULE"
    if t in ("VARCHAR2", "NVARCHAR2", "CHAR", "NCHAR", "VARCHAR"):
        base_len = char_length or data_length or precision or 255
        safe_len = min(max(int(base_len) * 4, 64), 1048576)
        return f"VARCHAR({safe_len})", "RULE"
    if t in ("CLOB", "NCLOB", "LONG"):
        return "VARCHAR(1048576)", "RULE"
    if t in ("BLOB", "RAW", "LONG RAW"):
        return "VARBINARY", "RULE"
    if t in ("FLOAT", "BINARY_FLOAT", "BINARY_DOUBLE"):
        s = profiled_scale if profiled_scale is not None else 6
        return f"DECIMAL(38,{min(max(s, 0), 10)})", ("PROFILE" if profiled_scale is not None else "RULE")
    if t == "NUMBER":
        # Unconstrained NUMBER in Oracle has precision=None (or 0 in JDBC) and scale=None (or -127 in JDBC)
        if precision is None or precision == 0 or (scale is not None and scale < 0):
            if profiled_scale is not None:
                if profiled_scale == 0:
                    return "BIGINT", "PROFILE"
                s = min(max(int(profiled_scale), 1), 10)
                return f"DECIMAL(38,{s})", "PROFILE"
            return "DECIMAL(38,6)", "RULE"
        p = min(max(int(precision), 1), 38)
        s = int(scale) if scale is not None else 0
        if s <= 0:
            if p <= 9:
                return "INT", "RULE"
            if p <= 18:
                return "BIGINT", "RULE"
            return f"DECIMAL({p},0)", "RULE"
        s_clamped = min(max(s, 0), p)
        return f"DECIMAL({p},{s_clamped})", "RULE"
    return "VARCHAR(1048576)", "RULE"


def normalize_type_family(data_type: str) -> str:
    """Maps Oracle or StarRocks data type string into canonical family: DATETIME, NUMERIC, STRING."""
    dt = (data_type or "").upper()
    if any(k in dt for k in ("DATE", "TIME")):
        return "DATETIME"
    if any(k in dt for k in ("NUM", "DEC", "INT", "FLOAT", "DOUBLE", "REAL")):
        return "NUMERIC"
    return "STRING"


@dataclass
class Catalog:
    # TABLE_NAME -> COLUMN_NAME -> {"data_type": str, "family": str, "precision": int|None, "scale": int|None, "col_id": int}
    ora_columns: Dict[str, Dict[str, dict]] = field(default_factory=dict)
    # TABLE_NAME -> ordered list of COLUMN_NAME
    ora_col_order: Dict[str, List[str]] = field(default_factory=dict)
    # Physical base tables in Oracle
    ora_tables: Set[str] = field(default_factory=set)
    # Oracle views and their status ('VALID' / 'INVALID')
    ora_view_status: Dict[str, str] = field(default_factory=dict)
    # VIEW_CODE (upper) -> TBENGEN_xxx (upper)
    view_to_tbengen: Dict[str, str] = field(default_factory=dict)
    # TBENGEN_xxx (upper) -> VIEW_CODE (upper)
    tbengen_to_view: Dict[str, str] = field(default_factory=dict)
    # Dynamic system variables: "@@VAR@@" -> {"value": str, "data_type": str}
    dynamic_vars: Dict[str, dict] = field(default_factory=dict)
    # StarRocks existing tables in target schema (uppercase) -> real table_name on SR
    sr_tables: Dict[str, str] = field(default_factory=dict)
    # StarRocks columns: TABLE_NAME (upper) -> COL_NAME (upper) -> {"data_type": str, "family": str}
    sr_columns: Dict[str, Dict[str, dict]] = field(default_factory=dict)
    nls_params: Dict[str, str] = field(default_factory= dict)
    ora_timezone: str = "+07:00"
    target_schema: str = "vnptraw_daily"
    catalog_hash: str = "empty"

    def get_column_info(self, table_name: str, col_name: str) -> Optional[dict]:
        """Returns {"ora": <USER_TAB_COLUMNS row>|None, "sr": <information_schema row>|None} or None."""
        t = (table_name or "").upper()
        c = (col_name or "").upper()
        ora = self.ora_columns.get(t, {}).get(c)
        if ora is None:
            orig = self.tbengen_to_view.get(t)
            if orig:
                ora = self.ora_columns.get(orig, {}).get(c)
        sr = self.sr_columns.get(t, {}).get(c)
        if sr is None and t in self.view_to_tbengen:
            sr = self.sr_columns.get(self.view_to_tbengen[t], {}).get(c)
        if ora is None and sr is None:
            return None
        return {"ora": ora, "sr": sr}

    def has_column(self, table_name: str, col_name: str) -> bool:
        return self.get_column_info(table_name, col_name) is not None

    def get_column_family(self, table_name: str, col_name: str) -> Optional[str]:
        info = self.get_column_info(table_name, col_name)
        if info is None:
            return None
        # Oracle is the semantic source of truth; SR type is used only when Oracle metadata is absent.
        if info["ora"] is not None:
            return info["ora"]["family"]
        return info["sr"]["family"]

    def is_integer_column(self, table_name: str, col_name: str) -> bool:
        """True when the column holds integers on StarRocks, so CAST(x AS VARCHAR) prints like Oracle."""
        info = self.get_column_info(table_name, col_name)
        if info is None:
            return False
        sr = info["sr"]
        if sr is not None:
            dt = (sr.get("data_type") or "").lower()
            ct = (sr.get("column_type") or "").lower().replace(" ", "")
            if dt in ("tinyint", "smallint", "int", "integer", "bigint", "largeint"):
                return True
            return bool(re.fullmatch(r"decimal(v3)?(32|64|128)?\(\d+,0\)", ct))
        ora = info["ora"]
        if ora is not None and (ora.get("data_type") or "").upper() in ("NUMBER", "INTEGER"):
            return ora.get("precision") is not None and (ora.get("scale") or 0) == 0
        return False

    def compute_hash(self) -> str:
        h = hashlib.sha256()
        h.update(f"tables:{len(self.ora_tables)};cols:{len(self.ora_columns)};tbgen:{len(self.view_to_tbengen)};vars:{len(self.dynamic_vars)}".encode("utf-8"))
        h.update(json.dumps(sorted((k, v["value"]) for k, v in self.dynamic_vars.items()), ensure_ascii=False).encode("utf-8"))
        h.update(json.dumps(sorted(self.nls_params.items())).encode("utf-8"))
        self.catalog_hash = h.hexdigest()[:16]
        return self.catalog_hash


def load_catalog_from_db(ora_conn, sr_conn=None, target_schema: str = "vnptraw_daily", ss_conn=None) -> Catalog:
    cat = Catalog(target_schema=target_schema)
    cur = ora_conn.cursor()

    # 1. Base tables & views
    cur.execute("SELECT OBJECT_NAME, OBJECT_TYPE, STATUS FROM USER_OBJECTS WHERE OBJECT_TYPE IN ('TABLE', 'VIEW')")
    for name, otype, status in cur:
        uname = name.upper()
        if otype == "TABLE":
            cat.ora_tables.add(uname)
        elif otype == "VIEW":
            cat.ora_view_status[uname] = status

    # 2. Columns from USER_TAB_COLUMNS
    cur.execute("""
        SELECT TABLE_NAME, COLUMN_NAME, DATA_TYPE, DATA_PRECISION, DATA_SCALE,
               CHAR_USED, CHAR_LENGTH, DATA_LENGTH, COLUMN_ID
        FROM USER_TAB_COLUMNS
        ORDER BY TABLE_NAME, COLUMN_ID
    """)
    for tname, cname, dtype, prec, scale, cused, clen, dlen, cid in cur:
        ut = tname.upper()
        uc = cname.upper()
        if ut not in cat.ora_columns:
            cat.ora_columns[ut] = {}
            cat.ora_col_order[ut] = []
        cat.ora_columns[ut][uc] = {
            "data_type": dtype,
            "family": normalize_type_family(dtype),
            "precision": prec,
            "scale": scale,
            "char_used": cused,
            "char_length": clen,
            "data_length": dlen,
            "col_id": cid,
        }
        cat.ora_col_order[ut].append(uc)

    # 3. Legacy TBENGEN map cleared (v5 uses unified DM_*/RPT_* table names directly)
    refresh_tbengen_map(cur, cat)

    # 4. Dynamic variables (VW_TBL_KEYWORD_GROUP + PARTB_STATIC_ALLCODES + PARTB_STATIC_ALLCODES_PRO)
    #    Evaluated directly on StarRocks (zero SingleStore runtime dependency!)
    cat.dynamic_vars = load_dynamic_vars(cur, ss_conn=ss_conn, sr_conn=sr_conn)

    # 5. NLS & Timezone (SYSDATE follows the DB host clock, i.e. SYSTIMESTAMP's offset)
    try:
        cur.execute("SELECT PARAMETER, VALUE FROM NLS_DATABASE_PARAMETERS")
        cat.nls_params = {p: v for p, v in cur}
    except Exception:
        pass
    try:
        cur.execute("SELECT TO_CHAR(SYSTIMESTAMP, 'TZH:TZM') FROM DUAL")
        tz = cur.fetchone()[0]
        if tz and re.fullmatch(r"[+-]\d{2}:\d{2}", tz.strip()):
            cat.ora_timezone = tz.strip()
    except Exception:
        pass

    # 6. StarRocks schema
    if sr_conn is not None:
        scur = sr_conn.cursor()
        scur.execute(
            "SELECT TABLE_NAME, COLUMN_NAME, DATA_TYPE, COLUMN_TYPE FROM information_schema.columns WHERE TABLE_SCHEMA = %s",
            (target_schema,),
        )
        for tname, cname, dtype, ctype in scur.fetchall():
            ut = tname.upper()
            uc = cname.upper()
            cat.sr_tables[ut] = tname
            cat.sr_columns.setdefault(ut, {})[uc] = {
                "data_type": dtype,
                "column_type": ctype,
                "family": normalize_type_family(dtype),
            }

    cat.compute_hash()
    return cat


def refresh_tbengen_map(cur, cat: Catalog) -> None:
    """v5: TBENGEN_* tables are retired; all models use unified DM_*/RPT_* table names."""
    cat.view_to_tbengen.clear()
    cat.tbengen_to_view.clear()


# A function call or a time keyword makes a value an expression; a bare "(51, 61)" IN-list is still a literal.
_NON_LITERAL_RE = re.compile(r"[A-Za-z_$#]\s*\(|\b(SYSDATE|SYSTIMESTAMP|NOW|CURDATE|INTERVAL|SELECT|CASE)\b|@@", re.I)


def _is_literal(value: str) -> bool:
    """A dialect-neutral constant (20251101, '30/09/2025', 51) as opposed to an SQL expression."""
    return not _NON_LITERAL_RE.search(value or "")


def _expand(vars_: Dict[str, str], extra: Optional[Dict[str, str]] = None) -> Dict[str, str]:
    """Resolve nested @@X@@ references (up to 5 passes, like FN_STANDARD_SELECT001)."""
    out = dict(vars_)
    lookup = dict(extra or {})
    lookup.update(out)
    for _ in range(5):
        changed = False
        for k, val in list(out.items()):
            new_val = val
            for k2, v2 in lookup.items():
                if k2 != k and k2 in new_val:
                    new_val = new_val.replace(k2, v2)
            if new_val != val:
                out[k] = new_val
                lookup[k] = new_val
                changed = True
        if not changed:
            break
    return out


def _read_vars(cur, sql: str) -> Dict[str, str]:
    out: Dict[str, str] = {}
    try:
        cur.execute(sql)
        for lcode, lval in cur:
            if lcode and lval is not None:
                out[lcode.strip()] = str(lval)
    except Exception:
        pass
    return out


_DIGITS_RE = re.compile(r"-?\d+(\.\d+)?")


def _eval_oracle(cur, expr: str):
    """SELECT expr FROM DUAL -> Python value, or None when it does not evaluate."""
    try:
        cur.execute(f"SELECT {expr} FROM DUAL")
        return cur.fetchone()[0]
    except Exception:  # noqa: BLE001
        return None


def _norm_value(v) -> str:
    if v is None:
        return "NULL"
    if hasattr(v, "strftime"):
        return v.strftime("%Y-%m-%d %H:%M:%S")
    s = str(v).strip()
    try:
        f = float(s)
        return str(int(f)) if f == int(f) else repr(f)
    except ValueError:
        return s


def lake_expr_to_oracle(expr: str) -> str:
    """SingleStore/MySQL variable expression -> Oracle dialect (only the idioms used in PARTB_STATIC_ALLCODES_PRO).
    The result is never trusted blindly: load_dynamic_vars evaluates it on Oracle and compares with the lake value."""
    import sqlglot
    from sqlglot import exp

    unsigned = {exp.DataType.Type.UBIGINT, exp.DataType.Type.UINT, exp.DataType.Type.USMALLINT,
                exp.DataType.Type.UTINYINT, exp.DataType.Type.BIGINT, exp.DataType.Type.INT}

    def tf(n):
        if isinstance(n, exp.CurrentTimestamp) or (isinstance(n, exp.Anonymous) and str(n.this).upper() == "NOW"):
            return exp.column("SYSDATE")
        if isinstance(n, (exp.DateSub, exp.DateAdd)):
            unit = n.args.get("unit")
            u = (unit.name if unit is not None else "DAY").upper()
            amount = n.expression
            if isinstance(n, exp.DateSub):
                amount = exp.Neg(this=exp.Paren(this=amount))
            if u == "MONTH":
                return exp.Anonymous(this="ADD_MONTHS", expressions=[n.this, amount])
            if u == "YEAR":
                return exp.Anonymous(this="ADD_MONTHS", expressions=[n.this, exp.Mul(this=exp.Literal.number(12), expression=amount)])
            if u == "DAY":
                return exp.Add(this=n.this, expression=amount)
        if isinstance(n, exp.Cast) and n.to.this in unsigned:
            return exp.Anonymous(this="TO_NUMBER", expressions=[n.this])
        return n

    tree = sqlglot.parse_one(expr, read="mysql")
    for _ in range(5):  # a replaced node is not re-visited by transform(): repeat until stable
        before = tree.sql("oracle")
        tree = tree.transform(tf)
        if tree.sql("oracle") == before:
            break
    return _quote_format_digits(tree.sql("oracle"))


def _quote_format_digits(sql: str) -> str:
    """MySQL DATE_FORMAT(d, '%Y%m01') becomes TO_CHAR(d, 'YYYYMM01'); Oracle rejects bare digits in a format model
    (ORA-01821), they must be quoted text: 'YYYYMM"01"'. HH24 / HH12 / FF1-9 keep their digits."""
    def fix_fmt(fmt):
        out, i = [], 0
        while i < len(fmt):
            if fmt[i] == '"':                      # already quoted text: copy as is
                j = fmt.find('"', i + 1)
                j = len(fmt) - 1 if j < 0 else j
                out.append(fmt[i:j + 1])
                i = j + 1
                continue
            tok = _FMT_TOKEN_RE.match(fmt, i)
            if tok:
                out.append(tok.group(0))
                i = tok.end()
                continue
            if fmt[i].isdigit():
                j = i
                while j < len(fmt) and fmt[j].isdigit():
                    j += 1
                out.append('"' + fmt[i:j] + '"')
                i = j
                continue
            out.append(fmt[i])
            i += 1
        return "".join(out)

    # every TO_CHAR( ... , '<format>') whose last top-level argument is a string literal
    res, pos = [], 0
    for m in re.finditer(r"\bTO_CHAR\(", sql, re.I):
        if m.start() < pos:
            continue
        depth, j, quote, last_comma = 1, m.end(), False, None
        while j < len(sql) and depth:
            ch = sql[j]
            if quote:
                if ch == "'":
                    quote = False
            elif ch == "'":
                quote = True
            elif ch == "(":
                depth += 1
            elif ch == ")":
                depth -= 1
            elif ch == "," and depth == 1:
                last_comma = j
            j += 1
        if depth or last_comma is None:
            continue
        arg = sql[last_comma + 1:j - 1]
        lit = re.fullmatch(r"(\s*')([^']*)('\s*)", arg)
        if not lit:
            continue
        res.append(sql[pos:last_comma + 1] + lit.group(1) + fix_fmt(lit.group(2)) + lit.group(3) + ")")
        pos = j
    res.append(sql[pos:])
    return "".join(res)


# format-model elements that contain digits (everything else in a model is letters or punctuation)
_FMT_TOKEN_RE = re.compile(r"HH24|HH12|FF[1-9]|[A-Za-z]+", re.I)


def _eval_pro_topological(lake_cur, pro_map: Dict[str, str], is_starrocks: bool = True) -> Tuple[Dict[str, str], Dict[str, str]]:
    """Topologically evaluate PARTB_STATIC_ALLCODES_PRO expressions on StarRocks (or SS fallback).
    Returns (evaluated_values, errors) keyed by full token '@@VAR@@'."""
    if is_starrocks:
        try:
            lake_cur.execute("SET time_zone = '+07:00'")
        except Exception:
            pass
    # Normalize token keys to uppercase
    norm_pro = {k.strip().upper(): (v or "").strip() for k, v in pro_map.items() if k}
    evaluated: Dict[str, str] = {}
    errors: Dict[str, str] = {}
    tok_re = re.compile(r"@@([A-Za-z0-9_]+)@@")

    for _pass in range(8):
        progressed = False
        for tok, raw in sorted(norm_pro.items()):
            if tok in evaluated or tok in errors:
                continue
            deps = [f"@@{m.group(1).upper()}@@" for m in tok_re.finditer(raw)]
            # Wait if any dependency in norm_pro is not yet evaluated
            if any(d in norm_pro and d != tok and d not in evaluated and d not in errors for d in deps):
                continue
            if any(d in errors for d in deps):
                errors[tok] = "Upstream variable failed"
                progressed = True
                continue
            expr = raw
            for d in deps:
                if d in evaluated:
                    v = evaluated[d]
                    lit = v if re.fullmatch(r"-?\d+(\.\d+)?", v) else ("'" + v.replace("'", "''") + "'")
                    expr = re.sub(re.escape(d), lambda _m, rep=lit: rep, expr, flags=re.I)
            if not expr or (expr.startswith("(") and expr.endswith(")") and "," in expr) or _is_literal(expr):
                evaluated[tok] = expr.strip("'") if (len(expr) >= 2 and expr.startswith("'") and expr.endswith("'")) else expr
                progressed = True
                continue
            # Clean legacy MySQL/SingleStore casts if any remain
            eval_expr = re.sub(r"\bAS\s+UNSIGNED\b", "AS BIGINT", expr, flags=re.I)
            try:
                lake_cur.execute(f"SELECT ({eval_expr})")
                evaluated[tok] = _norm_value(lake_cur.fetchone()[0])
                progressed = True
            except Exception as e:  # noqa: BLE001
                errors[tok] = str(e).splitlines()[0][:180]
                progressed = True
        if not progressed:
            break
    return evaluated, errors


def load_dynamic_vars(cur, ss_conn=None, sr_conn=None) -> Dict[str, dict]:
    """@@VAR@@ -> {"value": <Oracle-dialect text to bind>, "kind": ..., "problem": None | str, "now": ...}.

    v5 Pure-StarRocks variable evaluation (zero SingleStore dependency):
      * PARTB_STATIC_ALLCODES_PRO holds StarRocks-native SQL expressions (or literals), evaluated topologically
        directly on StarRocks (sr_conn) so dynamic variables update automatically every day.
      * PARTB_STATIC_ALLCODES (+ VW_TBL_KEYWORD_GROUP) holds the matching Oracle-dialect expressions for compiler AST parsing.
      * Each variable's StarRocks-evaluated value is cross-checked against Oracle; if Oracle expression matches, it is bound
        dynamically; otherwise the live StarRocks-evaluated literal is bound cleanly (never fails closed on stale SS state).
    """
    ora = _read_vars(cur, "SELECT LOV_CODE, LOV_VALUE FROM VW_TBL_KEYWORD_GROUP WHERE LOV_CODE IS NOT NULL")
    ora.update(_read_vars(cur, "SELECT LOV_CODE, LOV_VALUE FROM PARTB_STATIC_ALLCODES WHERE PURPOSE_CODE = 'DYNAMIC_SYSTEMVAR' AND LOV_CODE IS NOT NULL"))
    pro = _read_vars(cur, "SELECT LOV_CODE, LOV_VALUE FROM PARTB_STATIC_ALLCODES_PRO WHERE PURPOSE_CODE = 'DYNAMIC_SYSTEMVAR' AND LOV_CODE IS NOT NULL")

    # Normalize keys to uppercase so case differences never cause misses
    ora = {k.strip().upper(): v for k, v in ora.items()}
    pro = {k.strip().upper(): v for k, v in pro.items()}

    ora_form: Dict[str, str] = {}
    for code in set(ora) | set(pro):
        if code in pro and _is_literal(pro[code]):
            ora_form[code] = pro[code].strip()
        elif code in ora:
            ora_form[code] = ora[code]
    lake_form = dict(ora)
    lake_form.update(pro)

    def expand(text: str, lookup: Dict[str, str]) -> str:
        for _ in range(6):
            new = text
            for k, v in lookup.items():
                if k in new:
                    new = new.replace(k, v)
            if new == text:
                break
            text = new
        return text

    # Prefer StarRocks (sr_conn) for evaluating PARTB_STATIC_ALLCODES_PRO; fall back to ss_conn only if sr_conn absent
    lake_conn = sr_conn if sr_conn is not None else ss_conn
    lake_is_sr = sr_conn is not None
    lake_vals: Dict[str, str] = {}
    lake_errs: Dict[str, str] = {}
    if lake_conn is not None:
        lcur = lake_conn.cursor()
        try:
            lake_vals, lake_errs = _eval_pro_topological(lcur, pro, is_starrocks=lake_is_sr)
        finally:
            try:
                lcur.close()
            except Exception:
                pass

    out: Dict[str, dict] = {}
    for code, pval in pro.items():
        if _is_literal(pval):
            val_s = pval.strip()
            out[code] = {"value": val_s, "kind": "LAKE_LITERAL", "now": val_s.strip("'"), "sr_expr": val_s, "problem": None}
            continue
        if code in lake_errs:
            out[code] = {"value": pval, "kind": "LAKE_EXPR", "sr_expr": pval,
                         "problem": f"{code}: biểu thức kho dữ liệu lỗi ({lake_errs[code]})"}
            continue
        if lake_conn is None:
            # Offline fallback when neither SR nor SS connection was supplied: trust Oracle expression if valid
            if code in ora and not _is_literal(ora[code]):
                cand_ora = expand(ora[code], ora_form)
                ev = _eval_oracle(cur, cand_ora)
                if ev is not None:
                    out[code] = {"value": cand_ora, "kind": "ORACLE_EXPR_VERIFIED", "now": _norm_value(ev), "sr_expr": pval, "problem": None}
                    ora_form[code] = cand_ora
                    continue
            out[code] = {"value": pval, "kind": "LAKE_EXPR", "sr_expr": pval,
                         "problem": f"{code}: chưa có kết nối kho dữ liệu để đánh giá biểu thức"}
            continue

        lake_val = lake_vals.get(code)
        if lake_val is None:
            out[code] = {"value": pval, "kind": "LAKE_EXPR", "sr_expr": pval,
                         "problem": f"{code}: không tính được giá trị trên StarRocks"}
            continue

        candidates = []
        if code in ora and not _is_literal(ora[code]):
            candidates.append(("STARROCKS_VERIFIED" if lake_is_sr else "ORACLE_EXPR_VERIFIED", expand(ora[code], ora_form)))
        try:
            lake_x = expand(pval, lake_form)
            candidates.append(("LAKE_EXPR_TRANSLATED", lake_expr_to_oracle(lake_x)))
        except Exception:  # noqa: BLE001
            pass

        chosen = None
        for kind, cand in candidates:
            try:
                cur.execute(f"SELECT {cand} FROM DUAL")
                ora_val = _norm_value(cur.fetchone()[0])
            except Exception:  # noqa: BLE001
                continue
            if ora_val == lake_val:
                chosen = (kind, cand)
                break

        if chosen:
            value, kind = chosen[1], chosen[0]
            if code in ora:
                frozen = _eval_oracle(cur, expand(ora[code], ora))
                bound = _eval_oracle(cur, value)
                if (frozen is not None and isinstance(frozen, (int, float, decimal.Decimal)) and not isinstance(frozen, bool)
                        and isinstance(bound, str) and _DIGITS_RE.fullmatch(bound.strip())):
                    value, kind = f"TO_NUMBER({value})", kind + "+TO_NUMBER"
            out[code] = {"value": value, "kind": kind, "now": lake_val, "sr_expr": pval, "problem": None}
            ora_form[code] = value
        else:
            # StarRocks evaluated cleanly -> bind the live StarRocks value directly (never block on Oracle syntax drift!)
            lit = lake_val if _DIGITS_RE.fullmatch(lake_val.strip()) else ("'" + lake_val.replace("'", "''") + "'")
            out[code] = {"value": lit, "kind": "STARROCKS_EVAL", "now": lake_val, "sr_expr": pval, "problem": None}
            ora_form[code] = lit

    for code, val in ora.items():
        if code not in out:
            exp_v = expand(val, ora_form)
            out[code] = {"value": exp_v, "kind": "ORACLE_ONLY", "problem": None}
    return out


def load_catalog_cached(
    ora_conn,
    sr_conn=None,
    target_schema: str = "vnptraw_daily",
    cache_path: Optional[str] = None,
    max_age_sec: int = 3600,
    ss_conn=None,
) -> Catalog:
    """Column metadata is cached (it is large and changes rarely); dynamic variables, the TBENGEN map
    and NLS/timezone are always re-read because they change often and drive correctness."""
    if cache_path and os.path.exists(cache_path) and (time.time() - os.path.getmtime(cache_path)) < max_age_sec:
        try:
            with open(cache_path, "rb") as fh:
                cat: Catalog = pickle.load(fh)
            if cat.target_schema == target_schema:
                cur = ora_conn.cursor()
                refresh_tbengen_map(cur, cat)
                cat.dynamic_vars = load_dynamic_vars(cur, ss_conn=ss_conn, sr_conn=sr_conn)
                try:
                    cur.execute("SELECT PARAMETER, VALUE FROM NLS_DATABASE_PARAMETERS")
                    cat.nls_params = {p: v for p, v in cur}
                except Exception:
                    pass
                cat.compute_hash()
                return cat
        except Exception:
            pass
    cat = load_catalog_from_db(ora_conn, sr_conn, target_schema, ss_conn)
    if cache_path:
        try:
            os.makedirs(os.path.dirname(cache_path) or ".", exist_ok=True)
            tmp = cache_path + ".tmp"
            with open(tmp, "wb") as fh:
                pickle.dump(cat, fh, protocol=pickle.HIGHEST_PROTOCOL)
            os.replace(tmp, cache_path)
        except Exception:
            pass
    return cat


def sync_src_type_contract(ora_conn, cat: Catalog) -> int:
    """
    Populates SRC_TYPE_CONTRACT on Oracle for all physical base tables in the catalog (L0 Contract).
    """
    cur = ora_conn.cursor()
    rows = []
    for tname in sorted(cat.ora_tables):
        if tname.startswith("TBENGEN_") or tname in ("SRC_TYPE_CONTRACT", "SR_ARTIFACT", "SR_VERIFY_RESULT"):
            continue
        for cname, info in cat.ora_columns.get(tname, {}).items():
            sr_type, decision = oracle_to_starrocks_type(
                info["data_type"],
                info["precision"],
                info["scale"],
                info["char_length"],
                info["data_length"],
            )
            ora_desc = info["data_type"]
            if info["precision"] is not None:
                ora_desc += f"({info['precision']},{info['scale'] or 0})"
            elif info["data_length"] is not None and info["data_type"] in ("VARCHAR2", "CHAR", "NVARCHAR2"):
                ora_desc += f"({info['data_length']})"
            rows.append((tname, cname, ora_desc, sr_type, decision))

    cur.execute("DELETE FROM SRC_TYPE_CONTRACT WHERE DECISION = 'RULE'")
    cur.executemany(
        """
        MERGE INTO SRC_TYPE_CONTRACT d
        USING (SELECT :1 AS TABLE_NAME, :2 AS COLUMN_NAME, :3 AS ORA_TYPE, :4 AS SR_TYPE, :5 AS DECISION FROM DUAL) s
        ON (d.TABLE_NAME = s.TABLE_NAME AND d.COLUMN_NAME = s.COLUMN_NAME)
        WHEN NOT MATCHED THEN
          INSERT (TABLE_NAME, COLUMN_NAME, ORA_TYPE, SR_TYPE, DECISION, UPDATED_AT)
          VALUES (s.TABLE_NAME, s.COLUMN_NAME, s.ORA_TYPE, s.SR_TYPE, s.DECISION, SYSTIMESTAMP)
        """,
        rows,
    )
    ora_conn.commit()
    return len(rows)
