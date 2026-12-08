// Browser test of the asset profile on the workspace asset page (STAGING; two real sessions, the real form in its dialog).
//   node ops\staging\seed-test-user.js && node ops\e2e\asset_ui.js
// DGT_MAKER finds a scratch asset, proposes owner/classification/description through the form -> held, DB unchanged;
// DGT_CHECKER approves it from the inbox -> DB changed, card score goes up. The scratch card is removed afterwards.
"use strict";
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { execFileSync } = require("child_process");
const puppeteer = require("puppeteer-core");
const Redis = require(path.join("C:\\app_datagov_stage", "node_modules", "ioredis"));

const URL = "http://127.0.0.1:8081";
const FQN = "DGT_ASSET_UI";
const OUT = path.join(__dirname, "out");
const PY = "C:\\app_datagov\\service\\PubSubLineage\\venv31317\\Scripts\\python.exe";
const users = JSON.parse(fs.readFileSync("C:\\app_datagov_stage\\test-users.json", "utf8"));
let passed = 0, failed = 0;
const pageErrors = [];
function check(name, cond, detail) {
  if (cond) { passed++; console.log("PASS " + name); } else { failed++; console.log("FAIL " + name + (detail !== undefined ? "  -> " + JSON.stringify(detail).slice(0, 300) : "")); }
}
function sql(code) {
  const script = "import sys,json; sys.path.insert(0,r'C:\\app_datagov\\service\\Ora2SrCompiler')\nfrom cli import Config, ora_connect\n" +
    "c=ora_connect(Config()); cur=c.cursor()\n" + code;
  return execFileSync(PY, ["-c", script], { encoding: "utf8" }).trim();
}
const cardRow = () => JSON.parse(sql(`cur.execute("SELECT DESCRIPTION, DATA_OWNER, DATA_CATEGORY, UPDATED_USER FROM DG_ASSET WHERE ASSET_FQN = :f", f="${FQN}"); print(json.dumps(cur.fetchone()))`));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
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
  await page.waitForSelector("#dgWs .ws-tile", { timeout: 30000 });
  await sleep(1500);
  return page;
}
async function toast(page, re, ms) {
  return page.waitForFunction((src) => {
    const t = [...document.querySelectorAll("#toast-container .toast")].map((x) => x.textContent).join(" | ");
    return new RegExp(src).test(t) ? t : false;
  }, { timeout: ms || 30000 }, re.source).then((h) => h.jsonValue()).catch(() => null);
}
async function openAsset(page, q) {
  // Khám phá -> "Bảng lake & view" -> the asset page (the drawer is no longer the entry point)
  await page.evaluate(() => window.dgWorkspace.go("explore"));
  await page.waitForSelector("#dgWs .ws-sbox-page input", { timeout: 20000 });
  await page.click('#dgWs .ws-seg-b[data-type="lake"]');
  await page.type("#dgWs .ws-sbox-page input", q);
  const hit = await page.waitForSelector('#dgWs .ws-hit[data-key="' + q + '"]', { timeout: 30000 }).then(() => true).catch(() => false);
  if (!hit) return false;
  await page.click('#dgWs .ws-hit[data-key="' + q + '"]');
  return page.waitForSelector("#dgWs .ws-prof .ws-ring", { timeout: 30000 }).then(() => true).catch(() => false);
}
const ring = (page) => page.$eval("#dgWs .ws-prof .ws-ring b", (b) => parseInt(b.textContent, 10));

(async () => {
  sql(`cur.execute("DELETE FROM DG_ASSET WHERE ASSET_FQN = :f", f="${FQN}"); cur.execute("INSERT INTO DG_ASSET (ASSET_FQN, ASSET_TYPE, DESCRIPTION, LIFECYCLE, CREATED_USER, UPDATED_USER) VALUES (:f, 'TABLE', 'mo ta cu', 'DRAFT', 'ASSET_UI_TEST', 'ASSET_UI_TEST')", f="${FQN}"); c.commit()`);
  const newDesc = "Bang kiem thu giao dien ho so " + Date.now();
  const browser = await puppeteer.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", headless: true,
    args: ["--no-sandbox"], defaultViewport: { width: 1440, height: 900 } });
  try {
    // ---------------- maker
    const maker = await login(browser, "DGT_MAKER");
    check("maker finds the asset in Khám phá and opens its page", await openAsset(maker, FQN));
    const missing = await maker.$$eval("#dgWs .ws-prof .ws-chip.warn", (c) => c.map((x) => x.textContent));
    check("profile card lists what is missing", missing.includes("Chủ sở hữu") && missing.includes("Công bố / chứng nhận"), missing);
    const before = await ring(maker);
    await maker.screenshot({ path: path.join(OUT, "asset-2-card.png") });
    await maker.click("#dgWsLakeEdit");
    await maker.waitForSelector('.ws-modal .dg-gov-form [data-col="DESCRIPTION"]', { timeout: 15000 });
    await maker.evaluate((d) => {
      const set = (col, v) => { const i = document.querySelector('.ws-modal .dg-gov-form [data-col="' + col + '"]'); i.value = v; };
      set("DESCRIPTION", d);
      set("DATA_OWNER", "DGT_CHECKER");
      set("DATA_CATEGORY", "OTHER");
      document.getElementById("dgAssetReason").value = "Bo sung chu so huu va phan loai";
    }, newDesc);
    await maker.screenshot({ path: path.join(OUT, "asset-3-form.png") });
    await maker.click("#dgAssetSubmit");
    const t1 = await toast(maker, /Đã gửi duyệt/);
    check("maker gets 'Đã gửi duyệt'", !!t1, t1);
    await maker.waitForSelector("#dgWs .ws-prof .ws-link.block", { timeout: 20000 }).catch(() => {});
    check("page reloads and the profile shows the open request", /DGT_MAKER/.test(await maker.$eval("#dgWs .ws-prof", (e) => e.textContent).catch(() => "")) && !!(await maker.$("#dgWs .ws-prof .ws-link.block")));
    check("form closed after sending", !(await maker.$(".ws-modal")));
    check("database unchanged while pending", cardRow()[0] === "mo ta cu", cardRow());

    // ---------------- checker
    const checker = await login(browser, "DGT_CHECKER");
    await checker.evaluate(() => window.dgWorkspace.go("inbox"));
    await checker.waitForSelector("#dgWs .ws-inbox-i", { timeout: 20000 }).catch(() => {});
    const opened = await checker.evaluate((f) => {
      const it = [...document.querySelectorAll("#dgWs .ws-inbox-i")].find((x) => x.textContent.includes("Hồ sơ tài sản · " + f));
      if (it) it.click();
      return !!it;
    }, FQN);
    check("checker inbox shows the card change", opened);
    await checker.waitForSelector("#dgWs .ws-inbox-d .dg-gov-diff-t", { timeout: 15000 }).catch(() => {});
    const diff = await checker.$eval("#dgWs .ws-inbox-d .dg-gov-diff", (e) => e.textContent).catch(() => "");
    check("diff in business words", diff.includes("Mô tả") && diff.includes(newDesc) && diff.includes("Chủ sở hữu dữ liệu"), diff.slice(0, 200));
    await checker.screenshot({ path: path.join(OUT, "asset-4-checker-diff.png") });
    await checker.evaluate(() => [...document.querySelectorAll("#dgWs .ws-inbox-d .dg-gov-btn.ok")].find((b) => /Duyệt/.test(b.textContent)).click());
    const t2 = await toast(checker, /Đã duyệt|Áp dụng lỗi/, 60000);
    check("checker gets 'Đã duyệt'", t2 && /Đã duyệt/.test(t2), t2);
    const row = cardRow();
    check("database updated after approval", row[0] === newDesc && row[1] === "DGT_CHECKER" && row[2] === "OTHER" && row[3] === "DGT_MAKER", row);
    check("checker opens the updated asset page", await openAsset(checker, FQN));
    const after = await ring(checker);
    const prof = await checker.$eval("#dgWs .ws-prof", (e) => e.textContent);
    check("score went up, owner shown", after > before && prof.includes("DGT_CHECKER"), [before, after]);
    check("description shown on the page", (await checker.$eval("#dgWs .ws-amain", (e) => e.textContent)).includes(newDesc));
    await checker.screenshot({ path: path.join(OUT, "asset-5-after.png") });
    check("no JavaScript errors", pageErrors.length === 0, pageErrors);
  } finally {
    await browser.close();
    sql(`cur.execute("UPDATE DICT_CHANGE_REQUEST SET CR_STATUS = 'CANCELLED' WHERE TARGET_TABLE = 'DG_ASSET' AND TARGET_OBJECT_ID = :f AND CR_STATUS = 'PENDING'", f="${FQN}"); cur.execute("DELETE FROM DG_ASSET WHERE ASSET_FQN = :f", f="${FQN}"); c.commit(); print('cleaned')`);
    console.log("cleanup: scratch card removed");
  }
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error("asset_ui crashed:", e); process.exit(2); });
