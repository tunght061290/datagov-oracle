/* DataGov big tables (2026-11-20): server-side windows for the classic grid.
 * The grid query loads at most 10 000 rows (data001.js: OFFSET 0 ROWS FETCH NEXT 10000 ROWS ONLY) and pages them in
 * the browser, so rows after the 10 000th could never be seen and nobody was told. When a load comes back full, a bar
 * above the grid shows the real total (COUNT on the server with the same filter) and moves window by window
 * (OFFSET n ROWS FETCH NEXT 10000, ordered by the row id so windows never overlap). Inside a window the grid works as
 * before (sorting, header filters, local pages).
 * Also: the shared query object kept "Paging" = " " (no limit) after DS_PII_SCAN_RESULTS was opened, so every table
 * opened afterwards loaded without any limit. The window size is restored whenever another table is opened.
 * Self-contained; reads/writes only gAllArr.TableAction and clicks the normal "Tìm" button. */
(function () {
  "use strict";
  if (window.dgGridWindow) return;
  var WINDOW = 10000;
  var DEFAULT_PAGING = " OFFSET 0 ROWS FETCH NEXT 10000 ROWS ONLY ";
  var NO_LIMIT_TABLES = { DS_PII_SCAN_RESULTS: true };      // legacy loads these without a limit on purpose
  var st = { table: "", offset: 0, ordered: false, navigating: false, count: null, countKey: "", countRid: "" };

  function action() { return window.gAllArr && gAllArr.TableAction; }
  function meta(k) { try { return String((gAllObj.CurrentMeta && gAllObj.CurrentMeta[k]) || "").toUpperCase(); } catch (e) { return ""; } }
  function loaded() { try { return window.gTable && gTable.getDataCount ? gTable.getDataCount() : 0; } catch (e) { return 0; } }
  function capOf(paging) { var m = /FETCH\s+NEXT\s+(\d+)/i.exec(paging || ""); return m ? +m[1] : 0; }
  function fmt(n) { return Number(n).toLocaleString("vi-VN"); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = String(text); return e; }

  function resetForTable(t) {
    var a = action();
    if (a && !NO_LIMIT_TABLES[t]) {
      if (st.ordered && /^\s*ORDER BY 1\s*$/i.test(a.OrderBy || "")) a.OrderBy = " ";
      if (capOf(a.Paging) !== WINDOW || !/OFFSET\s+0\s+ROWS/i.test(a.Paging || "")) a.Paging = DEFAULT_PAGING;
    }
    st.table = t; st.offset = 0; st.ordered = false; st.count = null; st.countKey = "";
  }
  // a search started by the user (Tìm, filters) starts again at the first window
  document.addEventListener("click", function (e) {
    var b = e.target && e.target.closest ? e.target.closest("#btnTableSearch") : null;
    if (!b) return;
    if (st.navigating) { st.navigating = false; return; }
    var a = action();
    st.offset = 0;
    st.count = null;
    if (a && capOf(a.Paging) === WINDOW) a.Paging = DEFAULT_PAGING;
  }, true);

  function go(offset) {
    var a = action();
    var s = document.getElementById("btnTableSearch");
    if (!a || !s) return;
    st.offset = Math.max(0, offset);
    if (!a.OrderBy || !a.OrderBy.trim()) { a.OrderBy = " ORDER BY 1 "; st.ordered = true; }   // column 1 = the row id
    a.Paging = " OFFSET " + st.offset + " ROWS FETCH NEXT " + WINDOW + " ROWS ONLY ";
    st.navigating = true;
    s.click();
  }

  // total rows with the same filter, through the normal (authenticated) read path, answered on its own channel
  function requestCount() {
    var a = action();
    var v = meta("MyView") || meta("MyTable");
    if (!a || !v || typeof socket === "undefined" || !/^[A-Z0-9_$#.]+$/.test(v)) return;
    var key = v + "|" + (a.Where || "");
    if (st.countKey === key) return;
    st.countKey = key;
    st.count = null;
    st.countRid = "c" + Date.now();
    var user = (window.gAllObj && gAllObj.VarLists && gAllObj.VarLists.UserName) || "";
    var h = { User: user, SocketChannel: "DgGridCount", MyAction: "SELECT", TableName: v, SpecialMission: "No",
              SpecialMessage: { rid: st.countRid }, SocketId: socket.id };
    socket.emit("DataIn", { UserHeader: h, Data: { UserData: h, ActionArray: [{ Select: "SELECT COUNT(*) CNT FROM " + v + " A ",
      Where: a.Where || " ", GroupBy: " ", Having: " ", OrderBy: " ", Paging: " " }] } });
  }
  function onCount(d) {
    try {
      if (typeof d === "string") d = JSON.parse(d);
      if (!d || !d.UserHeader || !d.UserHeader.SpecialMessage || d.UserHeader.SpecialMessage.rid !== st.countRid) return;
      var row = d.Data && d.Data[0] && d.Data[0].Data && d.Data[0].Data[0];
      var v = Array.isArray(row) ? row[0] : row && (row["0"] !== undefined ? row["0"] : row[Object.keys(row)[0]]);
      st.count = v === undefined || v === null || isNaN(+v) ? null : +v;
      render();
    } catch (e) { /* keep the bar without a total */ }
  }

  function render() {
    var grid = document.getElementById("divTableList001");
    var bar = document.getElementById("dgGridWindow");
    var a = action();
    var n = loaded();
    var capped = a && capOf(a.Paging) === WINDOW && (n >= WINDOW || st.offset > 0);
    if (!grid || !capped) { if (bar) bar.parentNode.removeChild(bar); return; }
    requestCount();
    if (!bar) {
      bar = el("div", "dg-grid-window");
      bar.id = "dgGridWindow";
    }
    if (bar.nextSibling !== grid) grid.parentNode.insertBefore(bar, grid);
    bar.innerHTML = "";
    var from = st.offset + 1, to = st.offset + n;
    var txt = el("div", "dg-grid-window-text");
    txt.appendChild(el("b", null, st.count !== null ? "Bảng có " + fmt(st.count) + " dòng" : "Bảng có hơn " + fmt(WINDOW) + " dòng"));
    txt.appendChild(el("span", null, " · đang xem dòng " + fmt(from) + "–" + fmt(to) + ". Dùng Điều kiện lọc để thu hẹp, hoặc chuyển khối:"));
    bar.appendChild(txt);
    var acts = el("div", "dg-grid-window-acts");
    var prev = el("button", "dg-gov-btn", "‹ " + fmt(WINDOW) + " dòng trước");
    prev.type = "button";
    prev.id = "dgGridPrev";
    prev.disabled = st.offset === 0;
    prev.addEventListener("click", function () { go(st.offset - WINDOW); });
    var next = el("button", "dg-gov-btn", fmt(WINDOW) + " dòng tiếp ›");
    next.type = "button";
    next.id = "dgGridNext";
    next.disabled = n < WINDOW || (st.count !== null && st.offset + WINDOW >= st.count);
    next.addEventListener("click", function () { go(st.offset + WINDOW); });
    acts.appendChild(prev);
    acts.appendChild(next);
    bar.appendChild(acts);
  }

  function tick() {
    if (typeof socket !== "undefined" && socket && !socket.__dgGridWin) { socket.__dgGridWin = true; socket.on("DgGridCount", onCount); }
    var t = meta("MyTable");
    if (t && t !== st.table) resetForTable(t);
    if (document.getElementById("divTableList001")) render();
  }
  setInterval(tick, 1000);
  window.dgGridWindow = { go: go, state: st };
})();
