/* DataGov workspace v2 (2026-11-21): one place to find, understand, change and govern data.
 *   Trang chủ     - my work (approvals, my requests, my assets), recent activity, metadata health
 *   Khám phá      - instant search over managed tables, lake tables / views and glossary terms (index loaded once,
 *                   searched in the browser, accent-insensitive), facets with live counts
 *   Trang tài sản - one page for a managed table or a lake asset: overview + profile, Dữ liệu (paged grid, edit in
 *                   place -> one proposal), Cột, Quan hệ (dependencies, join keys, lineage), Lịch sử; "Xin quyền" when
 *                   the role has no access
 *   Thuật ngữ     - search, read, propose new terms / edits / publication
 *   Phê duyệt     - requests waiting for me, mine, history (before/after diff, decide)
 *   Quản trị      - policy (approval, rights check, emergency, e-mail / Teams), role x capability matrix
 * v3 (2026-11-21): grouped collapsible sidebar; data quality rules created / tried / run from the UI; masking, PII
 *   categories and row level security edited (ADMIN, through proposals); audit trail; organisation tree (HRM);
 *   column dictionary and tier / tags in bulk.
 * Header: the workspace search and the notification bell replace the shell palette, "SQL Studio" and "✓ Quản trị".
 * Data: window.dgGovernance.call (socket "DgGov" -> Java GovernanceService / WorkspaceService); every value from the
 * server is inserted as text. Nothing is changed directly: edits become change requests (DICT_CHANGE_REQUEST). */
(function () {
  "use strict";
  if (window.dgWorkspace) return;
  var G = function () { return window.dgGovernance; };
  var st = {
    page: "home", ref: null, tab: "ov", built: false, visible: undefined, lastWs: null,
    q: "", type: "lake", f: { table: {}, lake: {}, term: {} }, sort: "rel", limit: 40,
    exPage: 1, exSize: 20, showInternalTables: false,
    inboxScope: "inbox", inboxId: null, inboxKind: "", inboxPage: 1, inboxSize: 20,
    gloQ: "", gloStatus: "", gloStatuses: [], gloRid: null, gloLimit: 60, gloPage: 1, gloSize: 25, gloView: "list", gloGroup: "", gloType: "", gloTreeBy: "kpi",
    bulkFqn: "", bulkQ: "", bulkPage: 1, bulkSize: 25,
    notif: { items: [], unread: -1, open: false },
    draft: null, editOnOpen: false,
    studioView: "", studioLoaded: false, monitorLoaded: false, studioAutoMini: false, navSeq: 0
  };
  var LS_RECENT = "dgWsRecent2", LS_FOLLOW = "dgWsFollow2", LS_RECENT_Q = "dgWsRecentQ";
  // 20261126: Tables retired / replaced by v4-v5 screens or belonging to legacy CalcMap / SingleStore / banking templates
  var INTERNAL_PARAM_RE = /^(SECTB_|SEC_PERM_|SEC_ROLE|SEC_USER_ROLES|DG_|DQ_|DATATB_RB_|DATTB_STRESSTEST_|PARTB_STRESSTEST_|LOGTB_UPLOAD_MULTIPLE|LOGTB_ENGINE_|PARATB_ENGINE_CALCMAP|PARGENTB_TABLE_LISTDYN|PARGEN_AUTO_FUNCTION|PARAMTB_RMPAR_JOBSCHEDULER|ALLTB_DEF_|PARTB_STATIC_ALLCODES|PARTB_MENU_DEF|PARTB_MENUROLE_|PARTB_MENUFUNCTION_|PARTB_MENUTAB_|PARTB_MESSAGE_|PARTB_COL_TRIGGER_|PARTB_DATA_SOURCE_DEF|PARTB_ENGINE_EOD|PARTB_RULE_|PARTB_WORK_CRITERIA|PARTB_ERROR_VIEWS|PARTB_LIST_KPI_STORAGE|PARTB_REPORT_COLGROUP001|PARTB_SEC_|PARTB_TAXONOMY_|PARTB_ETL_|PARTB_ELT_|PARTB_EXTRACTOR_|PARTB_JOB_LISTS|PARTB_TABLE_CONFIG_STATUS|PARTB_TASK_LIST|PAR_DGTB_|PAR_DQ_|PAR_TEMPL_|PAR_ETL_TABLES|PAR_FIELDDEF|PAR_TABLEDEF|PAR_MAPMASK_|PAR_TABLE_MAPMASK|DICTIONARY_|DICT_COLUMNS|DICT_PII_RULE|DICT_FIELDS_MAPPING|DICT_GLOSSARY|DICT_PROTECT|TBL_BUSINESS_GLOSSARY|TBL_BUSINESS_RULE|DRD_BUSINESS_RULE|DATA_BUSINESS_TAXONOMY|VW_DATAGOV_|VWSEC_|TABLE_PROFILE_OUTPUT|VW_DICT_METADATA_|TBL_QUERY_EDITOR_LOG|VW_QUERY_LOG_DAILY_STAT|TBL_MANAGE_URL_CONN|TBL_MANAGE_DATA_REFERENCE|TBL_MANAGE_TBL|TBL_EXCEPTION_VIEW|TBL_GETALL_TREE|TBL_VIEW_RUN_TREE_ALL|TBL_VIEW_INSERT_ONLY|TBL_TARGET_KPI_RUN_ALL|TBL_INFO_KPI_OPTI|TBL_IMPORT_PROCEDURE_KPI|TBL_FORMUALA_KPI_URD|TBL_KPI_KEY_COLUMN_JOIN|TB_CALCHK_|TBL_SQL_LINEAGE|TBL_CHK_COUNT_PRD|TBL_RESULT_TEST_KPI_OLD_NEW|VWPAR_AUTO_VIEW_|VWPAR_COND_|VWDA_COND_|VW_CDC_|VW_ETL_|VW_METACALMAP_|VW_KW_KPI_REVERSE|VW_COUNT_FIELD_9610|VW_GET_DATAPOINT_MAPPING|GET_DATAPOINT_MAPPING_VIEWCALC|REVIEW_CONF_SQL_KPI|HIS_RUN_VIEW|FREQ_RUN_KPI_PERIODIC|METADATA_BANG_NGUON|METADATA_VIEW|METADATA_NHANSU|METADATA_KPI)/i;

  // ------------------------------------------------------------------ helpers
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined && text !== null) e.textContent = String(text); return e; }
  function btn(cls, text, fn, title) { var b = el("button", cls, text); b.type = "button"; if (title) b.title = title; if (fn) b.addEventListener("click", fn); return b; }
  function svg(path, cls) { var s = el("span", cls || "ws-i"); s.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + path + "</svg>"; return s; }
  function ibtn(cls, icon, text, fn, title) { var b = btn(cls, null, fn, title); b.appendChild(svg(icon, "ws-bi")); if (text) b.appendChild(el("span", "lbl", text)); return b; }
  var P = {
    home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
    filter: '<polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/>',
    book: '<path d="M4 4h12a4 4 0 0 1 4 4v12H8a4 4 0 0 1-4-4z"/><path d="M8 8h8M8 12h6"/>',
    check: '<path d="M4 13l4 4L20 5"/>',
    inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5.1L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-6.9A2 2 0 0 0 16.8 4H7.2a2 2 0 0 0-1.7 1.1z"/>',
    code: '<path d="M8 9l-4 3 4 3M16 9l4 3-4 3M13 6l-2 12"/>',
    table: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 4v16"/>',
    db: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14c0 1.7 4 3 9 3s9-1.3 9-3V5"/><path d="M3 12c0 1.7 4 3 9 3s9-1.3 9-3"/>',
    view: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>',
    star: '<path d="M12 3l2.8 5.8 6.2.9-4.5 4.4 1.1 6.2L12 17.4 6.4 20.3l1.1-6.2L3 9.7l6.2-.9z"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M17 8l-5-5-5 5M12 3v12"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M9 12l2 2 4-4"/>',
    lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
    x: '<path d="M18 6L6 18M6 6l12 12"/>',
    spark: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9z"/>',
    refresh: '<path d="M21 12a9 9 0 1 1-2.6-6.4"/><path d="M21 4v5h-5"/>',
    copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    key: '<circle cx="7.5" cy="15.5" r="4.5"/><path d="M10.7 12.3L21 2M16 7l3 3M19 4l2 2"/>',
    send: '<path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4z"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    alert: '<path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
    dots: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    users: '<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0"/><path d="M17 4a4 4 0 0 1 0 8M22 21a7 7 0 0 0-4-6.3"/>',
    gauge: '<path d="M12 14l4-4"/><path d="M3.3 19a10 10 0 1 1 17.4 0"/>',
    braces: '<path d="M8 3H7a2 2 0 0 0-2 2v5a2 2 0 0 1-2 2 2 2 0 0 1 2 2v5a2 2 0 0 0 2 2h1M16 3h1a2 2 0 0 1 2 2v5a2 2 0 0 0 2 2 2 2 0 0 0-2 2v5a2 2 0 0 1-2 2h-1"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    pulse: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
    audit: '<path d="M9 4h6a1 1 0 0 1 1 1v1H8V5a1 1 0 0 1 1-1z"/><path d="M8 5H6a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/><path d="M8 12h8M8 16h5"/>',
    ext: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
    sidebar: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',
    tree: '<rect x="9" y="3" width="6" height="5" rx="1"/><rect x="3" y="16" width="6" height="5" rx="1"/><rect x="15" y="16" width="6" height="5" rx="1"/><path d="M12 8v4M6 16v-2h12v2"/>',
    play: '<path d="M7 4l13 8-13 8z"/>',
    tag: '<path d="M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="8" cy="8" r="1.5"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5M12 15V3"/>',
    chevR: '<path d="M9 6l6 6-6 6"/>',
    chevD: '<path d="M6 9l6 6 6-6"/>',
    dot: '<circle cx="12" cy="12" r="2"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
    moon: '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>',
    list: '<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/>',
    graph: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/>',
    sliders: '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>',
    columns: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18M15 3v18"/>',
    info: '<circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    catalog: '<path d="m16 6 4 14"/><path d="M12 6v14"/><path d="M8 8v12"/><path d="M4 4v16"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>'
  };
  var KIND_ICON = { table: P.table, lake: P.db, view: P.view, term: P.book };
  function fmt(n) { return n === null || n === undefined || n === "" ? "–" : Number(n).toLocaleString("vi-VN"); }
  function day(s) { if (!s) return ""; var d = String(s).slice(0, 10).split("-"); return d.length === 3 ? d[2] + "/" + d[1] + "/" + d[0] : String(s); }
  function ago(s) {
    if (!s) return "";
    var t = new Date(String(s).replace(" ", "T")).getTime();
    if (isNaN(t)) return String(s);
    var m = Math.round((Date.now() - t) / 60000);
    if (m < 1) return "vừa xong";
    if (m < 60) return m + " phút trước";
    if (m < 1440) return Math.round(m / 60) + " giờ trước";
    if (m < 2880) return "hôm qua";
    if (m < 10080) return Math.round(m / 1440) + " ngày trước";
    return day(s);
  }
  function fold(s) { return String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase(); }
  function chip(text, cls, title) { var c = el("span", "ws-chip " + (cls || ""), text); if (title) c.title = title; return c; }
  function toast(type, title, text, onClick) {
    if (!window.toastr) return;
    var method = type === "error" ? "error" : type === "warn" ? "warning" : type === "ok" ? "success" : "info";
    var o = { timeOut: type === "error" ? 9000 : type === "warn" ? 7000 : 5000, closeButton: true, positionClass: "toast-top-center" };
    if (onClick) o.onclick = onClick;
    window.toastr[method](text || "", title, o);
  }
  // 20261125: Fast SWR cache + in-flight deduplication + mutation invalidation
  var SWR = {};
  var INFLIGHT = {};
  var CACHE_TTL = {
    home: 45000, quality: 90000, security: 90000, variables: 120000,
    people: 90000, org: 300000, audit: 45000, list: 20000,
    table: 60000, assetDetail: 60000, suggest: 30000, term: 300000
  };
  var MUTATING_OPS = {
    proposeRows: 1, proposeAsset: 1, proposeAssets: 1, proposeColumns: 1,
    dqPropose: 1, dqRun: 1, decide: 1, cancel: 1, setPolicy: 1,
    requestAccess: 1, emergency: 1
  };
  function cacheKey(op, args) {
    if (!args || typeof args !== "object") return op;
    var ks = Object.keys(args).sort();
    return op + ":" + ks.map(function (k) { return k + "=" + JSON.stringify(args[k]); }).join("&");
  }
  function invalidateCache(prefix) {
    if (!prefix) { SWR = {}; return; }
    Object.keys(SWR).forEach(function (k) { if (k === prefix || k.indexOf(prefix + ":") === 0) delete SWR[k]; });
  }
  function snapKey(k) {
    var sid = "";
    try { sid = (localStorage.getItem("sessionId") || "").slice(0, 12); } catch (e) { }
    return "dgWsSnap_" + sid + "_" + k;
  }
  function snapRead(k, maxAge) {
    try {
      var raw = sessionStorage.getItem(snapKey(k));
      if (!raw) return null;
      var o = JSON.parse(raw);
      if (!o || !o.at || Date.now() - o.at > maxAge) return null;
      return o.data;
    } catch (e) { return null; }
  }
  function snapWrite(k, data) {
    try { sessionStorage.setItem(snapKey(k), JSON.stringify({ at: Date.now(), data: data })); } catch (e) { }
  }
  function callRaw(op, args, ms) {
    if (!G()) return Promise.reject(new Error("chưa sẵn sàng"));
    var k = cacheKey(op, args);
    if (INFLIGHT[k]) return INFLIGHT[k];
    var p = G().call(op, args, ms).then(function (res) {
      delete INFLIGHT[k];
      if (CACHE_TTL[op]) {
        SWR[k] = { data: res, at: Date.now() };
        if (op === "home") snapWrite("home", res);
      }
      return res;
    }, function (err) {
      delete INFLIGHT[k];
      throw err;
    });
    INFLIGHT[k] = p;
    return p;
  }
  function call(op, args, ms) {
    if (!G()) return Promise.reject(new Error("chưa sẵn sàng"));
    if (MUTATING_OPS[op]) {
      return G().call(op, args, ms).then(function (res) {
        invalidateCache();
        try { sessionStorage.removeItem(snapKey("home")); } catch (e) { }
        return res;
      });
    }
    var ttl = CACHE_TTL[op];
    if (ttl) {
      var k = cacheKey(op, args);
      var hit = SWR[k];
      if (hit) {
        if (Date.now() - hit.at >= ttl) callRaw(op, args, ms).catch(function () { });
        return Promise.resolve(hit.data);
      }
      if (op === "home") {
        var snap = snapRead("home", 180000);
        if (snap) {
          SWR[k] = { data: snap, at: 0 };
          callRaw(op, args, ms).catch(function () { });
          return Promise.resolve(snap);
        }
      }
      return callRaw(op, args, ms);
    }
    return G().call(op, args, ms);
  }
  // 20261126: the asset page asked for the same card twice at once (suggestion box + profile side, ~0.17 s each):
  // one request per card, its answer shared for a second
  var ASSET_ONCE = {};
  function assetOnce(fqn) {
    var p = ASSET_ONCE[fqn];
    if (p) return p;
    p = ASSET_ONCE[fqn] = G().asset(fqn);
    var drop = function () { setTimeout(function () { if (ASSET_ONCE[fqn] === p) delete ASSET_ONCE[fqn]; }, 1000); };
    p.then(drop, drop);
    return p;
  }
  function skel(host, rows, cls) {
    host.innerHTML = "";
    for (var i = 0; i < (rows || 3); i++) host.appendChild(el("div", "ws-skel " + (cls || "")));
  }
  function fail(host, e) { host.innerHTML = ""; host.appendChild(el("div", "ws-err", (e && e.message) || "Không tải được dữ liệu.")); }
  function empty(host, title, text, action) {
    var b = el("div", "ws-empty");
    b.appendChild(el("div", "t", title));
    if (text) b.appendChild(el("div", "s", text));
    if (action) b.appendChild(action);
    host.appendChild(b);
    return b;
  }
  function lsGet(k) { try { var v = JSON.parse(localStorage.getItem(k) || "[]"); return Array.isArray(v) ? v.filter(function (x) { return x && x.kind && x.key; }) : []; } catch (e) { return []; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } }
  function remember(it) {
    var r = lsGet(LS_RECENT).filter(function (x) { return !(x.key === it.key && x.kind === it.kind); });
    r.unshift({ kind: it.kind, key: it.key, name: it.name, tech: it.tech });
    lsSet(LS_RECENT, r.slice(0, 10));
  }
  function isFollowed(it) { return lsGet(LS_FOLLOW).some(function (x) { return x.key === it.key && x.kind === it.kind; }); }
  function toggleFollow(it) {
    var f = lsGet(LS_FOLLOW);
    if (isFollowed(it)) f = f.filter(function (x) { return !(x.key === it.key && x.kind === it.kind); });
    else f.unshift({ kind: it.kind, key: it.key, name: it.name, tech: it.tech });
    lsSet(LS_FOLLOW, f.slice(0, 40));
  }
  function legacyCopy(text) { var t = el("textarea"); t.value = text; document.body.appendChild(t); t.select(); try { document.execCommand("copy"); } catch (e) { /* ignore */ } t.remove(); }
  function copy(text, what) {
    var done = function () { toast("ok", "Đã chép", what || text); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, function () { legacyCopy(text); done(); });
    else { legacyCopy(text); done(); }
  }
  function summary() { return (G() && G().summary && G().summary()) || {}; }
  function label(col, code) { return G() && G().label ? G().label(col, code) : code; }
  var STATUS = {
    PENDING: ["Chờ duyệt", "warn"], APPLIED: ["Đã áp dụng", "ok"], APPROVED: ["Đang áp dụng", "warn"], FAILED: ["Áp dụng lỗi", "bad"],
    REJECTED: ["Bị từ chối", "bad"], CANCELLED: ["Đã hủy", "mute"], EMERGENCY: ["Khẩn cấp", "bad"]
  };
  function statusChip(s) { var x = STATUS[s] || [s, "mute"]; return chip(x[0], x[1]); }
  var GLO_PRIMARY = ["PLAN", "DRAFT", "APPROVAL_PENDING", "PUBLISH_PENDING", "PUBLISH"];
  var GLO = {
    PLAN: "Kế hoạch", DRAFT: "Nháp", APPROVAL_PENDING: "Chờ phê duyệt", APPROVED: "Đã phê duyệt",
    PUBLISH_PENDING: "Chờ công bố", PUBLISH: "Đã công bố",
    APPROVAL_REJECT: "Từ chối phê duyệt", PUBLISH_REJECT: "Từ chối công bố",
    DELETE_PENDING: "Chờ xóa", DELETE_REJECT: "Từ chối xóa", DELETE: "Đã xóa"
  };
  var GLO_CLS = {
    PUBLISH: "ok", APPROVED: "ok", PUBLISH_PENDING: "info", APPROVAL_PENDING: "warn",
    PLAN: "dom", APPROVAL_REJECT: "bad", PUBLISH_REJECT: "bad", DELETE_PENDING: "warn", DELETE_REJECT: "bad"
  };
  var GLO_DOT = {
    PLAN: "#6366f1", DRAFT: "#64748b", APPROVAL_PENDING: "#d97706", APPROVED: "#16a34a",
    PUBLISH_PENDING: "#0b5fae", PUBLISH: "#16a34a",
    APPROVAL_REJECT: "#dc2626", PUBLISH_REJECT: "#dc2626", DELETE_PENDING: "#d97706", DELETE_REJECT: "#dc2626", DELETE: "#94a3b8"
  };
  var GLO_REPORTS = {
    CD1: "Chuyên đề 1 (CD1)", CD2: "Chuyên đề 2 (CD2)", CD3: "Chuyên đề 3 (CD3)",
    CD4: "Chuyên đề 4 (CD4)", CD5: "Chuyên đề 5 (CD5)", CD6: "Chuyên đề 6 (CD6)",
    CD7: "Chuyên đề 7 (CD7)", CD8: "Chuyên đề 8 (CD8)",
    KHDN: "Khách hàng doanh nghiệp (KHDN)",
    CD0: "Chuyên đề chung (CD0)"
  };
  function gloReportKey(x) { return String((x && (x.report || x.domain)) || "").trim().toUpperCase() || "__NONE__"; }
  function gloReportName(code) {
    var k = String(code || "").trim().toUpperCase();
    if (!k || k === "__NONE__") return "Chưa gắn chuyên đề";
    return GLO_REPORTS[k] || code;
  }
  function gloChip(s) { return chip(GLO[s] || s || "–", GLO_CLS[s] || "mute"); }
  function debounce(fn, ms) { var t; return function () { var a = arguments, self = this; clearTimeout(t); t = setTimeout(function () { fn.apply(self, a); }, ms); }; }
  // the query words highlighted in a name (folding keeps the length of NFC text)
  function hl(text, toks) {
    var s = String(text || ""), f = fold(s), frag = document.createDocumentFragment();
    if (!toks.length || f.length !== s.length) { frag.appendChild(document.createTextNode(s)); return frag; }
    var marks = new Array(s.length);
    toks.forEach(function (t) { var i = f.indexOf(t); while (i >= 0 && t) { for (var k = i; k < i + t.length; k++) marks[k] = true; i = f.indexOf(t, i + t.length); } });
    var i = 0;
    while (i < s.length) {
      var j = i;
      while (j < s.length && !!marks[j] === !!marks[i]) j++;
      if (marks[i]) frag.appendChild(el("mark", null, s.slice(i, j))); else frag.appendChild(document.createTextNode(s.slice(i, j)));
      i = j;
    }
    return frag;
  }
  var MODAL_STACK = [];
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    if (MODAL_STACK.length) {
      e.preventDefault();
      e.stopImmediatePropagation();
      var topClose = MODAL_STACK[MODAL_STACK.length - 1];
      if (topClose) topClose();
      return;
    }
    if (st.notif && st.notif.open) { closeNotif(); return; }
    var openMenus = document.querySelectorAll("#dgWs .ws-menu.open, #dgWs .ws-msel.open");
    if (openMenus.length) openMenus.forEach(function (m) { m.classList.remove("open"); });
  });
  function modal(title, build, wide) {
    var root = document.getElementById("dgWs") || document.body;
    var back = el("div", "ws-modal-back");
    var m = el("div", "ws-modal" + (wide ? " wide" : ""));
    m.setAttribute("role", "dialog");
    m.setAttribute("aria-modal", "true");
    var h = el("div", "ws-modal-h");
    h.appendChild(el("h2", null, title));
    var body = el("div", "ws-modal-b");
    var closed = false;
    var close = function () {
      if (closed) return;
      closed = true;
      var idx = MODAL_STACK.lastIndexOf(close);
      if (idx >= 0) MODAL_STACK.splice(idx, 1);
      back.remove();
      if (root.id === "dgWs" && !root.querySelector(".ws-modal-back")) root.classList.remove("has-modal");
    };
    MODAL_STACK.push(close);
    h.appendChild(ibtn("ws-icon-btn", P.x, null, close, "Đóng"));
    m.appendChild(h);
    m.appendChild(body);
    back.appendChild(m);
    back.addEventListener("mousedown", function (e) { if (e.target === back) close(); });
    if (root.id === "dgWs") root.classList.add("has-modal");
    root.appendChild(back);
    build(body, close);
    return close;
  }
  function wsConfirm(title, message, onOk, opts) {
    opts = opts || {};
    return modal(title || "Xác nhận thao tác", function (body, close) {
      var p = el("p", "ws-muted", message || "");
      p.style.fontSize = "13.5px";
      p.style.lineHeight = "1.55";
      p.style.margin = "0 0 18px";
      body.appendChild(p);
      var acts = el("div", "ws-acts");
      acts.appendChild(btn("ws-btn", opts.cancelText || "Hủy", close));
      var okB = btn("ws-btn " + (opts.danger ? "danger" : "pri"), opts.okText || "Xác nhận", function () {
        close();
        if (onOk) onOk();
      });
      acts.appendChild(okB);
      body.appendChild(acts);
      setTimeout(function () { okB.focus(); }, 40);
    });
  }
  document.addEventListener("click", function () { document.querySelectorAll("#dgWs .ws-menu.open, #dgWs .ws-msel.open").forEach(function (m) { m.classList.remove("open"); }); });

  // ------------------------------------------------------------------ search index (loaded once, precomputed, snapshot-backed)
  var IDX = { data: null, at: 0, loading: null };
  function index(force) {
    if (IDX.data && !force) {
      if (Date.now() - IDX.at > 120000 && !IDX.loading) loadIndex().catch(function () { /* keep the old copy */ });
      return Promise.resolve(IDX.data);
    }
    if (!force && !IDX.data) {
      var snap = snapRead("index", 300000);
      if (snap && snap.terms && snap.assets) {
        prep(snap);
        IDX.data = snap;
        IDX.at = Date.now() - 125000; // trigger silent background refresh
        syncAdminNav();
        loadIndex().catch(function () { /* keep snapshot */ });
        return Promise.resolve(IDX.data);
      }
    }
    return loadIndex();
  }
  function loadIndex() {
    if (IDX.loading) return IDX.loading;
    IDX.loading = call("index").then(function (d) {
      snapWrite("index", d);
      prep(d);
      IDX.data = d;
      IDX.at = Date.now();
      IDX.loading = null;
      syncAdminNav();
      var cntA = d.assets.length + d.tables.length, cntT = d.terms.length;
      [["explore", cntA], ["glossary", cntT]].forEach(function (p) {
        var b = document.querySelector('#dgWs .ws-cat-subtab[data-cattab="' + p[0] + '"]');
        if (!b) return;
        var em = b.querySelector("em");
        if (!em) { em = el("em"); b.appendChild(em); }
        em.textContent = fmt(p[1]);
      });
      return d;
    }, function (e) { IDX.loading = null; throw e; });
    return IDX.loading;
  }
  function prep(d) {
    d.byKey = {};
    var add = function (it, parts) { it._f = fold(parts.join(" ")); it._n = fold(it.name); it._t = fold(it.tech); };
    d.tables = (d.tables || []).filter(function (t) { return !INTERNAL_PARAM_RE.test(t.table || ""); });
    d.tables.forEach(function (t) {
      t.kind = "table"; t.key = t.table; t.name = t.label || t.table; t.tech = t.table;
      d.byKey["table:" + t.table] = t;
      add(t, [t.label, t.table, t.description, t.group, t.owner]);
    });
    d.assets.forEach(function (a) {
      a.kind = "lake"; a.key = a.fqn; a.name = a.name || a.fqn; a.tech = a.fqn;
      d.byKey["lake:" + a.fqn] = a;
      add(a, [a.name, a.fqn, a.description, a.system, a.domain, a.owner]);
    });
    var cCounts = {}, sCounts = {}, rCounts = {};
    d.terms.forEach(function (x) {
      x.kind = "term"; x.key = x.rid; x.name = x.name || x.code; x.tech = x.code + (x.kpi ? " · " + x.kpi : "");
      x.domain = x.report || x.domain || "";
      x._reportKey = gloReportKey(x);
      x._cluster = gloClusterOf(x);
      x._sub = gloSubKeyOf(x);
      rCounts[x._reportKey] = (rCounts[x._reportKey] || 0) + 1;
      cCounts[x._cluster.name] = (cCounts[x._cluster.name] || 0) + 1;
      if (x.steward) sCounts[x.steward] = (sCounts[x.steward] || 0) + 1;
      d.byKey["term:" + x.rid] = x;
      add(x, [x.name, x.code, x.kpi, x.desc, x.steward, x.domain, gloReportName(x._reportKey)]);
    });
    d.gloReportCounts = rCounts;
    d.gloClusterCounts = cCounts;
    d.gloStewardCounts = sCounts;
    d.all = d.tables.concat(d.assets, d.terms);
  }
  function me() { return String((IDX.data && IDX.data.user) || "").toUpperCase(); }
  function isAdmin() {
    if ((IDX.data && IDX.data.role === "ADMIN") || !!summary().isAdmin) return true;
    var rEl = document.getElementById("lblUserRole");
    var rTxt = rEl ? String(rEl.textContent || "").trim().toUpperCase() : "";
    return rTxt === "ADMIN" || rTxt === "VNPT_ADMIN";
  }
  function syncAdminNav() {
    var adm = isAdmin();
    document.querySelectorAll("#dgWs .ws-nav-sec.admin, #dgWs .ws-nav-i.admin").forEach(function (sec) { sec.style.display = adm ? "" : "none"; });
  }
  function tokens(q) { return fold(q).split(/\s+/).filter(Boolean); }
  function subseqScore(needle, hay) {
    if (!needle || needle.length < 3 || !hay) return 0;
    var ni = 0, nl = needle.length, first = -1;
    for (var i = 0; i < hay.length; i++) {
      if (hay.charCodeAt(i) === needle.charCodeAt(ni)) {
        if (first < 0) first = i;
        ni++;
        if (ni === nl) return Math.max(2, 12 - (i - first + 1 - nl));
      }
    }
    return 0;
  }
  function rank(it, toks, fq) {
    var s = 1;
    if (!toks.length) return s + (it.kind === "table" && it.access ? 3 : 0) + (it.lifecycle === "PUBLISHED" || it.status === "PUBLISH" ? 2 : 0);
    var allHit = true;
    for (var i = 0; i < toks.length; i++) if (it._f.indexOf(toks[i]) < 0) { allHit = false; break; }
    if (!allHit) {
      if (toks.length === 1 && fq.length >= 3) return Math.max(subseqScore(fq, it._n), subseqScore(fq, it._t));
      return 0;
    }
    if (it._n === fq || it._t === fq) s += 100;
    else if (it._n.indexOf(fq) === 0 || it._t.indexOf(fq) === 0) s += 60;
    else if (it._n.indexOf(fq) >= 0) s += 30;
    else if (it._t.indexOf(fq) >= 0) s += 20;
    toks.forEach(function (t) { if (it._n.indexOf(t) >= 0) s += 6; else if (it._t.indexOf(t) >= 0) s += 4; });
    if (it.kind === "table" && it.access) s += 3;
    if (it.lifecycle === "PUBLISHED" || it.status === "PUBLISH") s += 2;
    return s;
  }
  function find(list, q) {
    var toks = tokens(q), fq = fold(q).trim(), out = [];
    for (var i = 0; i < list.length; i++) { var r = rank(list[i], toks, fq); if (r) { list[i]._r = r; out.push(list[i]); } }
    return out;
  }
  function byName(a, b) { return String(a.name).localeCompare(String(b.name), "vi"); }
  function byRank(a, b) { return b._r - a._r || byName(a, b); }
  function openItem(it) {
    if (!it) return;
    if (it.kind === "term") go("glossary", it.rid);
    else go("asset", { kind: it.kind, key: it.key });
  }

  // facets: value facets (one value per item) and option facets (named predicates); OR inside a facet, AND across
  var FACETS = {
    table: [
      { id: "group", title: "Nhóm nghiệp vụ", value: function (t) { return t.group || "Khác"; } },
      { id: "tier", title: "Tier", value: function (t) { return t.tier ? tierName(t.tier) : "Chưa gán tier"; } },
      { id: "tag", title: "Thẻ", values: function (t) { return tagList(t.tags); } },
      { id: "access", title: "Quyền của tôi", options: [["yes", "Đã có quyền", function (t) { return t.access; }], ["no", "Cần xin quyền", function (t) { return !t.access; }]] },
      {
        id: "gov", title: "Thay đổi dữ liệu", options: [["gated", "Sửa qua phê duyệt", function (t) { return t.gated; }], ["admin", "Chỉ ADMIN duyệt", function (t) { return t.adminOnly; }],
        ["direct", "Sửa trực tiếp (miễn duyệt)", function (t) { return !t.gated; }], ["pending", "Có đề xuất đang chờ", function (t) { return t.pending > 0; }]]
      },
      {
        id: "meta", title: "Hồ sơ", options: [["nodesc", "Chưa có mô tả", function (t) { return !t.description; }], ["noowner", "Chưa có chủ sở hữu", function (t) { return !t.owner; }],
        ["sens", "Bảng nhạy cảm", function (t) { return t.sensitive; }]]
      }
    ],
    lake: [
      { id: "system", title: "Hệ thống nguồn", value: function (a) { return a.system || "Khác"; } },
      { id: "domain", title: "Miền dữ liệu", value: function (a) { return a.domain || "Chưa gán miền"; } },
      { id: "tier", title: "Tier", value: function (a) { return a.tier ? tierName(a.tier) : "Chưa gán tier"; } },
      { id: "tag", title: "Thẻ", values: function (a) { return tagList(a.tags); } },
      { id: "atype", title: "Loại", value: function (a) { return a.type === "VIEW" ? "View" : "Bảng"; } },
      { id: "life", title: "Trạng thái hồ sơ", value: function (a) { return label("LIFECYCLE", a.lifecycle || "DRAFT"); } },
      {
        id: "prof", title: "Cần chú ý", options: [["mine", "Tôi phụ trách", function (a) { var u = me(); return !!u && (String(a.owner).toUpperCase() === u || String(a.steward).toUpperCase() === u); }],
        ["noowner", "Chưa có chủ sở hữu", function (a) { return !a.owner; }], ["nodesc", "Chưa có mô tả", function (a) { return !a.description; }],
        ["pii", "Dữ liệu cá nhân cần xác nhận", function (a) { return !!a.piiSuggested && !a.personal; }],
        ["pending", "Có đề xuất đang chờ", function (a) { return a.pending > 0; }], ["overdue", "Quá hạn rà soát", function (a) { return a.overdue; }]]
      }
    ],
    term: [
      { id: "tstatus", title: "Trạng thái", value: function (x) { return GLO[x.status] || x.status || "Khác"; } },
      { id: "tkind", title: "Nội dung", options: [["kpi", "Gắn với KPI", function (x) { return !!x.kpi; }], ["nosteward", "Chưa có người quản lý", function (x) { return !x.steward; }]] }
    ]
  };
  function facetVals(F, it) {
    if (F.values) return F.values(it);
    if (F.value) return [F.value(it)];
    var out = [];
    F.options.forEach(function (o) { if (o[2](it)) out.push(o[0]); });
    return out;
  }
  function passes(it, kind, except) {
    var sel = st.f[kind] || {};
    var fs = FACETS[kind];
    for (var i = 0; i < fs.length; i++) {
      var F = fs[i];
      if (F.id === except) continue;
      var s = sel[F.id];
      if (!s || !s.length) continue;
      var v = facetVals(F, it);
      if (!s.some(function (x) { return v.indexOf(x) >= 0; })) return false;
    }
    return true;
  }
  function anyFacet(kind) { var s = st.f[kind] || {}; return Object.keys(s).some(function (k) { return s[k] && s[k].length; }); }
  function explore(type, facets, q) { st.q = q || ""; st.type = type; st.limit = 40; st.sort = "rel"; if (facets) st.f[type] = facets; go("explore"); }

  // ------------------------------------------------------------------ shell integration
  function shellWs() { var a = document.querySelector("#dgRail .dg-rail-btn.dg-rail-active"); return a ? a.getAttribute("data-ws") : null; }
  function confirmLeaveDraft(onContinue) {
    if (!st.draft || !draftCount(st.draft)) { st.draft = null; onContinue(); return; }
    // st.draft is the Dữ liệu grid draft, or { count, title, msg } from another editor (column dictionary)
    wsConfirm(st.draft.title || "Rời tab Dữ liệu?", st.draft.msg ? st.draft.msg() : "Bạn có thay đổi chưa gửi duyệt trong tab Dữ liệu. Bỏ các thay đổi này?", function () {
      st.draft = null;
      onContinue();
    }, { okText: "Bỏ thay đổi", danger: true });
  }
  function goShell(ws) {
    confirmLeaveDraft(function () {
      st.visible = false;
      st.lastWs = ws;
      document.documentElement.classList.add("dg-legacy-mode");
      document.documentElement.classList.remove("dg-ws-lock");
      document.body.classList.remove("dg-ws-on");
      var b = document.querySelector('#dgRail .dg-rail-btn[data-ws="' + ws + '"]');
      if (b) b.click();
      if (typeof window.fnTryAutoLoadDbExplorer === "function") window.fnTryAutoLoadDbExplorer();   // deferred table tree
      if (typeof window.dgEnsureLegacyData === "function") window.dgEnsureLegacyData();   // deferred legacy lookups
    });
  }
  function showWs() {
    st.visible = true;
    document.documentElement.classList.remove("dg-legacy-mode");
    document.documentElement.classList.add("dg-ws-lock");
    document.body.classList.add("dg-ws-on");
  }
  function studio(name) {
    if (name) copy(name, "Tên " + name + " đã được chép: dán vào màn hình Biến đổi dữ liệu");
    go("studio");
  }
  // 20261125: quick look at a table = SQL Workspace with SELECT * FROM <table> ready to run
  function sqlws(table) {
    showWs();
    go("sqlws", table ? String(table).split(".").pop().toUpperCase() : undefined);
  }

  // ------------------------------------------------------------------ frame: streamlined Snowsight-style sidebar (8 items for Admin / 7 for users)
  // Merged: Thuật ngữ + Sửa cột -> inside Danh mục dữ liệu; Người dùng + Kiểm toán + Cài đặt -> inside Quản trị hệ thống.
  // Kept separate: Chất lượng & Bảo mật (distinct personas + multi-tab views), SQL Studio / Biến & quy tắc / Giám sát (execution pipeline).
  // 20261125 (v4): + Lineage, SQL Workspace; "Biến & quy tắc" -> "Tham số dùng chung" (the legacy rule map is gone).
  P.lineage = '<circle cx="6" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="12" r="2.5"/><path d="M8.5 6.5C13 7 13 11 15.5 11.6M8.5 17.5C13 17 13 13 15.5 12.4"/>';
  P.terminal = '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 9l3 3-3 3M12 15h5"/>';
  P.eyeoff = '<path d="M17.94 17.94A10 10 0 0 1 12 20c-7 0-11-8-11-8a18 18 0 0 1 5.06-5.94M9.9 4.24A9 9 0 0 1 12 4c7 0 11 8 11 8a18 18 0 0 1-2.16 3.19M1 1l22 22"/>';
  P.calendar = '<path d="M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/>';
  var NAV = [
    {
      items: [
        ["home", "Trang chủ", P.home, "Tổng quan & việc của tôi"],
        ["inbox", "Phê duyệt", P.inbox, "Đề xuất chờ duyệt & lịch sử"]
      ]
    },
    {
      title: "Quản trị dữ liệu",
      items: [
        ["explore", "Danh mục dữ liệu", P.catalog, "Tài sản · Thuật ngữ · Thu thập metadata"],
        ["lineage", "Lineage & tác động", P.lineage, "Dòng chảy dữ liệu, phân tích ảnh hưởng"],
        ["quality", "Chất lượng dữ liệu", P.gauge, "Quy tắc, lịch kiểm tra & cảnh báo"],
        ["security", "Bảo mật & DLCN", P.lock, "Trường nhạy cảm · Che dữ liệu · Báo cáo"]
      ]
    },
    {
      title: "Khai thác & Vận hành",
      items: [
        ["sqlws", "SQL Workspace", P.terminal, "Truy vấn nhanh trên kho, chỉ đọc"],
        ["studio", "Biến đổi dữ liệu", P.code, "Model SQL · chạy thử · nạp & lập lịch"],
        ["vars", "Tham số dùng chung", P.braces, "Biến @@ dùng trong mọi câu SQL"],
        ["monitor", "Giám sát & lịch chạy", P.pulse, "Tiến trình, lỗi & lịch nạp dữ liệu"]
      ]
    }
  ];
  var NAV_ADMIN_BOTTOM = [
    ["admin", "Quản trị hệ thống", P.gear, "Chính sách · Người dùng · Kiểm toán"]
  ];
  var PREFETCH_OP = { explore: "__index__", lineage: "__lineage__", security: "__security__", quality: "__quality__", studio: "__studio__", vars: "__vars__", admin: "__admin__", people: "people", audit: "audit", inbox: "list" };
  var LS_MINI = "dgWsNavMini";
  function navMini() {
    try { var v = localStorage.getItem(LS_MINI); return v === null ? window.innerWidth < 1280 : v === "1"; } catch (e) { return false; }
  }
  function setMini(on, keep) {
    if (!keep) {
      try { localStorage.setItem(LS_MINI, on ? "1" : "0"); } catch (e) { /* private mode */ }
    }
    var r = document.getElementById("dgWs");
    if (r) r.classList.toggle("mini", on);
    document.body.classList.toggle("dg-ws-mini", !!on);
    var hdrToggle = document.getElementById("btnSidebarToggle");
    if (hdrToggle) {
      hdrToggle.title = on ? "Mở rộng menu bên trái (Ctrl+\\)" : "Thu gọn menu bên trái (Ctrl+\\)";
      hdrToggle.setAttribute("aria-label", hdrToggle.title);
      hdrToggle.setAttribute("aria-expanded", on ? "false" : "true");
      hdrToggle.classList.toggle("is-collapsed", !!on);
    }
  }
  function toggleMini() { var r = document.getElementById("dgWs"); if (r) setMini(!r.classList.contains("mini")); }
  function getStudioToken(cb) {
    if (window.dgAppShell && typeof window.dgAppShell.requestStudioToken === "function") {
      return window.dgAppShell.requestStudioToken(cb);
    }
    if (!window.socket) return cb("Chưa kết nối máy chủ DataGov.");
    var done = false;
    var timer = setTimeout(function () { if (!done) { done = true; cb("Máy chủ không phản hồi khi mở màn hình Biến đổi dữ liệu."); } }, 10000);
    window.socket.emit("RequestStudioTicket", {}, function (resp) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (!resp || !resp.ok || !resp.token) return cb((resp && resp.error) || "Không mở được màn hình Biến đổi dữ liệu.");
      cb(null, resp.token);
    });
  }
  function openEmbeddedPane(kind, viewCode, force) {
    var E2 = EMBED[kind];
    if (!E2) return;
    var frame = document.getElementById(E2.frame);
    var ph = document.getElementById(E2.ph);
    if (!frame || !ph) return;
    var loadedKey = E2.loaded;
    if (st[loadedKey] && !force) {
      if (viewCode && frame.contentWindow) {
        try { frame.contentWindow.postMessage(kind === "studio" ? { type: "dg-studio-open", view: viewCode } : { type: "dg-" + kind + "-open", arg: viewCode }, window.location.origin); } catch (e) { }
      }
      return;
    }
    ph.classList.remove("hidden");
    var msg = ph.querySelector("p");
    if (msg) msg.textContent = E2.wait;
    getStudioToken(function (err, token) {
      if (err) {
        if (msg) msg.textContent = err;
        var retry = ph.querySelector("button");
        if (retry) retry.classList.remove("hidden");
        return;
      }
      frame.onload = function () {
        ph.classList.add("hidden");
        frame.classList.add("ready");
        if (window.dgTheme && frame.contentWindow) {
          try { frame.contentWindow.postMessage({ type: "dg-theme", theme: window.dgTheme.get() }, window.location.origin); } catch (e) { }
        }
      };
      var base = E2.url + (viewCode ? (kind === "studio" ? "&view=" : "&arg=") + encodeURIComponent(viewCode) : "");
      frame.src = base + "#t=" + encodeURIComponent(token);
      st[loadedKey] = true;
    });
  }
  function doLogout() {
    var dropLogout = document.getElementById("dgDropLogout");
    if (dropLogout) { dropLogout.click(); return; }
    if (window.jQuery && window.jQuery("#logoutModal").length) { window.jQuery("#logoutModal").modal("show"); return; }
    if (typeof window.fnLogoutSubmit === "function") { window.fnLogoutSubmit(); return; }
    try { localStorage.removeItem("sessionId"); sessionStorage.removeItem("dg_ws_route"); sessionStorage.removeItem("dg_studio_token"); } catch (e) { }
    window.location.reload();
  }

  // ---- Shared Enterprise Pagination (numbered pages + page size selector + tabular range count)
  function renderPager(host, opts) {
    var total = Number(opts.total) || 0;
    var size = Math.max(1, Number(opts.size) || 20);
    var sizes = opts.sizes || [20, 50, 100];
    var pages = Math.max(1, Math.ceil(total / size));
    var page = Math.min(pages, Math.max(1, Number(opts.page) || 1));
    if (total <= Math.min.apply(null, sizes) && pages <= 1) return null;
    var wrap = el("div", "ws-pager");
    var from = total ? (page - 1) * size + 1 : 0;
    var to = Math.min(page * size, total);
    var info = el("span", "ws-pager-info", "Hiển thị " + fmt(from) + "–" + fmt(to) + " / " + fmt(total) + (opts.label ? " " + opts.label : ""));
    wrap.appendChild(info);
    var right = el("div", "ws-pager-ctrl");
    var sel = el("select", "ws-pager-size");
    sel.setAttribute("aria-label", "Số mục mỗi trang");
    sizes.forEach(function (n) {
      var o = el("option", null, n + " / trang");
      o.value = String(n);
      if (n === size) o.selected = true;
      sel.appendChild(o);
    });
    sel.addEventListener("change", function () { opts.onChange(1, +sel.value); });
    right.appendChild(sel);

    var nav = el("div", "ws-pager-nums");
    var prev = btn("ws-pg-b", "‹", function () { if (page > 1) opts.onChange(page - 1, size); }, "Trang trước");
    prev.disabled = page <= 1;
    nav.appendChild(prev);

    var list = [];
    if (pages <= 7) {
      for (var i = 1; i <= pages; i++) list.push(i);
    } else {
      list.push(1);
      var s = Math.max(2, page - 1), e = Math.min(pages - 1, page + 1);
      if (s > 2) list.push("…");
      for (var j = s; j <= e; j++) list.push(j);
      if (e < pages - 1) list.push("…");
      list.push(pages);
    }
    list.forEach(function (p) {
      if (p === "…") { nav.appendChild(el("span", "ws-pg-dots", "…")); return; }
      var b = btn("ws-pg-b" + (p === page ? " on" : ""), String(p), function () { if (p !== page) opts.onChange(p, size); });
      if (p === page) b.setAttribute("aria-current", "page");
      nav.appendChild(b);
    });

    var next = btn("ws-pg-b", "›", function () { if (page < pages) opts.onChange(page + 1, size); }, "Trang sau");
    next.disabled = page >= pages;
    nav.appendChild(next);
    right.appendChild(nav);
    wrap.appendChild(right);
    host.appendChild(wrap);
    return wrap;
  }

  // ---- Shared Enterprise Excel (.xlsx) & CSV Export Engine (UTF-8 BOM, CRLF, formula-injection safe, auto column width)
  function csvSafeVal(v) {
    if (v === null || v === undefined) return "";
    if (typeof v === "number" || typeof v === "boolean") return v;
    var s = String(v);
    if (s && /^[=+\-@\t\r]/.test(s) && !/^[+-]\d+(\.\d+)?$/.test(s)) return "'" + s;
    return s;
  }
  function csvCell(v) {
    var s = String(csvSafeVal(v));
    return /[",\r\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function exportData(opts) {
    var format = (opts.format || "xlsx").toLowerCase();
    var baseName = (opts.filename || "datagov-export") + "-" + new Date().toISOString().slice(0, 10);
    if (format === "xlsx" && window.XLSX) {
      var wb = window.XLSX.utils.book_new();
      var sheets = opts.sheets || [{ name: opts.sheetName || "DuLieu", columns: opts.columns || [], rows: opts.rows || [] }];
      sheets.forEach(function (sh) {
        var hdr = (sh.columns || []).map(csvSafeVal);
        var body = (sh.rows || []).map(function (r) { return r.map(csvSafeVal); });
        var aoa = hdr.length ? [hdr].concat(body) : body;
        var ws = window.XLSX.utils.aoa_to_sheet(aoa);
        ws["!cols"] = (hdr.length ? hdr : (body[0] || [])).map(function (h, ci) {
          var max = Math.min(48, String(h || "").length + 3);
          for (var i = 0; i < Math.min(body.length, 250); i++) {
            var l = String(body[i][ci] == null ? "" : body[i][ci]).length + 2;
            if (l > max) max = Math.min(48, l);
          }
          return { wch: Math.max(10, max) };
        });
        window.XLSX.utils.book_append_sheet(wb, ws, String(sh.name || "Sheet").slice(0, 31));
      });
      window.XLSX.writeFile(wb, baseName + ".xlsx");
      var totalRows = sheets.reduce(function (s, x) { return s + (x.rows ? x.rows.length : 0); }, 0);
      toast("ok", "Đã xuất Excel (.xlsx)", baseName + ".xlsx (" + fmt(totalRows) + " dòng)");
      return;
    }
    var cols = opts.columns || (opts.sheets && opts.sheets[0] && opts.sheets[0].columns) || [];
    var rows = opts.rows || (opts.sheets && opts.sheets[0] && opts.sheets[0].rows) || [];
    var lines = (cols.length ? [cols.map(csvCell).join(",")] : []).concat(rows.map(function (r) { return r.map(csvCell).join(","); }));
    var blob = new Blob(["\ufeff" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    var a = el("a");
    a.href = URL.createObjectURL(blob);
    a.download = baseName + ".csv";
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    toast("ok", "Đã xuất CSV", baseName + ".csv (" + fmt(rows.length) + " dòng)");
  }
  function exportBtn(label, getSpec) {
    var wrap = el("div", "ws-more-w");
    var trigger = ibtn("ws-btn", P.download, label || "Xuất dữ liệu", function (e) {
      e.stopPropagation();
      var open = menu.classList.contains("open");
      document.querySelectorAll("#dgWs .ws-menu.open").forEach(function (m) { m.classList.remove("open"); });
      if (!open) menu.classList.add("open");
    });
    var menu = el("div", "ws-menu");
    if (window.XLSX) {
      var b1 = ibtn("ws-menu-i", P.download, "Xuất Excel (.xlsx)", function () {
        menu.classList.remove("open");
        var spec = getSpec();
        if (spec) exportData(Object.assign({}, spec, { format: "xlsx" }));
      });
      menu.appendChild(b1);
    }
    var b2 = ibtn("ws-menu-i", P.download, "Xuất CSV (.csv chuẩn UTF-8)", function () {
      menu.classList.remove("open");
      var spec = getSpec();
      if (spec) exportData(Object.assign({}, spec, { format: "csv" }));
    });
    menu.appendChild(b2);
    wrap.appendChild(trigger);
    wrap.appendChild(menu);
    return wrap;
  }

  // ---- Shared Breadcrumb Trail (only used on deep pages like Asset 360° & Lineage node; top-level pages already show location in sidebar + tabs)
  function defaultCrumbs() { return null; }
  function setBreadcrumb(items, targetView) {
    var host = targetView || document.querySelector("#dgWsMain .ws-page");
    if (!host) return;
    var old = host.querySelector(":scope > .ws-breadcrumb");
    if (old) old.remove();
    if (!items || !items.length) return;
    var nav = el("nav", "ws-breadcrumb");
    nav.setAttribute("aria-label", "Đường dẫn hiện tại");
    var homeBtn = btn("ws-bc-link ws-bc-home", null, function () { go("home"); }, "Về Trang chủ");
    homeBtn.appendChild(svg(P.home, "ws-bc-ic"));
    homeBtn.appendChild(el("span", null, "Trang chủ"));
    nav.appendChild(homeBtn);
    items.forEach(function (it, idx) {
      if (!it || !it[0]) return;
      nav.appendChild(svg(P.chevR, "ws-bc-sep"));
      var isLast = idx === items.length - 1;
      if (!isLast && typeof it[1] === "function") {
        nav.appendChild(btn("ws-bc-link", it[0], it[1]));
      } else {
        nav.appendChild(el("span", isLast ? "ws-bc-cur" : "ws-bc-mid", it[0]));
      }
    });
    host.insertBefore(nav, host.firstChild);
  }

  function build() {
    var root = el("div");
    root.id = "dgWs";
    var nav = el("nav", "ws-nav");
    nav.setAttribute("aria-label", "DataGov");
    var scroll = el("div", "ws-nav-scroll");
    var tipEl = null;
    var showNavTip = function (btnEl, title, sub) {
      if (!root.classList.contains("mini")) return;
      if (!tipEl) { tipEl = el("div", "ws-nav-tip"); tipEl.id = "dgWsNavTip"; document.body.appendChild(tipEl); }
      tipEl.innerHTML = "";
      tipEl.appendChild(el("strong", null, title));
      if (sub) tipEl.appendChild(el("span", null, sub));
      var r = btnEl.getBoundingClientRect();
      var nr = nav.getBoundingClientRect();
      tipEl.style.left = Math.round(nr.right + 10) + "px";
      tipEl.style.top = Math.round(r.top + r.height / 2) + "px";
      tipEl.classList.add("open");
    };
    var hideNavTip = function () { if (tipEl) tipEl.classList.remove("open"); };
    var makeNavBtn = function (n) {
      var b = btn("ws-nav-i", null, function () { hideNavTip(); go(n[0]); });
      b.setAttribute("data-page", n[0]);
      b.setAttribute("aria-label", n[1]);
      b.appendChild(svg(n[2], "ws-nav-ic"));
      b.appendChild(el("span", "ws-nav-l", n[1]));
      if (n[0] === "inbox") { var bd = el("span", "ws-badge"); bd.id = "dgWsBadge"; bd.style.display = "none"; b.appendChild(bd); }
      var ht = null;
      b.addEventListener("mouseenter", function () {
        showNavTip(b, n[1], n[3] || "");
        if (PREFETCH_OP[n[0]]) {
          clearTimeout(ht);
          ht = setTimeout(function () {
            var op = PREFETCH_OP[n[0]];
            if (op === "__index__") { index().catch(function () { }); if (window.dgHvWarm) window.dgHvWarm(); }
            else if (op === "__lineage__") { if (window.dgLnWarm) window.dgLnWarm(); }
            else if (op === "__security__") { if (window.dgSecWarm) window.dgSecWarm(); }
            else if (op === "__quality__") { call("quality").catch(function () { }); if (window.dgDqWarm) window.dgDqWarm(); }
            else if (op === "__studio__") { if (window.dgTmWarm) window.dgTmWarm(); }
            else if (op === "__vars__") { call("variables").catch(function () { }); if (window.dgVarsWarm) window.dgVarsWarm(); }
            else if (op === "__admin__") { call("people").catch(function () { }); if (window.dgAdminWarm) window.dgAdminWarm(); }
            else if (op === "list") call("list", { scope: st.inboxScope }).catch(function () { });
            else if (op === "audit") call("audit", { days: AUD.days, kind: AUD.kind, actor: AUD.user, limit: 1500 }).catch(function () { });
            else call(op).catch(function () { });
          }, 140);
        }
      });
      b.addEventListener("mouseleave", function () { clearTimeout(ht); hideNavTip(); });
      return b;
    };
    NAV.forEach(function (g) {
      var sec = el("div", "ws-nav-sec" + (g.admin ? " admin" : ""));
      if (g.title) sec.appendChild(el("div", "ws-nav-h", g.title));
      g.items.forEach(function (n) { sec.appendChild(makeNavBtn(n)); });
      scroll.appendChild(sec);
    });
    nav.appendChild(scroll);
    var bottomWrap = el("div", "ws-nav-bottom");
    NAV_ADMIN_BOTTOM.forEach(function (n) {
      var ab = makeNavBtn(n);
      ab.classList.add("admin");
      ab.style.display = isAdmin() ? "" : "none";
      bottomWrap.appendChild(ab);
    });
    var loBtn = btn("ws-nav-i ws-nav-logout", null, function () {
      hideNavTip();
      wsConfirm("Đăng xuất khỏi DataGov?", "Phiên làm việc hiện tại sẽ kết thúc và bạn sẽ quay về màn hình đăng nhập.", doLogout, { okText: "Đăng xuất", danger: true });
    });
    loBtn.id = "dgWsLogoutBtn";
    loBtn.setAttribute("aria-label", "Đăng xuất");
    loBtn.appendChild(svg(P.logout, "ws-nav-ic"));
    loBtn.appendChild(el("span", "ws-nav-l", "Đăng xuất"));
    loBtn.addEventListener("mouseenter", function () { showNavTip(loBtn, "Đăng xuất", "Kết thúc phiên làm việc"); });
    loBtn.addEventListener("mouseleave", hideNavTip);
    bottomWrap.appendChild(loBtn);
    nav.appendChild(bottomWrap);
    root.appendChild(nav);
    var main = el("main", "ws-main");
    main.id = "dgWsMain";
    main.addEventListener("scroll", function () {
      document.querySelectorAll("#dgWs .ws-menu.open").forEach(function (m) { m.classList.remove("open"); });
    }, { passive: true });
    root.appendChild(main);

    // Persistent embedded panes (transform, monitor, SQL Workspace): they survive page switches without reloading
    Object.keys(EMBED).map(function (k) { var x = EMBED[k]; return [k, x.pane, x.frame, x.ph, x.title]; }).forEach(function (p) {
      var pane = el("div", "ws-embed-pane hidden");
      pane.id = p[1];
      var ph = el("div", "ws-embed-ph");
      ph.id = p[3];
      var card = el("div", "ws-embed-card");
      card.appendChild(el("div", "ws-embed-spin"));
      card.appendChild(el("h3", null, p[4]));
      card.appendChild(el("p", null, "Đang khởi tạo…"));
      var retry = btn("ws-btn pri hidden", "Thử kết nối lại", function () { openEmbeddedPane(p[0], st.studioView, true); });
      card.appendChild(retry);
      ph.appendChild(card);
      pane.appendChild(ph);
      var ifr = el("iframe", "ws-embed-frame");
      ifr.id = p[2];
      ifr.title = p[4];
      pane.appendChild(ifr);
      root.appendChild(pane);
    });

    document.body.appendChild(root);
    st.built = true;
    setMini(navMini(), true);
  }
  // while the workspace is on, the header's sidebar button and Ctrl+\ fold the workspace menu (not the hidden shell tree)
  document.addEventListener("click", function (e) {
    if (!document.body.classList.contains("dg-ws-on") || !e.target || !e.target.closest || !e.target.closest("#btnSidebarToggle")) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    toggleMini();
  }, true);
  document.addEventListener("keydown", function (e) {
    if (!e.ctrlKey || e.key !== "\\" || !document.body.classList.contains("dg-ws-on")) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    toggleMini();
  }, true);
  function ensureHeader() {
    var center = document.getElementById("dgHeaderCenter");
    if (center && !document.getElementById("dgWsTop")) {
      var box = el("div", "ws-top");
      box.id = "dgWsTop";
      var trig = btn("ws-cmd-trigger", null, function () { openGlobalPalette(); }, "Tìm nhanh toàn hệ thống (Ctrl+K hoặc /)");
      trig.id = "dgWsCmdTrigger";
      trig.appendChild(svg(P.search, "ws-cmd-trig-i"));
      trig.appendChild(el("span", "ws-cmd-trig-lbl", "Tìm nhanh toàn hệ thống…"));
      var ks = el("span", "ws-cmd-trig-keys");
      ks.appendChild(el("kbd", "ws-kbd", "Ctrl K"));
      ks.appendChild(el("kbd", "ws-kbd", "/"));
      trig.appendChild(ks);
      box.appendChild(trig);
      center.appendChild(box);
    }
    var user = document.getElementById("dgUserWrap");
    if (user && user.parentNode && !document.getElementById("dgThemeToggle")) {
      var dark = window.dgTheme ? window.dgTheme.get() === "dark" : document.documentElement.classList.contains("dark");
      var th = btn("ws-theme-btn", null, function () {
        if (window.dgTheme) window.dgTheme.toggle();
      }, dark ? "Chuyển sang chế độ sáng" : "Chuyển sang chế độ tối");
      th.id = "dgThemeToggle";
      th.appendChild(svg(dark ? P.sun : P.moon, "ws-theme-i"));
      user.parentNode.insertBefore(th, document.getElementById("dgWsBell") || user);
    }
    if (user && user.parentNode && !document.getElementById("dgWsBell")) {
      var bell = btn("ws-bell", null, toggleNotif, "Thông báo");
      bell.appendChild(svg(P.bell, "ws-bell-i"));
      bell.id = "dgWsBell";
      var b = el("span", "ws-bell-n");
      b.id = "dgWsBellN";
      b.style.display = "none";
      bell.appendChild(b);
      user.parentNode.insertBefore(bell, user);
      pollNotif();
    }
  }

  // Global unified search box: clicking empty opens rich Discovery Panel (Quick Nav, Recents/Featured, Create shortcuts);
  // typing gives live scope-filtered accent-insensitive suggestions across pages, assets, tables and glossary terms.
  var QUICK_PAGES = [
    { page: "studio", title: "Biến đổi dữ liệu", sub: "Viết model SQL, chạy thử, nạp và lập lịch", icon: P.code, kw: "bien doi du lieu transform sql studio model query viet truy van nap lap lich" },
    { page: "explore", title: "Danh mục dữ liệu", sub: "Khám phá bảng, view, thuật ngữ và từ điển cột", icon: P.catalog, kw: "danh muc du lieu catalog tai san bang view" },
    { page: "glossary", title: "Thuật ngữ nghiệp vụ", sub: "Từ điển KPI, cây phân cấp, đồ thị quan hệ", icon: P.book, kw: "thuat ngu glossary kpi dinh nghia domain" },
    { page: "bulkcols", title: "Chỉnh sửa hàng loạt cột", sub: "Gắn mô tả, thuật ngữ, phân loại DLCN theo lô", icon: P.columns, kw: "cot bulk column tu dien cot hang loat" },
    { page: "inbox", title: "Phê duyệt", sub: "Hộp thư đề xuất chờ duyệt và lịch sử", icon: P.inbox, kw: "phe duyet de xuat duyet inbox maker checker" },
    { page: "quality", title: "Chất lượng dữ liệu", sub: "Quy tắc DAMA và kết quả kiểm tra kho", icon: P.gauge, kw: "chat luong dq rule dama kiem tra" },
    { page: "security", title: "Bảo mật dữ liệu", sub: "Dữ liệu cá nhân, che dữ liệu và RLS", icon: P.lock, kw: "bao mat pii masking rls quyen" },
    { page: "vars", title: "Tham số dùng chung", sub: "Biến @@ dùng chung trong mọi câu SQL", icon: P.braces, kw: "tham so dung chung bien he thong @@ variable" },
    { page: "sqlws", title: "SQL Workspace", sub: "Truy vấn nhanh trên kho, chỉ đọc, có che dữ liệu", icon: P.terminal, kw: "sql workspace truy van nhanh query editor select" },
    { page: "lineage", title: "Lineage & tác động", sub: "Dòng chảy dữ liệu và phân tích ảnh hưởng", icon: P.lineage, kw: "lineage dong chay phu thuoc tac dong impact" },
    { page: "monitor", title: "Giám sát nạp dữ liệu", sub: "Theo dõi tiến độ, lỗi và lịch sử chạy", icon: P.pulse, kw: "giam sat monitor etl job lich su chay" },
    { page: "people", title: "Người dùng & tổ chức", sub: "Tài khoản, vai trò và cơ cấu đơn vị", icon: P.users, kw: "nguoi dung vai tro phan quyen to chuc", admin: true },
    { page: "audit", title: "Nhật ký kiểm toán", sub: "Dòng thời gian thay đổi và truy vấn", icon: P.audit, kw: "nhat ky kiem toan audit log", admin: true },
    { page: "admin", title: "Cài đặt hệ thống", sub: "Chính sách duyệt, thông báo, AI", icon: P.gear, kw: "cai dat quan tri chinh sach policy", admin: true }
  ];
  // Global Command Palette Modal (Linear / GitHub / Snowflake Snowsight standard: zero confusion with in-page filters!)
  var CMD_PAL = null;
  function openGlobalPalette(prefill) {
    var um = document.getElementById("dgUserMenu");
    if (um) um.classList.remove("dg-menu-open");
    if (!CMD_PAL) {
      var back = el("div", "ws-cmd-back");
      back.id = "dgWsCmdBack";
      back.setAttribute("role", "dialog");
      back.setAttribute("aria-modal", "true");
      back.setAttribute("aria-label", "Tìm nhanh toàn hệ thống");
      var dlg = el("div", "ws-cmd-dialog");
      var head = el("div", "ws-cmd-head");
      head.appendChild(svg(P.search, "ws-cmd-head-i"));
      var inp = el("input");
      inp.type = "search";
      inp.autocomplete = "off";
      inp.spellcheck = false;
      inp.placeholder = "Tìm bảng, cột, thuật ngữ, model SQL, biến @@… (thử col:, model:, kpi:, pii:)";
      inp.setAttribute("aria-label", "Tìm nhanh toàn hệ thống");
      head.appendChild(inp);
      var escB = btn("ws-cmd-esc", "Esc", function () { closeGlobalPalette(); }, "Đóng (Esc)");
      head.appendChild(escB);
      dlg.appendChild(head);
      var drop = el("div", "ws-cmd-body");
      dlg.appendChild(drop);
      var foot = el("div", "ws-cmd-foot");
      foot.appendChild(el("span", null, "↑↓ chọn · Tab đổi nhóm · Enter mở"));
      foot.appendChild(el("span", "sp"));
      foot.appendChild(el("span", null, "Toàn hệ thống DataGov"));
      dlg.appendChild(foot);
      back.appendChild(dlg);
      back.addEventListener("mousedown", function (e) { if (e.target === back) closeGlobalPalette(); });

      var hits = [], sel = -1, scope = "all", remote = { q: "", data: null, loading: false }, remSeq = 0;
      var SCOPES = [["all", "Tất cả"], ["lake", "Tài sản"], ["col", "Cột"], ["term", "Thuật ngữ"], ["model", "Model SQL"], ["var", "Tham số @@"], ["table", "Bảng tham số"], ["page", "Chức năng"]];
      var saveRecentQ = function (qText) {
        var s = String(qText || "").trim();
        if (s.length < 2) return;
        var arr = lsGet(LS_RECENT_Q).filter(function (x) { return String(x).toLowerCase() !== s.toLowerCase(); });
        arr.unshift(s);
        lsSet(LS_RECENT_Q, arr.slice(0, 6));
      };
      var parseQuery = function (raw) {
        var s = String(raw || "").trim();
        var m = /^(col|column|cot|model|var|param|kpi|pii|owner|table|lake|term):(.*)$/i.exec(s);
        if (!m) return { op: "", q: s };
        var op = m[1].toLowerCase();
        if (op === "column" || op === "cot") op = "col";
        if (op === "param") op = "var";
        return { op: op, q: m[2].trim() };
      };
      var pick = function (it, rawQ) {
        if (rawQ) saveRecentQ(rawQ);
        closeGlobalPalette();
        inp.value = "";
        showWs();
        if (it.kind === "page") go(it.page);
        else if (it.kind === "col") { st.tab = "cols"; go("asset", { kind: "lake", key: it.table }); }
        else if (it.kind === "model") go("studio", { view: it.view_code });
        else if (it.kind === "var") { copy(it.token, "Đã chép " + it.token + " (mở Tham số dùng chung)"); go("vars"); }
        else openItem(it);
      };
      var submit = function () {
        var rawQ = inp.value.trim();
        var pq = parseQuery(rawQ);
        if (sel >= 0 && hits[sel]) { pick(hits[sel].it, rawQ); return; }
        if (rawQ) saveRecentQ(rawQ);
        closeGlobalPalette();
        inp.value = "";
        showWs();
        if (pq.op === "pii") { explore("lake", { prof: ["pii"] }, pq.q); return; }
        if (pq.op === "kpi") { st.gloQ = pq.q; go("glossary"); return; }
        if (pq.op === "model") { go("studio"); return; }
        if (pq.op === "var") { go("vars"); return; }
        if (pq.op === "term" || scope === "term") { st.gloQ = pq.q; go("glossary"); return; }
        explore(scope === "table" || pq.op === "table" ? "table" : (scope === "lake" || pq.op === "lake" ? "lake" : "all"), null, pq.q || rawQ);
      };
      var fetchRemote = debounce(function (qText, opType) {
        if (!qText || qText.length < 2) { remote = { q: "", data: null, loading: false }; return; }
        var mySeq = ++remSeq;
        var tp = (opType === "col" || opType === "model" || opType === "var") ? opType : (scope === "col" || scope === "model" || scope === "var") ? scope : "all";
        remote = { q: qText + "|" + tp, data: remote.q === qText + "|" + tp ? remote.data : null, loading: true };
        api("/dg/search?q=" + encodeURIComponent(qText) + "&type=" + encodeURIComponent(tp) + "&limit=6").then(function (d) {
          if (mySeq !== remSeq) return;
          remote = { q: qText + "|" + tp, data: d, loading: false };
          if (back.classList.contains("open")) draw();
        }).catch(function () {
          if (mySeq !== remSeq) return;
          remote.loading = false;
        });
      }, 160);
      var draw = function () {
        drop.innerHTML = "";
        var rawQ = inp.value.trim();
        var pq = parseQuery(rawQ);
        var q = pq.q;
        var effScope = (pq.op === "col" || pq.op === "model" || pq.op === "var" || pq.op === "lake" || pq.op === "table" || pq.op === "term") ? pq.op
          : pq.op === "kpi" ? "term" : pq.op === "pii" ? "lake" : scope;
        hits = [];
        sel = -1;
        var adm = isAdmin();
        var pages = QUICK_PAGES.filter(function (p) { return !p.admin || adm; });

        if (!rawQ) {
          var recQ = lsGet(LS_RECENT_Q);
          if (recQ.length) {
            var rh = el("div", "ws-suggest-h ws-sug-hrow");
            rh.appendChild(el("span", null, "Tìm kiếm gần đây"));
            rh.appendChild(btn("ws-link mute", "Xóa", function () { lsSet(LS_RECENT_Q, []); draw(); inp.focus(); }));
            drop.appendChild(rh);
            var rwrap = el("div", "ws-sug-recq");
            recQ.forEach(function (rq) {
              rwrap.appendChild(btn("ws-sug-qpill", rq, function () { inp.value = rq; inp.focus(); draw(); fetchRemote(parseQuery(rq).q, parseQuery(rq).op); }));
            });
            drop.appendChild(rwrap);
          }

          var tips = el("div", "ws-sug-tips");
          tips.appendChild(el("span", "lbl", "Lọc nhanh:"));
          [["col:", "Tìm cột"], ["model:", "Model SQL"], ["kpi:", "Chỉ tiêu KPI"], ["pii:", "Có DLCN"], ["var:", "Biến @@"], ["owner:", "Chủ sở hữu"]].forEach(function (t) {
            var tb = btn("ws-sug-tip", null, function () { inp.value = t[0]; inp.focus(); draw(); });
            tb.appendChild(el("code", null, t[0]));
            tb.appendChild(el("span", null, t[1]));
            tips.appendChild(tb);
          });
          drop.appendChild(tips);

          drop.appendChild(el("div", "ws-suggest-h", "Điều hướng nhanh"));
          var grid = el("div", "ws-sug-grid");
          pages.slice(0, 8).forEach(function (pg) {
            var b = btn("ws-sug-quick", null, function () { pick({ kind: "page", page: pg.page }); });
            b.appendChild(svg(pg.icon, "ic-b"));
            var tx = el("div", "tx");
            tx.appendChild(el("div", null, pg.title));
            tx.appendChild(el("span", "sub", pg.sub));
            b.appendChild(tx);
            hits.push({ it: { kind: "page", page: pg.page }, node: b });
            grid.appendChild(b);
          });
          drop.appendChild(grid);

          var rec = lsGet(LS_RECENT).concat(lsGet(LS_FOLLOW).filter(function (f) {
            return !lsGet(LS_RECENT).some(function (r) { return r.kind === f.kind && r.key === f.key; });
          })).slice(0, 4);
          if (rec.length) {
            drop.appendChild(el("div", "ws-suggest-h", "Mở gần đây & đang theo dõi"));
            rec.forEach(function (it) {
              var r = btn("ws-suggest-i", null, function () { pick(it); });
              r.appendChild(svg(KIND_ICON[it.kind] || P.table, "ws-suggest-ic k-" + it.kind));
              var tx = el("div", "tx");
              tx.appendChild(el("div", "n", it.name));
              tx.appendChild(el("div", "m", it.tech));
              r.appendChild(tx);
              hits.push({ it: it, node: r });
              drop.appendChild(r);
            });
          } else if (IDX.data) {
            var feat = IDX.data.assets.slice(0, 3).concat(IDX.data.terms.filter(function (x) { return x.kpi; }).slice(0, 3));
            if (feat.length) {
              drop.appendChild(el("div", "ws-suggest-h", "Tài sản & chỉ tiêu nổi bật"));
              feat.forEach(function (it) {
                var r = btn("ws-suggest-i", null, function () { pick(it); });
                r.appendChild(svg(it.kind === "lake" && it.type === "VIEW" ? P.view : KIND_ICON[it.kind], "ws-suggest-ic k-" + it.kind));
                var tx = el("div", "tx");
                tx.appendChild(el("div", "n", it.name));
                tx.appendChild(el("div", "m", it.tech));
                r.appendChild(tx);
                hits.push({ it: it, node: r });
                drop.appendChild(r);
              });
            }
          }

          var acts = el("div", "ws-sug-actions");
          [[P.terminal, "Mở SQL Workspace", function () { closeGlobalPalette(); showWs(); go("sqlws"); }],
          [P.code, "Tạo model SQL mới", function () { closeGlobalPalette(); showWs(); go("studio", { view: "__new__" }); }],
          [P.plus, "Đề xuất thuật ngữ mới", function () { closeGlobalPalette(); showWs(); go("glossary"); setTimeout(function () { termForm(null); }, 120); }]
          ].forEach(function (a) { acts.appendChild(ibtn("ws-sug-act", a[0], a[1], a[2])); });
          drop.appendChild(acts);
          return;
        }

        var bar = el("div", "ws-sug-scopes");
        SCOPES.forEach(function (sc) {
          bar.appendChild(btn("ws-sug-scope" + (effScope === sc[0] ? " on" : ""), sc[1], function () {
            scope = sc[0];
            if (pq.op) inp.value = q;
            draw();
            inp.focus();
            if (q.length >= 2) fetchRemote(q, "");
          }));
        });
        drop.appendChild(bar);

        var toks = tokens(q), fq = fold(q).trim();
        var pageHits = (effScope === "all" || effScope === "page") && !pq.op ? pages.filter(function (pg) {
          var hay = fold(pg.title + " " + pg.sub + " " + pg.kw);
          return toks.every(function (t) { return hay.indexOf(t) >= 0; });
        }) : [];

        var pool = IDX.data ? IDX.data.all : [];
        if (pq.op === "pii") pool = (IDX.data ? IDX.data.assets : []).filter(function (a) { return !!a.piiSuggested || !!a.personal; });
        else if (pq.op === "kpi") pool = (IDX.data ? IDX.data.terms : []).filter(function (t) { return !!t.kpi; });
        else if (pq.op === "owner") pool = (IDX.data ? IDX.data.all : []).filter(function (x) { return fold(x.owner || x.steward || "").indexOf(fq) >= 0; });

        var res = (pq.op === "owner" || (pq.op === "pii" && !q)) ? pool.slice(0, 40) : find(pool, q).sort(byRank);
        var groups = [["lake", "Tài sản dữ liệu", effScope === "lake" ? 8 : 4], ["term", "Thuật ngữ nghiệp vụ", effScope === "term" ? 8 : 4], ["table", "Bảng tham số", effScope === "table" ? 8 : 3]];
        if (effScope !== "all") groups = groups.filter(function (g) { return g[0] === effScope; });

        if (pageHits.length) {
          drop.appendChild(el("div", "ws-suggest-h", "Chức năng · " + pageHits.length));
          pageHits.slice(0, effScope === "page" ? 8 : 3).forEach(function (pg) {
            var r = btn("ws-suggest-i", null, function () { pick({ kind: "page", page: pg.page }, rawQ); });
            r.appendChild(svg(pg.icon, "ws-suggest-ic k-page"));
            var tx = el("div", "tx");
            var n = el("div", "n"); n.appendChild(hl(pg.title, toks)); tx.appendChild(n);
            tx.appendChild(el("div", "m", pg.sub));
            r.appendChild(tx);
            hits.push({ it: { kind: "page", page: pg.page }, node: r });
            drop.appendChild(r);
          });
        }

        groups.forEach(function (g) {
          var part = res.filter(function (x) { return x.kind === g[0]; });
          if (!part.length) return;
          drop.appendChild(el("div", "ws-suggest-h", g[1] + " · " + fmt(part.length)));
          part.slice(0, g[2]).forEach(function (it) {
            var r = btn("ws-suggest-i", null, function () { pick(it, rawQ); });
            r.appendChild(svg(it.kind === "lake" && it.type === "VIEW" ? P.view : KIND_ICON[it.kind], "ws-suggest-ic k-" + it.kind));
            var tx = el("div", "tx");
            var n = el("div", "n"); n.appendChild(hl(it.name, toks)); tx.appendChild(n);
            tx.appendChild(el("div", "m", it.tech + (it.kind === "table" && !it.access ? " · cần xin quyền" : "")));
            r.appendChild(tx);
            hits.push({ it: it, node: r });
            drop.appendChild(r);
          });
        });

        var wantRemote = (effScope === "all" || effScope === "col" || effScope === "model" || effScope === "var") && q.length >= 2;
        if (wantRemote && remote.data) {
          var rd = remote.data;
          if ((effScope === "all" || effScope === "col") && rd.columns && rd.columns.length) {
            drop.appendChild(el("div", "ws-suggest-h", "Cột dữ liệu · " + fmt(rd.columns_total || rd.columns.length)));
            rd.columns.slice(0, effScope === "col" ? 8 : 4).forEach(function (c) {
              var it = { kind: "col", table: c.table, column: c.column };
              var r = btn("ws-suggest-i", null, function () { pick(it, rawQ); });
              r.appendChild(svg(P.columns, "ws-suggest-ic k-col"));
              var tx = el("div", "tx");
              var n = el("div", "n"); n.appendChild(hl(c.column, toks)); tx.appendChild(n);
              tx.appendChild(el("div", "m", c.table + (c.type ? " · " + c.type : "")));
              r.appendChild(tx);
              hits.push({ it: it, node: r });
              drop.appendChild(r);
            });
          }
          if ((effScope === "all" || effScope === "model") && rd.models && rd.models.length) {
            drop.appendChild(el("div", "ws-suggest-h", "Model SQL (Biến đổi dữ liệu) · " + fmt(rd.models_total || rd.models.length)));
            rd.models.slice(0, effScope === "model" ? 8 : 4).forEach(function (m) {
              var it = { kind: "model", view_code: m.view_code };
              var r = btn("ws-suggest-i", null, function () { pick(it, rawQ); });
              r.appendChild(svg(P.code, "ws-suggest-ic k-model"));
              var tx = el("div", "tx");
              var n = el("div", "n"); n.appendChild(hl(m.view_code, toks)); tx.appendChild(n);
              tx.appendChild(el("div", "m", (m.view_code && /^RPT_/.test(m.view_code) ? "Báo cáo cuối" : "Model SQL") + (m.pipeline_group ? " · " + m.pipeline_group : "") + (m.status ? " · " + m.status : "") + " · ↑" + (m.up || 0) + " ↓" + (m.down || 0)));
              r.appendChild(tx);
              hits.push({ it: it, node: r });
              drop.appendChild(r);
            });
          }
          if ((effScope === "all" || effScope === "var") && rd.vars && rd.vars.length) {
            drop.appendChild(el("div", "ws-suggest-h", "Tham số dùng chung (@@) · " + fmt(rd.vars_total || rd.vars.length)));
            rd.vars.slice(0, effScope === "var" ? 8 : 3).forEach(function (v) {
              var it = { kind: "var", token: v.token, name: v.name };
              var r = btn("ws-suggest-i", null, function () { pick(it, rawQ); });
              r.appendChild(svg(P.braces, "ws-suggest-ic k-var"));
              var tx = el("div", "tx");
              var n = el("div", "n"); n.appendChild(hl(v.token, toks)); tx.appendChild(n);
              tx.appendChild(el("div", "m", v.value ? "Giá trị: " + v.value : "Bấm để sao chép & mở Tham số dùng chung"));
              r.appendChild(tx);
              hits.push({ it: it, node: r });
              drop.appendChild(r);
            });
          }
        } else if (wantRemote && remote.loading) {
          drop.appendChild(el("div", "ws-suggest-h", "Đang tìm thêm cột, model SQL và biến @@…"));
        }

        var all = btn("ws-suggest-all", null, submit);
        all.appendChild(el("span", null, hits.length ? "Xem tất cả kết quả trong Danh mục cho “" + (q || rawQ) + "”" : "Không thấy kết quả phù hợp cho “" + rawQ + "”"));
        all.appendChild(el("kbd", null, "Enter"));
        drop.appendChild(all);
      };
      inp.addEventListener("input", function () {
        var pq = parseQuery(inp.value.trim());
        if (!IDX.data) index().then(draw).catch(function () { draw(); }); else draw();
        if (pq.q.length >= 2) fetchRemote(pq.q, pq.op); else remote = { q: "", data: null, loading: false };
      });
      inp.addEventListener("keydown", function (e) {
        if (e.key === "Tab" && inp.value.trim()) {
          e.preventDefault();
          var ci = SCOPES.findIndex(function (s) { return s[0] === scope; });
          scope = SCOPES[(ci + (e.shiftKey ? -1 : 1) + SCOPES.length) % SCOPES.length][0];
          draw();
          var pq = parseQuery(inp.value.trim());
          if (pq.q.length >= 2) fetchRemote(pq.q, pq.op);
          return;
        }
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          if (!hits.length) return;
          e.preventDefault();
          sel = (sel + (e.key === "ArrowDown" ? 1 : -1) + hits.length) % hits.length;
          hits.forEach(function (h, i) { h.node.classList.toggle("on", i === sel); });
          if (hits[sel] && hits[sel].node.scrollIntoView) hits[sel].node.scrollIntoView({ block: "nearest" });
        } else if (e.key === "Enter") { e.preventDefault(); submit(); }
        else if (e.key === "Escape") { e.preventDefault(); closeGlobalPalette(); }
      });
      document.body.appendChild(back);
      CMD_PAL = { back: back, inp: inp, draw: draw, setScope: function (s) { scope = s; } };
    }
    if (typeof prefill === "string") CMD_PAL.inp.value = prefill;
    CMD_PAL.back.classList.add("open");
    if (!IDX.data) { CMD_PAL.draw(); index().then(function () { if (CMD_PAL && CMD_PAL.back.classList.contains("open")) CMD_PAL.draw(); }).catch(function () { }); }
    else CMD_PAL.draw();
    setTimeout(function () { CMD_PAL.inp.focus(); CMD_PAL.inp.select(); }, 20);
  }
  function closeGlobalPalette() {
    if (CMD_PAL) CMD_PAL.back.classList.remove("open");
  }
  function searchBox(where) {
    var w = el("div", "ws-sbox ws-sbox-" + where);
    w.appendChild(svg(P.filter, "ws-sbox-i"));
    var inp = el("input");
    inp.type = "search";
    inp.autocomplete = "off";
    inp.spellcheck = false;
    inp.placeholder = "Lọc bảng, view, bảng tham số, mô tả… (gõ không dấu)";
    inp.setAttribute("aria-label", "Lọc trong danh mục dữ liệu");
    w.appendChild(inp);
    inp.value = st.q;
    inp.addEventListener("input", debounce(function () { st.q = inp.value; st.exPage = 1; renderExplore(); }, 110));
    return w;
  }
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && CMD_PAL && CMD_PAL.back.classList.contains("open")) { e.preventDefault(); closeGlobalPalette(); return; }
    if (e.key !== "/" || !document.body.classList.contains("dg-ws-on")) return;
    var t = e.target;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
    e.preventDefault();
    openGlobalPalette();
  });

  // ------------------------------------------------------------------ notifications (bell)
  function paintBell() {
    var b = document.getElementById("dgWsBellN");
    if (!b) return;
    var n = Math.max(0, st.notif.unread);
    b.textContent = n > 99 ? "99+" : String(n);
    b.style.display = n ? "" : "none";
  }
  function pollNotif() {
    if (!G()) return;
    call("notifications").then(function (n) {
      var before = st.notif.unread;
      st.notif.items = n.items;
      st.notif.unread = n.unread;
      paintBell();
      if (before >= 0 && n.unread > before && n.items.length && n.items[0].unread) {
        var top = n.items[0];
        toast("info", top.title, top.body, function () { openNotif(top); });
        if (top.kind === "REQUEST_DECIDED") {
          index(true).then(function () {
            var t = st.lockedTable && IDX.data.byKey["table:" + st.lockedTable];
            if (t && t.access && st.page === "asset" && st.ref && st.ref.key === st.lockedTable) go("asset", st.ref);
          }).catch(function () { });
        }
      }
      if (st.notif.open) drawNotif();
    }).catch(function () { /* not logged in yet */ });
  }
  function toggleNotif() {
    if (document.getElementById("dgWsNotif")) { closeNotif(); return; }
    st.notif.open = true;
    var p = el("div", "ws-notif");
    p.id = "dgWsNotif";
    document.body.appendChild(p);
    var r = document.getElementById("dgWsBell").getBoundingClientRect();
    p.style.top = Math.round(r.bottom + 8) + "px";
    p.style.right = Math.max(12, Math.round(window.innerWidth - r.right - 8)) + "px";
    drawNotif();
    pollNotif();
    setTimeout(function () { document.addEventListener("mousedown", outside); }, 0);
    if (st.notif.unread > 0) {
      setTimeout(function () {
        call("notificationsSeen").then(function () { st.notif.unread = 0; paintBell(); }).catch(function () { });
      }, 1500);
    }
  }
  function outside(e) { var p = document.getElementById("dgWsNotif"), b = document.getElementById("dgWsBell"); if (p && !p.contains(e.target) && b && !b.contains(e.target)) closeNotif(); }
  function closeNotif() { st.notif.open = false; var p = document.getElementById("dgWsNotif"); if (p) p.remove(); document.removeEventListener("mousedown", outside); }
  function drawNotif() {
    var p = document.getElementById("dgWsNotif");
    if (!p) return;
    p.innerHTML = "";
    var h = el("div", "ws-notif-h");
    h.appendChild(el("b", null, "Thông báo"));
    h.appendChild(btn("ws-notif-link", "Mở Phê duyệt", function () { closeNotif(); showWs(); go("inbox"); }));
    p.appendChild(h);
    var list = el("div", "ws-notif-l");
    if (!st.notif.items.length) {
      var e0 = el("div", "ws-notif-empty");
      e0.appendChild(el("b", null, "Chưa có thông báo"));
      e0.appendChild(el("span", null, "Đề xuất cần bạn duyệt, hay đề xuất của bạn được xử lý, sẽ báo ở đây."));
      list.appendChild(e0);
    }
    st.notif.items.forEach(function (n) {
      var r = btn("ws-notif-i" + (n.unread ? " unread" : ""), null, function () { openNotif(n); });
      var bad = /từ chối|lỗi/.test(n.title);
      r.appendChild(svg(n.kind === "REQUEST_NEW" ? P.inbox : bad ? P.alert : P.check, "ws-notif-ic " + (n.kind === "REQUEST_NEW" ? "new" : bad ? "bad" : "ok")));
      var tx = el("div", "tx");
      tx.appendChild(el("div", "t", n.title));
      if (n.body) tx.appendChild(el("div", "b", n.body));
      tx.appendChild(el("div", "m", ago(n.at) + (n.actor ? " · " + n.actor : "")));
      r.appendChild(tx);
      list.appendChild(r);
    });
    p.appendChild(list);
  }
  function openNotif(n) {
    closeNotif();
    if (n.linkKind === "request" && n.linkId) openRequest(n.kind === "REQUEST_NEW" ? "inbox" : "mine", +n.linkId);
    else { showWs(); go("inbox"); }
  }
  function openRequest(scope, id) { showWs(); st.inboxScope = scope || "inbox"; st.inboxId = id || null; st.inboxKind = ""; go("inbox"); }

  // ------------------------------------------------------------------ router (with URL hash persistence across F5)
  var VALID_PAGES = { home: 1, explore: 1, asset: 1, glossary: 1, bulkcols: 1, inbox: 1, admin: 1, quality: 1, security: 1, people: 1, vars: 1, audit: 1, studio: 1, monitor: 1, sqlws: 1 };
  // 20261125: pages written in other files (dg-ws-*.js) register here: window.dgWsExt.register(name, fn(view, kit, arg))
  var EXT = {};
  var EMBED = {
    studio: { pane: "dgWsStudioPane", frame: "dgWsStudioFrame", ph: "dgWsStudioPh", title: "Biến đổi dữ liệu", url: "/html/sql_studio.html?embed=1", loaded: "studioLoaded", wait: "Đang mở Biến đổi dữ liệu…" },
    monitor: { pane: "dgWsMonitorPane", frame: "dgWsMonitorFrame", ph: "dgWsMonitorPh", title: "Giám sát & lịch chạy", url: "/html/studio_monitor.html?embed=1", loaded: "monitorLoaded", wait: "Đang tải màn hình giám sát…" },
    sqlws: { pane: "dgWsSqlwsPane", frame: "dgWsSqlwsFrame", ph: "dgWsSqlwsPh", title: "SQL Workspace", url: "/html/sql_workspace.html?embed=1", loaded: "sqlwsLoaded", wait: "Đang mở SQL Workspace…" }
  };
  function routeToHash(page, arg) {
    if (page === "asset" && arg && arg.kind && arg.key) return "#/asset/" + encodeURIComponent(arg.kind) + "/" + encodeURIComponent(arg.key);
    if (page === "studio") {
      var vc = (arg && typeof arg === "object" && arg.view) || (typeof arg === "string" ? arg : "");
      return vc && vc !== "__new__" && vc !== "__seed__" ? "#/studio/" + encodeURIComponent(vc) : "#/studio";
    }
    if (page === "glossary" && arg) return "#/glossary/" + encodeURIComponent(arg);
    if (EXT[page] && arg && typeof arg === "string") return "#/" + page + "/" + encodeURIComponent(arg);
    return "#/" + (VALID_PAGES[page] ? page : "home");
  }
  function parseHash(h) {
    var s = String(h || "").replace(/^#\/?/, "").trim();
    if (!s) return null;
    var parts = s.split("/").filter(Boolean);
    var p = parts[0];
    if (!VALID_PAGES[p]) return null;
    if (p === "asset" && parts.length >= 3) {
      return { page: "asset", arg: { kind: decodeURIComponent(parts[1]), key: decodeURIComponent(parts.slice(2).join("/")) } };
    }
    if (p === "studio" && parts[1]) {
      return { page: "studio", arg: { view: decodeURIComponent(parts[1]) } };
    }
    if (p === "glossary" && parts[1]) {
      return { page: "glossary", arg: decodeURIComponent(parts[1]) };
    }
    if (EXT[p] && parts[1]) return { page: p, arg: decodeURIComponent(parts.slice(1).join("/")) };
    return { page: p, arg: undefined };
  }
  function saveRoute(page, arg, skipHash) {
    try { sessionStorage.setItem("dg_ws_route", JSON.stringify({ page: page, arg: arg })); } catch (e) { }
    if (!skipHash) {
      var target = routeToHash(page, arg);
      if (window.location.hash !== target) {
        try { window.history.replaceState(null, "", target); } catch (e) { window.location.hash = target; }
      }
    }
  }
  function initialRoute() {
    var fromHash = parseHash(window.location.hash);
    if (fromHash) return fromHash;
    try {
      var raw = sessionStorage.getItem("dg_ws_route");
      if (raw) {
        var r = JSON.parse(raw);
        if (r && VALID_PAGES[r.page]) return r;
      }
    } catch (e) { }
    return { page: "home", arg: undefined };
  }
  function go(page, arg, opts) {
    if (st.draft && draftCount(st.draft)) {
      confirmLeaveDraft(function () { go(page, arg, opts); });
      return;
    }
    if (!VALID_PAGES[page]) page = "home";
    // 20261126: menus switched off for the role (Vai trò & phân quyền, window.dgWsAccess from /dg/access/me)
    var accMod = (page === "asset" || page === "glossary" || page === "bulkcols" || page === "harvest") ? "explore" : page;
    if (window.dgWsAccess && window.dgWsAccess.modules && window.dgWsAccess.modules[accMod] === false) {
      toast("warn", "Không có quyền", "Vai trò của bạn không dùng được mục này.");
      page = "home";
      arg = undefined;
    }
    st.draft = null;
    var prevPage = st.page;
    st.page = page;
    st.navSeq++;
    if (page === "asset") { st.ref = typeof arg === "string" ? { kind: "table", key: arg } : arg; st.tab = "ov"; }
    if (page === "glossary" && arg !== undefined) st.gloRid = arg;
    if (page === "inbox" && arg) st.inboxId = arg;
    if (page === "studio") {
      var vc = (arg && typeof arg === "object" && arg.view) || (typeof arg === "string" ? arg : "");
      st.studioView = vc || "";
    }
    st.colEdit = null;
    saveRoute(page, arg, opts && opts.skipHash);
    var navKey = (page === "asset" || page === "glossary" || page === "bulkcols") ? "explore"
      : (page === "people" || page === "audit") ? "admin" : (EXT[page] && EXT[page].nav) || page;
    document.querySelectorAll("#dgWs .ws-nav-i[data-page]").forEach(function (b) {
      b.classList.toggle("on", b.getAttribute("data-page") === navKey);
    });
    var main = document.getElementById("dgWsMain");
    if (!main) return;
    var emb = EMBED[page];
    // 20261125: "Biến đổi dữ liệu" opens on the list of models; the editor only when a model (or a new one) is asked for
    if (page === "studio" && EXT.studio && !(arg && typeof arg === "object" && arg.view)) emb = null;
    main.classList.toggle("hidden", !!emb);
    Object.keys(EMBED).forEach(function (k) {
      var pn = document.getElementById(EMBED[k].pane);
      if (pn) pn.classList.toggle("hidden", !(emb && k === page));
    });
    if (emb) { openEmbeddedPane(page, page === "studio" ? st.studioView : (typeof arg === "string" ? arg : ""), false); return; }
    main.innerHTML = "";
    main.scrollTop = 0;
    var view = el("div", "ws-page ws-p-" + page);
    main.appendChild(view);
    if (EXT[page]) {
      try { EXT[page].fn(view, window.dgWsKit, arg); } catch (e) { fail(view, e); if (window.console) console.error(e); }
      if (page !== "home") {
        var c0 = defaultCrumbs(page);
        if (c0 && !view.querySelector(":scope > .ws-breadcrumb")) setBreadcrumb(c0, view);
      }
      return;
    }
    ({
      home: pageHome, explore: pageExplore, asset: pageAsset, glossary: pageGlossary, bulkcols: pageBulkCols, inbox: pageInbox, quality: pageQuality,
      audit: pageAudit
    }[page] || pageHome)(view);
    if (page !== "home" && page !== "asset") {
      var c1 = defaultCrumbs(page);
      if (c1 && !view.querySelector(":scope > .ws-breadcrumb")) setBreadcrumb(c1, view);
    }
  }
  window.addEventListener("hashchange", function () {
    if (!st.built) return;
    var r = parseHash(window.location.hash);
    if (!r) return;
    if (r.page === st.page && JSON.stringify(r.arg || null) === JSON.stringify(r.page === "asset" ? st.ref : r.page === "studio" ? { view: st.studioView } : null)) return;
    go(r.page, r.arg, { skipHash: true });
  });
  // Listen to messages from embedded SQL Studio & Monitor iframes
  window.addEventListener("message", function (ev) {
    if (ev.origin !== window.location.origin) return;
    var d = ev.data;
    if (!d || typeof d !== "object") return;
    if (d.type === "dg-studio-view") {
      st.studioView = d.viewCode ? String(d.viewCode) : "";
      if (st.page === "studio") saveRoute("studio", st.studioView ? { view: st.studioView } : undefined);
    } else if (d.type === "dg-studio-list") {
      showWs();
      go("studio");
    } else if (d.type === "dg-nav" && VALID_PAGES[d.page]) {
      showWs();
      go(d.page, d.arg);
    } else if (d.type === "dg-studio-vars-changed") {
      invalidateCache("variables");
    }
  });
  function syncVisibility() {
    if (!document.getElementById("dgRail") || !G()) return;
    if (st.built && !document.getElementById("dgWs")) {
      st.built = false;
      st.studioLoaded = false;
      st.monitorLoaded = false;
      st.sqlwsLoaded = false;
    }
    if (!st.built) {
      build();
      var init = initialRoute();
      go(init.page, init.arg);
      index().catch(function () { });
    }
    ensureHeader();
    var ws = shellWs();
    if (st.visible === undefined) st.visible = true;
    if (ws === "home" && st.lastWs !== "home") st.visible = true;
    st.lastWs = ws;
    document.body.classList.toggle("dg-ws-on", !!st.visible);
    document.documentElement.classList.toggle("dg-ws-lock", !!st.visible);
    document.body.classList.add("dg-ws-ready");
    var hdr = document.querySelector(".header-custom .card-header");
    var rail = document.getElementById("dgRail");
    var top = hdr ? Math.max(0, Math.round(hdr.getBoundingClientRect().bottom)) : (rail ? Math.max(0, Math.round(rail.getBoundingClientRect().top)) : 56);
    if (top < 40) top = 56;
    document.documentElement.style.setProperty("--dg-ws-top", top + "px");
    // Lift the zero-FOUC boot curtain smoothly on the next paint
    if (document.documentElement.classList.contains("dg-restoring")) {
      requestAnimationFrame(function () { document.documentElement.classList.remove("dg-restoring"); });
    }
    var s = summary(), bd = document.getElementById("dgWsBadge");
    if (bd) { var n = s.pendingForMe || 0; bd.textContent = n > 99 ? "99+" : String(n); bd.style.display = n ? "" : "none"; }
    syncAdminNav();
  }
  function pageHead(view, title, sub, right) {
    var h = el("div", "ws-head");
    var l = el("div", "ws-head-l");
    var tr = el("div", "ws-h1-row");                       // 20261126: every screen's guide next to its title (dg-ws-help.js)
    tr.appendChild(el("h1", "ws-h1", title));
    if (window.dgWsHelp && window.dgWsHelp.headButton) tr.appendChild(window.dgWsHelp.headButton());
    l.appendChild(tr);
    if (sub) l.appendChild(el("p", "ws-sub", sub));
    h.appendChild(l);
    if (right) h.appendChild(right);
    view.appendChild(h);
    return h;
  }
  function cardHead(card, title, linkText, fn) {
    var h = el("div", "ws-card-h");
    h.appendChild(el("h3", null, title));
    if (linkText) h.appendChild(btn("ws-link", linkText, fn));
    card.appendChild(h);
    return h;
  }
  function rowItem(icon, title, meta, right, fn, iconCls) {
    var r = el(fn ? "button" : "div", "ws-row");
    if (fn) { r.type = "button"; r.addEventListener("click", fn); }
    r.appendChild(svg(icon, "ws-row-i " + (iconCls || "")));
    var t = el("div", "ws-row-t");
    t.appendChild(el("div", "t", title));
    if (meta) t.appendChild(el("div", "m", meta));
    r.appendChild(t);
    if (right) r.appendChild(right);
    return r;
  }

  // ------------------------------------------------------------------ Trang chủ (Enterprise Data Governance Home)
  function pageHome(view) {
    // Silently warm search/glossary index, lineage, security, quality & models while user reads Home
    setTimeout(function () {
      if (!IDX.data && !IDX.loading) index().catch(function () { });
      if (window.dgLnWarm) window.dgLnWarm();
    }, 450);
    setTimeout(function () {
      var m = window.dgWsAccess && window.dgWsAccess.modules;
      if ((!m || m.security !== false) && window.dgSecWarm) window.dgSecWarm();
      if ((!m || m.quality !== false) && window.dgDqWarm) window.dgDqWarm();
    }, 950);
    setTimeout(function () {
      var m = window.dgWsAccess && window.dgWsAccess.modules;
      if ((!m || m.studio !== false) && window.dgTmWarm) window.dgTmWarm();
      if ((!m || m.explore !== false) && window.dgHvWarm) window.dgHvWarm();
    }, 1500);
    var hour = new Date().getHours();
    var hello = hour < 11 ? "Chào buổi sáng" : hour < 14 ? "Chào buổi trưa" : hour < 18 ? "Chào buổi chiều" : "Chào buổi tối";
    var hero = el("section", "ws-hero");
    var top = el("div", "ws-hero-top");
    var left = el("div");
    var h2 = el("h2", null, hello + (IDX.data && IDX.data.user ? ", " + IDX.data.user : ""));
    left.appendChild(h2);
    top.appendChild(left);
    hero.appendChild(top);
    var acts = el("div", "ws-hero-acts");
    acts.appendChild(ibtn("ws-hero-btn pri", P.catalog, "Danh mục dữ liệu", function () { go("explore"); }));
    acts.appendChild(ibtn("ws-hero-btn", P.terminal, "SQL Workspace", function () { go("sqlws"); }));
    acts.appendChild(ibtn("ws-hero-btn", P.code, "Biến đổi dữ liệu", function () { go("studio"); }));
    acts.appendChild(ibtn("ws-hero-btn", P.lineage, "Lineage & tác động", function () { go("lineage"); }));
    acts.appendChild(ibtn("ws-hero-btn", P.gauge, "Chất lượng dữ liệu", function () { go("quality"); }));
    hero.appendChild(acts);
    var quick = el("div", "ws-quick");
    quick.appendChild(el("span", "ws-quick-lbl", "Lọc nhanh quản trị:"));
    [
      ["Thiếu chủ sở hữu", function () { explore("lake", { prof: ["noowner"] }); }],
      ["Chưa có mô tả", function () { explore("lake", { prof: ["nodesc"] }); }],
      ["Cần xác nhận DLCN", function () { explore("lake", { prof: ["pii"] }); }],
      ["Thuật ngữ gắn KPI", function () { explore("term", { tkind: ["kpi"] }); }],
      ["Quá hạn rà soát", function () { explore("lake", { prof: ["overdue"] }); }]
    ].forEach(function (q) {
      quick.appendChild(btn("ws-quick-b", q[0], q[1]));
    });
    hero.appendChild(quick);
    view.appendChild(hero);
    var tiles = el("div", "ws-tiles");
    view.appendChild(tiles);
    skel(tiles, 4, "tile");
    var cols = el("div", "ws-home-cols");
    var work = el("section", "ws-card"), act = el("section", "ws-card");
    cols.appendChild(work);
    cols.appendChild(act);
    view.appendChild(cols);
    var row2 = el("div", "ws-home-cols");
    var health = el("section", "ws-card"), cont = el("section", "ws-card");
    row2.appendChild(health);
    row2.appendChild(cont);
    view.appendChild(row2);
    [work, act, health].forEach(function (c) { skel(c, 4, "row"); });
    homeContinue(cont);
    var seq = st.navSeq;
    Promise.all([call("home"), index()]).then(function (r) {
      if (seq !== st.navSeq) return;
      var h = r[0], d = r[1], s = h.summary || {}, k = h.kpi || {};
      if (d.user) h2.textContent = hello + ", " + d.user;
      var totalAssets = k.assets != null ? k.assets : d.assets.length;
      var pubTerms = d.terms.filter(function (x) { return x.status === "PUBLISH"; }).length;
      var kpiTerms = d.terms.filter(function (x) { return !!x.kpi; }).length;
      var piiPending = k.piiToConfirm != null ? k.piiToConfirm : d.assets.filter(function (a) { return !!a.piiSuggested && !a.personal; }).length;
      tiles.innerHTML = "";
      [
        [P.inbox, "Chờ tôi duyệt", s.pendingForMe || 0, s.myPending ? fmt(s.myPending) + " đề xuất của tôi đang chờ" : "Hộp thư kiểm duyệt", s.pendingForMe ? "warn" : "", function () { openRequest("inbox"); }, "pending"],
        [P.db, "Tài sản dữ liệu", totalAssets, k.avgScore != null ? "Điểm hồ sơ TB: " + k.avgScore + "%" : "Bảng & view trong kho", "", function () { explore("lake"); }, "assets"],
        [P.book, "Thuật ngữ nghiệp vụ", d.terms.length, fmt(pubTerms) + " đã công bố · " + fmt(kpiTerms) + " gắn KPI", "", function () { go("glossary"); }, "terms"],
        [P.lock, "Cần xác nhận DLCN", piiPending, h.myAssets ? fmt(h.myAssets) + " tài sản tôi phụ trách" : "Phân loại dữ liệu cá nhân", piiPending ? "warn" : "", function () { explore("lake", { prof: ["pii"] }); }, "pii"]
      ].forEach(function (x) {
        var t = btn("ws-tile " + x[4], null, x[5]);
        t.setAttribute("data-tile", x[6]);
        t.appendChild(svg(x[0], "ws-tile-i"));
        var tx = el("div");
        tx.appendChild(el("div", "v", fmt(x[2])));
        tx.appendChild(el("div", "l", x[1]));
        if (x[3]) tx.appendChild(el("div", "s", x[3]));
        t.appendChild(tx);
        tiles.appendChild(t);
      });
      homeWork(work, h, s);
      homeActivity(act, h.recent || []);
      homeHealth(health, k, d);
    }).catch(function (e) { if (seq !== st.navSeq) return; fail(tiles, e); work.innerHTML = act.innerHTML = health.innerHTML = ""; });
  }
  function homeWork(card, h, s) {
    card.innerHTML = "";
    cardHead(card, "Việc của tôi", "Mở Phê duyệt", function () { go("inbox"); });
    var list = el("div", "ws-list");
    card.appendChild(list);
    var jobs = [];
    if (s.isChecker || s.isAdmin) jobs.push(call("list", { scope: "inbox" }).then(function (x) { return x.slice(0, 5).map(function (it) { return [it, "inbox"]; }); }));
    jobs.push(call("list", { scope: "mine" }).then(function (x) {
      return x.filter(function (i) { return i.status === "PENDING" || i.status === "FAILED"; }).slice(0, 4).map(function (it) { return [it, "mine"]; });
    }));
    Promise.all(jobs).then(function (parts) {
      [].concat.apply([], parts).forEach(function (p) {
        var it = p[0], inbox = p[1] === "inbox";
        list.appendChild(rowItem(it.action === "ACCESS" ? P.key : inbox ? P.inbox : P.send, it.title,
          (inbox ? it.requester + " đề xuất · " : "Bạn gửi · ") + ago(it.requestedAt),
          inbox ? chip("Chờ bạn duyệt", "warn") : statusChip(it.status), function () { openRequest(p[1], it.id); }, inbox ? "warn" : ""));
      });
      if (h.myAssetsOpen) {
        list.appendChild(rowItem(P.user, h.myAssetsOpen + " tài sản bạn phụ trách chưa công bố", "Bổ sung mô tả, phân loại rồi công bố hồ sơ", chip("Hồ sơ", "info"),
          function () { explore("lake", { prof: ["mine"] }); }));
      }
      if (!list.childNodes.length) empty(list, "Không có việc tồn", "Đề xuất bạn gửi hoặc cần bạn duyệt sẽ hiện ở đây.");
    }).catch(function (e) { fail(list, e); });
  }
  function homeActivity(card, recent) {
    card.innerHTML = "";
    cardHead(card, "Hoạt động gần đây", "Lịch sử", function () { openRequest("history"); });
    var tl = el("div", "ws-tl");
    if (!recent.length) empty(tl, "Chưa có thay đổi nào", "Đề xuất được duyệt, bị từ chối hay lưu khẩn cấp sẽ hiện ở đây.");
    recent.slice(0, 7).forEach(function (it) {
      var e = btn("ws-tl-e", null, function () { openRequest("history", it.id); });
      e.appendChild(el("span", "dot " + ((STATUS[it.status] || [0, "mute"])[1])));
      var tx = el("div");
      tx.appendChild(el("div", "t", it.title));
      tx.appendChild(el("div", "m", it.requester + (it.reviewer ? " → " + it.reviewer : "") + " · " + ago(it.reviewedAt || it.requestedAt)));
      e.appendChild(tx);
      e.appendChild(statusChip(it.status));
      tl.appendChild(e);
    });
    card.appendChild(tl);
  }
  function homeHealth(card, k, d) {
    card.innerHTML = "";
    cardHead(card, "Sức khỏe quản trị dữ liệu", "Tài sản cần bổ sung", function () { explore("lake", { prof: ["noowner"] }); });
    var n = k.assets != null ? k.assets : d.assets.length;
    var pubAssets = k.published != null ? k.published : d.assets.filter(function (a) { return a.lifecycle === "PUBLISHED"; }).length;
    var pubTerms = d.terms.filter(function (x) { return x.status === "PUBLISH"; }).length;
    [
      ["Tài sản có người phụ trách", k.withOwner || 0, n, function () { explore("lake", { prof: ["noowner"] }); }],
      ["Tài sản có mô tả nghiệp vụ", k.withDescription || 0, n, function () { explore("lake", { prof: ["nodesc"] }); }],
      ["Tài sản đã phân loại dữ liệu cá nhân", k.classified || 0, n, function () { explore("lake", { prof: ["pii"] }); }],
      ["Tài sản đã công bố hồ sơ", pubAssets, n, function () { explore("lake"); }],
      ["Thuật ngữ nghiệp vụ đã công bố", pubTerms, d.terms.length, function () { go("glossary"); }]
    ].forEach(function (x) {
      var pct = x[2] ? Math.round(100 * (x[1] || 0) / x[2]) : 0;
      var r = btn("ws-meter", null, x[3], "Xem chi tiết danh mục");
      var top = el("div", "top");
      top.appendChild(el("span", null, x[0]));
      top.appendChild(el("small", null, fmt(x[1] || 0) + "/" + fmt(x[2])));
      top.appendChild(el("b", null, pct + "%"));
      r.appendChild(top);
      var bar = el("div", "ws-bar"), fill = el("i", pct >= 70 ? "hi" : pct >= 30 ? "mid" : "lo");
      fill.style.width = Math.max(pct, 2) + "%";
      bar.appendChild(fill);
      r.appendChild(bar);
      card.appendChild(r);
    });
  }
  function homeContinue(card) {
    card.innerHTML = "";
    var follow = lsGet(LS_FOLLOW), recent = lsGet(LS_RECENT);
    cardHead(card, follow.length ? "Đang theo dõi" : "Xem gần đây", "Khám phá", function () { go("explore"); });
    var items = follow.length ? follow : recent;
    var list = el("div", "ws-list");
    if (!items.length) empty(list, "Chưa có gì ở đây", "Bảng hoặc tài sản bạn mở, hay theo dõi (☆), sẽ hiện ở đây để quay lại nhanh.");
    items.slice(0, 6).forEach(function (it) {
      list.appendChild(rowItem(KIND_ICON[it.kind] || P.table, it.name, it.tech, null, function () { go("asset", { kind: it.kind, key: it.key }); }, "k-" + it.kind));
    });
    card.appendChild(list);
    if (follow.length && recent.length) {
      card.appendChild(el("div", "ws-sec", "Xem gần đây"));
      var l2 = el("div", "ws-list");
      recent.slice(0, 3).forEach(function (it) { l2.appendChild(rowItem(KIND_ICON[it.kind] || P.table, it.name, it.tech, null, function () { go("asset", { kind: it.kind, key: it.key }); }, "k-" + it.kind)); });
      card.appendChild(l2);
    }
  }

  // ------------------------------------------------------------------ Khám phá
  // 20261125: glossary terms have their own tab above; "Danh mục tham số" -> "Bảng tham số" (tables edited through approvals)
  var TYPES = [["all", "Tất cả"], ["lake", "Bảng & view trên kho"], ["table", "Bảng tham số"]];
  var SORTS = {
    table: [["rel", "Phù hợp nhất"], ["name", "Tên A → Z"], ["rows", "Nhiều dòng nhất"], ["pending", "Có đề xuất chờ"]],
    lake: [["rel", "Phù hợp nhất"], ["name", "Tên A → Z"], ["score", "Hồ sơ đầy đủ nhất"], ["weak", "Hồ sơ thiếu nhiều nhất"]],
    term: [["rel", "Phù hợp nhất"], ["name", "Tên A → Z"]]
  };
  var EX = {};
  // Unified single-row Catalog header bar (sub-tabs + help button on left, optional page actions on right)
  function catalogSubNav(view, active, right) {
    var row = el("div", "ws-cat-bar");
    var left = el("div", "ws-cat-bar-l");
    var nav = el("div", "ws-cat-subnav");
    nav.setAttribute("role", "tablist");
    var cntAssets = IDX.data ? (IDX.data.assets.length + IDX.data.tables.length) : null;
    var cntTerms = IDX.data ? IDX.data.terms.length : null;
    [["explore", "Tài sản dữ liệu", P.db, cntAssets],
    ["glossary", "Thuật ngữ", P.book, cntTerms],
    ["bulkcols", "Sửa cột hàng loạt", P.columns, null]].concat(canSteward() && EXT.harvest ? [["harvest", "Thu thập metadata", P.refresh, null]] : []).forEach(function (t) {
      var b = btn("ws-cat-subtab" + (active === t[0] ? " on" : ""), null, function () { if (active !== t[0]) go(t[0]); });
      b.setAttribute("data-cattab", t[0]);
      b.appendChild(svg(t[2], "ws-bi"));
      b.appendChild(el("span", null, t[1]));
      if (t[3] !== null) b.appendChild(el("em", null, fmt(t[3])));
      nav.appendChild(b);
    });
    left.appendChild(nav);
    if (window.dgWsHelp && window.dgWsHelp.headButton) left.appendChild(window.dgWsHelp.headButton());
    row.appendChild(left);
    if (right) row.appendChild(right);
    view.appendChild(row);
    return nav;
  }
  function pageExplore(view) {
    catalogSubNav(view, "explore");
    var exportAct = exportBtn("Xuất", function () {
      var list = EX.list || (IDX.data ? IDX.data.assets : []);
      if (!list.length) { toast("warn", "Không có dữ liệu", "Không có tài sản khớp bộ lọc hiện tại."); return null; }
      if (st.type === "table") {
        return {
          filename: "bang-tham-so", sheetName: "BangThamSo",
          columns: ["Tên hiển thị", "Tên bảng", "Nhóm nghiệp vụ", "Chủ sở hữu", "Số dòng", "Quy trình duyệt", "Mô tả"],
          rows: list.map(function (t) { return [t.name, t.tech, t.group || "", t.owner || "", t.rows == null ? "" : t.rows, t.adminOnly ? "Chỉ ADMIN duyệt" : t.gated ? "Sửa qua phê duyệt" : "Sửa trực tiếp", t.description || ""]; })
        };
      }
      return {
        filename: "danh-muc-tai-san", sheetName: "TaiSanDuLieu",
        columns: ["Tên tài sản", "Tên kỹ thuật", "Loại", "Hệ thống nguồn", "Miền dữ liệu", "Chủ sở hữu", "Trạng thái", "Điểm hồ sơ", "Mô tả"],
        rows: list.map(function (a) { return [a.name, a.tech, a.type || "TABLE", a.system || "", a.domain || "", a.owner || "", label("LIFECYCLE", a.lifecycle || "DRAFT"), a.score || 0, a.description || ""]; })
      };
    });
    exportAct.classList.add("sm");
    var bar = el("div", "ws-xbar");
    var types = el("div", "ws-seg");
    bar.appendChild(types);
    bar.appendChild(searchBox("page"));
    view.appendChild(bar);
    var sort = el("select", "ws-select sm ws-ex-sort");
    sort.setAttribute("aria-label", "Sắp xếp");
    sort.addEventListener("change", function () { st.sort = sort.value; renderExplore(); });
    var layout = el("div", "ws-explore");
    var facet = el("aside", "ws-facet");
    var res = el("div", "ws-res");
    layout.appendChild(facet);
    layout.appendChild(res);
    view.appendChild(layout);
    EX = { types: types, facet: facet, res: res, sort: sort, exportAct: exportAct };
    skel(res, 6, "hit");
    index().then(function () {
      renderExplore();
    }).catch(function (e) { fail(res, e); });
  }
  function renderExplore() {
    if (!EX.res || !IDX.data || !document.body.contains(EX.res)) return;
    var d = IDX.data, q = st.q.trim();
    if (st.type === "term") st.type = "lake";
    var hits = find(d.all, q).filter(function (it) {
      if (it.kind === "term") return false;
      if (it.kind === "table" && INTERNAL_PARAM_RE.test(it.table || it.tech || "")) return false;
      return true;
    });
    var kinds = { table: [], lake: [], term: [] };
    hits.forEach(function (it) { kinds[it.kind].push(it); });
    EX.types.innerHTML = "";
    [["lake", "Bảng & view trên kho"], ["table", "Bảng tham số nghiệp vụ"], ["all", "Tất cả"]].forEach(function (t) {
      var n = t[0] === "all" ? hits.length : kinds[t[0]].length;
      var b = btn("ws-seg-b" + (st.type === t[0] ? " on" : ""), null, function () { st.type = t[0]; st.exPage = 1; st.sort = "rel"; renderExplore(); });
      b.setAttribute("data-type", t[0]);
      b.appendChild(el("span", null, t[1]));
      b.appendChild(el("em", null, fmt(n)));
      EX.types.appendChild(b);
    });
    EX.sort.innerHTML = "";
    var sorts = SORTS[st.type] || [["rel", "Phù hợp nhất"]];
    sorts.forEach(function (o) { var op = el("option", null, o[1]); op.value = o[0]; EX.sort.appendChild(op); });
    if (!sorts.some(function (o) { return o[0] === st.sort; })) st.sort = "rel";
    EX.sort.value = st.sort;
    EX.sort.style.display = st.type === "all" ? "none" : "";
    renderFacets(kinds);
    var res = EX.res;
    res.innerHTML = "";
    var toks = tokens(q);
    if (st.type === "all") {
      PICK.on = false;
      pickBar([]);
      var shown = 0;
      [["lake", "Bảng & view trên kho", 8], ["table", "Bảng tham số nghiệp vụ", 6]].forEach(function (g) {
        var list = kinds[g[0]].sort(byRank);
        if (!list.length) return;
        var h = el("div", "ws-res-h");
        h.appendChild(el("h3", null, g[1]));
        h.appendChild(el("span", "n", fmt(list.length)));
        if (list.length > g[2]) h.appendChild(btn("ws-link", "Xem tất cả →", function () { st.type = g[0]; st.exPage = 1; renderExplore(); }));
        res.appendChild(h);
        list.slice(0, g[2]).forEach(function (it) { res.appendChild(hitRow(it, toks)); shown++; });
      });
      if (!shown) empty(res, "Không tìm thấy “" + q + "”", "Thử từ khóa ngắn hơn, mã bảng (ví dụ DM_, RPT_), hoặc gõ không dấu.");
      return;
    }
    var kind = st.type;
    if (kind === "term") PICK.on = false;
    var list2 = kinds[kind].filter(function (it) { return passes(it, kind); });
    EX.list = list2;
    var sorters = {
      rel: byRank, name: byName,
      rows: function (a, b) { return (b.rows || 0) - (a.rows || 0); },
      pending: function (a, b) { return (b.pending || 0) - (a.pending || 0) || byRank(a, b); },
      score: function (a, b) { return (b.score || 0) - (a.score || 0) || byRank(a, b); },
      weak: function (a, b) { return (a.score || 0) - (b.score || 0) || byRank(a, b); }
    };
    list2.sort(sorters[st.sort] || byRank);
    var head = el("div", "ws-res-top");
    head.appendChild(el("span", "ws-count", fmt(list2.length) + " kết quả" + (q ? " cho “" + q + "”" : "")));
    var active = activeChips(kind);
    if (active) head.appendChild(active);
    var rTools = el("div", "ws-res-tools");
    rTools.appendChild(EX.sort);
    if (kind !== "term" && canSteward()) {
      var pk = ibtn("ws-btn sm ws-pick-t" + (PICK.on ? " on" : ""), P.tag, PICK.on ? "Đang chọn tài sản" : "Gắn tier / thẻ", function () {
        PICK.on = !PICK.on;
        if (!PICK.on) PICK.set = {};
        renderExplore();
      });
      pk.id = "dgWsPickToggle";
      rTools.appendChild(pk);
    }
    if (EX.exportAct) rTools.appendChild(EX.exportAct);
    head.appendChild(rTools);
    res.appendChild(head);
    pickBar(list2);
    if (!list2.length) {
      empty(res, "Không có mục nào khớp", anyFacet(kind) ? "Bộ lọc đang chọn loại hết kết quả." : "Thử từ khóa khác hoặc gõ không dấu.",
        anyFacet(kind) ? btn("ws-btn", "Xóa bộ lọc", function () { st.f[kind] = {}; st.exPage = 1; renderExplore(); }) : null);
      return;
    }
    var exPages = Math.max(1, Math.ceil(list2.length / st.exSize));
    if (st.exPage > exPages) st.exPage = exPages;
    var exStart = (st.exPage - 1) * st.exSize;
    list2.slice(exStart, exStart + st.exSize).forEach(function (it) { res.appendChild(hitRow(it, toks)); });
    renderPager(res, {
      total: list2.length, page: st.exPage, size: st.exSize, sizes: [20, 50, 100],
      label: kind === "lake" ? "tài sản" : "bảng tham số",
      onChange: function (p, sz) {
        st.exPage = p; st.exSize = sz; renderExplore();
        var m = document.getElementById("dgWsMain"); if (m) m.scrollTo({ top: 0, behavior: "smooth" });
      }
    });
  }
  function renderFacets(kinds) {
    var box = EX.facet;
    box.innerHTML = "";
    if (st.type === "all") {
      var sec0 = el("div", "ws-fsec");
      sec0.appendChild(el("h4", null, "Loại tài sản"));
      TYPES.slice(1).forEach(function (t) {
        var r = btn("ws-fopt", null, function () { st.type = t[0]; st.limit = 40; renderExplore(); });
        r.setAttribute("data-type", t[0]);
        r.appendChild(svg(KIND_ICON[t[0]], "ws-fopt-i k-" + t[0]));
        r.appendChild(el("span", null, t[1]));
        r.appendChild(el("em", null, fmt(kinds[t[0]].length)));
        sec0.appendChild(r);
      });
      box.appendChild(sec0);
      box.appendChild(el("p", "ws-hint", "Chọn một loại để lọc theo nhóm, hệ thống nguồn, quyền, trạng thái hồ sơ…"));
      return;
    }
    var kind = st.type, items = kinds[kind];
    var sel = st.f[kind] = st.f[kind] || {};
    st.fCollapsed = st.fCollapsed || {};
    var isOtherBucket = function (lbl) { return /^(khác|chưa\s+(gán|phân|có))/i.test(String(lbl || "").trim()); };
    FACETS[kind].forEach(function (F) {
      var counts = {};
      items.forEach(function (it) { if (!passes(it, kind, F.id)) return; facetVals(F, it).forEach(function (v) { counts[v] = (counts[v] || 0) + 1; }); });
      var opts = F.value || F.values ? Object.keys(counts).sort(function (a, b) {
        var ao = isOtherBucket(a) ? 1 : 0, bo = isOtherBucket(b) ? 1 : 0;
        if (ao !== bo) return ao - bo;
        return counts[b] - counts[a] || a.localeCompare(b, "vi");
      }).map(function (k) { return [k, k]; })
        : F.options.map(function (o) { return [o[0], o[1]]; });
      (sel[F.id] || []).forEach(function (v) { if (!opts.some(function (o) { return o[0] === v; })) opts.unshift([v, v]); });
      if (!opts.length) return;
      var fKey = kind + ":" + F.id;
      var hasSel = !!(sel[F.id] && sel[F.id].length);
      var singleUnassigned = opts.length === 1 && isOtherBucket(opts[0][1]) && !hasSel;
      var collapsed = st.fCollapsed[fKey] !== undefined ? st.fCollapsed[fKey] : singleUnassigned;
      var sec = el("div", "ws-fsec" + (collapsed ? " collapsed" : ""));
      sec.setAttribute("data-facet", F.id);
      var h = el("h4");
      var tog = btn("ws-ftog", null, function () { st.fCollapsed[fKey] = !collapsed; renderFacets(kinds); });
      tog.appendChild(svg(collapsed ? P.chevR : P.chevD, "ws-ftog-i"));
      tog.appendChild(el("span", null, F.title));
      if (collapsed && singleUnassigned) tog.appendChild(el("em", "ws-ftog-hint", "chưa gán"));
      h.appendChild(tog);
      if (hasSel) h.appendChild(btn("ws-link", "Bỏ chọn", function () { sel[F.id] = []; st.exPage = 1; renderExplore(); }));
      sec.appendChild(h);
      var list = el("div", "ws-fopts");
      opts.forEach(function (o, i) {
        var on = (sel[F.id] || []).indexOf(o[0]) >= 0;
        var c = counts[o[0]] || 0;
        var r = el("label", "ws-check" + (on ? " on" : "") + (!c && !on ? " zero" : ""));
        if (i >= 8 && !on) r.classList.add("more");
        var cb = el("input");
        cb.type = "checkbox";
        cb.checked = on;
        cb.addEventListener("change", function () {
          var cur = (sel[F.id] || []).filter(function (x) { return x !== o[0]; });
          if (cb.checked) cur.push(o[0]);
          sel[F.id] = cur;
          st.exPage = 1;
          renderExplore();
        });
        r.appendChild(cb);
        r.appendChild(el("span", null, o[1]));
        r.appendChild(el("em", null, fmt(c)));
        list.appendChild(r);
      });
      sec.appendChild(list);
      var hidden = list.querySelectorAll(".more").length;
      if (hidden) {
        var more = btn("ws-link ws-fmore", "Xem thêm " + hidden, function () {
          list.querySelectorAll(".more").forEach(function (x) { x.classList.remove("more"); });
          more.remove();
        });
        sec.appendChild(more);
      }
      box.appendChild(sec);
    });
  }
  function activeChips(kind) {
    var sel = st.f[kind] || {};
    var w = el("div", "ws-active");
    var n = 0;
    FACETS[kind].forEach(function (F) {
      (sel[F.id] || []).forEach(function (v) {
        var name = F.value || F.values ? v : ((F.options.filter(function (o) { return o[0] === v; })[0] || [0, v])[1]);
        var c = btn("ws-achip", null, function () { sel[F.id] = sel[F.id].filter(function (x) { return x !== v; }); renderExplore(); }, "Bỏ lọc");
        c.appendChild(el("span", null, name));
        c.appendChild(svg(P.x, "x"));
        w.appendChild(c);
        n++;
      });
    });
    if (!n) return null;
    w.appendChild(btn("ws-link", "Xóa tất cả", function () { st.f[kind] = {}; renderExplore(); }));
    return w;
  }
  function hitRow(it, toks) {
    var r = btn("ws-hit k-" + it.kind + (PICK.on && PICK.set[it.key] ? " picked" : ""), null, function () {
      if (PICK.on && it.kind !== "term") {
        if (PICK.set[it.key]) delete PICK.set[it.key]; else PICK.set[it.key] = it;
        r.classList.toggle("picked", !!PICK.set[it.key]);
        pickBar(EX.list || []);
        return;
      }
      openItem(it);
    });
    if (PICK.on && it.kind !== "term") r.appendChild(svg(P.check, "ws-hit-pick"));
    r.setAttribute("data-kind", it.kind);
    r.setAttribute("data-key", it.key);
    r.appendChild(svg(it.kind === "lake" && it.type === "VIEW" ? P.view : KIND_ICON[it.kind], "ws-hit-i k-" + it.kind));
    var body = el("div", "ws-hit-b");
    var top = el("div", "ws-hit-top");
    var nm = el("span", "n");
    nm.appendChild(hl(it.name, toks));
    top.appendChild(nm);
    if (it.name !== it.tech) top.appendChild(el("span", "tech", it.tech));
    body.appendChild(top);
    var desc = it.kind === "term" ? it.desc : it.description;
    body.appendChild(el("div", "d" + (desc ? "" : " none"), desc || (it.kind === "term" ? "Chưa có định nghĩa." : "Chưa có mô tả.")));
    var chips = el("div", "ws-chips");
    if (it.kind === "table") {
      chips.appendChild(chip(it.group, "dom"));
      if (!it.access) chips.appendChild(chip("Cần xin quyền", "lock"));
      if (it.adminOnly) chips.appendChild(chip("Chỉ ADMIN duyệt", "bad"));
      else if (it.gated) chips.appendChild(chip("Sửa qua phê duyệt", "ok"));
      else chips.appendChild(chip("Sửa trực tiếp", "mute"));
      if (it.rows === 0) chips.appendChild(chip("Trống", "mute"));
      else if (it.rows !== null && it.rows !== undefined) chips.appendChild(chip(fmt(it.rows) + " dòng"));
      if (it.pending) chips.appendChild(chip(it.pending + " đề xuất chờ", "warn"));
      if (it.owner) chips.appendChild(chip("Chủ sở hữu: " + it.owner, "mute"));
      if (it.tier) chips.appendChild(chip(tierName(it.tier), "info"));
      tagList(it.tags).slice(0, 4).forEach(function (t) { chips.appendChild(chip("#" + t, "tag")); });
    } else if (it.kind === "lake") {
      chips.appendChild(chip(label("LIFECYCLE", it.lifecycle || "DRAFT"), it.lifecycle === "PUBLISHED" ? "ok" : "mute"));
      if (it.system) chips.appendChild(chip(it.system, "dom"));
      if (it.domain) chips.appendChild(chip(it.domain));
      if (it.piiSuggested && !it.personal) chips.appendChild(chip("DLCN " + (it.piiSuggested === "SENSITIVE" ? "nhạy cảm" : "cơ bản") + " (gợi ý)", "pii"));
      if (it.pending) chips.appendChild(chip(it.pending + " đề xuất chờ", "warn"));
      chips.appendChild(chip(it.owner ? "Chủ sở hữu: " + it.owner : "Chưa có chủ sở hữu", "mute"));
      if (it.tier) chips.appendChild(chip(tierName(it.tier), "info"));
      tagList(it.tags).slice(0, 4).forEach(function (t) { chips.appendChild(chip("#" + t, "tag")); });
    } else {
      chips.appendChild(gloChip(it.status));
      if (it.kpi) chips.appendChild(chip("KPI " + it.kpi, "info", "KPI " + it.kpi));
      if (it.steward) chips.appendChild(chip("Quản lý: " + it.steward, "mute"));
    }
    body.appendChild(chips);
    r.appendChild(body);
    if (it.kind === "lake") {
      var sc = el("div", "ws-score " + (it.score >= 80 ? "hi" : it.score >= 40 ? "mid" : "lo"));
      sc.appendChild(el("b", "v", String(it.score || 0) + "%"));
      sc.appendChild(el("span", "l", "Hồ sơ"));
      sc.title = "Độ đầy đủ hồ sơ metadata: " + (it.score || 0) + "/100";
      r.appendChild(sc);
    } else if (it.kind === "table" && !it.access) {
      r.appendChild(svg(P.lock, "ws-hit-lock"));
    }
    return r;
  }

  // ------------------------------------------------------------------ Trang tài sản (managed table or lake asset)
  var TABS_T = [["ov", "Tổng quan"], ["data", "Dữ liệu"], ["cols", "Cột"], ["rel", "Quan hệ"], ["hist", "Lịch sử"]];
  var TABS_L = [["ov", "Tổng quan"], ["cols", "Cột"], ["dq", "Chất lượng"], ["rel", "Quan hệ"], ["use", "Sử dụng"], ["hist", "Lịch sử"]];
  function pageAsset(view) {
    var ref = st.ref || {};
    skel(view, 1, "head");
    var body = el("div");
    view.appendChild(body);
    skel(body, 5, "row");
    index().then(function (d) {
      var it = d.byKey[ref.kind + ":" + ref.key];
      if (ref.kind === "lake") return lakePage(view, it || { kind: "lake", key: ref.key, fqn: ref.key, name: ref.key, tech: ref.key });
      if (it && !it.access) return lockedPage(view, it);
      return tablePage(view, it || { kind: "table", key: ref.key, table: ref.key, name: ref.key, tech: ref.key, access: true });
    }).catch(function (e) { fail(view, e); });
  }
  function crumb(view, it, groupText) {
    var items = [
      ["Quản trị dữ liệu", function () { go("explore"); }],
      ["Danh mục dữ liệu", function () { go("explore"); }],
      [it.kind === "table" ? "Bảng tham số" : "Tài sản dữ liệu", function () { explore(it.kind === "table" ? "table" : "lake"); }]
    ];
    if (groupText) {
      items.push([groupText, function () {
        if (it.kind === "table") explore("table", { group: [groupText] }); else explore("lake", { system: [groupText] });
      }]);
    }
    items.push([it.name, null]);
    setBreadcrumb(items, view);
  }
  function assetHead(view, it, icon, chips, actions) {
    var head = el("div", "ws-ahead");
    head.appendChild(svg(icon, "ws-ahead-i k-" + it.kind));
    var mid = el("div", "ws-ahead-m");
    mid.appendChild(el("h1", "ws-h1", it.name));
    var tech = btn("ws-tech", null, function () { copy(it.tech, "Tên kỹ thuật " + it.tech); }, "Bấm để chép tên kỹ thuật");
    tech.appendChild(el("span", null, it.tech));
    tech.appendChild(svg(P.copy, "c"));
    mid.appendChild(tech);
    var cw = el("div", "ws-chips");
    chips.forEach(function (c) { if (c) cw.appendChild(c); });
    mid.appendChild(cw);
    head.appendChild(mid);
    var acts = el("div", "ws-acts");
    actions.forEach(function (a) { if (a) acts.appendChild(a); });
    head.appendChild(acts);
    view.appendChild(head);
    return head;
  }
  function followBtn(it) {
    var b = btn("ws-btn", null, null, "Theo dõi: hiện trên Trang chủ để quay lại nhanh");
    var paint = function () {
      b.innerHTML = "";
      b.appendChild(svg(P.star, "ws-bi"));
      b.appendChild(el("span", "lbl", isFollowed(it) ? "Đang theo dõi" : "Theo dõi"));
      b.classList.toggle("on", isFollowed(it));
    };
    paint();
    b.id = "dgWsFollow";
    b.addEventListener("click", function () { toggleFollow(it); paint(); });
    return b;
  }
  function moreMenu(items) {
    var wrap = el("div", "ws-more-w");
    var b = ibtn("ws-btn ws-btn-icon", P.dots, null, null, "Thêm thao tác");
    b.id = "dgWsMore";
    var menu = el("div", "ws-menu");
    items.forEach(function (x) {
      if (!x) return;
      menu.appendChild(ibtn("ws-menu-i", x[0], x[1], function () { menu.classList.remove("open"); x[2](); }));
    });
    b.addEventListener("click", function (e) {
      e.stopPropagation();
      var open = !menu.classList.contains("open");
      document.querySelectorAll("#dgWs .ws-menu.open").forEach(function (m) { m.classList.remove("open"); });
      if (!open) return;
      // fixed to the viewport: a table's scroll box must not clip the menu
      var rc = b.getBoundingClientRect();
      menu.style.position = "fixed";
      menu.style.right = Math.max(8, Math.round(window.innerWidth - rc.right)) + "px";
      menu.style.top = Math.round(rc.bottom + 6) + "px";
      menu.classList.add("open");
      var mr = menu.getBoundingClientRect();
      if (mr.bottom > window.innerHeight - 8) menu.style.top = Math.max(8, Math.round(rc.top - mr.height - 6)) + "px";
    });
    wrap.appendChild(b);
    wrap.appendChild(menu);
    return wrap;
  }
  function tabsBar(view, tabs, counts, onPick) {
    var bar = el("div", "ws-tabs");
    tabs.forEach(function (x) {
      var b = btn("ws-tab" + (st.tab === x[0] ? " on" : ""), null, function () {
        if (st.tab === x[0]) return;
        var proceed = function () { st.tab = x[0]; onPick(); };
        confirmLeaveDraft(proceed);                          // unsent grid rows or column-dictionary edits
      });
      b.setAttribute("data-tab", x[0]);
      b.appendChild(el("span", null, x[1]));
      if (counts[x[0]] !== undefined && counts[x[0]] !== null) b.appendChild(el("em", null, fmt(counts[x[0]])));
      bar.appendChild(b);
    });
    view.appendChild(bar);
    return bar;
  }
  function paintTabs(bar) { bar.querySelectorAll(".ws-tab").forEach(function (y) { y.classList.toggle("on", y.getAttribute("data-tab") === st.tab); }); }
  function kvRow(box, k, v, cls) { var r = el("div", "ws-kv"); r.appendChild(el("span", "k", k)); r.appendChild(el("span", "v " + (v ? cls || "" : "none"), v || "chưa có")); box.appendChild(r); return r; }

  // ---- no access: what the table is, who decides, request access
  function lockedPage(view, it) {
    view.innerHTML = "";
    crumb(view, it, it.group);
    assetHead(view, it, P.table, [chip("Bạn chưa có quyền", "lock"), chip(it.group, "dom"), it.gated ? chip("Sửa qua phê duyệt", "ok") : null,
    it.rows !== null && it.rows !== undefined ? chip(fmt(it.rows) + " dòng") : null], [followBtn(it)]);
    var grid = el("div", "ws-abody");
    var main = el("div", "ws-amain"), side = el("aside", "ws-aside");
    grid.appendChild(main);
    grid.appendChild(side);
    view.appendChild(grid);
    var card = el("section", "ws-card ws-lock");
    card.appendChild(svg(P.lock, "ws-lock-i"));
    card.appendChild(el("h2", null, "Bảng này chưa nằm trong quyền của vai trò " + ((IDX.data && IDX.data.role) || "của bạn") + "."));
    card.appendChild(el("p", null, "Bạn vẫn xem được mô tả và người phụ trách. Muốn xem dữ liệu hoặc đề xuất thay đổi, hãy gửi yêu cầu quyền: ADMIN xem xét và cấp quyền cho vai trò của bạn nếu phù hợp."));
    var lv = el("div", "ws-levels");
    [["view", "Xem dữ liệu", "Tìm, lọc, tải về"], ["edit", "Xem và đề xuất sửa", "Thêm, sửa, xóa qua phê duyệt"]].forEach(function (x, i) {
      var l = el("label", "ws-level");
      var r = el("input");
      r.type = "radio";
      r.name = "dgWsAccessLevel";
      r.value = x[0];
      r.checked = i === 0;
      l.appendChild(r);
      var tx = el("span");
      tx.appendChild(el("b", null, x[1]));
      tx.appendChild(el("small", null, x[2]));
      l.appendChild(tx);
      lv.appendChild(l);
    });
    card.appendChild(lv);
    card.appendChild(el("p", "ws-muted small", "Quyền được cấp cho cả vai trò " + ((IDX.data && IDX.data.role) || "") + ": mọi người cùng vai trò sẽ thấy bảng này. ADMIN thấy rõ phạm vi khi duyệt."));
    var ta = el("textarea", "ws-input");
    ta.rows = 3;
    ta.id = "dgWsAccessReason";
    ta.placeholder = "Vì sao bạn cần bảng này? Ví dụ: đối soát số liệu chiến dịch tháng 11 cho báo cáo gửi lãnh đạo";
    card.appendChild(ta);
    var sendB = ibtn("ws-btn pri", P.key, "Gửi yêu cầu quyền", function () {
      var why = ta.value.trim();
      if (why.length < 5) { toast("warn", "Thiếu lý do", "Hãy ghi lý do cần quyền (ít nhất 5 ký tự)."); ta.focus(); return; }
      sendB.disabled = true;
      var lvl = (card.querySelector('input[name="dgWsAccessLevel"]:checked') || {}).value || "view";
      call("requestAccess", { table: it.table, text: why, level: lvl }).then(function (r) {
        card.innerHTML = "";
        card.appendChild(svg(P.check, "ws-lock-i ok"));
        card.appendChild(el("h2", null, "Đã gửi yêu cầu #" + r.id));
        card.appendChild(el("p", null, "ADMIN đã nhận thông báo. Khi được duyệt, quyền được cấp ngay và trang này tự mở bảng cho bạn."));
        card.appendChild(btn("ws-btn", "Xem yêu cầu", function () { openRequest("mine", r.id); }));
        toast("ok", "Đã gửi yêu cầu quyền", r.message);
      }).catch(function (e) { sendB.disabled = false; toast("error", "Không gửi được", e.message); });
    });
    sendB.id = "dgWsAccessSend";
    var row = el("div", "ws-acts left");
    row.appendChild(sendB);
    card.appendChild(row);
    main.appendChild(card);
    st.lockedTable = it.table;
    // a request already sent for this table: show where it stands instead of the form
    call("list", { scope: "mine" }).then(function (items) {
      var mine = items.filter(function (x) { return x.action === "ACCESS" && x.table === it.table; })[0];
      if (!mine || !document.body.contains(card)) return;
      if (mine.status !== "PENDING" && mine.status !== "REJECTED") return;
      var box = el("div", "ws-note");
      box.appendChild(el("b", null, mine.status === "PENDING" ? "Yêu cầu #" + mine.id + " đang chờ ADMIN duyệt (gửi " + ago(mine.requestedAt) + "). "
        : "Yêu cầu #" + mine.id + " đã bị từ chối" + (mine.reviewer ? " bởi " + mine.reviewer : "") + ". Bạn có thể gửi lại kèm lý do rõ hơn. "));
      box.appendChild(btn("ws-link", "Xem yêu cầu", function () { openRequest("mine", mine.id); }));
      card.insertBefore(box, card.querySelector(".ws-levels"));
      if (mine.status === "PENDING") { card.querySelectorAll(".ws-levels, textarea, .ws-acts, .ws-muted.small").forEach(function (x) { x.remove(); }); }
    }).catch(function () { });
    var info = el("section", "ws-card");
    cardHead(info, "Về bảng này");
    info.appendChild(el("p", "ws-p" + (it.description ? "" : " none"), it.description || "Chưa có mô tả nghiệp vụ."));
    main.appendChild(info);
    govSide(side, it, null);
  }

  // ---- managed table
  function tablePage(view, it) {
    st.lockedTable = null;
    assetOnce(it.table).catch(function () { });              // 20261126: profile + suggestions start with the table call,
    call("suggest", { fqn: it.table }).catch(function () { }); // not after it (the page waited for the three in a row)
    call("table", { table: it.table }).then(function (t) {
      view.innerHTML = "";
      it.name = t.label || it.name;
      remember(it);
      var direct = t.canEdit && (!t.view || t.view === t.table);
      var dataBtn = direct ? ibtn("ws-btn pri", P.edit, "Sửa dữ liệu", function () {
        if (st.tab === "data" && st.draft && st.draft.setEdit) { st.draft.setEdit(true); return; }
        st.tab = "data";
        st.editOnOpen = true;
        showTab();
      }, "Sửa, thêm, xóa dòng ngay trong bảng; gửi một lần để duyệt") : null;
      if (dataBtn) dataBtn.id = "dgWsEdit";
      var more = moreMenu([
        [P.terminal, "Truy vấn trong SQL Workspace", function () { sqlws(t.table); }],
        [P.copy, "Chép tên bảng", function () { copy(t.table, "Tên bảng " + t.table); }]
      ]);
      crumb(view, it, t.group);
      assetHead(view, it, P.table, [
        t.gated ? chip(t.checkers === "ADMIN" ? "Chỉ ADMIN duyệt" : "Sửa qua phê duyệt", t.checkers === "ADMIN" ? "bad" : "ok", "Người duyệt: " + t.checkers) : chip("Sửa trực tiếp (miễn duyệt)", "warn"),
        t.group ? chip(t.group, "dom") : null,
        t.rows !== null && t.rows !== undefined ? chip(fmt(t.rows) + " dòng") : null,
        t.usedBy.length ? chip(t.usedBy.length + " đối tượng phụ thuộc", "info") : null,
        t.pending ? chip(t.pending + " đề xuất chờ duyệt", "warn") : null,
        it.tier ? chip(tierName(it.tier), "info") : null
      ].concat(tagList(it.tags).map(function (x) { return chip("#" + x, "tag"); })), [dataBtn, followBtn(it), more]);
      var counts = { cols: t.columns.length, hist: t.history.length || null, rel: (t.relations.length + t.usedBy.length + t.uses.length) || null };
      var grid = el("div", "ws-abody");
      var main = el("div", "ws-amain"), side = el("aside", "ws-aside");
      var bar;
      var showTab = function () {
        paintTabs(bar);
        grid.classList.toggle("wide", st.tab === "data");
        tableTab(main, t);
      };
      bar = tabsBar(view, TABS_T, counts, showTab);
      grid.appendChild(main);
      grid.appendChild(side);
      view.appendChild(grid);
      govSide(side, it, t);
      showTab();
    }).catch(function (e) { view.innerHTML = ""; crumb(view, it, it.group); fail(view, e); });
  }
  function tableTab(main, t) {
    main.innerHTML = "";
    if (st.tab === "data") { dataTab(main, t); return; }
    var card = el("section", "ws-card");
    main.appendChild(card);
    if (st.tab === "ov") {
      cardHead(card, "Mô tả");
      card.appendChild(el("p", "ws-p" + (t.description ? "" : " none"), t.description || "Bảng chưa có mô tả nghiệp vụ. Dùng \"Đề xuất cập nhật hồ sơ\" ở cột bên phải để bổ sung."));
      var sugT = el("div", "ws-sugbox");
      card.appendChild(sugT);
      assetOnce(t.table).then(function (a) {
        return call("suggest", { fqn: t.table }).then(function (s) { suggestions(sugT, s, a, function () { go("asset", { kind: "table", key: t.table }); }); });
      }).catch(function () { sugT.remove(); });
      var facts = el("div", "ws-facts");
      [["Dòng", fmt(t.rows)], ["Cột hiển thị", fmt(t.columns.length)], ["Cột nhạy cảm", fmt(t.columns.filter(function (c) { return c.sensitive; }).length)],
      ["Đối tượng phụ thuộc", fmt(t.usedBy.length)], ["Bảng liên quan", fmt(t.relations.length)], ["Cấu trúc đổi gần nhất", day(t.ddl) || "–"]].forEach(function (f) {
        var x = el("div", "ws-fact");
        x.appendChild(el("b", null, f[1]));
        x.appendChild(el("span", null, f[0]));
        facts.appendChild(x);
      });
      card.appendChild(facts);
      if (t.usedBy.length) {
        card.appendChild(el("div", "ws-sec", "Phân tích ảnh hưởng"));
        card.appendChild(el("p", "ws-note", "Thay đổi dữ liệu bảng này có thể tác động tới " + t.usedBy.length + " view / thủ tục phụ thuộc. Người duyệt thấy con số này khi xét đề xuất. Chi tiết ở tab Quan hệ."));
      }
      card.appendChild(el("div", "ws-sec", "Cách thay đổi dữ liệu"));
      var how = el("div", "ws-steps");
      [["Sửa", "Bấm \"Sửa dữ liệu\": sửa ô, thêm hoặc xóa dòng ngay trong bảng."], ["Gửi", "Xem lại trước/sau, ghi lý do, gửi một lần."],
      ["Duyệt", t.gated ? t.checkers + " xem và quyết định." : "Bảng được miễn duyệt: lưu ngay."], ["Lưu vết", "Thay đổi được áp dụng và ghi vào tab Lịch sử."]]
        .forEach(function (s, i) {
          var r = el("div", "ws-step");
          r.appendChild(el("b", null, String(i + 1)));
          var tx = el("div");
          tx.appendChild(el("div", "t", s[0]));
          tx.appendChild(el("div", "m", s[1]));
          r.appendChild(tx);
          how.appendChild(r);
        });
      card.appendChild(how);
    } else if (st.tab === "cols") {
      colTable(card, t.columns.map(function (c) {
        return {
          code: c.code, label: c.label, type: c.type,
          flags: [c.key ? chip("Khóa", "info") : null, c.required ? chip("Bắt buộc") : null, c.lov ? chip("Danh mục: " + c.lov) : null, c.readonly ? chip("Chỉ đọc", "mute") : null],
          tags: [c.sensitive === "secret" ? chip("Bí mật · luôn ẩn", "bad") : c.sensitive === "pii" ? chip("Dữ liệu cá nhân · che", "pii") : null]
        };
      }));
    } else if (st.tab === "rel") {
      relations(card, t.table, t.uses, t.usedBy, t.relations);
    } else {
      history(card, t.history);
    }
  }
  function colTable(card, cols, action) {
    var filter = el("input", "ws-input sm");
    filter.type = "search";
    filter.placeholder = "Lọc cột…";
    var wrap = el("div", "ws-t-wrap");
    var draw = function () {
      wrap.innerHTML = "";
      var tb = el("table", "ws-t");
      var hr = el("tr");
      ["Cột", "Mô tả", "Kiểu", "Thuật ngữ · DLCN", "Phân loại"].forEach(function (h) { hr.appendChild(el("th", null, h)); });
      tb.appendChild(hr);
      var fq = fold(filter.value.trim());
      cols.forEach(function (c) {
        if (fq && fold(c.code + " " + c.label).indexOf(fq) < 0) return;
        var tr = el("tr");
        tr.appendChild(el("td", "mono", c.code));
        tr.appendChild(el("td", null, c.label));
        tr.appendChild(el("td", "mono", c.type));
        var k = el("td");
        c.flags.forEach(function (x) { if (x) k.appendChild(x.cloneNode(true)); });
        tr.appendChild(k);
        var lb = el("td");
        c.tags.forEach(function (x) { if (x) lb.appendChild(x.cloneNode(true)); });
        tr.appendChild(lb);
        tb.appendChild(tr);
      });
      wrap.appendChild(tb);
    };
    filter.addEventListener("input", debounce(draw, 100));
    var h = cardHead(card, cols.length + " cột");
    h.appendChild(filter);
    if (action) { action.id = "dgWsColEdit"; h.appendChild(action); }
    card.appendChild(wrap);
    draw();
  }
  function history(card, hist) {
    cardHead(card, "Lịch sử thay đổi");
    if (!hist.length) { empty(card, "Chưa có thay đổi qua DataGov", "Mỗi đề xuất, quyết định duyệt và lần lưu khẩn cấp sẽ được ghi ở đây."); return; }
    var tl = el("div", "ws-tl");
    hist.forEach(function (h) {
      var e = btn("ws-tl-e", null, function () { openRequest("history", h.id); });
      e.appendChild(el("span", "dot " + ((STATUS[h.status] || [0, "mute"])[1])));
      var tx = el("div");
      tx.appendChild(el("div", "t", day(h.reviewedAt || h.requestedAt) + " · " + h.title));
      tx.appendChild(el("div", "m", "Đề xuất bởi " + h.requester + (h.reviewer ? " · " + (h.status === "REJECTED" ? "từ chối" : "duyệt") + " bởi " + h.reviewer : "")
        + (h.reason && h.reason !== "(chưa có lý do)" ? " · " + h.reason : "")));
      e.appendChild(tx);
      e.appendChild(statusChip(h.status));
      tl.appendChild(e);
    });
    card.appendChild(tl);
  }
  // dependencies (built from -> me -> used by) and join keys: the useful part of an ERD, per table
  function knownItem(name) { var d = IDX.data; return d ? d.byKey["table:" + name] || d.byKey["lake:" + name] : null; }
  function relations(card, name, uses, usedBy, rels) {
    cardHead(card, "Nguồn → tài sản → nơi sử dụng");
    card.appendChild(lineage(name, uses, usedBy));
    card.appendChild(el("div", "ws-sec", "Bảng liên quan (khóa nối)"));
    if (!rels.length) {
      card.appendChild(el("p", "ws-muted", "Chưa ghi nhận khóa nối nào với bảng khác (khóa ngoại hoặc khóa nối của các view KPI)."));
    } else {
      var tb = el("table", "ws-t");
      var hr = el("tr");
      ["Bảng liên quan", "Nối qua", "Nguồn", "Số lần dùng"].forEach(function (h) { hr.appendChild(el("th", null, h)); });
      tb.appendChild(hr);
      rels.forEach(function (r) {
        var tr = el("tr");
        var td = el("td");
        var k = knownItem(r.other);
        if (k) td.appendChild(btn("ws-link mono", r.other, function () { openItem(k); })); else td.appendChild(el("span", "mono", r.other));
        tr.appendChild(td);
        tr.appendChild(el("td", "mono", r.myField + " = " + r.otherField));
        tr.appendChild(el("td", null, r.kind === "fk" ? "Khóa ngoại" : "Khóa nối view KPI"));
        tr.appendChild(el("td", null, r.uses ? fmt(r.uses) : "–"));
        tb.appendChild(tr);
      });
      var w = el("div", "ws-t-wrap");
      w.appendChild(tb);
      card.appendChild(w);
    }
    var lists = el("div", "ws-two");
    [["Được xây từ", uses], ["Được dùng bởi", usedBy]].forEach(function (x) {
      var c = el("div");
      c.appendChild(el("div", "ws-sec", x[0] + " · " + x[1].length));
      var l = el("div", "ws-chips");
      if (!x[1].length) l.appendChild(el("span", "ws-muted", "Không có."));
      x[1].slice(0, 60).forEach(function (dep) {
        var k = knownItem(dep.name);
        var c2 = k ? btn("ws-chip link", dep.name, function () { openItem(k); }) : chip(dep.name, "mute");
        c2.title = dep.type || "";
        l.appendChild(c2);
      });
      if (x[1].length > 60) l.appendChild(el("span", "ws-muted", "+" + (x[1].length - 60)));
      c.appendChild(l);
      lists.appendChild(c);
    });
    card.appendChild(lists);
  }
  function lineage(name, uses, usedBy) {
    var NS = "http://www.w3.org/2000/svg";
    var left = uses.slice(0, 6), right = usedBy.slice(0, 6);
    var rows = Math.max(left.length, right.length, 1);
    var H = Math.max(110, rows * 50 + 20), W = 960;
    var s = document.createElementNS(NS, "svg");
    s.setAttribute("viewBox", "0 0 " + W + " " + H);
    s.setAttribute("class", "ws-lin");
    var node = function (x, y, w, lbl, cls, onClick) {
      var g = document.createElementNS(NS, "g");
      if (onClick) { g.setAttribute("class", "click"); g.addEventListener("click", onClick); }
      var r = document.createElementNS(NS, "rect");
      r.setAttribute("x", x); r.setAttribute("y", y); r.setAttribute("width", w); r.setAttribute("height", 34); r.setAttribute("rx", 9);
      if (cls) r.setAttribute("class", cls);
      g.appendChild(r);
      var ti = document.createElementNS(NS, "title");
      ti.textContent = lbl;
      g.appendChild(ti);
      var tx = document.createElementNS(NS, "text");
      tx.setAttribute("x", x + 12); tx.setAttribute("y", y + 22);
      tx.textContent = lbl.length > 32 ? lbl.slice(0, 31) + "…" : lbl;
      g.appendChild(tx);
      s.appendChild(g);
    };
    var link = function (x1, y1, x2, y2) {
      var p = document.createElementNS(NS, "path");
      var mx = (x1 + x2) / 2;
      p.setAttribute("d", "M" + x1 + " " + y1 + " C" + mx + " " + y1 + " " + mx + " " + y2 + " " + x2 + " " + y2);
      s.insertBefore(p, s.firstChild);
    };
    var nav = function (n) { var k = knownItem(n); return k ? function () { openItem(k); } : null; };
    var cy = H / 2 - 17;
    var colY = function (i, n) { return (H - n * 50) / 2 + i * 50 + 8; };
    if (!left.length) { node(20, cy, 250, "Nhập liệu / nạp dữ liệu", "mute"); link(270, cy + 17, 355, cy + 17); }
    left.forEach(function (dep, i) { node(20, colY(i, left.length), 250, dep.name, "src", nav(dep.name)); link(270, colY(i, left.length) + 17, 355, cy + 17); });
    node(355, cy, 250, name, "me");
    if (!right.length) { node(690, cy, 250, "Chưa có nơi sử dụng", "mute"); link(605, cy + 17, 690, cy + 17); }
    right.forEach(function (dep, i) { node(690, colY(i, right.length), 250, dep.name, "use", nav(dep.name)); link(605, cy + 17, 690, colY(i, right.length) + 17); });
    var wrap = el("div", "ws-lin-wrap");
    wrap.appendChild(s);
    if (usedBy.length > 6 || uses.length > 6) wrap.appendChild(el("div", "ws-muted", "Sơ đồ hiển thị 6 mục mỗi phía; danh sách đầy đủ ở dưới."));
    return wrap;
  }

  // ---- side panel: profile (owner, classification, score) + who decides changes
  function govSide(side, it, t) {
    side.innerHTML = "";
    var prof = el("section", "ws-card ws-prof");
    side.appendChild(prof);
    skel(prof, 3, "row");
    var fqn = it.kind === "lake" ? it.fqn : it.table;
    var load = function () {
      assetOnce(fqn).then(function (a) { profileCard(prof, a, load, it.access !== false); }).catch(function () {
        prof.innerHTML = "";
        cardHead(prof, "Hồ sơ dữ liệu");
        prof.appendChild(el("p", "ws-muted", "Bảng chưa có hồ sơ (chủ sở hữu, phân loại). ADMIN đăng ký hồ sơ trong danh mục tài sản."));
      });
    };
    load();
    if (it.kind !== "table") return;
    var g = el("section", "ws-card");
    cardHead(g, "Quản trị thay đổi");
    var gated = t ? t.gated : it.gated, checkers = t ? t.checkers : it.checkers, pending = t ? t.pending : it.pending || 0;
    kvRow(g, "Ai được sửa", gated ? "Qua đề xuất + duyệt" : "Sửa trực tiếp (miễn duyệt)", gated ? "ok" : "warn");
    kvRow(g, "Người duyệt", gated ? checkers : "–");
    if (t) kvRow(g, "Chính sách", t.gateSource === "default" ? "Phê duyệt mặc định" : t.gateSource === "explicit" ? "Thiết lập riêng" : "Không áp dụng");
    kvRow(g, "Đề xuất đang chờ", String(pending), pending ? "warn" : "");
    if (t && t.view && t.view !== t.table) kvRow(g, "Hiển thị qua view", t.view);
    side.appendChild(g);
  }
  function profileCard(box, a, reload, canEdit, headerHasEdit) {
    box.innerHTML = "";
    var h = cardHead(box, "Hồ sơ dữ liệu");
    var ring = el("div", "ws-ring " + (a.SCORE >= 80 ? "hi" : a.SCORE >= 40 ? "mid" : "lo"));
    ring.style.setProperty("--p", String(a.SCORE || 0));
    ring.appendChild(el("b", null, String(a.SCORE || 0) + "%"));
    ring.title = "Độ đầy đủ hồ sơ " + (a.SCORE || 0) + "/100";
    h.appendChild(ring);
    var life = a.LIFECYCLE || "DRAFT";
    var lc = el("div", "ws-chips");
    lc.appendChild(chip(label("LIFECYCLE", life), life === "PUBLISHED" ? "ok" : life === "DEPRECATED" ? "bad" : "mute"));
    if (a.REVIEW_OVERDUE === "Y") lc.appendChild(chip("Quá hạn rà soát", "warn"));
    box.appendChild(lc);
    var names = a.names || {};
    var person = function (col) { var c = a[col]; return c ? c + (names[col] ? " · " + names[col] : "") : ""; };
    kvRow(box, "Chủ sở hữu", person("DATA_OWNER"));
    kvRow(box, "Người quản lý", person("DATA_STEWARD"));
    kvRow(box, "Phụ trách kỹ thuật", person("TECH_OWNER"));
    kvRow(box, "Miền dữ liệu", a.DOMAIN_NAME || "");
    kvRow(box, "Phân loại", label("DATA_CATEGORY", a.DATA_CATEGORY));
    kvRow(box, "Dữ liệu cá nhân", a.PERSONAL_DATA ? label("PERSONAL_DATA", a.PERSONAL_DATA)
      : a.PII_SUGGESTED ? "Chưa xác nhận (gợi ý: " + label("PERSONAL_DATA", a.PII_SUGGESTED).toLowerCase() + ")" : "", a.PERSONAL_DATA ? "" : "warn");
    kvRow(box, "Mức truy cập", label("ACCESS_LEVEL", a.ACCESS_LEVEL));
    if (a.REVIEW_DUE) kvRow(box, "Hạn rà soát", day(a.REVIEW_DUE));
    var missing = (a.MISSING || "").split(",").filter(Boolean);
    if (missing.length) {
      box.appendChild(el("div", "ws-sec", "Còn thiếu"));
      var ml = el("div", "ws-chips");
      missing.forEach(function (m) { ml.appendChild(chip(G().missingLabel(m), "warn")); });
      box.appendChild(ml);
    }
    if (a.openRequests && a.openRequests.length) {
      box.appendChild(el("div", "ws-sec", "Đề xuất hồ sơ đang chờ"));
      a.openRequests.forEach(function (r) { box.appendChild(btn("ws-link block", "#" + r.id + " · " + r.requester + " · " + ago(r.requestedAt), function () { openRequest("history", r.id); })); });
    }
    if (canEdit === false) return;
    if (!headerHasEdit) {
      var b = ibtn("ws-btn pri block", P.edit, a.needsApproval ? "Đề xuất cập nhật hồ sơ" : "Cập nhật hồ sơ", function () { profileForm(a.ASSET_FQN, null, reload); });
      b.id = "dgWsProfileEdit";
      box.appendChild(b);
    }
    if (a.needsApproval) box.appendChild(el("p", "ws-muted small", "Thay đổi hồ sơ được " + a.checkers + " duyệt. Duyệt hồ sơ \"Đã công bố\" là chứng nhận trong 12 tháng."));
  }
  function profileForm(fqn, preset, after, reason) {
    modal("Hồ sơ dữ liệu · " + fqn, function (body, close) {
      G().assetForm(body, fqn, {
        preset: preset, reason: reason,
        after: function (r) { close(); if (after) after(r); index(true).catch(function () { }); },
        cancel: close
      });
    }, true);
  }

  // ---- lake table / view
  function lakePage(view, it) {
    call("suggest", { fqn: it.fqn }).catch(function () { });   // 20261126: in parallel, the overview tab reuses it
    Promise.all([assetOnce(it.fqn), call("assetDetail", { fqn: it.fqn })]).then(function (r) {
      var a = r[0], det = r[1];
      view.innerHTML = "";
      it.name = a.DISPLAY_NAME || it.name || it.fqn;
      remember(it);
      var isView = a.ASSET_TYPE === "VIEW";
      crumb(view, it, a.SOURCE_SYSTEM);
      var reload = function () { go("asset", { kind: "lake", key: it.fqn }); };
      var editB = ibtn("ws-btn pri", P.edit, a.needsApproval ? "Đề xuất cập nhật hồ sơ" : "Cập nhật hồ sơ", function () { profileForm(it.fqn, null, reload); });
      editB.id = "dgWsLakeEdit";
      assetHead(view, it, isView ? P.view : P.db, [
        chip(label("LIFECYCLE", a.LIFECYCLE || "DRAFT"), a.LIFECYCLE === "PUBLISHED" ? "ok" : "mute"),
        chip(isView ? "View" : "Bảng lake"),
        a.SOURCE_SYSTEM ? chip(a.SOURCE_SYSTEM, "dom") : null,
        a.DOMAIN_NAME ? chip(a.DOMAIN_NAME) : null,
        a.PII_SUGGESTED && !a.PERSONAL_DATA ? chip("DLCN " + label("PERSONAL_DATA", a.PII_SUGGESTED).toLowerCase() + " (gợi ý)", "pii") : null,
        a.PENDING_REQUESTS ? chip(a.PENDING_REQUESTS + " đề xuất chờ", "warn") : null,
        a.CRITICALITY ? chip(tierName(a.CRITICALITY), "info") : null
      ].concat(tagList(a.TAGS).map(function (x) { return chip("#" + x, "tag"); })), [editB, followBtn(it), ibtn("ws-btn", P.terminal, "Truy vấn SQL", function () { sqlws(it.fqn); }, "Mở SQL Workspace với bảng này")]);
      var counts = { cols: det.columns.length, dq: (det.quality && det.quality.rules.length) || null, rel: (det.uses.length + det.usedBy.length + det.relations.length) || null, hist: det.history.length || null };
      var grid = el("div", "ws-abody");
      var main = el("div", "ws-amain"), side = el("aside", "ws-aside");
      var bar;
      var show = function () { paintTabs(bar); lakeTab(main, a, det, it, reload); };
      bar = tabsBar(view, TABS_L, counts, show);
      grid.appendChild(main);
      grid.appendChild(side);
      view.appendChild(grid);
      var prof = el("section", "ws-card ws-prof");
      side.appendChild(prof);
      profileCard(prof, a, reload, true, true);   // the page header already has the edit button
      var tech = el("section", "ws-card");
      cardHead(tech, "Chỉ số kỹ thuật");
      var cols = Number(a.COLS_TOTAL) || 0;
      kvRow(tech, "Nguồn", [a.SOURCE_SYSTEM, a.SOURCE_SCHEMA, a.SOURCE_OBJECT].filter(Boolean).join("."));
      kvRow(tech, "Cột có mô tả", cols ? a.COLS_DESCRIBED + "/" + cols : "");
      kvRow(tech, "Cột gắn thuật ngữ", cols ? a.COLS_WITH_TERM + "/" + cols : "");
      kvRow(tech, "Quy tắc chất lượng", String(a.DQ_RULES || 0));
      if (a.DQ_VALID_PCT !== null && a.DQ_VALID_PCT !== "" && a.DQ_VALID_PCT !== undefined) kvRow(tech, "Tỷ lệ hợp lệ", a.DQ_VALID_PCT + "%");
      kvRow(tech, "Tần suất cập nhật", a.UPDATE_FREQUENCY || "");
      side.appendChild(tech);
      show();
    }).catch(function (e) { view.innerHTML = ""; crumb(view, it, ""); fail(view, e); });
  }
  function lakeTab(main, a, det, it, reload) {
    main.innerHTML = "";
    var ab = main.closest(".ws-abody");
    if (ab) ab.classList.toggle("wide", st.tab === "cols" && st.colEdit === it.fqn);
    var card = el("section", "ws-card");
    main.appendChild(card);
    if (st.tab === "ov") {
      cardHead(card, "Mô tả");
      card.appendChild(el("p", "ws-p" + (a.DESCRIPTION ? "" : " none"), a.DESCRIPTION || "Chưa có mô tả."));
      var sug = el("div", "ws-sugbox");
      card.appendChild(sug);
      call("suggest", { fqn: it.fqn }).then(function (s) { suggestions(sug, s, a, reload); }).catch(function () { sug.remove(); });
      var facts = el("div", "ws-facts");
      [["Cột", fmt(det.columns.length)], ["Cột dữ liệu cá nhân", fmt(det.pii.length)], ["Xây từ", fmt(det.uses.length)], ["Được dùng bởi", fmt(det.usedBy.length)],
      ["Điểm hồ sơ", (a.SCORE || 0) + "/100"], ["Cập nhật hồ sơ", day(a.UPDATED_TIME) || "–"]].forEach(function (f) {
        var x = el("div", "ws-fact");
        x.appendChild(el("b", null, f[1]));
        x.appendChild(el("span", null, f[0]));
        facts.appendChild(x);
      });
      card.appendChild(facts);
      if (det.pii.length) {
        card.appendChild(el("div", "ws-sec", "Máy quét phát hiện dữ liệu cá nhân"));
        var pl = el("div", "ws-chips");
        det.pii.forEach(function (p) { pl.appendChild(chip(p.column + " · " + (p.subtype || p.tag), "pii", p.risk)); });
        card.appendChild(pl);
      }
    } else if (st.tab === "cols") {
      var piiCols = {};
      det.pii.forEach(function (p) { piiCols[String(p.column).toUpperCase()] = p; });
      if (!det.columns.length) { cardHead(card, "Cột"); empty(card, "Chưa có từ điển cột", "Tài sản này chưa được khai báo mô tả chi tiết cho từng cột."); return; }
      if (st.colEdit === it.fqn) { colEditor(card, det, it, reload, function () { st.colEdit = null; lakeTab(main, a, det, it, reload); }); return; }
      colTable(card, det.columns.map(function (c) {
        var p = piiCols[String(c.code).toUpperCase()];
        return {
          code: c.code, label: c.label, type: c.type, flags: [c.term ? chip("Thuật ngữ: " + c.term, "info") : null, c.tag ? chip(colTagName(c.tag), c.tag === "NONE" ? "mute" : "pii") : null],
          tags: [p ? chip("Máy quét · " + (p.subtype || p.tag), "pii") : null, c.classification ? chip(colLabel(c.classification), "mute") : null]
        };
      }), canEditCols(a) ? ibtn("ws-btn sm pri", P.edit, "Sửa hàng loạt", function () { st.colEdit = it.fqn; lakeTab(main, a, det, it, reload); }, "Sửa mô tả, thuật ngữ, nhãn của nhiều cột rồi gửi một đề xuất") : null);
    } else if (st.tab === "dq") {
      quality(card, det.quality || { rules: [], checks: [] }, it.fqn, reload);
    } else if (st.tab === "use") {
      usage(card, it.fqn);
    } else if (st.tab === "rel") {
      relations(card, it.fqn, det.uses, det.usedBy, det.relations);
    } else {
      history(card, det.history);
    }
  }
  function quality(card, q, fqn, reload) {
    var qh = cardHead(card, "Kết quả kiểm tra gần nhất");
    if (fqn && canSteward()) {
      var qa = el("div", "ws-acts tight");
      var active = q.rules.filter(function (x) { return x.active; });
      if (active.length) qa.appendChild(ibtn("ws-btn sm", P.play, "Chạy " + active.length + " quy tắc", function () {
        runMany(active.map(function (x) { return Object.assign({ table: fqn }, x); }), reload);
      }));
      var qadd = ibtn("ws-btn sm pri", P.plus, "Thêm quy tắc", function () { dqForm(null, fqn, reload); });
      qadd.id = "dgWsAssetDqAdd";
      qa.appendChild(qadd);
      qh.appendChild(qa);
    }
    if (!q.checks.length) card.appendChild(el("p", "ws-muted", "Chưa có lần kiểm tra chất lượng nào cho tài sản này."));
    else {
      var tb = el("table", "ws-t");
      var hr = el("tr");
      ["Trường", "Chiều chất lượng", "Loại kiểm tra", "Hợp lệ", "Bản ghi lỗi", "Thời điểm"].forEach(function (h) { hr.appendChild(el("th", null, h)); });
      tb.appendChild(hr);
      q.checks.forEach(function (x) {
        var tr = el("tr");
        tr.appendChild(el("td", "mono", x.field));
        tr.appendChild(el("td", null, x.dimension));
        tr.appendChild(el("td", null, x.type));
        var td = el("td");
        if (x.validPct === null) td.appendChild(chip("–", "mute"));
        else td.appendChild(chip(x.validPct + "%", x.validPct >= 99 ? "ok" : x.validPct >= 90 ? "warn" : "bad"));
        tr.appendChild(td);
        tr.appendChild(el("td", null, fmt(x.invalid) + " / " + fmt(x.total)));
        tr.appendChild(el("td", null, day(x.at)));
        tb.appendChild(tr);
      });
      var w = el("div", "ws-t-wrap");
      w.appendChild(tb);
      card.appendChild(w);
    }
    card.appendChild(el("div", "ws-sec", "Quy tắc đã định nghĩa · " + q.rules.length));
    if (!q.rules.length) { card.appendChild(el("p", "ws-muted", "Chưa có quy tắc kiểm tra chất lượng nào cho tài sản này.")); return; }
    var tb2 = el("table", "ws-t");
    var hr2 = el("tr");
    ["Mã", "Trường", "Chiều", "Loại", "Quy tắc nghiệp vụ", "Mức độ"].forEach(function (h) { hr2.appendChild(el("th", null, h)); });
    tb2.appendChild(hr2);
    q.rules.forEach(function (x) {
      var tr = el("tr", x.active ? "" : "off");
      tr.appendChild(el("td", "mono", x.code));
      tr.appendChild(el("td", "mono", x.field));
      tr.appendChild(el("td", null, x.dimension));
      tr.appendChild(el("td", null, x.type));
      tr.appendChild(el("td", null, x.rule));
      var sv = el("td");
      if (x.severity) sv.appendChild(typeof sevChip === "function" ? sevChip(x.severity) : chip(x.severity, /cao|high|nghiem/i.test(x.severity) ? "bad" : "mute"));
      tr.appendChild(sv);
      tb2.appendChild(tr);
    });
    var w2 = el("div", "ws-t-wrap");
    w2.appendChild(tb2);
    card.appendChild(w2);
  }
  function usage(card, fqn) {
    cardHead(card, "Mức truy vấn bằng SQL (90 ngày)");
    var box = el("div");
    card.appendChild(box);
    skel(box, 3, "row");
    call("assetUsage", { fqn: fqn }).then(function (u) {
      box.innerHTML = "";
      var facts = el("div", "ws-facts");
      [["Truy vấn", fmt(u.queries)], ["Người dùng", fmt(u.users.length)], ["Lần gần nhất", u.last ? ago(u.last) : "–"]].forEach(function (f) {
        var x = el("div", "ws-fact");
        x.appendChild(el("b", null, f[1]));
        x.appendChild(el("span", null, f[0]));
        facts.appendChild(x);
      });
      box.appendChild(facts);
      if (!u.users.length) { box.appendChild(el("p", "ws-muted", "Chưa ai truy vấn tài sản này trong 90 ngày qua.")); return; }
      box.appendChild(el("div", "ws-sec", "Ai đang dùng"));
      var list = el("div", "ws-list");
      u.users.forEach(function (x) {
        list.appendChild(rowItem(P.user, x.user, fmt(x.queries) + " truy vấn · gần nhất " + ago(x.last), x.errors ? chip(x.errors + " lỗi", "warn") : null));
      });
      box.appendChild(list);
      box.appendChild(el("p", "ws-muted small", "Đếm từ nhật ký truy vấn SQL; nội dung truy vấn không hiển thị ở đây. Cập nhật mỗi 10 phút."));
    }).catch(function (e) { fail(box, e); });
  }
  function suggestions(box, s, a, reload) {
    box.innerHTML = "";
    var any = false;
    var item = function (title, text, source, apply) {
      any = true;
      var r = el("div", "ws-sug");
      r.appendChild(svg(P.spark, "ws-sug-i"));
      var tx = el("div", "tx");
      tx.appendChild(el("div", "t", title));
      tx.appendChild(el("div", "v", text));
      tx.appendChild(el("div", "m", "Nguồn: " + source + ". Đây là bản nháp: bạn sửa lại rồi gửi duyệt."));
      r.appendChild(tx);
      if (apply) { var b = btn("ws-btn sm", "Dùng gợi ý", apply); b.setAttribute("data-sug", title); r.appendChild(b); }
      box.appendChild(r);
    };
    if (s.description) item("Gợi ý mô tả", s.description, s.descriptionSource,
      function () { profileForm(a.ASSET_FQN, { DESCRIPTION: s.description }, reload, "Bổ sung mô tả (từ gợi ý tự động, đã rà soát)"); });
    if (s.ai) {
      any = true;
      var r0 = el("div", "ws-sug ai");
      r0.appendChild(svg(P.spark, "ws-sug-i"));
      var tx0 = el("div", "tx");
      tx0.appendChild(el("div", "t", "Viết mô tả bằng AI"));
      tx0.appendChild(el("div", "m", "Chỉ gửi tên bảng, hệ thống nguồn và mô tả cột cho mô hình; không gửi dữ liệu thật. Bản nháp do bạn rà soát rồi gửi duyệt."));
      r0.appendChild(tx0);
      var aiB = ibtn("ws-btn sm", P.spark, "Tạo bản nháp", function () {
        aiB.disabled = true;
        aiB.querySelector(".lbl").textContent = "Đang viết…";
        call("suggestAi", { fqn: a.ASSET_FQN }).then(function (d) {
          r0.remove();
          item("Bản nháp mô tả (AI)", d.description, d.source, function () { profileForm(a.ASSET_FQN, { DESCRIPTION: d.description }, reload, "Bổ sung mô tả (bản nháp AI, đã rà soát)"); });
        }).catch(function (e) { aiB.disabled = false; aiB.querySelector(".lbl").textContent = "Tạo bản nháp"; toast("error", "Không tạo được bản nháp", e.message); });
      });
      aiB.id = "dgWsAiDraft";
      r0.appendChild(aiB);
      box.appendChild(r0);
    }
    if (s.personalData) item("Gợi ý phân loại dữ liệu cá nhân", label("PERSONAL_DATA", s.personalData), s.personalDataSource,
      function () { profileForm(a.ASSET_FQN, { PERSONAL_DATA: s.personalData }, reload, "Xác nhận phân loại dữ liệu cá nhân theo kết quả quét"); });
    if (s.terms && s.terms.length) {
      any = true;
      var r = el("div", "ws-sug");
      r.appendChild(svg(P.book, "ws-sug-i"));
      var tx = el("div", "tx");
      tx.appendChild(el("div", "t", "Thuật ngữ có thể liên quan"));
      var l = el("div", "ws-chips");
      s.terms.forEach(function (x) {
        var k = IDX.data && IDX.data.terms.filter(function (y) { return y.code === x.code && y.name === x.name; })[0];
        l.appendChild(k ? btn("ws-chip link", x.name, function () { go("glossary", k.rid); }) : chip(x.name, "mute"));
      });
      tx.appendChild(l);
      tx.appendChild(el("div", "m", "Khớp theo tên cột, tên bảng và mã KPI."));
      r.appendChild(tx);
      box.appendChild(r);
    }
    if (!any) box.remove();
  }

  // ------------------------------------------------------------------ Dữ liệu tab: paged grid, edits -> one proposal
  function draftCount(d) {
    if (!d) return 0;
    if (d.count) return d.count();
    return Object.keys(d.upd).filter(function (k) { return !d.del[k]; }).length + d.ins.filter(function (n) { return Object.keys(n.values).length; }).length + Object.keys(d.del).length;
  }
  function dataTab(main, t) {
    var card = el("section", "ws-card ws-data");
    main.appendChild(card);
    if (typeof Tabulator !== "function") { empty(card, "Không tải được lưới", "Thư viện lưới chưa sẵn sàng; hãy tải lại trang."); return; }
    var d = st.draft = { on: false, upd: {}, orig: {}, ins: [], del: {}, snap: {}, pick: {}, seq: 0 };
    var tools = el("div", "ws-dtools");
    var editB = ibtn("ws-btn", P.edit, "Sửa dữ liệu", null, "Bật chế độ soạn đề xuất: sửa ô, thêm, xóa dòng");
    editB.id = "dgWsDataEdit";
    var addB = ibtn("ws-btn", P.plus, "Thêm dòng", null);
    addB.id = "dgWsDataAdd";
    var delB = ibtn("ws-btn", P.trash, "Xóa dòng đã chọn", null);
    delB.id = "dgWsDataDel";
    var info = el("span", "ws-dcount");
    var tbl = null, cols = null, first = null;
    var reloadB = ibtn("ws-btn ws-btn-icon", P.refresh, null, function () { if (tbl) tbl.setData(); }, "Tải lại");
    [editB, addB, delB].forEach(function (b) { b.style.display = "none"; tools.appendChild(b); });
    tools.appendChild(el("span", "sp"));
    tools.appendChild(info);
    tools.appendChild(reloadB);
    card.appendChild(tools);
    var note = el("div", "ws-dnote");
    card.appendChild(note);
    var host = el("div", "ws-grid-host");
    card.appendChild(host);
    var bar = el("div", "ws-dbar");
    bar.id = "dgWsDraftBar";
    card.appendChild(bar);
    var canWrite = function () { return t.canEdit && cols && cols.some(function (c) { return c.editable || c.insertable; }); };
    var setNote = function () {
      note.innerHTML = "";
      note.classList.toggle("edit", d.on);
      var msg = !t.canEdit ? "Chế độ chỉ xem."
        : !canWrite() ? "Bảng hiển thị qua view hoặc ở chế độ chỉ đọc."
          : d.on ? "Đang soạn đề xuất: ô sửa được có nền trắng, ô đã sửa tô vàng, dòng mới tô xanh, dòng xóa bị gạch. Dữ liệu chưa đổi cho tới khi " + (t.gated ? "đề xuất được duyệt." : "bạn lưu.")
            : "Cột nhạy cảm được che, cột ẩn theo vai trò không hiển thị. Lọc ở dòng đầu mỗi cột, bấm tên cột để sắp xếp.";
      note.appendChild(el("span", null, msg));
    };
    // the bar is built once and only updated: a click on it must survive the editor blur that repaints the draft
    var barText = el("b");
    var barCancel = btn("ws-btn", "Hủy thay đổi", function () {
      wsConfirm("Hủy thay đổi chưa gửi?", "Toàn bộ các ô đã sửa, dòng thêm mới hoặc đánh dấu xóa sẽ bị bỏ.", function () { resetDraft(true); }, { okText: "Bỏ thay đổi", danger: true });
    });
    var barSend = ibtn("ws-btn pri", P.send, t.gated ? "Xem lại & gửi duyệt" : "Xem lại & lưu", function () { review(); });
    barSend.id = "dgWsDraftReview";
    bar.appendChild(barText);
    bar.appendChild(el("span", "sp"));
    bar.appendChild(barCancel);
    bar.appendChild(barSend);
    var paintBar = function () {
      var n = draftCount(d);
      bar.classList.toggle("open", d.on && n > 0);
      var nu = Object.keys(d.upd).filter(function (k) { return !d.del[k]; }).length, ni = d.ins.filter(function (x) { return Object.keys(x.values).length; }).length, nd = Object.keys(d.del).length;
      barText.textContent = [nu ? nu + " dòng sửa" : "", ni ? ni + " dòng thêm" : "", nd ? nd + " dòng xóa" : ""].filter(Boolean).join(" · ");
    };
    var resetDraft = function (reload) {
      d.upd = {}; d.orig = {}; d.ins = []; d.del = {}; d.snap = {}; d.pick = {};
      paintBar();
      if (reload && tbl) tbl.setData();
    };
    var setEdit = function (on) {
      if (!on && draftCount(d)) {
        wsConfirm("Thoát chế độ sửa?", "Thoát chế độ sửa sẽ bỏ toàn bộ các thay đổi chưa gửi. Bạn muốn tiếp tục?", function () {
          resetDraft(true);
          setEdit(false);
        }, { okText: "Bỏ thay đổi & thoát", danger: true });
        return;
      }
      d.on = on;
      editB.classList.toggle("on", on);
      editB.querySelector(".lbl").textContent = on ? "Thoát chế độ sửa" : "Sửa dữ liệu";
      addB.style.display = on && cols.some(function (c) { return c.insertable; }) ? "" : "none";
      delB.style.display = on ? "" : "none";
      host.classList.toggle("editing", on);
      setNote();
      if (!on) resetDraft(true);
      if (tbl) { if (on) tbl.showColumn("_sel"); else tbl.hideColumn("_sel"); tbl.getRows().forEach(function (r) { r.reformat(); }); }
    };
    d.setEdit = setEdit;
    editB.addEventListener("click", function () { setEdit(!d.on); });
    var colDef = function (c) {
      return {
        title: c.label, field: c.code, headerTooltip: c.code + " · " + c.type + (c.length ? "(" + c.length + ")" : "") + (c.required ? " · bắt buộc" : "") + (c.editable ? "" : " · không sửa ở đây"),
        headerFilter: c.masked ? false : "input", headerFilterPlaceholder: "Lọc…", headerSort: !c.masked, minWidth: 110, maxWidth: 420,
        editor: c.length > 300 ? "textarea" : "input", editorParams: c.length > 300 ? { shiftEnterSubmit: true } : {},
        editable: function (cell) { var r = cell.getRow().getData(); return d.on && !d.del[r._rid] && (r._new ? c.insertable : c.editable); },
        formatter: function (cell) {
          var r = cell.getRow().getData(), f = cell.getField(), e = cell.getElement();
          e.classList.toggle("ws-chg", !r._new && !!(d.upd[r._rid] && Object.prototype.hasOwnProperty.call(d.upd[r._rid], f)));
          e.classList.toggle("ws-can", d.on && !d.del[r._rid] && (r._new ? c.insertable : c.editable));
          if (c.masked) e.classList.add("ws-masked");
          var v = cell.getValue();
          return document.createTextNode(v === null || v === undefined ? "" : String(v));
        }
      };
    };
    var valid = function (c, v) {
      if (v === "") return c.required ? "Cột " + c.label + " là bắt buộc." : null;
      if ((c.type === "NUMBER" || c.type === "FLOAT") && !/^-?\d+(\.\d+)?$/.test(v)) return "Cột " + c.label + " phải là số.";
      if (c.type === "DATE") {
        if (/^\d{2}\/\d{2}\/\d{4}$/.test(v)) return null;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return "Cột " + c.label + " nhập ngày dạng YYYY-MM-DD hoặc DD/MM/YYYY.";
      }
      if (/CHAR/.test(c.type) && c.length && v.length > c.length) return "Cột " + c.label + " dài tối đa " + c.length + " ký tự.";
      return null;
    };
    var fetchRows = function (params) {
      var sort = params.sort && params.sort[0];
      var filters = {};
      (params.filter || []).forEach(function (f) { if (f.value !== "" && f.value !== null && f.value !== undefined) filters[f.field] = String(f.value); });
      var plain = !sort && !Object.keys(filters).length && params.page === 1 && params.size === 25;
      if (first && plain) { var x = first; first = null; return Promise.resolve(x); }
      first = null;
      return call("rows", { table: t.table, page: params.page, size: params.size, sort: sort ? sort.field : "", dir: sort ? sort.dir : "", filters: filters });
    };
    var shape = function (r) {
      info.textContent = fmt(r.total) + " dòng";
      r.rows.forEach(function (row, i) {
        row._k = row._rid || ("v" + r.page + "-" + i);
        if (d.upd[row._rid]) Object.keys(d.upd[row._rid]).forEach(function (c) { row[c] = d.upd[row._rid][c]; });
      });
      return { last_page: r.lastPage, data: r.rows, last_row: r.total };
    };
    var cellEdited = function (cell) {
      var r = cell.getRow().getData(), f = cell.getField(), c = cols.filter(function (x) { return x.code === f; })[0];
      var v = cell.getValue();
      v = v === null || v === undefined ? "" : String(v).trim();
      var problem = valid(c, v);
      if (problem) { toast("warn", "Giá trị không hợp lệ", problem); cell.restoreOldValue(); return; }
      if (c.type === "DATE" && /^(\d{2})\/(\d{2})\/(\d{4})$/.test(v)) {
        v = v.replace(/^(\d{2})\/(\d{2})\/(\d{4})$/, "$3-$2-$1");
        cell.setValue(v, true);
      }
      if (r._new) {
        var n = d.ins.filter(function (x) { return x._k === r._k; })[0];
        if (n) { if (v === "") delete n.values[f]; else n.values[f] = v; }
      } else {
        var rid = r._rid;
        if (!d.orig[rid]) d.orig[rid] = {};
        if (!Object.prototype.hasOwnProperty.call(d.orig[rid], f)) { var o = cell.getOldValue(); d.orig[rid][f] = o === null || o === undefined ? "" : String(o); }
        if (!d.snap[rid]) d.snap[rid] = Object.assign({}, r, d.orig[rid]);
        d.upd[rid] = d.upd[rid] || {};
        if (v === d.orig[rid][f]) { delete d.upd[rid][f]; if (!Object.keys(d.upd[rid]).length) delete d.upd[rid]; } else d.upd[rid][f] = v;
      }
      var row = cell.getRow();                // repaint after Tabulator has closed the editor (reformat rebuilds the cells)
      setTimeout(function () { row.reformat(); }, 0);
      paintBar();
    };
    var buildGrid = function (r) {
      cols = r.columns;
      first = r;
      if (canWrite()) editB.style.display = "";
      setNote();
      var pickCol = {
        field: "_sel", title: "", headerSort: false, hozAlign: "center", width: 46, frozen: true, visible: false, cssClass: "ws-pick",
        formatter: function (cell) {
          var x = cell.getRow().getData(), i = el("input");
          i.type = "checkbox";
          i.checked = !!d.pick[x._k];
          i.disabled = !x._rid && !x._new;
          return i;
        },
        cellClick: function (e, cell) {
          var x = cell.getRow().getData();
          if (!x._rid && !x._new) return;
          if (d.pick[x._k]) delete d.pick[x._k]; else d.pick[x._k] = true;
          cell.getRow().reformat();
        }
      };
      tbl = new Tabulator(host, {
        height: Math.max(360, window.innerHeight - 480) + "px",
        layout: "fitDataStretch", index: "_k", placeholder: "Không có dòng nào khớp.",
        pagination: true, paginationMode: "remote", paginationSize: 25, paginationSizeSelector: [25, 50, 100], paginationCounter: "rows",
        sortMode: "remote", filterMode: "remote", headerFilterLiveFilterDelay: 450,
        ajaxURL: "dgws://rows", ajaxRequestFunc: function (url, cfg, params) { return fetchRows(params).then(shape); },
        rowFormatter: function (row) {
          var x = row.getData(), e = row.getElement();
          e.classList.toggle("ws-row-del", !!d.del[x._rid]);
          e.classList.toggle("ws-row-new", !!x._new);
          e.classList.toggle("ws-row-pick", !!d.pick[x._k]);
        },
        locale: "vi",
        langs: {
          vi: {
            pagination: {
              page_size: "Dòng/trang", page_title: "Trang", first: "«", first_title: "Trang đầu", last: "»", last_title: "Trang cuối",
              prev: "‹", prev_title: "Trang trước", next: "›", next_title: "Trang sau", all: "Tất cả",
              counter: { showing: "Hiển thị", of: "/", rows: "dòng", pages: "trang" }
            }
          }
        },
        columns: [pickCol].concat(cols.map(colDef))
      });
      tbl.on("cellEdited", cellEdited);
      tbl.on("dataLoaded", function () {
        if (!d.ins.length) return;
        d.ins.slice().reverse().forEach(function (n) { tbl.addRow(Object.assign({ _k: n._k, _rid: "", _new: true }, n.values), true); });
      });
      tbl.on("tableBuilt", function () { if (st.editOnOpen && canWrite()) { st.editOnOpen = false; setEdit(true); } });
    };
    addB.addEventListener("click", function () {
      var n = { _k: "new-" + (++d.seq), values: {} };
      d.ins.push(n);
      tbl.addRow({ _k: n._k, _rid: "", _new: true }, true).then(function (row) {
        var c = cols.filter(function (x) { return x.insertable; })[0];
        var cell = c && row.getCell(c.code);
        if (cell) setTimeout(function () { cell.edit(); }, 30);
      });
      paintBar();
    });
    delB.addEventListener("click", function () {
      var keys = Object.keys(d.pick);
      if (!keys.length) { toast("info", "Chọn dòng cần xóa", "Đánh dấu ô chọn ở đầu dòng rồi bấm lại."); return; }
      keys.forEach(function (k) {
        var row = tbl.getRow(k);
        var x = row ? row.getData() : null;
        delete d.pick[k];
        if (!x) return;
        if (x._new) { d.ins = d.ins.filter(function (n) { return n._k !== x._k; }); row.delete(); return; }
        if (d.del[x._rid]) delete d.del[x._rid]; else d.del[x._rid] = Object.assign({}, x, d.orig[x._rid] || {});
        row.reformat();
      });
      paintBar();
    });
    var review = function () {
      var updates = Object.keys(d.upd).filter(function (k) { return !d.del[k]; }).map(function (rid) { return { rid: rid, values: d.upd[rid] }; });
      var inserts = d.ins.filter(function (n) { return Object.keys(n.values).length; }).map(function (n) { return { values: n.values }; });
      var deletes = Object.keys(d.del);
      for (var i = 0; i < inserts.length; i++) {
        var vals = inserts[i].values;
        var miss = cols.filter(function (c) { return c.insertable && c.required && !vals[c.code]; });
        if (miss.length) { toast("warn", "Dòng mới thiếu dữ liệu", "Cần nhập: " + miss.map(function (c) { return c.label; }).join(", ")); return; }
      }
      var labelOf = function (code) { var c = cols.filter(function (x) { return x.code === code; })[0]; return c ? c.label : code; };
      var keyText = function (row) {
        return cols.filter(function (c) { return !c.masked; }).slice(0, 3).map(function (c) { return row[c.code]; })
          .filter(function (v) { return v !== null && v !== undefined && v !== ""; }).join(" · ");
      };
      modal(t.gated ? "Xem lại và gửi duyệt" : "Xem lại và lưu", function (body, close) {
        body.appendChild(el("p", "ws-muted", (t.gated ? "Đề xuất gửi tới " + t.checkers + ". Dữ liệu chỉ thay đổi khi được duyệt." : "Bảng được miễn duyệt: thay đổi được lưu ngay và ghi lịch sử.")
          + " Bảng: " + t.label + " (" + t.table + ")."));
        var list = el("div", "ws-review");
        updates.forEach(function (u) {
          var c = el("div", "ws-rv");
          c.appendChild(el("div", "h", "Sửa · " + (keyText(d.snap[u.rid] || {}) || "dòng")));
          var tb = el("table", "ws-t");
          var hr = el("tr");
          ["Cột", "Hiện tại", "Đề xuất"].forEach(function (x) { hr.appendChild(el("th", null, x)); });
          tb.appendChild(hr);
          Object.keys(u.values).forEach(function (col) {
            var tr = el("tr");
            tr.appendChild(el("td", null, labelOf(col)));
            tr.appendChild(el("td", "old", (d.orig[u.rid] || {})[col] || "∅"));
            tr.appendChild(el("td", "new", u.values[col] || "∅"));
            tb.appendChild(tr);
          });
          c.appendChild(tb);
          list.appendChild(c);
        });
        inserts.forEach(function (n) {
          var c = el("div", "ws-rv add");
          c.appendChild(el("div", "h", "Thêm dòng mới"));
          var tb = el("table", "ws-t");
          Object.keys(n.values).forEach(function (col) {
            var tr = el("tr");
            tr.appendChild(el("td", null, labelOf(col)));
            tr.appendChild(el("td", "new", n.values[col]));
            tb.appendChild(tr);
          });
          c.appendChild(tb);
          list.appendChild(c);
        });
        deletes.forEach(function (rid) {
          var c = el("div", "ws-rv del");
          c.appendChild(el("div", "h", "Xóa dòng · " + (keyText(d.del[rid] || {}) || rid)));
          list.appendChild(c);
        });
        body.appendChild(list);
        var why = el("textarea", "ws-input");
        why.rows = 3;
        why.id = "dgWsDraftReason";
        why.placeholder = t.gated ? "Lý do / căn cứ thay đổi (giúp người duyệt quyết định nhanh)" : "Ghi chú (không bắt buộc)";
        body.appendChild(why);
        var err = el("div", "ws-err");
        err.style.display = "none";
        body.appendChild(err);
        var acts = el("div", "ws-acts");
        acts.appendChild(btn("ws-btn", "Quay lại sửa", close));
        var send = ibtn("ws-btn pri", P.send, t.gated ? "Gửi duyệt" : "Lưu", function () {
          if (t.gated && why.value.trim().length < 5) { toast("warn", "Thiếu lý do", "Ghi lý do để người duyệt hiểu vì sao cần thay đổi."); why.focus(); return; }
          send.disabled = true;
          call("proposeRows", { table: t.table, updates: updates, inserts: inserts, deletes: deletes, text: why.value.trim() }).then(function (res) {
            close();
            if (res.status === "PENDING") {
              toast("ok", "Đã gửi đề xuất #" + res.id, (res.trimmed ? res.trimmed + " dòng xóa bị bỏ (không phải dòng bạn tạo). " : "") + "Bấm để xem.", function () { openRequest("mine", res.id); });
            } else if (res.status === "APPLIED") {
              toast("ok", "Đã lưu", "Thay đổi đã được áp dụng.");
            } else {
              toast("error", "Không áp dụng được", res.error || "Lỗi không rõ.");
            }
            if (G().refresh) G().refresh();
            resetDraft(false);
            setEdit(false);
            index(true).catch(function () { });
          }).catch(function (e) { send.disabled = false; err.style.display = ""; err.textContent = e.message; });
        });
        send.id = "dgWsDraftSubmit";
        acts.appendChild(send);
        body.appendChild(acts);
        setTimeout(function () { why.focus(); }, 50);
      }, true);
    };
    skel(host, 6, "row");
    call("rows", { table: t.table, page: 1, size: 25 }).then(function (r) { host.innerHTML = ""; buildGrid(r); }).catch(function (e) { fail(host, e); });
  }

  // ------------------------------------------------------------------ Thuật ngữ nghiệp vụ (v4: List / Hierarchy Tree / Relationship Graph / Domain Manager / Excel Import-Export / Full Validation)
  var GFIELDS = [["GLOSSARY_NAME", "Tên thuật ngữ", "text", true], ["GLOSSARY_DESC", "Định nghĩa", "area", true], ["GLOSSARY_FORMULA", "Công thức tính", "area"],
  ["BUSINESS_CONTEXT", "Bối cảnh nghiệp vụ", "area"], ["GLOSSARY_ACRONYMS", "Tên viết tắt", "text"],
  ["GLOSSARY_TYPE", "Loại thuật ngữ", "select", false, [["PRIMARY", "Sơ cấp"], ["SECONDARY", "Thứ cấp"]]], ["KPI_CODE", "Mã KPI", "text"],
  ["REPORT_NAME", "Chuyên đề", "text"],
  ["BUSINESS_STEWARD", "Quản lý nghiệp vụ", "text"], ["DATA_OWNER", "Đơn vị quản lý dữ liệu", "text"],
  ["MYSTATUS", "Trạng thái", "select", true, GLO_PRIMARY.map(function (k) { return [k, GLO[k]]; })]];
  var GL = {};
  var KPI_DOMAIN_RULES = [
    [/^(TOP_|GOI_|BUNDLE|DATA_)/i, "Gói cước & Sản phẩm", "#2563eb"],
    [/^(DT_|DTBQ|DOANH_?THU|REV_|ARPU)/i, "Doanh thu & ARPU", "#0f766e"],
    [/^(TB_|THUE_?BAO|SUB_|PTM_|ROI_?MANG|CHURN)/i, "Thuê bao & Phát triển mới", "#7c3aed"],
    [/^(SL_|SAN_?LUONG|TRAFFIC|LL_|LUU_?LUONG)/i, "Sản lượng & Lưu lượng", "#0284c7"],
    [/^(TL_|TYLE_|TY_?LE)/i, "Tỷ lệ & Chỉ số hiệu quả", "#0891b2"],
    [/^(DD_|DDTT|DDTS|VINA|DI_?DONG|MOB)/i, "Di động (Trả trước / Trả sau)", "#d97706"],
    [/^(BRC|BBRC|FIBER|MYTV|MEGA|CD_|CO_?DINH|MESH|CAM)/i, "Băng rộng & Truyền hình", "#db2777"],
    [/^(KH_|KHDN|CUST|CSKH|KHTT|DIEM_?BAN|KENH_?BAN)/i, "Khách hàng & Kênh bán", "#16a34a"],
    [/^(CNTT|ICT|CLOUD|CA_|BHXH|HDDT)/i, "Dịch vụ số & CNTT", "#4f46e5"]
  ];
  function gloClusterOf(x) {
    if (x._cluster) return x._cluster;
    var res;
    var rk = gloReportKey(x);
    if (rk !== "__NONE__" && rk !== "CD8") res = { name: gloReportName(rk), color: rk === "KHDN" ? "#0f766e" : "#0b5fae" };
    else {
      var probe = String(x.kpi || "") + " " + String(x.name || "");
      for (var i = 0; i < KPI_DOMAIN_RULES.length; i++) {
        if (KPI_DOMAIN_RULES[i][0].test(probe)) { res = { name: KPI_DOMAIN_RULES[i][1], color: KPI_DOMAIN_RULES[i][2] }; break; }
      }
      if (!res) res = { name: rk === "CD8" ? "Chuyên đề 8 · Khác" : "Chuyên đề chung", color: "#64748b" };
    }
    x._cluster = res;
    return res;
  }
  function gloSubKeyOf(x) {
    if (x._sub !== undefined) return x._sub;
    var k = String(x.kpi || "").trim();
    var res;
    if (!k) res = "Khái niệm chung";
    else {
      var parts = k.split("_").filter(Boolean);
      res = parts.length >= 2 ? parts[0] + "_" + parts[1] : parts[0];
    }
    x._sub = res;
    return res;
  }
  function gloSelectedStatuses() {
    if (Array.isArray(st.gloStatuses) && st.gloStatuses.length) return st.gloStatuses;
    if (st.gloStatus) { st.gloStatuses = [st.gloStatus]; st.gloStatus = ""; return st.gloStatuses; }
    return [];
  }
  function pageGlossary(view) {
    var right = el("div", "ws-glo-head-acts");
    var sw = el("div", "ws-view-sw");
    sw.setAttribute("role", "tablist");
    [["list", "Danh sách", P.list], ["tree", "Cây", P.tree], ["graph", "Đồ thị", P.graph]].forEach(function (v) {
      var b = btn(st.gloView === v[0] ? "on" : "", null, function () {
        st.gloView = v[0];
        sw.querySelectorAll("button").forEach(function (y) { y.classList.toggle("on", y.getAttribute("data-gview") === v[0]); });
        renderGlo();
      }, v[0] === "tree" ? "Xem dạng cây phân cấp" : v[0] === "graph" ? "Xem đồ thị quan hệ" : "Xem dạng danh sách");
      b.setAttribute("data-gview", v[0]);
      b.appendChild(svg(v[2], "ws-bi"));
      b.appendChild(el("span", null, v[1]));
      sw.appendChild(b);
    });
    right.appendChild(sw);
    var domBtn = ibtn("ws-btn sm", P.sliders, "Domain", function () { domainManagerModal(); }, "Quản lý lĩnh vực / domain nghiệp vụ");
    domBtn.id = "dgWsGloDomains";
    right.appendChild(domBtn);
    var impBtn = ibtn("ws-btn sm", P.upload, "Excel/CSV", function () { glossaryExcelModal(); }, "Nhập / Xuất thuật ngữ bằng Excel hoặc CSV");
    impBtn.id = "dgWsGloImport";
    right.appendChild(impBtn);
    var add = ibtn("ws-btn pri sm", P.plus, "Tạo thuật ngữ", function () { termForm(null); });
    add.id = "dgWsTermAdd";
    right.appendChild(add);
    catalogSubNav(view, "glossary", right);

    // Single-row compact filter bar: Search + Chuyên đề + Quản lý nghiệp vụ + Multi-select Trạng thái
    var bar = el("div", "ws-glo-bar");
    var sb = el("div", "ws-sbox ws-sbox-page ws-sbox-sm");
    sb.appendChild(svg(P.filter, "ws-sbox-i"));
    var inp = el("input");
    inp.type = "search";
    inp.placeholder = "Tìm tên, mã BG, mã KPI, định nghĩa…";
    inp.value = st.gloQ;
    sb.appendChild(inp);
    var ac = el("div", "ws-glo-ac");
    sb.appendChild(ac);
    bar.appendChild(sb);
    var grpSel = el("select", "ws-select sm");
    grpSel.id = "dgWsGloGroup";
    grpSel.setAttribute("aria-label", "Lọc theo chuyên đề");
    grpSel.addEventListener("change", function () { st.gloGroup = grpSel.value; st.gloPage = 1; renderGlo(); });
    bar.appendChild(grpSel);
    var stwSel = el("select", "ws-select sm");
    stwSel.id = "dgWsGloSteward";
    stwSel.setAttribute("aria-label", "Lọc theo quản lý nghiệp vụ");
    stwSel.addEventListener("change", function () { st.gloType = stwSel.value; st.gloPage = 1; renderGlo(); });
    bar.appendChild(stwSel);

    // Multi-select checkbox dropdown for Trạng thái (replaces old single-select pill row)
    var stWrap = el("div", "ws-msel");
    stWrap.id = "dgWsGloStatusDrop";
    var stBtn = btn("ws-msel-btn", null, function (e) {
      e.stopPropagation();
      var willOpen = !stWrap.classList.contains("open");
      document.querySelectorAll("#dgWs .ws-menu.open, #dgWs .ws-msel.open").forEach(function (m) { m.classList.remove("open"); });
      if (willOpen) stWrap.classList.add("open");
    }, "Lọc theo trạng thái (chọn nhiều)");
    var stBtnLbl = el("span", "ws-msel-lbl", "Trạng thái: Tất cả");
    stBtn.appendChild(stBtnLbl);
    stBtn.appendChild(svg(P.chevD, "ws-msel-chev"));
    var stPop = el("div", "ws-msel-pop");
    stPop.addEventListener("click", function (e) { e.stopPropagation(); });
    stWrap.appendChild(stBtn);
    stWrap.appendChild(stPop);
    bar.appendChild(stWrap);
    view.appendChild(bar);

    var stage = el("div");
    view.appendChild(stage);
    GL = { stage: stage, grpSel: grpSel, stwSel: stwSel, stWrap: stWrap, stBtn: stBtn, stBtnLbl: stBtnLbl, stPop: stPop, inp: inp, ac: ac, list: null, det: null };

    var drawAc = function () {
      var q = inp.value.trim();
      ac.innerHTML = "";
      if (!q || !IDX.data) { ac.classList.remove("open"); return; }
      var top = find(IDX.data.terms, q).sort(byRank).slice(0, 7);
      if (!top.length) { ac.classList.remove("open"); return; }
      var toks = tokens(q);
      top.forEach(function (t) {
        var r = btn("ws-glo-ac-i", null, function () {
          ac.classList.remove("open");
          st.gloRid = t.rid;
          if (st.gloView === "graph") renderGlo();
          else {
            renderGlo();
            termDetail(t.rid);
          }
        });
        r.addEventListener("mousedown", function (e) { e.preventDefault(); });
        var tx = el("div", "tx");
        var n = el("div", "n");
        n.appendChild(hl(t.name, toks));
        tx.appendChild(n);
        tx.appendChild(el("div", "m", t.tech + " · " + gloReportName(t._reportKey)));
        r.appendChild(tx);
        r.appendChild(gloChip(t.status));
        ac.appendChild(r);
      });
      ac.classList.add("open");
    };
    inp.addEventListener("input", debounce(function () { st.gloQ = inp.value; st.gloPage = 1; drawAc(); renderGlo(); }, 100));
    inp.addEventListener("focus", function () { if (inp.value.trim()) drawAc(); });
    inp.addEventListener("blur", function () { setTimeout(function () { ac.classList.remove("open"); }, 140); });

    skel(stage, 8, "row");
    index().then(function () {
      populateGloFilters();
      renderGlo();
    }).catch(function (e) { fail(stage, e); });
  }
  function populateGloFilters() {
    if (!IDX.data || !GL.grpSel) return;
    var reports = IDX.data.gloReportCounts || {}, stewards = IDX.data.gloStewardCounts || {};
    GL.grpSel.innerHTML = "";
    [["", "Chuyên đề: Tất cả"]].concat(Object.keys(reports).sort(function (a, b) { return reports[b] - reports[a]; }).map(function (k) {
      return [k, gloReportName(k) + " (" + fmt(reports[k]) + ")"];
    })).forEach(function (o) {
      var op = el("option", null, o[1]); op.value = o[0]; GL.grpSel.appendChild(op);
    });
    GL.grpSel.value = st.gloGroup;
    GL.stwSel.innerHTML = "";
    [["", "Quản lý nghiệp vụ: Tất cả"]].concat(Object.keys(stewards).sort(function (a, b) { return stewards[b] - stewards[a]; }).map(function (k) {
      return [k, k + " (" + fmt(stewards[k]) + ")"];
    })).forEach(function (o) {
      var op = el("option", null, o[1]); op.value = o[0]; GL.stwSel.appendChild(op);
    });
    GL.stwSel.value = st.gloType;
  }
  function filteredGlossaryTerms(withStatus) {
    var q = st.gloQ.trim();
    // Oracle returns terms pre-sorted by GLOSSARY_NAME; skip expensive 3,218-item localeCompare when no search query!
    var hits = q ? find(IDX.data.terms, q).sort(byRank) : IDX.data.terms;
    if (st.gloGroup || st.gloType) {
      hits = hits.filter(function (x) {
        if (st.gloGroup && x._reportKey !== st.gloGroup) return false;
        if (st.gloType && x.steward !== st.gloType) return false;
        return true;
      });
    }
    if (withStatus) {
      var picked = gloSelectedStatuses();
      if (picked.length) hits = hits.filter(function (x) { return picked.indexOf(x.status) >= 0; });
    }
    return hits;
  }
  function paintGloStatusDrop(hits) {
    if (!GL.stPop) return;
    var counts = {};
    hits.forEach(function (x) { var k = x.status || ""; counts[k] = (counts[k] || 0) + 1; });
    var picked = gloSelectedStatuses();
    // Always include all 5 lifecycle statuses + any extra statuses present in DB or selected
    var keys = GLO_PRIMARY.slice();
    Object.keys(counts).concat(picked).forEach(function (k) {
      if (k && keys.indexOf(k) < 0) keys.push(k);
    });
    if (!picked.length) {
      GL.stBtnLbl.textContent = "Trạng thái: Tất cả (" + fmt(hits.length) + ")";
      GL.stBtn.classList.remove("active");
    } else if (picked.length === 1) {
      GL.stBtnLbl.textContent = "Trạng thái: " + (GLO[picked[0]] || picked[0]);
      GL.stBtn.classList.add("active");
    } else {
      GL.stBtnLbl.textContent = "Trạng thái (" + picked.length + ")";
      GL.stBtn.classList.add("active");
    }
    GL.stPop.innerHTML = "";
    var hd = el("div", "ws-msel-h");
    hd.appendChild(el("span", null, "Trạng thái thuật ngữ"));
    if (picked.length) {
      hd.appendChild(btn("ws-link", "Bỏ chọn", function () {
        st.gloStatuses = []; st.gloStatus = ""; st.gloPage = 1; renderGlo();
      }));
    }
    GL.stPop.appendChild(hd);
    var list = el("div", "ws-msel-list");
    keys.forEach(function (k) {
      var n = counts[k] || 0;
      var on = picked.indexOf(k) >= 0;
      var row = el("label", "ws-msel-item" + (on ? " on" : "") + (!n && !on ? " zero" : ""));
      var cb = el("input");
      cb.type = "checkbox";
      cb.checked = on;
      cb.setAttribute("data-status", k);
      cb.addEventListener("change", function () {
        var next = gloSelectedStatuses().filter(function (v) { return v !== k; });
        if (cb.checked) next.push(k);
        st.gloStatuses = next;
        st.gloStatus = next.length === 1 ? next[0] : "";
        st.gloPage = 1;
        renderGlo();
      });
      row.appendChild(cb);
      var dot = el("i", "ws-msel-dot");
      dot.style.background = GLO_DOT[k] || "#94a3b8";
      row.appendChild(dot);
      row.appendChild(el("span", "lbl", GLO[k] || k));
      row.appendChild(el("em", "cnt", fmt(n)));
      list.appendChild(row);
    });
    GL.stPop.appendChild(list);
  }
  function renderGlo() {
    if (!GL.stage || !IDX.data || !document.body.contains(GL.stage)) return;
    var hits = filteredGlossaryTerms(false);
    paintGloStatusDrop(hits);
    var picked = gloSelectedStatuses();
    var shown = picked.length ? hits.filter(function (x) { return picked.indexOf(x.status) >= 0; }) : hits;
    GL.stage.innerHTML = "";

    if (st.gloView === "tree") { renderGloTree(GL.stage, shown); return; }
    if (st.gloView === "graph") { renderGloGraph(GL.stage, shown); return; }

    // Default: List View
    var wrap = el("div", "ws-glo");
    var list = el("div", "ws-card ws-glo-l"), det = el("div", "ws-card ws-glo-d");
    wrap.appendChild(list);
    wrap.appendChild(det);
    GL.stage.appendChild(wrap);
    GL.list = list;
    GL.det = det;
    if (!shown.length) {
      empty(list, "Không có thuật ngữ phù hợp", "Thử từ khóa khác, bỏ bộ lọc, hoặc tạo thuật ngữ mới.");
      empty(det, "Chọn một thuật ngữ", "Định nghĩa, công thức, người quản lý và các đề xuất đang chờ sẽ hiện ở đây.");
      return;
    }
    var toks = tokens(st.gloQ);
    var gPages = Math.max(1, Math.ceil(shown.length / st.gloSize));
    if (st.gloPage > gPages) st.gloPage = gPages;
    var gStart = (st.gloPage - 1) * st.gloSize;
    var pageItems = shown.slice(gStart, gStart + st.gloSize);
    if (!st.gloRid || !shown.some(function (x) { return x.rid === st.gloRid; })) {
      st.gloRid = pageItems.length ? pageItems[0].rid : null;
    }
    pageItems.forEach(function (x) {
      var r = btn("ws-glo-i" + (x.rid === st.gloRid ? " on" : ""), null, function () {
        st.gloRid = x.rid;
        list.querySelectorAll(".ws-glo-i").forEach(function (y) { y.classList.toggle("on", y === r); });
        termDetail(x.rid);
      });
      r.setAttribute("data-rid", x.rid);
      var top = el("div", "top");
      var n = el("span", "n");
      n.appendChild(hl(x.name, toks));
      top.appendChild(n);
      top.appendChild(gloChip(x.status));
      r.appendChild(top);
      r.appendChild(el("div", "m", x.tech + (x.steward ? " · " + x.steward : "")));
      if (x.desc) r.appendChild(el("div", "d", x.desc));
      list.appendChild(r);
    });
    renderPager(list, {
      total: shown.length, page: st.gloPage, size: st.gloSize, sizes: [25, 50, 100], label: "thuật ngữ",
      onChange: function (p, sz) { st.gloPage = p; st.gloSize = sz; renderGlo(); list.scrollTop = 0; }
    });
    if (st.gloRid) termDetail(st.gloRid);
    else empty(det, "Chọn một thuật ngữ", "Định nghĩa, công thức, mối quan hệ và các đề xuất đang chờ sẽ hiện ở đây.");
  }

  // ---- View 2: Cây phân cấp (Hierarchy Tree)
  var GLO_TREE_OPEN = {};
  function renderGloTree(host, shown) {
    var wrap = el("div", "ws-gtree-wrap");
    var left = el("div", "ws-card ws-gtree-card");
    var det = el("div", "ws-card ws-glo-d");
    wrap.appendChild(left);
    wrap.appendChild(det);
    host.appendChild(wrap);
    GL.det = det;

    var tools = el("div", "ws-gtree-tools");
    var bySel = selectOf([["kpi", "Nhóm theo Lĩnh vực / KPI"], ["steward", "Nhóm theo Người quản lý"], ["status", "Nhóm theo Trạng thái"]], st.gloTreeBy, "ws-select sm");
    bySel.addEventListener("change", function () { st.gloTreeBy = bySel.value; renderGlo(); });
    tools.appendChild(bySel);
    tools.appendChild(btn("ws-btn sm", "Mở hết", function () {
      groups.forEach(function (g) { GLO_TREE_OPEN["g:" + g.name] = true; });
      paintTree();
    }));
    tools.appendChild(btn("ws-btn sm", "Thu gọn", function () { GLO_TREE_OPEN = {}; paintTree(); }));
    left.appendChild(tools);
    var treeHost = el("div");
    left.appendChild(treeHost);

    // Build 2-level taxonomy: Domain/Group -> KPI Family -> Terms
    var grpMap = {};
    shown.forEach(function (x) {
      var gInfo = st.gloTreeBy === "steward" ? { name: x.steward || "Chưa gán quản lý", color: "#0f766e" }
        : st.gloTreeBy === "status" ? { name: GLO[x.status] || x.status || "Khác", color: x.status === "PUBLISH" ? "#16a34a" : x.status === "APPROVAL_PENDING" ? "#d97706" : "#64748b" }
          : gloClusterOf(x);
      if (!grpMap[gInfo.name]) grpMap[gInfo.name] = { name: gInfo.name, color: gInfo.color, subs: {}, total: 0 };
      var subKey = gloSubKeyOf(x);
      (grpMap[gInfo.name].subs[subKey] = grpMap[gInfo.name].subs[subKey] || []).push(x);
      grpMap[gInfo.name].total++;
    });
    var groups = Object.keys(grpMap).map(function (k) { return grpMap[k]; }).sort(function (a, b) { return b.total - a.total; });
    if (groups.length && !Object.keys(GLO_TREE_OPEN).length) GLO_TREE_OPEN["g:" + groups[0].name] = true;

    var paintTree = function () {
      treeHost.innerHTML = "";
      if (!groups.length) { empty(treeHost, "Không có thuật ngữ", "Thử bỏ bộ lọc hoặc tìm từ khóa khác."); return; }
      groups.forEach(function (g) {
        var box = el("div", "ws-gtree-grp");
        var gKey = "g:" + g.name;
        var gOpen = !!GLO_TREE_OPEN[gKey];
        var gh = btn("ws-gtree-gh", null, function () { GLO_TREE_OPEN[gKey] = !gOpen; paintTree(); });
        gh.appendChild(svg(gOpen ? P.chevD : P.chevR, "ws-bi"));
        var dot = el("span", "dot"); dot.style.background = g.color; gh.appendChild(dot);
        gh.appendChild(el("span", null, g.name));
        gh.appendChild(el("span", "cnt", fmt(g.total)));
        box.appendChild(gh);
        if (gOpen) {
          var kids = el("div", "ws-gtree-kids");
          var subKeys = Object.keys(g.subs).sort(function (a, b) { return g.subs[b].length - g.subs[a].length; });
          subKeys.forEach(function (sk) {
            var arr = g.subs[sk];
            var sKey = gKey + "|s:" + sk;
            var sOpen = (sKey in GLO_TREE_OPEN) ? !!GLO_TREE_OPEN[sKey] : (arr.length <= 6);
            if (subKeys.length > 1) {
              var subBox = el("div", "ws-gtree-sub");
              var sh = btn("ws-gtree-sh", null, function () { GLO_TREE_OPEN[sKey] = !sOpen; paintTree(); });
              sh.appendChild(svg(sOpen ? P.chevD : P.chevR, "ws-bi"));
              sh.appendChild(el("span", "mono", sk));
              sh.appendChild(el("span", "ws-muted small", "(" + arr.length + ")"));
              subBox.appendChild(sh);
              if (sOpen) {
                var skWrap = el("div", "ws-gtree-kids");
                arr.slice(0, 60).forEach(function (t) { skWrap.appendChild(treeLeaf(t)); });
                if (arr.length > 60) skWrap.appendChild(el("div", "ws-muted small", "… và " + fmt(arr.length - 60) + " thuật ngữ khác (dùng ô tìm kiếm để lọc)"));
                subBox.appendChild(skWrap);
              }
              kids.appendChild(subBox);
            } else {
              arr.slice(0, 80).forEach(function (t) { kids.appendChild(treeLeaf(t)); });
            }
          });
          box.appendChild(kids);
        }
        treeHost.appendChild(box);
      });
    };
    var treeLeaf = function (t) {
      var lf = btn("ws-gtree-leaf" + (t.rid === st.gloRid ? " on" : ""), null, function () {
        st.gloRid = t.rid;
        treeHost.querySelectorAll(".ws-gtree-leaf").forEach(function (y) { y.classList.toggle("on", y === lf); });
        termDetail(t.rid);
      });
      lf.appendChild(el("span", "nm", t.name));
      lf.appendChild(el("span", "cd", t.code));
      return lf;
    };
    paintTree();
    if (st.gloRid) termDetail(st.gloRid);
    else empty(det, "Cây phân cấp thuật ngữ", "Chọn một thuật ngữ trong cây bên trái để xem định nghĩa, công thức tính và đề xuất chỉnh sửa.");
  }

  // ---- View 3: Đồ thị quan hệ (Interactive 1:1 CSS-pixel SVG Knowledge Graph — crisp text, cursor zoom, fullscreen, 2x PNG export)
  var GLO_GRAPH = { cap: 40, zoom: 1, tx: 24, ty: 24, cluster: "", fs: false };
  function renderGloGraph(host, shown) {
    var card = el("div", "ws-card ws-ggraph-card" + (GLO_GRAPH.fs ? " fullscreen" : ""));
    host.appendChild(card);

    var bar = el("div", "ws-ggraph-bar");
    var cMap;
    if (IDX.data && IDX.data.gloClusterCounts && shown.length === IDX.data.terms.length) {
      cMap = IDX.data.gloClusterCounts;
    } else {
      cMap = {};
      shown.forEach(function (x) { var c = gloClusterOf(x).name; cMap[c] = (cMap[c] || 0) + 1; });
    }
    var clSel = selectOf([["", "Tất cả nhóm (" + fmt(shown.length) + ")"]].concat(Object.keys(cMap).sort(function (a, b) { return cMap[b] - cMap[a]; }).map(function (k) { return [k, k + " (" + fmt(cMap[k]) + ")"]; })), GLO_GRAPH.cluster, "ws-select sm");
    clSel.addEventListener("change", function () { GLO_GRAPH.cluster = clSel.value; drawGraph(); });
    bar.appendChild(clSel);
    var capSel = selectOf([["30", "Tối đa 30 nút"], ["40", "Tối đa 40 nút"], ["80", "Tối đa 80 nút"], ["120", "Tối đa 120 nút"]], String(GLO_GRAPH.cap), "ws-select sm");
    capSel.addEventListener("change", function () { GLO_GRAPH.cap = +capSel.value; drawGraph(); });
    bar.appendChild(capSel);

    var zoomGrp = el("div", "ws-ggraph-zgrp");
    var btnZoomOut = btn("ws-btn sm", "－", function () { zoomCenter(1 / 1.25); }, "Thu nhỏ");
    var btnZoomPct = btn("ws-btn sm ws-ggraph-pct", "100%", function () { focusActive(1); }, "Đưa về 100% rõ nét");
    var btnZoomIn = btn("ws-btn sm", "＋", function () { zoomCenter(1.25); }, "Phóng to");
    zoomGrp.appendChild(btnZoomOut);
    zoomGrp.appendChild(btnZoomPct);
    zoomGrp.appendChild(btnZoomIn);
    bar.appendChild(zoomGrp);

    bar.appendChild(btn("ws-btn sm", "Vừa khung", function () { fitAll(); }, "Thu gọn toàn bộ đồ thị vừa khung"));
    bar.appendChild(btn("ws-btn sm", "Tập trung", function () { focusActive(1); }, "Căn giữa nút đang chọn ở cỡ chữ rõ nét 100%"));
    bar.appendChild(el("span", "sp"));
    var fsBtn = btn("ws-btn sm", GLO_GRAPH.fs ? "Thu gọn" : "Toàn màn hình", function () {
      GLO_GRAPH.fs = !GLO_GRAPH.fs;
      card.classList.toggle("fullscreen", GLO_GRAPH.fs);
      fsBtn.textContent = GLO_GRAPH.fs ? "Thu gọn" : "Toàn màn hình";
      requestAnimationFrame(function () { if (GLO_GRAPH._fitOrFocus) GLO_GRAPH._fitOrFocus(true); });
    }, "Mở rộng hoặc thu gọn đồ thị toàn màn hình (Esc để thoát)");
    bar.appendChild(fsBtn);
    bar.appendChild(ibtn("ws-btn sm", P.download, "Xuất PNG", function () {
      exportSvgPng(svgEl, "do-thi-thuat-ngu.png", GLO_GRAPH._bounds);
    }));
    card.appendChild(bar);

    var body = el("div", "ws-ggraph-body");
    var stage = el("div", "ws-ggraph-stage");
    var side = el("div", "ws-ggraph-side");
    body.appendChild(stage);
    body.appendChild(side);
    card.appendChild(body);
    GL.det = side;

    var NS = "http://www.w3.org/2000/svg";
    var svgEl = document.createElementNS(NS, "svg");
    svgEl.setAttribute("class", "ws-ggraph-svg");
    var vp = document.createElementNS(NS, "g");
    svgEl.appendChild(vp);
    stage.appendChild(svgEl);

    // Floating crisp hover tooltip for full Vietnamese term name & KPI code
    var tip = el("div", "ws-ggraph-tip");
    stage.appendChild(tip);

    var legend = el("div", "ws-ggraph-legend");
    [["#2563eb", "Lĩnh vực / Nhóm"], ["#16a34a", "Đã công bố"], ["#d97706", "Chờ duyệt"], ["#64748b", "Nháp"], ["#9333ea", "Liên quan (đứt nét)"]].forEach(function (lg) {
      var s = el("span");
      var ii = el("i"); ii.style.background = lg[0]; s.appendChild(ii);
      s.appendChild(document.createTextNode(lg[1]));
      legend.appendChild(s);
    });
    stage.appendChild(legend);

    var setTransform = function (z, x, y) {
      GLO_GRAPH.zoom = Math.max(0.25, Math.min(3.5, z));
      GLO_GRAPH.tx = x; GLO_GRAPH.ty = y;
      vp.setAttribute("transform", "translate(" + GLO_GRAPH.tx.toFixed(1) + "," + GLO_GRAPH.ty.toFixed(1) + ") scale(" + GLO_GRAPH.zoom.toFixed(4) + ")");
      btnZoomPct.textContent = Math.round(GLO_GRAPH.zoom * 100) + "%";
    };
    var zoomAt = function (factor, cx, cy) {
      var oldZ = GLO_GRAPH.zoom;
      var nextZ = Math.max(0.25, Math.min(3.5, oldZ * factor));
      var ratio = nextZ / oldZ;
      setTransform(nextZ, cx - (cx - GLO_GRAPH.tx) * ratio, cy - (cy - GLO_GRAPH.ty) * ratio);
    };
    var zoomCenter = function (factor) {
      var r = stage.getBoundingClientRect();
      zoomAt(factor, (r.width || 720) / 2, (r.height || 460) / 2);
    };
    var fitAll = function () {
      var b = GLO_GRAPH._bounds || { minX: 0, minY: 0, w: 960, h: 520 };
      var r = stage.getBoundingClientRect();
      var sw = r.width || 720, sh = r.height || 460, pad = 28;
      var k = Math.min((sw - pad * 2) / Math.max(b.w, 1), (sh - pad * 2) / Math.max(b.h, 1));
      k = Math.max(0.25, Math.min(1.15, k));
      var tx = (sw - b.w * k) / 2 - b.minX * k;
      var ty = (sh - b.h * k) / 2 - b.minY * k;
      setTransform(k, tx, ty);
    };
    var focusActive = function (targetZoom) {
      var r = stage.getBoundingClientRect();
      var sw = r.width || 720, sh = r.height || 460;
      var z = Math.max(0.9, Math.min(1.35, targetZoom || 1));
      var nd = GLO_GRAPH._byRid && st.gloRid ? GLO_GRAPH._byRid[st.gloRid] : null;
      if (nd) {
        setTransform(z, sw / 2 - nd.x * z, sh / 2 - nd.y * z);
      } else {
        var b = GLO_GRAPH._bounds || { minX: 0, minY: 0, w: 960, h: 520, focusX: 16, focusY: 20 };
        var fx = b.focusX != null ? b.focusX : b.minX;
        var tx = b.w * z <= sw - 36 ? (sw - b.w * z) / 2 - b.minX * z : 20 - fx * z;
        var ty = b.h * z <= sh - 56 ? (sh - b.h * z) / 2 - b.minY * z : 22 - b.minY * z;
        setTransform(z, tx, ty);
      }
    };
    GLO_GRAPH._fitOrFocus = function (keepScale) {
      var b = GLO_GRAPH._bounds || { minX: 0, minY: 0, w: 960, h: 520 };
      var r = stage.getBoundingClientRect();
      var sw = r.width || 720, sh = r.height || 460, pad = 24;
      var fk = Math.min((sw - pad * 2) / Math.max(b.w, 1), (sh - pad * 2) / Math.max(b.h, 1));
      if (keepScale) { focusActive(GLO_GRAPH.zoom); return; }
      if (fk >= 0.92) fitAll();
      else focusActive(1);
    };

    var drag = null, rafPan = 0;
    if (GLO_GRAPH._onMove) window.removeEventListener("mousemove", GLO_GRAPH._onMove);
    if (GLO_GRAPH._onUp) window.removeEventListener("mouseup", GLO_GRAPH._onUp);
    if (GLO_GRAPH._onKey) window.removeEventListener("keydown", GLO_GRAPH._onKey);
    if (GLO_GRAPH._themeObs) { GLO_GRAPH._themeObs.disconnect(); GLO_GRAPH._themeObs = null; }
    GLO_GRAPH._onMove = function (e) {
      if (!drag) return;
      var nx = drag.tx + (e.clientX - drag.x), ny = drag.ty + (e.clientY - drag.y);
      GLO_GRAPH.tx = nx; GLO_GRAPH.ty = ny;
      if (!rafPan) rafPan = requestAnimationFrame(function () { rafPan = 0; setTransform(GLO_GRAPH.zoom, GLO_GRAPH.tx, GLO_GRAPH.ty); });
    };
    GLO_GRAPH._onUp = function () { drag = null; };
    GLO_GRAPH._onKey = function (e) {
      if (e.key === "Escape" && GLO_GRAPH.fs) {
        GLO_GRAPH.fs = false;
        card.classList.remove("fullscreen");
        fsBtn.textContent = "Toàn màn hình";
      }
    };
    stage.addEventListener("mousedown", function (e) {
      if (e.target.closest("g.g-node") || e.target.closest(".ws-ggraph-legend")) return;
      drag = { x: e.clientX, y: e.clientY, tx: GLO_GRAPH.tx, ty: GLO_GRAPH.ty };
    });
    window.addEventListener("mousemove", GLO_GRAPH._onMove);
    window.addEventListener("mouseup", GLO_GRAPH._onUp);
    window.addEventListener("keydown", GLO_GRAPH._onKey);
    stage.addEventListener("wheel", function (e) {
      e.preventDefault();
      var r = stage.getBoundingClientRect();
      zoomAt(e.deltaY < 0 ? 1.14 : 1 / 1.14, e.clientX - r.left, e.clientY - r.top);
    }, { passive: false });
    if (window.MutationObserver) {
      GLO_GRAPH._themeObs = new MutationObserver(function () { if (document.body.contains(stage)) drawGraph(); });
      GLO_GRAPH._themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    }

    var showTip = function (e, htmlTitle, htmlMeta, htmlDef) {
      tip.innerHTML = "";
      tip.appendChild(el("div", "t", htmlTitle));
      if (htmlMeta) tip.appendChild(el("div", "m", htmlMeta));
      if (htmlDef) tip.appendChild(el("div", "d", htmlDef));
      var sr = stage.getBoundingClientRect();
      var x = e.clientX - sr.left + 14;
      var y = e.clientY - sr.top + 14;
      tip.classList.add("show");
      var tw = tip.offsetWidth || 260, th = tip.offsetHeight || 72;
      if (x + tw > sr.width - 10) x = Math.max(10, e.clientX - sr.left - tw - 14);
      if (y + th > sr.height - 10) y = Math.max(10, e.clientY - sr.top - th - 14);
      tip.style.left = x + "px";
      tip.style.top = y + "px";
    };
    var hideTip = function () { tip.classList.remove("show"); };

    var drawGraph = function () {
      vp.innerHTML = "";
      hideTip();
      var subset = GLO_GRAPH.cluster ? shown.filter(function (x) { return gloClusterOf(x).name === GLO_GRAPH.cluster; }) : shown;
      subset = subset.slice(0, GLO_GRAPH.cap);
      if (!subset.length) {
        empty(side, "Không có nút hiển thị", "Thử chọn nhóm khác hoặc xóa bộ lọc.");
        return;
      }
      var isDark = document.documentElement.classList.contains("dark");
      var hubs = {};
      subset.forEach(function (t) {
        var c = gloClusterOf(t);
        if (!hubs[c.name]) hubs[c.name] = { name: c.name, color: c.color, terms: [] };
        hubs[c.name].terms.push(t);
      });
      var hubList = Object.keys(hubs).map(function (k) { return hubs[k]; }).sort(function (a, b) { return b.terms.length - a.terms.length; });

      // Crisp 1:1 CSS-pixel Left-to-Right Hierarchical Cluster Layout:
      // [Root] -> [Domain / KPI Hubs] -> [Generous 292x56 Term Cards — crystal-clear CSS-classed text at 100%!]
      var hubNodes = [], termNodes = [], byCode = {}, byRid = {}, bySub = {};
      var ROOT_X = 16, ROOT_W = 114, ROOT_H = 52;
      var HUB_W = 204, HUB_H = 54, HUB_X = ROOT_X + ROOT_W + 44 + HUB_W / 2;
      var NODE_W = 296, NODE_H = 56, ROW_GAP = 68, COL_GAP = 324, HUB_GAP = 42;
      var TERM_X0 = HUB_X + HUB_W / 2 + 54;
      var curY = 24;
      hubList.forEach(function (h) {
        var n = h.terms.length;
        var cols = n > 12 ? 3 : n > 5 ? 2 : 1;
        var rowsPerCol = Math.ceil(n / cols);
        var blockH = Math.max(HUB_H + 12, rowsPerCol * ROW_GAP - (ROW_GAP - NODE_H));
        var hy = curY + blockH / 2;
        hubNodes.push({ id: "h:" + h.name, name: h.name, color: h.color, count: n, x: HUB_X, y: hy });
        h.terms.forEach(function (t, ti) {
          var col = Math.floor(ti / rowsPerCol);
          var row = ti % rowsPerCol;
          var tx = TERM_X0 + col * COL_GAP + NODE_W / 2;
          var ty = curY + row * ROW_GAP + NODE_H / 2;
          var nd = { term: t, hubId: "h:" + h.name, hubName: h.name, hubX: HUB_X, hubY: hy, hubColor: h.color, x: tx, y: ty, col: col };
          termNodes.push(nd);
          byCode[t.code] = nd;
          byRid[t.rid] = nd;
          var sk = gloSubKeyOf(t);
          (bySub[sk] = bySub[sk] || []).push(nd);
        });
        curY += blockH + HUB_GAP;
      });
      var rootY = Math.max(56, (curY - HUB_GAP + 24) / 2);

      var maxX = TERM_X0 + NODE_W + 48;
      termNodes.forEach(function (p) { if (p.x + NODE_W / 2 + 48 > maxX) maxX = p.x + NODE_W / 2 + 48; });
      var maxY = Math.max(360, curY + 16);
      // FocusX aligns the first Domain Hub + Column 1 of Term cards completely inside the viewport!
      GLO_GRAPH._bounds = { minX: 0, minY: 0, w: Math.round(maxX), h: Math.round(maxY), focusX: HUB_X - HUB_W / 2 - 12 };
      GLO_GRAPH._byRid = byRid;

      var mk = function (tag, attrs, parent) {
        var e = document.createElementNS(NS, tag);
        Object.keys(attrs).forEach(function (k) { e.setAttribute(k, String(attrs[k])); });
        if (parent) parent.appendChild(e);
        return e;
      };
      var frag = document.createDocumentFragment();
      var gEdges = mk("g", { class: "g-edges" }, frag), gNodes = mk("g", { class: "g-nodes" }, frag);

      // Track elements for interactive hover/select focus highlighting
      var edgeEls = [], nodeElMap = {};
      var applyHighlight = function (focusIds) {
        var hasFocus = focusIds && Object.keys(focusIds).length > 0;
        Object.keys(nodeElMap).forEach(function (id) {
          nodeElMap[id].classList.toggle("dim", hasFocus && !focusIds[id]);
          nodeElMap[id].classList.toggle("hi", hasFocus && !!focusIds[id]);
        });
        edgeEls.forEach(function (ed) {
          var hot = hasFocus && focusIds[ed.a] && focusIds[ed.b];
          ed.el.classList.toggle("dim", hasFocus && !hot);
          ed.el.classList.toggle("hot", !!hot);
        });
      };

      // 0) Root -> Hub curved Bezier edges
      hubNodes.forEach(function (h) {
        var x1 = ROOT_X + ROOT_W, y1 = rootY, x2 = h.x - HUB_W / 2, y2 = h.y, mx = (x1 + x2) / 2;
        var pe = mk("path", { class: "g-edge", d: "M" + x1 + "," + y1 + " C" + mx + "," + y1 + " " + mx + "," + y2 + " " + x2 + "," + y2, fill: "none", stroke: isDark ? "#3b4f6e" : "#cbd5e1", "stroke-width": 1.8 }, gEdges);
        edgeEls.push({ el: pe, a: "__root__", b: h.id });
      });
      // 1) Hub -> Term curved Bezier edges
      termNodes.forEach(function (nd) {
        var x1 = nd.hubX + HUB_W / 2, y1 = nd.hubY, x2 = nd.x - NODE_W / 2, y2 = nd.y, mx = x1 + (x2 - x1) * 0.48;
        var pe = mk("path", { class: "g-edge", d: "M" + x1 + "," + y1 + " C" + mx + "," + y1 + " " + mx + "," + y2 + " " + x2 + "," + y2, fill: "none", stroke: isDark ? "#334766" : "#d0dae6", "stroke-width": 1.4 }, gEdges);
        edgeEls.push({ el: pe, a: nd.hubId, b: "t:" + nd.term.rid });
      });
      // 2) Purple dashed related edges (explicit GLOSSARY_RELATED + shared KPI family arcs)
      var relSeen = {}, relMap = {};
      var addRel = function (idA, idB) {
        (relMap[idA] = relMap[idA] || {})[idB] = 1;
        (relMap[idB] = relMap[idB] || {})[idA] = 1;
      };
      termNodes.forEach(function (nd) {
        String(nd.term.related || "").split(/[,;]+/).map(function (s) { return s.trim(); }).filter(Boolean).forEach(function (rc) {
          var target = byCode[rc];
          if (!target || target === nd) return;
          var ek = [nd.term.code, target.term.code].sort().join("|");
          if (relSeen[ek]) return;
          relSeen[ek] = 1;
          var cx = Math.max(nd.x, target.x) + NODE_W / 2 + 34;
          var pe = mk("path", { class: "g-edge g-rel", d: "M" + (nd.x + NODE_W / 2) + "," + nd.y + " Q" + cx + "," + ((nd.y + target.y) / 2) + " " + (target.x + NODE_W / 2) + "," + target.y, fill: "none", stroke: "#9333ea", "stroke-width": 1.8, "stroke-dasharray": "6 4", opacity: 0.9 }, gEdges);
          edgeEls.push({ el: pe, a: "t:" + nd.term.rid, b: "t:" + target.term.rid });
          addRel("t:" + nd.term.rid, "t:" + target.term.rid);
        });
      });
      Object.keys(bySub).forEach(function (sk) {
        var arr = bySub[sk];
        if (arr.length < 2 || arr.length > 5 || sk === "Khái niệm chung") return;
        for (var i = 0; i < arr.length - 1; i++) {
          var a = arr[i], b = arr[i + 1];
          if (a.col !== b.col) continue;
          var ax = a.x + NODE_W / 2, bx = b.x + NODE_W / 2, cpx = ax + 22;
          var pe = mk("path", { class: "g-edge g-rel", d: "M" + ax + "," + a.y + " Q" + cpx + "," + ((a.y + b.y) / 2) + " " + bx + "," + b.y, fill: "none", stroke: "#a855f7", "stroke-width": 1.35, "stroke-dasharray": "4 3", opacity: 0.58 }, gEdges);
          edgeEls.push({ el: pe, a: "t:" + a.term.rid, b: "t:" + b.term.rid });
          addRel("t:" + a.term.rid, "t:" + b.term.rid);
        }
      });

      // Root node
      var rg = mk("g", { class: "g-node" }, gNodes);
      nodeElMap["__root__"] = rg;
      mk("rect", { x: ROOT_X, y: rootY - ROOT_H / 2, width: ROOT_W, height: ROOT_H, rx: 13, fill: isDark ? "#1e3a5f" : "#0b5fae", stroke: isDark ? "#60a5fa" : "#ffffff", "stroke-width": 2 }, rg);
      var rt = mk("text", { class: "g-hub-t1", x: ROOT_X + ROOT_W / 2, y: rootY - 3, "text-anchor": "middle", fill: "#ffffff" }, rg);
      rt.textContent = "Thuật ngữ";
      var rs = mk("text", { class: "g-hub-t2", x: ROOT_X + ROOT_W / 2, y: rootY + 15, "text-anchor": "middle", fill: "rgba(255,255,255,.9)" }, rg);
      rs.textContent = fmt(subset.length) + " nút";

      // 3) Hub nodes
      hubNodes.forEach(function (h) {
        var g = mk("g", { class: "g-node", style: "cursor:pointer" }, gNodes);
        nodeElMap[h.id] = g;
        var lbl = h.name.length > 24 ? h.name.slice(0, 23) + "…" : h.name;
        mk("title", {}, g).textContent = h.name + " (" + fmt(h.count) + " thuật ngữ)";
        mk("rect", { x: h.x - HUB_W / 2, y: h.y - HUB_H / 2, width: HUB_W, height: HUB_H, rx: 12, fill: h.color, stroke: isDark ? "#0f172a" : "#ffffff", "stroke-width": 2 }, g);
        var tx = mk("text", { class: "g-hub-t1", x: h.x, y: h.y - 3, "text-anchor": "middle", fill: "#ffffff" }, g);
        tx.textContent = lbl;
        var sub = mk("text", { class: "g-hub-t2", x: h.x, y: h.y + 15, "text-anchor": "middle", fill: "rgba(255,255,255,.92)" }, g);
        sub.textContent = fmt(h.count) + " thuật ngữ";
        g.addEventListener("mouseenter", function (e) {
          var f = { __root__: 1 }; f[h.id] = 1;
          hubs[h.name].terms.forEach(function (t) { f["t:" + t.rid] = 1; });
          applyHighlight(f);
          showTip(e, h.name, fmt(h.count) + " thuật ngữ trong nhóm · Bấm để xem danh sách");
        });
        g.addEventListener("mousemove", function (e) { if (tip.classList.contains("show")) showTip(e, h.name, fmt(h.count) + " thuật ngữ trong nhóm · Bấm để xem danh sách"); });
        g.addEventListener("mouseleave", function () { applyHighlight(null); hideTip(); });
        g.addEventListener("click", function () {
          side.innerHTML = "";
          side.appendChild(el("h3", null, h.name));
          side.appendChild(el("p", "ws-muted", fmt(h.count) + " thuật ngữ đang hiển thị trong nhóm này."));
          var lst = el("div", "ws-list");
          hubs[h.name].terms.slice(0, 30).forEach(function (t) {
            lst.appendChild(rowItem(P.book, t.name, t.tech, gloChip(t.status), function () {
              st.gloRid = t.rid;
              paintSelection();
              termDetail(t.rid);
              focusActive(Math.max(GLO_GRAPH.zoom, 1));
            }, "k-term"));
          });
          side.appendChild(lst);
        });
      });

      // 4) Term nodes
      var termRects = {};
      var paintSelection = function () {
        termNodes.forEach(function (nd) {
          var t = nd.term;
          var stCol = t.status === "PUBLISH" ? "#16a34a" : t.status === "APPROVAL_PENDING" ? "#d97706" : "#64748b";
          var isSel = t.rid === st.gloRid;
          var rc = termRects[t.rid];
          if (!rc) return;
          rc.setAttribute("fill", isDark ? (isSel ? "#243a63" : "#162033") : (isSel ? "#f3eefe" : "#ffffff"));
          rc.setAttribute("stroke", isSel ? "#7c3aed" : stCol);
          rc.setAttribute("stroke-width", isSel ? "2.4" : "1.5");
        });
      };
      termNodes.forEach(function (nd) {
        var t = nd.term;
        var stCol = t.status === "PUBLISH" ? "#16a34a" : t.status === "APPROVAL_PENDING" ? "#d97706" : "#64748b";
        var isSel = t.rid === st.gloRid;
        var tid = "t:" + t.rid;
        var g = mk("g", { class: "g-node", style: "cursor:pointer" }, gNodes);
        nodeElMap[tid] = g;
        var lbl = t.name.length > 34 ? t.name.slice(0, 33) + "…" : t.name;
        var kpiStr = t.kpi ? (t.kpi.length > 24 ? t.kpi.slice(0, 23) + "…" : t.kpi) : "";
        var subText = t.code + (kpiStr ? " · " + kpiStr : "");
        mk("title", {}, g).textContent = t.name + "\n" + t.code + (t.kpi ? " · " + t.kpi : "") + (t.desc ? "\n" + t.desc : "");
        var rc = mk("rect", {
          x: nd.x - NODE_W / 2, y: nd.y - NODE_H / 2, width: NODE_W, height: NODE_H, rx: 10,
          fill: isDark ? (isSel ? "#243a63" : "#162033") : (isSel ? "#f3eefe" : "#ffffff"),
          stroke: isSel ? "#7c3aed" : stCol, "stroke-width": isSel ? 2.4 : 1.5
        }, g);
        termRects[t.rid] = rc;
        // Left color status dot + crisp CSS-classed typography (immune to global CSS font overrides!)
        mk("circle", { cx: nd.x - NODE_W / 2 + 14, cy: nd.y, r: 4.5, fill: stCol }, g);
        var tx = mk("text", { class: "g-t1", x: nd.x - NODE_W / 2 + 26, y: nd.y - 4, fill: isDark ? "#f1f5f9" : "#0f172a" }, g);
        tx.textContent = lbl;
        var cd = mk("text", { class: "g-t2", x: nd.x - NODE_W / 2 + 26, y: nd.y + 15, fill: isDark ? "#94a3b8" : "#64748b" }, g);
        cd.textContent = subText;
        var metaTip = t.code + (t.kpi ? " · " + t.kpi : "") + " · " + (GLO[t.status] || t.status || "");
        g.addEventListener("mouseenter", function (e) {
          var f = { __root__: 1 }; f[nd.hubId] = 1; f[tid] = 1;
          if (relMap[tid]) Object.keys(relMap[tid]).forEach(function (k) { f[k] = 1; });
          applyHighlight(f);
          showTip(e, t.name, metaTip, t.desc ? (t.desc.length > 140 ? t.desc.slice(0, 139) + "…" : t.desc) : "");
        });
        g.addEventListener("mousemove", function (e) { if (tip.classList.contains("show")) showTip(e, t.name, metaTip, t.desc ? (t.desc.length > 140 ? t.desc.slice(0, 139) + "…" : t.desc) : ""); });
        g.addEventListener("mouseleave", function () { applyHighlight(null); hideTip(); });
        g.addEventListener("click", function () {
          st.gloRid = t.rid;
          paintSelection();
          termDetail(t.rid);
        });
      });

      vp.appendChild(frag);
      // Set crisp readable camera once DOM layout settles
      requestAnimationFrame(function () { GLO_GRAPH._fitOrFocus(false); });
      if (st.gloRid) termDetail(st.gloRid);
      else empty(side, "Đồ thị quan hệ thuật ngữ", "Kéo để di chuyển, cuộn chuột để phóng to/thu nhỏ. Bấm vào một lĩnh vực hoặc thuật ngữ để xem chi tiết.");
    };
    drawGraph();
  }
  function exportSvgPng(svgEl, filename, bounds) {
    try {
      var b = bounds || { minX: 0, minY: 0, w: 1400, h: 900 };
      var clone = svgEl.cloneNode(true);
      clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
      clone.setAttribute("viewBox", b.minX + " " + b.minY + " " + b.w + " " + b.h);
      clone.setAttribute("width", String(b.w));
      clone.setAttribute("height", String(b.h));
      var stEl = document.createElementNS("http://www.w3.org/2000/svg", "style");
      stEl.textContent = 'text.g-hub-t1{font:700 13.5px "Segoe UI",Arial,sans-serif}text.g-hub-t2{font:500 11.5px "Segoe UI",Arial,sans-serif}text.g-t1{font:600 13px "Segoe UI",Arial,sans-serif}text.g-t2{font:400 11.5px Consolas,monospace}';
      clone.insertBefore(stEl, clone.firstChild);
      var g0 = clone.querySelector("g");
      if (g0) g0.removeAttribute("transform");
      var xml = new XMLSerializer().serializeToString(clone);
      var blob = new Blob([xml], { type: "image/svg+xml;charset=utf-8" });
      var url = URL.createObjectURL(blob);
      var img = new Image();
      img.onload = function () {
        var scale = Math.min(2, Math.max(1.25, 2400 / Math.max(b.w, 1)));
        var cv = document.createElement("canvas");
        cv.width = Math.min(4096, Math.round(b.w * scale));
        cv.height = Math.min(4096, Math.round(b.h * scale));
        var ctx = cv.getContext("2d");
        ctx.fillStyle = document.documentElement.classList.contains("dark") ? "#0c1424" : "#ffffff";
        ctx.fillRect(0, 0, cv.width, cv.height);
        ctx.drawImage(img, 0, 0, cv.width, cv.height);
        URL.revokeObjectURL(url);
        var a = el("a");
        a.href = cv.toDataURL("image/png");
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        setTimeout(function () { a.remove(); }, 400);
        toast("ok", "Đã xuất ảnh PNG", filename);
      };
      img.src = url;
    } catch (e) { toast("error", "Không xuất được ảnh", e.message); }
  }

  // ---- Domain Manager Modal (reads live DATA_DOMAIN_TAXONOMY + proposes new domains)
  function domainManagerModal() {
    modal("Quản lý Domain / Lĩnh vực nghiệp vụ", function (body, close) {
      body.appendChild(el("p", "ws-muted", "Danh mục phân cấp lĩnh vực nghiệp vụ và các chuyên đề dùng để phân nhóm thuật ngữ và tài sản dữ liệu."));
      var topActs = el("div", "ws-acts left");
      topActs.style.margin = "4px 0 12px";
      var addBtn = ibtn("ws-btn pri sm", P.plus, "Đề xuất thêm domain", function () {
        addForm.style.display = addForm.style.display === "none" ? "" : "none";
      });
      topActs.appendChild(addBtn);
      body.appendChild(topActs);

      var addForm = el("div", "ws-form inner");
      addForm.style.display = "none";
      addForm.style.marginBottom = "12px";
      var dName = el("input", "ws-input"); dName.placeholder = "Ví dụ: Khách hàng doanh nghiệp";
      var dParent = selectOf([["", "(Cấp cao nhất)"]], "");
      var dOwner = el("input", "ws-input"); dOwner.placeholder = "Ví dụ: VNPT087";
      var dDesc = el("input", "ws-input"); dDesc.placeholder = "Mô tả ngắn phạm vi lĩnh vực";
      var dWhy = el("input", "ws-input"); dWhy.placeholder = "Lý do đề xuất (ít nhất 5 ký tự)";
      fieldOf(addForm, "Tên lĩnh vực *", dName);
      fieldOf(addForm, "Lĩnh vực cha", dParent);
      fieldOf(addForm, "Đơn vị sở hữu", dOwner);
      fieldOf(addForm, "Mô tả", dDesc);
      fieldOf(addForm, "Lý do cho người duyệt *", dWhy, null, true);
      var saveD = ibtn("ws-btn pri sm", P.send, "Gửi đề xuất domain", function () {
        if (dName.value.trim().length < 2) { toast("warn", "Thiếu tên domain", "Nhập tên lĩnh vực (ít nhất 2 ký tự)."); dName.focus(); return; }
        if (dWhy.value.trim().length < 5) { toast("warn", "Thiếu lý do", "Nhập lý do (ít nhất 5 ký tự)."); dWhy.focus(); return; }
        saveD.disabled = true;
        var vals = { HIERARCHY_TYPE: "DOMAIN", HIERARCHY_NAME: dName.value.trim() };
        if (dParent.value) vals.HIERARCHY_PARENT = dParent.value;
        if (dOwner.value.trim()) vals.DATAOWNER_USER = dOwner.value.trim();
        if (dDesc.value.trim()) vals.HIERARCHY_DESC = dDesc.value.trim();
        propose("DATA_DOMAIN_TAXONOMY", { inserts: [{ values: vals }], text: dWhy.value.trim() }, "Thêm lĩnh vực " + vals.HIERARCHY_NAME)
          .then(function () { addForm.style.display = "none"; saveD.disabled = false; loadDomains(); })
          .catch(function (e) { saveD.disabled = false; toast("error", "Không gửi được", e.message); });
      });
      var afWrap = el("div", "ws-field full"); afWrap.appendChild(saveD); addForm.appendChild(afWrap);
      body.appendChild(addForm);

      var host = el("div");
      body.appendChild(host);
      var loadDomains = function () {
        skel(host, 4, "row");
        call("rows", { table: "DATA_DOMAIN_TAXONOMY", page: 1, size: 100 }).then(function (r) {
          host.innerHTML = "";
          var rows = r.rows || [];
          dParent.innerHTML = "";
          [["", "(Cấp cao nhất)"]].concat(rows.map(function (x) { return [x.HIERARCHY_CODE, (x.HIERARCHY_NAME || x.HIERARCHY_CODE) + " (" + x.HIERARCHY_CODE + ")"]; })).forEach(function (o) {
            var op = el("option", null, o[1]); op.value = o[0]; dParent.appendChild(op);
          });
          if (!rows.length) { empty(host, "Chưa có domain nào", "Bấm Đề xuất thêm domain để tạo phân cấp đầu tiên."); return; }
          // Build indented parent -> child tree
          var byP = {};
          rows.forEach(function (x) { var p = x.HIERARCHY_PARENT || "__root__"; (byP[p] = byP[p] || []).push(x); });
          var flat = [];
          var walk = function (p, depth) {
            (byP[p] || []).sort(function (a, b) { return String(a.HIERARCHY_NAME || "").localeCompare(String(b.HIERARCHY_NAME || ""), "vi"); }).forEach(function (x) {
              flat.push({ x: x, depth: depth });
              walk(x.HIERARCHY_CODE, depth + 1);
            });
          };
          walk("__root__", 0);
          host.appendChild(tableOf(["Tên lĩnh vực", "Mã tự sinh", "Đơn vị sở hữu", "Mô tả"], flat.map(function (it) {
            var nm = el("span", null, (it.depth ? "└ ".repeat(1) : "") + (it.x.HIERARCHY_NAME || "—"));
            if (it.depth) nm.style.paddingLeft = (it.depth * 18) + "px";
            return [nm, { mono: it.x.HIERARCHY_CODE || "—" }, it.x.DATAOWNER_USER || "—", it.x.HIERARCHY_DESC || "—"];
          })));
        }).catch(function () {
          // Non-admin role without table access: show Chuyên đề derived from glossary index
          host.innerHTML = "";
          var reports = (IDX.data && IDX.data.gloReportCounts) || {};
          host.appendChild(tableOf(["Chuyên đề / Lĩnh vực", "Số thuật ngữ", ""], Object.keys(reports).sort(function (a, b) { return reports[b] - reports[a]; }).map(function (k) {
            return [gloReportName(k), fmt(reports[k]), btn("ws-btn sm", "Lọc xem", function () { st.gloGroup = k; if (GL.grpSel) GL.grpSel.value = k; close(); renderGlo(); })];
          })));
        });
      };
      loadDomains();
    }, true);
  }

  // ---- Excel / CSV Import & Export Modal (uses bundled window.XLSX, dry-run validation + error CSV)
  function glossaryExcelModal() {
    modal("Nhập / Xuất thuật ngữ (Excel / CSV)", function (body, close) {
      var bar = el("div", "ws-acts left");
      bar.style.margin = "0 0 12px";
      bar.appendChild(ibtn("ws-btn", P.download, "Tải file mẫu (.xlsx)", function () {
        if (!window.XLSX) { toast("error", "Thiếu thư viện Excel", "Không tìm thấy bộ xử lý XLSX."); return; }
        var wb = window.XLSX.utils.book_new();
        var sample = [
          ["GLOSSARY_NAME", "GLOSSARY_DESC", "GLOSSARY_FORMULA", "BUSINESS_CONTEXT", "GLOSSARY_ACRONYMS", "GLOSSARY_TYPE", "KPI_CODE", "REPORT_NAME", "GLOSSARY_RELATED", "BUSINESS_STEWARD", "DATA_OWNER", "MYSTATUS"],
          ["Doanh thu di động trả trước", "Tổng doanh thu phát sinh từ thuê bao di động trả trước trong kỳ báo cáo", "SUM(DOANH_THU_GOI + DOANH_THU_TIEU_DUNG)", "Phục vụ báo cáo điều hành kinh doanh tháng", "DT_DDTT", "PRIMARY", "DT_DDTT_THANG", "CD8", "", "MINHK", "VNPT087", "DRAFT"]
        ];
        window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.aoa_to_sheet(sample), "ThuatNgu");
        var guide = [
          ["Cột", "Bắt buộc", "Ghi chú"],
          ["GLOSSARY_NAME", "Có", "Tên thuật ngữ nghiệp vụ (2–255 ký tự)"],
          ["GLOSSARY_DESC", "Có", "Định nghĩa đầy đủ (tối thiểu 5 ký tự)"],
          ["GLOSSARY_FORMULA", "Không", "Công thức tính toán (nếu là chỉ tiêu KPI)"],
          ["GLOSSARY_TYPE", "Không", "PRIMARY (Sơ cấp) hoặc SECONDARY (Thứ cấp)"],
          ["KPI_CODE", "Không", "Mã chỉ tiêu KPI (chữ in hoa, số, _)"],
          ["REPORT_NAME", "Không", "Chuyên đề (ví dụ: CD8, CD0, CD7)"],
          ["MYSTATUS", "Không", "DRAFT / PLAN / APPROVAL_PENDING / PUBLISH_PENDING / PUBLISH (mặc định DRAFT)"],
          ["GLOSSARY_CODE", "Tự sinh", "KHÔNG cần nhập — hệ thống tự sinh mã BGxxxxxx sau khi duyệt"]
        ];
        window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.aoa_to_sheet(guide), "HuongDan");
        window.XLSX.writeFile(wb, "mau-nhap-thuat-ngu-datagov.xlsx");
        toast("ok", "Đã tải file mẫu", "mau-nhap-thuat-ngu-datagov.xlsx");
      }));
      bar.appendChild(ibtn("ws-btn", P.download, "Xuất Excel (.xlsx)", function () {
        if (!IDX.data) return;
        var list = filteredGlossaryTerms(true);
        exportData({
          format: "xlsx", filename: "thuat-ngu-nghiep-vu", sheetName: "ThuatNgu",
          columns: ["Mã thuật ngữ", "Tên thuật ngữ", "Mã KPI", "Định nghĩa", "Chuyên đề", "Loại", "Quản lý nghiệp vụ", "Trạng thái"],
          rows: list.map(function (x) { return [x.code, x.name, x.kpi || "", x.desc || "", x.domain || "", x.type === "PRIMARY" ? "Sơ cấp" : x.type === "SECONDARY" ? "Thứ cấp" : (x.type || ""), x.steward || "", GLO[x.status] || x.status || ""]; })
        });
      }));
      bar.appendChild(ibtn("ws-btn", P.download, "Xuất CSV (.csv)", function () {
        if (!IDX.data) return;
        var list = filteredGlossaryTerms(true);
        exportData({
          format: "csv", filename: "thuat-ngu-nghiep-vu",
          columns: ["Mã thuật ngữ", "Tên thuật ngữ", "Mã KPI", "Định nghĩa", "Chuyên đề", "Loại", "Quản lý nghiệp vụ", "Trạng thái"],
          rows: list.map(function (x) { return [x.code, x.name, x.kpi || "", x.desc || "", x.domain || "", x.type === "PRIMARY" ? "Sơ cấp" : x.type === "SECONDARY" ? "Thứ cấp" : (x.type || ""), x.steward || "", GLO[x.status] || x.status || ""]; })
        });
      }));
      body.appendChild(bar);

      var dz = el("label", "ws-dropzone");
      dz.style.display = "block";
      var finp = el("input");
      finp.type = "file";
      finp.accept = ".xlsx,.xls,.csv";
      finp.style.display = "none";
      dz.appendChild(finp);
      dz.appendChild(el("div", null, "Kéo thả hoặc bấm để chọn file Excel (.xlsx) / CSV (.csv)"));
      dz.appendChild(el("div", "ws-muted small", "Tự nhận diện tiêu đề tiếng Việt/Anh, chuyển đổi nhãn (Sơ cấp/Thứ cấp, Nháp/Đã công bố), kiểm tra trùng và xem trước từng dòng trước khi gửi duyệt."));
      body.appendChild(dz);

      var dupWrap = el("label", "ws-inline-chk");
      dupWrap.style.marginTop = "8px";
      var skipDupCb = el("input"); skipDupCb.type = "checkbox"; skipDupCb.checked = true;
      dupWrap.appendChild(skipDupCb);
      dupWrap.appendChild(el("span", null, "Tự động bỏ qua các dòng trùng tên hoặc trùng mã KPI đã có trên hệ thống"));
      body.appendChild(dupWrap);

      var previewHost = el("div");
      body.appendChild(previewHost);
      var parsedValid = [], parsedErrors = [], parsedSkipped = [], lastFile = null;

      var HEADER_MAP = {
        "glossary_name": "GLOSSARY_NAME", "ten thuat ngu": "GLOSSARY_NAME", "name": "GLOSSARY_NAME",
        "glossary_desc": "GLOSSARY_DESC", "dinh nghia": "GLOSSARY_DESC", "mo ta": "GLOSSARY_DESC", "description": "GLOSSARY_DESC",
        "glossary_formula": "GLOSSARY_FORMULA", "cong thuc": "GLOSSARY_FORMULA", "cong thuc tinh": "GLOSSARY_FORMULA",
        "business_context": "BUSINESS_CONTEXT", "boi canh nghiep vu": "BUSINESS_CONTEXT",
        "glossary_acronyms": "GLOSSARY_ACRONYMS", "ten viet tat": "GLOSSARY_ACRONYMS", "viet tat": "GLOSSARY_ACRONYMS",
        "glossary_type": "GLOSSARY_TYPE", "loai": "GLOSSARY_TYPE", "loai thuat ngu": "GLOSSARY_TYPE",
        "kpi_code": "KPI_CODE", "ma kpi": "KPI_CODE",
        "report_name": "REPORT_NAME", "chuyen de": "REPORT_NAME", "domain": "REPORT_NAME", "linh vuc": "REPORT_NAME",
        "glossary_related": "GLOSSARY_RELATED", "thuat ngu lien quan": "GLOSSARY_RELATED",
        "business_steward": "BUSINESS_STEWARD", "quan ly nghiep vu": "BUSINESS_STEWARD",
        "data_owner": "DATA_OWNER", "don vi quan ly": "DATA_OWNER", "don vi": "DATA_OWNER",
        "mystatus": "MYSTATUS", "trang thai": "MYSTATUS"
      };
      var TYPE_NORM = { "primary": "PRIMARY", "so cap": "PRIMARY", "secondary": "SECONDARY", "thu cap": "SECONDARY" };
      var STATUS_NORM = {
        "draft": "DRAFT", "nhap": "DRAFT", "ban nhap": "DRAFT",
        "plan": "PLAN", "ke hoach": "PLAN",
        "approval_pending": "APPROVAL_PENDING", "cho phe duyet": "APPROVAL_PENDING", "cho duyet": "APPROVAL_PENDING",
        "approved": "APPROVED", "da phe duyet": "APPROVED", "phe duyet": "APPROVED",
        "publish_pending": "PUBLISH_PENDING", "cho cong bo": "PUBLISH_PENDING",
        "publish": "PUBLISH", "da cong bo": "PUBLISH", "cong bo": "PUBLISH",
        "approval_reject": "APPROVAL_REJECT", "tu choi phe duyet": "APPROVAL_REJECT",
        "publish_reject": "PUBLISH_REJECT", "tu choi cong bo": "PUBLISH_REJECT",
        "delete_pending": "DELETE_PENDING", "cho xoa": "DELETE_PENDING",
        "delete_reject": "DELETE_REJECT", "tu choi xoa": "DELETE_REJECT",
        "delete": "DELETE", "da xoa": "DELETE"
      };
      function parseFile(file) {
        if (!file || !window.XLSX) return;
        lastFile = file;
        var reader = new FileReader();
        reader.onload = function (ev) {
          try {
            var buf = new Uint8Array(ev.target.result);
            var wb;
            if (/\.csv$/i.test(file.name)) {
              var txt = new TextDecoder("utf-8").decode(buf).replace(/^\uFEFF/, "");
              wb = window.XLSX.read(txt, { type: "string", raw: false });
            } else {
              wb = window.XLSX.read(buf, { type: "array" });
            }
            var ws = wb.Sheets[wb.SheetNames[0]];
            var raw = window.XLSX.utils.sheet_to_json(ws, { defval: "" });
            var existingNames = {}, existingKpis = {};
            (IDX.data ? IDX.data.terms : []).forEach(function (t) {
              existingNames[fold(t.name)] = t.code;
              if (t.kpi) existingKpis[String(t.kpi).toUpperCase()] = t.code;
            });
            var seenInFile = {};
            parsedValid = []; parsedErrors = []; parsedSkipped = [];
            raw.forEach(function (row, idx) {
              var obj = {};
              Object.keys(row).forEach(function (k) {
                var nk = HEADER_MAP[fold(k).replace(/[*()]/g, "").trim()];
                if (nk) obj[nk] = String(row[k] == null ? "" : row[k]).trim();
              });
              if (!Object.keys(obj).some(function (k) { return obj[k]; })) return; // skip completely blank rows
              var errs = [], warns = [];
              if (!obj.GLOSSARY_NAME || obj.GLOSSARY_NAME.length < 2) errs.push("Thiếu Tên thuật ngữ");
              if (obj.GLOSSARY_NAME && obj.GLOSSARY_NAME.length > 255) errs.push("Tên vượt 255 ký tự");
              if (!obj.GLOSSARY_DESC || obj.GLOSSARY_DESC.length < 5) errs.push("Thiếu Định nghĩa (≥5 ký tự)");
              if (obj.GLOSSARY_TYPE) {
                var nt = TYPE_NORM[fold(obj.GLOSSARY_TYPE)];
                if (!nt) errs.push("Loại chỉ nhận Sơ cấp (PRIMARY) hoặc Thứ cấp (SECONDARY)");
                else obj.GLOSSARY_TYPE = nt;
              }
              if (obj.KPI_CODE && !/^[A-Za-z0-9_.\-]{2,80}$/.test(obj.KPI_CODE)) errs.push("Mã KPI chứa ký tự không hợp lệ");
              if (obj.MYSTATUS) {
                var ns = STATUS_NORM[fold(obj.MYSTATUS)] || (GLO[obj.MYSTATUS.toUpperCase()] ? obj.MYSTATUS.toUpperCase() : "");
                if (!ns) errs.push("Trạng thái không hợp lệ: " + obj.MYSTATUS);
                else obj.MYSTATUS = ns;
              } else obj.MYSTATUS = "DRAFT";
              var fn = fold(obj.GLOSSARY_NAME || "");
              if (fn && seenInFile[fn]) errs.push("Trùng tên trong file (dòng " + seenInFile[fn] + ")");
              if (fn) seenInFile[fn] = idx + 2;
              var dupHit = false;
              if (fn && existingNames[fn]) { warns.push("Tên đã tồn tại (" + existingNames[fn] + ")"); dupHit = true; }
              if (obj.KPI_CODE && existingKpis[obj.KPI_CODE.toUpperCase()]) { warns.push("Mã KPI đã dùng (" + existingKpis[obj.KPI_CODE.toUpperCase()] + ")"); dupHit = true; }
              var rec = { rowNo: idx + 2, values: obj, errs: errs, warns: warns, dup: dupHit };
              if (errs.length) parsedErrors.push(rec);
              else if (dupHit && skipDupCb.checked) parsedSkipped.push(rec);
              else parsedValid.push(rec);
            });
            renderPreview(file.name);
          } catch (e) { toast("error", "Không đọc được file", e.message); }
        };
        reader.readAsArrayBuffer(file);
      }
      finp.addEventListener("change", function () { parseFile(finp.files && finp.files[0]); });
      skipDupCb.addEventListener("change", function () { if (lastFile) parseFile(lastFile); });
      dz.addEventListener("dragover", function (e) { e.preventDefault(); dz.classList.add("drag"); });
      dz.addEventListener("dragleave", function () { dz.classList.remove("drag"); });
      dz.addEventListener("drop", function (e) {
        e.preventDefault(); dz.classList.remove("drag");
        if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) parseFile(e.dataTransfer.files[0]);
      });

      var renderPreview = function (fname) {
        previewHost.innerHTML = "";
        var stats = el("div", "ws-imp-stats");
        stats.appendChild(chip("File: " + fname, "mute"));
        stats.appendChild(chip("Hợp lệ (sẽ nhập): " + parsedValid.length, "ok"));
        if (parsedSkipped.length) stats.appendChild(chip("Bỏ qua trùng: " + parsedSkipped.length, "warn"));
        if (parsedErrors.length) stats.appendChild(chip("Lỗi cần sửa: " + parsedErrors.length, "bad"));
        previewHost.appendChild(stats);
        var all = parsedErrors.concat(parsedSkipped, parsedValid).slice(0, 60);
        if (all.length) {
          var tb = tableOf(["Dòng", "Tên thuật ngữ", "Mã KPI", "Chuyên đề", "Kiểm tra"], all.map(function (r) {
            var stNode = r.errs.length ? chip(r.errs.join("; "), "bad") : (r.dup && skipDupCb.checked ? chip("Bỏ qua · " + r.warns.join("; "), "mute") : (r.warns.length ? chip("Hợp lệ · " + r.warns.join("; "), "warn") : chip("Hợp lệ", "ok")));
            return [String(r.rowNo), r.values.GLOSSARY_NAME || "—", { mono: r.values.KPI_CODE || "—" }, r.values.REPORT_NAME || "—", stNode];
          }));
          previewHost.appendChild(tb);
        }
        var why = el("textarea", "ws-input");
        why.rows = 2;
        why.placeholder = "Lý do / căn cứ nhập hàng loạt từ file " + fname;
        why.value = "Nhập hàng loạt thuật ngữ từ file " + fname;
        previewHost.appendChild(why);
        var acts = el("div", "ws-acts");
        if (parsedErrors.length) {
          acts.appendChild(ibtn("ws-btn", P.download, "Tải dòng lỗi (.xlsx)", function () {
            exportData({
              format: "xlsx", filename: "dong-loi-nhap-thuat-ngu", sheetName: "DongLoi",
              columns: ["Dòng", "Tên thuật ngữ", "Mã KPI", "Chuyên đề", "Lỗi cần sửa"],
              rows: parsedErrors.map(function (r) { return [r.rowNo, r.values.GLOSSARY_NAME || "", r.values.KPI_CODE || "", r.values.REPORT_NAME || "", r.errs.join("; ")]; })
            });
          }));
        }
        acts.appendChild(btn("ws-btn", "Đóng", close));
        var goBtn = ibtn("ws-btn pri", P.send, "Gửi đề xuất nhập " + parsedValid.length + " thuật ngữ", function () {
          if (!parsedValid.length) return;
          goBtn.disabled = true;
          // Chunk by 150 rows (server limit 200 per proposal)
          var chunks = [];
          for (var i = 0; i < parsedValid.length; i += 150) chunks.push(parsedValid.slice(i, i + 150));
          chunks.reduce(function (p, ch, ci) {
            return p.then(function () {
              return proposeTerm({ inserts: ch.map(function (r) { return { values: r.values }; }), text: why.value.trim() + (chunks.length > 1 ? " (lô " + (ci + 1) + "/" + chunks.length + ")" : "") });
            });
          }, Promise.resolve()).then(function () { close(); }).catch(function (e) { goBtn.disabled = false; toast("error", "Nhập thất bại", e.message); });
        });
        goBtn.disabled = !parsedValid.length;
        acts.appendChild(goBtn);
        previewHost.appendChild(acts);
      };
    }, true);
  }

  function renderTermPanel(det, x) {
    det.innerHTML = "";
    var h = el("div", "ws-term-h");
    var l = el("div");
    l.appendChild(el("h2", null, x.GLOSSARY_NAME || x.GLOSSARY_CODE));
    var metaRow = el("div", "ws-chips");
    metaRow.style.marginTop = "6px";
    if (x.GLOSSARY_CODE) {
      var codeBtn = btn("ws-tech", x.GLOSSARY_CODE, function () { copy(x.GLOSSARY_CODE, "Mã thuật ngữ " + x.GLOSSARY_CODE); }, "Mã tự động sinh bởi hệ thống — bấm để sao chép");
      codeBtn.style.marginTop = "0";
      metaRow.appendChild(codeBtn);
    }
    if (x.KPI_CODE) metaRow.appendChild(chip("KPI " + x.KPI_CODE, "info", "KPI " + x.KPI_CODE));
    if (x.GLOSSARY_ACRONYMS) metaRow.appendChild(chip(x.GLOSSARY_ACRONYMS, "mute"));
    l.appendChild(metaRow);
    h.appendChild(l);
    h.appendChild(gloChip(x.MYSTATUS));
    det.appendChild(h);
    var sec = function (title, text, mono) {
      if (!text) return;
      det.appendChild(el("div", "ws-sec", title));
      det.appendChild(el("div", "ws-p pre" + (mono ? " mono" : ""), text));
    };
    sec("Định nghĩa", x.GLOSSARY_DESC || "Chưa có định nghĩa.");
    sec("Công thức tính", x.GLOSSARY_FORMULA, true);
    sec("Bối cảnh nghiệp vụ", x.BUSINESS_CONTEXT);
    var kv = el("div", "ws-kvgrid");
    [["Loại", x.GLOSSARY_TYPE === "PRIMARY" ? "Sơ cấp" : x.GLOSSARY_TYPE === "SECONDARY" ? "Thứ cấp" : x.GLOSSARY_TYPE],
    ["Quản lý nghiệp vụ", x.BUSINESS_STEWARD],
    ["Đơn vị quản lý dữ liệu", x.DATA_OWNER],
    ["Chuyên đề", x.REPORT_NAME ? gloReportName(x.REPORT_NAME) : ""],
    ["Ngày công bố", day(x.PUBLISH_DATE)],
    ["Cập nhật", (x.UPDATED_USER || x.CREATED_USER || "") + (x.UPDATED_TIME ? " · " + day(x.UPDATED_TIME) : "")]].forEach(function (p) {
      kv.appendChild(el("span", "k", p[0]));
      kv.appendChild(el("span", "v" + (p[1] ? "" : " none"), p[1] || "chưa có"));
    });
    det.appendChild(kv);

    // Clickable related terms chips
    det.appendChild(el("div", "ws-sec", "Thuật ngữ liên quan"));
    var relTokens = String(x.GLOSSARY_RELATED || "").split(/[,;]+/).map(function (s) { return s.trim(); }).filter(Boolean);
    if (relTokens.length) {
      var rc = el("div", "ws-chips");
      relTokens.forEach(function (tok) {
        var hit = IDX.data && IDX.data.terms.find(function (t) { return t.code === tok || t.name === tok; });
        rc.appendChild(hit ? btn("ws-chip link", hit.name + " (" + hit.code + ")", function () { st.gloRid = hit.rid; termDetail(hit.rid); }) : chip(tok, "mute"));
      });
      det.appendChild(rc);
    } else {
      det.appendChild(el("div", "ws-muted small", "Chưa gắn thuật ngữ liên quan. Bấm Đề xuất sửa để liên kết."));
    }

    if (x.pending && x.pending.length) {
      det.appendChild(el("div", "ws-sec", "Đề xuất đang chờ duyệt"));
      x.pending.forEach(function (p) { det.appendChild(btn("ws-link block", "#" + p.id + " · " + p.requester + " · " + ago(p.at), function () { openRequest("history", p.id); })); });
    }
    var acts = el("div", "ws-acts left");
    var eb = ibtn("ws-btn pri", P.edit, "Đề xuất sửa", function () { termForm(x); });
    eb.id = "dgWsTermEdit";
    acts.appendChild(eb);
    if (x.MYSTATUS !== "PUBLISH") {
      var pb = ibtn("ws-btn", P.check, "Đề xuất công bố", function () { publishTerm(x); });
      pb.id = "dgWsTermPublish";
      acts.appendChild(pb);
    }
    det.appendChild(acts);
  }
  function termDetail(rid) {
    var det = GL.det;
    if (!det) return;
    var reqSeq = (st._termSeq = (st._termSeq || 0) + 1);
    // Instant 0ms optimistic render from in-memory index (eliminates skeleton flash & wait on node click!)
    var quick = IDX.data && IDX.data.byKey ? IDX.data.byKey["term:" + rid] : null;
    if (quick) {
      renderTermPanel(det, {
        rid: quick.rid, GLOSSARY_CODE: quick.code, GLOSSARY_NAME: quick.name,
        GLOSSARY_DESC: quick.desc, MYSTATUS: quick.status, KPI_CODE: quick.kpi,
        BUSINESS_STEWARD: quick.steward, DATA_OWNER: quick.owner, REPORT_NAME: quick.report || quick.domain,
        GLOSSARY_TYPE: quick.type, GLOSSARY_RELATED: quick.related
      });
    } else {
      skel(det, 5, "row");
    }
    call("term", { rowid: rid }).then(function (x) {
      if (reqSeq !== st._termSeq || !document.body.contains(det)) return;
      renderTermPanel(det, x);
    }).catch(function (e) { if (!quick) fail(det, e); });
  }
  function proposeTerm(args, after) {
    return call("proposeRows", Object.assign({ table: "TBL_BUSINESS_GLOSSARY" }, args)).then(function (r) {
      toast("ok", r.status === "PENDING" ? "Đã gửi đề xuất #" + r.id : "Đã lưu", r.status === "PENDING" ? "Người quản lý thuật ngữ sẽ duyệt. Bấm để xem." : (r.message || ""),
        function () { if (r.id) openRequest("mine", r.id); });
      if (G().refresh) G().refresh();
      if (after) after(r);
      return r;
    });
  }
  function publishTerm(x) {
    modal("Đề xuất công bố · " + (x.GLOSSARY_NAME || x.GLOSSARY_CODE), function (body, close) {
      body.appendChild(el("p", "ws-muted", "Thuật ngữ chuyển sang \"Đã công bố\" khi người quản lý duyệt. Từ đó đây là định nghĩa chính thức dùng cho báo cáo và tài sản dữ liệu."));
      var why = el("textarea", "ws-input");
      why.rows = 3;
      why.value = "Định nghĩa đã thống nhất, đủ điều kiện công bố";
      body.appendChild(why);
      var acts = el("div", "ws-acts");
      acts.appendChild(btn("ws-btn", "Hủy", close));
      var s = ibtn("ws-btn pri", P.send, "Gửi đề xuất công bố", function () {
        s.disabled = true;
        proposeTerm({ updates: [{ rid: x.rid, values: { MYSTATUS: "PUBLISH" } }], text: why.value.trim() }, function () { close(); termDetail(x.rid); })
          .catch(function (e) { s.disabled = false; toast("error", "Không gửi được", e.message); });
      });
      acts.appendChild(s);
      body.appendChild(acts);
    });
  }
  function termForm(x) {
    modal(x ? "Đề xuất sửa · " + (x.GLOSSARY_NAME || x.GLOSSARY_CODE) : "Đề xuất thuật ngữ mới", function (body, close) {
      // Clear auto-code banner explaining BGxxxxxx generation (solves user confusion from Image 4)
      var banner = el("div", "ws-code-banner");
      banner.appendChild(svg(P.info, "ws-bi"));
      var btx = el("span");
      if (x && x.GLOSSARY_CODE) {
        btx.innerHTML = 'Mã thuật ngữ: <code>' + x.GLOSSARY_CODE.replace(/</g, "&lt;") + '</code> (mã tự sinh cố định của hệ thống).';
      } else {
        btx.innerHTML = 'Mã thuật ngữ (<code>GLOSSARY_CODE</code>): Hệ thống <strong>tự động sinh mã dạng <code>BGxxxxxx</code></strong> (tự tăng) sau khi đề xuất được duyệt — bạn không cần nhập thủ công.';
      }
      banner.appendChild(btx);
      body.appendChild(banner);

      // Datalist for Chuyên đề (matches PARTB_STATIC_ALLCODES.REPORT_NAME including KHDN)
      if (!document.getElementById("dgWsGloReportList")) {
        var rdl = el("datalist"); rdl.id = "dgWsGloReportList";
        ["KHDN", "CD8", "CD7", "CD6", "CD5", "CD4", "CD3", "CD2", "CD1", "CD0"].forEach(function (v) {
          var o = el("option"); o.value = v; o.label = gloReportName(v); rdl.appendChild(o);
        });
        (document.getElementById("dgWs") || document.body).appendChild(rdl);
      }

      var inputs = {}, fieldWraps = {}, errNodes = {}, warnNodes = {};
      var form = el("div", "ws-form");
      GFIELDS.forEach(function (f) {
        var w = el("label", "ws-field" + (f[2] === "area" ? " full" : ""));
        w.appendChild(el("span", "l", f[1] + (f[3] ? " *" : "")));
        var i;
        if (f[2] === "select") {
          i = el("select", "ws-input");
          var o0 = el("option", null, "(chưa chọn)");
          o0.value = "";
          i.appendChild(o0);
          f[4].forEach(function (o) { var op = el("option", null, o[1]); op.value = o[0]; i.appendChild(op); });
          if (f[0] === "MYSTATUS" && x && x.MYSTATUS && !f[4].some(function (o) { return o[0] === x.MYSTATUS; })) {
            var opX = el("option", null, GLO[x.MYSTATUS] || x.MYSTATUS); opX.value = x.MYSTATUS; i.appendChild(opX);
          }
        } else if (f[2] === "area") {
          i = el("textarea", "ws-input");
          i.rows = f[0] === "GLOSSARY_DESC" ? 3 : 2;
        } else {
          i = el("input", "ws-input");
          if (f[0] === "REPORT_NAME") { i.setAttribute("list", "dgWsGloReportList"); i.placeholder = "Ví dụ: KHDN, CD8, CD7, CD0…"; }
          if (f[0] === "KPI_CODE") i.placeholder = "Ví dụ: DT_DDTT_THANG";
        }
        i.value = x ? (x[f[0]] || "") : (f[0] === "MYSTATUS" ? "DRAFT" : f[0] === "GLOSSARY_TYPE" ? "SECONDARY" : "");
        i.setAttribute("data-col", f[0]);
        inputs[f[0]] = i;
        fieldWraps[f[0]] = w;
        w.appendChild(i);
        var fe = el("span", "ws-ferr"); errNodes[f[0]] = fe; w.appendChild(fe);
        var fw = el("span", "ws-fwarn"); warnNodes[f[0]] = fw; w.appendChild(fw);
        form.appendChild(w);
      });

      // Multi-select Related Terms chip picker (GLOSSARY_RELATED)
      var relPicked = String((x && x.GLOSSARY_RELATED) || "").split(/[,;]+/).map(function (s) { return s.trim(); }).filter(Boolean);
      var relWrap = el("div", "ws-field full");
      relWrap.appendChild(el("span", "l", "Thuật ngữ liên quan"));
      var relBox = el("div", "ws-rel-box");
      var relChips = el("div", "ws-rel-chips");
      var relSearch = el("input", "ws-input");
      relSearch.placeholder = "Gõ tên hoặc mã BG để thêm thuật ngữ liên quan…";
      var relHidden = el("input"); relHidden.type = "hidden"; relHidden.setAttribute("data-col", "GLOSSARY_RELATED");
      inputs.GLOSSARY_RELATED = relHidden;
      var relDrop = el("div", "ws-glo-ac");
      var relSearchWrap = el("div"); relSearchWrap.style.position = "relative";
      relSearchWrap.appendChild(relSearch);
      relSearchWrap.appendChild(relDrop);
      var paintRel = function () {
        relChips.innerHTML = "";
        relHidden.value = relPicked.join(", ");
        relPicked.forEach(function (code) {
          var hit = IDX.data && IDX.data.terms.find(function (t) { return t.code === code || t.name === code; });
          var ch = el("span", "ws-rel-chip");
          ch.appendChild(document.createTextNode(hit ? hit.name + " (" + hit.code + ")" : code));
          ch.appendChild(btn("", "×", function () { relPicked = relPicked.filter(function (c) { return c !== code; }); paintRel(); }));
          relChips.appendChild(ch);
        });
      };
      relSearch.addEventListener("input", debounce(function () {
        var q = relSearch.value.trim();
        relDrop.innerHTML = "";
        if (!q || !IDX.data) { relDrop.classList.remove("open"); return; }
        var hits = find(IDX.data.terms, q).sort(byRank).filter(function (t) { return (!x || t.code !== x.GLOSSARY_CODE) && relPicked.indexOf(t.code) < 0; }).slice(0, 6);
        if (!hits.length) { relDrop.classList.remove("open"); return; }
        hits.forEach(function (t) {
          var r = btn("ws-glo-ac-i", null, function () {
            relPicked.push(t.code);
            relSearch.value = "";
            relDrop.classList.remove("open");
            paintRel();
          });
          r.addEventListener("mousedown", function (e) { e.preventDefault(); });
          var tx = el("div", "tx");
          tx.appendChild(el("div", "n", t.name));
          tx.appendChild(el("div", "m", t.tech));
          r.appendChild(tx);
          relDrop.appendChild(r);
        });
        relDrop.classList.add("open");
      }, 100));
      relSearch.addEventListener("blur", function () { setTimeout(function () { relDrop.classList.remove("open"); }, 140); });
      paintRel();
      relBox.appendChild(relChips);
      relBox.appendChild(relSearchWrap);
      relBox.appendChild(relHidden);
      relWrap.appendChild(relBox);
      form.appendChild(relWrap);
      body.appendChild(form);

      // Live inline validation (duplicate name/KPI check, length limits, format rules)
      var validateField = function (k, showEmptyErr) {
        var val = inputs[k] ? inputs[k].value.trim() : "";
        var eMsg = "", wMsg = "";
        if (k === "GLOSSARY_NAME") {
          if (showEmptyErr && !val) eMsg = "Vui lòng nhập tên thuật ngữ.";
          else if (val && val.length < 2) eMsg = "Tên thuật ngữ phải có ít nhất 2 ký tự.";
          else if (val.length > 255) eMsg = "Tên thuật ngữ không vượt quá 255 ký tự.";
          if (val && IDX.data) {
            var dup = IDX.data.terms.find(function (t) { return fold(t.name) === fold(val) && (!x || t.rid !== x.rid); });
            if (dup) wMsg = "Cảnh báo: Tên này đã tồn tại (" + dup.code + "). Hãy kiểm tra để tránh tạo trùng.";
          }
        } else if (k === "GLOSSARY_DESC") {
          if (showEmptyErr && !val) eMsg = "Vui lòng nhập định nghĩa nghiệp vụ.";
          else if (val && val.length < 5) eMsg = "Định nghĩa quá ngắn (tối thiểu 5 ký tự).";
          else if (val.length > 4000) eMsg = "Định nghĩa vượt tối đa 4.000 ký tự.";
        } else if (k === "KPI_CODE" && val) {
          if (!/^[A-Za-z0-9_.\-]{2,80}$/.test(val)) eMsg = "Mã KPI chỉ nên gồm chữ, số và ký tự _ . - (không có khoảng trắng).";
          else if (IDX.data) {
            var dupK = IDX.data.terms.find(function (t) { return t.kpi && t.kpi.toUpperCase() === val.toUpperCase() && (!x || t.rid !== x.rid); });
            if (dupK) wMsg = "Lưu ý: Mã KPI này đang gắn cho " + dupK.code + " (" + dupK.name + ").";
          }
        } else if (k === "MYSTATUS" && showEmptyErr && !val) {
          eMsg = "Chọn trạng thái thuật ngữ.";
        }
        if (errNodes[k]) errNodes[k].textContent = eMsg;
        if (warnNodes[k]) warnNodes[k].textContent = wMsg;
        if (fieldWraps[k]) fieldWraps[k].classList.toggle("invalid", !!eMsg);
        return !eMsg;
      };
      ["GLOSSARY_NAME", "GLOSSARY_DESC", "KPI_CODE", "MYSTATUS"].forEach(function (k) {
        if (inputs[k]) inputs[k].addEventListener("input", debounce(function () { validateField(k, false); }, 180));
      });

      var why = el("textarea", "ws-input");
      why.rows = 2;
      why.id = "dgWsTermReason";
      why.placeholder = "Lý do / căn cứ (giúp người quản lý duyệt nhanh)";
      body.appendChild(why);
      var err = el("div", "ws-err");
      err.style.display = "none";
      body.appendChild(err);
      var acts = el("div", "ws-acts");
      acts.appendChild(btn("ws-btn", "Hủy", close));
      var send = ibtn("ws-btn pri", P.send, "Gửi đề xuất", function () {
        var ok = ["GLOSSARY_NAME", "GLOSSARY_DESC", "KPI_CODE", "MYSTATUS"].map(function (k) { return validateField(k, true); }).every(Boolean);
        if (!ok) { toast("warn", "Thông tin chưa hợp lệ", "Hãy kiểm tra các trường được đánh dấu đỏ."); return; }
        var vals = {};
        Object.keys(inputs).forEach(function (k) {
          var v = inputs[k].value.trim();
          if (x ? v !== String(x[k] || "").trim() : v) vals[k] = v;
        });
        if (!Object.keys(vals).length) { toast("warn", "Chưa có thay đổi", "Hãy sửa ít nhất một thông tin."); return; }
        send.disabled = true;
        var args = { text: why.value.trim() };
        if (x) args.updates = [{ rid: x.rid, values: vals }]; else args.inserts = [{ values: vals }];
        proposeTerm(args, function () { close(); if (x) termDetail(x.rid); })
          .catch(function (e) { send.disabled = false; err.style.display = ""; err.textContent = e.message; });
      });
      send.id = "dgWsTermSubmit";
      acts.appendChild(send);
      body.appendChild(acts);
    }, true);
  }

  // ------------------------------------------------------------------ Phê duyệt
  var KINDS = [["", "Tất cả"], ["data", "Dữ liệu"], ["profile", "Hồ sơ & tier"], ["columns", "Từ điển cột"], ["quality", "Quy tắc chất lượng"],
  ["security", "Chính sách bảo mật"], ["term", "Thuật ngữ"], ["access", "Xin quyền"]];
  var SEC_TABLES = { PAR_TABLE_MAPMASK: 1, DICT_PII_RULE001: 1, SEC_RLS_POLICY_DEF: 1, SEC_RLS_CONFIG_DEF: 1 };
  function kindOf(it) {
    return it.action === "ACCESS" ? "access" : it.table === "DG_ASSET" ? "profile" : it.table === "TBL_BUSINESS_GLOSSARY" ? "term" : it.table === "DICT_COLUMNS001" ? "columns"
      : it.table === "DS_DQ_TECHNICAL_RULE" ? "quality" : SEC_TABLES[it.table] ? "security" : "data";
  }
  function pageInbox(view) {
    pageHead(view, "Phê duyệt");
    var tabs = el("div", "ws-tabs");
    var s = summary();
    [["inbox", "Chờ tôi duyệt", s.pendingForMe], ["mine", "Tôi đã gửi", s.myPending], ["history", "Lịch sử", null]].forEach(function (x) {
      var b = btn("ws-tab" + (st.inboxScope === x[0] ? " on" : ""), null, function () { st.inboxScope = x[0]; st.inboxId = null; st.inboxKind = ""; st.inboxPage = 1; go("inbox"); });
      b.setAttribute("data-scope", x[0]);
      b.appendChild(el("span", null, x[1]));
      if (x[2]) b.appendChild(el("em", null, fmt(x[2])));
      tabs.appendChild(b);
    });
    view.appendChild(tabs);
    var kinds = el("div", "ws-kinds");
    view.appendChild(kinds);
    var inboxFilter = filterBox("Lọc theo tiêu đề, mã #đề xuất hoặc người đề xuất…", function (v) { st.inboxQ = v; st.inboxPage = 1; if (inboxDraw) inboxDraw(); });
    inboxFilter.style.marginBottom = "10px";
    inboxFilter.style.maxWidth = "440px";
    view.appendChild(inboxFilter);
    var inboxDraw = null;
    var wrap = el("div", "ws-inbox");
    var list = el("div", "ws-card ws-inbox-l");
    var det = el("div", "ws-card ws-inbox-d");
    wrap.appendChild(list);
    wrap.appendChild(det);
    view.appendChild(wrap);
    skel(list, 6, "row");
    var seq = st.navSeq;
    call("list", { scope: st.inboxScope }).then(function (items) {
      if (seq !== st.navSeq) return;
      var draw = inboxDraw = function () {
        kinds.innerHTML = "";
        if (!items.length) {
          kinds.style.display = "none";
          inboxFilter.style.display = "none";
          wrap.classList.add("is-empty");
          list.innerHTML = "";
          det.innerHTML = "";
          var altActs = el("div", "ws-acts");
          altActs.style.justifyContent = "center";
          if (st.inboxScope !== "mine") altActs.appendChild(btn("ws-btn sm", "Xem Tôi đã gửi", function () { st.inboxScope = "mine"; st.inboxId = null; go("inbox"); }));
          if (st.inboxScope !== "history") altActs.appendChild(btn("ws-btn sm", "Xem Lịch sử phê duyệt", function () { st.inboxScope = "history"; st.inboxId = null; go("inbox"); }));
          empty(list, st.inboxScope === "inbox" ? "Không có đề xuất nào chờ bạn duyệt" : "Chưa có đề xuất nào",
            st.inboxScope === "inbox" ? "Khi đồng nghiệp gửi đề xuất mới, chuông thông báo trên thanh đầu trang sẽ báo ngay." : "Các đề xuất bạn gửi hoặc lịch sử phê duyệt sẽ hiển thị tại đây.", altActs);
          return;
        }
        kinds.style.display = "";
        inboxFilter.style.display = "";
        wrap.classList.remove("is-empty");
        KINDS.forEach(function (k) {
          var n = k[0] ? items.filter(function (i) { return kindOf(i) === k[0]; }).length : items.length;
          if (k[0] && !n) return;
          var b = btn("ws-kind" + (st.inboxKind === k[0] ? " on" : ""), k[1] + " · " + n, function () { st.inboxKind = k[0]; st.inboxId = null; draw(); });
          b.setAttribute("data-kind", k[0]);
          kinds.appendChild(b);
        });
        var iq = st.inboxQ || "";
        var shown = items.filter(function (i) {
          if (st.inboxKind && kindOf(i) !== st.inboxKind) return false;
          if (iq && fold("#" + i.id + " " + (i.title || "") + " " + (i.requester || "") + " " + (i.reason || "")).indexOf(iq) < 0) return false;
          return true;
        });
        list.innerHTML = "";
        det.innerHTML = "";
        if (!shown.length) {
          empty(list, st.inboxScope === "inbox" ? "Không có gì chờ bạn duyệt" : "Chưa có đề xuất", st.inboxScope === "inbox" ? "Khi có đề xuất mới, chuông trên đầu trang sẽ báo." : "");
          empty(det, "Chọn một đề xuất", "Bản so sánh trước/sau và nút duyệt hiện ở đây.");
          return;
        }
        if (!st.inboxId || !shown.some(function (i) { return i.id === st.inboxId; })) st.inboxId = shown[0].id;
        var ibPages = Math.max(1, Math.ceil(shown.length / st.inboxSize));
        if (st.inboxPage > ibPages) st.inboxPage = ibPages;
        var ibStart = (st.inboxPage - 1) * st.inboxSize;
        shown.slice(ibStart, ibStart + st.inboxSize).forEach(function (it) {
          var r = btn("ws-inbox-i" + (it.id === st.inboxId ? " on" : ""), null, function () {
            st.inboxId = it.id;
            list.querySelectorAll(".ws-inbox-i").forEach(function (x) { x.classList.toggle("on", x === r); });
            detail(det);
          });
          r.setAttribute("data-id", it.id);
          var k = kindOf(it);
          var top = el("div", "top");
          top.appendChild(svg({ access: P.key, profile: P.user, term: P.book, columns: P.grid, quality: P.gauge, security: P.lock }[k] || P.table, "k k-" + k));
          top.appendChild(el("span", "t", it.title));
          top.appendChild(statusChip(it.status));
          r.appendChild(top);
          r.appendChild(el("div", "m", "#" + it.id + " · " + it.requester + " · " + ago(it.requestedAt) + (it.reviewer ? " · " + it.reviewer : "")));
          if (it.reason && it.reason !== "(chưa có lý do)") r.appendChild(el("div", "r", it.reason));
          list.appendChild(r);
        });
        renderPager(list, {
          total: shown.length, page: st.inboxPage, size: st.inboxSize, sizes: [20, 50, 100], label: "đề xuất",
          onChange: function (p, sz) { st.inboxPage = p; st.inboxSize = sz; draw(); list.scrollTop = 0; }
        });
        detail(det);
      };
      draw();
    }).catch(function (e) { fail(list, e); });
  }
  function detail(det) {
    det.innerHTML = "";
    G().renderRequest(det, st.inboxId, function () { G().refresh(); index(true).catch(function () { }); pollNotif(); setTimeout(function () { go("inbox"); }, 300); });
  }

  // ================================================================== task pages (2026-11-21)
  // Everything here is read from the server and changed only through proposals (proposeRows -> Phê duyệt).
  function propose(table, args, what) {
    return call("proposeRows", Object.assign({ table: table }, args)).then(function (r) {
      if (r.status === "PENDING") toast("ok", "Đã gửi đề xuất #" + r.id, (what || "Thay đổi") + " chờ duyệt. Bấm để xem.", function () { openRequest("mine", r.id); });
      else if (r.status === "APPLIED") toast("ok", "Đã lưu", (what || "Thay đổi") + " đã được áp dụng.");
      else toast("error", "Không áp dụng được", r.error || "Lỗi không rõ.");
      if (G().refresh) G().refresh();
      return r;
    });
  }
  function tiles(host, items) {
    var w = el("div", "ws-tiles");
    items.forEach(function (x) {
      var t = el(x[4] ? "button" : "div", "ws-tile " + (x[3] || ""));
      if (x[4]) { t.type = "button"; t.addEventListener("click", x[4]); }
      t.appendChild(svg(x[0], "ws-tile-i"));
      var tx = el("div");
      tx.appendChild(el("div", "v", x[2]));
      tx.appendChild(el("div", "l", x[1]));
      t.appendChild(tx);
      w.appendChild(t);
    });
    host.appendChild(w);
    return w;
  }
  function tableOf(headers, rows) {
    var w = el("div", "ws-t-wrap");
    var tb = el("table", "ws-t");
    var hr = el("tr");
    headers.forEach(function (h) {                         // a header may be an element (select-all checkbox), like cells
      var th = el("th");
      if (h && h.nodeType) th.appendChild(h); else th.textContent = h === null || h === undefined ? "" : String(h);
      hr.appendChild(th);
    });
    tb.appendChild(hr);
    rows.forEach(function (cells) {
      var tr = el("tr");
      cells.forEach(function (c) {
        var td = el("td");
        if (c && c.nodeType) td.appendChild(c); else if (c && c.mono) { td.className = "mono"; td.textContent = c.mono; } else td.textContent = c === null || c === undefined ? "" : String(c);
        tr.appendChild(td);
      });
      tb.appendChild(tr);
    });
    w.appendChild(tb);
    return w;
  }
  function meter(label, pct, sub, onClick) {
    var r = btn("ws-meter", null, onClick || null);
    if (!onClick) r.disabled = true;
    var top = el("div", "top");
    top.appendChild(el("span", null, label));
    if (sub) top.appendChild(el("small", null, sub));
    top.appendChild(el("b", null, pct === null ? "–" : pct + "%"));
    r.appendChild(top);
    var bar = el("div", "ws-bar"), fill = el("i", pct === null || pct === undefined ? "none" : pct >= 95 ? "hi" : pct >= 80 ? "mid" : "lo");
    fill.style.width = pct === null || pct === undefined ? "0" : Math.max(pct, 2) + "%";
    bar.appendChild(fill);
    r.appendChild(bar);
    return r;
  }
  function segTabs(view, items, cur, onPick) {
    var bar = el("div", "ws-tabs");
    items.forEach(function (x) {
      var b = btn("ws-tab" + (cur === x[0] ? " on" : ""), null, function () {
        bar.querySelectorAll(".ws-tab").forEach(function (y) { y.classList.toggle("on", y === b); });
        onPick(x[0]);
      });
      b.setAttribute("data-tab", x[0]);
      b.appendChild(el("span", null, x[1]));
      if (x[2] !== undefined && x[2] !== null) b.appendChild(el("em", null, fmt(x[2])));
      bar.appendChild(b);
    });
    view.appendChild(bar);
    return bar;
  }
  function lakeLink(fqn) {
    var k = IDX.data && (IDX.data.byKey["lake:" + fqn] || IDX.data.byKey["table:" + fqn]);
    return k ? btn("ws-link mono", fqn, function () { openItem(k); }) : el("span", "mono", fqn);
  }
  function filterBox(placeholder, onInput) {
    var w = el("div", "ws-sbox ws-sbox-page ws-sbox-sm");
    w.appendChild(svg(P.filter, "ws-sbox-i"));
    var i = el("input");
    i.type = "search";
    i.placeholder = placeholder;
    i.addEventListener("input", debounce(function () { onInput(fold(i.value.trim())); }, 120));
    w.appendChild(i);
    return w;
  }

  // ------------------------------------------------------------------ Chất lượng dữ liệu
  // Rules are built from a typed form: the server generates the violation SQL from checked names (never from the browser),
  // a rule can be tried on the lake before it is proposed, and every create / change / switch-off is a proposal.
  var DQ = { tab: "overview", q: "", dim: "", sev: "", state: "", limit: 60 };
  var DQ_TYPES = [
    ["completeness", "Đầy đủ (không rỗng)", "Bản ghi có trường NULL, rỗng hoặc chuỗi 'null' là lỗi."],
    ["uniqueness", "Duy nhất", "Bản ghi có giá trị bị trùng (hoặc rỗng) là lỗi."],
    ["numeric_strict", "Chỉ gồm chữ số", "Giá trị có ký tự khác 0-9 là lỗi."],
    ["pattern", "Khớp mẫu (regex)", "Giá trị không khớp biểu thức chính quy là lỗi."],
    ["allowed_values", "Thuộc danh sách cho phép", "Giá trị ngoài danh sách là lỗi."],
    ["range", "Số trong khoảng", "Giá trị số nằm ngoài [nhỏ nhất, lớn nhất] hoặc không phải số là lỗi."],
    ["date_format_ddmmyyyy", "Ngày dạng DDMMYYYY", "Ngày sai định dạng hoặc không có thật là lỗi."],
    ["date_format_yyyymm", "Tháng dạng YYYYMM", "Tháng sai định dạng là lỗi."],
    ["referential_integrity", "Toàn vẹn tham chiếu", "Giá trị không có trong bảng tham chiếu là lỗi."],
    ["freshness", "Kịp thời", "Bảng lỗi khi bản ghi mới nhất cũ hơn số ngày quy định (trường ngày giờ)."],
    ["custom_sql", "SQL tự viết (ADMIN)", "Câu SELECT trả về các bản ghi vi phạm."]
  ];
  var DAMA = ["Tính đầy đủ", "Tính hợp lệ", "Tính duy nhất", "Tính chính xác", "Tính nhất quán", "Tính kịp thời", "Tính toàn vẹn"];
  var SEV = [["CRITICAL", "Nghiêm trọng", "bad"], ["HIGH", "Cao", "bad"], ["MEDIUM", "Trung bình", "warn"], ["LOW", "Thấp", "mute"]];
  function sevChip(s) { var x = SEV.filter(function (v) { return v[0] === s; })[0]; return x ? chip(x[1], x[2]) : s ? chip(s, "mute") : el("span"); }
  function pctChip(p) { return p === null || p === undefined || p === "" ? chip("–", "mute") : chip(p + "%", p >= 99 ? "ok" : p >= 90 ? "warn" : "bad"); }
  function canSteward() { return isAdmin() || !!summary().isChecker; }
  function proposed(r, what) {
    if (r.status === "PENDING") toast("ok", "Đã gửi đề xuất #" + r.id, (what || "Thay đổi") + " chờ duyệt. Bấm để xem.", function () { openRequest("mine", r.id); });
    else if (r.status === "APPLIED") toast("ok", "Đã lưu", (what || "Thay đổi") + " đã được áp dụng.");
    else toast("error", "Không áp dụng được", r.error || "Lỗi không rõ.");
    if (G().refresh) G().refresh();
    return r;
  }
  // 20261125: searchable picker. combo([[code, label, hint]], {free, placeholder, cls}) -> an <input> that behaves like a
  // select (value = code, shows the label; accent-insensitive search, arrows / Enter / Esc). free: any text is accepted
  // (glossary terms). The list lives in <body> so cards / tables never clip it.
  function combo(options, opts) {
    opts = opts || {};
    var inp = el("input", (opts.cls || "ws-input sm") + " ws-combo");
    inp.autocomplete = "off";
    inp.spellcheck = false;
    inp.placeholder = opts.placeholder || "Gõ để tìm…";
    var proto = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
    var list = function () { return typeof options === "function" ? options() : options; };
    var code = "";
    var labelOf = function (c) { var o = list().filter(function (x) { return x[0] === c; })[0]; return o ? o[1] : c; };
    Object.defineProperty(inp, "value", {
      configurable: true,
      get: function () { return opts.free ? proto.get.call(inp) : code; },
      set: function (v) { code = v === null || v === undefined ? "" : String(v); proto.set.call(inp, opts.free ? code : (code ? labelOf(code) : "")); }
    });
    var pop = null, items = [], hi = -1;
    var close = function () { if (pop) { pop.remove(); pop = null; } };
    var pick = function (o) {
      inp.value = o[0];
      close();
      inp.dispatchEvent(new Event("change", { bubbles: true }));
    };
    var paint = function () {
      var q = fold(proto.get.call(inp));
      var all = list();
      var exact = !opts.free && code && proto.get.call(inp) === labelOf(code);
      items = (exact || !q ? all : all.filter(function (o) { return fold(o[0] + " " + o[1] + " " + (o[2] || "")).indexOf(q) >= 0; })).slice(0, 80);
      if (!pop) {
        pop = el("div", "ws-combo-pop");
        (document.getElementById("dgWs") || document.body).appendChild(pop);
      }
      var r = inp.getBoundingClientRect();
      pop.style.left = Math.round(r.left) + "px";
      pop.style.minWidth = Math.round(Math.max(r.width, 220)) + "px";
      var below = window.innerHeight - r.bottom > 260 || r.top < 260;
      pop.style.top = below ? Math.round(r.bottom + 4) + "px" : "";
      pop.style.bottom = below ? "" : Math.round(window.innerHeight - r.top + 4) + "px";
      pop.innerHTML = "";
      hi = -1;
      if (!items.length) { pop.appendChild(el("div", "ws-combo-none", opts.free ? "Không có thuật ngữ khớp — giữ nội dung đã gõ" : "Không có lựa chọn khớp")); return; }
      items.forEach(function (o, i) {
        var b = el("div", "ws-combo-i" + (o[0] === code ? " on" : ""));
        b.appendChild(el("span", "l", o[1]));
        if (o[2]) b.appendChild(el("span", "h", o[2]));
        b.addEventListener("mousedown", function (e) { e.preventDefault(); pick(o); });
        b.addEventListener("mouseenter", function () { hi = i; mark(); });
        pop.appendChild(b);
      });
      if (all.length > items.length && !q) pop.appendChild(el("div", "ws-combo-none", "Gõ để tìm trong " + fmt(all.length) + " lựa chọn"));
    };
    var mark = function () { if (!pop) return; pop.querySelectorAll(".ws-combo-i").forEach(function (b, i) { b.classList.toggle("hi", i === hi); if (i === hi) b.scrollIntoView({ block: "nearest" }); }); };
    inp.addEventListener("focus", function () { if (!opts.free) inp.select(); paint(); });
    inp.addEventListener("input", paint);
    inp.addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (!pop) paint(); hi = Math.max(0, Math.min(items.length - 1, hi + (e.key === "ArrowDown" ? 1 : -1))); mark(); }
      else if (e.key === "Enter") { e.preventDefault(); if (hi >= 0 && items[hi]) pick(items[hi]); else if (opts.free) { close(); inp.dispatchEvent(new Event("change", { bubbles: true })); } }
      else if (e.key === "Escape") { close(); inp.blur(); }
    });
    inp.addEventListener("blur", function () {
      setTimeout(close, 120);
      if (!opts.free) proto.set.call(inp, code ? labelOf(code) : "");
    });
    window.addEventListener("scroll", function () { if (pop && document.activeElement !== inp) close(); }, true);
    return inp;
  }
  function termOptions() {
    if (!IDX.data) return [];
    if (!IDX.termOpts || IDX.termOptsAt !== IDX.data.at) {
      IDX.termOpts = IDX.data.terms.map(function (x) { return [x.name, x.name, [x.code, x.domain].filter(Boolean).join(" · ")]; });
      IDX.termOptsAt = IDX.data.at;
    }
    return IDX.termOpts;
  }
  function selectOf(options, value, cls) {
    var s = el("select", cls || "ws-input");
    options.forEach(function (o) { var op = el("option", null, o[1]); op.value = o[0]; s.appendChild(op); });
    if (value !== undefined && value !== null) s.value = value;
    return s;
  }
  function fieldOf(form, text, input, hint, full) {
    var f = el("label", "ws-field" + (full ? " full" : ""));
    f.appendChild(el("span", "l", text));
    f.appendChild(input);
    if (hint) f.appendChild(el("span", "h", hint));
    form.appendChild(f);
    return f;
  }
  function lakeList(host) {
    if (document.getElementById("dgWsLakeList") || !IDX.data) return;
    var dl = el("datalist");
    dl.id = "dgWsLakeList";
    IDX.data.assets.forEach(function (a) { var o = el("option"); o.value = a.fqn; if (a.name && a.name !== a.fqn) o.label = a.name; dl.appendChild(o); });
    (document.getElementById("dgWs") || document.body).appendChild(dl);
  }

  function pageQuality(view) {
    var body = el("div");
    var add = canSteward() ? ibtn("ws-btn pri", P.plus, "Tạo quy tắc", function () { dqForm(null, null, function () { qualityBody(body); }); }) : null;
    if (add) add.id = "dgWsDqAdd";
    pageHead(view, "Chất lượng dữ liệu", null, add);
    view.appendChild(body);
    qualityBody(body);
  }
  function qualityBody(body) {
    skel(body, 4, "row");
    Promise.all([call("quality"), index()]).then(function (r) {
      var q = r[0];
      var reload = function () { qualityBody(body); };
      body.innerHTML = "";
      var active = q.rules.filter(function (x) { return x.active; }).length;
      var runs = q.rules.filter(function (x) { return x.last; });
      var last = q.checks.reduce(function (m, x) { return x.at > m ? x.at : m; }, "");
      runs.forEach(function (x) { if (x.last.at > last) last = x.last.at; });
      tiles(body, [[P.check, "Điểm chất lượng trung bình", q.score === null ? "–" : q.score + "%", q.score !== null && q.score < 90 ? "warn" : ""],
      [P.shield, "Quy tắc đang áp dụng", fmt(active) + " / " + fmt(q.rules.length), "", function () { tab("rules"); }],
      [P.db, "Tài sản có quy tắc", fmt(q.assetsWithRules) + " / " + fmt(q.assets), q.assetsWithRules < q.assets / 10 ? "warn" : ""],
      [P.clock, "Lần kiểm tra gần nhất", last ? ago(last) : "chưa có", ""]]);
      if (q.pending) {
        var note = el("div", "ws-note warn");
        note.appendChild(el("span", null, q.pending + " đề xuất quy tắc đang chờ duyệt (quy tắc chỉ có hiệu lực sau khi được duyệt). "));
        note.appendChild(btn("ws-link", "Mở Phê duyệt →", function () { st.inboxKind = "quality"; st.inboxScope = canSteward() ? "inbox" : "mine"; st.inboxId = null; go("inbox"); }));
        body.appendChild(note);
      }
      var tabsHost = el("div");
      body.appendChild(tabsHost);
      var pane = el("div");
      body.appendChild(pane);
      var bar = segTabs(tabsHost, [["overview", "Tổng quan"], ["rules", "Quy tắc", q.rules.length], ["checks", "Kết quả kiểm tra", q.checks.length]], DQ.tab, function (t) { DQ.tab = t; paint(); });
      var tab = function (t) { DQ.tab = t; paint(); bar.querySelectorAll(".ws-tab").forEach(function (y) { y.classList.toggle("on", y.getAttribute("data-tab") === t); }); };
      var paint = function () {
        pane.innerHTML = "";
        if (DQ.tab === "overview") dqOverview(pane, q, tab);
        else if (DQ.tab === "rules") dqRules(pane, q, reload);
        else dqChecks(pane, q);
      };
      paint();
    }).catch(function (e) { fail(body, e); });
  }
  function dqOverview(pane, q, tab) {
    var cols = el("div", "ws-home-cols");
    var a = el("section", "ws-card"), b = el("section", "ws-card");
    cols.appendChild(a); cols.appendChild(b);
    pane.appendChild(cols);
    cardHead(a, "Theo tiêu chí chất lượng (DAMA)");
    var dims = {};
    q.rules.forEach(function (x) { var k = x.dimension || "Khác"; (dims[k] = dims[k] || { rules: 0, pcts: [] }).rules++; });
    q.checks.forEach(function (x) { var k = x.dimension || "Khác"; dims[k] = dims[k] || { rules: 0, pcts: [] }; if (x.validPct !== null) dims[k].pcts.push(x.validPct); });
    q.dimensions.forEach(function (d) { if (!dims[d.name]) dims[d.name] = { rules: 0, pcts: [] }; });
    Object.keys(dims).sort(function (x, y) { return dims[y].rules - dims[x].rules; }).forEach(function (k) {
      var p = dims[k].pcts.length ? Math.round(dims[k].pcts.reduce(function (s, v) { return s + v; }, 0) / dims[k].pcts.length * 10) / 10 : null;
      a.appendChild(meter(k, p, fmt(dims[k].rules) + " quy tắc" + (dims[k].pcts.length ? " · " + dims[k].pcts.length + " kiểm tra" : " · chưa kiểm tra"),
        function () { DQ.dim = k; tab("rules"); }));
    });
    cardHead(b, "Kiểm tra lỗi nhiều nhất", "Tất cả", function () { tab("checks"); });
    var worst = q.checks.filter(function (x) { return x.validPct !== null && x.validPct < 100; }).slice(0, 7);
    if (!worst.length) empty(b, "Không có kiểm tra nào đang lỗi", "Các kiểm tra gần nhất đều đạt.");
    worst.forEach(function (x) {
      b.appendChild(rowItem(P.alert, x.field + " · " + x.dimension, x.table + " · " + fmt(x.invalid) + " / " + fmt(x.total) + " bản ghi lỗi",
        pctChip(x.validPct), function () { var k = IDX.data.byKey["lake:" + x.table]; if (k) openItem(k); }, "warn"));
    });
    var cols2 = el("div", "ws-home-cols");
    var c = el("section", "ws-card"), d = el("section", "ws-card");
    cols2.appendChild(c); cols2.appendChild(d);
    pane.appendChild(cols2);
    cardHead(c, "Lần chạy gần nhất", "Tất cả quy tắc", function () { tab("rules"); });
    var ran = q.rules.filter(function (x) { return x.last; }).sort(function (x, y) { return x.last.at < y.last.at ? 1 : -1; }).slice(0, 6);
    if (!ran.length) empty(c, "Chưa chạy quy tắc nào từ giao diện", canSteward() ? "Mở tab Quy tắc và bấm Chạy, hoặc tạo quy tắc mới rồi Chạy thử." : "Người quản lý dữ liệu chạy quy tắc từ tab Quy tắc.");
    ran.forEach(function (x) {
      c.appendChild(rowItem(x.last.status === "OK" ? P.check : P.alert, x.field + " · " + x.type, x.table + " · " + x.last.by + " · " + ago(x.last.at),
        x.last.status === "OK" ? pctChip(x.last.validPct) : chip("Lỗi khi chạy", "bad"), function () { runRule(x, null); }, x.last.status === "OK" ? "" : "warn"));
    });
    cardHead(d, "Tài sản có nhiều quy tắc nhất");
    var per = {};
    q.rules.forEach(function (x) { per[x.table] = (per[x.table] || 0) + 1; });
    var list = el("div", "ws-chips");
    Object.keys(per).sort(function (x, y) { return per[y] - per[x]; }).slice(0, 24).forEach(function (t) {
      var k = IDX.data.byKey["lake:" + t];
      list.appendChild(k ? btn("ws-chip link", t + " · " + per[t], function () { openItem(k); }) : chip(t + " · " + per[t], "mute"));
    });
    d.appendChild(list);
    d.appendChild(el("p", "ws-muted small", "Bấm vào tên tài sản để mở trang chi tiết và xem riêng tab \"Chất lượng\" của tài sản đó."));
  }
  function dqRules(pane, q, reload) {
    var card = el("section", "ws-card");
    pane.appendChild(card);
    var dqPage = 1, dqSize = 20;
    var tools = el("div", "ws-filters");
    tools.appendChild(filterBox("Tìm theo bảng, trường, mã, nội dung quy tắc…", function (v) { DQ.q = v; dqPage = 1; draw(); }));
    var dimSel = selectOf([["", "Tất cả tiêu chí"]].concat(Object.keys(q.rules.reduce(function (m, x) { m[x.dimension || "Khác"] = 1; return m; }, {})).map(function (d) { return [d, d]; })), DQ.dim, "ws-select sm");
    dimSel.addEventListener("change", function () { DQ.dim = dimSel.value; dqPage = 1; draw(); });
    tools.appendChild(dimSel);
    var sevSel = selectOf([["", "Tất cả mức độ"]].concat(SEV.map(function (s) { return [s[0], s[1]]; })), DQ.sev, "ws-select sm");
    sevSel.addEventListener("change", function () { DQ.sev = sevSel.value; dqPage = 1; draw(); });
    tools.appendChild(sevSel);
    var stSel = selectOf([["", "Tất cả trạng thái"], ["on", "Đang áp dụng"], ["off", "Đã tắt"], ["never", "Chưa chạy"], ["bad", "Lần chạy gần nhất có lỗi"]], DQ.state, "ws-select sm");
    stSel.addEventListener("change", function () { DQ.state = stSel.value; dqPage = 1; draw(); });
    tools.appendChild(stSel);
    var runAll = canSteward() ? ibtn("ws-btn", P.play, "Chạy các quy tắc đang lọc", function () { runMany(rows.filter(function (x) { return x.active; }), reload); }) : null;
    if (runAll) tools.appendChild(runAll);
    tools.appendChild(exportBtn("Xuất", function () {
      return {
        filename: "quy-tac-chat-luong", sheetName: "QuyTacDQ",
        columns: ["Bảng", "Trường", "Mã quy tắc", "Tiêu chí", "Loại", "Quy tắc", "Mức độ", "Trạng thái", "Tỷ lệ hợp lệ"],
        rows: rows.map(function (x) { return [x.table, x.field, x.code, x.dimension, x.type, x.rule, x.severity, x.active ? "Đang áp dụng" : "Đã tắt", x.last && x.last.validPct != null ? x.last.validPct + "%" : ""]; })
      };
    }));
    card.appendChild(tools);
    var out = el("div");
    card.appendChild(out);
    var rows = [];
    var draw = function () {
      out.innerHTML = "";
      rows = q.rules.filter(function (x) {
        if (DQ.dim && (x.dimension || "Khác") !== DQ.dim) return false;
        if (DQ.sev && x.severity !== DQ.sev) return false;
        if (DQ.state === "on" && !x.active) return false;
        if (DQ.state === "off" && x.active) return false;
        if (DQ.state === "never" && x.last) return false;
        if (DQ.state === "bad" && !(x.last && (x.last.status !== "OK" || x.last.validPct < 100))) return false;
        return !DQ.q || fold(x.table + " " + x.field + " " + x.code + " " + x.rule + " " + x.type).indexOf(DQ.q) >= 0;
      });
      if (runAll) runAll.querySelector(".lbl").textContent = "Chạy " + fmt(Math.min(rows.filter(function (x) { return x.active; }).length, 50)) + " quy tắc đang lọc";
      out.appendChild(el("div", "ws-count", fmt(rows.length) + " quy tắc"));
      var totalP = Math.max(1, Math.ceil(rows.length / dqSize));
      if (dqPage > totalP) dqPage = totalP;
      var stIdx = (dqPage - 1) * dqSize;
      out.appendChild(tableOf(["Tài sản · trường", "Tiêu chí / loại", "Quy tắc nghiệp vụ", "Mức độ", "Lần chạy gần nhất", "", ""], rows.slice(stIdx, stIdx + dqSize).map(function (x) {
        var who = el("div", "ws-cell2");
        who.appendChild(lakeLink(x.table));
        who.appendChild(el("span", "mono sub", x.field));
        var kind = el("div", "ws-cell2");
        kind.appendChild(el("span", null, x.dimension));
        kind.appendChild(el("span", "sub", x.type));
        var lastCell = el("div", "ws-cell2");
        if (!x.last) lastCell.appendChild(el("span", "ws-muted", "chưa chạy"));
        else {
          lastCell.appendChild(x.last.status === "OK" ? pctChip(x.last.validPct) : chip("Lỗi khi chạy", "bad", x.last.error));
          lastCell.appendChild(el("span", "sub", ago(x.last.at) + " · " + x.last.by));
        }
        var state = x.active ? chip("Đang áp dụng", "ok") : chip("Đã tắt", "mute");
        var acts = el("div", "ws-row-acts");
        if (canSteward()) {
          var rb = ibtn("ws-btn sm", P.play, "Chạy", function () { runRule(x, reload); }, "Chạy trên kho dữ liệu và ghi kết quả");
          rb.setAttribute("data-rule", x.code);
          acts.appendChild(rb);
          acts.appendChild(moreMenu([[P.edit, "Sửa quy tắc", function () { dqForm(x, null, reload); }],
          [x.active ? P.x : P.check, x.active ? "Tắt quy tắc" : "Bật lại quy tắc", function () {
            confirmBox((x.active ? "Tắt" : "Bật") + " quy tắc " + x.code, x.active ? "Quy tắc sẽ không được chạy nữa (vẫn giữ lịch sử)." : "Quy tắc sẽ được chạy trở lại.", function (why) {
              return call("dqPropose", { action: "toggle", rowid: x.rid, active: !x.active, text: why }).then(function (r) { proposed(r, (x.active ? "Tắt " : "Bật ") + x.code); reload(); });
            });
          }],
          [P.clock, "Lịch sử chạy", function () { runHistory(x); }]]));
        }
        return [who, kind, x.rule, sevChip(x.severity), lastCell, state, acts];
      })));
      renderPager(out, {
        total: rows.length, page: dqPage, size: dqSize, sizes: [20, 50, 100], label: "quy tắc",
        onChange: function (p, sz) { dqPage = p; dqSize = sz; draw(); }
      });
    };
    draw();
  }
  function dqChecks(pane, q) {
    var card3 = el("section", "ws-card");
    pane.appendChild(card3);
    cardHead(card3, "Kết quả kiểm tra gần nhất theo trường");
    if (!q.checks.length) { empty(card3, "Chưa có kết quả kiểm tra", "Kết quả được ghi khi chạy quy tắc (từ giao diện hoặc pipeline chất lượng)."); return; }
    var ckPage = 1, ckSize = 20, ckQ = "";
    var tools = el("div", "ws-filters");
    tools.appendChild(filterBox("Lọc theo tên bảng, trường, tiêu chí…", function (v) { ckQ = v; ckPage = 1; drawCk(); }));
    tools.appendChild(exportBtn("Xuất kết quả", function () {
      return {
        filename: "ket-qua-chat-luong", sheetName: "KetQuaDQ",
        columns: ["Tài sản", "Trường", "Tiêu chí", "Loại", "Tỷ lệ hợp lệ", "Bản ghi lỗi", "Tổng dòng", "Thời điểm"],
        rows: q.checks.map(function (x) { return [x.table, x.field, x.dimension, x.type, x.validPct == null ? "" : x.validPct + "%", x.invalid, x.total, day(x.at)]; })
      };
    }));
    card3.appendChild(tools);
    var out = el("div");
    card3.appendChild(out);
    var drawCk = function () {
      out.innerHTML = "";
      var rows = q.checks.filter(function (x) { return !ckQ || fold(x.table + " " + x.field + " " + x.dimension + " " + x.type).indexOf(ckQ) >= 0; });
      var pages = Math.max(1, Math.ceil(rows.length / ckSize));
      if (ckPage > pages) ckPage = pages;
      var stIdx = (ckPage - 1) * ckSize;
      out.appendChild(tableOf(["Tài sản", "Trường", "Tiêu chí", "Loại", "Hợp lệ", "Bản ghi lỗi", "Thời điểm"], rows.slice(stIdx, stIdx + ckSize).map(function (x) {
        return [lakeLink(x.table), { mono: x.field }, x.dimension, x.type, pctChip(x.validPct), fmt(x.invalid) + " / " + fmt(x.total), day(x.at)];
      })));
      renderPager(out, {
        total: rows.length, page: ckPage, size: ckSize, sizes: [20, 50, 100], label: "kết quả",
        onChange: function (p, sz) { ckPage = p; ckSize = sz; drawCk(); }
      });
    };
    drawCk();
  }
  function runResult(box, res) {
    var facts = el("div", "ws-facts four");
    [["Bản ghi kiểm tra", fmt(res.total)], ["Bản ghi lỗi", fmt(res.invalid)], ["Tỷ lệ hợp lệ", res.validPct + "%"], ["Thời gian chạy", (res.ms / 1000).toFixed(1) + " s"]].forEach(function (f, i) {
      var x = el("div", "ws-fact" + (i === 2 ? (res.validPct >= 99 ? " ok" : res.validPct >= 90 ? " warn" : " bad") : ""));
      x.appendChild(el("b", null, f[1]));
      x.appendChild(el("span", null, f[0]));
      facts.appendChild(x);
    });
    box.appendChild(facts);
    var s = res.sample || { columns: [], rows: [] };
    if (s.rows.length) {
      box.appendChild(el("div", "ws-sec", "Bản ghi lỗi mẫu (tối đa 20)"));
      box.appendChild(tableOf(s.columns, s.rows.map(function (r) { return r.map(function (v) { return v === null ? { mono: "NULL" } : { mono: String(v) }; }); })));
    } else if (!res.invalid) box.appendChild(el("div", "ws-note ok", "Không có bản ghi vi phạm."));
    if (res.sql) {
      var det = el("details", "ws-sqlbox");
      det.appendChild(el("summary", null, "Câu SQL phát hiện vi phạm"));
      det.appendChild(el("pre", "mono", res.sql));
      box.appendChild(det);
    }
  }
  function runRule(x, done) {
    modal("Chạy quy tắc · " + x.field + " · " + x.type, function (body) {
      body.appendChild(el("p", "ws-muted", x.table + " · " + x.rule));
      var box = el("div");
      body.appendChild(box);
      box.appendChild(el("div", "ws-wait", "Đang chạy trên kho dữ liệu… bảng lớn có thể mất vài chục giây."));
      call("dqRun", { code: x.code }, 400000).then(function (res) {
        box.innerHTML = "";
        runResult(box, res);
        if (done) done(res);
      }).catch(function (e) { fail(box, e); });
    }, true);
  }
  function runMany(list, done) {
    list = list.slice(0, 50);
    if (!list.length) { toast("warn", "Không có quy tắc", "Không có quy tắc đang áp dụng trong danh sách đang lọc."); return; }
    var stop = false;
    modal("Chạy " + list.length + " quy tắc", function (body, close) {
      var head = el("div", "ws-wait", "Đang chạy…");
      body.appendChild(head);
      var bar = el("div", "ws-bar big"), fill = el("i", "hi");
      fill.style.width = "2%";
      bar.appendChild(fill);
      body.appendChild(bar);
      var log = el("div", "ws-runlog");
      body.appendChild(log);
      var acts = el("div", "ws-acts");
      var stopB = btn("ws-btn", "Dừng", function () { stop = true; stopB.disabled = true; });
      acts.appendChild(stopB);
      body.appendChild(acts);
      var ok = 0, bad = 0, i = 0;
      var next = function () {
        if (stop || i >= list.length) {
          head.textContent = (stop ? "Đã dừng" : "Xong") + " · " + ok + " chạy được · " + bad + " lỗi";
          head.classList.add("done");
          stopB.remove();
          acts.appendChild(btn("ws-btn pri", "Đóng", function () { close(); if (done) done(); }));
          return;
        }
        var x = list[i++];
        head.textContent = "Đang chạy " + i + "/" + list.length + " · " + x.table + "." + x.field;
        call("dqRun", { code: x.code }, 400000).then(function (r) {
          ok++;
          log.appendChild(rowItem(r.invalid ? P.alert : P.check, x.field + " · " + x.type, x.table + " · " + fmt(r.invalid) + " / " + fmt(r.total) + " lỗi", pctChip(r.validPct), null, r.invalid ? "warn" : ""));
        }, function (e) {
          bad++;
          log.appendChild(rowItem(P.alert, x.field + " · " + x.type, x.table + " · " + e.message, chip("Lỗi", "bad"), null, "warn"));
        }).then(function () { fill.style.width = Math.round(100 * i / list.length) + "%"; next(); });
      };
      next();
    }, true);
  }
  function runHistory(x) {
    modal("Lịch sử chạy · " + x.code, function (body) {
      var box = el("div");
      body.appendChild(box);
      skel(box, 3, "row");
      call("dqRuns", { code: x.code }).then(function (r) {
        box.innerHTML = "";
        if (!r.runs.length) empty(box, "Chưa chạy lần nào", "Bấm Chạy để kiểm tra quy tắc trên kho dữ liệu.");
        else box.appendChild(tableOf(["Thời điểm", "Người chạy", "Kết quả", "Bản ghi lỗi", "Thời gian"], r.runs.map(function (u) {
          return [day(u.at) + " " + String(u.at).slice(11, 16), u.by, u.status === "OK" ? pctChip(u.validPct) : chip("Lỗi", "bad", u.error),
          u.status === "OK" ? fmt(u.invalid) + " / " + fmt(u.total) : u.error, (u.ms / 1000).toFixed(1) + " s"];
        })));
        if (r.sql) {
          var det = el("details", "ws-sqlbox");
          det.appendChild(el("summary", null, "Câu SQL phát hiện vi phạm"));
          det.appendChild(el("pre", "mono", r.sql));
          box.appendChild(det);
        }
      }).catch(function (e) { fail(box, e); });
    }, true);
  }
  function specOf(x) {
    var p = x.params || {};
    return {
      table: x.table, field: x.field, type: x.typeCode || "completeness", keys: String(x.keys || "").split(",").map(function (k) { return k.trim(); }).filter(Boolean),
      severity: x.severity || "MEDIUM", filter: x.filter || "", rule: x.rule || "", pattern: p.pattern || "", values: p.values || [], min: p.min, max: p.max,
      refTable: x.refTable || p.ref_table || "", refField: x.refField || p.ref_field || "", days: p.days || 1
    };
  }
  function dqForm(x, presetTable, after) {
    var edit = !!x;
    modal(edit ? "Sửa quy tắc · " + x.code : "Tạo quy tắc chất lượng", function (body, close) {
      lakeList();
      var spec = edit ? specOf(x) : { table: presetTable || "", field: "", type: "completeness", keys: [], severity: "MEDIUM", filter: "", rule: "", values: [], days: 1 };
      var form = el("div", "ws-form");
      body.appendChild(form);
      var tIn = el("input", "ws-input mono");
      tIn.value = spec.table;
      tIn.placeholder = "Tên bảng trên lake, ví dụ ONEBSS_CSS_KHUVUC";
      tIn.setAttribute("list", "dgWsLakeList");
      tIn.id = "dgWsDqTable";
      if (edit) tIn.disabled = true;
      fieldOf(form, "Tài sản (bảng lake)", tIn, null, true);
      var fSel = selectOf([["", "— chọn bảng trước —"]], "");
      fSel.id = "dgWsDqField";
      if (edit) fSel.disabled = true;
      fieldOf(form, "Trường kiểm tra", fSel);
      var tySel = selectOf(DQ_TYPES.filter(function (t) { return t[0] !== "custom_sql" || isAdmin(); }).map(function (t) { return [t[0], t[1]]; }), spec.type);
      tySel.id = "dgWsDqType";
      var tyF = fieldOf(form, "Loại kiểm tra", tySel, " ");
      var params = el("div", "ws-field full ws-dq-params");
      form.appendChild(params);
      var keys = el("div", "ws-pickchips");
      fieldOf(form, "Cột nhận diện bản ghi lỗi", keys, "Chọn 1–3 cột (mã, phân vùng…) để xem được bản ghi nào lỗi", true);
      var sevSel = selectOf(SEV.map(function (s) { return [s[0], s[1]]; }), spec.severity);
      fieldOf(form, "Mức độ nghiêm trọng", sevSel);
      var flt = el("input", "ws-input mono");
      flt.value = spec.filter;
      flt.placeholder = "Ví dụ: TRANG_THAI = 1";
      fieldOf(form, "Điều kiện lọc (tuỳ chọn)", flt, "Để trống = kiểm tra toàn bộ bảng");
      var ruleTx = el("textarea", "ws-input");
      ruleTx.rows = 2;
      ruleTx.value = spec.rule;
      ruleTx.placeholder = "Để trống = mô tả tự sinh theo loại kiểm tra";
      fieldOf(form, "Quy tắc nghiệp vụ", ruleTx, null, true);
      var why = el("textarea", "ws-input");
      why.rows = 2;
      why.placeholder = "Lý do / căn cứ (người duyệt đọc)";
      fieldOf(form, "Ghi chú cho người duyệt", why, null, true);
      var out = el("div", "ws-dq-out");
      body.appendChild(out);
      var cols = [], picked = spec.keys.slice(), inputs = {};
      var paintKeys = function () {
        keys.innerHTML = "";
        if (!cols.length) { keys.appendChild(el("span", "ws-muted", "Chọn bảng để hiện danh sách cột")); return; }
        cols.forEach(function (c) {
          if (c.code === fSel.value) return;
          var on = picked.indexOf(c.code) >= 0;
          var b = btn("ws-pick" + (on ? " on" : ""), c.code + (c.key ? " 🔑" : ""), function () {
            if (on) picked = picked.filter(function (k) { return k !== c.code; });
            else if (picked.length < 3) picked.push(c.code);
            else { toast("warn", "Tối đa 3 cột", "Bỏ chọn một cột trước."); return; }
            paintKeys();
          });
          keys.appendChild(b);
        });
      };
      var loadedT = null;
      var loadCols = function () {
        var t = tIn.value.trim().toUpperCase();
        if (t === loadedT) return;
        loadedT = t;
        fSel.innerHTML = "";
        cols = [];
        if (!t) { fSel.appendChild(selectOf([["", "— chọn bảng trước —"]]).firstChild); paintKeys(); return; }
        fSel.appendChild(selectOf([["", "Đang tải cột…"]]).firstChild);
        call("dqColumns", { table: t }).then(function (r) {
          cols = r.columns;
          fSel.innerHTML = "";
          cols.forEach(function (c) { var o = el("option", null, c.code + " · " + c.type); o.value = c.code; fSel.appendChild(o); });
          if (spec.field) fSel.value = spec.field;
          suggestKeys();
          paintKeys();
        }).catch(function (e) { fSel.innerHTML = ""; fSel.appendChild(selectOf([["", "Không đọc được cột"]]).firstChild); out.innerHTML = ""; fail(out, e); });
      };
      tIn.addEventListener("change", function () { if (tIn.value.trim().toUpperCase() === loadedT) return; spec.field = ""; picked = []; loadCols(); });
      var suggestKeys = function () {
        picked = picked.filter(function (k) { return k !== fSel.value; });
        if (!picked.length) picked = cols.filter(function (c) { return c.key && c.code !== fSel.value; }).slice(0, 2).map(function (c) { return c.code; });
      };
      fSel.addEventListener("change", function () { suggestKeys(); paintKeys(); });
      var paintParams = function () {
        params.innerHTML = "";
        inputs = {};
        var ty = tySel.value;
        var info = DQ_TYPES.filter(function (t) { return t[0] === ty; })[0];
        tyF.querySelector(".h").textContent = info ? info[2] : "";
        var grid = el("div", "ws-form inner");
        var add = function (key, text, input, hint, full) { inputs[key] = input; fieldOf(grid, text, input, hint, full); };
        if (ty === "pattern") {
          var p = el("input", "ws-input mono"); p.value = spec.pattern || ""; p.placeholder = "^[0-9]{10}$";
          add("pattern", "Mẫu (biểu thức chính quy)", p, "Cú pháp REGEXP của StarRocks", true);
        } else if (ty === "allowed_values") {
          var v = el("textarea", "ws-input mono"); v.rows = 3; v.value = (spec.values || []).join("\n");
          add("values", "Các giá trị cho phép (mỗi dòng một giá trị)", v, null, true);
        } else if (ty === "range") {
          var mn = el("input", "ws-input mono"); mn.type = "number"; mn.value = spec.min === undefined || spec.min === null ? "" : spec.min;
          var mx = el("input", "ws-input mono"); mx.type = "number"; mx.value = spec.max === undefined || spec.max === null ? "" : spec.max;
          add("min", "Nhỏ nhất", mn); add("max", "Lớn nhất", mx);
        } else if (ty === "referential_integrity") {
          var rt = el("input", "ws-input mono"); rt.value = spec.refTable || ""; rt.setAttribute("list", "dgWsLakeList"); rt.placeholder = "Bảng tham chiếu trên lake";
          var rf = selectOf([["", "— chọn bảng tham chiếu —"]], "");
          var loadRef = function () {
            var t = rt.value.trim().toUpperCase();
            if (!t) return;
            call("dqColumns", { table: t }).then(function (r) {
              rf.innerHTML = "";
              r.columns.forEach(function (c) { var o = el("option", null, c.code); o.value = c.code; rf.appendChild(o); });
              if (spec.refField) rf.value = spec.refField;
            }).catch(function (e) { toast("error", "Không đọc được bảng tham chiếu", e.message); });
          };
          rt.addEventListener("change", loadRef);
          add("refTable", "Bảng tham chiếu", rt); add("refField", "Trường tham chiếu", rf);
          loadRef();
        } else if (ty === "freshness") {
          var dy = el("input", "ws-input mono"); dy.type = "number"; dy.min = "1"; dy.value = spec.days || 1;
          add("days", "Không cũ quá (ngày)", dy, "Trường kiểm tra phải là kiểu ngày giờ");
        } else if (ty === "custom_sql") {
          var sq = el("textarea", "ws-input mono"); sq.rows = 6; sq.placeholder = "SELECT ... FROM TEN_BANG t WHERE <điều kiện vi phạm>";
          add("sql", "Câu SELECT trả về bản ghi vi phạm", sq, "Chỉ một câu SELECT, chỉ đọc", true);
          add("dimension", "Tiêu chí chất lượng", selectOf(DAMA.map(function (d) { return [d, d]; }), "Tính hợp lệ"));
        }
        if (grid.children.length) params.appendChild(grid);
        params.style.display = grid.children.length ? "" : "none";
      };
      tySel.addEventListener("change", paintParams);
      var collect = function () {
        var s = { table: tIn.value.trim().toUpperCase(), field: fSel.value, type: tySel.value, keys: picked.slice(), severity: sevSel.value, filter: flt.value.trim(), rule: ruleTx.value.trim() };
        Object.keys(inputs).forEach(function (k) {
          var v = inputs[k].value;
          if (k === "values") s.values = v.split(/\r?\n|,/).map(function (y) { return y.trim(); }).filter(Boolean);
          else if (k === "days") s.days = parseInt(v, 10) || 1;
          else s[k] = v.trim();
        });
        if (!s.table || !s.field) throw new Error("Chọn bảng và trường kiểm tra.");
        return s;
      };
      var guard = function (fn) { return function () { try { fn(collect()); } catch (e) { toast("warn", "Chưa đủ thông tin", e.message); } }; };
      var acts = el("div", "ws-acts");
      if (edit && (isAdmin() || String(x.by).toUpperCase() === me())) {
        var del = ibtn("ws-btn danger", P.trash, "Xóa quy tắc", function () {
          wsConfirm("Xóa quy tắc chất lượng?", "Gửi đề xuất xóa quy tắc " + x.code + "?", function () {
            call("dqPropose", { action: "delete", rowid: x.rid, text: why.value.trim() }).then(function (r) { proposed(r, "Xóa quy tắc " + x.code); close(); if (after) after(); })
              .catch(function (e) { toast("error", "Không gửi được", e.message); });
          }, { okText: "Xóa quy tắc", danger: true });
        });
        acts.appendChild(del);
        acts.appendChild(el("span", "sp"));
      }
      acts.appendChild(ibtn("ws-btn", P.code, "Xem SQL", guard(function (s) {
        out.innerHTML = "";
        call("dqPreview", { spec: s }).then(function (r) {
          out.innerHTML = "";
          out.appendChild(el("div", "ws-sec", "Mã " + r.code + " · " + r.dimension + " · " + r.typeLabel));
          out.appendChild(el("pre", "ws-pre mono", r.sql));
        }).catch(function (e) { fail(out, e); });
      })));
      var tryB = ibtn("ws-btn", P.play, "Chạy thử", guard(function (s) {
        out.innerHTML = "";
        out.appendChild(el("div", "ws-wait", "Đang chạy thử trên kho dữ liệu (không ghi kết quả)…"));
        tryB.disabled = true;
        call("dqTry", { spec: s }, 400000).then(function (r) { out.innerHTML = ""; runResult(out, r); }).catch(function (e) { fail(out, e); })
          .then(function () { tryB.disabled = false; });
      }));
      tryB.id = "dgWsDqTry";
      acts.appendChild(tryB);
      var send = ibtn("ws-btn pri", P.send, edit ? "Gửi đề xuất sửa" : "Gửi đề xuất", guard(function (s) {
        send.disabled = true;
        call("dqPropose", { action: edit ? "update" : "create", rowid: edit ? x.rid : undefined, spec: s, text: why.value.trim() }).then(function (r) {
          proposed(r, (edit ? "Sửa quy tắc " : "Quy tắc mới ") + r.code);
          close();
          if (after) after();
        }).catch(function (e) { send.disabled = false; toast("error", "Không gửi được", e.message); });
      }));
      send.id = "dgWsDqSend";
      acts.appendChild(send);
      body.appendChild(acts);
      paintParams();
      loadCols();
      if (edit && spec.type === "custom_sql") {
        if (inputs.dimension && x.dimension) inputs.dimension.value = x.dimension;
        call("dqRuns", { code: x.code }).then(function (r) { if (inputs.sql && !inputs.sql.value) inputs.sql.value = r.sql || ""; }).catch(function () { });
      }
    }, true);
  }

  // ------------------------------------------------------------------ Bảo mật & Người dùng (shared helpers kept for dg-ws-admin.js)
  var PII_TAG = { CNNC: "Cá nhân nhạy cảm", CNCB: "Cá nhân cơ bản" };
  var PPL = { tab: "users", q: "", role: "", status: "", sel: null };
  function usersTab(pane, people) {
    var card = el("section", "ws-card");
    pane.appendChild(card);
    var uPage = 1, uSize = 25;
    var tools = el("div", "ws-filters");
    tools.appendChild(filterBox("Tìm theo tài khoản, tên, email…", function (v) { PPL.q = v; uPage = 1; draw(); }));
    var rs = el("select", "ws-select sm");
    [["", "Tất cả vai trò"]].concat(people.roles.map(function (r) { return [r.code, r.code + " · " + r.users]; })).forEach(function (o) { var op = el("option", null, o[1]); op.value = o[0]; rs.appendChild(op); });
    rs.value = PPL.role;
    rs.addEventListener("change", function () { PPL.role = rs.value; uPage = 1; draw(); });
    tools.appendChild(rs);
    var ss = el("select", "ws-select sm");
    [["", "Tất cả trạng thái"], ["on", "Đang hoạt động"], ["off", "Đã khóa"]].forEach(function (o) { var op = el("option", null, o[1]); op.value = o[0]; ss.appendChild(op); });
    ss.value = PPL.status;
    ss.addEventListener("change", function () { PPL.status = ss.value; uPage = 1; draw(); });
    tools.appendChild(ss);
    card.appendChild(tools);
    var out = el("div");
    card.appendChild(out);
    var draw = function () {
      out.innerHTML = "";
      var rows = people.users.filter(function (u) {
        if (PPL.role && u.role !== PPL.role) return false;
        if (PPL.status === "on" && !u.enabled) return false;
        if (PPL.status === "off" && u.enabled) return false;
        return !PPL.q || fold(u.code + " " + u.name + " " + u.email + " " + u.province).indexOf(PPL.q) >= 0;
      });
      out.appendChild(el("div", "ws-count", fmt(rows.length) + " tài khoản"));
      var pages = Math.max(1, Math.ceil(rows.length / uSize));
      if (uPage > pages) uPage = pages;
      var stIdx = (uPage - 1) * uSize;
      out.appendChild(tableOf(["Tài khoản", "Họ tên", "Vai trò", "Trạng thái", "Đơn vị / Phạm vi", "Hoạt động", ""], rows.slice(stIdx, stIdx + uSize).map(function (u) {
        var acts = el("div", "ws-row-acts");
        acts.appendChild(btn("ws-btn sm", "Đổi vai trò", function () { roleChange(u, people); }));
        var lk = btn("ws-btn sm", u.enabled ? "Khóa" : "Mở khóa", function () {
          confirmBox(u.enabled ? "Khóa tài khoản " + u.code : "Mở khóa tài khoản " + u.code, u.enabled ? "Người dùng sẽ không đăng nhập được sau khi đề xuất được duyệt." : "Tài khoản sẽ đăng nhập lại được sau khi đề xuất được duyệt.",
            function (why) { return propose("SECTB_USER_DEF", { updates: [{ rid: u.rid, values: { USER_STATUS: u.enabled ? "Disable" : "Enable" } }], text: why }, (u.enabled ? "Khóa " : "Mở khóa ") + u.code); });
        });
        lk.setAttribute("data-user", u.code);
        acts.appendChild(lk);
        var orgMeta = [u.province, u.scopes ? fmt(u.scopes) + " phạm vi" : ""].filter(Boolean).join(" · ") || "–";
        return [{ mono: u.code }, u.name, chip(u.role || "–", "dom"), u.enabled ? chip("Hoạt động", "ok") : chip("Đã khóa", "bad"), orgMeta, u.lastSeen ? ago(u.lastSeen) : "–", acts];
      })));
      renderPager(out, {
        total: rows.length, page: uPage, size: uSize, sizes: [25, 50, 100], label: "tài khoản",
        onChange: function (p, sz) { uPage = p; uSize = sz; draw(); }
      });
    };
    draw();
  }
  function confirmBox(title, text, run) {
    modal(title, function (body, close) {
      body.appendChild(el("p", "ws-muted", text));
      var why = el("textarea", "ws-input");
      why.rows = 3;
      why.placeholder = "Lý do / căn cứ (bắt buộc)";
      why.id = "dgWsConfirmReason";
      body.appendChild(why);
      var acts = el("div", "ws-acts");
      acts.appendChild(btn("ws-btn", "Hủy", close));
      var go2 = ibtn("ws-btn pri", P.send, "Gửi đề xuất", function () {
        if (why.value.trim().length < 5) { toast("warn", "Thiếu lý do", "Ghi lý do (ít nhất 5 ký tự)."); why.focus(); return; }
        go2.disabled = true;
        run(why.value.trim()).then(function () { close(); }).catch(function (e) { go2.disabled = false; toast("error", "Không gửi được", e.message); });
      });
      go2.id = "dgWsConfirmSend";
      acts.appendChild(go2);
      body.appendChild(acts);
      setTimeout(function () { why.focus(); }, 50);
    });
  }
  function roleChange(u, people) {
    modal("Đổi vai trò · " + u.code, function (body, close) {
      body.appendChild(el("p", "ws-muted", "Hiện tại: " + (u.role || "chưa có") + ". Vai trò quyết định menu, bảng được xem và quyền duyệt."));
      var sel = el("select", "ws-input");
      people.roles.forEach(function (r) { var o = el("option", null, r.code + (r.name ? " · " + r.name : "") + " (" + r.users + " người)"); o.value = r.code; sel.appendChild(o); });
      sel.value = u.role;
      sel.id = "dgWsRoleSelect";
      body.appendChild(sel);
      var why = el("textarea", "ws-input");
      why.rows = 2;
      why.placeholder = "Lý do (bắt buộc)";
      body.appendChild(why);
      var acts = el("div", "ws-acts");
      acts.appendChild(btn("ws-btn", "Hủy", close));
      var s = ibtn("ws-btn pri", P.send, "Gửi đề xuất", function () {
        if (sel.value === u.role) { toast("warn", "Chưa đổi", "Hãy chọn vai trò khác."); return; }
        if (why.value.trim().length < 5) { toast("warn", "Thiếu lý do", "Ghi lý do (ít nhất 5 ký tự)."); return; }
        s.disabled = true;
        propose("SECTB_USER_DEF", { updates: [{ rid: u.rid, values: { ROLE_CODE: sel.value } }], text: why.value.trim() }, "Đổi vai trò " + u.code + " → " + sel.value)
          .then(close).catch(function (e) { s.disabled = false; toast("error", "Không gửi được", e.message); });
      });
      s.id = "dgWsRoleSend";
      acts.appendChild(s);
      body.appendChild(acts);
    });
  }
  function userForm(u, people) {
    modal("Thêm người dùng (đăng nhập SSO)", function (body, close) {
      body.appendChild(el("p", "ws-muted", "Tài khoản đăng nhập qua SSO, không đặt mật khẩu ở đây. Tài khoản có hiệu lực sau khi một ADMIN khác duyệt."));
      var f = el("div", "ws-form");
      var inp = {};
      [["USER_CODE", "Tài khoản *", "text"], ["USER_DESC", "Họ tên *", "text"], ["USER_EMAIL", "Email", "text"], ["PROVINCE_CODE", "Đơn vị / tỉnh", "text"]].forEach(function (x) {
        var w = el("label", "ws-field");
        w.appendChild(el("span", "l", x[1]));
        var i = el("input", "ws-input");
        i.setAttribute("data-col", x[0]);
        inp[x[0]] = i;
        w.appendChild(i);
        f.appendChild(w);
      });
      var w2 = el("label", "ws-field");
      w2.appendChild(el("span", "l", "Vai trò *"));
      var sel = el("select", "ws-input");
      sel.setAttribute("data-col", "ROLE_CODE");
      (people ? people.roles : []).forEach(function (r) { var o = el("option", null, r.code); o.value = r.code; sel.appendChild(o); });
      sel.value = "VNPT_READ";
      w2.appendChild(sel);
      f.appendChild(w2);
      body.appendChild(f);
      var why = el("textarea", "ws-input");
      why.rows = 2;
      why.placeholder = "Lý do / căn cứ (bắt buộc)";
      body.appendChild(why);
      var acts = el("div", "ws-acts");
      acts.appendChild(btn("ws-btn", "Hủy", close));
      var s = ibtn("ws-btn pri", P.send, "Gửi đề xuất", function () {
        var code = inp.USER_CODE.value.trim(), name = inp.USER_DESC.value.trim();
        if (!/^[A-Za-z0-9_.@-]{3,100}$/.test(code)) { toast("warn", "Tài khoản không hợp lệ", "3–100 ký tự: chữ, số, _ . @ -"); return; }
        if (people && people.users.some(function (x) { return x.code.toUpperCase() === code.toUpperCase(); })) { toast("warn", "Đã có tài khoản", code + " đã tồn tại."); return; }
        if (!name) { toast("warn", "Thiếu họ tên", "Nhập họ tên người dùng."); return; }
        if (why.value.trim().length < 5) { toast("warn", "Thiếu lý do", "Ghi lý do (ít nhất 5 ký tự)."); return; }
        var vals = { USER_CODE: code, USER_DESC: name, ROLE_CODE: sel.value, USER_STATUS: "Enable" };
        if (inp.USER_EMAIL.value.trim()) vals.USER_EMAIL = inp.USER_EMAIL.value.trim();
        if (inp.PROVINCE_CODE.value.trim()) vals.PROVINCE_CODE = inp.PROVINCE_CODE.value.trim();
        s.disabled = true;
        propose("SECTB_USER_DEF", { inserts: [{ values: vals }], text: why.value.trim() }, "Thêm người dùng " + code).then(close)
          .catch(function (e) { s.disabled = false; toast("error", "Không gửi được", e.message); });
      });
      s.id = "dgWsUserSend";
      acts.appendChild(s);
      body.appendChild(acts);
    }, true);
  }

  // ------------------------------------------------------------------ Biến hệ thống (@@) (Unified single-source UX)
  var VARS = { q: "", f: "", limit: 80, tab: "vars" };
  var VAR_PRESETS = [
    ["Hôm nay (YYYYMMDD)", "TO_CHAR(SYSDATE,'YYYYMMDD')", "DATE_FORMAT(CURRENT_DATE(),'%Y%m%d')"],
    ["Hôm qua (YYYYMMDD)", "TO_CHAR(SYSDATE-1,'YYYYMMDD')", "DATE_FORMAT(DATE_SUB(CURRENT_DATE(), INTERVAL 1 DAY),'%Y%m%d')"],
    ["Tháng hiện tại (YYYYMM)", "TO_CHAR(SYSDATE,'YYYYMM')", "DATE_FORMAT(CURRENT_DATE(),'%Y%m')"],
    ["Tháng trước (YYYYMM)", "TO_CHAR(ADD_MONTHS(SYSDATE,-1),'YYYYMM')", "DATE_FORMAT(DATE_SUB(CURRENT_DATE(), INTERVAL 1 MONTH),'%Y%m')"],
    ["Đầu tháng (YYYYMMDD)", "TO_CHAR(TRUNC(SYSDATE,'MM'),'YYYYMMDD')", "DATE_FORMAT(DATE_TRUNC('month', CURRENT_DATE()),'%Y%m%d')"]
  ];
  function varForm(v) {
    modal(v ? "Sửa biến · " + v.code : "Thêm biến hệ thống", function (body, close) {
      var f = el("div", "ws-form");
      var inp = {};
      var field = function (key, lbl, kind, val, full, hint) {
        var w = el("label", "ws-field" + (full ? " full" : ""));
        w.appendChild(el("span", "l", lbl));
        var i = kind === "area" ? el("textarea", "ws-input") : kind === "select" ? el("select", "ws-input") : el("input", "ws-input");
        if (kind === "area") i.rows = 2;
        if (kind === "select") ["", "NUMBER", "VARCHAR2", "DATE"].forEach(function (o) { var op = el("option", null, o || "(tự động)"); op.value = o; i.appendChild(op); });
        i.value = val || "";
        i.setAttribute("data-col", key);
        inp[key] = i;
        w.appendChild(i);
        if (hint) w.appendChild(el("small", "ws-muted", hint));
        f.appendChild(w);
        return w;
      };
      if (!v) field("CODE", "Tên biến *", "text", "", false, "Chữ in hoa, số, dấu _; tự thêm @@ hai đầu (tối đa 46 ký tự)");
      field("TYPE", "Kiểu dữ liệu", "select", v ? v.type : "", false);

      // 1-click Date/Month Presets (auto-generates unified value + both dialect expressions)
      var prWrap = el("div", "ws-field full");
      prWrap.appendChild(el("span", "l", "Mẫu giá trị tự tính theo ngày (tùy chọn — bấm để điền nhanh)"));
      var prRow = el("div", "ws-preset-row");
      VAR_PRESETS.forEach(function (pr) {
        prRow.appendChild(btn("ws-preset-pill", pr[0], function () {
          inp.ORACLE.value = pr[1];
          inp.STARROCKS.value = pr[2];
          toast("info", "Đã áp dụng mẫu", pr[0] + " (đã tự sinh cú pháp đồng bộ cho cả kho phân tích).");
        }));
      });
      prWrap.appendChild(prRow);
      f.appendChild(prWrap);

      field("ORACLE", "Giá trị / biểu thức dùng chung" + (v ? "" : " *"), "area", v ? (v.oracle || v.starrocks) : "", true, "Nhập 1 giá trị cố định (ví dụ: 202611, 'HN') hoặc dùng mẫu ngày ở trên. Hệ thống tự đồng bộ cho kho phân tích.");
      field("STARROCKS", "Biểu thức riêng cho kho phân tích (tùy chọn — để trống để tự đồng bộ)", "area", v ? (v.starrocks || "") : "", true, "Chỉ cần điền nếu câu biểu thức có hàm ngày/chuỗi khác giữa hệ cũ và kho mới. Với giá trị cố định, để trống hệ thống tự đồng bộ.");
      field("DESC", "Mô tả", "text", v ? v.desc : "", true);
      body.appendChild(f);
      var why = el("textarea", "ws-input");
      why.rows = 2;
      why.placeholder = "Lý do (bắt buộc)";
      why.id = "dgWsVarReason";
      body.appendChild(why);
      if (v && v.used) body.appendChild(el("p", "ws-note", v.used + " mẫu SQL đang dùng biến này: sau khi được duyệt, giá trị mới sẽ áp dụng ở lần chạy tiếp theo."));
      var acts = el("div", "ws-acts");
      acts.appendChild(btn("ws-btn", "Hủy", close));
      var s = ibtn("ws-btn pri", P.send, "Gửi đề xuất", function () {
        var code = v ? v.code : "@@" + inp.CODE.value.trim().toUpperCase().replace(/^@@|@@$/g, "") + "@@";
        if (!v) {
          if (!/^@@[A-Z0-9_]{2,46}@@$/.test(code)) { toast("warn", "Tên biến không hợp lệ", "Chỉ chữ in hoa, số, dấu _ (2–46 ký tự)."); return; }
          if (VARS.data && VARS.data.variables.some(function (x) { return x.code.toUpperCase() === code; })) { toast("warn", "Đã có biến", code + " đã tồn tại: dùng Sửa."); return; }
          if (!inp.ORACLE.value.trim()) { toast("warn", "Thiếu giá trị", "Nhập giá trị hoặc biểu thức cho biến."); return; }
        }
        if (why.value.trim().length < 5) { toast("warn", "Thiếu lý do", "Ghi lý do (ít nhất 5 ký tự)."); return; }
        var ora = inp.ORACLE.value.trim();
        // Auto-sync unified value to StarRocks when user left the optional override blank
        var sr = inp.STARROCKS.value.trim() || ora;
        var desc = inp.DESC.value.trim(), type = inp.TYPE.value;
        var jobs = [];
        var base = function (val) { var o = { PURPOSE_CODE: "DYNAMIC_SYSTEMVAR", LOV_CODE: code, LOV_VALUE: val }; if (desc) o.LOV_DESC = desc; if (type) o.DATA_TYPE = type; return o; };
        var changed = function (a, b) { return String(a || "").trim() !== String(b || "").trim(); };
        if (!v) {
          jobs.push(["PARTB_STATIC_ALLCODES", { inserts: [{ values: base(ora) }] }, "Thêm biến " + code + " (lưu trữ chính)"]);
          if (sr) jobs.push(["PARTB_STATIC_ALLCODES_PRO", { inserts: [{ values: base(sr) }] }, "Đồng bộ biến " + code + " (kho phân tích)"]);
        } else {
          var oraVals = {};
          if (changed(ora, v.oracle)) oraVals.LOV_VALUE = ora;
          if (changed(desc, v.desc)) oraVals.LOV_DESC = desc;
          if (changed(type, v.type)) oraVals.DATA_TYPE = type;
          if (v.oraRid && Object.keys(oraVals).length) jobs.push(["PARTB_STATIC_ALLCODES", { updates: [{ rid: v.oraRid, values: oraVals }] }, "Sửa biến " + code]);
          if (!v.oraRid && ora) jobs.push(["PARTB_STATIC_ALLCODES", { inserts: [{ values: base(ora) }] }, "Đồng bộ biến " + code]);
          if (v.srRid && changed(sr, v.starrocks)) jobs.push(["PARTB_STATIC_ALLCODES_PRO", { updates: [{ rid: v.srRid, values: { LOV_VALUE: sr } }] }, "Cập nhật biến " + code + " (kho phân tích)"]);
          if (!v.srRid && sr) jobs.push(["PARTB_STATIC_ALLCODES_PRO", { inserts: [{ values: base(sr) }] }, "Đồng bộ biến " + code + " (kho phân tích)"]);
        }
        if (!jobs.length) { toast("warn", "Chưa có thay đổi", "Hãy sửa ít nhất một thông tin."); return; }
        s.disabled = true;
        jobs.reduce(function (p, j) { return p.then(function () { return propose(j[0], Object.assign({ text: why.value.trim() }, j[1]), j[2]); }); }, Promise.resolve())
          .then(close).catch(function (e) { s.disabled = false; toast("error", "Không gửi được", e.message); });
      });
      s.id = "dgWsVarSend";
      acts.appendChild(s);
      body.appendChild(acts);
    }, true);
  }

  // ================================================================== workspace v3 (2026-11-21): audit, organisation, bulk edits
  // ------------------------------------------------------------------ Nhật ký kiểm toán (ADMIN)
  var AUD = { days: 7, kind: "", user: "", q: "", limit: 150 };
  var AUD_KIND = {
    change: ["Đề xuất", "info", P.edit], decision: ["Quyết định", "ok", P.check], emergency: ["Khẩn cấp", "bad", P.alert],
    access: ["Ngoài quyền", "warn", P.lock], studio: ["Truy vấn SQL", "dom", P.code], dq: ["Chất lượng", "mute", P.gauge]
  };
  var AUD_STATUS = {
    PENDING: ["Chờ duyệt", "warn"], APPLIED: ["Đã áp dụng", "ok"], APPROVED: ["Đã duyệt", "ok"], REJECTED: ["Từ chối", "bad"], FAILED: ["Lỗi", "bad"],
    CANCELLED: ["Đã hủy", "mute"], EMERGENCY: ["Khẩn cấp", "bad"], SUCCESS: ["Thành công", "ok"], ERROR: ["Lỗi", "bad"], OK: ["Thành công", "ok"],
    BLOCKED: ["Bị chặn", "bad"], LOGGED: ["Ghi nhận", "warn"]
  };
  function pageAudit(view) {
    var data = null, audPage = 1, audSize = 25;
    var exp = exportBtn("Xuất nhật ký", function () {
      if (!data) return null;
      return {
        filename: "nhat-ky-kiem-toan", sheetName: "KiemToan",
        columns: ["Thời điểm", "Người thực hiện", "Loại", "Hành động", "Đối tượng", "Nội dung", "Chi tiết", "Trạng thái", "Mã đề xuất"],
        rows: shown().map(function (e) { return [e.at, e.actor, (AUD_KIND[e.kind] || [e.kind])[0], e.action, e.object, e.title, e.detail, e.status, e.id || ""]; })
      };
    });
    pageHead(view, "Nhật ký kiểm toán", null, exp);
    if (!isAdmin()) { empty(view, "Chỉ ADMIN", "Nhật ký kiểm toán dành cho quản trị viên hệ thống."); return; }
    var tools = el("div", "ws-filters");
    var per = selectOf([["1", "24 giờ qua"], ["7", "7 ngày qua"], ["30", "30 ngày qua"], ["90", "90 ngày qua"], ["365", "12 tháng qua"]], String(AUD.days), "ws-select sm");
    per.addEventListener("change", function () { AUD.days = +per.value; audPage = 1; load(); });
    tools.appendChild(per);
    var who = selectOf([["", "Tất cả người dùng"]], AUD.user, "ws-select sm");
    who.addEventListener("change", function () { AUD.user = who.value; audPage = 1; load(); });
    tools.appendChild(who);
    tools.appendChild(filterBox("Lọc theo nội dung, bảng, câu SQL…", function (v) { AUD.q = v; audPage = 1; paint(); }));
    view.appendChild(tools);
    var kinds = el("div", "ws-kinds");
    view.appendChild(kinds);
    var card = el("section", "ws-card ws-audit");
    view.appendChild(card);
    var shown = function () {
      return data.events.filter(function (e) { return !AUD.q || fold([e.actor, e.object, e.title, e.detail, e.sql].join(" ")).indexOf(AUD.q) >= 0; });
    };
    var paint = function () {
      kinds.innerHTML = "";
      var all = btn("ws-kind" + (AUD.kind ? "" : " on"), "Tất cả", function () { AUD.kind = ""; audPage = 1; load(); });
      kinds.appendChild(all);
      data.kinds.forEach(function (k) {
        var b = btn("ws-kind" + (AUD.kind === k.code ? " on" : ""), k.name + " · " + fmt(k.count), function () { AUD.kind = k.code; audPage = 1; load(); });
        b.setAttribute("data-kind", k.code);
        kinds.appendChild(b);
      });
      card.innerHTML = "";
      var rows = shown();
      var h = cardHead(card, fmt(rows.length) + " sự kiện" + (data.total > data.events.length ? " (hiện " + fmt(data.events.length) + " mới nhất)" : ""));
      h.classList.add("tight");
      if (!rows.length) { empty(card, "Không có sự kiện", "Thử khoảng thời gian dài hơn hoặc bỏ bớt bộ lọc."); return; }
      var pages = Math.max(1, Math.ceil(rows.length / audSize));
      if (audPage > pages) audPage = pages;
      var stIdx = (audPage - 1) * audSize;
      var list = el("div", "ws-tlist");
      rows.slice(stIdx, stIdx + audSize).forEach(function (e) {
        var k = AUD_KIND[e.kind] || [e.kind, "mute", P.dots];
        var r = el(e.id ? "button" : "div", "ws-tl-row" + (e.id ? " click" : ""));
        if (e.id) { r.type = "button"; r.addEventListener("click", function () { openRequest("history", e.id); }); r.title = "Mở đề xuất #" + e.id; }
        var t = el("div", "when");
        t.appendChild(el("b", null, String(e.at).slice(11, 16)));
        t.appendChild(el("span", null, day(e.at)));
        r.appendChild(t);
        r.appendChild(svg(k[2], "ws-tl-ic " + k[1]));
        var mid = el("div", "what");
        var top = el("div", "top");
        top.appendChild(el("b", null, e.actor || "–"));
        top.appendChild(chip(k[0], k[1]));
        if (e.object) top.appendChild(el("span", "mono obj", e.object));
        mid.appendChild(top);
        var title = e.kind === "decision" ? (e.action === "REJECT" ? "Từ chối" : e.action === "CANCEL" ? "Hủy" : "Duyệt") + " #" + e.id + " · " + e.title + (e.requester ? " (của " + e.requester + ")" : "")
          : e.kind === "change" ? "#" + e.id + " · " + e.title : e.title;
        mid.appendChild(el("div", "t" + (e.kind === "studio" ? " mono" : ""), title));
        if (e.detail) mid.appendChild(el("div", "d", e.detail));
        r.appendChild(mid);
        var stc = AUD_STATUS[e.status] || [e.status, "mute"];
        r.appendChild(e.status ? chip(stc[0], stc[1]) : el("span"));
        list.appendChild(r);
      });
      card.appendChild(list);
      renderPager(card, {
        total: rows.length, page: audPage, size: audSize, sizes: [25, 50, 100], label: "sự kiện",
        onChange: function (p, sz) { audPage = p; audSize = sz; paint(); }
      });
    };
    var load = function () {
      skel(card, 6, "row");
      call("audit", { days: AUD.days, kind: AUD.kind, actor: AUD.user, limit: 1500 }).then(function (d) {
        data = d;
        var cur = who.value;
        who.innerHTML = "";
        [["", "Tất cả người dùng"]].concat(d.actors.map(function (a) { return [a.user, a.user + " · " + a.events]; })).forEach(function (o) { var op = el("option", null, o[1]); op.value = o[0]; who.appendChild(op); });
        if (cur && !d.actors.some(function (a) { return a.user === cur; })) { var op = el("option", null, cur); op.value = cur; who.appendChild(op); }
        who.value = cur;
        paint();
      }).catch(function (e) { fail(card, e); });
    };
    load();
  }
  function auditCsv(rows) {
    var q = function (v) { v = v === null || v === undefined ? "" : String(v); return /[",\n;]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    var lines = [["Thời điểm", "Người thực hiện", "Loại", "Hành động", "Đối tượng", "Nội dung", "Chi tiết", "Trạng thái", "Mã đề xuất"].join(",")];
    rows.forEach(function (e) { lines.push([e.at, e.actor, (AUD_KIND[e.kind] || [e.kind])[0], e.action, e.object, e.title, e.detail, e.status, e.id || ""].map(q).join(",")); });
    var blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    var a = el("a");
    a.href = URL.createObjectURL(blob);
    a.download = "nhat-ky-kiem-toan-" + new Date().toISOString().slice(0, 10) + ".csv";
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  // ------------------------------------------------------------------ Cơ cấu tổ chức (tab of Người dùng & tổ chức)
  // The tree is built from DEPARTMENT_PATH ("A / B / C"): the lake copy of HRM holds only part of the units, so parent
  // codes are often missing, while every path names the whole chain. Path levels without a unit row become group nodes.
  var ORG = { q: "", sel: null, open: {} };
  function orgTab(pane) {
    var wrap = el("div", "ws-org");
    var left = el("section", "ws-card ws-org-l"), right = el("section", "ws-card ws-org-d");
    wrap.appendChild(left);
    wrap.appendChild(right);
    pane.appendChild(wrap);
    skel(left, 8, "row");
    call("org").then(function (o) {
      var nodes = {}, roots = [];
      var nodeOf = function (segs) {
        var key = segs.join(" / ");
        if (nodes[key]) return nodes[key];
        var n = { key: key, name: segs[segs.length - 1], kids: [], unit: null, staff: 0, total: 0, depth: segs.length - 1 };
        nodes[key] = n;
        if (segs.length > 1) { n.parent = nodeOf(segs.slice(0, -1)); n.parent.kids.push(n); } else roots.push(n);
        return n;
      };
      o.units.forEach(function (u) {
        var segs = String(u.path || "").split(" / ").map(function (x) { return x.trim(); }).filter(Boolean);
        if (!segs.length || segs[segs.length - 1] !== u.name) segs.push(u.name);
        var n = nodeOf(segs);
        if (n.unit) { n = nodeOf(segs.slice(0, -1).concat([u.name + " (" + u.code + ")"])); }
        n.unit = u;
        n.staff = u.staff;
      });
      var sum = function (n) { n.total = n.staff; n.kids.forEach(function (k) { n.total += sum(k); }); return n.total; };
      var sort = function (list) { list.sort(function (a, b) { return a.name.localeCompare(b.name, "vi"); }); list.forEach(function (k) { sort(k.kids); }); };
      roots.forEach(sum);
      sort(roots);
      roots.sort(function (a, b) { return (a.name === "Đơn vị chưa xác định cấp trên") - (b.name === "Đơn vị chưa xác định cấp trên"); });   // the real root first
      left.innerHTML = "";
      var h = cardHead(left, "Cây tổ chức · " + fmt(o.units.length) + " đơn vị");
      h.appendChild(btn("ws-link", "Thu gọn", function () { ORG.open = {}; draw(); }));
      left.appendChild(filterBox("Tìm đơn vị theo tên hoặc mã…", function (v) { ORG.q = v; draw(); }));
      var tree = el("div", "ws-tree");
      left.appendChild(tree);
      left.appendChild(el("p", "ws-muted small", "Nguồn: " + o.source + " (đồng bộ từ hệ thống nhân sự HRM) · chỉ xem: cơ cấu được sửa ở HRM."
        + (o.unassignedStaff ? " " + fmt(o.unassignedStaff) + " nhân sự chưa khớp đơn vị nào trong bản sao." : "")));
      var reveal = function (n) { var p = n.parent; while (p) { ORG.open[p.key] = true; p = p.parent; } };
      var pick = function (n) { ORG.sel = n.key; reveal(n); draw(); detail(); };
      var row = function (n) {
        var has = n.kids.length > 0, open = !!ORG.open[n.key];
        var r = btn("ws-tree-i" + (ORG.sel === n.key ? " on" : "") + (n.unit ? (n.unit.active ? "" : " off") : " grp"), null, function () {
          ORG.sel = n.key;
          if (has) ORG.open[n.key] = !open;
          draw();
          detail();
        });
        r.style.paddingLeft = (8 + n.depth * 16) + "px";
        if (n.unit) r.setAttribute("data-unit", n.unit.code);
        r.appendChild(svg(has ? (open ? P.chevD : P.chevR) : P.dot, "car"));
        r.appendChild(el("span", "n", n.name));
        if (n.total) r.appendChild(el("em", null, fmt(n.total)));
        tree.appendChild(r);
        if (has && open) n.kids.forEach(row);
      };
      var draw = function () {
        tree.innerHTML = "";
        if (ORG.q) {
          var hits = Object.keys(nodes).map(function (k) { return nodes[k]; }).filter(function (n) { return fold(n.name + " " + (n.unit ? n.unit.code : "")).indexOf(ORG.q) >= 0; }).slice(0, 200);
          if (!hits.length) { empty(tree, "Không thấy đơn vị", "Thử tên ngắn hơn hoặc mã đơn vị."); return; }
          hits.forEach(function (n) {
            var r = btn("ws-tree-i flat" + (ORG.sel === n.key ? " on" : ""), null, function () { ORG.q = ""; pick(n); });
            var tx = el("div", "tx");
            tx.appendChild(el("span", "n", n.name));
            tx.appendChild(el("span", "p", n.parent ? n.parent.key : (n.unit ? n.unit.code : "")));
            r.appendChild(tx);
            if (n.total) r.appendChild(el("em", null, fmt(n.total)));
            tree.appendChild(r);
          });
          return;
        }
        roots.forEach(row);
      };
      var detail = function () {
        right.innerHTML = "";
        var n = nodes[ORG.sel];
        if (!n) {
          cardHead(right, "Cơ cấu tổ chức");
          var facts0 = el("div", "ws-facts");
          [["Đơn vị", fmt(o.units.length)], ["Đơn vị cấp cao nhất", fmt(roots.length)], ["Nhân sự", fmt(roots.reduce(function (m, r) { return m + r.total; }, 0))]].forEach(function (f) {
            var x = el("div", "ws-fact");
            x.appendChild(el("b", null, f[1]));
            x.appendChild(el("span", null, f[0]));
            facts0.appendChild(x);
          });
          right.appendChild(facts0);
          right.appendChild(el("p", "ws-muted", "Chọn một đơn vị trong cây để xem thông tin, đơn vị cấp dưới và cách bảo mật mức dòng áp dụng."));
          orgOwners(right, o);
          return;
        }
        var u = n.unit;
        var hd = el("div", "ws-org-h");
        hd.appendChild(svg(P.tree, "ws-org-ic"));
        var tx = el("div");
        tx.appendChild(el("h2", null, n.name));
        var ch = el("div", "ws-chips");
        if (u) {
          ch.appendChild(chip(u.code, "mono"));
          if (u.level) ch.appendChild(chip("Cấp " + u.level, "info"));
          ch.appendChild(u.active ? chip("Đang hoạt động", "ok") : chip("Ngừng hoạt động", "mute"));
        } else ch.appendChild(chip("Nhóm đơn vị (không có trong bản sao HRM)", "mute"));
        tx.appendChild(ch);
        hd.appendChild(tx);
        right.appendChild(hd);
        var path = el("div", "ws-crumb");
        var chain = [], p = n.parent;
        while (p) { chain.unshift(p); p = p.parent; }
        chain.forEach(function (c) {
          path.appendChild(btn("ws-link", c.name, function () { pick(c); }));
          path.appendChild(el("span", "sep", "/"));
        });
        path.appendChild(el("span", "cur", n.name));
        right.appendChild(path);
        var facts = el("div", "ws-facts");
        [["Nhân sự trực thuộc", fmt(n.staff)], ["Nhân sự cả cấp dưới", fmt(n.total)], ["Đơn vị cấp dưới", fmt(n.kids.length)]].forEach(function (f) {
          var x = el("div", "ws-fact");
          x.appendChild(el("b", null, f[1]));
          x.appendChild(el("span", null, f[0]));
          facts.appendChild(x);
        });
        right.appendChild(facts);
        var tree2 = o.rls.filter(function (r) { return r.control === "TREE"; });
        if (tree2.length && u) {
          var note = el("div", "ws-note");
          note.textContent = "Bảo mật mức dòng " + tree2.map(function (r) { return r.filter + (r.active ? "" : " (đang tắt)") + " · " + r.tables + " bảng"; }).join(", ")
            + ": người dùng thuộc " + u.code + " thấy dữ liệu của đơn vị này và mọi đơn vị cấp dưới.";
          right.appendChild(note);
        }
        if (n.kids.length) {
          right.appendChild(el("div", "ws-sec", "Đơn vị cấp dưới · " + n.kids.length));
          var l = el("div", "ws-list");
          n.kids.slice(0, 80).forEach(function (c) {
            l.appendChild(rowItem(P.tree, c.name, (c.unit ? c.unit.code : "nhóm") + (c.total ? " · " + fmt(c.total) + " nhân sự" : "") + (c.kids.length ? " · " + c.kids.length + " đơn vị con" : ""),
              null, function () { ORG.open[n.key] = true; pick(c); }));
          });
          right.appendChild(l);
        }
      };
      if (!Object.keys(ORG.open).length && roots.length <= 3) roots.forEach(function (r) { ORG.open[r.key] = true; });
      draw();
      detail();
    }).catch(function (e) { fail(left, e); right.remove(); });
  }
  function orgOwners(host, o) {
    if (!o.owners.length) return;
    host.appendChild(el("div", "ws-sec", "Đơn vị chủ sở hữu dữ liệu · " + o.owners.length));
    var groups = {};
    o.owners.forEach(function (w) { (groups[w.group || "Khác"] = groups[w.group || "Khác"] || []).push(w); });
    Object.keys(groups).forEach(function (g) {
      host.appendChild(el("div", "ws-org-g", g));
      var cw = el("div", "ws-chips");
      groups[g].forEach(function (w) { cw.appendChild(chip(w.division || w.name, "mute", [w.name, w.role, w.email].filter(Boolean).join(" · "))); });
      host.appendChild(cw);
    });
  }

  // ------------------------------------------------------------------ tier / tags in bulk (Danh mục)
  var PICK = { on: false, set: {} };
  var TIERS = [["TIER1", "Tier 1 · trọng yếu"], ["TIER2", "Tier 2"], ["TIER3", "Tier 3"]];
  function tierName(t) { var x = TIERS.filter(function (y) { return y[0] === t; })[0]; return x ? x[1].split(" · ")[0] : t; }
  function tagList(s) { return String(s || "").split(",").map(function (t) { return t.trim(); }).filter(Boolean); }
  function pickBar(list) {
    var old = document.getElementById("dgWsPickBar");
    if (old) old.remove();
    if (!PICK.on) return;
    var n = Object.keys(PICK.set).length;
    var b = el("div", "ws-pickbar");
    b.id = "dgWsPickBar";
    b.appendChild(el("b", null, n ? "Đã chọn " + n + " tài sản" : "Bấm vào tài sản để chọn"));
    b.appendChild(btn("ws-btn sm", "Chọn " + Math.min(list.length, 200) + " kết quả", function () {
      list.slice(0, 200).forEach(function (it) { PICK.set[it.key] = it; });
      renderExplore();
    }));
    if (n) b.appendChild(btn("ws-btn sm", "Bỏ chọn", function () { PICK.set = {}; renderExplore(); }));
    b.appendChild(el("span", "sp"));
    var go2 = ibtn("ws-btn pri", P.tag, "Gắn tier / thẻ…", function () { bulkTagForm(Object.keys(PICK.set).map(function (k) { return PICK.set[k]; })); });
    go2.id = "dgWsPickApply";
    go2.disabled = !n;
    b.appendChild(go2);
    b.appendChild(btn("ws-btn sm ghost", "Xong", function () { PICK.on = false; PICK.set = {}; renderExplore(); }));
    var main = document.getElementById("dgWsMain");
    if (main) main.appendChild(b);
  }
  function bulkTagForm(items) {
    modal("Gắn tier / thẻ cho " + items.length + " tài sản", function (body, close) {
      var form = el("div", "ws-form");
      body.appendChild(form);
      var tier = selectOf([["", "Giữ nguyên"]].concat(TIERS).concat([["-", "Bỏ tier"]]), "");
      tier.id = "dgWsBulkTier";
      fieldOf(form, "Tier (mức trọng yếu)", tier, "Tier 1: dữ liệu trọng yếu, ưu tiên chất lượng và bảo mật");
      var add = el("input", "ws-input");
      add.id = "dgWsBulkAdd";
      add.placeholder = "Ví dụ: KPI, Báo cáo tháng";
      add.setAttribute("list", "dgWsTagList");
      fieldOf(form, "Thêm thẻ", add, "Phân tách bằng dấu phẩy");
      var all = {};
      (IDX.data ? IDX.data.assets.concat(IDX.data.tables) : []).forEach(function (it) { tagList(it.tags).forEach(function (t) { all[t] = 1; }); });
      var dl = el("datalist");
      dl.id = "dgWsTagList";
      Object.keys(all).sort().forEach(function (t) { var o = el("option"); o.value = t; dl.appendChild(o); });
      body.appendChild(dl);
      var have = {};
      items.forEach(function (it) { tagList(it.tags).forEach(function (t) { have[t] = (have[t] || 0) + 1; }); });
      var rm = {};
      var rmBox = el("div", "ws-pickchips");
      if (!Object.keys(have).length) rmBox.appendChild(el("span", "ws-muted", "Các tài sản đã chọn chưa có thẻ nào"));
      Object.keys(have).sort().forEach(function (t) {
        var b = btn("ws-pick", t + " · " + have[t], function () { rm[t] = !rm[t]; b.classList.toggle("on", !!rm[t]); });
        rmBox.appendChild(b);
      });
      fieldOf(form, "Bỏ thẻ", rmBox, "Bấm để chọn thẻ cần bỏ", true);
      var why = el("textarea", "ws-input");
      why.rows = 2;
      why.placeholder = "Lý do (người duyệt đọc)";
      fieldOf(form, "Ghi chú cho người duyệt", why, null, true);
      var names = el("p", "ws-muted small", "Tài sản: " + items.slice(0, 8).map(function (it) { return it.tech; }).join(", ") + (items.length > 8 ? " và " + (items.length - 8) + " tài sản khác" : ""));
      body.appendChild(names);
      var acts = el("div", "ws-acts");
      acts.appendChild(btn("ws-btn", "Hủy", close));
      var s = ibtn("ws-btn pri", P.send, "Gửi một đề xuất", function () {
        var args = {
          fqns: items.map(function (it) { return it.key; }), addTags: add.value.split(",").map(function (t) { return t.trim(); }).filter(Boolean),
          removeTags: Object.keys(rm).filter(function (t) { return rm[t]; }), text: why.value.trim()
        };
        if (tier.value) args.tier = tier.value === "-" ? "" : tier.value;
        if (!tier.value && !args.addTags.length && !args.removeTags.length) { toast("warn", "Chưa chọn thay đổi", "Chọn tier hoặc thẻ cần thêm / bỏ."); return; }
        s.disabled = true;
        call("proposeAssets", args).then(function (r) {
          proposed(r, "Tier / thẻ cho " + r.assets + " tài sản");
          close();
          PICK.set = {};
          PICK.on = false;
          index(true).then(renderExplore).catch(function () { });
        }).catch(function (e) { s.disabled = false; toast("error", "Không gửi được", e.message); });
      });
      s.id = "dgWsBulkSend";
      acts.appendChild(s);
      body.appendChild(acts);
    });
  }

  // ------------------------------------------------------------------ column dictionary in bulk (lake asset, tab Cột)
  var COL_TAGS = [["", "—"], ["NONE", "Không phải DLCN"], ["BASIC", "DLCN cơ bản"], ["SENSITIVE", "DLCN nhạy cảm"]];
  var COL_LABELS = [["", "—"], ["PUBLIC", "Công khai"], ["INTERNAL", "Nội bộ"], ["CONFIDENTIAL", "Mật"], ["RESTRICTED", "Hạn chế"], ["SENSITIVE", "Nhạy cảm"]];
  function colLabel(v) { var x = COL_LABELS.filter(function (y) { return y[0] === v; })[0]; return x ? x[1] : v; }
  function colTagName(v) { var x = COL_TAGS.filter(function (y) { return y[0] === v; })[0]; return x ? x[1] : v; }
  function canEditCols(a) {
    if (canSteward()) return true;
    var u = me();
    return !!u && (String(a.DATA_OWNER || "").toUpperCase() === u || String(a.DATA_STEWARD || "").toUpperCase() === u);
  }
  // done: back to the read-only column list (asset page). null = the editor IS the page (Chỉnh sửa hàng loạt cột): no close button.
  // "Bỏ thay đổi" always reverts in place and keeps the editor open. Returns { dirty() } for the caller's switch guard.
  function colEditor(card, det, it, reload, done, opts) {
    opts = opts || {};
    card.innerHTML = "";
    var body = card.closest(".ws-abody");
    if (body) body.classList.add("wide");                  // the editor gets the full width (the profile card comes back after)
    var orig = {}, draft = {}, sel = {};
    var dirty = function () { return card.isConnected && card.contains(foot) ? Object.keys(draft).length : 0; };
    // page / tab / shell navigation asks before dropping unsent edits (go(), tabsBar, goShell -> confirmLeaveDraft)
    var guard = st.draft = {
      count: dirty, title: "Bỏ thay đổi từ điển cột?",
      msg: function () { return "Bạn có " + dirty() + " cột đã sửa của " + (it.name || it.fqn) + " chưa gửi đề xuất. Bỏ các thay đổi này?"; }
    };
    var close = done && function () {
      var fin = function () { if (st.draft === guard) st.draft = null; if (body) body.classList.remove("wide"); done(); };
      var n = Object.keys(draft).length;
      if (!n) { fin(); return; }
      wsConfirm("Đóng trình sửa cột?", "Bỏ " + n + " cột đã sửa chưa gửi đề xuất?", fin, { okText: "Bỏ thay đổi & đóng", danger: true });
    };
    var piiCols = {};
    det.pii.forEach(function (p) { piiCols[String(p.column).toUpperCase()] = p; });
    det.columns.forEach(function (c) { orig[c.code] = { COLUMN_DESC: c.label || "", BUSINESS_TERM: c.term || "", DATA_TAG: c.tag || "", LABEL: c.classification || "" }; });
    var h = el("div", "ws-card-h ws-col-head");
    var hTop = el("div", "ws-col-head-top");
    hTop.appendChild(el("h3", null, (opts.title || "Sửa từ điển cột") + " · " + det.columns.length + " cột"));
    if (close) hTop.appendChild(btn("ws-btn sm", "Đóng", close));
    h.appendChild(hTop);
    var hActs = el("div", "ws-col-hacts");
    var filter = el("input", "ws-input sm");
    filter.type = "search";
    filter.placeholder = "Lọc cột theo tên hoặc mô tả…";
    hActs.appendChild(filter);
    if (det.pii.length) hActs.appendChild(ibtn("ws-btn sm", P.spark, "Gợi ý máy quét", function () {
      var n = 0;
      det.pii.forEach(function (p) {
        var k = String(p.column).toUpperCase();
        if (!orig[k]) return;
        var v = p.tag === "CNNC" ? "SENSITIVE" : "BASIC";
        if (val(k, "DATA_TAG") !== v) { set(k, "DATA_TAG", v); n++; }
      });
      draw();
      toast("info", "Gợi ý máy quét", n ? "Đã điền nhãn DLCN cho " + n + " cột (chưa gửi)." : "Các cột đã đúng nhãn máy quét gợi ý.");
    }, "Điền nhãn dữ liệu cá nhân theo kết quả quét"));
    if (window.XLSX) {
      hActs.appendChild(ibtn("ws-btn sm", P.download, "Xuất Excel", function () {
        exportData({
          format: "xlsx",
          filename: "tu-dien-cot-" + String(it.fqn || "table").replace(/[^A-Za-z0-9_.-]/g, "_"),
          sheetName: "TuDienCot",
          columns: ["COLUMN_NAME", "DATA_TYPE", "COLUMN_DESC", "BUSINESS_TERM", "DATA_TAG", "LABEL"],
          rows: det.columns.map(function (c) {
            var k = c.code;
            return [k, c.type || "", val(k, "COLUMN_DESC"), val(k, "BUSINESS_TERM"), val(k, "DATA_TAG"), val(k, "LABEL")];
          })
        });
      }));
      var impLbl = el("label", "ws-btn sm");
      impLbl.style.margin = "0";
      impLbl.appendChild(svg(P.upload, "ws-bi"));
      impLbl.appendChild(el("span", "lbl", "Nhập Excel/CSV"));
      var impFile = el("input"); impFile.type = "file"; impFile.accept = ".xlsx,.xls,.csv"; impFile.style.display = "none";
      var TAG_NORM = { "basic": "BASIC", "dlcn co ban": "BASIC", "co ban": "BASIC", "sensitive": "SENSITIVE", "dlcn nhay cam": "SENSITIVE", "nhay cam": "SENSITIVE", "none": "NONE", "khong phai dlcn": "NONE", "khong": "NONE" };
      var LAB_NORM = { "public": "PUBLIC", "cong khai": "PUBLIC", "internal": "INTERNAL", "noi bo": "INTERNAL", "confidential": "CONFIDENTIAL", "mat": "CONFIDENTIAL", "bao mat": "CONFIDENTIAL", "restricted": "RESTRICTED", "han che": "RESTRICTED", "tuyet mat": "RESTRICTED" };
      impFile.addEventListener("change", function () {
        var f = impFile.files && impFile.files[0];
        if (!f) return;
        var rd = new FileReader();
        rd.onload = function (ev) {
          try {
            var buf = new Uint8Array(ev.target.result);
            var wb = /\.csv$/i.test(f.name)
              ? window.XLSX.read(new TextDecoder("utf-8").decode(buf).replace(/^\uFEFF/, ""), { type: "string", raw: false })
              : window.XLSX.read(buf, { type: "array" });
            var rows = window.XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: "" });
            var updated = 0, unmatched = 0;
            rows.forEach(function (r) {
              var k = String(r.COLUMN_NAME || r.column_name || r["Cột"] || r["Ten cot"] || "").trim().toUpperCase();
              if (!k) return;
              if (!orig[k]) { unmatched++; return; }
              var rawTag = String(r.DATA_TAG !== undefined ? r.DATA_TAG : (r["Dữ liệu cá nhân"] !== undefined ? r["Dữ liệu cá nhân"] : "")).trim();
              var normTag = rawTag ? (TAG_NORM[fold(rawTag)] || rawTag.toUpperCase()) : "";
              var rawLab = String(r.LABEL !== undefined ? r.LABEL : (r["Phân loại"] !== undefined ? r["Phân loại"] : "")).trim();
              var normLab = rawLab ? (LAB_NORM[fold(rawLab)] || rawLab.toUpperCase()) : "";
              [["COLUMN_DESC", r.COLUMN_DESC !== undefined ? r.COLUMN_DESC : r["Mô tả"]],
              ["BUSINESS_TERM", r.BUSINESS_TERM !== undefined ? r.BUSINESS_TERM : r["Thuật ngữ"]],
              ["DATA_TAG", normTag],
              ["LABEL", normLab]].forEach(function (pair) {
                if (pair[1] !== undefined && String(pair[1]).trim() !== "" && String(pair[1]).trim() !== val(k, pair[0])) {
                  set(k, pair[0], String(pair[1]).trim());
                  updated++;
                }
              });
            });
            draw();
            toast(updated ? "ok" : "warn", "Đã nạp " + f.name,
              (updated ? "Cập nhật " + updated + " ô (kiểm tra lại rồi bấm Gửi đề xuất)." : "Không có thay đổi mới khớp tên cột.") + (unmatched ? " Bỏ qua " + unmatched + " cột không thuộc bảng này." : ""));
          } catch (e) { toast("error", "Không đọc được file", e.message); }
          impFile.value = "";
        };
        rd.readAsArrayBuffer(f);
      });
      impLbl.appendChild(impFile);
      hActs.appendChild(impLbl);
    }
    h.appendChild(hActs);
    card.appendChild(h);
    if (IDX.data && !document.getElementById("dgWsTermList")) {
      var dl = el("datalist");
      dl.id = "dgWsTermList";
      IDX.data.terms.forEach(function (x) { var o = el("option"); o.value = x.name; dl.appendChild(o); });
      (document.getElementById("dgWs") || document.body).appendChild(dl);
    }
    // Linear-style contextual bulk toolbar: only shown when >=1 column checkbox is checked!
    var tools = el("div", "ws-coltools ws-colbulk hidden");
    var selInfo = el("span", "ws-count", "");
    tools.appendChild(selInfo);
    var bTag = combo(COL_TAGS.slice(1), { placeholder: "Gán nhãn DLCN…" });
    var bLab = combo(COL_LABELS.slice(1), { placeholder: "Gán phân loại…" });
    var bTerm = combo(termOptions, { free: true, placeholder: "Gán thuật ngữ…" });
    var apply = function (f, v) {
      var keys = Object.keys(sel).filter(function (k) { return sel[k]; });
      if (!keys.length) { toast("warn", "Chưa chọn cột", "Tích chọn các cột cần gán."); return; }
      keys.forEach(function (k) { set(k, f, v); });
      draw();
    };
    bTag.addEventListener("change", function () { if (bTag.value) apply("DATA_TAG", bTag.value); bTag.value = ""; });
    bLab.addEventListener("change", function () { if (bLab.value) apply("LABEL", bLab.value); bLab.value = ""; });
    bTerm.addEventListener("change", function () { if (bTerm.value.trim()) apply("BUSINESS_TERM", bTerm.value.trim()); bTerm.value = ""; });
    tools.appendChild(bTag);
    tools.appendChild(bLab);
    tools.appendChild(bTerm);
    tools.appendChild(btn("ws-link mute", "Bỏ chọn", function () { sel = {}; draw(); }));
    card.appendChild(tools);
    var wrap = el("div", "ws-t-wrap ws-coled");
    card.appendChild(wrap);
    var foot = el("div", "ws-dbar");                     // shown only while there are unsent edits (same as the Dữ liệu grid)
    card.appendChild(foot);
    var val = function (k, f) { return draft[k] && draft[k][f] !== undefined ? draft[k][f] : orig[k][f]; };
    var set = function (k, f, v) {
      draft[k] = draft[k] || {};
      if (v === orig[k][f]) delete draft[k][f]; else draft[k][f] = v;
      if (!Object.keys(draft[k]).length) delete draft[k];
    };
    var paintFoot = function () {
      foot.innerHTML = "";
      var n = Object.keys(draft).length;
      foot.classList.toggle("open", n > 0);
      foot.classList.toggle("has-changes", n > 0);
      if (!n) return;
      foot.appendChild(el("b", null, n + " cột đã sửa — gửi đề xuất để lưu"));
      foot.appendChild(el("span", "sp"));
      foot.appendChild(btn("ws-btn", "Bỏ thay đổi", function () {
        wsConfirm("Bỏ thay đổi từ điển cột?", "Các ô của " + n + " cột sẽ trở về giá trị ban đầu. Bạn vẫn ở lại trình sửa để làm tiếp.", function () {
          draft = {};
          draw();
          toast("info", "Đã bỏ thay đổi", "Đã khôi phục giá trị ban đầu của " + n + " cột.");
        }, { okText: "Bỏ thay đổi", danger: true });
      }));
      var s = ibtn("ws-btn pri", P.send, "Gửi đề xuất", function () {
        modal("Gửi đề xuất từ điển cột", function (mb, closeM) {
          mb.appendChild(el("p", "ws-muted", "Đề xuất cập nhật " + n + " cột của tài sản " + it.fqn + "."));
          var ta = el("textarea", "ws-input");
          ta.rows = 3;
          ta.placeholder = "Lý do / căn cứ cho người duyệt (có thể để trống)";
          mb.appendChild(ta);
          var acts = el("div", "ws-acts");
          acts.appendChild(btn("ws-btn", "Hủy", closeM));
          var goBtn = ibtn("ws-btn pri", P.send, "Gửi đề xuất", function () {
            goBtn.disabled = true;
            s.disabled = true;
            var rows = Object.keys(draft).map(function (k) { return { column: k, values: draft[k] }; });
            call("proposeColumns", { fqn: it.fqn, rows: rows, text: ta.value.trim() }).then(function (r) {
              closeM();
              draft = {};                                   // sent: nothing left to guard, the reload shows the stored values
              proposed(r, "Từ điển " + r.columns + " cột của " + it.fqn);
              reload();
            }).catch(function (e) { goBtn.disabled = false; s.disabled = false; toast("error", "Không gửi được", e.message); });
          });
          acts.appendChild(goBtn);
          mb.appendChild(acts);
          setTimeout(function () { ta.focus(); }, 40);
        });
      });
      s.id = "dgWsColSend";
      s.disabled = !n;
      foot.appendChild(s);
    };
    var colPage = 1, colSize = 50;
    var draw = function () {
      wrap.innerHTML = "";
      var fq = fold(filter.value.trim());
      var matched = det.columns.filter(function (c) {
        var k = c.code;
        return !fq || fold(k + " " + val(k, "COLUMN_DESC") + " " + val(k, "BUSINESS_TERM")).indexOf(fq) >= 0;
      });
      var cPages = Math.max(1, Math.ceil(matched.length / colSize));
      if (colPage > cPages) colPage = cPages;
      var cStart = (colPage - 1) * colSize;
      var slice = matched.slice(cStart, cStart + colSize);
      var tb = el("table", "ws-t");
      var hr = el("tr");
      var all = el("input");
      all.type = "checkbox";
      all.title = "Chọn tất cả cột trên trang này";
      var th0 = el("th");
      th0.appendChild(all);
      hr.appendChild(th0);
      ["Cột", "Mô tả", "Thuật ngữ", "Dữ liệu cá nhân", "Phân loại"].forEach(function (x) { hr.appendChild(el("th", null, x)); });
      tb.appendChild(hr);
      var visible = [];
      slice.forEach(function (c) {
        var k = c.code;
        visible.push(k);
        var tr = el("tr", sel[k] ? "sel" : "");
        var td0 = el("td");
        var cb = el("input");
        cb.type = "checkbox";
        cb.checked = !!sel[k];
        cb.addEventListener("change", function () { sel[k] = cb.checked; tr.classList.toggle("sel", cb.checked); count(); });
        td0.appendChild(cb);
        tr.appendChild(td0);
        var tdc = el("td", "mono");
        tdc.appendChild(el("div", null, k));
        tdc.appendChild(el("div", "sub", c.type));
        tr.appendChild(tdc);
        var cell = function (f, input) {
          var td = el("td");
          input.value = val(k, f);
          input.classList.toggle("chg", !!(draft[k] && draft[k][f] !== undefined));
          input.setAttribute("data-col", k);
          input.setAttribute("data-f", f);
          input.addEventListener("change", function () { set(k, f, input.value.trim()); input.classList.toggle("chg", !!(draft[k] && draft[k][f] !== undefined)); paintFoot(); });
          td.appendChild(input);
          return td;
        };
        var d = el("input", "ws-input sm full");
        d.placeholder = "Mô tả nghiệp vụ của cột";
        tr.appendChild(cell("COLUMN_DESC", d));
        var t = combo(termOptions, { free: true, cls: "ws-input sm full", placeholder: "Tìm thuật ngữ…" });
        tr.appendChild(cell("BUSINESS_TERM", t));
        var tg = cell("DATA_TAG", combo(COL_TAGS, { placeholder: "Chọn nhãn…" }));
        var p = piiCols[k];
        if (p) tg.appendChild(el("div", "sub pii", "Máy quét: " + (p.subtype || PII_TAG[p.tag] || p.tag)));
        tr.appendChild(tg);
        tr.appendChild(cell("LABEL", combo(COL_LABELS, { placeholder: "Chọn phân loại…" })));
        tb.appendChild(tr);
      });
      all.checked = visible.length > 0 && visible.every(function (k) { return sel[k]; });
      all.addEventListener("change", function () { visible.forEach(function (k) { sel[k] = all.checked; }); draw(); });
      wrap.appendChild(tb);
      renderPager(wrap, {
        total: matched.length, page: colPage, size: colSize, sizes: [25, 50, 100, 200], label: "cột",
        onChange: function (p, sz) { colPage = p; colSize = sz; draw(); }
      });
      count();
      paintFoot();
    };
    var count = function () {
      var n = Object.keys(sel).filter(function (k) { return sel[k]; }).length;
      tools.classList.toggle("hidden", n === 0);
      selInfo.textContent = "Đã chọn " + n + " cột:";
    };
    filter.addEventListener("input", debounce(function () { colPage = 1; draw(); }, 120));
    draw();
    return { dirty: dirty };
  }

  // ------------------------------------------------------------------ Chỉnh sửa hàng loạt cột (Cross-Asset Bulk Column Hub — matches E:\dataplatform)
  function pageBulkCols(view) {
    catalogSubNav(view, "bulkcols");
    var kpiHost = el("div");
    view.appendChild(kpiHost);
    var grid = el("div", "ws-bulk-grid");
    var left = el("div", "ws-card ws-bulk-list");
    var right = el("div", "ws-card");
    grid.appendChild(left);
    grid.appendChild(right);
    view.appendChild(grid);
    skel(left, 6, "row");
    index().then(function (d) {
      var assets = d.assets || [];
      var withDesc = assets.filter(function (a) { return !!a.description; }).length;
      var withPii = assets.filter(function (a) { return !!a.piiSuggested || !!a.personal; }).length;
      var strip = el("div", "ws-stat-strip");
      [
        [P.db, fmt(assets.length), "tài sản kho", ""],
        [P.check, fmt(withDesc), "đã có mô tả", "ok"],
        [P.alert, fmt(withPii), "có dữ liệu cá nhân", withPii ? "warn" : ""],
        [P.book, fmt((d.terms || []).length), "thuật ngữ để gắn cột", ""]
      ].forEach(function (x) {
        var it = el("span", "ws-stat-i " + x[3]);
        it.appendChild(svg(x[0], "ws-bi"));
        it.appendChild(el("b", null, x[1]));
        it.appendChild(el("span", null, x[2]));
        strip.appendChild(it);
      });
      kpiHost.appendChild(strip);
      left.innerHTML = "";
      var fbox = filterBox("Lọc bảng / tài sản cần sửa cột…", function (v) { st.bulkQ = v; st.bulkPage = 1; paintLeft(); });
      left.appendChild(fbox);
      var lHost = el("div");
      lHost.style.marginTop = "8px";
      left.appendChild(lHost);
      // the editor is the page here: no "Đóng" (it left an empty card), "Bỏ thay đổi" reverts in place, and picking
      // another asset asks first when the current one has unsent edits
      var ed = null;
      var openAssetCols = function (a, force) {
        if (!force && ed && st.bulkFqn === a.fqn) return;
        var n = !force && ed ? ed.dirty() : 0;
        if (n) {
          var cur = assets.find(function (x) { return x.fqn === st.bulkFqn; });
          wsConfirm("Chuyển sang tài sản khác?", "Bạn có " + n + " cột đã sửa của " + (cur ? cur.name : st.bulkFqn) + " chưa gửi đề xuất. Bỏ các thay đổi này để mở " + a.name + "?",
            function () { ed = null; openAssetCols(a, true); }, { okText: "Bỏ thay đổi & chuyển", danger: true });
          return;
        }
        ed = null;
        if (st.draft && st.draft.count) st.draft = null;
        st.bulkFqn = a.fqn;
        var bSeq = (st._bulkSeq = (st._bulkSeq || 0) + 1);
        paintLeft();
        skel(right, 6, "row");
        call("assetDetail", { fqn: a.fqn }).then(function (det) {
          if (bSeq !== st._bulkSeq || !document.body.contains(right)) return;
          if (!det.columns || !det.columns.length) {
            right.innerHTML = "";
            empty(right, a.name, "Tài sản này chưa có danh sách cột trong từ điển.");
            return;
          }
          ed = colEditor(right, det, a, function () { openAssetCols(a, true); }, null, { title: a.name });
        }).catch(function (e) { fail(right, e); });
      };
      var paintLeft = function () {
        lHost.innerHTML = "";
        var list = assets.filter(function (a) { return !st.bulkQ || fold(a.name + " " + a.fqn + " " + (a.system || "")).indexOf(st.bulkQ) >= 0; });
        if (!list.length) { empty(lHost, "Không tìm thấy tài sản", "Thử từ khóa khác."); return; }
        var bPages = Math.max(1, Math.ceil(list.length / st.bulkSize));
        if (st.bulkPage > bPages) st.bulkPage = bPages;
        var bStart = (st.bulkPage - 1) * st.bulkSize;
        list.slice(bStart, bStart + st.bulkSize).forEach(function (a) {
          var r = btn("ws-glo-i" + (st.bulkFqn === a.fqn ? " on" : ""), null, function () { openAssetCols(a); });
          var top = el("div", "top");
          top.appendChild(el("span", "n", a.name));
          if (a.piiSuggested && !a.personal) top.appendChild(chip("DLCN", "pii"));
          else if (a.system) top.appendChild(chip(a.system, "mute"));
          r.appendChild(top);
          if (a.fqn && a.fqn !== a.name) r.appendChild(el("div", "m", a.fqn));
          lHost.appendChild(r);
        });
        renderPager(lHost, {
          total: list.length, page: st.bulkPage, size: st.bulkSize, sizes: [25, 50, 100], label: "tài sản",
          onChange: function (p, sz) { st.bulkPage = p; st.bulkSize = sz; paintLeft(); left.scrollTop = 0; }
        });
      };
      paintLeft();
      if (st.bulkFqn) {
        var found = assets.find(function (a) { return a.fqn === st.bulkFqn; });
        if (found) openAssetCols(found);
      } else if (assets.length) {
        openAssetCols(assets[0]);
      } else {
        empty(right, "Chưa có tài sản kho", "Hãy đồng bộ danh mục kho để chỉnh sửa cột.");
      }
    }).catch(function (e) { fail(left, e); });
  }

  // ------------------------------------------------------------------ 20261125: kit for extension pages + /api/studio client
  var TOKEN = { v: null, at: 0, wait: null };
  function studioToken(fresh) {
    if (!fresh && TOKEN.v && Date.now() - TOKEN.at < 6 * 3600 * 1000) return Promise.resolve(TOKEN.v);
    if (TOKEN.wait) return TOKEN.wait;
    TOKEN.wait = new Promise(function (res, rej) {
      getStudioToken(function (err, t) { TOKEN.wait = null; if (err) return rej(new Error(err)); TOKEN.v = t; TOKEN.at = Date.now(); res(t); });
    });
    return TOKEN.wait;
  }
  // api("/dg/security/summary") | api("/dg/sqlws/run", {body}) | api(path, {body, raw: true}) -> Response (files)
  function api(path, opts, retried) {
    opts = opts || {};
    return studioToken(false).then(function (tk) {
      var init = { method: opts.body ? "POST" : (opts.method || "GET"), headers: { "X-Studio-Token": tk }, credentials: "same-origin" };
      if (opts.body) { init.headers["Content-Type"] = "application/json"; init.body = JSON.stringify(opts.body); }
      return fetch("/api/studio" + path, init).then(function (r) {
        if (r.status === 401 && !retried) { TOKEN.v = null; return api(path, opts, true); }
        if (opts.raw && r.ok) return r;
        return r.json().catch(function () { return { ok: false, error: "Máy chủ trả lời không hợp lệ (" + r.status + ")." }; }).then(function (d) {
          if (!r.ok || (d && d.ok === false)) { var e = new Error((d && d.error) || ("Lỗi " + r.status)); e.status = r.status; throw e; }
          return d;
        });
      });
    });
  }
  function registerExt(name, fn, opts) {
    EXT[name] = { fn: fn, nav: (opts && opts.nav) || null };
    VALID_PAGES[name] = 1;
    if (st.built && st.page !== name) {
      var r = parseHash(window.location.hash);
      if (r && r.page === name) go(name, r.arg, { skipHash: true });
    }
  }
  window.dgWsKit = {
    el: el, btn: btn, svg: svg, ibtn: ibtn, P: P, chip: chip, toast: toast, modal: modal, confirm: wsConfirm, call: call, api: api,
    invalidateCache: invalidateCache, pageHead: pageHead, cardHead: cardHead, empty: empty, skel: skel, fail: fail, fmt: fmt, ago: ago,
    day: day, fold: fold, debounce: debounce, tableOf: tableOf, segTabs: segTabs, filterBox: filterBox, selectOf: selectOf, fieldOf: fieldOf,
    tiles: tiles, meter: meter, isAdmin: isAdmin, canSteward: canSteward, me: me, go: function (p, a) { showWs(); go(p, a); }, copy: copy,
    studio: studio, sqlws: sqlws, index: index, summary: summary, propose: propose, openRequest: openRequest, lakeLink: lakeLink,
    usersTab: function (pane) { return call("people").then(function (p) { usersTab(pane, p); return p; }); },
    orgTab: orgTab, pageAudit: pageAudit, renderPolicy: function (host, after) { G().renderPolicy(host, after); },
    pageQualityBuiltin: pageQuality, pageExploreBuiltin: pageExplore, pageBulkColsBuiltin: pageBulkCols,
    catalogSubNav: catalogSubNav, state: st, combo: combo, termOptions: termOptions,
    pager: renderPager, exportData: exportData, exportBtn: exportBtn, setBreadcrumb: setBreadcrumb,
    varForm: function (v) { varForm(v); }, userForm: function (u, people) { userForm(u, people); }
  };
  var pendingExt = window.dgWsExtQueue || [];
  window.dgWsExt = { register: registerExt };
  pendingExt.forEach(function (x) { registerExt(x[0], x[1], x[2]); });

  // ------------------------------------------------------------------ boot (instant MutationObserver mount — zero legacy flash)
  if (window.MutationObserver && document.body) {
    new MutationObserver(function () {
      if (!st.built && document.getElementById("dgRail") && G()) syncVisibility();
    }).observe(document.body, { childList: true });
  }
  syncVisibility();
  setInterval(function () {
    if (!st.built) { syncVisibility(); return; }
    var s = summary(), bd = document.getElementById("dgWsBadge");
    if (bd) { var n = s.pendingForMe || 0; bd.textContent = n > 99 ? "99+" : String(n); bd.style.display = n ? "" : "none"; }
    syncAdminNav();
  }, 3000);
  setInterval(pollNotif, 45000);
  window.dgWorkspace = {
    go: function (p, a) { showWs(); go(p, a); },
    openPalette: openGlobalPalette,
    closePalette: closeGlobalPalette,
    show: showWs,
    page: function () { return st.page; },
    state: st, openRequest: openRequest,
    openPolicy: function () { showWs(); go("admin"); }, index: function () { return index(); },
    invalidateCache: invalidateCache,
    shell: function (ws) {
      if (ws === "studio") { showWs(); go("studio"); return; }
      if (ws === "monitor") { showWs(); go("monitor"); return; }
      goShell(ws || "catalog");
    }
  };
})();
