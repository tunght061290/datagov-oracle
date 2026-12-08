"""
viewcreate.py - the write side of the Python view generator (2026-11-19).

gen_purpose() replaces, for one purpose:
  PR_GENVIEWCODE_JOB001         calcmap cleanup, PARGEN_TREE_ENGINE_CALC_MAP000ORG
  PR_ENGINE_CALCMAP_VIEW001_NEW  registry 'O', ALLTB_CODE2CLOB / ALLTB_CODE2VARCHAR001 / _ORG, LOG_ALIAS_MAP / LOG_ROOT_TABLE
  PR_ENGINE_GENENGINECALCRUN001  TBENGEN placeholders (FN_GET_SELECT002), CREATE VIEW, TBL_CHECKMD_VIEW_OLD/NEW,
                                 registry 'Y' / 'ERROR:...', ALLTB_CODE2VARCHAR001_SS, ALLTB_DEF_ALLTABLES001
and on the StarRocks path hands every created view to convert-view (instead of PR_CONVERT_ORA_SS_002 + LAKEDYN).

Differences from the PL/SQL, all deliberate:
  - the text step either writes everything or nothing (one transaction); the PL/SQL committed each DELETE first,
    so a failing purpose was left without registry rows, alias map or code rows
  - the calcmap cleanup deletes only rows of the purpose without DESTINATION_VIEW (the PL/SQL deleted such rows of
    every purpose, and rows without PURPOSE_CODE, on every generation)
  - LOGTB_GENMATRIX_TBLFLD001 (470k rows, write-only log) and the debug rows PR_ENGINE_GENENGINECALCRUN001_L_CLOB001 /
    LOGTB_CLOB_ERROR are not written
  - Oracle work tables TMTREE_* / TM_* are not used (the generator reads the purpose rows directly)
Dry-run (default) changes nothing: it prints the plan and parses every generated SELECT with Oracle.
"""
from __future__ import annotations

import contextlib
import re
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Tuple

from .viewgen import GenData, GenOutput, PurposeGenerator, ViewOut, build_tree, nul, varchar_copy

RULE_PREFIX = "AUTOGEN~ENGINECALC~"
_NOLOCK = __import__("contextlib").nullcontext()


@dataclass
class PlaceholderCache:
    """TBENGEN placeholders rebuilt during one bulk run (shared by the generation threads)."""
    done: set = field(default_factory=set)
    lock: object = field(default_factory=lambda: __import__("threading").RLock())


@dataclass
class StepLog:
    executed: bool
    steps: List[str] = field(default_factory=list)
    errors: List[str] = field(default_factory=list)

    def add(self, s: str) -> None:
        self.steps.append(s)


# ======================================================================================================================
# FN_GET_SELECT002: child view -> TBENGEN placeholder
# ======================================================================================================================
def _col_type(dt, dl, cl, cu, prec, scale) -> str:
    """Column type for a placeholder. Zero-length strings (a NULL column in the child) become length 1 (ORA-01723),
    UNDEFINED (child view INVALID) becomes VARCHAR2(4000) (ORA-00902)."""
    if dt is None or dt == "UNDEFINED":
        return "VARCHAR2(4000)"
    if dt in ("VARCHAR2", "CHAR", "NCHAR", "NVARCHAR2"):
        if cu == "C" and dt in ("VARCHAR2", "CHAR"):
            return f"{dt}({max(int(cl or 0), 1)} CHAR)"
        if dt in ("NCHAR", "NVARCHAR2"):
            return f"{dt}({max(int(cl or 0), 1)})"
        return f"{dt}({max(int(dl or 0), 1)})"
    if dt == "NUMBER":
        if prec is not None and scale is not None:
            return f"NUMBER({prec},{scale})"
        if prec is None and scale == 0:
            return "NUMBER(*,0)"
        return "NUMBER"
    if dt == "FLOAT":
        return f"FLOAT({prec})" if prec is not None else "FLOAT"
    return dt


def placeholder_ddl_from_columns(name_table: str, cols) -> Optional[str]:
    """cols: (COLUMN_NAME, DATA_TYPE, DATA_LENGTH, CHAR_LENGTH, CHAR_USED, DATA_PRECISION, DATA_SCALE) in COLUMN_ID order."""
    parts = [f'"{c[0]}" {_col_type(*c[1:])}' for c in cols]
    return f"CREATE TABLE {name_table} (" + ", ".join(parts) + ")" if parts else None


def _child_columns(cur, child: str) -> list:
    cur.execute("""SELECT COLUMN_NAME, DATA_TYPE, DATA_LENGTH, CHAR_LENGTH, CHAR_USED, DATA_PRECISION, DATA_SCALE
                     FROM USER_TAB_COLUMNS WHERE TABLE_NAME = :1 ORDER BY COLUMN_ID""", [child])
    return cur.fetchall()


def placeholder_ddl(cur, child: str, name_table: str) -> Optional[str]:
    """CREATE TABLE of the placeholder with the child view's columns (COLUMN_ID order); None if it has no columns."""
    return placeholder_ddl_from_columns(name_table, _child_columns(cur, child))


def _table_exists(cur, name: str) -> bool:
    cur.execute("SELECT COUNT(*) FROM USER_TABLES WHERE TABLE_NAME = :1", [name])
    return cur.fetchone()[0] > 0


def rebuild_placeholder(cur, child: str, name: str, log: "StepLog") -> bool:
    """FN_GET_SELECT002 step 1-2, made safe: the new placeholder is built under a temporary name and swapped in only
    when it was created. The PL/SQL dropped first and created after, so a failing CREATE (ORA-01723 / ORA-00902 from a
    NULL or UNDEFINED child column) left the TBENGEN name missing and broke every parent selecting from it.
    A child view with UNDEFINED columns (INVALID) is compiled first; if they stay UNDEFINED the existing placeholder is
    kept. Only then: a compile can wait on library-cache locks, and this runs under the shared placeholder lock."""
    cols = _child_columns(cur, child)
    if any(c[1] == "UNDEFINED" for c in cols):
        try:
            cur.execute(f'ALTER VIEW "{child}" COMPILE')
        except Exception:  # noqa: BLE001
            pass
        cols = _child_columns(cur, child)
    if not cols:
        log.add(f"child {child} has no columns, placeholder {name} kept")
        return False
    if any(c[1] == "UNDEFINED" for c in cols) and _table_exists(cur, name):
        log.add(f"child {child} is INVALID (UNDEFINED columns), placeholder {name} kept")
        return False
    tmp = name[:26] + "_N"
    try:
        cur.execute(f"DROP TABLE {tmp} PURGE")
    except Exception:  # noqa: BLE001
        pass
    try:
        cur.execute(placeholder_ddl_from_columns(tmp, cols))
    except Exception as e:  # noqa: BLE001
        log.add(f"placeholder {name} kept: new DDL failed ({str(e).splitlines()[0][:120]})")
        return False
    _swap_in(cur, tmp, name, log)
    return True


def _swap_in(cur, tmp: str, name: str, log: "StepLog") -> None:
    """Replace placeholder `name` by the freshly built `tmp`. The rename is retried (a parent compiling against the
    old table can hold a library-cache lock for a moment); if it still fails the new table stays under `tmp` and the
    error is raised, so the caller logs it and fullrun's placeholder check restores the name."""
    try:
        cur.execute(f"DROP TABLE {name} PURGE")
    except Exception as e:  # noqa: BLE001
        if "ORA-00942" not in str(e):
            with contextlib.suppress(Exception):
                cur.execute(f"DROP TABLE {tmp} PURGE")
            raise
    last: Exception = RuntimeError(f"rename of {tmp} not attempted")
    for attempt in range(3):
        try:
            cur.execute(f"ALTER TABLE {tmp} RENAME TO {name}")
            return
        except Exception as e:  # noqa: BLE001
            last = e
            __import__("time").sleep(1 + attempt)
    log.add(f"placeholder {name}: rename of {tmp} failed ({str(last).splitlines()[0][:120]})")
    raise last


def child_placeholders(cur, view_code: str) -> List[Tuple[str, str]]:
    """(child view, TBENGEN name) pairs FN_GET_SELECT002 replaces in the parent's SQL."""
    cur.execute("""SELECT DISTINCT a.ENGINE_TABLE_NAME, a.NAME_TABLE
                     FROM PARGENTB_TABLE_LISTDYN001 a
                    WHERE a.ENGINE_TABLE_NAME IN (SELECT m.TABLE_FROM FROM PARATB_ENGINE_CALCMAP001 m WHERE m.DESTINATION_VIEW = :1
                                                  UNION
                                                  SELECT m.TABLE_TO FROM PARATB_ENGINE_CALCMAP001 m WHERE m.DESTINATION_VIEW = :2)
                      AND NOT EXISTS (SELECT 1 FROM USER_TABLES b WHERE UPPER(a.ENGINE_TABLE_NAME) = UPPER(b.TABLE_NAME))""",
                [view_code, view_code])
    return [(e, n) for e, n in cur.fetchall() if e and n]


def replace_children(sql: str, pairs: List[Tuple[str, str]]) -> str:
    """REGEXP_REPLACE(sql, '(^|\\W)' || child || '($|\\W)', '\\1' || tbengen || '\\2') until stable (at most 5 passes)."""
    for child, name in pairs:
        rx = re.compile(r"(^|\W)" + child + r"($|\W)")  # spliced unescaped, as the PL/SQL does
        for _ in range(5):
            nxt = rx.sub(lambda m: m.group(1) + name + m.group(2), sql)
            if nxt == sql:
                break
            sql = nxt
    return sql


# ======================================================================================================================
# COMPARE_TABLE_COLUMNS (TBL_CHECKMD_VIEW_OLD vs _NEW)
# ======================================================================================================================
def columns_with_alias(cur, view_code: str) -> List[Tuple[str, str, int, Optional[str]]]:
    cur.execute("""SELECT c.COLUMN_NAME, c.DATA_TYPE, c.COLUMN_ID, m.FIELD_ALIAS
                     FROM USER_TAB_COLUMNS c
                     JOIN (SELECT DESTINATION_VIEW, MAX(FIELD_ALIAS) AS FIELD_ALIAS FROM PARATB_ENGINE_CALCMAP001
                            GROUP BY DESTINATION_VIEW) m
                       ON TRIM(UPPER(m.DESTINATION_VIEW)) = TRIM(UPPER(c.TABLE_NAME))
                    WHERE TRIM(UPPER(c.TABLE_NAME)) = TRIM(UPPER(:1))""", [view_code])
    return cur.fetchall()


def columns_changed(old: List[tuple], new: List[tuple]) -> int:
    """1 when the column set, types, field alias or column order differ (COMPARE_TABLE_COLUMNS), else 0."""
    def key(rows):
        return {((c or "").strip(), (t or "").strip(), (a or "").strip() or None) for c, t, _, a in rows}
    if len(old) != len(new):
        return 1
    if key(old) != key(new):
        return 1
    o = {cid: (c or "").strip() for c, _, cid, _ in old}
    if any(o.get(cid) is not None and o[cid] != (c or "").strip() for c, _, cid, _ in new):
        return 1
    return 0


# ======================================================================================================================
# The purpose
# ======================================================================================================================
@dataclass
class ViewResult:
    view_code: str
    execute_level: int
    rule_name: str
    status: str = "PLANNED"  # PLANNED / CREATED / ERROR
    error: Optional[str] = None
    parse_ok: Optional[bool] = None
    parse_error: Optional[str] = None
    flag_change_col: Optional[int] = None
    placeholders: List[str] = field(default_factory=list)
    convert: Optional[dict] = None
    notes: List[str] = field(default_factory=list)


@dataclass
class PurposeResult:
    purpose_code: str
    mode: str
    status: str = "PLANNED"  # PLANNED / DONE / GEN_ERROR / ERROR
    error: Optional[str] = None
    views: List[ViewResult] = field(default_factory=list)
    notes: List[str] = field(default_factory=list)
    log: Optional[StepLog] = None


def _reg_row(cur, purpose, level, view, code, status, flag) -> None:
    cur.execute("DELETE FROM PARGEN_AUTO_VIEW_REGISTRY001 WHERE MODULE_CODE = 'MATRIX' AND PURPOSE_CODE = :1 AND VIEW_CODE = :2",
                [purpose, view])
    cur.execute("""INSERT INTO PARGEN_AUTO_VIEW_REGISTRY001
                     (MODULE_CODE, PURPOSE_CODE, EXECUTE_LEVEL, VIEW_CODE, SQL_CODE, VIEW_STATUS, MYID, MYTIME, FLAG_CHANGE_COL)
                   VALUES ('MATRIX', :1, :2, :3, :4, :5, IDSERIAL_SEQ001.NEXTVAL, CURRENT_TIMESTAMP, :6)""",
                [purpose, level, view, code, status, flag])


def write_text_step(cur, out: GenOutput, tree: List[tuple], log: StepLog) -> None:
    """Everything PR_GENVIEWCODE_JOB001 + PR_ENGINE_CALCMAP_VIEW001_NEW write, in the caller's transaction."""
    P = out.purpose_code
    cur.execute("DELETE FROM PARATB_ENGINE_CALCMAP001 WHERE PURPOSE_CODE = :1 AND DESTINATION_VIEW IS NULL", [P])
    log.add(f"calcmap rows without DESTINATION_VIEW deleted: {cur.rowcount}")
    cur.execute("DELETE FROM PARGEN_TREE_ENGINE_CALC_MAP000ORG WHERE PURPOSE_CODE = :1", [P])
    if tree:
        cur.executemany("INSERT INTO PARGEN_TREE_ENGINE_CALC_MAP000ORG (PURPOSE_CODE, MY_TABLE, PARENT_TABLE, TABLE_TYPE) "
                        "VALUES (:1, :2, :3, :4)", [(P, my, parent, tt) for my, parent, tt in tree])
    log.add(f"tree rows: {len(tree)}")
    prefix = RULE_PREFIX + P + "~"
    cur.execute("DELETE FROM ALLTB_CODE2CLOB WHERE SUBSTR(MYCODE, 1, :1) = :2", [len(prefix), prefix])
    cur.execute("DELETE FROM PARGEN_AUTO_VIEW_REGISTRY001 WHERE PURPOSE_CODE = :1", [P])
    cur.execute("DELETE FROM LOG_ALIAS_MAP WHERE PURPOSE_CODE = :1", [P])
    cur.execute("DELETE FROM LOG_ROOT_TABLE WHERE PURPOSE_CODE = :1", [P])
    if out.root_rows:
        cur.executemany("INSERT INTO LOG_ROOT_TABLE (PURPOSE_CODE, DESTINATION_VIEW, ROOT_TABLE) VALUES (:1, :2, :3)", out.root_rows)
    if out.alias_rows:
        cur.executemany("INSERT INTO LOG_ALIAS_MAP (PURPOSE_CODE, DESTINATION_VIEW, TABLE_FROM, TABLE_TO, FIELD_SEQ, ALIAS) "
                        "VALUES (:1, :2, :3, :4, :5, :6)", out.alias_rows)
    for v in out.views:
        _reg_row(cur, P, v.execute_level, v.view_code, v.rule_name, "O", 0)
        cur.execute("DELETE FROM ALLTB_CODE2CLOB WHERE MYCODE = :1", [v.rule_name])
        cur.setinputsizes(None, _clob_type())
        cur.execute("INSERT INTO ALLTB_CODE2CLOB (MYCODE, MYCLOB) VALUES (:1, :2)", [v.rule_name, v.clob001])
        cur.execute("DELETE FROM ALLTB_CODE2VARCHAR001 WHERE MYCODE = :1", [v.rule_name])
        cur.execute("INSERT INTO ALLTB_CODE2VARCHAR001 (MYCODE, MYVALUE) VALUES (:1, :2)", [v.rule_name, _fit(v.varchar001)])
        cur.execute("DELETE FROM ALLTB_CODE2VARCHAR001_ORG WHERE VIEW_CODE = :1", [v.view_code])
        cur.execute("INSERT INTO ALLTB_CODE2VARCHAR001_ORG (PURPOSE_CODE, VIEW_CODE, MYCODE, MYVALUE) VALUES (:1, :2, :3, :4)",
                    [P, v.view_code, v.rule_name, _fit(v.varchar002)])
        log.add(f"text rows of {v.view_code} ({v.rule_name})")


def _fit(s: str) -> str:
    """VARCHAR2(32000) BYTE: the PL/SQL raises ORA-06502 there; keep the longest prefix that fits instead."""
    b = s.encode("utf-8")
    if len(b) <= 32000:
        return s
    return b[:32000].decode("utf-8", errors="ignore")


def _clob_type():
    import oracledb
    return oracledb.DB_TYPE_CLOB


def parse_select(cur, sql: str) -> Tuple[bool, Optional[str]]:
    try:
        cur.parse(f"SELECT * FROM (\n{sql}\n) WHERE 1 = 0")
        return True, None
    except Exception as e:  # noqa: BLE001
        return False, str(e).splitlines()[0][:300]


def create_view_step(conn, P: str, v: ViewOut, vr: ViewResult, execute: bool, log: StepLog,
                     placeholders: Optional["PlaceholderCache"] = None) -> None:
    """PR_ENGINE_GENENGINECALCRUN001 for one view. DDL autocommits, so each view stands on its own.
    placeholders: bulk runs only. A TBENGEN placeholder already rebuilt in this run (from the same, already regenerated
    child view) is not dropped and recreated again: same end state, and no wave of invalidated parent views."""
    cur = conn.cursor()
    pairs = child_placeholders(cur, v.view_code)
    final_sql = replace_children(v.clob001, pairs)
    vr.placeholders = [f"{c}->{n}" for c, n in pairs]
    if execute:
        vr.parse_ok, vr.parse_error = None, None
    else:
        # what CREATE VIEW will compile: child views replaced by their TBENGEN placeholders. The run creates a missing
        # placeholder from the child view's columns first, so the dry-run keeps the child name where none exists yet.
        cur.execute("SELECT TABLE_NAME FROM USER_TABLES WHERE TABLE_NAME IN (SELECT COLUMN_VALUE FROM TABLE(SYS.ODCIVARCHAR2LIST(" +
                    ",".join(f":{i + 1}" for i in range(len(pairs))) + ")))" if pairs else "SELECT NULL FROM DUAL WHERE 1 = 0",
                    [n for _, n in pairs])
        existing = {r[0] for r in cur.fetchall()}
        vr.parse_ok, vr.parse_error = parse_select(cur, replace_children(v.clob001, [(c, n) for c, n in pairs if n in existing]))
        missing = [n for _, n in pairs if n not in existing]
        if missing:
            vr.notes.append(f"placeholders created by the run: {', '.join(missing[:5])}")
    if not execute:
        cur.execute("SELECT STATUS FROM USER_OBJECTS WHERE OBJECT_NAME = :1 AND OBJECT_TYPE = 'VIEW'", [v.view_code])
        st = cur.fetchone()
        vr.notes.append(f"existing Oracle view: {st[0] if st else 'none'}")
        log.add(f"[plan] {v.view_code}: {len(pairs)} placeholders, CREATE OR REPLACE VIEW ({len(final_sql)} chars), parse_ok={vr.parse_ok}")
        return
    try:
        for child, name in pairs:
            with (placeholders.lock if placeholders else _NOLOCK):
                if placeholders is not None and name in placeholders.done:
                    continue
                rebuild_placeholder(cur, child, name, log)
                if placeholders is not None:
                    placeholders.done.add(name)
        old_cols = columns_with_alias(cur, v.view_code)
        cur.execute("DELETE FROM TBL_CHECKMD_VIEW_OLD WHERE TRIM(UPPER(TABLE_NAME)) = TRIM(UPPER(:1))", [v.view_code])
        _insert_many(cur, "INSERT INTO TBL_CHECKMD_VIEW_OLD (TABLE_NAME, COLUMN_NAME, DATA_TYPE, COLUMN_ID, FIELD_ALIAS) VALUES (:1, :2, :3, :4, :5)",
                     [(v.view_code, c, t, cid, a) for c, t, cid, a in old_cols])
        conn.commit()
        cur.execute(f"CREATE OR REPLACE VIEW {v.view_code} AS {final_sql}")
        cur.execute("DELETE FROM TBL_CONVERTED_SS001_FINAL_002 WHERE PARENT_TABLE = :1", [v.view_code])
        cur.execute("DELETE FROM TBL_CONVERTED_SS001 WHERE VIEW_CODE = :1", [v.view_code])
        cur.execute("DELETE FROM TBL_GEN_GROUP_VIEW WHERE VIEW_CODE = :1", [v.view_code])
        conn.commit()
        with (placeholders.lock if placeholders else _NOLOCK):
            own = _recreate_own_placeholder(cur, v.view_code, log)
            if placeholders is not None and own:
                placeholders.done.add(own)
        new_cols = columns_with_alias(cur, v.view_code)
        cur.execute("DELETE FROM TBL_CHECKMD_VIEW_NEW WHERE TRIM(UPPER(TABLE_NAME)) = TRIM(UPPER(:1))", [v.view_code])
        _insert_many(cur, "INSERT INTO TBL_CHECKMD_VIEW_NEW (TABLE_NAME, COLUMN_NAME, DATA_TYPE, COLUMN_ID, FIELD_ALIAS) VALUES (:1, :2, :3, :4, :5)",
                     [(v.view_code, c, t, cid, a) for c, t, cid, a in new_cols])
        vr.flag_change_col = columns_changed(old_cols, new_cols)
        _reg_row(cur, P, v.execute_level, v.view_code, v.rule_name, "Y", vr.flag_change_col)
        cur.execute("DELETE FROM ALLTB_CODE2VARCHAR001_SS WHERE MYCODE = :1", [v.rule_name])
        cur.execute("INSERT INTO ALLTB_CODE2VARCHAR001_SS (PURPOSE_CODE, VIEW_CODE, MYCODE, MYVALUE) VALUES (:1, :2, :3, :4)",
                    [P, v.view_code, v.rule_name, _fit(final_sql[:31999])])
        cur.execute("DELETE FROM TBL_INSERT_COUNT_LOG WHERE VIEW_CODE = :1", [v.view_code])
        cur.execute("DELETE FROM ALLTB_DEF_ALLTABLES001 WHERE TABLE_CODE = :1", [v.view_code])
        cur.execute("""INSERT INTO ALLTB_DEF_ALLTABLES001 (TABLE_CODE, SEQ, FIELD_CODE, DATA_TYPE, DATA_LENGTH, FIELD_DESC)
                       SELECT TABLE_NAME, COLUMN_ID, COLUMN_NAME, DATA_TYPE, DATA_LENGTH, REPLACE(LOWER(COLUMN_NAME), '_', ' ')
                         FROM USER_TAB_COLUMNS WHERE TABLE_NAME = :1""", [v.view_code])
        conn.commit()
        vr.status = "CREATED"
        log.add(f"{v.view_code}: created (flag_change_col={vr.flag_change_col})")
    except Exception as e:  # noqa: BLE001 - the registry records the error, as the PL/SQL does
        conn.rollback()
        vr.status, vr.error = "ERROR", str(e).splitlines()[0][:3800]
        _reg_row(cur, P, v.execute_level, v.view_code, v.rule_name, "ERROR:" + vr.error, 0)
        cur.execute("DELETE FROM TBL_INSERT_COUNT_LOG WHERE VIEW_CODE = :1", [v.view_code])
        conn.commit()
        log.errors.append(f"{v.view_code}: {vr.error}")


def _insert_many(cur, sql: str, rows: list) -> None:
    """executemany with an empty list raises DPY-4010 (a view created for the first time has no old columns)."""
    if rows:
        cur.executemany(sql, rows)


def _recreate_own_placeholder(cur, view_code: str, log: StepLog) -> Optional[str]:
    """The view's own TBENGEN placeholder (parents compile against it): CTAS WHERE 1=0 into _TMP, then swap.
    Every failure is ignored, as in the PL/SQL (nested WHEN OTHERS THEN NULL): e.g. ORA-01723 for a NULL column."""
    try:
        return _recreate_own_placeholder_inner(cur, view_code, log)
    except Exception as e:  # noqa: BLE001
        log.add(f"{view_code}: own placeholder not rebuilt ({str(e).splitlines()[0][:150]})")
        return None


def _recreate_own_placeholder_inner(cur, view_code: str, log: StepLog) -> Optional[str]:
    cur.execute("SELECT NAME_TABLE FROM PARGENTB_TABLE_LISTDYN001 WHERE ENGINE_TABLE_NAME = :1 AND ROWNUM = 1", [view_code])
    row = cur.fetchone()
    if not row or not row[0]:
        return None
    name = row[0]
    tmp = name[:26] + "_TMP"
    for stmt in (f"DROP TABLE {tmp} PURGE",):
        try:
            cur.execute(stmt)
        except Exception:  # noqa: BLE001
            pass
    try:
        cur.execute(f"CREATE TABLE {tmp} AS SELECT * FROM {view_code} WHERE 1=0")
    except Exception:  # noqa: BLE001
        cols = _child_columns(cur, view_code)
        if not cols or any(c[1] == "UNDEFINED" for c in cols):
            log.add(f"{view_code}: own placeholder {name} kept (view has no usable columns)")
            return None
        cur.execute(placeholder_ddl_from_columns(tmp, cols))   # sanitised types: zero length -> 1
    _swap_in(cur, tmp, name, log)
    return name


def gen_purpose(conn, purpose: str, *, mode: str = "v2", execute: bool = False, data: Optional[GenData] = None,
                placeholders: Optional["PlaceholderCache"] = None) -> PurposeResult:
    """Generate one purpose. Locks (CALCMAP_GEN, VIEW_CREATE) are taken by the caller when execute=True."""
    res = PurposeResult(purpose, mode, log=StepLog(executed=execute))
    cur = conn.cursor()
    if execute:
        cur.execute("""UPDATE PARATB_ENGINE_CALCMAP001 SET MYTIME = NVL(MYTIME, CURRENT_TIMESTAMP),
                              MYID = NVL(MYID, IDSERIAL_SEQ001.NEXTVAL)
                        WHERE PURPOSE_CODE = :1 AND (MYTIME IS NULL OR MYID IS NULL)""", [purpose])
        conn.commit()
    d = data or GenData(cur)
    d.load_purpose(purpose)
    rows = d.calc_by_purpose.get(purpose, [])
    if not rows:
        res.status, res.error = "ERROR", "purpose has no PARATB_ENGINE_CALCMAP001 rows"
        return res
    tree = build_tree([r for r in rows if r.destination_view is not None])
    gen = PurposeGenerator(d, purpose, mode, tree=tree)
    out = gen.run()
    res.notes = out.notes
    if out.error:
        res.status, res.error = "GEN_ERROR", out.error
        if execute:
            try:
                cur.callproc("PR_LOG_PROCESS001", ["E", f"viewgen~{purpose}~{out.error}"[:3500]])
            except Exception:  # noqa: BLE001
                pass
        return res
    res.views = [ViewResult(v.view_code, v.execute_level, v.rule_name) for v in out.views]
    if execute:
        try:
            write_text_step(cur, out, tree, res.log)
            conn.commit()
        except Exception as e:
            conn.rollback()
            res.status, res.error = "ERROR", f"text step: {str(e).splitlines()[0][:500]}"
            return res
    by_view = {vr.view_code: vr for vr in res.views}
    for v in sorted(out.views, key=lambda x: x.execute_level):  # PR_ENGINE_GENENGINECALCRUN001: ORDER BY EXECUTE_LEVEL
        create_view_step(conn, purpose, v, by_view[v.view_code], execute, res.log, placeholders)
    res.status = "DONE" if execute else "PLANNED"
    return res
