// 20261120: HTML templates served straight from disk (in-memory, reloaded when the file changes).
// Before, globalStore_NoLDAP.js copied MainTable.html into Redis once at startup, so an edited page needed
// "Refresh HTML" or a restart, and a Redis flush made logins hang on an empty template.
// Same callback shape as ClientStore.get(key, cb) so call sites only change the object they call.
"use strict";
const fs = require("fs");
const path = require("path");
const gParams = require("../MainParams.js");

const HTML_DIR = path.join(__dirname, "..", "public", "html");
const FILES = {
  htmlLogin: gParams.HtmlLogin,
  htmlTable: gParams.HtmlTable,
  htmlDashboard: gParams.HtmlDashboard,
  htmlMessage: gParams.HtmlMessage,
};
const cache = {}; // key -> { mtimeMs, size, text }

function readFresh(key) {
  const name = FILES[key];
  if (!name) throw new Error("htmlFileCache: unknown key " + key);
  const file = path.join(HTML_DIR, name);
  const st = fs.statSync(file); // ~microseconds; keeps edits visible on the next login
  const hit = cache[key];
  if (hit && hit.mtimeMs === st.mtimeMs && hit.size === st.size) return hit.text;
  const text = fs.readFileSync(file, "utf8");
  cache[key] = { mtimeMs: st.mtimeMs, size: st.size, text: text };
  return text;
}

function get(key, cb) {
  let text = null;
  let err = null;
  try {
    text = readFresh(key);
  } catch (e) {
    err = e;
    // keep serving the last good copy if the file is being rewritten right now
    if (cache[key]) text = cache[key].text;
  }
  setImmediate(function () {
    cb(text === null ? err : null, text);
  });
}

module.exports = { get: get, readFresh: readFresh };
