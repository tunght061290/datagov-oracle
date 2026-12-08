// Newline flattening of the "CreateView" socket payload (XPUPDATE020926), made safe (2026-11-19).
// The original code ran  JSON.stringify(obj).replace(/\\n/g, ' ')  on the JSON text, which
//  1. turned "-- comment\nFROM t" into "-- comment FROM t": everything after a line comment became comment,
//     so the view/query silently lost the rest of its SQL;
//  2. matched the "\n" inside an escaped backslash ("\\n" in JSON = a literal backslash + n in the SQL) and left
//     an invalid JSON escape ("\ ") behind.
// Here the replacement runs on the parsed object: in SQL fields every "-- text" line comment (outside string
// literals, quoted identifiers and block comments) becomes "/* text */" first, then newlines become spaces exactly
// as before. Output is byte-identical to the old behaviour for SQL without line comments or backslashes.
"use strict";

const SQL_KEYS = ["Create View", "Select"];
const Q_CLOSERS = { "[": "]", "{": "}", "(": ")", "<": ">" };

// Convert "-- text" line comments to "/* text */" without touching anything else.
function lineCommentsToBlock(sql) {
  if (typeof sql !== "string" || sql.indexOf("--") === -1) return sql;
  let out = "";
  let i = 0;
  const n = sql.length;
  while (i < n) {
    const c = sql[i];
    const next = i + 1 < n ? sql[i + 1] : "";
    // Oracle alternative quoting q'[...]' / Q'{...}' / nq'...'
    if ((c === "q" || c === "Q") && next === "'" && i + 2 < n && !/[A-Za-z0-9_$#]/.test(i > 0 ? sql[i - 1] : "")) {
      const open = sql[i + 2];
      const close = Q_CLOSERS[open] || open;
      const end = sql.indexOf(close + "'", i + 3);
      const stop = end === -1 ? n : end + 2;
      out += sql.slice(i, stop);
      i = stop;
      continue;
    }
    if (c === "'" || c === '"' || c === "`") {
      // quoted literal / identifier; a doubled quote is an escaped quote
      let j = i + 1;
      while (j < n) {
        if (sql[j] === c) {
          if (j + 1 < n && sql[j + 1] === c) { j += 2; continue; }
          break;
        }
        if (c !== "`" && sql[j] === "\\" && j + 1 < n) { j += 2; continue; } // MySQL-style backslash escape
        j++;
      }
      const stop = Math.min(n, j + 1);
      out += sql.slice(i, stop);
      i = stop;
      continue;
    }
    if (c === "/" && next === "*") {
      const end = sql.indexOf("*/", i + 2);
      const stop = end === -1 ? n : end + 2;
      out += sql.slice(i, stop);
      i = stop;
      continue;
    }
    if (c === "-" && next === "-") {
      let j = sql.indexOf("\n", i + 2);
      if (j === -1) j = n;
      let text = sql.slice(i + 2, j).replace(/\r$/, "");
      text = text.replace(/\*\//g, "* /"); // a "*/" inside the comment would end the block comment early
      out += "/*" + text + " */";
      i = j; // the newline itself is kept (flattened afterwards like any other newline)
      continue;
    }
    out += c;
    i++;
  }
  return out;
}

function flattenString(s, isSql) {
  let v = isSql ? lineCommentsToBlock(s) : s;
  return v.replace(/\n/g, " ").replace(/ /g, " ");
}

// Returns a deep copy of obj with every string flattened (SQL fields made comment-safe first).
function flattenPayloadNewlines(obj, keyName) {
  if (typeof obj === "string") return flattenString(obj, SQL_KEYS.indexOf(keyName) !== -1);
  if (Array.isArray(obj)) return obj.map(function (v) { return flattenPayloadNewlines(v, keyName); });
  if (obj && typeof obj === "object") {
    const out = {};
    Object.keys(obj).forEach(function (k) {
      out[flattenString(k, false)] = flattenPayloadNewlines(obj[k], k);
    });
    return out;
  }
  return obj;
}

module.exports = { lineCommentsToBlock: lineCommentsToBlock, flattenPayloadNewlines: flattenPayloadNewlines };
