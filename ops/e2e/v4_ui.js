// Workspace v4 (2026-11-25) browser check on STAGING (web 8081, Redis 6380): every new / redesigned page opens without
// script errors or failed API calls, and a screenshot is saved to ops\e2e\out\v4\.
//   1. venv31317\Scripts\python.exe ops\e2e\test_fixtures.py create      2. staging stack started (datagov -Config ...)
//   3. node ops\e2e\v4_ui.js [page ...]                                   4. test_fixtures.py drop
"use strict";
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const puppeteer = require("puppeteer-core");
const Redis = require(path.join("C:\\app_datagov_stage", "node_modules", "ioredis"));

const URL = "http://127.0.0.1:8081";
const OUT = path.join(__dirname, "out", "v4");
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const only = process.argv.slice(2);

const PAGES = [
  ["home", null, "#dgWs .ws-tile"],
  ["explore", null, "#dgWs .ws-cat-subnav"],
  ["harvest", null, "#dgWs .x-harvest"],
  ["bulkcols", null, "#dgWs .ws-coled, #dgWs .ws-glo-i"],
  ["lineage", null, "#dgWs .x-ln-item"],
  ["lineage", "ONEBSS_ADMIN_NHANVIEN", "#dgWs .dgg svg .n"],
  ["lineage:col", "DM_SL_BRTT_GH_ONLINE_SMS_TC_COE", "#dgWs .dgg svg .col"],
  ["security", null, "#dgWs .ws-tiles"],
  ["security:columns", null, "#dgWs .ws-t"],
  ["security:policies", null, "#dgWs .x-pol"],
  ["security:report", null, "#dgWs .x-report"],
  ["security:rls", null, "#dgWs .ws-card"],
  ["quality", null, "#dgWs .x-dqsched"],
  ["vars", null, "#dgWs .x-vt"],
  ["studio", null, "#dgWs .x-filters"],
  ["sqlws", null, null],
  ["monitor", null, null],
  ["studio:edit", "DM_SL_BRTT_GH_ONLINE_SMS_TC_COE", null],
  ["admin", "users", "#dgWs .x-admin"],
  ["admin", "roles", "#dgWs .x-mods"],
  ["admin:data", "roles", "#dgWs .x-tbl-r"],
  ["admin", "policy", "#dgWs .x-admin"],
  ["admin", "audit", "#dgWs .x-admin"],
];

(async () => {
  const users = JSON.parse(fs.readFileSync("C:\\app_datagov_stage\\test-users.json", "utf8"));
  const sid = "v4" + crypto.randomBytes(10).toString("hex");
  const r = new Redis({ port: 6380 });
  await r.set("session:" + sid, "DGT_ADMIN", "EX", 3600);
  await r.set("session_UserData:" + sid, JSON.stringify({ User: "DGT_ADMIN", name: "DGT_ADMIN", role: users.DGT_ADMIN ? users.DGT_ADMIN.role : "ADMIN" }), "EX", 3600);
  await r.quit();
  const browser = await puppeteer.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", headless: true,
    args: ["--window-size=1600,1000"], defaultViewport: { width: 1600, height: 1000 } });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/favicon|ERR_ABORTED/.test(m.text())) errors.push("console: " + m.text().slice(0, 300)); });
  page.on("response", (res) => { if (res.status() >= 400 && /\/api\/|\.js|\.css|\.html/.test(res.url()) && !/favicon/.test(res.url())) errors.push("http " + res.status() + " " + res.url().replace(URL, "")); });
  page.on("dialog", (d) => d.accept());
  await page.goto(URL, { waitUntil: "load" });
  await page.evaluate((s) => localStorage.setItem("sessionId", s), sid);
  await page.reload({ waitUntil: "load" });
  await page.waitForSelector("#dgWs", { timeout: 60000 });
  await sleep(2500);
  const results = [];
  for (const [name, arg, sel] of PAGES) {
    if (only.length && !only.some((o) => name.startsWith(o))) continue;
    const before = errors.length;
    const [pg, tab] = name.split(":");
    await page.evaluate((p, a, t) => window.dgWorkspace.go(p, t === "edit" ? { view: a } : (a || undefined)), pg, arg, tab);
    if (tab === "col") {
      await sleep(1500);
      await page.evaluate(() => { const b = [...document.querySelectorAll("#dgWs .x-ln-tools .x-seg-b")].find((x) => /cột/.test(x.textContent)); if (b) b.click(); });
    } else if (tab === "data") {
      await page.waitForSelector("#dgWs .x-mods", { timeout: 20000 }).catch(() => {});
      await page.evaluate(() => { const b = document.querySelector('#dgWs .x-role-card .ws-tab[data-tab="data"]'); if (b) b.click(); });
    } else if (tab && tab !== "edit") {
      await sleep(800);
      await page.evaluate((t) => { const b = document.querySelector('#dgWs .ws-tab[data-tab="' + t + '"]'); if (b) b.click(); }, tab);
    }
    let ok = true;
    if (sel) ok = await page.waitForSelector(sel, { timeout: 25000 }).then(() => true).catch(() => false);
    else await sleep(6000);
    await sleep(1800);
    const file = name.replace(":", "-") + (arg ? "-" + arg : "") + ".png";
    if (pg === "sqlws") {
      const frame = page.frames().find((f) => /sql_workspace/.test(f.url()));
      if (frame) {
        await frame.waitForSelector(".monaco-editor", { timeout: 25000 }).catch(() => {});
        await frame.evaluate(() => { const m = window.monaco; const ed = m && m.editor.getEditors()[0]; if (ed) ed.setValue("SELECT * FROM ONEBSS_ADMIN_NHANVIEN LIMIT 20"); });
        await frame.click("#btnRun").catch(() => {});
        ok = await frame.waitForSelector(".grid", { timeout: 30000 }).then(() => true).catch(() => false);
        await sleep(800);
      } else ok = false;
    }
    if (pg === "studio" && tab === "edit") {
      const sf = page.frames().find((f) => /sql_studio/.test(f.url()));
      if (sf) {
        await sf.waitForSelector("#btnLineage", { timeout: 20000 }).catch(() => {});
        await sleep(1500);
        await sf.click("#btnLineage").catch(() => {});
        ok = ok && await sf.waitForSelector("#dagGraphWrap .dgg svg .n", { timeout: 30000 }).then(() => true).catch(() => false);
        await sleep(1200);
        await page.screenshot({ path: path.join(OUT, "studio-phahe-dag.png") });
        await sf.click("#btnPhCols").catch(() => {});
        ok = ok && await sf.waitForSelector("#linGraphWrap .dgg svg .col", { timeout: 30000 }).then(() => true).catch(() => false);
        await sleep(1200);
        await page.screenshot({ path: path.join(OUT, "studio-phahe-cols.png") });
        await sf.evaluate(() => window.closeModal && window.closeModal("mdlLineage")).catch(() => {});
      }
    }
    await page.screenshot({ path: path.join(OUT, file) });
    const errs = errors.slice(before);
    results.push({ page: name + (arg ? " " + arg : ""), ok, errors: errs });
    console.log((ok && !errs.length ? "PASS " : "FAIL ") + name + (arg ? " " + arg : "") + (errs.length ? "\n    " + errs.join("\n    ") : "") + (ok ? "" : "\n    (expected element did not appear: " + sel + ")"));
  }
  await browser.close();
  const bad = results.filter((x) => !x.ok || x.errors.length).length;
  console.log("\n" + (results.length - bad) + "/" + results.length + " pages clean · screenshots in " + OUT);
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
