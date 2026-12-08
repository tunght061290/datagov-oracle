// SQL Studio authenticated reverse proxy (2026-11-19)
// Browser -> /api/studio/* (header X-Studio-Token) -> this proxy -> studio_server.py on 127.0.0.1:8095.
//  - The token is issued over the authenticated Socket.IO session (socket event "RequestStudioTicket") and kept
//    in Redis as studio_tkt:<token> -> user (sliding TTL).
//  - The role is read from Redis GlobalUser~<user> on every request, so role changes apply at once.
//  - Identity headers sent by the browser are dropped; the proxy sets X-Studio-User / X-Studio-Role and the shared
//    X-Studio-Internal-Key that studio_server.py requires (key file written by studio_server on first start).
"use strict";

const http = require("http");
const fs = require("fs");
const crypto = require("crypto");

const TOKEN_PREFIX = "studio_tkt:";
const USER_INDEX_PREFIX = "studio_tkt_user:";
const TOKEN_RE = /^[a-f0-9]{64}$/;
const DEFAULT_TTL_SEC = 12 * 3600;
const DEFAULT_MAX_BODY = 40 * 1024 * 1024;
// Never forwarded from the browser: identity / secrets / session cookies of the main app.
const STRIP_REQUEST_HEADERS = [
  "x-studio-user", "x-studio-role", "x-studio-internal-key", "x-studio-token",
  "cookie", "authorization", "x-forwarded-for", "x-forwarded-host",
];

function createStudioProxy(opts) {
  const host = opts.host || "127.0.0.1";
  const port = opts.port || 8095;
  const store = opts.ClientStore;
  const log = opts.log || function (m) { console.log(m); };
  const keyFile = opts.keyFile;
  const ttlSec = opts.ttlSec || DEFAULT_TTL_SEC;
  const maxBody = opts.maxBody || DEFAULT_MAX_BODY;
  const timeoutMs = opts.timeoutMs || 300000;

  let cachedKey = null;
  let cachedMtime = -1;

  function internalKey() {
    const env = process.env.STUDIO_INTERNAL_KEY;
    if (env && env.trim().length >= 32) return env.trim();
    try {
      const st = fs.statSync(keyFile);
      if (st.mtimeMs !== cachedMtime) {
        cachedKey = fs.readFileSync(keyFile, "utf8").trim();
        cachedMtime = st.mtimeMs;
      }
      return cachedKey && cachedKey.length >= 32 ? cachedKey : null;
    } catch (e) {
      return null;
    }
  }

  function sendJson(res, code, body) {
    if (res.headersSent) return;
    const raw = JSON.stringify(body);
    res.writeHead(code, {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Length": Buffer.byteLength(raw),
      "Cache-Control": "no-store",
    });
    res.end(raw);
  }

  // Issue a Studio token for an already authenticated user (call only with a server-side trusted user name).
  function issueTicket(user, cb) {
    if (!user) return cb(new Error("no user"));
    const token = crypto.randomBytes(32).toString("hex");
    store.set(TOKEN_PREFIX + token, String(user), "EX", ttlSec, function (err) {
      if (err) return cb(err, null);
      // per-user index so that a DataGov logout also ends the user's Studio tabs (revokeUser)
      const idx = USER_INDEX_PREFIX + String(user);
      store.sadd(idx, token, function () {
        store.expire(idx, ttlSec, function () {});
      });
      cb(null, token);
    });
  }

  function revokeTicket(token, cb) {
    if (!TOKEN_RE.test(token || "")) return cb && cb(null);
    store.del(TOKEN_PREFIX + token, function (err) { if (cb) cb(err || null); });
  }

  function revokeUser(user, cb) {
    if (!user) return cb && cb(null);
    const idx = USER_INDEX_PREFIX + String(user);
    store.smembers(idx, function (err, tokens) {
      if (err) return cb && cb(err);
      const keys = (tokens || []).filter(function (t) { return TOKEN_RE.test(t); })
        .map(function (t) { return TOKEN_PREFIX + t; });
      keys.push(idx);
      store.del(keys, function (err2) {
        log("StudioProxy~revoked " + (keys.length - 1) + " Studio token(s) of user=" + user);
        if (cb) cb(err2 || null);
      });
    });
  }

  // token -> {user, role}; cb(errCode, identity)
  function resolveIdentity(token, cb) {
    if (!TOKEN_RE.test(token || "")) return cb(401);
    store.get(TOKEN_PREFIX + token, function (err, user) {
      if (err) return cb(503);
      if (!user) return cb(401);
      store.get("GlobalUser~" + user, function (err2, reply) {
        if (err2) return cb(503);
        if (!reply) return cb(403); // user no longer in VWSEC_ONLYROLE_USER cache
        let role = "";
        try { role = (JSON.parse(reply) || {}).Role || ""; } catch (e) { role = ""; }
        store.expire(TOKEN_PREFIX + token, ttlSec, function () {});
        store.expire(USER_INDEX_PREFIX + String(user), ttlSec, function () {});
        cb(0, { user: String(user), role: String(role) });
      });
    });
  }

  function handler(req, res) {
    const key = internalKey();
    if (!key) {
      log("StudioProxy~internal key file missing: " + keyFile);
      return sendJson(res, 503, { ok: false, error: "Dịch vụ Biến đổi dữ liệu đang khởi động hoặc tạm thời gián đoạn. Vui lòng thử lại sau." });
    }
    const declared = parseInt(req.headers["content-length"] || "0", 10);
    if (declared > maxBody) {
      return sendJson(res, 413, { ok: false, error: "Yêu cầu quá lớn (tối đa " + Math.round(maxBody / 1048576) + " MB)." });
    }
    const token = String(req.headers["x-studio-token"] || "").trim();
    resolveIdentity(token, function (code, ident) {
      if (code) {
        const msg = code === 401
          ? "Phiên làm việc không hợp lệ hoặc đã hết hạn. Hãy mở lại mục Biến đổi dữ liệu từ màn hình DataGov."
          : code === 403 ? "Tài khoản không còn quyền truy cập DataGov."
          : "Không đọc được phiên (Redis).";
        return sendJson(res, code, { ok: false, error: msg, auth: code === 401 ? "expired" : "denied" });
      }
      const headers = {};
      Object.keys(req.headers).forEach(function (h) {
        if (STRIP_REQUEST_HEADERS.indexOf(h.toLowerCase()) === -1) headers[h] = req.headers[h];
      });
      headers.host = host + ":" + port;
      headers["x-studio-user"] = ident.user;
      headers["x-studio-role"] = ident.role;
      headers["x-studio-internal-key"] = key;
      if (req.method !== "GET") {
        log("StudioProxy~" + req.method + " " + req.url + " user=" + ident.user + " role=" + ident.role);
      }

      let finished = false;
      const proxyReq = http.request(
        { hostname: host, port: port, path: "/api/studio" + (req.url || ""), method: req.method, headers: headers, timeout: timeoutMs },
        function (proxyRes) {
          finished = true;
          const outHeaders = {};
          Object.keys(proxyRes.headers).forEach(function (h) {
            if (!/^access-control-/i.test(h)) outHeaders[h] = proxyRes.headers[h];
          });
          res.writeHead(proxyRes.statusCode || 502, outHeaders);
          proxyRes.on("error", function (err) {
            log("StudioProxy~proxyRes error=" + err.message);
            if (!res.writableEnded) res.end();
          });
          proxyRes.pipe(res, { end: true });
        }
      );
      res.on("close", function () {
        if (!res.writableEnded) {
          finished = true;
          proxyReq.destroy();
        }
      });
      proxyReq.on("timeout", function () {
        finished = true;
        proxyReq.destroy();
        sendJson(res, 504, { ok: false, error: "Yêu cầu quá thời gian chờ (" + Math.round(timeoutMs / 1000) + "s)." });
      });
      proxyReq.on("error", function (err) {
        if (finished) return;
        finished = true;
        log("StudioProxy~error=" + err.message);
        sendJson(res, 502, { ok: false, error: "Không kết nối được dịch vụ Biến đổi dữ liệu. Vui lòng thử lại sau." });
      });
      let received = 0;
      req.on("data", function (chunk) {
        received += chunk.length;
        if (received > maxBody) {
          req.unpipe(proxyReq);
          proxyReq.destroy();
          sendJson(res, 413, { ok: false, error: "Yêu cầu quá lớn." });
          req.resume();
        }
      });
      req.pipe(proxyReq, { end: true });
    });
  }

  return { handler: handler, issueTicket: issueTicket, revokeTicket: revokeTicket, revokeUser: revokeUser, resolveIdentity: resolveIdentity };
}

module.exports = { createStudioProxy: createStudioProxy, TOKEN_PREFIX: TOKEN_PREFIX };
