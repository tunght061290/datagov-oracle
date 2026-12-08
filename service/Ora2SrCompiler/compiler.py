"""
L2 Fail-Closed Compiler: Oracle -> StarRocks 4.1.8 (PLAN_V2 Section 6.3).

Pipeline:
  1. Pre-process (q'[...]', @@VAR@@ parameter binding, strip hints, check forbidden syntax)
  2. Parse with OracleX dialect (preserving exact TRUNC, ROUND, TO_DATE, TO_CHAR arguments)
  3. Scope resolution (deps extraction, DUAL removal, TBENGEN mapping, CONNECT BY / ROWNUM lowering)
  4. Scope-aware type inference (catalog columns, derived tables, CTEs, aggregates, CASE/DECODE)
  5. Semantic rewrite rules (A1-A4, B1-B10, C1-C4, D1, E1-E4, F1-F2, G1, H1-H6, I1-I5)
  6. Fail-closed gates: residual date arithmetic, unlowered Oracle nodes, forbidden functions
  7. Generate StarRocks SQL (unsupported_level=RAISE, quoted identifiers, session settings)
  8. Self-check (re-parse with StarRocks dialect, size guard, SHA-256 artifact hashing)

v2.1 (audit 2026-11-18) — fixes for silent wrong results found in v2.0:
  * Oracle CONCAT(a,b) now has Oracle NULL semantics (was StarRocks CONCAT: NULL if any arg NULL).
  * Number -> string (||, CONCAT, TO_CHAR(n)) prints like Oracle ('1.5', not '1.500000').
  * DATE -> string without a mask uses NLS_DATE_FORMAT (DD-MON-RR), not '2026-11-18 00:00:00'.
  * TO_CHAR(n, numeric mask) fails closed (was CAST(n AS VARCHAR), mask silently dropped).
  * SUBSTR/TRIM/REPLACE/REGEXP_*/LPAD/TRANSLATE results: '' -> NULL (Oracle has no empty string).
  * Date arithmetic on derived columns, CTE columns, MAX/MIN, CASE/DECODE/GREATEST is now typed
    (was left as StarRocks numeric arithmetic: datetime - 1 = 20261118099999.0).
  * Any date +/- left after rewriting fails closed (B2-RESIDUAL-DATE-ARITH).
  * ROUND(date) -> nearest day; ROWNUM only lowered when it is a top-level conjunct without aggregation.
  * 'HH'/'HH12' -> '%h'; any untranslated letters in a date mask fail closed.
  * LISTAGG(DISTINCT ...) supported; Oracle 2-arg REPLACE supported.
  * Renamed TBENGEN tables keep the original name as alias (qualified columns stay valid).
"""
from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Set, Tuple

import sqlglot
from sqlglot import exp
from sqlglot.dialects.oracle import Oracle
from sqlglot.helper import seq_get
from sqlglot.transforms import eliminate_join_marks

from . import __version__
from .catalog import Catalog, _is_literal


# ==============================================================================
# Custom AST Nodes for Ambiguous Oracle Functions (Step 2: OracleX Dialect)
# ==============================================================================
class OraTrunc(exp.Func):
    arg_types = {"this": True, "unit": False}


class OraRound(exp.Func):
    arg_types = {"this": True, "decimals": False}


class OraToDate(exp.Func):
    arg_types = {"this": True, "format": False}


class OraToChar(exp.Func):
    arg_types = {"this": True, "format": False}


class OraNvl2(exp.Func):
    arg_types = {"this": True, "true_val": True, "false_val": True}


class OracleX(Oracle):
    class Parser(Oracle.Parser):
        FUNCTIONS = {
            **Oracle.Parser.FUNCTIONS,
            "TRUNC": lambda args: OraTrunc(this=seq_get(args, 0), unit=seq_get(args, 1)),
            "ROUND": lambda args: OraRound(this=seq_get(args, 0), decimals=seq_get(args, 1)),
            "TO_DATE": lambda args: OraToDate(this=seq_get(args, 0), format=seq_get(args, 1)),
            "TO_CHAR": lambda args: OraToChar(this=seq_get(args, 0), format=seq_get(args, 1)),
            "NVL2": lambda args: OraNvl2(
                this=seq_get(args, 0), true_val=seq_get(args, 1), false_val=seq_get(args, 2)
            ),
        }


# ==============================================================================
# Compiler Exceptions & Artifact Data Structure
# ==============================================================================
class CompileFailure(Exception):
    def __init__(self, reason_code: str, detail: str, status: str = "UNSUPPORTED"):
        super().__init__(f"[{reason_code}] {detail}")
        self.reason_code = reason_code
        self.detail = detail
        self.status = status


@dataclass
class CompiledArtifact:
    view_code: str
    ora_sql: str
    ora_sql_hash: str
    sr_sql: str = ""
    sr_sql_hash: str = ""
    status: str = "COMPILED"  # COMPILED, VERIFIED, FAILED, UNSUPPORTED, MANUAL
    reason_code: Optional[str] = None
    reason_detail: Optional[str] = None
    rules_applied: List[str] = field(default_factory=list)
    deps: List[str] = field(default_factory=list)
    output_schema: List[dict] = field(default_factory=list)
    params: Dict[str, str] = field(default_factory=dict)
    session_settings: Dict[str, str] = field(default_factory=dict)
    warnings: List[str] = field(default_factory=list)
    compiler_version: str = __version__
    catalog_hash: str = "empty"
    # Oracle SQL after @@VAR@@ binding: the exact text G1/G3 must run on Oracle.
    ora_sql_bound: str = ""
    # Where ora_sql came from: ORG_TEMPLATE (dynamic, @@VAR@@ kept), GEN (values frozen at generation), FINAL_SQL_CODE
    source_kind: str = ""


# ==============================================================================
# Regex & Format Tables
# ==============================================================================
QQUOTE_PATTERNS = [
    (re.compile(r"\b[nN]?[qQ]'\[(.*?)\]'"), 1),
    (re.compile(r"\b[nN]?[qQ]'\{(.*?)\}'"), 1),
    (re.compile(r"\b[nN]?[qQ]'<(.*?)>'"), 1),
    (re.compile(r"\b[nN]?[qQ]'\((.*?)\)'"), 1),
    (re.compile(r"\b[nN]?[qQ]'([!#|~^])(.*?)\1'"), 2),
]
HINT_RE = re.compile(r"/\*\+.*?\*/", re.DOTALL)
PARAM_RE = re.compile(r"(?P<quoted>'@@(?P<qname>[A-Za-z0-9_]+)@@')|(?P<bare>@@(?P<bname>[A-Za-z0-9_]+)@@)")
DBLINK_RE = re.compile(r"\b[A-Za-z_][A-Za-z0-9_$#]*@[A-Za-z_][A-Za-z0-9_.$#]*\b")
UNISTR_ESCAPE_RE = re.compile(r"\\([0-9A-Fa-f]{4})")
# Oracle numeric format model (TO_CHAR(n, '999,990.00'), 'FM00', ...): needs at least one 0/9 digit.
NUMERIC_MASK_RE = re.compile(r"^\s*(FM)?(?=[^']*[09])[09,.GDVXL$\s]+(MI|PR|S)?\s*$", re.I)

# StarRocks has no empty-string-is-NULL rule; Oracle numbers print without trailing zeros and with '.5' for 0.5.
NUM_STRIP_TRAILING = (r"(\.[0-9]*[1-9])0+$|\.0+$", r"\1")
NUM_STRIP_LEADING_ZERO = (r"^(-?)0\.", r"\1.")

# SR_ARTIFACT.SR_SQL is CLOB (executor.py, daily_runner.py, and StateInsertData.java all read CLOB directly
# when VW_TBL_CONVERTED_SS001.SQL_SINGLESTORE is NULL for >32KB SQL).
MAX_SR_SQL_CHARS = 2_000_000
MAX_SR_SQL_BYTES = 4_000_000

TRUNC_UNIT_MAP = {
    "DD": "day",
    "DDD": "day",
    "J": "day",
    "MM": "month",
    "MON": "month",
    "MONTH": "month",
    "RM": "month",
    "YYYY": "year",
    "YEAR": "year",
    "YY": "year",
    "Y": "year",
    "SYYYY": "year",
    "Q": "quarter",
    "IW": "week",
    "HH": "hour",
    "HH12": "hour",
    "HH24": "hour",
    "MI": "minute",
}

FORBIDDEN_ORACLE_FUNCS = {
    "DECODE",
    "NVL",
    "NVL2",
    "TO_NUMBER",
    "TO_CHAR",
    "TO_DATE",
    "SYSDATE",
    "SYSTIMESTAMP",
    "LISTAGG",
    "WM_CONCAT",
    "MONTHS_BETWEEN",
    "ADD_MONTHS",
    "RATIO_TO_REPORT",
    "MEDIAN",
    "NUMTODSINTERVAL",
    "NUMTOYMINTERVAL",
    "VALIDATE_CONVERSION",
    "SYS_CONNECT_BY_PATH",
    "CONNECT_BY_ROOT",
    "CONNECT_BY_ISLEAF",
    "UNISTR",
    "REGEXP_SUBSTR",
    "REGEXP_INSTR",
    "REGEXP_COUNT",
}

DATE_COLUMN_HINT_RE = re.compile(
    r"(^|_)(NGAY|DATE|DATETIME|TIME|TIMESTAMP|THOIGIAN|NGAY_BC|NGAY_TAO|NGAY_CN|CREATED_DATE|UPDATED_DATE|EFFECT_DATE|EXPIRE_DATE|START_DATE|END_DATE|ISSUE_DATE|BIRTH_DATE)($|_)",
    re.I,
)

DATETIME_ANON_FUNCS = {
    "ADD_MONTHS", "LAST_DAY", "TO_DATE", "TO_TIMESTAMP", "STR_TO_DATE", "MONTHS_ADD", "MONTHS_SUB", "NOW",
    "DATE_TRUNC", "DATE_ADD", "DATE_SUB", "DAYS_ADD", "DAYS_SUB", "YEARS_ADD", "YEARS_SUB", "HOURS_ADD",
    "HOURS_SUB", "MINUTES_ADD", "SECONDS_ADD", "DATE", "CURDATE", "NEXT_DAY", "NEW_TIME", "SYSDATE",
}
NUMERIC_ANON_FUNCS = {
    "TO_NUMBER", "MONTHS_BETWEEN", "MONTHS_DIFF", "DATEDIFF", "DAYS_DIFF", "HOURS_DIFF", "MINUTES_DIFF",
    "SECONDS_DIFF", "YEARS_DIFF", "MILLISECONDS_DIFF", "TIMESTAMPDIFF", "INSTR", "LOCATE", "ABS", "MOD",
    "POWER", "TRUNCATE", "ROUND", "CHAR_LENGTH", "LENGTH", "YEAR", "MONTH", "DAY", "DAYOFMONTH", "HOUR",
    "MINUTE", "SECOND", "QUARTER", "WEEK", "SIGN", "CEIL", "FLOOR", "SQRT", "ACOS", "ASIN", "COS", "SIN",
    "CALCULATE_DISTANCE", "IS_VALID_TOADO_VN", "FN_LAY_KC_2TOADO",
}
STRING_ANON_FUNCS = {
    "TO_CHAR", "DATE_FORMAT", "SUBSTR", "SUBSTRING", "REPLACE", "LPAD", "RPAD", "LISTAGG", "GROUP_CONCAT",
    "CONCAT_WS", "REGEXP_EXTRACT", "REGEXP_REPLACE", "INITCAP", "UPPER", "LOWER", "TRIM", "CHAR", "CHR",
}
INTEGER_ANON_FUNCS = {
    "LOCATE", "CHAR_LENGTH", "LENGTH", "YEAR", "MONTH", "DAY", "DAYOFMONTH", "HOUR", "MINUTE", "SECOND",
    "QUARTER", "WEEK", "DATEDIFF", "DAYS_DIFF", "HOURS_DIFF", "MINUTES_DIFF", "MONTHS_DIFF", "SECONDS_DIFF",
    "YEARS_DIFF", "MILLISECONDS_DIFF", "INSTR", "FLOOR", "CEIL", "CEILING",
}
INT_TYPES = {
    exp.DataType.Type.TINYINT, exp.DataType.Type.SMALLINT, exp.DataType.Type.INT,
    exp.DataType.Type.BIGINT, exp.DataType.Type.INT128,
}


def convert_oracle_date_format(ora_fmt: str) -> str:
    """
    Translates Oracle date format string to StarRocks DATE_FORMAT / STR_TO_DATE format string.
    Fails closed (CompileFailure) on anything it cannot translate exactly.
    """
    raw = ora_fmt.strip()
    # Normalize spaces around colons like '%Y%m%d %H : %M : %S' or 'YYYYMMDD HH24 : MI : SS'
    raw = re.sub(r"\s*:\s*", ":", raw)
    # Remove fractional seconds .FF / .FF3 if at end
    raw = re.sub(r"\.[fF]{1,9}\b", "", raw)

    # Already in % format (pre-converted SQL in TBL_CONVERTED_SS001)
    if "%" in raw:
        fixed = re.sub(r"%H:%M:%S", "%H:%i:%s", raw)
        fixed = re.sub(r"%H%M%S", "%H%i%s", fixed)
        fixed = re.sub(r"yyyy%mdd", "%Y%m%d", fixed, flags=re.I)
        if "CONCAT(" in fixed.upper():
            raise CompileFailure("UNSUPPORTED_DATE_FMT", f"Corrupted date format literal: {ora_fmt}")
        return fixed

    # Handle Oracle quoted literal text inside date masks (e.g. 'YYYYMM"01"', 'YYYY-MM-DD"T"HH24:MI:SS')
    quoted_spans: List[str] = []
    if '"' in raw:
        def _stash_q(m):
            inner = m.group(1)
            if "%" in inner:
                raise CompileFailure("UNSUPPORTED_DATE_FMT", f"Quoted literal text in date format '{ora_fmt}'")
            idx = len(quoted_spans)
            quoted_spans.append(inner)
            return f"\x00{idx}\x00"
        raw = re.sub(r'"([^"]*)"', _stash_q, raw)
        if '"' in raw:
            raise CompileFailure("UNSUPPORTED_DATE_FMT", f"Unmatched quote in date format '{ora_fmt}'")

    upper = raw.upper()
    for bad in ("FM", "TH", "SP", "FX", "RRRR", "RR", "MON", "MONTH", "DY", "DAY", "DDD", "WW", "IW", "TZH",
                "TZM", "AM", "PM", "A.M.", "P.M."):
        if re.search(rf"\b{re.escape(bad)}\b", upper) or (bad in ("FM", "TH", "SP") and bad in upper):
            raise CompileFailure("UNSUPPORTED_DATE_FMT", f"Unsupported Oracle date format token '{bad}' in '{ora_fmt}'")

    # Ordered token replacement (longest first). Oracle masks are case-insensitive.
    out = raw
    replacements = [
        ("YYYY", "%Y"),
        ("YY", "%y"),
        ("MM", "%m"),
        ("DD", "%d"),
        ("HH24", "%H"),
        ("HH12", "%h"),
        ("HH", "%h"),  # Oracle HH = hour of day 1-12
        ("MI", "%i"),
        ("SS", "%s"),
    ]
    for k, v in replacements:
        out = re.sub(k, v, out, flags=re.I)
    leftover = re.sub(r"%[A-Za-z]|\x00\d+\x00", "", out)
    if re.search(r"[A-Za-z]", leftover):
        raise CompileFailure("UNSUPPORTED_DATE_FMT", f"Untranslated token in Oracle date format '{ora_fmt}' -> '{out}'")
    for idx, inner in enumerate(quoted_spans):
        out = out.replace(f"\x00{idx}\x00", inner)
    return out


# ==============================================================================
# Step 1: Pre-processing
# ==============================================================================
def preprocess_oracle_sql(
    sql: str, catalog: Catalog, rules: Set[str], params_bound: Dict[str, str]
) -> str:
    text = sql.strip()
    if text.endswith(";"):
        text = text[:-1].strip()

    # 1a. q'[...]' quote literals
    for rx, grp in QQUOTE_PATTERNS:
        if rx.search(text):
            rules.add("PRE-QQUOTE")
            text = rx.sub(lambda m: "'" + m.group(grp).replace("'", "''") + "'", text)

    # 1b. Strip Oracle optimizer hints /*+ ... */
    if HINT_RE.search(text):
        rules.add("I3-HINT")
        text = HINT_RE.sub("", text)

    # 1c. Bind @@VAR@@ parameters from catalog.dynamic_vars (current values, not the values frozen at generation)
    def _replace_param(m: re.Match) -> str:
        is_quoted = m.group("quoted") is not None
        vname = (m.group("qname") if is_quoted else m.group("bname") or "").upper()
        token = f"@@{vname}@@"
        rules.add("I5")
        if token not in catalog.dynamic_vars:
            raise CompileFailure("UNBOUND_PARAMETER", f"Dynamic variable {token} not found in PARTB_STATIC_ALLCODES(_PRO)")
        info = catalog.dynamic_vars[token]
        if info.get("problem"):
            raise CompileFailure("DYNAMIC_VAR_UNVERIFIED", str(info["problem"])[:500])
        val = str(info["value"]).strip()
        params_bound[token] = val
        if is_quoted:
            if _is_literal(val):
                return "'" + val.strip("'") + "'"
            # '@@X@@' whose value is an expression producing the text (e.g. TO_CHAR(SYSDATE - 1, 'DD/MM/YYYY')):
            # the quotes belong to the old literal form, the expression replaces the whole literal.
            rules.add("I5-EXPR")
            return _wrap_var_parens(val)
        return _wrap_var_parens(val) if not _is_literal(val) else val

    if "@@" in text:
        text = _bind_params_quote_aware(text, _replace_param, catalog, rules, params_bound)
        rem = PARAM_RE.search(strip_sql_comments(text))
        if rem:
            raise CompileFailure("UNBOUND_PARAMETER", f"Unresolved nested dynamic variable {rem.group(0)}")

    # 1d. Check for DB links (@dblink outside string literals & comments)
    stripped_strings = re.sub(r"'[^']*'", "''", strip_sql_comments(text))
    if DBLINK_RE.search(stripped_strings):
        raise CompileFailure("I3-DBLINK", "Database link (@dblink) is not supported in StarRocks")

    # 1e. Check for TABLE PARTITION (...) syntax outside OVER (PARTITION BY ...)
    no_window = re.sub(r"\bOVER\s*\([^)]*\)", "", stripped_strings, flags=re.I)
    if re.search(r"\bPARTITION\s*\(", no_window, re.I):
        raise CompileFailure("I3-PARTITION-CLAUSE", "Oracle table PARTITION(...) clause is not supported")

    return text


_BARE_PARAM_RE = re.compile(r"@@([A-Za-z0-9_]+)@@")


def strip_sql_comments(text: str) -> str:
    """Replace -- and /* */ SQL comments with spaces while preserving quotes, newlines, and character offsets."""
    if not text or ("--" not in text and "/*" not in text):
        return text or ""
    out: List[str] = []
    i, n = 0, len(text)
    while i < n:
        ch = text[i]
        # Single-quoted string literal ('...' with '' escape)
        if ch == "'":
            j = i + 1
            while j < n:
                if text[j] == "'":
                    if j + 1 < n and text[j + 1] == "'":
                        j += 2
                        continue
                    j += 1
                    break
                j += 1
            out.append(text[i:j])
            i = j
            continue
        # Double-quoted identifier ("..." with "" escape)
        if ch == '"':
            j = i + 1
            while j < n:
                if text[j] == '"':
                    if j + 1 < n and text[j + 1] == '"':
                        j += 2
                        continue
                    j += 1
                    break
                j += 1
            out.append(text[i:j])
            i = j
            continue
        # Line comment: -- ...\n
        if ch == "-" and i + 1 < n and text[i + 1] == "-":
            j = text.find("\n", i + 2)
            if j == -1:
                out.append(" " * (n - i))
                break
            out.append(" " * (j - i))
            out.append("\n")
            i = j + 1
            continue
        # Block comment: /* ... */
        if ch == "/" and i + 1 < n and text[i + 1] == "*":
            j = text.find("*/", i + 2)
            end = n if j == -1 else j + 2
            out.append("".join("\n" if c == "\n" else " " for c in text[i:end]))
            i = end
            continue
        out.append(ch)
        i += 1
    return "".join(out)


def _wrap_var_parens(val: str) -> str:
    """Wrap expression in () unless it is already wrapped by one single balanced outer (...) pair (e.g. IN @@KW_LIST@@)."""
    s = val.strip()
    if s.startswith("(") and s.endswith(")"):
        depth = 0
        for idx, ch in enumerate(s):
            if ch == "(":
                depth += 1
            elif ch == ")":
                depth -= 1
                if depth == 0 and idx < len(s) - 1:
                    return f"({s})"
        if depth == 0:
            return s
    return f"({s})"


def _bind_params_quote_aware(text: str, replace_param, catalog: Catalog, rules: Set[str], params_bound: Dict[str, str]) -> str:
    """Bind @@VAR@@ knowing whether each occurrence sits inside a comment or string literal.

    * -- ... and /* ... */ comments          -> copied verbatim (never bound or flagged)
    * '@@X@@' (the whole literal)            -> replace_param (literal value re-quoted, expression unquoted)
    * '... @@X@@ ...' (part of a literal)    -> literal value: spliced into the text;
                                                expression: '...' || (expr) || '...'
    * @@X@@ outside literals                 -> replace_param
    """
    out: List[str] = []
    i, n = 0, len(text)
    while i < n:
        ch = text[i]
        # Skip -- line comments verbatim
        if ch == "-" and i + 1 < n and text[i + 1] == "-":
            j = text.find("\n", i + 2)
            if j == -1:
                out.append(text[i:])
                break
            out.append(text[i:j + 1])
            i = j + 1
            continue
        # Skip /* ... */ block comments verbatim
        if ch == "/" and i + 1 < n and text[i + 1] == "*":
            j = text.find("*/", i + 2)
            end = n if j == -1 else j + 2
            out.append(text[i:end])
            i = end
            continue
        if ch != "'":
            m = PARAM_RE.match(text, i)
            if m and m.group("bare"):
                bound = replace_param(m)
                i = m.end()
                # @@THANG@@01 (placeholder glued to a suffix): text concatenation, like the legacy
                # "Tầng 0" normalisation TO_DATE(CONCAT(@@X@@, '01'), ...)
                g = re.match(r"[0-9A-Za-z_]+", text[i:])
                if g:
                    if bound.startswith("("):
                        rules.add("I5-GLUED")
                        bound = f"({bound} || '{g.group(0)}')"
                    else:
                        bound = bound + g.group(0)
                    i += g.end()
                out.append(bound)
                continue
            out.append(ch)
            i += 1
            continue
        # string literal: find its end ('' is an escaped quote)
        j = i + 1
        while j < n:
            if text[j] == "'":
                if j + 1 < n and text[j + 1] == "'":
                    j += 2
                    continue
                break
            j += 1
        lit = text[i: j + 1]
        body = text[i + 1: j]
        if "@@" not in body:
            out.append(lit)
        elif _BARE_PARAM_RE.fullmatch(body):
            out.append(replace_param(PARAM_RE.match(lit)))
        else:
            pieces: List[str] = []
            pos = 0
            for pm in _BARE_PARAM_RE.finditer(body):
                token = f"@@{pm.group(1).upper()}@@"
                if token not in catalog.dynamic_vars:
                    raise CompileFailure("UNBOUND_PARAMETER", f"Dynamic variable {token} not found in PARTB_STATIC_ALLCODES(_PRO)")
                info = catalog.dynamic_vars[token]
                if info.get("problem"):
                    raise CompileFailure("DYNAMIC_VAR_UNVERIFIED", str(info["problem"])[:500])
                val = str(info["value"]).strip()
                params_bound[token] = val
                rules.add("I5")
                prefix = body[pos: pm.start()]
                if _is_literal(val):
                    pieces.append(("text", prefix + val.strip("'").replace("'", "''")))
                else:
                    rules.add("I5-EXPR")
                    pieces.append(("text", prefix))
                    pieces.append(("expr", f"({val})"))
                pos = pm.end()
            pieces.append(("text", body[pos:]))
            # merge adjacent text pieces, then join with ||
            merged: List[Tuple[str, str]] = []
            for kind, v in pieces:
                if merged and kind == "text" and merged[-1][0] == "text":
                    merged[-1] = ("text", merged[-1][1] + v)
                else:
                    merged.append((kind, v))
            parts = [f"'{v}'" if kind == "text" else v for kind, v in merged if not (kind == "text" and v == "")]
            out.append(parts[0] if len(parts) == 1 else "(" + " || ".join(parts) + ")")
        i = j + 1
    return "".join(out)


# ==============================================================================
# Step 4: Scope-Aware Type Inference
# ==============================================================================
def build_scope_alias_map(tree: exp.Expression, catalog: Catalog) -> Dict[str, str]:
    """Maps table alias (upper) -> table/view name (upper) across the query (pre-rename names)."""
    alias_map: Dict[str, str] = {}
    for tbl in tree.find_all(exp.Table):
        tname = tbl.name.upper()
        alias = tbl.alias.upper() if tbl.alias else tname
        alias_map[alias] = tname
        alias_map[tname] = tname
    return alias_map


def _first_select(node: Optional[exp.Expression]) -> Optional[exp.Select]:
    seen = 0
    while node is not None and seen < 20:
        seen += 1
        if isinstance(node, exp.Select):
            return node
        if isinstance(node, (exp.Subquery, exp.Paren)):
            node = node.this
        elif isinstance(node, exp.SetOperation):
            node = node.this
        else:
            return None
    return None


def _ancestor_selects(node: exp.Expression):
    p = node.parent
    while p is not None:
        if isinstance(p, exp.Select):
            yield p
        p = p.parent


class TypeEnv:
    """Resolves the type family (DATETIME / NUMERIC / STRING / UNKNOWN) of expressions, following
    column references through table aliases, derived tables, CTEs and SELECT * expansion."""

    MAX_DEPTH = 30

    def __init__(self, tree: exp.Expression, catalog: Catalog):
        self.catalog = catalog
        self.cte_map: Dict[str, Optional[exp.Select]] = {}
        for cte in tree.find_all(exp.CTE):
            if cte.alias:
                self.cte_map[cte.alias.upper()] = _first_select(cte.this)
        self.alias_map: Dict[str, str] = {}
        for tbl in tree.find_all(exp.Table):
            tname = tbl.name.upper()
            if tname in self.cte_map:
                continue
            alias = (tbl.alias or tbl.name).upper()
            self.alias_map[alias] = tname
            self.alias_map.setdefault(tname, tname)

    # ---------------- scope ----------------
    def sources(self, sel: exp.Select) -> List[Tuple[str, str, object]]:
        items: List[exp.Expression] = []
        frm = sel.args.get("from_")
        if frm is not None and frm.this is not None:
            items.append(frm.this)
        for j in sel.args.get("joins") or []:
            if j.this is not None:
                items.append(j.this)
        out: List[Tuple[str, str, object]] = []
        for it in items:
            if isinstance(it, exp.Table):
                name = it.name.upper()
                alias = (it.alias or it.name).upper()
                if name in self.cte_map:
                    out.append((alias, "derived", self.cte_map[name]))
                else:
                    out.append((alias, "table", name))
            elif isinstance(it, exp.Subquery):
                out.append(((it.alias or "").upper(), "derived", _first_select(it.this)))
        return out

    def _resolve_in_source(self, kind: str, target, cname: str, depth: int):
        if depth > self.MAX_DEPTH:
            return None
        if kind == "table":
            return ("table", target, cname) if self.catalog.has_column(target, cname) else None
        sel: Optional[exp.Select] = target
        if sel is None:
            return None
        for proj in sel.expressions:
            if isinstance(proj, exp.Star) or (isinstance(proj, exp.Column) and isinstance(proj.this, exp.Star)):
                continue
            if (proj.alias_or_name or "").upper() == cname:
                return ("expr", proj.this if isinstance(proj, exp.Alias) else proj)
        for proj in sel.expressions:
            if isinstance(proj, exp.Star):
                for _a, k2, t2 in self.sources(sel):
                    r = self._resolve_in_source(k2, t2, cname, depth + 1)
                    if r is not None:
                        return r
            elif isinstance(proj, exp.Column) and isinstance(proj.this, exp.Star):
                ta = (proj.table or "").upper()
                for a2, k2, t2 in self.sources(sel):
                    if a2 == ta:
                        r = self._resolve_in_source(k2, t2, cname, depth + 1)
                        if r is not None:
                            return r
        return None

    def resolve_column(self, col: exp.Column, depth: int = 0):
        cname = col.name.upper()
        t = (col.table or "").upper()
        for sel in _ancestor_selects(col):
            srcs = self.sources(sel)
            if t:
                for alias, kind, target in srcs:
                    if alias == t:
                        return self._resolve_in_source(kind, target, cname, depth + 1)
            else:
                hits = [r for r in (self._resolve_in_source(k, tg, cname, depth + 1) for _a, k, tg in srcs) if r]
                if len(hits) == 1:
                    return hits[0]
                if len(hits) > 1:
                    return None  # ambiguous in this scope
        if t and t in self.alias_map:
            tname = self.alias_map[t]
            if self.catalog.has_column(tname, cname):
                return ("table", tname, cname)
        return None

    # ---------------- families ----------------
    def family(self, node: Optional[exp.Expression], depth: int = 0) -> str:
        if node is None or depth > self.MAX_DEPTH:
            return "UNKNOWN"
        d = depth + 1
        if isinstance(node, (exp.Paren, exp.Nullif, exp.Window, exp.Alias)):
            return self.family(node.this, d)
        if isinstance(node, exp.Literal):
            return "STRING" if node.is_string else "NUMERIC"
        if isinstance(node, (exp.Null, exp.Boolean)):
            return "UNKNOWN"
        if isinstance(node, exp.Interval):
            return "UNKNOWN"
        if isinstance(node, exp.Column):
            return self._column_family(node, d)
        if isinstance(node, exp.Subquery):
            sel = _first_select(node.this)
            if sel is not None and sel.expressions:
                return self.family(sel.expressions[0], d)
            return "UNKNOWN"
        if isinstance(node, (exp.CurrentTimestamp, exp.CurrentDate, OraToDate, exp.StrToDate, exp.StrToTime,
                             exp.DateAdd, exp.DateSub, exp.LastDay, exp.DateTrunc, exp.TimestampTrunc,
                             exp.NextDay, exp.Date, exp.TsOrDsToDate, exp.TsOrDsToTimestamp)):
            return "DATETIME"
        if isinstance(node, OraTrunc):
            unit = node.args.get("unit")
            if unit is not None:
                if isinstance(unit, exp.Literal) and unit.is_string:
                    return "DATETIME"
                return "NUMERIC"
            inner = self.family(node.this, d)
            return inner if inner in ("DATETIME", "NUMERIC") else "UNKNOWN"
        if isinstance(node, OraRound):
            inner = self.family(node.this, d)
            return inner if inner in ("DATETIME", "NUMERIC") else "NUMERIC"
        if isinstance(node, (OraToChar, exp.ToChar, exp.TimeToStr, exp.Concat, exp.ConcatWs, exp.DPipe,
                             exp.Substring, exp.Trim, exp.Upper, exp.Lower, exp.Replace, exp.RegexpReplace,
                             exp.Pad, exp.Translate, exp.Initcap, exp.GroupConcat)):
            return "STRING"
        if isinstance(node, (exp.Sum, exp.Count, exp.Avg, exp.Length, exp.StrPosition, exp.Round, exp.Neg,
                             exp.Div, exp.Mul, exp.Mod, exp.Pow, exp.Abs, exp.Ceil, exp.Floor, exp.Extract,
                             exp.Year, exp.Month, exp.Day, exp.RowNumber, exp.Rank, exp.DenseRank, exp.Stddev,
                             exp.Variance, exp.DateDiff, exp.TimestampDiff)):
            return "NUMERIC"
        if isinstance(node, exp.Cast):
            dtype = node.to.sql("oracle").upper()
            if "DATE" in dtype or "TIME" in dtype:
                return "DATETIME"
            if any(k in dtype for k in ("NUM", "DEC", "INT", "FLOAT", "DOUBLE")):
                return "NUMERIC"
            return "STRING"
        if isinstance(node, (exp.Max, exp.Min, exp.AnyValue, exp.First, exp.Last, exp.FirstValue,
                             exp.LastValue, exp.Lag, exp.Lead)):
            return self.family(node.this, d)
        candidates: List[Optional[exp.Expression]] = []
        if isinstance(node, exp.Case):
            candidates = [i.args.get("true") for i in node.args.get("ifs") or []] + [node.args.get("default")]
        elif isinstance(node, exp.If):
            candidates = [node.args.get("true"), node.args.get("false")]
        elif isinstance(node, OraNvl2):
            candidates = [node.args.get("true_val"), node.args.get("false_val")]
        elif isinstance(node, exp.DecodeCase):
            ex = list(node.expressions)
            candidates = ex[2::2] + ([ex[-1]] if (len(ex) - 1) % 2 == 1 else [])
        elif isinstance(node, (exp.Coalesce, exp.Greatest, exp.Least)):
            candidates = [node.this] + list(node.expressions)
        if candidates:
            for child in candidates:
                fam = self.family(child, d)
                if fam != "UNKNOWN":
                    return fam
            return "UNKNOWN"
        if isinstance(node, exp.Anonymous):
            fn = str(node.this).upper()
            if fn in DATETIME_ANON_FUNCS:
                return "DATETIME"
            if fn in NUMERIC_ANON_FUNCS:
                return "NUMERIC"
            if fn in STRING_ANON_FUNCS:
                return "STRING"
            if fn in ("NVL", "FIRST_VALUE", "LAST_VALUE", "LAG", "LEAD", "IFNULL") and node.expressions:
                return self.family(node.expressions[0], d)
            return "UNKNOWN"
        if isinstance(node, exp.Sub):
            if isinstance(node.expression, exp.Interval):
                return "DATETIME"
            lf = self.family(node.this, d)
            rf = self.family(node.expression, d)
            if lf == "DATETIME" and rf == "DATETIME":
                return "NUMERIC"
            if lf == "DATETIME":
                return "DATETIME"
            if lf == "NUMERIC" and rf == "NUMERIC":
                return "NUMERIC"
            return "UNKNOWN"
        if isinstance(node, exp.Add):
            if isinstance(node.expression, exp.Interval) or isinstance(node.this, exp.Interval):
                return "DATETIME"
            lf = self.family(node.this, d)
            rf = self.family(node.expression, d)
            if "DATETIME" in (lf, rf):
                return "DATETIME"
            if lf == "NUMERIC" and rf == "NUMERIC":
                return "NUMERIC"
            return "UNKNOWN"
        return "UNKNOWN"

    def _column_family(self, col: exp.Column, depth: int) -> str:
        cname = col.name.upper()
        if not col.table:
            if cname in ("SYSDATE", "SYSTIMESTAMP", "CURRENT_DATE", "CURRENT_TIMESTAMP"):
                return "DATETIME"
            if cname in ("ROWNUM", "LEVEL"):
                return "NUMERIC"
        r = self.resolve_column(col, depth)
        if r is not None:
            if r[0] == "table":
                fam = self.catalog.get_column_family(r[1], r[2])
                if fam:
                    return fam
            else:
                fam = self.family(r[1], depth + 1)
                if fam != "UNKNOWN":
                    return fam
        # Fallback: unique family across all referenced physical tables
        found = set()
        for tbl_name in set(self.alias_map.values()):
            fam = self.catalog.get_column_family(tbl_name, cname)
            if fam:
                found.add(fam)
        if len(found) == 1:
            return next(iter(found))
        if DATE_COLUMN_HINT_RE.search(cname) and not found:
            return "DATETIME"
        return "UNKNOWN"

    # ---------------- integer-ness (for exact number -> string printing) ----------------
    def is_integer(self, node: Optional[exp.Expression], depth: int = 0) -> bool:
        if node is None or depth > self.MAX_DEPTH:
            return False
        d = depth + 1
        if isinstance(node, (exp.Paren, exp.Neg, exp.Window, exp.Alias)):
            return self.is_integer(node.this, d)
        if isinstance(node, exp.Literal):
            return (not node.is_string) and re.fullmatch(r"\d+", str(node.this)) is not None
        if isinstance(node, exp.Column):
            r = self.resolve_column(node, d)
            if r is None:
                return False
            if r[0] == "table":
                return self.catalog.is_integer_column(r[1], r[2])
            return self.is_integer(r[1], d)
        if isinstance(node, exp.Cast):
            to = node.to
            if to.this in INT_TYPES:
                return True
            if to.this == exp.DataType.Type.DECIMAL and len(to.expressions) == 2:
                return str(to.expressions[1].this.this if hasattr(to.expressions[1].this, "this") else to.expressions[1].this) == "0"
            return False
        if isinstance(node, (exp.Count, exp.RowNumber, exp.Rank, exp.DenseRank, exp.Length, exp.StrPosition,
                             exp.Extract, exp.Year, exp.Month, exp.Day, exp.Floor, exp.Ceil)):
            return True
        if isinstance(node, (exp.Sum, exp.Max, exp.Min, exp.Abs)):
            return self.is_integer(node.this, d)
        if isinstance(node, (exp.Add, exp.Sub, exp.Mul)):
            return self.is_integer(node.this, d) and self.is_integer(node.expression, d)
        if isinstance(node, exp.Case):
            branches = [i.args.get("true") for i in node.args.get("ifs") or []] + [node.args.get("default")]
            branches = [b for b in branches if b is not None and not isinstance(b, exp.Null)]
            return bool(branches) and all(self.is_integer(b, d) for b in branches)
        if isinstance(node, exp.Coalesce):
            branches = [node.this] + list(node.expressions)
            return all(self.is_integer(b, d) for b in branches if not isinstance(b, exp.Null))
        if isinstance(node, OraRound):
            dec = node.args.get("decimals")
            return dec is None or (isinstance(dec, exp.Literal) and str(dec.this) == "0")
        if isinstance(node, exp.Anonymous):
            fn = str(node.this).upper()
            if fn in INTEGER_ANON_FUNCS:
                return True
            if fn in ("ROUND", "TRUNCATE"):
                return len(node.expressions) == 1 or (
                    isinstance(node.expressions[1], exp.Literal) and str(node.expressions[1].this) == "0"
                )
        return False


# ==============================================================================
# Small AST builders
# ==============================================================================
def _anon(name: str, *args: exp.Expression) -> exp.Anonymous:
    return exp.Anonymous(this=name, expressions=list(args))


def _nullif_empty(node: exp.Expression) -> exp.Expression:
    """Oracle has no empty string: any function that can return '' must return NULL instead."""
    if isinstance(node, exp.Nullif):
        return node
    return exp.Nullif(this=node, expression=exp.Literal.string(""))


def _is_empty_literal(n: exp.Expression) -> bool:
    return isinstance(n, exp.Literal) and n.is_string and n.this == ""


def _is_a3_output(n: exp.Expression) -> bool:
    """NULLIF(CONCAT_WS('', ...), '') produced by rule A3."""
    return (
        isinstance(n, exp.Nullif)
        and isinstance(n.this, exp.Anonymous)
        and str(n.this.this).upper() == "CONCAT_WS"
        and n.this.expressions
        and _is_empty_literal(n.this.expressions[0])
    )


def _oracle_num_to_char(node: exp.Expression) -> exp.Expression:
    s: exp.Expression = exp.Cast(this=node, to=exp.DataType.build("VARCHAR"))
    s = _anon("REGEXP_REPLACE", s, exp.Literal.string(NUM_STRIP_TRAILING[0]), exp.Literal.string(NUM_STRIP_TRAILING[1]))
    return _anon("REGEXP_REPLACE", s, exp.Literal.string(NUM_STRIP_LEADING_ZERO[0]), exp.Literal.string(NUM_STRIP_LEADING_ZERO[1]))


# ==============================================================================
# Main Compiler Entrypoint
# ==============================================================================
def compile_view_sql(
    view_code: str,
    ora_sql: str,
    catalog: Catalog,
    qualify_schema: bool = True,
    replace_tbengen: bool = True,
) -> CompiledArtifact:
    ora_hash = hashlib.sha256((ora_sql or "").encode("utf-8")).hexdigest()
    artifact = CompiledArtifact(
        view_code=view_code,
        ora_sql=ora_sql,
        ora_sql_hash=ora_hash,
        catalog_hash=catalog.catalog_hash,
        session_settings={
            "time_zone": catalog.ora_timezone,
            "group_concat_max_len": "65536",
            "sql_mode": "ONLY_FULL_GROUP_BY,ERROR_IF_OVERFLOW",
            "enable_recursive_cte": "true",
            "recursive_cte_max_depth": "50",
        },
    )

    if not ora_sql or not ora_sql.strip():
        artifact.status = "FAILED"
        artifact.reason_code = "EMPTY_SQL"
        artifact.reason_detail = "Oracle SQL is empty"
        return artifact

    rules: Set[str] = set()
    params_bound: Dict[str, str] = {}

    try:
        # ------------------------------------------------------------------
        # Step 1: Pre-process
        # ------------------------------------------------------------------
        cleaned_sql = preprocess_oracle_sql(ora_sql, catalog, rules, params_bound)
        artifact.params = params_bound
        artifact.ora_sql_bound = cleaned_sql

        # ------------------------------------------------------------------
        # Step 2: Parse with OracleX dialect
        # ------------------------------------------------------------------
        try:
            tree = sqlglot.parse_one(cleaned_sql, read=OracleX)
        except Exception as pe:
            raise CompileFailure("PARSE_ERROR", f"{type(pe).__name__}: {str(pe)[:300]}", status="FAILED")

        # ------------------------------------------------------------------
        # Step 3: Outer join (+) / hierarchical / ROWNUM / scope & deps
        # ------------------------------------------------------------------
        has_join_mark = any(isinstance(n, exp.Column) and n.args.get("join_mark") for n in tree.walk())
        if has_join_mark:
            rules.add("D1")
            tree = eliminate_join_marks(tree)
            if any(isinstance(n, exp.Column) and n.args.get("join_mark") for n in tree.walk()):
                raise CompileFailure("D1-COMPLEX-OUTER-JOIN", "Residual (+) join mark after elimination")

        if any(isinstance(n, exp.Connect) for n in tree.walk()):
            tree = _handle_connect_by(tree, cleaned_sql, rules)

        if any(isinstance(n, exp.Column) and not n.table and n.name.upper() == "ROWNUM" for n in tree.walk()):
            tree = _handle_rownum(tree, rules)

        alias_map = build_scope_alias_map(tree, catalog)  # pre-rename names (Oracle column order for I4)

        deps_set: Set[str] = set()
        cte_names_global = {cte.alias.upper() for cte in tree.find_all(exp.CTE) if cte.alias}
        for cte in tree.find_all(exp.CTE):
            if cte.alias and cte.alias.upper() not in ("_RCTE", "_GS") and isinstance(cte.args.get("alias"), exp.TableAlias):
                cte.args["alias"].set("this", exp.Identifier(this=cte.alias.upper(), quoted=True))

        # Remove FROM DUAL (Rule I2)
        for sel in tree.find_all(exp.Select):
            frm = sel.args.get("from_")
            if frm and isinstance(frm.this, exp.Table) and frm.this.name.upper() == "DUAL":
                rules.add("I2-DUAL")
                sel.set("from_", None)

        # Rule I6: StarRocks requires an alias on every derived table ("Every derived table must have its own alias")
        sq_n = 0
        for sq in list(tree.find_all(exp.Subquery)):
            if isinstance(sq.parent, (exp.From, exp.Join)) and not sq.alias:
                sq_n += 1
                sq.set("alias", exp.TableAlias(this=exp.Identifier(this=f"_SQ{sq_n}", quoted=True)))
                rules.add("I6-DERIVED-ALIAS")

        for tbl in tree.find_all(exp.Table):
            tname = tbl.name.upper()
            if not tname or tname == "DUAL":
                continue
            if tname in cte_names_global:
                if tname not in ("_RCTE", "_GS"):
                    # Match uppercase CTE alias without schema qualification so StarRocks resolves CTE cleanly
                    tbl.set("this", exp.Identifier(this=tname, quoted=True))
                if tbl.alias:
                    tbl.args["alias"].set("this", exp.Identifier(this=tbl.alias.upper(), quoted=True))
                continue
            deps_set.add(tname)
            target_name = tname
            if replace_tbengen and tname in catalog.view_to_tbengen:
                target_name = catalog.view_to_tbengen[tname]
                rules.add("I2-TBENGEN")
            if not tbl.alias and target_name != tname:
                # Keep the Oracle name as alias so columns qualified as VW_X.COL still resolve.
                tbl.set("alias", exp.TableAlias(this=exp.Identifier(this=tname, quoted=True)))
            tbl.set("this", exp.Identifier(this=target_name, quoted=True))
            if qualify_schema and catalog.target_schema:
                tbl.set("db", exp.Identifier(this=catalog.target_schema, quoted=True))
                rules.add("I1")
            if tbl.alias:
                tbl.args["alias"].set("this", exp.Identifier(this=tbl.alias.upper(), quoted=True))

        artifact.deps = sorted(deps_set)

        env = TypeEnv(tree, catalog)
        nls_date_fmt = (catalog.nls_params.get("NLS_DATE_FORMAT") or "DD-MON-RR").upper()
        nls_date_lang = (catalog.nls_params.get("NLS_DATE_LANGUAGE") or "AMERICAN").upper()

        def _date_to_char_nls(node: exp.Expression) -> exp.Expression:
            if nls_date_fmt == "DD-MON-RR" and nls_date_lang in ("AMERICAN", "ENGLISH"):
                rules.add("B7-NLS")
                return exp.Upper(this=_anon("DATE_FORMAT", node, exp.Literal.string("%d-%b-%y")))
            raise CompileFailure("B7-NLS-DATE-TO-CHAR", f"Implicit DATE->CHAR with NLS_DATE_FORMAT={nls_date_fmt}")

        def _to_oracle_char(node: exp.Expression) -> exp.Expression:
            """Value of `node` converted to text exactly as Oracle's implicit TO_CHAR would print it."""
            if isinstance(node, exp.Literal) and node.is_string:
                return node
            fam = env.family(node)
            if fam == "NUMERIC":
                if env.is_integer(node):
                    return exp.Cast(this=node, to=exp.DataType.build("VARCHAR"))
                rules.add("H6-NUM")
                return _oracle_num_to_char(node)
            if fam == "DATETIME":
                return _date_to_char_nls(node)
            return exp.Cast(this=node, to=exp.DataType.build("VARCHAR"))

        # ------------------------------------------------------------------
        # Step 5: Bottom-Up AST Semantic Rewrites
        # ------------------------------------------------------------------
        def _rewrite_node(node: exp.Expression) -> exp.Expression:
            # --- Rule A1: Empty string literal '' -> NULL ---
            if isinstance(node, exp.Literal) and node.is_string and node.this == "":
                parent = node.parent
                if isinstance(parent, (exp.ConcatWs, exp.Replace, exp.RegexpReplace)):
                    return node
                # Separators / replacements in StarRocks calls generated before this pass (e.g. F2 CONCAT_WS)
                if isinstance(parent, exp.Anonymous) and str(parent.this).upper() in ("CONCAT_WS", "REPLACE", "REGEXP_REPLACE"):
                    return node
                rules.add("A1")
                return exp.Null()

            # --- Rule A3: a || b and Oracle CONCAT(a, b) -> NULLIF(CONCAT_WS('', ...), '') ---
            if isinstance(node, (exp.DPipe, exp.Concat)):
                parts: List[exp.Expression] = []

                def _collect(n: exp.Expression):
                    if isinstance(n, exp.DPipe):
                        _collect(n.this)
                        _collect(n.expression)
                    elif isinstance(n, exp.Concat):
                        for e in n.expressions:
                            _collect(e)
                    elif _is_a3_output(n):
                        for e in n.this.expressions[1:]:
                            parts.append(e)
                    elif isinstance(n, exp.Null) or _is_empty_literal(n):
                        return  # '' and NULL are no-ops in Oracle concatenation
                    else:
                        parts.append(_to_oracle_char(n))

                _collect(node)
                rules.add("A3")
                if not parts:
                    return exp.Null()
                cws = _anon("CONCAT_WS", exp.Literal.string(""), *parts)
                return exp.Nullif(this=cws, expression=exp.Literal.string(""))

            # --- Rule A4: NVL2(a, b, c) -> IF(a IS NOT NULL, b, c) ---
            if isinstance(node, OraNvl2):
                rules.add("A4")
                cond = exp.Not(this=exp.Is(this=node.this, expression=exp.Null()))
                return exp.If(this=cond, true=node.args["true_val"], false=node.args["false_val"])

            # --- Rule B1: CAST(x AS DATE) -> CAST(x AS DATETIME); C3: CAST(x AS NUMBER) -> DECIMAL(38,6) ---
            if isinstance(node, exp.Cast):
                to_type = node.to
                if to_type.this == exp.DataType.Type.DATE:
                    rules.add("B1")
                    node.set("to", exp.DataType.build("DATETIME"))
                    return node
                if to_type.this == exp.DataType.Type.DECIMAL and not to_type.expressions:
                    rules.add("C3")
                    node.set("to", exp.DataType.build("DECIMAL(38, 6)"))
                    return node

            # --- Rule B2 & B3: Date Arithmetic (d +/- n, d1 - d2) ---
            if isinstance(node, exp.Sub):
                if isinstance(node.expression, exp.Interval):
                    return node
                lf = env.family(node.this)
                rf = env.family(node.expression)
                if lf == "DATETIME" and rf == "DATETIME":
                    rules.add("B3")
                    sdiff = _anon("SECONDS_DIFF", node.this, node.expression)
                    return exp.Paren(this=exp.Div(this=sdiff, expression=exp.Literal.number("86400.0")))
                if lf == "DATETIME" and rf == "NUMERIC":
                    rules.add("B2")
                    return _build_date_add_sub(node.this, node.expression, is_sub=True)
                if lf == "DATETIME" or rf == "DATETIME":
                    raise CompileFailure(
                        "R-TYPE-UNKNOWN",
                        f"Cannot type date subtraction {node.sql('oracle')[:200]} (left={lf}, right={rf})",
                    )

            if isinstance(node, exp.Add):
                if isinstance(node.expression, exp.Interval) or isinstance(node.this, exp.Interval):
                    return node
                lf = env.family(node.this)
                rf = env.family(node.expression)
                if lf == "DATETIME" and rf == "NUMERIC":
                    rules.add("B2")
                    return _build_date_add_sub(node.this, node.expression, is_sub=False)
                if rf == "DATETIME" and lf == "NUMERIC":
                    rules.add("B2")
                    return _build_date_add_sub(node.expression, node.this, is_sub=False)
                if lf == "DATETIME" or rf == "DATETIME":
                    raise CompileFailure(
                        "R-TYPE-UNKNOWN",
                        f"Cannot type date addition {node.sql('oracle')[:200]} (left={lf}, right={rf})",
                    )

            # --- Rule B4 & C1: OraTrunc(x[, unit]) ---
            if isinstance(node, OraTrunc):
                target = node.this
                unit = node.args.get("unit")
                if unit is not None:
                    if isinstance(unit, exp.Literal) and unit.is_string:
                        u_str = unit.this.strip().upper()
                        if u_str not in TRUNC_UNIT_MAP:
                            raise CompileFailure("B4-UNSUPPORTED-TRUNC-UNIT", f"Unsupported date TRUNC unit: '{u_str}'")
                        rules.add("B4")
                        return _anon("DATE_TRUNC", exp.Literal.string(TRUNC_UNIT_MAP[u_str]), target)
                    rules.add("C1")
                    return _anon("TRUNCATE", target, unit)
                fam = env.family(target)
                if fam == "NUMERIC":
                    rules.add("C1")
                    return _anon("TRUNCATE", target, exp.Literal.number(0))
                if fam == "DATETIME":
                    rules.add("B4")
                    return _anon("DATE_TRUNC", exp.Literal.string("day"), target)
                # Heuristic fallback when column comes from an un-materialized view or dynamic expression
                t_name = (target.name if isinstance(target, exp.Column) else "").upper()
                if t_name and any(k in t_name for k in ("NGAY", "DATE", "TIME", "_DT", "BIRTH")) and t_name not in ("DAY_KEY", "MO_KEY"):
                    rules.add("B4")
                    return _anon("DATE_TRUNC", exp.Literal.string("day"), target)
                if t_name and (t_name in ("DAY_KEY", "MO_KEY") or t_name.startswith(("SL_", "SO_", "TIEN_", "CUOC_", "TYLE_", "KPI_"))):
                    rules.add("C1")
                    return _anon("TRUNCATE", target, exp.Literal.number(0))
                raise CompileFailure(
                    "R-TYPE-UNKNOWN",
                    f"Cannot disambiguate 1-arg TRUNC({target.sql('oracle')}) without known column type",
                )

            # --- Rule C2 / B9: OraRound(x[, d]) ---
            if isinstance(node, OraRound):
                target = node.this
                dec = node.args.get("decimals")
                if dec is not None and isinstance(dec, exp.Literal) and dec.is_string:
                    raise CompileFailure("C2-DATE-ROUND", f"ROUND(date, '{dec.this}') is not supported")
                fam = env.family(target)
                if fam == "DATETIME":
                    if dec is not None:
                        raise CompileFailure("C2-DATE-ROUND", "ROUND(date, n) is not valid Oracle")
                    rules.add("B9")
                    plus12 = _anon("DATE_ADD", target, exp.Interval(this=exp.Literal.number(12), unit=exp.var("HOUR")))
                    return _anon("DATE_TRUNC", exp.Literal.string("day"), plus12)
                if fam == "UNKNOWN" and dec is None:
                    raise CompileFailure("R-TYPE-UNKNOWN", f"Cannot type ROUND({target.sql('oracle')[:150]}) (date or number?)")
                exprs = [target] + ([dec] if dec is not None else [])
                return _anon("ROUND", *exprs)

            # --- Rule B7 & H6: OraToChar(x[, fmt]) ---
            if isinstance(node, (OraToChar, exp.ToChar, exp.TimeToStr)):
                target = node.this
                fmt = node.args.get("format")
                fam = env.family(target)
                if fmt is None:
                    rules.add("H6")
                    return _to_oracle_char(target)
                if not (isinstance(fmt, exp.Literal) and fmt.is_string):
                    raise CompileFailure("B7-DYNAMIC-FMT", "Dynamic non-literal format in TO_CHAR is not supported")
                if NUMERIC_MASK_RE.match(fmt.this):
                    raise CompileFailure("H6-NUM-FMT", f"TO_CHAR with numeric format mask '{fmt.this}' requires MANUAL rewrite")
                if fam == "NUMERIC":
                    f_u = fmt.this.strip().upper()
                    if f_u in ("YYYYMM", "YYYYMMDD", "YYYY"):
                        rules.add("H6")
                        as_str = exp.Cast(this=exp.Cast(this=target, to=exp.DataType.build("BIGINT")), to=exp.DataType.build("VARCHAR"))
                        return _anon("SUBSTR", as_str, exp.Literal.number(1), exp.Literal.number(len(f_u)))
                    raise CompileFailure("H6-NUM-DATE-FMT", f"TO_CHAR(number, date mask '{fmt.this}') is invalid in Oracle")
                sr_fmt = convert_oracle_date_format(fmt.this)
                rules.add("B7")
                return _anon("DATE_FORMAT", target, exp.Literal.string(sr_fmt))

            # --- Rule B8: OraToDate(s[, fmt]) / StrToDate ---
            if isinstance(node, (OraToDate, exp.StrToDate, exp.StrToTime)):
                target = node.this
                fmt = node.args.get("format")
                if fmt is None:
                    nls_fmt = catalog.nls_params.get("NLS_DATE_FORMAT", "DD-MON-RR")
                    sr_fmt = convert_oracle_date_format(nls_fmt)
                elif isinstance(fmt, exp.Literal) and fmt.is_string:
                    sr_fmt = convert_oracle_date_format(fmt.this)
                else:
                    raise CompileFailure("B8-DYNAMIC-FMT", "Dynamic non-literal format in TO_DATE is not supported")

                rules.add("B8")
                if env.family(target) == "DATETIME":
                    # Common VNPT idiom TO_DATE(date_col, 'DD/MM/YYYY') -> truncate to day (or preserve DATETIME if time tokens present)
                    if any(tk in sr_fmt for tk in ("%H", "%h", "%i", "%s")):
                        return exp.Cast(this=target, to=exp.DataType.build("DATETIME"))
                    return _anon("DATE_TRUNC", exp.Literal.string("day"), target)
                str_target = (
                    target
                    if isinstance(target, exp.Literal) and target.is_string
                    else (_to_oracle_char(target) if env.family(target) == "NUMERIC" else exp.Cast(this=target, to=exp.DataType.build("VARCHAR")))
                )
                # STR_TO_DATE(x, '%Y%m') returns NULL on StarRocks without '%d'
                if sr_fmt == "%Y%m":
                    return _anon("STR_TO_DATE", _anon("CONCAT", str_target, exp.Literal.string("01")), exp.Literal.string("%Y%m%d"))
                if sr_fmt == "%m%Y":
                    return _anon("STR_TO_DATE", _anon("CONCAT", exp.Literal.string("01"), str_target), exp.Literal.string("%d%m%Y"))
                if sr_fmt == "%Y":
                    return _anon("STR_TO_DATE", _anon("CONCAT", str_target, exp.Literal.string("0101")), exp.Literal.string("%Y%m%d"))
                return _anon("STR_TO_DATE", str_target, exp.Literal.string(sr_fmt))

            # --- Rule B10: SYSDATE / SYSTIMESTAMP -> NOW() ---
            if isinstance(node, exp.CurrentTimestamp):
                rules.add("B10")
                return _anon("NOW")
            if isinstance(node, exp.Column) and not node.table and node.name.upper() in ("SYSDATE", "SYSTIMESTAMP"):
                rules.add("B10")
                return _anon("NOW")

            # --- Rule E3: ROWNUM in SELECT / expression ---
            if isinstance(node, exp.Column) and not node.table and node.name.upper() == "ROWNUM":
                rules.add("E3")
                return sqlglot.parse_one("ROW_NUMBER() OVER ()", read="starrocks")

            # --- Rule G1: LISTAGG(...) WITHIN GROUP (ORDER BY ...) ---
            if isinstance(node, exp.WithinGroup):
                inner = node.this
                order_expr = node.expression
                inner_name = (
                    str(inner.this).upper()
                    if isinstance(inner, exp.Anonymous)
                    else (inner.sql_name().upper() if isinstance(inner, exp.Func) else "")
                )
                if inner_name in ("LISTAGG", "GROUP_CONCAT"):
                    rules.add("G1")
                    if isinstance(inner, exp.Anonymous):
                        args = list(inner.expressions)
                    else:
                        args = [inner.this, inner.args.get("separator") or inner.args.get("expression")]
                    col_expr = args[0] if args else exp.Literal.string("")
                    distinct_kw = ""
                    if isinstance(col_expr, exp.Distinct):
                        # LISTAGG(DISTINCT x, ',') parses as Distinct(expressions=[x, ','])
                        distinct_kw = "DISTINCT "
                        dexprs = list(col_expr.expressions)
                        if len(dexprs) == 2 and len(args) == 1:
                            args = [dexprs[0], dexprs[1]]
                        elif len(dexprs) == 1:
                            args = [dexprs[0]] + args[1:]
                        else:
                            raise CompileFailure("G1-LISTAGG-COMPLEX", "LISTAGG(DISTINCT ...) with this argument shape is not supported")
                        col_expr = args[0]
                    sep_expr = args[1] if len(args) > 1 and args[1] is not None else exp.Literal.string("")
                    if isinstance(sep_expr, exp.Null):
                        sep_expr = exp.Literal.string("")
                    col_sql = _to_oracle_char(col_expr).sql("starrocks", identify=True)
                    ord_sql = order_expr.sql("starrocks", identify=True) if order_expr else ""
                    sep_sql = sep_expr.sql("starrocks", identify=True)
                    gc_sql = f"GROUP_CONCAT({distinct_kw}{col_sql} {ord_sql} SEPARATOR {sep_sql})"
                    return sqlglot.parse_one(gc_sql, read="starrocks")

            # --- Rule H1 + A2: SUBSTR(s, 0, len) -> SUBSTRING(s, 1, len); '' -> NULL ---
            if isinstance(node, exp.Substring):
                start = node.args.get("start")
                if isinstance(start, exp.Literal) and not start.is_string and str(start.this) == "0":
                    rules.add("H1")
                    node.set("start", exp.Literal.number(1))
                rules.add("A2")
                return _nullif_empty(node)

            # --- A2: TRIM/LTRIM/RTRIM ---
            if isinstance(node, exp.Trim):
                if node.args.get("expression") is not None:
                    raise CompileFailure("H-TRIM-SET", "TRIM/LTRIM/RTRIM with a character set is not supported")
                rules.add("A2")
                return _nullif_empty(node)

            # --- A2: REPLACE (Oracle 2-arg REPLACE removes the search string; NULL replacement = '') ---
            if isinstance(node, exp.Replace):
                repl = node.args.get("replacement")
                if repl is None or isinstance(repl, exp.Null):
                    node.set("replacement", exp.Literal.string(""))
                    rules.add("H-REPLACE-2ARG")
                rules.add("A2")
                return _nullif_empty(node)

            # --- A2: REGEXP_REPLACE ---
            if isinstance(node, exp.RegexpReplace):
                for extra in ("position", "occurrence", "modifiers"):
                    v = node.args.get(extra)
                    if v is not None and not (isinstance(v, exp.Literal) and str(v.this) in ("1", "0")):
                        raise CompileFailure("H5-REGEXP-REPLACE-ARGS", f"REGEXP_REPLACE with {extra} is not supported")
                if node.args.get("replacement") is None or isinstance(node.args.get("replacement"), exp.Null):
                    node.set("replacement", exp.Literal.string(""))
                rules.add("A2")
                return _nullif_empty(node)

            # --- A2: LPAD/RPAD/TRANSLATE ---
            if isinstance(node, (exp.Pad, exp.Translate)):
                rules.add("A2")
                return _nullif_empty(node)

            # --- SingleStore / MySQL TIMESTAMPDIFF(unit, d1, d2) -> StarRocks *_DIFF(d2, d1) ---
            if isinstance(node, exp.TimestampDiff):
                diff_fn_map = {
                    "SECOND": "SECONDS_DIFF",
                    "MINUTE": "MINUTES_DIFF",
                    "HOUR": "HOURS_DIFF",
                    "DAY": "DAYS_DIFF",
                    "WEEK": "WEEKS_DIFF",
                    "MONTH": "MONTHS_DIFF",
                    "YEAR": "YEARS_DIFF",
                    "MILLISECOND": "MILLISECONDS_DIFF",
                }

                def _extract_td_unit(n):
                    if isinstance(n, exp.Var):
                        return n.name.strip().upper()
                    if isinstance(n, exp.Literal) and n.is_string:
                        return str(n.this).strip().upper()
                    if isinstance(n, exp.Column) and not n.table:
                        return n.name.strip().upper()
                    return None

                u_from_unit = _extract_td_unit(node.unit)
                u_from_this = _extract_td_unit(node.this)
                if u_from_unit in diff_fn_map:
                    # Standard sqlglot MySQL/TSQL layout: unit=unit, expression=d1 (start), this=d2 (end)
                    sr_fn = diff_fn_map[u_from_unit]
                    end_dt, start_dt = node.this, node.expression
                elif u_from_this in diff_fn_map:
                    # Oracle dialect positional from_arg_list layout: this=unit, expression=d1 (start), unit=d2 (end)
                    sr_fn = diff_fn_map[u_from_this]
                    start_dt, end_dt = node.expression, node.unit
                    if isinstance(end_dt, exp.Var):
                        end_dt = exp.column(end_dt.name, quoted=True)
                else:
                    raw_u = u_from_unit or u_from_this or str(node.unit or node.this)
                    raise CompileFailure("B-TIMESTAMPDIFF-UNIT", f"TIMESTAMPDIFF unit '{raw_u}' is not supported")
                rules.add("B-TIMESTAMPDIFF")
                return _anon(sr_fn, end_dt, start_dt)

            # --- Rule H2: INSTR(s, sub[, pos[, occ]]) -> LOCATE(sub, s[, pos]) ---
            if isinstance(node, exp.StrPosition):
                occ = node.args.get("occurrence")
                pos = node.args.get("position")
                if occ is not None and not (isinstance(occ, exp.Literal) and str(occ.this) == "1"):
                    raise CompileFailure("H2-INSTR-OCCURRENCE", "INSTR with occurrence > 1 is not supported")
                if pos is not None and isinstance(pos, exp.Neg):
                    raise CompileFailure("H2-INSTR-NEG-POS", "INSTR with negative start position is not supported")
                rules.add("H2")
                substr = node.args.get("substr")
                string = node.this
                exprs = [substr, string] + ([pos] if pos is not None else [])
                return _anon("LOCATE", *exprs)

            # --- Rule H5: REGEXP_SUBSTR(s, pat[, pos[, occ]]) (no match: Oracle NULL, StarRocks '') ---
            if isinstance(node, exp.RegexpExtract):
                pos = node.args.get("position")
                occ = node.args.get("occurrence")
                if pos is not None and not (isinstance(pos, exp.Literal) and str(pos.this) == "1"):
                    raise CompileFailure("H5-REGEXP-POS", "REGEXP_SUBSTR with position != 1 is not supported")
                if occ is not None and not (isinstance(occ, exp.Literal) and str(occ.this) == "1"):
                    raise CompileFailure("H5-REGEXP-OCC", "REGEXP_SUBSTR with occurrence != 1 is not supported")
                rules.add("H5")
                return _nullif_empty(_anon("REGEXP_EXTRACT", node.this, node.expression, exp.Literal.number(0)))

            # --- Anonymous / Oracle-specific functions ---
            if isinstance(node, exp.Anonymous) or (
                isinstance(node, exp.Func) and not isinstance(node, (exp.Connector, exp.Binary))
            ):
                fname = str(node.this).upper() if isinstance(node, exp.Anonymous) else node.sql_name().upper()
                args = (
                    list(node.expressions)
                    if isinstance(node, exp.Anonymous)
                    else [v for v in node.args.values() if isinstance(v, exp.Expression)]
                )

                if fname == "TO_NUMBER":
                    if len(args) > 1:
                        raise CompileFailure("C4-TO-NUMBER-FMT", "TO_NUMBER with format mask is not supported")
                    rules.add("C4")
                    return exp.Cast(this=args[0], to=exp.DataType.build("DECIMAL(38, 6)"))

                if fname == "ADD_MONTHS" and len(args) == 2:
                    rules.add("B5")
                    d_sql = args[0].sql("starrocks", identify=True)
                    n_sql = args[1].sql("starrocks", identify=True)
                    # Exact Oracle EOM-preserving ADD_MONTHS formula
                    b5_sql = (
                        f"IF(DATE({d_sql}) = LAST_DAY({d_sql}), "
                        f"DATE_ADD(CAST(LAST_DAY(MONTHS_ADD({d_sql}, {n_sql})) AS DATETIME), "
                        f"INTERVAL SECONDS_DIFF({d_sql}, DATE({d_sql})) SECOND), "
                        f"MONTHS_ADD({d_sql}, {n_sql}))"
                    )
                    return sqlglot.parse_one(b5_sql, read="starrocks")

                if fname == "MONTHS_BETWEEN" and len(args) == 2:
                    rules.add("B6")
                    d1 = args[0].sql("starrocks", identify=True)
                    d2 = args[1].sql("starrocks", identify=True)
                    b6_sql = (
                        f"CASE WHEN (DAY({d1}) = DAY({d2}) OR (DATE({d1}) = LAST_DAY({d1}) AND DATE({d2}) = LAST_DAY({d2}))) "
                        f"THEN ((YEAR({d1}) - YEAR({d2})) * 12 + (MONTH({d1}) - MONTH({d2}))) "
                        f"ELSE ((YEAR({d1}) - YEAR({d2})) * 12 + (MONTH({d1}) - MONTH({d2})) + (DAY({d1}) - DAY({d2})) / 31.0 "
                        f"+ (SECONDS_DIFF({d1}, DATE({d1})) - SECONDS_DIFF({d2}, DATE({d2}))) / (31.0 * 86400.0)) END"
                    )
                    return sqlglot.parse_one(b6_sql, read="starrocks")

                if fname == "CHR" and len(args) == 1:
                    rules.add("H-CHR")
                    return _anon("CHAR", args[0])

                if fname == "UNISTR" and len(args) == 1 and isinstance(args[0], exp.Literal):
                    rules.add("H-UNISTR")
                    decoded = UNISTR_ESCAPE_RE.sub(lambda m: chr(int(m.group(1), 16)), args[0].this)
                    return exp.Literal.string(decoded)

                if fname == "NVL" and len(args) == 2:
                    rules.add("A4")
                    return exp.Coalesce(this=args[0], expressions=[args[1]])

                if fname == "FN_PROCESS_TEXT" and len(args) == 1:
                    rules.add("H-FN-PROCESS-TEXT")
                    return args[0]

                if fname == "IS_VALID_TOADO_VN" and len(args) == 2:
                    rules.add("H-GEO-UDF")
                    lat_s = args[0].sql("starrocks", identify=True)
                    lon_s = args[1].sql("starrocks", identify=True)
                    return sqlglot.parse_one(
                        f"CASE WHEN ({lat_s}) BETWEEN 7.5 AND 23 AND ({lon_s}) BETWEEN 1 AND 118 THEN 1 ELSE 0 END",
                        read="starrocks",
                    )

                if fname in ("CALCULATE_DISTANCE", "FN_LAY_KC_2TOADO") and len(args) == 4:
                    rules.add("H-GEO-UDF")
                    radius = "6371.0" if fname == "CALCULATE_DISTANCE" else "6378137.0"
                    la1 = args[0].sql("starrocks", identify=True)
                    lo1 = args[1].sql("starrocks", identify=True)
                    la2 = args[2].sql("starrocks", identify=True)
                    lo2 = args[3].sql("starrocks", identify=True)
                    h_a = (
                        f"(POW(SIN(RADIANS(({la2}) - ({la1})) / 2.0), 2) + "
                        f"COS(RADIANS({la1})) * COS(RADIANS({la2})) * "
                        f"POW(SIN(RADIANS(({lo2}) - ({lo1})) / 2.0), 2))"
                    )
                    hav_sql = f"({radius} * 2.0 * ATAN2(SQRT(GREATEST(0.0, LEAST(1.0, {h_a}))), SQRT(GREATEST(0.0, 1.0 - {h_a}))))"
                    return sqlglot.parse_one(hav_sql, read="starrocks")

                if fname == "REGEXP_SUBSTR":
                    if len(args) > 2 and not (isinstance(args[2], exp.Literal) and str(args[2].this) == "1"):
                        raise CompileFailure("H5-REGEXP-POS", "REGEXP_SUBSTR with position != 1 is not supported")
                    if len(args) > 3 and not (isinstance(args[3], exp.Literal) and str(args[3].this) == "1"):
                        raise CompileFailure("H5-REGEXP-OCC", "REGEXP_SUBSTR with occurrence != 1 is not supported")
                    if len(args) > 4:
                        raise CompileFailure("H5-REGEXP-MOD", "REGEXP_SUBSTR with match_param is not supported")
                    rules.add("H5")
                    return _nullif_empty(_anon("REGEXP_EXTRACT", args[0], args[1], exp.Literal.number(0)))

            # --- Unwrap SingleStore/MySQL DATE_ADD/DATE_SUB(d, INTERVAL n unit) parsed via OracleX ---
            if isinstance(node, (exp.DateAdd, exp.DateSub)) and isinstance(node.expression, exp.Interval):
                iv = node.expression
                iv_expr = iv.this
                if isinstance(iv_expr, exp.Literal) and iv_expr.is_string and re.fullmatch(r"-?\d+", str(iv_expr.this)):
                    val_i = int(iv_expr.this)
                    iv_expr = exp.Neg(this=exp.Literal.number(abs(val_i))) if val_i < 0 else exp.Literal.number(val_i)
                node.set("unit", iv.args.get("unit") or exp.var("DAY"))
                node.set("expression", iv_expr)
                return node

            # --- Rule H-LIKE-CAST: Oracle allows numeric_col LIKE 'pat'; StarRocks requires STRING ---
            if isinstance(node, (exp.Like, exp.ILike)):
                if env.family(node.this) == "NUMERIC":
                    rules.add("H-LIKE-CAST")
                    node.set("this", exp.Cast(this=node.this, to=exp.DataType.build("VARCHAR")))
                    return node

            return node

        # Post-order (bottom-up) transform: inner nodes are lowered before outer nodes.
        tree = _transform_bottom_up(tree, _rewrite_node)

        # ------------------------------------------------------------------
        # Rule G-SCALAR-SUBQ-GROUPBY: Rewrite correlated scalar lookup subquery
        # inside SELECT ... GROUP BY into a LEFT JOIN lookup + ANY_VALUE(...)
        # so StarRocks ONLY_FULL_GROUP_BY accepts it and executes vectorized.
        # ------------------------------------------------------------------
        lkp_seq = 0
        for sel in list(tree.find_all(exp.Select)):
            grp = sel.args.get("group")
            if not grp or not sel.args.get("from_"):
                continue
            outer_aliases: set[str] = set()
            f_tbl = sel.args["from_"].this
            if isinstance(f_tbl, exp.Table):
                outer_aliases.add((f_tbl.alias or f_tbl.name).upper())
            elif isinstance(f_tbl, exp.Subquery) and f_tbl.alias:
                outer_aliases.add(f_tbl.alias.upper())
            for jn in sel.args.get("joins") or []:
                jt = jn.this
                if isinstance(jt, exp.Table):
                    outer_aliases.add((jt.alias or jt.name).upper())
                elif isinstance(jt, exp.Subquery) and jt.alias:
                    outer_aliases.add(jt.alias.upper())

            new_projs = []
            changed_sel = False
            for proj in sel.expressions:
                is_alias = isinstance(proj, exp.Alias)
                inner = proj.this if is_alias else proj
                rewritten = None
                if isinstance(inner, exp.Subquery) and isinstance(inner.this, exp.Select):
                    sub = inner.this
                    sub_from = sub.args.get("from_")
                    sub_where = sub.args.get("where")
                    if (
                        len(sub.expressions) == 1
                        and sub_from is not None
                        and isinstance(sub_from.this, exp.Table)
                        and not (sub.args.get("joins") or [])
                        and not sub.args.get("group")
                        and sub_where is not None
                        and isinstance(sub_where.this, exp.EQ)
                    ):
                        dim_tbl = sub_from.this
                        dim_aliases = {dim_tbl.name.upper()}
                        if dim_tbl.alias:
                            dim_aliases.add(dim_tbl.alias.upper())
                        eq = sub_where.this

                        def _refs_outer(ex: exp.Expression) -> bool:
                            for c in ex.find_all(exp.Column):
                                ct = (c.table or "").upper()
                                if ct and ct in outer_aliases and ct not in dim_aliases:
                                    return True
                            return False

                        def _refs_dim_only(ex: exp.Expression) -> bool:
                            cols = list(ex.find_all(exp.Column))
                            if not cols:
                                return False
                            return all((not c.table) or (c.table.upper() in dim_aliases) for c in cols)

                        dim_key, outer_key = None, None
                        if _refs_dim_only(eq.this) and _refs_outer(eq.expression):
                            dim_key, outer_key = eq.this, eq.expression
                        elif _refs_dim_only(eq.expression) and _refs_outer(eq.this):
                            dim_key, outer_key = eq.expression, eq.this

                        if dim_key is not None and outer_key is not None:
                            lkp_seq += 1
                            lkp_alias = f"_LKP{lkp_seq}"
                            val_expr = sub.expressions[0]
                            val_raw = val_expr.this if isinstance(val_expr, exp.Alias) else val_expr
                            lkp_subq_sql = (
                                f"SELECT {dim_key.sql('starrocks', identify=True)} AS `_K`, "
                                f"ANY_VALUE({val_raw.sql('starrocks', identify=True)}) AS `_V` "
                                f"FROM {dim_tbl.sql('starrocks', identify=True)} "
                                f"GROUP BY {dim_key.sql('starrocks', identify=True)}"
                            )
                            lkp_subq = exp.Subquery(
                                this=sqlglot.parse_one(lkp_subq_sql, read="starrocks"),
                                alias=exp.TableAlias(this=exp.Identifier(this=lkp_alias, quoted=True)),
                            )
                            on_cond = exp.EQ(
                                this=exp.Column(
                                    this=exp.Identifier(this="_K", quoted=True),
                                    table=exp.Identifier(this=lkp_alias, quoted=True),
                                ),
                                expression=outer_key.copy(),
                            )
                            sel.join(lkp_subq, on=on_cond, join_type="LEFT", copy=False)
                            any_val = _anon(
                                "ANY_VALUE",
                                exp.Column(
                                    this=exp.Identifier(this="_V", quoted=True),
                                    table=exp.Identifier(this=lkp_alias, quoted=True),
                                ),
                            )
                            rewritten = exp.Alias(this=any_val, alias=proj.args["alias"].copy()) if is_alias else any_val
                            rules.add("G-SCALAR-SUBQ-GROUPBY")
                            changed_sel = True
                new_projs.append(rewritten if rewritten is not None else proj)
            if changed_sel:
                sel.set("expressions", new_projs)

        # ------------------------------------------------------------------
        # Step 6a: Residual date arithmetic gate (fail-closed)
        # ------------------------------------------------------------------
        for node in tree.walk():
            if isinstance(node, (exp.Add, exp.Sub)):
                if isinstance(node.this, exp.Interval) or isinstance(node.expression, exp.Interval):
                    continue
                if "DATETIME" in (env.family(node.this), env.family(node.expression)):
                    raise CompileFailure(
                        "B2-RESIDUAL-DATE-ARITH",
                        f"Date arithmetic left as numeric arithmetic: {node.sql('starrocks')[:200]}",
                    )

        # Clean up synthetic NULLS FIRST/LAST on window ORDER BY and constant ORDER BY inside OVER (...)
        for win in tree.find_all(exp.Window):
            order_clause = win.args.get("order")
            if order_clause:
                kept_orders = []
                for ord_node in order_clause.expressions:
                    if isinstance(ord_node.this, (exp.Literal, exp.Null)):
                        rules.add("G-WIN-CONST-ORDER")
                        continue
                    ord_node.set("nulls_first", not bool(ord_node.args.get("desc")))
                    kept_orders.append(ord_node)
                if kept_orders:
                    order_clause.set("expressions", kept_orders)
                else:
                    win.set("order", None)
        for ord_node in tree.find_all(exp.Ordered):
            if isinstance(ord_node.this, exp.Literal):
                ord_node.set("nulls_first", not bool(ord_node.args.get("desc")))

        # Rule I4: Expand qualified `alias.*` aligned with live StarRocks schema (preserving Oracle column order)
        for sel in tree.find_all(exp.Select):
            new_exprs = []
            expanded_any = False
            for expr in sel.expressions:
                if isinstance(expr, exp.Column) and isinstance(expr.this, exp.Star) and expr.table:
                    talias = expr.table.upper()
                    orig_tbl = alias_map.get(talias)
                    ora_cols = catalog.ora_col_order.get(orig_tbl, []) if orig_tbl else []
                    sr_map = catalog.sr_columns.get(orig_tbl, {}) if orig_tbl else {}
                    if sr_map:
                        sr_set = {k.upper(): k for k in sr_map.keys()}
                        if ora_cols:
                            cols = [c for c in ora_cols if c.upper() in sr_set]
                            seen_c = {c.upper() for c in cols}
                            for ku in sr_set:
                                if ku not in seen_c:
                                    cols.append(ku)
                        else:
                            cols = list(sr_set.keys())
                    else:
                        cols = ora_cols
                    if cols:
                        rules.add("I4")
                        expanded_any = True
                        for cn in cols:
                            new_exprs.append(
                                exp.Column(
                                    this=exp.Identifier(this=cn, quoted=True),
                                    table=exp.Identifier(this=talias, quoted=True),
                                )
                            )
                        continue
                new_exprs.append(expr)
            if expanded_any:
                sel.set("expressions", new_exprs)

        # Rule I1: Normalize Column, Alias, and TableAlias identifiers to UPPERCASE
        for col in tree.find_all(exp.Column):
            if not isinstance(col.this, exp.Star) and col.name and col.name != "generate_series":
                col.set("this", exp.Identifier(this=col.name.upper(), quoted=True))
            if col.table and col.table not in ("_rcte", "_gs"):
                col.set("table", exp.Identifier(this=col.table.upper(), quoted=True))
        for talias in tree.find_all(exp.TableAlias):
            if talias.this and talias.name not in ("_rcte", "_gs"):
                talias.set("this", exp.Identifier(this=talias.name.upper(), quoted=True))
        for alias_node in tree.find_all(exp.Alias):
            if isinstance(alias_node.args.get("alias"), exp.Identifier):
                al_name = alias_node.alias
                if al_name:
                    alias_node.set("alias", exp.Identifier(this=al_name.upper(), quoted=True))

        # ------------------------------------------------------------------
        # Step 6b: Coverage Allow-List Check (Fail-Closed Gate)
        # ------------------------------------------------------------------
        for node in tree.walk():
            if isinstance(node, (OraTrunc, OraRound, OraToDate, OraToChar, OraNvl2, exp.Connect, exp.Pivot, exp.DPipe)):
                raise CompileFailure("UNSUPPORTED_AST_NODE", f"Unlowered Oracle AST node: {type(node).__name__}")
            if isinstance(node, exp.Anonymous):
                fn = str(node.this).upper()
                if fn in FORBIDDEN_ORACLE_FUNCS or fn.startswith("FN_"):
                    raise CompileFailure(f"UNSUPPORTED_FUNC_{fn}", f"Function '{fn}' is not supported in StarRocks")

        # ------------------------------------------------------------------
        # Step 7: Generate StarRocks SQL & Step 8: Self-Check
        # ------------------------------------------------------------------
        sr_sql = tree.sql(dialect="starrocks", identify=True, unsupported_level=sqlglot.ErrorLevel.RAISE)

        try:
            sqlglot.parse_one(sr_sql, read="starrocks")
        except Exception as se:
            raise CompileFailure("SELF_CHECK_PARSE_ERR", f"Generated StarRocks SQL failed self-check: {se}", status="FAILED")

        if len(sr_sql) > MAX_SR_SQL_CHARS or len(sr_sql.encode("utf-8")) > MAX_SR_SQL_BYTES:
            raise CompileFailure(
                "SR_SQL_TOO_LONG",
                f"StarRocks SQL is {len(sr_sql)} chars / {len(sr_sql.encode('utf-8'))} bytes; executor views expose VARCHAR2(32000)",
                status="FAILED",
            )

        artifact.sr_sql = sr_sql
        artifact.sr_sql_hash = hashlib.sha256(sr_sql.encode("utf-8")).hexdigest()
        artifact.rules_applied = sorted(rules)
        artifact.status = "COMPILED"
        return artifact

    except CompileFailure as cf:
        artifact.status = cf.status
        artifact.reason_code = cf.reason_code
        artifact.reason_detail = cf.detail
        artifact.rules_applied = sorted(rules)
        return artifact
    except Exception as exc:
        artifact.status = "FAILED"
        artifact.reason_code = "INTERNAL_COMPILER_ERR"
        artifact.reason_detail = f"{type(exc).__name__}: {str(exc)[:500]}"
        artifact.rules_applied = sorted(rules)
        return artifact


def _transform_bottom_up(node: exp.Expression, fn) -> exp.Expression:
    for k, v in list(node.args.items()):
        if isinstance(v, exp.Expression):
            new_v = _transform_bottom_up(v, fn)
            if new_v is not v:
                node.set(k, new_v)
        elif isinstance(v, list):
            new_list = []
            changed = False
            for item in v:
                if isinstance(item, exp.Expression):
                    new_item = _transform_bottom_up(item, fn)
                    if new_item is not item:
                        changed = True
                    new_list.append(new_item)
                else:
                    new_list.append(item)
            if changed:
                node.set(k, new_list)
    return fn(node)


def _build_date_add_sub(date_expr: exp.Expression, num_expr: exp.Expression, is_sub: bool) -> exp.Expression:
    fn = "DATE_SUB" if is_sub else "DATE_ADD"
    if isinstance(num_expr, exp.Literal) and not num_expr.is_string:
        try:
            int_val = int(num_expr.this)
            if str(int_val) == str(num_expr.this).strip():
                return _anon(fn, date_expr, exp.Interval(this=exp.Literal.number(int_val), unit=exp.var("DAY")))
        except ValueError:
            pass
    # Fractional or expression days -> SECOND: CAST(ROUND((num_expr) * 86400) AS BIGINT)
    sec_expr = sqlglot.parse_one(f"CAST(ROUND(({num_expr.sql('starrocks', identify=True)}) * 86400) AS BIGINT)", read="starrocks")
    return _anon(fn, date_expr, exp.Interval(this=sec_expr, unit=exp.var("SECOND")))


def _handle_connect_by(tree: exp.Expression, raw_sql: str, rules: Set[str]) -> exp.Expression:
    """
    Rule F1 & F2:
    - F1: SELECT LEVEL FROM DUAL CONNECT BY LEVEL <= n -> TABLE(generate_series(1, n))
    - F2 (StarRocks >= 4.1.8): Single-table START WITH ... CONNECT BY PRIOR ... -> WITH RECURSIVE
      (including CONNECT_BY_ROOT, SYS_CONNECT_BY_PATH, and PRIOR in SELECT)
    - F2-COMPLEX: NOCYCLE, CONNECT_BY_ISLEAF, ORDER SIBLINGS BY, DBMS_RANDOM, joins -> FAIL-CLOSED (MANUAL)
    """
    for kw in ("CONNECT_BY_ISLEAF", "ORDER SIBLINGS BY", "NOCYCLE", "DBMS_RANDOM"):
        if re.search(r"\b" + kw.replace(" ", r"\s+") + r"\b", raw_sql, re.I):
            raise CompileFailure("F2-CONNECT-BY-COMPLEX", f"Hierarchical query with '{kw}' requires MANUAL closure table")
    m = re.search(r"SELECT\s+LEVEL(?:\s+AS\s+(\w+))?\s+FROM\s+DUAL\s+CONNECT\s+BY\s+LEVEL\s*<=\s*(\d+)", raw_sql, re.I)
    if m and isinstance(tree, exp.Select) and not tree.args.get("joins"):
        alias = m.group(1) or "LEVEL"
        limit_n = m.group(2)
        rules.add("F1")
        return sqlglot.parse_one(
            f"SELECT `generate_series` AS `{alias}` FROM TABLE(generate_series(1, {limit_n})) AS `_gs`",
            read="starrocks",
        )

    if isinstance(tree, exp.Select) and not tree.args.get("joins") and isinstance(tree.args.get("connect"), exp.Connect):
        conn_node: exp.Connect = tree.args["connect"]
        start_cond = conn_node.args.get("start")
        connect_cond = conn_node.args.get("connect")
        frm = tree.args.get("from_")
        if tree.args.get("where") is not None:
            # Oracle evaluates WHERE after building the hierarchy (children of filtered rows survive);
            # pushing it into the recursive CTE would prune the traversal.
            raise CompileFailure("F2-CONNECT-BY-WHERE", "Hierarchical query with WHERE filter requires MANUAL rewrite")
        if start_cond is not None and connect_cond is not None and frm and isinstance(frm.this, exp.Table):
            base_tbl: exp.Table = frm.this.copy()
            tbl_alias = base_tbl.alias.upper() if base_tbl.alias else "A"
            if not base_tbl.alias:
                base_tbl.set("alias", exp.TableAlias(this=exp.Identifier(this=tbl_alias)))

            col_names: List[str] = []
            seen_cols: Set[str] = set()
            anchor_exprs: List[exp.Expression] = []
            rec_exprs: List[exp.Expression] = []
            level_alias = "LEVEL_"

            for idx, expr in enumerate(tree.expressions, 1):
                cname = (expr.alias_or_name or f"COL_{idx}").upper()
                if cname in seen_cols:
                    cname = f"{cname}_{idx}"
                seen_cols.add(cname)
                col_names.append(cname)
                inner = expr.this if isinstance(expr, exp.Alias) else expr

                if isinstance(inner, exp.Column) and inner.name.upper() == "LEVEL":
                    level_alias = cname
                    anchor_exprs.append(exp.alias_(exp.Literal.number(1), cname))
                    rec_exprs.append(
                        exp.alias_(
                            exp.Add(this=exp.column(level_alias, table="_rcte"), expression=exp.Literal.number(1)),
                            cname,
                        )
                    )
                elif isinstance(inner, exp.ConnectByRoot) or (
                    isinstance(inner, exp.Anonymous) and str(inner.this).upper() == "CONNECT_BY_ROOT"
                ):
                    root_arg = inner.this.copy() if isinstance(inner, exp.ConnectByRoot) else inner.expressions[0].copy()
                    for c in root_arg.find_all(exp.Column):
                        if not c.table:
                            c.set("table", exp.Identifier(this=tbl_alias))
                    anchor_exprs.append(exp.alias_(root_arg, cname))
                    rec_exprs.append(exp.alias_(exp.column(cname, table="_rcte"), cname))
                elif isinstance(inner, exp.Anonymous) and str(inner.this).upper() == "SYS_CONNECT_BY_PATH" and len(inner.expressions) == 2:
                    p_col = inner.expressions[0].copy()
                    p_sep = inner.expressions[1].copy()
                    for c in p_col.find_all(exp.Column):
                        if not c.table:
                            c.set("table", exp.Identifier(this=tbl_alias))
                    cast_col = exp.Cast(this=p_col, to=exp.DataType.build("VARCHAR"))
                    # CONCAT_WS('', ...) skips NULL like Oracle's path concatenation (CONCAT would return NULL)
                    anchor_path = _anon("CONCAT_WS", exp.Literal.string(""), p_sep.copy(), cast_col.copy())
                    rec_path = _anon("CONCAT_WS", exp.Literal.string(""), exp.column(cname, table="_rcte"), p_sep.copy(), cast_col.copy())
                    anchor_exprs.append(exp.alias_(anchor_path, cname))
                    rec_exprs.append(exp.alias_(rec_path, cname))
                elif isinstance(inner, exp.Prior):
                    if not isinstance(inner.this, exp.Column):
                        raise CompileFailure("F2-CONNECT-BY-COMPLEX", "PRIOR expression in SELECT requires MANUAL rewrite")
                    p_cname = inner.this.name.upper()
                    anchor_exprs.append(exp.alias_(exp.Null(), cname))
                    rec_exprs.append(exp.alias_(exp.column(p_cname, table="_rcte"), cname))
                elif any(isinstance(n, (exp.ConnectByRoot, exp.Prior)) for n in inner.walk()):
                    raise CompileFailure("F2-CONNECT-BY-COMPLEX", "Nested CONNECT_BY_ROOT/PRIOR inside complex expression")
                else:
                    a_copy = inner.copy()
                    r_copy = inner.copy()
                    for c in a_copy.find_all(exp.Column):
                        if not c.table:
                            c.set("table", exp.Identifier(this=tbl_alias))
                    for c in r_copy.find_all(exp.Column):
                        if not c.table:
                            c.set("table", exp.Identifier(this=tbl_alias))
                    anchor_exprs.append(exp.alias_(a_copy, cname))
                    rec_exprs.append(exp.alias_(r_copy, cname))

            anchor_sel = exp.Select(expressions=anchor_exprs)
            anchor_sel.set("from_", exp.From(this=base_tbl.copy()))
            where_cond = start_cond.copy()
            if tree.args.get("where"):
                where_cond = exp.And(this=tree.args["where"].this.copy(), expression=where_cond)
            anchor_sel.set("where", exp.Where(this=where_cond))

            join_on = connect_cond.copy()
            for pnode in list(join_on.find_all(exp.Prior)):
                inner_p = pnode.this.copy()
                for c in inner_p.find_all(exp.Column):
                    c.set("table", exp.Identifier(this="_rcte"))
                pnode.replace(inner_p)
            for c in join_on.find_all(exp.Column):
                if not c.table:
                    c.set("table", exp.Identifier(this=tbl_alias))

            rec_sel = exp.Select(expressions=rec_exprs)
            rec_sel.set("from_", exp.From(this=base_tbl.copy()))
            rec_sel.append("joins", exp.Join(this=exp.Table(this=exp.Identifier(this="_rcte")), on=join_on))
            if tree.args.get("where"):
                rec_where = tree.args["where"].this.copy()
                for c in rec_where.find_all(exp.Column):
                    if not c.table:
                        c.set("table", exp.Identifier(this=tbl_alias))
                rec_sel.set("where", exp.Where(this=rec_where))

            union_node = exp.Union(this=anchor_sel, expression=rec_sel, distinct=False)
            outer_sel = exp.Select(expressions=[exp.Star()])
            outer_sel.set("from_", exp.From(this=exp.Table(this=exp.Identifier(this="_rcte"))))
            outer_sel.set(
                "with_",
                exp.With(
                    expressions=[
                        exp.CTE(
                            this=union_node,
                            alias=exp.TableAlias(
                                this=exp.Identifier(this="_rcte"),
                                columns=[exp.Identifier(this=cn) for cn in col_names],
                            ),
                        )
                    ],
                    recursive=True,
                ),
            )
            rules.add("F2")
            return outer_sel

    raise CompileFailure("F2-CONNECT-BY", "General START WITH ... CONNECT BY requires MANUAL or recursive CTE rewrite")


def _is_top_level_conjunct(node: exp.Expression, where: exp.Where) -> bool:
    p = node.parent
    while p is not None and p is not where:
        if not isinstance(p, (exp.And, exp.Paren)):
            return False
        p = p.parent
    return p is where


def _handle_rownum(tree: exp.Expression, rules: Set[str]) -> exp.Expression:
    """
    Rule E1, E2, E4 for Oracle ROWNUM filters:
    - E1: WHERE ... AND ROWNUM <= n (top-level conjunct, no aggregation at that level) -> LIMIT n
    - E2: SELECT * FROM (SELECT ... ORDER BY x) WHERE ROWNUM <= n -> push LIMIT into subquery
    - E4: ROWNUM > n, ROWNUM under OR/NOT, or ROWNUM with GROUP BY / aggregates / DISTINCT -> FAIL
      (Oracle applies ROWNUM before grouping; LIMIT would apply after it).
    """
    for sel in list(tree.find_all(exp.Select)):
        where = sel.args.get("where")
        if not where:
            continue
        for cmp_node in list(where.find_all((exp.LTE, exp.LT, exp.EQ, exp.GT, exp.GTE))):
            left, right = cmp_node.this, cmp_node.expression
            if isinstance(left, exp.Column) and not left.table and left.name.upper() == "ROWNUM":
                if isinstance(cmp_node, (exp.GT, exp.GTE)):
                    raise CompileFailure("E4-ROWNUM-GT", "ROWNUM > n pagination requires manual ROW_NUMBER() rewrite")
                if not _is_top_level_conjunct(cmp_node, where):
                    raise CompileFailure("E4-ROWNUM-COMPLEX", "ROWNUM predicate under OR/NOT requires MANUAL rewrite")
                if sel.args.get("group") or sel.args.get("distinct") or any(
                    isinstance(n, exp.AggFunc) and n.find_ancestor(exp.Select) is sel for n in sel.find_all(exp.AggFunc)
                ):
                    raise CompileFailure("E4-ROWNUM-AGG", "ROWNUM with GROUP BY/aggregate/DISTINCT filters rows before grouping in Oracle")
                if not (isinstance(right, exp.Literal) and not right.is_string):
                    raise CompileFailure("E4-ROWNUM-EXPR", "ROWNUM compared to a non-literal requires MANUAL rewrite")
                n_val = int(right.this)
                if isinstance(cmp_node, exp.LT):
                    n_val -= 1
                if isinstance(cmp_node, exp.EQ) and n_val != 1:
                    raise CompileFailure("E4-ROWNUM-EQ", f"ROWNUM = {n_val} (!= 1) is always false in Oracle")
                cmp_node.replace(exp.true())
                frm = sel.args.get("from_")
                if frm and isinstance(frm.this, exp.Subquery) and isinstance(frm.this.this, exp.Select):
                    sub_sel = frm.this.this
                    if sub_sel.args.get("order") and not sub_sel.args.get("limit"):
                        rules.add("E2")
                        sub_sel.set("limit", exp.Limit(expression=exp.Literal.number(n_val)))
                        continue
                rules.add("E1")
                sel.set("limit", exp.Limit(expression=exp.Literal.number(n_val)))
    return tree
