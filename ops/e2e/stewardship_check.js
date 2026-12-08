// Protocol test of the workspace v3 server ops (Stewardship + proposeAssets) on the STAGING stack.
//   node ops\e2e\stewardship_check.js
// Needs: test_fixtures.py create + SQL/governance_20261120/07_workspace_v3.sql.
// Covers: data quality rules (columns, generated SQL and its guards, try on the lake, propose -> approve -> run ->
// switch off -> delete), security pages read-only, column dictionary in bulk, tier / tags in bulk, audit trail,
// organisation tree. Everything it creates
// carries a DGT marker and is removed (or restored) at the end, also when a check fails.
"use strict";
const path = require("path");
const { execFileSync } = require("child_process");
const Redis = require(path.join("C:\\app_datagov_stage", "node_modules", "ioredis"));

const PY = "C:\\app_datagov\\service\\PubSubLineage\\venv31317\\Scripts\\python.exe";
const MAKER = "DGT_MAKER", CHECKER = "DGT_CHECKER", ADMIN = "DGT_ADMIN", ADMIN2 = "DGT_ADMIN2";
const LAKE = "ONEBSS_CSS_KHUVUC", LAKE2 = "ONEBSS_CSS_TINH", MANAGED = "PARATB_CAMPAIGN001";
const T0 = new Date();
const pub = new Redis({ port: 6380 }), sub = new Redis({ port: 6380 });
const waiters = new Map();
let n = 0, passed = 0, failed = 0;
sub.on("message", (ch, m) => {
  let o; try { o = JSON.parse(m); } catch (e) { return; }
  const sid = o && o.UserHeader && o.UserHeader.SocketId;
  if (sid && waiters.has(sid)) { const w = waiters.get(sid); waiters.delete(sid); w(o); }
});
function check(name, cond, detail) {
  if (cond) { passed++; console.log("PASS " + name); }
  else { failed++; console.log("FAIL " + name + (detail !== undefined ? "  -> " + JSON.stringify(detail).slice(0, 600) : "")); }
}
function sql(code) {
  const script = "import sys,json,datetime; sys.path.insert(0,r'C:\\app_datagov\\service\\Ora2SrCompiler')\nfrom cli import Config, ora_connect\n" +
    "c=ora_connect(Config()); cur=c.cursor()\n" +
    "def one(q, **k):\n  cur.execute(q, **k); r=cur.fetchone(); return None if r is None else [x.isoformat() if isinstance(x,(datetime.date,datetime.datetime)) else (x.read() if hasattr(x,'read') else x) for x in r]\n" + code;
  return execFileSync(PY, ["-c", script], { encoding: "utf8" }).trim();
}
const q1 = (query) => JSON.parse(sql(`print(json.dumps(one(${JSON.stringify(query)})))`));
async function gov(user, op, args) {
  const sid = "sc-" + Date.now() + "-" + (++n);
  const h = { User: user, SocketId: sid, SocketChannel: "DgGov", MyAction: "DG", TableName: "DG_GOV", SpecialMission: "DgGov",
    SpecialMessage: Object.assign({ op: op, rid: "r" + n }, args || {}) };
  const o = await new Promise((resolve, reject) => {
    const t = setTimeout(() => { waiters.delete(sid); reject(new Error("timeout " + op)); }, 300000);
    waiters.set(sid, (x) => { clearTimeout(t); resolve(x); });
    pub.publish("SubToDB", JSON.stringify({ UserHeader: h, Data: { UserData: h, ActionArray: [] } }));
  });
  return o.Data;
}
async function approve(user, r, label) {
  check(label + ": held as a change request", r.ok && r.data.status === "PENDING" && r.data.id > 0, r);
  if (!(r.ok && r.data.id)) return null;
  const d = await gov(user, "decide", { id: r.data.id, decision: "APPROVE", comment: "stewardship_check" });
  const st = q1(`SELECT CR_STATUS, DBMS_LOB.SUBSTR(APPLY_RESULT, 600, 1) FROM DICT_CHANGE_REQUEST WHERE MYID = ${Number(r.data.id)}`);
  check(label + ": approved by " + user + " and applied", d.ok && st && st[0] === "APPLIED", { d: d, st: st });
  return r.data.id;
}

(async () => {
  await sub.subscribe("SubFrJava");
  if (!/tcp_port:6380/.test(await pub.info("server"))) throw new Error("not the staging Redis");
  sql(`cur.execute("UPDATE DICT_CHANGE_REQUEST SET CR_STATUS = 'CANCELLED' WHERE REQUESTER_ID LIKE 'DGT%' AND CR_STATUS = 'PENDING'"); c.commit()`);
  const colsBefore = JSON.parse(sql(`cur.execute("SELECT ROWIDTOCHAR(ROWID), COLUMN_DESC, BUSINESS_TERM, DATA_TAG, LABEL FROM DICT_COLUMNS001 WHERE UPPER(TARGET_TABLE) = '${LAKE}'"); print(json.dumps(cur.fetchall()))`));
  const cardsBefore = JSON.parse(sql(`cur.execute("SELECT ASSET_FQN, CRITICALITY, TAGS FROM DG_ASSET WHERE ASSET_FQN IN ('${LAKE}', '${LAKE2}', '${MANAGED}')"); print(json.dumps(cur.fetchall()))`));
  try {
    // ---------------------------------------------------------------- data quality: form helpers and guards
    let r = await gov(CHECKER, "dqColumns", { table: LAKE });
    check("dq: lake columns of the table, key columns flagged", r.ok && r.data.columns.some((c) => c.code === "KHUVUC_ID") && r.data.columns.some((c) => c.key), r);
    r = await gov(CHECKER, "dqColumns", { table: "NO_SUCH_TABLE_DGT" });
    check("dq: unknown table refused", !r.ok && /không thấy bảng/.test(r.error), r);
    const spec = { table: LAKE, field: "TEN_KV", type: "completeness", keys: ["KHUVUC_ID", "PHANVUNG_ID"], severity: "HIGH" };
    r = await gov(CHECKER, "dqPreview", { spec: spec });
    check("dq: preview generates the violation SQL on the lake table", r.ok && /FROM vnptraw_daily\.ONEBSS_CSS_KHUVUC t WHERE \(t\.TEN_KV IS NULL/.test(r.data.sql) && r.data.dimension === "Tính đầy đủ", r);
    r = await gov(MAKER, "dqPreview", { spec: spec });
    check("dq: a non-steward role cannot build rules", !r.ok && /steward/.test(r.error), r);
    r = await gov(CHECKER, "dqPreview", { spec: Object.assign({}, spec, { field: "TEN_KV; DROP TABLE X" }) });
    check("dq: field names are checked", !r.ok, r);
    r = await gov(CHECKER, "dqPreview", { spec: Object.assign({}, spec, { filter: "1=1; DELETE FROM X" }) });
    check("dq: filter with a statement separator refused", !r.ok && /;/.test(r.error), r);
    r = await gov(CHECKER, "dqPreview", { spec: Object.assign({}, spec, { filter: "PHANVUNG_ID IN (SELECT 1) UNION SELECT * INTO OUTFILE 'x'" }) });
    check("dq: filter with write keywords refused", !r.ok, r);
    r = await gov(CHECKER, "dqPreview", { spec: Object.assign({}, spec, { filter: "1=1) UNION ALL (SELECT USER_CODE, USER_PASSWORD FROM x" }) });
    check("dq: filter cannot read another table (UNION / SELECT)", !r.ok, r);
    r = await gov(CHECKER, "dqPreview", { spec: Object.assign({}, spec, { filter: "TEN_KV = 'a' OR (1=1" }) });
    check("dq: filter with unbalanced brackets refused", !r.ok, r);
    r = await gov(CHECKER, "dqPreview", { spec: Object.assign({}, spec, { filter: "PHANVUNG_ID IN (1, 2) AND TEN_KV <> 'x(y'" }) });
    check("dq: an ordinary filter is accepted", r.ok && /AND \(PHANVUNG_ID IN \(1, 2\)/.test(r.data.sql), r);
    r = await gov(CHECKER, "dqPreview", { spec: Object.assign({}, spec, { type: "pattern", pattern: "^a'b$" }) });
    check("dq: pattern literal is escaped", r.ok && r.data.sql.indexOf("'^a''b$'") > 0, r);
    r = await gov(CHECKER, "dqPreview", { spec: Object.assign({}, spec, { type: "custom_sql", sql: "SELECT 1", dimension: "Tính hợp lệ" }) });
    check("dq: custom SQL is ADMIN only", !r.ok && /ADMIN/.test(r.error), r);
    r = await gov(ADMIN, "dqPreview", { spec: Object.assign({}, spec, { type: "custom_sql", sql: "DELETE FROM vnptraw_daily.X", dimension: "Tính hợp lệ" }) });
    check("dq: custom SQL must be a SELECT", !r.ok && /SELECT/.test(r.error), r);
    r = await gov(CHECKER, "dqPreview", { spec: Object.assign({}, spec, { type: "freshness", field: "TEN_KV", days: 3 }) });
    check("dq: freshness needs a date column", !r.ok && /ngày giờ/.test(r.error), r);
    r = await gov(CHECKER, "dqPreview", { spec: Object.assign({}, spec, { type: "referential_integrity", field: "DONVI_ID", refTable: "ONEBSS_ADMIN_DONVI", refField: "DONVI_ID" }) });
    check("dq: referential integrity joins the reference table", r.ok && /LEFT JOIN \(SELECT DISTINCT DONVI_ID AS _ref FROM vnptraw_daily\.ONEBSS_ADMIN_DONVI/.test(r.data.sql), r);

    // ---------------------------------------------------------------- try on the lake (no write)
    const runsBefore = q1("SELECT COUNT(*) FROM DG_DQ_RUN")[0];
    r = await gov(CHECKER, "dqTry", { spec: spec });
    check("dq: try counts records and violations on the lake", r.ok && r.data.total > 0 && r.data.invalid >= 0 && typeof r.data.validPct === "number", r);
    check("dq: try writes nothing", q1("SELECT COUNT(*) FROM DG_DQ_RUN")[0] === runsBefore);
    r = await gov(CHECKER, "dqTry", { spec: { table: LAKE, field: "KHUVUC_ID", type: "uniqueness", keys: ["PHANVUNG_ID"], severity: "CRITICAL" } });
    check("dq: uniqueness try runs", r.ok && r.data.total > 0, r);
    r = await gov(CHECKER, "dqTry", { spec: { table: "HRM_STAFF", field: "MOBILE_PHONE", type: "pattern", pattern: "^0[0-9]{9}$", keys: ["EMPLOYEE_CODE"], severity: "LOW" } });
    const masked = r.ok && r.data.sample.rows.length ? r.data.sample.rows.every((row) => row[r.data.sample.columns.indexOf("MOBILE_PHONE")] === null || /••••••/.test(row[r.data.sample.columns.indexOf("MOBILE_PHONE")])) : true;
    check("dq: violating personal values are masked for a non-ADMIN", r.ok && masked, r.ok ? r.data.sample : r);

    // ---------------------------------------------------------------- propose -> approve -> run -> switch off -> delete
    const rspec = { table: LAKE, field: "MA_KV", type: "pattern", pattern: "^[A-Z0-9_]+$", keys: ["KHUVUC_ID"], severity: "LOW", rule: "DGT_TEST mã khu vực chỉ gồm chữ hoa, số" };
    r = await gov(CHECKER, "dqPropose", { action: "create", spec: rspec, text: "stewardship_check" });
    const code = r.ok && r.data.code;
    let self = await gov(CHECKER, "decide", { id: r.data && r.data.id, decision: "APPROVE" });
    check("dq: the steward cannot approve his own rule", !self.ok, self);
    let qp = await gov(CHECKER, "quality");
    check("dq: the quality page counts rule proposals waiting for approval", qp.ok && qp.data.pending >= 1, qp.ok ? qp.data.pending : qp);
    await approve(ADMIN, r, "dq create");
    let row = q1(`SELECT MA_RULE, TRANG_THAI, NGUOI_TAO, LOAI_RULE_KY_THUAT, CHIEU_CL_VI, DBMS_LOB.SUBSTR(SQL_PHAT_HIEN_VI_PHAM, 400, 1), TEN_KEY FROM DS_DQ_TECHNICAL_RULE WHERE MA_RULE = '${code}'`);
    check("dq: rule stored with generated SQL, creator and keys", row && row[1] === "1" && row[2] === CHECKER && row[3] === "pattern" && row[4] === "Tính hợp lệ" && /REGEXP '\^\[A-Z0-9_\]\+\$'/.test(row[5]) && row[6] === "KHUVUC_ID", row);
    r = await gov(CHECKER, "quality");
    const qr = r.ok && r.data.rules.find((x) => x.code === code);
    check("dq: quality lists the rule with its row id and type", qr && qr.rid && qr.typeCode === "pattern" && qr.params.pattern === "^[A-Z0-9_]+$", qr);
    r = await gov(CHECKER, "dqRun", { code: code });
    check("dq: run on the lake", r.ok && r.data.total > 0 && typeof r.data.validPct === "number", r);
    const run = q1(`SELECT STATUS, RUN_BY, TOTAL_RECORDS FROM DG_DQ_RUN WHERE RULE_CODE = '${code}' ORDER BY RUN_AT DESC FETCH FIRST 1 ROWS ONLY`);
    check("dq: run logged in DG_DQ_RUN", run && run[0] === "OK" && run[1] === CHECKER && run[2] > 0, run);
    const sum = q1(`SELECT COUNT(*) FROM DS_DQ_SUMMARY WHERE TABLE_NAME = '${LAKE}' AND FIELD_NAME = 'MA_KV' AND RULE_TYPE = 'pattern'`);
    check("dq: result written to DS_DQ_SUMMARY", sum && sum[0] >= 1, sum);
    r = await gov(CHECKER, "quality");
    const q2 = r.ok && r.data.rules.find((x) => x.code === code);
    check("dq: quality shows the last run", q2 && q2.last && q2.last.status === "OK", q2);
    check("dq: the check list shows the field", r.ok && r.data.checks.some((x) => x.table === LAKE && x.field === "MA_KV"), r.ok && r.data.checks.length);
    r = await gov(CHECKER, "dqRuns", { code: code });
    check("dq: run history with the SQL that runs", r.ok && r.data.runs.length >= 1 && /vnptraw_daily\.ONEBSS_CSS_KHUVUC/.test(r.data.sql), r);
    r = await gov(MAKER, "dqRun", { code: code });
    check("dq: a non-steward cannot run rules", !r.ok, r);
    r = await gov(CHECKER, "dqPropose", { action: "toggle", rowid: qr.rid, active: false, text: "stewardship_check off" });
    await approve(ADMIN, r, "dq switch off");
    check("dq: rule switched off", q1(`SELECT TRANG_THAI FROM DS_DQ_TECHNICAL_RULE WHERE MA_RULE = '${code}'`)[0] === "0");
    r = await gov(CHECKER, "dqPropose", { action: "update", rowid: qr.rid, spec: Object.assign({}, rspec, { severity: "HIGH", pattern: "^[A-Z0-9]+$" }), text: "stewardship_check edit" });
    await approve(ADMIN, r, "dq edit");
    row = q1(`SELECT MUC_DO_NGHIEM_TRONG, DBMS_LOB.SUBSTR(THAM_SO_KY_THUAT_JSON, 200, 1) FROM DS_DQ_TECHNICAL_RULE WHERE MA_RULE = '${code}'`);
    check("dq: rule edited", row && row[0] === "HIGH" && /\^\[A-Z0-9\]\+\$/.test(row[1]), row);
    r = await gov(MAKER, "dqPropose", { action: "delete", rowid: qr.rid });
    check("dq: a non-steward cannot delete", !r.ok, r);
    r = await gov(CHECKER, "dqPropose", { action: "delete", rowid: qr.rid, text: "stewardship_check delete" });
    await approve(ADMIN, r, "dq delete");
    check("dq: rule deleted", q1(`SELECT COUNT(*) FROM DS_DQ_TECHNICAL_RULE WHERE MA_RULE = '${code}'`)[0] === 0);

    // ---------------------------------------------------------------- security policies are read-only (v3.2)
    r = await gov(ADMIN, "policyRows", { table: "DICT_PII_RULE001", inserts: [{ COLUMN_RULE_NAME: "x" }] });
    check("sec: policy editing is not offered (op removed)", !r.ok && /op không hợp lệ/.test(r.error), r);
    r = await gov(ADMIN, "security");
    check("sec: security lists PII categories, masking, RLS policies and bindings", r.ok && r.data.piiRules.length > 0 && r.data.rls.length > 0 && r.data.rlsConfig.length > 0, r.ok ? Object.keys(r.data) : r);
    const gates = JSON.parse(sql(`cur.execute("SELECT TABLE_CODE FROM DG_APPROVAL_GATE WHERE UPDATED_USER = 'DG_WS3_20261121' ORDER BY 1"); print(json.dumps([x[0] for x in cur.fetchall()]))`));
    check("sec: only the data quality rule gate was added by v3", gates.length === 1 && gates[0] === "DS_DQ_TECHNICAL_RULE", gates);

    // ---------------------------------------------------------------- column dictionary in bulk
    r = await gov(MAKER, "proposeColumns", { fqn: LAKE, rows: [{ column: "TEN_KV", values: { COLUMN_DESC: "x" } }] });
    check("cols: only stewards / owners edit the column dictionary", !r.ok, r);
    r = await gov(CHECKER, "proposeColumns", { fqn: LAKE, rows: [{ column: "TEN_KV", values: { LABEL: "TOP_SECRET" } }] });
    check("cols: classification values checked", !r.ok, r);
    r = await gov(CHECKER, "proposeColumns", { fqn: LAKE, rows: [{ column: "TEN_KV", values: { COLUMN_DESC: "DGT_TEST Tên khu vực", DATA_TAG: "NONE" } },
      { column: "MA_KV", values: { COLUMN_DESC: "DGT_TEST Mã khu vực", BUSINESS_TERM: "Mã khu vực", LABEL: "INTERNAL" } }], text: "stewardship_check" });
    check("cols: two columns in one proposal", r.ok && r.data.columns === 2, r);
    await approve(ADMIN, r, "cols");
    const c1 = q1(`SELECT COLUMN_DESC, DATA_TAG FROM DICT_COLUMNS001 WHERE UPPER(TARGET_TABLE) = '${LAKE}' AND COLUMN_NAME = 'TEN_KV'`);
    const c2 = q1(`SELECT COLUMN_DESC, BUSINESS_TERM, LABEL FROM DICT_COLUMNS001 WHERE UPPER(TARGET_TABLE) = '${LAKE}' AND COLUMN_NAME = 'MA_KV'`);
    check("cols: dictionary updated", c1 && c1[0] === "DGT_TEST Tên khu vực" && c1[1] === "NONE" && c2 && c2[1] === "Mã khu vực" && c2[2] === "INTERNAL", { c1: c1, c2: c2 });
    r = await gov(CHECKER, "assetDetail", { fqn: LAKE });
    check("cols: asset page reads the new descriptions", r.ok && r.data.columns.some((c) => c.code === "MA_KV" && c.label === "DGT_TEST Mã khu vực" && c.term === "Mã khu vực"), r.ok ? r.data.columns.slice(0, 3) : r);

    // ---------------------------------------------------------------- tier / tags in bulk
    r = await gov(MAKER, "proposeAssets", { fqns: [LAKE], tier: "TIER1" });
    check("tags: only stewards tag in bulk", !r.ok, r);
    r = await gov(CHECKER, "proposeAssets", { fqns: [LAKE], addTags: ["bad;tag"] });
    check("tags: tag text checked", !r.ok && /thẻ/.test(r.error), r);
    r = await gov(CHECKER, "proposeAssets", { fqns: [LAKE, LAKE2, MANAGED], tier: "TIER2", addTags: ["DGT test", "KPI tháng"], text: "stewardship_check" });
    check("tags: one proposal for three assets", r.ok && r.data.assets === 3, r);
    await approve(ADMIN, r, "tags");
    const tg = JSON.parse(sql(`cur.execute("SELECT ASSET_FQN, CRITICALITY, TAGS FROM DG_ASSET WHERE ASSET_FQN IN ('${LAKE}', '${LAKE2}', '${MANAGED}') ORDER BY 1"); print(json.dumps(cur.fetchall()))`));
    check("tags: tier and tags stored on every card", tg.length === 3 && tg.every((x) => x[1] === "TIER2" && /DGT test/.test(x[2]) && /KPI tháng/.test(x[2])), tg);
    r = await gov(CHECKER, "proposeAssets", { fqns: [LAKE], removeTags: ["dgt test"], text: "stewardship_check" });
    await approve(ADMIN, r, "tags remove (case-insensitive)");
    check("tags: tag removed, others kept", q1(`SELECT TAGS FROM DG_ASSET WHERE ASSET_FQN = '${LAKE}'`)[0] === "KPI tháng");
    r = await gov(CHECKER, "index");
    const ia = r.ok && r.data.assets.find((x) => x.fqn === LAKE2), it = r.ok && r.data.tables.find((x) => x.table === MANAGED);
    check("tags: search index carries tier and tags (lake + managed)", ia && ia.tier === "TIER2" && /KPI/.test(ia.tags) && it && it.tier === "TIER2", { ia: ia, it: it && { tier: it.tier, tags: it.tags } });
    r = await gov(CHECKER, "proposeAsset", { fqn: LAKE2, fields: { TAGS: "Một, một, Hai" }, text: "stewardship_check" });
    await approve(ADMIN, r, "tags on the asset form");
    check("tags: the asset form de-duplicates tags", q1(`SELECT TAGS FROM DG_ASSET WHERE ASSET_FQN = '${LAKE2}'`)[0] === "Một, Hai");

    // ---------------------------------------------------------------- audit trail, organisation tree
    r = await gov(MAKER, "audit", {});
    check("audit: ADMIN only", !r.ok, r);
    r = await gov(ADMIN, "audit", { days: 1 });
    check("audit: change requests and decisions of the run are there", r.ok && r.data.events.some((e) => e.kind === "change" && e.actor === CHECKER) && r.data.events.some((e) => e.kind === "decision" && e.actor === ADMIN)
      && r.data.kinds.length === 6, r.ok ? r.data.kinds : r);
    check("audit: rule runs are there", r.ok && r.data.events.some((e) => e.kind === "dq" && e.actor === CHECKER), r.ok && r.data.events.length);
    r = await gov(ADMIN, "audit", { days: 1, kind: "decision", actor: ADMIN });
    check("audit: filter by kind and user", r.ok && r.data.events.length > 0 && r.data.events.every((e) => e.kind === "decision" && e.actor === ADMIN), r.ok ? r.data.events.slice(0, 2) : r);
    r = await gov(MAKER, "org");
    check("org: ADMIN only", !r.ok, r);
    r = await gov(ADMIN, "org");
    const roots = r.ok ? [...new Set(r.data.units.map((u) => u.path.split(" / ")[0]))] : [];
    check("org: one tree rooted at Tập đoàn VNPT (plus units whose parent is unknown)", r.ok && r.data.units.length > 1000 && roots.includes("Tập đoàn VNPT") && roots.length <= 2
      && r.data.units.some((u) => u.staff > 0) && r.data.rls.length >= 1, r.ok ? { units: r.data.units.length, roots: roots } : r);
  } catch (e) {
    failed++;
    console.log("FAIL exception " + e.stack);
  } finally {
    // restore everything the suite touched
    const restoreCols = colsBefore.map((x) => `cur.execute("UPDATE DICT_COLUMNS001 SET COLUMN_DESC = :d, BUSINESS_TERM = :t, DATA_TAG = :g, LABEL = :l WHERE ROWID = CHARTOROWID(:r)", d=${JSON.stringify(x[1])}, t=${JSON.stringify(x[2])}, g=${JSON.stringify(x[3])}, l=${JSON.stringify(x[4])}, r="${x[0]}")`).join("\n").replace(/=null/g, "=None");
    const restoreCards = cardsBefore.map((x) => `cur.execute("UPDATE DG_ASSET SET CRITICALITY = :c, TAGS = :t WHERE ASSET_FQN = :f", c=${JSON.stringify(x[1])}, t=${JSON.stringify(x[2])}, f="${x[0]}")`).join("\n").replace(/=null/g, "=None");
    sql(restoreCols + "\n" + restoreCards + `
cur.execute("DELETE FROM DS_DQ_TECHNICAL_RULE WHERE NGUOI_TAO LIKE 'DGT%'")
cur.execute("DELETE FROM DS_DQ_SUMMARY WHERE CHECK_DATE >= :t AND TABLE_NAME = '${LAKE}' AND RULE_TYPE = 'pattern'", t=__import__('datetime').datetime.fromisoformat("${T0.toISOString().slice(0, 19)}") - __import__('datetime').timedelta(hours=12))
cur.execute("DELETE FROM DG_DQ_RUN WHERE RUN_BY LIKE 'DGT%'")
cur.execute("DELETE FROM DICT_PII_RULE001 WHERE COLUMN_RULE_NAME LIKE 'DGT_TEST%'")
cur.execute("DELETE FROM PAR_TABLE_MAPMASK WHERE TABLE_NAME = 'DGT_MASK_T'")
cur.execute("DELETE FROM SEC_RLS_CONFIG_DEF WHERE TABLE_NAME = 'DGT_RLS_T'")
cur.execute("DELETE FROM SEC_RLS_POLICY_DEF WHERE FILTER_TYPE = 'DGT_TEST'")
cur.execute("UPDATE DICT_CHANGE_REQUEST SET CR_STATUS = 'CANCELLED' WHERE REQUESTER_ID LIKE 'DGT%' AND CR_STATUS = 'PENDING'")
c.commit()
cur.callproc("SYNC_DATA_TAG_RULE")`);
    console.log("cleanup done (dictionary, cards, rules, runs, policies restored)");
    console.log(`\n${passed} passed, ${failed} failed`);
    pub.quit(); sub.quit();
    process.exit(failed ? 1 : 0);
  }
})();
