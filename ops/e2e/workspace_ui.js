// Browser test of the workspace v2 (dg-workspace.js) on the STAGING stack.
//   node ops\e2e\workspace_ui.js        (needs: test_fixtures.py create + node ops\staging\seed-test-user.js)
// Covers what users asked for: fast instant search, facets that filter (with live counts), a clean header (no duplicate
// buttons), no ERD / classic grid in the rail, the data tab integrated in the table page (edit in place -> one proposal
// -> approval in the inbox), access requests decided by ADMIN, glossary proposals, notifications, lake asset 360 with
// suggestions, the admin policy page. Rows it creates carry the DGT_WS_ marker and are deleted at the end.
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
const T = "PARATB_CAMPAIGN001";
const MARK = "DGT_WS_UI_" + Date.now().toString(36).toUpperCase();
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
// one shared publisher / subscriber, answers matched by SocketId (a connection per call raced with large messages)
const govPub = new Redis({ port: 6380 }), govSub = new Redis({ port: 6380 });
const govWait = new Map();
let govReady = null;
govSub.on("message", (ch, m) => {
  const i = m.indexOf('"SocketId":"wsu-');
  if (i < 0) return;
  const sid = m.slice(i + 12, m.indexOf('"', i + 12));
  const w = govWait.get(sid);
  if (w) { govWait.delete(sid); try { w(JSON.parse(m).Data); } catch (e) { w({ ok: false, error: String(e) }); } }
});
async function gov(user, op, args) {
  if (!govReady) govReady = govSub.subscribe("SubFrJava");
  await govReady;
  const sid = "wsu-" + Date.now() + "-" + Math.random().toString(36).slice(2);
  const h = { User: user, SocketId: sid, SocketChannel: "DgGov", MyAction: "DG", TableName: "DG_GOV", SpecialMission: "DgGov", SpecialMessage: Object.assign({ op, rid: sid }, args || {}) };
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => { govWait.delete(sid); reject(new Error("timeout " + op)); }, 90000);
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
  page.on("dialog", (d) => d.accept());
  await page.goto(URL, { waitUntil: "load" });
  await page.evaluate((s) => localStorage.setItem("sessionId", s), sid);
  await page.reload({ waitUntil: "load" });
  await page.waitForSelector("#dgWs", { timeout: 40000 });
  await page.waitForSelector("#dgWs .ws-tile", { timeout: 40000 }).catch(() => {});
  await sleep(1500);
  return page;
}
const shot = (p, n) => p.screenshot({ path: path.join(OUT, "ws2-" + n + ".png") });
const text = (p, sel) => p.$eval(sel, (e) => e.textContent).catch(() => "");
const visible = (p, sel) => p.$eval(sel, (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).display !== "none"; }).catch(() => false);
// pages without their own menu item since the 2026-11-25 redesign (glossary, people, ...) are opened through the router
const nav = async (p, page) => {
  const b = await p.$('#dgWs .ws-nav-i[data-page="' + page + '"]');
  if (b) await b.click(); else await p.evaluate((pg) => window.dgWorkspace.go(pg), page);
  await sleep(1200);
};
const rowOf = (campaign) => JSON.parse(sql(`print(json.dumps(one("SELECT ROWIDTOCHAR(ROWID), DESCRIPTION, CREATED_USER FROM ${T} WHERE CAMPAIGN = :c", c="${campaign}")))`));
const lastCr = (user) => JSON.parse(sql(`print(json.dumps(one("SELECT MYID, CR_STATUS, CR_ACTION, TARGET_TABLE, DBMS_LOB.SUBSTR(DIFF_JSON, 3000, 1) FROM DICT_CHANGE_REQUEST WHERE REQUESTER_ID = :u ORDER BY MYID DESC FETCH FIRST 1 ROWS ONLY", u="${user}")))`));
// type into a Tabulator cell: click it, type, Enter
async function editCell(p, rowSel, field, value) {
  const cell = await p.$(rowSel + ' .tabulator-cell[tabulator-field="' + field + '"]');
  if (!cell) return false;
  await cell.click();
  await sleep(250);
  const ed = await p.$(rowSel + ' .tabulator-cell[tabulator-field="' + field + '"] input, ' + rowSel + ' .tabulator-cell[tabulator-field="' + field + '"] textarea');
  if (!ed) return false;
  await ed.evaluate((e) => e.select());
  await p.keyboard.type(value);
  await ed.evaluate((e) => e.blur());                    // leaving the cell commits the edit
  await sleep(250);
  return true;
}

(async () => {
  // requests left PENDING by an interrupted earlier run (e.g. an access request: duplicates are refused by design)
  sql(`cur.execute("UPDATE DICT_CHANGE_REQUEST SET CR_STATUS = 'CANCELLED' WHERE REQUESTER_ID IN ('DGT_MAKER','DGT_CHECKER','DGT_ADMIN','DGT_VIEWER') AND CR_STATUS = 'PENDING'"); c.commit()`);
  // grants left by an earlier run to the empty test role (the server's rights cache forgets them within 60 s)
  sql(`cur.execute("DELETE FROM SECTB_ROLE_PRIVILEGES WHERE ROLE_CODE = 'DGT_ROLE'"); c.commit()`);
  const browser = await puppeteer.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", headless: true,
    args: ["--no-sandbox"], defaultViewport: { width: 1600, height: 1000 } });
  try {
    // ================================================================ maker (VNPT_PARAM)
    const p = await login(browser, "DGT_MAKER");
    check("workspace shown on login", await p.evaluate(() => document.body.classList.contains("dg-ws-on")));
    check("header: duplicate 'SQL Studio' and '✓ Quản trị' buttons are gone", !(await visible(p, "#dgHeaderStudioBtn")) && !(await visible(p, "#dgGovBtn")));
    check("header: one search box + notification bell", (await visible(p, "#dgWsTop input")) && (await visible(p, "#dgWsBell")));
    const railText = await text(p, "#dgWs .ws-nav");
    check("rail: task-oriented (Danh mục, Chất lượng, Bảo mật, Biến), no ERD / classic grid", !/ERD|Lưới dữ liệu|Sơ đồ/.test(railText)
      && /Danh mục/.test(railText) && /Chất lượng/.test(railText) && /Bảo mật/.test(railText) && /Tham số dùng chung/.test(railText) && /Biến đổi dữ liệu/.test(railText)
      && /SQL Workspace/.test(railText) && /Lineage/.test(railText), railText);
    check("menu: Hệ thống group hidden for a non-ADMIN", !(await visible(p, '#dgWs .ws-nav-i[data-page="admin"]')) && !(await visible(p, '#dgWs .ws-nav-i[data-page="people"]')));
    check("shell rail: 'Dữ liệu', 'Sơ đồ', 'Quản trị' removed", await p.evaluate(() => ["catalog", "graph", "admin"].every((w) => {
      const b = document.querySelector('#dgRail .dg-rail-btn[data-ws="' + w + '"]'); return !b || getComputedStyle(b).display === "none"; })));
    check("home: 4 work tiles", (await p.$$("#dgWs .ws-tile")).length === 4);
    await shot(p, "1-home");

    // ---- header search: instant suggestions, accent-insensitive
    await p.click("#dgWsTop input");
    let t0 = Date.now();
    await p.type("#dgWsTop input", "mo ta campaign");
    await p.waitForSelector(".ws-suggest.open .ws-suggest-i", { timeout: 5000 }).catch(() => {});
    const sugMs = Date.now() - t0;
    const sug = await p.$$eval(".ws-suggest.open .ws-suggest-i", (xs) => xs.map((x) => x.textContent));
    check("header search: suggestions while typing, no accents needed (" + sugMs + " ms incl. typing)", sug.some((s) => /Mô tả Campaign/.test(s)), sug);
    await shot(p, "2-suggest");
    await p.keyboard.press("Enter");
    await p.waitForSelector("#dgWs .ws-hit", { timeout: 10000 }).catch(() => {});
    check("Enter -> Khám phá with the query", (await p.$$("#dgWs .ws-hit")).length > 0 && (await p.$eval("#dgWs .ws-sbox-page input", (i) => i.value)) === "mo ta campaign");

    // ---- facets: domain / group filter actually filters, counts follow, fast
    await p.$eval("#dgWs .ws-sbox-page input", (i) => { i.value = ""; i.dispatchEvent(new Event("input")); });
    await sleep(400);
    await p.click('#dgWs .ws-seg-b[data-type="table"]');
    await sleep(300);
    const before = await text(p, "#dgWs .ws-count");
    const grp = await p.$eval('#dgWs .ws-fsec[data-facet="group"] .ws-check', (l) => ({ name: l.querySelector("span").textContent, n: +l.querySelector("em").textContent.replace(/\D/g, "") }));
    t0 = Date.now();
    await p.click('#dgWs .ws-fsec[data-facet="group"] .ws-check input');
    await p.waitForFunction((b) => document.querySelector("#dgWs .ws-count") && document.querySelector("#dgWs .ws-count").textContent !== b, { timeout: 3000 }, before).catch(() => {});
    const facetMs = Date.now() - t0;
    const after = await text(p, "#dgWs .ws-count");
    const groups = await p.$$eval("#dgWs .ws-hit .ws-chip.dom", (xs) => xs.map((x) => x.textContent));
    check("facet 'Nhóm nghiệp vụ' filters the results (" + facetMs + " ms)", +after.replace(/\D/g, "") === grp.n && groups.length > 0 && groups.every((g) => g === grp.name), [before, after, grp, groups.slice(0, 3)]);
    check("facet click answers in < 600 ms", facetMs < 600, facetMs);
    check("active filter shown as a removable chip", /Xóa tất cả/.test(await text(p, "#dgWs .ws-active")));
    await shot(p, "3-facets");
    await p.click('#dgWs .ws-fsec[data-facet="access"] .ws-check:nth-child(2) input').catch(() => {});
    await sleep(300);
    const noAccess = await p.$$eval("#dgWs .ws-hit", (xs) => xs.every((x) => /Cần xin quyền/.test(x.textContent)));
    check("facet 'Cần xin quyền' combines with the group (AND)", noAccess);
    await p.evaluate(() => [...document.querySelectorAll("#dgWs .ws-active .ws-link")].find((b) => /Xóa tất cả/.test(b.textContent)).click());
    await sleep(300);
    check("'Xóa tất cả' clears the filters", +(await text(p, "#dgWs .ws-count")).replace(/\D/g, "") > grp.n);
    await p.click('#dgWs .ws-seg-b[data-type="lake"]');
    await sleep(300);
    check("lake facets: source system + 'needs attention' with counts", !!(await p.$('#dgWs .ws-fsec[data-facet="system"]')) && !!(await p.$('#dgWs .ws-fsec[data-facet="prof"]')));

    // ---- task pages for every user: quality, security, variables
    await nav(p, "quality");
    await p.waitForSelector("#dgWs .ws-p-quality .ws-tile", { timeout: 30000 }).catch(() => {});
    check("Chất lượng: score, rules, by-dimension meters", (await p.$$("#dgWs .ws-p-quality .ws-tile")).length === 4 && (await p.$$("#dgWs .ws-p-quality .ws-meter")).length >= 3);
    await p.click('#dgWs .ws-p-quality .ws-tab[data-tab="rules"]');
    await sleep(400);
    check("Chất lượng: rules list with filters", (await p.$$("#dgWs .ws-p-quality .ws-t tr")).length > 10 && !!(await p.$("#dgWs .ws-p-quality .ws-filters select")));
    await shot(p, "q-quality");
    await nav(p, "security");
    await p.waitForSelector("#dgWs .ws-p-security .ws-tile", { timeout: 30000 }).catch(() => {});
    // 20261125 (v4): overview / sensitive columns / masking policies / compliance report / RLS
    check("Bảo mật: overview, columns, policies, report, RLS tabs", (await p.$$("#dgWs .ws-p-security .ws-tab")).length === 5 && /Che dữ liệu hoạt động thế nào/.test(await text(p, "#dgWs .ws-p-security")));
    await p.click('#dgWs .ws-p-security .ws-tab[data-tab="policies"]');
    await p.waitForSelector("#dgWs .ws-p-security .x-pol", { timeout: 20000 }).catch(() => {});
    check("Bảo mật: masking policies with examples", (await p.$$("#dgWs .ws-p-security .x-pol")).length >= 5 && /→/.test(await text(p, "#dgWs .ws-p-security .x-pol")));
    await shot(p, "q-security");
    await nav(p, "vars");
    await p.waitForSelector("#dgWs .x-vt tr", { timeout: 30000 }).catch(() => {});
    check("Tham số dùng chung: variables with current value and usage", (await p.$$("#dgWs .x-vt tr")).length > 20 && /câu SQL/.test(await text(p, "#dgWs .x-vt")));
    await p.click("#dgWsVarAdd");
    await p.waitForSelector('.ws-modal [data-col="CODE"]', { timeout: 5000 });
    const VARNAME = "DGT_WS_UI" + Date.now().toString(36).toUpperCase();
    await p.type('.ws-modal [data-col="CODE"]', VARNAME.toLowerCase());
    await p.type('.ws-modal [data-col="ORACLE"]', "20261121");
    await p.type('.ws-modal [data-col="STARROCKS"]', "20261121");
    await p.type("#dgWsVarReason", "Kiểm thử giao diện biến");
    await p.click("#dgWsVarSend");
    await sleep(3500);
    const varCrs = JSON.parse(sql(`cur.execute("SELECT COUNT(*) FROM DICT_CHANGE_REQUEST WHERE REQUESTER_ID = 'DGT_MAKER' AND CR_STATUS = 'PENDING' AND TARGET_TABLE IN ('PARTB_STATIC_ALLCODES','PARTB_STATIC_ALLCODES_PRO') AND DBMS_LOB.INSTR(PAYLOAD_JSON, '@@${VARNAME}@@') > 0"); print(json.dumps(cur.fetchone()))`));
    check("Biến: 'Thêm biến' sends two proposals (Oracle + StarRocks), name normalised to @@UPPER@@", varCrs[0] === 2, varCrs);
    sql(`cur.execute("UPDATE DICT_CHANGE_REQUEST SET CR_STATUS = 'CANCELLED' WHERE REQUESTER_ID = 'DGT_MAKER' AND CR_STATUS = 'PENDING' AND TARGET_TABLE IN ('PARTB_STATIC_ALLCODES','PARTB_STATIC_ALLCODES_PRO')"); c.commit()`);
    await shot(p, "q-vars");

    // ---- table page with the data tab (replaces the classic grid)
    await p.evaluate((t) => window.dgWorkspace.go("asset", { kind: "table", key: t }), T);
    await p.waitForSelector("#dgWs .ws-ahead", { timeout: 30000 });
    check("table page: one header, 5 tabs (no separate grid / ERD)", (await p.$$("#dgWs .ws-tabs .ws-tab")).length === 5 && /Dữ liệu/.test(await text(p, "#dgWs .ws-tabs")));
    await p.click('#dgWs .ws-tab[data-tab="rel"]');
    await sleep(500);
    check("Quan hệ tab: lineage diagram + join keys section", !!(await p.$("#dgWs svg.ws-lin rect.me")) && /khóa nối/.test(await text(p, "#dgWs .ws-amain")));
    await p.click('#dgWs .ws-tab[data-tab="data"]');
    await p.waitForSelector("#dgWs .ws-grid-host .tabulator-row", { timeout: 30000 }).catch(() => {});
    const nRows = (await p.$$("#dgWs .ws-grid-host .tabulator-row")).length;
    check("data tab: server-paged rows", nRows > 0 && nRows <= 25, nRows);
    await shot(p, "4-data");
    // filter in the header row
    await p.type('#dgWs .tabulator-col[tabulator-field="CAMPAIGN"] .tabulator-header-filter input', "zzq_no_such");
    await sleep(1500);
    check("data tab: column filter goes to the server", (await p.$$("#dgWs .ws-grid-host .tabulator-row")).length === 0);
    await p.$eval('#dgWs .tabulator-col[tabulator-field="CAMPAIGN"] .tabulator-header-filter input', (i) => { i.value = ""; i.dispatchEvent(new Event("keyup")); i.dispatchEvent(new Event("input")); });
    await sleep(1500);
    // ---- insert a row in place -> review -> send
    await p.click("#dgWsDataEdit");
    await sleep(500);
    check("edit mode: banner + add / delete tools", (await visible(p, "#dgWsDataAdd")) && /Đang soạn đề xuất/.test(await text(p, "#dgWs .ws-dnote")));
    await p.click("#dgWsDataAdd");
    await sleep(600);
    const newRow = "#dgWs .ws-grid-host .tabulator-row.ws-row-new";
    const typed = (await editCell(p, newRow, "CAMPAIGN", MARK)) && (await editCell(p, newRow, "DESCRIPTION", "ui insert"));
    check("new row: cells editable in the grid", typed);
    await sleep(300);
    check("draft bar counts the new row", /1 dòng thêm/.test(await text(p, "#dgWsDraftBar")), await text(p, "#dgWsDraftBar"));
    await shot(p, "5-draft");
    await p.click("#dgWsDraftReview");
    await p.waitForSelector("#dgWsDraftReason", { timeout: 5000 }).catch(async () => {
      await shot(p, "5-draft-noreview");
      console.log("  toasts: " + (await p.$$eval("#toast-container .toast", (xs) => xs.map((x) => x.textContent)).catch(() => [])));
      console.log("  new row: " + (await text(p, "#dgWs .ws-grid-host .tabulator-row.ws-row-new")));
    });
    check("review dialog lists the new row", /Thêm dòng mới/.test(await text(p, ".ws-modal")) && (await text(p, ".ws-modal")).includes(MARK));
    await p.type("#dgWsDraftReason", "Kiểm thử giao diện: thêm dòng");
    await shot(p, "6-review");
    await p.click("#dgWsDraftSubmit");
    await sleep(2500);
    let cr = lastCr("DGT_MAKER");
    check("insert proposal created (PENDING, INSERT on the table)", cr && cr[1] === "PENDING" && cr[3] === T && String(cr[4]).includes(MARK), cr);
    check("nothing written before approval", rowOf(MARK) === null);
    const insId = cr ? cr[0] : 0;

    // ================================================================ checker (VNPT_STEWARD): bell -> inbox -> approve
    const c = await login(browser, "DGT_CHECKER");
    await sleep(1500);
    const bellN = +(await text(c, "#dgWsBellN") || "0");
    check("checker: bell shows unread notifications", bellN > 0, bellN);
    await c.click("#dgWsBell");
    await c.waitForSelector(".ws-notif .ws-notif-i", { timeout: 10000 }).catch(() => {});
    check("notification for the new request", (await text(c, ".ws-notif")).includes("#" + insId));
    await shot(c, "7-bell");
    await c.evaluate((id) => { [...document.querySelectorAll(".ws-notif .ws-notif-i")].find((x) => x.textContent.includes("#" + id)).click(); }, insId);
    await c.waitForSelector("#dgWs .ws-inbox-d .dg-gov-diff", { timeout: 20000 }).catch(() => {});
    check("notification opens the request in Phê duyệt", +(await c.$eval("#dgWs .ws-inbox-i.on", (x) => x.getAttribute("data-id")).catch(() => 0)) === insId);
    await shot(c, "8-inbox");
    await c.evaluate(() => [...document.querySelectorAll("#dgWs .ws-inbox-d .dg-gov-btn.ok")].find((b) => /Duyệt/.test(b.textContent)).click());
    await sleep(3500);
    const row = rowOf(MARK);
    check("approved from the inbox -> row inserted by the maker", row && row[1] === "ui insert" && row[2] === "DGT_MAKER", row);

    // ================================================================ maker: edit the row in place, then delete it
    await p.evaluate(() => window.dgWorkspace.go("home"));
    await sleep(800);
    await p.evaluate((t) => { window.dgWorkspace.state.tab = "ov"; window.dgWorkspace.go("asset", { kind: "table", key: t }); }, T);
    await p.waitForSelector("#dgWsEdit", { timeout: 30000 });
    await p.click("#dgWsEdit");                                   // header "Sửa dữ liệu" opens the data tab in edit mode
    await p.waitForSelector("#dgWs .ws-grid-host.editing .tabulator-row", { timeout: 30000 }).catch(() => {});
    check("header 'Sửa dữ liệu' opens the data tab in edit mode", !!(await p.$("#dgWs .ws-grid-host.editing")));
    await p.type('#dgWs .tabulator-col[tabulator-field="CAMPAIGN"] .tabulator-header-filter input', MARK);
    await sleep(1800);
    const mine = "#dgWs .ws-grid-host .tabulator-row";
    check("filtered to the inserted row", (await p.$$(mine)).length === 1);
    const edited = await editCell(p, mine, "DESCRIPTION", "ui update");
    await sleep(300);
    const chg = !!(await p.$(mine + " .tabulator-cell.ws-chg"));
    if (!chg) {
      await shot(p, "5c-update-nochange");
      console.log("  edited=" + edited + " draft=" + JSON.stringify(await p.evaluate(() => { const d = window.dgWorkspace.state.draft; return d && { on: d.on, upd: d.upd, orig: d.orig }; })));
      console.log("  row: " + (await text(p, mine)));
    }
    check("edited cell marked as changed", chg);
    await p.click("#dgWsDraftReview");
    await p.waitForSelector("#dgWsDraftReason", { timeout: 5000 });
    check("review shows before -> after", /ui insert/.test(await text(p, ".ws-modal td.old")) && /ui update/.test(await text(p, ".ws-modal td.new")));
    await p.type("#dgWsDraftReason", "Kiểm thử giao diện: sửa mô tả");
    await p.click("#dgWsDraftSubmit");
    await sleep(2500);
    cr = lastCr("DGT_MAKER");
    check("update proposal created", cr && cr[1] === "PENDING" && String(cr[4]).includes("ui update"), cr);
    let r = await gov("DGT_CHECKER", "decide", { id: cr[0], decision: "APPROVE" });
    check("update approved -> value changed", r.ok && rowOf(MARK)[1] === "ui update", [r, rowOf(MARK)]);
    await sleep(500);
    await p.click('#dgWs .ws-data .ws-dtools .ws-btn-icon');      // reload
    await sleep(1800);
    check("after sending, the grid is back in view mode", !(await p.$("#dgWs .ws-grid-host.editing")));
    await p.click("#dgWsDataEdit");
    await sleep(400);
    await p.click(mine + ' .tabulator-cell[tabulator-field="_sel"]');
    await sleep(200);
    await p.click("#dgWsDataDel");
    await sleep(300);
    check("deleted row struck through", !!(await p.$("#dgWs .tabulator-row.ws-row-del")));
    await p.click("#dgWsDraftReview");
    await p.waitForSelector("#dgWsDraftReason", { timeout: 5000 });
    await p.type("#dgWsDraftReason", "Kiểm thử giao diện: dọn dòng thử");
    await p.click("#dgWsDraftSubmit");
    await sleep(2500);
    cr = lastCr("DGT_MAKER");
    r = await gov("DGT_CHECKER", "decide", { id: cr[0], decision: "APPROVE" });
    check("delete proposal approved -> row gone", r.ok && cr[2] === "UPDATE" && rowOf(MARK) === null, [cr && cr.slice(0, 3), r]);
    await p.click("#dgWsBell");
    await p.waitForFunction((id) => document.querySelector(".ws-notif") && document.querySelector(".ws-notif").textContent.includes("#" + id + " đã"), { timeout: 10000 }, insId).catch(() => {});
    check("maker notified of the decisions", (await text(p, ".ws-notif")).includes("#" + insId) && /đã được duyệt/.test(await text(p, ".ws-notif")));
    await p.click("#dgWsBell");

    // ---- access request: DGT_VIEWER (empty test role DGT_ROLE) asks for the campaign table; approval grants that role only
    const v = await login(browser, "DGT_VIEWER");
    const locked = { table: T };
    await v.evaluate((t) => window.dgWorkspace.go("asset", { kind: "table", key: t }), T);
    await v.waitForSelector("#dgWsAccessReason", { timeout: 30000 });
    check("table outside the role: locked page with level choice and 'Gửi yêu cầu quyền'",
      /chưa nằm trong quyền/.test(await text(v, "#dgWs .ws-lock")) && (await v.$$('#dgWs input[name="dgWsAccessLevel"]')).length === 2 && !(await v.$("#dgWsProfileEdit")));
    await v.click('#dgWs input[name="dgWsAccessLevel"][value="view"]');
    await v.type("#dgWsAccessReason", "Cần đối soát số liệu (kiểm thử giao diện)");
    await v.click("#dgWsAccessSend");
    await sleep(2500);
    cr = lastCr("DGT_VIEWER");
    check("access request created (ACCESS)", cr && cr[2] === "ACCESS" && cr[1] === "PENDING" && cr[3] === T, cr);
    await shot(v, "9-access");
    const accId = cr ? cr[0] : 0;

    // ---- glossary: propose a new term from the page
    await nav(p, "glossary");
    await p.waitForSelector("#dgWs .ws-glo-i", { timeout: 30000 });
    t0 = Date.now();
    await p.type("#dgWs .ws-glo .ws-glo-l, #dgWs .ws-xbar input", "").catch(() => {});
    await p.click("#dgWsTermAdd");
    await p.waitForSelector('.ws-modal [data-col="GLOSSARY_NAME"]', { timeout: 5000 });
    await p.type('.ws-modal [data-col="GLOSSARY_NAME"]', MARK + "_TERM");
    await p.type('.ws-modal [data-col="GLOSSARY_DESC"]', "Định nghĩa kiểm thử giao diện");
    await p.type("#dgWsTermReason", "Kiểm thử giao diện");
    await shot(p, "10-term-form");
    await p.click("#dgWsTermSubmit");
    await sleep(2500);
    cr = lastCr("DGT_MAKER");
    check("glossary: new-term proposal created", cr && cr[1] === "PENDING" && cr[3] === "TBL_BUSINESS_GLOSSARY" && String(cr[4]).includes(MARK), cr);
    r = await gov("DGT_CHECKER", "decide", { id: cr[0], decision: "APPROVE" });
    const term = JSON.parse(sql(`print(json.dumps(one("SELECT ROWIDTOCHAR(ROWID), MYSTATUS FROM TBL_BUSINESS_GLOSSARY WHERE GLOSSARY_NAME = :n", n="${MARK}_TERM")))`));
    check("glossary: term created after approval (status Nháp)", r.ok && term && term[1] === "DRAFT", [r, term]);
    await p.evaluate(() => window.dgWorkspace.index());
    await p.evaluate(() => { window.dgWorkspace.state.gloQ = ""; });
    await sleep(500);
    // open the term detail and propose publication
    await p.evaluate((rid) => window.dgWorkspace.go("glossary", rid), term && term[0]);
    await p.waitForSelector("#dgWsTermPublish", { timeout: 20000 }).catch(() => {});
    check("term detail with 'Đề xuất sửa' / 'Đề xuất công bố'", !!(await p.$("#dgWsTermEdit")) && !!(await p.$("#dgWsTermPublish")));
    await shot(p, "11-term");
    await p.click("#dgWsTermPublish");
    await p.waitForSelector(".ws-modal .ws-btn.pri", { timeout: 5000 });
    await p.click(".ws-modal .ws-btn.pri");
    await sleep(2500);
    cr = lastCr("DGT_MAKER");
    check("glossary: publication proposal (MYSTATUS -> PUBLISH)", cr && cr[1] === "PENDING" && String(cr[4]).includes("PUBLISH"), cr);
    await gov("DGT_CHECKER", "decide", { id: cr[0], decision: "REJECT", comment: "kiểm thử" });

    // ---- lake asset: 360 page, suggestion pre-fills the profile form
    const bare = JSON.parse(sql(`print(json.dumps(one("SELECT ASSET_FQN FROM VW_DG_ASSET_SCORECARD WHERE SOURCE_SYSTEM <> 'DATAGOV' AND DESCRIPTION IS NULL AND COLS_TOTAL > 0 FETCH FIRST 1 ROWS ONLY")))`));
    await p.evaluate((f) => window.dgWorkspace.go("asset", { kind: "lake", key: f }), bare[0]);
    await p.waitForSelector("#dgWs .ws-ahead", { timeout: 30000 });
    await p.waitForSelector('#dgWs .ws-sug [data-sug="Gợi ý mô tả"]', { timeout: 15000 }).catch(() => {});
    check("lake asset: description suggestion offered", !!(await p.$('#dgWs .ws-sug [data-sug="Gợi ý mô tả"]')));
    await shot(p, "12-lake");
    await p.click('#dgWs .ws-sug [data-sug="Gợi ý mô tả"]');
    await p.waitForSelector('.ws-modal [data-col="DESCRIPTION"]', { timeout: 15000 }).catch(() => {});
    const pre = await p.$eval('.ws-modal [data-col="DESCRIPTION"]', (i) => i.value).catch(() => "");
    check("'Dùng gợi ý' opens the profile form pre-filled", pre.length > 10, pre);
    await p.keyboard.press("Escape");
    await p.click('#dgWs .ws-tab[data-tab="cols"]');
    await sleep(400);
    check("lake asset: columns from the dictionary", (await p.$$("#dgWs .ws-amain .ws-t tr")).length > 2);

    // ================================================================ ADMIN: access request in the inbox, policy page
    const a = await login(browser, "DGT_ADMIN");
    check("ADMIN: Quản trị in the rail", await visible(a, '#dgWs .ws-nav-i[data-page="admin"]'));
    await a.evaluate((id) => window.dgWorkspace.openRequest("inbox", id), accId);
    await a.waitForSelector("#dgWs .ws-inbox-d .dg-gov-diff", { timeout: 20000 }).catch(() => {});
    check("ADMIN inbox: the access request with its 'Xin quyền' kind", /Xin quyền/.test(await text(a, "#dgWs .ws-kinds")) && (await text(a, "#dgWs .ws-inbox-d")).includes(locked.table));
    await a.evaluate(() => [...document.querySelectorAll("#dgWs .ws-inbox-d .dg-gov-btn.ok")].find((b) => /Duyệt/.test(b.textContent)).click());
    await sleep(3000);
    r = await gov("DGT_ADMIN", "get", { id: accId });
    check("access request approved by ADMIN", r.ok && r.data.status === "APPLIED", r.data && r.data.status);
    // the requester's page notices the grant (bell poll) and opens the table; forced here instead of waiting 45 s
    await v.evaluate(() => window.dgWorkspace.index());
    await v.evaluate((t) => window.dgWorkspace.go("asset", { kind: "table", key: t }), T);
    await v.waitForSelector("#dgWs .ws-tabs", { timeout: 30000 }).catch(() => {});
    await sleep(800);
    const vIdx = await gov("DGT_VIEWER", "index");
    check("after approval the requester has the table (index + page)", vIdx.data.tables.find((x) => x.table === T).access === true && !!(await v.$('#dgWs .ws-tab[data-tab="data"]')));
    await nav(a, "admin");
    await a.waitForSelector('#dgWs .x-admin-i[data-sec="policy"]', { timeout: 20000 }).catch(() => {});
    await a.click('#dgWs .x-admin-i[data-sec="policy"]').catch(() => {});
    await a.waitForSelector("#dgWs .ws-pol .dg-gov-policy", { timeout: 20000 }).catch(() => {});
    check("Cài đặt: policy (approval, rights, emergency, notifications, AI)",
      /Phê duyệt mặc định/.test(await text(a, "#dgWs .ws-pol")) && /email và Teams/.test(await text(a, "#dgWs .ws-pol")) && /Gợi ý mô tả bằng AI/.test(await text(a, "#dgWs .ws-pol")));
    await shot(a, "13-admin");
    // ---- Người dùng & phân quyền (ADMIN)
    await nav(a, "people");
    await a.waitForSelector("#dgWs .ws-p-people .ws-t tr", { timeout: 30000 }).catch(() => {});
    // the users table is paged since 2026-11-26 (page size 25-100): rows > 20 and the test account reachable by search
    check("Người dùng: accounts with role, status and actions", (await a.$$("#dgWs .ws-p-people .ws-t tr")).length > 20);
    await a.click('#dgWs .x-admin-i[data-sec="roles"]');
    await a.waitForSelector('#dgWs .x-role-i[data-role="VNPT_PARAM"]', { timeout: 15000 });
    await a.click('#dgWs .x-role-i[data-role="VNPT_PARAM"]');
    await a.waitForSelector("#dgWs .x-mods .x-mod", { timeout: 20000 }).catch(() => {});
    check("Vai trò & phân quyền: menus with switches, features", (await a.$$("#dgWs .x-mods .x-mod")).length >= 9 && (await a.$$("#dgWs .x-feat")).length >= 3);
    await shot(a, "q-roles");
    await a.click('#dgWs .x-admin-i[data-sec="users"]');
    await a.waitForSelector('#dgWs button[data-user="DGT_VIEWER"]', { timeout: 20000 }).catch(() => {});
    await sleep(500);
    await a.evaluate(() => document.querySelector('#dgWs button[data-user="DGT_VIEWER"]').click());
    await a.waitForSelector("#dgWsConfirmReason", { timeout: 5000 });
    await a.type("#dgWsConfirmReason", "Kiểm thử khóa tài khoản");
    await a.click("#dgWsConfirmSend");
    await sleep(3000);
    const lockCr = JSON.parse(sql(`print(json.dumps(one("SELECT CR_STATUS, TARGET_TABLE, DBMS_LOB.SUBSTR(DIFF_JSON, 2000, 1) FROM DICT_CHANGE_REQUEST WHERE REQUESTER_ID = 'DGT_ADMIN' ORDER BY MYID DESC FETCH FIRST 1 ROWS ONLY")))`));
    check("Người dùng: 'Khóa' creates an account proposal (status Disable)", lockCr && lockCr[0] === "PENDING" && lockCr[1] === "SECTB_USER_DEF" && /Disable/.test(lockCr[2]), lockCr);
    sql(`cur.execute("UPDATE DICT_CHANGE_REQUEST SET CR_STATUS = 'CANCELLED' WHERE REQUESTER_ID = 'DGT_ADMIN' AND CR_STATUS = 'PENDING' AND TARGET_TABLE = 'SECTB_USER_DEF'"); c.commit()`);
    r = await gov("DGT_ADMIN", "setPolicy", { teamsWebhook: "http://not-https.example/x" });
    check("Teams webhook must be https", !r.ok, r);

    // ---- since 2026-11-25 the transform screen lives inside the workspace: its menu opens the list of models
    await nav(a, "studio");
    await a.waitForSelector("#dgWs .ws-p-studio .x-filters", { timeout: 20000 }).catch(() => {});
    check("Biến đổi dữ liệu: list of models inside the workspace", await a.evaluate(() => document.body.classList.contains("dg-ws-on")) && !!(await a.$("#dgWs .ws-p-studio .x-filters")));
    check("bell stays available", await visible(a, "#dgWsBell"));
    await nav(a, "home");
    check("'Trang chủ' is back", !!(await a.$("#dgWs .ws-p-home")));
    // known legacy limit: RealizeStandard001.js reads the role's menu object, which an empty role (test role DGT_ROLE) does not have
    const realErrors = pageErrors.filter((e) => !/^DGT_VIEWER: .*MenuObj/.test(e));
    check("no JavaScript errors (legacy menu error of the empty test role excluded)", realErrors.length === 0, pageErrors);
  } finally {
    await browser.close();
    govPub.disconnect(); govSub.disconnect();
    sql(`cur.execute("DELETE FROM ${T} WHERE CAMPAIGN = :c", c="${MARK}"); cur.execute("DELETE FROM TBL_BUSINESS_GLOSSARY WHERE GLOSSARY_NAME = :n", n="${MARK}_TERM"); c.commit()`);
  }
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error("workspace_ui crashed:", e); process.exit(2); });
