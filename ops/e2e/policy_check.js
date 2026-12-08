// Protocol test of the governance policy on the STAGING stack (Redis 6380):
//   default approval for menu tables, per-table exemption, ADMIN emergency mode, table-rights audit (LOG / ENFORCE),
//   special missions deferred into the change request (DeleteFreqDataset -> approve runs it first).
//   node ops\e2e\policy_check.js
// Every switch it touches is put back in the finally block (DEFAULT_GATE / AUTHZ_MODE / gate rows / emergency).
"use strict";
const path = require("path");
const { execFileSync } = require("child_process");
const Redis = require(path.join("C:\\app_datagov_stage", "node_modules", "ioredis"));

const PY = "C:\\app_datagov\\service\\PubSubLineage\\venv31317\\Scripts\\python.exe";
const MAKER = "DGT_MAKER", CHECKER = "DGT_CHECKER", ADMIN = "DGT_ADMIN";
const T = "DGT_GOV_TEST";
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
  else { failed++; console.log("FAIL " + name + (detail !== undefined ? "  -> " + JSON.stringify(detail).slice(0, 400) : "")); }
}
function sql(code) {
  const script = "import sys,json,datetime; sys.path.insert(0,r'C:\\app_datagov\\service\\Ora2SrCompiler')\nfrom cli import Config, ora_connect\n" +
    "c=ora_connect(Config()); cur=c.cursor()\n" + code;
  return execFileSync(PY, ["-c", script], { encoding: "utf8" }).trim();
}
function send(message, timeoutMs) {
  const sid = message.UserHeader.SocketId;
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => { waiters.delete(sid); reject(new Error("timeout " + sid)); }, timeoutMs || 90000);
    waiters.set(sid, (o) => { clearTimeout(t); resolve(o); });
    pub.publish("SubToDB", JSON.stringify(message));
  });
}
function header(user, action, table, extra, sid) {
  const s = sid || "pc-" + Date.now() + "-" + (++n);
  return Object.assign({ User: user, SocketChannel: "Data", MyAction: action, TableName: table, SpecialMission: "No",
    SpecialMessage: {}, SpecialMenuItem: "PolicyTest", SocketId: s, RequestId: s, KeyLockView: "" }, extra || {});
}
const crud = (user, table, actionArray, sid) => { const h = header(user, "UPDATE", table, {}, sid); return send({ UserHeader: h, Data: { UserData: h, ActionArray: actionArray } }); };
async function gov(user, op, args) {
  const h = header(user, "DG", "DG_GOV", { SocketChannel: "DgGov", SpecialMission: "DgGov", SpecialMessage: Object.assign({ op: op, rid: "r" + n }, args || {}) });
  return (await send({ UserHeader: h, Data: { UserData: h, ActionArray: [] } })).Data;
}
const held = (o) => o && o.UserHeader && o.UserHeader.SpecialMessage && o.UserHeader.SpecialMessage.DgGov;
const nameOf = (code) => sql(`cur.execute("SELECT NAME_VN FROM ${T} WHERE CODE = :c", c="${code}"); r=cur.fetchone(); print(r[0] if r else '')`);
const rowidOf = (code) => sql(`cur.execute("SELECT ROWIDTOCHAR(ROWID) FROM ${T} WHERE CODE = :c", c="${code}"); print(cur.fetchone()[0])`);
const idx = (col) => +sql(`cur.execute("SELECT COLUMN_ID FROM USER_TAB_COLUMNS WHERE TABLE_NAME = :t AND COLUMN_NAME = :c", t="${T}", c="${col}"); print(cur.fetchone()[0])`);
const gateRow = (t) => sql(`cur.execute("SELECT ENABLED FROM DG_APPROVAL_GATE WHERE TABLE_CODE = :t", t="${t}"); r=cur.fetchone(); print(r[0] if r else '-')`);

(async () => {
  await sub.subscribe("SubFrJava", "SubFrSpecial", "SubFrUpload");
  if (!/tcp_port:6380/.test(await pub.info("server"))) throw new Error("not the staging Redis");
  const before = JSON.parse(sql(`cur.execute("SELECT SETTING_KEY, SETTING_VALUE FROM DG_SETTING"); print(json.dumps(dict(cur.fetchall())))`));
  const freqGate = gateRow("FREQ_RUN_FINAL_VIEW");
  // a menu table without its own gate row, readable by everyone: used only for holds that are cancelled (nothing written)
  const menuT = sql(`cur.execute("SELECT MIN(UPPER(m.MENU_TABLE_NAME)) FROM PARTB_MENU_DEF m WHERE m.MENU_ACTION_TYPE = 'TABLE' AND UPPER(m.MENU_TABLE_NAME) NOT IN (SELECT TABLE_CODE FROM DG_APPROVAL_GATE) AND UPPER(m.MENU_TABLE_NAME) LIKE 'PARATB%' AND EXISTS (SELECT 1 FROM USER_TABLES u WHERE u.TABLE_NAME = UPPER(m.MENU_TABLE_NAME))"); print(cur.fetchone()[0])`);
  const fakeRowid = rowidOf("A01");            // a well-formed ROWID of another table: matches no row in menuT / FREQ
  // make sure the scratch rows exist (governance_check.js creates them)
  check("scratch table ready", !!nameOf("A01"), nameOf("A01"));
  try {
    // ------------------------------------------------------------ policy API and permissions
    let r = await gov(MAKER, "policy");
    check("policy readable, not editable by a maker", r.ok && r.data.canEdit === false && r.data.outsideRights.length === 0, r);
    r = await gov(MAKER, "setPolicy", { defaultGate: true });
    check("maker cannot change the policy", !r.ok && /chỉ ADMIN/.test(r.error), r);
    r = await gov(ADMIN, "setPolicy", { authzMode: "WHATEVER" });
    check("invalid rights mode refused", !r.ok, r);

    // ------------------------------------------------------------ default approval for menu tables
    r = await gov(ADMIN, "setPolicy", { defaultGate: false });
    r = await gov(MAKER, "gate", { table: menuT });
    check("policy off: menu table " + menuT + " saves directly", r.ok && r.data.enabled === false && r.data.source === "none", r.data);
    r = await gov(ADMIN, "setPolicy", { defaultGate: true });
    check("ADMIN turns default approval on", r.ok && r.data.defaultGate === true && r.data.menuTables > 100, r.data);
    r = await gov(MAKER, "gate", { table: menuT });
    check("policy on: menu table needs approval (source default)", r.ok && r.data.enabled === true && r.data.source === "default"
      && /VNPT_STEWARD/.test(r.data.checkerRoles), r.data);
    let o = await crud(MAKER, menuT, [{ INSERT: {}, DELETE: {}, UPDATE: { "1": { Key: fakeRowid, Data: { "2": "khong ap dung" } } } }]);
    const hId = held(o) && held(o).Id;
    check("save on a default-gated menu table is held", held(o) && held(o).Status === "PENDING" && hId > 0, held(o));
    r = await gov(CHECKER, "list", { scope: "inbox" });
    check("VNPT_STEWARD checker sees it (default checkers)", r.ok && r.data.some((i) => i.id === hId), r.data && r.data.map((i) => i.id));
    await gov(MAKER, "cancel", { id: hId });
    r = await gov(ADMIN, "setGate", { table: menuT, enabled: false, checkerRoles: "ADMIN" });
    check("ADMIN exempts one table", r.ok && r.data.enabled === false && r.data.source === "explicit", r.data);
    r = await gov(MAKER, "gate", { table: menuT });
    check("exempt table saves directly although the policy is on", r.ok && r.data.enabled === false, r.data);
    r = await gov(MAKER, "gate", { table: "DG_SETTING" });
    check("tables without a menu are not touched by the policy", r.ok && r.data.enabled === false && r.data.source === "none", r.data);

    // ------------------------------------------------------------ ADMIN emergency mode
    r = await gov(MAKER, "emergency", { enabled: true, minutes: 15, text: "khong phai admin thu bat" });
    check("emergency refused to a non-ADMIN", !r.ok && /chỉ ADMIN/.test(r.error), r);
    r = await gov(ADMIN, "emergency", { enabled: true, minutes: 15, text: "ngắn" });
    check("emergency needs a real reason", !r.ok && /lý do/.test(r.error), r);
    r = await gov(ADMIN, "emergency", { enabled: true, minutes: 999, text: "Sửa gấp tham số làm hỏng báo cáo (kiểm thử)" });
    check("emergency on, capped at EMERGENCY_MAX_MINUTES", r.ok && r.data.active === true && r.data.max === 60, r);
    r = await gov(ADMIN, "summary");
    check("summary shows the remaining emergency time", r.ok && r.data.emergencyLeftMin > 0 && r.data.emergencyLeftMin <= 60, r.data);
    const nameNew = "Khan cap " + Date.now();
    o = await crud(ADMIN, T, [{ INSERT: {}, DELETE: {}, UPDATE: { "1": { Key: rowidOf("A01"), Data: { [String(idx("NAME_VN"))]: nameNew } } } }]);
    check("emergency save is applied at once", !held(o) && nameOf("A01") === nameNew, [held(o), nameOf("A01")]);
    const em = JSON.parse(sql(`cur.execute("SELECT MYID, CR_STATUS, CR_DETAIL, DBMS_LOB.SUBSTR(DIFF_JSON, 2000, 1) FROM DICT_CHANGE_REQUEST WHERE TARGET_TABLE = :t AND REQUESTER_ID = :u ORDER BY MYID DESC FETCH FIRST 1 ROWS ONLY", t="${T}", u="${ADMIN}"); print(json.dumps(cur.fetchone()))`));
    check("emergency save logged with status, reason and diff", em && em[1] === "EMERGENCY" && /KHẨN CẤP/.test(em[2]) && em[3].includes(nameNew), em);
    r = await gov(ADMIN, "list", { scope: "history" });
    check("emergency entry visible in history", r.ok && r.data.some((i) => i.id === em[0] && i.status === "EMERGENCY"), r.data && r.data.slice(0, 3));
    r = await gov(ADMIN, "emergency", { enabled: false });
    check("emergency off", r.ok && r.data.active === false, r);
    o = await crud(ADMIN, T, [{ INSERT: {}, DELETE: {}, UPDATE: { "1": { Key: rowidOf("A01"), Data: { [String(idx("NAME_VN"))]: "sau khan cap" } } } }]);
    check("after emergency the ADMIN's save is held again", held(o) && held(o).Status === "PENDING" && nameOf("A01") === nameNew, held(o));
    if (held(o)) await gov(ADMIN, "cancel", { id: held(o).Id });
    const ev = sql(`cur.execute("SELECT COUNT(*) FROM DICT_CHANGE_REQUEST WHERE TARGET_OBJECT_TYPE = 'GOV_EVENT' AND REQUESTER_ID = :u AND REQUESTED_AT > SYSTIMESTAMP - INTERVAL '10' MINUTE", u="${ADMIN}"); print(cur.fetchone()[0])`);
    check("emergency on/off events logged", +ev >= 2, ev);

    // ------------------------------------------------------------ table-level rights
    const outside = "SECTB_USER_DEF";
    let h = header(MAKER, "SELECT", outside);
    o = await send({ UserHeader: h, Data: { UserData: h, ActionArray: [{ Select: "SELECT USER_CODE FROM SECTB_USER_DEF A", Where: " WHERE 1=0 ", GroupBy: " ", Having: " ", OrderBy: " ", Paging: " " }] } });
    check("LOG mode: read outside the role's menus still answers", !!o && !held(o), held(o));
    r = await gov(ADMIN, "policy");
    check("LOG mode: the access is in the outside-rights log", r.ok && r.data.outsideRights.some((a) => a.user === MAKER && a.table === outside && a.action === "SELECT"), r.data && r.data.outsideRights.slice(0, 5));
    r = await gov(ADMIN, "setPolicy", { authzMode: "ENFORCE" });
    check("ADMIN switches to ENFORCE", r.ok && r.data.authzMode === "ENFORCE", r.data);
    o = await crud(MAKER, T, [{ INSERT: {}, DELETE: {}, UPDATE: { "1": { Key: rowidOf("A01"), Data: { [String(idx("NAME_VN"))]: "khong duoc" } } } }]);
    check("ENFORCE: write outside the role's menus refused", held(o) && held(o).Status === "DENIED" && nameOf("A01") === nameNew, held(o));
    h = header(MAKER, "SELECT", outside);
    o = await send({ UserHeader: h, Data: { UserData: h, ActionArray: [{ Select: "SELECT USER_CODE FROM SECTB_USER_DEF A", Where: " WHERE 1=0 ", GroupBy: " ", Having: " ", OrderBy: " ", Paging: " " }] } });
    check("ENFORCE: reads are only logged", !!o && !held(o), held(o));
    o = await crud(ADMIN, T, [{ INSERT: {}, DELETE: {}, UPDATE: { "1": { Key: rowidOf("A01"), Data: { [String(idx("NAME_VN"))]: "admin van gui duoc" } } } }]);
    check("ENFORCE: ADMIN is not limited by menus (still needs approval)", held(o) && held(o).Status === "PENDING", held(o));
    if (held(o)) await gov(ADMIN, "cancel", { id: held(o).Id });
    r = await gov(ADMIN, "setPolicy", { authzMode: "LOG" });
    check("back to LOG", r.ok && r.data.authzMode === "LOG", r.data);

    // ------------------------------------------------------------ special mission deferred into the request
    r = await gov(ADMIN, "setGate", { table: "FREQ_RUN_FINAL_VIEW", enabled: true, checkerRoles: "ADMIN" });
    const sid = "pc-freq-" + Date.now();
    h = header(MAKER, "DELETE", "FREQ_RUN_FINAL_VIEW", { SocketChannel: "DeleteFreqDatasetResult", SpecialMission: "DeleteFreqDataset" }, sid);
    o = await send({ UserHeader: h, Data: { RowIds: [fakeRowid] } });
    check("DeleteFreqDataset on a gated table is deferred, not run", o && o.Data && o.Data.deferred === true, o && o.Data);
    o = await crud(MAKER, "FREQ_RUN_FINAL_VIEW", [{ INSERT: {}, DELETE: {}, UPDATE: { "1": { Key: fakeRowid, Data: { "2": "kiem thu" } } } }], sid);
    const fId = held(o) && held(o).Id;
    check("the save that follows is held", fId > 0, held(o));
    r = await gov(ADMIN, "get", { id: fId });
    check("request carries the deferred step", r.ok && r.data.preSteps.length === 1 && r.data.preSteps[0].mission === "DeleteFreqDataset"
      && /xóa metadata/.test(r.data.title), r.data && [r.data.title, r.data.preSteps]);
    r = await gov(MAKER, "decide", { id: fId, decision: "APPROVE" });
    check("maker cannot approve", !r.ok, r);
    r = await gov(CHECKER, "decide", { id: fId, decision: "APPROVE" });
    check("a VNPT_STEWARD cannot approve an ADMIN-only table", !r.ok && /không có quyền duyệt/.test(r.error), r);
    r = await gov(ADMIN, "decide", { id: fId, decision: "APPROVE", comment: "kiem thu buoc kem theo loi" });
    check("a failing step stops everything: FAILED, the save does not run", r.ok && r.data.status === "FAILED"
      && /bước kèm theo DeleteFreqDataset lỗi/.test(r.data.error) && !/PR_CRUD_HANDLER001: ORA/.test(r.data.error), r.data);
    // success path: ROWIDs of FREQ_RUN_FINAL_VIEW itself that point to an empty slot (valid for the table, match no row)
    const freqRowid = sql(`cur.execute("SELECT DBMS_ROWID.ROWID_CREATE(1, DBMS_ROWID.ROWID_OBJECT(ROWID), DBMS_ROWID.ROWID_RELATIVE_FNO(ROWID), DBMS_ROWID.ROWID_BLOCK_NUMBER(ROWID), 4000) FROM FREQ_RUN_FINAL_VIEW WHERE ROWNUM = 1"); r=cur.fetchone(); print(r[0] if r else '')`);
    check("FREQ_RUN_FINAL_VIEW has a row to derive an empty-slot ROWID", !!freqRowid, freqRowid);
    const sid2 = "pc-freq2-" + Date.now();
    h = header(MAKER, "DELETE", "FREQ_RUN_FINAL_VIEW", { SocketChannel: "DeleteFreqDatasetResult", SpecialMission: "DeleteFreqDataset" }, sid2);
    o = await send({ UserHeader: h, Data: { RowIds: [freqRowid] } });
    o = await crud(MAKER, "FREQ_RUN_FINAL_VIEW", [{ INSERT: {}, DELETE: {}, UPDATE: { "1": { Key: freqRowid, Data: { "2": "kiem thu" } } } }], sid2);
    const fId2 = held(o) && held(o).Id;
    r = await gov(ADMIN, "decide", { id: fId2, decision: "APPROVE", comment: "kiem thu buoc kem theo" });
    check("ADMIN approves: the step runs first, then the save (both match no row)", r.ok && r.data.status === "APPLIED", r.data);
    o = await crud(MAKER, "FREQ_RUN_FINAL_VIEW", [{ INSERT: {}, DELETE: {}, UPDATE: { "1": { Key: fakeRowid, Data: { "2": "kiem thu 2" } } } }], "pc-other-" + Date.now());
    r = held(o) ? await gov(ADMIN, "get", { id: held(o).Id }) : null;
    check("a step is never attached to another page's save", r && r.ok && r.data.preSteps.length === 0, r && r.data && r.data.preSteps);
    if (held(o)) await gov(MAKER, "cancel", { id: held(o).Id });
  } finally {
    await gov(ADMIN, "emergency", { enabled: false }).catch(() => {});
    await gov(ADMIN, "setPolicy", { defaultGate: before.DEFAULT_GATE === "Y", authzMode: before.AUTHZ_MODE || "LOG" }).catch(() => {});
    sql(`cur.execute("DELETE FROM DG_APPROVAL_GATE WHERE TABLE_CODE = :t", t="${menuT}"); cur.execute("UPDATE DG_APPROVAL_GATE SET ENABLED = :e, UPDATED_USER = 'DG_HARDEN_20261120' WHERE TABLE_CODE = 'FREQ_RUN_FINAL_VIEW'", e="${freqGate === "-" ? "N" : freqGate}"); cur.execute("UPDATE ${T} SET NAME_VN = 'Ten A01' WHERE CODE = 'A01'"); cur.execute("UPDATE DICT_CHANGE_REQUEST SET CR_STATUS = 'CANCELLED' WHERE CR_STATUS = 'PENDING' AND REQUESTER_ID IN ('DGT_MAKER', 'DGT_CHECKER', 'DGT_ADMIN')"); c.commit()`);
    const after = JSON.parse(sql(`cur.execute("SELECT SETTING_KEY, SETTING_VALUE FROM DG_SETTING"); print(json.dumps(dict(cur.fetchall())))`));
    check("settings restored", after.DEFAULT_GATE === before.DEFAULT_GATE && after.AUTHZ_MODE === before.AUTHZ_MODE, [before, after]);
    await pub.quit(); await sub.quit();
  }
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error("policy_check crashed:", e); process.exit(2); });
