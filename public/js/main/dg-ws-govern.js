/* DataGov workspace v4 (2026-11-25) — governance pages written outside dg-workspace.js:
 *   lineage   Lineage & tác động   (global table-level lineage over every model + impact analysis)
 *   security  Bảo mật & DLCN       (sensitive columns, masking policies, compliance report, RLS read-only)
 *   harvest   Danh mục > Thu thập metadata (scheduled harvest of the lake: new / changed / dropped / unregistered)
 *   quality   Chất lượng dữ liệu   (the built-in page + schedules, alerts and the publish gate)
 * Data: kit.api -> /api/studio/dg/* (Python, read + steward actions); governed changes -> kit.call("proposeRows" ...).
 * Every value from the server is inserted as text. */
(function () {
  "use strict";
  function reg(name, fn, opts) {
    if (window.dgWsExt) window.dgWsExt.register(name, fn, opts);
    else (window.dgWsExtQueue = window.dgWsExtQueue || []).push([name, fn, opts]);
  }
  var K; // kit, set on first render
  function el(t, c, x) { return K.el(t, c, x); }
  function nfmt(n) { return n === null || n === undefined || n === "" ? "–" : Number(n).toLocaleString("vi-VN"); }
  function pager(host, total, page, size, onPage, label) {
    if (K && K.pager) {
      K.pager(host, {
        total: total, page: page, size: size, sizes: [20, 50, 100], label: label || "dòng",
        onChange: function (p, sz) { onPage(p, sz); }
      });
      return;
    }
    var pages = Math.max(1, Math.ceil(total / size));
    var w = el("div", "x-pager");
    w.appendChild(el("span", "x-muted", nfmt(total) + " dòng · trang " + page + "/" + pages));
    var prev = K.btn("ws-btn sm", "‹ Trước", function () { onPage(page - 1, size); });
    prev.disabled = page <= 1;
    var next = K.btn("ws-btn sm", "Sau ›", function () { onPage(page + 1, size); });
    next.disabled = page >= pages;
    w.appendChild(prev);
    w.appendChild(next);
    host.appendChild(w);
  }
  function cronHuman(c) {
    var p = String(c || "").trim().split(/\s+/);
    if (p.length !== 5) return c || "";
    var hm = /^\d+$/.test(p[0]) && /^\d+$/.test(p[1]) ? ("0" + p[1]).slice(-2) + ":" + ("0" + p[0]).slice(-2) : null;
    if (hm && p[2] === "*" && p[3] === "*" && p[4] === "*") return "Hằng ngày lúc " + hm;
    if (hm && p[2] === "*" && p[3] === "*" && p[4] === "1-5") return "Thứ 2–6 lúc " + hm;
    if (hm && p[2] === "*" && p[3] === "*" && /^\d$/.test(p[4])) return "Hằng tuần (" + ["CN", "T2", "T3", "T4", "T5", "T6", "T7", "CN"][+p[4]] + ") lúc " + hm;
    if (hm && /^\d+$/.test(p[2]) && p[3] === "*" && p[4] === "*") return "Ngày " + p[2] + " hằng tháng lúc " + hm;
    return "Cron: " + c;
  }
  // a schedule editor: "Hằng ngày" + time, or a raw cron for power users
  function cronField(value) {
    var w = el("div", "x-cron");
    var p = String(value || "0 7 * * *").split(/\s+/);
    var daily = p.length === 5 && /^\d+$/.test(p[0]) && /^\d+$/.test(p[1]) && p[2] === "*" && p[3] === "*" && (p[4] === "*" || p[4] === "1-5");
    var mode = K.selectOf([["daily", "Hằng ngày"], ["weekday", "Thứ 2 – thứ 6"], ["cron", "Biểu thức cron"]], daily ? (p[4] === "1-5" ? "weekday" : "daily") : "cron");
    var time = el("input", "ws-input");
    time.type = "time";
    time.value = daily ? ("0" + p[1]).slice(-2) + ":" + ("0" + p[0]).slice(-2) : "07:00";
    var raw = el("input", "ws-input mono");
    raw.value = value || "0 7 * * *";
    raw.placeholder = "phút giờ ngày tháng thứ";
    var sync = function () { time.style.display = mode.value === "cron" ? "none" : ""; raw.style.display = mode.value === "cron" ? "" : "none"; };
    mode.onchange = sync;
    w.appendChild(mode);
    w.appendChild(time);
    w.appendChild(raw);
    sync();
    w.value = function () {
      if (mode.value === "cron") return raw.value.trim();
      var t = (time.value || "07:00").split(":");
      return (+t[1]) + " " + (+t[0]) + " * * " + (mode.value === "weekday" ? "1-5" : "*");
    };
    return w;
  }
  function kindChip(k) {
    var m = { table: ["Bảng trên kho", "info"], source: ["Bảng nguồn", "mute"], model: ["Model biến đổi", "ok"], report: ["Báo cáo cuối (RPT_)", "warn"] }[k] || [k, "mute"];
    return K.chip(m[0], m[1]);
  }

  // ================================================================== Lineage & tác động (v4.1, 2026-11-26)
  // Like the Data Platform Lineage Explorer: a list of every table / view / model on the left (search, type filter),
  // the graph on the right (DgGraph: sources left, consumers right, hover lights the chain, pan / zoom), table or column
  // level, a detail panel with actions and the impact analysis.
  var LN = { node: "", up: 2, down: 2, mode: "table", q: "", kind: "", shown: 200, expanded: {}, colExpanded: false };
  var LN_KIND = { table: "Bảng trên kho", source: "Bảng nguồn", model: "Model biến đổi", report: "Báo cáo cuối" };
  var LN_KIND_CLS = { table: "info", source: "mute", model: "ok", report: "warn" };
  // Fast client-side SWR cache (5 min TTL, instant revisit & table<->column switching)
  var LN_CACHE = { list: {}, graph: {}, cols: {}, impact: {}, inflight: {} };
  var LN_TTL = 300000;
  function lnCached(bucket, key, url) {
    var b = LN_CACHE[bucket];
    var hit = b[key];
    if (hit && Date.now() - hit.at < LN_TTL) return Promise.resolve(hit.data);
    var fk = bucket + "|" + key;
    if (LN_CACHE.inflight[fk]) return LN_CACHE.inflight[fk];
    var p = K.api(url).then(function (d) {
      delete LN_CACHE.inflight[fk];
      var ks = Object.keys(b);
      if (ks.length > 80) delete b[ks[0]];
      b[key] = { at: Date.now(), data: d };
      return d;
    }, function (e) {
      delete LN_CACHE.inflight[fk];
      throw e;
    });
    LN_CACHE.inflight[fk] = p;
    return p;
  }
  // Background warm-up hook triggered from Home idle or sidebar hover
  window.dgLnWarm = function () {
    var kit = K || window.dgWsKit;
    if (!kit || !kit.api) return;
    K = kit;
    lnCached("list", "200||", "/dg/lineage/list?limit=200&q=&kind=").catch(function () {});
  };
  function pageLineage(view, kit, arg) {
    K = kit;
    if (arg) { LN.node = String(arg).toUpperCase(); LN.expanded = {}; }
    view.classList.add("x-ln-page");
    K.pageHead(view, "Lineage & tác động");
    var tools = el("div", "x-ln-tools");
    var q = el("input", "ws-input");
    q.type = "search";
    q.placeholder = "Lọc bảng, view, model…";
    q.value = LN.q;
    var kindSel = K.selectOf([["", "Tất cả loại"], ["table", "Bảng trên kho"], ["model", "Model (DM_)"], ["report", "Báo cáo (RPT_)"], ["source", "Bảng nguồn"]], LN.kind);
    var modeSeg = el("div", "x-seg");
    var depth = el("div", "x-ln-depth");
    var upSel = K.selectOf([[1, "1"], [2, "2"], [3, "3"], [4, "4"], [6, "6"]], LN.up);
    var downSel = K.selectOf([[1, "1"], [2, "2"], [3, "3"], [4, "4"], [6, "6"]], LN.down);
    depth.appendChild(el("span", null, "Trên"));
    depth.appendChild(upSel);
    depth.appendChild(el("span", null, "Dưới"));
    depth.appendChild(downSel);
    var setMode = function (m) {
      LN.mode = m;
      LN.colExpanded = false;
      modeSeg.querySelectorAll(".x-seg-b").forEach(function (b, i) { b.classList.toggle("on", (i === 0) === (m === "table")); });
      depth.style.display = m === "table" ? "" : "none";
      draw();
    };
    [["table", "Theo bảng"], ["column", "Theo cột"]].forEach(function (m) {
      modeSeg.appendChild(K.btn("x-seg-b" + (LN.mode === m[0] ? " on" : ""), m[1], function () { setMode(m[0]); }));
    });
    depth.style.display = LN.mode === "table" ? "" : "none";
    tools.appendChild(q);
    tools.appendChild(kindSel);
    tools.appendChild(el("span", "x-sep"));
    tools.appendChild(modeSeg);
    tools.appendChild(depth);
    // 2026-12-09: roomier canvas - hide the node list / Zen mode (collapses the main sidebar too)
    var zenOn = false;
    var listBtn = K.btn("ws-btn sm", "☰ Danh sách", function () {
      view.classList.toggle("ln-list-hidden");
      if (graph && graph.fit) setTimeout(function () { graph.fit(); }, 60);
    }, "Ẩn / hiện danh sách node");
    var zenBtn = K.btn("ws-btn sm", "⤢ Mở rộng", function () {
      zenOn = !zenOn;
      view.classList.toggle("ln-list-hidden", zenOn);
      view.classList.toggle("ln-zen", zenOn);
      zenBtn.textContent = zenOn ? "⤡ Thu gọn" : "⤢ Mở rộng";
      if (window.dgSetSidebar) window.dgSetSidebar(!zenOn);
      if (graph && graph.fit) setTimeout(function () { graph.fit(); }, 260);
    }, "Mở rộng tối đa không gian đồ thị");
    tools.appendChild(el("span", "x-sep"));
    tools.appendChild(listBtn);
    tools.appendChild(zenBtn);
    view.appendChild(tools);

    var body = el("div", "x-ln-body");
    var left = el("aside", "x-ln-list");
    var lh = el("div", "x-ln-list-h");
    var lcount = el("span", "x-muted");
    lh.appendChild(el("b", null, "Danh sách"));
    lh.appendChild(lcount);
    left.appendChild(lh);
    var list = el("div", "x-ln-items");
    left.appendChild(list);
    var stage = el("section", "x-ln-stage");
    var sh = el("div", "x-ln-stage-h");
    var stageBody = el("div", "x-ln-stage-b");
    var canvas = el("div", "x-ln-canvas");
    var sheet = el("aside", "x-ln-sheet hidden");
    stageBody.appendChild(canvas);
    stageBody.appendChild(sheet);
    stage.appendChild(sh);
    stage.appendChild(stageBody);
    body.appendChild(left);
    body.appendChild(stage);
    view.appendChild(body);
    var graph = null;

    // ---- left list (cached + single DocumentFragment commit)
    var items = [];
    var drawSeq = 0;
    function loadList() {
      var lkey = LN.shown + "|" + LN.q + "|" + LN.kind;
      var lurl = "/dg/lineage/list?limit=" + LN.shown + "&q=" + encodeURIComponent(LN.q) + "&kind=" + LN.kind;
      if (!LN_CACHE.list[lkey]) { list.innerHTML = ""; K.skel(list, 8, "row"); }
      lnCached("list", lkey, lurl).then(function (d) {
        items = d.items;
        lcount.textContent = nfmt(d.total) + " mục";
        paintList(d.total);
      }).catch(function (e) { K.fail(list, e); });
    }
    function paintList(total) {
      list.innerHTML = "";
      if (!items.length) { list.appendChild(el("div", "x-ln-none", "Không có mục khớp.")); return; }
      var frag = document.createDocumentFragment();
      items.forEach(function (it) {
        var b = K.btn("x-ln-item" + (it.id === LN.node ? " on" : ""), null, function () { pick(it.id); });
        b.setAttribute("data-id", it.id);
        b.appendChild(K.svg(lnIcon(it.kind), "x-ln-ic k-" + it.kind));
        var tx = el("div", "x-ln-tx");
        var top = el("div", "x-ln-name", it.id);
        top.title = it.id;
        tx.appendChild(top);
        var meta = el("div", "x-ln-meta");
        meta.appendChild(el("span", "x-tag " + (LN_KIND_CLS[it.kind] || ""), LN_KIND[it.kind] || it.kind));
        meta.appendChild(el("span", null, "↑" + it.up + "  ↓" + it.down));
        tx.appendChild(meta);
        b.appendChild(tx);
        frag.appendChild(b);
      });
      if (total > items.length) frag.appendChild(K.btn("x-ln-more", "Hiện thêm (" + nfmt(total - items.length) + " mục)", function () { LN.shown += 200; loadList(); }));
      list.appendChild(frag);
    }
    function lnIcon(k) {
      return { table: K.P.table, source: K.P.db, model: K.P.code, report: K.P.graph }[k] || K.P.table;
    }
    function pick(id) {
      LN.node = id;
      LN.expanded = {};
      LN.colExpanded = false;
      list.querySelectorAll(".x-ln-item").forEach(function (b) { b.classList.toggle("on", b.getAttribute("data-id") === id); });
      draw();
    }
    q.addEventListener("input", K.debounce(function () { LN.q = q.value.trim().toUpperCase(); LN.shown = 200; loadList(); }, 250));
    kindSel.onchange = function () { LN.kind = kindSel.value; LN.shown = 200; loadList(); };
    upSel.onchange = function () { LN.up = +upSel.value; LN.expanded = {}; draw(); };
    downSel.onchange = function () { LN.down = +downSel.value; LN.expanded = {}; draw(); };

    // ---- graph
    function header(title, kind, extra) {
      sh.innerHTML = "";
      var l = el("div", "x-ln-title");
      if (kind) l.appendChild(K.svg(lnIcon(kind), "x-ln-ic k-" + kind));
      l.appendChild(el("b", "mono", title));
      if (kind) l.appendChild(el("span", "x-tag " + (LN_KIND_CLS[kind] || ""), LN_KIND[kind] || kind));
      sh.appendChild(l);
      var lg = el("div", "x-ln-legend");
      [["up", "Nguồn"], ["center", "Đang xem"], ["down", "Nơi dùng"]].forEach(function (x) {
        var s = el("span"); s.appendChild(el("i", "sw " + x[0])); s.appendChild(document.createTextNode(x[1])); lg.appendChild(s);
      });
      sh.appendChild(lg);
      if (extra) sh.appendChild(extra);
    }
    function draw() {
      if (K.setBreadcrumb) {
        if (LN.node) K.setBreadcrumb([["Lineage & tác động", function () { pick(""); }], [LN.node, null]], view);
        else K.setBreadcrumb(null, view);
      }
      try { window.history.replaceState(null, "", LN.node ? "#/lineage/" + encodeURIComponent(LN.node) : "#/lineage"); } catch (e) { /* ignore */ }
      sheet.classList.add("hidden");
      if (graph) { graph.destroy(); graph = null; }
      canvas.innerHTML = "";
      if (!LN.node) {
        sh.innerHTML = "";
        var em = el("div", "x-ln-empty");
        em.appendChild(K.svg(K.P.lineage, "x-ln-empty-ic"));
        em.appendChild(el("h3", null, "Chọn một mục ở danh sách bên trái để xem lineage"));
        em.appendChild(el("p", null, "Danh sách xếp theo mức độ được dùng: bảng nhiều model đọc nhất ở trên cùng. Gõ để lọc; chọn loại để thu hẹp."));
        var how = el("ul", "x-ln-how");
        ["Trái → phải là chiều dữ liệu: nguồn ở bên trái, nơi dùng ở bên phải.", "Rê chuột vào một ô: cả chuỗi liên quan sáng lên, phần còn lại mờ đi.",
          "Bấm một ô để xem chi tiết và phân tích tác động; bấm đúp để lấy ô đó làm tâm.", "Kéo để di chuyển, lăn chuột để phóng to / thu nhỏ."].forEach(function (t) { how.appendChild(el("li", null, t)); });
        em.appendChild(how);
        canvas.appendChild(em);
        return;
      }
      var mySeq = ++drawSeq;
      if (LN.mode === "column") { drawColumns(mySeq); return; }
      var gkey = LN.node + "|" + LN.up + "|" + LN.down;
      var gurl = "/dg/lineage/graph?node=" + encodeURIComponent(LN.node) + "&up=" + LN.up + "&down=" + LN.down;
      if (!LN_CACHE.graph[gkey]) K.skel(canvas, 5, "row");
      lnCached("graph", gkey, gurl).then(function (g) {
        if (mySeq !== drawSeq || !document.body.contains(canvas)) return;
        canvas.innerHTML = "";
        var root = g.nodes.filter(function (n) { return n.id === g.root; })[0];
        var acts = el("div", "x-acts");
        acts.appendChild(K.ibtn("ws-btn sm", K.P.alert, "Phân tích tác động", function () { openSheet(root, true); }));
        header(g.root, root && root.kind, acts);
        if (!g.found) { K.empty(canvas, "Không có trong sơ đồ dòng chảy", g.root + " chưa được model / view nào dùng, và không đọc từ bảng nào."); return; }
        var PER = 12, byLevel = {};
        g.nodes.forEach(function (n) { (byLevel[n.level] = byLevel[n.level] || []).push(n); });
        var nodes = [], hidden = {};
        Object.keys(byLevel).forEach(function (lv) {
          var arr = byLevel[lv].sort(function (a, b) { return (b.up + b.down) - (a.up + a.down) || a.id.localeCompare(b.id); });
          var keep = LN.expanded[lv] || arr.length <= PER + 1 ? arr : arr.slice(0, PER);
          keep.forEach(function (n) {
            nodes.push({ id: n.id, label: n.id, kind: n.kind, level: n.level, weight: n.up + n.down, side: n.level < 0 ? "up" : n.level > 0 ? "down" : "center",
              sub: (LN_KIND[n.kind] || n.kind) + "  ·  ↑" + n.up + "  ↓" + n.down + (n.scheduled ? "  ·  ⏱ có lịch" : ""), title: n.label || "", raw: n });
          });
          if (keep.length < arr.length) {
            hidden[lv] = arr.length - keep.length;
            nodes.push({ id: "__more" + lv, label: "+ " + hidden[lv] + " mục nữa", sub: "Bấm để hiện tất cả", kind: "more", level: +lv, side: "", raw: { level: +lv } });
          }
        });
        var ids = {};
        nodes.forEach(function (n) { ids[n.id] = 1; });
        var edges = g.edges.filter(function (e) { return ids[e.from] && ids[e.to]; }).map(function (e) { return { from: e.from, to: e.to }; });
        Object.keys(hidden).forEach(function (lv) {
          var l = +lv;
          if (l === 1) edges.push({ from: g.root, to: "__more" + lv });
          if (l === -1) edges.push({ from: "__more" + lv, to: g.root });
        });
        graph = window.DgGraph.mount(canvas, {
          nodes: nodes, edges: edges,
          onSelect: function (n) { openSheet(n.raw, false); },
          onOpen: function (n) { pick(n.id); },
          onMore: function (n) { LN.expanded[n.raw.level] = true; draw(); }
        });
        if (g.truncated) { var wch = el("span", "x-tag warn", "160 mục"); wch.title = "Sơ đồ đang hiển thị 160 mục gần nhất. Giảm số tầng hoặc dùng Phân tích tác động để xem đầy đủ."; sh.insertBefore(wch, sh.querySelector(".x-ln-legend")); }
        // Silently warm column-level lineage in background for models/reports so switching to "Theo cột" is instant!
        if (root && (root.kind === "model" || root.kind === "report") && !LN_CACHE.cols[g.root]) {
          var warmNode = g.root;
          setTimeout(function () {
            if (LN.node === warmNode && !LN_CACHE.cols[warmNode]) {
              lnCached("cols", warmNode, "/dg/lineage/columns?node=" + encodeURIComponent(warmNode)).catch(function () {});
            }
          }, 220);
        }
      }).catch(function (e) { if (mySeq === drawSeq) K.fail(canvas, e); });
    }
    function drawColumns(mySeq) {
      var sel = items.filter(function (x) { return x.id === LN.node; })[0];
      var curl = "/dg/lineage/columns?node=" + encodeURIComponent(LN.node);
      if (!LN_CACHE.cols[LN.node]) K.skel(canvas, 5, "row");
      lnCached("cols", LN.node, curl).then(function (d) {
        if (mySeq !== drawSeq || !document.body.contains(canvas)) return;
        canvas.innerHTML = "";
        var allSrc = Object.keys(d.source_tables || {}).sort(function (a, b) { return (d.source_tables[b].length - d.source_tables[a].length) || a.localeCompare(b); });
        var COL_CAP = 16;
        var shownSrc = (LN.colExpanded || allSrc.length <= COL_CAP + 1) ? allSrc : allSrc.slice(0, COL_CAP);
        var shownSet = {};
        shownSrc.forEach(function (t) { shownSet[t] = 1; });
        var subMeta = d.target_columns.length + " cột đầu ra · " + allSrc.length + " bảng nguồn";
        if (shownSrc.length < allSrc.length) subMeta += " (đang hiện " + shownSrc.length + " bảng nhiều cột nhất)";
        header(LN.node, sel ? sel.kind : "model", el("span", "x-muted", subMeta));
        var nodes = [], edges = [];
        shownSrc.forEach(function (t) {
          nodes.push({ id: t, label: t, kind: "table", level: -1, side: "up", sub: d.source_tables[t].length + " cột được dùng",
            columns: d.source_tables[t].map(function (c) { return { name: c }; }) });
        });
        if (shownSrc.length < allSrc.length) {
          nodes.push({ id: "__more_src", label: "+ " + (allSrc.length - shownSrc.length) + " bảng nguồn nữa", sub: "Bấm để mở toàn bộ", kind: "more", level: -1, side: "" });
          edges.push({ from: "__more_src", to: LN.node });
        }
        nodes.push({ id: LN.node, label: LN.node, kind: sel ? sel.kind : "model", level: 0, side: "center", sub: d.target_columns.length + " cột đầu ra",
          columns: d.target_columns.map(function (c) { return { name: c.name, sub: c.transform_type === "direct" ? "" : "biểu thức", title: c.expression }; }) });
        (d.edges || []).forEach(function (e) {
          if (e.source_table && shownSet[e.source_table]) edges.push({ from: e.source_table, fromCol: e.source_column, to: LN.node, toCol: e.target_column, style: e.transform_type === "direct" ? "direct" : "expression" });
        });
        graph = window.DgGraph.mount(canvas, {
          nodes: nodes, edges: edges,
          onOpen: function (n) { if (n.id !== LN.node) { LN.node = n.id; setMode("table"); } },
          onMore: function () { LN.colExpanded = true; draw(); }
        });
        var hint = el("div", "x-ln-hint", "Rê chuột vào một cột để thấy nó lấy từ cột nào. Nét liền: lấy thẳng; nét đứt: qua biểu thức / hàm.");
        canvas.appendChild(hint);
      }).catch(function (e) {
        if (mySeq !== drawSeq || !document.body.contains(canvas)) return;
        canvas.innerHTML = "";
        header(LN.node, sel && sel.kind, null);
        var box = el("div", "x-ln-empty");
        box.appendChild(el("h3", null, "Chưa xem được theo cột"));
        box.appendChild(el("p", null, e.message));
        box.appendChild(K.btn("ws-btn", "Xem theo bảng", function () { setMode("table"); }));
        canvas.appendChild(box);
      });
    }

    // ---- detail panel
    function openSheet(n, impactNow) {
      if (!n) return;
      sheet.innerHTML = "";
      sheet.classList.remove("hidden");
      var h = el("div", "x-ln-sheet-h");
      h.appendChild(K.svg(lnIcon(n.kind), "x-ln-ic k-" + n.kind));
      var ht = el("div", "x-ln-sheet-t");
      ht.appendChild(el("b", "mono", n.id));
      ht.appendChild(el("span", "x-tag " + (LN_KIND_CLS[n.kind] || ""), LN_KIND[n.kind] || n.kind));
      h.appendChild(ht);
      h.appendChild(K.ibtn("ws-icon-btn", K.P.x, null, function () { sheet.classList.add("hidden"); }, "Đóng"));
      sheet.appendChild(h);
      if (n.label) sheet.appendChild(el("p", "x-muted", n.label));
      var kv = function (k, v) { if (v === undefined || v === null || v === "") return; var r = el("div", "ws-kv"); r.appendChild(el("span", "k", k)); r.appendChild(el("span", "v", String(v))); sheet.appendChild(r); };
      kv("Nguồn / nơi dùng", (n.up || 0) + " / " + (n.down || 0));
      kv("Bảng vật lý", n.table && n.table !== n.id ? n.table : "");
      kv("Trạng thái", n.status);
      kv("Lịch chạy", n.scheduled ? cronHuman(n.cron) : "");
      kv("Lần chạy gần nhất", n.last_run);
      kv("Cập nhật", n.updated_by ? n.updated_by + (n.updated_at ? " · " + String(n.updated_at).slice(0, 10) : "") : "");
      var acts = el("div", "x-acts x-ln-acts");
      if (n.id !== LN.node) acts.appendChild(K.btn("ws-btn pri sm", "Lấy làm tâm", function () { pick(n.id); }));
      if (n.kind === "table") acts.appendChild(K.ibtn("ws-btn sm", K.P.catalog, "Hồ sơ", function () { K.go("asset", { kind: "lake", key: n.id }); }));
      if (n.kind !== "source") acts.appendChild(K.ibtn("ws-btn sm", K.P.terminal, "Xem dữ liệu", function () { K.sqlws(n.table || n.id); }));
      if (n.kind === "model" || n.kind === "report") {
        acts.appendChild(K.ibtn("ws-btn sm", K.P.code, "Mở model", function () { K.go("studio", { view: n.id }); }));
        acts.appendChild(K.btn("ws-btn sm", "Theo cột", function () { LN.node = n.id; setMode("column"); }));
      }
      sheet.appendChild(acts);
      var imp = el("div", "x-impact");
      sheet.appendChild(imp);
      var go = function () {
        if (!LN_CACHE.impact[n.id]) { imp.innerHTML = ""; K.skel(imp, 3, "row"); }
        lnCached("impact", n.id, "/dg/lineage/impact?node=" + encodeURIComponent(n.id)).then(function (d) {
          imp.innerHTML = "";
          imp.appendChild(el("h4", null, "Tác động nếu " + n.id + " thay đổi"));
          var st = el("div", "x-ln-stats");
          [[d.total, "bị ảnh hưởng"], [d.reports, "báo cáo cuối"], [d.scheduled, "chạy theo lịch"], [d.failing, "đang lỗi"]].forEach(function (x, i) {
            var s = el("div", "x-ln-stat" + (i === 3 && x[0] ? " bad" : i === 1 && x[0] ? " warn" : ""));
            s.appendChild(el("b", null, nfmt(x[0])));
            s.appendChild(el("span", null, x[1]));
            st.appendChild(s);
          });
          imp.appendChild(st);
          if (!d.total) { imp.appendChild(el("p", "x-muted", "Không có gì phía dưới: thay đổi mục này không ảnh hưởng model nào.")); return; }
          var ul = el("div", "x-ln-imp-list");
          d.items.slice(0, 300).forEach(function (x) {
            var r = K.btn("x-ln-imp", null, function () { pick(x.id); });
            r.appendChild(el("span", "lv", "T" + x.depth));
            r.appendChild(el("span", "mono nm", x.id));
            r.appendChild(el("span", "x-tag " + (LN_KIND_CLS[x.kind] || ""), LN_KIND[x.kind] || x.kind));
            ul.appendChild(r);
          });
          imp.appendChild(ul);
          if (d.items.length > 300) imp.appendChild(el("p", "x-muted", "… và " + (d.items.length - 300) + " mục nữa."));
        }).catch(function (e) { K.fail(imp, e); });
      };
      if (impactNow) go();
      else imp.appendChild(K.ibtn("ws-btn sm", K.P.alert, "Phân tích tác động", go));
    }

    loadList();
    draw();
  }
  reg("lineage", pageLineage);

  // ================================================================== Bảo mật & DLCN
  var SEC = { tab: "overview", scope: "lake", status: "suggested", type: "", risk: "", q: "", page: 1, size: 50, sel: {} };
  var SEC_TABS = { overview: "Tổng quan", columns: "Trường nhạy cảm", policies: "Chính sách che", report: "Báo cáo tuân thủ", rls: "Lọc dòng (RLS) & bản che" };
  var TYPES_VI = null;
  var SEC_CACHE = { summary: {}, columns: {}, policies: null, report: null, inflight: {} };
  var SEC_TTL = 60000;
  function secClearCache() { SEC_CACHE.summary = {}; SEC_CACHE.columns = {}; SEC_CACHE.policies = null; SEC_CACHE.report = null; }
  function secCachedGet(bucket, key, url, ttl) {
    var lim = ttl || SEC_TTL;
    var hit = key ? SEC_CACHE[bucket][key] : SEC_CACHE[bucket];
    if (hit && Date.now() - hit.at < lim) return Promise.resolve(hit.data);
    var fk = bucket + "|" + (key || "");
    if (SEC_CACHE.inflight[fk]) return SEC_CACHE.inflight[fk];
    var p = K.api(url).then(function (d) {
      delete SEC_CACHE.inflight[fk];
      var entry = { at: Date.now(), data: d };
      if (key) {
        var ks = Object.keys(SEC_CACHE[bucket]);
        if (ks.length > 40) delete SEC_CACHE[bucket][ks[0]];
        SEC_CACHE[bucket][key] = entry;
      } else {
        SEC_CACHE[bucket] = entry;
      }
      return d;
    }, function (e) {
      delete SEC_CACHE.inflight[fk];
      throw e;
    });
    SEC_CACHE.inflight[fk] = p;
    return p;
  }
  function secSummaryCached(scope, forceRefresh) {
    var sc = scope || "lake";
    if (!forceRefresh) return secCachedGet("summary", sc, "/dg/security/summary?scope=" + encodeURIComponent(sc), SEC_TTL);
    secClearCache();
    return K.api("/dg/security/summary?scope=" + encodeURIComponent(sc) + "&refresh=1").then(function (d) {
      SEC_CACHE.summary[sc] = { at: Date.now(), data: d };
      return d;
    });
  }
  window.dgSecWarm = function () {
    var kit = K || window.dgWsKit;
    if (!kit || !kit.api) return;
    K = kit;
    secSummaryCached(SEC.scope || "lake", false).catch(function () {});
  };
  function pageSecurity(view, kit) {
    K = kit;
    K.pageHead(view, "Bảo mật & dữ liệu cá nhân");
    var tabsHost = el("div");
    view.appendChild(tabsHost);
    var pane = el("div");
    view.appendChild(pane);
    var paint = function (t) {
      SEC.tab = t;
      pane.innerHTML = "";
      ({ overview: secOverview, columns: secColumns, policies: secPolicies, report: secReport, rls: secRls }[t] || secOverview)(pane);
    };
    K.segTabs(tabsHost, [["overview", "Tổng quan"], ["columns", "Trường nhạy cảm"], ["policies", "Chính sách che"], ["report", "Báo cáo tuân thủ"], ["rls", "Lọc dòng (RLS) & bản che"]], SEC.tab, paint);
    paint(SEC.tab);
  }
  function scopeSeg(host, onChange) {
    var w = el("div", "x-seg");
    [["lake", "Trên kho", "Áp dụng che dữ liệu trên kho StarRocks"], ["source", "Nguồn đã quét", "Các bảng hệ thống nguồn đã quét DLCN"]].forEach(function (x) {
      var b = K.btn("x-seg-b" + (SEC.scope === x[0] ? " on" : ""), x[1], function () { SEC.scope = x[0]; SEC.page = 1; onChange(); }, x[2]);
      w.appendChild(b);
    });
    host.appendChild(w);
  }
  function secOverview(pane, forceRefresh) {
    var hit = !forceRefresh && SEC_CACHE.summary[SEC.scope];
    if (!hit || Date.now() - hit.at >= SEC_TTL) K.skel(pane, 4, "row");
    secSummaryCached(SEC.scope, !!forceRefresh).then(function (d) {
      pane.innerHTML = "";
      var top = el("div", "x-row-between");
      scopeSeg(top, function () { secOverview((pane.innerHTML = "", pane)); });
      top.appendChild(K.btn("ws-btn sm", "Làm mới số liệu", function () { pane.innerHTML = ""; secOverview(pane, true); }));
      pane.appendChild(top);
      var st = d.status;
      K.tiles(pane, [
        [K.P.lock, "Cột DLCN " + (SEC.scope === "lake" ? "trên kho" : "ở nguồn"), nfmt((st.suggested.columns || 0) + (st.confirmed.columns || 0)), ""],
        [K.P.table, "Bảng có DLCN", nfmt((st.suggested.tables || 0) + (st.confirmed.tables || 0)), ""],
        [K.P.alert, "Chờ steward xác nhận", nfmt(st.suggested.columns), st.suggested.columns ? "warn" : "", function () { SEC.status = "suggested"; goTab("columns"); }],
        [K.P.check, "Đã xác nhận", nfmt(st.confirmed.columns), "", function () { SEC.status = "confirmed"; goTab("columns"); }],
        [K.P.shield, "Chính sách che đang bật", nfmt(d.policies), "", function () { goTab("policies"); }]]);
      var how = el("details", "ws-adv-box x-how-det");
      how.appendChild(el("summary", null, "Cơ chế che dữ liệu tự động (4 bước — Nghị định 13/2023/NĐ-CP)"));
      var steps = el("div", "x-steps");
      [["1", "Nhận diện", "Máy quét đánh dấu cột có dấu hiệu DLCN (rủi ro cao/trung bình); với bảng chưa quét, hệ thống nhận theo tên cột (SDT, CCCD, HO_TEN, DIA_CHI, NGAY_SINH, EMAIL…)."],
        ["2", "Steward xác nhận", "Ở tab Trường nhạy cảm: xác nhận đúng là DLCN (chọn loại) hoặc loại trừ. Cột chưa xác nhận vẫn được che (an toàn trước)."],
        ["3", "Chính sách che", "Mỗi loại DLCN có một cách che: giữ 3 số cuối điện thoại, giữ năm sinh… Vai trò trong danh sách được miễn sẽ thấy dữ liệu rõ."],
        ["4", "Áp dụng ngay", "SQL Workspace và màn chạy thử che theo nguồn gốc của cột (đổi tên cột hay lồng câu truy vấn vẫn bị che). Mọi lần chạy được ghi nhật ký."]].forEach(function (s) {
        var c = el("div", "x-step"); c.appendChild(el("b", "n", s[0])); var tx = el("div"); tx.appendChild(el("strong", null, s[1])); tx.appendChild(el("p", null, s[2])); c.appendChild(tx); steps.appendChild(c);
      });
      how.appendChild(steps);
      if (d.bypass && d.bypass.length) how.appendChild(el("p", "x-note", "Vai trò của bạn (" + d.role + ") được miễn che với: " + d.bypass.join(", ") + "."));
      pane.appendChild(how);
      var card = el("section", "ws-card");
      K.cardHead(card, "Theo loại dữ liệu cá nhân");
      var rows = d.types.map(function (t) {
        var pol = t.policy ? K.chip(t.policy, "ok") : K.chip("Chưa có chính sách", "bad");
        var b = K.btn("ws-link", "Xem cột", function () { SEC.status = ""; SEC.type = t.type; SEC.page = 1; goTab("columns"); });
        return [t.type_vi + (t.sensitive ? " (nhạy cảm)" : ""), nfmt(t.columns), nfmt(t.tables), pol, b];
      });
      card.appendChild(rows.length ? K.tableOf(["Loại", "Số cột", "Số bảng", "Chính sách áp dụng", ""], rows) : el("p", "x-muted", "Chưa phát hiện dữ liệu cá nhân trong phạm vi này."));
      pane.appendChild(card);
      var other = el("p", "x-muted", "Trên kho: " + nfmt(d.scope.lake.columns) + " cột / " + nfmt(d.scope.lake.tables) + " bảng · Hệ thống nguồn đã quét: "
        + nfmt(d.scope.source.columns) + " cột / " + nfmt(d.scope.source.tables) + " bảng · RLS: " + nfmt(d.rls.active) + "/" + nfmt(d.rls.tables) + " bảng đang bật · Bản che (schema MASK): " + nfmt(d.mapmask) + " bảng.");
      pane.appendChild(other);
    }).catch(function (e) { K.fail(pane, e); });
  }
  function goTab(t) { var b = document.querySelector('.ws-p-security .ws-tab[data-tab="' + t + '"]'); if (b) b.click(); }
  var PII_TYPES = [["phone_number", "Số điện thoại"], ["national_id_card", "CMND / CCCD"], ["passport_number", "Số hộ chiếu"], ["tax_id_number", "Mã số thuế"],
    ["person_name", "Họ tên"], ["home_address", "Địa chỉ"], ["location", "Vị trí"], ["date_of_birth", "Ngày sinh"], ["email", "Email"], ["gender", "Giới tính"],
    ["nationality", "Quốc tịch"], ["nationality_religion_political", "Dân tộc, tôn giáo, chính trị"], ["personal_media_binary", "Ảnh / tệp cá nhân"]];
  function secColumns(pane) {
    var f = el("div", "x-filters ws-card");
    scopeSeg(f, function () { pane.innerHTML = ""; secColumns(pane); });
    var st = K.selectOf([["suggested", "Chờ xác nhận"], ["confirmed", "Đã xác nhận"], ["rejected", "Đã loại trừ"], ["", "Tất cả trạng thái"]], SEC.status);
    var ty = K.selectOf([["", "Tất cả loại DLCN"]].concat(PII_TYPES), SEC.type);
    var rk = K.selectOf([["", "Tất cả mức rủi ro"], ["HIGH", "Rủi ro cao"], ["MEDIUM", "Rủi ro trung bình"]], SEC.risk);
    var q = el("input", "ws-input");
    q.type = "search";
    q.placeholder = "Lọc bảng / cột…";
    q.value = SEC.q;
    [st, ty, rk].forEach(function (s) { s.onchange = function () { SEC.status = st.value; SEC.type = ty.value; SEC.risk = rk.value; SEC.page = 1; load(); }; });
    q.addEventListener("input", K.debounce(function () { SEC.q = q.value.trim(); SEC.page = 1; load(); }, 300));
    [st, ty, rk, q].forEach(function (x) { f.appendChild(x); });
    pane.appendChild(f);
    var actBar = el("div", "x-bulk hidden");
    pane.appendChild(actBar);
    var host = el("div");
    pane.appendChild(host);
    var cur = [];
    function selected() { return cur.filter(function (r) { return SEC.sel[r.t + "." + r.c]; }); }
    function paintBulk() {
      var n = selected().length;
      actBar.innerHTML = "";
      actBar.classList.toggle("hidden", !n);
      if (!n) return;
      actBar.appendChild(el("b", null, n + " cột đã chọn"));
      var tsel = K.selectOf([["", "Giữ loại đã phát hiện"]].concat(PII_TYPES), "");
      actBar.appendChild(tsel);
      actBar.appendChild(K.ibtn("ws-btn pri sm", K.P.check, "Xác nhận là DLCN", function () { decide("PII", tsel.value); }));
      actBar.appendChild(K.ibtn("ws-btn sm", K.P.x, "Không phải DLCN", function () {
        K.confirm("Loại trừ " + n + " cột?", "Các cột này sẽ KHÔNG còn bị che trong SQL Workspace và màn chạy thử. ADMIN sẽ nhận thông báo để rà soát.", function () { decide("NONE", ""); }, { danger: true, okText: "Loại trừ" });
      }));
      actBar.appendChild(K.btn("ws-link", "Bỏ chọn", function () { SEC.sel = {}; paint(); }));
    }
    function decide(dec, type) {
      var items = selected().map(function (r) { return { table: r.t, column: r.c, decision: dec, pii_type: type || r.sub || "", pii_class: (type || r.sub) === "nationality_religion_political" ? "SENSITIVE" : "BASIC" }; });
      K.api("/dg/security/decide", { body: { items: items } }).then(function (d) {
        secClearCache();
        K.toast("ok", "Đã lưu quyết định", d.saved + " cột" + (d.unmasked ? " (" + d.unmasked + " cột không còn bị che)" : "") + ".");
        SEC.sel = {};
        load();
      }).catch(function (e) { K.toast("error", "Không lưu được", e.message); });
    }
    function paint() {
      host.innerHTML = "";
      if (!cur.length) { K.empty(host, "Không có cột nào", SEC.status === "suggested" ? "Không còn cột chờ xác nhận trong bộ lọc này." : "Thử đổi bộ lọc."); paintBulk(); return; }
      var canDecide = K.canSteward();
      var all = el("input"); all.type = "checkbox";
      all.checked = cur.every(function (r) { return SEC.sel[r.t + "." + r.c]; });
      all.onchange = function () { cur.forEach(function (r) { SEC.sel[r.t + "." + r.c] = all.checked; }); paint(); };
      var rows = cur.map(function (r) {
        var cb = el("input"); cb.type = "checkbox"; cb.checked = !!SEC.sel[r.t + "." + r.c];
        cb.onchange = function () { SEC.sel[r.t + "." + r.c] = cb.checked; paintBulk(); };
        var src = r.status === "confirmed" ? K.chip("Đã xác nhận" + (r.decided_by ? " · " + r.decided_by : ""), "ok") : r.status === "rejected" ? K.chip("Đã loại trừ", "mute")
          : r.by_name ? K.chip("Nhận theo tên cột", "info") : K.chip("Máy quét", "info");
        var risk = r.risk === "HIGH" ? K.chip("Cao", "bad") : r.risk === "MEDIUM" ? K.chip("Trung bình", "warn") : "";
        var pol = r.policy_name ? K.chip(r.policy_name, r.masked_for_me ? "ok" : "mute", r.masked_for_me ? "Bạn thấy dữ liệu đã che" : "Vai trò của bạn được xem rõ") : (r.status === "rejected" ? "" : K.chip("Chưa có chính sách", "bad"));
        var tbl = K.btn("ws-link mono", r.t, function () { K.go("asset", { kind: "lake", key: r.t }); });
        return (canDecide ? [cb] : []).concat([tbl, { mono: r.c }, r.type_vi || "", src, risk, pol]);
      });
      host.appendChild(K.tableOf((canDecide ? [all] : []).concat(["Bảng", "Cột", "Loại DLCN", "Nguồn nhận diện", "Rủi ro", "Chính sách che"]), rows));
      pager(host, SEC.total, SEC.page, SEC.size || 50, function (p, sz) { SEC.page = p; if (sz) SEC.size = sz; load(); }, "cột");
      paintBulk();
    }
    function load() {
      var ckey = (SEC.size || 50) + "|" + SEC.page + "|" + SEC.scope + "|" + SEC.status + "|" + SEC.type + "|" + SEC.risk + "|" + SEC.q;
      var curl = "/dg/security/columns?size=" + (SEC.size || 50) + "&page=" + SEC.page + "&scope=" + SEC.scope + "&status=" + SEC.status + "&type=" + encodeURIComponent(SEC.type)
        + "&risk=" + SEC.risk + "&q=" + encodeURIComponent(SEC.q);
      var hit = SEC_CACHE.columns[ckey];
      if (!hit || Date.now() - hit.at >= 45000) { host.innerHTML = ""; K.skel(host, 5, "row"); }
      secCachedGet("columns", ckey, curl, 45000).then(function (d) { cur = d.items; SEC.total = d.total; paint(); }).catch(function (e) { K.fail(host, e); });
    }
    load();
  }
  function secPolicies(pane) {
    if (!SEC_CACHE.policies || Date.now() - SEC_CACHE.policies.at >= SEC_TTL) K.skel(pane, 4, "row");
    secCachedGet("policies", "", "/dg/security/policies", SEC_TTL).then(function (d) {
      pane.innerHTML = "";
      TYPES_VI = d.pii_types;
      var head = el("div", "x-row-between");
      head.appendChild(el("p", "x-muted", "Mỗi chính sách gắn với một hoặc nhiều loại dữ liệu cá nhân. Thay đổi là một đề xuất, một ADMIN khác duyệt rồi mới áp dụng."));
      if (d.can_edit) head.appendChild(K.ibtn("ws-btn pri", K.P.plus, "Tạo chính sách", function () { policyForm(null, d, function () { secClearCache(); pane.innerHTML = ""; secPolicies(pane); }); }));
      pane.appendChild(head);
      var grid = el("div", "x-pol-grid");
      d.items.forEach(function (p) {
        var c = el("section", "ws-card x-pol" + (p.active === "Y" ? "" : " off"));
        var h = el("div", "x-row-between");
        h.appendChild(el("h3", null, p.policy_name));
        h.appendChild(p.active === "Y" ? K.chip("Đang bật", "ok") : K.chip("Đang tắt", "mute"));
        c.appendChild(h);
        var ap = el("div", "ws-chips");
        p.applies_vi.forEach(function (a) { ap.appendChild(K.chip(a, "dom")); });
        c.appendChild(ap);
        var ex = el("div", "x-example");
        ex.appendChild(el("span", "mono", p.example_before));
        ex.appendChild(el("span", "arr", "→"));
        ex.appendChild(el("span", "mono hl", p.example === null ? "(để trống)" : p.example));
        c.appendChild(ex);
        c.appendChild(el("p", "x-muted", p.mask_type_vi + (p.keep_n ? " (" + p.keep_n + ")" : "") + " · áp cho " + nfmt(p.columns) + " cột · ưu tiên " + p.priority));
        var by = el("div", "x-muted");
        by.textContent = "Được xem rõ: " + (p.bypass_roles || "(không ai)");
        c.appendChild(by);
        if (d.can_edit) {
          var acts = el("div", "x-acts");
          acts.appendChild(K.btn("ws-btn sm", "Sửa", function () { policyForm(p, d, function () { pane.innerHTML = ""; secPolicies(pane); }); }));
          acts.appendChild(K.btn("ws-btn sm", p.active === "Y" ? "Tắt" : "Bật", function () {
            K.propose("DG_MASK_POLICY", { updates: [{ rid: p.rid, values: { ACTIVE: p.active === "Y" ? "N" : "Y" } }], text: (p.active === "Y" ? "Tắt" : "Bật") + " chính sách che " + p.policy_code }, "Chính sách che");
          }));
          if (p.policy_code !== "DEFAULT_PII") acts.appendChild(K.btn("ws-btn sm danger", "Xóa", function () {
            K.confirm("Xóa chính sách " + p.policy_name + "?", "Sau khi duyệt, các cột thuộc loại này sẽ dùng chính sách mặc định.", function () {
              K.propose("DG_MASK_POLICY", { deletes: [p.rid], text: "Xóa chính sách che " + p.policy_code }, "Chính sách che");
            }, { danger: true, okText: "Gửi đề xuất xóa" });
          }));
          c.appendChild(acts);
        }
        grid.appendChild(c);
      });
      pane.appendChild(grid);
    }).catch(function (e) { K.fail(pane, e); });
  }
  function policyForm(p, d, after) {
    K.modal(p ? "Sửa chính sách che" : "Tạo chính sách che", function (body, close) {
      var form = el("div", "ws-form");
      var code = el("input", "ws-input"); code.value = p ? p.policy_code : ""; code.disabled = !!p; code.placeholder = "VD: BANK_ACCOUNT";
      var name = el("input", "ws-input"); name.value = p ? p.policy_name : "";
      var types = el("div", "x-checks");
      var picked = {};
      (p ? p.applies_list : []).forEach(function (a) { picked[a] = true; });
      d.pii_types.concat([{ code: "*", label: "Mọi loại DLCN khác (mặc định)" }]).forEach(function (t) {
        var l = el("label", "x-check"); var cb = el("input"); cb.type = "checkbox"; cb.checked = !!picked[t.code];
        cb.onchange = function () { picked[t.code] = cb.checked; preview(); };
        l.appendChild(cb); l.appendChild(el("span", null, t.label)); types.appendChild(l);
      });
      var mt = K.selectOf(Object.keys(d.types).map(function (k) { return [k, d.types[k]]; }), p ? p.mask_type : "KEEP_LAST");
      var keep = el("input", "ws-input"); keep.type = "number"; keep.min = 0; keep.max = 20; keep.value = p && p.keep_n !== null ? p.keep_n : 4;
      var bypass = el("input", "ws-input"); bypass.value = p ? (p.bypass_roles || "") : "ADMIN"; bypass.placeholder = "ADMIN, VNPT_DPO";
      var prio = el("input", "ws-input"); prio.type = "number"; prio.value = p ? p.priority : 50;
      var desc = el("input", "ws-input"); desc.value = p ? (p.description || "") : "";
      var sample = el("input", "ws-input"); sample.value = "0912345678"; sample.placeholder = "Giá trị thử";
      var out = el("div", "x-example");
      K.fieldOf(form, "Mã", code, "Chữ IN HOA, số, gạch dưới");
      K.fieldOf(form, "Tên hiển thị", name);
      K.fieldOf(form, "Áp cho loại DLCN", types, null, true);
      K.fieldOf(form, "Cách che", mt);
      K.fieldOf(form, "Số ký tự giữ lại", keep, "Dùng cho Giữ N ký tự đầu / cuối");
      K.fieldOf(form, "Vai trò được xem rõ", bypass, "Mã vai trò, cách nhau bởi dấu phẩy");
      K.fieldOf(form, "Ưu tiên", prio, "Số nhỏ thắng khi một loại khớp nhiều chính sách");
      K.fieldOf(form, "Mô tả", desc, null, true);
      K.fieldOf(form, "Thử che", sample, null, true);
      form.appendChild(out);
      body.appendChild(form);
      var preview = K.debounce(function () {
        K.api("/dg/security/preview", { body: { mask_type: mt.value, keep: +keep.value || 0, samples: [sample.value] } }).then(function (r) {
          out.innerHTML = "";
          out.appendChild(el("span", "mono", sample.value));
          out.appendChild(el("span", "arr", "→"));
          out.appendChild(el("span", "mono hl", r.items[0].after === null ? "(để trống)" : r.items[0].after));
        }).catch(function () { });
      }, 200);
      [mt, keep, sample].forEach(function (x) { x.addEventListener("input", preview); x.addEventListener("change", preview); });
      preview();
      var acts = el("div", "ws-acts");
      acts.appendChild(K.btn("ws-btn", "Hủy", close));
      acts.appendChild(K.ibtn("ws-btn pri", K.P.send, "Gửi đề xuất", function () {
        var applies = Object.keys(picked).filter(function (k) { return picked[k]; });
        var c = code.value.trim().toUpperCase();
        if (!/^[A-Z0-9_]{2,60}$/.test(c)) { K.toast("warn", "Mã chưa hợp lệ", "Dùng chữ IN HOA, số, gạch dưới (2–60 ký tự)."); return; }
        if (name.value.trim().length < 3 || !applies.length) { K.toast("warn", "Thiếu thông tin", "Nhập tên và chọn ít nhất một loại DLCN."); return; }
        var vals = { POLICY_NAME: name.value.trim(), APPLIES_TO: applies.join(","), MASK_TYPE: mt.value, KEEP_N: keep.value || "", BYPASS_ROLES: bypass.value.replace(/\s+/g, "").toUpperCase(),
          PRIORITY: prio.value || "100", DESCRIPTION: desc.value.trim() };
        var args = p ? { updates: [{ rid: p.rid, values: vals }] } : { inserts: [{ values: Object.assign({ POLICY_CODE: c, ACTIVE: "Y" }, vals) }] };
        args.text = (p ? "Sửa" : "Tạo") + " chính sách che " + c;
        K.propose("DG_MASK_POLICY", args, "Chính sách che").then(function (r) { if (r && r.status !== "ERROR") { close(); after(); } });
      }));
      body.appendChild(acts);
    }, true);
  }
  function secReport(pane) {
    if (!SEC_CACHE.report || Date.now() - SEC_CACHE.report.at >= SEC_TTL) K.skel(pane, 5, "row");
    secCachedGet("report", "", "/dg/security/report?scope=all", SEC_TTL).then(function (d) {
      pane.innerHTML = "";
      var bar = el("div", "x-row-between x-noprint");
      bar.appendChild(el("p", "x-muted", "Báo cáo tổng hợp dữ liệu cá nhân trên kho và hệ thống nguồn đã quét, lập lúc " + d.generated_at + "."));
      var acts = el("div", "x-acts");
      acts.appendChild(K.exportBtn("Xuất báo cáo", function () {
        return {
          filename: "bao-cao-tuan-thu-dlcn",
          sheets: [
            { name: "1_TheoLoaiDLCN", columns: ["Loại DLCN", "Số cột", "Số bảng", "Chính sách áp dụng"], rows: d.summary.types.map(function (t) { return [t.type_vi, t.columns, t.tables, t.policy || "Chưa có"]; }) },
            { name: "2_TheoHeThong", columns: ["Hệ thống", "Bảng", "Cột", "Rủi ro cao", "Đã xác nhận", "Chưa có chủ sở hữu"], rows: d.by_system.map(function (x) { return [x.system, x.tables, x.columns, x.high, x.confirmed, x.no_owner]; }) },
            { name: "3_Top50Bang", columns: ["Bảng", "Cột DLCN", "Rủi ro cao", "Loại", "Chủ sở hữu", "Steward"], rows: d.top_tables.map(function (x) { return [x.table_name, x.columns, x.high, x.types, x.owner || "", x.steward || ""]; }) },
            { name: "4_DanhMucQuyTac", columns: ["Mã", "Nội dung", "Nhóm", "Căn cứ", "Hiệu lực"], rows: d.rules.map(function (x) { return [x.column_rule_id, x.column_rule_name, x.pii_type === "SENSITIVE" ? "Nhạy cảm" : "Cơ bản", x.note || "", x.active_status === "Y" ? "Có" : "Không"]; }) },
            { name: "5_TruyCap30Ngay", columns: ["Tài khoản", "Số lần chạy", "Lần có cột bị che", "Lần gần nhất"], rows: d.access_30d.map(function (x) { return [x.user_code, x.runs, x.masked_runs, x.last_run]; }) }
          ]
        };
      }));
      acts.appendChild(K.ibtn("ws-btn pri", K.P.download, "In / Lưu PDF", function () { document.body.classList.add("x-printing"); window.print(); setTimeout(function () { document.body.classList.remove("x-printing"); }, 500); }));
      bar.appendChild(acts);
      pane.appendChild(bar);
      var doc = el("article", "ws-card x-report");
      doc.appendChild(el("h2", null, "Báo cáo xử lý dữ liệu cá nhân"));
      doc.appendChild(el("p", "x-muted", "Căn cứ Nghị định 13/2023/NĐ-CP về bảo vệ dữ liệu cá nhân · DataGov · " + d.generated_at));
      var s = d.summary;
      K.tiles(doc, [[K.P.lock, "Cột DLCN (kho + nguồn)", nfmt(s.status.suggested.columns + s.status.confirmed.columns), ""],
        [K.P.table, "Bảng chứa DLCN", nfmt(s.status.suggested.tables + s.status.confirmed.tables), ""],
        [K.P.check, "Đã được steward xác nhận", nfmt(s.status.confirmed.columns), ""], [K.P.shield, "Chính sách che đang bật", nfmt(s.policies), ""],
        [K.P.inbox, "Đề xuất DLCN chờ duyệt", nfmt(d.pending), d.pending ? "warn" : ""]]);
      doc.appendChild(el("h3", null, "1. Danh mục dữ liệu cá nhân theo loại và biện pháp bảo vệ"));
      doc.appendChild(K.tableOf(["Loại", "Số cột", "Số bảng", "Biện pháp (che)"], s.types.map(function (t) { return [t.type_vi, nfmt(t.columns), nfmt(t.tables), t.policy || "Chưa có"]; })));
      doc.appendChild(el("h3", null, "2. Theo hệ thống"));
      doc.appendChild(K.tableOf(["Hệ thống", "Bảng", "Cột", "Rủi ro cao", "Đã xác nhận", "Bảng chưa có chủ sở hữu"],
        d.by_system.map(function (x) { return [x.system, nfmt(x.tables), nfmt(x.columns), nfmt(x.high), nfmt(x.confirmed), nfmt(x.no_owner)]; })));
      doc.appendChild(el("h3", null, "3. 50 bảng nhiều dữ liệu cá nhân rủi ro cao nhất"));
      doc.appendChild(K.tableOf(["Bảng", "Cột DLCN", "Rủi ro cao", "Loại", "Chủ sở hữu", "Steward"],
        d.top_tables.map(function (x) { return [{ mono: x.table_name }, nfmt(x.columns), nfmt(x.high), x.types, x.owner || "—", x.steward || "—"]; })));
      doc.appendChild(el("h3", null, "4. Danh mục loại dữ liệu cá nhân áp dụng"));
      doc.appendChild(K.tableOf(["Mã", "Nội dung", "Nhóm", "Căn cứ", "Hiệu lực"],
        d.rules.map(function (x) { return [x.column_rule_id, x.column_rule_name, x.pii_type === "SENSITIVE" ? "Nhạy cảm" : "Cơ bản", x.note || "", x.active_status === "Y" ? "Có" : "Không"]; })));
      doc.appendChild(el("h3", null, "5. Truy cập dữ liệu qua SQL Workspace 30 ngày gần nhất"));
      doc.appendChild(d.access_30d.length ? K.tableOf(["Tài khoản", "Số lần chạy", "Số lần có cột bị che", "Lần gần nhất"],
        d.access_30d.map(function (x) { return [x.user_code, nfmt(x.runs), nfmt(x.masked_runs), x.last_run]; })) : el("p", "x-muted", "Chưa có lần truy vấn nào."));
      doc.appendChild(el("p", "x-muted", "Ghi chú: cột \"Máy quét\" và \"Nhận theo tên cột\" là phát hiện tự động, cần steward xác nhận. Cột chưa xác nhận vẫn được che (bảo vệ mặc định)."));
      pane.appendChild(doc);
    }).catch(function (e) { K.fail(pane, e); });
  }
  function reportCsv(d) {
    var lines = [["Loại", "Số cột", "Số bảng", "Chính sách"]].concat(d.summary.types.map(function (t) { return [t.type_vi, t.columns, t.tables, t.policy]; }));
    lines.push([]);
    lines.push(["Bảng", "Cột DLCN", "Rủi ro cao", "Loại", "Chủ sở hữu", "Steward"]);
    d.top_tables.forEach(function (x) { lines.push([x.table_name, x.columns, x.high, x.types, x.owner || "", x.steward || ""]); });
    var csv = "﻿" + lines.map(function (r) { return r.map(function (v) { v = v === null || v === undefined ? "" : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(","); }).join("\n");
    var a = el("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })); a.download = "bao_cao_dlcn_" + d.generated_at.slice(0, 10) + ".csv";
    document.body.appendChild(a); a.click(); setTimeout(function () { a.remove(); }, 500);
  }
  function secRls(pane) {
    K.skel(pane, 4, "row");
    K.call("security").then(function (s) {
      pane.innerHTML = "";
      pane.appendChild(el("p", "x-muted", "Lọc dòng (RLS) giới hạn mỗi người chỉ thấy dữ liệu đơn vị / địa bàn của mình trên các bảng tham số; bản che (schema MASK) là bản sao đã che của bảng nguồn. Phần này đang ở chế độ chỉ xem."));
      var c1 = el("section", "ws-card");
      K.cardHead(c1, "Bảng áp dụng lọc dòng (RLS)");
      var rc = s.rlsConfig || [];
      c1.appendChild(rc.length ? K.tableOf(["Bảng", "Cột liên kết", "Kiểu lọc", "Đang bật"], rc.map(function (r) { return [{ mono: r.table || r.TABLE_NAME || "" }, r.column || "", r.type || "", r.active === "Y" || r.active === true ? "Có" : "Không"]; }))
        : el("p", "x-muted", "Chưa cấu hình RLS."));
      pane.appendChild(c1);
      var c2 = el("section", "ws-card");
      K.cardHead(c2, "Bản che dữ liệu (PAR_TABLE_MAPMASK)");
      var ms = s.masks || [];
      if (!ms.length) {
        c2.appendChild(el("p", "x-muted", "Không có."));
      } else {
        var mPage = 1, mSize = 25, mHost = el("div");
        c2.appendChild(mHost);
        var drawMasks = function () {
          mHost.innerHTML = "";
          var stIdx = (mPage - 1) * mSize;
          mHost.appendChild(K.tableOf(["Bảng gốc", "Bản che", "Đang dùng"], ms.slice(stIdx, stIdx + mSize).map(function (m) {
            return [{ mono: (m.owner ? m.owner + "." : "") + (m.table || "") }, { mono: (m.maskOwner ? m.maskOwner + "." : "") + (m.masked || "") }, m.active ? "Có" : "Không"];
          })));
          pager(mHost, ms.length, mPage, mSize, function (p, sz) { mPage = p; if (sz) mSize = sz; drawMasks(); }, "bản che");
        };
        drawMasks();
      }
      pane.appendChild(c2);
    }).catch(function (e) { K.fail(pane, e); });
  }
  reg("security", pageSecurity);

  // ================================================================== Danh mục > Thu thập metadata
  var HV = { kind: "new", q: "", page: 1, size: 50, tech: false };
  var HV_CACHE = { status: null, changes: {}, inflight: {} };
  var HV_TTL = 30000;
  function hvClearCache() { HV_CACHE.status = null; HV_CACHE.changes = {}; }
  function hvGet(bucket, key, url) {
    var hit = key ? HV_CACHE[bucket][key] : HV_CACHE[bucket];
    if (hit && Date.now() - hit.at < HV_TTL) return Promise.resolve(hit.data);
    var fk = bucket + "|" + (key || "");
    if (HV_CACHE.inflight[fk]) return HV_CACHE.inflight[fk];
    var p = K.api(url).then(function (d) {
      delete HV_CACHE.inflight[fk];
      var entry = { at: Date.now(), data: d };
      if (key) {
        var ks = Object.keys(HV_CACHE[bucket]);
        if (ks.length > 30) delete HV_CACHE[bucket][ks[0]];
        HV_CACHE[bucket][key] = entry;
      } else {
        HV_CACHE[bucket] = entry;
      }
      return d;
    }, function (e) { delete HV_CACHE.inflight[fk]; throw e; });
    HV_CACHE.inflight[fk] = p;
    return p;
  }
  window.dgHvWarm = function () {
    var kit = K || window.dgWsKit;
    if (!kit || !kit.api) return;
    K = kit;
    hvGet("status", "", "/dg/harvest/status").catch(function () {});
  };
  function pageHarvest(view, kit) {
    K = kit;
    if (K.catalogSubNav) K.catalogSubNav(view, "harvest");
    var top = el("div");
    view.appendChild(top);
    var body = el("div");
    view.appendChild(body);
    if (!HV_CACHE.status || Date.now() - HV_CACHE.status.at >= HV_TTL) K.skel(top, 2, "row");
    hvGet("status", "", "/dg/harvest/status").then(function (s) {
      top.innerHTML = "";
      var card = el("section", "ws-card x-harvest");
      var last = s.runs[0];
      var l = el("div", "x-harvest-l");
      l.appendChild(el("h3", null, "Lịch thu thập"));
      var sch = s.schedule || {};
      var rawMsg = last ? String(last.message || "").replace(/\s*Help:\s*https?:\/\/\S+/gi, "").trim() : "";
      var shortMsg = rawMsg.length > 100 ? rawMsg.slice(0, 99) + "…" : rawMsg;
      var pLine = el("p", "x-harvest-meta");
      pLine.appendChild(document.createTextNode((sch.enabled === "Y" ? cronHuman(sch.cron_expr) : "Đang tắt") + " · lần gần nhất: " + (last ? String(last.finished_at || last.started_at || "").slice(0, 16) : "chưa chạy")));
      if (last) {
        pLine.appendChild(document.createTextNode(" "));
        var stChip = K.chip(last.status === "OK" ? "Thành công" : "Cần kiểm tra", last.status === "OK" ? "ok" : "bad");
        if (rawMsg) stChip.title = rawMsg;
        pLine.appendChild(stChip);
        if (shortMsg) {
          var sm = el("span", "x-muted sm x-harvest-msg", " " + shortMsg);
          sm.title = rawMsg;
          pLine.appendChild(sm);
        }
      }
      l.appendChild(pLine);
      card.appendChild(l);
      var acts = el("div", "x-acts");
      if (s.can_run) {
        acts.appendChild(K.btn("ws-btn", "Đổi lịch", function () {
          K.modal("Lịch thu thập metadata", function (b, close) {
            var form = el("div", "ws-form");
            var cf = cronField(sch.cron_expr);
            var en = el("input"); en.type = "checkbox"; en.checked = sch.enabled === "Y";
            K.fieldOf(form, "Thời điểm", cf, null, true);
            var lab = el("label", "x-check"); lab.appendChild(en); lab.appendChild(el("span", null, "Bật chạy tự động")); form.appendChild(lab);
            b.appendChild(form);
            var a2 = el("div", "ws-acts"); a2.appendChild(K.btn("ws-btn", "Hủy", close));
            a2.appendChild(K.btn("ws-btn pri", "Lưu", function () {
              K.api("/dg/harvest/schedule", { body: { cron: cf.value(), enabled: en.checked } }).then(function () { close(); K.toast("ok", "Đã lưu lịch", ""); pageRefresh(); }).catch(function (e) { K.toast("error", "Không lưu được", e.message); });
            }));
            b.appendChild(a2);
          });
        }));
        var runB = K.ibtn("ws-btn pri", K.P.refresh, s.running ? "Đang chạy…" : "Chạy ngay", function () {
          runB.disabled = true;
          K.api("/dg/harvest/run", { body: {} }).then(function () { K.toast("ok", "Đã bắt đầu thu thập", "Khoảng 10–30 giây."); setTimeout(pageRefresh, 12000); }).catch(function (e) { runB.disabled = false; K.toast("error", "Không chạy được", e.message); });
        });
        runB.disabled = s.running;
        acts.appendChild(runB);
      }
      card.appendChild(acts);
      top.appendChild(card);
      var c = s.counts || {};
      var n = function (k) { return c[k] ? c[k].all - (HV.tech ? 0 : c[k].technical) : 0; };
      K.tiles(top, [[K.P.plus, "Bảng mới (7 ngày)", nfmt(n("NEW")), n("NEW") ? "info" : "", function () { HV.kind = "new"; list(); }],
        [K.P.edit, "Đổi cấu trúc (7 ngày)", nfmt(n("CHANGED")), n("CHANGED") ? "warn" : "", function () { HV.kind = "changed"; list(); }],
        [K.P.trash, "Đã xóa khỏi kho", nfmt(n("DROPPED")), "", function () { HV.kind = "dropped"; list(); }],
        [K.P.catalog, "Chưa có trong danh mục", nfmt(s.unregistered), s.unregistered ? "warn" : "", function () { HV.kind = "unregistered"; list(); }]]);
      list();
    }).catch(function (e) { K.fail(top, e); });
    function pageRefresh() { hvClearCache(); view.innerHTML = ""; pageHarvest(view, K); }
    function list() {
      body.innerHTML = "";
      var tabsHost = el("div", "x-row-between x-harvest-bar");
      body.appendChild(tabsHost);
      K.segTabs(tabsHost, [["new", "Bảng mới"], ["changed", "Đổi cấu trúc"], ["dropped", "Đã xóa"], ["unregistered", "Chưa có trong danh mục"]], HV.kind, function (k) { HV.kind = k; HV.page = 1; list(); });
      var tools = el("div", "x-acts x-harvest-tools");
      var q = el("input", "ws-input sm"); q.type = "search"; q.placeholder = "Lọc theo tên bảng…"; q.value = HV.q;
      q.addEventListener("input", K.debounce(function () { HV.q = q.value.trim(); HV.page = 1; load(); }, 300));
      var tl = el("label", "x-check"); var tc = el("input"); tc.type = "checkbox"; tc.checked = HV.tech;
      tc.onchange = function () { HV.tech = tc.checked; HV.page = 1; load(); };
      tl.appendChild(tc); tl.appendChild(el("span", null, "Gồm bảng tạm / sao lưu (_TMP, _STG, _BK…)"));
      tools.appendChild(q); tools.appendChild(tl);
      tabsHost.appendChild(tools);
      var host = el("div");
      body.appendChild(host);
      var sel = {};
      function load() {
        var ckey = HV.kind + "|" + HV.page + "|" + (HV.size || 50) + "|" + (HV.tech ? 1 : 0) + "|" + HV.q;
        var curl = "/dg/harvest/changes?kind=" + HV.kind + "&page=" + HV.page + "&size=" + (HV.size || 50) + "&technical=" + (HV.tech ? 1 : 0) + "&q=" + encodeURIComponent(HV.q);
        var hit = HV_CACHE.changes[ckey];
        if (!hit || Date.now() - hit.at >= HV_TTL) { host.innerHTML = ""; K.skel(host, 5, "row"); }
        hvGet("changes", ckey, curl).then(function (d) {
          host.innerHTML = "";
          if (!d.items.length) { K.empty(host, "Không có bảng nào", HV.kind === "new" ? "7 ngày qua kho không có bảng mới." : "Không có mục nào trong nhóm này."); return; }
          var canReg = HV.kind === "unregistered" && K.canSteward();
          var bar = el("div", "x-bulk hidden");
          host.appendChild(bar);
          var paintBar = function () {
            var names = Object.keys(sel).filter(function (k) { return sel[k]; });
            bar.innerHTML = ""; bar.classList.toggle("hidden", !names.length);
            if (!names.length) return;
            bar.appendChild(el("b", null, names.length + " bảng đã chọn"));
            bar.appendChild(K.ibtn("ws-btn pri sm", K.P.send, "Đăng ký vào danh mục", function () { registerTables(names, load); }));
          };
          var rows = d.items.map(function (r) {
            var cb = el("input"); cb.type = "checkbox"; cb.checked = !!sel[r.table_name]; cb.disabled = r.register_flag === "Y";
            cb.onchange = function () { sel[r.table_name] = cb.checked; paintBar(); };
            var name = K.btn("ws-link mono", r.table_name, function () { showCols(r.table_name); });
            var note = r.status === "CHANGED" ? (r.change_note || "") : r.status === "DROPPED" ? "Không còn trên kho" : r.register_flag === "Y" ? "Đã đề nghị đăng ký (" + (r.register_by || "") + ")" : "";
            var acts = el("div", "x-acts");
            if (r.status !== "DROPPED") acts.appendChild(K.btn("ws-link", "Truy vấn", function () { K.sqlws(r.table_name); }));
            acts.appendChild(K.btn("ws-link", "Lineage", function () { K.go("lineage", r.table_name); }));
            return (canReg ? [cb] : []).concat([name, r.obj_type === "VIEW" ? "View" : "Bảng", nfmt(r.n_cols), nfmt(r.row_count), String(r.changed_at || r.first_seen || "").slice(0, 16), note, acts]);
          });
          host.appendChild(K.tableOf((canReg ? [""] : []).concat(["Tên", "Loại", "Cột", "Số dòng", "Phát hiện / thay đổi", "Ghi chú", ""]), rows));
          pager(host, d.total, HV.page, HV.size || 50, function (p, sz) { HV.page = p; if (sz) HV.size = sz; load(); }, "bảng");
        }).catch(function (e) { K.fail(host, e); });
      }
      load();
    }
    function showCols(t) {
      K.modal("Cột của " + t, function (b) {
        K.skel(b, 4, "row");
        K.api("/dg/harvest/table?name=" + encodeURIComponent(t)).then(function (d) {
          b.innerHTML = "";
          if (d.table.change_note) b.appendChild(el("p", "x-note", d.table.change_note));
          b.appendChild(K.tableOf(["#", "Cột", "Kiểu", "Ghi chú"], d.columns.map(function (c) { return [String(c.pos), { mono: c.column_name }, c.data_type, c.col_comment || ""]; })));
        }).catch(function (e) { K.fail(b, e); });
      }, true);
    }
    function registerTables(names, done) {
      K.modal("Đăng ký " + names.length + " bảng vào danh mục", function (b, close) {
        b.appendChild(el("p", null, "Mỗi bảng sẽ có hồ sơ (tài sản dữ liệu) để gán chủ sở hữu, mô tả, phân loại. Hồ sơ là một đề xuất, steward/ADMIN duyệt."));
        var form = el("div", "ws-form");
        var sys = el("input", "ws-input"); sys.placeholder = "VD: ONEBSS (để trống = lấy theo tiền tố tên bảng)";
        var owner = el("input", "ws-input"); owner.placeholder = "Mã người dùng chủ sở hữu (không bắt buộc)";
        K.fieldOf(form, "Hệ thống nguồn", sys);
        K.fieldOf(form, "Chủ sở hữu dữ liệu", owner);
        b.appendChild(form);
        var a = el("div", "ws-acts"); a.appendChild(K.btn("ws-btn", "Hủy", close));
        var go = K.ibtn("ws-btn pri", K.P.send, "Gửi đề xuất", function () {
          go.disabled = true;
          K.api("/dg/harvest/register", { body: { tables: names } }).then(function () {
            var ok = 0, fail = 0;
            return names.reduce(function (p, n) {
              return p.then(function () {
                var f = { SOURCE_SYSTEM: sys.value.trim().toUpperCase() || n.split("_")[0], DISPLAY_NAME: n };
                if (owner.value.trim()) f.DATA_OWNER = owner.value.trim().toUpperCase();
                return K.call("proposeAsset", { fqn: n, fields: f, text: "Đăng ký bảng phát hiện bởi thu thập metadata" }).then(function () { ok++; }).catch(function () { fail++; });
              });
            }, Promise.resolve()).then(function () {
              hvClearCache();
              close();
              K.toast(fail ? "warn" : "ok", "Đã gửi " + ok + " đề xuất đăng ký", fail ? fail + " bảng không gửi được." : "Theo dõi ở mục Phê duyệt.");
              done();
            });
          }).catch(function (e) { go.disabled = false; K.toast("error", "Không đăng ký được", e.message); });
        });
        a.appendChild(go);
        b.appendChild(a);
      });
    }
  }
  reg("harvest", pageHarvest, { nav: "explore" });

  // ================================================================== Chất lượng: built-in page + schedules / alerts / gate
  var DQ_CACHE = { sched: null, inflight: null };
  var DQ_TTL = 30000;
  function dqClearCache() { DQ_CACHE.sched = null; }
  function dqSchedCached() {
    if (DQ_CACHE.sched && Date.now() - DQ_CACHE.sched.at < DQ_TTL) return Promise.resolve(DQ_CACHE.sched.data);
    if (DQ_CACHE.inflight) return DQ_CACHE.inflight;
    var p = K.api("/dg/dq/schedules").then(function (d) {
      DQ_CACHE.inflight = null;
      DQ_CACHE.sched = { at: Date.now(), data: d };
      return d;
    }, function (e) { DQ_CACHE.inflight = null; throw e; });
    DQ_CACHE.inflight = p;
    return p;
  }
  window.dgDqWarm = function () {
    var kit = K || window.dgWsKit;
    if (!kit || !kit.api) return;
    K = kit;
    dqSchedCached().catch(function () {});
  };
  function pageQuality(view, kit) {
    K = kit;
    K.pageQualityBuiltin(view);
    var card = el("section", "ws-card x-dqsched");
    var head = view.querySelector(".ws-head");
    if (head && head.nextSibling) view.insertBefore(card, head.nextSibling); else view.appendChild(card);
    dqSchedCached().then(function (d) {
      card.innerHTML = "";
      var h = el("div", "x-row-between");
      var l = el("div");
      l.appendChild(el("h3", null, "Kiểm tra tự động & cảnh báo"));
      var s = d.items.filter(function (x) { return x.job_type === "DQ_ALL"; })[0];
      l.appendChild(el("p", "x-muted", (s && s.enabled === "Y" ? "Chạy mọi quy tắc: " + cronHuman(s.cron_expr) : "Chưa bật chạy tự động") + (s && s.last_run_at ? " · lần gần nhất " + s.last_run_at + " — " + (s.last_message || s.last_status) : "")
        + " · Quy tắc không đạt gửi thông báo cho " + ((s && s.notify_roles) || "ADMIN, VNPT_STEWARD") + "."));
      h.appendChild(l);
      var acts = el("div", "x-acts");
      if (d.can_edit) {
        acts.appendChild(K.btn("ws-btn", "Đặt lịch", function () { schedForm(s, function () { dqClearCache(); view.innerHTML = ""; pageQuality(view, K); }); }));
        var rb = K.ibtn("ws-btn pri", K.P.play, d.running ? "Đang chạy…" : "Chạy tất cả ngay", function () {
          rb.disabled = true;
          K.api("/dg/dq/run-now", { body: {} }).then(function () { dqClearCache(); K.toast("ok", "Đã bắt đầu chạy quy tắc", "Kết quả và cảnh báo sẽ có trong vài phút (chuông thông báo)."); }).catch(function (e) { rb.disabled = false; K.toast("error", "Không chạy được", e.message); });
        });
        rb.disabled = d.running;
        acts.appendChild(rb);
      }
      h.appendChild(acts);
      card.appendChild(h);
      var g = el("label", "x-gate");
      var cb = el("input"); cb.type = "checkbox"; cb.checked = d.gate; cb.disabled = !K.isAdmin();
      cb.onchange = function () {
        K.api("/dg/dq/gate", { body: { enabled: cb.checked } }).then(function (r) { dqClearCache(); K.toast("ok", r.gate ? "Đã bật chặn xuất bản" : "Đã tắt chặn xuất bản", ""); }).catch(function (e) { cb.checked = !cb.checked; K.toast("error", "Không đổi được", e.message); });
      };
      g.appendChild(cb);
      var gt = el("span");
      gt.appendChild(el("b", null, "Chặn xuất bản khi chất lượng không đạt"));
      gt.appendChild(el("span", "x-muted", " — trước khi thay dữ liệu của một model, hệ thống chạy các quy tắc mức Nghiêm trọng trên bảng tạm; nếu có vi phạm, giữ nguyên dữ liệu cũ và báo lỗi." + (K.isAdmin() ? "" : " (Chỉ ADMIN bật/tắt.)")));
      g.appendChild(gt);
      card.appendChild(g);
    }).catch(function (e) { K.fail(card, e); });
  }
  function schedForm(s, after) {
    K.modal("Lịch kiểm tra chất lượng", function (b, close) {
      var form = el("div", "ws-form");
      var cf = cronField(s ? s.cron_expr : "0 7 * * *");
      var en = el("input"); en.type = "checkbox"; en.checked = !s || s.enabled === "Y";
      var roles = el("input", "ws-input"); roles.value = (s && s.notify_roles) || "ADMIN,VNPT_STEWARD";
      K.fieldOf(form, "Thời điểm chạy mọi quy tắc đang bật", cf, null, true);
      K.fieldOf(form, "Gửi cảnh báo cho vai trò", roles, "Mã vai trò, cách nhau bởi dấu phẩy", true);
      var lab = el("label", "x-check"); lab.appendChild(en); lab.appendChild(el("span", null, "Bật chạy tự động")); form.appendChild(lab);
      b.appendChild(form);
      b.appendChild(el("p", "x-muted", "Một lượt chạy tự động đếm dòng vi phạm của tất cả quy tắc đang bật trên kho (chỉ đọc)."));
      var a = el("div", "ws-acts"); a.appendChild(K.btn("ws-btn", "Hủy", close));
      a.appendChild(K.btn("ws-btn pri", "Lưu lịch", function () {
        K.api("/dg/dq/schedule", { body: { type: "DQ_ALL", job_code: (s && s.job_code) || "DQ_ALL_DAILY", cron: cf.value(), enabled: en.checked, notify_roles: roles.value } })
          .then(function () { close(); K.toast("ok", "Đã lưu lịch kiểm tra", ""); after(); }).catch(function (e) { K.toast("error", "Không lưu được", e.message); });
      }));
      b.appendChild(a);
    });
  }
  reg("quality", pageQuality);
})();
