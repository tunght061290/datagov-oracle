// Load test of the data path (Redis -> Java MultiRun -> PR_CRUD_HANDLER001 -> Oracle -> Redis) on the STAGING stack.
//   node ops\e2e\loadtest.js [--levels 10,25,50] [--perLevel 100]
// Sends the same SubToDB SELECT messages the web gateway sends, read-only, marked SpecialMission=LoadTest,
// and measures the time until the answer arrives on SubFrJava. Refuses the production Redis (6379).
"use strict";
const path = require("path");
const Redis = require(path.join(process.env.DG_STAGE_DIR || "C:\\app_datagov_stage", "node_modules", "ioredis"));

const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : d; };
const PORT = parseInt(process.env.DG_REDIS_PORT || "6380", 10);
if (PORT === 6379) { console.error("refusing the production Redis"); process.exit(2); }
const LEVELS = arg("levels", "10,25,50").split(",").map(Number);
const PER_LEVEL = parseInt(arg("perLevel", "100"), 10);
const TIMEOUT_MS = 120000;

const QUERIES = [
  { w: 7, table: "C##DATADMIN.SEC_PERM_TABLES", sel: "SELECT cast('  ' as varchar2(100)) myrowid, SCOPE_CODE, TABLE_NAME FROM C##DATADMIN.SEC_PERM_TABLES", paging: " " },
  { w: 3, table: "PARTB_STATIC_ALLCODES", sel: "SELECT cast('  ' as varchar2(100)) myrowid, a.* FROM PARTB_STATIC_ALLCODES a", paging: " OFFSET 0 ROWS FETCH NEXT 10000 ROWS ONLY " },
];
const bag = [];
QUERIES.forEach((q) => { for (let i = 0; i < q.w; i++) bag.push(q); });

function message(id, q) {
  const user = { User: "DG_STAGE_ADMIN", TableName: q.table, SocketChannel: "Data", MyAction: "SELECT",
    SpecialMission: "LoadTest", SpecialMessage: {}, SocketId: id };
  return JSON.stringify({ UserHeader: user, Data: { UserData: user,
    ActionArray: [{ Select: q.sel, Where: " ", GroupBy: " ", Having: " ", OrderBy: " ", Paging: q.paging }] } });
}
const pct = (a, p) => a.length ? a[Math.min(a.length - 1, Math.floor(p / 100 * a.length))] : 0;

(async () => {
  const pub = new Redis({ host: "127.0.0.1", port: PORT });
  const sub = new Redis({ host: "127.0.0.1", port: PORT });
  const info = await pub.info("server");
  if (!/tcp_port:(\d+)/.test(info) || RegExp.$1 === "6379") throw new Error("not the staging Redis");
  const pending = new Map();
  sub.on("message", (ch, msg) => {
    const m = msg.match(/"SocketId"\s*:\s*"(lt-[^"]+)"/);
    if (!m || !pending.has(m[1])) return;
    const p = pending.get(m[1]);
    pending.delete(m[1]);
    p.resolve({ ms: Date.now() - p.t0, bytes: msg.length });
  });
  await sub.subscribe("SubFrJava");
  let seq = 0;
  const results = [];
  for (const conc of LEVELS) {
    const lat = [];
    let bytes = 0, timeouts = 0, sent = 0;
    const t0 = Date.now();
    async function worker() {
      while (sent < PER_LEVEL) {
        sent++;
        const id = "lt-" + conc + "-" + (++seq);
        const q = bag[seq % bag.length];
        const r = await new Promise((resolve) => {
          const timer = setTimeout(() => { pending.delete(id); resolve(null); }, TIMEOUT_MS);
          pending.set(id, { t0: Date.now(), resolve: (v) => { clearTimeout(timer); resolve(v); } });
          pub.publish("SubToDB", message(id, q));
        });
        if (!r) timeouts++; else { lat.push(r.ms); bytes += r.bytes; }
      }
    }
    await Promise.all(Array.from({ length: conc }, worker));
    const wall = (Date.now() - t0) / 1000;
    lat.sort((a, b) => a - b);
    const row = { concurrency: conc, requests: PER_LEVEL, ok: lat.length, timeouts, throughputPerSec: +(lat.length / wall).toFixed(1),
      p50ms: pct(lat, 50), p95ms: pct(lat, 95), maxMs: lat[lat.length - 1] || 0, MB: +(bytes / 1048576).toFixed(1) };
    results.push(row);
    console.log(JSON.stringify(row));
  }
  await sub.quit(); await pub.quit();
})().catch((e) => { console.error("loadtest failed:", e.message); process.exit(1); });
