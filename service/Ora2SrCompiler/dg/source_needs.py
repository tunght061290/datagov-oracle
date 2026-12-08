"""Which partitions of each source table do the daily models read?

For a source table T with partition column P (DAY_KEY, MO_KEY, KY_CUOC, ...) every model SQL (SR_ARTIFACT.SR_SQL,
active + verified + cutover) is parsed. Each reference to T is restricted by the AND-ed predicates of its own SELECT
(WHERE / JOIN ON, not inside an OR / NOT) on date-like columns of T whose other side reads no column of the query
(a run-date expression, a literal, a BETWEEN range, an IN list, CASE branches). The expressions are evaluated on
StarRocks for today; the keys of P a reference needs are then
  * computed directly when it only restricts P, or
  * asked from SingleStore (SELECT DISTINCT P FROM T WHERE <its predicates>) when it restricts another column.
A reference with no such predicate reads all of T (the table is synced in full), except the "newest key" lookups
(SELECT MAX(P) FROM T, P = (SELECT ...)) which the rolling window of the newest keys already covers.
"""
from __future__ import annotations

import datetime as dt
import decimal
import json
import logging
import re
from typing import Dict, Iterable, List, Optional, Set, Tuple

LOG = logging.getLogger("dg.source_needs")
DATE_LIKE = re.compile(r"NGAY|DAY|THANG|MO_KEY|KY|DATE|TIME|NAM|CHUKY|_DT$|^DT_", re.I)


def norm_key(v) -> Optional[str]:
    """Canonical text of a partition key value (numbers without decimals, datetimes as ISO)."""
    if v is None:
        return None
    if isinstance(v, bool):
        return str(int(v))
    if isinstance(v, int):
        return str(v)
    if isinstance(v, (float, decimal.Decimal)):
        f = decimal.Decimal(str(v))
        return str(int(f)) if f == f.to_integral_value() else str(f.normalize())
    if isinstance(v, dt.datetime):
        return v.strftime("%Y-%m-%d %H:%M:%S")
    if isinstance(v, dt.date):
        return v.strftime("%Y-%m-%d")
    s = str(v).strip()
    if re.fullmatch(r"-?\d+\.0*", s):
        return s.split(".")[0]
    return s


def sort_key(k: str):
    """Chronological order for YYYYMMDD / YYYYMM / MMYYYY / DDMMYYYY / ISO date keys (number / text order otherwise).
    Date-like keys compare on (year, month, day) whatever their spelling."""
    s = (k or "").strip()
    if re.fullmatch(r"\d{8}", s):
        y, m, d = int(s[:4]), int(s[4:6]), int(s[6:])
        if 1900 <= y <= 2999 and 1 <= m <= 12:
            return (0, y, m, d, 0)
        y2 = int(s[4:])
        if 1900 <= y2 <= 2999:
            return (0, y2, int(s[2:4]), int(s[:2]), 0)
    if re.fullmatch(r"\d{6}", s):
        y, m = int(s[:4]), int(s[4:])
        if 1900 <= y <= 2999 and 1 <= m <= 12:
            return (0, y, m, 0, 0)
        y2 = int(s[2:])
        if 1900 <= y2 <= 2999 and 1 <= int(s[:2]) <= 12:
            return (0, y2, int(s[:2]), 0, 0)
    m = re.match(r"(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}):(\d{2}))?", s)
    if m:
        secs = int(m.group(4) or 0) * 3600 + int(m.group(5) or 0) * 60 + int(m.group(6) or 0)
        return (0, int(m.group(1)), int(m.group(2)), int(m.group(3)), secs)
    try:
        return (1, float(s), 0, 0, 0)
    except ValueError:
        return (2, 0, 0, 0, s)


def _same(a: str, b: str) -> bool:
    return a == b or sort_key(a) == sort_key(b)


class Need:
    """Requirement for one (table, partition column)."""

    def __init__(self, pcol: str) -> None:
        self.pcol = pcol
        self.full_by: Set[str] = set()       # models with a reference that reads the whole table
        self.refs: List[List[tuple]] = []    # per reference: [(col, "points", {vals}) | (col, "range", lo, hi)]
        self.models: Set[str] = set()
        self.unresolved = 0
        self.latest = False                  # some reference reads "the newest key" (MAX(P) / subquery)

    @property
    def full(self) -> bool:
        return bool(self.full_by)

    def as_dict(self) -> dict:
        pts: Set[str] = set()
        rng, other = [], set()
        for ref in self.refs:
            for p in ref:
                if p[0] != self.pcol:
                    other.add(p[0])
                if p[1] == "points" and p[2]:
                    pts |= p[2] if p[0] == self.pcol else set()
                elif p[1] == "range" and p[0] == self.pcol and [p[2], p[3]] not in rng:
                    rng.append([p[2], p[3]])
        return {"full_by": sorted(self.full_by)[:10], "points": sorted(pts, key=sort_key)[:60], "ranges": rng[:30],
                "other_cols": sorted(other), "models": len(self.models), "refs": len(self.refs),
                "unresolved": self.unresolved, "latest": self.latest}

    @staticmethod
    def _pick(keyed, pred) -> Set[str]:
        if pred[1] == "points":
            vals = pred[2] or set()
            return {k for k, kt in keyed if any(_same(k, v) for v in vals)}
        lo = sort_key(pred[2]) if pred[2] is not None else None
        hi = sort_key(pred[3]) if pred[3] is not None else None
        return {k for k, kt in keyed if (lo is None or kt >= lo) and (hi is None or kt <= hi)}

    def select(self, existing: Iterable[str], ss_distinct=None) -> Tuple[Set[str], int]:
        """Keys of P needed. ss_distinct(where_sql) -> iterable of P values, used for references that restrict other
        columns. Returns (keys, number_of_ss_lookups)."""
        keyed = [(k, sort_key(k)) for k in existing]
        out: Set[str] = set()
        asked: Dict[str, Set[str]] = {}
        lookups = 0
        for ref in self.refs:
            on_p = [p for p in ref if p[0] == self.pcol]
            on_other = [p for p in ref if p[0] != self.pcol]
            cur: Optional[Set[str]] = None
            for p in on_p:
                if p[1] == "points" and p[2] is None:
                    sel: Set[str] = set()       # newest key only: rolling window
                else:
                    sel = self._pick(keyed, p)
                cur = sel if cur is None else (cur & sel)
            if on_other and ss_distinct is not None and (cur is None or cur):
                where = " AND ".join(_ss_pred(p) for p in on_other)
                if cur is not None:
                    where += " AND `%s` IN (%s)" % (self.pcol, ", ".join(_ss_lit(k) for k in sorted(cur)))
                if where not in asked:
                    lookups += 1
                    try:
                        asked[where] = {norm_key(v) for v in ss_distinct(where)}
                    except Exception as e:  # noqa: BLE001
                        LOG.warning("key lookup failed (%s): %s", where[:200], e)
                        asked[where] = {k for k, _ in keyed}
                found = asked[where]
                cur = found if cur is None else (cur & found)
            elif on_other and cur is None:
                cur = {k for k, _ in keyed}     # cannot ask: take everything
            out |= (cur or set())
        return out, lookups


def _ss_lit(v: str) -> str:
    if re.fullmatch(r"-?\d+(\.\d+)?", v or ""):
        return v
    return "'" + str(v).replace("\\", "\\\\").replace("'", "''") + "'"


def _ss_pred(p: tuple) -> str:
    c = f"`{p[0]}`"
    if p[1] == "points":
        vals = sorted(p[2] or [])
        return f"{c} IN ({', '.join(_ss_lit(v) for v in vals)})" if vals else "1=1"
    parts = []
    if p[2] is not None:
        parts.append(f"{c} >= {_ss_lit(p[2])}")
    if p[3] is not None:
        parts.append(f"{c} <= {_ss_lit(p[3])}")
    return " AND ".join(parts) or "1=1"


def _bare_column(e):
    """Column behind CAST(col), (col), col + 0, col - 0; else None."""
    from sqlglot import exp
    while True:
        if isinstance(e, exp.Column):
            return e
        if isinstance(e, (exp.Cast, exp.TryCast, exp.Paren)):
            e = e.this
            continue
        if isinstance(e, (exp.Add, exp.Sub)):
            r = e.expression
            if isinstance(r, exp.Literal) and r.this in ("0", "0.0"):
                e = e.this
                continue
        return None


def _is_latest_lookup(sel, pcol: str) -> bool:
    """SELECT MAX(P) FROM T (no WHERE): only the newest key matters."""
    from sqlglot import exp
    if sel.args.get("where") is not None or sel.args.get("group") is not None:
        return False
    projs = sel.expressions or []
    if not projs:
        return False
    for pj in projs:
        x = pj.this if isinstance(pj, exp.Alias) else pj
        if not isinstance(x, exp.Max):
            return False
        c = _bare_column(x.this)
        if c is None or c.name.upper() != pcol:
            return False
    return True


def _predicates(sel, alias: str, n_tables: int, pcol: str):
    """AND-ed predicates of one SELECT on columns of `alias` -> [(col, "points", [sql]) | (col, "range", lo, hi)]."""
    from sqlglot import exp

    conds = []
    if sel.args.get("where") is not None:
        conds.append(sel.args["where"].this)
    for j in sel.args.get("joins") or []:
        if j.args.get("on") is not None:
            conds.append(j.args["on"])
    preds: List[tuple] = []
    for cnd in conds:
        for pred in cnd.find_all(exp.EQ, exp.GTE, exp.GT, exp.LT, exp.LTE, exp.Between, exp.In):
            if pred.find_ancestor(exp.Select) is not sel:
                continue
            anc, skip = pred.parent, False
            while anc is not None and anc is not sel:
                if isinstance(anc, (exp.Or, exp.Not)):
                    skip = True
                    break
                anc = anc.parent
            if skip:
                continue
            side, col, others = None, None, []
            if isinstance(pred, (exp.Between, exp.In)):
                col = _bare_column(pred.this)
                others = ([pred.args.get("low"), pred.args.get("high")] if isinstance(pred, exp.Between)
                          else list(pred.expressions or []))
            else:
                lc, rc = _bare_column(pred.left), _bare_column(pred.right)
                if lc is not None and not list(pred.right.find_all(exp.Column)) or (lc is not None and pred.right.find(exp.Subquery)):
                    col, others, side = lc, [pred.right], "L"
                elif rc is not None:
                    col, others, side = rc, [pred.left], "R"
            if col is None or not others or any(o is None for o in others):
                continue
            q = (col.table or "").upper()
            if (q and q != alias) or (not q and n_tables > 1):
                continue
            cname = col.name.upper()
            if cname != pcol and not DATE_LIKE.search(cname):
                continue
            if any(c for o in others for c in o.find_all(exp.Column) if c.find_ancestor(exp.Subquery) is None):
                continue
            txt = [o.sql(dialect="starrocks") for o in others]
            if isinstance(pred, exp.Between):
                preds.append((cname, "range", txt[0], txt[1]))
            elif isinstance(pred, (exp.In, exp.EQ)):
                alts = list(txt)
                if isinstance(pred, exp.EQ):
                    for case in others[0].find_all(exp.Case):
                        for br in list(case.args.get("ifs") or []) + [case.args.get("default")]:
                            val = br.args.get("true") if isinstance(br, exp.If) else br
                            if val is not None and not list(val.find_all(exp.Column)):
                                alts.append(val.sql(dialect="starrocks"))
                preds.append((cname, "points", alts))
            else:
                lower = (isinstance(pred, (exp.GTE, exp.GT)) and side == "L") or (isinstance(pred, (exp.LTE, exp.LT)) and side == "R")
                preds.append((cname, "range", txt[0], None) if lower else (cname, "range", None, txt[0]))
    return preds


def analyse(ora_conn, sr_conn, tables: Dict[str, str]) -> Dict[str, Need]:
    """tables: {TABLE_UPPER: PARTITION_COLUMN_UPPER}. Returns {TABLE: Need}."""
    import sqlglot
    from sqlglot import exp

    if not tables:
        return {}
    cur = ora_conn.cursor()
    cur.execute("""SELECT UPPER(m.VIEW_CODE), a.SR_SQL, a.DEPS FROM DG_SQL_MODEL m JOIN SR_ARTIFACT a
                     ON UPPER(a.VIEW_CODE) = UPPER(m.VIEW_CODE) AND a.IS_ACTIVE = 'Y' AND a.STATUS = 'VERIFIED' AND a.CUTOVER_FLAG = 'Y'
                   WHERE m.IS_ACTIVE = 'Y'""")
    needs: Dict[str, Need] = {t: Need(p) for t, p in tables.items()}
    raw_refs: List[Tuple[str, List[tuple]]] = []
    for vc, sql, deps in cur.fetchall():
        sql = sql.read() if hasattr(sql, "read") else (sql or "")
        try:
            dl = [str(x).upper() for x in json.loads(deps.read() if hasattr(deps, "read") else (deps or "[]"))]
        except Exception:
            dl = []
        hit = [t for t in dl if t in needs]
        if not hit or not sql:
            continue
        s2 = re.sub(r"@@([A-Za-z0-9_]+)@@", r"'@@\1@@'", sql)
        try:
            tree = sqlglot.parse_one(s2, read="starrocks")
        except Exception:
            for t in hit:
                needs[t].full_by.add(vc)
            continue
        for t in hit:
            needs[t].models.add(vc)
        for tnode in tree.find_all(exp.Table):
            t = tnode.name.upper()
            if t not in needs:
                continue
            pcol = tables[t]
            sel = tnode.find_ancestor(exp.Select)
            if sel is None:
                needs[t].full_by.add(vc)
                continue
            n_tables = len([x for x in sel.find_all(exp.Table) if x.find_ancestor(exp.Select) is sel])
            if n_tables == 1 and _is_latest_lookup(sel, pcol):
                needs[t].latest = True
                continue
            alias = (tnode.alias_or_name or t).upper()
            preds = _predicates(sel, alias, n_tables, pcol)
            if not preds:
                needs[t].full_by.add(vc)
            else:
                raw_refs.append((t, preds))
    cur.close()

    scur = sr_conn.cursor()
    cache: Dict[str, Optional[str]] = {}

    def ev(e: Optional[str]) -> Optional[str]:
        if e is None:
            return None
        if e in cache:
            return cache[e]
        val = None
        try:
            if re.search(r"\bSELECT\b", e, re.I) or "@@" in e:
                raise ValueError("subquery / unresolved variable")
            scur.execute(f"SELECT {e}")
            val = norm_key(scur.fetchone()[0])
        except Exception:
            val = None
        cache[e] = val
        return val

    for t, preds in raw_refs:
        nd = needs[t]
        ref: List[tuple] = []
        for p in preds:
            if p[1] == "points":
                vals = {v for v in (ev(x) for x in p[2]) if v is not None}
                if vals:
                    ref.append((p[0], "points", vals))
                elif p[0] == nd.pcol:
                    nd.unresolved += 1
                    nd.latest = True
                    ref.append((p[0], "points", None))
                else:
                    nd.unresolved += 1
            else:
                lo, hi = ev(p[2]), ev(p[3])
                if (p[2] is not None and lo is None) or (p[3] is not None and hi is None):
                    nd.unresolved += 1
                if lo is None and hi is None:
                    continue
                ref.append((p[0], "range", lo, hi))
        if ref:
            nd.refs.append(ref)
        else:
            nd.full_by.add("(unresolved)")
    scur.close()
    return needs
