// Page-load timing of the workspace menus on STAGING (web 8081, Redis 6380), 2026-11-26.
// For every menu: time from go() until the page has no skeleton left and no request in flight, and every server call it
// made (DgGov socket op or /api/studio fetch) with its own duration. Each page is opened twice: "cold" (first visit in
// the session) and "warm" (second visit, client caches filled). Output: table on stdout + out/perf/<stamp>.json.
//   1. venv31317\Scripts\python.exe ops\e2e\test_fixtures.py create      2. staging stack started (datagov -Config ...)
//   3. node ops\e2e\perf_ui.js [page ...] [--runs N]                      4. test_fixtures.py drop
"use strict";
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const puppeteer = require("puppeteer-core");
const Redis = require(path.join("C:\\app_datagov_stage", "node_modules", "ioredis"));

const URL = process.env.DG_URL || "http://127.0.0.1:8081";
const OUT = path.join(__dirname, "out", "perf");
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const argv = process.argv.slice(2);
const runsAt = argv.indexOf("--runs");
const RUNS = runsAt >= 0 ? Number(argv[runsAt + 1]) || 2 : 2;
const only = argv.filter((a, i) => !a.startsWith("--") && i !== runsAt + 1);

const PAGES = [
  ["home"], ["explore"], ["asset", "ONEBSS_ADMIN_NHANVIEN"], ["glossary"], ["bulkcols"], ["harvest"], ["inbox"],
  ["lineage"], ["security"], ["quality"], ["studio"], ["vars"], ["admin"], ["people"], ["audit"],
];

(async () => {
  const sid = "pf" + crypto.randomBytes(10).toString("hex");
  const r = new Redis({ port: 6380 });
  await r.set("session:" + sid, "DGT_ADMIN", "EX", 3600);
  await r.set("session_UserData:" + sid, JSON.stringify({ User: "DGT_ADMIN", name: "DGT_ADMIN", role: "ADMIN" }), "EX", 3600);
  await r.quit();
  const browser = await puppeteer.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", headless: true,
    args: ["--window-size=1600,1000"], defaultViewport: { width: 1600, height: 1000 } });
  const page = await browser.newPage();
  page.on("dialog", (d) => d.accept());
  // every server call: DgGov ops (wrapped once dgGovernance exists) and fetch() to /api/
  await page.evaluateOnNewDocument(() => {
    window.__pf = { calls: [], inflight: 0 };
    const rec = (kind, name, p) => {
      const t0 = performance.now();
      window.__pf.inflight++;
      const done = (ok) => { window.__pf.inflight--; window.__pf.calls.push({ kind, name, ms: Math.round(performance.now() - t0), at: Math.round(t0), ok }); };
      p.then(() => done(true), () => done(false));
      return p;
    };
    const f0 = window.fetch;
    window.fetch = function (u, o) {
      const p = f0.apply(this, arguments);
      const s = String(u && u.url ? u.url : u);
      return /\/api\//.test(s) ? rec("api", s.replace(/^https?:\/\/[^/]+/, "").replace(/\?.*$/, ""), p) : p;
    };
    const iv = setInterval(() => {
      const g = window.dgGovernance;
      if (!g || g.__pf) return;
      const c0 = g.call;
      g.call = function (op) { return rec("gov", op, c0.apply(this, arguments)); };
      g.__pf = 1;
      clearInterval(iv);
    }, 5);
  });
  // --trace: socket frames >= 10 KB and main-thread long tasks during the boot, on one time line
  const TRACE = argv.includes("--trace");
  const frames = [];
  let cdp = null;
  if (TRACE) {
    cdp = await page.target().createCDPSession();
    await cdp.send("Network.enable");
    await cdp.send("Profiler.enable");
    await cdp.send("Profiler.setSamplingInterval", { interval: 500 });
    const lab = (p) => { const m = /^\d*\["([^"]+)"/.exec(p); return m ? m[1] : p.slice(0, 30); };
    cdp.on("Network.webSocketFrameReceived", (e) => { const p = e.response.payloadData || ""; if (p.length >= 10240) frames.push({ t: Date.now(), dir: "in ", n: p.length, ev: lab(p) }); });
    cdp.on("Network.webSocketFrameSent", (e) => { const p = e.response.payloadData || ""; frames.push({ t: Date.now(), dir: "out", n: p.length, ev: lab(p) }); });
    await page.evaluateOnNewDocument(() => {
      window.__lt = [];
      try { new PerformanceObserver((l) => l.getEntries().forEach((x) => window.__lt.push([Math.round(x.startTime), Math.round(x.duration)]))).observe({ type: "longtask", buffered: true }); } catch (e) { }
    });
  }
  await page.goto(URL, { waitUntil: "load" });
  await page.evaluate((s) => localStorage.setItem("sessionId", s), sid);
  const tBoot = Date.now();
  frames.length = 0;
  if (cdp) await cdp.send("Profiler.start");
  await page.reload({ waitUntil: "load" });
  const tLoad = Date.now() - tBoot;
  await page.waitForSelector("#dgWs", { timeout: 60000 });
  const tWs = Date.now() - tBoot;
  await page.waitForFunction(() => document.querySelector("#dgWs .ws-tile") && !document.querySelector("#dgWsMain .ws-skel"), { timeout: 60000 }).catch(() => {});
  const tHome = Date.now() - tBoot;
  const nav = await page.evaluate(() => {
    const e = performance.getEntriesByType("resource");
    const kb = e.reduce((s, x) => s + (x.transferSize || 0), 0) / 1024;
    return { resources: e.length, transferKB: Math.round(kb), dcl: Math.round(performance.getEntriesByType("navigation")[0].domContentLoadedEventEnd) };
  });
  const bootCalls = await page.evaluate(() => window.__pf.calls.splice(0));
  console.log("boot: load " + tLoad + " ms · #dgWs " + tWs + " ms · home ready " + tHome + " ms · " + nav.resources + " resources " + nav.transferKB + " KB · DCL " + nav.dcl + " ms");
  bootCalls.sort((a, b) => b.ms - a.ms).slice(0, 12).forEach((c) => console.log("    " + String(c.ms).padStart(6) + " ms  " + c.kind + " " + c.name + "  (sent at " + c.at + ")"));
  if (TRACE) {
    await sleep(1500);                                   // the late big frames (table tree) are part of the boot
    const { profile } = await cdp.send("Profiler.stop");
    const self = new Map();
    const byId = new Map(profile.nodes.map((n) => [n.id, n]));
    const dt = profile.timeDeltas;
    profile.samples.forEach((id, i) => {
      const n = byId.get(id);
      const f = n.callFrame;
      if (f.functionName === "(idle)" || f.functionName === "(program)") return;
      const k = (f.functionName || "(anon)") + " " + f.url.replace(/^.*\//, "").replace(/\?.*$/, "") + ":" + (f.lineNumber + 1);
      self.set(k, (self.get(k) || 0) + (dt[i] || 0) / 1000);
    });
    const tot = [...self.values()].reduce((a, b) => a + b, 0);
    console.log("  main-thread JS self time " + Math.round(tot) + " ms, top:");
    [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 18).forEach(([k, v]) => console.log("    " + String(Math.round(v)).padStart(5) + " ms  " + k));
    const lt = await page.evaluate(() => window.__lt || []);
    console.log("  long tasks (start ms, duration): " + lt.filter((x) => x[1] >= 50).map((x) => x[0] + "+" + x[1]).join("  "));
    console.log("  socket frames (ms after reload, KB):");
    frames.forEach((f) => console.log("    " + String(f.t - tBoot).padStart(6) + " " + f.dir + " " + String(Math.round(f.n / 1024)).padStart(6) + " KB  " + f.ev));
    if (argv.includes("--boot-only")) { await browser.close(); return; }
  }
  await sleep(2000);
  await page.evaluate(() => window.__pf.calls.splice(0));
  const results = [];
  for (let run = 1; run <= RUNS; run++) {
    for (const [pg, arg] of PAGES) {
      if (only.length && !only.includes(pg)) continue;
      // leave the page first so the measured go() always builds the page from scratch
      if (pg !== "home") await page.evaluate(() => window.dgWorkspace.go("home"));
      else await page.evaluate(() => window.dgWorkspace.go("inbox"));
      await page.waitForFunction(() => window.__pf.inflight === 0 && !document.querySelector("#dgWsMain .ws-skel"), { timeout: 30000, polling: 50 }).catch(() => {});
      await sleep(300);
      await page.evaluate(() => window.__pf.calls.splice(0));
      const ms = await page.evaluate((p, a) => new Promise((res) => {
        const t = performance.now();
        window.dgWorkspace.go(p, a || undefined);
        let quietSince = 0;
        const tick = () => {
          const busy = window.__pf.inflight > 0 || document.querySelector("#dgWsMain .ws-skel");
          const now = performance.now();
          if (busy) quietSince = 0; else if (!quietSince) quietSince = now;
          if (quietSince && now - quietSince >= 250) { res(Math.round(quietSince - t)); return; }
          if (now - t > 45000) { res(-1); return; }
          setTimeout(tick, 20);
        };
        setTimeout(tick, 20);
      }), pg, arg || null);
      const calls = await page.evaluate(() => window.__pf.calls.splice(0));
      const name = pg + (arg ? " " + arg : "");
      results.push({ run, page: name, ms, calls });
      const top = calls.slice().sort((a, b) => b.ms - a.ms).slice(0, 4).map((c) => c.name.replace("/api/studio", "") + " " + c.ms).join(", ");
      console.log((run === 1 ? "cold " : "warm ") + name.padEnd(32) + String(ms).padStart(6) + " ms   " + calls.length + " calls   " + top);
    }
  }
  await browser.close();
  const file = path.join(OUT, new Date().toISOString().replace(/[:.]/g, "-") + ".json");
  fs.writeFileSync(file, JSON.stringify({ url: URL, boot: { tLoad, tWs, tHome, nav, bootCalls }, results }, null, 1));
  console.log("\n-> " + file);
})().catch((e) => { console.error(e); process.exit(2); });
