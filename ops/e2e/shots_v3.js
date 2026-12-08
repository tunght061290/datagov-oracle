// Screenshots of the workspace v3 pages on the STAGING stack (visual review, no assertions).
//   node ops\e2e\shots_v3.js [user] [width] [height]
"use strict";
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const puppeteer = require("puppeteer-core");
const Redis = require(path.join("C:\\app_datagov_stage", "node_modules", "ioredis"));

const URL = "http://127.0.0.1:8081";
const OUT = path.join(__dirname, "out", "v3");
const USER = process.argv[2] || "DGT_ADMIN";
const W = +(process.argv[3] || 1600), H = +(process.argv[4] || 900);
const users = JSON.parse(fs.readFileSync("C:\\app_datagov_stage\\test-users.json", "utf8"));
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const sid = "ws" + crypto.randomBytes(10).toString("hex");
  const r = new Redis({ port: 6380 });
  await r.set("session:" + sid, USER, "EX", 3600);
  await r.set("session_UserData:" + sid, JSON.stringify({ User: USER, name: USER, role: users[USER] ? users[USER].role : "DGT_ROLE" }), "EX", 3600);
  await r.quit();
  const browser = await puppeteer.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", headless: true,
    args: ["--no-sandbox"], defaultViewport: { width: W, height: H } });
  const p = await browser.newPage();
  const errs = [];
  p.on("pageerror", (e) => { errs.push(e.message); console.log("[pageerror] " + e.message); });
  p.on("dialog", (d) => d.accept());
  await p.goto(URL, { waitUntil: "load" });
  await p.evaluate((s) => localStorage.setItem("sessionId", s), sid);
  await p.reload({ waitUntil: "load" });
  await p.waitForSelector("#dgWs .ws-tile", { timeout: 40000 }).catch(() => {});
  await sleep(2500);
  const shot = async (n) => { await p.screenshot({ path: path.join(OUT, n + ".png") }); console.log("shot " + n); };
  const go = async (pg, wait) => { await p.evaluate((x) => window.dgWorkspace.go(x), pg); await sleep(wait || 2500); };
  const tab = async (t, wait) => { await p.click('#dgWs .ws-tab[data-tab="' + t + '"]'); await sleep(wait || 900); };
  const steps = (process.argv[5] || "home,quality,rules,ruleform,security,detect,rls,people,org,audit,explore,cols,mini").split(",");
  for (const s of steps) {
    try {
      if (s === "home") { await go("home"); await shot("01-home"); }
      if (s === "quality") { await go("quality", 3500); await shot("02-quality"); }
      if (s === "rules") { await tab("rules", 1200); await shot("03-quality-rules"); }
      if (s === "ruleform") {
        await p.click("#dgWsDqAdd"); await sleep(800);
        await p.type("#dgWsDqTable", "ONEBSS_CSS_KHUVUC"); await p.$eval("#dgWsDqTable", (e) => e.dispatchEvent(new Event("change"))); await p.waitForFunction(() => document.querySelectorAll("#dgWsDqField option").length > 3, { timeout: 15000 }).catch(() => {}); await sleep(300);
        await p.select("#dgWsDqField", "TEN_KV"); await sleep(300);
        await p.click("#dgWsDqTry"); await sleep(6000);
        await shot("04-rule-form");
        await p.keyboard.press("Escape"); await sleep(400);
      }
      if (s === "security") { await go("security", 3500); await shot("05-security"); }
      if (s === "detect") { await tab("detect"); await shot("06-security-detect"); await tab("mask"); await shot("07-security-mask"); }
      if (s === "rls") { await tab("rls"); await shot("08-security-rls"); }
      if (s === "people") { await go("people", 3500); await shot("09-people"); }
      if (s === "org") { await tab("org", 5000); await p.click("#dgWs .ws-tree-i").catch(() => {}); await sleep(800); await shot("10-org"); }
      if (s === "audit") { await go("audit", 4000); await shot("11-audit"); }
      if (s === "explore") {
        await p.evaluate(() => { window.dgWorkspace.state.type = "lake"; });
        await go("explore", 3000);
        await p.click("#dgWsPickToggle"); await sleep(500);
        const hits = await p.$$("#dgWs .ws-hit");
        for (const h of hits.slice(0, 3)) { await h.click(); await sleep(150); }
        await shot("12-explore-pick");
        await p.click("#dgWsPickApply"); await sleep(600);
        await shot("13-bulk-tags");
        await p.keyboard.press("Escape"); await sleep(300);
      }
      if (s === "cols") {
        await p.evaluate(() => window.dgWorkspace.go("asset", { kind: "lake", key: "ONEBSS_CSS_KHUVUC" })); await sleep(4000);
        await shot("14-asset");
        await tab("cols", 800);
        await p.click("#dgWsColEdit"); await sleep(600);
        await shot("15-cols-edit");
        await tab("dq", 800);
        await shot("16-asset-dq");
      }
      if (s === "mini") { await p.click("#dgWsNavToggle"); await sleep(500); await go("quality", 3000); await shot("17-mini"); await p.click("#dgWsNavToggle"); await sleep(300); }
    } catch (e) { console.log("step " + s + " failed: " + e.message); }
  }
  const scroll = await p.evaluate(() => ({ html: getComputedStyle(document.documentElement).overflow, body: getComputedStyle(document.body).overflow,
    winScroll: document.scrollingElement.scrollHeight > window.innerHeight && getComputedStyle(document.scrollingElement).overflowY !== "hidden" }));
  console.log("scroll", JSON.stringify(scroll), "errors", errs.length);
  await browser.close();
})();
