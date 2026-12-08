// Browser test of server-side windows for big tables (dg-grid-window.js) on the STAGING stack.
//   node ops\staging\seed-test-user.js && node ops\e2e\grid_window_ui.js
// "Định nghĩa Bảng - Trường" (ALLTB_DEF_ALLTABLES001, > 1 million rows): bar with the real total, next/previous window
// (different rows, no overlap), a user search goes back to window 1, a small table shows no bar.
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
const admin = JSON.parse(fs.readFileSync("C:\\app_datagov_stage\\test-user.json", "utf8"));
let passed = 0, failed = 0;
const pageErrors = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function check(name, cond, detail) {
  if (cond) { passed++; console.log("PASS " + name); } else { failed++; console.log("FAIL " + name + (detail !== undefined ? "  -> " + JSON.stringify(detail).slice(0, 300) : "")); }
}
const total = +execFileSync(PY, ["-c", "import sys; sys.path.insert(0,r'C:\\app_datagov\\service\\Ora2SrCompiler')\nfrom cli import Config, ora_connect\n" +
  "c=ora_connect(Config()); cur=c.cursor(); cur.execute('SELECT COUNT(*) FROM ALLTB_DEF_ALLTABLES001'); print(cur.fetchone()[0])"], { encoding: "utf8" }).trim();

async function openMenu(page, code) {
  // the classic grid lives behind the workspace ("Lưới nâng cao" / shell "Dữ liệu")
  await page.waitForFunction(() => window.dgWorkspace && window.dgWorkspace.shell, { timeout: 30000 }).catch(() => {});
  await page.evaluate(() => window.dgWorkspace && window.dgWorkspace.shell("catalog"));
  await new Promise((r) => setTimeout(r, 800));
  await page.waitForSelector("#divTreeMenu ." + code, { timeout: 60000 });
  await page.evaluate((c) => document.querySelector("#divTreeMenu ." + c).click(), code);
  await sleep(1500);
  await page.evaluate(() => document.querySelector("#btnTableSearch").click());
}
const firstIds = (page) => page.evaluate(() => (window.gTable ? gTable.getData().slice(0, 3).map((r) => r["0"]) : []));
const waitLoad = (page, prev) => page.waitForFunction((p) => window.gTable && gTable.getDataCount() > 0 && JSON.stringify(gTable.getData().slice(0, 3).map((r) => r["0"])) !== p,
  { timeout: 120000 }, JSON.stringify(prev || [])).catch(() => {});

(async () => {
  const browser = await puppeteer.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", headless: true,
    args: ["--no-sandbox"], defaultViewport: { width: 1440, height: 900 } });
  try {
    const page = await browser.newPage();
    page.on("pageerror", (e) => { pageErrors.push(e.message); console.log("  [pageerror] " + e.message); });
    await page.goto(URL, { waitUntil: "load" });
    await page.type("#inpUser", admin.user);
    await page.type("#inpPassword", admin.password);
    await page.click("#btnSubmit");
    await page.waitForSelector("#MainTabs001", { timeout: 30000 });
    await sleep(3000);
    await openMenu(page, "TableDef");
    await waitLoad(page);
    await page.waitForSelector("#dgGridWindow", { timeout: 60000 }).catch(() => {});
    check("a full 10 000-row load shows the window bar", !!(await page.$("#dgGridWindow")));
    await page.waitForFunction((t) => (document.getElementById("dgGridWindow") || {}).textContent.includes(Number(t).toLocaleString("vi-VN")), { timeout: 60000 }, total).catch(() => {});
    const bar1 = await page.$eval("#dgGridWindow", (e) => e.textContent).catch(() => "");
    check("bar shows the real total from the server (" + total + ")", bar1.includes(total.toLocaleString("vi-VN")) && /1–10\.000/.test(bar1), bar1);
    check("previous disabled on the first window", await page.$eval("#dgGridPrev", (b) => b.disabled).catch(() => false));
    await page.screenshot({ path: path.join(OUT, "window-1.png") });
    const w1 = await firstIds(page);
    await page.click("#dgGridNext");
    await waitLoad(page, w1);
    await sleep(1500);
    const w2 = await firstIds(page);
    const bar2 = await page.$eval("#dgGridWindow", (e) => e.textContent).catch(() => "");
    check("next window: rows 10 001–20 000", /10\.001–20\.000/.test(bar2), bar2);
    check("next window shows other rows", w2.length && JSON.stringify(w2) !== JSON.stringify(w1), [w1, w2]);
    const q = await page.evaluate(() => [gAllArr.TableAction.Paging, gAllArr.TableAction.OrderBy]);
    check("server query uses OFFSET 10000 and a stable order", /OFFSET 10000 ROWS FETCH NEXT 10000/.test(q[0]) && /ORDER BY 1/.test(q[1]), q);
    await page.screenshot({ path: path.join(OUT, "window-2.png") });
    await page.click("#dgGridPrev");
    await waitLoad(page, w2);
    await sleep(1500);
    const w1b = await firstIds(page);
    const w1Ordered = w1b;
    const bar3 = await page.$eval("#dgGridWindow", (e) => e.textContent).catch(() => "");
    check("previous window: back to rows 1–10 000", /1–10\.000/.test(bar3) && !/10\.001/.test(bar3), bar3);
    // window 2 again must give exactly the same rows (ordered windows are stable)
    await page.click("#dgGridNext");
    await waitLoad(page, w1Ordered);
    await sleep(1500);
    check("windows are stable (same rows when coming back)", JSON.stringify(await firstIds(page)) === JSON.stringify(w2), [w2, await firstIds(page)]);
    // a search started by the user goes back to window 1
    await page.evaluate(() => document.querySelector("#btnTableSearch").click());
    await sleep(2000);
    await page.waitForFunction(() => /OFFSET 0 ROWS/.test(gAllArr.TableAction.Paging), { timeout: 30000 }).catch(() => {});
    const p0 = await page.evaluate(() => gAllArr.TableAction.Paging);
    check("a user search starts again at window 1", /OFFSET 0 ROWS FETCH NEXT 10000/.test(p0), p0);
    // a small table: no bar, normal limit
    await openMenu(page, "TableCampaign");
    await sleep(4000);
    check("small table: no window bar", !(await page.$("#dgGridWindow")));
    check("limit restored for the next table", await page.evaluate(() => /OFFSET 0 ROWS FETCH NEXT 10000/.test(gAllArr.TableAction.Paging)));
    check("no JavaScript errors", pageErrors.length === 0, pageErrors);
  } finally {
    await browser.close();
  }
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error("grid_window_ui crashed:", e); process.exit(2); });
