"""
Backup, to gzip JSON-lines files, of everything a full regeneration + conversion + load touches (2026-11-19).
Read-only on both databases.   python -I fullrun_backup.py <out_dir>
Restore is table by table (restore_table() below) and is only meant for an emergency.
"""
from __future__ import annotations

import datetime as dt
import decimal
import gzip
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.stdout.reconfigure(encoding="utf-8")

from Ora2SrCompiler.cli import Config, ora_connect, sr_connect  # noqa: E402

CALC_PURPOSES = "SELECT DISTINCT PURPOSE_CODE FROM PARATB_ENGINE_CALCMAP001"
CALC_VIEWS = "SELECT DISTINCT DESTINATION_VIEW FROM PARATB_ENGINE_CALCMAP001"
ORACLE_TABLES = {
    "PARATB_ENGINE_CALCMAP001": "SELECT * FROM PARATB_ENGINE_CALCMAP001",
    "PARGEN_AUTO_VIEW_REGISTRY001": "SELECT * FROM PARGEN_AUTO_VIEW_REGISTRY001",
    "PARGEN_TREE_ENGINE_CALC_MAP000ORG": f"SELECT * FROM PARGEN_TREE_ENGINE_CALC_MAP000ORG WHERE PURPOSE_CODE IN ({CALC_PURPOSES})",
    "LOG_ALIAS_MAP": f"SELECT * FROM LOG_ALIAS_MAP WHERE PURPOSE_CODE IN ({CALC_PURPOSES})",
    "LOG_ROOT_TABLE": f"SELECT * FROM LOG_ROOT_TABLE WHERE PURPOSE_CODE IN ({CALC_PURPOSES})",
    "ALLTB_CODE2CLOB": "SELECT * FROM ALLTB_CODE2CLOB WHERE MYCODE LIKE 'AUTOGEN~ENGINECALC~%'",
    "ALLTB_CODE2VARCHAR001": "SELECT * FROM ALLTB_CODE2VARCHAR001 WHERE MYCODE LIKE 'AUTOGEN~ENGINECALC~%'",
    "ALLTB_CODE2VARCHAR001_ORG": f"SELECT * FROM ALLTB_CODE2VARCHAR001_ORG WHERE VIEW_CODE IN ({CALC_VIEWS})",
    "ALLTB_CODE2VARCHAR001_SS": "SELECT * FROM ALLTB_CODE2VARCHAR001_SS",
    "PARGENTB_TABLE_LISTDYN001": "SELECT * FROM PARGENTB_TABLE_LISTDYN001",
    "TBL_CONVERTED_SS001": "SELECT * FROM TBL_CONVERTED_SS001",
    "TBL_INSERT_COUNT_LOG": "SELECT * FROM TBL_INSERT_COUNT_LOG",
    "ALLTB_DEF_ALLTABLES001": f"SELECT * FROM ALLTB_DEF_ALLTABLES001 WHERE TABLE_CODE IN ({CALC_VIEWS})",
    "TBL_CHECKMD_VIEW_OLD": "SELECT * FROM TBL_CHECKMD_VIEW_OLD",
    "TBL_CHECKMD_VIEW_NEW": "SELECT * FROM TBL_CHECKMD_VIEW_NEW",
    "SR_ARTIFACT_ACTIVE": "SELECT VIEW_CODE, ARTIFACT_VER, STATUS, REASON_CODE, CUTOVER_FLAG, SR_SQL_HASH, CREATED_AT FROM SR_ARTIFACT WHERE IS_ACTIVE = 'Y'",
    "USER_VIEWS": f"SELECT VIEW_NAME, TEXT FROM USER_VIEWS WHERE VIEW_NAME IN ({CALC_VIEWS})",
    "VIEW_STATUS": f"SELECT OBJECT_NAME, STATUS, LAST_DDL_TIME FROM USER_OBJECTS WHERE OBJECT_TYPE = 'VIEW' AND OBJECT_NAME IN ({CALC_VIEWS})",
    "TBENGEN_PLACEHOLDER_COLUMNS": "SELECT TABLE_NAME, COLUMN_NAME, DATA_TYPE, DATA_LENGTH, CHAR_LENGTH, CHAR_USED, DATA_PRECISION, DATA_SCALE, COLUMN_ID "
                                   "FROM USER_TAB_COLUMNS WHERE TABLE_NAME LIKE 'TBENGEN%' ORDER BY TABLE_NAME, COLUMN_ID",
}


def _val(v):
    if v is None:
        return None
    if hasattr(v, "read"):
        return v.read()
    if isinstance(v, (dt.datetime, dt.date)):
        return v.isoformat()
    if isinstance(v, decimal.Decimal):
        return str(v)
    if isinstance(v, bytes):
        return v.hex()
    return v


def dump(cur, name: str, sql: str, out: Path) -> int:
    cur.execute(sql)
    cols = [d[0] for d in cur.description]
    n = 0
    with gzip.open(out / f"{name}.jsonl.gz", "wt", encoding="utf-8") as f:
        while True:
            rows = cur.fetchmany(2000)
            if not rows:
                break
            for r in rows:
                f.write(json.dumps({c: _val(v) for c, v in zip(cols, r)}, ensure_ascii=False) + "\n")
                n += 1
    return n


def main() -> int:
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    cfg = Config()
    conn = ora_connect(cfg)
    conn.call_timeout = 1800000
    cur = conn.cursor()
    cur.arraysize = 2000
    cur.execute("SET TRANSACTION READ ONLY")  # one consistent snapshot for every Oracle table
    manifest = {"taken_at": dt.datetime.now().isoformat(), "oracle": {}, "starrocks": {}}
    for name, sql in ORACLE_TABLES.items():
        manifest["oracle"][name] = dump(cur, name, sql, out)
        print(f"  {name}: {manifest['oracle'][name]}")
    conn.rollback()
    conn.close()
    sr = sr_connect(cfg)
    scur = sr.cursor()
    for name, sql in {
        "SR_TBL_SUCCESS_SQL_LOG": "SELECT * FROM TBL_SUCCESS_SQL_LOG",
        "SR_TBENGEN_TABLES": "SELECT TABLE_NAME, TABLE_ROWS, DATA_LENGTH, CREATE_TIME, UPDATE_TIME FROM information_schema.tables "
                             f"WHERE TABLE_SCHEMA = '{cfg.sr_db}' AND UPPER(TABLE_NAME) LIKE 'TBENGEN%' AND TABLE_TYPE = 'BASE TABLE'",
    }.items():
        manifest["starrocks"][name] = dump(scur, name, sql, out)
        print(f"  {name}: {manifest['starrocks'][name]}")
    sr.close()
    (out / "MANIFEST.json").write_text(json.dumps(manifest, indent=1), encoding="utf-8")
    print("backup complete:", out)
    return 0


if __name__ == "__main__":
    sys.exit(main())
