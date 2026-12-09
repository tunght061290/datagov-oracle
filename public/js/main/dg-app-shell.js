/* DataGov Unified Enterprise App Shell (2026-11-20)
 * Pure vanilla JS (no build step, no CDN). Survives login -> MainTable body swap via MutationObserver.
 * Preserves 100% of legacy DOM IDs, jQuery UI Tabs, Tabulator gTable, and RealizeStandard001/mainchat handlers.
 */
(function () {
  "use strict";

  var PIN_KEY = "dg.pinnedMenus";
  var RECENT_KEY = "dg.recentMenus";
  var DENSITY_KEY = "dg.density";
  var SIDEBAR_KEY = "dg.sidebar";

  var SVG_ICONS = {
    sidebar: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="9" y1="3" x2="9" y2="21"/></svg>',
    home: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>',
    catalog: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="9" y1="21" x2="9" y2="9"/></svg>',
    studio: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>',
    graph: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>',
    monitor: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>',
    admin: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
    help: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
    keyboard: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="M6 8h.01M10 8h.01M14 8h.01M18 8h.01M6 12h.01M10 12h.01M14 12h.01M18 12h.01M7 16h10"/></svg>',
    chevDown: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>',
    lock: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>',
    refresh: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>',
    logout: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>',
    eye: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>',
    copy: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
    close: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
    star: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>',
    density: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>',
    table: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="9" y1="21" x2="9" y2="9"/></svg>',
    chart: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>',
    search: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>',
    zap: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>',
    ext: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>',
    sun: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>',
    moon: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>'
  };

  // =========================================================================
  // 0. Unified Light / Dark Theme Manager (shared with Workspace & iframes)
  // =========================================================================
  var THEME_KEY = "dg_theme";
  // 20261125c: Unified top-center toastr defaults across the entire platform
  if (window.toastr) {
    window.toastr.options = Object.assign({}, window.toastr.options || {}, {
      positionClass: "toast-top-center",
      closeButton: true,
      newestOnTop: true,
      progressBar: false,
      preventDuplicates: true,
      timeOut: 5000,
      extendedTimeOut: 2000
    });
  }
  function getTheme() {
    try { return localStorage.getItem(THEME_KEY) === "dark" ? "dark" : "light"; } catch (e) { return "light"; }
  }
  function syncThemeUI(theme) {
    var dark = theme === "dark";
    document.documentElement.classList.toggle("dark", dark);
    var hdrBtn = document.getElementById("dgThemeToggle");
    if (hdrBtn) {
      hdrBtn.innerHTML = '<span class="ws-theme-i">' + (dark ? SVG_ICONS.sun : SVG_ICONS.moon) + "</span>";
      hdrBtn.title = dark ? "Chuyển sang chế độ sáng" : "Chuyển sang chế độ tối";
      hdrBtn.setAttribute("aria-label", hdrBtn.title);
    }
    var dropPill = document.getElementById("dgDropThemePill");
    if (dropPill) dropPill.textContent = dark ? "Tối" : "Sáng";
    var dropIco = document.getElementById("dgDropThemeIco");
    if (dropIco) dropIco.innerHTML = dark ? SVG_ICONS.sun : SVG_ICONS.moon;
    ["dgWsStudioFrame", "dgWsMonitorFrame", "dgStudioFrame", "dgMonitorStudioFrame"].forEach(function (id) {
      var fr = document.getElementById(id);
      if (fr && fr.contentWindow) {
        try { fr.contentWindow.postMessage({ type: "dg-theme", theme: theme }, window.location.origin); } catch (e) {}
      }
    });
  }
  function setTheme(theme) {
    var next = theme === "dark" ? "dark" : "light";
    try { localStorage.setItem(THEME_KEY, next); } catch (e) {}
    syncThemeUI(next);
    return next;
  }
  window.dgTheme = {
    get: getTheme,
    set: setTheme,
    toggle: function () { return setTheme(getTheme() === "dark" ? "light" : "dark"); },
    sync: function () { syncThemeUI(getTheme()); }
  };

  var WS_LABELS = {
    home: "Tổng quan",
    catalog: "Dữ liệu",
    studio: "Biến đổi dữ liệu",
    graph: "Sơ đồ & Lineage",
    monitor: "Giám sát",
    admin: "Quản trị"
  };

  // =========================================================================
  // 1. Lazy Plotly Loader (avoids blocking Login page with 3.6 MB script)
  // =========================================================================
  var plotlyState = { loading: false, loaded: false, queue: [] };

  function loadPlotly(cb) {
    if (plotlyState.loaded && window.Plotly && !window.Plotly.__dgProxy) {
      if (cb) cb();
      return;
    }
    if (cb) plotlyState.queue.push(cb);
    if (plotlyState.loading) return;
    plotlyState.loading = true;
    var s = document.createElement("script");
    s.src = "./js/plotly.min.js";
    s.async = true;
    s.onload = function () {
      plotlyState.loaded = true;
      plotlyState.loading = false;
      var q = plotlyState.queue.splice(0);
      q.forEach(function (fn) { try { fn(); } catch (e) {} });
    };
    s.onerror = function () {
      plotlyState.loading = false;
    };
    document.head.appendChild(s);
  }

  if (!window.Plotly) {
    window.Plotly = {
      __dgProxy: true,
      newPlot: function () {
        var args = arguments;
        loadPlotly(function () {
          if (window.Plotly && !window.Plotly.__dgProxy) window.Plotly.newPlot.apply(window.Plotly, args);
        });
      },
      react: function () {
        var args = arguments;
        loadPlotly(function () {
          if (window.Plotly && !window.Plotly.__dgProxy) window.Plotly.react.apply(window.Plotly, args);
        });
      },
      purge: function () {
        var args = arguments;
        if (window.Plotly && !window.Plotly.__dgProxy) window.Plotly.purge.apply(window.Plotly, args);
      }
    };
  }

  // =========================================================================
  // 2. Storage & Utility Helpers
  // =========================================================================
  function lsGet(k, fallback) {
    try {
      var v = localStorage.getItem(k);
      return v == null ? fallback : v;
    } catch (e) { return fallback; }
  }
  function lsSet(k, v) {
    try { localStorage.setItem(k, v); } catch (e) {}
  }
  function lsJson(k, fallback) {
    try {
      var v = JSON.parse(localStorage.getItem(k) || "");
      return Array.isArray(v) ? v : fallback;
    } catch (e) { return fallback; }
  }
  function norm(s) {
    return (s || "").toString().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/\s+/g, " ").trim();
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (m) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m];
    });
  }
  function menuKey(a) {
    var cls = (a.className || "").split(/\s+/).filter(function (c) {
      return c && c !== "list-group-item" && c !== "MenuParent001" && c !== "dg-leaf-item" && c !== "dg-menu-active" && c.indexOf("cl") !== 0;
    });
    return cls.join(" ") || a.getAttribute("href") || a.textContent.trim();
  }
  function getPins() { return lsJson(PIN_KEY, []); }
  function savePins(arr) { lsSet(PIN_KEY, JSON.stringify(arr.slice(0, 24))); }
  function isPinned(key) { return getPins().indexOf(key) >= 0; }
  function togglePin(key) {
    if (!key) return false;
    var pins = getPins();
    var idx = pins.indexOf(key);
    var pinned;
    if (idx >= 0) { pins.splice(idx, 1); pinned = false; }
    else { pins.unshift(key); pinned = true; }
    savePins(pins);
    refreshPinUI();
    renderHomeView();
    if (state.sideFilter === "pinned") renderSideFilterList();
    return pinned;
  }
  function getRecents() { return lsJson(RECENT_KEY, []); }
  function rememberRecent(key) {
    if (!key) return;
    var r = getRecents().filter(function (k) { return k !== key; });
    r.unshift(key);
    lsSet(RECENT_KEY, JSON.stringify(r.slice(0, 12)));
  }
  function copyText(text, label) {
    var ok = function () {
      if (window.toastr) toastr.success("Đã sao chép " + (label || text));
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(String(text)).then(ok).catch(function () { fallbackCopy(text); ok(); });
    } else {
      fallbackCopy(text); ok();
    }
  }
  function fallbackCopy(text) {
    var ta = document.createElement("textarea");
    ta.value = String(text);
    ta.style.position = "fixed";
    ta.style.left = "-9999px";
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); } catch (e) {}
    document.body.removeChild(ta);
  }

  // =========================================================================
  // 3. Shell Runtime State
  // =========================================================================
  var state = {
    mounted: false,
    ws: "home",
    hasOpenedTable: false,
    sideOpen: lsGet(SIDEBAR_KEY, "open") !== "collapsed",
    sideFilter: "all", // all | pinned | recent | admin
    density: lsGet(DENSITY_KEY, "comfortable"),
    monitorSubtab: "studio", // studio | etl | dq
    studioLoaded: false,
    monitorLoaded: false,
    studioToken: null,
    activeMenuKey: "",
    activeMenuLabel: "",
    activeMenuGroup: "",
    activeTableCode: "",
    leafIndex: [], // [{el, key, label, group, groupEl}]
    groupCount: 0,
    lastRowData: null,
    inspectorOpen: false,
    treeTimer: null,
    selTimer: null,
    userRole: "",
    userName: "",
    internalTabChange: false,
    erdInitialized: false
  };

  // 2026-12-09: lets Lineage / Studio (Zen mode) collapse the main sidebar for a roomier canvas
  window.dgSetSidebar = function (open) { setSidebarOpen(!!open, false); };
  window.addEventListener("message", function (ev) {
    if (ev.origin !== window.location.origin) return;
    var d = ev.data;
    if (d && typeof d === "object" && d.type === "dg-set-sidebar") setSidebarOpen(!!d.open, false);
  });

  function isAdminRole() {
    var r = (state.userRole || "").toUpperCase();
    return r === "ADMIN" || r === "VNPT_ADMIN";
  }

  function setSidebarOpen(open, persist) {
    state.sideOpen = !!open;
    document.body.setAttribute("data-dg-side", state.sideOpen ? "open" : "collapsed");
    var sb = document.getElementById("sidebar");
    if (sb) sb.classList.toggle("active", state.sideOpen);
    if (persist) lsSet(SIDEBAR_KEY, state.sideOpen ? "open" : "collapsed");
    var btn = document.getElementById("btnSidebarToggle");
    if (btn) btn.setAttribute("aria-expanded", state.sideOpen ? "true" : "false");
    setTimeout(function () {
      if (window.gTable && window.gTable.initialized && window.gTable.rowManager && window.gTable.rowManager.renderer && typeof window.gTable.redraw === "function") {
        try { window.gTable.redraw(); } catch (e) {}
      }
    }, 220);
  }

  function setDensity(mode) {
    state.density = mode === "compact" ? "compact" : "comfortable";
    document.body.setAttribute("data-dg-density", state.density);
    lsSet(DENSITY_KEY, state.density);
    var btn = document.getElementById("dgDensityBtn");
    if (btn) {
      btn.classList.toggle("dg-btn-active", state.density === "compact");
      btn.querySelector("span").textContent = state.density === "compact" ? "Gọn" : "Thoải mái";
    }
    setTimeout(function () {
      if (window.gTable && window.gTable.initialized && window.gTable.rowManager && window.gTable.rowManager.renderer && typeof window.gTable.redraw === "function") {
        try { window.gTable.redraw(true); } catch (e) {}
      }
    }, 80);
  }

  // =========================================================================
  // 4. Studio Ticket Helper (Silent, Zero Pop-up)
  // =========================================================================
  function requestStudioToken(cb) {
    if (state.studioToken) return cb(null, state.studioToken);
    if (typeof window.socket === "undefined" || !window.socket) {
      return cb("Chưa kết nối Socket DataGov.");
    }
    var done = false;
    var timer = setTimeout(function () {
      if (done) return;
      done = true;
      cb("Máy chủ không phản hồi khi mở màn hình Biến đổi dữ liệu.");
    }, 10000);
    window.socket.emit("RequestStudioTicket", {}, function (resp) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (!resp || !resp.ok || !resp.token) {
        return cb((resp && resp.error) || "Không mở được màn hình Biến đổi dữ liệu.");
      }
      state.studioToken = resp.token;
      cb(null, resp.token);
    });
  }

  function loadEmbeddedStudio(force) {
    var frame = document.getElementById("dgStudioFrame");
    var ph = document.getElementById("dgStudioPlaceholder");
    if (!frame || !ph) return;
    if (state.studioLoaded && !force) return;
    if (force) state.studioToken = null;
    ph.style.display = "flex";
    var msgP = ph.querySelector("p");
    if (msgP) msgP.textContent = "Đang mở Biến đổi dữ liệu bằng phiên đăng nhập DataGov của bạn…";
    requestStudioToken(function (err, token) {
      if (err) {
        if (msgP) msgP.textContent = err;
        return;
      }
      frame.onload = function () {
        ph.style.display = "none";
        frame.classList.add("dg-iframe-ready");
      };
      frame.src = "/html/sql_studio.html#t=" + encodeURIComponent(token);
      state.studioLoaded = true;
    });
  }

  function loadEmbeddedMonitor(force) {
    var frame = document.getElementById("dgMonitorStudioFrame");
    var ph = document.getElementById("dgMonitorStudioPlaceholder");
    if (!frame || !ph) return;
    if (state.monitorLoaded && !force) return;
    if (force) state.studioToken = null;
    ph.style.display = "flex";
    var msgP = ph.querySelector("p");
    if (msgP) msgP.textContent = "Đang tải màn hình giám sát nạp dữ liệu…";
    requestStudioToken(function (err, token) {
      if (err) {
        if (msgP) msgP.textContent = err;
        return;
      }
      frame.onload = function () {
        ph.style.display = "none";
        frame.classList.add("dg-iframe-ready");
      };
      frame.src = "/html/studio_monitor.html#t=" + encodeURIComponent(token);
      state.monitorLoaded = true;
    });
  }

  function popoutMonitor() {
    var w = window.open("about:blank", "_blank");
    if (!w) {
      if (window.toastr) toastr.warning("Trình duyệt đã chặn cửa sổ mới. Hãy cho phép pop-up.");
      return;
    }
    requestStudioToken(function (err, token) {
      if (err) {
        try { w.close(); } catch (e) {}
        if (window.toastr) toastr.error(err);
        return;
      }
      w.location.href = "/html/studio_monitor.html#t=" + encodeURIComponent(token);
    });
  }

  // =========================================================================
  // 5. Workspace & Tab Synchronization
  // =========================================================================
  function activateJqueryTab(idx) {
    if (!window.jQuery) return;
    var $tabs = window.jQuery("#MainTabs001");
    if (!$tabs.length) return;
    try {
      if ($tabs.tabs("option", "active") !== idx) {
        state.internalTabChange = true;
        $tabs.tabs("option", "active", idx);
        state.internalTabChange = false;
      }
    } catch (e) {
      state.internalTabChange = false;
    }
  }

  function switchWorkspace(ws) {
    if (!WS_LABELS[ws]) ws = "home";
    state.ws = ws;
    document.body.setAttribute("data-dg-ws", ws);

    // Update Rail active indicator
    var railBtns = document.querySelectorAll("#dgRail .dg-rail-btn");
    for (var i = 0; i < railBtns.length; i++) {
      railBtns[i].classList.toggle("dg-rail-active", railBtns[i].getAttribute("data-ws") === ws);
    }

    if (ws === "home") {
      activateJqueryTab(0);
      setSidebarOpen(lsGet(SIDEBAR_KEY, "open") !== "collapsed", false);
      renderHomeView();
    } else if (ws === "catalog") {
      activateJqueryTab(0);
      if (state.sideFilter === "admin") setSideFilter("all");
      setSidebarOpen(true, false);
      syncViewSwitcher("table");
    } else if (ws === "admin") {
      activateJqueryTab(0);
      setSidebarOpen(true, false);
      setSideFilter("admin");
    } else if (ws === "studio") {
      setSidebarOpen(false, false);
      activateJqueryTab(1);
      loadEmbeddedStudio(false);
    } else if (ws === "graph") {
      setSidebarOpen(false, false);
      activateJqueryTab(3);
      if (!state.erdInitialized && typeof window.openRelationShip === "function") {
        state.erdInitialized = true;
        try { window.openRelationShip(); } catch (e) {}
      }
    } else if (ws === "monitor") {
      setSidebarOpen(false, false);
      setMonitorSubtab(state.monitorSubtab || "studio");
    }

    updateBreadcrumb();
  }

  function setMonitorSubtab(sub) {
    if (sub !== "studio" && sub !== "etl" && sub !== "dq") sub = "studio";
    state.monitorSubtab = sub;
    document.body.setAttribute("data-dg-monitor-sub", sub);

    var btns = document.querySelectorAll("#dgMonitorBar .dg-subtab-btn");
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle("dg-subtab-active", btns[i].getAttribute("data-sub") === sub);
    }

    if (sub === "studio") {
      loadEmbeddedMonitor(false);
    } else if (sub === "etl") {
      activateJqueryTab(4);
      var etlFrame = document.getElementById("etlMonitorIframe");
      var etlEmpty = document.getElementById("dgEtlEmptyState");
      if (etlFrame && etlEmpty) {
        var hasSrc = !!(etlFrame.getAttribute("src") || etlFrame.getAttribute("data-src"));
        etlFrame.style.display = hasSrc ? "block" : "none";
        etlEmpty.style.display = hasSrc ? "none" : "flex";
      }
    } else if (sub === "dq") {
      activateJqueryTab(5);
      var dqFrame = document.getElementById("appOtherIframe");
      var dqEmpty = document.getElementById("dgDqEmptyState");
      if (dqFrame && dqEmpty) {
        var hasDqSrc = !!(dqFrame.getAttribute("src") || dqFrame.getAttribute("data-src"));
        dqFrame.style.display = hasDqSrc ? "block" : "none";
        dqEmpty.style.display = hasDqSrc ? "none" : "flex";
      }
    }
    updateBreadcrumb();
  }

  function syncViewSwitcher(mode) {
    var btns = document.querySelectorAll("#dgViewSwitcher .dg-seg-btn");
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle("dg-seg-active", btns[i].getAttribute("data-view") === mode);
    }
  }

  function updateBreadcrumb() {
    var elWs = document.getElementById("dgBcWs");
    var elSep1 = document.getElementById("dgBcSep1");
    var elGrp = document.getElementById("dgBcGroup");
    var elSep2 = document.getElementById("dgBcSep2");
    var elTitle = document.getElementById("dgBcTitle");
    var elPill = document.getElementById("dgCodePill");
    if (!elWs) return;

    elWs.textContent = WS_LABELS[state.ws] || "DataGov";

    if ((state.ws === "catalog" || state.ws === "admin") && state.hasOpenedTable && state.activeMenuLabel) {
      elSep1.style.display = "";
      elGrp.style.display = state.activeMenuGroup ? "" : "none";
      elGrp.textContent = state.activeMenuGroup || "";
      elSep2.style.display = state.activeMenuGroup ? "" : "none";
      elTitle.style.display = "";
      elTitle.textContent = state.activeMenuLabel;
      var code = getCurrentTableCode();
      if (code && elPill) {
        elPill.style.display = "inline-flex";
        elPill.querySelector("span").textContent = code;
        elPill.setAttribute("data-code", code);
      } else if (elPill) {
        elPill.style.display = "none";
      }
    } else if (state.ws === "monitor") {
      elSep1.style.display = "";
      elGrp.style.display = "none";
      elSep2.style.display = "none";
      elTitle.style.display = "";
      elTitle.textContent = state.monitorSubtab === "etl" ? "ETL Monitor" : state.monitorSubtab === "dq" ? "Chất lượng dữ liệu" : "Giám sát nạp dữ liệu";
      if (elPill) elPill.style.display = "none";
    } else {
      elSep1.style.display = "none";
      elGrp.style.display = "none";
      elSep2.style.display = "none";
      elTitle.style.display = "none";
      if (elPill) elPill.style.display = "none";
    }
  }

  function getCurrentTableCode() {
    try {
      if (window.gAllObj && window.gAllObj.CurrentMeta && window.gAllObj.CurrentMeta.MyTable) {
        return String(window.gAllObj.CurrentMeta.MyTable);
      }
    } catch (e) {}
    return state.activeTableCode || "";
  }

  // =========================================================================
  // 6. Menu Tree Enhancer (Auto-hide empty groups, Pin stars, Filter tabs)
  // =========================================================================
  function isAdminGroupName(name) {
    var n = norm(name);
    return /quan tri|bao mat|phan quyen|admin|tham so|he thong|security|user|role|nguoi dung|danh muc tinh|cau hinh/.test(n);
  }

  function enhanceMenuTree() {
    var tree = document.getElementById("divTreeMenu");
    if (!tree) return;

    var allLinks = tree.querySelectorAll("a.list-group-item");
    var leaves = [];
    var nonEmptyGroups = 0;

    // First pass: tag leaves and compute group ownership
    for (var i = 0; i < allLinks.length; i++) {
      var a = allLinks[i];
      var isLeaf = !!a.querySelector("[data-icon='table'], .fa-table");
      if (!isLeaf) continue;

      var groupEl = null;
      var groupName = "";
      var container = a.parentElement && a.parentElement.closest ? a.parentElement.closest(".collapse, .list-group") : null;
      if (container && container.previousElementSibling && container.previousElementSibling.matches("a.list-group-item")) {
        groupEl = container.previousElementSibling;
        groupName = getCleanText(groupEl);
      }

      var label = getCleanText(a);
      if (!label) continue;
      var key = menuKey(a);
      // IMPORTANT: NEVER add CSS classes to bstreeview items (mainchat.js splits attr("class") to call fnMenuClick!)
      a.setAttribute("data-dg-leaf", "1");
      a.setAttribute("data-dg-key", key);
      if (groupName) a.setAttribute("data-dg-group", groupName);
      if (key === state.activeMenuKey) a.setAttribute("data-dg-active", "1");

      // Inject hover star button once
      if (!a.querySelector(".dg-star-btn")) {
        var star = document.createElement("span");
        star.className = "dg-star-btn" + (isPinned(key) ? " dg-pinned" : "");
        star.setAttribute("role", "button");
        star.setAttribute("tabindex", "-1");
        star.setAttribute("data-star-key", key);
        star.title = isPinned(key) ? "Bỏ ghim" : "Ghim lên đầu";
        star.innerHTML = SVG_ICONS.star;
        a.appendChild(star);
      } else {
        var existingStar = a.querySelector(".dg-star-btn");
        existingStar.classList.toggle("dg-pinned", isPinned(key));
      }

      leaves.push({ el: a, key: key, label: label, group: groupName, groupEl: groupEl });
    }

    // Second pass: detect empty parent groups & add child count badges (using data-* attrs only!)
    for (var j = 0; j < allLinks.length; j++) {
      var p = allLinks[j];
      if (p.getAttribute("data-dg-leaf") === "1") continue;
      var next = p.nextElementSibling;
      if (!next || (!next.classList.contains("list-group") && !next.classList.contains("collapse"))) continue;
      var childLeaves = next.querySelectorAll("a[data-dg-leaf='1']").length;
      p.setAttribute("data-dg-group-hdr", "1");
      var isTopLevel = p.parentElement === tree;
      if (childLeaves === 0) {
        p.setAttribute("data-dg-empty", "1");
        next.setAttribute("data-dg-empty", "1");
      } else {
        p.removeAttribute("data-dg-empty");
        next.removeAttribute("data-dg-empty");
        if (isTopLevel) nonEmptyGroups++;
        var badge = p.querySelector(".dg-group-cnt");
        if (!badge) {
          badge = document.createElement("span");
          badge.className = "dg-group-cnt";
          p.appendChild(badge);
        }
        badge.textContent = String(childLeaves);
      }
      var gName = getCleanText(p);
      p.setAttribute("data-dg-admin-group", isAdminGroupName(gName) ? "1" : "0");
    }

    state.leafIndex = leaves;
    state.groupCount = nonEmptyGroups;

    var cntEl = document.getElementById("dgSideCount");
    if (cntEl) cntEl.textContent = leaves.length + " bảng";

    applyAdminGroupFilter();
    if (state.sideFilter === "pinned" || state.sideFilter === "recent") renderSideFilterList();
    renderHomeView();
  }

  function getCleanText(el) {
    var clone = el.cloneNode(true);
    var remove = clone.querySelectorAll(".dg-star-btn, .dg-group-cnt");
    for (var i = 0; i < remove.length; i++) remove[i].remove();
    return clone.textContent.replace(/\s+/g, " ").trim();
  }

  function refreshPinUI() {
    var stars = document.querySelectorAll(".dg-star-btn[data-star-key]");
    for (var i = 0; i < stars.length; i++) {
      var k = stars[i].getAttribute("data-star-key");
      var pinned = isPinned(k);
      stars[i].classList.toggle("dg-pinned", pinned);
      stars[i].title = pinned ? "Bỏ ghim" : "Ghim lên đầu";
    }
    var hdrStar = document.getElementById("dgTablePinBtn");
    if (hdrStar && state.activeMenuKey) {
      var p2 = isPinned(state.activeMenuKey);
      hdrStar.classList.toggle("dg-pinned", p2);
      hdrStar.title = p2 ? "Bỏ ghim bảng này" : "Ghim bảng này";
    }
  }

  function setSideFilter(mode) {
    state.sideFilter = mode;
    var pills = document.querySelectorAll("#dgSideFilterBar .dg-side-pill");
    for (var i = 0; i < pills.length; i++) {
      pills[i].classList.toggle("dg-pill-active", pills[i].getAttribute("data-filter") === mode);
    }
    var tree = document.getElementById("divTreeMenu");
    var list = document.getElementById("dgSideFilterList");
    var banner = document.getElementById("dgAdminFilterBanner");
    if (banner) banner.style.display = mode === "admin" ? "flex" : "none";

    if (mode === "pinned" || mode === "recent") {
      if (tree) tree.style.display = "none";
      if (list) list.style.display = "block";
      renderSideFilterList();
    } else {
      if (tree) tree.style.display = "";
      if (list) list.style.display = "none";
      applyAdminGroupFilter();
    }
  }

  function applyAdminGroupFilter() {
    var tree = document.getElementById("divTreeMenu");
    if (!tree) return;
    var groups = tree.querySelectorAll("a[data-dg-group-hdr='1']");
    var onlyAdmin = state.sideFilter === "admin";
    var matchedAny = false;
    if (onlyAdmin) {
      for (var k = 0; k < groups.length; k++) {
        if (groups[k].getAttribute("data-dg-empty") !== "1" && groups[k].getAttribute("data-dg-admin-group") === "1") {
          matchedAny = true; break;
        }
      }
    }
    for (var i = 0; i < groups.length; i++) {
      var g = groups[i];
      var sub = g.nextElementSibling;
      var hide = onlyAdmin && matchedAny && g.getAttribute("data-dg-admin-group") !== "1";
      if (hide) {
        g.setAttribute("data-dg-admin-hidden", "1");
        if (sub && (sub.classList.contains("list-group") || sub.classList.contains("collapse"))) sub.setAttribute("data-dg-admin-hidden", "1");
      } else {
        g.removeAttribute("data-dg-admin-hidden");
        if (sub && (sub.classList.contains("list-group") || sub.classList.contains("collapse"))) sub.removeAttribute("data-dg-admin-hidden");
      }
    }
  }

  function renderSideFilterList() {
    var list = document.getElementById("dgSideFilterList");
    if (!list) return;
    var keys = state.sideFilter === "pinned" ? getPins() : getRecents();
    var map = {};
    state.leafIndex.forEach(function (it) { map[it.key] = it; });
    var rows = keys.map(function (k) { return map[k]; }).filter(Boolean);

    if (!rows.length) {
      list.innerHTML =
        '<div class="dg-side-empty">' +
        (state.sideFilter === "pinned"
          ? "Chưa có bảng nào được ghim.<br>Di chuột vào tên bảng và nhấn biểu tượng <strong>☆</strong> để ghim."
          : "Chưa có lịch sử mở bảng trong phiên này.") +
        "</div>";
      return;
    }

    var html = "";
    rows.forEach(function (it) {
      var act = it.key === state.activeMenuKey ? " dg-menu-active" : "";
      var pinCls = isPinned(it.key) ? " dg-pinned" : "";
      html +=
        '<div class="dg-flat-item' + act + '" data-open-key="' + esc(it.key) + '">' +
          '<div class="dg-flat-main">' +
            '<div class="dg-flat-title">' + esc(it.label) + "</div>" +
            (it.group ? '<div class="dg-flat-group">' + esc(it.group) + "</div>" : "") +
          "</div>" +
          '<span class="dg-star-btn' + pinCls + '" data-star-key="' + esc(it.key) + '" title="Ghim / Bỏ ghim">' + SVG_ICONS.star + "</span>" +
        "</div>";
    });
    list.innerHTML = html;
  }

  function openMenuByKey(key) {
    for (var i = 0; i < state.leafIndex.length; i++) {
      if (state.leafIndex[i].key === key) {
        state.leafIndex[i].el.click();
        return true;
      }
    }
    return false;
  }

  function onLeafActivated(a) {
    var key = a.getAttribute("data-dg-key") || menuKey(a);
    var label = getCleanText(a);
    var group = a.getAttribute("data-dg-group") || "";

    state.hasOpenedTable = true;
    state.activeMenuKey = key;
    state.activeMenuLabel = label;
    state.activeMenuGroup = group;
    rememberRecent(key);

    // Highlight active item using data-dg-active (never mutate class on bstreeview items!)
    var prev = document.querySelectorAll("#sidebar [data-dg-active='1']");
    for (var i = 0; i < prev.length; i++) prev[i].removeAttribute("data-dg-active");
    a.setAttribute("data-dg-active", "1");

    // Switch cleanly out of Home into Catalog (keep Admin if already in Admin)
    if (state.ws !== "admin") {
      state.ws = "catalog";
      document.body.setAttribute("data-dg-ws", "catalog");
      var railBtns = document.querySelectorAll("#dgRail .dg-rail-btn");
      for (var r = 0; r < railBtns.length; r++) {
        railBtns[r].classList.toggle("dg-rail-active", railBtns[r].getAttribute("data-ws") === "catalog");
      }
    }
    document.body.setAttribute("data-dg-has-table", "1");
    syncViewSwitcher("table");
    refreshPinUI();
    updateBreadcrumb();
    if (state.sideFilter === "recent") renderSideFilterList();

    // Update table metadata badge after legacy JS populates CurrentMeta
    setTimeout(syncTableMetaUI, 250);
    setTimeout(syncTableMetaUI, 1000);
  }

  // =========================================================================
  // 7. Personalized Workspace Home (replaces stock "Data System" hero)
  // =========================================================================
  function renderHomeView() {
    var host = document.getElementById("dgHomeView");
    if (!host) return;

    var user = state.userName || "Người dùng";
    var role = state.userRole || "USER";
    var pins = getPins();
    var recents = getRecents();
    var map = {};
    state.leafIndex.forEach(function (it) { map[it.key] = it; });

    var pinnedItems = pins.map(function (k) { return map[k]; }).filter(Boolean);
    var recentItems = recents.map(function (k) { return map[k]; }).filter(Boolean);
    var suggestedItems = state.leafIndex.slice(0, 6);

    var todayStr = "";
    try {
      todayStr = new Date().toLocaleDateString("vi-VN", { weekday: "long", day: "2-digit", month: "2-digit", year: "numeric" });
    } catch (e) {}

    var cardsHtml = function (items, emptyText) {
      if (!items.length) return '<div class="dg-home-empty">' + emptyText + "</div>";
      return '<div class="dg-home-cards">' + items.map(function (it) {
        var pinCls = isPinned(it.key) ? " dg-pinned" : "";
        return (
          '<div class="dg-table-card" data-open-key="' + esc(it.key) + '">' +
            '<div class="dg-table-card-top">' +
              '<span class="dg-table-card-ic">' + SVG_ICONS.table + "</span>" +
              '<span class="dg-star-btn' + pinCls + '" data-star-key="' + esc(it.key) + '" title="Ghim / Bỏ ghim">' + SVG_ICONS.star + "</span>" +
            "</div>" +
            '<div class="dg-table-card-title">' + esc(it.label) + "</div>" +
            '<div class="dg-table-card-meta">' + esc(it.group || "Danh mục dữ liệu") + "</div>" +
          "</div>"
        );
      }).join("") + "</div>";
    };

    host.innerHTML =
      '<div class="dg-home-inner">' +
        '<div class="dg-home-banner">' +
          '<div class="dg-home-greet">' +
            '<div class="dg-home-eyebrow">' + esc(todayStr) + ' · <span class="dg-status-pill"><span class="dg-dot-green"></span>Hệ thống sẵn sàng</span></div>' +
            '<h1>Xin chào, ' + esc(user) + ' <span class="dg-role-tag">' + esc(role) + "</span></h1>" +
            '<p>Bắt đầu nhanh với bảng dữ liệu đã ghim, viết SQL ở Biến đổi dữ liệu, hoặc nhấn <kbd>Ctrl K</kbd> để tìm mọi danh mục trong nháy mắt.</p>' +
          "</div>" +
          '<div class="dg-home-quick">' +
            '<button type="button" class="dg-quick-btn dg-quick-primary" data-goto-ws="studio">' + SVG_ICONS.zap + '<span>Biến đổi dữ liệu</span></button>' +
            '<button type="button" class="dg-quick-btn" data-goto-ws="catalog">' + SVG_ICONS.catalog + '<span>Khám phá Danh mục</span></button>' +
            '<button type="button" class="dg-quick-btn" data-goto-ws="graph">' + SVG_ICONS.graph + '<span>Sơ đồ ERD</span></button>' +
            '<button type="button" class="dg-quick-btn" data-goto-ws="monitor">' + SVG_ICONS.monitor + '<span>Giám sát Job</span></button>' +
          "</div>" +
        "</div>" +

        '<div class="dg-kpi-row">' +
          '<div class="dg-kpi-card"><div class="dg-kpi-label">Bảng được cấp quyền</div><div class="dg-kpi-val">' + state.leafIndex.length + '</div><div class="dg-kpi-sub">Phân quyền trực tiếp theo Role</div></div>' +
          '<div class="dg-kpi-card"><div class="dg-kpi-label">Nhóm danh mục hoạt động</div><div class="dg-kpi-val">' + state.groupCount + '</div><div class="dg-kpi-sub">Đã tự động ẩn nhóm trống</div></div>' +
          '<div class="dg-kpi-card"><div class="dg-kpi-label">Bảng đã ghim</div><div class="dg-kpi-val">' + pinnedItems.length + '</div><div class="dg-kpi-sub">Truy cập 1 chạm từ thanh bên</div></div>' +
          '<div class="dg-kpi-card"><div class="dg-kpi-label">Truy cập gần đây</div><div class="dg-kpi-val">' + recentItems.length + '</div><div class="dg-kpi-sub">Lưu tự động trên trình duyệt</div></div>' +
        "</div>" +

        '<div class="dg-home-section">' +
          '<div class="dg-section-head"><h2>' + (pinnedItems.length ? "Bảng đã ghim" : "Gợi ý truy cập nhanh") + '</h2><button type="button" class="dg-link-btn" id="dgHomeOpenPal">Tìm tất cả (Ctrl+K)</button></div>' +
          cardsHtml(pinnedItems.length ? pinnedItems : suggestedItems, "Đang tải danh mục bảng từ máy chủ…") +
        "</div>" +

        (recentItems.length
          ? '<div class="dg-home-section"><div class="dg-section-head"><h2>Mở gần đây</h2></div>' + cardsHtml(recentItems.slice(0, 6), "") + "</div>"
          : "") +
      "</div>";
  }

  // =========================================================================
  // 8. Table Workspace Enhancements (Header, Selection Bar, Inspector Drawer)
  // =========================================================================
  function syncTableMetaUI() {
    var code = getCurrentTableCode();
    var codeBadge = document.getElementById("dgTableCodeBadge");
    if (codeBadge) {
      if (code) {
        codeBadge.textContent = code;
        codeBadge.style.display = "inline-flex";
        codeBadge.setAttribute("data-code", code);
      } else {
        codeBadge.style.display = "none";
      }
    }
    var titleEl = document.getElementById("divTableName001");
    if (titleEl && titleEl.textContent.trim() && !state.activeMenuLabel) {
      state.activeMenuLabel = titleEl.textContent.trim();
    }
    updateBreadcrumb();
    syncTableSelectionAndCount();
  }

  function syncTableSelectionAndCount() {
    var countBadge = document.getElementById("dgRowCountBadge");
    var selBar = document.getElementById("dgSelectionBar");
    var selCntEl = document.getElementById("dgSelCount");
    var totalRows = 0;
    var activeRows = 0;
    var selectedRows = [];

    if (window.gTable && typeof window.gTable.getDataCount === "function") {
      try {
        totalRows = window.gTable.getDataCount() || 0;
        activeRows = window.gTable.getDataCount("active") || 0;
        selectedRows = window.gTable.getSelectedRows ? window.gTable.getSelectedRows() : [];
      } catch (e) {}
    }

    if (countBadge) {
      if (totalRows > 0) {
        countBadge.textContent = activeRows !== totalRows ? (activeRows + " / " + totalRows + " dòng") : (totalRows + " dòng");
        countBadge.style.display = "inline-flex";
      } else {
        countBadge.style.display = "none";
      }
    }

    var selCount = selectedRows.length;
    if (!selCount) {
      var domSel = document.querySelectorAll("#divTableList001 .tabulator-row.tabulator-selected");
      selCount = domSel.length;
    }

    if (selCount > 0 && selectedRows.length > 0) {
      try { state.lastRowData = selectedRows[selectedRows.length - 1].getData(); } catch (e) {}
    }

    if (selBar && selCntEl) {
      selBar.classList.toggle("dg-sel-visible", selCount > 0);
      document.body.setAttribute("data-dg-sel", selCount > 0 ? "1" : "0");
      selCntEl.textContent = "Đã chọn " + selCount + " dòng";
      var btnCopy = document.getElementById("btnTableCopy");
      var btnDel = document.getElementById("btnTableDel");
      var sbCopy = document.getElementById("dgSelCopy");
      var sbDel = document.getElementById("dgSelDel");
      if (sbCopy) sbCopy.style.display = (btnCopy && !btnCopy.classList.contains("disabled") && btnCopy.style.display !== "none") ? "" : "none";
      if (sbDel) sbDel.style.display = (btnDel && !btnDel.classList.contains("disabled") && btnDel.style.display !== "none") ? "" : "none";
    }
  }

  function openInspectorDrawer(rowData) {
    var drawer = document.getElementById("dgInspectorDrawer");
    if (!drawer) return;

    var data = rowData || state.lastRowData;
    if (!data && window.gTable) {
      try {
        var sel = window.gTable.getSelectedRows();
        if (sel && sel.length) data = sel[0].getData();
        else {
          var rows = window.gTable.getRows("active");
          if (rows && rows.length) data = rows[0].getData();
        }
      } catch (e) {}
    }
    if (!data) {
      if (window.toastr) toastr.info("Hãy tải dữ liệu bảng và chọn một dòng để xem chi tiết.");
      return;
    }
    state.lastRowData = data;
    state.inspectorOpen = true;
    drawer.classList.add("dg-drawer-open");
    renderInspectorContent(data, "");
    var search = document.getElementById("dgInspectorSearch");
    if (search) { search.value = ""; }
  }

  function closeInspectorDrawer() {
    var drawer = document.getElementById("dgInspectorDrawer");
    if (drawer) drawer.classList.remove("dg-drawer-open");
    state.inspectorOpen = false;
  }

  function renderInspectorContent(data, filterQuery) {
    var body = document.getElementById("dgInspectorBody");
    var sub = document.getElementById("dgInspectorSub");
    if (!body) return;
    if (sub) sub.textContent = (state.activeMenuLabel || "Bản ghi") + (getCurrentTableCode() ? " · " + getCurrentTableCode() : "");

    // Build field -> human title map from Tabulator columns
    var colMeta = [];
    var seen = {};
    if (window.gTable && typeof window.gTable.getColumns === "function") {
      try {
        window.gTable.getColumns().forEach(function (c) {
          var def = c.getDefinition ? c.getDefinition() : {};
          var field = def.field;
          if (field == null || field === "" || def.formatter === "rowSelection") return;
          seen[String(field)] = true;
          colMeta.push({ field: String(field), title: def.title || String(field) });
        });
      } catch (e) {}
    }
    Object.keys(data).forEach(function (k) {
      if (!seen[k]) colMeta.push({ field: k, title: k });
    });

    var nq = norm(filterQuery || "");
    var rows = colMeta.filter(function (m) {
      var val = data[m.field];
      if (!nq) return true;
      return norm(m.title + " " + m.field + " " + (val == null ? "" : val)).indexOf(nq) >= 0;
    });

    if (!rows.length) {
      body.innerHTML = '<div class="dg-insp-empty">Không có trường nào khớp bộ lọc.</div>';
      return;
    }

    body.innerHTML = rows.map(function (m) {
      var raw = data[m.field];
      var isEmpty = raw === null || raw === undefined || raw === "";
      var display = isEmpty ? "—" : (typeof raw === "object" ? JSON.stringify(raw) : String(raw));
      return (
        '<div class="dg-insp-row">' +
          '<div class="dg-insp-head">' +
            '<span class="dg-insp-label" title="' + esc(m.title) + '">' + esc(m.title) + "</span>" +
            (!isEmpty ? '<button type="button" class="dg-insp-copy" data-copy-val="' + esc(display) + '" title="Sao chép giá trị">' + SVG_ICONS.copy + "</button>" : "") +
          "</div>" +
          '<div class="dg-insp-val' + (isEmpty ? " dg-val-empty" : "") + '">' + esc(display) + "</div>" +
        "</div>"
      );
    }).join("");
  }

  // =========================================================================
  // 9. User Info, Guide Button Mirror, Shortcuts Modal
  // =========================================================================
  function syncUserInfo() {
    var uEl = document.getElementById("lblUserName");
    var rEl = document.getElementById("lblUserRole");
    var user = uEl ? uEl.textContent.trim() : "";
    var role = rEl ? rEl.textContent.trim() : "";
    if (!user && window.gAllObj && window.gAllObj.VarLists) user = window.gAllObj.VarLists.UserName || "";
    if (!role && window.gAllObj && window.gAllObj.Users && user && window.gAllObj.Users[user]) role = window.gAllObj.Users[user].role || "";

    var changed = user !== state.userName || role !== state.userRole;
    state.userName = user;
    state.userRole = role;

    var initials = (user || "DG").replace(/[^A-Za-z0-9]/g, "").slice(0, 2).toUpperCase() || "DG";
    var av = document.getElementById("dgUserAvatar");
    if (av) av.textContent = initials;
    var dav = document.getElementById("dgDropAvatar");
    if (dav) dav.textContent = initials;
    var du = document.getElementById("dgDropUser");
    if (du) du.textContent = user || "Tài khoản DataGov";
    var dr = document.getElementById("dgDropRole");
    if (dr) dr.textContent = role || "USER";

    var admin = isAdminRole();
    var adminRail = document.getElementById("dgRailAdmin");
    if (adminRail) adminRail.style.display = admin ? "" : "none";

    // Sync monitor subtabs visibility with #tabETL / #tabAppOther
    var tabEtl = document.getElementById("tabETL");
    var tabDq = document.getElementById("tabAppOther");
    var subEtl = document.getElementById("dgSubEtl");
    var subDq = document.getElementById("dgSubDq");
    if (subEtl) subEtl.style.display = (admin || (tabEtl && tabEtl.style.display !== "none")) ? "" : "none";
    if (subDq) subDq.style.display = (admin || (tabDq && tabDq.style.display !== "none")) ? "" : "none";

    if (changed) renderHomeView();
  }

  function syncGuideButton() {
    var legacy = document.getElementById("divGuideButton");
    var hdrBtn = document.getElementById("dgHeaderGuideBtn");
    if (!hdrBtn) return;
    var show = document.body.classList.contains("dg-ws-on") || (legacy && legacy.style.display !== "none");
    hdrBtn.style.display = show ? "inline-flex" : "none";
  }

  var GUIDE_MODULES = [
    {
      page: "explore",
      aliases: ["explore", "asset", "glossary", "bulkcols"],
      badge: "Danh mục",
      title: "Danh mục dữ liệu & Thuật ngữ nghiệp vụ",
      desc: "Tra cứu tập trung tài sản dữ liệu, từ điển cột, thuật ngữ KPI và phân cấp miền dữ liệu.",
      steps: [
        "Tìm nhanh bằng ô tìm kiếm trên cùng (nhấn /) hoặc lọc theo hệ thống nguồn, miền, chủ sở hữu.",
        "Chuyển sang tab Thuật ngữ để xem Danh sách, Cây phân cấp hoặc Đồ thị quan hệ giữa các KPI.",
        "Dùng Chỉnh sửa hàng loạt cột để gắn mô tả, thuật ngữ và phân loại dữ liệu cá nhân nhanh theo lô."
      ],
      cta: "Mở Danh mục dữ liệu"
    },
    {
      page: "studio",
      aliases: ["studio"],
      badge: "Khai thác SQL",
      title: "Biến đổi dữ liệu (Oracle → StarRocks)",
      desc: "Soạn câu lệnh SQL tương thích Oracle, xem bản biên dịch StarRocks tức thì, chạy thử và nạp dữ liệu.",
      steps: [
        "Đặt tên model: chọn tiền tố DM_ cho bảng xử lý trung gian (mặc định) hoặc RPT_ cho bảng kết quả báo cáo cuối.",
        "Nhập SQL ở tab Soạn SQL, nhấn Song song để đối chiếu ngay mã StarRocks ở khung bên cạnh (chỉ đọc).",
        "Nhấn Chạy thử (Ctrl+Enter) để xem trước tối đa 200 dòng, sau đó Lưu (Ctrl+S) và Nạp dữ liệu hoặc đặt lịch chạy."
      ],
      cta: "Mở Biến đổi dữ liệu"
    },
    {
      page: "quality",
      aliases: ["quality"],
      badge: "Chất lượng",
      title: "Chất lượng dữ liệu (DQ)",
      desc: "Thiết lập quy tắc kiểm tra dữ liệu theo chuẩn DAMA và theo dõi điểm chất lượng kho dữ liệu.",
      steps: [
        "Tạo quy tắc kiểm tra theo 6 chiều: Đầy đủ, Hợp lệ, Duy nhất, Nhất quán, Kịp thời và Chính xác.",
        "Chạy kiểm tra trực tiếp từng quy tắc hoặc toàn bộ bộ quy tắc để phát hiện bản ghi bất thường.",
        "Theo dõi lịch sử chạy và xu hướng chất lượng theo từng bảng mục tiêu."
      ],
      cta: "Mở Chất lượng dữ liệu"
    },
    {
      page: "security",
      aliases: ["security"],
      badge: "Bảo mật",
      title: "Bảo mật & Dữ liệu cá nhân (DLCN)",
      desc: "Kiểm soát phân loại dữ liệu cá nhân, chính sách che dữ liệu (Masking) và phân quyền theo dòng (RLS).",
      steps: [
        "Rà soát danh sách cột nghi ngờ chứa dữ liệu cá nhân (PII) và xác nhận mức độ nhạy cảm.",
        "Thiết lập chính sách che dữ liệu (che một phần, băm hoặc ẩn) cho các vai trò không có thẩm quyền.",
        "Cấu hình quy tắc lọc dữ liệu theo đơn vị/tỉnh (RLS) áp dụng tự động khi truy vấn."
      ],
      cta: "Mở Bảo mật dữ liệu"
    },
    {
      page: "inbox",
      aliases: ["inbox"],
      badge: "Kiểm duyệt",
      title: "Phê duyệt thay đổi (Maker–Checker)",
      desc: "Quy trình đề xuất — kiểm duyệt minh bạch cho mọi thay đổi hồ sơ, thuật ngữ, phân quyền và bảng tham số.",
      steps: [
        "Mục Cần tôi duyệt hiển thị các đề xuất chờ phê duyệt kèm bảng so sánh chi tiết giá trị trước và sau.",
        "Mục Đề xuất của tôi giúp theo dõi trạng thái chờ duyệt, đã áp dụng hoặc bị từ chối.",
        "Mọi quyết định duyệt/từ chối đều được ghi nhận đầy đủ vào lịch sử và nhật ký kiểm toán."
      ],
      cta: "Mở Phê duyệt"
    },
    {
      page: "vars",
      aliases: ["vars", "monitor", "admin", "people", "audit"],
      badge: "Vận hành",
      title: "Biến hệ thống @@ & Giám sát nạp dữ liệu",
      desc: "Quản lý biến dùng chung cho mọi model SQL và theo dõi tiến độ, lỗi, lịch chạy tự động.",
      steps: [
        "Tạo biến dùng chung dạng @@TEN_BIEN@@ (VD: @@NGAY_BC@@) một lần duy nhất để tái sử dụng trong Biến đổi dữ liệu.",
        "Mở Giám sát nạp dữ liệu để theo dõi tiến trình đang chạy, nhóm lỗi phổ biến và biểu đồ thời gian xử lý.",
        "Quản trị viên cấu hình chính sách duyệt, tài khoản, vai trò và tra cứu nhật ký kiểm toán tại Quản trị hệ thống."
      ],
      cta: "Mở Tham số dùng chung"
    }
  ];

  function openGuideModal(initialTab) {
    var existing = document.getElementById("dgShortcutsModal");
    if (existing) existing.remove();
    var curPage = (window.dgWorkspace && typeof window.dgWorkspace.page === "function") ? window.dgWorkspace.page() : "home";
    var tab = initialTab === "keys" ? "keys" : "guide";
    var back = document.createElement("div");
    back.id = "dgShortcutsModal";
    back.className = "dg-modal-backdrop";

    var cardsHtml = GUIDE_MODULES.map(function (m) {
      var isCur = m.aliases.indexOf(curPage) >= 0;
      return (
        '<div class="dg-guide-card' + (isCur ? " is-current" : "") + '">' +
          '<div class="dg-guide-card-top">' +
            '<span class="dg-guide-badge">' + m.badge + "</span>" +
            (isCur ? '<span class="dg-guide-cur">Đang xem</span>' : "") +
          "</div>" +
          "<h4>" + m.title + "</h4>" +
          '<p class="dg-guide-desc">' + m.desc + "</p>" +
          '<ol class="dg-guide-steps">' + m.steps.map(function (s) { return "<li>" + s + "</li>"; }).join("") + "</ol>" +
          '<div class="dg-guide-card-ft">' +
            '<button type="button" class="dg-guide-go" data-go-page="' + m.page + '">' + m.cta + " →</button>" +
          "</div>" +
        "</div>"
      );
    }).join("");

    var keysHtml =
      '<div class="dg-guide-kgrp">Điều hướng toàn nền tảng</div>' +
      '<div class="dg-sc-row"><span>Tìm kiếm nhanh toàn hệ thống (bảng, tài sản, thuật ngữ, chức năng)</span><span><kbd>/</kbd> hoặc <kbd>Ctrl K</kbd></span></div>' +
      '<div class="dg-sc-row"><span>Thu gọn / Mở rộng menu bên trái</span><kbd>Ctrl \\</kbd></div>' +
      '<div class="dg-sc-row"><span>Về Trang chủ</span><kbd>Alt 1</kbd></div>' +
      '<div class="dg-sc-row"><span>Mở Danh mục dữ liệu</span><kbd>Alt 2</kbd></div>' +
      '<div class="dg-sc-row"><span>Mở Biến đổi dữ liệu</span><kbd>Alt 3</kbd></div>' +
      '<div class="dg-sc-row"><span>Mở Giám sát nạp dữ liệu</span><kbd>Alt 5</kbd></div>' +
      '<div class="dg-sc-row"><span>Đóng hộp thoại / ngăn trượt đang mở</span><kbd>Esc</kbd></div>' +
      '<div class="dg-guide-kgrp" style="margin-top:14px">Thao tác trong Biến đổi dữ liệu</div>' +
      '<div class="dg-sc-row"><span>Chạy thử câu lệnh SQL (tối đa 200 dòng, chỉ đọc)</span><kbd>Ctrl Enter</kbd></div>' +
      '<div class="dg-sc-row"><span>Kiểm tra cú pháp & Lưu model</span><kbd>Ctrl S</kbd></div>' +
      '<div class="dg-sc-row"><span>Mở danh sách model đã lưu</span><kbd>Ctrl K</kbd></div>' +
      '<div class="dg-sc-row"><span>Gợi ý chèn biến hệ thống trong trình soạn thảo</span><kbd>@@</kbd></div>';

    var hasPdf = typeof window.fnDownloadGuide === "function";
    back.innerHTML =
      '<div class="dg-modal-card dg-guide-modal" role="dialog" aria-modal="true" aria-label="Hướng dẫn sử dụng VNPT DataGov">' +
        '<div class="dg-modal-hd dg-guide-hd">' +
          '<div>' +
            '<strong>Hướng dẫn sử dụng VNPT DataGov</strong>' +
            '<div class="dg-guide-sub">Tổng quan quy trình thao tác từng phân hệ và phím tắt nhanh</div>' +
          "</div>" +
          '<button type="button" class="dg-icon-btn" id="dgCloseShortcuts" aria-label="Đóng">' + SVG_ICONS.close + "</button>" +
        "</div>" +
        '<div class="dg-guide-tabs" role="tablist">' +
          '<button type="button" class="dg-guide-tab' + (tab === "guide" ? " active" : "") + '" data-gtab="guide">Hướng dẫn từng phân hệ</button>' +
          '<button type="button" class="dg-guide-tab' + (tab === "keys" ? " active" : "") + '" data-gtab="keys">Phím tắt nhanh</button>' +
        "</div>" +
        '<div class="dg-modal-bd dg-guide-bd">' +
          '<div class="dg-guide-pane' + (tab === "guide" ? "" : " hidden") + '" data-gpane="guide">' +
            '<div class="dg-guide-grid">' + cardsHtml + "</div>" +
          "</div>" +
          '<div class="dg-guide-pane' + (tab === "keys" ? "" : " hidden") + '" data-gpane="keys">' + keysHtml + "</div>" +
        "</div>" +
        '<div class="dg-guide-ft">' +
          '<span class="dg-guide-tip">Mẹo: Nhấn <kbd>/</kbd> ở bất kỳ màn hình nào để mở hộp tìm kiếm và điều hướng tức thì.</span>' +
          (hasPdf ? '<button type="button" class="dg-btn dg-btn-ghost" id="dgGuidePdfBtn">Tải tài liệu hướng dẫn</button>' : "") +
        "</div>" +
      "</div>";

    back.addEventListener("mousedown", function (e) {
      if (e.target === back) back.remove();
    });
    document.body.appendChild(back);

    var cBtn = document.getElementById("dgCloseShortcuts");
    if (cBtn) cBtn.addEventListener("click", function () { back.remove(); });
    back.querySelectorAll(".dg-guide-tab").forEach(function (tb) {
      tb.addEventListener("click", function () {
        var next = tb.getAttribute("data-gtab");
        back.querySelectorAll(".dg-guide-tab").forEach(function (b) { b.classList.toggle("active", b === tb); });
        back.querySelectorAll(".dg-guide-pane").forEach(function (p) { p.classList.toggle("hidden", p.getAttribute("data-gpane") !== next); });
      });
    });
    back.querySelectorAll("[data-go-page]").forEach(function (gb) {
      gb.addEventListener("click", function () {
        var pg = gb.getAttribute("data-go-page");
        back.remove();
        if (window.dgWorkspace && typeof window.dgWorkspace.go === "function") {
          window.dgWorkspace.show();
          window.dgWorkspace.go(pg);
        } else {
          switchWorkspace(pg === "explore" ? "catalog" : pg);
        }
      });
    });
    var pdfBtn = document.getElementById("dgGuidePdfBtn");
    if (pdfBtn) pdfBtn.addEventListener("click", function () {
      if (typeof window.fnDownloadGuide === "function") window.fnDownloadGuide();
    });
  }
  function openShortcutsModal() { openGuideModal("keys"); }

  // =========================================================================
  // 10. Mount Unified Enterprise App Shell
  // =========================================================================
  function mountShell() {
    var mainTabs = document.getElementById("MainTabs001");
    var header = document.querySelector(".header-custom .card-header");
    var sidebar = document.getElementById("sidebar");
    if (!mainTabs || !header || !sidebar) return;
    if (mainTabs.getAttribute("data-dg-mounted") === "1") return;
    mainTabs.setAttribute("data-dg-mounted", "1");
    state.mounted = true;

    document.body.classList.remove("dg-login-body");
    document.body.classList.add("dg-app-body");
    document.body.setAttribute("data-dg-ws", "home");
    document.body.setAttribute("data-dg-has-table", "0");
    document.body.setAttribute("data-dg-monitor-sub", "studio");
    setDensity(state.density);
    setSidebarOpen(state.sideOpen, false);

    // 10.1 Build Single 50px Fixed Top Header
    var leftSlot = header.children[0];
    var rightSlot = header.querySelector(".header-right-side");
    if (leftSlot) {
      leftSlot.classList.add("dg-hdr-left");
      var toggleBtn = document.getElementById("btnSidebarToggle");
      if (toggleBtn) {
        toggleBtn.innerHTML = SVG_ICONS.sidebar;
        toggleBtn.title = "Thu gọn / Mở danh mục (Ctrl+\\)";
      }
      var brand = document.createElement("button");
      brand.type = "button";
      brand.id = "dgBrandBtn";
      brand.className = "dg-hdr-brand";
      brand.title = "Về Tổng quan (Alt+1)";
      brand.innerHTML = '<span class="dg-hdr-mark">DG</span><span class="dg-hdr-title">DataGov</span>';
      brand.addEventListener("click", function () {
        if (window.dgWorkspace) window.dgWorkspace.go("home");
        else switchWorkspace("home");
      });
      leftSlot.appendChild(brand);

      var bc = document.createElement("div");
      bc.id = "dgBreadcrumb";
      bc.className = "dg-breadcrumb";
      bc.innerHTML =
        '<span id="dgBcWs" class="dg-bc-ws">Tổng quan</span>' +
        '<span id="dgBcSep1" class="dg-bc-sep" style="display:none">/</span>' +
        '<span id="dgBcGroup" class="dg-bc-grp" style="display:none"></span>' +
        '<span id="dgBcSep2" class="dg-bc-sep" style="display:none">/</span>' +
        '<span id="dgBcTitle" class="dg-bc-cur" style="display:none"></span>' +
        '<button type="button" id="dgCodePill" class="dg-code-pill" style="display:none" title="Click để sao chép tên bảng vật lý"><span></span>' + SVG_ICONS.copy + "</button>";
      leftSlot.appendChild(bc);

      var codePill = bc.querySelector("#dgCodePill");
      codePill.addEventListener("click", function () {
        var c = this.getAttribute("data-code");
        if (c) copyText(c, "tên bảng " + c);
      });
    }

    // Center Command Palette slot
    var centerSlot = document.createElement("div");
    centerSlot.id = "dgHeaderCenter";
    centerSlot.className = "dg-hdr-center";
    if (rightSlot) header.insertBefore(centerSlot, rightSlot);
    else header.appendChild(centerSlot);

    // Move existing #dgPaletteBtn into centerSlot if already created
    var existingPal = document.getElementById("dgPaletteBtn");
    if (existingPal) centerSlot.appendChild(existingPal);

    // Right slot: Guide + Quick SQL Studio + User Avatar Dropdown
    if (rightSlot) {
      var guideBtn = document.createElement("button");
      guideBtn.type = "button";
      guideBtn.id = "dgHeaderGuideBtn";
      guideBtn.className = "dg-icon-btn";
      guideBtn.style.display = "none";
      guideBtn.title = "Hướng dẫn sử dụng & Phím tắt";
      guideBtn.setAttribute("aria-label", "Hướng dẫn sử dụng & Phím tắt");
      guideBtn.innerHTML = SVG_ICONS.help;
      guideBtn.addEventListener("click", function () {
        openGuideModal("guide");
      });

      var studioQuick = document.createElement("button");
      studioQuick.type = "button";
      studioQuick.id = "dgHeaderStudioBtn";
      studioQuick.className = "dg-hdr-studio-btn";
      studioQuick.title = "Mở Biến đổi dữ liệu — Alt+3";
      studioQuick.innerHTML = SVG_ICONS.zap + "<span>Biến đổi dữ liệu</span>";
      studioQuick.addEventListener("click", function () { switchWorkspace("studio"); });

      var userWrap = document.createElement("div");
      userWrap.id = "dgUserWrap";
      userWrap.className = "dg-user-wrap";
      var isDarkNow = getTheme() === "dark";
      userWrap.innerHTML =
        '<button type="button" id="dgUserBtn" class="dg-user-btn" aria-haspopup="true" aria-expanded="false">' +
          '<span id="dgUserAvatar" class="dg-user-avatar">DG</span>' +
          '<span id="dgUserIdentity" class="dg-user-identity"></span>' +
          '<span class="dg-user-chev">' + SVG_ICONS.chevDown + "</span>" +
        "</button>" +
        '<div id="dgUserMenu" class="dg-user-menu" role="menu">' +
          '<div class="dg-drop-head">' +
            '<span id="dgDropAvatar" class="dg-drop-head-av">DG</span>' +
            '<div class="dg-drop-head-tx">' +
              '<div id="dgDropUser" class="dg-drop-user">Tài khoản DataGov</div>' +
              '<div id="dgDropRole" class="dg-drop-role">USER</div>' +
            "</div>" +
          "</div>" +
          '<button type="button" class="dg-drop-item" id="dgDropTheme">' +
            '<span id="dgDropThemeIco" style="display:inline-flex">' + (isDarkNow ? SVG_ICONS.sun : SVG_ICONS.moon) + "</span>" +
            '<span>Chế độ giao diện</span>' +
            '<span id="dgDropThemePill" class="dg-drop-pill">' + (isDarkNow ? "Tối" : "Sáng") + "</span>" +
          "</button>" +
          '<button type="button" class="dg-drop-item" id="dgDropPass">' + SVG_ICONS.lock + "<span>Đổi mật khẩu</span></button>" +
          '<button type="button" class="dg-drop-item" id="dgDropKeys">' + SVG_ICONS.keyboard + "<span>Hướng dẫn & phím tắt</span></button>" +
          '<div class="dg-drop-sep"></div>' +
          '<button type="button" class="dg-drop-item dg-drop-danger" id="dgDropLogout">' + SVG_ICONS.logout + "<span>Đăng xuất</span></button>" +
        "</div>";

      // Move legacy #lblUserName & #lblUserRole inside #dgUserIdentity (100% ID preservation!)
      var ident = userWrap.querySelector("#dgUserIdentity");
      var uSpan = document.getElementById("lblUserName");
      var rSpan = document.getElementById("lblUserRole");
      if (uSpan) ident.appendChild(uSpan);
      if (rSpan) ident.appendChild(rSpan);

      rightSlot.appendChild(guideBtn);
      rightSlot.appendChild(studioQuick);
      rightSlot.appendChild(userWrap);

      var userBtn = userWrap.querySelector("#dgUserBtn");
      var userMenu = userWrap.querySelector("#dgUserMenu");
      userBtn.addEventListener("click", function (ev) {
        ev.stopPropagation();
        // Close overlapping notification or search popovers cleanly
        var nf = document.getElementById("dgWsNotif");
        if (nf) nf.remove();
        document.querySelectorAll(".ws-suggest.open").forEach(function (d) { d.classList.remove("open"); });
        var open = userMenu.classList.toggle("dg-menu-open");
        userBtn.setAttribute("aria-expanded", open ? "true" : "false");
        if (open) syncUserInfo();
      });
      userWrap.querySelector("#dgDropTheme").addEventListener("click", function (ev) {
        ev.stopPropagation();
        window.dgTheme.toggle();
      });
      userWrap.querySelector("#dgDropPass").addEventListener("click", function (ev) {
        ev.stopPropagation();
        userMenu.classList.remove("dg-menu-open");
        userBtn.setAttribute("aria-expanded", "false");
        if (typeof window.openChangePasswordForm === "function") window.openChangePasswordForm();
      });
      userWrap.querySelector("#dgDropKeys").addEventListener("click", function () {
        userMenu.classList.remove("dg-menu-open");
        userBtn.setAttribute("aria-expanded", "false");
        if (window.dgWsHelp && document.body.classList.contains("dg-ws-on")) {
          window.dgWsHelp.open("general");
        } else {
          openShortcutsModal();
        }
      });
      userWrap.querySelector("#dgDropLogout").addEventListener("click", function () {
        userMenu.classList.remove("dg-menu-open");
        userBtn.setAttribute("aria-expanded", "false");
        if (window.jQuery && window.jQuery("#logoutModal").length) window.jQuery("#logoutModal").modal("show");
        else if (typeof window.fnLogoutSubmit === "function") window.fnLogoutSubmit();
      });
    }

    // 10.2 Inject Persistent Left Icon Rail (56px)
    var wrapper = document.querySelector(".wrapper") || document.body;
    var rail = document.createElement("aside");
    rail.id = "dgRail";
    rail.setAttribute("aria-label", "Điều hướng chính");
    rail.innerHTML =
      '<div class="dg-rail-top">' +
        '<button type="button" class="dg-rail-btn dg-rail-active" data-ws="home" title="Tổng quan (Alt+1)">' + SVG_ICONS.home + '<span>Tổng quan</span></button>' +
        '<button type="button" class="dg-rail-btn" data-ws="catalog" title="Dữ liệu &amp; Danh mục (Alt+2)">' + SVG_ICONS.catalog + '<span>Dữ liệu</span></button>' +
        '<button type="button" class="dg-rail-btn" data-ws="studio" title="Biến đổi dữ liệu (Alt+3)">' + SVG_ICONS.studio + '<span>Biến đổi</span></button>' +
        '<button type="button" class="dg-rail-btn" data-ws="graph" title="Sơ đồ ERD &amp; Lineage (Alt+4)">' + SVG_ICONS.graph + '<span>Sơ đồ</span></button>' +
        '<button type="button" class="dg-rail-btn" data-ws="monitor" title="Giám sát nạp dữ liệu &amp; ETL (Alt+5)">' + SVG_ICONS.monitor + '<span>Giám sát</span></button>' +
        '<button type="button" class="dg-rail-btn" id="dgRailAdmin" data-ws="admin" title="Quản trị hệ thống (Alt+6)" style="display:none">' + SVG_ICONS.admin + '<span>Quản trị</span></button>' +
      "</div>" +
      '<div class="dg-rail-bottom">' +
        '<button type="button" class="dg-rail-btn dg-rail-util" id="dgRailKeys" title="Phím tắt bàn phím">' + SVG_ICONS.keyboard + "</button>" +
      "</div>";
    wrapper.insertBefore(rail, wrapper.firstChild);

    rail.addEventListener("click", function (ev) {
      var btn = ev.target.closest(".dg-rail-btn");
      if (!btn) return;
      if (btn.id === "dgRailKeys") { openShortcutsModal(); return; }
      var ws = btn.getAttribute("data-ws");
      if (ws) switchWorkspace(ws);
    });

    // 10.3 Upgrade Sidebar Header & Filter Tabs
    var searchCont = sidebar.querySelector(".search-container");
    if (searchCont && !document.getElementById("dgSideHead")) {
      var sideHead = document.createElement("div");
      sideHead.id = "dgSideHead";
      sideHead.className = "dg-side-head";
      sideHead.innerHTML =
        '<div class="dg-side-head-row">' +
          '<span class="dg-side-title">Danh mục dữ liệu</span>' +
          '<span id="dgSideCount" class="dg-side-count">…</span>' +
        "</div>" +
        '<div id="dgSideFilterBar" class="dg-side-pills" role="tablist">' +
          '<button type="button" class="dg-side-pill dg-pill-active" data-filter="all">Tất cả</button>' +
          '<button type="button" class="dg-side-pill" data-filter="pinned">★ Ghim</button>' +
          '<button type="button" class="dg-side-pill" data-filter="recent">Gần đây</button>' +
        "</div>" +
        '<div id="dgAdminFilterBanner" class="dg-admin-banner" style="display:none">' +
          '<span>Đang lọc: Nhóm Quản trị</span>' +
          '<button type="button" id="dgClearAdminFilter">Xem tất cả</button>' +
        "</div>";
      searchCont.parentNode.insertBefore(sideHead, searchCont);

      sideHead.addEventListener("click", function (ev) {
        var pill = ev.target.closest(".dg-side-pill");
        if (pill) { setSideFilter(pill.getAttribute("data-filter")); return; }
        if (ev.target.id === "dgClearAdminFilter") { setSideFilter("all"); }
      });
    }
    var treeCont = sidebar.querySelector(".tree-container");
    if (treeCont && !document.getElementById("dgSideFilterList")) {
      var flatList = document.createElement("div");
      flatList.id = "dgSideFilterList";
      flatList.className = "dg-side-flat-list";
      flatList.style.display = "none";
      treeCont.appendChild(flatList);
    }

    // Wrap sidebar toggle/dismiss so docked flex sidebar stays open on desktop
    // (legacy JS programmatically triggers #btnDismiss.click() after login & menu clicks!)
    window.fnSidebarToggleClick = function () {
      setSidebarOpen(!state.sideOpen, true);
    };
    window.fnSideBarDismiss = function () {
      if (window.innerWidth < 1100) setSidebarOpen(false, false);
    };

    // Upgrade legacy #menuSearch to accent-insensitive Vietnamese matching ("bang" matches "Bảng mã chung"!)
    if (typeof window.searchMenuTree === "function" && !window.searchMenuTree.__dgNormalized) {
      window.searchMenuTree = function (searchText, menuData) {
        var clone = function (o) { return JSON.parse(JSON.stringify(o)); };
        if (!searchText || !String(searchText).trim()) return clone(menuData || []);
        var needle = norm(searchText);
        function filterNode(node) {
          var copy = { text: node.text, icon: node.icon, class: node.class, _originalId: node._originalId };
          if (node.href) copy.href = node.href;
          var match = norm(node.text || "").indexOf(needle) >= 0 || norm(node.class || "").indexOf(needle) >= 0;
          if (node.nodes && node.nodes.length > 0) {
            if (match) { copy.nodes = clone(node.nodes); return copy; }
            var kids = [];
            for (var i = 0; i < node.nodes.length; i++) {
              var f = filterNode(node.nodes[i]);
              if (f !== null) kids.push(f);
            }
            if (kids.length > 0) { copy.nodes = kids; return copy; }
            return null;
          }
          return match ? copy : null;
        }
        var out = [];
        for (var j = 0; j < (menuData || []).length; j++) {
          var res = filterNode(menuData[j]);
          if (res !== null) out.push(res);
        }
        return out;
      };
      window.searchMenuTree.__dgNormalized = true;
    }
    if (typeof window.countMatches === "function" && !window.countMatches.__dgNormalized) {
      window.countMatches = function (menuData, searchText) {
        var needle = norm(searchText || "");
        var total = 0;
        function walk(nodes) {
          for (var i = 0; i < (nodes || []).length; i++) {
            var n = nodes[i];
            if (n.nodes && n.nodes.length) {
              walk(n.nodes);
            } else if (!needle || norm(n.text || "").indexOf(needle) >= 0 || norm(n.class || "").indexOf(needle) >= 0) {
              total++;
            }
          }
        }
        walk(menuData);
        return total;
      };
      window.countMatches.__dgNormalized = true;
    }

    // 10.4 Inject Personalized Workspace Home inside #divReportPanel001
    var reportPanel = document.getElementById("divReportPanel001");
    if (reportPanel && !document.getElementById("dgHomeView")) {
      var homeDiv = document.createElement("div");
      homeDiv.id = "dgHomeView";
      homeDiv.className = "dg-home-view";
      reportPanel.insertBefore(homeDiv, reportPanel.firstChild);

      homeDiv.addEventListener("click", function (ev) {
        var star = ev.target.closest(".dg-star-btn");
        if (star) {
          ev.stopPropagation();
          togglePin(star.getAttribute("data-star-key"));
          return;
        }
        var openCard = ev.target.closest("[data-open-key]");
        if (openCard) {
          openMenuByKey(openCard.getAttribute("data-open-key"));
          return;
        }
        var wsBtn = ev.target.closest("[data-goto-ws]");
        if (wsBtn) {
          var targetWs = wsBtn.getAttribute("data-goto-ws");
          switchWorkspace(targetWs);
          if (targetWs === "catalog") {
            setTimeout(function () {
              var ms = document.getElementById("menuSearch");
              if (ms) { ms.removeAttribute("readonly"); ms.focus(); }
            }, 120);
          }
          return;
        }
        if (ev.target.id === "dgHomeOpenPal" && window.dgCommandPalette) {
          window.dgCommandPalette.open();
        }
      });
    }

    // 10.5 Upgrade Table Header, Contextual Selection Bar, Density & Inspector
    var tableTitle = document.getElementById("divTableName001");
    if (tableTitle && !document.getElementById("dgTableHeader")) {
      var titleRow = tableTitle.parentElement;
      var tblHdr = document.createElement("div");
      tblHdr.id = "dgTableHeader";
      tblHdr.className = "dg-table-header";

      var tblLeft = document.createElement("div");
      tblLeft.className = "dg-table-hdr-left";
      titleRow.insertBefore(tblHdr, tableTitle);
      tblLeft.appendChild(tableTitle);

      var pinBtn = document.createElement("button");
      pinBtn.type = "button";
      pinBtn.id = "dgTablePinBtn";
      pinBtn.className = "dg-icon-btn dg-pin-hdr-btn";
      pinBtn.title = "Ghim bảng này";
      pinBtn.innerHTML = SVG_ICONS.star;
      pinBtn.addEventListener("click", function () {
        if (state.activeMenuKey) togglePin(state.activeMenuKey);
      });
      tblLeft.appendChild(pinBtn);

      var codeBadge = document.createElement("button");
      codeBadge.type = "button";
      codeBadge.id = "dgTableCodeBadge";
      codeBadge.className = "dg-meta-pill";
      codeBadge.style.display = "none";
      codeBadge.title = "Click để sao chép tên bảng vật lý";
      codeBadge.addEventListener("click", function () {
        var c = this.getAttribute("data-code");
        if (c) copyText(c, "tên bảng " + c);
      });
      tblLeft.appendChild(codeBadge);

      var rowBadge = document.createElement("span");
      rowBadge.id = "dgRowCountBadge";
      rowBadge.className = "dg-count-pill";
      rowBadge.style.display = "none";
      tblLeft.appendChild(rowBadge);

      var tblRight = document.createElement("div");
      tblRight.className = "dg-table-hdr-right";
      tblRight.innerHTML =
        '<div id="dgViewSwitcher" class="dg-seg-switch" role="tablist" aria-label="Chế độ xem">' +
          '<button type="button" class="dg-seg-btn dg-seg-active" data-view="table">' + SVG_ICONS.table + '<span>Bảng dữ liệu</span></button>' +
          '<button type="button" class="dg-seg-btn" data-view="chart">' + SVG_ICONS.chart + '<span>Trực quan</span></button>' +
        "</div>";

      tblHdr.appendChild(tblLeft);
      tblHdr.appendChild(tblRight);

      tblRight.addEventListener("click", function (ev) {
        var b = ev.target.closest(".dg-seg-btn");
        if (!b) return;
        var v = b.getAttribute("data-view");
        var links = document.querySelectorAll("#MainTabs001 > ul > li > a");
        if (v === "table" && links[0]) links[0].click();
        else if (v === "chart" && links[2]) links[2].click();
      });
    }

    // Add Density + Inspector buttons inside #divPanelRightButtons001
    var rightBtns = document.getElementById("divPanelRightButtons001");
    if (rightBtns && !document.getElementById("dgTableMicroTools")) {
      var micro = document.createElement("div");
      micro.id = "dgTableMicroTools";
      micro.className = "dg-micro-tools";
      micro.innerHTML =
        '<button type="button" id="dgDensityBtn" class="dg-micro-btn" title="Đổi mật độ hiển thị dòng (Thoải mái / Gọn)">' + SVG_ICONS.density + '<span>' + (state.density === "compact" ? "Gọn" : "Thoải mái") + "</span></button>" +
        '<button type="button" id="dgInspectorBtn" class="dg-micro-btn" title="Xem chi tiết dòng đang chọn (Alt+I)">' + SVG_ICONS.eye + "<span>Chi tiết</span></button>";
      rightBtns.appendChild(micro);
      document.getElementById("dgDensityBtn").addEventListener("click", function () {
        setDensity(state.density === "compact" ? "comfortable" : "compact");
      });
      document.getElementById("dgInspectorBtn").addEventListener("click", function () {
        openInspectorDrawer(null);
      });
      if (state.density === "compact") document.getElementById("dgDensityBtn").classList.add("dg-btn-active");
    }

    // Contextual Selection Bar right above #divTableList001
    var tblEl = document.getElementById("divTableList001");
    if (tblEl && !document.getElementById("dgSelectionBar")) {
      var selBar = document.createElement("div");
      selBar.id = "dgSelectionBar";
      selBar.className = "dg-selection-bar";
      selBar.innerHTML =
        '<span id="dgSelCount" class="dg-sel-count">Đã chọn 0 dòng</span>' +
        '<div class="dg-sel-actions">' +
          '<button type="button" id="dgSelInspect" class="dg-sel-btn dg-sel-primary">' + SVG_ICONS.eye + '<span>Xem chi tiết</span></button>' +
          '<button type="button" id="dgSelCopy" class="dg-sel-btn">' + SVG_ICONS.copy + '<span>Sao chép</span></button>' +
          '<button type="button" id="dgSelDel" class="dg-sel-btn dg-sel-danger">Xóa dòng</button>' +
          '<button type="button" id="dgSelClear" class="dg-sel-btn">Bỏ chọn</button>' +
        "</div>";
      tblEl.parentNode.insertBefore(selBar, tblEl);

      selBar.querySelector("#dgSelInspect").addEventListener("click", function () { openInspectorDrawer(null); });
      selBar.querySelector("#dgSelCopy").addEventListener("click", function () {
        var b = document.getElementById("btnTableCopy"); if (b) b.click();
      });
      selBar.querySelector("#dgSelDel").addEventListener("click", function () {
        var b = document.getElementById("btnTableDel"); if (b) b.click();
      });
      selBar.querySelector("#dgSelClear").addEventListener("click", function () {
        if (window.gTable && typeof window.gTable.deselectRow === "function") {
          try { window.gTable.deselectRow(); } catch (e) {}
        }
        setTimeout(syncTableSelectionAndCount, 50);
      });
    }

    // Back-to-table bar on #mytabs-3 (Trực quan)
    var tab3 = document.getElementById("mytabs-3");
    if (tab3 && !document.getElementById("dgChartTopBar")) {
      var cbar = document.createElement("div");
      cbar.id = "dgChartTopBar";
      cbar.className = "dg-chart-topbar";
      cbar.innerHTML =
        '<button type="button" class="dg-btn dg-btn-ghost" id="dgBackToTable">← Quay lại Bảng dữ liệu</button>' +
        '<span class="dg-chart-hint">Chế độ trực quan hóa từ bản ghi đang chọn</span>';
      tab3.insertBefore(cbar, tab3.firstChild);
      cbar.querySelector("#dgBackToTable").addEventListener("click", function () {
        var links = document.querySelectorAll("#MainTabs001 > ul > li > a");
        if (links[0]) links[0].click();
      });
    }

    // 10.6 Inject Unified Monitor Sub-Nav & Embedded StarRocks Monitor Panel
    if (!document.getElementById("dgMonitorBar")) {
      var monBar = document.createElement("div");
      monBar.id = "dgMonitorBar";
      monBar.className = "dg-monitor-bar";
      monBar.innerHTML =
        '<div class="dg-monitor-tabs" role="tablist">' +
          '<button type="button" class="dg-subtab-btn dg-subtab-active" id="dgSubStudio" data-sub="studio">Giám sát nạp dữ liệu</button>' +
          '<button type="button" class="dg-subtab-btn" id="dgSubEtl" data-sub="etl">ETL Monitor</button>' +
          '<button type="button" class="dg-subtab-btn" id="dgSubDq" data-sub="dq">Chất lượng dữ liệu</button>' +
        "</div>" +
        '<div class="dg-monitor-actions">' +
          '<button type="button" class="dg-btn dg-btn-ghost" id="dgMonReload">Tải lại</button>' +
          '<button type="button" class="dg-btn dg-btn-ghost" id="dgMonPopout">Mở tab riêng ' + SVG_ICONS.ext + "</button>" +
        "</div>";
      mainTabs.insertBefore(monBar, mainTabs.firstChild);

      var monStudio = document.createElement("div");
      monStudio.id = "dgMonitorStudioPanel";
      monStudio.className = "dg-monitor-studio-panel";
      monStudio.innerHTML =
        '<div id="dgMonitorStudioPlaceholder" class="dg-embed-placeholder">' +
          '<div class="dg-embed-card">' +
            '<h3>Giám sát nạp dữ liệu</h3>' +
            '<p>Nhấn để kết nối và theo dõi tiến trình nạp bảng tự động, tiến độ thực thi và lịch sử chạy.</p>' +
            '<div class="dg-embed-actions">' +
              '<button type="button" class="dg-btn dg-btn-primary" id="dgMonRetry">Tải màn hình Giám sát</button>' +
            "</div>" +
          "</div>" +
        "</div>" +
        '<iframe id="dgMonitorStudioFrame" class="dg-embed-iframe" title="Giám sát chạy dữ liệu StarRocks"></iframe>';
      mainTabs.appendChild(monStudio);

      monBar.addEventListener("click", function (ev) {
        var b = ev.target.closest(".dg-subtab-btn");
        if (b) { setMonitorSubtab(b.getAttribute("data-sub")); return; }
        if (ev.target.closest("#dgMonReload")) { loadEmbeddedMonitor(true); return; }
        if (ev.target.closest("#dgMonPopout")) { popoutMonitor(); return; }
      });
      var monRetry = monStudio.querySelector("#dgMonRetry");
      if (monRetry) monRetry.addEventListener("click", function () { loadEmbeddedMonitor(true); });
    }

    // Wire Studio reload/retry buttons in #mytabs-2
    var stuReload = document.getElementById("btnStudioReload");
    if (stuReload) stuReload.addEventListener("click", function () { loadEmbeddedStudio(true); });
    var stuRetry = document.getElementById("btnStudioRetry");
    if (stuRetry) stuRetry.addEventListener("click", function () { loadEmbeddedStudio(true); });

    // 10.7 Inject Slide-over Row Inspector Drawer
    if (!document.getElementById("dgInspectorDrawer")) {
      var drawer = document.createElement("aside");
      drawer.id = "dgInspectorDrawer";
      drawer.className = "dg-inspector-drawer";
      drawer.setAttribute("aria-label", "Chi tiết bản ghi");
      drawer.innerHTML =
        '<div class="dg-insp-topbar">' +
          '<div><strong>Chi tiết bản ghi</strong><div id="dgInspectorSub" class="dg-insp-sub"></div></div>' +
          '<button type="button" id="dgInspectorClose" class="dg-icon-btn" title="Đóng (Esc)">' + SVG_ICONS.close + "</button>" +
        "</div>" +
        '<div class="dg-insp-search-wrap">' +
          SVG_ICONS.search +
          '<input type="search" id="dgInspectorSearch" placeholder="Lọc theo tên cột hoặc giá trị…">' +
        "</div>" +
        '<div id="dgInspectorBody" class="dg-insp-body"></div>' +
        '<div class="dg-insp-foot">' +
          '<button type="button" id="dgInspectorCopyJson" class="dg-btn dg-btn-ghost">' + SVG_ICONS.copy + '<span>Sao chép JSON</span></button>' +
          '<button type="button" id="dgInspectorDone" class="dg-btn dg-btn-primary">Đóng</button>' +
        "</div>";
      document.body.appendChild(drawer);

      drawer.querySelector("#dgInspectorClose").addEventListener("click", closeInspectorDrawer);
      drawer.querySelector("#dgInspectorDone").addEventListener("click", closeInspectorDrawer);
      drawer.querySelector("#dgInspectorCopyJson").addEventListener("click", function () {
        if (state.lastRowData) copyText(JSON.stringify(state.lastRowData, null, 2), "JSON bản ghi");
      });
      drawer.querySelector("#dgInspectorSearch").addEventListener("input", function () {
        if (state.lastRowData) renderInspectorContent(state.lastRowData, this.value);
      });
      drawer.querySelector("#dgInspectorBody").addEventListener("click", function (ev) {
        var btn = ev.target.closest(".dg-insp-copy");
        if (btn) copyText(btn.getAttribute("data-copy-val"), "giá trị");
      });
    }

    // 10.8 Event Listeners & Observers
    // Sidebar star clicks, leaf clicks, flat-list clicks
    sidebar.addEventListener("click", function (ev) {
      var star = ev.target.closest(".dg-star-btn");
      if (star) {
        ev.preventDefault();
        ev.stopPropagation();
        togglePin(star.getAttribute("data-star-key"));
        return;
      }
      var flat = ev.target.closest(".dg-flat-item[data-open-key]");
      if (flat) {
        openMenuByKey(flat.getAttribute("data-open-key"));
        return;
      }
      var leaf = ev.target.closest("a[data-dg-leaf='1']");
      if (leaf) {
        onLeafActivated(leaf);
      }
    }, true);

    // Sync with jQuery UI Tabs activate (keeps smoke.js --tabs & legacy code 100% compatible)
    if (window.jQuery) {
      window.jQuery(mainTabs).on("tabsactivate", function (ev, ui) {
        if (state.internalTabChange) return;
        var panelId = ui && ui.newPanel ? ui.newPanel.attr("id") : "";
        if (panelId === "mytabs-1") {
          var target = state.hasOpenedTable ? (state.ws === "admin" ? "admin" : "catalog") : "home";
          state.ws = target;
          document.body.setAttribute("data-dg-ws", target);
          syncViewSwitcher("table");
        } else if (panelId === "mytabs-2") {
          state.ws = "studio";
          document.body.setAttribute("data-dg-ws", "studio");
          loadEmbeddedStudio(false);
        } else if (panelId === "mytabs-3") {
          state.ws = "catalog";
          document.body.setAttribute("data-dg-ws", "catalog");
          syncViewSwitcher("chart");
        } else if (panelId === "mytabs-4") {
          state.ws = "graph";
          document.body.setAttribute("data-dg-ws", "graph");
        } else if (panelId === "mytabs-5") {
          state.ws = "monitor";
          state.monitorSubtab = "etl";
          document.body.setAttribute("data-dg-ws", "monitor");
          document.body.setAttribute("data-dg-monitor-sub", "etl");
          setMonitorSubtab("etl");
        } else if (panelId === "mytabs-6") {
          state.ws = "monitor";
          state.monitorSubtab = "dq";
          document.body.setAttribute("data-dg-ws", "monitor");
          document.body.setAttribute("data-dg-monitor-sub", "dq");
          setMonitorSubtab("dq");
        }
        var railBtns = document.querySelectorAll("#dgRail .dg-rail-btn");
        for (var r = 0; r < railBtns.length; r++) {
          railBtns[r].classList.toggle("dg-rail-active", railBtns[r].getAttribute("data-ws") === state.ws);
        }
        updateBreadcrumb();
      });
    }

    // Observe #divTreeMenu for async menu hydration (skip heavy legacy DOM work while workspace owns UI)
    var treeEl = document.getElementById("divTreeMenu");
    if (treeEl && window.MutationObserver) {
      new MutationObserver(function () {
        if (window.dgWorkspace && !document.documentElement.classList.contains("dg-legacy-mode")) return;
        clearTimeout(state.treeTimer);
        state.treeTimer = setTimeout(enhanceMenuTree, 120);
      }).observe(treeEl, { childList: true, subtree: true });
    }

    // Observe #lblUserName, #lblUserRole, #divGuideButton, #divTableList001
    if (window.MutationObserver) {
      var uNode = document.getElementById("lblUserName");
      var rNode = document.getElementById("lblUserRole");
      var userObs = new MutationObserver(syncUserInfo);
      if (uNode) userObs.observe(uNode, { childList: true, characterData: true, subtree: true });
      if (rNode) userObs.observe(rNode, { childList: true, characterData: true, subtree: true });

      var gNode = document.getElementById("divGuideButton");
      if (gNode) {
        new MutationObserver(syncGuideButton).observe(gNode, { attributes: true, attributeFilter: ["style", "class"] });
      }
      var titleNode = document.getElementById("divTableName001");
      if (titleNode) {
        new MutationObserver(function () {
          state.activeMenuLabel = titleNode.textContent.trim();
          syncTableMetaUI();
        }).observe(titleNode, { childList: true, characterData: true, subtree: true });
      }
      if (tblEl) {
        new MutationObserver(function () {
          clearTimeout(state.selTimer);
          state.selTimer = setTimeout(syncTableSelectionAndCount, 120);
        }).observe(tblEl, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
      }
    }

    // Also track row clicks inside Tabulator for instant Inspector preview
    if (tblEl) {
      tblEl.addEventListener("click", function (ev) {
        var rowEl = ev.target.closest(".tabulator-row");
        if (rowEl && window.gTable && typeof window.gTable.getRows === "function") {
          setTimeout(function () {
            syncTableSelectionAndCount();
            try {
              var allRows = window.gTable.getRows("visible");
              for (var i = 0; i < allRows.length; i++) {
                if (allRows[i].getElement() === rowEl) {
                  state.lastRowData = allRows[i].getData();
                  if (state.inspectorOpen) renderInspectorContent(state.lastRowData, (document.getElementById("dgInspectorSearch") || {}).value || "");
                  break;
                }
              }
            } catch (e) {}
          }, 40);
        }
      });
    }

    // Initial sync passes (skip heavy legacy tree/home/plotly work when modern workspace owns UI)
    syncUserInfo();
    syncGuideButton();
    if (!window.dgWorkspace || document.documentElement.classList.contains("dg-legacy-mode")) {
      enhanceMenuTree();
      renderHomeView();
      setTimeout(function () { syncUserInfo(); enhanceMenuTree(); }, 800);
      setTimeout(function () { syncUserInfo(); enhanceMenuTree(); }, 2200);
      if (window.requestIdleCallback) window.requestIdleCallback(function () { loadPlotly(); }, { timeout: 3000 });
      else setTimeout(function () { loadPlotly(); }, 1800);
    } else {
      setTimeout(syncUserInfo, 400);
      setTimeout(syncUserInfo, 1500);
    }
  }

  // =========================================================================
  // 11. Global Document Listeners (Survive Login -> App Body Swap)
  // =========================================================================
  document.addEventListener("click", function (ev) {
    var menu = document.getElementById("dgUserMenu");
    var wrap = document.getElementById("dgUserWrap");
    if (menu && menu.classList.contains("dg-menu-open") && wrap && !wrap.contains(ev.target)) {
      menu.classList.remove("dg-menu-open");
      var btn = document.getElementById("dgUserBtn");
      if (btn) btn.setAttribute("aria-expanded", "false");
    }
  });

  document.addEventListener("keydown", function (ev) {
    if (!document.getElementById("MainTabs001")) return;
    var tag = (ev.target && ev.target.tagName) ? ev.target.tagName.toLowerCase() : "";
    var typing = tag === "input" || tag === "textarea" || tag === "select" || (ev.target && ev.target.isContentEditable);

    if (ev.key === "Escape") {
      var sc = document.getElementById("dgShortcutsModal");
      if (sc) { sc.remove(); return; }
      var um = document.getElementById("dgUserMenu");
      if (um && um.classList.contains("dg-menu-open")) {
        um.classList.remove("dg-menu-open");
        var ub = document.getElementById("dgUserBtn");
        if (ub) ub.setAttribute("aria-expanded", "false");
        return;
      }
      if (state.inspectorOpen) { closeInspectorDrawer(); return; }
    }

    if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && (ev.key === "\\" || ev.code === "Backslash")) {
      ev.preventDefault();
      setSidebarOpen(!state.sideOpen, true);
      return;
    }

    if (ev.altKey && !ev.ctrlKey && !ev.metaKey && !typing) {
      if (window.dgWorkspace && document.body.classList.contains("dg-ws-on")) {
        if (ev.key === "1") { ev.preventDefault(); window.dgWorkspace.go("home"); }
        else if (ev.key === "2") { ev.preventDefault(); window.dgWorkspace.go("explore"); }
        else if (ev.key === "3") { ev.preventDefault(); window.dgWorkspace.go("studio"); }
        else if (ev.key === "5") { ev.preventDefault(); window.dgWorkspace.go("monitor"); }
        else if (ev.key === "6" && isAdminRole()) { ev.preventDefault(); window.dgWorkspace.go("admin"); }
        return;
      }
      if (ev.key === "1") { ev.preventDefault(); switchWorkspace("home"); }
      else if (ev.key === "2") { ev.preventDefault(); switchWorkspace("catalog"); }
      else if (ev.key === "3") { ev.preventDefault(); switchWorkspace("studio"); }
      else if (ev.key === "4") { ev.preventDefault(); switchWorkspace("graph"); }
      else if (ev.key === "5") { ev.preventDefault(); switchWorkspace("monitor"); }
      else if (ev.key === "6" && isAdminRole()) { ev.preventDefault(); switchWorkspace("admin"); }
      else if (ev.key === "i" || ev.key === "I") { ev.preventDefault(); openInspectorDrawer(null); }
    }
  }, true);

  // Subtle login button loading feedback on the login page
  document.addEventListener("click", function (ev) {
    var btn = ev.target.closest("#btnSubmit");
    if (!btn || document.getElementById("MainTabs001")) return;
    var u = document.getElementById("inpUser");
    var p = document.getElementById("inpPassword");
    if (u && p && u.value.trim() && p.value) {
      btn.classList.add("dg-btn-loading");
      setTimeout(function () { btn.classList.remove("dg-btn-loading"); }, 6000);
    }
  });

  function boot() {
    mountShell();
    if (!window.MutationObserver || !document.body) return;
    new MutationObserver(function () {
      if (document.getElementById("MainTabs001")) mountShell();
    }).observe(document.body, { childList: true });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();

  window.dgAppShell = {
    switchWorkspace: switchWorkspace,
    setMonitorSubtab: setMonitorSubtab,
    requestStudioToken: requestStudioToken,
    toggleSidebar: function () { setSidebarOpen(!state.sideOpen, true); },
    openInspector: openInspectorDrawer,
    closeInspector: closeInspectorDrawer,
    openMenuByKey: openMenuByKey,
    togglePin: togglePin,
    getPins: getPins,
    isAdmin: isAdminRole
  };
})();
