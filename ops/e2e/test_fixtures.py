"""Test fixtures of the governance suites (ops/e2e/*_check.js, *_ui.js), kept OUT of the production schema scripts.

    venv31317\\Scripts\\python.exe ops\\e2e\\test_fixtures.py create   # before a test session
    venv31317\\Scripts\\python.exe ops\\e2e\\test_fixtures.py drop     # afterwards: nothing test-related stays behind
    (then: node ops\\staging\\seed-test-user.js  - staging-only passwords for the DGT_* accounts)

create: DGT_MAKER (VNPT_PARAM), DGT_CHECKER (VNPT_STEWARD), DGT_ADMIN (ADMIN), DGT_VIEWER (empty role DGT_ROLE) with an unusable
        password (bcrypt of a random secret that is thrown away), the scratch table DGT_GOV_TEST (rows A01, B02) and
        its approval gate.
drop:   the accounts, the scratch table and gate, every change request / emergency event / rights-log row of the test
        accounts, leftover scratch asset cards.
"""
import secrets
import sys
from pathlib import Path

import bcrypt

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "service" / "Ora2SrCompiler"))
from cli import Config, ora_connect  # noqa: E402

USERS = [("DGT_MAKER", "VNPT_PARAM"), ("DGT_CHECKER", "VNPT_STEWARD"), ("DGT_ADMIN", "ADMIN"), ("DGT_VIEWER", "DGT_ROLE"),
         ("DGT_ADMIN2", "ADMIN")]   # a second ADMIN: permission changes need an ADMIN other than the requester
TEST_ROLE = "DGT_ROLE"   # a role with no privileges: access requests are granted to it, never to a real role
MARK = "GOV_TEST_20261120"


def create(cur):
    cur.execute("SELECT COUNT(*) FROM SECTB_ROLE_DEF WHERE ROLE_CODE = :r", r=TEST_ROLE)
    if cur.fetchone()[0] == 0:
        cur.execute("INSERT INTO SECTB_ROLE_DEF (ROLE_CODE, ROLE_DESC, ROLE_TYPE, ROLE_STATUS, MYTIME, CREATED_USER)"
                    " VALUES (:r, 'Vai tro kiem thu tu dong (khong co quyen)', 1, 1, SYSTIMESTAMP, :m)", r=TEST_ROLE, m=MARK)
    cur.execute("DELETE FROM SECTB_ROLE_PRIVILEGES WHERE ROLE_CODE = :r", r=TEST_ROLE)
    for user, role in USERS:
        cur.execute("SELECT COUNT(*) FROM SECTB_USER_DEF WHERE USER_CODE = :u", u=user)
        if cur.fetchone()[0] == 0:
            pw = bcrypt.hashpw(secrets.token_urlsafe(32).encode(), bcrypt.gensalt()).decode()
            cur.execute("INSERT INTO SECTB_USER_DEF (USER_CODE, ROLE_CODE, USER_PASSWORD, USER_DESC, USER_STATUS, MYTIME, CREATED_USER)"
                        " VALUES (:u, :r, :p, 'Tai khoan kiem thu tu dong governance (khong dang nhap duoc)', 'Enable', SYSTIMESTAMP, :m)",
                        u=user, r=role, p=pw, m=MARK)
    cur.execute("SELECT COUNT(*) FROM USER_TABLES WHERE TABLE_NAME = 'DGT_GOV_TEST'")
    if cur.fetchone()[0] == 0:
        cur.execute("CREATE TABLE DGT_GOV_TEST (CODE VARCHAR2(50), NAME_VN VARCHAR2(200), AMOUNT NUMBER, CREATED_USER VARCHAR2(100),"
                    " CREATED_TIME TIMESTAMP DEFAULT SYSTIMESTAMP, UPDATED_USER VARCHAR2(100), UPDATED_TIME TIMESTAMP)")
    cur.execute("DELETE FROM DGT_GOV_TEST")
    cur.execute("INSERT INTO DGT_GOV_TEST (CODE, NAME_VN, AMOUNT, CREATED_USER) VALUES ('A01', 'Ten A01', 10, 'SEED')")
    cur.execute("INSERT INTO DGT_GOV_TEST (CODE, NAME_VN, AMOUNT, CREATED_USER) VALUES ('B02', 'Ban dau B', 21, 'SEED')")
    cur.execute("MERGE INTO DG_APPROVAL_GATE g USING (SELECT 'DGT_GOV_TEST' t FROM dual) s ON (g.TABLE_CODE = s.t)"
                " WHEN NOT MATCHED THEN INSERT (TABLE_CODE, ENABLED, CHECKER_ROLES, ALLOW_SELF, NOTE, UPDATED_USER)"
                " VALUES ('DGT_GOV_TEST', 'Y', 'ADMIN,VNPT_STEWARD', 'N', 'automated tests', :m)", m=MARK)
    print("created: 5 test accounts (DGT_VIEWER in the empty role DGT_ROLE, DGT_ADMIN2), DGT_GOV_TEST (2 rows) and its gate")


def drop(cur):
    users = [u for u, _ in USERS]
    binds = {"u%d" % i: u for i, u in enumerate(users)}
    in_list = ", ".join(":" + k for k in binds)
    cur.execute(f"DELETE FROM DICT_CHANGE_REQUEST WHERE REQUESTER_ID IN ({in_list})", binds)
    crs = cur.rowcount
    cur.execute(f"DELETE FROM DG_AUTHZ_LOG WHERE USER_CODE IN ({in_list})", binds)
    logs = cur.rowcount
    # notifications sent to / caused by the test accounts, and their "seen" marks (DG_NOTIFICATION may not exist yet)
    cur.execute("SELECT COUNT(*) FROM USER_TABLES WHERE TABLE_NAME = 'DG_NOTIFICATION'")
    if cur.fetchone()[0]:
        cur.execute(f"DELETE FROM DG_NOTIFICATION WHERE UPPER(ACTOR) IN ({in_list}) OR UPPER(RECIPIENT_USER) IN ({in_list})", binds)
        logs += cur.rowcount
        cur.execute(f"DELETE FROM DG_NOTIFY_SEEN WHERE USER_CODE IN ({in_list})", binds)
    # rows the workspace suite inserted through approved proposals (marker values, normally already deleted by the suite)
    cur.execute(f"DELETE FROM PARATB_CAMPAIGN001 WHERE CAMPAIGN LIKE 'DGT\\_WS\\_%' ESCAPE '\\' AND CREATED_USER IN ({in_list})", binds)
    cur.execute(f"DELETE FROM TBL_BUSINESS_GLOSSARY WHERE GLOSSARY_NAME LIKE 'DGT\\_WS\\_%' ESCAPE '\\' AND CREATED_USER IN ({in_list})", binds)
    cur.execute("DELETE FROM DG_ASSET WHERE ASSET_FQN IN ('DGT_ASSET_TEST', 'DGT_ASSET_UI')")
    cur.execute("DELETE FROM DG_APPROVAL_GATE WHERE TABLE_CODE = 'DGT_GOV_TEST'")
    cur.execute(f"DELETE FROM SECTB_USER_DEF WHERE USER_CODE IN ({in_list}) AND CREATED_USER = :m", dict(binds, m=MARK))
    accounts = cur.rowcount
    # privileges granted by approved access requests of the suites, and the test role itself
    cur.execute("DELETE FROM SECTB_ROLE_PRIVILEGES WHERE ROLE_CODE = :r", r=TEST_ROLE)
    cur.execute("DELETE FROM SECTB_ROLE_DEF WHERE ROLE_CODE = :r AND CREATED_USER = :m", r=TEST_ROLE, m=MARK)
    # accounts and system variables the suites created through approved proposals (DGT_WS marker)
    cur.execute(f"DELETE FROM SECTB_USER_DEF WHERE USER_CODE LIKE 'DGT\\_WS%' ESCAPE '\\' AND CREATED_USER IN ({in_list})", binds)
    cur.execute(f"DELETE FROM PARTB_STATIC_ALLCODES WHERE LOV_CODE LIKE '@@DGT\\_WS%' ESCAPE '\\' AND CREATED_USER IN ({in_list})", binds)
    cur.execute(f"DELETE FROM PARTB_STATIC_ALLCODES_PRO WHERE LOV_CODE LIKE '@@DGT\\_WS%' ESCAPE '\\' AND CREATED_USER IN ({in_list})", binds)
    cur.execute("SELECT COUNT(*) FROM USER_TABLES WHERE TABLE_NAME = 'DGT_GOV_TEST'")
    if cur.fetchone()[0]:
        cur.execute("DROP TABLE DGT_GOV_TEST PURGE")
    cur.execute(f"SELECT COUNT(*) FROM DG_ASSET WHERE UPDATED_USER IN ({in_list})", binds)
    touched = cur.fetchone()[0]
    print(f"dropped: {accounts} accounts, {crs} change requests/events, {logs} rights-log rows, scratch table + gate;"
          f" asset cards still last updated by a test account: {touched}")


if __name__ == "__main__":
    if len(sys.argv) != 2 or sys.argv[1] not in ("create", "drop"):
        sys.exit(__doc__)
    conn = ora_connect(Config())
    cur = conn.cursor()
    (create if sys.argv[1] == "create" else drop)(cur)
    conn.commit()
