// 2026-11-26: every workspace screen has its guide (dg-ws-help.js) — STAGING (8081).
// For each screen: the "Hướng dẫn" button next to the title (pages with a page head), the drawer opens on THAT screen's guide,
// the tour finds its targets; F1 and the header "?" toggle it; the index lists every guide.
//   node ops\e2e\help_ui.js     (screenshots in out\help)
"use strict";
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const puppeteer = require("puppeteer-core");
const Redis = require(path.join("C:\\app_datagov_stage", "node_modules", "ioredis"));

const URL = "http://127.0.0.1:8081";
const OUT = path.join(__dirname, "out", "help");
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const check = (name, ok, info) => { console.log((ok ? "PASS " : "FAIL ") + name + (ok || info === undefined ? "" : "  -> " + info)); if (!ok) fails++; };

// [page, arg, expected help key, has a page-head button, ready selector]
const SCREENS = [
  ["home", null, "home", false, "#dgWs .ws-tile"],
  ["inbox", null, "inbox", true, "#dgWs .ws-tabs"],
  ["explore", null, "explore", true, "#dgWs .ws-hit"],
  ["glossary", null, "glossary", true, "#dgWs .ws-glo-i"],
  ["bulkcols", null, "bulkcols", true, "#dgWs .ws-coled"],
  ["harvest", null, "harvest", true, "#dgWs .x-harvest"],
  ["lineage", null, "lineage", true, "#dgWs .x-ln-item"],
  ["quality", null, "quality", true, "#dgWs .x-dqsched"],
  ["security", null, "security", true, "#dgWs .ws-tiles"],
  ["vars", null, "vars", true, "#dgWs .x-vt"],
  ["studio", null, "studio", true, "#dgWs .x-filters"],
  ["sqlws", null, "sqlws", false, null],
  ["monitor", null, "monitor", false, null],
  ["admin", "users", "admin.users", true, "#dgWs .x-admin"],
  ["admin", "roles", "admin.roles", true, "#dgWs .x-mods"],
  ["admin", "org", "admin.org", true, "#dgWs .x-admin"],
  ["admin", "policy", "admin.policy", true, "#dgWs .x-admin"],
  ["admin", "audit", "admin.audit", true, "#dgWs .x-admin"],
];

(async () => {
  const sid = "hl" + crypto.randomBytes(10).toString("hex");
  const r = new Redis({ port: 6380 });
  await r.set("session:" + sid, "DGT_ADMIN", "EX", 3600);
  await r.set("session_UserData:" + sid, JSON.stringify({ User: "DGT_ADMIN", name: "DGT_ADMIN", role: "ADMIN" }), "EX", 3600);
  await r.quit();
  const browser = await puppeteer.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", headless: true,
    args: ["--window-size=1600,1000"], defaultViewport: { width: 1600, height: 1000 } });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(URL, { waitUntil: "load" });
  await page.evaluate((s) => { localStorage.setItem("sessionId", s); localStorage.removeItem("dgWsHelpHint"); }, sid);
  await page.reload({ waitUntil: "load" });
  await page.waitForSelector("#dgWs", { timeout: 60000 });
  await sleep(2500);
  check("help scripts loaded", await page.evaluate(() => !!(window.dgWsHelp && window.DG_HELP && Object.keys(window.DG_HELP.pages).length >= 20)));

  const drawerTitle = () => page.evaluate(() => { const d = document.querySelector(".ws-help.open .ws-help-tt .t"); return d ? d.textContent : ""; });
  for (const [pg, arg, key, hasBtn, ready] of SCREENS) {
    await page.evaluate((p, a) => window.dgWorkspace.go(p, a || undefined), pg, arg);
    if (ready) await page.waitForSelector(ready, { timeout: 25000 }).catch(() => {});
    else await sleep(3000);
    await sleep(700);
    const want = await page.evaluate((k) => window.DG_HELP.pages[k].title, key);
    check(pg + (arg ? ":" + arg : "") + " — current guide = " + key, (await page.evaluate(() => window.dgWsHelp.keyNow())) === key, await page.evaluate(() => window.dgWsHelp.keyNow()));
    if (hasBtn) {
      const clicked = await page.evaluate(() => { const b = [...document.querySelectorAll("#dgWs .ws-help-btn")].find((x) => x.offsetParent); if (b) b.click(); return !!b; });
      check("  'Hướng dẫn' button next to the title", clicked);
    } else {
      await page.keyboard.press("F1");
    }
    await sleep(350);
    check("  drawer shows: " + want, (await drawerTitle()) === want, await drawerTitle());
    if (["bulkcols", "lineage", "quality", "admin.roles"].includes(key)) await page.screenshot({ path: path.join(OUT, key.replace(".", "-") + "-drawer.png") });
    await page.evaluate(() => window.dgWsHelp.close());
    const t = await page.evaluate((k) => {
      const p = window.DG_HELP.pages[k];
      return { total: (p.tour || []).length };
    }, key);
    if (t.total) {
      await page.evaluate((k) => window.dgWsHelp.tour(k), key);
      await sleep(400);
      const n = await page.evaluate(() => { const x = document.querySelector(".ws-tour-pop .n"); return x ? x.textContent : ""; });
      const found = Number((/\/ (\d+)/.exec(n) || [])[1] || 0);
      check("  tour finds its targets (" + found + "/" + t.total + ")", found >= Math.min(t.total, 1) && found >= t.total - 1, n || "no tour shown");
      if (key === "bulkcols") await page.screenshot({ path: path.join(OUT, "bulkcols-tour.png") });
      await page.keyboard.press("Escape");
      await sleep(200);
      check("  Esc ends the tour", await page.evaluate(() => !document.querySelector(".ws-tour-pop")));
    }
  }
  // F1 toggles, header ? opens, index + search
  await page.evaluate(() => window.dgWorkspace.go("explore"));
  await sleep(1500);
  await page.keyboard.press("F1");
  await sleep(300);
  check("F1 opens the guide of the screen", (await drawerTitle()).startsWith("Danh mục dữ liệu"), await drawerTitle());
  await page.keyboard.press("F1");
  await sleep(300);
  check("F1 again closes it", (await drawerTitle()) === "");
  const viaQ = await page.evaluate(() => { const b = document.querySelector("#dgHeaderGuideBtn"); if (!b || !b.offsetParent) return null; b.click(); return true; });
  if (viaQ) { await sleep(300); check("header '?' opens the screen's guide", (await drawerTitle()).startsWith("Danh mục dữ liệu"), await drawerTitle()); }
  await page.evaluate(() => window.dgWsHelp.index());
  await sleep(200);
  const rows = await page.evaluate(() => document.querySelectorAll(".ws-help.open .ws-help-row").length);
  check("index lists every guide (" + rows + ")", rows >= 21, rows);
  await page.type(".ws-help-q", "che du lieu");
  await sleep(200);
  const hit = await page.evaluate(() => [...document.querySelectorAll(".ws-help.open .ws-help-row .t")].map((x) => x.textContent));
  check("index search without accents finds 'Bảo mật'", hit.some((x) => /Bảo mật/.test(x)), hit.join(" | "));
  await page.screenshot({ path: path.join(OUT, "index.png") });
  check("no script errors", errors.length === 0, errors.join(" | "));
  await browser.close();
  console.log(fails ? fails + " check(s) failed" : "all checks passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
