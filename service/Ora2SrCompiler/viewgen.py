"""
viewgen.py - Python port of the view generator of Oracle 204 (2026-11-19).

PL/SQL chain it replaces (UI menu -> PR_MENURULE_GENENGINECALC002):
  PR_GENVIEWCODE_JOB001(purpose)
    - DELETE calcmap rows without DESTINATION_VIEW / PURPOSE_CODE
    - PARGEN_TREE_ENGINE_CALC_MAP000ORG := VWTREE_ENGINE_CALC_MAP000ORG_NEW          -> build_tree()
    - job: PR_ENGINE_CALCMAP_VIEW001_NEW(purpose)  SQL text of every destination view  -> PurposeGenerator
           PR_ENGINE_GENENGINECALCRUN001(purpose)  CREATE VIEW on Oracle               -> viewcreate.py

PurposeGenerator mirrors PR_ENGINE_CALCMAP_VIEW001_NEW statement by statement (same variable names, lower case),
including its Oracle semantics: '' is NULL but ' ' is not, TRIM removes blanks only, comparisons with NULL are
UNKNOWN, a NULL source in DBMS_LOB.APPEND fails, SELECT INTO with several rows fails the whole purpose.

mode="v1" reproduces the procedure deployed until 2026-11-19 08:07 (it generated almost every row stored today),
mode="v2" the audited version deployed then (plsql/05_*.sql). The differences are listed in V1_DIFFERENCES.

Where the PL/SQL is not deterministic (ROWNUM = 1 over a DISTINCT, the order of a DISTINCT list, ROW_NUMBER over
ties), Hints carries the choice the stored run made (read back from LOG_ROOT_TABLE / LOG_ALIAS_MAP) so that the
equality harness compares like with like; without hints a fixed rule is used (documented at each place).
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Dict, Iterable, List, Optional, Sequence, Set, Tuple

V1_DIFFERENCES = (
    "FN_STANDARD_SELECT001: v1 REPLACE('b.'/'B.') anywhere, v2 only a standalone alias",
    "FN_STANDARD_SELECT001_ORG: v1 replaced 'b.' by '<alias>.' even with a NULL alias ('.')",
    "FN_ADD_ALIAS: v1 REPLACE of the first argument name anywhere; v_field VARCHAR2(100) (longer -> ORA-06502)",
    "template WHERE / HAVING / GROUP-SELECT: v1 copied the substituted *001 text into *002",
    "multi-view flush: v1 appended WHERE001/GROUP001 to the template, no CONNECT BY / ORDER BY, kept COUNT_GROUP",
    "multi-view flush: v1 reset L_CLOB_LEVEL001/002 to ' SELECT '",
)


class GenError(Exception):
    """An error that makes PR_ENGINE_CALCMAP_VIEW001_NEW stop (its WHEN OTHERS logs and generates nothing more)."""


# ======================================================================================================================
# Oracle semantics
# ======================================================================================================================
def nul(s):
    """VARCHAR2: the empty string is NULL."""
    return None if s is None or s == "" else s


def o_trim(s) -> Optional[str]:
    s = nul(s)
    return None if s is None else nul(s.strip(" "))


def o_upper(s) -> Optional[str]:
    s = nul(s)
    return None if s is None else s.upper()


def o_nvl(s, d):
    return d if nul(s) is None else s


def o_eq(a, b) -> bool:
    a, b = nul(a), nul(b)
    return a is not None and b is not None and a == b


def o_ne(a, b) -> bool:
    a, b = nul(a), nul(b)
    return a is not None and b is not None and a != b


def cat(*xs) -> str:
    """|| treats NULL as ''."""
    return "".join(x for x in xs if x is not None)


_LIKE_CACHE: Dict[str, re.Pattern] = {}


def like(s, pat: str) -> bool:
    s = nul(s)
    if s is None:
        return False
    rx = _LIKE_CACHE.get(pat)
    if rx is None:
        rx = re.compile("".join(".*" if c == "%" else "." if c == "_" else re.escape(c) for c in pat), re.S)
        _LIKE_CACHE[pat] = rx
    return rx.fullmatch(s) is not None


def instr(s, sub) -> Optional[int]:
    s, sub = nul(s), nul(sub)
    if s is None or sub is None:
        return None
    return s.find(sub) + 1


def num_eq(a, b) -> bool:
    if a is None or b is None:
        return False
    try:
        return float(a) == float(b)
    except (TypeError, ValueError):
        return False


def num_lt(a, b) -> bool:
    if a is None or b is None:
        return False
    return float(a) < float(b)


def to_char_num(n) -> Optional[str]:
    """TO_CHAR(NUMBER) as PL/SQL converts a NUMBER into VARCHAR2 (only equality of the text matters here)."""
    if n is None:
        return None
    f = float(n)
    if f.is_integer():
        return str(int(f))
    s = repr(f)
    return s[1:] if s.startswith("0.") else ("-" + s[2:] if s.startswith("-0.") else s)


def seq4(n: int) -> str:
    return str(10000 + n)[1:5]  # SUBSTR(TO_CHAR(10000 + n), 2, 4)


def asc_key(v):
    """ORDER BY v ASC: NULLS LAST."""
    v = nul(v) if isinstance(v, str) or v is None else v
    return (1, 0) if v is None else (0, v)


# [[:space:]] of Oracle regular expressions
SP = "[ \\t\\n\\r\\f\\v]"
_DUAL_ALIAS_RE = re.compile(f"([Ff][Rr][Oo][Mm]|[Jj][Oo][Ii][Nn]){SP}+[Dd][Uu][Aa][Ll]{SP}+[A-Za-z0-9_]+")
_STANDALONE_B_RE = re.compile(r'(^|[^A-Za-z0-9_$#".])[bB]\.')
_FIRST_ARG_RE = re.compile(r"\(([^,)]+)")
_IDENT_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_$#]*$")
_COMPACT = (
    (re.compile(f",{SP}+"), ","),
    (re.compile(f"{SP}+AS{SP}+"), " AS "),
    (re.compile(f"{SP}+FROM{SP}+"), " FROM "),
    (re.compile(f"{SP}+UNION{SP}+ALL{SP}+SELECT{SP}+"), "\nUNION ALL\nSELECT "),
)
VARCHAR_MAX_CHARS = 31999
SENTINEL = "\x00"

# multi-line literals of PR_ENGINE_CALCMAP_VIEW001_NEW, byte for byte (checked against USER_SOURCE)
SEP_JOIN_AND = " \n" + " " * 62 + "AND "
SEP_WHERE_AND = "\n" + " " * 44 + "AND "
TEMP_JOIN_PREFIX = "\n" + " " * 28
TEMP_JOIN_ON = " " * 15 + "ON " + "\n" + " " * 46


def remove_dual_alias(s: str) -> str:
    return _DUAL_ALIAS_RE.sub(lambda m: m.group(1) + " DUAL", s)


def varchar_copy(clob: str) -> str:
    """PR_UPDATE_ALLTBCLOB001/002: whitespace compaction above 31999 characters, then the first 31999 characters."""
    if len(clob) > VARCHAR_MAX_CHARS:
        for rx, rep in _COMPACT:
            clob = rx.sub(rep, clob)
    return clob[:VARCHAR_MAX_CHARS]


def utf8_len(s: Optional[str]) -> int:
    return len(s.encode("utf-8")) if s else 0


# ======================================================================================================================
# Inputs
# ======================================================================================================================
@dataclass
class CalcRow:
    """One PARATB_ENGINE_CALCMAP001 row, raw values."""
    rowid_key: tuple
    myid: Optional[int]
    mytime: object
    purpose_code: Optional[str]
    source_data: Optional[str]
    field_seq: Optional[float]
    field_type: Optional[str]
    field_alias: Optional[str]
    field_desc: Optional[str]
    table_from: Optional[str]
    table_to: Optional[str]
    field_from: Optional[str]
    field_to: Optional[str]
    field_formula: Optional[str]
    status: Optional[str]
    destination_view: Optional[str]
    updated_time: object = None


@dataclass
class TmRow:
    """TM_RECON_TABLEFIELD_MAP001_NEW (what the main loop reads)."""
    myid: Optional[int]
    purpose_code: Optional[str]
    lov_seq: Optional[float]
    field_type: Optional[str]
    field_alias: Optional[str]
    table_from: Optional[str]
    table_to: Optional[str]
    field_from: Optional[str]
    field_to: Optional[str]
    field_formula: Optional[str]
    destination_view: Optional[str]
    run_order: Optional[int]
    run_order_join: Optional[int]
    field_seq: Optional[float]


_B64 = {c: i for i, c in enumerate("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/")}


def rowid_key(rowid: str) -> tuple:
    """Extended ROWID (OOOOOOFFFBBBBBBRRR, base64 digits) -> the order MIN(ROWID) uses."""
    return tuple(_B64.get(c, 0) for c in rowid)


class GenData:
    """Every table the generator reads, loaded once (bulk for the harness, lazily for one purpose)."""

    CALC_COLS = ("ROWIDTOCHAR(ROWID), MYID, MYTIME, PURPOSE_CODE, SOURCE_DATA, FIELD_SEQ, FIELD_TYPE, FIELD_ALIAS, "
                 "FIELD_DESC, TABLE_FROM, TABLE_TO, FIELD_FROM, FIELD_TO, "
                 "COALESCE(FIELD_FORMULA_CLOB, TO_CLOB(FIELD_FORMULA)) AS FIELD_FORMULA, "
                 "STATUS, DESTINATION_VIEW, UPDATED_TIME")

    def __init__(self, cur):
        self.cur = cur
        self.calc_by_purpose: Dict[str, List[CalcRow]] = {}
        self.lov: List[Tuple[Optional[str], Optional[float]]] = []
        self.keywords: List[Tuple[Optional[str], Optional[str]]] = []
        self.sysvars: List[Tuple[Optional[str], Optional[str]]] = []
        self.des_tables: Set[str] = set()
        self.columns: Dict[str, List[Tuple[str, str, int]]] = {}
        self.stored_tree: Dict[str, List[Tuple[Optional[str], Optional[str], Optional[str]]]] = {}
        self.log_alias: Dict[str, List[tuple]] = {}
        self.log_root: Dict[str, List[tuple]] = {}
        self._all_loaded = False

    # -- global, small ---------------------------------------------------------------------------------------------
    def load_globals(self) -> None:
        cur = self.cur
        cur.execute("SELECT LOV_VALUE, LOV_SEQ FROM PARTB_STATIC_ALLCODES WHERE PURPOSE_CODE = 'DATA_OPERATOR'")
        self.lov = [(nul(v), s) for v, s in cur.fetchall()]
        # natural order, as BULK COLLECT reads them (the order matters only when codes overlap)
        cur.execute("SELECT LOV_CODE, LOV_VALUE FROM VW_TBL_KEYWORD_GROUP")
        self.keywords = [(nul(c), nul(v)) for c, v in cur.fetchall()]
        cur.execute("SELECT LOV_CODE, LOV_VALUE FROM PARTB_STATIC_ALLCODES WHERE PURPOSE_CODE = 'DYNAMIC_SYSTEMVAR'")
        self.sysvars = [(nul(c), nul(v)) for c, v in cur.fetchall()]
        cur.execute("SELECT DISTINCT DESTINATION_VIEW FROM PARATB_ENGINE_CALCMAP001 "
                    "UNION SELECT DISTINCT TABLE_CODE FROM ALLTB_DEF_TABLEMAP")
        self.des_tables = {r[0] for r in cur.fetchall() if r[0]}

    # -- calcmap -----------------------------------------------------------------------------------------------------
    def _calc_rows(self, rows) -> None:
        for r in rows:
            cr = CalcRow(rowid_key(r[0]), r[1], r[2], nul(r[3]), nul(r[4]), r[5], nul(r[6]), nul(r[7]), nul(r[8]),
                         nul(r[9]), nul(r[10]), nul(_lob(r[11])), nul(_lob(r[12])), nul(_lob(r[13])), nul(r[14]),
                         nul(r[15]), r[16])
            self.calc_by_purpose.setdefault(cr.purpose_code, []).append(cr)

    def load_all(self) -> None:
        """Bulk load for the harness: calcmap, stored trees, alias/root logs and the needed column metadata."""
        cur = self.cur
        self.load_globals()
        cur.execute(f"SELECT {self.CALC_COLS} FROM PARATB_ENGINE_CALCMAP001")
        self._calc_rows(cur.fetchall())
        cur.execute("SELECT PURPOSE_CODE, MY_TABLE, PARENT_TABLE, TABLE_TYPE FROM PARGEN_TREE_ENGINE_CALC_MAP000ORG "
                    "WHERE PURPOSE_CODE IN (SELECT PURPOSE_CODE FROM PARATB_ENGINE_CALCMAP001)")
        for p, my, parent, tt in cur.fetchall():
            self.stored_tree.setdefault(p, []).append((nul(my), nul(parent), nul(tt)))
        cur.execute("SELECT PURPOSE_CODE, DESTINATION_VIEW, TABLE_FROM, TABLE_TO, FIELD_SEQ, ALIAS, LOG_ID FROM LOG_ALIAS_MAP")
        for p, d, f, t, s, a, lid in cur.fetchall():
            self.log_alias.setdefault(p, []).append((nul(d), nul(f), nul(t), s, nul(a), lid))
        cur.execute("SELECT PURPOSE_CODE, DESTINATION_VIEW, ROOT_TABLE, LOG_TIME FROM LOG_ROOT_TABLE")
        for p, d, rt, lt in cur.fetchall():
            self.log_root.setdefault(p, []).append((nul(d), nul(rt), lt))
        names = set(self.des_tables)
        for rows in self.calc_by_purpose.values():
            for r in rows:
                names.update(x for x in (o_upper(o_trim(r.table_from)), o_upper(o_trim(r.table_to))) if x)
        self._load_columns(names)
        self._all_loaded = True

    def load_purpose(self, purpose: str) -> None:
        cur = self.cur
        if not self.lov:
            self.load_globals()
        cur.execute(f"SELECT {self.CALC_COLS} FROM PARATB_ENGINE_CALCMAP001 WHERE PURPOSE_CODE = :1", [purpose])
        self.calc_by_purpose.pop(purpose, None)
        self._calc_rows(cur.fetchall())
        names = {x for r in self.calc_by_purpose.get(purpose, [])
                 for x in (r.destination_view, o_upper(o_trim(r.table_from)), o_upper(o_trim(r.table_to))) if x}
        self._load_columns(names - set(self.columns))
        up = purpose.upper()
        if up != purpose:  # alias lookups use UPPER(purpose): they read the stored rows of that other spelling
            cur.execute("SELECT PURPOSE_CODE, DESTINATION_VIEW, TABLE_FROM, TABLE_TO, FIELD_SEQ, ALIAS, LOG_ID "
                        "FROM LOG_ALIAS_MAP WHERE PURPOSE_CODE = :1", [up])
            self.log_alias[up] = [(nul(d), nul(f), nul(t), s, nul(a), lid) for _p, d, f, t, s, a, lid in cur.fetchall()]

    def _load_columns(self, names: Iterable[str]) -> None:
        wanted = sorted({n for n in names if n})
        for n in wanted:
            self.columns.setdefault(n, [])
        for i in range(0, len(wanted), 900):
            chunk = wanted[i:i + 900]
            binds = ",".join(f":{k + 1}" for k in range(len(chunk)))
            self.cur.execute(f"SELECT TABLE_NAME, COLUMN_NAME, DATA_TYPE, COLUMN_ID FROM USER_TAB_COLUMNS "
                             f"WHERE TABLE_NAME IN ({binds})", chunk)
            for t, c, dt, cid in self.cur.fetchall():
                self.columns.setdefault(t, []).append((c, dt, cid))
        for n in wanted:
            self.columns[n].sort(key=lambda x: x[2])

    def table_columns(self, table: Optional[str]) -> List[Tuple[str, str, int]]:
        """USER_TAB_COLUMNS of any table (FN_ADD_ALIAS), column_id order."""
        if not table:
            return []
        if table not in self.columns:
            self._load_columns([table])
        return self.columns.get(table, [])

    def des_metadata(self, table: Optional[str]) -> List[Tuple[str, str, int]]:
        """VW_GET_DES_METADATA rows of a table (only destination views and ALLTB_DEF_TABLEMAP tables), column_id order."""
        if not table or table not in self.des_tables:
            return []
        return self.table_columns(table)

    def lov_multiplicity(self, field_type: Optional[str]) -> int:
        """VWPARA_ENGINE_CALCMAP002 LEFT JOINs DATA_OPERATOR on FIELD_TYPE: duplicated LOV rows duplicate the row."""
        n = sum(1 for v, _ in self.lov if o_eq(v, field_type))
        return max(n, 1)


def _lob(v):
    if v is None:
        return None
    return v.read() if hasattr(v, "read") else v


# ======================================================================================================================
# Tree (VWTREE_ENGINE_CALC_MAP000ORG_NEW) and run order (VWTREE_ENGINE_CALC_MAP001_TEST)
# ======================================================================================================================
def build_tree(rows: Sequence[CalcRow]) -> List[Tuple[Optional[str], Optional[str], str]]:
    """PARGEN_TREE_ENGINE_CALC_MAP000ORG rows (MY_TABLE, PARENT_TABLE, TABLE_TYPE) for one purpose."""
    a0 = [r for r in rows if not (o_nvl(r.destination_view, "*") == o_nvl(r.purpose_code, "*")
                                  or o_nvl(r.destination_view, "*") == o_nvl(r.table_from, "*")
                                  or o_nvl(r.destination_view, "*") == o_nvl(r.table_to, "*"))]
    input_nodes = {o_upper(o_trim(r.table_from)) for r in a0 if r.table_from is not None}
    input_nodes |= {o_upper(o_trim(r.table_to)) for r in a0 if r.table_to is not None}
    dests = {r.destination_view for r in a0 if r.destination_view is not None}
    out = [(n, None, "ROOT") for n in sorted(x for x in input_nodes if x is not None and x not in dests)]
    if None in input_nodes and None not in dests:
        out.append((None, None, "ROOT"))
    ft = {(o_upper(o_trim(r.table_from)), o_upper(o_trim(r.destination_view)), "FROM") for r in a0 if r.table_from is not None}
    ft |= {(o_upper(o_trim(r.table_to)), o_upper(o_trim(r.destination_view)), "TO") for r in a0 if r.table_to is not None}
    return out + sorted(ft, key=lambda x: (x[2], x[0] or "", x[1] or ""))


def run_orders(tree: Sequence[Tuple[Optional[str], Optional[str], Optional[str]]],
               tie_break: Optional[Dict[str, int]] = None) -> Dict[str, int]:
    """PARENT_TABLE -> RUN_ORDER of VWTREE_ENGINE_CALC_MAP001_TEST for one purpose (ROOT tables excluded).

    Node depth = MAX(LEVEL) of the CONNECT BY rows where the node is MY_TABLE; nodes that are never reached get 0.
    ROW_NUMBER() OVER (ORDER BY DEPTH DESC) has no tie-break in the view; ties are broken by tie_break (stored order)
    and then by name."""
    inner = set()
    for my, parent, _ in tree:
        inner.add((None if parent is None else my, my if parent is None else parent))
    children: Dict[Optional[str], List[Tuple[Optional[str], Optional[str]]]] = {}
    for row in inner:
        children.setdefault(row[0], []).append(row)
    depth: Dict[str, int] = {}
    budget = [200000]

    def walk(row, level, path):
        budget[0] -= 1
        if budget[0] < 0:
            return
        my, parent = row
        if my is not None:
            depth[my] = max(depth.get(my, 0), level)
        for ch in children.get(parent, []):
            if parent is None or ch in path:  # NOCYCLE: a row that is already an ancestor is not expanded again
                continue
            path.add(ch)
            walk(ch, level + 1, path)
            path.discard(ch)

    for start in [r for r in inner if r[0] is None]:
        walk(start, 1, {start})
    nodes = {my for my, _, _ in tree} | {parent for _, parent, _ in tree if parent is not None}
    combined = [(n, depth.get(n, 0)) for n in nodes]
    tb = tie_break or {}
    combined.sort(key=lambda x: (-x[1], tb.get(x[0], 1 << 30), x[0] or ""))
    roots = {my for my, _, tt in tree if tt == "ROOT"}
    out = {}
    for i, (n, _) in enumerate(combined, 1):
        if n is not None and n not in roots:
            out[n] = i
    return out


def run_order_join(rows: Sequence[CalcRow]) -> Dict[int, int]:
    """id(row) -> RUN_ORDER_JOIN of VWPARA_ENGINE_CALCMAP002_TEST (0 when the row is not in the join tree).

    CONNECT BY runs over all rows of the purpose (the WHERE clause is applied afterwards), so MIN(LEVEL) of a JOIN
    row is 1 + the shortest chain of TABLE_FROM -> TABLE_TO steps from a start table."""
    joins = [r for r in rows if like(r.field_type, "%JOIN%")]
    tos = {r.table_to for r in joins if o_ne(r.table_to, r.table_from)}
    starts = {r.table_from for r in joins if r.table_from is not None and r.table_from not in tos}
    dist: Dict[str, int] = {t: 1 for t in starts}
    frontier = list(starts)
    by_from: Dict[str, List[CalcRow]] = {}
    for r in rows:
        if r.table_from is not None:
            by_from.setdefault(r.table_from, []).append(r)
    while frontier:
        nxt = []
        for t in frontier:
            for r in by_from.get(t, []):
                if r.table_to is not None and r.table_to not in dist:
                    dist[r.table_to] = dist[t] + 1
                    nxt.append(r.table_to)
        frontier = nxt
    keys = {}
    for r in joins:
        if o_ne(r.table_from, r.table_to) and r.table_from in dist:
            k = (r.table_from, r.table_to, r.field_from, r.field_to, r.field_type)
            keys[k] = min(keys.get(k, 1 << 30), dist[r.table_from])
    out = {}
    for r in rows:
        k = (r.table_from, r.table_to, r.field_from, r.field_to, r.field_type)
        out[id(r)] = keys.get(k, 0) if all(x is not None for x in k) else 0
    return out


_GROUP3 = ("GROUPBY", "UNIONALL", "ORDERBY")


def lov_seqs(data: GenData, field_type: Optional[str]) -> List[float]:
    """VWPARA_ENGINE_CALCMAP002_TEST: the rows of DATA_OPERATOR a calcmap row joins (UNION removes duplicates)."""
    normalized = None
    if field_type is not None:
        normalized = o_upper(o_trim(re.sub(r"[^0-9a-zA-Z]", "", field_type.replace("\x00", ""))))
    seqs = []
    for v, s in data.lov:
        if v in _GROUP3:
            hit = normalized is not None and normalized == v
        else:
            hit = v is not None and o_eq(field_type, v)
        if hit and s not in seqs:
            seqs.append(s)
    return seqs


# ======================================================================================================================
# The generator
# ======================================================================================================================
@dataclass
class Hints:
    """Choices the stored PL/SQL run made where the PL/SQL itself is not deterministic."""
    desview_order: Optional[List[str]] = None  # DISTINCT destination_view loop order (from LOG_ALIAS_MAP LOG_ID)
    roots: Dict[str, str] = field(default_factory=dict)  # destination view -> LOG_ROOT_TABLE.ROOT_TABLE
    run_order_tie: Optional[Dict[str, int]] = None


@dataclass
class ViewOut:
    view_code: str
    execute_level: int
    rule_name: str
    clob001: str  # ALLTB_CODE2CLOB.MYCLOB (the Oracle view SQL before TBENGEN replacement)
    clob002: str  # template with @@VAR@@ (ALLTB_CODE2VARCHAR001_ORG before the 31999 cut)

    @property
    def varchar001(self) -> str:
        return varchar_copy(self.clob001)

    @property
    def varchar002(self) -> str:
        return varchar_copy(self.clob002)


@dataclass
class GenOutput:
    purpose_code: str
    mode: str
    views: List[ViewOut] = field(default_factory=list)
    alias_rows: List[tuple] = field(default_factory=list)  # LOG_ALIAS_MAP
    root_rows: List[tuple] = field(default_factory=list)   # LOG_ROOT_TABLE
    matrix_rows: List[tuple] = field(default_factory=list)  # LOGTB_GENMATRIX_TBLFLD001 (write-only log)
    error: Optional[str] = None
    notes: List[str] = field(default_factory=list)


class PurposeGenerator:
    def __init__(self, data: GenData, purpose: str, mode: str = "v2", hints: Optional[Hints] = None,
                 tree: Optional[Sequence[tuple]] = None):
        if mode not in ("v0", "v1", "v2", "v3"):
            raise ValueError(mode)
        self.d = data
        self.purpose = purpose
        self.mode = mode
        self.v1 = mode in ("v0", "v1")
        # v0: the procedure as it ran in December 2025 (alias lookup without the FIELD_SEQ condition, which a
        # "--" line in the source still marks); harness counterfactual only
        self.alias_seq_match = mode != "v0"
        # v3 (Python generator default from 2026-11-19): v2 + the alias lookup treats two NULL FIELD_SEQ as equal.
        # v1/v2 compare "field_seq = L_FIELD_SEQ", which is UNKNOWN for NULL, so every JOIN leg of rows without
        # FIELD_SEQ got alias B1 (duplicate aliases, ORA-00904/00918); v0 had no FIELD_SEQ condition at all.
        self.alias_seq_nullsafe = mode == "v3"
        self.hints = hints or Hints()
        self.rows = list(data.calc_by_purpose.get(purpose, []))
        self.tree = list(tree) if tree is not None else build_tree(self.rows)
        self.out = GenOutput(purpose, mode)
        self.alias_db: List[tuple] = []  # LOG_ALIAS_MAP rows of this run: (purpose, dest, from, to, seq, alias)
        self.root_db: List[tuple] = []   # LOG_ROOT_TABLE rows of this run: (purpose, dest, root)
        # harness only: every keyword / DYNAMIC_SYSTEMVAR substitution leaves SENTINEL instead of today's value,
        # so a stored SQL that differs only by the values of that time can be recognised
        self.sentinel = False

    # -- functions called by the procedure -----------------------------------------------------------------------
    def _repl(self, s: str, old, new) -> str:
        old = nul(old)
        if old is None:
            return s
        if self.sentinel:
            return s.replace(old, SENTINEL)
        return s.replace(old, new or "")

    def fn_standard_select001(self, alias, text) -> Optional[str]:
        ret = nul(text)
        if ret is not None and utf8_len(ret) > 32000:
            raise GenError("FN_STANDARD_SELECT001: argument over VARCHAR2(32000)")
        a = o_upper(o_trim(alias))
        if ret is None:
            return None
        if a is not None:
            if self.v1:
                nxt = ret.replace("b.", a + ".").replace("B.", a + ".")
            else:
                nxt = _STANDALONE_B_RE.sub(lambda m: m.group(1) + a + ".", ret)
            if utf8_len(nxt) > 32000:
                return nul(ret)
            ret = nxt
        for code, value in self.d.keywords:
            nxt = self._repl(ret, code, value)
            if utf8_len(nxt) > 32000:
                return nul(ret)  # ORA-06502 caught by the function's handler: returns what it had
            ret = nxt
        for _ in range(5):
            old = ret
            for code, value in self.d.sysvars:
                nxt = self._repl(ret, code, value)
                if utf8_len(nxt) > 32000:
                    return nul(ret)
                ret = nxt
            if ret == old:
                break
        return nul(ret)

    def fn_standard_select001_org(self, alias, text) -> Optional[str]:
        ret = nul(text)
        a = o_upper(o_trim(alias))
        if ret is None:
            return None
        if self.v1:
            ret = ret.replace("b.", cat(a, ".")).replace("B.", cat(a, "."))
        elif a is not None:
            ret = _STANDALONE_B_RE.sub(lambda m: m.group(1) + a + ".", ret)
        if utf8_len(ret) > 32767:
            raise GenError("FN_STANDARD_SELECT001_ORG: result over 32767 bytes")
        return nul(ret)

    def fn_param_join(self, text) -> Optional[str]:
        ret = nul(text)
        if ret is None:
            return None
        if utf8_len(ret) > 32000:
            raise GenError("FN_PARAM_JOIN: argument over VARCHAR2(32000)")
        for code, value in self.d.sysvars:
            nxt = self._repl(ret, code, value)
            if utf8_len(nxt) > 32000:
                return nul(ret)
            ret = nxt
        return nul(ret)

    def fn_add_alias(self, p_flag, p_alias, p_field, p_table) -> Optional[str]:
        p_field = nul(p_field)
        v_count = sum(1 for c, _, _ in self.d.table_columns(p_table) if c == p_field) if p_field and p_table else 0
        v_field = None
        if p_field is not None and not like(p_field.upper(), "% OR %") and not like(p_field.upper(), "% EXISTS %"):
            m = _FIRST_ARG_RE.search(p_field)
            v_field = o_trim(m.group(1)) if m else None
            if self.v1 and v_field is not None and utf8_len(v_field) > 100:
                raise GenError("FN_ADD_ALIAS: v_field VARCHAR2(100) overflow (ORA-06502)")
        dot = instr(p_field, ".")
        paren = instr(o_trim(p_field), "(")
        flag_pos = p_flag is not None and p_flag > 0
        if dot is not None and dot > 0:
            res = p_field
        elif flag_pos and dot == 0 and paren == 0:
            res = cat(p_alias, ".", p_field)
        elif flag_pos and dot == 0 and paren is not None and paren > 0:
            if not self.v1 and v_field is not None and _IDENT_RE.match(v_field):
                # v_field is spliced into the pattern unescaped, as the PL/SQL does ('$' stays an anchor)
                rx = re.compile(r"(^|[^A-Za-z0-9_$#.'])(" + v_field + r")($|[^A-Za-z0-9_$#])")
                res = rx.sub(lambda m: m.group(1) + cat(p_alias, ".") + m.group(2) + m.group(3), p_field, count=1)
            else:
                res = p_field if v_field is None else p_field.replace(v_field, cat(p_alias, ".", v_field))
        elif p_flag is not None and p_flag == 0 and v_count > 0:
            res = cat(p_alias, ".", p_field)
        else:
            res = p_field
        res = nul(res)
        if res is not None and utf8_len(res) > 4000:
            raise GenError("FN_ADD_ALIAS: result over VARCHAR2(4000)")
        return res

    def _alias_rows_for(self, purpose_key) -> List[tuple]:
        if purpose_key == self.purpose:
            return self.alias_db
        # LOG_ALIAS_MAP keeps the raw purpose code; a lookup with another spelling reads another purpose's rows
        return [(purpose_key,) + r[:5] for r in self.d.log_alias.get(purpose_key, [])]

    @staticmethod
    def _one(rows: List, what: str):
        if len(rows) > 1:
            raise GenError(f"{what}: ORA-01422 exact fetch returns more than requested number of rows")
        return rows[0] if rows else None

    def fn_get_alias_new(self, desview, table_from, table_to, purpose, field_seq) -> Optional[str]:
        rows = self._alias_rows_for(purpose)
        hit = [r for r in rows if o_eq(r[1], desview) and o_eq(r[3], table_to) and o_eq(r[2], table_from) and num_eq(r[4], field_seq)]
        r = self._one(hit, "FN_GET_ALIAS_NEW")
        if r is not None:
            return r[5]
        hit = [r for r in rows if o_eq(r[1], desview) and o_eq(r[3], table_to) and r[2] is None]
        r = self._one(hit, "FN_GET_ALIAS_NEW")
        return r[5] if r is not None else None

    @staticmethod
    def _desc_first(rows: List[tuple]):
        """ORDER BY field_seq DESC FETCH FIRST 1 ROW: NULLS FIRST in descending order."""
        if not rows:
            return None
        return sorted(rows, key=lambda r: (0, 0) if r[4] is None else (1, -float(r[4])))[0]

    def fn_get_alias_new_v2(self, desview, table_from, table_to, purpose, field_seq) -> Optional[str]:
        if o_trim(table_to) is None:
            return None
        rows = [r for r in self._alias_rows_for(purpose) if o_eq(r[1], desview) and o_eq(r[3], table_to)]
        r = self._desc_first([x for x in rows if field_seq is None or num_eq(x[4], field_seq)])
        if r is None:
            r = self._desc_first([x for x in rows if num_lt(x[4], field_seq)])
        if r is None:
            nulls = [x for x in rows if x[2] is None]
            r = nulls[0] if nulls else None
        return r[5] if r is not None else None

    def fn_get_roottbl(self, purpose, desview) -> Optional[str]:
        if nul(purpose) is None or nul(desview) is None:
            return None
        # WHERE ... AND ROWNUM = 1: never TOO_MANY_ROWS, any matching row
        hit = [r[2] for r in self.root_db if o_eq(r[0], purpose) and o_eq(r[1], desview)]
        return hit[0] if hit else None

    # -- inputs of the main loop -----------------------------------------------------------------------------------
    def tm_rows(self) -> List[TmRow]:
        """TM_RECON_TABLEFIELD_MAP001_NEW for the purpose, in the order of the BULK COLLECT."""
        ro = run_orders(self.tree, self.hints.run_order_tie)
        roj = run_order_join(self.rows)
        out = []
        for r in self.rows:
            if r.destination_view not in ro:  # A.DESTINATION_VIEW = B.PARENT_TABLE (raw = UPPER(TRIM()) name)
                continue
            for s in lov_seqs(self.d, r.field_type):
                out.append((r, TmRow(r.myid, o_upper(r.purpose_code), s, o_upper(o_trim(r.field_type)),
                                     o_upper(o_trim(r.field_alias)), o_upper(o_trim(r.table_from)),
                                     o_upper(o_trim(r.table_to)), r.field_from, r.field_to, r.field_formula,
                                     r.destination_view, ro[r.destination_view], roj[id(r)], r.field_seq)))
        out.sort(key=lambda x: (asc_key(x[1].field_seq), asc_key(x[1].run_order), asc_key(x[1].lov_seq),
                                asc_key(x[1].run_order_join), asc_key(x[1].table_from), asc_key(x[1].table_to),
                                asc_key(x[1].myid)))
        return [t for _, t in out]

    def _vwpara002(self, dest=None):
        """VWPARA_ENGINE_CALCMAP002 rows (FIELD_TYPE raw) of the purpose, optionally of one destination view."""
        for r in self.rows:
            if dest is not None and not o_eq(r.destination_view, dest):
                continue
            for _ in range(self.d.lov_multiplicity(r.field_type)):
                yield r

    # -- section 2: alias map (LOG_ALIAS_MAP / LOG_ROOT_TABLE) -----------------------------------------------------
    def build_alias_map(self):
        grp_all = [r for r in self.rows if like(o_upper(r.field_type), "%JOIN%")]  # VWGRP_ENGINE_CALC_MAP001_2
        with_to = [r for r in grp_all if o_trim(r.table_to) is not None]
        distinct_dest = []
        for r in sorted(with_to, key=lambda x: (asc_key(x.field_seq), asc_key(x.myid))):
            if r.destination_view not in distinct_dest:
                distinct_dest.append(r.destination_view)
        if self.hints.desview_order:
            pos = {d: i for i, d in enumerate(self.hints.desview_order)}
            distinct_dest.sort(key=lambda d: pos.get(o_upper(d), 1 << 30))
        alias_map: List[dict] = []
        l_root_table = None
        l_b_alias_index = 1
        for l_desview in distinct_dest:
            rows = [r for r in with_to if r.destination_view == l_desview]
            groups: Dict[tuple, CalcRow] = {}
            for r in rows:
                k = (r.table_from, r.table_to, r.destination_view, r.field_seq)
                if k not in groups or r.rowid_key < groups[k].rowid_key:
                    groups[k] = r
            grp = sorted(groups.values(), key=lambda x: (asc_key(x.field_seq), asc_key(x.myid)))
            # 2.2 root: a TABLE_FROM that is no other row's TABLE_TO. ROWNUM = 1 over a DISTINCT picks any candidate;
            # without a hint the candidate of the earliest row (FIELD_SEQ, MYID) is used. A NULL TABLE_FROM is a
            # candidate too (NOT EXISTS with "= NULL" is always true) and is taken last.
            cands: List[Optional[str]] = []
            for f in sorted(rows, key=lambda x: (asc_key(x.field_seq), asc_key(x.myid))):
                if f.table_from in cands:
                    continue
                if not any(o_eq(i.table_to, f.table_from) and o_ne(i.table_from, i.table_to) for i in rows):
                    cands.append(f.table_from)
            cands.sort(key=lambda x: x is None)
            l_root_table = None
            if cands:
                hinted = self.hints.roots.get(o_upper(l_desview))
                l_root_table = hinted if hinted in cands else cands[0]
                self.root_db.append((self.purpose, l_desview, l_root_table))
                self.out.root_rows.append((self.purpose, l_desview, l_root_table))
                if len(cands) > 1:
                    self.out.notes.append(f"ROOT_AMBIGUOUS:{l_desview}:{'|'.join(cands)}")
            if l_root_table is not None and grp:
                e = {"dest": l_desview, "from": None, "to": o_upper(l_root_table), "seq": 0, "alias": "A"}
                alias_map.append(e)
                self._log_alias(e)
                l_b_alias_index = 1
            for g in grp:
                if o_eq(g.table_to, l_root_table) and (g.table_from is None or num_eq(g.field_seq, 0)):
                    continue
                e = {"dest": o_upper(g.destination_view), "from": o_upper(g.table_from), "to": o_upper(g.table_to),
                     "seq": g.field_seq, "alias": "B" + str(l_b_alias_index)}
                alias_map.append(e)
                self._log_alias(e)
                l_b_alias_index += 1
        return alias_map, l_root_table

    def _log_alias(self, e: dict) -> None:
        row = (self.purpose, o_upper(e["dest"]), o_upper(e["from"]), o_upper(e["to"]), e["seq"], e["alias"])
        self.alias_db.append(row)
        self.out.alias_rows.append(row)

    # -- the procedure -----------------------------------------------------------------------------------------------
    def run(self) -> GenOutput:
        try:
            self._run()
        except GenError as e:
            self.out.error = str(e)
        return self.out

    def _emit(self, view, level, rule, clob001, clob002) -> None:
        for v in self.out.views:  # ALLTB_CODE2VARCHAR001_ORG is keyed by VIEW_CODE, the registry by view as well
            if v.view_code == view:
                self.out.notes.append(f"VIEW_EMITTED_TWICE:{view}")
        self.out.views = [v for v in self.out.views if v.view_code != view]
        self.out.views.append(ViewOut(view, level, rule, clob001, clob002))

    def _run(self) -> None:
        P = self.purpose
        par = self.tm_rows()
        # L_COUNT_TYPE
        types = {r.field_type for r in self._vwpara002()}
        l_count_type = sum(1 for t in types if like(t, "%JOIN%") or o_eq(t, "SELECT"))
        # CNT_FF_JOIN / CNT_FTO_JOIN: every JOIN row x every distinct (type, from, to, dest) JOIN tuple
        jrows = [r for r in self._vwpara002() if like(r.field_type, "%JOIN%")]
        t1 = {(r.field_type, r.table_from, r.table_to, r.destination_view) for r in jrows}
        cnt_ff_join = sum(1 for r in jrows if r.field_from is not None) * len(t1)
        cnt_fto_join = sum(1 for r in jrows if r.field_to is not None) * len(t1)

        alias_map, l_root_table = self.build_alias_map()

        if par and like(o_upper(par[0].field_type), "%UNION%"):
            self._union(par)
        else:
            self._main(par, alias_map, l_root_table, l_count_type, cnt_ff_join, cnt_fto_join)

    # -- UNION purposes ----------------------------------------------------------------------------------------------
    def _union(self, par: List[TmRow]) -> None:
        P = self.purpose
        l_tablelist002 = "*"
        l_sep_select = " "
        s001 = " SELECT \n"
        s002 = " SELECT \n"
        l_sep_union = " "
        l_combined = "*"
        l_count_union = 0
        l_prev_table_to = ""
        l_prev_table_from = ""
        l_tablelist001 = None
        l_view_level = 1
        l_viewseq = l_fieldseq = None
        l_destination_view = None

        def cols_block(table, alias, s1, s2):
            sep = " "
            for c, dt, _ in sorted(self.d.des_metadata(table), key=lambda x: x[0]):  # ORDER BY COLUMN_NAME
                s1 += sep
                s2 += sep
                col = cat(alias, ".", o_trim(c)) if like(dt, "%DATE%") else cat(alias, ".", o_trim(c), " ", o_trim(c))
                s1 += col
                s2 += col
                sep = "  ,  "
            return s1, s2

        for i, r in enumerate(par, 1):
            l_fromflag = 0
            l_viewseq = seq4(l_view_level)
            l_fieldseq = seq4(i - 1)
            l_destination_view = r.destination_view
            l_table_to = r.table_to
            l_table_from = r.table_from
            l_type_join = r.field_type
            l_alias = " A"
            s001 += l_sep_union
            s002 += l_sep_union
            to_changed = o_ne(o_upper(o_trim(o_nvl(l_table_to, "*"))), o_upper(o_trim(o_nvl(l_prev_table_to, "*"))))
            from_same = (o_eq(o_upper(o_trim(o_nvl(l_table_from, "*"))), o_upper(o_trim(o_nvl(l_prev_table_from, "*"))))
                         or o_eq(o_upper(o_trim(o_nvl(l_table_from, "*"))), o_upper(o_trim(o_nvl(l_prev_table_to, "*")))))
            if l_count_union >= 1 and to_changed and from_same and o_trim(r.field_to) is not None:
                l_tablelist001 = o_upper(o_trim(r.table_to))
                l_fieldlist001 = self.fn_standard_select001(None, o_trim(r.field_to))
                key = cat(l_tablelist001, "|", l_fieldlist001)
                if ("*" + key + "*") not in l_combined:
                    l_combined += key + "*"
                    l_tablelist002 += cat(l_tablelist001, "*")
                    s001 = self._append(s001, l_fieldlist001)
                    s001 += cat(" FROM ", l_tablelist001, "\n", l_alias)
                    s002 = self._append(s002, o_trim(r.field_to))
                    s002 += cat(" FROM ", l_tablelist001, "\n", " A ")
                l_prev_table_to, l_prev_table_from, l_count_union = l_table_to, l_table_from, 0
                continue
            if l_count_union >= 1 and to_changed and from_same and o_trim(r.field_to) is None:
                l_tablelist001 = o_upper(o_trim(r.table_to))
                key = cat(l_tablelist001, "|*")
                if ("*" + key + "*") not in l_combined:
                    l_combined += key + "*"
                    l_tablelist002 += cat(l_tablelist001, "*")
                    s001, s002 = cols_block(l_tablelist001, l_alias, s001, s002)
                    s001 += cat(" FROM ", l_tablelist001, "\n", l_alias)
                    s002 += cat(" FROM ", l_tablelist001, "\n", l_alias)
                l_prev_table_to, l_prev_table_from, l_count_union = l_table_to, l_table_from, 0
                continue

            if like(o_upper(r.field_type), "%UNION%") and o_trim(r.field_from) is not None and o_trim(r.table_from) is not None:
                l_tablelist001 = o_upper(o_trim(r.table_from))
                l_fieldlist001 = self.fn_standard_select001(None, o_trim(r.field_from))
                key = cat(l_tablelist001, "|", l_fieldlist001)
                if ("*" + key + "*") not in l_combined:
                    l_combined += key + "*"
                    l_count_union += 1
                    l_fromflag = 1
                    l_tablelist002 += cat(l_tablelist001, "*")
                    s001 = self._append(s001, l_fieldlist001)
                    s002 = self._append(s002, o_trim(r.field_from))
                    s002 += cat(" FROM ", l_tablelist001, "\n", " A ")
                    s001 += cat(" FROM ", l_tablelist001, "\n", " A ")
            elif like(o_upper(r.field_type), "%UNION%") and o_trim(r.field_from) is None and o_trim(r.table_from) is not None:
                l_tablelist001 = o_upper(o_trim(r.table_from))
                key = cat(l_tablelist001, "|*")
                if ("*" + key + "*") not in l_combined:
                    l_combined += key + "*"
                    l_count_union += 1
                    l_fromflag = 1
                    l_tablelist002 += cat(l_tablelist001, "*")
                    s001, s002 = cols_block(l_tablelist001, " A", s001, s002)
                    s001 += cat(" FROM ", l_tablelist001, "\n", " A ")
                    s002 += cat(" FROM ", l_tablelist001, "\n", " A ")

            # INSTR(L_TABLELIST002, '*' || L_TABLELIST001 || '*') >= 0 is always TRUE unless L_TABLELIST001 is NULL...
            # ... and even then '**' concatenation is not NULL, so the condition only needs the TO fields.
            if like(o_upper(r.field_type), "%UNION%") and o_trim(r.field_to) is not None and o_trim(r.table_to) is not None:
                l_count_union += 1
                l_tablelist001 = o_upper(o_trim(r.table_to))
                l_fieldlist001 = self.fn_standard_select001(None, o_trim(r.field_to))
                key = cat(l_tablelist001, "|", l_fieldlist001)
                if ("*" + key + "*") not in l_combined:
                    l_combined += key + "*"
                    if l_fromflag >= 1:
                        l_sep_union = self._union_sep(l_type_join, l_sep_union)
                        s001 += l_sep_union
                        s002 += l_sep_union
                    l_tablelist002 += cat(l_tablelist001, "*")
                    s001 = self._append(s001, l_fieldlist001)
                    s002 = self._append(s002, o_trim(r.field_to))
                    s002 += cat(" FROM ", l_tablelist001, "\n", " B ")
                    s001 += cat(" FROM ", l_tablelist001, "\n", " B ")
            elif like(o_upper(r.field_type), "%UNION%") and o_trim(r.field_to) is None and o_trim(r.table_to) is not None:
                l_tablelist001 = o_upper(o_trim(r.table_to))
                key = cat(l_tablelist001, "|*")
                if ("*" + key + "*") not in l_combined:
                    l_combined += key + "*"
                    l_count_union += 1
                    if l_fromflag >= 1:
                        l_sep_union = self._union_sep(l_type_join, l_sep_union)
                        s001 += l_sep_union
                        s002 += l_sep_union
                    l_tablelist002 += cat(l_tablelist001, "*")
                    s001, s002 = cols_block(l_tablelist001, " B", s001, s002)
                    s001 += cat(" FROM ", l_tablelist001, "\n", " B ")
                    s002 += cat(" FROM ", l_tablelist001, "\n", " B ")
            l_prev_table_to = l_table_to
            l_prev_table_from = l_table_from

        rule = cat("AUTOGEN~ENGINECALC~", P, "~", l_viewseq, "~", l_fieldseq, "~", l_destination_view)
        self._emit(l_destination_view, l_view_level, rule, remove_dual_alias(s001), remove_dual_alias(s002))

    @staticmethod
    def _union_sep(type_join, current):
        if like(type_join, "%UNION"):
            return "\n UNION \nSELECT \n"
        if like(type_join, "%UNION%ALL%"):
            return "\n UNION ALL \nSELECT \n"
        return current

    @staticmethod
    def _append(clob: str, value) -> str:
        if nul(value) is None:
            raise GenError("DBMS_LOB.APPEND with a NULL source (ORA-06502 / ORA-22275)")
        return clob + value

    # -- JOIN / SELECT / GROUP purposes -----------------------------------------------------------------------------
    def _main(self, par, alias_map, l_root_table, l_count_type, cnt_ff_join, cnt_fto_join) -> None:
        P = self.purpose
        v1 = self.v1
        st = self.fn_standard_select001
        org = self.fn_standard_select001_org
        ap = self._append

        l_prev_field_seq = None
        l_prev_destination_view = ""
        l_prev_table_to = ""
        l_prev_table_from = ""
        l_prev_alias = "B1"
        l_prev_type_join = " "
        l_view_level = 1
        c_join_view = c_join = c_select = c_join_leg = c_sum = c_group = c_order = c_level = 0
        sep_join = sep_select = sep_sum = " "
        sep_where = " WHERE "
        j001 = j002 = j003 = j001_org = " "
        s001 = s002 = " "
        g001 = g002 = "  "
        o001 = o002 = "  "
        sum001 = sum002 = " SELECT "
        w001 = w002 = " "
        lv001 = lv002 = " "
        cte001: List[Tuple[str, str]] = []
        cte002: List[Tuple[str, str]] = []
        raw001: Optional[str] = None
        raw002: Optional[str] = None
        l_rule_name = None
        l_destination_view = l_table_to = l_table_from = None

        def _wrap_cte(sql_body: str, ctes: List[Tuple[str, str]], raw_override: Optional[str]) -> str:
            if raw_override is not None:
                return raw_override
            if not ctes:
                return sql_body
            parts = [f"{name} AS (\n{body.strip()}\n)" for name, body in ctes]
            return "WITH " + ",\n".join(parts) + "\n" + sql_body

        def temp_join():
            return cat(TEMP_JOIN_PREFIX, l_prev_type_join, " ", o_upper(o_trim(l_prev_table_to)), " ", l_prev_alias, "\n", TEMP_JOIN_ON)

        def from_clause(prev_dest, prev_from):
            if l_root_table is None:
                return cat(" FROM ", o_upper(o_trim(prev_from)), " A ")
            return cat(" FROM ", o_upper(o_trim(self.fn_get_roottbl(P, prev_dest))), " A ")

        def meta_cols(table, fieldlist):
            fl = fieldlist.replace(" ", "")
            return [c for c in self.d.des_metadata(table) if ("," + c[0] + ",") in ("," + fl + ",")]

        for i, r in enumerate(par, 1):
            l_viewseq = seq4(l_view_level)
            l_fieldseq = seq4(i - 1)
            l_destination_view = r.destination_view
            l_table_to = r.table_to
            l_table_from = r.table_from
            l_type_join = r.field_type
            l_alias = "B1"
            l_field_seq = to_char_num(r.field_seq)
            dest_types = {x.field_type for x in self._vwpara002(l_destination_view)}
            l_count_type_group = sum(1 for t in dest_types if like(t, "%JOIN%") or like(t, "%GROUP%"))

            for e in alias_map:  # first match in collection order (an empty map raises and falls back to 'B1')
                if (o_eq(e["dest"], l_destination_view) and o_eq(e["to"], l_table_to) and o_eq(e["from"], l_table_from)
                        and (num_eq(e["seq"], r.field_seq) or not self.alias_seq_match
                             or (self.alias_seq_nullsafe and e["seq"] is None and r.field_seq is None))):
                    l_alias = e["alias"]
                    break
            l_rule_name = cat("AUTOGEN~ENGINECALC~", P, "~", l_viewseq, "~", l_fieldseq, "~", l_prev_destination_view)

            seq_changed = (l_field_seq is not None and l_prev_field_seq is not None and l_field_seq != l_prev_field_seq)
            if c_join_leg >= 1 and (o_ne(o_upper(o_trim(o_nvl(l_table_to, "*"))), o_upper(o_trim(o_nvl(l_prev_table_to, "*"))))
                                    or seq_changed):
                tj = temp_join()
                j002 += tj
                j003 += tj
                j003 += j001_org
                j002 = ap(j002, self.fn_param_join(j001))
                j001 = " "
                j001_org = " "
                l_prev_table_to = l_table_to
                c_join_view += 1
                c_join_leg = 0
                sep_join = " "
                l_prev_field_seq = l_field_seq
            seq_changed = (l_field_seq is not None and l_prev_field_seq is not None and l_field_seq != l_prev_field_seq)
            if (c_join_leg >= 1
                    and (o_ne(o_upper(o_trim(o_nvl(l_table_from, "*"))), o_upper(o_trim(o_nvl(l_prev_table_from, "*")))) or seq_changed)
                    and o_eq(o_upper(o_trim(o_nvl(l_table_to, "*"))), o_upper(o_trim(o_nvl(l_prev_table_to, "*"))))):
                tj = temp_join()
                j002 += tj
                j003 += tj
                j003 += j001_org
                j002 = ap(j002, self.fn_param_join(j001))
                j001 = " "
                j001_org = " "
                l_prev_table_to = l_table_to
                c_join_view += 1
                c_join_leg = 0
                sep_join = " "
                l_prev_field_seq = l_field_seq

            if i > 1 and o_nvl(l_prev_destination_view, "*") != o_nvl(l_destination_view, "*"):
                s001 += from_clause(l_prev_destination_view, l_prev_table_from)
                s002 += from_clause(l_prev_destination_view, l_prev_table_from)
                if c_join_view > 0:
                    s001 += j002
                    s002 += j003
                if c_select > 0 and c_sum > 0:
                    sum001 += " , "
                    sum002 += " , "
                sum001 += s001
                sum002 += s002
                s002 = sum002
                s001 = sum001
                if w001 != " ":
                    s001 += w001
                    s002 += (w001 if v1 else w002)
                if c_group > 0:
                    s001 += g001
                    s002 += (g001 if v1 else g002)
                if not v1:
                    if c_level > 0:
                        s001 += lv001
                        s002 += lv002
                    if c_order > 0:
                        s001 += o001
                        s002 += o002
                self._emit(
                    l_prev_destination_view,
                    l_view_level,
                    l_rule_name,
                    _wrap_cte(s001, cte001, raw001),
                    _wrap_cte(s002, cte002, raw002),
                )
                c_join_view = c_join = c_select = c_join_leg = c_sum = c_level = 0
                cte001, cte002 = [], []
                raw001 = raw002 = None
                sep_join = sep_select = sep_sum = " "
                sep_where = " WHERE "
                j001 = j002 = j003 = j001_org = " "
                s001 = s002 = " "
                g002 = "  "
                o002 = " "
                sum002 = " SELECT "
                w002 = " "
                lv002 = " SELECT " if v1 else " "
                g001 = "  "
                o001 = " "
                sum001 = " SELECT "
                lv001 = " SELECT " if v1 else " "
                w001 = " "
                if not v1:
                    c_group = 0
                    c_order = 0
                l_view_level += 1
                l_prev_table_to = " "
                l_prev_field_seq = None

            if r.field_type == "SELECT" and o_trim(r.field_to) is not None and o_trim(r.table_to) is not None:
                c_select += 1
                l_tablelist001 = o_upper(o_trim(r.table_to))
                l_fieldlist001 = o_upper(o_trim(r.field_to))
                for c, dt, _ in meta_cols(l_tablelist001, l_fieldlist001):
                    s001 += sep_select
                    s002 += sep_select
                    col = cat(l_alias, ".", o_trim(c)) if like(dt, "%DATE%") else cat(l_alias, ".", o_trim(c), " ", o_trim(c))
                    s001 += col
                    s002 += col
                    self.out.matrix_rows.append((P, l_view_level, "TO", l_destination_view, o_trim(c)))
                    sep_select = "  ,  "

            if o_trim(r.field_type) == "SELECT" and o_trim(r.field_from) is not None and o_trim(r.table_from) is not None:
                c_select += 1
                l_tablelist001 = o_upper(o_trim(r.table_from))
                l_fieldlist001 = o_upper(o_trim(r.field_from))
                a = self.fn_get_alias_new(r.destination_view, r.table_from, r.table_from, r.purpose_code, r.field_seq)
                l_myalias001 = "A" if a is None else a
                for c, dt, _ in meta_cols(l_tablelist001, l_fieldlist001):
                    s001 += sep_select
                    s002 += sep_select
                    col = cat(l_myalias001, ".", o_trim(c)) if like(dt, "%DATE%") else cat(l_myalias001, ".", o_trim(c), " ", o_trim(c))
                    s001 += col
                    s002 += col
                    self.out.matrix_rows.append((P, l_view_level, "FROM", l_destination_view, o_trim(c)))
                    sep_select = "  ,  "

            formula = r.field_formula
            has_formula = o_trim(formula) is not None
            if like(o_trim(r.field_type), "%GROUP%BY%") and o_trim(r.table_from) is not None and has_formula:
                c_group += 1
                g001 += sep_select
                if c_sum == 0 and c_select == 0:
                    s001 += sep_select
                    if instr(formula, ",") == 0 and r.field_alias is not None:
                        if v1:
                            s002 = s001
                        else:
                            s002 += sep_select
                        s002 = ap(s002, cat(org(l_alias, formula), " ", r.field_alias))
                        s001 = ap(s001, cat(st(l_alias, formula), " ", r.field_alias))
                    else:
                        if v1:
                            s002 = s001
                        else:
                            s002 += sep_select
                        s002 = ap(s002, cat(org(l_alias, formula), " "))
                        s001 = ap(s001, cat(st(l_alias, formula), " "))
                    c_select += 1
                    sep_select = "  ,  "
                g001 = " GROUP BY "
                sep_select = "  ,  "
                g002 = g001
                g002 = ap(g002, cat(org(l_alias, formula), " "))
                g001 = ap(g001, cat(st(l_alias, formula), " "))

            if like(o_trim(r.field_type), "%ORDER%BY%") and o_trim(r.table_from) is not None and has_formula:
                c_order += 1
                o001 = " ORDER BY "
                o002 = o001
                o002 = ap(o002, cat(org(l_alias, formula), " "))
                o001 = ap(o001, cat(st(l_alias, formula), " "))

            if o_trim(r.field_type) == "HAVING" and o_trim(r.table_from) is not None and has_formula:
                g001 += "\n HAVING \n"
                if v1:
                    g002 = g001
                else:
                    g002 += "\n HAVING \n"
                g002 = ap(g002, cat(org(l_alias, formula), " "))
                g001 = ap(g001, cat(st(l_alias, formula), " "))

            if o_trim(r.field_type) == "SUM" and o_trim(r.table_from) is not None and has_formula:
                c_sum += 1
                sum001 += sep_sum
                sum002 += sep_sum
                sum002 = ap(sum002, cat(org(l_alias, formula), " ", r.field_alias, " "))
                sum001 = ap(sum001, cat(st(l_alias, formula), " ", r.field_alias, " "))
                sep_sum = "  ,  "

            if r.field_type == "CONNECT BY PRIOR" and o_trim(r.table_from) is not None and has_formula:
                c_level += 1
                sep_select = "  ,  "
                s001 += ", LEVEL AS LEVEL_"
                s002 += ", LEVEL AS LEVEL_"
                if c_sum == 0 and c_select == 0:
                    if o_trim(r.field_from) is not None:
                        s001 += cat(sep_select, o_trim(r.field_from))
                        s002 += cat(sep_select, o_trim(r.field_from))
                    if o_trim(r.field_to) is not None and o_trim(r.table_to) is not None:
                        s001 += cat(sep_select, o_trim(r.field_to))
                        s002 += cat(sep_select, o_trim(r.field_to))
                    c_select += 1
                lv001 = ap(lv001, cat(st(l_alias, formula), " "))
                lv002 = ap(lv002, cat(org(l_alias, formula), " "))

            if c_select == 0 and r.field_type == "ALL_SELECT" and has_formula:
                c_select += 1
                s001 = " "
                s001 = ap(s001, o_trim(st(l_alias, formula)))
                sep_select = "  ,  "
            elif (c_sum == 0 and like(o_upper(o_trim(r.field_type)), "%JOIN%") and l_count_type_group < 2
                  and l_count_type < 2 and cnt_ff_join < 2 and cnt_fto_join < 2) or \
                 (c_sum == 0 and like(o_upper(o_trim(r.field_type)), "%JOIN%") and l_count_type < 2
                  and l_count_type_group < 2 and cnt_ff_join >= 2 and cnt_fto_join >= 2):
                c_select += 1
                s001 = " A.* "
                s002 = " A.* "
                from_cols = {c for c, _, _ in self.d.des_metadata(o_upper(o_trim(r.table_from)))}
                sep_select = "  ,  "
                for c, _, _ in self.d.des_metadata(o_upper(o_trim(r.table_to))):
                    if c in from_cols:
                        continue
                    s001 += sep_select + cat(l_alias, ".", o_trim(c))
                    s002 += sep_select + cat(l_alias, ".", o_trim(c))

            if (like(o_trim(r.field_type), "%JOIN%") and o_trim(r.field_from) is not None and o_trim(r.field_to) is not None
                    and o_trim(r.table_from) is not None and o_trim(r.table_to) is not None):
                l_current_seq = r.field_seq
                c_join += 1
                l_prev_type_join = l_type_join
                c_join_leg += 1
                j001 += sep_join
                j001_org += sep_join
                tf, tt = o_upper(o_trim(r.table_from)), o_upper(o_trim(r.table_to))
                ff, ftt = o_upper(o_trim(r.field_from)), o_upper(o_trim(r.field_to))
                m1 = _FIRST_ARG_RE.search(ff) if ff else None
                m2 = _FIRST_ARG_RE.search(ftt) if ftt else None
                arg_f = m1.group(1) if m1 else None
                arg_t = m2.group(1) if m2 else None
                meta = [c for t in {tf, tt} for c in ((t, x[0]) for x in self.d.des_metadata(t))]
                if meta:
                    flag_from = sum(1 for t, c in meta if t == tf and (c == ff or o_eq(c, arg_f)))
                    flag_to = sum(1 for t, c in meta if t == tt and (c == ftt or o_eq(c, arg_t)))
                else:
                    flag_from = flag_to = None
                if o_eq(tf, tt):
                    arows = self._alias_rows_for(r.purpose_code)
                    hit = [x for x in arows if o_eq(x[1], r.destination_view) and o_eq(x[3], tf) and num_lt(x[4], l_current_seq)]
                    pick = self._desc_first(hit)
                    if pick is not None:
                        l_alias_join_from = pick[5]
                    else:
                        hit = [x for x in arows if o_eq(x[1], r.destination_view) and o_eq(x[3], tf) and x[2] is None]
                        one = self._one(hit, "self-join alias")
                        l_alias_join_from = one[5] if one is not None else "A"
                else:
                    l_alias_join_from = self.fn_get_alias_new_v2(r.destination_view, None, r.table_from, r.purpose_code, l_current_seq)
                l_alias_join_to = self.fn_get_alias_new_v2(r.destination_view, None, r.table_to, r.purpose_code, l_current_seq)
                left_org = self.fn_add_alias(flag_from, o_nvl(l_alias_join_from, "A"), org(None, r.field_from), r.table_to)
                right_org = self.fn_add_alias(flag_to, l_alias_join_to, org(None, r.field_to), r.table_from)
                j001_org = ap(j001_org, cat(left_org, "=", right_org))
                left = self.fn_add_alias(flag_from, o_nvl(l_alias_join_from, "A"), st(None, r.field_from), r.table_to)
                right = self.fn_add_alias(flag_to, l_alias_join_to, st(None, r.field_to), r.table_from)
                j001 = ap(j001, cat(left, "=", right))
                sep_join = SEP_JOIN_AND

            if o_upper(o_trim(r.field_type)) == "CTE" and has_formula:
                cte_name = o_trim(r.field_alias) or o_trim(r.table_to) or f"CTE_{len(cte001) + 1}"
                cte001.append((cte_name, st(None, formula) or formula))
                cte002.append((cte_name, org(None, formula) or formula))

            if o_upper(o_trim(r.field_type)) == "RAW_SQL" and has_formula:
                raw001 = st(None, formula) or formula
                raw002 = org(None, formula) or formula

            if o_upper(o_trim(r.field_type)) == "WHERE" and o_trim(r.table_from) is not None and has_formula:
                w001 += sep_where
                if v1:
                    w002 = w001
                else:
                    w002 += sep_where
                w002 += cat(" ", o_trim(org(l_alias, formula)), " ")
                w001 += cat(" ", o_trim(st(l_alias, formula)), " ")
                sep_where = SEP_WHERE_AND

            l_prev_destination_view = l_destination_view
            l_prev_table_to = l_table_to
            l_prev_table_from = l_table_from
            l_prev_alias = l_alias
            l_prev_field_seq = l_field_seq

        if par:
            l_viewseq = seq4(l_view_level)
            l_fieldseq = seq4(len(par))
            l_rule_name = cat("AUTOGEN~ENGINECALC~", P, "~", l_viewseq, "~", l_fieldseq, "~", l_prev_destination_view)
            if c_join_leg >= 1:
                tj = temp_join()
                j002 += tj
                j003 += tj
                j003 += j001_org
                j002 = ap(j002, self.fn_param_join(j001))
                c_join_view += 1
            s001 += from_clause(l_prev_destination_view, l_prev_table_from)
            s002 += from_clause(l_prev_destination_view, l_prev_table_from)
            if c_join_view > 0:
                s001 += j002
                s002 += j003
            if c_select > 0 and c_sum > 0:
                sum001 += " , "
                sum002 += " , "
            sum001 += s001
            s001 = sum001
            sum002 += s002
            s002 = sum002
            if w001 != " ":
                s001 += w001
                s002 += w002
            if c_group > 0:
                s001 += g001
                s002 += g002
            if c_level > 0:
                s001 += lv001
                s002 += lv002
            if c_order > 0:
                s001 += o001
                s002 += o002
            self._emit(
                l_prev_destination_view,
                l_view_level,
                l_rule_name,
                remove_dual_alias(_wrap_cte(s001, cte001, raw001)),
                remove_dual_alias(_wrap_cte(s002, cte002, raw002)),
            )


# ======================================================================================================================
# Hints from the stored run (harness only)
# ======================================================================================================================
def hints_from_logs(data: GenData, purpose: str) -> Hints:
    h = Hints()
    rows = data.log_alias.get(purpose, [])
    if rows:
        first: Dict[str, int] = {}
        for d, _f, _t, _s, _a, lid in rows:
            if d is not None:
                first[d] = min(first.get(d, 1 << 62), lid or 0)
        h.desview_order = [d for d, _ in sorted(first.items(), key=lambda x: x[1])]
    for d, rt, _lt in data.log_root.get(purpose, []):
        if d is not None and rt is not None:
            h.roots[o_upper(d)] = rt
    return h
