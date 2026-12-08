// Prints a compact summary of an e2e report: node ops\e2e\summary.js <label>
const fs = require("fs");
const path = require("path");
const name = process.argv[2] || "smoke";
const r = JSON.parse(fs.readFileSync(path.join(__dirname, "out", name + "-report.json"), "utf8"));
const s = r.steps;
console.log(`[${name}] login page ${s.loginPageLoadMs} ms / ${s.loginPageKB} KB / ${s.loginPageRequests} req; ` +
  `login ${s.loginMs} ms (${s.loggedIn ? "OK" : "FAILED " + (s.loginError || "")}); user=${s.userLabel}; menus=${s.menuItems}; ` +
  `socket after login ${s.wsKBAfterLogin} KB`);
for (const t of s.tables || []) {
  console.log(`  ${t.ok ? "OK  " : "FAIL"} search ${String(t.searchMs).padStart(5)} ms  rows ${String(t.rowsRendered).padStart(3)}  errs ${t.newErrors}  ${t.menu}  | ${t.footer}`);
}
console.log(`  errors: console ${r.consoleErrors.length}, page ${r.pageErrors.length}, failed requests ${r.failedRequests.length}, http>=400 ${r.httpErrors.length}`);
for (const k of ["pageErrors", "consoleErrors", "failedRequests", "httpErrors"]) r[k].slice(0, 5).forEach((x) => console.log("    " + k + ": " + x));
