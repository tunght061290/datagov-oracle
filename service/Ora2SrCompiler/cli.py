"""
CLI for Ora2SrCompiler (PLAN_V2):
  - sync-contract       : populate SRC_TYPE_CONTRACT on Oracle
  - compile-view        : compile one view, run G1 (Oracle) + G2 (StarRocks, schema contract), save SR_ARTIFACT
  - compile-batch       : same for all active views (or the whole corpus); writes the golden corpus + summary
  - ensure-sr-schemas   : create missing upstream tables on StarRocks (refuses production unless --allow-production)
  - sync-sample-from-ss : copy sample rows SingleStore -> StarRocks (NEVER into the production DB)
  - run-dag-load-test   : read-only COUNT(*) over every VERIFIED view (default), or materialize into a sandbox DB
  - convert-view        : the whole convert step of the StarRocks path, replacing PR_CONVERT_ORA_SS_002 +
                          PR_ENGINE_GENTABLE_LAKEDYN001_PARAM (TBENGEN allocation, compile + G1/G2, SR_ARTIFACT,
                          TBL_CONVERTED_SS001 row, UI tree job). Dry-run unless --execute. See convert.py.

Credentials come from ora2sr.ini (git-ignored; see ora2sr.ini.example) or ORA2SR_<SECTION>_<KEY> env vars.
Exit code of compile-view / convert-view: 0 = VERIFIED (every view), 2 = not verified or blocked, 1 = error.
"""
from __future__ import annotations

import argparse
import collections
import configparser
import json
import os
import sys
import time
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import oracledb
import pymysql

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.stdout.reconfigure(encoding="utf-8")

from Ora2SrCompiler import __version__  # noqa: E402
from Ora2SrCompiler.catalog import load_catalog_cached, oracle_to_starrocks_type, sync_src_type_contract  # noqa: E402
from Ora2SrCompiler.compiler import CompiledArtifact, compile_view_sql  # noqa: E402
from Ora2SrCompiler.convert import (  # noqa: E402
    CalcmapGraph,
    ConvertResult,
    acquire_lock,
    apply_tbengen,
    build_converted_row,
    diff_converted,
    has_active_manual_artifact,
    is_valid_view_code,
    load_converted,
    load_listdyn,
    load_registry,
    norm,
    pending_views,
    plan_tbengen,
    release_lock,
    resolve_name_table,
    submit_ui_tree_job,
    write_converted_row,
)
from Ora2SrCompiler.verifier import (  # noqa: E402
    save_artifact_and_verification,
    verify_gate_g1_oracle,
    verify_gate_g2_starrocks,
    verify_gate_g3_parity,
)

HERE = Path(__file__).resolve().parent


# ==============================================================================
# Configuration (no secrets in code)
# ==============================================================================
class Config:
    def __init__(self, path: Optional[str] = None):
        self.path = Path(path or os.environ.get("ORA2SR_CONFIG") or (HERE / "ora2sr.ini"))
        self.cp = configparser.ConfigParser(interpolation=None)
        if self.path.exists():
            self.cp.read(self.path, encoding="utf-8")

    def get(self, section: str, key: str, default: Optional[str] = None, required: bool = False) -> Optional[str]:
        env = os.environ.get(f"ORA2SR_{section.upper()}_{key.upper()}")
        if env:
            return env
        if self.cp.has_option(section, key):
            return self.cp.get(section, key)
        if required and default is None:
            raise SystemExit(f"Missing config [{section}] {key} (file {self.path} or env ORA2SR_{section.upper()}_{key.upper()})")
        return default

    @property
    def sr_db(self) -> str:
        return self.get("starrocks", "db", "vnptraw_daily")

    @property
    def production_sr_db(self) -> str:
        return self.get("safety", "production_sr_db", "vnptraw_daily")


def ora_connect(cfg: Config):
    conn = oracledb.connect(cfg.get("oracle", "dsn", required=True))
    # Without a call timeout a G1 parse that waits on a library-cache lock (recompiling an INVALID view) hangs forever.
    conn.call_timeout = int(cfg.get("oracle", "call_timeout_ms", "60000"))
    return conn


def sr_connect(cfg: Config, db: Optional[str] = None):
    return pymysql.connect(
        host=cfg.get("starrocks", "host", required=True),
        port=int(cfg.get("starrocks", "port", "9030")),
        user=cfg.get("starrocks", "user", required=True),
        password=cfg.get("starrocks", "password", required=True),
        database=db or cfg.sr_db,
        autocommit=True,
        connect_timeout=10,
        read_timeout=int(cfg.get("starrocks", "read_timeout_sec", "300")),
    )


def sr_connect_ro(cfg: Config, db: Optional[str] = None):
    """SELECT-only StarRocks account ([starrocks_ro], role studio_readonly) for SQL Studio compile / preview / catalog
    reads; falls back to the main account when the section is not configured."""
    user = cfg.get("starrocks_ro", "user")
    if not user:
        return sr_connect(cfg, db)
    return pymysql.connect(
        host=cfg.get("starrocks", "host", required=True),
        port=int(cfg.get("starrocks", "port", "9030")),
        user=user,
        password=cfg.get("starrocks_ro", "password", required=True),
        database=db or cfg.sr_db,
        autocommit=True,
        connect_timeout=10,
        read_timeout=int(cfg.get("starrocks", "read_timeout_sec", "300")),
    )


def ss_connect(cfg: Config):
    return pymysql.connect(
        host=cfg.get("singlestore", "host", required=True),
        port=int(cfg.get("singlestore", "port", "3306")),
        user=cfg.get("singlestore", "user", required=True),
        password=cfg.get("singlestore", "password", required=True),
        database=cfg.get("singlestore", "db", "vnptraw_daily"),
        connect_timeout=10,
    )


def load_catalog(cfg: Config, ora_conn, sr_conn, no_cache: bool = False):
    cache_dir = Path(cfg.get("catalog", "cache_dir", str(HERE / ".cache")))
    cache_path = None if no_cache else str(cache_dir / f"catalog_{cfg.sr_db}.pkl")
    # SingleStore is only used to evaluate PARTB_STATIC_ALLCODES_PRO expressions (constant SELECTs) so that
    # dynamic variables can be checked against their Oracle-dialect equivalent.
    ss_conn = None
    try:
        ss_conn = ss_connect(cfg)
    except Exception as e:  # noqa: BLE001
        print(f"WARN: SingleStore unavailable ({str(e)[:120]}); expression variables cannot be verified and will fail closed")
    try:
        return load_catalog_cached(ora_conn, sr_conn, cfg.sr_db, cache_path,
                                   int(cfg.get("catalog", "max_age_sec", "3600")), ss_conn=ss_conn)
    finally:
        if ss_conn is not None:
            ss_conn.close()


def _lob(v) -> Optional[str]:
    if v is None:
        return None
    return v.read() if hasattr(v, "read") else str(v)


def _refuse_production(cfg: Config, db: str, what: str, allow: bool = False) -> None:
    if db.lower() == cfg.production_sr_db.lower() and not allow:
        raise SystemExit(
            f"REFUSED: '{what}' would write into the production StarRocks DB '{db}'. "
            f"Use a sandbox DB (e.g. --target-db {cfg.get('safety', 'sandbox_sr_db', 'vnptraw_daily_sandbox')})."
        )


# ==============================================================================
# Source SQL selection
# ==============================================================================
# ALLTB_CODE2VARCHAR001_ORG keeps @@VAR@@ placeholders; ALLTB_CODE2VARCHAR001 has the values frozen at view
# generation time. Dynamic views must be compiled from the template with the CURRENT variable values.
SOURCE_SQL = """
    SELECT a.VIEW_CODE,
           o.MYVALUE  AS ORG_SQL,
           b.MYVALUE  AS GEN_SQL,
           d.FINAL_SQL_CODE,
           (SELECT MAX(CASE WHEN x.MYVALUE LIKE '%@@%@@%' THEN 1 ELSE 0 END)
              FROM ALLTB_CODE2VARCHAR001_ORG x WHERE x.VIEW_CODE = a.VIEW_CODE) AS HAS_DYN_ORG
      FROM PARGEN_AUTO_VIEW_REGISTRY001 a
      LEFT JOIN ALLTB_CODE2VARCHAR001_ORG o ON o.VIEW_CODE = a.VIEW_CODE AND o.MYCODE = a.SQL_CODE
      LEFT JOIN ALLTB_CODE2VARCHAR001 b ON b.MYCODE = a.SQL_CODE
      LEFT JOIN TBL_CONVERTED_SS001 d ON d.VIEW_CODE = a.VIEW_CODE
"""


def pick_source(org: Optional[str], gen: Optional[str], final: Optional[str], has_dyn_org) -> Tuple[str, str, Optional[str]]:
    """Returns (sql, source_kind, blocking_problem)."""
    if org and "@@" in org:
        return org, "ORG_TEMPLATE", None
    if has_dyn_org and int(has_dyn_org) == 1:
        # The view is dynamic, but no template matches the registry SQL_CODE: compiling GEN would freeze stale values.
        return (gen or final or ""), "GEN", "DYNAMIC_TEMPLATE_MISSING"
    if gen:
        return gen, "GEN", None
    if final:
        return final, "FINAL_SQL_CODE", None
    return "", "NONE", None


def fetch_sources(cur, view_codes: Optional[List[str]] = None, scope: str = "active") -> Dict[str, Tuple[str, str, Optional[str]]]:
    sql = SOURCE_SQL
    binds: List[str] = []
    where = []
    if scope == "active":
        where.append(
            "EXISTS (SELECT 1 FROM PARATB_ENGINE_CALCMAP001 m WHERE m.PURPOSE_CODE = a.PURPOSE_CODE AND m.DESTINATION_VIEW = a.VIEW_CODE)"
        )
    if view_codes:
        where.append("a.VIEW_CODE IN (" + ",".join(f":{i + 1}" for i in range(len(view_codes))) + ")")
        binds = list(view_codes)
    if where:
        sql += " WHERE " + " AND ".join(where)
    sql += " ORDER BY a.VIEW_CODE, a.MYTIME NULLS FIRST"
    cur.execute(sql, binds)
    out: Dict[str, Tuple[str, str, Optional[str]]] = {}
    for vc, org, gen, final, has_dyn in cur:
        if not vc:
            continue
        src = pick_source(_lob(org), _lob(gen), _lob(final), has_dyn)
        if src[0] or vc not in out:
            out[vc] = src  # latest registry row wins
    return out


# ==============================================================================
# Compile + verify (shared by compile-view and compile-batch)
# ==============================================================================
def compile_and_verify(cat, ora_conn, sr_conn, view_code: str, source: Tuple[str, str, Optional[str]],
                       verify: bool, parity: bool = False) -> Tuple[CompiledArtifact, list]:
    sql, kind, problem = source
    art = compile_view_sql(view_code, sql, cat)
    art.source_kind = kind
    gates: list = []
    if problem and art.status == "COMPILED":
        art.status = "FAILED"
        art.reason_code = problem
        art.reason_detail = "Dynamic view has no ALLTB_CODE2VARCHAR001_ORG template for its SQL_CODE; regenerate the view"
    if art.status != "COMPILED" or not verify:
        return art, gates

    g1_res, g1_det = verify_gate_g1_oracle(ora_conn, art)
    gates.append(("G1", g1_res, g1_det))
    if g1_res != "PASS":
        art.status = "FAILED" if g1_res == "FAIL" else "COMPILED"
        art.reason_code = "G1_ORACLE_FAIL" if g1_res == "FAIL" else "G1_INCONCLUSIVE"
        art.reason_detail = g1_det.get("error", "")
        return art, gates

    g2_res, g2_det = verify_gate_g2_starrocks(sr_conn, art, check_contract=True)
    gates.append(("G2", g2_res, g2_det))
    if g2_res == "PASS":
        art.status = "VERIFIED"
        if parity:
            g3_res, g3_det = verify_gate_g3_parity(ora_conn, sr_conn, art)
            gates.append(("G3", g3_res, g3_det))
    elif g2_res == "INCONCLUSIVE":
        art.reason_code = f"MISSING_TABLE:{g2_det.get('missing_table', '')}"[:200]
        art.reason_detail = g2_det.get("error", "")
    else:
        art.status = "FAILED"
        art.reason_code = "G2_CONTRACT_MISMATCH" if g2_det.get("contract") else "G2_COMPILE_FAIL"
        art.reason_detail = g2_det.get("error", "")
    return art, gates


# ==============================================================================
# Commands
# ==============================================================================
def cmd_sync_contract(args, cfg: Config) -> None:
    ora_conn = ora_connect(cfg)
    sr_conn = sr_connect(cfg)
    cat = load_catalog(cfg, ora_conn, sr_conn, no_cache=True)
    cnt = sync_src_type_contract(ora_conn, cat)
    print(f"Synced {cnt} column type contracts into SRC_TYPE_CONTRACT (catalog_hash={cat.catalog_hash})")
    ora_conn.close()
    sr_conn.close()


def cmd_compile_view(args, cfg: Config) -> int:
    ora_conn = ora_connect(cfg)
    sr_conn = sr_connect(cfg)
    try:
        cat = load_catalog(cfg, ora_conn, sr_conn, no_cache=args.no_cache)
        sources = fetch_sources(ora_conn.cursor(), [args.view_code], scope="all")
        source = sources.get(args.view_code)
        if not source or not source[0]:
            print(json.dumps({"view_code": args.view_code, "status": "FAILED", "reason_code": "SOURCE_NOT_FOUND"}))
            return 2
        art, gates = compile_and_verify(cat, ora_conn, sr_conn, args.view_code, source, args.verify, args.parity)
        ver = save_artifact_and_verification(
            ora_conn,
            art,
            gates,
            cutover_flag=("Y" if args.cutover and art.status == "VERIFIED" else "N"),
            update_legacy_table=args.update_legacy,
        )
        print(
            json.dumps(
                {
                    "view_code": art.view_code,
                    "artifact_ver": ver,
                    "status": art.status,
                    "reason_code": art.reason_code,
                    "source_kind": art.source_kind,
                    "params": art.params,
                    "rules_applied": art.rules_applied,
                    "deps": art.deps,
                    "gates": [(g[0], g[1]) for g in gates],
                },
                ensure_ascii=False,
            )
        )
        return 0 if art.status == "VERIFIED" else 2
    finally:
        ora_conn.close()
        sr_conn.close()


def cmd_compile_batch(args, cfg: Config) -> None:
    t0 = time.time()
    ora_conn = ora_connect(cfg)
    sr_conn = sr_connect(cfg)
    print("Loading unified catalog from Oracle & StarRocks...")
    cat = load_catalog(cfg, ora_conn, sr_conn, no_cache=True)
    print(
        f"Catalog loaded in {time.time() - t0:.1f}s (hash={cat.catalog_hash}, ora_tables={len(cat.ora_tables)}, "
        f"sr_tables={len(cat.sr_tables)}, tbengen_map={len(cat.view_to_tbengen)}, vars={len(cat.dynamic_vars)})"
    )

    view_filter = None
    if args.views_file:
        view_filter = [ln.strip() for ln in Path(args.views_file).read_text(encoding="utf-8-sig").splitlines() if ln.strip()]
    if view_filter:
        views: Dict[str, Tuple[str, str, Optional[str]]] = {}
        for i in range(0, len(view_filter), 900):
            views.update(fetch_sources(ora_conn.cursor(), view_filter[i:i + 900], scope=args.scope))
    else:
        views = fetch_sources(ora_conn.cursor(), None, scope=args.scope)
    if args.limit and args.limit > 0:
        views = dict(list(views.items())[: args.limit])

    print(f"Compiling {len(views)} views (verify={args.verify})...")
    golden_dir = Path(args.golden_dir) if args.golden_dir else None
    if golden_dir:
        golden_dir.mkdir(parents=True, exist_ok=True)

    status_counts = collections.Counter()
    reason_counts = collections.Counter()
    source_counts = collections.Counter()
    gate_counts = collections.Counter()
    rule_counts = collections.Counter()
    results = {}

    for idx, (vc, source) in enumerate(views.items(), 1):
        if not ora_conn.is_healthy():
            try:
                ora_conn.close()
            except Exception:
                pass
            ora_conn = ora_connect(cfg)
        try:
            sr_conn.ping(reconnect=True)
        except Exception:
            sr_conn = sr_connect(cfg)
        art, gates = compile_and_verify(cat, ora_conn, sr_conn, vc, source, args.verify)
        for r in art.rules_applied:
            rule_counts[r] += 1
        for g in gates:
            gate_counts[f"{g[0]}:{g[1]}"] += 1
        status_counts[art.status] += 1
        source_counts[art.source_kind] += 1
        if art.reason_code:
            reason_counts[art.reason_code.split(":")[0]] += 1
        results[vc] = {"status": art.status, "reason": art.reason_code, "detail": (art.reason_detail or "")[:300],
                       "source": art.source_kind}

        if args.save_db:
            if not ora_conn.is_healthy():
                try:
                    ora_conn.close()
                except Exception:
                    pass
                ora_conn = ora_connect(cfg)
            try:
                save_artifact_and_verification(
                    ora_conn,
                    art,
                    gates,
                    cutover_flag=("Y" if args.cutover and art.status == "VERIFIED" else "N"),
                    update_legacy_table=args.update_legacy,
                )
            except (oracledb.InterfaceError, oracledb.OperationalError):
                try:
                    ora_conn.close()
                except Exception:
                    pass
                ora_conn = ora_connect(cfg)
                save_artifact_and_verification(
                    ora_conn,
                    art,
                    gates,
                    cutover_flag=("Y" if args.cutover and art.status == "VERIFIED" else "N"),
                    update_legacy_table=args.update_legacy,
                )
        if golden_dir and art.sr_sql:
            (golden_dir / f"{vc}.sr.sql").write_text(art.sr_sql + "\n", encoding="utf-8")
        if idx % 200 == 0 or idx == len(views):
            print(f"  Processed {idx}/{len(views)} views... statuses={dict(status_counts)}")

    summary = {
        "compiler_version": __version__,
        "catalog_hash": cat.catalog_hash,
        "total_views": len(views),
        "status_counts": dict(status_counts),
        "source_counts": dict(source_counts),
        "gate_counts": dict(gate_counts),
        "top_reasons": dict(reason_counts.most_common(40)),
        "rule_counts": dict(rule_counts.most_common()),
        "elapsed_sec": round(time.time() - t0, 2),
    }
    if golden_dir:
        (golden_dir / "_batch_summary.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")
        (golden_dir / "_batch_results.json").write_text(json.dumps(results, ensure_ascii=False, indent=1), encoding="utf-8")
    print("\n=== BATCH COMPILATION SUMMARY ===")
    print(json.dumps(summary, ensure_ascii=False, indent=2))
    ora_conn.close()
    sr_conn.close()


def cmd_ensure_sr_schemas(args, cfg: Config) -> None:
    """Create missing upstream tables (empty) so G2 can compile. On production this hides missing syncs, so it is refused
    unless --allow-production is given explicitly."""
    target_db = args.target_db or cfg.sr_db
    _refuse_production(cfg, target_db, "ensure-sr-schemas", allow=args.allow_production)
    ora_conn = ora_connect(cfg)
    sr_conn = sr_connect(cfg, target_db)
    cat = load_catalog(cfg, ora_conn, sr_conn, no_cache=True)
    cur = ora_conn.cursor()
    scur = sr_conn.cursor()

    cur.execute("SELECT VIEW_CODE, DEPS FROM SR_ARTIFACT WHERE IS_ACTIVE = 'Y' AND DEPS IS NOT NULL")
    needed_tables = set()
    for vc, deps_lob in cur:
        if vc in cat.view_to_tbengen:
            needed_tables.add((cat.view_to_tbengen[vc], vc))
        for dep in json.loads(_lob(deps_lob) or "[]"):
            u_dep = dep.upper()
            needed_tables.add((cat.view_to_tbengen.get(u_dep, u_dep), u_dep))

    created = skipped_existing = 0
    missing_meta = []
    for sr_tbl, ora_src in sorted(needed_tables):
        if sr_tbl in cat.sr_tables:
            skipped_existing += 1
            continue
        col_list = cat.ora_col_order.get(ora_src) or cat.ora_col_order.get(sr_tbl)
        col_map = cat.ora_columns.get(ora_src) or cat.ora_columns.get(sr_tbl)
        if not col_list or not col_map:
            missing_meta.append((sr_tbl, ora_src))
            continue
        col_defs = []
        for cname in col_list:
            ci = col_map[cname]
            sr_type, _ = oracle_to_starrocks_type(ci["data_type"], ci["precision"], ci["scale"], ci["char_length"], ci["data_length"])
            col_defs.append(f"  `{cname}` {sr_type} NULL")
        ddl = (
            f"CREATE TABLE IF NOT EXISTS `{target_db}`.`{sr_tbl}` (\n" + ",\n".join(col_defs)
            + f"\n)\nDUPLICATE KEY(`{col_list[0]}`)\nDISTRIBUTED BY RANDOM"
        )
        try:
            scur.execute(ddl)
            created += 1
        except Exception as e:  # noqa: BLE001
            print(f"WARN creating {sr_tbl} (from {ora_src}): {e}")
    print(f"ensure-sr-schemas into {target_db}: created={created}, already_existed={skipped_existing}, missing_ora_meta={len(missing_meta)}")
    for t in missing_meta[:50]:
        print(f"  no Oracle metadata for {t[0]} (source {t[1]})")
    ora_conn.close()
    sr_conn.close()


def cmd_sync_sample_from_ss(args, cfg: Config) -> None:
    """Copy sample rows into a NON-production StarRocks DB. Sample data in production tables silently corrupts
    every TBENGEN computed from them, so the production DB is refused unconditionally."""
    target_db = args.target_db
    _refuse_production(cfg, target_db, "sync-sample-from-ss", allow=False)
    ora_conn = ora_connect(cfg)
    sr_conn = sr_connect(cfg, target_db)
    ss_conn = ss_connect(cfg)
    ss_db = cfg.get("singlestore", "db", "vnptraw_daily")
    ocur, scur, sscur = ora_conn.cursor(), sr_conn.cursor(), ss_conn.cursor()

    ocur.execute("SELECT DEPS FROM SR_ARTIFACT WHERE IS_ACTIVE = 'Y' AND DEPS IS NOT NULL")
    ref_tables = set()
    for (deps_lob,) in ocur:
        for d in json.loads(_lob(deps_lob) or "[]"):
            ud = d.upper()
            if not ud.startswith("VW_") and not ud.startswith("TBENGEN_"):
                ref_tables.add(ud)

    sscur.execute("SELECT UPPER(TABLE_NAME), TABLE_NAME FROM information_schema.tables WHERE TABLE_SCHEMA = %s AND TABLE_TYPE = 'BASE TABLE'", (ss_db,))
    ss_map = dict(sscur.fetchall())
    scur.execute("SELECT UPPER(TABLE_NAME), TABLE_NAME FROM information_schema.tables WHERE TABLE_SCHEMA = %s AND TABLE_TYPE = 'BASE TABLE'", (target_db,))
    sr_map = dict(scur.fetchall())
    candidates = sorted(t for t in ref_tables if t in ss_map and t in sr_map)
    if args.max_tables and args.max_tables > 0:
        candidates = candidates[: args.max_tables]
    print(f"{len(ref_tables)} referenced base tables; {len(candidates)} present in both SingleStore and {target_db}.")

    synced_tables = total_rows = 0
    for utbl in candidates:
        sr_tbl, ss_tbl = sr_map[utbl], ss_map[utbl]
        try:
            scur.execute(f"SELECT COUNT(*) FROM `{target_db}`.`{sr_tbl}`")
            if scur.fetchone()[0] > 0 and not args.force:
                continue
            scur.execute("SELECT UPPER(COLUMN_NAME), COLUMN_NAME FROM information_schema.columns WHERE TABLE_SCHEMA = %s AND TABLE_NAME = %s ORDER BY ORDINAL_POSITION", (target_db, sr_tbl))
            sr_cols = dict(scur.fetchall())
            sscur.execute("SELECT UPPER(COLUMN_NAME), COLUMN_NAME FROM information_schema.columns WHERE TABLE_SCHEMA = %s AND TABLE_NAME = %s ORDER BY ORDINAL_POSITION", (ss_db, ss_tbl))
            ss_cols = dict(sscur.fetchall())
            common_u = [c for c in sr_cols if c in ss_cols]
            if not common_u:
                continue
            sel_cols = ", ".join(f"`{ss_cols[c]}`" for c in common_u)
            ins_cols = ", ".join(f"`{sr_cols[c]}`" for c in common_u)
            placeholders = ", ".join(["%s"] * len(common_u))
            sscur.execute(f"SELECT {sel_cols} FROM `{ss_db}`.`{ss_tbl}` LIMIT {int(args.sample_rows)}")
            rows = sscur.fetchall()
            if not rows:
                continue
            ins_sql = f"INSERT INTO `{target_db}`.`{sr_tbl}` ({ins_cols}) VALUES ({placeholders})"
            for b in range(0, len(rows), 500):
                scur.executemany(ins_sql, rows[b: b + 500])
            synced_tables += 1
            total_rows += len(rows)
        except Exception as e:  # noqa: BLE001
            print(f"  WARN syncing sample for {utbl}: {e}")
    print(f"sync-sample-from-ss into {target_db}: synced_tables={synced_tables}, total_rows={total_rows}")
    ss_conn.close()
    ora_conn.close()
    sr_conn.close()


def _topo_order(artifacts: Dict[str, dict]) -> List[str]:
    in_deg = {v: 0 for v in artifacts}
    adj = collections.defaultdict(list)
    for v, info in artifacts.items():
        for d in info["deps"]:
            if d in artifacts and d != v:
                in_deg[v] += 1
                adj[d].append(v)
    queue = collections.deque(sorted(v for v, deg in in_deg.items() if deg == 0))
    order = []
    while queue:
        u = queue.popleft()
        order.append(u)
        for nxt in sorted(adj[u]):
            in_deg[nxt] -= 1
            if in_deg[nxt] == 0:
                queue.append(nxt)
    cyclic = sorted(v for v in artifacts if v not in order)
    return order + cyclic


def cmd_run_dag_load_test(args, cfg: Config) -> None:
    """--mode count (default): read-only SELECT COUNT(*) over each VERIFIED view in DAG order against the live data.
    --mode materialize: CTAS into --sandbox-db only (TBENGEN references are redirected to the sandbox)."""
    t0 = time.time()
    if args.mode == "materialize":
        if not args.sandbox_db:
            raise SystemExit("--mode materialize requires --sandbox-db")
        _refuse_production(cfg, args.sandbox_db, "run-dag-load-test --mode materialize", allow=False)
    ora_conn = ora_connect(cfg)
    sr_conn = sr_connect(cfg)
    cat = load_catalog(cfg, ora_conn, sr_conn)
    ocur, scur = ora_conn.cursor(), sr_conn.cursor()
    prod_db = cfg.sr_db

    ocur.execute("SELECT VIEW_CODE, SR_SQL, DEPS, SESSION_SETTINGS FROM SR_ARTIFACT WHERE IS_ACTIVE = 'Y' AND STATUS = 'VERIFIED' ORDER BY VIEW_CODE")
    artifacts = {}
    for vc, sr_lob, deps_lob, sess_lob in ocur:
        sr_sql = _lob(sr_lob)
        tbgen = cat.view_to_tbengen.get(vc.upper())
        if tbgen and sr_sql:
            artifacts[vc.upper()] = {
                "sr_sql": sr_sql,
                "deps": [d.upper() for d in json.loads(_lob(deps_lob) or "[]")],
                "tbgen": tbgen,
                "session": json.loads(_lob(sess_lob) or "{}"),
            }
    order = _topo_order(artifacts)
    if args.limit and args.limit > 0:
        order = order[: args.limit]

    scur.execute(f"SET query_timeout = {int(args.query_timeout)}")
    print(f"DAG load test ({args.mode}) on {len(order)} VERIFIED views...")
    ok = fail = 0
    failures = []
    timings = []
    for idx, vc in enumerate(order, 1):
        info = artifacts[vc]
        for k, v in (info["session"] or {}).items():
            try:
                scur.execute(f"SET {k} = '{v}'" if not str(v).isdigit() and v not in ("true", "false") else f"SET {k} = {v}")
            except Exception:  # noqa: BLE001
                pass
        vt0 = time.time()
        try:
            if args.mode == "count":
                scur.execute(f"SELECT COUNT(*) FROM (\n{info['sr_sql']}\n) AS `_dag_src`")
                rcnt = scur.fetchone()[0]
            else:
                sql = info["sr_sql"].replace(f"`{prod_db}`.`", f"`{args.sandbox_db}`.`")
                tgt = f"`{args.sandbox_db}`.`{info['tbgen']}`"
                scur.execute(f"DROP TABLE IF EXISTS {tgt}")
                scur.execute(f"CREATE TABLE {tgt} AS SELECT * FROM (\n{sql}\n) AS `_dag_src`")
                scur.execute(f"SELECT COUNT(*) FROM {tgt}")
                rcnt = scur.fetchone()[0]
            ok += 1
            timings.append((round(time.time() - vt0, 2), vc, rcnt))
        except Exception as e:  # noqa: BLE001
            fail += 1
            failures.append((vc, str(e)[:250]))
        if idx % 50 == 0 or idx == len(order):
            print(f"  [{idx}/{len(order)}] ok={ok} fail={fail}")
    timings.sort(reverse=True)
    print(json.dumps({"mode": args.mode, "tested_views": len(order), "ok": ok, "failed": fail,
                      "elapsed_sec": round(time.time() - t0, 2), "slowest": timings[:15],
                      "sample_failures": failures[:15]}, ensure_ascii=False, indent=2, default=str))
    ora_conn.close()
    sr_conn.close()


# ==============================================================================
# convert-view: Python replacement of the PL/SQL convert chain (StarRocks path)
# ==============================================================================
def _blocked(res: ConvertResult, code: str, detail: str = "") -> ConvertResult:
    res.status, res.reason_code, res.reason_detail = "BLOCKED", code, detail or None
    return res


def _convert_one(args, ora_conn, sr_conn, cat, graph: CalcmapGraph, vc: str, critical=None) -> ConvertResult:
    """critical: optional context-manager factory around the two write phases (TBENGEN allocation, artifact + row);
    the bulk run uses it to serialise writers while compile and G1/G2 run in parallel."""
    import contextlib
    critical = critical or contextlib.nullcontext
    res = ConvertResult(view_code=vc)
    cur = ora_conn.cursor()
    if not is_valid_view_code(vc):
        return _blocked(res, "INVALID_VIEW_CODE")
    purposes = graph.purposes(vc)
    if not purposes:
        return _blocked(res, "NOT_IN_CALCMAP", "No PARATB_ENGINE_CALCMAP001 row has this DESTINATION_VIEW")
    if len(purposes) > 1:
        return _blocked(res, "DOUBLE_PURPOSE", ", ".join(purposes))
    res.purpose_code = purpose = purposes[0]
    reg = load_registry(cur, vc, purpose)
    if reg is None:
        return _blocked(res, "NOT_IN_REGISTRY", f"No PARGEN_AUTO_VIEW_REGISTRY001 row for ({purpose}, {vc})")
    if reg["view_status"] != "Y" and not (args.any_status and not args.execute):
        return _blocked(res, "VIEW_STATUS_NOT_Y", f"VIEW_STATUS={reg['view_status']}")
    if has_active_manual_artifact(cur, vc) and not args.force:
        return _blocked(res, "MANUAL_ARTIFACT_ACTIVE", "An active IS_MANUAL='Y' artifact exists; use --force to replace it")

    # 1. TBENGEN names (PR_ENGINE_MAPTABLEDYN001_PARAM)
    names = {vc}
    for r in graph.rows_by_purpose.get(purpose, []):
        names.update(x for x in (r.table_from, r.table_to, r.dest) if x)
    listdyn = load_listdyn(cur, names)
    allocs = plan_tbengen(graph, purpose, listdyn)
    if args.execute and allocs:
        with critical():
            try:
                apply_tbengen(cur, allocs)
                ora_conn.commit()
            except Exception:
                ora_conn.rollback()
                raise
        for a in allocs:
            if not a.name_table:
                continue
            listdyn.setdefault(a.engine_table_name, []).append((0, a.engine_table_name, a.name_table))
            if cat is not None and a.name_table != "DUAL" and (a.engine_table_name not in cat.ora_tables or a.engine_table_name.startswith("VW_")):
                cat.view_to_tbengen[a.engine_table_name] = a.name_table
                cat.tbengen_to_view[a.name_table] = a.engine_table_name
    res.tbengen_new = [{"name": a.engine_table_name, "type": a.engine_table_type, "name_table": a.name_table or "<new>"} for a in allocs]
    old_row = load_converted(cur, vc)
    name_table = resolve_name_table(vc, old_row["name_table"] if old_row else None, listdyn)
    if not name_table:
        if args.execute:
            return _blocked(res, "TBENGEN_MISSING", "No NAME_TABLE could be allocated in PARGENTB_TABLE_LISTDYN001")
        name_table = "<NEW TBENGEN>"
    res.name_table = name_table
    res.mylevel = graph.height(vc)
    if vc in graph.cycles:
        res.warnings.append("calcmap dependency cycle through this view; MYLEVEL is a lower bound")

    # 2. compile + G1 + G2
    art, gates = None, []
    if args.skip_compile:
        res.status = "PLANNED"
    else:
        source = fetch_sources(cur, [vc], scope="all").get(vc)
        if not source or not source[0]:
            return _blocked(res, "SOURCE_NOT_FOUND", "No ALLTB_CODE2VARCHAR001(_ORG) SQL for the registry SQL_CODE")
        art, gates = compile_and_verify(cat, ora_conn, sr_conn, vc, source, verify=True)
        res.status, res.reason_code = art.status, art.reason_code
        res.reason_detail = (art.reason_detail or "")[:500] or None

    # 3. TBL_CONVERTED_SS001 row
    verified = bool(art and art.status == "VERIFIED")
    row = build_converted_row(
        vc, name_table, res.mylevel,
        (art.ora_sql_bound or art.ora_sql) if art else None,
        art.sr_sql if art else None,
        verified, reg["mytime"], res.warnings,
    )
    res.row = row.summary()
    res.row_diff = diff_converted(old_row, row)
    if not args.execute:
        return res

    with critical():
        try:
            ver = save_artifact_and_verification(
                ora_conn, art, gates,
                cutover_flag=("Y" if args.cutover and verified else "N"),
                update_legacy_table=False,
                commit=False,
            )
            write_converted_row(cur, row)
            ora_conn.commit()
        except Exception:
            ora_conn.rollback()
            raise
    res.executed, res.artifact_ver = True, ver
    res.actions += [f"SR_ARTIFACT v{ver} {art.status} cutover={'Y' if args.cutover and verified else 'N'}",
                    "TBL_CONVERTED_SS001 row replaced"]
    if cat is not None:
        cat.view_to_tbengen[vc] = name_table
        cat.tbengen_to_view[name_table] = vc
    # 4. UI lineage tree (TBL_GETALL_TREE), same job as PR_ENGINE_GENTREEDYN001
    if not args.no_ui_tree:
        try:
            res.actions.append(submit_ui_tree_job(cur, vc))
        except Exception as e:  # noqa: BLE001 - display data only
            res.warnings.append(f"UI tree job not submitted: {str(e)[:200]}")
    return res


def cmd_convert_view(args, cfg: Config) -> int:
    """Dry-run by default: computes everything (including G1/G2) and prints what would be written."""
    if args.execute and args.skip_compile:
        raise SystemExit("--skip-compile is dry-run only (it would store a row without StarRocks SQL)")
    views = [norm(v) for v in (args.view_codes or [])]
    if args.views_file:
        views += [norm(ln) for ln in Path(args.views_file).read_text(encoding="utf-8-sig").splitlines() if ln.strip()]
    t0 = time.time()
    ora_conn = ora_connect(cfg)
    if args.pending:
        pend = pending_views(ora_conn.cursor(), executor_only=(args.pending == "executor"))
        print(f"pending ({args.pending}): {len(pend)} views with no artifact or an artifact older than the last generation")
        views += pend
        if args.limit and args.limit > 0:
            views = views[: args.limit]
    views = list(dict.fromkeys(v for v in views if v))
    if args.only_stale:
        stale = set(pending_views(ora_conn.cursor(), executor_only=False))
        views = [v for v in views if v in stale]
        print(f"only-stale: {len(views)} of the given views need a new artifact")
    if not views:
        ora_conn.close()
        if args.pending or args.only_stale:
            if args.result_file:
                Path(args.result_file).write_text("{}", encoding="utf-8")
            return 0
        raise SystemExit("convert-view: give view codes, --views-file or --pending")

    sr_conn = None if args.skip_compile else sr_connect(cfg)
    results: Dict[str, ConvertResult] = {}
    locked = False
    try:
        graph = CalcmapGraph.load(ora_conn.cursor())
        cat = None if args.skip_compile else load_catalog(cfg, ora_conn, sr_conn, no_cache=args.no_cache)
        wait_sec = int(cfg.get("convert", "lock_wait_sec", "240"))
        for idx, vc in enumerate(views, 1):
            if sr_conn is not None:
                try:
                    sr_conn.ping(reconnect=True)
                except Exception:  # noqa: BLE001
                    sr_conn = sr_connect(cfg)
            if args.execute:
                acquire_lock(ora_conn, wait_sec)  # first call takes the lease, later calls refresh it (same SID)
                locked = True
            try:
                res = _convert_one(args, ora_conn, sr_conn, cat, graph, vc)
            except Exception as e:  # noqa: BLE001 - one bad view must not stop a batch
                res = ConvertResult(view_code=vc, status="ERROR", reason_code="EXCEPTION", reason_detail=str(e)[:500])
                if args.execute and not ora_conn.is_healthy():
                    results[vc] = res
                    print(json.dumps(res.to_json(), ensure_ascii=False, default=str))
                    raise SystemExit("Oracle session lost; the CONVERT_SS lease expires on its own") from e
            results[vc] = res
            if len(views) == 1 or args.verbose:
                print(json.dumps(res.to_json(), ensure_ascii=False, default=str))
            elif idx % 100 == 0 or idx == len(views):
                print(f"  [{idx}/{len(views)}] {dict(collections.Counter(r.status for r in results.values()))}")
    finally:
        if locked:
            release_lock(ora_conn)
        ora_conn.close()
        if sr_conn is not None:
            sr_conn.close()

    if args.result_file:
        Path(args.result_file).write_text(
            json.dumps({vc: r.to_json() for vc, r in results.items()}, ensure_ascii=False, indent=1, default=str),
            encoding="utf-8",
        )
    if len(views) > 1:
        diffs = collections.Counter(k for r in results.values() for k in r.row_diff)
        summary = {
            "mode": "execute" if args.execute else "dry-run",
            "views": len(views),
            "status_counts": dict(collections.Counter(r.status for r in results.values())),
            "reason_counts": dict(collections.Counter((r.reason_code or "").split(":")[0] for r in results.values() if r.reason_code).most_common(30)),
            "row_diff_counts": dict(diffs),
            "tbengen_new": sum(len(r.tbengen_new) for r in results.values()),
            "elapsed_sec": round(time.time() - t0, 1),
        }
        print(json.dumps(summary, ensure_ascii=False, indent=2))
    ok_status = "PLANNED" if args.skip_compile else "VERIFIED"
    return 0 if all(r.status == ok_status for r in results.values()) else 2


# ==============================================================================
# gen-view / gen-diff: Python view generator (viewgen.py, viewcreate.py)
# ==============================================================================
def cmd_gen_view(args, cfg: Config) -> int:
    """Dry-run by default: generates the SQL, prints the plan and parses every view SELECT with Oracle."""
    purposes = list(args.purposes or [])
    if args.purposes_file:
        purposes += [ln.strip() for ln in Path(args.purposes_file).read_text(encoding="utf-8-sig").splitlines() if ln.strip()]
    purposes = list(dict.fromkeys(purposes))
    if not purposes:
        raise SystemExit("gen-view: give purpose codes or --purposes-file")
    _results, ok = gen_and_convert(cfg, purposes, args.mode, args.execute, not args.no_convert, args.verbose, args.result_file)
    return 0 if ok else 2


def gen_and_convert(cfg: Config, purposes: List[str], mode: str, execute: bool, convert: bool, verbose: bool,
                    result_file: Optional[str]):
    from dataclasses import asdict

    from Ora2SrCompiler.viewcreate import gen_purpose
    from Ora2SrCompiler.viewgen import GenData

    ora_conn = ora_connect(cfg)
    ora_conn.call_timeout = int(cfg.get("oracle", "ddl_call_timeout_ms", "600000"))
    results = {}
    created: List[str] = []
    locks: List[str] = []
    try:
        data = GenData(ora_conn.cursor())
        data.load_globals()
        if execute:
            for name in ("CALCMAP_GEN", "VIEW_CREATE"):  # the same lease rows the PL/SQL generator takes
                acquire_lock(ora_conn, int(cfg.get("convert", "lock_wait_sec", "240")), name=name)
                locks.append(name)
        for p in purposes:
            res = gen_purpose(ora_conn, p, mode=mode, execute=execute, data=data)
            results[p] = res
            created += [v.view_code for v in res.views if v.status == "CREATED"]
            out = asdict(res)
            if not verbose:
                out.pop("log", None)
            print(json.dumps(out, ensure_ascii=False, default=str))
    finally:
        for name in reversed(locks):
            release_lock(ora_conn, name)
        ora_conn.close()

    conv_ok = True
    if execute and created and convert:
        # StarRocks: every created view gets its SR_ARTIFACT + TBL_CONVERTED_SS001 row (replaces PR_CONVERT_ORA_SS_002)
        conv_args = argparse.Namespace(view_codes=created, views_file=None, pending=None, limit=0, only_stale=False,
                                       execute=True, cutover=True, no_ui_tree=False, skip_compile=False, any_status=False,
                                       force=False, result_file=result_file, verbose=verbose, no_cache=False)
        conv_ok = cmd_convert_view(conv_args, cfg) == 0

    def ok(r):
        if r.status not in ("PLANNED", "DONE"):
            return False
        return all(v.status == "CREATED" if execute else v.parse_ok for v in r.views)
    return results, all(ok(r) for r in results.values()) and conv_ok


def cmd_gen_worker(args, cfg: Config) -> int:
    """Processes ENGINE_GEN_REQUEST (plsql/10_ENGINE_GEN_QUEUE.sql): the UI queues a purpose, this generates it."""
    import socket

    worker = f"{socket.gethostname()}:{os.getpid()}"
    handled = 0
    while True:
        conn = ora_connect(cfg)
        try:
            cur = conn.cursor()
            cur.execute("SELECT MIN(REQ_ID) FROM ENGINE_GEN_REQUEST WHERE STATUS = 'NEW'")
            req = cur.fetchone()[0]
            purpose = None
            if req is not None:
                cur.execute("SELECT PURPOSE_CODE FROM ENGINE_GEN_REQUEST WHERE REQ_ID = :1", [req])
                purpose = cur.fetchone()[0]
                # claim every NEW request of the purpose at once (the UI may queue the same purpose several times)
                cur.execute("""UPDATE ENGINE_GEN_REQUEST SET STATUS = 'RUNNING', STARTED_AT = SYSTIMESTAMP, WORKER = :1
                                WHERE STATUS = 'NEW' AND PURPOSE_CODE = :2""", [worker, purpose])
                claimed = cur.rowcount
                conn.commit()
                if claimed == 0:
                    purpose = None  # another worker took it
        finally:
            conn.close()
        if purpose is None:
            if args.once or (args.max and handled >= args.max):
                return 0
            time.sleep(max(1, int(args.poll_sec)))
            continue
        handled += 1
        try:
            results, ok = gen_and_convert(cfg, [purpose], args.mode, True, True, False, None)
            r = results.get(purpose)
            summary = {"status": r.status if r else "ERROR", "error": r.error if r else None,
                       "views": [{"view": v.view_code, "status": v.status, "error": v.error} for v in (r.views if r else [])],
                       "converted_ok": ok}
            final = "DONE" if ok else "FAILED"
        except Exception as e:  # noqa: BLE001 - the request must not stay RUNNING
            summary, final = {"status": "ERROR", "error": str(e)[:2000]}, "FAILED"
        conn = ora_connect(cfg)
        try:
            cur = conn.cursor()
            cur.setinputsizes(None, oracledb.DB_TYPE_CLOB, None, None)
            cur.execute("""UPDATE ENGINE_GEN_REQUEST SET STATUS = :1, RESULT = :2, FINISHED_AT = SYSTIMESTAMP
                            WHERE STATUS = 'RUNNING' AND PURPOSE_CODE = :3 AND WORKER = :4""",
                        [final, json.dumps(summary, ensure_ascii=False, default=str), purpose, worker])
            conn.commit()
        finally:
            conn.close()
        print(json.dumps({"purpose": purpose, "result": final, **summary}, ensure_ascii=False, default=str))
        if args.max and handled >= args.max:
            return 0


def cmd_gen_diff(args, cfg: Config) -> int:
    from Ora2SrCompiler.viewgen_diff import run_diff

    ora_conn = ora_connect(cfg)
    ora_conn.call_timeout = 900000
    try:
        cur = ora_conn.cursor()
        cur.execute("SET TRANSACTION READ ONLY")
        cur.arraysize = 5000
        purposes = None
        if args.purposes_file:
            purposes = [ln.strip() for ln in Path(args.purposes_file).read_text(encoding="utf-8-sig").splitlines() if ln.strip()]
        summary = run_diff(cur, purposes=purposes, limit=args.limit, mode=args.mode, out_path=args.out)
        print(json.dumps(summary, ensure_ascii=False, indent=2))
        ora_conn.rollback()
        return 0
    finally:
        ora_conn.close()


def main() -> int:
    ap = argparse.ArgumentParser(description="Ora2SrCompiler CLI")
    ap.add_argument("--config", default=None, help="Path to ora2sr.ini (default: ORA2SR_CONFIG or service dir)")
    sub = ap.add_subparsers(dest="cmd", required=True)

    sub.add_parser("sync-contract")

    p_es = sub.add_parser("ensure-sr-schemas")
    p_es.add_argument("--target-db", default=None)
    p_es.add_argument("--allow-production", action="store_true")

    p_ss = sub.add_parser("sync-sample-from-ss")
    p_ss.add_argument("--target-db", required=True)
    p_ss.add_argument("--sample-rows", type=int, default=2000)
    p_ss.add_argument("--max-tables", type=int, default=0)
    p_ss.add_argument("--force", action="store_true")

    p_dag = sub.add_parser("run-dag-load-test")
    p_dag.add_argument("--mode", choices=["count", "materialize"], default="count")
    p_dag.add_argument("--sandbox-db", default=None)
    p_dag.add_argument("--limit", type=int, default=0)
    p_dag.add_argument("--query-timeout", type=int, default=600)

    p_view = sub.add_parser("compile-view")
    p_view.add_argument("view_code")
    p_view.add_argument("--verify", action="store_true")
    p_view.add_argument("--parity", action="store_true")
    p_view.add_argument("--cutover", action="store_true")
    p_view.add_argument("--update-legacy", action="store_true")
    p_view.add_argument("--no-cache", action="store_true")

    p_batch = sub.add_parser("compile-batch")
    p_batch.add_argument("--scope", choices=["active", "all"], default="active")
    p_batch.add_argument("--views-file", default=None, help="Compile only the view codes listed (one per line)")
    p_batch.add_argument("--limit", type=int, default=0)
    p_batch.add_argument("--verify", action="store_true")
    p_batch.add_argument("--save-db", action="store_true")
    p_batch.add_argument("--cutover", action="store_true")
    p_batch.add_argument("--update-legacy", action="store_true")
    p_batch.add_argument("--golden-dir", default=str(HERE / "golden"))

    p_conv = sub.add_parser("convert-view", help="StarRocks convert step (replaces PR_CONVERT_ORA_SS_002 + LAKEDYN)")
    p_conv.add_argument("view_codes", nargs="*")
    p_conv.add_argument("--views-file", default=None, help="One view code per line")
    p_conv.add_argument("--pending", choices=["executor", "active"], default=None,
                        help="Add views (VIEW_STATUS='Y') with no artifact or one older than their last generation; "
                             "executor = only views in TBL_DS_PURPOSE_CODE")
    p_conv.add_argument("--limit", type=int, default=0)
    p_conv.add_argument("--only-stale", action="store_true",
                        help="Keep only the given views whose artifact is missing or older than their last generation")
    p_conv.add_argument("--execute", action="store_true", help="Write LISTDYN / SR_ARTIFACT / TBL_CONVERTED_SS001 (default: dry-run)")
    p_conv.add_argument("--cutover", action="store_true", help="Mark a VERIFIED artifact as the one the executor runs")
    p_conv.add_argument("--no-ui-tree", action="store_true", help="Do not queue the JOBGENTREE_<view> UI tree job")
    p_conv.add_argument("--skip-compile", action="store_true", help="Dry-run only: metadata plan without compile/G1/G2")
    p_conv.add_argument("--any-status", action="store_true", help="Dry-run only: also plan views whose VIEW_STATUS <> 'Y'")
    p_conv.add_argument("--force", action="store_true", help="Replace an active manual (IS_MANUAL='Y') artifact")
    p_conv.add_argument("--result-file", default=None, help="Write {view: result} JSON here (used by Java for batches)")
    p_conv.add_argument("--verbose", action="store_true", help="Print one JSON line per view in batches")
    p_conv.add_argument("--no-cache", action="store_true")

    p_gen = sub.add_parser("gen-view", help="Python view generator (replaces PR_GENVIEWCODE_JOB001 chain)")
    p_gen.add_argument("purposes", nargs="*")
    p_gen.add_argument("--purposes-file", default=None)
    p_gen.add_argument("--mode", choices=["v3", "v2", "v1"], default="v3",
                       help="v3 (default) = deployed procedure + NULL-safe FIELD_SEQ alias fix (plsql/11); v2 = as deployed 08:07")
    p_gen.add_argument("--execute", action="store_true", help="Write the tables and create the Oracle views (default: dry-run)")
    p_gen.add_argument("--no-convert", action="store_true", help="Do not run convert-view on the created views")
    p_gen.add_argument("--result-file", default=None)
    p_gen.add_argument("--verbose", action="store_true")

    p_gw = sub.add_parser("gen-worker", help="Process ENGINE_GEN_REQUEST (UI generation requests) with the Python generator")
    p_gw.add_argument("--once", action="store_true", help="Exit when the queue is empty")
    p_gw.add_argument("--max", type=int, default=0, help="Exit after N purposes")
    p_gw.add_argument("--poll-sec", type=int, default=10)
    p_gw.add_argument("--mode", choices=["v3", "v2", "v1"], default="v3")

    p_gd = sub.add_parser("gen-diff", help="Read-only harness: Python generator vs the stored PL/SQL output")
    p_gd.add_argument("--purposes-file", default=None)
    p_gd.add_argument("--limit", type=int, default=0)
    p_gd.add_argument("--mode", choices=["v0", "v1", "v2", "v3"], default=None, help="Force a mode (default: by generation date)")
    p_gd.add_argument("--out", default=None, help="Write per-purpose results (JSON)")

    p_fv = sub.add_parser("freeze-vars", help="Freeze dynamic variable snapshot on StarRocks for a daily RUNNING_ID")
    p_fv.add_argument("--running-id", default=None)

    p_ts = sub.add_parser("transform-sql", help="Compile/substitute @@VAR@@ Oracle SQL -> StarRocks (replaces pr_transform_sql_statistic)")
    p_ts.add_argument("--view", default="_AD_HOC")
    p_ts.add_argument("--sql", default=None)
    p_ts.add_argument("--sql-file", default=None)
    p_ts.add_argument("--running-id", default=None)
    p_ts.add_argument("--target-db", default=None)

    p_pv = sub.add_parser("run-view-pv", help="Materialize view into StarRocks TBENGEN_* (replaces PR_INSERT_DATA_VIEW_PV)")
    p_pv.add_argument("view_code")
    p_pv.add_argument("--table", default=None)
    p_pv.add_argument("--sql", default=None)
    p_pv.add_argument("--level", type=int, default=1)
    p_pv.add_argument("--run-col", default=None, help="Incremental key columns (comma-separated, e.g. MO_KEY,DAY_KEY)")
    p_pv.add_argument("--exec-mode", choices=["AUTO", "SINGLE_SHOT", "PARTITION_LOOP"], default="AUTO")
    p_pv.add_argument("--running-id", default=None)
    p_pv.add_argument("--target-db", default=None)
    p_pv.add_argument("--pv-workers", type=int, default=4)

    p_dd = sub.add_parser("daily-dag-run", help="Run full topological daily DAG on StarRocks with frozen variable snapshot")
    p_dd.add_argument("--views", nargs="*", default=None)
    p_dd.add_argument("--purposes", nargs="*", default=None)
    p_dd.add_argument("--target-db", default=None)
    p_dd.add_argument("--workers", type=int, default=4)
    p_dd.add_argument("--running-id", default=None)

    p_srv = sub.add_parser("studio-server", help="Start HTTP JSON server for SQL Studio & Daily Runner (127.0.0.1:8095)")
    p_srv.add_argument("--port", type=int, default=8095)

    args = ap.parse_args()
    cfg = Config(args.config)
    if args.cmd == "sync-contract":
        cmd_sync_contract(args, cfg)
    elif args.cmd == "ensure-sr-schemas":
        cmd_ensure_sr_schemas(args, cfg)
    elif args.cmd == "sync-sample-from-ss":
        cmd_sync_sample_from_ss(args, cfg)
    elif args.cmd == "run-dag-load-test":
        cmd_run_dag_load_test(args, cfg)
    elif args.cmd == "compile-view":
        return cmd_compile_view(args, cfg)
    elif args.cmd == "compile-batch":
        cmd_compile_batch(args, cfg)
    elif args.cmd == "convert-view":
        return cmd_convert_view(args, cfg)
    elif args.cmd == "gen-view":
        return cmd_gen_view(args, cfg)
    elif args.cmd == "gen-diff":
        return cmd_gen_diff(args, cfg)
    elif args.cmd == "gen-worker":
        return cmd_gen_worker(args, cfg)
    elif args.cmd == "freeze-vars":
        from Ora2SrCompiler.daily_runner import freeze_variable_snapshot
        oc, sc = ora_connect(cfg), sr_connect(cfg)
        try:
            rid, snap = freeze_variable_snapshot(oc, sc, running_id=args.running_id)
            print(json.dumps({"ok": True, "running_id": rid, "count": len(snap)}, ensure_ascii=False))
        finally:
            oc.close()
            sc.close()
    elif args.cmd == "transform-sql":
        from Ora2SrCompiler.daily_runner import transform_sql
        raw_sql = args.sql or (Path(args.sql_file).read_text(encoding="utf-8-sig") if args.sql_file else sys.stdin.read())
        oc, sc = ora_connect(cfg), sr_connect(cfg)
        try:
            res = transform_sql(oc, sc, view_name=args.view, sql=raw_sql, cfg=cfg, running_id=args.running_id, target_db=args.target_db)
            print(json.dumps(res, ensure_ascii=False, indent=2))
            return 0 if res.get("ok") else 2
        finally:
            oc.close()
            sc.close()
    elif args.cmd == "run-view-pv":
        from Ora2SrCompiler.daily_runner import run_view_pv
        res = run_view_pv(
            cfg, view_code=args.view_code, table_name=args.table, sql=args.sql, level=args.level,
            run_col=args.run_col, running_id=args.running_id, target_db=args.target_db,
            exec_mode=args.exec_mode, pv_workers=args.pv_workers,
        )
        print(json.dumps(res.__dict__, ensure_ascii=False, indent=2))
        return 0 if res.status == "SUCCESS" else 2
    elif args.cmd == "daily-dag-run":
        from Ora2SrCompiler.daily_runner import run_daily_dag
        res = run_daily_dag(
            cfg, view_codes=args.views, purpose_codes=args.purposes,
            target_db=args.target_db, workers=args.workers, running_id=args.running_id,
        )
        print(json.dumps(res, ensure_ascii=False, indent=2))
        return 0 if res["counts"].get("FAIL", 0) == 0 else 2
    elif args.cmd == "studio-server":
        os.environ["ORA2SR_STUDIO_PORT"] = str(args.port)
        from Ora2SrCompiler.studio_server import main as srv_main
        srv_main()
    return 0


if __name__ == "__main__":
    sys.exit(main())
