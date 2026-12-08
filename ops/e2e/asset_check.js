// Protocol test of the asset profile (DG_ASSET + VW_DG_ASSET_SCORECARD + DgGov asset ops) on the STAGING stack.
//   node ops\e2e\asset_check.js
// Uses the staging Redis (6380) and the DGT_MAKER / DGT_CHECKER / DGT_ADMIN accounts; reads and restores rows of the
// test DB directly (python oracledb). Leaves nothing behind: the scratch card is deleted, the borrowed real card is
// restored byte for byte, and the DG_ASSET approval gate is switched back on even when a step fails.
"use strict";
const path = require("path");
const { execFileSync } = require("child_process");
const Redis = require(path.join("C:\\app_datagov_stage", "node_modules", "ioredis"));

const PY = "C:\\app_datagov\\service\\PubSubLineage\\venv31317\\Scripts\\python.exe";
const MAKER = "DGT_MAKER", CHECKER = "DGT_CHECKER", ADMIN = "DGT_ADMIN";
const SCRATCH = "DGT_ASSET_TEST";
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
    "c=ora_connect(Config()); cur=c.cursor()\n" +
    "def one(q, **k):\n  cur.execute(q, **k); r=cur.fetchone(); return None if r is None else [x.isoformat() if isinstance(x,(datetime.date,datetime.datetime)) else x for x in r]\n" + code;
  return execFileSync(PY, ["-c", script], { encoding: "utf8" }).trim();
}
async function gov(user, op, args) {
  const sid = "ac-" + Date.now() + "-" + (++n);
  const h = { User: user, SocketId: sid, SocketChannel: "DgGov", MyAction: "DG", TableName: "DG_GOV", SpecialMission: "DgGov",
    SpecialMessage: Object.assign({ op: op, rid: "r" + n }, args || {}) };
  const o = await new Promise((resolve, reject) => {
    const t = setTimeout(() => { waiters.delete(sid); reject(new Error("timeout " + op)); }, 90000);
    waiters.set(sid, (x) => { clearTimeout(t); resolve(x); });
    pub.publish("SubToDB", JSON.stringify({ UserHeader: h, Data: { UserData: h, ActionArray: [] } }));
  });
  return o.Data;
}
const card = (fqn) => JSON.parse(sql(`print(json.dumps(one("SELECT DESCRIPTION, DATA_OWNER, DATA_STEWARD, DATA_CATEGORY, LIFECYCLE, CERTIFIED_BY, CERTIFIED_AT, REVIEW_DUE, UPDATED_USER, RETENTION, CREATED_USER, ASSET_TYPE FROM DG_ASSET WHERE ASSET_FQN = :f", f="${fqn}")))`));

(async () => {
  await sub.subscribe("SubFrJava");
  if (!/tcp_port:6380/.test(await pub.info("server"))) throw new Error("not the staging Redis");
  // a domain code and the scratch card
  const domain = JSON.parse(sql(`print(json.dumps(one("SELECT MY_CODE FROM PARTB_TAXONOMY_DOMAIN001 WHERE MYLEVEL = 3 ORDER BY MY_CODE FETCH FIRST 1 ROWS ONLY")))`))[0];
  sql(`cur.execute("DELETE FROM DG_ASSET WHERE ASSET_FQN = :f", f="${SCRATCH}"); cur.execute("INSERT INTO DG_ASSET (ASSET_FQN, ASSET_TYPE, DESCRIPTION, LIFECYCLE, CREATED_USER, UPDATED_USER) VALUES (:f, 'TABLE', 'mo ta cu', 'DRAFT', 'ASSET_TEST', 'ASSET_TEST')", f="${SCRATCH}"); c.commit()`);
  // a real seeded card, borrowed to exercise the "asset without a card" (INSERT) path, restored at the end
  const borrowed = JSON.parse(sql(`cur.execute("SELECT ASSET_FQN FROM DG_ASSET WHERE CREATED_USER = 'DG_SEED_20261120' AND ASSET_TYPE = 'TABLE' AND NVL(SOURCE_SYSTEM, '-') <> 'DATAGOV' ORDER BY ASSET_FQN FETCH FIRST 1 ROWS ONLY"); f=cur.fetchone()[0]
cur.execute("SELECT * FROM DG_ASSET WHERE ASSET_FQN = :f", f=f); cols=[d[0] for d in cur.description]; r=cur.fetchone()
print(json.dumps({"fqn": f, "cols": cols, "row": [x.isoformat() if isinstance(x,(datetime.date,datetime.datetime)) else x for x in r]}))`));
  try {
    // ---------------------------------------------------------------- read API
    let r = await gov(MAKER, "assets", { filter: "all" });
    check("assets: list answers", r.ok && r.data.items.length > 0 && r.data.total >= 800, r.error || r.data && r.data.total);
    check("assets: platform KPIs present", r.ok && r.data.kpi.assets >= 800 && typeof r.data.kpi.avgScore === "number", r.data && r.data.kpi);
    r = await gov(MAKER, "assets", { filter: "all", q: SCRATCH.toLowerCase() });
    check("assets: search finds the scratch card", r.ok && r.data.items.some((i) => i.fqn === SCRATCH), r.data && r.data.items.map((i) => i.fqn));
    r = await gov(MAKER, "assets", { filter: "all", q: "_%_zq" });   // as wildcards this would match almost everything
    check("assets: LIKE wildcards are escaped", r.ok && r.data.total === 0, r.data && r.data.total);
    r = await gov(MAKER, "assets", { filter: "drop table" });
    check("assets: unknown filter refused", !r.ok && /bộ lọc/.test(r.error), r);
    r = await gov(MAKER, "assets", { filter: "pii" });
    check("assets: 'personal data to confirm' filter", r.ok && r.data.items.every((i) => i.piiSuggested && !i.personal), r.data && r.data.items.slice(0, 2));
    r = await gov(MAKER, "asset", { fqn: SCRATCH });
    check("asset: card detail", r.ok && r.data.ASSET_FQN === SCRATCH && r.data.DESCRIPTION === "mo ta cu" && r.data.needsApproval === true, r.error || r.data);
    r = await gov(MAKER, "asset", { fqn: "X' OR '1'='1" });
    check("asset: bad identifier refused", !r.ok && /không hợp lệ/.test(r.error), r);
    r = await gov(MAKER, "assetOptions");
    check("assetOptions: domains, users, enums", r.ok && r.data.domains.length > 50 && r.data.users.length > 10 && r.data.enums.LIFECYCLE.length === 4, r.error);

    // ---------------------------------------------------------------- validation
    r = await gov(MAKER, "proposeAsset", { fqn: SCRATCH, fields: { ASSET_FQN: "HACK" } });
    check("propose: key column not proposable", !r.ok && /không được phép/.test(r.error), r);
    r = await gov(MAKER, "proposeAsset", { fqn: SCRATCH, fields: { DATA_CATEGORY: "SECRET" } });
    check("propose: value outside the standard list refused", !r.ok && /không hợp lệ/.test(r.error), r);
    r = await gov(MAKER, "proposeAsset", { fqn: SCRATCH, fields: { DATA_OWNER: "NO_SUCH_USER_X" } });
    check("propose: unknown person refused", !r.ok && /không có tài khoản/.test(r.error), r);
    r = await gov(MAKER, "proposeAsset", { fqn: SCRATCH, fields: { DOMAIN_CODE: "9.9.9.9" } });
    check("propose: unknown domain refused", !r.ok && /miền dữ liệu/.test(r.error), r);
    r = await gov(MAKER, "proposeAsset", { fqn: SCRATCH, fields: { DESCRIPTION: "mo ta cu" } });
    check("propose: no real change refused", !r.ok && /không có thay đổi/.test(r.error), r);
    r = await gov(MAKER, "proposeAsset", { fqn: SCRATCH, fields: { LIFECYCLE: "PUBLISHED" } });
    check("propose: cannot publish an incomplete card", !r.ok && /chưa thể công bố/.test(r.error) && /Chủ sở hữu/.test(r.error), r);

    // ---------------------------------------------------------------- propose -> approve
    r = await gov(MAKER, "proposeAsset", { fqn: SCRATCH, fields: { DESCRIPTION: "Mo ta moi cho kiem thu", DATA_OWNER: "dgt_checker", DATA_CATEGORY: "other" }, text: "bo sung chu so huu" });
    const id1 = r.ok && r.data.id;
    check("propose: held as a change request", r.ok && r.data.status === "PENDING" && id1 > 0, r);
    check("propose: card unchanged while pending", card(SCRATCH)[0] === "mo ta cu", card(SCRATCH));
    r = await gov(MAKER, "asset", { fqn: SCRATCH });
    check("asset: shows the open request", r.ok && r.data.openRequests.some((o) => o.id === id1 && o.reason === "bo sung chu so huu"), r.data && r.data.openRequests);
    r = await gov(CHECKER, "list", { scope: "inbox" });
    const it = r.ok && r.data.find((i) => i.id === id1);
    check("checker inbox: request carries the asset", it && it.object === SCRATCH && /Hồ sơ tài sản/.test(it.title), it || r);
    r = await gov(CHECKER, "get", { id: id1 });
    const f = r.ok && r.data.diff[0] && r.data.diff[0].fields;
    const fDesc = f && f.find((x) => x.field === "DESCRIPTION");
    const fOwner = f && f.find((x) => x.field === "DATA_OWNER");
    check("diff: labelled old/new values", fDesc && fDesc.label === "Mô tả" && fDesc.old === "mo ta cu" && fDesc.new === "Mo ta moi cho kiem thu"
      && fOwner && fOwner.new === "DGT_CHECKER", f);
    r = await gov(MAKER, "decide", { id: id1, decision: "APPROVE" });
    check("maker cannot approve own card change", !r.ok, r);
    r = await gov(CHECKER, "decide", { id: id1, decision: "APPROVE", comment: "ok" });
    check("checker approves -> APPLIED", r.ok && r.data.status === "APPLIED", r);
    let cd = card(SCRATCH);
    check("card updated by the approval", cd[0] === "Mo ta moi cho kiem thu" && cd[1] === "DGT_CHECKER" && cd[3] === "OTHER" && cd[8] === MAKER && !cd[5], cd);

    // ---------------------------------------------------------------- publish = certification
    r = await gov(MAKER, "proposeAsset", { fqn: SCRATCH, fields: { DATA_STEWARD: MAKER, DOMAIN_CODE: domain, PERSONAL_DATA: "NONE",
      ACCESS_LEVEL: "INTERNAL", CRITICALITY: "TIER3", LIFECYCLE: "PUBLISHED" }, text: "cong bo" });
    const id2 = r.ok && r.data.id;
    check("propose publish: held", r.ok && r.data.status === "PENDING", r);
    r = await gov(CHECKER, "decide", { id: id2, decision: "APPROVE" });
    check("publish approved -> APPLIED", r.ok && r.data.status === "APPLIED", r);
    cd = card(SCRATCH);
    const due = cd[7] ? new Date(cd[7]) : null;
    const months = due ? (due.getFullYear() - new Date().getFullYear()) * 12 + due.getMonth() - new Date().getMonth() : -1;
    check("certified by the checker, review due in 12 months", cd[4] === "PUBLISHED" && cd[5] === CHECKER && !!cd[6] && months === 12, cd);
    r = await gov(MAKER, "asset", { fqn: SCRATCH });
    check("scorecard: 8 of 10 checks (no column dictionary / DQ rule for a scratch table)", r.ok && Number(r.data.SCORE) === 80
      && r.data.MISSING === "COLDESC,DQ", r.data && [r.data.SCORE, r.data.MISSING]);

    // ---------------------------------------------------------------- reject keeps the card
    r = await gov(MAKER, "proposeAsset", { fqn: SCRATCH, fields: { ACCESS_LEVEL: "PUBLIC" } });
    const id3 = r.ok && r.data.id;
    r = await gov(CHECKER, "decide", { id: id3, decision: "REJECT", comment: "khong cong khai" });
    check("reject: card unchanged", r.ok && r.data.status === "REJECTED" && card(SCRATCH)[4] === "PUBLISHED", r);

    // ---------------------------------------------------------------- asset without a card (INSERT path)
    const bf = borrowed.fqn;
    sql(`cur.execute("DELETE FROM DG_ASSET WHERE ASSET_FQN = :f", f="${bf}"); c.commit()`);
    r = await gov(MAKER, "asset", { fqn: bf });
    check("registry asset without a card is still listed", r.ok && r.data.HAS_PROFILE === "N", r.error || r.data.HAS_PROFILE);
    r = await gov(MAKER, "proposeAsset", { fqn: bf, fields: { DESCRIPTION: "Ho so tao moi", DATA_CATEGORY: "IMPORTANT" } });
    const id4 = r.ok && r.data.id;
    check("propose on an asset without a card: held", r.ok && r.data.status === "PENDING", r);
    r = await gov(CHECKER, "get", { id: id4 });
    check("diff of a new card is an INSERT", r.ok && r.data.diff[0] && r.data.diff[0].op === "INSERT", r.data && r.data.diff);
    r = await gov(CHECKER, "decide", { id: id4, decision: "APPROVE" });
    cd = card(bf);
    check("new card created on approval", r.ok && r.data.status === "APPLIED" && cd && cd[0] === "Ho so tao moi" && cd[3] === "IMPORTANT"
      && cd[4] === "DRAFT" && cd[10] === MAKER && cd[11] === "TABLE", [r, cd]);

    // ---------------------------------------------------------------- gate off: saved directly
    r = await gov(MAKER, "setGate", { table: "DG_ASSET", enabled: false });
    check("only ADMIN can switch the DG_ASSET gate", !r.ok, r);
    r = await gov(ADMIN, "setGate", { table: "DG_ASSET", enabled: false, checkerRoles: "ADMIN,VNPT_STEWARD" });
    check("ADMIN switches the gate off", r.ok && r.data.enabled === false, r);
    r = await gov(MAKER, "proposeAsset", { fqn: SCRATCH, fields: { RETENTION: "5 nam" } });
    check("without a gate the card is saved at once", r.ok && r.data.status === "APPLIED" && card(SCRATCH)[9] === "5 nam", [r, card(SCRATCH)]);
  } finally {
    const g = await gov(ADMIN, "setGate", { table: "DG_ASSET", enabled: true, checkerRoles: "ADMIN,VNPT_STEWARD" });
    check("gate on again", g.ok && g.data.enabled === true, g);
    // leftovers: cancel pending requests of the test, drop the scratch card, restore the borrowed card exactly
    const mine = await gov(MAKER, "list", { scope: "mine" });
    for (const i of (mine.data || []).filter((x) => x.status === "PENDING" && x.table === "DG_ASSET")) await gov(MAKER, "cancel", { id: i.id });
    sql(`cur.execute("DELETE FROM DG_ASSET WHERE ASSET_FQN = :f", f="${SCRATCH}"); c.commit()`);
    const cols = borrowed.cols, row = borrowed.row;
    sql(`cols=json.loads(${JSON.stringify(JSON.stringify(cols))}); row=json.loads(${JSON.stringify(JSON.stringify(row))})
row=[datetime.datetime.fromisoformat(v) if isinstance(v,str) and (c_.endswith('_TIME') or c_ in ('CERTIFIED_AT','REVIEW_DUE')) else v for c_,v in zip(cols,row)]
cur.execute("ALTER TRIGGER TRG_DG_ASSET_STAMP DISABLE")
try:
  cur.execute("DELETE FROM DG_ASSET WHERE ASSET_FQN = :f", f="${borrowed.fqn}")
  cur.execute("INSERT INTO DG_ASSET (" + ",".join(cols) + ") VALUES (" + ",".join(":" + str(i + 1) for i in range(len(cols))) + ")", row)
  c.commit()
finally:
  cur.execute("ALTER TRIGGER TRG_DG_ASSET_STAMP ENABLE")`);
    const back = JSON.parse(sql(`cur.execute("SELECT * FROM DG_ASSET WHERE ASSET_FQN = :f", f="${borrowed.fqn}"); r=cur.fetchone(); print(json.dumps([x.isoformat() if isinstance(x,(datetime.date,datetime.datetime)) else x for x in r]))`));
    check("borrowed card restored exactly", JSON.stringify(back) === JSON.stringify(borrowed.row), [back, borrowed.row]);
    await pub.quit(); await sub.quit();
  }
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error("asset_check crashed:", e); process.exit(2); });
