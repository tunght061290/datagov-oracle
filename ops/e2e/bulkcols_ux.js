// 2026-11-26 UX check on STAGING (8081): "Chỉnh sửa hàng loạt cột" keeps the editor open.
//  - no "Đóng" on the page, the action bar only appears with edits
//  - "Bỏ thay đổi" reverts the cells and stays in the editor
//  - picking another asset with unsent edits asks first; "Hủy" keeps the edits
//  - the asset page editor has "Đóng" in its header
//  - the Database Explorer table tree is not requested while the workspace is shown, only when the classic screens open
// Nothing is sent: no proposal is made.   node ops\e2e\bulkcols_ux.js   (screenshots in out\bulkcols)
"use strict";
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const puppeteer = require("puppeteer-core");
const Redis = require(path.join("C:\\app_datagov_stage", "node_modules", "ioredis"));

const URL = "http://127.0.0.1:8081";
const OUT = path.join(__dirname, "out", "bulkcols");
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const check = (name, ok, info) => { console.log((ok ? "PASS " : "FAIL ") + name + (ok || info === undefined ? "" : "  -> " + info)); if (!ok) fails++; };

(async () => {
  const sid = "bc" + crypto.randomBytes(10).toString("hex");
  const r = new Redis({ port: 6380 });
  await r.set("session:" + sid, "DGT_ADMIN", "EX", 3600);
  await r.set("session_UserData:" + sid, JSON.stringify({ User: "DGT_ADMIN", name: "DGT_ADMIN", role: "ADMIN" }), "EX", 3600);
  await r.quit();
  const browser = await puppeteer.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", headless: true,
    args: ["--window-size=1600,1000"], defaultViewport: { width: 1600, height: 1000 } });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const sent = [];
  const cdp = await page.target().createCDPSession();
  await cdp.send("Network.enable");
  cdp.on("Network.webSocketFrameSent", (e) => { const m = /^\d*\["([^"]+)"/.exec(e.response.payloadData || ""); if (m) sent.push(m[1]); });
  await page.goto(URL, { waitUntil: "load" });
  await page.evaluate((s) => localStorage.setItem("sessionId", s), sid);
  await page.reload({ waitUntil: "load" });
  await page.waitForSelector("#dgWs", { timeout: 60000 });
  await sleep(6000);
  check("explorer tree not requested while the workspace is shown", !sent.includes("RequestTableInfoSS"), sent.filter((x) => /Table/.test(x)).join(","));

  const go = (p, a) => page.evaluate((p, a) => window.dgWorkspace.go(p, a || undefined), p, a || null);
  const dlgText = () => page.evaluate(() => { const m = [...document.querySelectorAll(".ws-modal, .ws-mod, [role=dialog]")].pop(); return m ? m.textContent : ""; });
  const clickBtn = (scope, txt) => page.evaluate((scope, txt) => {
    const b = [...document.querySelectorAll(scope + " button")].reverse().find((x) => x.offsetParent && x.textContent.trim() === txt);
    if (b) b.click();
    return !!b;
  }, scope, txt);

  await go("bulkcols");
  await page.waitForSelector("#dgWs .ws-coled input[data-f=COLUMN_DESC]", { timeout: 30000 });
  await sleep(500);
  const st0 = await page.evaluate(() => ({
    bar: !!document.querySelector("#dgWs .ws-dbar.open"),
    close: [...document.querySelectorAll("#dgWs .ws-card button")].some((b) => b.offsetParent && b.textContent.trim() === "Đóng"),
    title: (document.querySelector("#dgWs .ws-bulk-grid .ws-card-h h3") || {}).textContent || "",
    first: (document.querySelector("#dgWs .ws-glo-i.on .n") || {}).textContent || "",
  }));
  check("no action bar before any edit", !st0.bar);
  check("no 'Đóng' button on the bulk page", !st0.close);
  check("editor title names the asset", st0.first && st0.title.indexOf(st0.first) === 0, st0.title + " / " + st0.first);

  // edit one description
  const before = await page.$eval("#dgWs .ws-coled input[data-f=COLUMN_DESC]", (i) => i.value);
  await page.click("#dgWs .ws-coled input[data-f=COLUMN_DESC]", { clickCount: 3 });
  await page.type("#dgWs .ws-coled input[data-f=COLUMN_DESC]", "UX test " + Date.now());
  await page.keyboard.press("Tab");
  await sleep(300);
  check("action bar appears with the edit", /1 cột đã sửa/.test(await page.$eval("#dgWs .ws-dbar", (b) => b.classList.contains("open") ? b.textContent : "")));
  await page.screenshot({ path: path.join(OUT, "1-edited.png") });

  // discard: stays in the editor, value restored
  await clickBtn("#dgWs .ws-dbar", "Bỏ thay đổi");
  await sleep(300);
  check("discard asks first", /trở về giá trị ban đầu/.test(await dlgText()), await dlgText());
  await page.screenshot({ path: path.join(OUT, "2-discard-confirm.png") });
  await clickBtn("body", "Bỏ thay đổi");
  await sleep(400);
  const st1 = await page.evaluate(() => ({
    editor: !!document.querySelector("#dgWs .ws-coled input[data-f=COLUMN_DESC]"),
    value: (document.querySelector("#dgWs .ws-coled input[data-f=COLUMN_DESC]") || {}).value,
    bar: !!document.querySelector("#dgWs .ws-dbar.open"),
    emptyCard: /Đã đóng trình sửa cột/.test(document.body.textContent),
  }));
  check("after discard the editor is still open", st1.editor && !st1.emptyCard);
  check("after discard the value is restored", st1.value === before, JSON.stringify([st1.value, before]));
  check("after discard the bar is gone", !st1.bar);
  await page.screenshot({ path: path.join(OUT, "3-after-discard.png") });

  // edit again, then pick another asset: asked; cancel keeps the edit
  await page.click("#dgWs .ws-coled input[data-f=COLUMN_DESC]", { clickCount: 3 });
  await page.type("#dgWs .ws-coled input[data-f=COLUMN_DESC]", "UX test 2");
  await page.keyboard.press("Tab");
  await sleep(300);
  await page.evaluate(() => { const items = [...document.querySelectorAll("#dgWs .ws-glo-i")]; const o = items.find((x) => !x.classList.contains("on")); if (o) o.click(); });
  await sleep(300);
  check("switching asset with edits asks first", /Chuyển sang tài sản khác/.test(await dlgText()) || /chưa gửi đề xuất/.test(await dlgText()), await dlgText());
  await page.screenshot({ path: path.join(OUT, "4-switch-confirm.png") });
  await clickBtn("body", "Hủy");
  await sleep(300);
  const st2 = await page.evaluate(() => ({ bar: (document.querySelector("#dgWs .ws-dbar.open") || {}).textContent || "", on: (document.querySelector("#dgWs .ws-glo-i.on .n") || {}).textContent }));
  check("cancel keeps the edit and the asset", /1 cột đã sửa/.test(st2.bar) && st2.on === st0.first, JSON.stringify(st2));

  // leaving the page with edits asks too
  await page.evaluate(() => window.dgWorkspace.go("home"));
  await sleep(300);
  check("leaving the page with edits asks first", /chưa gửi đề xuất/.test(await dlgText()), await dlgText());
  await clickBtn("body", "Bỏ thay đổi");
  await sleep(800);
  check("confirming leaves the page", await page.evaluate(() => !document.querySelector("#dgWs .ws-coled")));

  // asset page editor: "Đóng" in the header
  await go("bulkcols");
  await page.waitForSelector("#dgWs .ws-glo-i.on", { timeout: 30000 });
  const fqn = await page.evaluate(() => document.querySelector("#dgWs .ws-glo-i.on .m").textContent);
  await go("asset", { kind: "lake", key: fqn });
  await sleep(2500);
  await page.evaluate(() => { const b = document.querySelector('#dgWs .ws-tab[data-tab="cols"]'); if (b) b.click(); });
  await sleep(1500);
  const opened = await page.evaluate(() => { const b = [...document.querySelectorAll("#dgWs button")].find((x) => x.offsetParent && /Sửa hàng loạt/.test(x.textContent)); if (b) b.click(); return !!b; });
  await sleep(800);
  if (opened) {
    const hasClose = await page.evaluate(() => [...document.querySelectorAll("#dgWs .ws-card-h button")].some((b) => b.offsetParent && b.textContent.trim() === "Đóng"));
    check("asset page editor has 'Đóng' in its header", hasClose);
    await page.screenshot({ path: path.join(OUT, "5-asset-editor.png") });
    await clickBtn("#dgWs .ws-card-h", "Đóng");
    await sleep(600);
    check("'Đóng' without edits returns to the column list", await page.evaluate(() => !document.querySelector("#dgWs .ws-coled")));
  } else console.log("SKIP asset page editor (no 'Sửa hàng loạt' button for " + fqn + ")");

  // classic screens: the explorer tree is requested now
  await page.evaluate(() => { const b = document.querySelector("#dgRail .dg-rail-btn[data-ws]"); window.dgWorkspace && window.dgWorkspace.goShell ? window.dgWorkspace.goShell("catalog") : null; });
  const viaKit = await page.evaluate(() => typeof (window.dgWorkspace && window.dgWorkspace.goShell) === "function");
  if (!viaKit) await page.evaluate(() => { document.documentElement.classList.add("dg-legacy-mode"); window.fnTryAutoLoadDbExplorer(); });
  await sleep(1500);
  check("explorer tree requested once the classic screens open", sent.includes("RequestTableInfoSS"), sent.slice(-8).join(","));
  check("no script errors", errors.length === 0, errors.join(" | "));
  await browser.close();
  console.log(fails ? fails + " check(s) failed" : "all checks passed");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
