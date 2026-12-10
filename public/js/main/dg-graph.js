/* DgGraph (2026-11-26): small lineage graph renderer shared by the Lineage page and the transform screen's "Phả hệ".
 * Layered left -> right (sources left, the selected node in the middle, consumers right), crossings reduced with
 * barycenter sweeps; pan (drag), zoom (wheel / buttons), fit; hovering a node lights up everything connected to it
 * and fades the rest; column mode draws each node's columns and column-to-column edges. Plain SVG, no dependency.
 *   var g = DgGraph.mount(host, { nodes, edges, onSelect, onOpen, onMore });   g.fit(); g.destroy();
 *   node: { id, label, sub, kind: table|source|calcmap|model|report|draft|more, side: center|up|down, level, columns: [{name, sub}] }
 *   edge: { from, to, fromCol, toCol, style: direct|expression } */
(function () {
  "use strict";
  if (window.DgGraph) return;
  var NS = "http://www.w3.org/2000/svg";
  var CSS = [
    ".dgg{position:relative;width:100%;height:100%;min-height:320px;overflow:hidden;border-radius:10px;cursor:grab;user-select:none;",
    "background-color:#fbfcfe;background-image:radial-gradient(#d9e0ea 1px,transparent 1px);background-size:18px 18px}",
    ".dgg.drag{cursor:grabbing}",
    "html.dark .dgg{background-color:#0b1220;background-image:radial-gradient(#1f2b42 1px,transparent 1px)}",
    ".dgg svg{display:block;width:100%;height:100%}",
    ".dgg .n{cursor:pointer;transition:opacity .12s}",
    ".dgg .n .box{fill:#fff;stroke:#cbd5e1;stroke-width:1.3}",
    ".dgg .n:hover .box{stroke:#2563eb;stroke-width:1.8}",
    ".dgg .n.up .box{fill:#eef2ff;stroke:#a5b4fc}",
    ".dgg .n.down .box{fill:#ecfdf5;stroke:#6ee7b7}",
    ".dgg .n.center .box{fill:#fffbeb;stroke:#f59e0b;stroke-width:2.2}",
    ".dgg .n.more .box{fill:#f8fafc;stroke:#94a3b8;stroke-dasharray:5 4}",
    ".dgg .n.sel .box{stroke:#2563eb;stroke-width:2.4}",
    ".dgg .n .ic{fill:#fff;stroke:none}",
    ".dgg .n.up .ic{fill:#e0e7ff}.dgg .n.down .ic{fill:#d1fae5}.dgg .n.center .ic{fill:#fef3c7}",
    ".dgg .n .icp{fill:none;stroke:#475569;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}",
    ".dgg .n.up .icp{stroke:#4338ca}.dgg .n.down .icp{stroke:#047857}.dgg .n.center .icp{stroke:#b45309}",
    ".dgg .t1{font:600 12.5px 'Segoe UI',system-ui,sans-serif;fill:#0f172a}",
    ".dgg .t2{font:11px 'Segoe UI',system-ui,sans-serif;fill:#64748b}",
    ".dgg .n.more .t1{fill:#475569;font-weight:600}",
    ".dgg .sep{stroke:#e2e8f0;stroke-width:1}",
    ".dgg .col{cursor:default}",
    ".dgg .col text{font:11.5px Consolas,'Cascadia Code',monospace;fill:#334155}",
    ".dgg .col .cs{font:10.5px 'Segoe UI',sans-serif;fill:#94a3b8}",
    ".dgg .col rect{fill:transparent}",
    ".dgg .col.hl rect{fill:#dbeafe}.dgg .col.hl text{fill:#1d4ed8;font-weight:600}",
    ".dgg .e{fill:none;stroke:#94a3b8;stroke-width:1.3;opacity:.6;transition:opacity .15s,stroke .15s}",
    ".dgg.dense .e{opacity:.2}",
    ".dgg .t3{font:650 11px 'Segoe UI',system-ui,sans-serif;fill:#334155}",
    "html.dark .dgg .t3{fill:#cbd5e1}",
    ".dgg .e.expression{stroke:#a78bfa;stroke-dasharray:5 4}",
    ".dgg .e.hl,.dgg.dense .e.hl{stroke:#2563eb;stroke-width:2.2;opacity:1}",
    ".dgg .ah{fill:#94a3b8}.dgg .ahl{fill:#2563eb}",
    ".dgg.focus .n:not(.on){opacity:.18}.dgg.focus .e:not(.hl){opacity:.08}",
    ".dgg.cfocus .e:not(.hl){opacity:.1}",
    ".dgg-ctl{position:absolute;right:12px;bottom:12px;display:flex;flex-direction:column;gap:2px;background:#fff;border:1px solid #dbe3ee;border-radius:8px;box-shadow:0 4px 14px rgba(15,23,42,.1);overflow:hidden;z-index:2}",
    ".dgg-ctl button{min-width:42px;height:30px;padding:0 6px;border:0;background:#fff;cursor:pointer;color:#334155;font:600 14px 'Segoe UI',sans-serif}",
    ".dgg-ctl button.pct{font:600 11px Consolas,monospace;color:#475569;border-top:1px solid #edf2f7;border-bottom:1px solid #edf2f7}",
    ".dgg-ctl button:hover{background:#eff6ff;color:#1d4ed8}",
    "html.dark .dgg .n .box{fill:#131c2e;stroke:#334155}html.dark .dgg .t1{fill:#f1f5f9}html.dark .dgg .t2{fill:#94a3b8}html.dark .dgg .col text{fill:#cbd5e1}",
    "html.dark .dgg .n .ic{fill:#1e293b}html.dark .dgg .n.up .ic{fill:#312e81}html.dark .dgg .n.down .ic{fill:#064e3b}html.dark .dgg .n.center .ic{fill:#78350f}",
    "html.dark .dgg .n .icp{stroke:#cbd5e1}html.dark .dgg .n.up .icp{stroke:#a5b4fc}html.dark .dgg .n.down .icp{stroke:#6ee7b7}html.dark .dgg .n.center .icp{stroke:#fcd34d}",
    "html.dark .dgg .n.up .box{fill:#1e1b4b;stroke:#4f46e5}html.dark .dgg .n.down .box{fill:#052e2b;stroke:#059669}html.dark .dgg .n.center .box{fill:#422006;stroke:#d97706}",
    "html.dark .dgg-ctl,html.dark .dgg-ctl button{background:#0f172a;color:#cbd5e1;border-color:#334155}html.dark .dgg-ctl button.pct{border-color:#1e293b;color:#94a3b8}"
  ].join("");
  var ICON = {
    table: '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M4 10h16M10 10v9"/>',
    source: '<ellipse cx="12" cy="6" rx="7" ry="2.6"/><path d="M5 6v12c0 1.4 3.1 2.6 7 2.6s7-1.2 7-2.6V6M5 12c0 1.4 3.1 2.6 7 2.6s7-1.2 7-2.6"/>',
    calcmap: '<path d="M4 7h10M4 12h16M4 17h7"/><circle cx="17" cy="7" r="2"/><circle cx="14" cy="17" r="2"/>',
    model: '<circle cx="6" cy="6" r="2"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="9" r="2"/><path d="M6 8v8M8 6.5c5 0 8 .5 9 1.5M18 11c0 4-6 4-11 6"/>',
    report: '<path d="M5 20V10M12 20V4M19 20v-7"/>',
    draft: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
    more: '<circle cx="6" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="18" cy="12" r="1.4"/>'
  };
  var W = 316, HB = 60, ROW = 22, HEAD = 48, GX = 136, GY = 24, MAXCOLS = 14;

  function mk(tag, attrs, parent) {
    var e = document.createElementNS(NS, tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (parent) parent.appendChild(e);
    return e;
  }
  function clip(s, n) { s = String(s == null ? "" : s); return s.length > n ? s.slice(0, n - 1) + "…" : s; }
  // keep both ends of long table names (DM_SPUT_COE_P…_GH_NO_TC): the distinguishing suffix stays visible
  function cu(ch) {
    if ("MWQGOĐÂÊÔƠƯ".indexOf(ch) >= 0) return 1.18;
    if (ch >= "A" && ch <= "Z") return 0.98;
    if ("mw".indexOf(ch) >= 0) return 1.0;
    if ("ijlft1I|!.,:;".indexOf(ch) >= 0) return 0.48;
    return 0.72;
  }
  function mid(s, maxU) {
    s = String(s == null ? "" : s);
    var total = 0, i;
    for (i = 0; i < s.length; i++) total += cu(s.charAt(i));
    if (total <= maxU) return s;
    var budget = maxU - 1.1, tailT = budget * 0.42, headT = budget - tailT, h = "", hu = 0, tl = "", tu = 0;
    for (i = 0; i < s.length; i++) { var w = cu(s.charAt(i)); if (hu + w > headT) break; h += s.charAt(i); hu += w; }
    for (i = s.length - 1; i >= 0; i--) { var w2 = cu(s.charAt(i)); if (tu + w2 > tailT) break; tl = s.charAt(i) + tl; tu += w2; }
    return h + "…" + tl;
  }

  function mount(host, opts) {
    if (!document.getElementById("dgGraphCss")) { var st = document.createElement("style"); st.id = "dgGraphCss"; st.textContent = CSS; document.head.appendChild(st); }
    host.innerHTML = "";
    var wrap = document.createElement("div");
    wrap.className = "dgg";
    host.appendChild(wrap);
    var nodes = opts.nodes || [], edges = (opts.edges || []).slice();
    var byId = {};
    nodes.forEach(function (n) { byId[n.id] = n; });
    edges = edges.filter(function (e) { return byId[e.from] && byId[e.to]; });
    var lay = layoutWith(byId, nodes, edges);
    if (edges.length > 45 && !nodes.some(function (n) { return n.columns; })) wrap.classList.add("dense");
    var svg = mk("svg", { "aria-label": "Sơ đồ dòng chảy dữ liệu" }, null);
    var defs = mk("defs", null, svg);
    defs.innerHTML = '<clipPath id="dggClip" clipPathUnits="userSpaceOnUse"><rect x="0" y="0" width="' + (W - 10) + '" height="1200"/></clipPath>'
      + '<marker id="dggA" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" class="ah"/></marker>'
      + '<marker id="dggAh" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" class="ahl"/></marker>';
    var vp = mk("g", null, svg);
    var gE = mk("g", null, vp), gN = mk("g", null, vp);
    // O(C) column-offset lookup table instead of O(E*C) findIndex per edge
    var colYMap = {};
    nodes.forEach(function (n) {
      if (!n.columns || !n.columns.length) return;
      var m = {};
      for (var ci = 0; ci < n.columns.length; ci++) {
        m[n.columns[ci].name] = ci < MAXCOLS ? (HEAD + ci * ROW + ROW / 2) : (HEAD - 10);
      }
      colYMap[n.id] = m;
    });
    var colY = function (nId, col) {
      var m = colYMap[nId];
      return (m && col in m) ? m[col] : (HEAD - 10);
    };
    var edgeEls = [];
    edges.forEach(function (e) {
      var a = lay.pos[e.from], b = lay.pos[e.to];
      var y1 = a.y + (e.fromCol ? colY(e.from, e.fromCol) : a.h / 2), y2 = b.y + (e.toCol ? colY(e.to, e.toCol) : b.h / 2);
      var x1 = a.x + W, x2 = b.x, mx = (x1 + x2) / 2;
      var p = mk("path", { d: "M" + x1 + "," + y1 + " C" + mx + "," + y1 + " " + mx + "," + y2 + " " + (x2 - 2) + "," + y2,
        class: "e " + (e.style || ""), "marker-end": "url(#dggA)" }, gE);
      p._e = e;
      edgeEls.push(p);
    });
    var nodeEls = {};
    var sel = null;
    nodes.forEach(function (n) {
      var p = lay.pos[n.id];
      var g = mk("g", { class: "n " + (n.side || "") + (n.kind === "more" ? " more" : ""), transform: "translate(" + p.x + "," + p.y + ")" }, gN);
      mk("rect", { class: "box", width: W, height: p.h, rx: 10 }, g);
      mk("rect", { class: "ic", x: 10, y: 14, width: 30, height: 30, rx: 8 }, g);
      var ig = mk("g", { class: "icp", transform: "translate(13,17) scale(1)" }, g);
      ig.innerHTML = ICON[n.kind] || ICON.table;
      var cg0 = mk("g", { "clip-path": "url(#dggClip)" }, g);
      var t1 = mk("text", { class: "t1", x: 50, y: n.sub ? 24 : 33 }, cg0);
      t1.textContent = mid(n.label || n.id, 23.0);
      if (n.sub) {
        var sm = /^(.*?)\s*·\s*(↑\s*\d+\s*↓\s*\d+)\s*(.*)$/.exec(String(n.sub));
        if (sm) {
          var left = (sm[1] + (sm[3] ? " " + sm[3] : "")).replace(/^[\s·]+/, "");
          var t2 = mk("text", { class: "t2", x: 50, y: 43 }, cg0); t2.textContent = clip(left, 22);
          var t3 = mk("text", { class: "t3", x: W - 14, y: 43, "text-anchor": "end" }, cg0); t3.textContent = sm[2].replace(/\s+/g, " ");
        } else {
          var t2b = mk("text", { class: "t2", x: 50, y: 43 }, cg0); t2b.textContent = clip(n.sub, 38);
        }
      }
      var tt = mk("title", null, g);
      tt.textContent = (n.label || n.id) + (n.title ? "\n" + n.title : "");
      if (n.columns) {
        mk("line", { class: "sep", x1: 0, x2: W, y1: HEAD + 0.5, y2: HEAD + 0.5 }, g);
        n.columns.slice(0, MAXCOLS).forEach(function (c, i) {
          var cg = mk("g", { class: "col", transform: "translate(0," + (HEAD + i * ROW) + ")" }, g);
          mk("rect", { x: 2, y: 1, width: W - 4, height: ROW - 2, rx: 4 }, cg);
          var ct = mk("text", { x: 14, y: 14 }, cg);
          ct.textContent = mid(c.name, c.sub ? 19.5 : 25.0);
          if (c.sub) { var cs = mk("text", { class: "cs", x: W - 10, y: 14, "text-anchor": "end" }, cg); cs.textContent = clip(c.sub, 12); }
          var ctt = mk("title", null, cg); ctt.textContent = c.name + (c.title ? "\n" + c.title : "");
          cg._col = c.name;
          cg._nid = n.id;
        });
        if (n.columns.length > MAXCOLS) {
          var more = mk("text", { class: "t2", x: 14, y: HEAD + MAXCOLS * ROW + 14 }, g);
          more.textContent = "+ " + (n.columns.length - MAXCOLS) + " cột khác";
        }
      }
      g._n = n;
      nodeEls[n.id] = g;
    });
    // Single DOM commit + event delegation on svg (zero per-column listener overhead!)
    wrap.appendChild(svg);
    var lastHoverCol = null, lastHoverNode = null;
    svg.addEventListener("mouseover", function (ev) {
      var cg = ev.target && ev.target.closest ? ev.target.closest("g.col") : null;
      if (cg && cg._nid) {
        var ck = cg._nid + "|" + cg._col;
        if (lastHoverCol !== ck) { lastHoverCol = ck; hoverCol(cg._nid, cg._col); }
        return;
      }
      if (lastHoverCol) { lastHoverCol = null; hoverCol(null); }
      var ng = ev.target && ev.target.closest ? ev.target.closest("g.n") : null;
      if (ng && ng._n && !ng._n.columns) {
        if (lastHoverNode !== ng._n.id) { lastHoverNode = ng._n.id; hoverNode(ng._n.id); }
      } else if (lastHoverNode) {
        lastHoverNode = null; hoverNode(null);
      }
    });
    svg.addEventListener("mouseleave", function () {
      if (lastHoverCol) { lastHoverCol = null; hoverCol(null); }
      if (lastHoverNode) { lastHoverNode = null; hoverNode(null); }
    });
    svg.addEventListener("click", function (ev) {
      var ng = ev.target && ev.target.closest ? ev.target.closest("g.n") : null;
      if (!ng || !ng._n) return;
      ev.stopPropagation();
      var n = ng._n;
      if (n.kind === "more") { if (opts.onMore) opts.onMore(n); return; }
      if (sel) sel.classList.remove("sel");
      sel = ng; ng.classList.add("sel");
      if (opts.onSelect) opts.onSelect(n);
    });
    svg.addEventListener("dblclick", function (ev) {
      var ng = ev.target && ev.target.closest ? ev.target.closest("g.n") : null;
      if (!ng || !ng._n) return;
      ev.stopPropagation();
      if (ng._n.kind !== "more" && opts.onOpen) opts.onOpen(ng._n);
    });
    // ---- hover: everything upstream and downstream of the node stays lit
    var out = {}, inn = {};
    edges.forEach(function (e) { (out[e.from] = out[e.from] || []).push(e.to); (inn[e.to] = inn[e.to] || []).push(e.from); });
    function reach(id, map, acc) { (map[id] || []).forEach(function (m) { if (!acc[m]) { acc[m] = 1; reach(m, map, acc); } }); return acc; }
    function hoverNode(id) {
      if (!id) { wrap.classList.remove("focus"); edgeEls.forEach(function (p) { p.classList.remove("hl"); p.setAttribute("marker-end", "url(#dggA)"); }); Object.keys(nodeEls).forEach(function (k) { nodeEls[k].classList.remove("on"); }); return; }
      var on = reach(id, out, reach(id, inn, {}));
      on[id] = 1;
      Object.keys(nodeEls).forEach(function (k) { nodeEls[k].classList.toggle("on", !!on[k]); });
      edgeEls.forEach(function (p) { var h = on[p._e.from] && on[p._e.to]; p.classList.toggle("hl", !!h); p.setAttribute("marker-end", h ? "url(#dggAh)" : "url(#dggA)"); });
      wrap.classList.add("focus");
    }
    function hoverCol(id, col) {
      wrap.querySelectorAll(".col.hl").forEach(function (x) { x.classList.remove("hl"); });
      edgeEls.forEach(function (p) { p.classList.remove("hl"); p.setAttribute("marker-end", "url(#dggA)"); });
      wrap.classList.toggle("cfocus", !!id);
      if (!id) return;
      var lit = {};
      lit[id + "|" + col] = 1;
      var changed = true;
      while (changed) {
        changed = false;
        edgeEls.forEach(function (p) {
          var e = p._e, a = e.from + "|" + e.fromCol, b = e.to + "|" + e.toCol;
          if ((lit[a] || lit[b]) && !(lit[a] && lit[b])) { lit[a] = lit[b] = 1; changed = true; }
          if (lit[a] && lit[b]) { p.classList.add("hl"); p.setAttribute("marker-end", "url(#dggAh)"); }
        });
      }
      Object.keys(nodeEls).forEach(function (k) {
        nodeEls[k].querySelectorAll(".col").forEach(function (cg) { if (lit[k + "|" + cg._col]) cg.classList.add("hl"); });
      });
    }
    // ---- pan / zoom
    var tx = 0, ty = 0, k = 1, pctBtn = null;
    function apply() {
      vp.setAttribute("transform", "translate(" + tx + "," + ty + ") scale(" + k + ")");
      if (pctBtn) pctBtn.textContent = Math.round(k * 100) + "%";
    }
    function fit() {
      var r = wrap.getBoundingClientRect();
      if (!r.width || !r.height) return;
      var pad = 40;
      k = Math.max(0.2, Math.min(1.1, (r.width - pad * 2) / Math.max(lay.width, 1), (r.height - pad * 2) / Math.max(lay.height, 1)));
      tx = (r.width - lay.width * k) / 2;
      ty = (r.height - lay.height * k) / 2;
      apply();
    }
    // a big graph would be unreadable when fitted: start zoomed on the selected node (the button ⤢ still fits all)
    function focusRoot(targetK) {
      var r = wrap.getBoundingClientRect();
      if (!r.width || !r.height) return;
      var pad = 40;
      var fk = Math.min((r.width - pad * 2) / Math.max(lay.width, 1), (r.height - pad * 2) / Math.max(lay.height, 1));
      var root = nodes.filter(function (n) { return n.side === "center"; })[0];
      if (!targetK && (fk >= 0.80 || !root)) { fit(); return; }
      var p = root ? lay.pos[root.id] : null;
      k = targetK || 0.92;
      var clamp = function (v, lo, hi) { return lo > hi ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, v)); };
      // the selected node in the middle, but never leave the layout's own edge floating inside the view
      if (p) {
        tx = clamp(r.width / 2 - (p.x + W / 2) * k, r.width - pad - lay.width * k, pad);
        ty = clamp(r.height / 2 - (p.y + p.h / 2) * k, r.height - pad - lay.height * k, pad);
      } else {
        tx = (r.width - lay.width * k) / 2;
        ty = (r.height - lay.height * k) / 2;
      }
      apply();
    }
    function zoomAt(f, cx, cy) {
      var nk = Math.max(0.2, Math.min(3.5, k * f));
      tx = cx - (cx - tx) * (nk / k);
      ty = cy - (cy - ty) * (nk / k);
      k = nk;
      apply();
    }
    wrap.addEventListener("wheel", function (e) {
      e.preventDefault();
      var r = wrap.getBoundingClientRect();
      zoomAt(e.deltaY < 0 ? 1.14 : 1 / 1.14, e.clientX - r.left, e.clientY - r.top);
    }, { passive: false });
    var drag = null, rafPan = 0;
    wrap.addEventListener("mousedown", function (e) {
      if (e.button !== 0 || (e.target.closest && e.target.closest(".dgg-ctl"))) return;
      drag = { x: e.clientX, y: e.clientY, tx: tx, ty: ty, moved: false };
      wrap.classList.add("drag");
    });
    function mm(e) {
      if (!drag) return;
      var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
      tx = drag.tx + dx; ty = drag.ty + dy;
      if (!rafPan) rafPan = requestAnimationFrame(function () { rafPan = 0; apply(); });
    }
    function mu() { if (drag) { wrap.classList.remove("drag"); drag = null; } }
    window.addEventListener("mousemove", mm);
    window.addEventListener("mouseup", mu);
    var ctl = document.createElement("div");
    ctl.className = "dgg-ctl";
    [["+", "Phóng to", function () { var r = wrap.getBoundingClientRect(); zoomAt(1.25, r.width / 2, r.height / 2); }],
     ["100%", "Đưa về 100% rõ nét", function () { focusRoot(1); }, "pct"],
     ["−", "Thu nhỏ", function () { var r = wrap.getBoundingClientRect(); zoomAt(1 / 1.25, r.width / 2, r.height / 2); }],
     ["⤢", "Vừa khung", fit]].forEach(function (b) {
      var x = document.createElement("button"); x.type = "button"; x.textContent = b[0]; x.title = b[1]; if (b[3]) { x.className = b[3]; pctBtn = x; } x.onclick = b[2]; ctl.appendChild(x);
    });
    wrap.appendChild(ctl);
    var sized = false;
    var ro = window.ResizeObserver ? new ResizeObserver(function () { if (!sized) { sized = true; focusRoot(); } }) : null;
    if (ro) ro.observe(wrap);
    requestAnimationFrame(function () { if (!sized) { sized = true; focusRoot(); } });
    return {
      fit: fit,
      select: function (id) { var g = nodeEls[id]; if (g) g.dispatchEvent(new MouseEvent("click")); },
      destroy: function () { window.removeEventListener("mousemove", mm); window.removeEventListener("mouseup", mu); if (ro) ro.disconnect(); host.innerHTML = ""; }
    };
  }

  // layout with access to the node index (barycenter needs each neighbour's level)
  function layoutWith(byId, nodes, edges) {
    var byLevel = {};
    nodes.forEach(function (n) { (byLevel[n.level] = byLevel[n.level] || []).push(n); });
    var levels = Object.keys(byLevel).map(Number).sort(function (a, b) { return a - b; });
    var nb = {};
    edges.forEach(function (e) { (nb[e.from] = nb[e.from] || []).push(e.to); (nb[e.to] = nb[e.to] || []).push(e.from); });
    var pos = {};
    levels.forEach(function (l) {
      byLevel[l].sort(function (a, b) { return (a.kind === "more") - (b.kind === "more") || (b.weight || 0) - (a.weight || 0) || String(a.id).localeCompare(String(b.id)); });
      byLevel[l].forEach(function (n, i) { pos[n.id] = i; });
    });
    for (var sweep = 0; sweep < 6; sweep++) {
      var order = sweep % 2 ? levels.slice().reverse() : levels;
      order.forEach(function (l) {
        byLevel[l].forEach(function (n) {
          var ps = (nb[n.id] || []).filter(function (m) { return byId[m] && Math.abs(byId[m].level - l) === 1; }).map(function (m) { return pos[m] / Math.max(1, byLevel[byId[m].level].length - 1); });
          n._bc = ps.length ? ps.reduce(function (a, b) { return a + b; }, 0) / ps.length : pos[n.id] / Math.max(1, byLevel[l].length - 1);
        });
        byLevel[l].sort(function (a, b) { return (a.kind === "more") - (b.kind === "more") || a._bc - b._bc; });
        byLevel[l].forEach(function (n, i) { pos[n.id] = i; });
      });
    }
    var heights = {};
    nodes.forEach(function (n) { heights[n.id] = n.columns ? HEAD + Math.min(n.columns.length, MAXCOLS) * ROW + (n.columns.length > MAXCOLS ? ROW : 0) + 8 : HB; });
    var colH = {};
    levels.forEach(function (l) { colH[l] = byLevel[l].reduce(function (s, n) { return s + heights[n.id] + GY; }, -GY); });
    var maxH = Math.max.apply(null, levels.map(function (l) { return colH[l]; }).concat([HB]));
    var out = {};
    levels.forEach(function (l, ci) {
      var y = (maxH - colH[l]) / 2;
      byLevel[l].forEach(function (n) { out[n.id] = { x: ci * (W + GX), y: y, h: heights[n.id] }; y += heights[n.id] + GY; });
    });
    return { pos: out, width: Math.max(W, levels.length * (W + GX) - GX), height: maxH };
  }

  window.DgGraph = { mount: mount, icons: ICON };
})();
