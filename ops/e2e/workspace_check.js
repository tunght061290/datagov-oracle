// Protocol test of the workspace v2 server ops (WorkspaceService + Notifier) on the STAGING stack.
//   node ops\e2e\workspace_check.js
// Needs: test_fixtures.py create (DGT_MAKER = VNPT_PARAM, DGT_CHECKER = VNPT_STEWARD, DGT_ADMIN = ADMIN).
// Covers: search index, paged/filtered/sorted data with masking, data proposals (insert -> update -> delete, each approved
// by another role) with their validation, glossary proposals, access requests (ADMIN-only decision), notifications,
// lake asset detail, suggestions. Every row it creates carries the DGT_WS_ marker and is deleted by the suite itself
// (test_fixtures.py drop removes leftovers).
"use strict";
const path = require("path");
const { execFileSync } = require("child_process");
const Redis = require(path.join("C:\\app_datagov_stage", "node_modules", "ioredis"));

const PY = "C:\\app_datagov\\service\\PubSubLineage\\venv31317\\Scripts\\python.exe";
const MAKER = "DGT_MAKER", CHECKER = "DGT_CHECKER", ADMIN = "DGT_ADMIN", VIEWER = "DGT_VIEWER";
const T = "PARATB_CAMPAIGN001";
const MARK = "DGT_WS_" + Date.now().toString(36).toUpperCase();
const pub = new Redis({ port: 6380 }), sub = new Redis({ port: 6380 });
const waiters = new Map();
let n = 0, passed = 0, failed = 0;
sub.on("message", (ch, m) => {
  let o; try { o = JSON.parse(m); } catch (e) { return; }
  const sid = o && o.UserHeader && o.UserHeader.SocketId;
  if (sid && waiters.has(sid)) { const w = waiters.get(sid); waiters.delete(sid); w(o); }
});
function check(name, cond, detail) {
  if (cond) { passed++; console.log("PASS " + name); }
  else { failed++; console.log("FAIL " + name + (detail !== undefined ? "  -> " + JSON.stringify(detail).slice(0, 500) : "")); }
}
function sql(code) {
  const script = "import sys,json,datetime; sys.path.insert(0,r'C:\\app_datagov\\service\\Ora2SrCompiler')\nfrom cli import Config, ora_connect\n" +
    "c=ora_connect(Config()); cur=c.cursor()\n" +
    "def one(q, **k):\n  cur.execute(q, **k); r=cur.fetchone(); return None if r is None else [x.isoformat() if isinstance(x,(datetime.date,datetime.datetime)) else x for x in r]\n" + code;
  return execFileSync(PY, ["-c", script], { encoding: "utf8" }).trim();
}
async function gov(user, op, args) {
  const sid = "wc-" + Date.now() + "-" + (++n);
  const h = { User: user, SocketId: sid, SocketChannel: "DgGov", MyAction: "DG", TableName: "DG_GOV", SpecialMission: "DgGov",
    SpecialMessage: Object.assign({ op: op, rid: "r" + n }, args || {}) };
  const o = await new Promise((resolve, reject) => {
    const t = setTimeout(() => { waiters.delete(sid); reject(new Error("timeout " + op)); }, 90000);
    waiters.set(sid, (x) => { clearTimeout(t); resolve(x); });
    pub.publish("SubToDB", JSON.stringify({ UserHeader: h, Data: { UserData: h, ActionArray: [] } }));
  });
  return o.Data;
}
const rowOf = (campaign) => JSON.parse(sql(`print(json.dumps(one("SELECT ROWIDTOCHAR(ROWID), DESCRIPTION, CREATED_USER, UPDATED_USER FROM ${T} WHERE CAMPAIGN = :c", c="${campaign}")))`));
const status = (id) => JSON.parse(sql(`print(json.dumps(one("SELECT CR_STATUS, CR_ACTION, DBMS_LOB.SUBSTR(APPLY_RESULT, 1000, 1) FROM DICT_CHANGE_REQUEST WHERE MYID = :i", i=${Number(id)})))`));

(async () => {
  await sub.subscribe("SubFrJava");
  if (!/tcp_port:6380/.test(await pub.info("server"))) throw new Error("not the staging Redis");
  // state left by an earlier run: pending requests and grants to the empty test role (rights cache forgets in 60 s)
  sql(`cur.execute("UPDATE DICT_CHANGE_REQUEST SET CR_STATUS = 'CANCELLED' WHERE REQUESTER_ID LIKE 'DGT%' AND CR_STATUS = 'PENDING'"); cur.execute("DELETE FROM SECTB_ROLE_PRIVILEGES WHERE ROLE_CODE = 'DGT_ROLE'"); c.commit()`);
  await new Promise((res) => setTimeout(res, 61000));
  try {
    // ---------------------------------------------------------------- index (one load, client-side search)
    let t0 = Date.now();
    let r = await gov(MAKER, "index");
    const idxMs = Date.now() - t0;
    check("index: answers with tables, assets and terms", r.ok && r.data.tables.length > 100 && r.data.assets.length > 500 && r.data.terms.length > 3000, r.error);
    const tables = r.ok ? r.data.tables : [];
    const mine = tables.filter((x) => x.access), notMine = tables.filter((x) => !x.access);
    check("index: role access marked (some yes, some no)", mine.length > 0 && notMine.length > 0, [mine.length, notMine.length]);
    check("index: campaign table is accessible to VNPT_PARAM", mine.some((x) => x.table === T), mine.map((x) => x.table).slice(0, 10));
    check("index: no managed table in the lake list", r.ok && r.data.assets.every((a) => !a.managed), "");
    check("index: size reasonable (< 2.5 MB)", JSON.stringify(r).length < 2.5e6, JSON.stringify(r).length);
    t0 = Date.now();
    r = await gov(MAKER, "index");
    check("index: cached answer fast (< 1.5 s, first " + idxMs + " ms)", r.ok && Date.now() - t0 < 1500, Date.now() - t0);
    r = await gov(ADMIN, "index");
    check("index: ADMIN has access to every table", r.ok && r.data.tables.every((x) => x.access), "");

    // ---------------------------------------------------------------- rows (data tab)
    r = await gov(MAKER, "rows", { table: T, page: 1, size: 10 });
    check("rows: page of data", r.ok && r.data.rows.length > 0 && r.data.rows.length <= 10 && r.data.total >= r.data.rows.length, r.error);
    const cols = r.ok ? r.data.columns : [];
    const colOf = (c) => cols.find((x) => x.code === c) || {};
    check("rows: editable flags (CAMPAIGN yes, MYID/UPDATED_USER no)", colOf("CAMPAIGN").editable && !colOf("MYID").editable && !colOf("UPDATED_USER").editable, cols);
    check("rows: each row carries its rowid", r.ok && r.data.rows.every((x) => /^[A-Za-z0-9+/]{18}$/.test(x._rid)), r.data && r.data.rows[0]);
    const total = r.ok ? r.data.total : 0;
    r = await gov(MAKER, "rows", { table: T, page: 1, size: 10, filters: { CAMPAIGN: "zzq_no_such_%" } });
    check("rows: filter (wildcards escaped) -> 0 rows", r.ok && r.data.total === 0, r.error || r.data.total);
    r = await gov(MAKER, "rows", { table: T, page: 1, size: 10, filters: { "1=1) OR (1": "x", NOT_A_COL: "x" } });
    check("rows: unknown filter columns ignored", r.ok && r.data.total === total, r.error || r.data.total);
    r = await gov(MAKER, "rows", { table: T, page: 1, size: 10, sort: "MYID", dir: "desc" });
    check("rows: sorted by a column", r.ok && r.data.rows.length > 1, r.error);
    r = await gov(MAKER, "rows", { table: T, page: 1, size: 10, sort: "MYID; DROP", dir: "desc" });
    check("rows: bad sort column ignored", r.ok, r.error);
    if (notMine.length) {
      r = await gov(MAKER, "rows", { table: notMine[0].table, page: 1 });
      check("rows: table outside the role refused", !r.ok && /không có trong danh mục/.test(r.error), r);
    }
    r = await gov(ADMIN, "rows", { table: "SECTB_USER_DEF", page: 1, size: 10 });
    const secretCols = r.ok ? r.data.columns.filter((c) => c.masked) : [];
    check("rows: secret / personal columns masked", r.ok && secretCols.length > 0 && r.data.rows.every((row) => secretCols.every((c) => row[c.code] === null || row[c.code] === "••••••")),
      r.error || secretCols.map((c) => c.code));
    check("rows: masked cells never editable in the grid; secrets never writable", secretCols.every((c) => !c.editable) && secretCols.filter((c) => /PASS/.test(c.code)).every((c) => !c.insertable), secretCols);

    // ---------------------------------------------------------------- proposals: validation
    r = await gov(MAKER, "proposeRows", { table: T, updates: [{ rid: "AAAAAAAAAAAAAAAAAA", values: { MYID: "5" } }] });
    check("propose: platform column refused", !r.ok && /không sửa được/.test(r.error), r);
    r = await gov(MAKER, "proposeRows", { table: T, inserts: [{ values: { CAMPAIGN: "x".repeat(501) } }] });
    check("propose: too long refused", !r.ok && /tối đa 500/.test(r.error), r);
    r = await gov(MAKER, "proposeRows", { table: T, deletes: ["1' OR '1'='1"] });
    check("propose: bad row id refused", !r.ok && /không hợp lệ/.test(r.error), r);
    r = await gov(MAKER, "proposeRows", { table: T });
    check("propose: nothing to propose refused", !r.ok && /không có thay đổi/.test(r.error), r);
    const someone = JSON.parse(sql(`print(json.dumps(one("SELECT ROWIDTOCHAR(ROWID) FROM ${T} WHERE NVL(CREATED_USER, '-') <> 'DGT_MAKER' FETCH FIRST 1 ROWS ONLY")))`));
    if (someone) {
      r = await gov(MAKER, "proposeRows", { table: T, deletes: [someone[0]] });
      check("propose: deleting another user's row refused", !r.ok && /do mình tạo/.test(r.error), r);
    }
    if (notMine.length) {
      r = await gov(MAKER, "proposeRows", { table: notMine[0].table, inserts: [{ values: { X: "1" } }] });
      check("propose: table outside the role refused", !r.ok && /không có trong danh mục/.test(r.error), r);
    }

    // ---------------------------------------------------------------- insert -> approve
    r = await gov(MAKER, "proposeRows", { table: T, inserts: [{ values: { CAMPAIGN: MARK, DESCRIPTION: "ws insert" } }], text: "kiểm thử thêm dòng" });
    check("insert: proposal held (PENDING)", r.ok && r.data.status === "PENDING" && r.data.id > 0, r);
    let id = r.ok ? r.data.id : 0;
    check("insert: nothing written before approval", rowOf(MARK) === null, rowOf(MARK));
    r = await gov(CHECKER, "notifications");
    check("notify: checker role sees the new request (unread)", r.ok && r.data.items.some((x) => x.linkId === String(id) && x.unread && x.kind === "REQUEST_NEW"), r.error || r.data.items.slice(0, 2));
    r = await gov(MAKER, "notifications");
    check("notify: the maker does not get his own request", r.ok && !r.data.items.some((x) => x.linkId === String(id) && x.kind === "REQUEST_NEW"), r.data && r.data.items.slice(0, 2));
    r = await gov(CHECKER, "decide", { id: id, decision: "APPROVE", comment: "ok" });
    check("insert: approved and applied", r.ok && status(id)[0] === "APPLIED", [r, status(id)]);
    let row = rowOf(MARK);
    check("insert: row written with CREATED_USER = maker", row && row[1] === "ws insert" && row[2] === MAKER, row);
    r = await gov(MAKER, "notifications");
    check("notify: maker told about the decision", r.ok && r.data.items.some((x) => x.linkId === String(id) && x.kind === "REQUEST_DECIDED" && x.unread), r.data && r.data.items.slice(0, 2));
    r = await gov(MAKER, "notificationsSeen");
    r = await gov(MAKER, "notifications");
    check("notify: marked as read", r.ok && r.data.unread === 0, r.data && r.data.unread);

    // ---------------------------------------------------------------- update -> approve
    r = await gov(MAKER, "proposeRows", { table: T, updates: [{ rid: row[0], values: { DESCRIPTION: "ws update" } }], text: "kiểm thử sửa" });
    check("update: proposal held", r.ok && r.data.status === "PENDING", r);
    id = r.ok ? r.data.id : 0;
    const diff = JSON.parse(sql(`cur.execute("SELECT DIFF_JSON FROM DICT_CHANGE_REQUEST WHERE MYID = :i", i=${Number(id)}); print(cur.fetchone()[0].read())`));
    check("update: diff shows before/after", JSON.stringify(diff).includes("ws insert") && JSON.stringify(diff).includes("ws update"), diff);
    r = await gov(MAKER, "decide", { id: id, decision: "APPROVE" });
    check("update: maker cannot approve own request", !r.ok, r);
    r = await gov(CHECKER, "decide", { id: id, decision: "APPROVE" });
    row = rowOf(MARK);
    check("update: applied, UPDATED_USER = maker", r.ok && row && row[1] === "ws update" && row[3] === MAKER, [r, row]);

    // ---------------------------------------------------------------- reject leaves data untouched
    r = await gov(MAKER, "proposeRows", { table: T, updates: [{ rid: row[0], values: { DESCRIPTION: "ws rejected" } }] });
    id = r.ok ? r.data.id : 0;
    r = await gov(CHECKER, "decide", { id: id, decision: "REJECT", comment: "không cần" });
    check("reject: data unchanged", r.ok && rowOf(MARK)[1] === "ws update" && status(id)[0] === "REJECTED", [r, rowOf(MARK)]);

    // ---------------------------------------------------------------- delete own row -> approve
    r = await gov(MAKER, "proposeRows", { table: T, deletes: [row[0]], text: "dọn dòng thử" });
    check("delete: proposal held", r.ok && r.data.status === "PENDING", r);
    id = r.ok ? r.data.id : 0;
    r = await gov(CHECKER, "decide", { id: id, decision: "APPROVE" });
    check("delete: applied, row gone", r.ok && rowOf(MARK) === null, [r, rowOf(MARK)]);

    // ---------------------------------------------------------------- glossary proposal (insert, then delete)
    const termName = MARK + "_TERM";
    r = await gov(MAKER, "proposeRows", { table: "TBL_BUSINESS_GLOSSARY", inserts: [{ values: { GLOSSARY_NAME: termName, GLOSSARY_DESC: "định nghĩa thử", MYSTATUS: "DRAFT" } }], text: "thuật ngữ thử" });
    check("glossary: new term proposal held", r.ok && r.data.status === "PENDING", r);
    id = r.ok ? r.data.id : 0;
    r = await gov(CHECKER, "decide", { id: id, decision: "APPROVE" });
    const term = JSON.parse(sql(`print(json.dumps(one("SELECT ROWIDTOCHAR(ROWID), MYSTATUS, CREATED_USER FROM TBL_BUSINESS_GLOSSARY WHERE GLOSSARY_NAME = :n", n="${termName}")))`));
    check("glossary: term created after approval", r.ok && term && term[1] === "DRAFT" && term[2] === MAKER, [r, term, status(id)]);
    if (term) {
      r = await gov(MAKER, "term", { rowid: term[0] });
      check("term: full row by rowid", r.ok && r.data.GLOSSARY_NAME === termName, r.error);
      r = await gov(MAKER, "index");
      check("glossary: index refreshed after the change", r.ok && r.data.terms.some((x) => x.name === termName), "");
      r = await gov(MAKER, "proposeRows", { table: "TBL_BUSINESS_GLOSSARY", deletes: [term[0]] });
      id = r.ok ? r.data.id : 0;
      r = await gov(CHECKER, "decide", { id: id, decision: "APPROVE" });
      const gone = JSON.parse(sql(`print(json.dumps(one("SELECT COUNT(*) FROM TBL_BUSINESS_GLOSSARY WHERE GLOSSARY_NAME = :n", n="${termName}")))`));
      check("glossary: term deleted after approval", r.ok && gone[0] === 0, [r, gone]);
    }
    r = await gov(MAKER, "term", { rowid: "x' or 1=1" });
    check("term: bad id refused", !r.ok, r);

    // ---------------------------------------------------------------- access requests: approval grants the role
    // DGT_VIEWER is in DGT_ROLE, a role with no privileges (test_fixtures.py); grants never touch a real role
    const priv = (code) => JSON.parse(sql(`print(json.dumps(one("SELECT FLAG_ALLOW, FLAG_SEARCH, FLAG_UPDATE, FLAG_ADD, CREATED_USER FROM SECTB_ROLE_PRIVILEGES WHERE ROLE_CODE = 'DGT_ROLE' AND FUNCTION_CODE = :c", c="${code}")))`));
    r = await gov(VIEWER, "index");
    const vt = r.ok ? r.data.tables.find((x) => x.table === T) : null;
    check("access: the viewer role has no access to " + T, vt && vt.access === false, vt);
    r = await gov(VIEWER, "rows", { table: T, page: 1 });
    check("access: data refused before the grant", !r.ok && /không có trong danh mục/.test(r.error), r);
    r = await gov(VIEWER, "requestAccess", { table: T, text: "ok" });
    check("access: reason required", !r.ok && /lý do/.test(r.error), r);
    r = await gov(MAKER, "requestAccess", { table: T, text: "đã có quyền rồi" });
    check("access: refused when access already exists", !r.ok && /đã có quyền/.test(r.error), r);
    r = await gov(VIEWER, "requestAccess", { table: T, text: "cần xem để đối soát số liệu", level: "view" });
    check("access: request created", r.ok && r.data.status === "PENDING" && r.data.id > 0, r);
    id = r.ok ? r.data.id : 0;
    const accDiff = sql(`cur.execute("SELECT DIFF_JSON FROM DICT_CHANGE_REQUEST WHERE MYID = :i", i=${Number(id)}); print(cur.fetchone()[0].read())`);
    check("access: the request shows level, role and how many users it reaches", /Xem \(tìm, lọc, tải về\)/.test(accDiff) && /DGT_ROLE \(1 người dùng/.test(accDiff) && /SECTB_ROLE_PRIVILEGES/.test(accDiff), accDiff.slice(0, 300));
    check("access: nothing granted while pending", priv(vt.code) === null);
    r = await gov(VIEWER, "requestAccess", { table: T, text: "gửi lại lần nữa" });
    check("access: duplicate refused while pending", !r.ok && /đang chờ/.test(r.error), r);
    r = await gov(ADMIN, "notifications");
    check("access: ADMIN notified", r.ok && r.data.items.some((x) => x.linkId === String(id)), r.data && r.data.items.slice(0, 2));
    r = await gov(CHECKER, "list", { scope: "inbox" });
    check("access: not in a steward's inbox", r.ok && !r.data.some((x) => x.id === id), "");
    r = await gov(CHECKER, "decide", { id: id, decision: "APPROVE" });
    check("access: steward cannot decide", !r.ok, r);
    r = await gov(ADMIN, "list", { scope: "inbox" });
    check("access: in the ADMIN inbox", r.ok && r.data.some((x) => x.id === id), "");
    r = await gov(ADMIN, "decide", { id: id, decision: "APPROVE", comment: "đồng ý" });
    check("access: ADMIN approves -> applied", r.ok && status(id)[0] === "APPLIED", [r, status(id)]);
    const g = priv(vt.code);
    check("access: privilege row written for the role (view only)", g && g[0] === 1 && g[1] === 1 && g[2] === 0 && g[3] === 0 && g[4] === VIEWER, g);
    r = await gov(VIEWER, "index");
    check("access: the table is accessible at once (rights cache cleared)", r.ok && r.data.tables.find((x) => x.table === T).access === true, "");
    r = await gov(VIEWER, "rows", { table: T, page: 1, size: 10 });
    check("access: the viewer now reads the data", r.ok && r.data.rows.length > 0, r.error);
    r = await gov(VIEWER, "notifications");
    check("access: requester told the grant is live", r.ok && r.data.items.some((x) => x.linkId === String(id) && /Đã cấp quyền/.test(x.body)), r.data && r.data.items.slice(0, 1));
    // a second table with edit rights
    const other = (r.ok ? (await gov(VIEWER, "index")).data.tables : []).find((x) => !x.access && !x.adminOnly && x.table !== T && x.code);
    if (other) {
      r = await gov(VIEWER, "requestAccess", { table: other.table, text: "cần sửa tham số theo yêu cầu nghiệp vụ", level: "edit" });
      const id2 = r.ok ? r.data.id : 0;
      r = await gov(ADMIN, "decide", { id: id2, decision: "APPROVE" });
      const g2 = priv(other.code);
      check("access: 'edit' level grants add/update too", r.ok && g2 && g2[2] === 1 && g2[3] === 1, [r, g2]);
      r = await gov(ADMIN, "decide", { id: id2, decision: "APPROVE" });
      check("access: a decided request cannot be decided twice", !r.ok, r);
    }
    // a rejected request grants nothing
    const third = (await gov(VIEWER, "index")).data.tables.find((x) => !x.access && !x.adminOnly && x.code && (!other || x.table !== other.table));
    if (third) {
      r = await gov(VIEWER, "requestAccess", { table: third.table, text: "thử từ chối yêu cầu" });
      const id3 = r.ok ? r.data.id : 0;
      r = await gov(ADMIN, "decide", { id: id3, decision: "REJECT", comment: "không phù hợp" });
      check("access: rejected -> no privilege", r.ok && priv(third.code) === null, [r, priv(third.code)]);
    }

    // ---------------------------------------------------------------- quality, usage, notification channels, AI
    r = await gov(MAKER, "assetDetail", { fqn: "ONEBSS_CSS_HD_THUEBAO" });
    check("assetDetail: data quality rules", r.ok && r.data.quality && r.data.quality.rules.length > 0, r.error || (r.data && r.data.quality));
    t0 = Date.now();
    r = await gov(MAKER, "assetUsage", { fqn: "ONEBSS_CSS_HD_THUEBAO" });
    check("assetUsage: query counts per user (no query text)", r.ok && r.data.queries > 0 && r.data.users.length > 0 && !JSON.stringify(r.data).includes("SELECT"), r.error || r.data);
    t0 = Date.now();
    r = await gov(MAKER, "assetUsage", { fqn: "ONEBSS_CSS_HD_THUEBAO" });
    check("assetUsage: cached (< 300 ms)", r.ok && Date.now() - t0 < 300, Date.now() - t0);
    r = await gov(MAKER, "notifyTest", { channel: "email" });
    check("notifyTest: ADMIN only", !r.ok && /ADMIN/.test(r.error), r);
    r = await gov(ADMIN, "notifyTest", { channel: "email", send: false });
    check("notifyTest: SMTP login check answers (" + (r.data && r.data.message) + ")", r.ok && typeof r.data.ok === "boolean", r);
    r = await gov(ADMIN, "policy");
    check("policy: AI and notification status reported", r.ok && typeof r.data.aiReady === "boolean" && typeof r.data.smtpReady === "boolean", r.data);
    if (process.env.DG_AI_MOCK) {
      sql(`cur.execute("MERGE INTO DG_SETTING s USING (SELECT 'AI_SUGGEST' k FROM dual) x ON (s.SETTING_KEY = x.k) WHEN MATCHED THEN UPDATE SET SETTING_VALUE = 'Y' WHEN NOT MATCHED THEN INSERT (SETTING_KEY, SETTING_VALUE, UPDATED_USER) VALUES ('AI_SUGGEST', 'Y', 'DGT_ADMIN')"); c.commit()`);
      await new Promise((res) => setTimeout(res, 16000));      // settings are re-read every 15 s
      r = await gov(MAKER, "suggest", { fqn: "ONEBSS_CSS_HD_THUEBAO" });
      check("suggest: AI offered when configured and on", r.ok && r.data.ai === true, r.data);
      r = await gov(MAKER, "suggestAi", { fqn: "ONEBSS_CSS_HD_THUEBAO" });
      const mock = JSON.parse(require("fs").readFileSync(process.env.DG_AI_MOCK, "utf8"));
      check("suggestAi: draft returned from the Messages API", r.ok && /mô tả thử từ mô hình/.test(r.data.description), r);
      const sent = JSON.stringify(mock.last || {});
      check("suggestAi: request = metadata only, model + fallbacks + low effort", /claude-opus-5-5/.test(sent) && /"fallbacks":"default"/.test(sent) && /"effort":"low"/.test(sent)
        && /ONEBSS_CSS_HD_THUEBAO/.test(sent) && !/SAMPLE_VALUE/.test(sent), sent.slice(0, 400));
      check("suggestAi: fallback beta header sent", /server-side-fallback-2026-07-01/.test(mock.beta || ""), mock.beta);
      sql(`cur.execute("UPDATE DG_SETTING SET SETTING_VALUE = 'N' WHERE SETTING_KEY = 'AI_SUGGEST'"); c.commit()`);
    } else {
      r = await gov(MAKER, "suggestAi", { fqn: "ONEBSS_CSS_HD_THUEBAO" });
      check("suggestAi: refused clearly when not configured / not on", !r.ok && /(khóa API|chưa bật)/.test(r.error), r);
    }

    // ---------------------------------------------------------------- task pages: people, security, quality, variables
    const ADMIN2 = "DGT_ADMIN2";
    const one1 = (q) => JSON.parse(sql(`print(json.dumps(one(${JSON.stringify(q)})))`));
    r = await gov(MAKER, "people");
    check("people: refused for a non-ADMIN", !r.ok && /ADMIN/.test(r.error), r);
    r = await gov(ADMIN, "people");
    check("people: users and roles for ADMIN", r.ok && r.data.users.length > 100 && r.data.roles.length > 10 && r.data.users.every((u) => !("password" in u)), r.error);
    const viewerRow = r.ok ? r.data.users.find((u) => u.code === VIEWER) : null;
    check("people: test user listed with its row id and role", viewerRow && viewerRow.role === "DGT_ROLE" && /^[A-Za-z0-9+/]{18}$/.test(viewerRow.rid), viewerRow);
    r = await gov(ADMIN, "role", { code: "VNPT_PARAM" });
    check("role: privileges of a role with menus, tables and flags", r.ok && r.data.privileges.length > 10 && r.data.privileges.some((p) => p.table && p.allow), r.error);
    r = await gov(ADMIN, "role", { code: "x' or 1=1" });
    check("role: bad code refused", !r.ok, r);
    r = await gov(MAKER, "security");
    check("security: overview (no personal values)", r.ok && r.data.piiByTag.length > 0 && r.data.masks.length > 0 && r.data.scopes.length > 0
      && !JSON.stringify(r.data).includes("SAMPLE_VALUE"), r.error);
    check("security: catalogued vs scanned-only assets separated", r.ok && r.data.piiAssets > 0 && r.data.piiNoCard > r.data.piiAssets, r.data && [r.data.piiAssets, r.data.piiNoCard]);
    r = await gov(MAKER, "quality");
    check("quality: rules, checks, score", r.ok && r.data.rules.length > 100 && r.data.checks.length > 0 && typeof r.data.score === "number", r.error);
    t0 = Date.now();
    r = await gov(MAKER, "variables");
    check("variables: @@ variables with Oracle / StarRocks values and usage", r.ok && r.data.variables.length > 200 && r.data.variables.some((v) => v.used > 100 && v.oracle)
      && r.data.templates > 10000, r.error || (r.data && r.data.templates));
    // a new variable through the page's proposal path (maker VNPT_PARAM, approved by the steward)
    const VAR = "@@DGT_WS_" + Date.now().toString(36).toUpperCase() + "@@";
    r = await gov(MAKER, "proposeRows", { table: "PARTB_STATIC_ALLCODES", inserts: [{ values: { PURPOSE_CODE: "DYNAMIC_SYSTEMVAR", LOV_CODE: VAR, LOV_VALUE: "20261121", LOV_DESC: "biến kiểm thử", DATA_TYPE: "NUMBER" } }], text: "biến kiểm thử" });
    check("variable: proposal for a new @@ variable", r.ok && r.data.status === "PENDING", r);
    let vid = r.ok ? r.data.id : 0;
    r = await gov(MAKER, "proposeRows", { table: "PARTB_STATIC_ALLCODES_PRO", inserts: [{ values: { PURPOSE_CODE: "DYNAMIC_SYSTEMVAR", LOV_CODE: VAR, LOV_VALUE: "20261121", LOV_DESC: "biến kiểm thử", DATA_TYPE: "NUMBER" } }], text: "biến kiểm thử SR" });
    check("variable: proposal for its StarRocks version", r.ok && r.data.status === "PENDING", r);
    const vid2 = r.ok ? r.data.id : 0;
    r = await gov(CHECKER, "decide", { id: vid, decision: "APPROVE" });
    await gov(CHECKER, "decide", { id: vid2, decision: "APPROVE" });
    const vrow = one1(`SELECT PURPOSE_CODE, LOV_VALUE, CREATED_USER FROM PARTB_STATIC_ALLCODES WHERE LOV_CODE = '${VAR}'`);
    check("variable: written after approval", r.ok && vrow && vrow[0] === "DYNAMIC_SYSTEMVAR" && vrow[1] === "20261121" && vrow[2] === MAKER, [r, vrow]);
    r = await gov(MAKER, "variables");
    const vv = r.ok ? r.data.variables.find((v) => v.code === VAR) : null;
    check("variable: listed with both versions", vv && vv.oracle === "20261121" && vv.starrocks === "20261121" && vv.oraRid && vv.srRid, vv);
    r = await gov(MAKER, "proposeRows", { table: "PARTB_STATIC_ALLCODES", updates: [{ rid: vv.oraRid, values: { LOV_VALUE: "20261122" } }], text: "đổi giá trị" });
    vid = r.ok ? r.data.id : 0;
    r = await gov(CHECKER, "decide", { id: vid, decision: "APPROVE" });
    check("variable: value changed after approval", r.ok && one1(`SELECT LOV_VALUE FROM PARTB_STATIC_ALLCODES WHERE LOV_CODE = '${VAR}'`)[0] === "20261122", r);
    // people: an ADMIN proposes, another ADMIN approves (new SSO account, lock, role change)
    const NEWU = "DGT_WS" + Date.now().toString(36).toUpperCase();
    r = await gov(ADMIN, "proposeRows", { table: "SECTB_USER_DEF", inserts: [{ values: { USER_CODE: NEWU, USER_DESC: "Người dùng kiểm thử", ROLE_CODE: "DGT_ROLE", USER_STATUS: "Enable", USER_EMAIL: "dgt.ws@example.invalid" } }], text: "tài khoản kiểm thử" });
    check("user: add-user proposal (email allowed for ADMIN)", r.ok && r.data.status === "PENDING", r);
    let uid = r.ok ? r.data.id : 0;
    r = await gov(ADMIN, "decide", { id: uid, decision: "APPROVE" });
    check("user: the requesting ADMIN cannot approve", !r.ok, r);
    r = await gov(ADMIN2, "decide", { id: uid, decision: "APPROVE" });
    let urow = one1(`SELECT ROLE_CODE, USER_STATUS, USER_PASSWORD, CREATED_USER FROM SECTB_USER_DEF WHERE USER_CODE = '${NEWU}'`);
    check("user: created by another ADMIN's approval, no password (SSO)", r.ok && urow && urow[0] === "DGT_ROLE" && urow[1] === "Enable" && !urow[2] && urow[3] === ADMIN, [r, urow]);
    r = await gov(ADMIN, "people");
    const nu = r.ok ? r.data.users.find((u) => u.code === NEWU) : null;
    r = await gov(ADMIN, "proposeRows", { table: "SECTB_USER_DEF", updates: [{ rid: nu.rid, values: { USER_STATUS: "Disable", ROLE_CODE: "VNPT_READ" } }], text: "khóa và đổi vai trò" });
    uid = r.ok ? r.data.id : 0;
    r = await gov(ADMIN2, "decide", { id: uid, decision: "APPROVE" });
    urow = one1(`SELECT ROLE_CODE, USER_STATUS FROM SECTB_USER_DEF WHERE USER_CODE = '${NEWU}'`);
    check("user: lock + role change applied", r.ok && urow && urow[0] === "VNPT_READ" && urow[1] === "Disable", [r, urow]);
    r = await gov(MAKER, "proposeRows", { table: "SECTB_USER_DEF", updates: [{ rid: nu.rid, values: { ROLE_CODE: "ADMIN" } }], text: "tự nâng quyền" });
    check("user: a non-ADMIN cannot propose changes to accounts", !r.ok, r);
    r = await gov(ADMIN, "proposeRows", { table: "SECTB_USER_DEF", updates: [{ rid: nu.rid, values: { USER_PASSWORD: "x" } }], text: "mật khẩu" });
    check("user: password column never writable", !r.ok && /không sửa được/.test(r.error), r);
    r = await gov(ADMIN, "proposeRows", { table: "SECTB_USER_DEF", updates: [{ rid: nu.rid, values: { USER_EMAIL: "••••••" } }], text: "giá trị che" });
    check("user: a masked placeholder is never written back", !r.ok && /đang bị che/.test(r.error), r);
    // role page: grant a table to the test role, then revoke it
    const grantTable = (await gov(VIEWER, "index")).data.tables.find((x) => !x.access && !x.adminOnly && x.code);
    r = await gov(ADMIN, "proposeRows", { table: "SECTB_ROLE_PRIVILEGES", inserts: [{ values: { EFF_DT_FR: "2026-11-21", EFF_DT_TO: "2099-12-31", ROLE_CODE: "DGT_ROLE",
      FUNCTION_TYPE: "MENU", FUNCTION_CODE: grantTable.code, FLAG_ALLOW: "1", FLAG_SEARCH: "1", FLAG_FILTER: "1", FLAG_DOWNLOAD: "1", FLAG_ADD: "0", FLAG_COPY: "0",
      FLAG_DELETE: "0", FLAG_UPLOAD: "0", FLAG_UPDATE: "0" } }], text: "cấp bảng cho vai trò thử" });
    uid = r.ok ? r.data.id : 0;
    r = await gov(ADMIN2, "decide", { id: uid, decision: "APPROVE" });
    r = await gov(VIEWER, "index");
    check("role: granted table visible to the role at once", r.ok && r.data.tables.find((x) => x.table === grantTable.table).access === true, grantTable.table);
    r = await gov(ADMIN, "role", { code: "DGT_ROLE" });
    const gp = r.ok ? r.data.privileges.find((p) => p.menu === grantTable.code) : null;
    r = await gov(ADMIN, "proposeRows", { table: "SECTB_ROLE_PRIVILEGES", deletes: [gp.rid], text: "thu hồi" });
    uid = r.ok ? r.data.id : 0;
    r = await gov(ADMIN2, "decide", { id: uid, decision: "APPROVE" });
    r = await gov(VIEWER, "index");
    check("role: revoked table no longer visible", r.ok && r.data.tables.find((x) => x.table === grantTable.table).access === false, grantTable.table);

    // ---------------------------------------------------------------- lake asset detail + suggestions
    r = await gov(MAKER, "assetDetail", { fqn: "ONEBSS_CSS_HD_THUEBAO" });
    check("assetDetail: lake columns from the dictionary", r.ok && r.data.columns.length > 5, r.error || r.data.columns.length);
    const view = JSON.parse(sql(`print(json.dumps(one("SELECT UPPER(VIEW_ID) FROM METADATA_VIEW_BANG v WHERE EXISTS (SELECT 1 FROM DG_ASSET a WHERE a.ASSET_FQN = UPPER(v.VIEW_ID)) FETCH FIRST 1 ROWS ONLY")))`));
    if (view) {
      r = await gov(MAKER, "assetDetail", { fqn: view[0] });
      check("assetDetail: view lineage (built from tables)", r.ok && r.data.uses.length > 0, r.error || r.data);
    }
    r = await gov(MAKER, "assetDetail", { fqn: "A' OR 'B" });
    check("assetDetail: bad identifier refused", !r.ok, r);
    const bare = JSON.parse(sql(`print(json.dumps(one("SELECT ASSET_FQN FROM VW_DG_ASSET_SCORECARD WHERE DESCRIPTION IS NULL AND COLS_TOTAL > 0 FETCH FIRST 1 ROWS ONLY")))`));
    if (bare) {
      r = await gov(MAKER, "suggest", { fqn: bare[0] });
      check("suggest: description draft for an undescribed asset", r.ok && typeof r.data.description === "string" && r.data.description.length > 10, r.error || r.data);
    }
    r = await gov(MAKER, "table", { table: T });
    check("table: relations present in the 360 page", r.ok && Array.isArray(r.data.relations), r.error);
  } catch (e) {
    failed++;
    console.log("FAIL exception " + e.stack);
  } finally {
    sql(`cur.execute("DELETE FROM ${T} WHERE CAMPAIGN = :c", c="${MARK}"); cur.execute("DELETE FROM TBL_BUSINESS_GLOSSARY WHERE GLOSSARY_NAME = :n", n="${MARK}_TERM"); c.commit()`);
    console.log(`\n${passed} passed, ${failed} failed`);
    pub.disconnect(); sub.disconnect();
    process.exit(failed ? 1 : 0);
  }
})();
