// Browser smoke test of the DataGov web UI (run against the staging stack, never with real user accounts).
//   node ops\e2e\smoke.js [--url http://127.0.0.1:8081] [--creds C:\app_datagov_stage\test-user.json]
//                         [--name label] [--menus N]  (open the first N table menus after login)
// Reports: console errors, uncaught page errors, failed requests, HTTP >= 400, bytes on the wire, timings;
// screenshots + JSON in ops\e2e\out\<label>-*.
"use strict";
const fs = require("fs");
const path = require("path");
const puppeteer = require("puppeteer-core");

const arg = (k, d) => {
  const i = process.argv.indexOf("--" + k);
  return i > 0 ? process.argv[i + 1] : d;
};
const URL = arg("url", "http://127.0.0.1:8081");
const CREDS = arg("creds", "C:\\app_datagov_stage\\test-user.json");
const NAME = arg("name", "smoke");
const MENUS = parseInt(arg("menus", "0"), 10);
const OUT = path.join(__dirname, "out");
const CHROME = process.env.CHROME || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
fs.mkdirSync(OUT, { recursive: true });

(async () => {
  const creds = JSON.parse(fs.readFileSync(CREDS, "utf8"));
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: true,
    args: ["--no-sandbox", "--disable-gpu", "--window-size=1440,900"],
    defaultViewport: { width: 1440, height: 900 },
  });
  const page = await browser.newPage();
  const report = { name: NAME, url: URL, consoleErrors: [], pageErrors: [], failedRequests: [], httpErrors: [], steps: {} };
  report.jqMigrate = [];
  page.on("console", (m) => {
    if (m.type() === "error") report.consoleErrors.push(m.text().slice(0, 300));
    else if (m.type() === "warn" || m.type() === "warning") {
      const t = m.text();
      if (t.indexOf("JQMIGRATE") >= 0 && report.jqMigrate.indexOf(t) < 0) report.jqMigrate.push(t.slice(0, 200));
    }
  });
  page.on("pageerror", (e) => report.pageErrors.push(String(e && e.message).slice(0, 300)));
  page.on("requestfailed", (r) => report.failedRequests.push(r.url() + " " + (r.failure() && r.failure().errorText)));
  page.on("response", (r) => {
    if (r.status() >= 400) report.httpErrors.push(r.status() + " " + r.url());
  });
  const cdp = await page.target().createCDPSession();
  await cdp.send("Network.enable");
  let bytes = 0, requests = 0;
  cdp.on("Network.loadingFinished", (e) => { bytes += e.encodedDataLength; requests++; });
  let wsFrames = 0, wsBytes = 0;
  cdp.on("Network.webSocketFrameReceived", (e) => { wsFrames++; wsBytes += (e.response.payloadData || "").length; });

  const t0 = Date.now();
  await page.goto(URL, { waitUntil: "load", timeout: 120000 });
  report.steps.loginPageLoadMs = Date.now() - t0;
  report.steps.loginPageRequests = requests;
  report.steps.loginPageKB = Math.round(bytes / 1024);
  await page.screenshot({ path: path.join(OUT, NAME + "-1-login.png") });
  if (process.argv.includes("--noLogin")) {
    // production check without any account: the page, its scripts and the socket must load cleanly
    await new Promise((r) => setTimeout(r, 2000));
    report.steps.socketConnected = await page.evaluate(() => typeof socket !== "undefined" && !!socket.connected).catch(() => false);
    report.totals = { requests, KB: Math.round(bytes / 1024) };
    fs.writeFileSync(path.join(OUT, NAME + "-report.json"), JSON.stringify(report, null, 2));
    console.log(JSON.stringify({ steps: report.steps, consoleErrors: report.consoleErrors, pageErrors: report.pageErrors,
      failedRequests: report.failedRequests, httpErrors: report.httpErrors }, null, 2));
    await browser.close();
    process.exit(report.pageErrors.length === 0 && report.failedRequests.length === 0 ? 0 : 1);
  }

  await page.type("#inpUser", creds.user);
  await page.type("#inpPassword", creds.password);
  const t1 = Date.now();
  await page.click("#btnSubmit");
  try {
    await page.waitForSelector("#MainTabs001", { timeout: 30000 });
    await page.waitForFunction(() => document.querySelector("#lblUserName") && document.querySelector("#lblUserName").textContent.trim().length > 0, { timeout: 15000 }).catch(() => {});
    report.steps.loginMs = Date.now() - t1;
    report.steps.loggedIn = true;
  } catch (e) {
    report.steps.loggedIn = false;
    report.steps.loginError = e.message;
  }
  await new Promise((r) => setTimeout(r, 3000)); // menus/metadata arrive over the socket
  report.steps.userLabel = await page.$eval("#lblUserName", (e) => e.textContent.trim()).catch(() => null);
  report.steps.wsFramesAfterLogin = wsFrames;
  report.steps.wsKBAfterLogin = Math.round(wsBytes / 1024);
  report.steps.menuItems = await page.$$eval("#sidebar a, #sidebar li", (els) => els.length).catch(() => 0);
  await page.screenshot({ path: path.join(OUT, NAME + "-2-main.png") });

  if (process.argv.includes("--palette") && report.steps.loggedIn) {
    // Ctrl+K: open, type without accents, Enter must open the first match through the normal menu handler
    const p = { button: await page.$("#dgPaletteBtn").then((b) => !!b) };
    await page.keyboard.down("Control"); await page.keyboard.press("KeyK"); await page.keyboard.up("Control");
    p.opened = await page.waitForSelector(".dg-palette input", { timeout: 3000 }).then(() => true).catch(() => false);
    if (p.opened) {
      await page.type(".dg-palette input", "mo ta bang");
      await new Promise((r) => setTimeout(r, 300));
      p.results = await page.$$eval(".dg-palette .dg-pal-item", (e) => e.map((x) => x.textContent.trim()).slice(0, 3));
      const titleBefore = await page.$eval("#divTableName001", (e) => e.textContent.trim()).catch(() => "");
      await page.keyboard.press("Enter");
      await new Promise((r) => setTimeout(r, 1500));
      p.closed = !(await page.$(".dg-palette"));
      p.titleBefore = titleBefore;
      p.titleAfter = await page.$eval("#divTableName001", (e) => e.textContent.trim()).catch(() => "");
      await page.screenshot({ path: path.join(OUT, NAME + "-4-palette-opened.png") });
      await page.keyboard.down("Control"); await page.keyboard.press("KeyK"); await page.keyboard.up("Control");
      await new Promise((r) => setTimeout(r, 300));
      p.recentFirst = await page.$eval(".dg-palette .dg-pal-group", (e) => e.textContent.trim()).catch(() => null);
      await page.screenshot({ path: path.join(OUT, NAME + "-4-palette.png") });
      await page.keyboard.press("Escape");
    }
    report.steps.palette = p;
  }

  if (process.argv.includes("--tabs") && report.steps.loggedIn) {
    // every main tab must open without script errors (screenshots for the visual review)
    report.steps.tabs = [];
    const tabs = await page.$$eval("#MainTabs001 > ul > li > a", (as) => as.map((a) => (a.offsetParent === null ? "(hidden) " : "") + a.textContent.trim()));
    for (let i = 0; i < tabs.length; i++) {
      const errsBefore = report.pageErrors.length + report.consoleErrors.length;
      await page.evaluate((idx) => document.querySelectorAll("#MainTabs001 > ul > li > a")[idx].click(), i);
      await new Promise((r) => setTimeout(r, 2500));
      const visible = await page.evaluate((idx) => {
        const href = document.querySelectorAll("#MainTabs001 > ul > li > a")[idx].getAttribute("href");
        const panel = href && href.startsWith("#") ? document.querySelector(href) : null;
        return !!(panel && panel.offsetHeight > 0);
      }, i);
      report.steps.tabs.push({ tab: tabs[i], panelVisible: visible, newErrors: report.pageErrors.length + report.consoleErrors.length - errsBefore });
      await page.screenshot({ path: path.join(OUT, NAME + "-5-tab-" + i + ".png") });
    }
    await page.evaluate(() => document.querySelectorAll("#MainTabs001 > ul > li > a")[0].click());
    await new Promise((r) => setTimeout(r, 800));
  }

  if (MENUS > 0 && report.steps.loggedIn) {
    report.steps.tables = [];
    // leaf menus = bstreeview items with the table icon; READ ONLY: open the table, press "Tim" (SELECT), nothing else
    const LEAF = "#sidebar a.list-group-item";
    const items = await page.$$eval(LEAF, (els) => els
      .map((e, i) => ({ i, text: e.textContent.trim().slice(0, 60), cls: e.className, leaf: !!e.querySelector("[data-icon='table']") }))
      .filter((x) => x.leaf));
    report.steps.clickableMenus = items.length;
    const pick = (process.env.MENU_FILTER ? items.filter((x) => new RegExp(process.env.MENU_FILTER, "i").test(x.cls + " " + x.text)) : items).slice(0, MENUS);
    for (const it of pick) {
      const before = Date.now();
      const errsBefore = report.pageErrors.length + report.consoleErrors.length;
      await page.evaluate((idx, sel) => {
        const el = document.querySelectorAll(sel)[idx];
        if (el) el.click();
      }, it.i, LEAF);
      await new Promise((r) => setTimeout(r, 1500));
      const framesBefore = wsFrames;
      const tSearch = Date.now();
      await page.evaluate(() => { const b = document.querySelector("#btnTableSearch"); if (b) b.click(); });
      // the answer of the SELECT comes back as a socket frame; then give Tabulator a moment to render
      let ok = false;
      while (Date.now() - tSearch < 60000) {
        if (wsFrames > framesBefore) { ok = true; break; }
        await new Promise((r) => setTimeout(r, 100));
      }
      const searchMs = Date.now() - tSearch;
      await new Promise((r) => setTimeout(r, 800));
      const rows = await page.$$eval(".tabulator .tabulator-row", (r) => r.length).catch(() => 0);
      const footer = await page.evaluate(() => {
        const f = [...document.querySelectorAll(".tabulator-footer, .tabulator-page-counter, .tabulator-footer-contents")].map((e) => e.textContent.trim()).join(" ");
        return f.replace(/\s+/g, " ").slice(0, 80);
      });
      report.steps.tables.push({ menu: it.text, ok, searchMs, ms: Date.now() - before, rowsRendered: rows, footer,
        newErrors: report.pageErrors.length + report.consoleErrors.length - errsBefore });
      await page.screenshot({ path: path.join(OUT, NAME + "-3-table-" + it.i + ".png") });
    }
  }
  if (process.argv.includes("--interact") && report.steps.loggedIn) {
    // jQuery-heavy interactions on the table that is open now (read only)
    const x = {};
    const errs0 = report.pageErrors.length + report.consoleErrors.length;
    x.page2 = await page.evaluate(() => { const b = document.querySelector(".tabulator-page[data-page='2']"); if (b) { b.click(); return true; } return false; });
    await new Promise((r) => setTimeout(r, 800));
    x.footerAfterPage2 = await page.$eval(".tabulator-footer", (e) => (e.textContent.match(/Showing[^R]*rows/) || [""])[0]).catch(() => "");
    const filt = await page.$(".tabulator-header .tabulator-col input");
    if (filt) { await filt.type("A"); await new Promise((r) => setTimeout(r, 1200)); }
    x.rowsAfterFilter = await page.$$eval(".tabulator .tabulator-row", (r) => r.length).catch(() => -1);
    await page.evaluate(() => { const b = document.querySelector("#btnSidebarToggle"); if (b) b.click(); });
    await new Promise((r) => setTimeout(r, 800));
    x.sidebarOpen = await page.evaluate(() => { const s = document.querySelector("#sidebar"); return !!(s && s.classList.contains("active")); });
    const ms = await page.$("#menuSearch");
    if (ms) { await ms.type("bang"); await new Promise((r) => setTimeout(r, 800)); }
    x.menuSearchVisible = await page.$$eval("#sidebar a.list-group-item", (as) => as.filter((a) => a.offsetParent !== null).length).catch(() => -1);
    await page.screenshot({ path: path.join(OUT, NAME + "-6-sidebar.png") });
    await page.evaluate(() => { const b = document.querySelector("#btnDismiss"); if (b) b.click(); });
    x.newErrors = report.pageErrors.length + report.consoleErrors.length - errs0;
    report.steps.interact = x;
  }
  report.totals = { requests, KB: Math.round(bytes / 1024), wsFrames, wsKB: Math.round(wsBytes / 1024) };
  fs.writeFileSync(path.join(OUT, NAME + "-report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ steps: report.steps, totals: report.totals,
    consoleErrors: report.consoleErrors.length, pageErrors: report.pageErrors.length,
    failedRequests: report.failedRequests.length, httpErrors: report.httpErrors.length }, null, 2));
  for (const k of ["pageErrors", "consoleErrors", "failedRequests", "httpErrors"]) {
    report[k].slice(0, 8).forEach((x) => console.log(k + ": " + x));
  }
  await browser.close();
  process.exit(report.steps.loggedIn && report.pageErrors.length === 0 ? 0 : 1);
})().catch((e) => {
  console.error("smoke failed:", e);
  process.exit(2);
});
