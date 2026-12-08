// Protocol test of the maker/checker flow on the STAGING stack (Redis 6380 -> staging Java -> Oracle test DB).
//   node ops\e2e\governance_check.js
// Plays Node's role (UserHeader.User = authenticated user) for the synthetic accounts DGT_MAKER (VNPT_PARAM),
// DGT_CHECKER (VNPT_STEWARD), DGT_ADMIN (ADMIN) on the scratch table DGT_GOV_TEST (gated). Reads the table back
// through the application's own SELECT path. Refuses the production Redis.
"use strict";
const path = require("path");
const Redis = require(path.join(process.env.DG_STAGE_DIR || "C:\\app_datagov_stage", "node_modules", "ioredis"));
const PORT = parseInt(process.env.DG_REDIS_PORT || "6380", 10);
if (PORT === 6379) { console.error("refusing the production Redis"); process.exit(2); }
const T = "DGT_GOV_TEST";
const MAKER = "DGT_MAKER", CHECKER = "DGT_CHECKER", ADMIN = "DGT_ADMIN";

const pub = new Redis({ port: PORT, maxRetriesPerRequest: 2 });
const sub = new Redis({ port: PORT, maxRetriesPerRequest: 2 });
const waiters = new Map();
let n = 0, passed = 0, failed = 0;
sub.on("message", (ch, msg) => {
  let o; try { o = JSON.parse(msg); } catch (e) { return; }
  const sid = o && o.UserHeader && o.UserHeader.SocketId;
  if (sid && waiters.has(sid)) { const w = waiters.get(sid); waiters.delete(sid); w(o); }
});
function send(message, timeoutMs) {
  const sid = message.UserHeader.SocketId;
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => { waiters.delete(sid); reject(new Error("timeout " + sid)); }, timeoutMs || 60000);
    waiters.set(sid, (o) => { clearTimeout(t); resolve(o); });
    pub.publish("SubToDB", JSON.stringify(message));
  });
}
function header(user, action, extra) {
  const sid = "gt-" + Date.now() + "-" + (++n);
  return Object.assign({ User: user, SocketChannel: "Data", MyAction: action, TableName: T, SpecialMission: "No",
    SpecialMessage: {}, SpecialMenuItem: "GovTest", SocketId: sid, RequestId: sid, KeyLockView: "" }, extra || {});
}
function crud(user, action, actionArray, extra) {
  const h = header(user, action, extra);
  return send({ UserHeader: h, Data: { UserData: h, ActionArray: actionArray } });
}
async function gov(user, op, args) {
  const h = header(user, "DG", { SocketChannel: "DgGov", TableName: "DG_GOV", SpecialMission: "DgGov",
    SpecialMessage: Object.assign({ op: op, rid: "r" + n }, args || {}) });
  const o = await send({ UserHeader: h, Data: { UserData: h, ActionArray: [] } });
  return o.Data;
}
async function rows() {
  const h = header(ADMIN, "SELECT");
  const o = await send({ UserHeader: h, Data: { UserData: h, ActionArray: [{ Select: "SELECT cast(a.rowid as varchar2(100)) myrowid, a.* FROM " + T + " a",
    Where: " ", GroupBy: " ", Having: " ", OrderBy: " ORDER BY CODE ", Paging: " " }] } });
  const block = o.Data && o.Data[0];
  const fl = (block && block.FieldList) || [];
  return ((block && block.Data) || []).map((r) => {
    const obj = {};
    // rows come keyed by column position ("0", "1", ...) in FieldList order
    const name = (k) => (/^\d+$/.test(k) && fl[+k] ? fl[+k].FieldName : k).toUpperCase();
    if (Array.isArray(r)) r.forEach((v, i) => { obj[name(String(i))] = v; });
    else Object.keys(r).forEach((k) => { obj[name(k)] = r[k]; });
    return obj;
  });
}
function check(name, cond, detail) {
  if (cond) { passed++; console.log("PASS " + name); }
  else { failed++; console.log("FAIL " + name + (detail ? "  -> " + JSON.stringify(detail).slice(0, 400) : "")); }
}
const byCode = (rs, code) => rs.find((r) => r.CODE === code);
const rowidOf = (r) => r && (r.MYROWID || r.ROWID);

(async () => {
  await sub.subscribe("SubFrJava", "SubFrSpecial", "SubFrUpload");
  const info = await pub.info("server");
  if (!/tcp_port:6380/.test(info)) throw new Error("not the staging Redis");

  // 0. leftovers of earlier runs: cancel the maker's pending requests on the scratch table
  const old = await gov(MAKER, "list", { scope: "mine" });
  for (const it of (old.data || []).filter((i) => i.status === "PENDING" && i.table === T)) await gov(MAKER, "cancel", { id: it.id });
  // gate on, clean starting rows (direct SQL is not available here: use ADMIN + gate off for the setup writes)
  let g = await gov(ADMIN, "setGate", { table: T, enabled: false, checkerRoles: "ADMIN,VNPT_STEWARD" });
  check("admin can switch the gate off", g.ok && g.data.enabled === false, g);
  let base = await rows();
  check("baseline rows readable through the app SELECT path", base.length >= 2 && rowidOf(byCode(base, "A01")), base.slice(0, 2));
  g = await gov(MAKER, "setGate", { table: T, enabled: true });
  check("non-admin cannot change a gate", g.ok === false && /ADMIN/.test(g.error), g);
  g = await gov(ADMIN, "setGate", { table: T, enabled: true, checkerRoles: "ADMIN,VNPT_STEWARD" });
  check("admin switches the gate on", g.ok && g.data.enabled === true, g);

  // 1. UPDATE becomes a change request, table untouched
  const a01 = byCode(base, "A01");
  const newName = "Ten moi " + Date.now();
  let r = await crud(MAKER, "UPDATE", [{ INSERT: {}, DELETE: {}, UPDATE: { "1": { Key: rowidOf(a01), Data: { "2": newName } } } }]);
  const held = r.UserHeader.SpecialMessage && r.UserHeader.SpecialMessage.DgGov;
  check("UPDATE on gated table is held (PENDING)", held && held.Status === "PENDING" && held.Id > 0, r.UserHeader.SpecialMessage);
  check("held answer carries no data rows", Array.isArray(r.Data) && r.Data.length === 0, r.Data);
  let now = await rows();
  check("table unchanged while pending", byCode(now, "A01").NAME_VN === a01.NAME_VN, byCode(now, "A01"));
  const crId = held && held.Id;
  let d = await gov(CHECKER, "get", { id: crId });
  const f = d.ok && d.data.diff[0] && d.data.diff[0].fields.find((x) => x.field === "NAME_VN");
  check("diff shows old and new value", f && f.old === a01.NAME_VN && f.new === newName, d.data && d.data.diff);
  check("checker sees canDecide", d.ok && d.data.canDecide === true, d.data);

  // 2. who may decide
  let x = await gov(MAKER, "decide", { id: crId, decision: "APPROVE" });
  check("maker cannot approve own request", x.ok === false && /tự duyệt|role|vai trò/i.test(x.error), x);
  let inbox = await gov(CHECKER, "list", { scope: "inbox" });
  check("request is in the checker inbox", inbox.ok && inbox.data.some((i) => i.id === crId), inbox.data && inbox.data.length);
  let makerInbox = await gov(MAKER, "list", { scope: "inbox" });
  check("request is NOT in the maker inbox", makerInbox.ok && !makerInbox.data.some((i) => i.id === crId));
  let s = await gov(CHECKER, "summary");
  check("summary counts it for the checker", s.ok && s.data.pendingForMe >= 1, s.data);

  // 3. reason, then approve -> applied through the normal pipeline
  x = await gov(MAKER, "note", { id: crId, text: "Kiem thu tu dong: doi ten" });
  check("maker adds a reason", x.ok, x);
  x = await gov(CHECKER, "note", { id: crId, text: "khong phai cua toi" });
  check("others cannot edit the reason", x.ok === false, x);
  x = await gov(CHECKER, "decide", { id: crId, decision: "APPROVE", comment: "ok" });
  check("checker approves -> APPLIED", x.ok && x.data.status === "APPLIED", x);
  now = await rows();
  check("value written after approval", byCode(now, "A01").NAME_VN === newName, byCode(now, "A01"));
  x = await gov(ADMIN, "decide", { id: crId, decision: "APPROVE" });
  check("a decided request cannot be decided again", x.ok === false && /trạng thái|APPLIED/.test(x.error), x);
  d = await gov(MAKER, "get", { id: crId });
  check("history keeps reviewer + time", d.ok && d.data.reviewer === CHECKER && d.data.status === "APPLIED" && d.data.appliedAt, d.data);

  // 4. INSERT rejected -> nothing inserted
  r = await crud(MAKER, "UPDATE", [{ INSERT: { "1": { Data: { "1": "Z99", "2": "Khong duoc them", "3": 99 } } }, UPDATE: {}, DELETE: {} }]);
  const ins = r.UserHeader.SpecialMessage.DgGov;
  check("INSERT is held", ins && ins.Status === "PENDING", r.UserHeader.SpecialMessage);
  x = await gov(CHECKER, "decide", { id: ins.Id, decision: "REJECT", comment: "khong can" });
  check("checker rejects", x.ok && x.data.status === "REJECTED", x);
  now = await rows();
  check("rejected insert left no row", !byCode(now, "Z99"), now.map((q) => q.CODE));

  // 5. spoofing a "replay" marker in the client message does not bypass the gate
  r = await crud(MAKER, "UPDATE", [{ INSERT: {}, DELETE: {}, UPDATE: { "1": { Key: rowidOf(byCode(now, "B02")), Data: { "3": 777 } } } }],
    { DgReplay: 1, ApprovedReplay: true, DgGovReplayId: 1 });
  const sp = r.UserHeader.SpecialMessage.DgGov;
  check("forged replay fields are ignored (still held)", sp && sp.Status === "PENDING", r.UserHeader.SpecialMessage);
  x = await gov(MAKER, "cancel", { id: sp.Id });
  check("maker cancels own pending request", x.ok && x.data.status === "CANCELLED", x);
  now = await rows();
  check("cancelled change not applied", String(byCode(now, "B02").AMOUNT) !== "777", byCode(now, "B02"));

  // 6. a change that fails in the database ends FAILED with the error kept
  r = await crud(MAKER, "UPDATE", [{ INSERT: {}, DELETE: {}, UPDATE: { "1": { Key: rowidOf(byCode(now, "B02")), Data: { "3": "khong-phai-so" } } } }]);
  const bad = r.UserHeader.SpecialMessage.DgGov;
  x = await gov(ADMIN, "decide", { id: bad.Id, decision: "APPROVE" });
  check("invalid value -> FAILED with error", x.ok && x.data.status === "FAILED" && x.data.error, x);

  // 7. gate off -> saves are direct again (regression of the normal path)
  await gov(ADMIN, "setGate", { table: T, enabled: false });
  r = await crud(MAKER, "UPDATE", [{ INSERT: {}, DELETE: {}, UPDATE: { "1": { Key: rowidOf(byCode(now, "B02")), Data: { "3": 21 } } } }]);
  check("ungated save is not held", !(r.UserHeader.SpecialMessage && r.UserHeader.SpecialMessage.DgGov), r.UserHeader.SpecialMessage);
  await new Promise((res) => setTimeout(res, 300));
  now = await rows();
  check("ungated save written directly", String(byCode(now, "B02").AMOUNT) === "21", byCode(now, "B02"));
  // 8. DELETE: the maker's own row (row guard: non-admin users delete only rows they created)
  const tmpCode = "D" + String(Date.now()).slice(-5);
  // CREATED_USER (column 4) = maker: the row guard lets a non-admin delete only rows he created
  await crud(MAKER, "UPDATE", [{ INSERT: { "1": { Data: { "1": tmpCode, "2": "Dong se xoa", "3": 5, "4": MAKER } } }, UPDATE: {}, DELETE: {} }]);
  await new Promise((res) => setTimeout(res, 300));
  now = await rows();
  const tmp = byCode(now, tmpCode);
  check("setup: maker inserted a row while ungated", !!tmp, now.map((q) => q.CODE + "/" + q.CREATED_USER));
  await gov(ADMIN, "setGate", { table: T, enabled: true, checkerRoles: "ADMIN,VNPT_STEWARD" });
  r = await crud(MAKER, "UPDATE", [{ INSERT: {}, UPDATE: {}, DELETE: { "1": { Data: rowidOf(tmp) } } }]);
  const del = r.UserHeader.SpecialMessage.DgGov;
  check("DELETE is held", del && del.Status === "PENDING", r.UserHeader.SpecialMessage);
  d = await gov(CHECKER, "get", { id: del && del.Id });
  check("DELETE diff shows the current row", d.ok && d.data.diff[0] && d.data.diff[0].op === "DELETE" && d.data.diff[0].fields.some((q) => q.old === tmpCode), d.data && d.data.diff);
  now = await rows();
  check("row still there while pending", !!byCode(now, tmpCode));
  x = await gov(CHECKER, "decide", { id: del.Id, decision: "APPROVE" });
  check("approved DELETE applied", x.ok && x.data.status === "APPLIED", x);
  now = await rows();
  check("row deleted after approval", !byCode(now, tmpCode), now.map((q) => q.CODE));

  // 8b. a DELETE the row guard removes completely (row of another user) is not turned into an empty request
  r = await crud(MAKER, "UPDATE", [{ INSERT: {}, UPDATE: {}, DELETE: { "1": { Data: rowidOf(byCode(now, "A01")) } } }]);
  check("guard-trimmed DELETE creates no request", !(r.UserHeader.SpecialMessage && r.UserHeader.SpecialMessage.DgGov), r.UserHeader.SpecialMessage);
  now = await rows();
  check("other user's row not deleted", !!byCode(now, "A01"));

  // 9. Excel upload path (SpecialMission UploadDB, answer on SubFrUpload) is gated too
  const uh = header(MAKER, "UPLOAD", { SpecialMission: "UploadDB" });
  const up = await send({ UserHeader: uh, Data: { UserData: uh, ActionArray: [{ "1": "U01", "2": "Tu Excel", "3": 1 }] } });
  const upHeld = up.UserHeader.SpecialMessage && up.UserHeader.SpecialMessage.DgGov;
  check("UploadDB on gated table is held", upHeld && upHeld.Status === "PENDING", up.UserHeader);
  if (upHeld && upHeld.Id) await gov(MAKER, "cancel", { id: upHeld.Id });

  console.log(`\n${passed} passed, ${failed} failed`);
  await pub.quit(); await sub.quit();
  process.exit(failed ? 1 : 0);
})().catch(async (e) => { console.error("governance_check crashed:", e); process.exit(2); });
