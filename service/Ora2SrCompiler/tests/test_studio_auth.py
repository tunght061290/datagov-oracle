"""
test_studio_auth.py - offline checks of SQL Studio permissions (no Oracle / StarRocks access).

Starts studio_server's real handler on a random local port with a state that has no database behind it: every
request below is decided by the authentication / authorization layer before any database call.
Run: venv313\\Scripts\\python.exe -I service\\Ora2SrCompiler\\tests\\test_studio_auth.py
"""
from __future__ import annotations

import json
import sys
import tempfile
import threading
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
sys.stdout.reconfigure(encoding="utf-8")

from Ora2SrCompiler.studio_auth import RoleMap, caps_for_tier, validate_cron  # noqa: E402
from Ora2SrCompiler.studio_engine import statement_guard  # noqa: E402
from Ora2SrCompiler import studio_server  # noqa: E402

KEY = "k" * 64


class _Cfg:
    """Minimal Config stand-in (no ini, no env)."""

    def __init__(self, extra=None):
        self.extra = extra or {}

    def get(self, section, key, default=None, required=False):
        return self.extra.get((section, key), default)

    @property
    def sr_db(self):
        return "vnptraw_daily"


class _NoDbState(studio_server.StudioState):
    def __init__(self, audit_dir: str):
        cfg = _Cfg({("studio", "sandbox_dbs"): "sr_load_sandbox",
                    ("studio", "audit_log"): str(Path(audit_dir) / "audit.jsonl")})
        import os
        os.environ["ORA2SR_STUDIO_INTERNAL_KEY"] = KEY
        from Ora2SrCompiler.dg import core as dg_core
        dg_core.init(cfg)
        super().__init__(cfg)

    def get_catalog(self, force=False):
        raise AssertionError("database must not be reached in this test")

    def get_graph(self, force=False):
        raise AssertionError("database must not be reached in this test")


def _call(port, method, path, body=None, key=KEY, user="u1", role="VNPT_DA"):
    data = json.dumps(body).encode("utf-8") if body is not None else None
    req = urllib.request.Request(f"http://127.0.0.1:{port}{path}", data=data, method=method)
    req.add_header("Content-Type", "application/json")
    if key is not None:
        req.add_header("X-Studio-Internal-Key", key)
    if user is not None:
        req.add_header("X-Studio-User", user)
    if role is not None:
        req.add_header("X-Studio-Role", role)
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            return r.status, json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read().decode("utf-8") or "{}")


def run_all() -> None:
    passed = 0

    def ok(name):
        nonlocal passed
        passed += 1
        print(f"PASS [{name}]")

    # --- role map / capabilities ------------------------------------------------
    rm = RoleMap(_Cfg())
    assert rm.tier_of("ADMIN") == "ADMIN" and rm.tier_of("vnpt_admin") == "ADMIN"
    assert rm.tier_of("VNPT_EXTRACTOR") == "DE" and rm.tier_of("VNPT_DE") == "DE"
    assert rm.tier_of("VNPT_DA") == "DA" and rm.tier_of("VNPT_PARAM") == "DA"
    assert rm.tier_of("VNPT_READ") == "VIEWER" and rm.tier_of("SOMETHING_NEW") == "VIEWER"
    rm2 = RoleMap(_Cfg({("studio_roles", "de"): "VNPT_PARAM, VNPT_DE", ("studio_roles", "default_tier"): "NONE"}))
    assert rm2.tier_of("VNPT_PARAM") == "DE" and rm2.tier_of("SOMETHING_NEW") == "NONE"
    assert "job.run" in caps_for_tier("DE") and "job.run" not in caps_for_tier("DA")
    assert "job.run_all" in caps_for_tier("ADMIN") and "job.run_all" not in caps_for_tier("DE")
    assert "service.override" not in caps_for_tier("ADMIN") and "service.override" in caps_for_tier("SERVICE")
    assert "studio.preview" in caps_for_tier("DA") and "studio.preview" not in caps_for_tier("VIEWER")
    assert caps_for_tier("NONE") == frozenset()
    ok("ROLE_MAP")

    # --- cron validation -----------------------------------------------------------
    assert validate_cron("30 0 * * *") is None and validate_cron("0 */2 * * 1-5") is None
    assert validate_cron("0 7 * * 0,7") is None
    assert validate_cron("61 0 * * *") and validate_cron("* * *") and validate_cron("0 0 * * MON")
    assert validate_cron("*/0 * * * *")
    ok("CRON_VALIDATE")

    # --- statement guard -----------------------------------------------------------
    assert statement_guard("SELECT 1 FROM DUAL") is None
    assert statement_guard("WITH a AS (SELECT 1 X FROM DUAL) SELECT * FROM a") is None
    assert statement_guard("SELECT a FROM t WHERE d = @@COE_NGAY@@") is None
    assert statement_guard("SELECT 1 FROM DUAL; DROP TABLE X")
    assert statement_guard("DELETE FROM ONEBSS_CSS_TINH")
    assert statement_guard("INSERT INTO t SELECT 1 FROM dual")
    assert statement_guard("SELECT * FROM FILES('path'='file:///etc/passwd', 'format'='csv')")
    assert statement_guard("SELECT * FROM TABLE(FILES('path'='s3://b/x'))")
    assert statement_guard("   ")
    ok("STATEMENT_GUARD")

    # --- daily runner helpers ---------------------------------------------------------
    from Ora2SrCompiler.daily_runner import _bind_pv, valid_key_list
    tpl = "SELECT * FROM T WHERE PV = 999991 AND X = 9999910 AND Y = 1.999991 AND N = '__PV_NAME_SENTINEL__'"
    tpl = tpl.replace("'__PV_NAME_SENTINEL__'", "'__PV_NAME_SENTINEL__'")
    out = _bind_pv(tpl, "999991", 28, "O'NEIL\\")
    assert "PV = 28 " in out and "9999910" in out and "1.999991" in out, out
    assert "N = 'O''NEIL\\\\'" in out, out
    assert valid_key_list("DAY_KEY") and valid_key_list("MO_KEY, DAY_KEY")
    assert not valid_key_list("A` = 1 OR `B") and not valid_key_list("") and not valid_key_list("1ABC")
    ok("RUNNER_HELPERS")

    # --- cron matcher: Sunday as 7 ---------------------------------------------------
    import datetime as dt
    sunday = dt.datetime(2026, 11, 22, 7, 0)  # a Sunday
    assert studio_server._cron_matches_minute("0 7 * * 7", sunday)
    assert studio_server._cron_matches_minute("0 7 * * 0", sunday)
    assert not studio_server._cron_matches_minute("0 7 * * 1-5", sunday)
    ok("CRON_MATCH_SUNDAY")

    # --- HTTP layer --------------------------------------------------------------------
    with tempfile.TemporaryDirectory() as tmp:
        state = _NoDbState(tmp)
        srv = ThreadingHTTPServer(("127.0.0.1", 0), studio_server.make_handler(state))
        port = srv.server_address[1]
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        try:
            st, js = _call(port, "GET", "/api/studio/me", key=None)
            assert st == 401, (st, js)
            st, js = _call(port, "GET", "/api/studio/me", key="wrong" * 10)
            assert st == 401, (st, js)
            st, js = _call(port, "GET", "/api/studio/me", user=None)
            assert st == 401, (st, js)
            ok("HTTP_401_WITHOUT_KEY_OR_USER")

            st, js = _call(port, "GET", "/api/studio/me", role="VNPT_DA")
            assert st == 200 and js["tier"] == "DA" and "studio.preview" in js["capabilities"], js
            assert "job.run" not in js["capabilities"] and js["sandbox_dbs"] == ["sr_load_sandbox"]
            ok("HTTP_ME")

            st, js = _call(port, "GET", "/api/studio/nope", role="ADMIN")
            assert st == 404, (st, js)
            ok("HTTP_404")

            # Monitor is read-only: every tier may open it (passes authorization, then needs the database)
            for path in ("/api/studio/monitor/overview?hours=24", "/api/studio/monitor/runs?hours=6",
                         "/api/studio/monitor/model/VW_X"):
                st, js = _call(port, "GET", path, role="VNPT_READ")
                assert st not in (401, 403, 404), (path, st, js)
            st, js = _call(port, "GET", "/api/studio/monitor/model/VW_X'--", role="VNPT_READ")
            assert st == 400, (st, js)
            ok("HTTP_MONITOR_READ_ONLY")

            # DA: no jobs, no schedule, no calcmap write, no cache refresh
            for path, body in [
                ("/api/studio/jobs/run-view-pv", {"view_code": "VW_X"}),
                ("/api/studio/jobs/daily-dag", {"view_codes": ["VW_X"]}),
                ("/api/studio/jobs/schedule", {"view_code": "VW_X", "cron_expr": "0 1 * * *"}),
                ("/api/studio/jobs/freeze-vars", {}),
                ("/api/studio/jobs/transform-sql", {"sql": "SELECT 1 FROM DUAL"}),
                ("/api/studio/refresh-cache", {}),
            ]:
                st, js = _call(port, "POST", path, body, role="VNPT_DA")
                assert st == 403, (path, st, js)
            ok("HTTP_DA_DENIED_JOBS")

            # Legacy CalcMap endpoints retired in v5 (must return 404)
            for path, body in [
                ("/api/studio/calcmap/save", {"purpose_code": "P", "rows": [{}]}),
                ("/api/studio/calcmap/parse-excel", {"file_base64": ""}),
            ]:
                st, js = _call(port, "POST", path, body, role="ADMIN")
                assert st == 404, (path, st, js)
            ok("HTTP_LEGACY_CALCMAP_RETIRED")

            # VIEWER: no preview, no save
            for path, body in [
                ("/api/studio/preview", {"sql": "SELECT 1 FROM DUAL"}),
                ("/api/studio/save", {"view_code": "VW_X", "sql": "SELECT 1 FROM DUAL"}),
            ]:
                st, js = _call(port, "POST", path, body, role="VNPT_READ")
                assert st == 403, (path, st, js)
            ok("HTTP_VIEWER_READ_ONLY")

            # DE: jobs allowed, but not whole-warehouse DAG, caller SQL / table, prod overrides, foreign DBs
            st, js = _call(port, "POST", "/api/studio/jobs/daily-dag", {}, role="VNPT_EXTRACTOR")
            assert st == 403 and js.get("required") == "job.run_all", js
            st, js = _call(port, "POST", "/api/studio/jobs/run-view-pv",
                           {"view_code": "VW_X", "sql": "SELECT 1 FROM DUAL"}, role="VNPT_EXTRACTOR")
            assert st == 403 and js.get("required") == "service.override", js
            st, js = _call(port, "POST", "/api/studio/jobs/run-view-pv",
                           {"view_code": "VW_X", "table_name": "ONEBSS_CSS_TINH"}, role="ADMIN")
            assert st == 403, js
            st, js = _call(port, "POST", "/api/studio/jobs/run-view-pv",
                           {"view_code": "VW_X", "overrides": {"@@A@@": "1"}}, role="VNPT_EXTRACTOR")
            assert st == 403, js
            st, js = _call(port, "POST", "/api/studio/jobs/run-view-pv",
                           {"view_code": "VW_X", "target_db": "information_schema"}, role="VNPT_EXTRACTOR")
            assert st == 400, js
            st, js = _call(port, "POST", "/api/studio/jobs/run-view-pv",
                           {"view_code": "VW_X", "run_col": "A` = 1 OR `B"}, role="VNPT_EXTRACTOR")
            assert st == 400, js
            st, js = _call(port, "POST", "/api/studio/jobs/schedule",
                           {"view_code": "VW_X", "cron_expr": "99 * * * *", "schedule_enabled": True}, role="VNPT_EXTRACTOR")
            assert st == 400, js
            st, js = _call(port, "POST", "/api/studio/jobs/daily-dag",
                           {"view_codes": ["VW_X'; DROP"]}, role="VNPT_EXTRACTOR")
            assert st == 400, js
            ok("HTTP_DE_GUARDS")

            # Spoofing: a browser cannot become SERVICE without the internal key (Node strips the headers too)
            st, js = _call(port, "POST", "/api/studio/jobs/run-view-pv",
                           {"view_code": "VW_X", "sql": "SELECT 1 FROM DUAL"}, key=None, role="SERVICE")
            assert st == 401, js
            ok("HTTP_SERVICE_NEEDS_KEY")

            st, js = _call(port, "POST", "/api/studio/preview", {"sql": "x", "target_db": "other_db"}, role="VNPT_DA")
            assert st == 400, js
            ok("HTTP_TARGET_DB_WHITELIST")

            audit = (Path(tmp) / "audit.jsonl").read_text(encoding="utf-8").splitlines()
            assert any('"action": "denied"' in a for a in audit), audit[:3]
            ok("AUDIT_DENIED_LOGGED")
        finally:
            srv.shutdown()

    print(f"\nALL {passed} STUDIO AUTH CHECKS PASSED")


if __name__ == "__main__":
    run_all()
