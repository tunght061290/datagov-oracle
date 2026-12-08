/* DataGov run monitor (2026-11-19): KPI tiles, running jobs, throughput, Gantt timeline, slowest models,
   error groups, run history, model health and a model detail drawer. Plain SVG, no chart library. */
(function () {
  "use strict";

  const API = "/api/studio";
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
  const NF = new Intl.NumberFormat("vi-VN");
  const NF1 = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 });
  const SVGNS = "http://www.w3.org/2000/svg";
  const C_LIGHT = { ok: "#2a78d6", fail: "#d03b3b", grid: "#e1e0d9", axis: "#c3c2b7", warn: "#fab219", gray: "#9a9993", dark: "#52514e" };
  const C_DARK = { ok: "#60a5fa", fail: "#f87171", grid: "#223047", axis: "#334563", warn: "#fbbf24", gray: "#64748b", dark: "#cbd5e1" };
  const C = Object.assign({}, document.documentElement.classList.contains("dark") ? C_DARK : C_LIGHT);
  function syncThemeColors(isDark) {
    Object.assign(C, isDark ? C_DARK : C_LIGHT);
  }

  const S = {
    token: "", hours: 24, auto: true, timer: null, ganttMode: "longest", status: "", q: "",
    overview: null, runs: [], runsTotal: 0, sortKey: "end", sortDir: -1, drawerVc: null,
  };

  // ---------------------------------------------------------------- session
  function initToken() {
    try {
      const m = /(?:^#|&)t=([a-f0-9]{64})(?:&|$)/.exec(location.hash || "");
      if (m) {
        sessionStorage.setItem("dg_studio_token", m[1]);
        history.replaceState(null, "", location.pathname + location.search);
      }
      return sessionStorage.getItem("dg_studio_token") || "";
    } catch { return ""; }
  }
  function authFail(msg) {
    $("authMsg").textContent = msg || "Phiên làm việc không hợp lệ hoặc đã hết hạn.";
    $("authOverlay").classList.remove("hidden");
    stopAuto();
  }
  async function api(path, opts) {
    const o = Object.assign({ method: "GET" }, opts || {});
    const headers = Object.assign({ "X-Studio-Token": S.token }, o.headers || {});
    if (o.body && typeof o.body !== "string") {
      headers["Content-Type"] = "application/json";
      o.body = JSON.stringify(o.body);
    }
    const res = await fetch(API + path, Object.assign({}, o, { headers }));
    let data;
    try { data = await res.json(); } catch { data = { ok: false, error: "HTTP " + res.status }; }
    if (res.status === 401) authFail(data.error);
    if (!res.ok || data.ok === false) throw new Error(data.error || "HTTP " + res.status);
    return data;
  }

  // ---------------------------------------------------------------- formatting
  const fmtNum = (n) => (n == null ? "—" : NF.format(n));
  function fmtCompact(n) {
    if (n == null) return "—";
    const a = Math.abs(n);
    if (a >= 1e9) return NF1.format(n / 1e9) + " tỷ";
    if (a >= 1e6) return NF1.format(n / 1e6) + " tr";
    if (a >= 1e4) return NF1.format(n / 1e3) + " N";
    return NF.format(n);
  }
  function fmtDur(sec) {
    if (sec == null) return "—";
    const s = Number(sec);
    if (s < 60) return NF1.format(s) + " s";
    if (s < 3600) return Math.floor(s / 60) + " ph " + Math.round(s % 60) + " s";
    return Math.floor(s / 3600) + " giờ " + Math.round((s % 3600) / 60) + " ph";
  }
  const pad = (n) => String(n).padStart(2, "0");
  function fmtTime(iso, withDate) {
    if (!iso) return "—";
    const d = new Date(iso);
    const hm = pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":" + pad(d.getSeconds());
    return withDate ? pad(d.getDate()) + "/" + pad(d.getMonth() + 1) + " " + hm : hm;
  }
  function since(iso) {
    if (!iso) return "";
    const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
    return fmtDur(s);
  }
  function pill(status, recovered) {
    if (status === "SUCCESS") return `<span class="pill pill-ok"><svg class="ic"><use href="#i-check"/></svg>Thành công</span>`;
    if (status === "FAIL") return recovered
      ? `<span class="pill pill-rec" title="Lượt sau của model này đã thành công"><svg class="ic"><use href="#i-x"/></svg>Lỗi · đã phục hồi</span>`
      : `<span class="pill pill-fail"><svg class="ic"><use href="#i-x"/></svg>Lỗi</span>`;
    if (status === "RUNNING") return `<span class="pill pill-run"><span class="spin"></span>Đang chạy</span>`;
    return `<span class="pill pill-rec">${esc(status)}</span>`;
  }
  function niceMax(v) {
    if (v <= 0) return 1;
    const p = Math.pow(10, Math.floor(Math.log10(v)));
    for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
    return 10 * p;
  }

  // ---------------------------------------------------------------- svg helpers
  function el(tag, attrs, parent) {
    const e = document.createElementNS(SVGNS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function roundTop(x, y, w, h, r) {
    r = Math.max(0, Math.min(r, h, w / 2));
    return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
  }
  function roundEnd(x, y, w, h, r) { // horizontal bar, square at the baseline (left), rounded data-end (right)
    r = Math.max(0, Math.min(r, w, h / 2));
    return `M${x},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h - r}Q${x + w},${y + h} ${x + w - r},${y + h}H${x}Z`;
  }
  const tip = $("tooltip");
  function showTip(evt, html) {
    tip.innerHTML = html;
    tip.classList.add("show");
    const pad = 14, w = tip.offsetWidth, h = tip.offsetHeight;
    let x = evt.clientX + pad, y = evt.clientY + pad;
    if (x + w > innerWidth - 8) x = evt.clientX - w - pad;
    if (y + h > innerHeight - 8) y = evt.clientY - h - pad;
    tip.style.left = x + "px";
    tip.style.top = y + "px";
  }
  const hideTip = () => tip.classList.remove("show");
  const row = (k, v) => `<div class="r"><span>${esc(k)}</span><span>${v}</span></div>`;

  // ---------------------------------------------------------------- KPIs
  function renderKpis(o) {
    const k = o.kpis;
    const rateDelta = (k.success_rate != null && k.success_rate_prev != null) ? (k.success_rate - k.success_rate_prev) : null;
    const tiles = [
      { label: "Lượt chạy", value: fmtCompact(k.runs), delta: k.runs_prev ? `kỳ trước ${fmtCompact(k.runs_prev)}` : `${fmtNum(k.models)} model` },
      {
        label: "Tỷ lệ thành công", value: k.success_rate == null ? "—" : NF1.format(k.success_rate) + "%",
        delta: rateDelta == null ? "" : (rateDelta >= 0 ? "▲ " : "▼ ") + NF1.format(Math.abs(rateDelta)) + " điểm so với kỳ trước",
        cls: rateDelta == null ? "" : (rateDelta >= 0 ? "good" : "bad")
      },
      {
        label: "Lỗi chưa xử lý", icon: k.fail_open ? "i-warn" : null, value: fmtNum(k.fail_open || 0),
        delta: `${fmtNum(k.fail)} lượt lỗi trong kỳ`, cls: k.fail_open ? "bad" : ""
      },
      { label: "Đang chạy", value: fmtNum(o.running.length), delta: o.running.length ? "xem danh sách bên dưới" : "không có job nào" },
      { label: "Dòng đã nạp", value: fmtCompact(k.rows), delta: "tổng các lượt thành công" },
      { label: "Thời gian p95", value: fmtDur(k.p95_sec), delta: `trung vị ${fmtDur(k.p50_sec)} · tổng ${fmtDur(k.total_sec)}` },
    ];
    $("kpis").innerHTML = tiles.map((t) => `
      <div class="kpi">
        <div class="label">${t.icon ? `<svg class="ic"><use href="#${t.icon}"/></svg>` : ""}${esc(t.label)}</div>
        <div class="value">${esc(t.value)}</div>
        <div class="delta ${t.cls || ""}">${esc(t.delta || "")}</div>
      </div>`).join("");
  }

  // ---------------------------------------------------------------- running
  function renderRunning(o) {
    $("runningCount").textContent = String(o.running.length);
    if (!o.running.length) {
      $("runningList").innerHTML = `<div class="empty">Không có job nào đang chạy.</div>`;
      return;
    }
    $("runningList").innerHTML = o.running.map((r) => {
      let pct = null, prog = "";
      if (r.total) { pct = Math.round((100 * (r.done || 0)) / r.total); prog = `${fmtNum(r.done || 0)}/${fmtNum(r.total)} tỉnh`; }
      else if (r.total_levels) { pct = Math.round((100 * (r.level || 0)) / r.total_levels); prog = `tầng ${r.level}/${r.total_levels}${r.current ? " · " + r.current : ""}`; }
      const src = r.source === "STUDIO" ? `Studio · ${esc(r.kind || "")}${r.requested_by ? " · " + esc(r.requested_by) : ""}` : "Executor hằng ngày";
      return `<div class="run-item">
        <div class="top"><span class="spin"></span><span class="name" title="${esc(r.view_code)}">${esc(r.view_code || r.job_id)}</span></div>
        <div class="meta"><span>${src}</span>${r.started_at ? `<span>đã chạy ${since(r.started_at)}</span>` : ""}${prog ? `<span>${esc(prog)}</span>` : ""}</div>
        <div class="meter ${pct == null ? "indeterminate" : ""}"><span style="width:${pct == null ? 30 : pct}%"></span></div>
      </div>`;
    }).join("");
  }

  // ---------------------------------------------------------------- throughput (stacked columns)
  function renderThroughput(o) {
    const host = $("chartThroughput");
    host.innerHTML = "";
    const b = o.buckets || [];
    if (!b.length || !b.some((x) => x.success + x.fail)) { host.innerHTML = `<div class="empty">Chưa có lượt chạy nào trong khoảng này.</div>`; return; }
    const W = Math.max(320, host.clientWidth - 2), H = 220, m = { l: 44, r: 8, t: 10, b: 26 };
    const pw = W - m.l - m.r, ph = H - m.t - m.b;
    const ymax = niceMax(Math.max(...b.map((x) => x.success + x.fail)));
    const svg = el("svg", { class: "viz", width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Số lượt chạy theo thời gian" }, host);
    const g = el("g", { class: "grid" }, svg);
    const ticks = 4;
    for (let i = 0; i <= ticks; i++) {
      const v = (ymax * i) / ticks, y = m.t + ph - (ph * i) / ticks;
      el("line", { x1: m.l, x2: W - m.r, y1: y, y2: y, stroke: i === 0 ? C.axis : C.grid }, g);
      const t = el("text", { x: m.l - 6, y: y + 4, "text-anchor": "end" }, svg);
      t.textContent = fmtCompact(v);
    }
    const band = pw / b.length, bw = Math.max(2, Math.min(24, band * 0.7));
    const every = Math.max(1, Math.ceil(64 / band));
    const bm = o.bucket_minutes;
    b.forEach((x, i) => {
      const cx = m.l + band * i + band / 2, x0 = cx - bw / 2;
      const hOk = (ph * x.success) / ymax, hFail = (ph * x.fail) / ymax;
      const gap = hOk > 0 && hFail > 0 ? 2 : 0;
      if (hOk > 0) el("path", { d: hFail > 0 ? `M${x0},${m.t + ph}V${m.t + ph - hOk}H${x0 + bw}V${m.t + ph}Z` : roundTop(x0, m.t + ph - hOk, bw, hOk, 4), fill: C.ok }, svg);
      if (hFail > 0) el("path", { d: roundTop(x0, m.t + ph - hOk - gap - hFail, bw, hFail, 4), fill: C.fail }, svg);
      if (i % every === 0) {
        const d = new Date(x.t);
        const t = el("text", { x: cx, y: H - 8, "text-anchor": "middle" }, svg);
        t.textContent = bm >= 360 ? pad(d.getDate()) + "/" + pad(d.getMonth() + 1) + " " + pad(d.getHours()) + "h" : pad(d.getHours()) + ":" + pad(d.getMinutes());
      }
      const hit = el("rect", { class: "hit", x: m.l + band * i, y: m.t, width: band, height: ph }, svg);
      hit.addEventListener("mousemove", (e) => {
        const d = new Date(x.t), d2 = new Date(d.getTime() + bm * 60000);
        showTip(e, `<div class="t">${pad(d.getHours())}:${pad(d.getMinutes())} – ${pad(d2.getHours())}:${pad(d2.getMinutes())} · ${pad(d.getDate())}/${pad(d.getMonth() + 1)}</div>` +
          row("Thành công", fmtNum(x.success)) + row("Lỗi", fmtNum(x.fail)) + row("Tổng thời gian chạy", fmtDur(x.sec)));
      });
      hit.addEventListener("mouseleave", hideTip);
    });
  }

  // ---------------------------------------------------------------- Gantt timeline
  function renderGantt() {
    const host = $("chartGantt");
    host.innerHTML = "";
    let items = S.runs.slice();
    if (S.ganttMode === "longest") items = items.sort((a, b) => b.duration_sec - a.duration_sec).slice(0, 25);
    else if (S.ganttMode === "fail") items = items.filter((r) => r.status === "FAIL").slice(0, 25);
    else items = items.slice(0, 25);
    if (!items.length) { host.innerHTML = `<div class="empty">Không có lượt chạy phù hợp.</div>`; return; }
    items.sort((a, b) => new Date(a.start) - new Date(b.start));
    let t0 = Math.min(...items.map((r) => new Date(r.start).getTime()));
    let t1 = Math.max(...items.map((r) => new Date(r.end).getTime()));
    if (t1 - t0 < 60000) { t0 -= 30000; t1 += 30000; }
    const W = Math.max(480, host.clientWidth - 2), L = Math.min(300, W * 0.32), rh = 22, top = 24;
    const H = top + items.length * rh + 6, pw = W - L - 10;
    const x = (t) => L + ((t - t0) / (t1 - t0)) * pw;
    const svg = el("svg", { class: "viz", width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Dòng thời gian các lượt chạy" }, host);
    const g = el("g", { class: "grid" }, svg);
    const nt = Math.max(2, Math.min(8, Math.floor(pw / 110)));
    for (let i = 0; i <= nt; i++) {
      const t = t0 + ((t1 - t0) * i) / nt, xx = x(t);
      el("line", { x1: xx, x2: xx, y1: top - 4, y2: H - 4, stroke: C.grid }, g);
      const d = new Date(t);
      const lab = el("text", { x: xx, y: 12, "text-anchor": i === 0 ? "start" : (i === nt ? "end" : "middle") }, svg);
      lab.textContent = (t1 - t0 > 86400000 ? pad(d.getDate()) + "/" + pad(d.getMonth() + 1) + " " : "") + pad(d.getHours()) + ":" + pad(d.getMinutes()) + (t1 - t0 < 600000 ? ":" + pad(d.getSeconds()) : "");
    }
    const maxChars = Math.floor((L - 12) / 7);
    items.forEach((r, i) => {
      const y = top + i * rh;
      const name = el("text", { class: "name", x: 0, y: y + 14 }, svg);
      name.textContent = r.view_code.length > maxChars ? r.view_code.slice(0, maxChars - 1) + "…" : r.view_code;
      name.addEventListener("click", () => openModel(r.view_code));
      const xs = x(new Date(r.start).getTime()), xe = x(new Date(r.end).getTime());
      const w = Math.max(3, xe - xs);
      el("rect", { x: xs, y: y + 5, width: w, height: 12, rx: 3, fill: r.status === "FAIL" ? C.fail : C.ok }, svg);
      const hit = el("rect", { class: "hit", x: 0, y: y + 1, width: W, height: rh - 2 }, svg);
      hit.addEventListener("mousemove", (e) => showTip(e, `<div class="t">${esc(r.view_code)}</div>` +
        row("Trạng thái", r.status === "FAIL" ? "✕ Lỗi" : "✓ Thành công") + row("Bắt đầu", fmtTime(r.start, true)) +
        row("Kết thúc", fmtTime(r.end, true)) + row("Thời gian", fmtDur(r.duration_sec)) + row("Số dòng", fmtNum(r.rows))));
      hit.addEventListener("mouseleave", hideTip);
      hit.addEventListener("click", () => openModel(r.view_code));
    });
  }

  // ---------------------------------------------------------------- slowest (horizontal bars, one series)
  function renderSlowest(o) {
    const host = $("chartSlowest");
    host.innerHTML = "";
    const items = (o.slowest || []).filter((s) => s.avg_sec > 0).slice(0, 10);
    if (!items.length) { host.innerHTML = `<div class="empty">Chưa có dữ liệu thời gian chạy (các lượt đều dưới 1 giây).</div>`; return; }
    const W = Math.max(320, host.clientWidth - 2), L = Math.min(260, W * 0.45), R = 64, rh = 26, H = items.length * rh + 4;
    const vmax = Math.max(...items.map((s) => s.avg_sec));
    const svg = el("svg", { class: "viz", width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Model chạy chậm nhất" }, host);
    const maxChars = Math.floor((L - 10) / 7);
    items.forEach((s, i) => {
      const y = i * rh;
      const name = el("text", { class: "name", x: 0, y: y + 17 }, svg);
      name.textContent = s.view_code.length > maxChars ? s.view_code.slice(0, maxChars - 1) + "…" : s.view_code;
      const w = Math.max(2, ((W - L - R) * s.avg_sec) / vmax);
      el("path", { d: roundEnd(L, y + 6, w, 14, 4), fill: C.ok }, svg);
      const v = el("text", { class: "val", x: L + w + 6, y: y + 17 }, svg);
      v.textContent = fmtDur(s.avg_sec);
      const hit = el("rect", { class: "hit", x: 0, y, width: W, height: rh }, svg);
      hit.addEventListener("mousemove", (e) => showTip(e, `<div class="t">${esc(s.view_code)}</div>` + row("TB mỗi lượt", fmtDur(s.avg_sec)) +
        row("Lâu nhất", fmtDur(s.max_sec)) + row("Số lượt", fmtNum(s.runs)) + row("Lượt cuối", s.last_status === "FAIL" ? "✕ Lỗi" : "✓ Thành công")));
      hit.addEventListener("mouseleave", hideTip);
      hit.addEventListener("click", () => openModel(s.view_code));
    });
  }

  // ---------------------------------------------------------------- error groups
  function renderErrors(o) {
    const groups = o.error_groups || [];
    $("errCount").textContent = String(o.kpis.fail_open || 0);
    if (!groups.length) { $("errorGroups").innerHTML = `<div class="empty">Không có lỗi trong khoảng này.</div>`; return; }
    $("errorGroups").innerHTML = groups.map((g) => `
      <div class="err-group ${g.recovered ? "recovered" : ""}">
        <div class="row">
          ${g.recovered ? `<span class="pill pill-rec"><svg class="ic"><use href="#i-check"/></svg>Đã phục hồi</span>` : `<span class="pill pill-fail"><svg class="ic"><use href="#i-x"/></svg>Đang lỗi</span>`}
          <span class="sig">${esc(g.signature)}</span>
          <span class="n">${fmtNum(g.count)} model</span>
        </div>
        <div class="models">${g.models.slice(0, 12).map((m) => `<span class="chip-model" data-vc="${esc(m)}">${esc(m)}</span>`).join("")}${g.models.length > 12 ? `<span class="muted">+${g.models.length - 12}</span>` : ""}</div>
        ${g.sample ? `<details class="sample"><summary>Thông điệp đầy đủ</summary><pre>${esc(g.sample)}</pre></details>` : ""}
      </div>`).join("");
    $("errorGroups").querySelectorAll("[data-vc]").forEach((c) => c.addEventListener("click", () => openModel(c.getAttribute("data-vc"))));
  }

  // ---------------------------------------------------------------- runs table (paginated)
  S.runsPage = 1;
  S.runsSize = 25;
  function renderRuns() {
    let rows = S.runs.slice();
    if (S.status) rows = rows.filter((r) => r.status === S.status);
    if (S.q) rows = rows.filter((r) => String(r.view_code || "").toUpperCase().includes(S.q));
    const k = S.sortKey, dir = S.sortDir;
    rows.sort((a, b) => {
      const va = k === "end" || k === "start" ? new Date(a[k]).getTime() : a[k];
      const vb = k === "end" || k === "start" ? new Date(b[k]).getTime() : b[k];
      return (va > vb ? 1 : va < vb ? -1 : 0) * dir;
    });
    const total = rows.length;
    const totalPages = Math.max(1, Math.ceil(total / S.runsSize));
    if (S.runsPage > totalPages) S.runsPage = totalPages;
    if (S.runsPage < 1) S.runsPage = 1;
    const start = (S.runsPage - 1) * S.runsSize;
    const shown = rows.slice(start, start + S.runsSize);
    const th = (key, label, cls) => `<th class="${cls || ""}" data-k="${key}">${label}${S.sortKey === key ? (S.sortDir > 0 ? " ▲" : " ▼") : ""}</th>`;
    const from = total ? start + 1 : 0, to = Math.min(start + S.runsSize, total);
    $("runsTable").innerHTML = shown.length ? `
      <table class="runs">
        <thead><tr>${th("view_code", "Model")}${th("status", "Trạng thái")}${th("end", "Kết thúc")}${th("duration_sec", "Thời gian", "num")}${th("rows", "Số dòng", "num")}</tr></thead>
        <tbody>${shown.map((r) => `<tr data-vc="${esc(r.view_code)}" title="${r.error ? esc(r.error.slice(0, 300)) : ""}">
          <td class="model">${esc(r.view_code)}</td><td>${pill(r.status, r.recovered)}</td>
          <td>${fmtTime(r.end, S.hours > 24)}</td><td class="num">${fmtDur(r.duration_sec)}</td><td class="num">${fmtNum(r.rows)}</td></tr>`).join("")}
        </tbody>
      </table>
      <div class="table-foot mon-pager">
        <span>Hiển thị ${fmtNum(from)}–${fmtNum(to)} / ${fmtNum(total)} lượt${S.runsTotal > S.runs.length ? ` (trong ${fmtNum(S.runsTotal)} lượt)` : ""}</span>
        <span class="mon-pg-ctrl">
          <select id="monRunSize" class="mon-pg-sel">${[25, 50, 100].map((n) => `<option value="${n}"${n === S.runsSize ? " selected" : ""}>${n} / trang</option>`).join("")}</select>
          <button type="button" class="btn btn-sm" id="monRunPrev"${S.runsPage <= 1 ? " disabled" : ""}>‹ Trước</button>
          <span class="mon-pg-info">Trang ${S.runsPage} / ${totalPages}</span>
          <button type="button" class="btn btn-sm" id="monRunNext"${S.runsPage >= totalPages ? " disabled" : ""}>Sau ›</button>
        </span>
      </div>`
      : `<div class="empty">Không có lượt chạy phù hợp.</div>`;
    $("runsTable").querySelectorAll("th[data-k]").forEach((h) => h.addEventListener("click", () => {
      const key = h.getAttribute("data-k");
      if (S.sortKey === key) S.sortDir = -S.sortDir; else { S.sortKey = key; S.sortDir = key === "view_code" ? 1 : -1; }
      S.runsPage = 1;
      renderRuns();
    }));
    $("runsTable").querySelectorAll("tr[data-vc]").forEach((tr) => tr.addEventListener("click", () => openModel(tr.getAttribute("data-vc"))));
    const szEl = $("monRunSize"), pvEl = $("monRunPrev"), nxEl = $("monRunNext");
    if (szEl) szEl.addEventListener("change", () => { S.runsSize = +szEl.value; S.runsPage = 1; renderRuns(); });
    if (pvEl) pvEl.addEventListener("click", () => { if (S.runsPage > 1) { S.runsPage--; renderRuns(); } });
    if (nxEl) nxEl.addEventListener("click", () => { if (S.runsPage < totalPages) { S.runsPage++; renderRuns(); } });
  }

  // ---------------------------------------------------------------- health + schedules
  const HEALTH = [
    { k: "READY", label: "Sẵn sàng chạy", colorKey: "ok" },
    { k: "STALE", label: "Cần biên dịch lại", colorKey: "warn" },
    { k: "FAILED", label: "Kiểm tra có lỗi", colorKey: "fail" },
    { k: "COMPILED", label: "Đang kiểm tra", colorKey: "gray" },
    { k: "UNSUPPORTED", label: "Cú pháp chưa hỗ trợ", colorKey: "dark" },
  ];
  function renderHealth(o) {
    const h = o.health || {};
    const total = HEALTH.reduce((s, x) => s + (h[x.k] || 0), 0) || 1;
    $("health").innerHTML = `
      <div class="segbar" role="img" aria-label="Phân bố trạng thái model">${HEALTH.filter((x) => h[x.k]).map((x) =>
      `<span style="width:${(100 * h[x.k]) / total}%;background:${C[x.colorKey]}" title="${esc(x.label)}: ${fmtNum(h[x.k])}"></span>`).join("")}</div>
      <div class="health-legend">${HEALTH.map((x) => `<span><i class="sw" style="background:${C[x.colorKey]}"></i>${esc(x.label)}</span><span class="v">${fmtNum(h[x.k] || 0)}</span>`).join("")}</div>`;
    const sc = o.schedules || [];
    $("schedCount").textContent = String(sc.length);
    $("schedules").innerHTML = sc.length ? sc.map((s) => `
      <div class="sched"><svg class="ic"><use href="#i-clock"/></svg><span class="name" data-vc="${esc(s.view_code)}" title="${esc(s.view_code)}">${esc(s.view_code)}</span>
      <span class="mono muted">${esc(s.cron)}</span>${s.last_status ? pill(s.last_status === "SUCCESS" ? "SUCCESS" : "FAIL") : `<span class="muted">chưa chạy</span>`}</div>`).join("")
      : `<div class="empty">Chưa có model biến đổi dữ liệu nào được lập lịch.</div>`;
    $("schedules").querySelectorAll("[data-vc]").forEach((n) => n.addEventListener("click", () => openModel(n.getAttribute("data-vc"))));
  }

  // ---------------------------------------------------------------- drawer
  function closeDrawer() {
    S.drawerVc = null;
    $("drawer").classList.remove("open");
    $("drawerBackdrop").classList.remove("open");
    $("drawer").setAttribute("aria-hidden", "true");
  }
  async function openModel(vc) {
    S.drawerVc = vc;
    $("drwTitle").textContent = vc;
    $("drwBody").innerHTML = `<div class="empty">Đang tải…</div>`;
    $("drawer").classList.add("open");
    $("drawerBackdrop").classList.add("open");
    $("drawer").setAttribute("aria-hidden", "false");
    try {
      const d = await api(`/monitor/model/${encodeURIComponent(vc)}?days=30`);
      if (S.drawerVc !== vc) return;
      renderDrawer(d);
    } catch (e) {
      $("drwBody").innerHTML = `<div class="err-box">${esc(e.message)}</div>`;
    }
  }
  function renderDrawer(d) {
    const st = d.stats || {};
    const cur = d.current, art = d.artifact, mdl = d.model;
    const artLabel = !art ? "Chưa kiểm tra" : (art.status === "VERIFIED" && art.cutover ? "Sẵn sàng chạy" : (art.status === "FAILED" ? "Có lỗi" : art.status));
    const isEmbed = window.self !== window.top;
    $("drwBody").innerHTML = `
      <div class="mini-kpis">
        <div class="kpi"><div class="label">Lượt chạy (30 ngày)</div><div class="value">${fmtNum(st.runs)}</div></div>
        <div class="kpi"><div class="label">Thành công</div><div class="value">${st.success_rate == null ? "—" : NF1.format(st.success_rate) + "%"}</div></div>
        <div class="kpi"><div class="label">TB mỗi lượt</div><div class="value">${fmtDur(st.avg_sec)}</div></div>
        <div class="kpi"><div class="label">Số dòng lần cuối</div><div class="value">${fmtCompact(st.last_rows)}</div></div>
      </div>
      ${cur && cur.status === "FAIL" && cur.error ? `<div class="section-t">Lỗi lần chạy gần nhất · ${fmtTime(cur.time, true)}</div><div class="err-box">${esc(cur.error)}</div>` : ""}
      <div class="section-t">Thời gian chạy các lượt gần đây</div>
      <div class="chart" id="drwChart"></div>
      <div class="section-t">Thông tin</div>
      <div class="kv">
        <span class="k">Bảng đích</span><span class="mono">${esc(d.target_table || d.view_code || d.tbengen || "—")}</span>
        <span class="k">Trạng thái</span><span>${esc(artLabel)}${art ? ` · bản ${esc(art.version)} · ${fmtTime(art.created_at, true)}` : ""}</span>
        ${art && art.reason_code ? `<span class="k">Lý do</span><span class="mono">${esc(art.reason_code)}</span>` : ""}
        <span class="k">Người tạo</span><span>${mdl && mdl.created_user ? esc(mdl.created_user) : "Hệ thống"}</span>
        <span class="k">Lịch chạy</span><span class="mono">${mdl && mdl.schedule_enabled ? esc(mdl.cron) : "Chạy định kỳ hằng ngày"}</span>
      </div>
      <div class="drawer-actions">
        <a class="btn btn-primary" id="btnOpenInStudio" ${isEmbed ? "" : 'target="_blank"'} href="/html/sql_studio.html?view=${encodeURIComponent(d.view_code)}"><svg class="ic"><use href="#i-ext"/></svg>Mở trong Biến đổi dữ liệu</a>
      </div>`;
    if (isEmbed) {
      const lnk = $("btnOpenInStudio");
      if (lnk) lnk.addEventListener("click", (e) => {
        e.preventDefault();
        window.parent.postMessage({ type: "dg-nav", page: "studio", arg: { view: d.view_code } }, window.location.origin);
      });
    }
    S.drawerRuns = d.runs || [];
    drawDuration($("drwChart"), S.drawerRuns);
  }
  function drawDuration(host, runs) {
    host.innerHTML = "";
    if (!runs.length) { host.innerHTML = `<div class="empty">Chưa có lượt chạy trong 30 ngày.</div>`; return; }
    const ringStroke = document.documentElement.classList.contains("dark") ? "#0f172a" : "#fcfcfb";
    const W = Math.max(300, host.clientWidth - 2), H = 170, m = { l: 44, r: 10, t: 10, b: 22 };
    const pw = W - m.l - m.r, ph = H - m.t - m.b;
    const ymax = niceMax(Math.max(1, ...runs.map((r) => r.duration_sec)));
    const svg = el("svg", { class: "viz", width: W, height: H, viewBox: `0 0 ${W} ${H}` }, host);
    const g = el("g", { class: "grid" }, svg);
    for (let i = 0; i <= 3; i++) {
      const y = m.t + ph - (ph * i) / 3;
      el("line", { x1: m.l, x2: W - m.r, y1: y, y2: y, stroke: i === 0 ? C.axis : C.grid }, g);
      const t = el("text", { x: m.l - 6, y: y + 4, "text-anchor": "end" }, svg);
      t.textContent = fmtDur((ymax * i) / 3).replace(",0 s", " s");
    }
    const n = runs.length;
    const px = (i) => m.l + (n === 1 ? pw / 2 : (pw * i) / (n - 1));
    const py = (v) => m.t + ph - (ph * v) / ymax;
    el("path", { d: runs.map((r, i) => (i ? "L" : "M") + px(i) + "," + py(r.duration_sec)).join(""), fill: "none", stroke: C.ok, "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" }, svg);
    runs.forEach((r, i) => { if (r.status === "FAIL") el("circle", { cx: px(i), cy: py(r.duration_sec), r: 5, fill: C.fail, stroke: ringStroke, "stroke-width": 2 }, svg); });
    [0, n - 1].forEach((i) => {
      const t = el("text", { x: px(i), y: H - 6, "text-anchor": i === 0 ? "start" : "end" }, svg);
      t.textContent = fmtTime(runs[i].end, true);
    });
    const cross = el("line", { y1: m.t, y2: m.t + ph, stroke: C.axis, opacity: 0 }, svg);
    const dot = el("circle", { r: 5, fill: C.ok, stroke: ringStroke, "stroke-width": 2, opacity: 0 }, svg);
    const hit = el("rect", { class: "hit", x: m.l, y: m.t, width: pw, height: ph }, svg);
    hit.addEventListener("mousemove", (e) => {
      const bx = svg.getBoundingClientRect();
      const rx = ((e.clientX - bx.left) / bx.width) * W;
      const i = Math.max(0, Math.min(n - 1, Math.round(((rx - m.l) / pw) * (n - 1))));
      const r = runs[i];
      cross.setAttribute("x1", px(i)); cross.setAttribute("x2", px(i)); cross.setAttribute("opacity", 1);
      dot.setAttribute("cx", px(i)); dot.setAttribute("cy", py(r.duration_sec)); dot.setAttribute("opacity", 1);
      dot.setAttribute("fill", r.status === "FAIL" ? C.fail : C.ok);
      showTip(e, `<div class="t">${fmtTime(r.end, true)}</div>` + row("Trạng thái", r.status === "FAIL" ? "✕ Lỗi" : "✓ Thành công") +
        row("Thời gian", fmtDur(r.duration_sec)) + row("Số dòng", fmtNum(r.rows)));
    });
    hit.addEventListener("mouseleave", () => { hideTip(); cross.setAttribute("opacity", 0); dot.setAttribute("opacity", 0); });
  }

  // ---------------------------------------------------------------- load / refresh
  let loadSeq = 0;
  async function load() {
    const mySeq = ++loadSeq;
    $("btnRefresh").disabled = true;
    try {
      const [o, r] = await Promise.all([
        api(`/monitor/overview?hours=${S.hours}`),
        api(`/monitor/runs?hours=${S.hours}&limit=3000`),
      ]);
      if (mySeq !== loadSeq) return;
      S.overview = o;
      S.runs = r.items || [];
      S.runsTotal = r.total || 0;
      renderKpis(o); renderRunning(o); renderThroughput(o); renderGantt(); renderSlowest(o); renderErrors(o); renderRuns(); renderHealth(o);
      rangeHint(o);
      $("lblUpdated").textContent = "Cập nhật lúc " + fmtTime(o.generated_at);
    } catch (e) {
      if (mySeq !== loadSeq) return;
      $("lblUpdated").textContent = "Lỗi tải: " + e.message;
      if (!S.overview && $("runsTable")) {
        $("runsTable").innerHTML = `<div class="err-box">Không tải được dữ liệu giám sát: ${esc(e.message)} <button type="button" class="btn" id="btnMonRetry" style="margin-left:10px">Thử lại</button></div>`;
        const rb = $("btnMonRetry");
        if (rb) rb.addEventListener("click", load);
      }
    } finally {
      if (mySeq === loadSeq) $("btnRefresh").disabled = false;
    }
  }
  // 20261125: tabs, a hint when the period is empty, and every schedule of the platform with its next run
  function rangeHint(o) {
    const h = $("rangeHint");
    if (!h) return;
    const none = !(o.kpis && o.kpis.runs);
    h.classList.toggle("hidden", !none || S.hours >= 168);
    if (none && S.hours < 168) {
      h.innerHTML = `Không có lượt chạy nào trong ${S.hours === 1 ? "1 giờ" : S.hours + " giờ"} qua. <button type="button" class="btn btn-sm" id="btnRange7">Xem 7 ngày</button>`;
      $("btnRange7").addEventListener("click", () => { const b = document.querySelector('#segRange button[data-h="168"]'); if (b) b.click(); });
    }
  }
  function showTab(t) {
    S.tab = t;
    document.querySelectorAll("#mtabs button").forEach((b) => b.classList.toggle("active", b.getAttribute("data-t") === t));
    document.querySelectorAll("[data-tab]").forEach((n) => n.classList.toggle("hidden", n.getAttribute("data-tab") !== t));
    try { localStorage.setItem("dg_monitor_tab", t); } catch { /* ignore */ }
    if (t === "schedules") loadSchedules();
    if (t === "pipelines") loadPipelines();
    if (S.overview) requestAnimationFrame(() => { renderThroughput(S.overview); renderGantt(); renderSlowest(S.overview); });
  }
  const KIND_CLS = { MODEL: "info", PIPELINE: "info", SOURCE_SYNC: "ok", HARVEST: "mute", DQ_ALL: "warn", DQ_TABLE: "warn" };

  // ---------------------------------------------------------------- v5 Daily Pipelines & Source Sync
  S.syncMode = "";
  S.syncStatus = "";
  S.syncQ = "";
  S.syncPage = 1;
  S.syncSize = 25;
  S.syncItems = [];
  S.syncCanRun = false;

  const PIPE_LANES = [
    { key: "ALL", title: "Luồng hằng ngày (chuỗi đầy đủ)", sub: "Đồng bộ nguồn → DD + BR_T1 + BR trong 1 DAG → báo cáo → HIST", cronDef: "Chưa đặt lịch", chain: true },
    { key: "SOURCE_SYNC", title: "Đồng bộ bảng nguồn", sub: "Iceberg khớp tuyệt đối → chép nội bộ; còn lại từ SingleStore, đối soát số dòng", cronDef: "Nằm trong chuỗi hằng ngày", isSync: true },
    { key: "DD", title: "Chạy riêng Di động (DD)", sub: "Chỉ nhóm DD, trên dữ liệu nguồn hiện có", cronDef: "Chạy tay" },
    { key: "BR_T1", title: "Chạy riêng Băng rộng T-1", sub: "357 model Băng rộng chốt ngày T-1", cronDef: "Chạy tay" },
    { key: "BR", title: "Chạy riêng Băng rộng (BR)", sub: "BR + BR_T1 theo thứ tự phụ thuộc", cronDef: "Chạy tay" },
  ];
  const PHASE_VI = {
    SOURCE_SYNC: "Đồng bộ nguồn",
    FREEZE_VARS: "Chốt biến @@",
    TRANSFORM: "Biến đổi DAG",
    SYNC_REPORT: "Đẩy báo cáo (SWAP)",
    SYNC_HIS: "Lưu lịch sử (HIST)",
  };
  const SYNC_MODE_VI = {
    FULL: ["Toàn bảng", "info"],
    PARTITION: ["Theo kỳ", "ok"],
    SS_FULL: ["Toàn bảng", "info"],
    ICEBERG_SYNC: ["Toàn bảng", "info"],
    SS_WINDOW: ["Theo kỳ", "ok"],
  };
  const SRC_VI = { ICEBERG: "Iceberg (nội bộ)", SS: "SingleStore", MIXED: "Iceberg + SingleStore", "-": "Không cần chép" };
  function syncPill(st) {
    const s = String(st || "PENDING").toUpperCase();
    if (s === "OK") return pill("SUCCESS");
    if (s === "UNCHANGED") return `<span class="pill pill-ok" title="Đã khớp SingleStore, không phải chép lại">Đã khớp</span>`;
    if (s === "ERROR") return pill("FAIL");
    if (s === "RUNNING") return pill("RUNNING");
    if (s === "SAMPLE") return `<span class="pill pill-ok" title="Chỉ lấy dữ liệu mẫu từ SingleStore (DG_SETTING SOURCE_SYNC_MODE = SAMPLE)">Dữ liệu mẫu</span>`;
    if (s === "PARTIAL") return `<span class="pill pill-rec" title="Còn kỳ chưa nạp (vượt hạn mức một lượt)">Một phần</span>`;
    if (s === "DEFERRED") return `<span class="pill pill-rec" title="Quá lớn để chép từ SingleStore trong một lượt: giữ dữ liệu cũ, model đọc bảng này bị bỏ qua">Hoãn</span>`;
    return `<span class="pill pill-rec">Chờ đồng bộ</span>`;
  }

  async function loadPipelines() {
    try {
      const [ps, st] = await Promise.all([
        api("/dg/pipeline/summary"),
        api("/dg/sync/tables"),
      ]);
      renderPipeCards(ps);
      renderPipeRuns(ps.recent_runs || []);
      S.syncItems = st.items || [];
      S.syncCanRun = Boolean(st.can_run);
      const sm = st.summary || {};
      if ($("syncSrcCount")) $("syncSrcCount").textContent = String(sm.total || S.syncItems.length || "");
      if ($("syncBadge")) $("syncBadge").textContent = `${fmtNum(sm.sample || 0)} mẫu · ${fmtNum((sm.ok || 0) + (sm.unchanged || 0))} đủ · ${fmtNum((sm.partial || 0) + (sm.deferred || 0))} chưa đủ · ${fmtNum(sm.error || 0)} lỗi · ${fmtNum(sm.total || 0)} bảng`;
      if ($("btnSyncAllSources")) $("btnSyncAllSources").disabled = !S.syncCanRun;
      renderSyncTable();
      loadParity();
    } catch (e) {
      if ($("pipeCards")) $("pipeCards").innerHTML = `<div class="err-box">Không tải được thông tin luồng hằng ngày: ${esc(e.message)}</div>`;
    }
  }

  const PARITY_VI = {
    MATCH: ["Khớp", "pill-ok"], COUNT_DIFF: ["Lệch số dòng", "pill-fail"], SUM_DIFF: ["Lệch tổng", "pill-fail"],
    NO_SS: ["SS không chạy", "pill-rec"], NO_SR: ["Chưa chạy trên StarRocks", "pill-rec"], ERROR: ["Lỗi đối chiếu", "pill-fail"],
  };
  async function loadParity() {
    const host = $("parityTable");
    if (!host) return;
    try {
      const d = await api("/dg/pipeline/parity");
      const c = d.counts || {};
      const total = Object.values(c).reduce((a, b) => a + Number(b || 0), 0);
      if ($("parityBadge")) $("parityBadge").textContent = d.check_id
        ? `${fmtNum(c.MATCH || 0)} khớp · ${fmtNum((c.COUNT_DIFF || 0) + (c.SUM_DIFF || 0))} lệch · ${fmtNum((c.NO_SR || 0) + (c.NO_SS || 0))} chưa so được / ${fmtNum(total)}`
        : "Chưa đối chiếu";
      const rows = (d.items || []).filter((r) => r.status !== "MATCH").slice(0, 200);
      const ok = (d.items || []).filter((r) => r.status === "MATCH").length;
      host.innerHTML = !d.check_id ? `<div class="empty">Chưa có lượt đối chiếu nào.</div>` : `
        <table class="runs"><thead><tr><th>Model</th><th>View SingleStore</th><th>Kết quả</th><th class="num">Dòng StarRocks</th><th class="num">Dòng SingleStore</th><th>Chi tiết</th></tr></thead>
        <tbody>${rows.map((r) => {
          const v = PARITY_VI[r.status] || [r.status, "pill-rec"];
          return `<tr><td class="model">${esc(r.view_code)}</td><td class="mono muted">${esc(r.legacy_view || "")}</td>
            <td><span class="pill ${v[1]}">${esc(v[0])}</span></td>
            <td class="num">${r.sr_rows != null ? fmtNum(r.sr_rows) : "—"}</td><td class="num">${r.ss_rows != null ? fmtNum(r.ss_rows) : "—"}</td>
            <td class="muted small" style="max-width:420px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(r.detail || "")}">${esc(String(r.detail || "").slice(0, 180))}</td></tr>`;
        }).join("")}</tbody></table>
        <div class="table-foot">${fmtNum(ok)} model khớp hoàn toàn (không liệt kê) · lượt ${esc(d.check_id)}</div>`;
    } catch (e) {
      host.innerHTML = `<div class="err-box">Không tải được kết quả đối chiếu: ${esc(e.message)}</div>`;
    }
  }

  function renderPipeCards(ps) {
    const host = $("pipeCards");
    if (!host) return;
    const grps = ps.groups || {};
    const scheds = ps.schedules || [];
    const scMap = {};
    scheds.forEach((s) => { const k = s.job_type === "SOURCE_SYNC" ? "SOURCE_SYNC" : String(s.target || "").toUpperCase(); if (!scMap[k] || s.enabled === "Y") scMap[k] = s; });
    const scCounts = ps.source_sync_counts || {};
    const totalSrc = Object.values(scCounts).reduce((a, b) => a + Number(b.count || 0), 0);
    const okSrc = Number((scCounts.OK || {}).count || 0) + Number((scCounts.UNCHANGED || {}).count || 0);

    host.innerHTML = PIPE_LANES.map((lane) => {
      const g = grps[lane.key] || {};
      const sc = scMap[lane.key];
      const statsHtml = lane.isSync
        ? `<span><strong>${fmtNum(okSrc)}/${fmtNum(totalSrc)}</strong> bảng đủ dữ liệu</span><span><strong>${fmtCompact(Object.values(scCounts).reduce((a, b) => a + Number(b.rows || 0), 0))}</strong> dòng trên kho</span>`
        : `<span><strong>${fmtNum(g.total || 0)}</strong> model</span><span><strong>${fmtNum(g.reports || 0)}</strong> báo cáo · <strong>${fmtNum(g.hists || 0)}</strong> lịch sử</span><span>${fmtNum(g.pv_loops || 0)} lặp 65 tỉnh · ${fmtNum(g.incrementals || 0)} nạp bù</span>`;
      const stPill = sc && sc.last_status
        ? pill(String(sc.last_status).toUpperCase() === "OK" ? "SUCCESS" : String(sc.last_status).toUpperCase())
        : `<span class="pill pill-rec">Sẵn sàng</span>`;
      return `<div class="pipe-card">
        <div class="pipe-top">
          <div>
            <div class="pipe-title">${esc(lane.title)}</div>
            <div class="pipe-sub">${esc(lane.sub)}</div>
          </div>
          ${stPill}
        </div>
        <div class="pipe-stats">${statsHtml}</div>
        <div class="pipe-foot">
          <span class="muted"><svg class="ic" style="width:13px;height:13px;vertical-align:-2px"><use href="#i-clock"/></svg> ${esc(sc && sc.enabled === "Y" ? cronVi(sc.cron_expr) : (sc ? "Lịch đang tắt" : lane.cronDef))}</span>
          ${ps.can_run ? `<button type="button" class="btn btn-sm btn-primary" data-run-lane="${esc(lane.key)}">Chạy ngay</button>` : ""}
        </div>
        ${sc && sc.last_message ? `<div class="pipe-msg" title="${esc(sc.last_message)}">${esc(String(sc.last_message).slice(0, 120))}</div>` : ""}
      </div>`;
    }).join("");

    host.querySelectorAll("[data-run-lane]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const key = btn.getAttribute("data-run-lane");
        btn.disabled = true;
        try {
          const r = key === "SOURCE_SYNC"
            ? await api("/dg/sync/run", { method: "POST", body: {} })
            : await api("/dg/pipeline/run", { method: "POST", body: { pipeline_group: key, sync_sources: key === "ALL" } });
          if ($("pipeActionMsg")) $("pipeActionMsg").textContent = r.message || "Đã khởi chạy thành công";
          setTimeout(() => { loadPipelines(); load(); }, 1200);
        } catch (e) {
          if ($("pipeActionMsg")) $("pipeActionMsg").textContent = "Lỗi: " + e.message;
        } finally {
          btn.disabled = false;
        }
      });
    });
  }

  function renderPipeRuns(rows) {
    const host = $("pipeRunsTable");
    if (!host) return;
    if (!rows.length) {
      host.innerHTML = `<div class="empty">Chưa có lượt chạy luồng hằng ngày nào trong 7 ngày qua.</div>`;
      return;
    }
    host.innerHTML = `<table class="runs"><thead><tr><th>Luồng</th><th>Pha</th><th>Trạng thái</th><th>Bắt đầu</th><th class="num">Thời gian</th><th class="num">Thành công / Tổng</th><th class="num">Số dòng</th><th>Người kích hoạt</th><th>Ghi chú</th></tr></thead><tbody>${
      rows.slice(0, 40).map((r) => {
        const st = String(r.status || "").toUpperCase();
        const stP = st === "OK" || st === "SUCCESS" ? pill("SUCCESS") : (st === "RUNNING" ? pill("RUNNING") : pill("FAIL"));
        return `<tr>
          <td class="mono"><strong>${esc(r.pipeline_group || "")}</strong></td>
          <td>${esc(PHASE_VI[r.phase] || r.phase || "")}</td>
          <td>${stP}</td>
          <td>${fmtTime(r.started_at, true)}</td>
          <td class="num">${fmtDur(r.duration_sec)}</td>
          <td class="num">${fmtNum(r.ok_items || 0)} / ${fmtNum(r.total_items || 0)}${r.fail_items ? ` <span style="color:var(--st-crit)">(${fmtNum(r.fail_items)} lỗi)</span>` : ""}</td>
          <td class="num">${fmtCompact(r.total_rows || 0)}</td>
          <td>${esc(r.triggered_by || "SCHEDULE")}</td>
          <td style="max-width:300px;overflow:hidden;text-overflow:ellipsis" title="${esc(r.message || "")}">${esc(String(r.message || "").slice(0, 90))}</td>
        </tr>`;
      }).join("")
    }</tbody></table>`;
  }

  function renderSyncTable() {
    const host = $("syncTable");
    if (!host) return;
    let rows = S.syncItems.slice();
    if (S.syncMode) rows = rows.filter((r) => String(r.sync_mode || "").toUpperCase() === S.syncMode);
    if (S.syncStatus) rows = rows.filter((r) => String(r.last_sync_status || "PENDING").toUpperCase() === S.syncStatus);
    if (S.syncQ) rows = rows.filter((r) => String(r.table_name || "").toUpperCase().includes(S.syncQ));

    const total = rows.length;
    const totalPages = Math.max(1, Math.ceil(total / S.syncSize));
    if (S.syncPage > totalPages) S.syncPage = totalPages;
    if (S.syncPage < 1) S.syncPage = 1;
    const start = (S.syncPage - 1) * S.syncSize;
    const shown = rows.slice(start, start + S.syncSize);
    const from = total ? start + 1 : 0, to = Math.min(start + S.syncSize, total);

    host.innerHTML = shown.length ? `
      <table class="runs">
        <thead><tr><th>Bảng nguồn</th><th>Cơ chế</th><th>Cột kỳ</th><th class="num">Dòng SingleStore</th><th class="num">Dòng StarRocks</th><th>Lấy từ</th><th>Trạng thái</th><th>Chi tiết đối soát</th><th>Cập nhật</th><th class="num">Thời gian</th><th></th></tr></thead>
        <tbody>${shown.map((r) => {
          const m = String(r.sync_mode || "FULL").toUpperCase();
          const mv = SYNC_MODE_VI[m] || [m, "mute"];
          const det = r.last_detail || r.last_error || "";
          return `<tr title="${esc(det)}">
            <td class="model">${esc(r.table_name)}${r.groups ? `<div class="muted small">${esc(r.groups)}</div>` : ""}</td>
            <td><span class="tag ${mv[1]}">${esc(mv[0])}</span></td>
            <td class="mono muted">${esc(r.date_column || "—")}</td>
            <td class="num">${fmtCompact(r.ss_rows || 0)}</td>
            <td class="num">${fmtCompact(r.sr_rows || 0)}</td>
            <td class="muted">${esc(SRC_VI[r.last_source] || r.last_source || "—")}</td>
            <td>${syncPill(r.last_sync_status)}</td>
            <td class="muted small" style="max-width:340px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(String(det).slice(0, 160))}</td>
            <td>${r.last_sync_at ? fmtTime(r.last_sync_at, true) : "—"}</td>
            <td class="num">${r.last_sync_sec != null ? fmtDur(r.last_sync_sec) : "—"}</td>
            <td>${S.syncCanRun ? `<button type="button" class="btn btn-sm" data-sync-one="${esc(r.table_name)}">Đồng bộ</button>` : ""}</td>
          </tr>`;
        }).join("")}</tbody>
      </table>
      <div class="table-foot mon-pager">
        <span>Hiển thị ${fmtNum(from)}–${fmtNum(to)} / ${fmtNum(total)} bảng nguồn</span>
        <span class="mon-pg-ctrl">
          <select id="monSyncSize" class="mon-pg-sel">${[25, 50, 100].map((n) => `<option value="${n}"${n === S.syncSize ? " selected" : ""}>${n} / trang</option>`).join("")}</select>
          <button type="button" class="btn btn-sm" id="monSyncPrev"${S.syncPage <= 1 ? " disabled" : ""}>‹ Trước</button>
          <span class="mon-pg-info">Trang ${S.syncPage} / ${totalPages}</span>
          <button type="button" class="btn btn-sm" id="monSyncNext"${S.syncPage >= totalPages ? " disabled" : ""}>Sau ›</button>
        </span>
      </div>`
      : `<div class="empty">Không có bảng nguồn nào khớp bộ lọc.</div>`;

    host.querySelectorAll("[data-sync-one]").forEach((btn) => {
      btn.addEventListener("click", async (ev) => {
        ev.stopPropagation();
        const tbl = btn.getAttribute("data-sync-one");
        btn.disabled = true;
        btn.textContent = "Đang chạy…";
        try {
          const r = await api("/dg/sync/run", { method: "POST", body: { tables: [tbl] } });
          if ($("pipeActionMsg")) $("pipeActionMsg").textContent = r.message || `Đã bắt đầu đồng bộ ${tbl}`;
          setTimeout(() => loadPipelines(), 2500);
        } catch (e) {
          if ($("pipeActionMsg")) $("pipeActionMsg").textContent = "Lỗi: " + e.message;
          btn.disabled = false;
          btn.textContent = "Đồng bộ";
        }
      });
    });
    const szEl = $("monSyncSize"), pvEl = $("monSyncPrev"), nxEl = $("monSyncNext");
    if (szEl) szEl.addEventListener("change", () => { S.syncSize = +szEl.value; S.syncPage = 1; renderSyncTable(); });
    if (pvEl) pvEl.addEventListener("click", () => { if (S.syncPage > 1) { S.syncPage--; renderSyncTable(); } });
    if (nxEl) nxEl.addEventListener("click", () => { if (S.syncPage < totalPages) { S.syncPage++; renderSyncTable(); } });
  }
  async function loadSchedules() {
    const host = $("allSchedules");
    try {
      const d = await api("/dg/schedules/all");
      $("schedAllCount").textContent = String(d.items.filter((x) => x.enabled).length);
      if (!d.items.length) { host.innerHTML = `<div class="empty">Chưa có lịch chạy nào.</div>`; return; }
      host.innerHTML = `<table class="tbl"><thead><tr><th>Việc</th><th>Tên</th><th>Lịch</th><th>Lần chạy tới</th><th>Lần gần nhất</th><th>Kết quả</th><th>Người đặt</th></tr></thead><tbody>${
        d.items.map((x) => `<tr class="${x.enabled ? "" : "off"}" data-link="${esc(x.link || "")}" data-name="${esc(x.name || "")}">
          <td><span class="tag ${KIND_CLS[x.kind] || ""}">${esc(x.kind_vi)}</span></td>
          <td class="mono">${esc(x.name || "")}</td>
          <td>${x.enabled ? esc(cronVi(x.cron)) : "Đang tắt"}</td>
          <td>${x.next_run ? esc(fmtTime(x.next_run, true)) + ` <span class="muted">(${esc(untilVi(x.next_run))})</span>` : "—"}</td>
          <td>${x.last_run ? esc(fmtTime(x.last_run, true)) : "—"}</td>
          <td>${x.last_status ? pill(String(x.last_status).toUpperCase() === "OK" ? "SUCCESS" : String(x.last_status).toUpperCase()) : "—"}${x.last_message ? `<div class="muted small">${esc(String(x.last_message).slice(0, 140))}</div>` : ""}</td>
          <td>${esc(x.owner || "")}</td></tr>`).join("")}</tbody></table>`;
      host.querySelectorAll("tr[data-link]").forEach((tr) => tr.addEventListener("click", () => {
        const link = tr.getAttribute("data-link"), name = tr.getAttribute("data-name");
        if (link === "studio") { if (window.self !== window.top) window.parent.postMessage({ type: "dg-nav", page: "studio", arg: { view: name } }, location.origin); else openModel(name); }
        else if (window.self !== window.top) window.parent.postMessage({ type: "dg-nav", page: link }, location.origin);
      }));
    } catch (e) { host.innerHTML = `<div class="err-box">Không tải được lịch chạy: ${esc(e.message)}</div>`; }
  }
  function cronVi(c) {
    const p = String(c || "").split(/\s+/);
    if (p.length === 5 && /^\d+$/.test(p[0]) && /^\d+$/.test(p[1]) && p[2] === "*" && p[3] === "*") return (p[4] === "*" ? "Hằng ngày " : p[4] === "1-5" ? "Thứ 2–6 " : "") + String(p[1]).padStart(2, "0") + ":" + String(p[0]).padStart(2, "0");
    return "Cron " + (c || "");
  }
  function untilVi(iso) {
    const m = Math.round((new Date(String(iso).replace(" ", "T")).getTime() - Date.now()) / 60000);
    if (m < 60) return "còn " + Math.max(1, m) + " phút";
    if (m < 1440) return "còn " + Math.round(m / 60) + " giờ";
    return "còn " + Math.round(m / 1440) + " ngày";
  }
  function stopAuto() { clearInterval(S.timer); S.timer = null; }
  function startAuto() {
    stopAuto();
    if (S.auto) S.timer = setInterval(() => { if (!document.hidden) load(); }, 15000);
  }

  function wire() {
    document.querySelectorAll("#segRange button").forEach((b) => b.addEventListener("click", () => {
      document.querySelectorAll("#segRange button").forEach((x) => x.classList.toggle("active", x === b));
      S.hours = parseInt(b.getAttribute("data-h"), 10);
      try { localStorage.setItem("dg_monitor_hours", String(S.hours)); } catch { /* ignore */ }
      load();
    }));
    document.querySelectorAll("#segGantt button").forEach((b) => b.addEventListener("click", () => {
      document.querySelectorAll("#segGantt button").forEach((x) => x.classList.toggle("active", x === b));
      S.ganttMode = b.getAttribute("data-m"); renderGantt();
    }));
    document.querySelectorAll("#segStatus button").forEach((b) => b.addEventListener("click", () => {
      document.querySelectorAll("#segStatus button").forEach((x) => x.classList.toggle("active", x === b));
      S.status = b.getAttribute("data-s"); renderRuns();
    }));
    let tq;
    $("inpSearch").addEventListener("input", () => { clearTimeout(tq); tq = setTimeout(() => { S.q = $("inpSearch").value.trim().toUpperCase(); renderRuns(); }, 200); });
    $("chkAuto").addEventListener("change", () => { S.auto = $("chkAuto").checked; startAuto(); });
    $("btnRefresh").addEventListener("click", () => { load(); if (S.tab === "schedules") loadSchedules(); if (S.tab === "pipelines") loadPipelines(); });
    document.querySelectorAll("#mtabs button").forEach((b) => b.addEventListener("click", () => showTab(b.getAttribute("data-t"))));
    document.querySelectorAll("#segSyncMode button").forEach((b) => b.addEventListener("click", () => {
      document.querySelectorAll("#segSyncMode button").forEach((x) => x.classList.toggle("active", x === b));
      S.syncMode = b.getAttribute("data-m"); S.syncPage = 1; renderSyncTable();
    }));
    document.querySelectorAll("#segSyncSt button").forEach((b) => b.addEventListener("click", () => {
      document.querySelectorAll("#segSyncSt button").forEach((x) => x.classList.toggle("active", x === b));
      S.syncStatus = b.getAttribute("data-s"); S.syncPage = 1; renderSyncTable();
    }));
    let tsq;
    if ($("inpSyncSearch")) $("inpSyncSearch").addEventListener("input", () => { clearTimeout(tsq); tsq = setTimeout(() => { S.syncQ = $("inpSyncSearch").value.trim().toUpperCase(); S.syncPage = 1; renderSyncTable(); }, 180); });
    if ($("btnSyncAllSources")) $("btnSyncAllSources").addEventListener("click", async () => {
      $("btnSyncAllSources").disabled = true;
      try {
        const r = await api("/dg/sync/run", { method: "POST", body: {} });
        if ($("pipeActionMsg")) $("pipeActionMsg").textContent = r.message || "Đã bắt đầu đồng bộ tất cả bảng nguồn";
        setTimeout(() => loadPipelines(), 2000);
      } catch (e) {
        if ($("pipeActionMsg")) $("pipeActionMsg").textContent = "Lỗi: " + e.message;
      } finally {
        $("btnSyncAllSources").disabled = false;
      }
    });
    if ($("btnParityRun")) $("btnParityRun").addEventListener("click", async () => {
      $("btnParityRun").disabled = true;
      try {
        const r = await api("/dg/pipeline/parity/run", { method: "POST", body: {} });
        if ($("pipeActionMsg")) $("pipeActionMsg").textContent = r.message || "Đã bắt đầu đối chiếu";
        setTimeout(() => loadParity(), 20000);
      } catch (e) {
        if ($("pipeActionMsg")) $("pipeActionMsg").textContent = "Lỗi: " + e.message;
      } finally {
        $("btnParityRun").disabled = false;
      }
    });
    $("btnDrwClose").addEventListener("click", closeDrawer);
    $("drawerBackdrop").addEventListener("click", closeDrawer);
    if (window.self !== window.top) {
      document.body.classList.add("monitor-embedded");
      const lnk = $("lnkStudio");
      if (lnk) lnk.addEventListener("click", (e) => {
        e.preventDefault();
        window.parent.postMessage({ type: "dg-nav", page: "studio" }, window.location.origin);
      });
    }
    window.addEventListener("keydown", (e) => { if (e.key === "Escape") closeDrawer(); });
    window.addEventListener("message", (ev) => {
      if (ev.origin !== window.location.origin) return;
      const d = ev.data;
      if (d && d.type === "dg-theme") {
        const isDark = d.theme === "dark";
        document.documentElement.classList.toggle("dark", isDark);
        syncThemeColors(isDark);
        if (S.overview) { renderThroughput(S.overview); renderGantt(); renderSlowest(S.overview); renderHealth(S.overview); }
        if (S.drawerVc && $("drwChart") && S.drawerRuns) drawDuration($("drwChart"), S.drawerRuns);
      }
    });
    let tr;
    window.addEventListener("resize", () => { clearTimeout(tr); tr = setTimeout(() => { if (S.overview) { renderThroughput(S.overview); renderGantt(); renderSlowest(S.overview); } }, 150); });
  }

  async function boot() {
    S.token = initToken();
    try { const h = parseInt(localStorage.getItem("dg_monitor_hours"), 10); if ([1, 6, 24, 168].includes(h)) S.hours = h; } catch { /* ignore */ }
    document.querySelectorAll("#segRange button").forEach((x) => x.classList.toggle("active", parseInt(x.getAttribute("data-h"), 10) === S.hours));
    wire();
    if (!S.token) { authFail("Chưa có phiên làm việc."); return; }
    try {
      const me = await api("/me");
      $("userChip").textContent = `${me.user} · ${me.role || "?"}`;
    } catch { return; }
    const qv = new URLSearchParams(location.search).get("view");
    let t0 = "overview";
    try { t0 = localStorage.getItem("dg_monitor_tab") || "overview"; } catch { /* ignore */ }
    showTab(["overview", "pipelines", "runs", "schedules", "health"].includes(t0) ? t0 : "overview");
    await load();
    api("/dg/schedules/all").then((d) => { $("schedAllCount").textContent = String(d.items.filter((x) => x.enabled).length); }).catch(() => { });
    api("/dg/sync/tables").then((d) => { if ($("syncSrcCount")) $("syncSrcCount").textContent = String((d.summary && d.summary.total) || ""); }).catch(() => { });
    startAuto();
    if (qv) openModel(qv.toUpperCase());
  }
  document.addEventListener("DOMContentLoaded", boot);
})();
