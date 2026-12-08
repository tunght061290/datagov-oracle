// Browser test of the workspace v3 pages (dg-workspace.js) on the STAGING stack.
//   node ops\e2e\stewardship_ui.js      (needs: test_fixtures.py create + node ops\staging\seed-test-user.js)
// Covers: grouped / collapsible sidebar and no window scrollbar, role-dependent menu and buttons, data quality rule
// created from the form (try on the lake -> proposal -> approval -> run from the rules list), bulk tier / tags from the
// catalogue, column dictionary in bulk, read-only security pages, audit trail, organisation tree, inbox kinds.
// Everything created is cancelled / deleted / restored at the end.
"use strict";
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { execFileSync } = require("child_process");
const puppeteer = require("puppeteer-core");
const Redis = require(path.join("C:\\app_datagov_stage", "node_modules", "ioredis"));

const URL = "http://127.0.0.1:8081";
const OUT = path.join(__dirname, "out");
const PY = "C:\\app_datagov\\service\\PubSubLineage\\venv31317\\Scripts\\python.exe";
const LAKE = "ONEBSS_CSS_KHUVUC";
const users = JSON.parse(fs.readFileSync("C:\\app_datagov_stage\\test-users.json", "utf8"));
fs.mkdirSync(OUT, { recursive: true });
let passed = 0, failed = 0;
const pageErrors = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function check(name, cond, detail) {
  if (cond) { passed++; console.log("PASS " + name); } else { failed++; console.log("FAIL " + name + (detail !== undefined ? "  -> " + JSON.stringify(detail).slice(0, 400) : "")); }
}
function sql(code) {
  const script = "import sys,json,datetime; sys.path.insert(0,r'C:\\app_datagov\\service\\Ora2SrCompiler')\nfrom cli import Config, ora_connect\n" +
    "c=ora_connect(Config()); cur=c.cursor()\n" +
    "def one(q, **k):\n  cur.execute(q, **k); r=cur.fetchone(); return None if r is None else [x.isoformat() if isinstance(x,(datetime.date,datetime.datetime)) else x for x in r]\n" + code;
  return execFileSync(PY, ["-c", script], { encoding: "utf8" }).trim();
}
const q1 = (query) => JSON.parse(sql(`print(json.dumps(one(${JSON.stringify(query)})))`));
const lastCr = (user, table) => q1(`SELECT MYID, CR_STATUS FROM DICT_CHANGE_REQUEST WHERE REQUESTER_ID = '${user}' AND TARGET_TABLE = '${table}' ORDER BY MYID DESC FETCH FIRST 1 ROWS ONLY`);
const govPub = new Redis({ port: 6380 }), govSub = new Redis({ port: 6380 });
const govWait = new Map();
let govReady = null;
govSub.on("message", (ch, m) => {
  const i = m.indexOf('"SocketId":"stu-');
  if (i < 0) return;
  const sid = m.slice(i + 12, m.indexOf('"', i + 12));
  const w = govWait.get(sid);
  if (w) { govWait.delete(sid); try { w(JSON.parse(m).Data); } catch (e) { w({ ok: false, error: String(e) }); } }
});
async function gov(user, op, args) {
  if (!govReady) govReady = govSub.subscribe("SubFrJava");
  await govReady;
  const sid = "stu-" + Date.now() + "-" + Math.random().toString(36).slice(2);
  const h = { User: user, SocketId: sid, SocketChannel: "DgGov", MyAction: "DG", TableName: "DG_GOV", SpecialMission: "DgGov", SpecialMessage: Object.assign({ op, rid: sid }, args || {}) };
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => { govWait.delete(sid); reject(new Error("timeout " + op)); }, 120000);
    govWait.set(sid, (d) => { clearTimeout(t); resolve(d); });
    govPub.publish("SubToDB", JSON.stringify({ UserHeader: h, Data: { UserData: h, ActionArray: [] } }));
  });
}
async function login(browser, user) {
  const sid = "ws" + crypto.randomBytes(10).toString("hex");
  const r = new Redis({ port: 6380 });
  await r.set("session:" + sid, user, "EX", 3600);
  await r.set("session_UserData:" + sid, JSON.stringify({ User: user, name: user, role: users[user] ? users[user].role : "DGT_ROLE" }), "EX", 3600);
  await r.quit();
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  page.on("pageerror", (e) => { pageErrors.push(user + ": " + e.message); console.log("  [pageerror " + user + "] " + e.message); });
  page.on("dialog", (d) => d.accept(d.type() === "prompt" ? "stewardship_ui" : undefined));
  await page.goto(URL, { waitUntil: "load" });
  await page.evaluate((s) => localStorage.setItem("sessionId", s), sid);
  await page.reload({ waitUntil: "load" });
  await page.waitForSelector("#dgWs .ws-tile", { timeout: 40000 }).catch(() => {});
  await sleep(1800);
  return page;
}
const shot = (p, n) => p.screenshot({ path: path.join(OUT, "ws3-" + n + ".png") });
const text = (p, sel) => p.$eval(sel, (e) => e.textContent).catch(() => "");
const visible = (p, sel) => p.$eval(sel, (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).display !== "none"; }).catch(() => false);
const go = async (p, pg, wait) => { await p.click('#dgWs .ws-nav-i[data-page="' + pg + '"]'); await sleep(wait || 2500); };
const tab = async (p, t, wait) => { await p.click('#dgWs .ws-tab[data-tab="' + t + '"]'); await sleep(wait || 900); };
async function setInput(p, sel, value, change) {
  await p.$eval(sel, (e, v) => { e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); }, value);
  if (change !== false) await p.$eval(sel, (e) => e.dispatchEvent(new Event("change", { bubbles: true })));
}
async function clickText(p, sel, re) {
  const els = await p.$$(sel);
  for (const e of els) { const t = await e.evaluate((x) => x.textContent); if (re.test(t)) { await e.click(); return true; } }
  return false;
}

(async () => {
  sql(`cur.execute("UPDATE DICT_CHANGE_REQUEST SET CR_STATUS = 'CANCELLED' WHERE REQUESTER_ID LIKE 'DGT%' AND CR_STATUS = 'PENDING'"); c.commit()`);
  const colsBefore = JSON.parse(sql(`cur.execute("SELECT ROWIDTOCHAR(ROWID), COLUMN_DESC FROM DICT_COLUMNS001 WHERE UPPER(TARGET_TABLE) = '${LAKE}'"); print(json.dumps(cur.fetchall()))`));
  const browser = await puppeteer.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", headless: true,
    args: ["--no-sandbox"], defaultViewport: { width: 1600, height: 950 } });
  try {
    // ================================================================ ADMIN: frame
    const a = await login(browser, "DGT_ADMIN");
    const heads = await a.$$eval("#dgWs .ws-nav-h", (x) => x.map((e) => e.textContent));
    check("sidebar: grouped (Dữ liệu, Quản trị dữ liệu, Hệ thống)", heads.join("|") === "Dữ liệu|Quản trị dữ liệu|Hệ thống", heads);
    check("sidebar: ADMIN sees Nhật ký kiểm toán and Người dùng & tổ chức", (await visible(a, '#dgWs .ws-nav-i[data-page="audit"]')) && (await visible(a, '#dgWs .ws-nav-i[data-page="people"]')));
    const scroll = await a.evaluate(() => ({ html: getComputedStyle(document.documentElement).overflowY, body: getComputedStyle(document.body).overflowY,
      navBar: (() => { const s = document.querySelector("#dgWs .ws-nav-scroll"); return s.offsetWidth - s.clientWidth; })() }));
    check("no window scrollbar behind the workspace, no sidebar scrollbar", scroll.html === "hidden" && scroll.body === "hidden" && scroll.navBar === 0, scroll);
    await a.click("#dgWsNavToggle");
    await sleep(400);
    check("sidebar folds to icons", await a.evaluate(() => document.getElementById("dgWs").classList.contains("mini") && document.querySelector("#dgWs .ws-nav").offsetWidth < 80));
    await a.reload({ waitUntil: "load" });
    await a.waitForSelector("#dgWs .ws-nav", { timeout: 40000 });
    await sleep(1500);
    check("folded sidebar remembered after reload", await a.evaluate(() => document.getElementById("dgWs").classList.contains("mini")));
    await a.click("#dgWsNavToggle");
    await sleep(300);
    check("sidebar unfolds", await a.evaluate(() => !document.getElementById("dgWs").classList.contains("mini")));

    // ================================================================ MAKER: no steward / admin actions
    const m = await login(browser, "DGT_MAKER");
    check("non-ADMIN: Hệ thống group hidden", !(await visible(m, '#dgWs .ws-nav-i[data-page="audit"]')) && !(await visible(m, '#dgWs .ws-nav-i[data-page="people"]')));
    await go(m, "quality", 3500);
    check("non-steward: no 'Tạo quy tắc', no run buttons", !(await m.$("#dgWsDqAdd")) && !(await m.$('#dgWs button[data-rule]')));
    await go(m, "security", 3000);
    await tab(m, "detect");
    check("non-ADMIN: PII categories read-only", !(await clickText(m, "#dgWs .ws-btn", /Thêm nhóm/)));
    await m.close();

    // ================================================================ CHECKER (steward): rule from the form
    const s = await login(browser, "DGT_CHECKER");
    await go(s, "quality", 3500);
    check("steward: 'Tạo quy tắc' on the quality page", await visible(s, "#dgWsDqAdd"));
    await s.click("#dgWsDqAdd");
    await sleep(600);
    await setInput(s, "#dgWsDqTable", LAKE);
    await s.waitForFunction(() => document.querySelectorAll("#dgWsDqField option").length > 3, { timeout: 20000 }).catch(() => {});
    await s.select("#dgWsDqField", "MA_KV");
    await s.select("#dgWsDqType", "pattern");
    await sleep(300);
    const pat = await s.$("#dgWs .ws-dq-params input");
    check("rule form: type-specific parameters appear (pattern)", !!pat);
    if (pat) await pat.type("^[A-Z0-9_]+$");
    const keys = await s.$$eval("#dgWs .ws-pick.on", (x) => x.map((e) => e.textContent));
    check("rule form: key columns preselected from the lake keys", keys.length >= 1, keys);
    await s.click("#dgWsDqTry");
    await s.waitForSelector("#dgWs .ws-dq-out .ws-facts", { timeout: 120000 }).catch(() => {});
    check("rule form: 'Chạy thử' shows counts from the lake", /Bản ghi kiểm tra/.test(await text(s, "#dgWs .ws-dq-out")), await text(s, "#dgWs .ws-dq-out"));
    await shot(s, "1-rule-try");
    await s.click("#dgWsDqSend");
    await sleep(2500);
    const cr = lastCr("DGT_CHECKER", "DS_DQ_TECHNICAL_RULE");
    check("rule form: one proposal on DS_DQ_TECHNICAL_RULE", cr && cr[1] === "PENDING", cr);
    if (cr) {
      const d = await gov("DGT_ADMIN", "decide", { id: cr[0], decision: "APPROVE", comment: "ui" });
      check("rule approved by ADMIN", d.ok, d);
    }
    await go(s, "home", 1500);
    await go(s, "quality", 3500);
    await tab(s, "rules", 1200);
    await setInput(s, "#dgWs .ws-filters .ws-sbox input", "MA_KV", false);
    await sleep(800);
    const runBtn = await s.$('#dgWs button[data-rule^="' + LAKE + '_MA_KV_PATTERN"]');
    check("rules list: the new rule with its 'Chạy' button", !!runBtn);
    if (runBtn) {
      await runBtn.click();
      await s.waitForSelector("#dgWs .ws-modal .ws-facts", { timeout: 120000 }).catch(() => {});
      check("run: result in the modal", /Tỷ lệ hợp lệ/.test(await text(s, "#dgWs .ws-modal")), await text(s, "#dgWs .ws-modal"));
      await shot(s, "2-rule-run");
      await s.keyboard.press("Escape");
      const run = q1(`SELECT STATUS, RUN_BY FROM DG_DQ_RUN WHERE RULE_CODE LIKE '${LAKE}_MA_KV_PATTERN%' ORDER BY RUN_AT DESC FETCH FIRST 1 ROWS ONLY`);
      check("run: logged for the steward", run && run[0] === "OK" && run[1] === "DGT_CHECKER", run);
    }
    // row menu is not clipped by the table
    await s.waitForSelector("#dgWs .ws-t .ws-more-w button", { timeout: 20000 }).catch(() => {});
    const more = await s.$("#dgWs .ws-t .ws-more-w button");
    check("rules list: row menu present", !!more);
    if (more) {
      await more.click();
      await sleep(300);
      const pos = await s.$eval("#dgWs .ws-menu.open", (e) => { const r = e.getBoundingClientRect(); return { pos: getComputedStyle(e).position, h: r.height, bottom: r.bottom, vh: innerHeight }; }).catch(() => null);
      check("row menu opens on top of the table (fixed, inside the window)", pos && pos.pos === "fixed" && pos.h > 60 && pos.bottom <= pos.vh, pos);
      await s.mouse.click(5, 5);
    }

    // ---- bulk tier / tags from the catalogue
    await s.evaluate(() => { window.dgWorkspace.state.type = "lake"; window.dgWorkspace.state.q = ""; });
    await go(s, "explore", 3000);
    check("catalogue: Tier and Thẻ facets", /Tier/.test(await text(s, "#dgWs .ws-facet")));
    await s.click("#dgWsPickToggle");
    await sleep(400);
    const hits = await s.$$("#dgWs .ws-hit");
    for (const h of hits.slice(0, 2)) { await h.click(); await sleep(150); }
    check("catalogue: picked assets counted in the action bar", /Đã chọn 2 tài sản/.test(await text(s, "#dgWsPickBar")), await text(s, "#dgWsPickBar"));
    await s.click("#dgWsPickApply");
    await sleep(500);
    await s.select("#dgWsBulkTier", "TIER3");
    await s.type("#dgWsBulkAdd", "DGT ui");
    await s.click("#dgWsBulkSend");
    await sleep(2500);
    const crT = lastCr("DGT_CHECKER", "DG_ASSET");
    check("bulk tags: one proposal on DG_ASSET", crT && crT[1] === "PENDING", crT);

    // ---- column dictionary in bulk
    await s.evaluate((f) => window.dgWorkspace.go("asset", { kind: "lake", key: f }), LAKE);
    await sleep(4000);
    await tab(s, "cols", 800);
    check("asset: 'Sửa hàng loạt' on the column tab", await visible(s, "#dgWsColEdit"));
    await s.click("#dgWsColEdit");
    await sleep(600);
    check("column editor: full width (profile card hidden)", await s.evaluate(() => document.querySelector("#dgWs .ws-abody").classList.contains("wide")));
    await setInput(s, '#dgWs .ws-coled input[data-col="TEN_KV"][data-f="COLUMN_DESC"]', "DGT_UI Tên khu vực");
    await sleep(200);
    check("column editor: change counted", /1 cột đã sửa/.test(await text(s, "#dgWs .ws-dbar")), await text(s, "#dgWs .ws-dbar"));
    await shot(s, "3-columns");
    await s.click("#dgWsColSend");
    await sleep(2500);
    const crC = lastCr("DGT_CHECKER", "DICT_COLUMNS001");
    check("column editor: one proposal on DICT_COLUMNS001", crC && crC[1] === "PENDING", crC);
    await go(s, "inbox", 2500);
    await s.evaluate(() => window.dgWorkspace.openRequest("mine"));
    await sleep(2500);
    const kinds = await text(s, "#dgWs .ws-kinds");
    check("inbox: kinds for quality rules, columns, tier / tags", /Quy tắc chất lượng/.test(kinds) && /Từ điển cột/.test(kinds) && /Hồ sơ & tier/.test(kinds), kinds);
    await s.close();

    // ================================================================ ADMIN: security, audit, organisation
    await go(a, "security", 3500);
    await tab(a, "detect");
    check("ADMIN: PII categories are read-only (no 'Thêm nhóm')", !(await clickText(a, "#dgWs .ws-btn", /Thêm nhóm/)) && (await a.$$("#dgWs .ws-t tr")).length > 5);
    await tab(a, "rls", 800);
    check("ADMIN: RLS policies and their tables shown, without edit buttons", /DEPT_CODE|PHANVUNG_ID/.test(await text(a, "#dgWs .ws-pol-list")) && (await a.$$("#dgWs .ws-pol-i .ws-btn")).length === 0);
    await go(a, "audit", 3500);
    check("audit: timeline with events", (await a.$$("#dgWs .ws-tl-row")).length > 3);
    await clickText(a, "#dgWs .ws-kind", /Quyết định duyệt/);
    await sleep(1500);
    const kindsOk = await a.$$eval("#dgWs .ws-tl-row .top .ws-chip", (x) => x.map((e) => e.textContent));
    check("audit: filter by kind", kindsOk.length > 0 && kindsOk.every((t) => t === "Quyết định"), kindsOk.slice(0, 5));
    check("audit: CSV export", /Xuất CSV/.test(await text(a, "#dgWs .ws-head")));
    await shot(a, "4-audit");
    await go(a, "people", 3000);
    await tab(a, "org", 4000);
    check("org: tree of units", (await a.$$("#dgWs .ws-tree-i")).length > 10);
    await setInput(a, "#dgWs .ws-org-l .ws-sbox input", "Huế", false);
    await sleep(500);
    const flat = await a.$$("#dgWs .ws-tree-i.flat");
    check("org: search finds units", flat.length > 0);
    if (flat.length) { await flat[0].click(); await sleep(500); }
    check("org: unit detail with path and staff", /Nhân sự/.test(await text(a, "#dgWs .ws-org-d")) && !!(await a.$("#dgWs .ws-org-d h2")));
    await shot(a, "5-org");
    check("no page errors", pageErrors.length === 0, pageErrors);
  } catch (e) {
    failed++;
    console.log("FAIL exception " + e.stack);
  } finally {
    await browser.close();
    const restore = colsBefore.map((x) => `cur.execute("UPDATE DICT_COLUMNS001 SET COLUMN_DESC = :d WHERE ROWID = CHARTOROWID(:r)", d=${JSON.stringify(x[1])}, r="${x[0]}")`).join("\n").replace(/=null/g, "=None");
    sql(restore + `
cur.execute("UPDATE DICT_CHANGE_REQUEST SET CR_STATUS = 'CANCELLED' WHERE REQUESTER_ID LIKE 'DGT%' AND CR_STATUS = 'PENDING'")
cur.execute("DELETE FROM DS_DQ_TECHNICAL_RULE WHERE NGUOI_TAO LIKE 'DGT%'")
cur.execute("DELETE FROM DS_DQ_SUMMARY WHERE TABLE_NAME = '${LAKE}' AND RULE_TYPE = 'pattern' AND CHECK_DATE >= SYSTIMESTAMP - INTERVAL '1' DAY")
cur.execute("DELETE FROM DG_DQ_RUN WHERE RUN_BY LIKE 'DGT%'")
cur.execute("DELETE FROM DICT_PII_RULE001 WHERE COLUMN_RULE_NAME LIKE 'DGT_UI%'")
c.commit()`);
    console.log("cleanup done");
    console.log(`\n${passed} passed, ${failed} failed`);
    govPub.quit(); govSub.quit();
    process.exit(failed ? 1 : 0);
  }
})();
