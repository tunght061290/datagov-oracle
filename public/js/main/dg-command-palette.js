/* DataGov Unified Command Palette (2026-11-20): Ctrl+K (or header search trigger) searches BOTH
 * Workspaces/Actions (SQL Studio, Monitor, ERD, Home, Change Password) AND every leaf menu/table the user can open
 * (accent-insensitive Vietnamese, e.g. "mo ta bang" finds "Mô tả bảng").
 * Recent & Pinned menus appear first. Self-contained, survives login -> MainTable body swap. */
(function () {
  "use strict";
  var RECENT_KEY = "dg.recentMenus";
  var PIN_KEY = "dg.pinnedMenus";
  var MAX_RESULTS = 60;
  var state = { open: false, items: [], actions: [], view: [], active: 0, root: null };

  var SEARCH_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>';

  function norm(s) {
    return (s || "").toString().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/\s+/g, " ").trim();
  }
  function menuKey(a) {
    var cls = (a.className || "").split(/\s+/).filter(function (c) {
      return c && c !== "list-group-item" && c !== "MenuParent001" && c !== "dg-leaf-item" && c !== "dg-menu-active" && c.indexOf("cl") !== 0;
    });
    return cls.join(" ") || a.getAttribute("href") || a.textContent.trim();
  }
  function cleanLabel(a) {
    var clone = a.cloneNode(true);
    var rm = clone.querySelectorAll(".dg-star-btn, .dg-group-cnt");
    for (var i = 0; i < rm.length; i++) rm[i].remove();
    return clone.textContent.replace(/\s+/g, " ").trim();
  }
  function buildActions() {
    var shell = window.dgAppShell;
    var ws = window.dgWorkspace;
    var isAdmin = shell && typeof shell.isAdmin === "function" && shell.isAdmin();
    var nav = function (wsPage, shellWs) {
      if (ws && typeof ws.go === "function") ws.go(wsPage);
      else if (shell) shell.switchWorkspace(shellWs || wsPage);
    };
    var list = [
      { kind: "action", key: "ws:studio", label: "Biến đổi dữ liệu", group: "Không gian làm việc · Alt+3", hay: norm("bien doi du lieu transform sql studio editor truy van dag lineage model"), run: function () { nav("studio", "studio"); } },
      { kind: "action", key: "ws:monitor", label: "Giám sát nạp dữ liệu", group: "Không gian làm việc · Alt+5", hay: norm("giam sat monitor etl job chay du lieu"), run: function () { nav("monitor", "monitor"); } },
      { kind: "action", key: "ws:home", label: "Trang chủ", group: "Không gian làm việc · Alt+1", hay: norm("tong quan trang chu home dashboard"), run: function () { nav("home", "home"); } },
      { kind: "action", key: "ws:catalog", label: "Danh mục dữ liệu", group: "Không gian làm việc · Alt+2", hay: norm("danh muc du lieu bang catalog"), run: function () { nav("explore", "catalog"); } },
      { kind: "action", key: "act:changepwd", label: "Đổi mật khẩu tài khoản", group: "Tài khoản", hay: norm("doi mat khau password tai khoan bao mat"), run: function () { if (typeof window.openChangePasswordForm === "function") window.openChangePasswordForm(); } }
    ];
    if (isAdmin) {
      list.push(
        { kind: "action", key: "ws:admin", label: "Quản trị hệ thống", group: "Quản trị · Alt+6", hay: norm("quan tri cai dat admin phan quyen user role"), run: function () { nav("admin", "admin"); } }
      );
    }
    return list;
  }
  function buildIndex() {
    var all = document.querySelectorAll("#sidebar a.list-group-item");
    var items = [];
    for (var i = 0; i < all.length; i++) {
      var a = all[i];
      if (!a.querySelector("[data-icon='table'], .fa-table")) continue;
      var label = cleanLabel(a);
      if (!label) continue;
      var group = a.getAttribute("data-dg-group") || "";
      if (!group) {
        var box = a.parentElement && a.parentElement.closest ? a.parentElement.closest(".collapse, .list-group") : null;
        if (box && box.previousElementSibling && box.previousElementSibling.matches("a.list-group-item")) {
          group = cleanLabel(box.previousElementSibling);
        }
      }
      var key = menuKey(a);
      items.push({ kind: "menu", el: a, label: label, group: group, key: key, hay: norm(label + " " + group + " " + key) });
    }
    return items;
  }
  function lsArr(k) {
    try { var v = JSON.parse(localStorage.getItem(k) || "[]"); return Array.isArray(v) ? v : []; } catch (e) { return []; }
  }
  function remember(key) {
    var r = lsArr(RECENT_KEY).filter(function (k) { return k !== key; });
    r.unshift(key);
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(r.slice(0, 12))); } catch (e) {}
  }
  function search(q) {
    var nq = norm(q);
    if (!nq) {
      var map = {};
      state.items.forEach(function (it) { map[it.key] = it; });
      var rec = lsArr(RECENT_KEY).map(function (k) { return map[k]; }).filter(Boolean).slice(0, 6)
        .map(function (it) { return { it: it, group: "Gần đây" }; });
      var pins = lsArr(PIN_KEY).map(function (k) { return map[k]; }).filter(Boolean).slice(0, 6)
        .map(function (it) { return { it: it, group: "Đã ghim" }; });
      var ws = state.actions.slice(0, 5).map(function (a) { return { it: a, group: "Không gian & Công cụ" }; });
      var rest = state.items.slice(0, MAX_RESULTS).map(function (it) { return { it: it, group: "Tất cả bảng & danh mục" }; });
      return rec.concat(pins).concat(ws).concat(rest);
    }
    var toks = nq.split(" ");
    var scoreItem = function (it, bonus) {
      var score = bonus || 0;
      for (var i = 0; i < toks.length; i++) {
        var p = it.hay.indexOf(toks[i]);
        if (p < 0) return -1;
        score += p === 0 ? 3 : (it.hay.charAt(p - 1) === " " ? 2 : 1);
      }
      if (norm(it.label).indexOf(nq) === 0) score += 5;
      return score;
    };
    var out = [];
    state.items.forEach(function (it) {
      var s = scoreItem(it, 1);
      if (s >= 0) out.push({ it: it, score: s, group: "Bảng & Danh mục" });
    });
    state.actions.forEach(function (a) {
      var s = scoreItem(a, 0);
      if (s >= 0) out.push({ it: a, score: s, group: "Không gian & Công cụ" });
    });
    out.sort(function (a, b) { return b.score - a.score || a.it.label.localeCompare(b.it.label, "vi"); });
    return out.slice(0, MAX_RESULTS).map(function (x) { return { it: x.it, group: x.group }; });
  }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function render() {
    var list = state.root.querySelector(".dg-pal-list");
    list.innerHTML = "";
    if (!state.view.length) {
      list.appendChild(el("div", "dg-pal-empty", state.items.length ? "Không tìm thấy bảng hoặc chức năng phù hợp" : "Chưa có menu (đăng nhập xong mới tìm được)"));
      return;
    }
    var lastGroup = null;
    state.view.forEach(function (row, i) {
      if (row.group !== lastGroup) { list.appendChild(el("div", "dg-pal-group", row.group)); lastGroup = row.group; }
      var item = el("div", "dg-pal-item" + (i === state.active ? " dg-pal-active" : "") + (row.it.kind === "action" ? " dg-pal-action" : ""));
      item.setAttribute("role", "option");
      item.appendChild(el("span", "dg-pal-title", row.it.label));
      if (row.it.group) item.appendChild(el("small", null, row.it.group));
      item.addEventListener("mousedown", function (ev) { ev.preventDefault(); choose(i); });
      list.appendChild(item);
    });
    var act = list.querySelector(".dg-pal-item.dg-pal-active");
    if (act && act.scrollIntoView) act.scrollIntoView({ block: "nearest" });
  }
  function choose(i) {
    var row = state.view[i];
    if (!row) return;
    close();
    if (row.it.kind === "action") {
      if (typeof row.it.run === "function") row.it.run();
    } else {
      remember(row.it.key);
      row.it.el.click();
    }
  }
  function open() {
    if (state.open) return;
    state.items = buildIndex();
    state.actions = buildActions();
    var back = el("div", "dg-palette-backdrop");
    back.setAttribute("role", "dialog");
    back.setAttribute("aria-label", "Tìm nhanh bảng và không gian làm việc");
    var box = el("div", "dg-palette");
    var inputWrap = el("div", "dg-pal-input-wrap");
    inputWrap.innerHTML = SEARCH_SVG;
    var input = el("input");
    input.type = "search";
    input.placeholder = "Tìm nhanh bảng, danh mục, Biến đổi dữ liệu, Giám sát... (gõ không dấu)";
    input.setAttribute("aria-label", "Tìm nhanh");
    inputWrap.appendChild(input);
    box.appendChild(inputWrap);
    box.appendChild(el("div", "dg-pal-list"));
    var foot = el("div", "dg-pal-foot");
    foot.appendChild(el("span", null, "↑↓ chọn"));
    foot.appendChild(el("span", null, "Enter mở"));
    foot.appendChild(el("span", null, "Esc đóng"));
    foot.appendChild(el("span", "dg-pal-stat", state.items.length + " bảng · " + state.actions.length + " chức năng"));
    box.appendChild(foot);
    back.appendChild(box);
    back.addEventListener("mousedown", function (ev) { if (ev.target === back) close(); });
    input.addEventListener("input", function () { state.view = search(input.value); state.active = 0; render(); });
    input.addEventListener("keydown", function (ev) {
      if (ev.key === "ArrowDown") { ev.preventDefault(); state.active = Math.min(state.active + 1, Math.max(0, state.view.length - 1)); render(); }
      else if (ev.key === "ArrowUp") { ev.preventDefault(); state.active = Math.max(state.active - 1, 0); render(); }
      else if (ev.key === "Enter") { ev.preventDefault(); choose(state.active); }
      else if (ev.key === "Escape") { ev.preventDefault(); close(); }
    });
    document.body.appendChild(back);
    state.root = back;
    state.open = true;
    state.view = search("");
    state.active = 0;
    render();
    input.focus();
  }
  function close() {
    if (state.root && state.root.parentNode) state.root.parentNode.removeChild(state.root);
    state.root = null;
    state.open = false;
  }
  document.addEventListener("keydown", function (ev) {
    if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && (ev.key === "k" || ev.key === "K")) {
      if (!document.getElementById("MainTabs001")) return;
      ev.preventDefault();
      if (document.body.classList.contains("dg-ws-on")) {
        if (window.dgWorkspace && typeof window.dgWorkspace.openPalette === "function") {
          window.dgWorkspace.openPalette();
          return;
        }
        var wsInp = document.querySelector("#dgWsTop input, #dgWsTop button");
        if (wsInp) { wsInp.click(); return; }
      }
      if (state.open) close(); else open();
    }
  }, true);

  function ensureButton() {
    var center = document.getElementById("dgHeaderCenter");
    var host = center || document.querySelector(".header-right-side");
    if (!host) return;
    var b = document.getElementById("dgPaletteBtn");
    if (!b) {
      b = el("button");
      b.type = "button";
      b.id = "dgPaletteBtn";
      b.title = "Tìm nhanh mọi bảng, Biến đổi dữ liệu, Giám sát (Ctrl+K)";
      b.innerHTML = SEARCH_SVG + '<span class="dg-pal-btn-lbl">Tìm nhanh bảng, danh mục...</span><kbd>Ctrl K</kbd>';
      b.addEventListener("click", open);
    }
    if (b.parentNode !== host) {
      if (center) center.appendChild(b);
      else host.insertBefore(b, host.firstChild);
    }
  }
  function watchBody() {
    ensureButton();
    if (!window.MutationObserver || !document.body) return;
    new MutationObserver(function () { ensureButton(); }).observe(document.body, { childList: true });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", watchBody); else watchBody();
  window.dgCommandPalette = { open: open, close: close };
})();
