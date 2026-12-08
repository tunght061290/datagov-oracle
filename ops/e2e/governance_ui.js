// Browser test of the governed grid on the STAGING stack (real sessions, the real grid, drawer and dialogs).
//   node ops\staging\seed-test-user.js && node ops\e2e\governance_ui.js
// 1. DGT_MAKER opens "Mô tả Campaign" (PARATB_CAMPAIGN001, gated): read-only view, "Đề xuất thay đổi" -> draft,
//    edits a cell, "Gửi duyệt" -> review dialog (before -> after, reason required) -> held, DB unchanged, reason stored.
// 2. DGT_CHECKER approves from the inbox -> DB changed.
// 3. DGT_ADMIN: "Chính sách" tab, emergency mode on -> banner + classic grid -> off.
// Afterwards: original value restored, the test's gate row removed (never left as an exemption), emergency off.
"use strict";
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { execFileSync } = require("child_process");
const puppeteer = require("puppeteer-core");
const Redis = require(path.join("C:\\app_datagov_stage", "node_modules", "ioredis"));

const URL = "http://127.0.0.1:8081";
const TABLE = "PARATB_CAMPAIGN001";
const MENU_CODE = "TableCampaign";   // "Mô tả Campaign"
const OUT = path.join(__dirname, "out");
const PY = "C:\\app_datagov\\service\\PubSubLineage\\venv31317\\Scripts\\python.exe";
const users = JSON.parse(fs.readFileSync("C:\\app_datagov_stage\\test-users.json", "utf8"));
let passed = 0, failed = 0;
const pageErrors = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function check(name, cond, detail) {
  if (cond) { passed++; console.log("PASS " + name); } else { failed++; console.log("FAIL " + name + (detail !== undefined ? "  -> " + JSON.stringify(detail).slice(0, 300) : "")); }
}
function sql(code) {
  const script = "import sys,json; sys.path.insert(0,r'C:\\app_datagov\\service\\Ora2SrCompiler')\nfrom cli import Config, ora_connect\n" +
    "c=ora_connect(Config()); cur=c.cursor()\n" + code;
  return execFileSync(PY, ["-c", script], { encoding: "utf8" }).trim();
}
async function gov(user, op, args) {
  const r = new Redis({ port: 6380 }), s = new Redis({ port: 6380 });
  const sid = "gu-" + Date.now() + Math.random();
  await s.subscribe("SubFrJava");
  const h = { User: user, SocketId: sid, SocketChannel: "DgGov", MyAction: "DG", TableName: "DG_GOV", SpecialMission: "DgGov",
    SpecialMessage: Object.assign({ op: op, rid: sid }, args || {}) };
  const res = await new Promise((resolve) => {
    s.on("message", (c, m) => { if (m.includes(sid)) resolve(JSON.parse(m).Data); });
    r.publish("SubToDB", JSON.stringify({ UserHeader: h, Data: { UserData: h, ActionArray: [] } }));
  });
  await r.quit(); await s.quit();
  return res;
}
// password login is for ADMIN-type roles only (others use SSO): create the session a finished SSO login leaves behind
async function login(browser, user) {
  const sid = "gov" + crypto.randomBytes(10).toString("hex");
  const r = new Redis({ port: 6380 });
  await r.set("session:" + sid, user, "EX", 3600);
  await r.set("session_UserData:" + sid, JSON.stringify({ User: user, name: "Kiem thu " + user, role: users[user].role }), "EX", 3600);
  await r.quit();
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  page.on("pageerror", (e) => { pageErrors.push(user + ": " + e.message); console.log("  [pageerror " + user + "] " + e.message); });
  await page.goto(URL, { waitUntil: "load" });
  await page.evaluate((s) => localStorage.setItem("sessionId", s), sid);
  await page.reload({ waitUntil: "load" });
  await page.waitForSelector("#MainTabs001", { timeout: 30000 });
  await page.waitForSelector("#dgWs", { timeout: 30000 });
  await sleep(2000);
  return page;
}
async function openMenu(page, menuCode) {
  // the classic grid lives behind the workspace ("Lưới nâng cao" / shell "Dữ liệu")
  await page.evaluate(() => window.dgWorkspace.shell("catalog"));
  await sleep(800);
  const found = await page.waitForSelector("#divTreeMenu ." + menuCode, { timeout: 60000 }).then(() => true).catch(() => false);
  if (!found) return false;
  await page.evaluate((c) => document.querySelector("#divTreeMenu ." + c).click(), menuCode);
  await sleep(1500);
  await page.evaluate(() => document.querySelector("#btnTableSearch").click());
  await page.waitForFunction(() => document.querySelectorAll("#divTableList001 .tabulator-row").length > 0, { timeout: 30000 }).catch(() => {});
  await sleep(2500);
  return true;
}
async function toast(page, re, ms) {
  return page.waitForFunction((src) => {
    const t = [...document.querySelectorAll("#toast-container .toast")].map((x) => x.textContent).join(" | ");
    return new RegExp(src).test(t) ? t : false;
  }, { timeout: ms || 30000 }, re.source).then((h) => h.jsonValue()).catch(() => null);
}
// size-based (offsetParent is null for position:fixed elements such as the emergency banner)
const visible = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== "hidden"; }, sel);

(async () => {
  const [rowid, myid, oldDesc] = JSON.parse(sql(`cur.execute("SELECT ROWIDTOCHAR(ROWID), TO_CHAR(MYID), DESCRIPTION FROM ${TABLE} ORDER BY MYID FETCH FIRST 1 ROWS ONLY"); print(json.dumps(cur.fetchone()))`));
  const newDesc = "Kiem thu governance " + Date.now();
  const reasonText = "Cap nhat mo ta theo yeu cau kiem thu";
  const g = await gov("DGT_ADMIN", "setGate", { table: TABLE, enabled: true, checkerRoles: "ADMIN,VNPT_STEWARD" });
  check("gate enabled for " + TABLE, g && g.ok && g.data.enabled === true, g);

  const browser = await puppeteer.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", headless: true,
    args: ["--no-sandbox"], defaultViewport: { width: 1440, height: 900 } });
  try {
    // ---------------- maker: view -> draft -> review -> held
    const maker = await login(browser, "DGT_MAKER");
    check("maker opens the menu", await openMenu(maker, MENU_CODE));
    check("gate chip shown", !!(await maker.$("#dgGovGateChip")));
    check("view mode: grid is a read-only preview", await maker.evaluate(() => document.body.classList.contains("dg-gov-viewmode")));
    check("view mode: Thêm / Xóa / Lưu hidden", !(await visible(maker, "#btnTableAdd")) && !(await visible(maker, "#btnTableDel")) && !(await visible(maker, "#btnTableSave")));
    check("view mode: 'Đề xuất thay đổi' offered", await visible(maker, "#dgGovDraftBtn"));
    const colField = (re) => maker.evaluate((src) => {
      const rx = new RegExp(src, "i");
      const c = [...document.querySelectorAll("#divTableList001 .tabulator-col")].find((x) => rx.test(((x.querySelector(".tabulator-col-title") || x).textContent || "").trim()));
      return c ? c.getAttribute("tabulator-field") : null;
    }, re.source);
    const field = await colField(/^(description|mô tả)$/);
    const idField = await colField(/^myid$/);
    check("DESCRIPTION and MYID columns located", !!field && !!idField, [field, idField]);
    const clickCell = () => maker.evaluate((f, idf, id) => {
      const row = [...document.querySelectorAll("#divTableList001 .tabulator-row")].find((r) => { const c = r.querySelector('.tabulator-cell[tabulator-field="' + idf + '"]'); return c && c.textContent.trim() === id; });
      const cell = row && row.querySelector('.tabulator-cell[tabulator-field="' + f + '"]');
      if (!cell) return "no cell";
      cell.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      cell.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
      return "clicked";
    }, field, idField, myid);
    await clickCell();
    await sleep(400);
    check("view mode: clicking a cell does not open an editor", !(await maker.$("#divTableList001 .tabulator-cell.tabulator-editing")));
    await maker.screenshot({ path: path.join(OUT, "gov-1-view.png") });
    await maker.click("#dgGovDraftBtn");
    await sleep(500);
    check("draft mode: banner shown", await visible(maker, "#dgGovDraftBanner"));
    const saveLabel = await maker.$eval("#btnTableSave", (b) => b.textContent.replace(/\s+/g, " ").trim()).catch(() => "");
    check("draft mode: Save reads 'Gửi duyệt'", /Gửi duyệt/.test(saveLabel), saveLabel);
    await clickCell();
    await sleep(400);
    const editor = await maker.$("#divTableList001 .tabulator-cell.tabulator-editing input, #divTableList001 .tabulator-cell.tabulator-editing textarea");
    check("draft mode: the cell editor opens", !!editor);
    if (editor) {
      await maker.keyboard.down("Control"); await maker.keyboard.press("KeyA"); await maker.keyboard.up("Control");
      await editor.type(newDesc);
      await maker.keyboard.press("Enter");
    }
    await sleep(500);
    await maker.screenshot({ path: path.join(OUT, "gov-2-draft.png") });
    await maker.evaluate(() => document.querySelector("#btnTableSave").click());
    await maker.waitForSelector("#dgGovReview", { timeout: 5000 }).catch(() => {});
    check("'Gửi duyệt' opens the review, not the old confirm box", !!(await maker.$("#dgGovReview")) && !(await visible(maker, "#confirmSaveModal")));
    const review = await maker.$eval("#dgGovReview", (e) => e.textContent).catch(() => "");
    check("review shows before -> after", review.includes(newDesc) && review.includes(String(oldDesc).slice(0, 15)), review.slice(0, 200));
    await maker.screenshot({ path: path.join(OUT, "gov-3-review.png") });
    await maker.click("#dgGovReviewSend");
    check("reason is required", !!(await toast(maker, /Thiếu lý do/, 5000)) && !!(await maker.$("#dgGovReview")));
    await maker.type("#dgGovReviewReason", reasonText);
    await maker.click("#dgGovReviewSend");
    const t1 = await toast(maker, /Đã gửi duyệt/);
    check("maker gets 'Đã gửi duyệt'", !!t1, t1);
    await sleep(2500);
    check("back to view mode after sending", await maker.evaluate(() => document.body.classList.contains("dg-gov-viewmode")));
    await maker.screenshot({ path: path.join(OUT, "gov-4-sent.png") });
    const afterHold = sql(`cur.execute("SELECT DESCRIPTION FROM ${TABLE} WHERE ROWID = CHARTOROWID(:r)", r="${rowid}"); print(cur.fetchone()[0])`);
    check("database unchanged after the maker's proposal", afterHold === String(oldDesc), afterHold);
    const cr = JSON.parse(sql(`cur.execute("SELECT MYID, CR_DETAIL FROM DICT_CHANGE_REQUEST WHERE TARGET_TABLE = :t AND REQUESTER_ID = 'DGT_MAKER' AND CR_STATUS = 'PENDING' ORDER BY MYID DESC FETCH FIRST 1 ROWS ONLY", t="${TABLE}"); print(json.dumps(cur.fetchone()))`));
    check("the review's reason is stored with the request", cr && cr[1] === reasonText, cr);

    // ---------------- checker approves
    const checker = await login(browser, "DGT_CHECKER");
    await checker.evaluate(() => window.dgWorkspace.go("inbox"));
    await checker.waitForSelector("#dgWs .ws-inbox-i", { timeout: 15000 }).catch(() => {});
    const opened = await checker.evaluate((id) => { const it = document.querySelector('#dgWs .ws-inbox-i[data-id="' + id + '"]'); if (it) it.click(); return !!it; }, cr && cr[0]);
    check("checker finds the request in the inbox (Phê duyệt)", opened);
    await checker.waitForSelector(".dg-gov-diff-t", { timeout: 15000 }).catch(() => {});
    const reasonShown = await checker.$eval(".dg-gov-detail", (e) => e.textContent).catch(() => "");
    check("checker sees the maker's reason", reasonShown.includes(reasonText));
    await checker.evaluate(() => [...document.querySelectorAll(".dg-gov-btn.ok")].find((b) => /Duyệt/.test(b.textContent)).click());
    const ok = await toast(checker, /Đã duyệt|Áp dụng lỗi/, 60000);
    check("checker gets 'Đã duyệt'", ok && /Đã duyệt/.test(ok), ok);
    const afterApprove = sql(`cur.execute("SELECT DESCRIPTION FROM ${TABLE} WHERE ROWID = CHARTOROWID(:r)", r="${rowid}"); print(cur.fetchone()[0])`);
    check("database has the new value after approval", afterApprove === newDesc, afterApprove);

    // ---------------- ADMIN: policy tab, emergency mode
    const admin = await login(browser, "DGT_ADMIN");
    await admin.click('#dgWs .ws-nav-i[data-page="admin"]');
    await admin.waitForSelector("#dgEmergencyOn", { timeout: 15000 }).catch(() => {});
    check("ADMIN sees the policy on the Quản trị page", !!(await admin.$("#dgWs .ws-pol #dgEmergencyOn")));
    const pol = await admin.$eval("#dgWs .ws-pol", (e) => e.textContent).catch(() => "");
    check("policy tab shows the four controls", /Phê duyệt mặc định/.test(pol) && /Kiểm soát quyền theo bảng/.test(pol) && /Chế độ khẩn cấp/.test(pol) && /Truy cập ngoài quyền/.test(pol));
    await admin.screenshot({ path: path.join(OUT, "gov-5-policy.png") });
    await admin.type("#dgEmergencyReason", "Kiem thu che do khan cap tren staging");
    await admin.click("#dgEmergencyOn");
    await admin.waitForSelector("#dgGovEmergency", { timeout: 15000 }).catch(() => {});
    check("emergency banner shown", await visible(admin, "#dgGovEmergency"));
    await admin.evaluate(() => { const x = document.querySelector(".dg-gov-x"); if (x) x.click(); });
    check("ADMIN opens the table", await openMenu(admin, MENU_CODE));
    await sleep(1500);
    check("emergency: classic grid (no view mode)", await admin.evaluate(() => !document.body.classList.contains("dg-gov-viewmode")));
    await admin.screenshot({ path: path.join(OUT, "gov-6-emergency.png") });
    await admin.evaluate(() => document.querySelector(".dg-gov-emergency-end").click());
    await admin.waitForFunction(() => !document.getElementById("dgGovEmergency"), { timeout: 15000 }).catch(() => {});
    check("emergency ended from the banner", !(await admin.$("#dgGovEmergency")));
    await sleep(1500);
    check("after emergency the grid is a preview again", await admin.evaluate(() => document.body.classList.contains("dg-gov-viewmode")));
    check("no JavaScript errors", pageErrors.length === 0, pageErrors);
  } finally {
    await browser.close();
    await gov("DGT_ADMIN", "emergency", { enabled: false }).catch(() => {});
    sql(`cur.execute("UPDATE ${TABLE} SET DESCRIPTION = :d WHERE ROWID = CHARTOROWID(:r)", d=${JSON.stringify(oldDesc)}, r="${rowid}"); cur.execute("DELETE FROM DG_APPROVAL_GATE WHERE TABLE_CODE = :t", t="${TABLE}"); cur.execute("UPDATE DICT_CHANGE_REQUEST SET CR_STATUS = 'CANCELLED' WHERE CR_STATUS = 'PENDING' AND REQUESTER_ID IN ('DGT_MAKER','DGT_CHECKER','DGT_ADMIN')"); c.commit(); print('restored')`);
    console.log("cleanup: original value restored, test gate row removed, emergency off");
  }
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error("governance_ui crashed:", e); process.exit(2); });
