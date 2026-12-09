/* DataGov SQL Workspace (2026-11-25): read-only ad-hoc queries on the lake, personal data masked by policy.
 * API: /api/studio/dg/sqlws/* (token from the DataGov main screen, like the transform screen). Tabs are kept per user
 * in localStorage; saved queries / history are on the server (DG_SQLWS_QUERY / DG_SQLWS_HISTORY). */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const API = "/api/studio";
  const S = { token: "", me: null, monaco: null, editor: null, tabs: [], cur: null, tables: [], cols: {}, vars: [], last: null,
    sort: null, running: false, saved: [], resPage: 1, resSize: 50 };

  // ---------------------------------------------------------------- session + api
  (function initToken() {
    try {
      const m = /(?:^#|&)t=([a-f0-9]{64})(?:&|$)/.exec(window.location.hash || "");
      if (m) { sessionStorage.setItem("dg_studio_token", m[1]); history.replaceState(null, "", location.pathname + location.search); }
      S.token = sessionStorage.getItem("dg_studio_token") || "";
    } catch (e) { S.token = ""; }
  })();
  async function api(path, body, raw) {
    const init = { method: body ? "POST" : "GET", headers: { "X-Studio-Token": S.token } };
    if (body) { init.headers["Content-Type"] = "application/json"; init.body = JSON.stringify(body); }
    const r = await fetch(API + path, init);
    if (r.status === 401) { auth("Phiên làm việc đã hết hạn."); throw new Error("Phiên làm việc đã hết hạn."); }
    if (raw && r.ok) return r;
    let d;
    try { d = await r.json(); } catch (e) { d = { ok: false, error: "Máy chủ trả lời không hợp lệ (" + r.status + ")." }; }
    if (!r.ok || d.ok === false) throw new Error(d.error || ("Lỗi " + r.status));
    return d;
  }
  function auth(msg) { $("authMsg").textContent = msg; $("authOverlay").classList.remove("hidden"); }

  // ---------------------------------------------------------------- small UI helpers
  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined && text !== null) e.textContent = text; return e; }
  function toast(msg, kind) {
    const t = el("div", "toast " + (kind || ""), msg);
    $("toasts").appendChild(t);
    setTimeout(() => t.classList.add("out"), 3600);
    setTimeout(() => t.remove(), 4200);
  }
  const nf = new Intl.NumberFormat("vi-VN");
  function fmtMs(ms) { return ms < 1000 ? ms + " ms" : (ms / 1000).toFixed(ms < 10000 ? 2 : 1).replace(".", ",") + " s"; }
  function ago(s) {
    if (!s) return "";
    const d = new Date(String(s).replace(" ", "T"));
    const m = Math.round((Date.now() - d.getTime()) / 60000);
    if (m < 1) return "vừa xong";
    if (m < 60) return m + " phút trước";
    if (m < 1440) return Math.round(m / 60) + " giờ trước";
    return d.toLocaleDateString("vi-VN");
  }
  function openModal(id) { $(id).classList.remove("hidden"); const f = $(id).querySelector("input"); if (f) setTimeout(() => f.focus(), 30); }
  document.querySelectorAll(".modal").forEach((m) => {
    m.addEventListener("click", (e) => { if (e.target === m || e.target.hasAttribute("data-close")) m.classList.add("hidden"); });
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") document.querySelectorAll(".modal:not(.hidden)").forEach((m) => m.classList.add("hidden")); });

  // ---------------------------------------------------------------- tabs (kept per user in localStorage)
  const lsKey = () => "dg_sqlws_tabs:" + ((S.me && S.me.user) || "");
  function persist() {
    if (S.cur && S.editor) S.cur.sql = S.editor.getValue();
    try { localStorage.setItem(lsKey(), JSON.stringify({ tabs: S.tabs.map((t) => ({ id: t.id, title: t.title, sql: t.sql, dialect: t.dialect, savedId: t.savedId, dirty: t.dirty })), cur: S.cur && S.cur.id })); } catch (e) { /* quota */ }
  }
  function newTab(opts) {
    opts = opts || {};
    const n = S.tabs.length ? Math.max.apply(null, S.tabs.map((t) => +(String(t.title).match(/^Truy vấn (\d+)$/) || [0, 0])[1])) + 1 : 1;
    const t = { id: "t" + Date.now() + Math.random().toString(36).slice(2, 6), title: opts.title || ("Truy vấn " + n),
      sql: opts.sql !== undefined ? opts.sql : "-- Viết câu SELECT rồi nhấn Ctrl+Enter\nSELECT *\nFROM \nLIMIT 100;", dialect: opts.dialect || "starrocks",
      savedId: opts.savedId || null, dirty: false };
    S.tabs.push(t);
    switchTab(t.id);
    return t;
  }
  function switchTab(id) {
    if (S.cur && S.editor) S.cur.sql = S.editor.getValue();
    S.cur = S.tabs.find((t) => t.id === id) || S.tabs[0];
    if (S.editor && S.cur) {
      S.editor.setValue(S.cur.sql || "");
      S.editor.focus();
    }
    setDialect(S.cur ? S.cur.dialect : "starrocks", true);
    paintTabs();
    persist();
  }
  function closeTab(id) {
    const t = S.tabs.find((x) => x.id === id);
    if (t && t.dirty && !confirm("Tab \"" + t.title + "\" có thay đổi chưa lưu. Vẫn đóng?")) return;
    S.tabs = S.tabs.filter((x) => x.id !== id);
    if (!S.tabs.length) { newTab(); return; }
    if (S.cur && S.cur.id === id) switchTab(S.tabs[S.tabs.length - 1].id); else { paintTabs(); persist(); }
  }
  function paintTabs() {
    const host = $("tabs");
    host.innerHTML = "";
    S.tabs.forEach((t) => {
      const b = el("div", "tab" + (S.cur && S.cur.id === t.id ? " on" : ""));
      b.title = t.title + (t.savedId ? " (đã lưu)" : "");
      const name = el("span", "tn", (t.dirty ? "● " : "") + t.title);
      b.appendChild(name);
      const x = el("button", "tx", "×");
      x.title = "Đóng tab";
      x.onclick = (e) => { e.stopPropagation(); closeTab(t.id); };
      b.appendChild(x);
      b.onclick = () => switchTab(t.id);
      b.ondblclick = () => { const v = prompt("Đổi tên tab", t.title); if (v && v.trim()) { t.title = v.trim().slice(0, 80); paintTabs(); persist(); } };
      host.appendChild(b);
    });
    const add = el("button", "tab-add", "＋");
    add.title = "Tab mới (Alt+N)";
    add.onclick = () => newTab();
    host.appendChild(add);
  }
  function setDialect(d, quiet) {
    d = d === "oracle" ? "oracle" : "starrocks";
    if (S.cur) S.cur.dialect = d;
    document.querySelectorAll("#dialectSeg button").forEach((b) => b.classList.toggle("on", b.dataset.d === d));
    $("btnExport").disabled = false;
    $("btnExport").title = "Xuất toàn bộ kết quả ra CSV (tối đa 50.000 dòng, hỗ trợ StarRocks & Oracle, đã che dữ liệu cá nhân)";
    if (!quiet) persist();
  }

  // ---------------------------------------------------------------- run
  function currentSql() {
    if (!S.editor) return "";
    const sel = S.editor.getSelection();
    const txt = sel && !sel.isEmpty() ? S.editor.getModel().getValueInRange(sel) : S.editor.getValue();
    return txt.trim();
  }
  async function run() {
    if (S.running) return;
    const sql = currentSql();
    if (!sql || /^\s*(--[^\n]*\n?\s*)*$/.test(sql)) { toast("Chưa có câu SQL để chạy.", "warn"); return; }
    S.running = true;
    $("btnRun").disabled = true;
    $("btnRun").innerHTML = '<span class="spin"></span> Đang chạy…';
    showResultTab("result");
    $("resInfo").textContent = "";
    const t0 = Date.now();
    const tick = setInterval(() => { $("resInfo").textContent = "Đang chạy " + fmtMs(Date.now() - t0) + "…"; }, 250);
    try {
      const d = await api("/dg/sqlws/run", { sql, dialect: S.cur.dialect, limit: +$("limitSel").value });
      S.last = d;
      S.sort = null;
      S.resPage = 1;
      paintResult();
    } catch (e) {
      S.last = null;
      paintError(e.message);
    } finally {
      clearInterval(tick);
      S.running = false;
      $("btnRun").disabled = false;
      $("btnRun").innerHTML = '<span class="ic">▶</span> Chạy';
    }
  }
  function paintError(msg) {
    const body = $("resBody");
    body.innerHTML = "";
    const box = el("div", "err");
    box.appendChild(el("b", null, "Không chạy được câu SQL"));
    box.appendChild(el("pre", null, msg));
    const hint = el("p", "muted");
    hint.textContent = /Unknown table|không tồn tại|doesn't exist/i.test(msg) ? "Kiểm tra tên bảng ở cây Kho dữ liệu bên trái (tên bảng trên kho viết HOA)."
      : /SELECT|đọc dữ liệu/i.test(msg) ? "SQL Workspace chỉ chạy câu đọc. Muốn ghi dữ liệu theo lịch, dùng màn Biến đổi dữ liệu."
        : "Bạn có thể đổi cú pháp StarRocks / Oracle ở thanh công cụ nếu câu SQL viết theo kiểu còn lại.";
    box.appendChild(hint);
    body.appendChild(box);
    $("resCount").textContent = "";
    $("resInfo").textContent = "";
  }
  function paintResult() {
    const d = S.last;
    const body = $("resBody");
    body.innerHTML = "";
    if (!d) return;
    const masked = d.columns.filter((c) => c.masked);
    $("resCount").textContent = nf.format(d.row_count);
    $("resInfo").textContent = nf.format(d.row_count) + " dòng" + (d.truncated ? "+" : "") + " · " + fmtMs(d.elapsed_ms)
      + (masked.length ? " · " + masked.length + " cột được che" : "");
    if (masked.length || d.truncated) {
      const note = el("div", "note");
      if (masked.length) {
        note.appendChild(el("span", "lock", "🔒"));
        note.appendChild(document.createTextNode(" Che theo chính sách dữ liệu cá nhân: " + masked.map((c) => c.name + " (" + c.masked.policy_name + ")").join("; ") + ". "));
      }
      if (d.truncated) note.appendChild(document.createTextNode("Kết quả còn nữa: tăng giới hạn dòng hoặc Xuất CSV để lấy đủ."));
      body.appendChild(note);
    }
    if (!d.columns.length) { body.appendChild(el("div", "muted pad", "Câu lệnh không trả về cột nào.")); return; }
    const q = $("resFilter").value.trim().toLowerCase();
    let rows = d.rows.map((r, i) => ({ r, i }));
    if (q) rows = rows.filter((x) => x.r.some((v) => v !== null && String(v).toLowerCase().includes(q)));
    if (S.sort) {
      const k = S.sort.col, dir = S.sort.dir;
      rows.sort((a, b) => {
        const x = a.r[k], y = b.r[k];
        if (x === y) return 0;
        if (x === null) return 1;
        if (y === null) return -1;
        return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "vi", { numeric: true })) * dir;
      });
    }
    const totalRows = rows.length;
    const totalPages = Math.max(1, Math.ceil(totalRows / S.resSize));
    if (S.resPage > totalPages) S.resPage = totalPages;
    if (S.resPage < 1) S.resPage = 1;
    const startIdx = (S.resPage - 1) * S.resSize;
    const pageRows = rows.slice(startIdx, startIdx + S.resSize);

    const wrap = el("div", "grid-wrap");
    const tb = el("table", "grid");
    const thead = el("thead");
    const hr = el("tr");
    hr.appendChild(el("th", "rn", "#"));
    d.columns.forEach((c, i) => {
      const th = el("th", c.masked ? "masked" : "");
      th.appendChild(el("span", null, c.name));
      if (c.masked) { const l = el("span", "lock", " 🔒"); th.title = "Che theo chính sách: " + c.masked.policy_name; th.appendChild(l); }
      if (S.sort && S.sort.col === i) th.appendChild(el("span", "sort", S.sort.dir > 0 ? " ▲" : " ▼"));
      th.onclick = () => { S.sort = S.sort && S.sort.col === i ? (S.sort.dir > 0 ? { col: i, dir: -1 } : null) : { col: i, dir: 1 }; S.resPage = 1; paintResult(); };
      hr.appendChild(th);
    });
    thead.appendChild(hr);
    tb.appendChild(thead);
    const tbody = el("tbody");
    pageRows.forEach((x, n) => {
      const tr = el("tr");
      tr.appendChild(el("td", "rn", String(startIdx + n + 1)));
      x.r.forEach((v) => {
        const td = el("td", v === null ? "null" : typeof v === "number" ? "num" : "");
        td.textContent = v === null ? "NULL" : String(v);
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
    tb.appendChild(tbody);
    wrap.appendChild(tb);
    body.appendChild(wrap);
    if (totalRows > 25) {
      const pg = el("div", "res-pager");
      const from = totalRows ? startIdx + 1 : 0;
      const to = Math.min(startIdx + S.resSize, totalRows);
      pg.appendChild(el("span", "muted", `Hiển thị ${nf.format(from)}–${nf.format(to)} / ${nf.format(totalRows)} dòng`));
      const sz = el("select", "pg-sel");
      [25, 50, 100, 200].forEach((n) => {
        const o = el("option", null, n + " / trang"); o.value = String(n); if (n === S.resSize) o.selected = true; sz.appendChild(o);
      });
      sz.onchange = () => { S.resSize = +sz.value; S.resPage = 1; paintResult(); };
      const nav = el("div", "pg-nav");
      const prev = el("button", "btn sm", "‹ Trước"); prev.disabled = S.resPage <= 1;
      prev.onclick = () => { S.resPage--; paintResult(); };
      const info = el("span", "muted", `Trang ${S.resPage} / ${totalPages}`);
      const next = el("button", "btn sm", "Sau ›"); next.disabled = S.resPage >= totalPages;
      next.onclick = () => { S.resPage++; paintResult(); };
      nav.appendChild(sz); nav.appendChild(prev); nav.appendChild(info); nav.appendChild(next);
      pg.appendChild(nav);
      body.appendChild(pg);
    }
    if (d.sr_sql) {
      const det = el("details", "srsql");
      det.appendChild(el("summary", null, "Câu SQL đã chạy trên StarRocks (sau khi chuyển từ Oracle)"));
      det.appendChild(el("pre", null, d.sr_sql));
      body.appendChild(det);
    }
  }
  function showResultTab(t) {
    document.querySelectorAll(".rt").forEach((b) => b.classList.toggle("on", b.dataset.t === t));
    $("resFilter").style.display = t === "result" ? "" : "none";
    if (t === "history") loadHistory(); else if (S.last) paintResult();
  }
  async function loadHistory() {
    const body = $("resBody");
    body.innerHTML = '<div class="muted pad">Đang tải lịch sử…</div>';
    try {
      const d = await api("/dg/sqlws/history");
      body.innerHTML = "";
      if (!d.items.length) { body.appendChild(el("div", "muted pad", "Chưa có lần chạy nào.")); return; }
      const list = el("div", "hist");
      d.items.forEach((h) => {
        const r = el("div", "hrow " + (h.status === "OK" ? "ok" : "bad"));
        const top = el("div", "htop");
        top.appendChild(el("span", "hst", h.status === "OK" ? "✓" : "✕"));
        top.appendChild(el("span", "hwhen", ago(h.run_at)));
        top.appendChild(el("span", "hmeta", (h.status === "OK" ? nf.format(h.row_count || 0) + " dòng · " : "") + fmtMs(h.duration_ms || 0) + " · " + (h.dialect || "")
          + (h.masked_cols ? " · che: " + h.masked_cols : "")));
        r.appendChild(top);
        r.appendChild(el("code", "hsql", (h.sql_text || "").replace(/\s+/g, " ").slice(0, 260)));
        if (h.error_message) r.appendChild(el("div", "herr", h.error_message));
        r.title = "Bấm để mở trong tab mới";
        r.onclick = () => newTab({ sql: h.sql_text || "", dialect: h.dialect });
        list.appendChild(r);
      });
      body.appendChild(list);
    } catch (e) { body.innerHTML = ""; body.appendChild(el("div", "err pad", e.message)); }
  }

  // ---------------------------------------------------------------- save / saved list / export / to model
  function saveDialog() {
    if (!S.cur) return;
    const t = S.cur;
    $("saveName").value = t.savedId ? t.title : (t.title.startsWith("Truy vấn ") ? "" : t.title);
    $("saveNote").value = "";
    $("saveShared").checked = false;
    openModal("saveModal");
  }
  $("saveOk").onclick = async () => {
    const t = S.cur;
    const name = $("saveName").value.trim();
    if (name.length < 2) { toast("Đặt tên cho câu truy vấn (ít nhất 2 ký tự).", "warn"); return; }
    try {
      const own = t.savedId && S.saved.some((x) => x.query_id === t.savedId && x.owner_user === S.me.user);
      const d = await api("/dg/sqlws/save", { id: own ? t.savedId : 0, name, sql: S.editor.getValue(), dialect: t.dialect,
        shared: $("saveShared").checked, note: $("saveNote").value.trim() });
      t.savedId = d.id;
      t.title = name.slice(0, 80);
      t.dirty = false;
      $("saveModal").classList.add("hidden");
      paintTabs();
      persist();
      loadSaved();
      toast("Đã lưu \"" + name + "\".", "ok");
    } catch (e) { toast(e.message, "bad"); }
  };
  async function loadSaved() {
    try {
      const d = await api("/dg/sqlws/saved");
      S.saved = d.items;
      paintSaved();
    } catch (e) { $("savedList").innerHTML = ""; $("savedList").appendChild(el("div", "err pad", e.message)); }
  }
  function paintSaved() {
    const host = $("savedList");
    host.innerHTML = "";
    const q = $("savedQ").value.trim().toLowerCase();
    const list = S.saved.filter((x) => !q || (x.query_name + " " + (x.note || "")).toLowerCase().includes(q));
    if ($("savedCount")) $("savedCount").textContent = S.saved.length ? String(S.saved.length) : "";
    if (!list.length) { host.appendChild(el("div", "muted pad", S.saved.length ? "Không có câu khớp." : "Chưa có câu nào. Bấm Lưu (Ctrl+S) để giữ câu đang viết.")); return; }
    list.forEach((x) => {
      const r = el("div", "sv");
      r.appendChild(el("span", "sv-ic", x.shared === "Y" ? "👥" : "📄"));
      const tx = el("div", "sv-t");
      tx.appendChild(el("div", "sv-n", x.query_name));
      tx.appendChild(el("div", "sv-m", (x.owner_user === S.me.user ? "Của tôi" : x.owner_user) + " · " + ago(x.updated_at)));
      r.appendChild(tx);
      if (x.owner_user === S.me.user || S.me.tier === "ADMIN") {
        const del = el("button", "ib sm", "🗑");
        del.title = "Xóa câu đã lưu";
        del.onclick = async (e) => {
          e.stopPropagation();
          if (!confirm("Xóa \"" + x.query_name + "\"?")) return;
          try { await api("/dg/sqlws/delete", { id: x.query_id }); loadSaved(); toast("Đã xóa.", "ok"); } catch (er) { toast(er.message, "bad"); }
        };
        r.appendChild(del);
      }
      r.title = (x.note ? x.note + "\n" : "") + (x.sql_head || "").slice(0, 400);
      r.onclick = async () => {
        const open = S.tabs.find((t) => t.savedId === x.query_id);
        if (open) { switchTab(open.id); return; }
        try {
          const q2 = await api("/dg/sqlws/query?id=" + x.query_id);
          newTab({ title: q2.query_name, sql: q2.sql, dialect: q2.dialect, savedId: q2.query_id });
        } catch (e) { toast(e.message, "bad"); }
      };
      host.appendChild(r);
    });
  }
  async function exportCsv() {
    const sql = currentSql();
    if (!sql) return;
    toast("Đang chuẩn bị file CSV…", "");
    try {
      const r = await api("/dg/sqlws/export", { sql, dialect: S.cur.dialect }, true);
      const blob = await r.blob();
      const cd = r.headers.get("Content-Disposition") || "";
      const name = (/filename="([^"]+)"/.exec(cd) || [0, "sqlws.csv"])[1];
      const a = el("a");
      a.href = URL.createObjectURL(blob);
      a.download = name;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
      toast("Đã xuất " + name + ".", "ok");
    } catch (e) { toast(e.message, "bad"); }
  }
  function toModel() {
    const sql = S.editor.getValue();
    if (S.cur.dialect !== "oracle" && !confirm("Màn Biến đổi dữ liệu dùng cú pháp Oracle. Câu viết theo StarRocks có thể cần sửa lại. Tiếp tục?")) return;
    try { sessionStorage.setItem("dg_studio_seed_sql", sql); } catch (e) { /* ignore */ }
    if (window.parent !== window) window.parent.postMessage({ type: "dg-nav", page: "studio", arg: { view: "__seed__" } }, location.origin);
    else window.open("/html/sql_studio.html?view=__seed__", "_blank");
  }

  // ---------------------------------------------------------------- lake tables (v4.1: grouped by source system)
  // All table names are loaded once (~8k) and grouped by their first word (ONEBSS_, BILLING_, BI_...); the filter runs in
  // the browser on table names, and on the column names of the tables already opened.
  const OPEN = { groups: {}, tables: {} };
  const PER_GROUP = 200;
  async function loadTables() {
    const host = $("tableList");
    host.innerHTML = '<div class="muted pad">Đang tải danh sách bảng…</div>';
    try {
      const d = await api("/dg/sqlws/tables?limit=20000");
      S.tables = d.items;
      $("dbName").textContent = (d.db || "") + " · " + d.items.length.toLocaleString("vi-VN") + " bảng";
      paintTree();
    } catch (e) { host.innerHTML = ""; host.appendChild(el("div", "err pad", e.message)); }
  }
  function groupOf(name) {
    const p = name.split("_")[0];
    return p && p.length >= 2 && p.length <= 12 && !/^\d/.test(p) ? p : "KHÁC";
  }
  function paintTree() {
    const host = $("tableList");
    const q = $("tableQ").value.trim().toUpperCase();
    host.innerHTML = "";
    const groups = {};
    S.tables.forEach((t) => {
      const colHit = q && S.cols[t.name] && S.cols[t.name].columns.some((c) => c.name.toUpperCase().includes(q));
      if (q && !t.name.includes(q) && !colHit) return;
      (groups[groupOf(t.name)] = groups[groupOf(t.name)] || []).push(t);
    });
    let keys = Object.keys(groups).sort((a, b) => (a === "KHÁC") - (b === "KHÁC") || groups[b].length - groups[a].length || a.localeCompare(b));
    if (!keys.length) { host.appendChild(el("div", "muted pad", "Không có bảng khớp \"" + q + "\".")); return; }
    keys.forEach((g) => {
      const list = groups[g];
      const open = q ? true : !!OPEN.groups[g];
      const gr = el("button", "tg" + (open ? " open" : ""));
      gr.type = "button";
      gr.appendChild(el("span", "chev", "▸"));
      gr.appendChild(el("span", "tg-ic", "▤"));
      gr.appendChild(el("span", "tg-n", g === "KHÁC" ? "Khác" : g));
      gr.appendChild(el("span", "tg-c", list.length.toLocaleString("vi-VN")));
      gr.onclick = () => { OPEN.groups[g] = !open; paintTree(); };
      host.appendChild(gr);
      if (!open) return;
      const box = el("div", "tg-kids");
      list.slice(0, PER_GROUP).forEach((t) => box.appendChild(tableNode(t, q)));
      if (list.length > PER_GROUP) box.appendChild(el("div", "muted pad sm", "+ " + (list.length - PER_GROUP).toLocaleString("vi-VN") + " bảng nữa — gõ để lọc"));
      host.appendChild(box);
    });
  }
  function typeBadge(t) {
    const x = String(t || "").toLowerCase();
    if (/char|text|string|json/.test(x)) return ["Aa", "s"];
    if (/int|dec|num|float|double|bigint|largeint/.test(x)) return ["#", "n"];
    if (/date|time/.test(x)) return ["◷", "d"];
    if (/bool/.test(x)) return ["✓", "b"];
    return ["•", "o"];
  }
  function tableNode(t, q) {
    const wrap = el("div", "tn");
    const row = el("div", "tn-row" + (OPEN.tables[t.name] ? " open" : ""));
    row.appendChild(el("span", "chev", "▸"));
    row.appendChild(el("span", "tn-ic", "▦"));
    const nm = el("span", "tn-name", t.name);
    nm.title = t.name + " · " + (t.cols || "?") + " cột\nBấm để chèn tên vào câu SQL";
    row.appendChild(nm);
    row.appendChild(el("span", "tn-n", t.cols ? String(t.cols) : ""));
    const acts = el("span", "tn-acts");
    const pv = el("button", "tn-a", "▶");
    pv.type = "button";
    pv.title = "Xem nhanh 100 dòng (tab mới)";
    pv.onclick = (e) => { e.stopPropagation(); newTab({ title: t.name, sql: "SELECT *\nFROM " + t.name + "\nLIMIT 100;" }); run(); };
    acts.appendChild(pv);
    row.appendChild(acts);
    const kids = el("div", "tn-cols" + (OPEN.tables[t.name] ? "" : " hidden"));
    const fill = async () => {
      kids.innerHTML = '<div class="muted pad sm">Đang tải cột…</div>';
      try {
        const d = S.cols[t.name] || await api("/dg/sqlws/columns?table=" + encodeURIComponent(t.name));
        S.cols[t.name] = d;
        kids.innerHTML = "";
        d.columns.forEach((c) => {
          const cr = el("div", "cr" + (c.masked ? " masked" : "") + (q && c.name.toUpperCase().includes(q) ? " hit" : ""));
          const b = typeBadge(c.type);
          cr.appendChild(el("span", "cr-t " + b[1], b[0]));
          cr.appendChild(el("span", "cr-n", c.name));
          cr.appendChild(el("span", "cr-ty", String(c.type || "").replace(/\(.*$/, "")));
          if (c.pii) { const l = el("span", "lock", c.masked ? "🔒" : "👁"); l.title = (c.masked ? "Được che: " : "Dữ liệu cá nhân, bạn được xem rõ: ") + (c.policy || c.pii); cr.appendChild(l); }
          cr.title = c.name + " · " + c.type + (c.comment ? "\n" + c.comment : "") + "\nBấm để chèn tên cột";
          cr.onclick = () => insert(c.name);
          kids.appendChild(cr);
        });
      } catch (e) { kids.innerHTML = ""; kids.appendChild(el("div", "err pad sm", e.message)); }
    };
    row.onclick = (e) => {
      if (e.target === nm) { insert(t.name); return; }
      OPEN.tables[t.name] = !OPEN.tables[t.name];
      row.classList.toggle("open", OPEN.tables[t.name]);
      kids.classList.toggle("hidden", !OPEN.tables[t.name]);
      if (OPEN.tables[t.name] && !kids.querySelector(".cr")) fill();
    };
    if (OPEN.tables[t.name]) fill();
    wrap.appendChild(row);
    wrap.appendChild(kids);
    return wrap;
  }
  function insert(text) {
    if (!S.editor) return;
    const sel = S.editor.getSelection();
    S.editor.executeEdits("insert", [{ range: sel, text, forceMoveMarkers: true }]);
    S.editor.focus();
  }

  // ---------------------------------------------------------------- Monaco
  function initMonaco() {
    window.MonacoEnvironment = { baseUrl: "/vendor/monaco/" };
    window.require.config({ paths: { vs: "/vendor/monaco/vs" } });
    window.require(["vs/editor/editor.main"], function (m) {
      const monaco = m || window.monaco;
      S.monaco = monaco;
      monaco.editor.defineTheme("dgws", { base: "vs", inherit: true,
        rules: [{ token: "keyword", foreground: "0b5fae", fontStyle: "bold" }, { token: "string", foreground: "a3360f" }, { token: "number", foreground: "0f766e" }, { token: "comment", foreground: "8b919a", fontStyle: "italic" }],
        colors: { "editor.background": "#ffffff", "editorLineNumber.foreground": "#94a3b8", "editor.lineHighlightBackground": "#f6f8fb", "editor.lineHighlightBorder": "#00000000", "editor.selectionBackground": "#cfe1f7" } });
      monaco.editor.defineTheme("dgws-dark", { base: "vs-dark", inherit: true,
        rules: [{ token: "keyword", foreground: "60a5fa", fontStyle: "bold" }, { token: "string", foreground: "fbbf24" }, { token: "number", foreground: "34d399" }, { token: "comment", foreground: "64748b", fontStyle: "italic" }],
        colors: { "editor.background": "#0f172a", "editor.foreground": "#e2e8f0", "editor.lineHighlightBackground": "#1a263c", "editor.lineHighlightBorder": "#00000000", "editorLineNumber.foreground": "#475569" } });
      monaco.languages.registerCompletionItemProvider("sql", {
        triggerCharacters: [".", "@"],
        provideCompletionItems(model, pos) {
          const word = model.getWordUntilPosition(pos);
          const range = { startLineNumber: pos.lineNumber, endLineNumber: pos.lineNumber, startColumn: word.startColumn, endColumn: word.endColumn };
          const line = model.getLineContent(pos.lineNumber).slice(0, pos.column - 1);
          const out = [];
          if (/@@\w*$/.test(line)) {
            S.vars.forEach((v) => out.push({ label: "@@" + v.code + "@@", kind: monaco.languages.CompletionItemKind.Variable, insertText: v.code + "@@", detail: String(v.value || ""), range }));
            return { suggestions: out };
          }
          Object.keys(S.cols).forEach((t) => S.cols[t].columns.forEach((c) => out.push({ label: c.name, kind: monaco.languages.CompletionItemKind.Field, insertText: c.name, detail: t + " · " + c.type, range })));
          S.tables.forEach((t) => out.push({ label: t.name, kind: monaco.languages.CompletionItemKind.Struct, insertText: t.name, detail: "bảng trên kho", range }));
          return { suggestions: out.slice(0, 2000) };
        },
      });
      S.editor = monaco.editor.create($("editor"), {
        value: "", language: "sql", theme: document.documentElement.classList.contains("dark") ? "dgws-dark" : "dgws",
        automaticLayout: true, minimap: { enabled: false }, fontSize: 13.5, fontFamily: "Cascadia Code, JetBrains Mono, Consolas, monospace",
        scrollBeyondLastLine: false, wordWrap: "on", renderLineHighlight: "line", tabSize: 2, padding: { top: 10 },
      });
      S.editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, run);
      S.editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, saveDialog);
      S.editor.addCommand(monaco.KeyMod.Shift | monaco.KeyMod.Alt | monaco.KeyCode.KeyF, formatSql);
      S.editor.onDidChangeModelContent(() => { if (S.cur && !S.cur.dirty) { S.cur.dirty = true; paintTabs(); } clearTimeout(S.pt); S.pt = setTimeout(persist, 800); });
      boot();
    });
  }
  function formatSql() {
    if (!S.editor || !window.sqlFormatter) return;
    try {
      const txt = S.editor.getValue().replace(/@@(\w+)@@/g, "__AT_$1__");
      const out = window.sqlFormatter.format(txt, { language: S.cur.dialect === "oracle" ? "plsql" : "mysql", keywordCase: "upper" }).replace(/__AT_(\w+)__/g, "@@$1@@");
      S.editor.setValue(out);
    } catch (e) { toast("Không định dạng được: " + e.message, "warn"); }
  }

  // ---------------------------------------------------------------- splitters
  function drag(handle, onMove) {
    handle.addEventListener("mousedown", (e) => {
      e.preventDefault();
      document.body.classList.add("dragging");
      const mv = (ev) => onMove(ev);
      const up = () => { document.removeEventListener("mousemove", mv); document.removeEventListener("mouseup", up); document.body.classList.remove("dragging"); };
      document.addEventListener("mousemove", mv);
      document.addEventListener("mouseup", up);
    });
  }
  drag($("splitV"), (e) => { const w = Math.max(200, Math.min(520, e.clientX)); document.documentElement.style.setProperty("--side-w", w + "px"); });
  drag($("splitH"), (e) => {
    const top = $("editor").getBoundingClientRect().top;
    const h = Math.max(120, Math.min(window.innerHeight - 160, e.clientY - top));
    document.documentElement.style.setProperty("--ed-h", h + "px");
  });

  // ---------------------------------------------------------------- wiring + boot
  $("btnRun").onclick = run;
  $("btnSave").onclick = saveDialog;
  $("btnFormat").onclick = formatSql;
  function safeCell(v) {
    if (v === null || v === undefined) return "";
    if (typeof v === "number" || typeof v === "boolean") return v;
    const s = String(v);
    if (s && /^[=+\-@\t\r]/.test(s) && !/^[+-]\d+(\.\d+)?$/.test(s)) return "'" + s;
    return s;
  }
  function exportXlsx() {
    if (!S.last || !S.last.columns || !S.last.columns.length) {
      toast("Hãy chạy câu SQL trước khi xuất Excel.", "warn");
      return;
    }
    if (!window.XLSX) { toast("Chưa tải thư viện Excel (.xlsx).", "bad"); return; }
    const q = $("resFilter").value.trim().toLowerCase();
    let rows = S.last.rows;
    if (q) rows = rows.filter((r) => r.some((v) => v !== null && String(v).toLowerCase().includes(q)));
    const headers = S.last.columns.map((c) => safeCell(c.name));
    const aoa = [headers].concat(rows.map((r) => r.map(safeCell)));
    const ws = window.XLSX.utils.aoa_to_sheet(aoa);
    ws["!cols"] = headers.map((h, ci) => {
      let max = Math.min(48, String(h).length + 2);
      for (let i = 0; i < Math.min(rows.length, 200); i++) {
        const l = String(rows[i][ci] ?? "").length + 2;
        if (l > max) max = Math.min(48, l);
      }
      return { wch: Math.max(10, max) };
    });
    const wb = window.XLSX.utils.book_new();
    window.XLSX.utils.book_append_sheet(wb, ws, "KetQua");
    const stamp = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
    const fname = "sqlws_" + stamp + ".xlsx";
    window.XLSX.writeFile(wb, fname);
    toast("Đã xuất " + fname + " (" + nf.format(rows.length) + " dòng).", "ok");
  }
  $("btnExport").onclick = exportCsv;
  if ($("btnExportXlsx")) $("btnExportXlsx").onclick = exportXlsx;
  $("btnToModel").onclick = toModel;
  $("btnHelp").onclick = () => openModal("helpModal");
  $("btnNewTab").onclick = (e) => { e.stopPropagation(); newTab(); };
  $("btnReloadTables").onclick = (e) => { e.stopPropagation(); loadTables(); };
  $("savedToggle").onclick = (e) => {
    if (e.target.id === "btnNewTab") return;
    const c = $("secSaved").classList.toggle("closed");
    try { localStorage.setItem("dg_sqlws_saved_closed", c ? "1" : "0"); } catch (er) { /* ignore */ }
  };
  try { if (localStorage.getItem("dg_sqlws_saved_closed") === "1") $("secSaved").classList.add("closed"); } catch (er) { /* ignore */ }
  document.querySelectorAll("#dialectSeg button").forEach((b) => (b.onclick = () => setDialect(b.dataset.d)));
  document.querySelectorAll(".rt").forEach((b) => (b.onclick = () => showResultTab(b.dataset.t)));
  let tq;
  $("tableQ").addEventListener("input", () => { clearTimeout(tq); tq = setTimeout(paintTree, 150); });
  $("savedQ").addEventListener("input", paintSaved);
  $("resFilter").addEventListener("input", () => { if (S.last) paintResult(); });
  document.addEventListener("keydown", (e) => { if (e.altKey && (e.key === "n" || e.key === "N")) { e.preventDefault(); newTab(); } });
  window.addEventListener("message", (ev) => {
    if (ev.origin !== location.origin || !ev.data || typeof ev.data !== "object") return;
    if (ev.data.type === "dg-theme") {
      document.documentElement.classList.toggle("dark", ev.data.theme === "dark");
      if (S.monaco) S.monaco.editor.setTheme(ev.data.theme === "dark" ? "dgws-dark" : "dgws");
    } else if (ev.data.type === "dg-sqlws-open" && ev.data.arg) {
      openTable(String(ev.data.arg));
    }
  });
  function openTable(t) {
    t = t.replace(/[^A-Za-z0-9_$#]/g, "").toUpperCase();
    if (!t) return;
    newTab({ title: t, sql: "SELECT *\nFROM " + t + "\nLIMIT 100;" });
    run();
  }

  async function boot() {
    if (new URLSearchParams(location.search).get("embed") === "1" || window.self !== window.top) document.body.classList.add("embedded");
    if (!S.token) { auth("Chưa có phiên làm việc. Hãy mở SQL Workspace từ màn hình DataGov."); return; }
    try {
      S.me = await api("/me");
    } catch (e) { auth(e.message); return; }
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(lsKey()) || "null"); } catch (e) { saved = null; }
    if (saved && saved.tabs && saved.tabs.length) {
      S.tabs = saved.tabs;
      switchTab(saved.cur || saved.tabs[0].id);
    } else {
      newTab();
    }
    if (!(S.me.capabilities || []).includes("studio.preview")) {
      $("btnRun").disabled = true;
      $("btnRun").title = "Vai trò " + (S.me.role || "") + " chỉ được xem cấu trúc bảng, không chạy truy vấn dữ liệu.";
      toast("Vai trò của bạn chỉ được xem cấu trúc bảng (không chạy truy vấn).", "warn");
    }
    const arg = new URLSearchParams(location.search).get("arg");
    if (arg) openTable(arg);
    loadSaved();
    loadTables();
    api("/variables").then((d) => { S.vars = (d.variables || d.items || []).map((v) => ({ code: v.code || v.name, value: v.value })); }).catch(() => { });
  }
  document.addEventListener("DOMContentLoaded", initMonaco);
})();

// ---------------------------------------------------------------- 2026-12-09 roomier workspace (parity with DataGov v2)
(function () {
  "use strict";
  var root = document.documentElement;
  var KEY = "dg_sqlws_side_hidden";
  var app = document.getElementById("app");
  if (!app) return;
  var lastW = "290px";
  function setHidden(h) {
    if (h) { lastW = root.style.getPropertyValue("--side-w") || lastW; }
    app.classList.toggle("side-hidden", h);
    root.style.setProperty("--side-w", h ? "0px" : lastW);
    try { localStorage.setItem(KEY, h ? "1" : "0"); } catch (e) { /* ignore */ }
    btn.textContent = h ? "☰ Hiện kho" : "☰ Ẩn kho";
    btn.title = (h ? "Hiện" : "Thu gọn") + " cây kho dữ liệu (Ctrl+B)";
  }
  var btn = document.createElement("button");
  btn.type = "button"; btn.className = "ws-side-toggle";
  btn.onclick = function () { setHidden(!app.classList.contains("side-hidden")); };
  document.body.appendChild(btn);
  var pre = false;
  try { pre = localStorage.getItem(KEY) === "1"; } catch (e) { /* ignore */ }
  setHidden(pre);
  document.addEventListener("keydown", function (e) {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "b") { e.preventDefault(); setHidden(!app.classList.contains("side-hidden")); }
    if (e.altKey && /^[123]$/.test(e.key)) {
      e.preventDefault();
      root.style.setProperty("--ed-h", e.key === "1" ? "70vh" : e.key === "2" ? "42vh" : "22vh");
    }
  });
})();
