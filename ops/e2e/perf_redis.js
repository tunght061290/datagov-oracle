// Server side of perf_ui.js (2026-11-26): listens to every Redis channel of the STAGING stack (6380) and pairs each
// DgGov request (SubToDB, rid) with Java's answer, printing Java time (request published -> answer published) and the
// answer size. Run it next to perf_ui.js:   node ops\e2e\perf_redis.js [seconds]
"use strict";
const path = require("path");
const Redis = require(path.join("C:\\app_datagov_stage", "node_modules", "ioredis"));

const secs = Number(process.argv[2] || 120);
const port = Number(process.env.DG_REDIS_PORT || 6380);
const sub = new Redis({ port });
const asked = new Map();
const rows = [];
sub.psubscribe("*");
sub.on("pmessage", (_p, ch, msg) => {
  const now = Date.now();
  if (ch === "SubToDB") {
    try {
      const h = JSON.parse(msg).UserHeader || {};
      const m = h.SpecialMessage;
      if (m && m.rid) asked.set(m.rid, { op: m.op, at: now });
    } catch (e) { /* not ours */ }
    return;
  }
  const i = msg.indexOf('"rid":"');
  if (i < 0) return;
  const rid = msg.slice(i + 7, msg.indexOf('"', i + 7));
  const q = asked.get(rid);
  if (!q) return;
  asked.delete(rid);
  rows.push({ op: q.op, ms: now - q.at, kb: Math.round(msg.length / 1024) });
  console.log(q.op.padEnd(16) + String(now - q.at).padStart(6) + " ms " + String(Math.round(msg.length / 1024)).padStart(7) + " KB  (" + ch + ")");
});
setTimeout(() => { sub.quit(); process.exit(0); }, secs * 1000);
