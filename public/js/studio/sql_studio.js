/* DataGov SQL Studio — Frontend Controller (Monaco + Live AST Tree + Column Lineage + Daily Runner) */
(function () {
  "use strict";

  const API = "/api/studio";
  const STATE = {
    sourceEditor: null,
    compiledEditor: null,
    formulaEditor: null,
    monaco: null,
    decorations: [],
    currentViewCode: "",
    currentPurposeCode: "",
    currentTbengen: "",
    isLegacyTbengen: false,
    currentSourceMode: "SQL_EDITOR",
    currentRefs: [],
    currentDag: null,
    currentLineage: null,
    currentSchema: [],
    previewRows: [],
    previewCols: [],
    allVars: [],
    colCache: new Map(),      // TABLE_UPPER -> [{name, data_type, column_type}]
    navStack: [],             // [{view_code}] for Back button
    cmRows: [],               // CalcMap editable rows
    cmFormulaIdx: -1,
    activeJobId: null,
    jobPollTimer: null,
    analyzeTimer: null,
    lastAnalyze: null,
    token: "",
    me: null,                 // {user, role, tier, capabilities[], prod_db, sandbox_dbs[]}
    savedViewCode: "",        // model whose saved SQL is STATE.savedSql (what a job will run)
    savedSql: "",
    modelCanSave: true,
    modelSaveBlock: null,
    savedStatus: null,
    savedVer: null,
    pvLoop: false,
    modelPrefix: "DM_",
    isCustomLegacyName: false,
    newVarMode: "const",
    newVarPreset: "today_yyyymmdd",
    varPreviewTimer: null,
    wsMode: "source",         // "source" | "compiled" | "split"
    lastCompiledRawSql: "",
    compileTimer: null,
  };

  // =========================================================================
  // Helpers & Toast
  // =========================================================================
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));

  const TOAST_META = {
    ok: { label: "Thành công", icon: '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>' },
    warn: { label: "Cảnh báo", icon: '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>' },
    err: { label: "Lỗi", icon: '<circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/>' },
    info: { label: "Thông tin", icon: '<circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>' },
  };
  function toast(msg, kind = "info") {
    const k = TOAST_META[kind] ? kind : "info";
    const meta = TOAST_META[k];
    const box = $("toastBox");
    if (!box) return;
    const sig = k + "|" + String(msg || "");
    // Deduplicate identical active toast so rapid clicks refresh instead of stacking duplicates
    Array.from(box.children).forEach((c) => {
      if (c.dataset && c.dataset.sig === sig) c.remove();
    });
    // Cap stacked toasts to 3 so screen stays crisp
    while (box.children.length >= 3) box.firstElementChild.remove();
    const el = document.createElement("div");
    el.className = `toast-item toast-${k}`;
    el.dataset.sig = sig;
    el.setAttribute("role", k === "err" || k === "warn" ? "alert" : "status");
    el.innerHTML =
      `<span class="toast-ico" aria-hidden="true"><svg viewBox="0 0 24 24">${meta.icon}</svg></span>` +
      `<div class="toast-body"><div class="toast-lbl">${meta.label}</div><div class="toast-msg">${esc(msg)}</div></div>` +
      `<button type="button" class="toast-x" aria-label="Đóng">&times;</button>`;
    const remove = () => { if (el.parentNode) el.remove(); };
    el.querySelector(".toast-x").addEventListener("click", remove);
    box.appendChild(el);
    setTimeout(remove, k === "err" ? 5500 : k === "warn" ? 4500 : 3400);
  }

  window.openModal = (id) => $(id).classList.add("open");
  window.closeModal = (id) => $(id).classList.remove("open");

  // ---- In-app dialog (replaces window.confirm): resolves to the clicked button's value, or null ----
  const DLG_ICONS = { info: "i-info", run: "i-upload", warn: "i-warn", err: "i-x" };
  function uiDialog({ title, html, icon = "info", buttons }) {
    return new Promise((resolve) => {
      $("dlgTitle").textContent = title;
      $("dlgIcon").className = `dialog-icon di-${icon}`;
      $("dlgIcon").innerHTML = `<svg class="ic"><use href="#${DLG_ICONS[icon] || "i-info"}"/></svg>`;
      $("dlgBody").innerHTML = html;
      const ftr = $("dlgFtr");
      ftr.innerHTML = "";
      const done = (v) => {
        $("dlg").classList.remove("open");
        document.removeEventListener("keydown", onKey, true);
        resolve(v);
      };
      const onKey = (e) => {
        if (e.key === "Escape") { e.stopPropagation(); done(null); }
      };
      (buttons || [{ label: "Đóng", value: null }]).forEach((b) => {
        const el = document.createElement("button");
        el.className = `btn ${b.kind ? "btn-" + b.kind : ""}`;
        el.textContent = b.label;
        el.addEventListener("click", () => done(b.value));
        ftr.appendChild(el);
      });
      document.addEventListener("keydown", onKey, true);
      $("dlg").classList.add("open");
      const primary = ftr.querySelector(".btn-primary, .btn-accent");
      if (primary) setTimeout(() => primary.focus(), 30);
    });
  }
  // Constant load settings: unified 1-name model (DM_* / RPT_*); province loop is auto-detected from SQL
  const LOAD_MATERIALIZATION = "TABLE";
  const LOAD_EXEC_MODE = "AUTO";
  const STUDIO_NAME_RE = /^(DM|RPT)_[A-Z0-9_]{2,61}$/;
  const prodDbName = () => (STATE.me && STATE.me.prod_db) || "vnptraw_daily";
  const resolvedTargetTable = (vc) => {
    const u = (vc || "").trim().toUpperCase();
    if (STATE.isLegacyTbengen && STATE.currentTbengen && u === STATE.currentViewCode) return STATE.currentTbengen;
    return u;
  };

  // ---- Session token (issued by the DataGov main screen over its authenticated socket) ----
  const TOKEN_KEY = "dg_studio_token";
  function initToken() {
    try {
      const m = /(?:^#|&)t=([a-f0-9]{64})(?:&|$)/.exec(window.location.hash || "");
      if (m) {
        sessionStorage.setItem(TOKEN_KEY, m[1]);
        // Drop the token from the address bar / history
        history.replaceState(null, "", window.location.pathname + window.location.search);
      }
      return sessionStorage.getItem(TOKEN_KEY) || "";
    } catch {
      return "";
    }
  }
  STATE.token = initToken();

  function showAuthOverlay(msg) {
    const ov = $("authOverlay");
    if (!ov) return;
    $("authOverlayMsg").textContent = msg || "Phiên làm việc không hợp lệ hoặc đã hết hạn.";
    ov.classList.remove("hidden");
  }

  async function apiFetch(path, opts) {
    const headers = Object.assign({}, opts.headers || {}, { "X-Studio-Token": STATE.token });
    const res = await fetch(API + path, Object.assign({}, opts, { headers }));
    let data;
    try {
      data = await res.json();
    } catch {
      data = { ok: false, error: `Máy chủ trả về lỗi HTTP ${res.status}` };
    }
    if (!data || typeof data !== "object") data = { ok: false, error: String(data) };
    data._status = res.status;
    if (res.status === 401) showAuthOverlay(data.error);
    return data;
  }

  async function apiGet(path) {
    return apiFetch(path, { method: "GET" });
  }

  async function apiPost(path, body) {
    return apiFetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body || {}),
    });
  }

  // ---- Capabilities (server is the authority; the UI only mirrors it) ----
  const can = (cap) => Boolean(STATE.me && (STATE.me.capabilities || []).includes(cap));
  const TIER_LABEL = { VIEWER: "Chỉ xem", DA: "DA", DE: "DE", ADMIN: "Quản trị", SERVICE: "Hệ thống" };

  function lockControl(id, cap, why) {
    const el = $(id);
    if (!el || can(cap)) return;
    el.disabled = true;
    el.classList.add("btn-locked");
    el.title = "🔒 " + why;
    if (el.tagName === "INPUT" && el.type === "file" && el.parentElement) {
      el.parentElement.classList.add("btn-locked");
      el.parentElement.title = "🔒 " + why;
    }
  }

  function applyCapabilities() {
    const me = STATE.me || {};
    $("userBadge").textContent = `${me.user || "?"} · ${me.role || "?"} (${TIER_LABEL[me.tier] || me.tier || "?"})`;
    $("userBadge").title = "Quyền Biến đổi dữ liệu: " + (me.capabilities || []).join(", ");
    const DA = "Cần quyền DA trở lên";
    const DE = "Chỉ DE / ADMIN";
    lockControl("btnPreviewTop", "studio.preview", DA + " để chạy thử truy vấn");
    lockControl("btnRunPreview", "studio.preview", DA + " để chạy thử truy vấn");
    lockControl("btnSave", "model.save_own", DA + " để lưu model");
    lockControl("btnNewVar", "model.save_own", DA + " để tạo biến @@ mới");
    lockControl("btnRunNow", "job.run", DE + " được nạp dữ liệu");
    lockControl("btnTriggerDag", "job.run", DE + " được chạy theo chuỗi phụ thuộc");
    lockControl("btnFreezeVars", "job.vars", DE + " được chốt giá trị biến động");
    lockControl("btnSchedule", "job.schedule", DE + " được lập lịch chạy");
    lockControl("btnSchedule2", "job.schedule", DE + " được lập lịch chạy");
    lockControl("btnSaveSchedule", "job.schedule", DE + " được lập lịch chạy");
  }

  function setSaveButtonIdle() {
    $("btnSave").disabled = !can("model.save_own");
  }

  function getOverrides() {
    if (!$("chkShowOverrides").checked) return null;
    const raw = ($("inpOverridesJson").value || "").trim();
    if (!raw || raw === "{}") return null;
    try {
      return JSON.parse(raw);
    } catch {
      toast("JSON tham số ghi đè chưa hợp lệ!", "warn");
      return null;
    }
  }

  function setBanner(kind, html) {
    const el = $("alertBanner");
    if (!html) {
      el.classList.add("hidden");
      el.innerHTML = "";
      return;
    }
    el.className = `banner banner-${kind}`;
    el.innerHTML = html;
    el.classList.remove("hidden");
  }

  // Validation state lives in the status bar under the editor
  function setChip(kind, text) {
    const el = $("validateChip");
    el.className = `sb-item sb-click sb-${kind}`;
    el.textContent = text;
  }

  // Header status: new / saved vN / unsaved changes
  function isDirty() {
    const vc = ($("inpViewCode").value || "").trim().toUpperCase();
    const sql = STATE.sourceEditor ? (STATE.sourceEditor.getValue() || "").trim() : "";
    return !STATE.savedViewCode || vc !== STATE.savedViewCode || sql !== (STATE.savedSql || "").trim();
  }
  function notifyParentView(vc) {
    const clean = (vc || "").trim().toUpperCase();
    try { sessionStorage.setItem("dg_studio_last_view", clean); } catch { /* ignore */ }
    if (window.self !== window.top) {
      try { window.parent.postMessage({ type: "dg-studio-view", viewCode: clean }, window.location.origin); } catch { /* ignore */ }
    }
  }

  function setModelCodeInputs(fullCode, isLegacyNonStd = false) {
    const u = (fullCode || "").trim().toUpperCase();
    const sufEl = $("inpModelSuffix");
    const vcEl = $("inpViewCode");
    if (!u || u === "DM_" || u === "RPT_") {
      STATE.isCustomLegacyName = false;
      STATE.modelPrefix = u === "RPT_" ? "RPT_" : "DM_";
      if (sufEl) sufEl.value = "";
      if (vcEl) vcEl.value = STATE.modelPrefix;
    } else if (/^DM_/.test(u)) {
      STATE.isCustomLegacyName = false;
      STATE.modelPrefix = "DM_";
      if (sufEl) sufEl.value = u.slice(3);
      if (vcEl) vcEl.value = u;
    } else if (/^RPT_/.test(u)) {
      STATE.isCustomLegacyName = false;
      STATE.modelPrefix = "RPT_";
      if (sufEl) sufEl.value = u.slice(4);
      if (vcEl) vcEl.value = u;
    } else if (isLegacyNonStd || STATE.isLegacyTbengen) {
      STATE.isCustomLegacyName = true;
      if (sufEl) sufEl.value = u;
      if (vcEl) vcEl.value = u;
    } else {
      STATE.isCustomLegacyName = false;
      STATE.modelPrefix = "DM_";
      if (sufEl) sufEl.value = u;
      if (vcEl) vcEl.value = "DM_" + u;
    }
    syncPrefixUI(vcEl ? vcEl.value : u);
  }

  function setModelPrefix(pfx, focusInput = false) {
    STATE.isCustomLegacyName = false;
    STATE.modelPrefix = pfx === "RPT_" ? "RPT_" : "DM_";
    const sufEl = $("inpModelSuffix");
    const suf = sufEl ? sufEl.value.trim().toUpperCase().replace(/^(DM|RPT)_/i, "") : "";
    if (sufEl) sufEl.value = suf;
    if ($("inpViewCode")) $("inpViewCode").value = STATE.modelPrefix + suf;
    updateModelStatus();
    if (focusInput && sufEl) {
      sufEl.focus();
      sufEl.setSelectionRange(sufEl.value.length, sufEl.value.length);
    }
  }

  function syncPrefixUI(vc) {
    const u = (vc || "").trim().toUpperCase();
    const isCustom = STATE.isCustomLegacyName && u === STATE.currentViewCode;
    const isRpt = STATE.modelPrefix === "RPT_" && !isCustom;
    const pfxWrap = $("prefixWrap");
    if (pfxWrap) pfxWrap.classList.toggle("hidden", isCustom);

    const trig = $("btnPrefixPick");
    const lblCode = $("lblPrefixCode");
    if (trig && lblCode) {
      lblCode.textContent = isRpt ? "RPT_" : "DM_";
      trig.classList.toggle("pfx-dm", !isRpt);
      trig.classList.toggle("pfx-rpt", isRpt);
    }
    document.querySelectorAll("#prefixPopover .pfx-opt").forEach((b) => {
      b.classList.toggle("active", b.getAttribute("data-pfx") === (isRpt ? "RPT_" : "DM_"));
    });
    const roleBox = $("inspRoleCards");
    if (roleBox) {
      roleBox.classList.toggle("hidden", isCustom);
      roleBox.querySelectorAll(".role-card").forEach((c) => {
        const match = c.getAttribute("data-pfx") === (isRpt ? "RPT_" : "DM_");
        c.classList.toggle("active", match);
        const rad = c.querySelector("input[type=radio]");
        if (rad) rad.checked = match;
      });
    }
    const kindChip = $("lblModelKind");
    if (kindChip) {
      if (isCustom) {
        kindChip.classList.add("hidden");
      } else {
        kindChip.classList.remove("hidden");
        kindChip.textContent = isRpt ? "Bảng kết quả cuối" : "Bảng xử lý";
        kindChip.className = "kind-chip " + (isRpt ? "kind-rpt" : "kind-dm");
      }
    }
    const sufEl = $("inpModelSuffix");
    const cntEl = $("lblNameCount");
    const maxSuf = isRpt ? 60 : 61;
    if (sufEl && !isCustom) {
      sufEl.maxLength = maxSuf;
      sufEl.placeholder = isRpt ? "VD: KPI_DOANHTHU_THANG (bảng kết quả cuối)" : "VD: DOANHTHU_DI_DONG (bảng xử lý)";
    }
    if (cntEl && sufEl) {
      const len = sufEl.value.length;
      cntEl.textContent = `${len}/${maxSuf}`;
      cntEl.classList.toggle("hidden", isCustom || len < 42);
    }
    const hint = $("nameHint");
    const pill = $("namePill");
    if (hint && pill) {
      let err = "";
      const hasSuffix = sufEl ? sufEl.value.trim().length > 0 : u.length > 4;
      if (hasSuffix && !isCustom) {
        if (u.length > 64) err = `Quá 64 ký tự (${u.length}/64)`;
        else if (!STUDIO_NAME_RE.test(u)) err = "Chỉ dùng chữ IN HOA, số, '_' (tối thiểu 2 ký tự sau tiền tố)";
      }
      hint.textContent = err;
      hint.classList.toggle("hidden", !err);
      pill.classList.toggle("input-invalid", Boolean(err));
    }
  }

  function updateModelStatus() {
    const vc = ($("inpViewCode").value || "").trim().toUpperCase();
    const el = $("modelStatus");
    if (!STATE.savedViewCode) {
      el.className = "status-dot dot-new";
      el.textContent = "Model mới · chưa lưu";
    } else if (isDirty()) {
      el.className = "status-dot dot-dirty";
      el.textContent = "Có thay đổi chưa lưu";
    } else if (STATE.savedStatus && STATE.savedStatus !== "VERIFIED") {
      el.className = "status-dot dot-fail";
      el.textContent = `Bản đã lưu: lỗi kiểm tra`;
    } else {
      el.className = "status-dot dot-saved";
      el.textContent = STATE.savedVer ? `Đã lưu · bản ${STATE.savedVer}` : "Đã lưu";
    }
    syncPrefixUI(vc);
    const hasName = vc && vc !== "DM_" && vc !== "RPT_";
    const tbl = hasName ? resolvedTargetTable(vc) : "";
    setInspector({ table: tbl });
    $("sbSaved").textContent = STATE.savedViewCode ? (isDirty() ? "● Chưa lưu" : "Đã lưu") : "";
  }

  // Right inspector: target table, run mode (auto-detected), status / last run / schedule
  function setInspector(p) {
    if ("table" in p) {
      const t = (p.table || "").trim();
      const full = t ? `${prodDbName()}.${t}` : "";
      $("inspTable").textContent = full || "Chưa đặt tên model";
      const copyBtn = $("btnCopyTargetTable");
      if (copyBtn) {
        copyBtn.classList.toggle("hidden", !full);
        copyBtn.setAttribute("data-copy", full);
      }
    }
    if ("pvLoop" in p) {
      $("inspMode").innerHTML = p.pvLoop
        ? `<span class="tag tag-info">Lặp 65 tỉnh</span> tự nhận biết`
        : "Một lần cho toàn quốc";
    }
    if ("artifact" in p) $("inspArtifact").innerHTML = p.artifact;
    if ("lastRun" in p) $("inspLastRun").innerHTML = p.lastRun;
    if ("schedule" in p) $("inspSchedule").innerHTML = p.schedule;
  }
  function artifactHtml(status, ver) {
    if (!status) return "Chưa lưu";
    if (status === "VERIFIED") return `<span class="pill pill-ok"><svg class="ic"><use href="#i-check"/></svg>Sẵn sàng</span>${ver ? ` <span class="muted">bản ${ver}</span>` : ""}`;
    return `<span class="pill pill-fail"><svg class="ic"><use href="#i-x"/></svg>Có lỗi</span>`;
  }
  const CRON_TEXT = { "30 0 * * *": "00:30 mỗi ngày", "0 5 * * *": "05:00 mỗi ngày", "0 7 * * *": "07:00 mỗi ngày", "0 */2 * * *": "Mỗi 2 giờ", "0 6 * * 1-5": "06:00 thứ 2–6" };
  function cronText(expr) {
    const e = (expr || "").trim();
    if (!e) return "";
    if (CRON_TEXT[e]) return CRON_TEXT[e];
    const p = e.split(/\s+/);
    if (p.length === 5 && /^\d+$/.test(p[0]) && /^\d+$/.test(p[1]) && p[2] === "*" && p[3] === "*" && p[4] === "*") {
      return `${String(p[1]).padStart(2, "0")}:${String(p[0]).padStart(2, "0")} mỗi ngày`;
    }
    return `Lịch tùy chỉnh (${e})`;
  }
  function scheduleHtml(enabled, expr) {
    if (!enabled || !expr) return `<span class="muted">Chưa đặt lịch</span>`;
    return `<svg class="ic" style="vertical-align:-3px"><use href="#i-clock"/></svg> ${esc(cronText(expr))}`;
  }
  function openMonitor(vc) {
    if (window.self !== window.top) {
      try {
        window.parent.postMessage({ type: "dg-nav", page: "monitor", arg: vc ? { view: vc } : undefined }, window.location.origin);
        return;
      } catch { /* fallback */ }
    }
    window.open("/html/studio_monitor.html" + (vc ? "?view=" + encodeURIComponent(vc) : ""), "_blank");
  }

  function setSyntaxErrorMarker(line, col, message) {
    if (!STATE.monaco || !STATE.sourceEditor) return;
    const model = STATE.sourceEditor.getModel();
    if (!model) return;
    if (!line || !message) {
      STATE.monaco.editor.setModelMarkers(model, "ora2sr", []);
      return;
    }
    const ln = Math.max(1, Math.min(line, model.getLineCount()));
    const c = Math.max(1, col || 1);
    STATE.monaco.editor.setModelMarkers(model, "ora2sr", [{
      startLineNumber: ln,
      startColumn: c,
      endLineNumber: ln,
      endColumn: model.getLineMaxColumn(ln),
      message: message,
      severity: STATE.monaco.MarkerSeverity.Error,
    }]);
  }

  // =========================================================================
  // Monaco Editor Setup (100% Local Bundle /vendor/monaco/vs)
  // =========================================================================
  const STARTER_SQL = [
    "-- Nhập câu lệnh SELECT theo cú pháp Oracle (hỗ trợ biến @@TÊN_BIẾN@@ và gợi ý cột khi gõ alias.)",
    "-- Hệ thống tự động biên dịch sang StarRocks SQL khi bạn mở tab «SQL biên dịch», Chạy thử hoặc Lưu.",
    "SELECT ",
    "FROM ",
  ].join("\n");

  const STARTER_COMMENT_RE = /^\s*--\s*(?:Viết câu lệnh SQL|Nhập câu lệnh SELECT|Ctrl\+Enter:|Hệ thống tự động biên dịch|Phím tắt:).*$/i;
  function stripStarterComments(sqlText) {
    if (!sqlText) return "";
    const lines = String(sqlText).split(/\r?\n/);
    let i = 0;
    while (i < lines.length && (!lines[i].trim() || STARTER_COMMENT_RE.test(lines[i]))) i++;
    return lines.slice(i).join("\n").trim();
  }
  function isStarterOrEmptySql(sqlText) {
    const clean = stripStarterComments(sqlText).replace(/--[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "").trim();
    if (!clean) return true;
    return /^SELECT\s+FROM\s*$/i.test(clean) || /^SELECT\s*$/i.test(clean);
  }
  function formatCompiledPreview(rawSrSql) {
    const clean = stripStarterComments(rawSrSql);
    if (!clean) return "";
    let pretty = clean;
    // 20261125: the compiler emits one long line; lay it out like the source tab (read-only view, run text unchanged)
    if (window.sqlFormatter && clean.length < 400000) {
      try { pretty = window.sqlFormatter.format(clean, { language: "mysql", keywordCase: "upper", tabWidth: 2, linesBetweenQueries: 1 }); } catch { pretty = clean; }
    }
    return [
      "-- [CHỈ ĐỌC · STARROCKS SQL] Tự động biên dịch từ tab «Soạn SQL (Oracle)»",
      "-- Mọi biến @@ đã được thay thế thành giá trị thực thi · Chỉnh sửa ở tab «Soạn SQL»",
      "",
      pretty,
    ].join("\n");
  }
  function renderCompiledPane(opts) {
    const badge = $("compiledStateBadge");
    const varsBadge = $("compiledVarsBadge");
    const rulesEl = $("compiledRules");
    const box = $("compiledStateBox");
    const host = $("compiledMonacoHost");
    const copyBtn = $("btnCopyCompiled");
    if (!box || !host) return;

    const kind = opts.kind || "empty";
    if (badge) {
      badge.className = "cmp-state " + (kind === "ok" ? "ok" : kind === "err" ? "err" : kind === "busy" ? "busy" : "muted");
      badge.innerHTML = kind === "busy"
        ? `<span class="spin"></span> Đang biên dịch từ Oracle sang StarRocks…`
        : kind === "ok"
          ? `✓ Đã biên dịch sang StarRocks${opts.elapsedMs != null ? " · " + opts.elapsedMs + " ms" : ""}`
          : kind === "err"
            ? `✕ Chưa biên dịch được${opts.line ? " (dòng " + opts.line + ")" : ""}`
            : `Tự động biên dịch từ tab «Soạn SQL (Oracle)»`;
    }
    const params = opts.params && typeof opts.params === "object" ? Object.entries(opts.params) : [];
    if (varsBadge) {
      if (params.length) {
        varsBadge.textContent = `Đã thay ${params.length} biến @@`;
        varsBadge.title = params.map(([k, v]) => `${k} = ${v}`).join("\n");
        varsBadge.classList.remove("hidden");
      } else {
        varsBadge.classList.add("hidden");
      }
    }
    if (rulesEl) {
      const rules = Array.isArray(opts.rules) ? opts.rules : [];
      rulesEl.innerHTML = rules.map((r) => `<span class="rule-pill" title="Quy tắc dịch Oracle → StarRocks đã áp dụng">${esc(r)}</span>`).join("");
    }

    if (kind === "empty") {
      STATE.lastCompiledRawSql = "";
      if (copyBtn) copyBtn.disabled = true;
      host.classList.add("hidden");
      box.classList.remove("hidden");
      box.innerHTML = `
        <div class="cmp-card">
          <div class="cmp-card-hd">
            <span class="cmp-card-ico info"><svg class="ic"><use href="#i-lock"/></svg></span>
            <h4>Chưa có câu lệnh SQL để biên dịch</h4>
          </div>
          <p>Đây là khung xem trước <strong>chỉ đọc</strong> câu lệnh <strong>StarRocks SQL</strong> sẽ chạy thật trên kho dữ liệu.</p>
          <p>Hãy soạn câu lệnh <code>SELECT</code> theo cú pháp <strong>Oracle</strong> (có thể dùng biến <code>@@TÊN_BIẾN@@</code>) ở tab <strong>Soạn SQL</strong> — hệ thống sẽ tự động dịch cú pháp, ánh xạ tên bảng và thay giá trị biến tại đây.</p>
          ${STATE.wsMode !== "split" ? `<div class="cmp-card-acts"><button type="button" class="btn btn-primary" data-jump-source="1"><svg class="ic ic-xs"><use href="#i-edit"/></svg>Quay lại Soạn SQL</button></div>` : ""}
        </div>`;
      const jb = box.querySelector("[data-jump-source]");
      if (jb) jb.addEventListener("click", () => { switchWorkspace("source"); if (STATE.sourceEditor) STATE.sourceEditor.focus(); });
      return;
    }

    if (kind === "busy") {
      if (!STATE.lastCompiledRawSql) {
        host.classList.add("hidden");
        box.classList.remove("hidden");
        box.innerHTML = `<div class="cmp-card"><div class="cmp-card-hd"><span class="spin"></span><h4>Đang biên dịch từ Oracle sang StarRocks…</h4></div><p>Hệ thống đang phân tích cú pháp, thay thế giá trị biến <code>@@</code> và kiểm tra cột trên StarRocks.</p></div>`;
      }
      return;
    }

    const cleanSr = stripStarterComments(opts.srSql || "");
    if (kind === "err" && !cleanSr) {
      STATE.lastCompiledRawSql = "";
      if (copyBtn) copyBtn.disabled = true;
      host.classList.add("hidden");
      box.classList.remove("hidden");
      const ln = opts.line || 1;
      const cl = opts.column || 1;
      box.innerHTML = `
        <div class="cmp-card cmp-card-err">
          <div class="cmp-card-hd">
            <span class="cmp-card-ico err"><svg class="ic"><use href="#i-warn"/></svg></span>
            <h4>Chưa tạo được câu lệnh StarRocks SQL</h4>
          </div>
          <div>${humanizeSqlError(opts.error, opts.line, opts.column)}</div>
          <div class="cmp-card-acts">
            <button type="button" class="btn btn-primary" data-fix-line="${ln}" data-fix-col="${cl}">
              <svg class="ic ic-xs"><use href="#i-edit"/></svg>${opts.line ? `Quay lại sửa ở dòng ${ln}` : "Quay lại tab Soạn SQL"}
            </button>
          </div>
        </div>`;
      const fb = box.querySelector("[data-fix-line]");
      if (fb) fb.addEventListener("click", () => {
        if (STATE.wsMode === "compiled") switchWorkspace("source");
        if (STATE.sourceEditor) {
          STATE.sourceEditor.revealLineInCenter(ln);
          STATE.sourceEditor.setPosition({ lineNumber: ln, column: cl });
          STATE.sourceEditor.focus();
        }
      });
      return;
    }

    // Valid (or partial SR SQL with bind warning) -> display locked Monaco preview
    STATE.lastCompiledRawSql = cleanSr;
    if (copyBtn) copyBtn.disabled = !cleanSr;
    box.classList.add("hidden");
    host.classList.remove("hidden");
    if (STATE.compiledEditor) {
      STATE.compiledEditor.setValue(formatCompiledPreview(cleanSr));
      requestAnimationFrame(() => STATE.compiledEditor.layout());
    }
  }

  function fmtDateTime(iso) {
    if (!iso) return "—";
    try {
      const d = new Date(iso);
      if (isNaN(d.getTime())) return String(iso).slice(0, 16).replace("T", " ");
      const p = (n) => String(n).padStart(2, "0");
      return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
    } catch { return "—"; }
  }

  function initMonaco() {
    window.MonacoEnvironment = { baseUrl: "/vendor/monaco/" };
    window.require.config({ paths: { vs: "/vendor/monaco/vs" } });
    window.require(["vs/editor/editor.main"], function (m) {
      const monaco = m || window.monaco;
      STATE.monaco = monaco;

      // Register intelligent Oracle + StarRocks completion provider (alias-aware `a.` + `@@VAR@@`)
      monaco.languages.registerCompletionItemProvider("sql", {
        triggerCharacters: [".", "@"],
        provideCompletionItems: async function (model, position) {
          const word = model.getWordUntilPosition(position);
          const range = {
            startLineNumber: position.lineNumber,
            endLineNumber: position.lineNumber,
            startColumn: word.startColumn,
            endColumn: word.endColumn,
          };
          const lineBefore = model.getValueInRange({
            startLineNumber: position.lineNumber,
            startColumn: 1,
            endLineNumber: position.lineNumber,
            endColumn: word.startColumn,
          });

          // 1) Dynamic @@VAR@@ completion
          if (lineBefore.endsWith("@") || lineBefore.endsWith("@@")) {
            const prefixLen = lineBefore.endsWith("@@") ? 2 : 1;
            const varRange = { ...range, startColumn: Math.max(1, word.startColumn - prefixLen) };
            return {
              suggestions: STATE.allVars.map((v) => ({
                label: v.token,
                kind: monaco.languages.CompletionItemKind.Variable,
                detail: v.value != null ? `= ${String(v.value).slice(0, 60)}` : "(chưa có giá trị)",
                documentation: `Kind: ${v.kind}${v.problem ? "\nWarning: " + v.problem : ""}`,
                insertText: v.token,
                range: varRange,
              })),
            };
          }

          // 2) Alias-aware `alias.` or `table.` column completion (inspired by DataPlatform MonacoSqlEditor.tsx)
          const qMatch = /([A-Za-z_][\w]*)\.$/.exec(lineBefore);
          if (qMatch) {
            const qual = qMatch[1].toUpperCase();
            const fullSql = model.getValue();
            const aliasMap = new Map();
            const reAlias = /\b(?:FROM|JOIN)\s+([A-Za-z_][\w.]*)(?:\s+AS)?\s+([A-Za-z_][\w]*)/gi;
            let m;
            while ((m = reAlias.exec(fullSql)) !== null) {
              const tbl = m[1].split(".").pop().toUpperCase();
              const al = m[2].toUpperCase();
              if (!["ON", "WHERE", "LEFT", "RIGHT", "INNER", "FULL", "CROSS", "JOIN", "GROUP", "ORDER", "UNION", "HAVING"].includes(al)) {
                aliasMap.set(al, tbl);
              }
            }
            const realTbl = aliasMap.get(qual) || qual;
            const cols = await fetchColumnsCached(realTbl);
            return {
              suggestions: cols.map((c) => ({
                label: c.name,
                kind: monaco.languages.CompletionItemKind.Field,
                detail: c.column_type || c.data_type,
                documentation: `${realTbl}.${c.name} (${c.column_type || c.data_type})`,
                insertText: c.name,
                range,
              })),
            };
          }

          // 3) Referenced tables & common Oracle keywords
          const refSugs = STATE.currentRefs.map((r) => ({
            label: r.table,
            kind: monaco.languages.CompletionItemKind.Class,
            detail: r.is_model ? `Model (${r.source_mode})` : "Raw Table",
            insertText: r.table,
            range,
          }));
          return { suggestions: refSugs };
        },
      });

      // Hover provider: show live value of @@VAR@@ on hover!
      monaco.languages.registerHoverProvider("sql", {
        provideHover: function (model, position) {
          const line = model.getLineContent(position.lineNumber);
          const re = /@@[A-Za-z0-9_]+@@/g;
          let m;
          while ((m = re.exec(line)) !== null) {
            const sCol = m.index + 1;
            const eCol = sCol + m[0].length;
            if (position.column >= sCol && position.column <= eCol) {
              const tok = m[0].toUpperCase();
              const v = STATE.allVars.find((x) => x.token === tok);
              const md = v
                ? `**Biến động \`${tok}\`**\n\nGiá trị hiện hành: \`${v.value}\` (${v.kind})`
                : `**Biến \`${tok}\`** chưa được khai báo trong danh mục biến hệ thống`;
              return {
                range: new monaco.Range(position.lineNumber, sCol, position.lineNumber, eCol),
                contents: [{ value: md }],
              };
            }
          }
          return null;
        },
      });

      const starterSql = STARTER_SQL;

      monaco.editor.defineTheme("datagov", {
        base: "vs",
        inherit: true,
        rules: [
          { token: "keyword", foreground: "0b5fae", fontStyle: "bold" },
          { token: "string", foreground: "a3360f" },
          { token: "number", foreground: "0f766e" },
          { token: "comment", foreground: "8b919a", fontStyle: "italic" },
          { token: "operator", foreground: "4b5563" },
        ],
        colors: {
          "editor.background": "#ffffff",
          "editorLineNumber.foreground": "#94a3b8",
          "editorLineNumber.activeForeground": "#334155",
          "editor.lineHighlightBackground": "#f6f8fb",
          "editor.lineHighlightBorder": "#00000000",
          "editor.selectionBackground": "#cfe1f7",
          "editorIndentGuide.background": "#eef0f3",
          "editorGutter.background": "#ffffff",
        },
      });
      monaco.editor.defineTheme("datagov-dark", {
        base: "vs-dark",
        inherit: true,
        rules: [
          { token: "keyword", foreground: "60a5fa", fontStyle: "bold" },
          { token: "string", foreground: "fbbf24" },
          { token: "number", foreground: "34d399" },
          { token: "comment", foreground: "64748b", fontStyle: "italic" },
          { token: "operator", foreground: "cbd5e1" },
          { token: "identifier", foreground: "e2e8f0" },
        ],
        colors: {
          "editor.background": "#0f172a",
          "editor.foreground": "#e2e8f0",
          "editorLineNumber.foreground": "#475569",
          "editorLineNumber.activeForeground": "#cbd5e1",
          "editor.lineHighlightBackground": "#1a263c",
          "editor.lineHighlightBorder": "#00000000",
          "editor.selectionBackground": "#1e3a5f",
          "editorIndentGuide.background": "#1e293b",
          "editorGutter.background": "#0f172a",
          "editorWidget.background": "#162033",
          "editorWidget.border": "#2c3c56",
          "editorSuggestWidget.background": "#162033",
          "editorSuggestWidget.border": "#2c3c56",
          "editorSuggestWidget.selectedBackground": "#1e3a5f",
          "editorHoverWidget.background": "#162033",
          "editorHoverWidget.border": "#2c3c56",
        },
      });
      const isDarkInit = document.documentElement.classList.contains("dark");
      const EDITOR_OPTS = {
        language: "sql",
        theme: isDarkInit ? "datagov-dark" : "datagov",
        fontSize: 13.5,
        lineHeight: 22,
        fontFamily: "Cascadia Code, JetBrains Mono, Consolas, monospace",
        fontLigatures: true,
        minimap: { enabled: false },
        automaticLayout: true,
        scrollBeyondLastLine: false,
        wordWrap: "on",
        padding: { top: 10, bottom: 10 },
        renderLineHighlight: "line",
        smoothScrolling: true,
        roundedSelection: true,
        scrollbar: { verticalScrollbarSize: 10, horizontalScrollbarSize: 10 },
        overviewRulerBorder: false,
        guides: { indentation: true },
        fixedOverflowWidgets: true,
      };
      STATE.sourceEditor = monaco.editor.create($("wsSource"), Object.assign({ value: starterSql }, EDITOR_OPTS));

      STATE.compiledEditor = monaco.editor.create($("compiledMonacoHost"), Object.assign({}, EDITOR_OPTS, {
        value: "",
        readOnly: true,
        domReadOnly: true,
        readOnlyMessage: { value: "Chỉ đọc — Câu lệnh StarRocks được hệ thống tự động biên dịch. Quay lại tab «Soạn SQL» để chỉnh sửa." },
        renderLineHighlight: "none",
        occurrencesHighlight: "off",
        matchBrackets: "never",
        cursorBlinking: "solid",
      }));
      STATE.compiledEditor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => doSaveModel());
      STATE.compiledEditor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => doPreview());
      renderCompiledPane({ kind: "empty" });

      STATE.sourceEditor.onDidChangeCursorPosition((e) => {
        $("sbCursor").textContent = `Dòng ${e.position.lineNumber}, Cột ${e.position.column}`;
      });

      // Shortcuts: Ctrl+S = Save & Check, Ctrl+Enter = Preview
      STATE.sourceEditor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => doSaveModel());
      STATE.sourceEditor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => doPreview());

      // Live debounced analyze on edit (+ live auto-compile when in Split view!)
      STATE.sourceEditor.onDidChangeModelContent(() => {
        setSyntaxErrorMarker(null, null, null);
        updateModelStatus();
        clearTimeout(STATE.analyzeTimer);
        STATE.analyzeTimer = setTimeout(() => doAnalyze(), 450);
        if (STATE.wsMode === "split") {
          clearTimeout(STATE.compileTimer);
          STATE.compileTimer = setTimeout(() => doCompileValidate(), 850);
        }
      });

      // Ctrl+Click on underlined VW_* ref -> jump to child model!
      STATE.sourceEditor.onMouseDown((e) => {
        if (!e.event.ctrlKey && !e.event.metaKey) return;
        const pos = e.target.position;
        if (!pos) return;
        const offset = STATE.sourceEditor.getModel().getOffsetAt(pos);
        const hit = STATE.currentRefs.find((r) => r.is_model && r.start_pos >= 0 && offset >= r.start_pos && offset <= r.end_pos);
        if (hit) {
          e.event.preventDefault();
          loadModelByViewCode(hit.table, true);
        }
      });

      // Boot initial data
      bootStudio();
    });
  }

  async function fetchColumnsCached(tableName) {
    const key = tableName.toUpperCase();
    if (STATE.colCache.has(key)) return STATE.colCache.get(key);
    try {
      const res = await apiGet(`/catalog/columns?table=${encodeURIComponent(key)}`);
      const cols = res.columns || [];
      STATE.colCache.set(key, cols);
      return cols;
    } catch {
      return [];
    }
  }

  // =========================================================================
  // Live Analyze -> ModelOutline Tree, Ref Decorations, Anti-patterns, Duplicates
  // =========================================================================
  async function doAnalyze() {
    if (!STATE.sourceEditor) return;
    const sql = STATE.sourceEditor.getValue();
    const vc = ($("inpViewCode").value || "").trim().toUpperCase();
    try {
      const res = await apiPost("/analyze", { sql, view_code: vc || null });
      if (!res.ok) return;
      STATE.lastAnalyze = res;
      STATE.currentRefs = res.refs || [];
      STATE.currentDag = res.dag || null;
      $("refCount").textContent = String(STATE.currentRefs.length);
      $("pvLoopBadge").classList.toggle("hidden", !res.has_province_loop);
      STATE.pvLoop = Boolean(res.has_province_loop);
      setInspector({ pvLoop: STATE.pvLoop });
      const nTables = new Set(STATE.currentRefs.map((r) => r.table)).size;
      const nVars = (res.variables || []).length;
      $("sbRefs").textContent = nTables ? `${nTables} bảng / view nguồn` : "";
      $("sbVars").textContent = nVars ? `${nVars} biến @@` : "";

      renderOutlineTree(res.tree || []);
      renderDuplicates(res.duplicates || []);
      renderUsedVars(res.variables || []);
      applyRefDecorations(STATE.currentRefs);

      // Prefetch columns for referenced tables so `alias.` autocomplete is instant!
      for (const r of STATE.currentRefs.slice(0, 8)) {
        if (!STATE.colCache.has(r.table)) fetchColumnsCached(r.table);
      }

      // Surface anti-patterns quietly if no compile error is showing
      const errs = (res.anti_patterns || []).filter((a) => a.severity === "error");
      const warns = (res.anti_patterns || []).filter((a) => a.severity === "warning");
      const lockedNote = (!STATE.modelCanSave && can("model.save_own") && vc === STATE.savedViewCode)
        ? `<strong>Chỉ xem:</strong> ${esc(STATE.modelSaveBlock || "Bạn không được lưu đè model này.")} Đổi <em>Tên view</em> để lưu thành model mới của bạn.` : "";
      if (errs.length) {
        setBanner("err", `<strong>Thiếu bảng trên StarRocks:</strong> ${errs.map((x) => esc(x.message)).join(" · ")}`);
      } else if (lockedNote) {
        setBanner("warn", lockedNote);
      } else if (warns.length) {
        setBanner("info", `<strong>Gợi ý:</strong> ${warns.map((x) => esc(x.message)).join(" · ")}`);
      } else if (res.parse_error) {
        setBanner("warn", `<strong>Cú pháp Oracle chưa hoàn chỉnh:</strong> ${esc(res.parse_error)}`);
      } else {
        setBanner(null, "");
      }
    } catch {
      /* ignore transient */
    }
  }

  function applyRefDecorations(refs) {
    if (!STATE.monaco || !STATE.sourceEditor) return;
    const model = STATE.sourceEditor.getModel();
    if (!model) return;
    const decs = [];
    for (const r of refs) {
      if (!r.is_model || r.start_pos < 0) continue;
      const p1 = model.getPositionAt(r.start_pos);
      const p2 = model.getPositionAt(r.end_pos);
      decs.push({
        range: new STATE.monaco.Range(p1.lineNumber, p1.column, p2.lineNumber, p2.column),
        options: {
          inlineClassName: "studio-ref-link",
          hoverMessage: { value: `**Model \`${r.table}\`**\n\nGiữ **Ctrl + Click** để mở SQL` },
        },
      });
    }
    STATE.decorations = STATE.sourceEditor.deltaDecorations(STATE.decorations, decs);
  }

  function renderOutlineTree(nodes) {
    const host = $("outlineTree");
    if (!nodes.length) {
      host.innerHTML = `<div class="muted">Chưa có bảng nguồn / view con nào trong SQL.</div>`;
      return;
    }
    function buildHtml(list, depth) {
      return list.map((n) => {
        const hasCh = n.children && n.children.length > 0;
        const badgeCls = n.is_model ? (n.source_mode === "SQL_EDITOR" ? "badge-editor" : "badge-model") : "badge-raw";
        const badgeTxt = n.is_model ? (n.source_mode === "SQL_EDITOR" ? "SQL" : "VW") : "RAW";
        const pad = depth * 12;
        const chHtml = hasCh ? `<div class="tree-children" style="${depth >= 2 ? "display:none" : ""}">${buildHtml(n.children, depth + 1)}</div>` : "";
        return `
          <div class="tree-item">
            <div class="tree-row" style="padding-left:${pad + 4}px" data-open="${n.is_model ? esc(n.name) : ""}">
              <span class="tree-toggle" data-toggle="1">${hasCh ? (depth >= 2 ? "▸" : "▾") : "•"}</span>
              <span class="tree-badge ${badgeCls}">${badgeTxt}</span>
              <span class="tree-label" title="${esc(n.name)}${n.tbengen ? " → " + esc(n.tbengen) : ""}">${esc(n.name)}</span>
            </div>
            ${chHtml}
          </div>`;
      }).join("");
    }
    host.innerHTML = buildHtml(nodes, 0);
    host.querySelectorAll(".tree-toggle").forEach((tg) => {
      tg.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const ch = tg.closest(".tree-item").querySelector(":scope > .tree-children");
        if (!ch) return;
        const hidden = ch.style.display === "none";
        ch.style.display = hidden ? "" : "none";
        tg.textContent = hidden ? "▾" : "▸";
      });
    });
    host.querySelectorAll(".tree-row").forEach((row) => {
      row.addEventListener("click", () => {
        const target = row.getAttribute("data-open");
        if (target) loadModelByViewCode(target, true);
      });
    });
  }

  function renderDuplicates(dups) {
    const box = $("dupSuggestBox");
    if (!dups.length) {
      box.classList.add("hidden");
      return;
    }
    box.classList.remove("hidden");
    box.innerHTML =
      `<div style="font-weight:700;color:#b45309;margin-bottom:4px">⚠ Gợi ý tái sử dụng (trùng nguồn ≥85%):</div>` +
      dups.map((d) => `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:4px;margin-top:3px">
          <a href="#" class="mono" style="color:#0060aa;font-size:11px;overflow:hidden;text-overflow:ellipsis" data-dup-open="${esc(d.view_code)}">${esc(d.view_code)}</a>
          <span class="tree-badge badge-warn">${d.similarity}%</span>
        </div>`).join("");
    box.querySelectorAll("[data-dup-open]").forEach((a) => {
      a.addEventListener("click", (e) => {
        e.preventDefault();
        loadModelByViewCode(a.getAttribute("data-dup-open"), true);
      });
    });
  }

  function renderUsedVars(vars) {
    const box = $("usedVarsBox");
    if (!vars.length) {
      box.classList.add("hidden");
      renderRuntimeVarInputs([]);
      return;
    }
    const canCreate = can("model.save_own");
    box.classList.remove("hidden");
    box.innerHTML =
      `<div style="font-weight:700;margin-bottom:4px">Biến @@ đang dùng (${vars.length}):</div>` +
      vars.map((v) => {
        const inner = v.token.replace(/^@@|@@$/g, "");
        return `
        <div style="margin-top:4px;word-break:break-all;display:flex;align-items:center;flex-wrap:wrap;gap:3px">
          <span class="mono" style="color:${v.defined ? "#0b5fae" : "#b91c1c"}">${esc(v.token)}</span>
          <span class="muted">= ${esc(v.value ?? "Chưa khai báo")}</span>
          ${!v.defined && canCreate ? `<button type="button" class="var-quick-add" data-create-var="${esc(inner)}">+ Tạo biến</button>` : ""}
        </div>`;
      }).join("");
    box.querySelectorAll("[data-create-var]").forEach((btn) => {
      btn.addEventListener("click", () => openNewVarModal(btn.getAttribute("data-create-var")));
    });
    renderRuntimeVarInputs(vars);
  }

  function renderRuntimeVarInputs(vars) {
    const wrap = $("runtimeVarInputs");
    if (!wrap) return;
    let cur = {};
    try { cur = JSON.parse($("inpOverridesJson").value || "{}") || {}; } catch { cur = {}; }
    if (!vars || !vars.length) {
      wrap.innerHTML = `<span class="muted" style="font-size:11.5px">SQL hiện tại chưa dùng biến <code>@@VAR@@</code> nào — bấm tab <strong>Biến @@</strong> bên trái để chọn &amp; chèn biến.</span>`;
      return;
    }
    wrap.innerHTML = vars.map((v) => `
      <span class="runtime-var-chip">
        <label title="Giá trị gốc: ${esc(v.value ?? "trống")}">${esc(v.token)}</label>
        <input type="text" data-var="${esc(v.token)}" value="${esc(cur[v.token] ?? "")}" placeholder="${esc(v.value ?? "Nhập giá trị...")}" />
      </span>`).join("");
    wrap.querySelectorAll("input[data-var]").forEach((inp) => {
      inp.addEventListener("input", syncOverridesFromInputs);
      inp.addEventListener("keydown", (e) => { if (e.key === "Enter") { syncOverridesFromInputs(); doCompileValidate(); } });
    });
  }

  function syncOverridesFromInputs() {
    const out = {};
    document.querySelectorAll("#runtimeVarInputs input[data-var]").forEach((inp) => {
      const val = inp.value.trim();
      if (val !== "") out[inp.getAttribute("data-var")] = val;
    });
    $("inpOverridesJson").value = JSON.stringify(out);
  }

  function humanizeSqlError(rawErr, line, col) {
    const s = String(rawErr || "Lỗi không xác định");
    const loc = line ? ` tại dòng ${line}${col ? ", cột " + col : ""}` : "";
    let hint = "";
    const mCol = s.match(/Column ['`"]+([^'`"]+)['`"]+ cannot be resolved/i);
    const mTbl = s.match(/Unknown table ['`"]+([^'`"]+)['`"]+|Table ['`"]+([^'`"]+)['`"]+ does not exist/i);
    const mVar = s.match(/Dynamic variable (@@[A-Za-z0-9_]+@@) not found/i);
    if (mCol) {
      hint = `Không tìm thấy cột <code>${esc(mCol[1])}</code>${loc}. Hãy gõ <code>alias.</code> để xem gợi ý cột hoặc tra cứu ở tab <strong>Bảng</strong> bên trái.`;
    } else if (mTbl) {
      const tbl = mTbl[1] || mTbl[2];
      hint = `Bảng hoặc model <code>${esc(tbl)}</code> chưa tồn tại${loc}. Hãy kiểm tra lại tên ở tab <strong>Bảng</strong> bên trái.`;
    } else if (mVar) {
      const inner = mVar[1].replace(/^@@|@@$/g, "");
      const quickBtn = can("model.save_own")
        ? ` <button type="button" class="var-quick-add" data-create-var="${esc(inner)}">+ Tạo biến ${esc(mVar[1])}</button>`
        : "";
      hint = `Biến <code>${esc(mVar[1])}</code> chưa được khai báo.${quickBtn} Hoặc chọn biến có sẵn ở tab <strong>Biến</strong> bên trái.`;
    } else if (/Parse error|Unexpected token|mismatched input|no viable alternative/i.test(s)) {
      hint = `Lỗi cú pháp SQL${loc}. Kiểm tra dấu phẩy, ngoặc đơn <code>( )</code> hoặc từ khóa bị thiếu quanh vị trí gạch đỏ.`;
    } else if (/UNSUPPORTED/i.test(s)) {
      hint = `Câu SQL có cú pháp đặc thù chưa hỗ trợ biên dịch tự động — hãy xem chi tiết kỹ thuật để viết lại gọn hơn bằng CTE chuẩn.`;
    } else {
      hint = `Lỗi kiểm tra SQL${loc}.`;
    }
    return `<div><strong>✕ ${hint}</strong><details class="err-details"><summary>Xem chi tiết kỹ thuật</summary><pre>${esc(s)}</pre></details></div>`;
  }

  // Delegate click on inline "+ Tạo biến" buttons inside banners or error cards
  document.addEventListener("click", (e) => {
    const b = e.target && e.target.closest ? e.target.closest("[data-create-var]") : null;
    if (b && !b.closest("#usedVarsBox")) openNewVarModal(b.getAttribute("data-create-var"));
  });

  // =========================================================================
  // Compile & Validate directly on StarRocks 4.1.8 (ZERO Oracle DDL)
  // =========================================================================
  async function doCompileValidate() {
    if (!STATE.sourceEditor) return null;
    syncOverridesFromInputs();
    const sql = STATE.sourceEditor.getValue();
    if (isStarterOrEmptySql(sql)) {
      renderCompiledPane({ kind: "empty" });
      setChip("idle", "● Sẵn sàng");
      setBanner(null, "");
      return null;
    }
    const vc = ($("inpViewCode").value || "_STUDIO_CHECK").trim().toUpperCase();
    setChip("busy", "Đang kiểm tra trên StarRocks…");
    renderCompiledPane({ kind: "busy" });
    try {
      const res = await apiPost("/compile-validate", { sql, view_code: vc, overrides: getOverrides() });

      if (res.ok) {
        setChip("ok", `✓ Hợp lệ trên StarRocks · ${res.elapsed_ms} ms`);
        setSyntaxErrorMarker(null, null, null);
        if (!$("alertBanner").classList.contains("banner-warn")) setBanner(null, "");
        STATE.currentSchema = res.output_schema || [];
        renderSchemaTable(STATE.currentSchema);
        renderCompiledPane({
          kind: "ok",
          srSql: res.sr_sql || "",
          rules: res.rules_applied || [],
          params: res.params || {},
          elapsedMs: res.elapsed_ms,
        });
      } else {
        const loc = res.line ? ` tại dòng ${res.line}${res.column ? ", cột " + res.column : ""}` : "";
        setChip("err", `✕ Lỗi${loc}`);
        setSyntaxErrorMarker(res.line || 1, res.column || 1, res.error || "Lỗi biên dịch");
        setBanner("err", humanizeSqlError(res.error, res.line, res.column));
        renderCompiledPane({
          kind: "err",
          srSql: res.sr_sql || "",
          error: res.error || "Không rõ lỗi",
          line: res.line,
          column: res.column,
          rules: res.rules_applied || [],
          params: res.params || {},
        });
      }
      return res;
    } catch (e) {
      setChip("err", "✕ Không kết nối được máy chủ");
      renderCompiledPane({ kind: "err", error: e.message || "Không kết nối được máy chủ biên dịch." });
      toast("Không gọi được API biên dịch: " + e.message, "err");
      return null;
    }
  }

  function renderSchemaTable(cols) {
    $("schemaColCount").textContent = String(cols.length);
    if (!cols.length) {
      $("dockSchema").innerHTML = `<div class="empty-state"><div class="es-title">Chưa có schema</div><div class="es-sub">Kiểm tra hoặc Lưu để xem danh sách cột đầu ra.</div></div>`;
      return;
    }
    $("dockSchema").innerHTML = `
      <table class="data-table">
        <thead><tr><th style="width:48px">#</th><th>Tên cột</th><th>Kiểu StarRocks</th><th>Nhóm kiểu</th></tr></thead>
        <tbody>
          ${cols.map((c, i) => `
            <tr>
              <td class="muted">${i + 1}</td>
              <td class="mono" style="font-weight:600">${esc(c.name)}</td>
              <td class="mono">${esc(c.sr_type || c.family)}</td>
              <td><span class="tree-badge badge-raw">${esc(c.family)}</span></td>
            </tr>`).join("")}
        </tbody>
      </table>`;
  }

  function renderPreviewTable(filterText) {
    const q = (filterText || "").trim().toLowerCase();
    const rows = q
      ? STATE.previewRows.filter((r) => r.some((v) => v != null && String(v).toLowerCase().includes(q)))
      : STATE.previewRows;
    if (!rows.length) {
      $("dockPreview").innerHTML = `<div class="empty-state"><div class="es-title">Không có dòng nào khớp bộ lọc "${esc(filterText)}"</div></div>`;
      return;
    }
    $("dockPreview").innerHTML = `
      <table class="data-table">
        <thead><tr><th style="width:42px">#</th>${STATE.previewCols.map((c) => `<th class="mono">${esc(c)}</th>`).join("")}</tr></thead>
        <tbody>
          ${rows.map((r, i) => `<tr><td class="muted">${i + 1}</td>${r.map((v) => `<td class="mono" title="Nhấp đúp để copy">${v == null ? '<span class="muted">NULL</span>' : esc(v)}</td>`).join("")}</tr>`).join("")}
        </tbody>
      </table>`;
    $("dockPreview").querySelectorAll("tbody td.mono").forEach((td) => {
      td.addEventListener("dblclick", () => {
        copyText(td.textContent || "");
        toast("Đã copy giá trị ô: " + (td.textContent || "").slice(0, 40), "info");
      });
    });
  }

  function copyText(text) {
    const val = String(text ?? "");
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(val).catch(() => {
        const ta = document.createElement("textarea");
        ta.value = val; ta.style.cssText = "position:fixed;opacity:0;pointer-events:none";
        document.body.appendChild(ta); ta.select();
        try { document.execCommand("copy"); } catch { /* ignore */ }
        ta.remove();
      });
      return;
    }
    const ta = document.createElement("textarea");
    ta.value = val; ta.style.cssText = "position:fixed;opacity:0;pointer-events:none";
    document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); } catch { /* ignore */ }
    ta.remove();
  }

  // =========================================================================
  // Preview Data on StarRocks
  // =========================================================================
  async function doPreview() {
    if (!can("studio.preview")) {
      toast("Vai trò của bạn chỉ được xem metadata, không được chạy truy vấn trên dữ liệu thật.", "warn");
      return;
    }
    switchDock("preview");
    syncOverridesFromInputs();
    const sql = STATE.sourceEditor.getValue();
    const vc = ($("inpViewCode").value || "_PREVIEW").trim().toUpperCase();
    $("dockPreview").innerHTML = `<div class="empty-state"><span class="spin"></span><div class="es-title">Đang chạy trên StarRocks…</div><div class="es-sub">Tối đa 200 dòng, giới hạn 30 giây.</div></div>`;
    $("previewStats").textContent = "";
    $("inpPreviewFilter").value = "";
    $("btnPreviewTop").disabled = true;
    if ($("btnRunPreview")) $("btnRunPreview").disabled = true;
    try {
      const res = await apiPost("/preview", { sql, view_code: vc, overrides: getOverrides(), limit: 200, timeout_sec: 30 });
      if (!res.ok) {
        $("dockPreview").innerHTML = `<div class="banner banner-err" style="margin:10px;border-radius:8px">${humanizeSqlError(res.error, res.line, res.column)}</div>`;
        setSyntaxErrorMarker(res.line || 1, res.column || 1, res.error);
        return;
      }
      STATE.previewCols = res.columns || [];
      STATE.previewRows = res.rows || [];
      if (res.output_schema) {
        STATE.currentSchema = res.output_schema;
        renderSchemaTable(STATE.currentSchema);
      }
      if (res.sr_sql) {
        renderCompiledPane({ kind: "ok", srSql: res.sr_sql, rules: res.rules_applied || [], params: res.params || {}, elapsedMs: res.elapsed_ms });
      }
      setChip("ok", `✓ Hợp lệ trên StarRocks`);
      $("previewStats").textContent = `${res.row_count} dòng · ${res.elapsed_ms} ms`;
      $("btnExportPreview").classList.toggle("hidden", res.row_count === 0);
      $("inpPreviewFilter").classList.toggle("hidden", res.row_count === 0);

      if (!res.rows.length) {
        $("dockPreview").innerHTML = `<div class="empty-state"><div class="es-title">Chạy thành công nhưng không có dòng nào</div><div class="es-sub">Truy vấn hợp lệ (${res.elapsed_ms} ms) và trả về 0 dòng với dữ liệu hiện tại.</div></div>`;
        return;
      }
      renderPreviewTable("");
    } catch (e) {
      $("dockPreview").innerHTML = `<div class="banner banner-err" style="margin:10px;border-radius:8px">Lỗi kết nối: ${esc(e.message)}</div>`;
    } finally {
      const canPrev = can("studio.preview");
      $("btnPreviewTop").disabled = !canPrev;
      if ($("btnRunPreview")) $("btnRunPreview").disabled = !canPrev;
    }
  }

  // =========================================================================
  // Save Model Straight to StarRocks Metadata (ZERO Oracle CREATE VIEW!)
  // =========================================================================
  // Returns true when the model was saved (used by the "Lưu & nạp" flow)
  async function doSaveModel() {
    if (!can("model.save_own")) {
      toast("Vai trò của bạn chỉ được xem, không được lưu model.", "warn");
      return false;
    }
    const vc = ($("inpViewCode").value || "").trim().toUpperCase();
    const pc = ($("inpPurposeCode").value || vc).trim().toUpperCase();
    const sql = STATE.sourceEditor.getValue().trim();
    const isEditingLegacy = (STATE.isLegacyTbengen || STATE.isCustomLegacyName) && vc === STATE.currentViewCode;
    if (!vc || vc === "DM_" || vc === "RPT_") {
      toast("Hãy nhập tên cho model (VD: DOANHTHU_DI_DONG).", "warn");
      if ($("inpModelSuffix")) $("inpModelSuffix").focus();
      return false;
    }
    if (!isEditingLegacy && !STUDIO_NAME_RE.test(vc)) {
      const msg = "Tên model chỉ gồm chữ IN HOA, số, dấu '_' (tối thiểu 2 ký tự sau DM_ / RPT_, tối đa 64 ký tự).";
      setBanner("warn", `<strong>Tên model chưa hợp lệ:</strong> ${esc(msg)}`);
      toast(msg, "warn");
      if ($("inpModelSuffix")) $("inpModelSuffix").focus();
      return false;
    }
    if (vc === STATE.savedViewCode && STATE.modelCanSave === false) {
      setBanner("warn", `<strong>Không lưu đè được ${esc(vc)}:</strong> ${esc(STATE.modelSaveBlock || "")} Hãy đổi tên model để lưu thành bản mới của bạn.`);
      toast("Không có quyền lưu đè model này — hãy đổi tên model.", "warn");
      return false;
    }
    if (!sql) {
      toast("SQL không được để trống.", "warn");
      return false;
    }
    $("btnSave").disabled = true;
    setChip("busy", "Đang kiểm tra & lưu…");
    try {
      const mat = $("selMaterialization") ? $("selMaterialization").value : LOAD_MATERIALIZATION;
      const incKeys = mat === "INCREMENTAL" && $("inpIncKeys") ? $("inpIncKeys").value.trim() : "";
      const res = await apiPost("/save", {
        view_code: vc,
        purpose_code: pc,
        sql,
        description: $("inpDescription").value || "",
        materialization: mat,
        exec_mode: LOAD_EXEC_MODE,
        incremental_keys: incKeys,
        pipeline_group: $("selPipelineGroup") ? $("selPipelineGroup").value : "CUSTOM",
        publish_target: $("selPublishTarget") ? $("selPublishTarget").value : "",
        hist_target: $("selHistTarget") ? $("selHistTarget").value : "",
        cron_expr: $("inpCronExpr").value,
        schedule_enabled: $("chkSchedEnabled").checked,
      });
      if (!res.ok) {
        setChip("err", "✕ Chưa lưu được");
        if (res.line) setSyntaxErrorMarker(res.line, res.column || 1, res.error);
        setBanner("err", `<strong>Chưa lưu được:</strong> <span class="mono">${esc(res.error)}</span>`);
        toast("Chưa lưu được: " + res.error, "err");
        return false;
      }
      STATE.currentViewCode = res.view_code;
      STATE.currentPurposeCode = res.purpose_code;
      STATE.currentTbengen = res.is_legacy_tbengen ? res.table_name : "";
      STATE.isLegacyTbengen = Boolean(res.is_legacy_tbengen);
      STATE.currentSourceMode = "SQL_EDITOR";
      STATE.savedViewCode = res.view_code;
      STATE.savedSql = sql;
      STATE.savedStatus = "VERIFIED";
      STATE.savedVer = res.artifact_ver;
      STATE.modelCanSave = true;
      STATE.modelSaveBlock = null;
      setModelCodeInputs(res.view_code, STATE.isLegacyTbengen);
      $("inpPurposeCode").value = res.purpose_code;
      if (res.sr_sql) renderCompiledPane({ kind: "ok", srSql: res.sr_sql, rules: res.rules_applied || [], params: res.params || {} });
      STATE.currentSchema = res.output_schema || [];
      renderSchemaTable(STATE.currentSchema);
      setChip("ok", `✓ Đã lưu bản ${res.artifact_ver}`);
      const fullTbl = `${res.sr_db || prodDbName()}.${res.table_name}`;
      setInspector({ table: res.table_name, artifact: artifactHtml("VERIFIED", res.artifact_ver), pvLoop: Boolean(res.is_province_loop) });
      setBanner("ok", `<strong>Đã lưu ${esc(res.view_code)}</strong> · sẵn sàng nạp vào bảng <code>${esc(fullTbl)}</code>.`);
      updateModelStatus();
      notifyParentView(res.view_code);
      toast(`Đã lưu ${res.view_code}`, "ok");
      doAnalyze();
      return true;
    } catch (e) {
      toast("Lỗi lưu model: " + e.message, "err");
      return false;
    } finally {
      setSaveButtonIdle();
    }
  }

  // =========================================================================
  // Load Existing Model (CalcMap or SQL Studio)
  // =========================================================================
  async function loadModelByViewCode(viewCode, pushHistory = false) {
    const vc = (viewCode || "").trim().toUpperCase();
    if (!vc) return;
    if (pushHistory && STATE.currentViewCode && STATE.currentViewCode !== vc) {
      STATE.navStack.push(STATE.currentViewCode);
      $("btnBackHistory").classList.remove("hidden");
    }
    try {
      const res = await apiGet(`/models/${encodeURIComponent(vc)}`);
      if (!res.ok || !res.model) {
        toast("Không tải được model " + vc, "err");
        return;
      }
      const m = res.model;
      STATE.currentViewCode = m.view_code;
      STATE.currentPurposeCode = m.purpose_code || m.view_code;
      STATE.isLegacyTbengen = Boolean(m.is_legacy_tbengen);
      STATE.currentTbengen = STATE.isLegacyTbengen ? (m.tbengen || "") : "";
      STATE.currentSourceMode = m.source_mode || "SQL_EDITOR";
      const nonStd = !/^(DM|RPT)_/i.test(m.view_code || "");
      setModelCodeInputs(m.view_code, nonStd);
      $("inpPurposeCode").value = m.purpose_code || m.view_code;
      $("inpDescription").value = m.description || "";
      if ($("selPipelineGroup")) $("selPipelineGroup").value = m.pipeline_group || "CUSTOM";
      if ($("selPublishTarget")) $("selPublishTarget").value = m.publish_target || "";
      if ($("selHistTarget")) $("selHistTarget").value = m.hist_target || "";
      const matVal = (m.materialization || "TABLE").toUpperCase() === "INCREMENTAL" ? "INCREMENTAL" : "TABLE";
      if ($("selMaterialization")) $("selMaterialization").value = matVal;
      if ($("inpIncKeys")) $("inpIncKeys").value = m.incremental_keys || "";
      if ($("fldIncKeys")) $("fldIncKeys").classList.toggle("hidden", matVal !== "INCREMENTAL");
      loadSubject(m.view_code);
      $("inpCronExpr").value = m.cron_expr || "";
      $("chkSchedEnabled").checked = Boolean(m.schedule_enabled);

      // saved* must be set before the editor change event fires (it recomputes the dirty state)
      STATE.savedViewCode = m.view_code;
      STATE.savedSql = m.sql_oracle || "";
      STATE.savedStatus = m.status || null;
      STATE.savedVer = m.artifact_ver || null;
      STATE.modelCanSave = m.can_save !== false;
      STATE.modelSaveBlock = m.save_block_reason || null;
      if (STATE.sourceEditor) STATE.sourceEditor.setValue(m.sql_oracle || "");
      setInspector({
        table: m.target_table || m.tbengen || m.view_code,
        artifact: artifactHtml(m.status, m.artifact_ver),
        schedule: scheduleHtml(m.schedule_enabled, m.cron_expr),
        lastRun: "—",
      });
      updateModelStatus();
      notifyParentView(m.view_code);
      loadLastRun(m.view_code);
      if (m.sr_sql) {
        renderCompiledPane({ kind: "ok", srSql: m.sr_sql, rules: m.rules_applied || [] });
      } else {
        renderCompiledPane({ kind: "empty" });
      }
      if (m.output_schema && m.output_schema.length) {
        STATE.currentSchema = m.output_schema;
        renderSchemaTable(STATE.currentSchema);
      }
      if (m.status === "VERIFIED") setChip("ok", `✓ Sẵn sàng (bản ${m.artifact_ver})`);
      else if (m.status === "FAILED") setChip("err", `✕ Kiểm tra lỗi`);
      else setChip("idle", `● Chưa kiểm tra`);

      switchWorkspace("source");
      closeModal("mdlPicker");
      await doAnalyze();
      toast(`Đã mở ${m.view_code}`, "info");
    } catch (e) {
      toast("Lỗi tải model: " + e.message, "err");
    }
  }

  // =========================================================================
  // Interactive SVG Column-Level Lineage (sqlglot.lineage + StarRocks Schema)
  // =========================================================================
  // 20261125: subject (chuyên đề) of a saved transform model - /dg/transform/* (DG_SQL_MODEL.SUBJECT_CODE)
  async function loadSubject(vc) {
    const sel = $("selSubject");
    if (!sel) return;
    try {
      if (!STATE.subjects) {
        const s = await apiGet("/dg/transform/subjects");
        STATE.subjects = s.ok ? s.items : [];
        STATE.subjects.forEach((x) => { const o = document.createElement("option"); o.value = x.code; o.textContent = x.name; sel.appendChild(o); });
      }
      const all = await apiGet("/dg/transform/models");
      const m = (all.items || []).find((x) => (x.view_code || "").toUpperCase() === (vc || "").toUpperCase());
      sel.value = m ? (m.subject_code || "") : "";
      sel.disabled = !m;
      $("subjectHint").textContent = m ? "Dùng để lọc model theo chuyên đề ở danh sách và giám sát." : "Gán sau khi lưu model. Danh sách chuyên đề là miền dữ liệu dùng chung.";
    } catch { sel.disabled = true; }
  }
  function phTab(t) {
    STATE.phLast = t;
    $("btnPhDag").classList.toggle("active", t === "dag");
    $("btnPhCols").classList.toggle("active", t === "cols");
    $("phDagPane").classList.toggle("hidden", t !== "dag");
    $("phColPane").classList.toggle("hidden", t !== "cols");
    document.querySelectorAll("#mdlLineage .ph-dag-only").forEach((e) => e.classList.toggle("hidden", t !== "dag"));
    document.querySelectorAll("#mdlLineage .ph-col-only").forEach((e) => e.classList.toggle("hidden", t !== "cols"));
  }
  async function openLineageModal() {
    openModal("mdlLineage");
    phTab("cols");
    if ($("btnLinTabGraph")) $("btnLinTabGraph").classList.add("active");
    if ($("btnLinTabTable")) $("btnLinTabTable").classList.remove("active");
    $("linGraphWrap").classList.remove("hidden");
    $("linTableWrap").classList.add("hidden");
    const sql = STATE.sourceEditor.getValue();
    const vc = ($("inpViewCode").value || "MODEL_DANG_SOAN").trim().toUpperCase();
    $("linSummary").innerHTML = `<span class="ph-chip">Đang phân tích nguồn gốc từng cột…</span>`;
    $("linGraphWrap").innerHTML = "";
    $("linTableWrap").innerHTML = "";
    try {
      const res = await apiPost("/lineage", { sql, view_code: vc });
      if (!res.ok) { $("linSummary").innerHTML = `<span class="ph-chip bad">${esc(res.error)}</span>`; return; }
      STATE.currentLineage = res;
      const src = res.source_tables || {};
      const warn = (res.warnings || []).length ? `<span class="ph-chip warn">⚠ ${esc(res.warnings.join(", "))}</span>` : "";
      $("linSummary").innerHTML = `<span class="ph-chip">${Object.keys(src).length} bảng nguồn</span><span class="ph-arrow">→</span>`
        + `<span class="ph-chip center">${(res.target_columns || []).length} cột đầu ra</span><span class="ph-chip">${(res.edges || []).length} liên kết cột</span>${warn}`
        + `<span class="ph-hint">Rê chuột vào một cột để thấy nó lấy từ đâu · nét đứt = qua biểu thức</span>`;
      renderLineageSvg(res);
      renderLineageTable(res);
    } catch (e) {
      $("linSummary").innerHTML = `<span class="ph-chip bad">Lỗi gọi API: ${esc(e.message)}</span>`;
    }
  }

  // 20261126: drawn with the shared DgGraph (/js/main/dg-graph.js): sources left with the columns used, model right
  function renderLineageSvg(data) {
    const host = $("linGraphWrap");
    if (STATE.phColGraph) { STATE.phColGraph.destroy(); STATE.phColGraph = null; }
    if (!window.DgGraph) { host.textContent = "Không tải được bộ vẽ sơ đồ."; return; }
    const src = data.source_tables || {};
    const nodes = Object.keys(src).map((t) => ({ id: t, label: t, kind: "table", level: -1, side: "up", sub: src[t].length + " cột được dùng",
      columns: src[t].map((c) => ({ name: c })) }));
    const root = data.target_view || "MODEL";
    nodes.push({ id: root, label: root, kind: "draft", level: 0, side: "center", sub: "Model đang soạn · " + (data.target_columns || []).length + " cột",
      columns: (data.target_columns || []).map((c) => ({ name: c.name, sub: c.transform_type === "direct" ? "" : "biểu thức", title: c.expression })) });
    const edges = (data.edges || []).filter((e) => e.source_table && src[e.source_table]).map((e) => ({ from: e.source_table, fromCol: e.source_column, to: root, toCol: e.target_column,
      style: e.transform_type === "direct" ? "direct" : "expression" }));
    STATE.phColGraph = window.DgGraph.mount(host, { nodes, edges });
  }

  function renderLineageTable(data) {
    const edges = data.edges || [];
    const exprByCol = {};
    (data.target_columns || []).forEach((c) => { if (c && c.name) exprByCol[c.name] = c.expression || ""; });
    $("linTableWrap").innerHTML = `
      <table class="data-table">
        <thead><tr><th>Bảng nguồn</th><th>Cột nguồn</th><th>→</th><th>Cột đích (${esc(data.target_view)})</th><th>Loại</th><th>Biểu thức Oracle</th></tr></thead>
        <tbody>
          ${edges.map((e) => `
            <tr>
              <td class="mono">${esc(e.source_table || "(hằng/hàm)")}</td>
              <td class="mono">${esc(e.source_column || "-")}</td>
              <td class="muted">→</td>
              <td class="mono" style="font-weight:700">${esc(e.target_column)}</td>
              <td><span class="tree-badge badge-raw">${esc(e.transform_type)}</span></td>
              <td class="mono" style="font-size:11px;max-width:420px;word-break:break-all">${esc(e.expression || exprByCol[e.target_column] || "")}</td>
            </tr>`).join("")}
        </tbody>
      </table>`;
  }

  // =========================================================================
  // Interactive SVG Multi-Level DAG Tree Modal
  // =========================================================================
  async function openDagModal() {
    openModal("mdlLineage");
    phTab("dag");
    const vc = ($("inpViewCode").value || "").trim().toUpperCase();
    const depth = parseInt($("selDagDepth").value, 10) || 4;
    const host = $("dagGraphWrap");
    if (STATE.phDagGraph) { STATE.phDagGraph.destroy(); STATE.phDagGraph = null; }
    host.innerHTML = "";
    $("dagSummary").innerHTML = `<span class="ph-chip">Đang tải phụ thuộc…</span>`;
    if (!window.DgGraph) { $("dagSummary").textContent = "Không tải được bộ vẽ sơ đồ."; return; }
    const K = { table: "Bảng trên kho", source: "Bảng nguồn", model: "Model biến đổi", report: "Báo cáo cuối" };
    let g = null;
    if (vc) {
      const r = await apiGet(`/dg/lineage/graph?node=${encodeURIComponent(vc)}&up=${Math.min(depth, 6)}&down=2`);
      if (r.ok && r.found) g = r;
    }
    let nodes, edges;
    if (g) {
      nodes = g.nodes.map((n) => ({ id: n.id, label: n.id, kind: n.kind, level: n.level, weight: n.up + n.down,
        side: n.level < 0 ? "up" : n.level > 0 ? "down" : "center", sub: (K[n.kind] || n.kind) + "  ·  ↑" + n.up + "  ↓" + n.down, raw: n }));
      edges = g.edges.map((e) => ({ from: e.from, to: e.to }));
      const up = g.nodes.filter((n) => n.level < 0).length, down = g.nodes.filter((n) => n.level > 0).length;
      $("dagSummary").innerHTML = `<span class="ph-chip up">${up} nguồn phía trên</span><span class="ph-arrow">→</span><span class="ph-chip center">${esc(vc)}</span>`
        + `<span class="ph-arrow">→</span><span class="ph-chip down">${down} nơi dùng phía dưới</span>`
        + (g.truncated ? `<span class="ph-chip warn">Đang hiện 160 mục gần nhất</span>` : "")
        + `<span class="ph-hint">Bấm đúp một model để mở · rê chuột để xem chuỗi liên quan</span>`;
    } else {
      // a model not saved yet: its sources come from the SQL being written
      const res = await apiPost("/lineage", { sql: STATE.sourceEditor.getValue(), view_code: vc || "MODEL_DANG_SOAN" });
      const src = Object.keys((res.ok && res.source_tables) || {});
      if (!src.length) { $("dagSummary").innerHTML = `<span class="ph-chip">Chưa có bảng nguồn nào trong câu SQL.</span>`; return; }
      const root = vc || "MODEL_DANG_SOAN";
      nodes = src.map((t) => ({ id: t, label: t, kind: "table", level: -1, side: "up", sub: "Bảng nguồn" }));
      nodes.push({ id: root, label: root, kind: "draft", level: 0, side: "center", sub: "Model đang soạn (chưa lưu)" });
      edges = src.map((t) => ({ from: t, to: root }));
      $("dagSummary").innerHTML = `<span class="ph-chip up">${src.length} bảng nguồn</span><span class="ph-arrow">→</span><span class="ph-chip center">${esc(root)}</span>`
        + `<span class="ph-hint">Lưu model để thấy cả nơi dùng phía dưới</span>`;
    }
    STATE.phDagGraph = window.DgGraph.mount(host, {
      nodes, edges,
      onOpen: (n) => {
        if (n.raw && ["model", "report"].includes(n.raw.kind) && n.id !== vc) { closeModal("mdlLineage"); loadModelByViewCode(n.id, true); }
      },
    });
  }

  // =========================================================================
  // Load to StarRocks, dependency runs, live progress, run history of the model
  // =========================================================================
  const fmtNum = (n) => (n == null ? "—" : Number(n).toLocaleString("vi-VN"));
  function fmtDur(sec) {
    if (sec == null) return "—";
    const s = Number(sec);
    if (s < 60) return (Math.round(s * 10) / 10).toLocaleString("vi-VN") + " s";
    if (s < 3600) return Math.floor(s / 60) + " ph " + Math.round(s % 60) + " s";
    return Math.floor(s / 3600) + " giờ " + Math.round((s % 3600) / 60) + " ph";
  }
  function fmtWhen(iso) {
    if (!iso) return "—";
    const d = new Date(iso), p = (n) => String(n).padStart(2, "0");
    return `${p(d.getDate())}/${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }
  function runPill(status) {
    if (status === "SUCCESS") return `<span class="pill pill-ok"><svg class="ic"><use href="#i-check"/></svg>Thành công</span>`;
    if (status === "RUNNING") return `<span class="pill pill-run"><span class="spin"></span>Đang chạy</span>`;
    return `<span class="pill pill-fail"><svg class="ic"><use href="#i-x"/></svg>Lỗi</span>`;
  }
  const runModeText = () => (STATE.pvLoop ? "Lặp 65 tỉnh vào bảng tạm, thay bảng đích một lần" : "Một lần cho toàn quốc, thay bảng đích một lần");

  async function doRunNow() {
    if (!can("job.run")) {
      toast("Chỉ DE / ADMIN được nạp dữ liệu lên StarRocks.", "warn");
      return;
    }
    const vc = ($("inpViewCode").value || "").trim().toUpperCase();
    if (!vc || vc === "DM_" || vc === "RPT_") {
      toast("Hãy đặt tên model (DM_* hoặc RPT_*) trước khi nạp.", "warn");
      if ($("inpModelSuffix")) $("inpModelSuffix").focus();
      return;
    }
    const neverSaved = vc !== STATE.savedViewCode;
    const dirty = !neverSaved && isDirty();
    const table = `${prodDbName()}.${resolvedTargetTable(vc)}`;
    const canSave = can("model.save_own") && STATE.modelCanSave !== false;
    let overrides = getOverrides();
    const dropOverrides = overrides && !(STATE.me && STATE.me.tier === "ADMIN");

    const rows = [
      ["Model", `<span class="mono">${esc(vc)}</span>`],
      ["Bảng StarRocks", `<span class="mono">${esc(table)}</span>`],
      ["Cách chạy", esc(runModeText())],
      ["Bản sẽ chạy", neverSaved ? "Chưa có bản đã lưu" : `Bản đã lưu${STATE.savedVer ? " v" + esc(STATE.savedVer) : ""} (đã kiểm định)`],
    ];
    let html = `<div class="summary">${rows.map((r) => `<div class="row"><span>${r[0]}</span><span>${r[1]}</span></div>`).join("")}</div>`;
    if (neverSaved) {
      html += `<div class="callout callout-info"><svg class="ic"><use href="#i-info"/></svg><div>Model chưa được lưu. Hệ thống sẽ <strong>kiểm định &amp; lưu</strong> trước, rồi mới nạp.</div></div>`;
    } else if (dirty) {
      html += `<div class="callout callout-warn"><svg class="ic"><use href="#i-warn"/></svg><div>SQL trong editor <strong>có thay đổi chưa lưu</strong>. Job luôn chạy bản đã lưu và đã kiểm định — chọn <strong>Lưu &amp; nạp</strong> để chạy bản mới.</div></div>`;
    }
    if (dropOverrides) {
      html += `<div class="callout callout-info" style="margin-top:8px"><svg class="ic"><use href="#i-info"/></svg><div>Giá trị thử của biến @@ chỉ dùng khi chạy thử; khi nạp bảng thật hệ thống dùng giá trị chuẩn.</div></div>`;
    }
    const buttons = [{ label: "Hủy", value: null }];
    if (neverSaved) {
      if (canSave) buttons.push({ label: "Lưu & nạp", kind: "accent", value: "save_run" });
    } else if (dirty) {
      buttons.push({ label: `Nạp bản đã lưu${STATE.savedVer ? " (v" + STATE.savedVer + ")" : ""}`, value: "run" });
      if (canSave) buttons.push({ label: "Lưu & nạp", kind: "accent", value: "save_run" });
    } else {
      buttons.push({ label: "Nạp ngay", kind: "accent", value: "run" });
    }
    const choice = await uiDialog({ title: "Nạp dữ liệu lên StarRocks", icon: "run", html, buttons });
    if (!choice) return;
    if (choice === "save_run") {
      const saved = await doSaveModel();
      if (!saved) return;
    }
    if (dropOverrides) overrides = null;
    switchDock("jobs");
    const res = await apiPost("/jobs/run-view-pv", {
      view_code: vc,
      exec_mode: LOAD_EXEC_MODE,
      run_col: null,
      overrides,
      async: true,
    });
    if (!res.ok) {
      toast("Không khởi chạy được: " + res.error, "err");
      return;
    }
    toast(`Đã bắt đầu nạp ${vc}`, "info");
    startJobPoll(res.job_id);
  }

  const DAG_SCOPES = [
    { v: "all", t: "Model này + toàn bộ model nguồn phía trên", d: "Khuyên dùng. Tự động chốt biến động và chạy đúng thứ tự tầng phụ thuộc trước khi nạp model này." },
    { v: "none", t: "Chỉ model này", d: "Chốt biến động và nạp riêng model này (giả định các bảng nguồn phía trên đã có dữ liệu mới)." },
  ];
  async function doTriggerDag() {
    if (!can("job.run")) {
      toast("Chỉ DE / ADMIN được chạy theo cây phụ thuộc.", "warn");
      return;
    }
    const vc = ($("inpViewCode").value || "").trim().toUpperCase();
    if (!vc || vc === "DM_" || vc === "RPT_") {
      toast("Hãy mở hoặc nhập tên model trước khi chạy theo cây phụ thuộc.", "warn");
      if ($("inpModelSuffix")) $("inpModelSuffix").focus();
      return;
    }
    const html = `<p>Nạp <span class="mono"><strong>${esc(vc)}</strong></span> theo thứ tự phụ thuộc. Chọn phạm vi:</p>` +
      DAG_SCOPES.map((s, i) => `<label class="choice"><input type="radio" name="dagScope" value="${s.v}" ${i === 0 ? "checked" : ""}/><div><div class="t">${esc(s.t)}</div><div class="d">${esc(s.d)}</div></div></label>`).join("");
    const ok = await uiDialog({ title: "Chạy theo cây phụ thuộc", icon: "run", html, buttons: [{ label: "Hủy", value: null }, { label: "Bắt đầu chạy", kind: "accent", value: "go" }] });
    if (!ok) return;
    const picked = document.querySelector('input[name="dagScope"]:checked');
    const scope = picked ? picked.value : "studio";
    switchDock("jobs");
    const res = await apiPost("/jobs/daily-dag", { view_codes: [vc], workers: 4, freeze_vars: true, upstream_scope: scope });
    if (!res.ok) {
      toast("Không khởi chạy được: " + res.error, "err");
      return;
    }
    toast(`Đã bắt đầu chạy theo cây phụ thuộc cho ${vc}`, "info");
    startJobPoll(res.job_id);
  }

  function startJobPoll(jobId) {
    STATE.activeJobId = jobId;
    clearInterval(STATE.jobPollTimer);
    $("activeJobBadge").textContent = "1";
    const tick = async () => {
      try {
        const res = await apiGet(`/jobs/status/${encodeURIComponent(jobId)}`);
        if (!res.ok) {
          // Job unknown (server restarted / evicted) or session expired: stop polling instead of looping forever
          if (res._status === 404 || res._status === 401 || res._status === 403) {
            clearInterval(STATE.jobPollTimer);
            $("activeJobBadge").textContent = "0";
            $("liveJobProgress").innerHTML = `<span class="muted">${esc(res.error || "Không theo dõi được job")}</span>`;
          }
          return;
        }
        const j = res.job;
        const lp = j.last_progress;
        let html = runPill(j.status === "RUNNING" ? "RUNNING" : (j.status === "SUCCESS" ? "SUCCESS" : "FAIL"));
        html += ` <span class="mono">${esc(j.view_code || (j.view_codes || []).join(", "))}</span>`;
        if (j.status === "RUNNING" && lp && lp.total) {
          const pct = Math.round((Number(lp.done) / Number(lp.total)) * 100) || 0;
          html += `<span class="prog-wrap"><span class="prog-fill" style="display:block;width:${pct}%"></span></span><span>${esc(lp.done)}/${esc(lp.total)} tỉnh</span>`;
        } else if (j.status === "RUNNING" && lp && lp.total_levels) {
          html += `<span>Tầng ${esc(lp.level)}/${esc(lp.total_levels)} · ${esc(lp.view_code || "")}</span>`;
        } else if (j.status === "RUNNING") {
          html += `<span class="muted">đang chạy…</span>`;
        } else if (j.result && j.result.counts) {
          const c = j.result.counts;
          html += `<span>${fmtNum(j.result.total_views)} view · ${fmtNum(c.SUCCESS || 0)} thành công · ${fmtNum((c.FAIL || 0) + (c.SKIPPED || 0) + (c.SKIPPED_UPSTREAM || 0))} lỗi/bỏ qua · ${fmtDur(j.result.elapsed_sec)}</span>`;
        } else if (j.status !== "SUCCESS" && j.error) {
          html += `<span style="color:var(--err)">${esc(j.error)}</span>`;
        } else if (j.result && j.result.total_rows != null) {
          html += `<span>${fmtNum(j.result.total_rows)} dòng · ${fmtDur(j.result.duration_sec)}</span>`;
        }
        $("liveJobProgress").innerHTML = html;
        if (j.status !== "RUNNING") {
          clearInterval(STATE.jobPollTimer);
          $("activeJobBadge").textContent = "0";
          loadJobsHistory();
          loadLastRun(($("inpViewCode").value || "").trim().toUpperCase());
          toast(j.status === "SUCCESS" ? "Nạp dữ liệu thành công" : "Lượt chạy có lỗi — xem chi tiết ở tab Lượt chạy", j.status === "SUCCESS" ? "ok" : "err");
        }
      } catch {
        /* transient network error: keep polling */
      }
    };
    tick();
    STATE.jobPollTimer = setInterval(tick, 1500);
  }

  // Last run (inspector) and run history (dock) come from the monitor API: executor + Studio runs alike
  async function loadLastRun(vc) {
    if (!vc) return;
    try {
      const d = await apiGet(`/monitor/model/${encodeURIComponent(vc)}?days=30`);
      if (!d.ok || (($("inpViewCode").value || "").trim().toUpperCase() !== vc)) return;
      const last = (d.runs || [])[d.runs.length - 1];
      setInspector({ lastRun: last ? `${runPill(last.status)} <span class="muted">${fmtWhen(last.end)} · ${fmtNum(last.rows)} dòng</span>` : `<span class="muted">Chưa chạy trong 30 ngày</span>` });
      STATE.lastModelDetail = d;
    } catch { /* ignore */ }
  }

  async function loadJobsHistory() {
    const vc = ($("inpViewCode").value || "").trim().toUpperCase();
    const wrap = $("jobsHistoryWrap");
    if (!vc) {
      wrap.innerHTML = `<div class="empty-state"><div class="es-title">Chưa có model</div><div class="es-sub">Mở hoặc lưu một model để xem các lượt chạy của nó.</div></div>`;
      return;
    }
    try {
      const d = await apiGet(`/monitor/model/${encodeURIComponent(vc)}?days=30`);
      if (!d.ok) {
        wrap.innerHTML = `<div class="empty-state"><div class="es-sub">${esc(d.error || "Không tải được lịch sử")}</div></div>`;
        return;
      }
      const runs = (d.runs || []).slice().reverse();
      const cur = d.current;
      const errHtml = cur && cur.status === "FAIL" && cur.error
        ? `<div class="banner banner-err" style="margin:8px 12px;border-radius:8px"><div><strong>Lỗi lần chạy gần nhất</strong> · ${fmtWhen(cur.time)}<details class="err-details" open><summary>Thông điệp</summary><pre>${esc(cur.error)}</pre></details></div></div>` : "";
      if (!runs.length) {
        wrap.innerHTML = errHtml + `<div class="empty-state"><div class="es-title">Chưa có lượt chạy nào trong 30 ngày</div><div class="es-sub">Bấm <strong>Nạp lên SR</strong> để chạy ngay, hoặc đặt lịch trong panel Thuộc tính.</div></div>`;
        return;
      }
      const st = d.stats || {};
      wrap.innerHTML = errHtml + `
        <div class="muted" style="padding:8px 12px">30 ngày: ${fmtNum(st.runs)} lượt · thành công ${st.success_rate == null ? "—" : st.success_rate + "%"} · trung bình ${fmtDur(st.avg_sec)} / lượt</div>
        <table class="data-table">
          <thead><tr><th>Kết thúc</th><th>Trạng thái</th><th class="num">Thời gian</th><th class="num">Số dòng</th></tr></thead>
          <tbody>${runs.slice(0, 50).map((r) => `<tr><td>${fmtWhen(r.end)}</td><td>${runPill(r.status)}</td><td class="num">${fmtDur(r.duration_sec)}</td><td class="num">${fmtNum(r.rows)}</td></tr>`).join("")}</tbody>
        </table>`;
    } catch {
      /* ignore */
    }
  }

  // =========================================================================
  // DB Explorer & Variables & Model Picker
  // =========================================================================
  async function loadExplorer(q = "") {
    const res = await apiGet(`/catalog/tables?q=${encodeURIComponent(q)}&limit=80`);
    const items = res.items || [];
    const host = $("explorerList");
    if (!items.length) {
      host.innerHTML = `<div class="muted" style="padding:10px">Không tìm thấy bảng nào khớp "${esc(q)}".</div>`;
      return;
    }
    host.innerHTML = items.map((it) => {
      const badgeCls = it.kind === "RAW_TABLE" ? "badge-raw" : (it.kind === "SQL_EDITOR" ? "badge-editor" : "badge-model");
      return `<div class="exp-tbl-wrap">
        <div class="tree-row" data-exp-tbl="${esc(it.name)}">
          <span class="tree-toggle">▸</span>
          <span class="tree-badge ${badgeCls}">${it.kind === "RAW_TABLE" ? "TBL" : "VW"}</span>
          <span class="tree-label" title="${esc(it.name)}">${esc(it.name)}</span>
          <button class="btn btn-sm btn-ghost" style="height:18px;padding:0 4px" data-ins-text="${esc(it.name)}" title="Chèn vào Editor">＋</button>
        </div>
        <div class="db-col-list hidden"></div>
      </div>`;
    }).join("");

    host.querySelectorAll("[data-ins-text]").forEach((btn) => {
      btn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        insertAtCursor(btn.getAttribute("data-ins-text"));
      });
    });
    host.querySelectorAll("[data-exp-tbl]").forEach((row) => {
      row.addEventListener("click", async () => {
        const box = row.nextElementSibling;
        const tg = row.querySelector(".tree-toggle");
        if (!box.classList.contains("hidden")) {
          box.classList.add("hidden");
          tg.textContent = "▸";
          return;
        }
        box.classList.remove("hidden");
        tg.textContent = "▾";
        box.innerHTML = `<div class="muted" style="font-size:11px;padding:3px">Đang tải cột...</div>`;
        const cols = await fetchColumnsCached(row.getAttribute("data-exp-tbl"));
        if (!cols.length) {
          box.innerHTML = `<div class="muted" style="font-size:11px;padding:3px">Chưa có cột trong StarRocks.</div>`;
          return;
        }
        box.innerHTML = cols.map((c) => `
          <div class="db-col-row" data-ins-col="${esc(c.name)}" title="Click để chèn cột ${esc(c.name)}">
            <span>${esc(c.name)}</span>
            <span class="db-col-type">${esc(c.data_type)}</span>
          </div>`).join("");
        box.querySelectorAll("[data-ins-col]").forEach((cEl) => {
          cEl.addEventListener("click", () => insertAtCursor(cEl.getAttribute("data-ins-col")));
        });
      });
    });
  }

  function insertAtCursor(text) {
    if (!STATE.sourceEditor) return;
    if (STATE.wsMode === "compiled") {
      switchWorkspace("source");
      toast(`Đã chuyển sang «Soạn SQL» để chèn ${text}`, "info");
    }
    const sel = STATE.sourceEditor.getSelection();
    STATE.sourceEditor.executeEdits("insert", [{ range: sel, text, forceMoveMarkers: true }]);
    STATE.sourceEditor.focus();
  }

  async function loadVariables(q = "") {
    if (!STATE.allVars.length) {
      const res = await apiGet("/variables");
      STATE.allVars = res.items || [];
    }
    const uq = q.trim().toUpperCase();
    const list = STATE.allVars.filter((v) => !uq || v.token.includes(uq) || String(v.value || "").toUpperCase().includes(uq));
    $("varList").innerHTML = list.slice(0, 120).map((v) => `
      <div class="tree-row" data-ins-var="${esc(v.token)}" title="${esc(v.token)} = ${esc(v.value ?? "")}&#10;Bấm để chèn vào SQL">
        <span class="tree-label var-token-lbl">${esc(v.token)}</span>
        <span class="muted mono" style="font-size:10.5px;max-width:96px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex-shrink:0">${esc(v.value ?? "")}</span>
      </div>`).join("") || `<div class="muted" style="padding:10px">Không có biến nào khớp.</div>`;
    $("varList").querySelectorAll("[data-ins-var]").forEach((el) => {
      el.addEventListener("click", () => insertAtCursor(el.getAttribute("data-ins-var")));
    });
  }

  // =========================================================================
  // Create New @@ Variable Directly in SQL Studio
  // =========================================================================
  function getNewVarPayload() {
    const name = ($("inpNewVarName").value || "").trim().toUpperCase().replace(/^@@|@@$/g, "").replace(/\s+/g, "_");
    const mode = STATE.newVarMode || "const";
    const desc = ($("inpNewVarDesc").value || "").trim();
    if (mode === "preset") {
      return { name, mode: "preset", preset: STATE.newVarPreset || "today_yyyymmdd", desc };
    }
    if (mode === "expr") {
      return { name, mode: "expr", expr_oracle: ($("inpNewVarExpr").value || "").trim(), desc };
    }
    return {
      name,
      mode: "const",
      value: ($("inpNewVarConst").value || "").trim(),
      data_type: $("selNewVarType").value || "",
      desc,
    };
  }

  async function refreshNewVarPreview() {
    const box = $("varPreviewBox");
    if (!box) return;
    const p = getNewVarPayload();
    if (p.mode === "const" && !p.value) { box.classList.add("hidden"); return; }
    if (p.mode === "expr" && !p.expr_oracle) { box.classList.add("hidden"); return; }
    box.className = "var-preview";
    box.textContent = "Đang tính thử giá trị…";
    box.classList.remove("hidden");
    try {
      const res = await apiPost("/variables/preview", p);
      if (res.ok) {
        box.className = "var-preview";
        box.innerHTML = `<span>Giá trị thực tế hiện tại:</span> <code>${esc(res.preview)}</code> <span class="muted small">(${esc(res.data_type || "")})</span>`;
      } else {
        box.className = "var-preview err";
        box.textContent = res.error || "Chưa tính được giá trị";
      }
    } catch (e) {
      box.className = "var-preview err";
      box.textContent = e.message || "Lỗi kiểm tra biểu thức";
    }
  }

  function scheduleNewVarPreview() {
    clearTimeout(STATE.varPreviewTimer);
    STATE.varPreviewTimer = setTimeout(() => refreshNewVarPreview(), 320);
  }

  function setNewVarMode(mode) {
    STATE.newVarMode = mode;
    document.querySelectorAll("#segVarMode button").forEach((b) => {
      b.classList.toggle("active", b.getAttribute("data-vmode") === mode);
    });
    $("varPaneConst").classList.toggle("hidden", mode !== "const");
    $("varPanePreset").classList.toggle("hidden", mode !== "preset");
    $("varPaneExpr").classList.toggle("hidden", mode !== "expr");
    refreshNewVarPreview();
  }

  function openNewVarModal(prefillName = "") {
    if (!can("model.save_own")) {
      toast("Vai trò của bạn chỉ được xem, không được tạo biến mới.", "warn");
      return;
    }
    const clean = String(prefillName || "").trim().toUpperCase().replace(/^@@|@@$/g, "").replace(/\s+/g, "_");
    $("inpNewVarName").value = clean;
    $("inpNewVarConst").value = "";
    $("selNewVarType").value = "";
    $("inpNewVarExpr").value = "";
    $("inpNewVarDesc").value = "";
    $("varPreviewBox").classList.add("hidden");
    STATE.newVarPreset = "today_yyyymmdd";
    document.querySelectorAll("#varDatePresets .preset").forEach((b) => {
      b.classList.toggle("active", b.getAttribute("data-preset") === STATE.newVarPreset);
    });
    setNewVarMode("const");
    openModal("mdlNewVar");
    setTimeout(() => {
      const target = clean ? $("inpNewVarConst") : $("inpNewVarName");
      if (target) target.focus();
    }, 50);
  }

  async function submitNewVariable(insertIntoSql) {
    const p = getNewVarPayload();
    if (!/^[A-Z0-9_]{2,46}$/.test(p.name)) {
      toast("Tên biến chỉ gồm chữ IN HOA, số, dấu '_' (từ 2–46 ký tự).", "warn");
      $("inpNewVarName").focus();
      return;
    }
    const btn1 = $("btnCreateVarOnly"), btn2 = $("btnCreateVarInsert");
    btn1.disabled = btn2.disabled = true;
    try {
      const res = await apiPost("/variables", p);
      if (!res.ok) {
        const box = $("varPreviewBox");
        box.className = "var-preview err";
        box.textContent = res.error || "Không tạo được biến";
        box.classList.remove("hidden");
        toast(res.error || "Không tạo được biến", "err");
        return;
      }
      const v = res.variable;
      STATE.allVars = [v, ...STATE.allVars.filter((x) => x.token !== v.token)]
        .sort((a, b) => a.token.localeCompare(b.token));
      await loadVariables($("inpSearchVar").value);
      closeModal("mdlNewVar");
      if (insertIntoSql) insertAtCursor(v.token);
      toast(`Đã tạo biến ${v.token} (= ${v.preview})`, "ok");
      if (window.self !== window.top) {
        try { window.parent.postMessage({ type: "dg-studio-vars-changed" }, window.location.origin); } catch { /* ignore */ }
      }
      doAnalyze();
    } catch (e) {
      toast("Lỗi tạo biến: " + e.message, "err");
    } finally {
      btn1.disabled = btn2.disabled = false;
    }
  }

  async function loadPickerModels() {
    const q = $("inpPickerSearch").value.trim();
    const kindFilter = $("selPickerType") ? $("selPickerType").value : "";
    const st = $("selPickerStatus").value;
    $("pickerBody").innerHTML = `<tr><td colspan="4" class="muted" style="text-align:center;padding:20px"><span class="spin" style="vertical-align:middle;margin-right:8px"></span>Đang tải danh sách model…</td></tr>`;
    let res;
    try {
      res = await apiGet(`/models?q=${encodeURIComponent(q)}&status=${encodeURIComponent(st)}&limit=200`);
    } catch (e) {
      $("pickerBody").innerHTML = `<tr><td colspan="4" style="text-align:center;padding:20px;color:var(--err)">Không tải được danh sách model: ${esc(e.message)}</td></tr>`;
      return;
    }
    const myUser = ((STATE.me && STATE.me.user) || "").toUpperCase();
    let items = res.items || [];
    if (kindFilter === "DM") items = items.filter((m) => /^DM_/i.test(m.view_code || ""));
    else if (kindFilter === "RPT") items = items.filter((m) => /^RPT_/i.test(m.view_code || ""));
    else if (kindFilter === "MINE") items = items.filter((m) => String(m.updated_user || m.created_user || "").toUpperCase() === myUser);

    $("pickerBody").innerHTML = items.slice(0, 120).map((m) => {
      const vc = m.view_code || "";
      const isRpt = /^RPT_/i.test(vc);
      const isDm = /^DM_/i.test(vc);
      const kindBadge = isRpt
        ? `<span class="tree-badge badge-rpt">Kết quả (RPT_)</span>`
        : isDm
          ? `<span class="tree-badge badge-dm">Xử lý (DM_)</span>`
          : `<span class="tree-badge badge-raw">Model</span>`;
      const statusLabel = m.status === "VERIFIED" ? "Sẵn sàng" : (m.status === "FAILED" ? "Có lỗi" : "Chưa kiểm tra");
      const statusCls = m.status === "VERIFIED" ? "badge-ok" : (m.status === "FAILED" ? "badge-err" : "badge-raw");
      return `
      <tr class="picker-row" data-pick-vc="${esc(vc)}" title="Bấm để mở ${esc(vc)}">
        <td>
          <div class="picker-name">${esc(vc)}</div>
          ${m.description ? `<div class="picker-sub">${esc(m.description)}</div>` : ""}
        </td>
        <td>
          <div class="picker-badges">
            ${kindBadge}
            <span class="tree-badge ${statusCls}">${esc(statusLabel)}</span>
          </div>
        </td>
        <td><div class="picker-user" title="${esc(m.updated_user || "")}">${esc(m.updated_user || "—")}</div></td>
        <td><div class="picker-time">${esc(fmtDateTime(m.updated_at))}</div></td>
      </tr>`;
    }).join("") || `<tr><td colspan="4" class="muted" style="text-align:center;padding:24px">Không tìm thấy model phù hợp.</td></tr>`;
    $("pickerBody").querySelectorAll("tr[data-pick-vc]").forEach((row) => {
      row.addEventListener("click", () => loadModelByViewCode(row.getAttribute("data-pick-vc"), true));
    });
  }

  // =========================================================================
  // Tab Switching & UI Event Wiring
  // =========================================================================
  function switchWorkspace(tab) {
    const mode = tab === "compiled" ? "compiled" : tab === "split" ? "split" : "source";
    STATE.wsMode = mode;
    document.querySelectorAll(".ws-tab").forEach((el) => {
      const k = el.getAttribute("data-ws");
      el.classList.toggle("active", mode === k);
    });
    const splitBtn = $("btnSplitView");
    if (splitBtn) splitBtn.classList.toggle("active", mode === "split");
    const stage = $("editorStage");
    if (stage) stage.classList.toggle("split-mode", mode === "split");
    const srcWrap = $("wsSourceWrap");
    if (srcWrap) srcWrap.classList.toggle("hidden", mode === "compiled");
    const srcBar = $("sourcePaneBar");
    if (srcBar) srcBar.classList.toggle("hidden", mode !== "split");
    $("wsCompiled").classList.toggle("hidden", mode === "source");
    const fmtBtn = $("btnFormat");
    if (fmtBtn) fmtBtn.disabled = mode === "compiled";
    const sbDial = $("sbDialect");
    if (sbDial) {
      sbDial.textContent = mode === "compiled"
        ? "StarRocks SQL (Chỉ đọc)"
        : mode === "split"
          ? "Oracle → StarRocks (Song song)"
          : "Oracle SQL (Soạn thảo)";
      sbDial.classList.toggle("is-cmp", mode === "compiled");
    }
    requestAnimationFrame(() => {
      if (STATE.sourceEditor && mode !== "compiled") STATE.sourceEditor.layout();
      if (STATE.compiledEditor && mode !== "source") STATE.compiledEditor.layout();
    });
    if (mode === "compiled" || mode === "split") doCompileValidate();
  }

  function switchDock(tab) {
    document.querySelectorAll(".dock-tab").forEach((el) => el.classList.toggle("active", el.getAttribute("data-dock") === tab));
    $("dockPreview").classList.toggle("hidden", tab !== "preview");
    $("dockSchema").classList.toggle("hidden", tab !== "schema");
    $("dockJobs").classList.toggle("hidden", tab !== "jobs");
    if (tab === "jobs") loadJobsHistory();
  }

  function wireEvents() {
    // Sidebar tabs
    document.querySelectorAll(".side-tab").forEach((el) => {
      el.addEventListener("click", () => {
        const s = el.getAttribute("data-side");
        document.querySelectorAll(".side-tab").forEach((x) => x.classList.toggle("active", x === el));
        $("sideOutline").classList.toggle("hidden", s !== "outline");
        $("sideExplorer").classList.toggle("hidden", s !== "explorer");
        $("sideVars").classList.toggle("hidden", s !== "vars");
        if (s === "explorer" && !$("explorerList").children.length) loadExplorer("");
        if (s === "vars") loadVariables($("inpSearchVar").value);
      });
    });

    // Workspace tabs, Split comparison toggle & Dock tabs
    document.querySelectorAll(".ws-tab").forEach((el) => el.addEventListener("click", () => switchWorkspace(el.getAttribute("data-ws"))));
    if ($("btnSplitView")) {
      $("btnSplitView").addEventListener("click", () => switchWorkspace(STATE.wsMode === "split" ? "source" : "split"));
    }
    if ($("btnRecompile")) $("btnRecompile").addEventListener("click", () => doCompileValidate());
    if ($("btnBackToSource")) {
      $("btnBackToSource").addEventListener("click", () => {
        switchWorkspace("source");
        if (STATE.sourceEditor) STATE.sourceEditor.focus();
      });
    }
    document.querySelectorAll(".dock-tab").forEach((el) => el.addEventListener("click", () => switchDock(el.getAttribute("data-dock"))));

    // Header actions
    $("btnToggleSidebar").addEventListener("click", () => {
      const sb = $("studioSidebar");
      const rs = $("sidebarResizer");
      const hidden = sb.classList.toggle("hidden");
      rs.classList.toggle("hidden", hidden);
    });
    // Right inspector (closable via toggle, X button, backdrop click, or Esc; docks cleanly on >1240px, defaults closed on <=1480px)
    function setInspectorOpen(open, persist) {
      const insp = $("inspector");
      const bd = $("inspectorBackdrop");
      const btn = $("btnToggleInspector");
      const isOverlay = window.innerWidth <= 1240;
      if (insp) insp.classList.toggle("hidden", !open);
      if (btn) btn.classList.toggle("active", Boolean(open));
      if (bd) bd.classList.toggle("hidden", !(open && isOverlay));
      if (persist && !isOverlay) {
        try { localStorage.setItem("dg_studio_inspector", open ? "1" : "0"); } catch { /* ignore */ }
      }
    }
    $("btnToggleInspector").addEventListener("click", () => {
      const isOpen = !$("inspector").classList.contains("hidden");
      setInspectorOpen(!isOpen, true);
    });
    if ($("btnCloseInspector")) $("btnCloseInspector").addEventListener("click", () => setInspectorOpen(false, true));
    if ($("inspectorBackdrop")) $("inspectorBackdrop").addEventListener("click", () => setInspectorOpen(false, true));
    window.addEventListener("resize", () => {
      const isOpen = !$("inspector").classList.contains("hidden");
      if ($("inspectorBackdrop")) $("inspectorBackdrop").classList.toggle("hidden", !(isOpen && window.innerWidth <= 1240));
    });
    try {
      const savedPref = localStorage.getItem("dg_studio_inspector");
      const startOpen = savedPref === "1" ? window.innerWidth > 1240 : (savedPref === "0" ? false : window.innerWidth > 1520);
      setInspectorOpen(startOpen, false);
    } catch {
      setInspectorOpen(window.innerWidth > 1520, false);
    }

    // Unified split model name input (DM_ default + clear RPT_ popover + smart paste)
    const sufInp = $("inpModelSuffix");
    if (sufInp) {
      sufInp.addEventListener("input", () => {
        const raw = sufInp.value.toUpperCase().replace(/\s+/g, "_");
        if (!STATE.isCustomLegacyName) {
          if (/^RPT_/.test(raw)) {
            STATE.modelPrefix = "RPT_";
            sufInp.value = raw.slice(4);
          } else if (/^DM_/.test(raw)) {
            STATE.modelPrefix = "DM_";
            sufInp.value = raw.slice(3);
          } else {
            sufInp.value = raw;
          }
          $("inpViewCode").value = STATE.modelPrefix + sufInp.value;
        } else {
          sufInp.value = raw;
          $("inpViewCode").value = raw;
        }
        updateModelStatus();
      });
    }
    const pfxBtn = $("btnPrefixPick");
    const pfxPop = $("prefixPopover");
    if (pfxBtn && pfxPop) {
      pfxBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        const open = pfxPop.classList.toggle("hidden") === false;
        pfxBtn.setAttribute("aria-expanded", open ? "true" : "false");
      });
      pfxPop.querySelectorAll(".pfx-opt").forEach((opt) => {
        opt.addEventListener("click", () => {
          pfxPop.classList.add("hidden");
          pfxBtn.setAttribute("aria-expanded", "false");
          setModelPrefix(opt.getAttribute("data-pfx"), true);
        });
      });
      document.addEventListener("click", (e) => {
        if (!e.target.closest("#prefixWrap")) {
          pfxPop.classList.add("hidden");
          pfxBtn.setAttribute("aria-expanded", "false");
        }
      });
    }
    document.querySelectorAll("#inspRoleCards .role-card").forEach((card) => {
      card.addEventListener("click", () => setModelPrefix(card.getAttribute("data-pfx"), false));
    });

    // Inline @@ Variable Creator modal wiring
    if ($("btnNewVar")) $("btnNewVar").addEventListener("click", () => openNewVarModal(""));
    document.querySelectorAll("#segVarMode button").forEach((b) => {
      b.addEventListener("click", () => setNewVarMode(b.getAttribute("data-vmode")));
    });
    document.querySelectorAll("#varDatePresets .preset").forEach((b) => {
      b.addEventListener("click", () => {
        STATE.newVarPreset = b.getAttribute("data-preset");
        document.querySelectorAll("#varDatePresets .preset").forEach((x) => x.classList.toggle("active", x === b));
        refreshNewVarPreview();
      });
    });
    if ($("inpNewVarName")) {
      $("inpNewVarName").addEventListener("input", () => {
        const el = $("inpNewVarName");
        el.value = el.value.toUpperCase().replace(/\s+/g, "_").replace(/[^A-Z0-9_]/g, "");
      });
    }
    if ($("inpNewVarConst")) $("inpNewVarConst").addEventListener("input", scheduleNewVarPreview);
    if ($("selNewVarType")) $("selNewVarType").addEventListener("change", refreshNewVarPreview);
    if ($("inpNewVarExpr")) $("inpNewVarExpr").addEventListener("input", scheduleNewVarPreview);
    if ($("btnCreateVarOnly")) $("btnCreateVarOnly").addEventListener("click", () => submitNewVariable(false));
    if ($("btnCreateVarInsert")) $("btnCreateVarInsert").addEventListener("click", () => submitNewVariable(true));
    const copyTblBtn = $("btnCopyTargetTable");
    if (copyTblBtn) {
      copyTblBtn.addEventListener("click", () => {
        const v = copyTblBtn.getAttribute("data-copy");
        if (v) {
          navigator.clipboard.writeText(v).catch(() => { });
          toast(`Đã sao chép ${v}`, "ok");
        }
      });
    }
    // Overflow menu
    $("btnMore").addEventListener("click", (e) => {
      e.stopPropagation();
      $("menuMore").classList.toggle("hidden");
    });
    document.addEventListener("click", (e) => {
      if (!e.target.closest(".menu-wrap")) $("menuMore").classList.add("hidden");
    });
    $("menuMore").addEventListener("click", () => $("menuMore").classList.add("hidden"));
    // Monitor
    const curVc = () => ($("inpViewCode").value || "").trim().toUpperCase();
    $("btnMonitor").addEventListener("click", () => openMonitor(""));
    $("btnOpenMonitor2").addEventListener("click", () => openMonitor(curVc()));
    $("btnOpenMonitor3").addEventListener("click", () => openMonitor(curVc()));
    $("chkShowOverrides").addEventListener("change", () => {
      $("runtimeBar").classList.toggle("hidden", !$("chkShowOverrides").checked);
    });
    $("btnResetOverrides").addEventListener("click", () => {
      $("inpOverridesJson").value = "{}";
      document.querySelectorAll("#runtimeVarInputs input[data-var]").forEach((i) => { i.value = ""; });
      doCompileValidate();
      toast("Đã khôi phục giá trị mặc định cho biến động!", "info");
    });
    $("btnApplyOverrides").addEventListener("click", () => { syncOverridesFromInputs(); doCompileValidate(); });
    $("validateChip").addEventListener("click", () => doCompileValidate());
    $("btnPreviewTop").addEventListener("click", () => doPreview());
    $("btnSave").addEventListener("click", () => doSaveModel());
    $("btnRunNow").addEventListener("click", () => doRunNow());
    $("btnRunPreview").addEventListener("click", () => doPreview());
    $("inpPreviewFilter").addEventListener("input", () => renderPreviewTable($("inpPreviewFilter").value));
    $("btnLineage").addEventListener("click", () => (STATE.phLast === "cols" ? openLineageModal() : openDagModal()));
    if ($("selSubject")) $("selSubject").addEventListener("change", async () => {
      const r = await apiPost("/dg/transform/subject", { view_code: STATE.currentViewCode, subject_code: $("selSubject").value });
      toast(r.ok ? "Đã gán chuyên đề." : (r.error || "Không gán được chuyên đề."), r.ok ? "ok" : "err");
    });
    if ($("selMaterialization")) $("selMaterialization").addEventListener("change", () => {
      if ($("fldIncKeys")) $("fldIncKeys").classList.toggle("hidden", $("selMaterialization").value !== "INCREMENTAL");
    });
    if (window.self !== window.top && $("btnBackList")) {
      $("btnBackList").classList.remove("hidden");
      $("btnBackList").addEventListener("click", () => window.parent.postMessage({ type: "dg-studio-list" }, window.location.origin));
    }
    $("btnDag").addEventListener("click", () => openDagModal());
    $("btnPhDag").addEventListener("click", () => openDagModal());
    $("btnPhCols").addEventListener("click", () => openLineageModal());
    $("selDagDepth").addEventListener("change", () => openDagModal());
    const openSchedule = () => {
      const vc = curVc();
      if (!vc || vc !== STATE.savedViewCode) {
        toast("Hãy lưu model trước khi lập lịch.", "warn");
        return;
      }
      syncCronPresets();
      openModal("mdlSchedule");
    };
    $("btnSchedule").addEventListener("click", openSchedule);
    $("btnSchedule2").addEventListener("click", openSchedule);
    $("btnHelp").addEventListener("click", () => openModal("mdlHelp"));
    $("btnOpenModelPicker").addEventListener("click", () => { openModal("mdlPicker"); loadPickerModels(); setTimeout(() => $("inpPickerSearch").focus(), 60); });

    // Global Ctrl+K quick open model picker + Esc close modal / popover / overlay inspector
    window.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        openModal("mdlPicker");
        loadPickerModels();
        setTimeout(() => $("inpPickerSearch").focus(), 60);
      } else if (e.key === "Escape") {
        const openModals = document.querySelectorAll(".modal-backdrop.open");
        if (openModals.length) {
          openModals.forEach((m) => m.classList.remove("open"));
        } else if ($("prefixPopover") && !$("prefixPopover").classList.contains("hidden")) {
          $("prefixPopover").classList.add("hidden");
        } else if (window.innerWidth <= 1380 && !$("inspector").classList.contains("hidden")) {
          setInspectorOpen(false, false);
        }
      }
    });

    // Vertical Sidebar Resizer
    const vRes = $("sidebarResizer");
    const sbEl = $("studioSidebar");
    let vResizing = false;
    vRes.addEventListener("mousedown", () => { vResizing = true; document.body.style.cursor = "col-resize"; });
    window.addEventListener("mousemove", (e) => {
      if (!vResizing) return;
      const w = Math.max(210, Math.min(480, e.clientX));
      sbEl.style.width = w + "px";
    });
    window.addEventListener("mouseup", () => { if (vResizing) { vResizing = false; document.body.style.cursor = ""; } });
    $("btnNewModel").addEventListener("click", async () => {
      if (STATE.savedViewCode && isDirty()) {
        const go = await uiDialog({
          title: "Bỏ thay đổi chưa lưu?", icon: "warn",
          html: `<p>Model <span class="mono">${esc(STATE.savedViewCode)}</span> có thay đổi chưa lưu. Tạo model mới sẽ bỏ các thay đổi này.</p>`,
          buttons: [{ label: "Ở lại", value: null }, { label: "Tạo model mới", kind: "primary", value: "go" }],
        });
        if (!go) return;
      }
      STATE.currentViewCode = "";
      STATE.savedViewCode = "";
      STATE.savedSql = "";
      STATE.savedStatus = null;
      STATE.savedVer = null;
      STATE.currentTbengen = "";
      STATE.isLegacyTbengen = false;
      STATE.isCustomLegacyName = false;
      STATE.currentSourceMode = "SQL_EDITOR";
      STATE.modelCanSave = true;
      STATE.modelSaveBlock = null;
      setModelCodeInputs("DM_", false);
      $("inpPurposeCode").value = "";
      $("inpDescription").value = "";
      if ($("selPipelineGroup")) $("selPipelineGroup").value = "CUSTOM";
      if ($("selPublishTarget")) $("selPublishTarget").value = "";
      if ($("selHistTarget")) $("selHistTarget").value = "";
      if ($("selMaterialization")) $("selMaterialization").value = "TABLE";
      if ($("inpIncKeys")) $("inpIncKeys").value = "";
      if ($("fldIncKeys")) $("fldIncKeys").classList.add("hidden");
      $("inpCronExpr").value = "";
      $("chkSchedEnabled").checked = false;
      if (STATE.sourceEditor) {
        STATE.sourceEditor.setValue(STARTER_SQL);
        STATE.sourceEditor.setPosition({ lineNumber: 3, column: 8 });
      }
      renderCompiledPane({ kind: "empty" });
      setChip("idle", "● Sẵn sàng");
      setBanner(null, "");
      setInspector({ table: "", artifact: "Chưa lưu", lastRun: "—", schedule: scheduleHtml(false, ""), pvLoop: false });
      updateModelStatus();
      notifyParentView("");
      switchWorkspace("source");
      if ($("inpModelSuffix")) $("inpModelSuffix").focus();
    });
    $("btnBackHistory").addEventListener("click", () => {
      const prev = STATE.navStack.pop();
      if (!STATE.navStack.length) $("btnBackHistory").classList.add("hidden");
      if (prev) loadModelByViewCode(prev, false);
    });

    // Format SQL
    $("btnFormat").addEventListener("click", async () => {
      const res = await apiPost("/format", { sql: STATE.sourceEditor.getValue() });
      if (res.ok && res.sql) {
        STATE.sourceEditor.setValue(res.sql);
        toast("Đã căn lề câu SQL!", "ok");
      } else {
        toast("Không định dạng được: " + (res.error || ""), "err");
      }
    });

    // Copy Compiled SQL (copies pure executable StarRocks SQL without preview comment header)
    $("btnCopyCompiled").addEventListener("click", () => {
      const raw = STATE.lastCompiledRawSql || "";
      if (!raw) {
        toast("Chưa có câu lệnh StarRocks SQL để sao chép.", "warn");
        return;
      }
      copyText(raw);
      toast("Đã sao chép câu lệnh StarRocks SQL thuần!", "ok");
    });

    // Lineage modal tab toggle
    $("btnLinTabGraph").addEventListener("click", () => {
      $("btnLinTabGraph").classList.add("active");
      $("btnLinTabTable").classList.remove("active");
      $("linGraphWrap").classList.remove("hidden");
      $("linTableWrap").classList.add("hidden");
    });
    $("btnLinTabTable").addEventListener("click", () => {
      $("btnLinTabTable").classList.add("active");
      $("btnLinTabGraph").classList.remove("active");
      $("linGraphWrap").classList.add("hidden");
      $("linTableWrap").classList.remove("hidden");
    });

    // Click backdrop to close SQL Studio modals (excluding auth/confirm dialogs)
    document.querySelectorAll(".modal-backdrop").forEach((bd) => {
      if (bd.id === "mdlDialog") return;
      bd.addEventListener("mousedown", (e) => {
        if (e.target === bd) closeModal(bd.id);
      });
    });

    // Schedule modal: presets + human-readable preview
    function syncCronPresets() {
      const v = ($("inpCronExpr").value || "").trim();
      document.querySelectorAll("#cronPresets .preset").forEach((b) => b.classList.toggle("active", b.getAttribute("data-cron") === v));
      $("cronHuman").textContent = v ? `Sẽ chạy: ${cronText(v)}` : "Chọn một mốc ở trên hoặc nhập biểu thức cron.";
    }
    document.querySelectorAll("#cronPresets .preset").forEach((b) => b.addEventListener("click", () => {
      $("inpCronExpr").value = b.getAttribute("data-cron");
      $("chkSchedEnabled").checked = true;
      syncCronPresets();
    }));
    $("inpCronExpr").addEventListener("input", syncCronPresets);
    $("btnSaveSchedule").addEventListener("click", async () => {
      const vc = curVc();
      if (!vc || vc === "DM_" || vc === "RPT_") { toast("Chưa có tên model để lập lịch.", "warn"); return; }
      const res = await apiPost("/jobs/schedule", {
        view_code: vc,
        cron_expr: $("inpCronExpr").value,
        schedule_enabled: $("chkSchedEnabled").checked,
        exec_mode: LOAD_EXEC_MODE,
        incremental_keys: "",
      });
      if (res.ok) {
        toast($("chkSchedEnabled").checked ? `Đã đặt lịch: ${cronText($("inpCronExpr").value)}` : "Đã tắt lịch chạy", "ok");
        setInspector({ schedule: scheduleHtml($("chkSchedEnabled").checked, $("inpCronExpr").value) });
        closeModal("mdlSchedule");
      } else {
        toast("Chưa lưu được lịch: " + (res.error || ""), "err");
      }
    });

    // Jobs dock buttons
    $("btnRefreshJobs").addEventListener("click", () => loadJobsHistory());
    $("btnTriggerDag").addEventListener("click", () => doTriggerDag());
    $("btnFreezeVars").addEventListener("click", async () => {
      const go = await uiDialog({
        title: "Chốt giá trị biến động", icon: "info",
        html: `<p>Tính giá trị hiện tại của mọi biến <code>@@…@@</code> trên StarRocks và lưu thành một bản chụp (snapshot). Các lần chạy dùng cùng mã snapshot sẽ dùng cùng giá trị, kể cả khi chạy qua nửa đêm.</p><p class="muted">Lượt chạy theo lịch và "Chạy theo cây phụ thuộc" tự chốt trước khi chạy; nút này dùng khi cần chốt thủ công.</p>`,
        buttons: [{ label: "Hủy", value: null }, { label: "Chốt ngay", kind: "primary", value: "go" }],
      });
      if (!go) return;
      const res = await apiPost("/jobs/freeze-vars", {});
      if (res.ok) toast(`Đã chốt ${res.count} biến (mã ${res.running_id})`, "ok");
      else toast("Chưa chốt được: " + res.error, "err");
    });

    // Export Preview CSV (UTF-8 BOM + CRLF + formula-injection safe)
    $("btnExportPreview").addEventListener("click", () => {
      if (!STATE.previewCols.length) return;
      const safe = (v) => {
        let s = String(v ?? "");
        if (s && /^[=+\-@\t\r]/.test(s) && !/^[+-]\d+(\.\d+)?$/.test(s)) s = "'" + s;
        return `"${s.replace(/"/g, '""')}"`;
      };
      const csv = [STATE.previewCols.map(safe).join(","), ...STATE.previewRows.map((r) => r.map(safe).join(","))].join("\r\n");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }));
      a.download = `${$("inpViewCode").value || "preview"}_starrocks.csv`;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    });

    // Search inputs
    let tExp;
    $("inpSearchTable").addEventListener("input", () => { clearTimeout(tExp); tExp = setTimeout(() => loadExplorer($("inpSearchTable").value), 250); });
    $("inpSearchVar").addEventListener("input", () => loadVariables($("inpSearchVar").value));
    let tPick;
    const pInp = $("inpPickerSearch");
    if (pInp) pInp.addEventListener("input", () => { clearTimeout(tPick); tPick = setTimeout(() => loadPickerModels(), 180); });
    ["selPickerType", "selPickerStatus"].forEach((id) => {
      const el = $(id);
      if (el) el.addEventListener("change", () => loadPickerModels());
    });

    // Horizontal Dock Resizer
    const resizer = $("dockResizer");
    const dock = $("studioDock");
    let resizing = false;
    resizer.addEventListener("mousedown", (e) => { e.preventDefault(); resizing = true; document.body.style.cursor = "row-resize"; });
    window.addEventListener("mousemove", (e) => {
      if (!resizing) return;
      const h = Math.max(110, Math.min(window.innerHeight * 0.65, window.innerHeight - e.clientY));
      dock.style.height = h + "px";
    });
    window.addEventListener("mouseup", () => { if (!resizing) return; resizing = false; document.body.style.cursor = ""; });

    // Listen to parent workspace commands (open model & live Dark/Light theme sync)
    window.addEventListener("message", (ev) => {
      if (ev.origin !== window.location.origin) return;
      const d = ev.data;
      if (!d || typeof d !== "object") return;
      if (d.type === "dg-studio-open" && d.view === "__new__") {
        $("btnNewModel").click();
      } else if (d.type === "dg-studio-open" && d.view === "__seed__") {
        let seed = "";
        try { seed = sessionStorage.getItem("dg_studio_seed_sql") || ""; sessionStorage.removeItem("dg_studio_seed_sql"); } catch { seed = ""; }
        if (seed && STATE.sourceEditor) {
          $("btnNewModel").click();
          setTimeout(() => { STATE.sourceEditor.setValue(seed); toast("Đã nạp câu SQL từ SQL Workspace. Đặt tên model rồi Lưu.", "info"); doAnalyze(); doCompileValidate(); }, 300);
        }
      } else if (d.type === "dg-studio-open" && d.view) {
        loadModelByViewCode(String(d.view), true);
      } else if (d.type === "dg-theme") {
        const isDark = d.theme === "dark";
        document.documentElement.classList.toggle("dark", isDark);
        if (STATE.monaco && STATE.monaco.editor) {
          STATE.monaco.editor.setTheme(isDark ? "datagov-dark" : "datagov");
        }
      }
    });
  }

  async function bootStudio() {
    const qs = new URLSearchParams(window.location.search);
    if (qs.get("embed") === "1" || window.self !== window.top) {
      document.body.classList.add("studio-embedded");
    }
    wireEvents();
    if (!STATE.token) {
      showAuthOverlay("Chưa có phiên làm việc.");
      return;
    }
    const me = await apiGet("/me");
    if (!me.ok) {
      if (me._status !== 401) showAuthOverlay(me.error || "Không xác định được quyền của bạn.");
      return;
    }
    STATE.me = me;
    applyCapabilities();
    setModelCodeInputs("DM_", false);
    updateModelStatus();
    setInspector({ schedule: scheduleHtml(false, "") });
    await loadVariables("");
    // 20261125: a model opens only when asked (?view= / message from the list page). Reopening the last model by itself
    // after a logout or a menu switch confused users; the list page offers "Tiếp tục soạn" instead.
    let viewParam = qs.get("view") || "";
    if (viewParam === "__new__") viewParam = "";
    let seedSql = "";
    try {
      seedSql = sessionStorage.getItem("dg_studio_seed_sql") || "";
      sessionStorage.removeItem("dg_studio_seed_sql");
    } catch { seedSql = ""; }
    if (viewParam && viewParam !== "__seed__") {
      await loadModelByViewCode(viewParam, false);
    } else if (seedSql.trim() && STATE.sourceEditor) {
      STATE.sourceEditor.setValue(seedSql);
      toast("Đã nạp câu SQL vào màn hình soạn thảo.", "info");
      await doAnalyze();
      await doCompileValidate();
    } else {
      if (STATE.sourceEditor) STATE.sourceEditor.setPosition({ lineNumber: 3, column: 8 });
      setChip("idle", "● Sẵn sàng");
    }
  }

  document.addEventListener("DOMContentLoaded", initMonaco);
})();

// ---------------------------------------------------------------- 2026-12-09 roomier Studio (parity with DataGov v2)
(function () {
  "use strict";
  function ready(fn) { if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", fn); else fn(); }
  ready(function () {
    var dock = document.getElementById("studioDock");
    var bar = document.querySelector(".dock-bar");
    var acts = document.getElementById("btnMore") ? document.getElementById("btnMore").parentNode : null;
    // dock presets: Gọn / Vừa / Lớn (collapse results to write SQL near full-screen, or enlarge them)
    if (dock && bar && !document.getElementById("dockPresets")) {
      var wrap = document.createElement("div");
      wrap.id = "dockPresets"; wrap.className = "dock-presets";
      [["Gọn", 0.06, "Thu gọn khung kết quả để soạn SQL gần toàn màn hình"], ["Vừa", 0.26, "Chia vừa SQL và kết quả"], ["Lớn", 0.56, "Mở rộng khung kết quả"]].forEach(function (p) {
        var b = document.createElement("button");
        b.type = "button"; b.textContent = p[0]; b.title = p[2];
        b.onclick = function () { dock.style.height = Math.max(40, Math.round(window.innerHeight * p[1])) + "px"; };
        wrap.appendChild(b);
      });
      var meta = bar.querySelector(".dock-meta");
      if (meta) bar.insertBefore(wrap, meta); else bar.appendChild(wrap);
    }
    // Zen: hide left tree + right inspector, collapse the main app sidebar (parent frame)
    var tgl = document.getElementById("btnToggleSidebar");
    if (tgl && !document.getElementById("btnZen")) {
      var z = document.createElement("button");
      z.type = "button"; z.id = "btnZen"; z.className = "btn btn-ghost"; z.textContent = "⤢ Mở rộng";
      z.title = "Mở rộng tối đa không gian soạn thảo Transform";
      var on = false;
      z.onclick = function () {
        on = !on;
        var sb = document.getElementById("studioSidebar"), rs = document.getElementById("sidebarResizer"), insp = document.getElementById("inspector");
        if (sb) sb.classList.toggle("hidden", on);
        if (rs) rs.classList.toggle("hidden", on);
        if (on && insp) insp.classList.add("hidden");
        z.textContent = on ? "⤡ Thu gọn" : "⤢ Mở rộng";
        try { window.parent.postMessage({ type: "dg-set-sidebar", open: !on }, window.location.origin); } catch (e) { /* ignore */ }
      };
      tgl.parentNode.insertBefore(z, tgl.nextSibling);
    }
  });
})();
var dockPresets = true;
