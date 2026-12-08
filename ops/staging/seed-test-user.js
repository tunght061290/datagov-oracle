// Creates the synthetic login DG_STAGE_ADMIN in the STAGING Redis only (a copy of an ADMIN user's cache entries,
// with a random password). Production Redis (6379) is refused. Also drops the copied login sessions.
//   node ops\staging\seed-test-user.js            (run with the staging node_modules: NODE_PATH or cwd = stage)
// Writes the credentials to C:\app_datagov_stage\test-user.json (outside the repo).
"use strict";
const path = require("path");
const fs = require("fs");
const STAGE = process.env.DG_STAGE_DIR || "C:\\app_datagov_stage";
const req = (m) => require(path.join(STAGE, "node_modules", m));
const Redis = req("ioredis");
const bcrypt = req("bcrypt");
const crypto = require("crypto");

const PORT = parseInt(process.env.DG_REDIS_PORT || "6380", 10);
if (PORT === 6379) {
  console.error("refusing to touch the production Redis (6379)");
  process.exit(2);
}
const TEST_USER = "DG_STAGE_ADMIN";

(async () => {
  const r = new Redis({ host: "127.0.0.1", port: PORT, maxRetriesPerRequest: 2 });
  const info = await r.info("server");
  if (!/tcp_port:6380/.test(info) && PORT === 6380) throw new Error("not the staging Redis");
  const users = JSON.parse((await r.get("UserList")) || "{}");
  const template = Object.keys(users).find((u) => users[u].Role === "ADMIN" && u !== TEST_USER);
  if (!template) throw new Error("no ADMIN user in the staging UserList");
  const password = "Stg-" + crypto.randomBytes(9).toString("base64url");
  const entry = Object.assign({}, users[template], { User: TEST_USER, Name: "Staging test admin", Pwd: bcrypt.hashSync(password, 10) });
  users[TEST_USER] = entry;
  await r.set("UserList", JSON.stringify(users));
  const gu = await r.get("GlobalUser~" + template);
  if (gu) {
    const obj = JSON.parse(gu);
    await r.set("GlobalUser~" + TEST_USER, JSON.stringify(obj).split(JSON.stringify(template)).join(JSON.stringify(TEST_USER)));
  }
  // governance test accounts (exist in SECTB_USER_DEF with unusable passwords): give them a staging-only password
  const extra = {};
  // DGT_VIEWER is in the empty test role DGT_ROLE (access-request tests): its Redis entry is cloned from a read-only user;
  // the workspace takes rights from Oracle, the cloned classic menu is only cosmetic in staging
  for (const [u, role, tplRole] of [["DGT_MAKER", "VNPT_PARAM"], ["DGT_CHECKER", "VNPT_STEWARD"], ["DGT_ADMIN", "ADMIN"], ["DGT_VIEWER", "DGT_ROLE", "VNPT_VIEWER"]]) {
    const tpl = Object.keys(users).find((k) => users[k].Role === (tplRole || role) && !k.startsWith("DGT_") && k !== TEST_USER)
      || (tplRole ? Object.keys(users).find((k) => users[k].Role && users[k].Role !== "ADMIN" && !k.startsWith("DGT_") && k !== TEST_USER) : null);
    if (!tpl) continue;
    const pw = "Stg-" + crypto.randomBytes(9).toString("base64url");
    users[u] = Object.assign({}, users[tpl], { User: u, Name: "Kiem thu " + u, Role: role, Pwd: bcrypt.hashSync(pw, 10) });
    const tg = await r.get("GlobalUser~" + tpl);
    if (tg) await r.set("GlobalUser~" + u, JSON.stringify(JSON.parse(tg)).split(JSON.stringify(tpl)).join(JSON.stringify(u)));
    extra[u] = { password: pw, role: role };
  }
  await r.set("UserList", JSON.stringify(users));
  const sessions = await r.keys("session*");
  if (sessions.length) await r.del(sessions);
  fs.writeFileSync(path.join(STAGE, "test-user.json"), JSON.stringify({ user: TEST_USER, password: password, role: entry.Role }, null, 2));
  fs.writeFileSync(path.join(STAGE, "test-users.json"), JSON.stringify(extra, null, 2));
  console.log(`staging user ${TEST_USER} (role ${entry.Role}, cloned from an ADMIN entry) + ${Object.keys(extra).join(", ")}; dropped ${sessions.length} copied sessions`);
  await r.quit();
})().catch((e) => {
  console.error("seed failed:", e.message);
  process.exit(1);
});
