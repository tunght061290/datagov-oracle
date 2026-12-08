/* DataGov workspace — hướng dẫn sử dụng từng màn hình (2026-11-26, theo mẫu Data Platform: ngăn trợ giúp + tour từng bước).
 * Nội dung: dg-ws-help-content.js (window.DG_HELP). Mở bằng: nút "Hướng dẫn" cạnh tiêu đề trang (pageHead), nút "?" trên
 * thanh đầu, phím F1 (kể cả khi con trỏ đang ở SQL Workspace / trình soạn model / giám sát, các trang nhúng cùng nguồn).
 * window.dgWsHelp = { open(key?), close(), tour(key?), index(), headButton(), keyNow() } */
(function () {
  "use strict";
  var H = window.DG_HELP;
  if (!H || window.dgWsHelp) return;
  var ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M9.6 9.3a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2.3-2.4 3.6"/><path d="M12 17h.01"/></svg>';
  var PLAY = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 5l12 7-12 7z"/></svg>';
  var GROUPS = [
    ["Bắt đầu", ["general", "home", "inbox"]],
    ["Quản trị dữ liệu", ["explore", "asset", "glossary", "bulkcols", "harvest", "lineage", "quality", "security"]],
    ["Khai thác & Vận hành", ["sqlws", "studio", "studio.editor", "vars", "monitor"]],
    ["Quản trị hệ thống", ["admin.users", "admin.roles", "admin.org", "admin.policy", "admin.audit"]]
  ];
  // the page a help key belongs to, to open it from "Xem thêm"
  var GO = { home: ["home"], inbox: ["inbox"], explore: ["explore"], glossary: ["glossary"], bulkcols: ["bulkcols"], harvest: ["harvest"],
    lineage: ["lineage"], quality: ["quality"], security: ["security"], sqlws: ["sqlws"], studio: ["studio"], vars: ["vars"], monitor: ["monitor"],
    "admin.users": ["admin", "users"], "admin.roles": ["admin", "roles"], "admin.org": ["admin", "org"], "admin.policy": ["admin", "policy"], "admin.audit": ["admin", "audit"] };

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined && text !== null) e.textContent = String(text); return e; }
  function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
  function md(s) {   // the subset used by the content: **bold**, `code`
    return esc(s).replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
  }
  function rich(tag, cls, s) { var e = el(tag, cls); e.innerHTML = md(s); return e; }
  function wsOn() { return document.body.classList.contains("dg-ws-on"); }

  // ------------------------------------------------------------------ which screen is on
  function keyNow() {
    if (!wsOn()) return "general";
    var ws = window.dgWorkspace;
    var pg = ws && ws.page ? ws.page() : "home";
    if (pg === "admin" || pg === "people" || pg === "audit") {
      var on = document.querySelector("#dgWs .x-admin-i.on");
      var sec = on && on.getAttribute("data-sec");
      return "admin." + (sec || (pg === "audit" ? "audit" : "users"));
    }
    if (pg === "studio") return ws.state && ws.state.studioView ? "studio.editor" : "studio";
    return H.pages[pg] ? pg : "general";
  }

  // ------------------------------------------------------------------ drawer
  var D = null, cur = null;
  function drawer() {
    if (D && document.body.contains(D.root)) return D;
    var root = el("aside", "ws-help");
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-label", "Hướng dẫn sử dụng");
    var head = el("div", "ws-help-h");
    var ic = el("span", "ws-help-ic");
    ic.innerHTML = ICON;
    head.appendChild(ic);
    var tt = el("div", "ws-help-tt");
    var title = el("div", "t");
    var sub = el("div", "s");
    tt.appendChild(title);
    tt.appendChild(sub);
    head.appendChild(tt);
    var wide = el("button", "ws-help-x", "⇔");
    wide.type = "button";
    wide.title = "Mở rộng / thu nhỏ";
    wide.addEventListener("click", function () { root.classList.toggle("wide"); });
    head.appendChild(wide);
    var x = el("button", "ws-help-x", "×");
    x.type = "button";
    x.title = "Đóng (Esc)";
    x.setAttribute("aria-label", "Đóng");
    x.addEventListener("click", close);
    head.appendChild(x);
    root.appendChild(head);
    var bar = el("div", "ws-help-bar");
    root.appendChild(bar);
    var body = el("div", "ws-help-b");
    root.appendChild(body);
    document.body.appendChild(root);
    D = { root: root, title: title, sub: sub, bar: bar, body: body };
    return D;
  }
  function barBtn(d, text, fn, pri, icon) {
    var b = el("button", "ws-help-bb" + (pri ? " pri" : ""));
    b.type = "button";
    if (icon) { var i = el("span", "i"); i.innerHTML = icon; b.appendChild(i); }
    b.appendChild(el("span", null, text));
    b.addEventListener("click", fn);
    d.bar.appendChild(b);
    return b;
  }
  function section(body, title) {
    var s = el("section", "ws-help-sec");
    s.appendChild(el("h4", null, title));
    body.appendChild(s);
    return s;
  }
  function list(host, items, ordered) {
    var l = el(ordered ? "ol" : "ul");
    items.forEach(function (x) { l.appendChild(rich("li", null, x)); });
    host.appendChild(l);
  }
  function open(key) {
    key = key && H.pages[key] ? key : keyNow();
    var p = H.pages[key];
    var d = drawer();
    cur = key;
    d.root.classList.add("open");
    d.title.textContent = p.title;
    d.sub.textContent = p.menu;
    d.bar.innerHTML = "";
    if (p.tour && p.tour.length && key === keyNow()) barBtn(d, "Xem hướng dẫn từng bước", function () { tour(key); }, true, PLAY);
    barBtn(d, "Tất cả hướng dẫn", index);
    barBtn(d, "Bản in / PDF", printAll);
    var b = d.body;
    b.innerHTML = "";
    b.scrollTop = 0;
    b.appendChild(rich("p", "ws-help-lead", p.purpose));
    if (p.who && p.who.length) list(section(b, "Ai dùng được"), p.who);
    if (p.layout && p.layout.length) list(section(b, "Bố cục màn hình"), p.layout);
    if (p.flows && p.flows.length) {
      var fs = section(b, "Các thao tác");
      p.flows.forEach(function (f, i) {
        var det = el("details", "ws-help-flow");
        if (i === 0) det.open = true;
        det.appendChild(el("summary", null, f.t));
        list(det, f.s, true);
        fs.appendChild(det);
      });
    }
    if (p.tips && p.tips.length) list(section(b, "Mẹo"), p.tips);
    if (p.related && p.related.length) {
      var rs = section(b, "Xem thêm");
      var w = el("div", "ws-help-rel");
      p.related.forEach(function (k) {
        if (!H.pages[k]) return;
        var a = el("button", "ws-help-chip", H.pages[k].title);
        a.type = "button";
        a.addEventListener("click", function () { open(k); });
        w.appendChild(a);
      });
      rs.appendChild(w);
    }
    var go = GO[key];
    if (go && key !== keyNow() && wsOn() && window.dgWorkspace) {
      var gb = el("button", "ws-help-go", "Mở màn hình " + p.title.replace(/^.*— /, "") + " →");
      gb.type = "button";
      gb.addEventListener("click", function () { close(); window.dgWorkspace.go(go[0], go[1]); });
      b.appendChild(gb);
    }
    seen(key);
  }
  function index() {
    var d = drawer();
    cur = "__index__";
    d.root.classList.add("open");
    d.title.textContent = "Tất cả hướng dẫn";
    d.sub.textContent = "Hướng dẫn sử dụng từng màn hình của DataGov";
    d.bar.innerHTML = "";
    barBtn(d, "Màn hình hiện tại", function () { open(keyNow()); }, true);
    barBtn(d, "Bản in / PDF", printAll);
    var b = d.body;
    b.innerHTML = "";
    var q = el("input", "ws-help-q");
    q.type = "search";
    q.placeholder = "Tìm trong hướng dẫn… (ví dụ: duyệt, che, excel)";
    b.appendChild(q);
    var host = el("div");
    b.appendChild(host);
    var fold = function (s) { return String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase(); };
    var paint = function () {
      host.innerHTML = "";
      var words = fold(q.value.trim()).split(/\s+/).filter(Boolean);   // every word must appear (any order)
      GROUPS.forEach(function (g) {
        var keys = g[1].filter(function (k) {
          if (!H.pages[k]) return false;
          var txt = fold(JSON.stringify(H.pages[k]));
          return words.every(function (w) { return txt.indexOf(w) >= 0; });
        });
        if (!keys.length) return;
        var s = section(host, g[0]);
        keys.forEach(function (k) {
          var p = H.pages[k];
          var r = el("button", "ws-help-row" + (k === keyNow() ? " on" : ""));
          r.type = "button";
          r.appendChild(el("div", "t", p.title));
          r.appendChild(el("div", "s", p.purpose.replace(/\*\*|`/g, "").slice(0, 140) + (p.purpose.length > 140 ? "…" : "")));
          r.addEventListener("click", function () { open(k); });
          s.appendChild(r);
        });
      });
      if (!host.children.length) host.appendChild(el("p", "ws-help-lead", "Không có hướng dẫn nào khớp."));
    };
    q.addEventListener("input", paint);
    paint();
    setTimeout(function () { q.focus(); }, 30);
  }
  function close() {
    if (D) D.root.classList.remove("open");
    cur = null;
  }
  function toggle() { if (D && D.root.classList.contains("open")) close(); else open(); }

  // ------------------------------------------------------------------ printable guide (Ctrl+P -> PDF)
  function printAll() {
    var w = window.open("", "_blank");
    if (!w) return;
    var html = ['<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><title>Hướng dẫn sử dụng DataGov</title><style>',
      "body{font:14px/1.6 'Segoe UI',Arial,sans-serif;color:#0f172a;max-width:860px;margin:32px auto;padding:0 24px}",
      "h1{font-size:26px;margin:0 0 4px}h2{font-size:20px;margin:36px 0 2px;padding-top:16px;border-top:2px solid #0b5fae;page-break-before:auto}",
      "h3{font-size:15px;margin:16px 0 4px;color:#0b5fae}.m{color:#64748b;font-size:12.5px;margin-bottom:8px}code{background:#f1f5f9;padding:0 4px;border-radius:4px}",
      "li{margin:3px 0}.toc a{color:#0b5fae;text-decoration:none}.bar{position:sticky;top:0;background:#fff;padding:8px 0;text-align:right}",
      "button{font:inherit;padding:6px 14px;border:1px solid #0b5fae;background:#0b5fae;color:#fff;border-radius:8px;cursor:pointer}@media print{.bar{display:none}h2{page-break-before:always}}",
      '</style></head><body><div class="bar"><button onclick="print()">In / Lưu PDF</button></div>',
      "<h1>Hướng dẫn sử dụng DataGov</h1><div class=\"m\">Phiên bản " + esc(H.version) + " · mỗi màn hình: mục đích, ai dùng được, bố cục, các thao tác, mẹo</div><ol class=\"toc\">"];
    H.order.forEach(function (k, i) { html.push('<li><a href="#h' + i + '">' + esc(H.pages[k].title) + "</a></li>"); });
    html.push("</ol>");
    H.order.forEach(function (k, i) {
      var p = H.pages[k];
      html.push('<h2 id="h' + i + '">' + esc(p.title) + '</h2><div class="m">' + esc(p.menu) + "</div><p>" + md(p.purpose) + "</p>");
      var ul = function (t, items, ol) { if (items && items.length) html.push("<h3>" + t + "</h3><" + (ol ? "ol" : "ul") + ">" + items.map(function (x) { return "<li>" + md(x) + "</li>"; }).join("") + "</" + (ol ? "ol" : "ul") + ">"); };
      ul("Ai dùng được", p.who);
      ul("Bố cục màn hình", p.layout);
      (p.flows || []).forEach(function (f) { ul(esc(f.t), f.s, true); });
      ul("Mẹo", p.tips);
    });
    html.push("</body></html>");
    w.document.open();
    w.document.write(html.join(""));
    w.document.close();
  }

  // ------------------------------------------------------------------ step-by-step tour
  var T = null;
  function find(sel) {
    var parts = String(sel || "").split(",");
    for (var i = 0; i < parts.length; i++) {
      var s = parts[i].trim();
      if (!s) continue;
      var nodes;
      try { nodes = document.querySelectorAll(s); } catch (e) { continue; }
      for (var j = 0; j < nodes.length; j++) {
        var r = nodes[j].getBoundingClientRect();
        if (r.width > 4 && r.height > 4 && nodes[j].offsetParent !== null) return nodes[j];
      }
    }
    return null;
  }
  function tour(key) {
    key = key || keyNow();
    var p = H.pages[key];
    var steps = (p && p.tour || []).filter(function (s) { return find(s.sel); });
    if (!steps.length) { open(key); return; }
    close();
    endTour();
    var hole = el("div", "ws-tour-hole");
    var pop = el("div", "ws-tour-pop");
    pop.setAttribute("role", "dialog");
    document.body.appendChild(hole);
    document.body.appendChild(pop);
    T = { steps: steps, i: 0, hole: hole, pop: pop, key: key, onMove: function () { place(); } };
    window.addEventListener("resize", T.onMove);
    window.addEventListener("scroll", T.onMove, true);
    show();
  }
  function show() {
    var s = T.steps[T.i];
    var target = find(s.sel);
    if (!target) { if (T.i < T.steps.length - 1) { T.i++; show(); } else endTour(); return; }
    target.scrollIntoView({ block: "nearest", inline: "nearest" });
    T.target = target;
    var pop = T.pop;
    pop.innerHTML = "";
    pop.appendChild(el("div", "n", "Bước " + (T.i + 1) + " / " + T.steps.length));
    pop.appendChild(el("div", "t", s.t));
    pop.appendChild(rich("div", "b", s.b));
    var acts = el("div", "a");
    var skip = el("button", "lnk", "Bỏ qua");
    skip.type = "button";
    skip.addEventListener("click", endTour);
    acts.appendChild(skip);
    acts.appendChild(el("span", "sp"));
    if (T.i > 0) {
      var back = el("button", null, "Quay lại");
      back.type = "button";
      back.addEventListener("click", function () { T.i--; show(); });
      acts.appendChild(back);
    }
    var last = T.i === T.steps.length - 1;
    var next = el("button", "pri", last ? "Xong" : "Tiếp");
    next.type = "button";
    next.addEventListener("click", function () { if (last) { var k = T.key; endTour(); open(k); } else { T.i++; show(); } });
    acts.appendChild(next);
    pop.appendChild(acts);
    place();
    setTimeout(function () { next.focus(); }, 30);
  }
  function place() {
    if (!T || !T.target) return;
    var r = T.target.getBoundingClientRect(), pad = 6;
    var h = T.hole.style;
    h.left = (r.left - pad) + "px";
    h.top = (r.top - pad) + "px";
    h.width = (r.width + pad * 2) + "px";
    h.height = (r.height + pad * 2) + "px";
    var pw = T.pop.offsetWidth || 340, ph = T.pop.offsetHeight || 160, vw = window.innerWidth, vh = window.innerHeight;
    var left, top;
    if (r.right + 16 + pw < vw) { left = r.right + 16; top = r.top; }                 // right of the target
    else if (r.bottom + 16 + ph < vh) { left = r.left; top = r.bottom + 16; }         // below
    else if (r.top - 16 - ph > 0) { left = r.left; top = r.top - 16 - ph; }           // above
    else { left = vw - pw - 24; top = 24; }
    T.pop.style.left = Math.max(12, Math.min(left, vw - pw - 12)) + "px";
    T.pop.style.top = Math.max(12, Math.min(top, vh - ph - 12)) + "px";
  }
  function endTour() {
    if (!T) return;
    window.removeEventListener("resize", T.onMove);
    window.removeEventListener("scroll", T.onMove, true);
    T.hole.remove();
    T.pop.remove();
    T = null;
  }

  // ------------------------------------------------------------------ entry points
  function headButton() {
    var b = el("button", "ws-help-btn icon-only");
    b.type = "button";
    b.title = "Hướng dẫn sử dụng màn hình này (F1)";
    b.setAttribute("aria-label", "Hướng dẫn sử dụng màn hình này");
    var i = el("span", "i");
    i.innerHTML = ICON;
    b.appendChild(i);
    b.addEventListener("click", function (e) { e.stopPropagation(); open(); });
    return b;
  }
  var SEEN = "dgWsHelpSeen";
  function seen(key) {
    try { var o = JSON.parse(localStorage.getItem(SEEN) || "{}"); o[key] = 1; localStorage.setItem(SEEN, JSON.stringify(o)); } catch (e) { /* private mode */ }
  }
  function onKey(e) {
    if (e.key === "F1") {
      e.preventDefault();
      if (wsOn()) toggle();
      return;
    }
    if (e.key === "Escape") {
      if (T) { endTour(); e.stopPropagation(); }
      else if (D && D.root.classList.contains("open")) { close(); e.stopPropagation(); }
    }
  }
  document.addEventListener("keydown", onKey, true);
  // F1 inside the embedded pages (SQL Workspace, model editor, monitor): same origin, so listen there too
  setInterval(function () {
    document.querySelectorAll("iframe").forEach(function (f) {
      try {
        var w = f.contentWindow;
        if (!w || !w.document || w.__dgHelpKey) return;
        w.__dgHelpKey = 1;
        w.document.addEventListener("keydown", function (e) { if (e.key === "F1") { e.preventDefault(); if (wsOn()) toggle(); } }, true);
      } catch (e) { /* another origin */ }
    });
  }, 2000);
  // the header "?" opens the guide of the screen on view while the workspace is shown (the classic screens keep their modal)
  document.addEventListener("click", function (e) {
    var b = e.target && e.target.closest && e.target.closest("#dgHeaderGuideBtn");
    if (!b || !wsOn()) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    toggle();
  }, true);
  // moving to another screen with the drawer open: show that screen's guide (it would describe the previous one)
  window.addEventListener("hashchange", function () {
    if (D && D.root.classList.contains("open") && cur && cur !== "__index__" && cur !== keyNow()) open(keyNow());
  });
  // one-time hint
  setTimeout(function hint() {
    if (!wsOn()) { setTimeout(hint, 3000); return; }
    try { if (localStorage.getItem("dgWsHelpHint")) return; localStorage.setItem("dgWsHelpHint", "1"); } catch (e) { return; }
    var k = window.dgWsKit;
    if (k && k.toast) k.toast("info", "Mỗi màn hình đều có hướng dẫn", "Bấm \"Hướng dẫn\" cạnh tiêu đề trang, nút ? trên thanh đầu hoặc nhấn F1.");
  }, 4000);

  window.dgWsHelp = { open: open, close: close, tour: tour, index: index, headButton: headButton, keyNow: keyNow, printAll: printAll };
})();
