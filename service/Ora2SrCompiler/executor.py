"""
executor.py - load one view into StarRocks, as the Java executor does (2026-11-19).

Python port of the StarRocks branch of StateInsertData.processInsertData (table mode), so that every view of
PARATB_ENGINE_CALCMAP001 can be loaded: the Java executor only reads VWPAR_AUTO_VIEW_INSERT001, which INNER JOINs
the hand-kept TBL_DS_PURPOSE_CODE (about 1,330 views).

Per view, in the Java order:
  PR_LOG_PROCESS_CALC 'Start process'
  SQL + TBENGEN name from VW_TBL_CONVERTED_SS001 (only SR_ARTIFACT VERIFIED + cutover SQL is exposed there)
  TBL_INSERT_COUNT_LOG STATUS = 'PROCESSING'; SR TBL_SUCCESS_SQL_LOG FLAG_INSERT_DATA_TBLGEN = 2
  session: starrocks.sessionInitSql of ParamJdbc.properties (time zone, recursive CTE, sql_mode)
  atomic publish: CTAS <table>__STG, then ALTER TABLE <table> SWAP WITH <table>__STG (or RENAME when new)
  COUNT(*), PR_LOG_PROCESS_CALC 'Process completely', TBL_SUCCESS_SQL_LOG, TBL_CONVERTED_SS001.IS_TABLE = 'Y',
  registry FLAG_CHANGE_COL = 0, TBL_INSERT_COUNT_LOG (+ _HIST) 'SUCCESS'
On failure: rollback, PR_LOG_PROCESS_CALC 'Error', TBL_INSERT_COUNT_LOG(+_HIST) 'FAIL', TBL_SUCCESS_SQL_LOG error.
"""
from __future__ import annotations

import datetime as dt
import re
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Optional

DEFAULT_PARAM_FILE = r"C:\app_datagov\java\ParamJdbc.properties"
DEFAULT_INIT_SQL = ("SET time_zone = '+07:00', group_concat_max_len = 65536, enable_recursive_cte = true, "
                    "recursive_cte_max_depth = 50, sql_mode = 'ONLY_FULL_GROUP_BY,ERROR_IF_OVERFLOW'")


def session_init_sql(param_file: str = DEFAULT_PARAM_FILE) -> str:
    """starrocks.sessionInitSql exactly as the Java executor's Hikari pool runs it."""
    try:
        for line in Path(param_file).read_text(encoding="utf-8", errors="ignore").splitlines():
            m = re.match(r"\s*starrocks\.sessionInitSql\s*=\s*(.+)$", line)
            if m:
                return m.group(1).strip()
    except OSError:
        pass
    return DEFAULT_INIT_SQL


@dataclass
class LoadResult:
    view_code: str
    status: str  # SUCCESS / FAIL / SKIPPED
    table: Optional[str] = None
    rows: Optional[int] = None
    seconds: Optional[float] = None
    error: Optional[str] = None


def _log_process(ocur, purpose, message, start) -> None:
    try:
        ocur.callproc("PR_LOG_PROCESS_CALC", [purpose, "Insert data", message, start])
    except Exception:  # noqa: BLE001 - the Java executor only warns as well
        pass


def find_table(scur, db: str, table: str) -> Optional[str]:
    scur.execute("SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = %s AND LOWER(TABLE_NAME) = LOWER(%s) "
                 "AND TABLE_TYPE = 'BASE TABLE' ORDER BY (TABLE_NAME = %s) DESC LIMIT 1", (db, table, table))
    r = scur.fetchone()
    return r[0] if r else None


_NON_KEY_TYPES = ("float", "double", "json", "array", "map", "struct", "bitmap", "hll", "percentile", "varbinary", "binary")


def _explicit_stage(scur, db: str, stg: str, sql: str) -> None:
    """CTAS fallback for 'DUP_KEYS table should not specify aggregate type for non-key column': a column selected
    straight from an AGGREGATE-model table keeps its aggregate type in CTAS. The column types are read from a temporary
    view (DESC), the staging table is created explicitly and filled with INSERT ... SELECT."""
    tmp_view = stg + "__V"
    scur.execute(f"DROP VIEW IF EXISTS `{db}`.`{tmp_view}`")
    scur.execute(f"CREATE VIEW `{db}`.`{tmp_view}` AS SELECT * FROM ( {sql.strip()} ) AS `_atomic_src`")
    try:
        scur.execute(f"DESC `{db}`.`{tmp_view}`")
        cols = [(r[0], r[1]) for r in scur.fetchall()]
    finally:
        scur.execute(f"DROP VIEW IF EXISTS `{db}`.`{tmp_view}`")
    # DESC of a view over a recursive CTE reports varchar(1) for strings the query returns in full (checked on 4.1.8):
    # string columns are widened so INSERT never truncates
    cols = [(c, "varchar(65533)" if str(t).lower().startswith(("varchar", "char")) else t) for c, t in cols]
    key = next((c for c, t in cols if not str(t).lower().startswith(_NON_KEY_TYPES)), None)
    if key is None:
        raise RuntimeError("no column can be a DUPLICATE KEY")
    ddl = (f"CREATE TABLE `{db}`.`{stg}` (" + ", ".join(f"`{c}` {t} NULL" for c, t in cols) +
           f") DUPLICATE KEY(`{key}`) DISTRIBUTED BY RANDOM")
    scur.execute(ddl)
    scur.execute(f"INSERT INTO `{db}`.`{stg}` SELECT * FROM ( {sql.strip()} ) AS `_atomic_src`")


def atomic_publish(scur, db: str, table: str, sql: str, stg_suffix: str = "__STG", gate=None) -> str:
    """CTAS into <table><stg_suffix>, then SWAP / RENAME. gate(stg) -> None or a message: a message keeps the live
    table untouched (the staging table is dropped) and raises (20261125: data-quality gate before publishing)."""
    live = find_table(scur, db, table)
    target = live or table
    stg = target + stg_suffix
    scur.execute(f"DROP TABLE IF EXISTS `{db}`.`{stg}`")
    try:
        scur.execute(f"CREATE TABLE `{db}`.`{stg}` AS SELECT * FROM ( {sql.strip()} ) AS `_atomic_src`")
    except Exception as e:  # noqa: BLE001
        if "should not specify aggregate type" not in str(e):
            raise
        scur.execute(f"DROP TABLE IF EXISTS `{db}`.`{stg}`")
        _explicit_stage(scur, db, stg, sql)
    if gate is not None:
        msg = gate(stg)
        if msg:
            scur.execute(f"DROP TABLE IF EXISTS `{db}`.`{stg}`")
            raise RuntimeError(msg)
    if live:
        scur.execute(f"ALTER TABLE `{db}`.`{target}` SWAP WITH `{stg}`")
        scur.execute(f"DROP TABLE IF EXISTS `{db}`.`{stg}`")
    else:
        scur.execute(f"ALTER TABLE `{db}`.`{stg}` RENAME `{target}`")
    return target


def _log_ss(scur, view_code, ok: bool, count: int, err: Optional[str], level, table, sql) -> None:
    scur.execute("SELECT COUNT(*) FROM TBL_SUCCESS_SQL_LOG WHERE VIEWCODE = %s", (view_code,))
    exists = scur.fetchone()[0] > 0
    if exists and ok:
        scur.execute("UPDATE TBL_SUCCESS_SQL_LOG SET FLAG_INSERT_DATA_TBLGEN = 1, row_count = %s, EXECUTE_AT = NOW(), "
                     "ERROR_MESSAGE = '', SQL_SINGLESTORE = %s, FLAG_CHANGE_COL = '0' WHERE VIEWCODE = %s", (count, sql or "", view_code))
    elif exists:
        scur.execute("UPDATE TBL_SUCCESS_SQL_LOG SET FLAG_INSERT_DATA_TBLGEN = -1, row_count = 0, EXECUTE_AT = NOW(), "
                     "ERROR_MESSAGE = %s, SQL_SINGLESTORE = %s, FLAG_CHANGE_COL = '0' WHERE VIEWCODE = %s", ((err or "")[:60000], sql or "", view_code))
    elif ok:
        scur.execute("INSERT INTO TBL_SUCCESS_SQL_LOG (LEVELTREE, VIEWCODE, NAME_TABLE, SQL_SINGLESTORE, STATUS, FLAG_INSERT_DATA_TBLGEN, "
                     "EXECUTE_AT, PRIORITY, row_count, FLAG_CHANGE_COL) VALUES (%s, %s, %s, %s, 1, 1, NOW(), 0, %s, '0')",
                     (int(level or 0), view_code, table or "", sql or "", count))


def _log_ora(ocur, view_code, ok: bool, count: int, seconds: int, err: Optional[str]) -> None:
    status = "SUCCESS" if ok else "FAIL"
    if ok:
        ocur.execute("DELETE FROM TBL_INSERT_COUNT_LOG WHERE VIEW_CODE = :1", [view_code])
        ocur.execute("INSERT INTO TBL_INSERT_COUNT_LOG (INSERT_TIME, VIEW_CODE, TABLE_COUNT, STATUS, LOG_INSERT_TBL, DURATION) "
                     "VALUES (SYSTIMESTAMP, :1, :2, 'SUCCESS', '', :3)", [view_code, count, seconds])
    else:
        ocur.execute("SELECT COUNT(*) FROM TBL_INSERT_COUNT_LOG WHERE VIEW_CODE = :1", [view_code])
        if ocur.fetchone()[0] > 0:
            ocur.execute("UPDATE TBL_INSERT_COUNT_LOG SET INSERT_TIME = SYSTIMESTAMP, STATUS = 'FAIL', LOG_INSERT_TBL = :1, "
                         "TABLE_COUNT = :2, DURATION = :3 WHERE VIEW_CODE = :4", [(err or "")[:3900], count, seconds, view_code])
        else:
            ocur.execute("INSERT INTO TBL_INSERT_COUNT_LOG (INSERT_TIME, VIEW_CODE, TABLE_COUNT, STATUS, LOG_INSERT_TBL, DURATION) "
                         "VALUES (SYSTIMESTAMP, :1, :2, 'FAIL', :3, :4)", [view_code, count, (err or "")[:3900], seconds])
    ocur.execute("INSERT INTO TBL_INSERT_COUNT_LOG_HIST (INSERT_TIME, VIEW_CODE, TABLE_COUNT, STATUS, LOG_INSERT_TBL, DURATION) "
                 "VALUES (SYSTIMESTAMP, :1, :2, :3, '', :4)", [view_code, count, status, seconds])


def load_view(ora_conn, sr_conn, sr_db: str, view_code: str, purpose_code: Optional[str], init_sql: str,
              query_timeout: int = 3600) -> LoadResult:
    ocur = ora_conn.cursor()
    scur = sr_conn.cursor()
    start = dt.datetime.now()
    t0 = time.time()
    _log_process(ocur, purpose_code, "Start process", start)
    ocur.execute("SELECT NAME_TABLE, SQL_SINGLESTORE, MYLEVEL FROM VW_TBL_CONVERTED_SS001 WHERE VIEW_CODE = :1", [view_code])
    row = ocur.fetchone()
    table, sql, level = (row[0], row[1], row[2]) if row else (None, None, None)
    if not table or not table.upper().startswith("TBENGEN_"):
        return LoadResult(view_code, "SKIPPED", table, error="Missing TABLE_NAME (no TBL_CONVERTED_SS001 row)")
    if not sql or not str(sql).strip():
        # Support >32KB CLOB SQL (VW_TBL_CONVERTED_SS001 caps VARCHAR2(32000) for SELECT DISTINCT compatibility)
        ocur.execute("""
            SELECT sr.SR_SQL
              FROM SR_ARTIFACT sr
              LEFT JOIN (SELECT VIEW_CODE, MAX(MYTIME) AS LAST_GEN
                           FROM PARGEN_AUTO_VIEW_REGISTRY001
                          WHERE VIEW_STATUS = 'Y'
                          GROUP BY VIEW_CODE) g
                ON sr.VIEW_CODE = g.VIEW_CODE
             WHERE sr.VIEW_CODE = :1
               AND sr.IS_ACTIVE = 'Y'
               AND sr.CUTOVER_FLAG = 'Y'
               AND sr.STATUS = 'VERIFIED'
               AND (g.LAST_GEN IS NULL OR sr.CREATED_AT >= g.LAST_GEN)
        """, [view_code])
        clob_row = ocur.fetchone()
        if clob_row and clob_row[0] is not None:
            sql = clob_row[0].read() if hasattr(clob_row[0], "read") else str(clob_row[0])
    if not sql or not str(sql).strip():
        return LoadResult(view_code, "SKIPPED", table, error="No VERIFIED StarRocks SQL for this view (see SR_ARTIFACT)")
    count = 0
    try:
        ocur.execute("UPDATE TBL_INSERT_COUNT_LOG SET STATUS = 'PROCESSING', LOG_INSERT_TBL = NULL, TABLE_COUNT = NULL, "
                     "DURATION = NULL WHERE VIEW_CODE = :1", [view_code])
        scur.execute("UPDATE TBL_SUCCESS_SQL_LOG SET FLAG_INSERT_DATA_TBLGEN = 2 WHERE VIEWCODE = %s", (view_code,))
        scur.execute(init_sql)
        scur.execute(f"SET query_timeout = {int(query_timeout)}")
        target = atomic_publish(scur, sr_db, table, sql)
        scur.execute(f"SELECT COUNT(*) FROM `{sr_db}`.`{target}`")
        count = int(scur.fetchone()[0])
        seconds = int(time.time() - t0)
        _log_process(ocur, purpose_code, "Process completely", start)
        _log_ss(scur, view_code, True, count, None, level, table, sql)
        ocur.execute("UPDATE TBL_CONVERTED_SS001 SET IS_TABLE = 'Y' WHERE VIEW_CODE = :1", [view_code])
        ocur.execute("UPDATE PARGEN_AUTO_VIEW_REGISTRY001 SET FLAG_CHANGE_COL = 0 WHERE VIEW_CODE = :1", [view_code])
        _log_ora(ocur, view_code, True, count, seconds, None)
        ora_conn.commit()
        return LoadResult(view_code, "SUCCESS", target, count, round(time.time() - t0, 2))
    except Exception as e:  # noqa: BLE001 - recorded like the Java executor, then the run goes on
        err = str(e).splitlines()[0][:2000]
        ora_conn.rollback()
        seconds = int(time.time() - t0)
        try:
            _log_process(ocur, purpose_code, "Error", start)
            _log_ora(ocur, view_code, False, count, seconds, err)
            ora_conn.commit()
        except Exception:  # noqa: BLE001
            ora_conn.rollback()
        try:
            _log_ss(scur, view_code, False, 0, err, level, table, sql)
        except Exception:  # noqa: BLE001
            pass
        return LoadResult(view_code, "FAIL", table, count, round(time.time() - t0, 2), err)
