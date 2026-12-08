"""
convert.py - Python replacement of the PL/SQL convert chain on the StarRocks path (2026-11-19).

Old chain, called by Java ExecuteSqlTree001.processConvertViewsToSS for every view set to VIEW_STATUS = 'Y':

  PR_CONVERT_ORA_SS_002(view)
    PR_ENGINE_GENTREEDYN001(view)
      PR_ENGINE_MAPTABLEDYN001_PARAM(purpose)  -> TBENGEN names in PARGENTB_TABLE_LISTDYN001
      DELETE + INSERT of the WHOLE PARGEN_ENGINE_DYNVIEWTABLE001 (all 37k calcmap rows, for one view)
      PARGENTB_CALC_TREEDYN001 levels (iteration counter, values 0..86, not a DAG level)
      job JOBGENTREE_<view> -> PR_INSERT_LISTTREE_VIEW_ONE (UI lineage tree TBL_GETALL_TREE)
    TBL_FINAL_SQL_TREE (global work table)
    PR_CONVERT_SS001(view)  -> 2,300 lines of regex Oracle->SingleStore, DELETE + INSERT TBL_CONVERTED_SS001,
                               job JOB_SYN_ALLTB_<view> -> PR_CONVERT_REPLACE_SS (INVALID, no run in 30 days)
  PR_ENGINE_GENTABLE_LAKEDYN001_PARAM(view) -> TBL_CONVERTED_SS001_FINAL_002 (TBENGEN rename of the regex SQL)
  Ora2SrCompiler compile-view --verify --cutover

On StarRocks none of the regex output is executed: VW_TBL_CONVERTED_SS001 takes the SQL only from SR_ARTIFACT
(VERIFIED + cutover). convert-view therefore keeps only what the executor and the UI read:

  1. TBENGEN allocation in PARGENTB_TABLE_LISTDYN001   (port of PR_ENGINE_MAPTABLEDYN001_PARAM)
  2. compile + G1 (Oracle) + G2 (StarRocks contract)  -> SR_ARTIFACT
  3. the TBL_CONVERTED_SS001 row                       (the columns PR_CONVERT_SS001 writes)
  4. the UI lineage tree job JOBGENTREE_<view>         (PR_INSERT_LISTTREE_VIEW_ONE, unchanged)

Differences from the PL/SQL, all deliberate:
  - SR_ARTIFACT and TBL_CONVERTED_SS001 change in ONE transaction (PL/SQL committed the DELETE first, so a failure
    in between left the view without a row).
  - MYLEVEL is the DAG height of the view in the calcmap graph (1 = built from base tables only) instead of the
    iteration counter of PR_ENGINE_GENTREEDYN001. It is only used for ordering/display.
  - PRIORITY survives a reconversion (the PL/SQL DELETE + INSERT dropped what the priority screen had set).
  - TBENGEN names are matched on UPPER(TRIM(name)) so ' VW_X' and 'VW_X' no longer get two different tables.
  - A view with two purposes, without a registry row, or with VIEW_STATUS <> 'Y' is reported with a reason code
    instead of being skipped silently (GET_VIEW_DBL_PUR / INNER JOIN in VW_CHECK_VIEW_EXISTS_CALC_TREEDYN001).
  - PARGENTB_CALC_TREEDYN001 / PARGEN_ENGINE_DYNVIEWTABLE001 / TBL_FINAL_SQL_TREE / TBL_CONVERTED_SS001_FINAL_002
    are no longer written on the StarRocks path (their only readers are the old convert procedures).
"""
from __future__ import annotations

import datetime as _dt
import re
from dataclasses import asdict, dataclass, field
from typing import Dict, Iterable, List, Optional, Sequence, Set, Tuple

import oracledb

LOCK_NAME = "CONVERT_SS"  # same lease row as PR_CONVERT_ORA_SS_002: both write LISTDYN and TBL_CONVERTED_SS001
LEGACY_COL_MAX_BYTES = 32000  # TBL_CONVERTED_SS001.FINAL_SQL_CODE / SQL_SINGLESTORE are VARCHAR2(32000)

# View codes are interpolated into a PL/SQL job action. Real codes contain national letters ("..._CTHĐ_HVC_TMP"),
# so the check rejects what could break out of the literal or the statement, not non-ASCII letters.
_VIEW_CODE_RE = re.compile(r"""^[^\s'"`;\\()]{1,116}$""")
# PR_ENGINE_GENTREEDYN001 / PR_INSERT_LISTTREE_VIEW_ONE: tables named inside SELECT formulas
_FORMULA_TABLE_RE = re.compile(r"(FROM|JOIN)\s+([A-Z0-9_.]+)")


def norm(name) -> str:
    return (name or "").strip().upper()


def is_valid_view_code(view_code: str) -> bool:
    return bool(_VIEW_CODE_RE.match(view_code or ""))


def _lob(v) -> Optional[str]:
    if v is None:
        return None
    return v.read() if hasattr(v, "read") else str(v)


def formula_tables(formula: Optional[str]) -> List[str]:
    """Tables named in a FIELD_FORMULA that contains SELECT ... FROM (same regex as the PL/SQL, schema prefix dropped)."""
    if not formula:
        return []
    up = formula.upper()
    if "SELECT" not in up or "FROM" not in up[up.find("SELECT"):]:
        return []
    clean = up.replace("\n", " ").replace("\r", " ").replace("\t", " ")
    out = []
    for m in _FORMULA_TABLE_RE.finditer(clean):
        name = m.group(2).rstrip(".").split(".")[-1]
        if name:
            out.append(name)
    return out


def utf8_len(s: Optional[str]) -> int:
    return len(s.encode("utf-8")) if s else 0


def fits_legacy(s: Optional[str]) -> bool:
    return bool(s) and utf8_len(s) <= LEGACY_COL_MAX_BYTES


# ======================================================================================================================
# Calcmap graph
# ======================================================================================================================
@dataclass
class CalcmapRow:
    purpose_code: str
    myid: str
    dest: str
    table_from: str
    table_to: str
    formula_tables: Tuple[str, ...]


class CalcmapGraph:
    """PARATB_ENGINE_CALCMAP001 (about 37k rows) in memory: purposes per view, children per view, DAG height."""

    SQL = """SELECT PURPOSE_CODE, MYID, DESTINATION_VIEW, TABLE_FROM, TABLE_TO,
                    CASE WHEN UPPER(FIELD_FORMULA) LIKE '%SELECT%FROM%' THEN FIELD_FORMULA END
               FROM PARATB_ENGINE_CALCMAP001"""

    def __init__(self, rows: Iterable[Sequence]):
        self.rows_by_dest: Dict[str, List[CalcmapRow]] = {}
        self.rows_by_purpose: Dict[str, List[CalcmapRow]] = {}
        for purpose, myid, dest, tfrom, tto, formula in rows:
            r = CalcmapRow(
                purpose_code=(purpose or "").strip(),
                myid=str(myid) if myid is not None else "",
                dest=norm(dest),
                table_from=norm(tfrom),
                table_to=norm(tto),
                formula_tables=tuple(formula_tables(_lob(formula))),
            )
            if r.dest:
                self.rows_by_dest.setdefault(r.dest, []).append(r)
            self.rows_by_purpose.setdefault(r.purpose_code, []).append(r)
        for lst in self.rows_by_purpose.values():
            lst.sort(key=lambda x: (_num_key(x.myid), x.myid))
        self._height: Dict[str, int] = {}
        self._visiting: Set[str] = set()
        self.cycles: Set[str] = set()

    @classmethod
    def load(cls, cur) -> "CalcmapGraph":
        cur.execute(cls.SQL)
        return cls(cur.fetchall())

    def is_view(self, name: str) -> bool:
        return norm(name) in self.rows_by_dest

    def purposes(self, view: str) -> List[str]:
        return sorted({r.purpose_code for r in self.rows_by_dest.get(norm(view), []) if r.purpose_code})

    def children(self, view: str) -> Set[str]:
        v = norm(view)
        out: Set[str] = set()
        for r in self.rows_by_dest.get(v, []):
            out.update(x for x in (r.table_from, r.table_to) if x)
            out.update(r.formula_tables)
        out.discard(v)
        out.discard("DUAL")
        return out

    def height(self, view: str) -> int:
        """0 for a base table, 1 for a view over base tables only, 1 + max(child height) otherwise."""
        v = norm(view)
        if v not in self.rows_by_dest:
            return 0
        if v in self._height:
            return self._height[v]
        if v in self._visiting:
            self.cycles.add(v)
            return 0
        self._visiting.add(v)
        try:
            h = 1 + max((self.height(c) for c in self.children(v)), default=0)
        finally:
            self._visiting.discard(v)
        self._height[v] = h
        return h


def _num_key(s: str) -> int:
    try:
        return int(s)
    except (TypeError, ValueError):
        return 0


# ======================================================================================================================
# TBENGEN allocation (port of PR_ENGINE_MAPTABLEDYN001_PARAM)
# ======================================================================================================================
@dataclass
class TbengenAlloc:
    engine_table_name: str
    engine_table_type: str  # FROM / TO / DEST
    purpose_code: str
    engine_id: str
    dest_view: str
    is_dual: bool = False
    name_table: Optional[str] = None


def load_listdyn(cur, names: Iterable[str]) -> Dict[str, List[Tuple[int, str, str]]]:
    """UPPER(TRIM(ENGINE_TABLE_NAME)) -> [(MYID, ENGINE_TABLE_NAME, NAME_TABLE)], exact spelling first, then MYID."""
    wanted = sorted({norm(n) for n in names if norm(n)})
    out: Dict[str, List[Tuple[int, str, str]]] = {}
    for i in range(0, len(wanted), 900):
        chunk = wanted[i:i + 900]
        binds = ",".join(f":{k + 1}" for k in range(len(chunk)))
        cur.execute(
            f"""SELECT MYID, ENGINE_TABLE_NAME, NAME_TABLE FROM PARGENTB_TABLE_LISTDYN001
                 WHERE UPPER(TRIM(ENGINE_TABLE_NAME)) IN ({binds}) AND NAME_TABLE IS NOT NULL""",
            chunk,
        )
        for myid, eng, name_table in cur:
            out.setdefault(norm(eng), []).append((int(myid or 0), eng, name_table.strip()))
    for key, lst in out.items():
        lst.sort(key=lambda t: (t[1] != key, t[0]))
    return out


def plan_tbengen(graph: CalcmapGraph, purpose_code: str, existing: Dict[str, list]) -> List[TbengenAlloc]:
    """Names of the purpose (TABLE_FROM, TABLE_TO, DESTINATION_VIEW of every row) that have no LISTDYN entry yet."""
    seen = set(existing)
    planned: List[TbengenAlloc] = []
    for r in graph.rows_by_purpose.get(purpose_code, []):
        for kind, name in (("FROM", r.table_from), ("TO", r.table_to), ("DEST", r.dest)):
            if not name or name in seen:
                continue
            seen.add(name)
            planned.append(TbengenAlloc(name, kind, purpose_code, r.myid, r.dest, is_dual=(kind != "DEST" and name == "DUAL")))
    return planned


def apply_tbengen(cur, allocs: List[TbengenAlloc]) -> None:
    """One MERGE per name, as PR_ENGINE_MAPTABLEDYN001_PARAM does; a name inserted meanwhile by another session is reused."""
    for a in allocs:
        cur.execute("SELECT IDSERIAL_SEQ001.NEXTVAL FROM DUAL")
        strnum = str(10000000000 + int(cur.fetchone()[0]))[1:]
        name_table = "DUAL" if a.is_dual else f"TBENGEN_{strnum}"
        cur.execute(
            """MERGE INTO PARGENTB_TABLE_LISTDYN001 tgt
               USING (SELECT :eng AS ENGINE_TABLE_NAME FROM DUAL) src
                  ON (UPPER(TRIM(tgt.ENGINE_TABLE_NAME)) = src.ENGINE_TABLE_NAME)
               WHEN NOT MATCHED THEN INSERT
                 (MYID, MYTIME, ENGINE_PURPOSE_CODE, ENGINE_ID, ENGINE_DESTVIEW, ENGINE_TABLE_NAME, ENGINE_TABLE_TYPE,
                  NAME_TABLE, NAME_VIEW, NAME_TABLE_GTMP, TABLE_VIEW_TYPE)
               VALUES (IDSERIAL_SEQ001.NEXTVAL, CURRENT_TIMESTAMP, :purpose, :engine_id, :dest, :eng, :etype,
                       :name_table, :name_view, :name_gtmp, 'VIEW')""",
            {
                "eng": a.engine_table_name,
                "purpose": a.purpose_code,
                "engine_id": a.engine_id,
                "dest": a.dest_view,
                "etype": a.engine_table_type,
                "name_table": name_table,
                "name_view": f"VWENGEN_{strnum}",
                "name_gtmp": f"TGENGEN_{strnum}",
            },
        )
        if cur.rowcount == 1:
            a.name_table = name_table
        else:
            got = load_listdyn(cur, [a.engine_table_name]).get(a.engine_table_name)
            a.name_table = got[0][2] if got else None


def resolve_name_table(view: str, converted_name: Optional[str], listdyn: Dict[str, list]) -> Optional[str]:
    """TBENGEN table of the view. TBL_CONVERTED_SS001.NAME_TABLE wins because the catalog maps consumers with it."""
    if converted_name and converted_name.strip():
        return converted_name.strip().upper()
    rows = listdyn.get(norm(view))
    return rows[0][2].upper() if rows else None


# ======================================================================================================================
# TBL_CONVERTED_SS001 row
# ======================================================================================================================
@dataclass
class ConvertedRow:
    mylevel: int
    view_code: str
    name_table: str
    create_table_sql: str
    final_sql_code: Optional[str]
    sql_singlestore: Optional[str]
    created_view_date: Optional[_dt.datetime]

    def summary(self) -> dict:
        d = asdict(self)
        d["final_sql_code"] = f"<{utf8_len(self.final_sql_code)} bytes>" if self.final_sql_code else None
        d["sql_singlestore"] = f"<{utf8_len(self.sql_singlestore)} bytes>" if self.sql_singlestore else None
        d["created_view_date"] = self.created_view_date.isoformat(sep=" ") if self.created_view_date else None
        return d


def create_table_sql(name_table: str, view_code: str) -> str:
    # PR_CONVERT_SS001 stores UPPER(TRIM('CREATE TABLE  ' || name_table || ' as select * from  ' || table_code))
    return f"CREATE TABLE  {name_table} as select * from  {view_code}".strip().upper()


def build_converted_row(view_code: str, name_table: str, mylevel: int, ora_sql: Optional[str], sr_sql: Optional[str],
                        verified: bool, created_view_date, warnings: List[str]) -> ConvertedRow:
    final_sql = ora_sql.strip() if ora_sql else None
    if final_sql and not fits_legacy(final_sql):
        warnings.append(f"FINAL_SQL_CODE not stored: Oracle SQL is {utf8_len(final_sql)} bytes (> {LEGACY_COL_MAX_BYTES})")
        final_sql = None
    sql_ss = sr_sql if (verified and sr_sql) else None
    if sql_ss and not fits_legacy(sql_ss):
        # The executor reads SR_ARTIFACT (CLOB) through VW_TBL_CONVERTED_SS001; this column is display only.
        warnings.append(f"SQL_SINGLESTORE not stored: StarRocks SQL is {utf8_len(sql_ss)} bytes (> {LEGACY_COL_MAX_BYTES})")
        sql_ss = None
    return ConvertedRow(
        mylevel=mylevel,
        view_code=view_code,
        name_table=name_table,
        create_table_sql=create_table_sql(name_table, view_code),
        final_sql_code=final_sql,
        sql_singlestore=sql_ss,
        created_view_date=created_view_date,
    )


def load_converted(cur, view_code: str) -> Optional[dict]:
    cur.execute(
        """SELECT ID, MYLEVEL, NAME_TABLE, CREATE_TABLE_SQL, CREATED_VIEW_DATE, PRIORITY,
                  CASE WHEN SQL_SINGLESTORE IS NULL THEN 0 ELSE 1 END
             FROM TBL_CONVERTED_SS001 WHERE VIEW_CODE = :1 ORDER BY ID DESC""",
        [view_code],
    )
    row = cur.fetchone()
    if not row:
        return None
    keys = ("id", "mylevel", "name_table", "create_table_sql", "created_view_date", "priority", "has_sql")
    return dict(zip(keys, row))


def diff_converted(old: Optional[dict], new: ConvertedRow) -> Dict[str, Tuple]:
    if old is None:
        return {"_row": ("missing", "insert")}
    out = {}
    for k in ("mylevel", "name_table", "create_table_sql", "created_view_date"):
        o, n = old.get(k), getattr(new, k)
        if k == "mylevel":
            o = int(o) if o is not None else None
        elif k == "created_view_date":
            # the registry MYTIME is rewritten without fractions after generation; a same-second value is no change
            o = o.replace(microsecond=0) if o is not None else None
            n = n.replace(microsecond=0) if n is not None else None
        if o != n:
            out[k] = (str(o) if o is not None else None, str(n) if n is not None else None)
    if bool(old.get("has_sql")) != bool(new.sql_singlestore):
        out["sql_singlestore"] = ("set" if old.get("has_sql") else "null", "set" if new.sql_singlestore else "null")
    return out


def write_converted_row(cur, row: ConvertedRow) -> None:
    """DELETE + INSERT like PR_CONVERT_SS001 (IS_PROCESSED / IS_TABLE / FLAG_* start empty again), keeping PRIORITY.
    The caller commits, together with SR_ARTIFACT."""
    cur.execute("SELECT PRIORITY FROM TBL_CONVERTED_SS001 WHERE VIEW_CODE = :1 FOR UPDATE", [row.view_code])
    priority = next((p for (p,) in cur.fetchall() if p is not None), None)
    cur.execute("DELETE FROM TBL_CONVERTED_SS001 WHERE VIEW_CODE = :1", [row.view_code])
    # a Python datetime binds as DATE (fractions dropped); CREATED_VIEW_DATE is TIMESTAMP(6) like the registry MYTIME
    cur.setinputsizes(None, None, None, None, None, None, oracledb.DB_TYPE_TIMESTAMP, None)
    cur.execute(
        """INSERT INTO TBL_CONVERTED_SS001
             (MYLEVEL, VIEW_CODE, NAME_TABLE, CREATE_TABLE_SQL, FINAL_SQL_CODE, SQL_SINGLESTORE, CREATED_VIEW_DATE, PRIORITY)
           VALUES (:1, :2, :3, :4, :5, :6, :7, :8)""",
        [row.mylevel, row.view_code, row.name_table, row.create_table_sql, row.final_sql_code, row.sql_singlestore,
         row.created_view_date, priority],
    )


# ======================================================================================================================
# Registry, lock, UI tree job
# ======================================================================================================================
def load_registry(cur, view_code: str, purpose_code: str) -> Optional[dict]:
    """Latest PARGEN_AUTO_VIEW_REGISTRY001 row of (purpose, view), as fetch_sources picks it."""
    cur.execute(
        """SELECT VIEW_STATUS, MYTIME, SQL_CODE FROM PARGEN_AUTO_VIEW_REGISTRY001
            WHERE VIEW_CODE = :1 AND PURPOSE_CODE = :2 ORDER BY MYTIME NULLS FIRST""",
        [view_code, purpose_code],
    )
    rows = cur.fetchall()
    if not rows:
        return None
    status, mytime, sql_code = rows[-1]
    return {"view_status": status, "mytime": mytime, "sql_code": sql_code, "rows": len(rows)}


# Views whose StarRocks artifact is missing or older than their last generation. PR_ENGINE_GENENGINECALCRUN001
# regenerates Oracle views (and sets VIEW_STATUS = 'Y') without recompiling SR_ARTIFACT, so without this sweep the
# executor would keep running SQL compiled from the previous version of the view.
PENDING_SQL = """
    SELECT r.VIEW_CODE
      FROM (SELECT VIEW_CODE, PURPOSE_CODE, VIEW_STATUS, MYTIME,
                   ROW_NUMBER() OVER (PARTITION BY VIEW_CODE ORDER BY MYTIME DESC NULLS LAST) RN
              FROM PARGEN_AUTO_VIEW_REGISTRY001) r
     WHERE r.RN = 1
       AND r.VIEW_STATUS = 'Y'
       AND EXISTS (SELECT 1 FROM PARATB_ENGINE_CALCMAP001 m
                    WHERE m.PURPOSE_CODE = r.PURPOSE_CODE AND m.DESTINATION_VIEW = r.VIEW_CODE)
       AND NOT EXISTS (SELECT 1 FROM SR_ARTIFACT s
                        WHERE s.VIEW_CODE = r.VIEW_CODE AND s.IS_ACTIVE = 'Y'
                          AND (r.MYTIME IS NULL OR s.CREATED_AT >= r.MYTIME))
       {scope}
     ORDER BY r.MYTIME NULLS FIRST, r.VIEW_CODE"""
SCOPE_EXECUTOR = "AND EXISTS (SELECT 1 FROM TBL_DS_PURPOSE_CODE k WHERE k.TABLE_CODE = r.VIEW_CODE)"


def pending_views(cur, executor_only: bool) -> List[str]:
    cur.execute(PENDING_SQL.format(scope=SCOPE_EXECUTOR if executor_only else ""))
    return [norm(r[0]) for r in cur.fetchall() if r[0]]


def has_active_manual_artifact(cur, view_code: str) -> bool:
    cur.execute("SELECT COUNT(*) FROM SR_ARTIFACT WHERE VIEW_CODE = :1 AND IS_ACTIVE = 'Y' AND IS_MANUAL = 'Y'", [view_code])
    return int(cur.fetchone()[0]) > 0


def clear_dead_owner(conn, name: str = LOCK_NAME) -> int:
    """Frees the lease when its owner session no longer exists (Java kills a timed-out Python process, whose lease
    would otherwise block every convert for lease_min). A live owner is never touched; a reused SID only means waiting."""
    cur = conn.cursor()
    try:
        cur.execute(
            """UPDATE ENGINE_RUN_LOCK l SET OWNER_SID = NULL, OWNER_INFO = NULL, LOCKED_AT = NULL
                WHERE l.LOCK_NAME = :1 AND l.OWNER_SID IS NOT NULL
                  AND l.OWNER_SID <> TO_NUMBER(SYS_CONTEXT('USERENV', 'SID'))
                  -- a live owner logged on before it took/refreshed the lease; a session that now has the same SID
                  -- but logged on later is a reuse of the dead owner's SID
                  AND NOT EXISTS (SELECT 1 FROM V$SESSION s WHERE s.SID = l.OWNER_SID AND s.LOGON_TIME <= l.LOCKED_AT)""",
            [name],
        )
        n = cur.rowcount
        conn.commit()
        return n
    except Exception:  # noqa: BLE001 - no V$SESSION privilege: fall back to lease expiry
        conn.rollback()
        return 0
    finally:
        cur.close()


def acquire_lock(conn, wait_sec: int = 240, lease_min: int = 120, name: str = LOCK_NAME) -> None:
    """PR_ENGINE_LOCK_ACQUIRE commits in an autonomous transaction; the call timeout must cover the wait.
    Call it only with no uncommitted work on the connection (clear_dead_owner commits)."""
    clear_dead_owner(conn, name)
    old = conn.call_timeout
    conn.call_timeout = (int(wait_sec) + 30) * 1000
    try:
        conn.cursor().callproc("PR_ENGINE_LOCK_ACQUIRE", [name, int(wait_sec), int(lease_min)])
    finally:
        conn.call_timeout = old


def release_lock(conn, name: str = LOCK_NAME) -> None:
    try:
        conn.cursor().callproc("PR_ENGINE_LOCK_RELEASE", [name])
    except Exception:  # noqa: BLE001 - a lost session releases through lease expiry
        pass


def ui_tree_job(view_code: str) -> Tuple[str, str]:
    if not is_valid_view_code(view_code):
        raise ValueError(f"invalid view code for a job action: {view_code!r}")
    return f"JOBGENTREE_{view_code}", f"BEGIN PR_INSERT_LISTTREE_VIEW_ONE('{view_code}'); END;"


def submit_ui_tree_job(cur, view_code: str) -> str:
    """Same one-off job PR_ENGINE_GENTREEDYN001 creates (PR_CREATEJOB001 swallows 'job exists')."""
    job, action = ui_tree_job(view_code)
    cur.execute("SELECT COUNT(*) FROM USER_SCHEDULER_JOBS WHERE JOB_NAME = :1", [job])
    if int(cur.fetchone()[0]) > 0:
        return f"{job} already queued"
    cur.callproc("PR_CREATEJOB001", [job, action, "0", None, "COMPILE CODE"])
    return f"{job} submitted"


@dataclass
class ConvertResult:
    view_code: str
    status: str = "BLOCKED"  # VERIFIED / FAILED / COMPILED / UNSUPPORTED / BLOCKED / PLANNED
    reason_code: Optional[str] = None
    reason_detail: Optional[str] = None
    purpose_code: Optional[str] = None
    mylevel: Optional[int] = None
    name_table: Optional[str] = None
    tbengen_new: List[dict] = field(default_factory=list)
    artifact_ver: Optional[int] = None
    row: Optional[dict] = None
    row_diff: Dict[str, Tuple] = field(default_factory=dict)
    actions: List[str] = field(default_factory=list)
    warnings: List[str] = field(default_factory=list)
    executed: bool = False

    def to_json(self) -> dict:
        return {k: v for k, v in asdict(self).items() if v not in (None, [], {})}
