/* DataGov governance UI (2026-11-20): maker/checker on table saves.
 * - A save on a table that needs approval comes back with UserHeader.SpecialMessage.DgGov (Java GovernanceService):
 *   the change was stored as a request, nothing was written -> toast + the table reloads (legacy handler).
 * - Header button "Phê duyệt" + drawer: requests waiting for me, my requests, the open table's history,
 *   field-level diff, approve / reject with a comment, reason editing, and (ADMIN) the per-table gate switch.
 * Self-contained, no change to legacy scripts or to dg-app-shell.js; talks to Java through the "DgGov" socket event.
 * Everything coming from the server is inserted as text (no innerHTML with data). */
(function () {
  "use strict";
  if (window.dgGovernance) return;
  var pending = {};
  var seq = 0;
  var state = { open: false, tab: "inbox", detailId: null, summary: null, table: "", gate: null, lastTable: "",
                assetFilter: "all", assetQ: "", assetFqn: null, assetEdit: false, options: null };

  // ------------------------------------------------------------------ transport
  function sock() { return typeof socket !== "undefined" ? socket : null; }
  function call(op, args, ms) {
    return new Promise(function (resolve, reject) {
      var s = sock();
      if (!s) { reject(new Error("chưa kết nối máy chủ")); return; }
      var rid = "g" + (++seq) + "-" + Date.now();
      var msg = Object.assign({ op: op, rid: rid }, args || {});
      var timer = setTimeout(function () { delete pending[rid]; reject(new Error("máy chủ không trả lời")); }, ms || 30000);
      pending[rid] = function (res) { clearTimeout(timer); if (res && res.ok) resolve(res.data); else reject(new Error((res && res.error) || "lỗi không rõ")); };
      s.emit("DgGov", msg);
    });
  }
  function onGov(payload) {
    var d = payload;
    if (typeof d === "string") { try { d = JSON.parse(d); } catch (e) { return; } }
    var res = d && d.Data;
    if (!res || !res.rid || !pending[res.rid]) return;
    var cb = pending[res.rid];
    delete pending[res.rid];
    cb(res);
  }
  function heldInfo(payload) {
    var d = payload;
    if (typeof d === "string") { try { d = JSON.parse(d); } catch (e) { return null; } }
    var sm = d && d.UserHeader && d.UserHeader.SpecialMessage;
    return sm && sm.DgGov ? sm.DgGov : null;
  }
  function onSaveAnswer(payload) {
    var info = heldInfo(payload);
    if (!info) return;
    if (info.Status === "PENDING") {
      var pr = state.pendingReason;
      if (pr && Date.now() - pr.at < 180000 && info.Id) {
        // the reason written in the review goes with the request
        call("note", { id: info.Id, text: pr.text }).catch(function (e) { notify("error", "Chưa lưu được lý do", e.message); });
        notify("info", "Đã gửi duyệt", (info.Message || "") + " Bấm để xem đề xuất.", function () { openDrawer("mine", info.Id); });
      } else {
        notify("info", "Đã gửi duyệt", (info.Message || "") + " Bấm để thêm lý do.", function () { openDrawer("mine", info.Id); });
      }
      state.draft = false;
      applyGateIndicator();
    } else if (info.Status === "DENIED") {
      notify("error", "Không có quyền", info.Message || "Bạn không có quyền ghi bảng này.");
    } else {
      notify("error", "Chưa lưu", info.Message || "Không lưu được đề xuất.");
    }
    try { $("#uploadProgressPopup").modal("hide"); } catch (e) { /* no modal */ }
    refreshSummary();
  }
  function attach() {
    var s = sock();
    if (!s || s.__dgGov) return !!s;
    s.__dgGov = true;
    s.on("DgGov", onGov);
    s.on("Data", onSaveAnswer);
    s.on("SocketFrUpload", onSaveAnswer);
    document.addEventListener("click", onToolbarClick, true);
    return true;
  }

  // ------------------------------------------------------------------ small DOM helpers
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = String(text);
    return e;
  }
  function btn(cls, text, onClick, title) {
    var b = el("button", cls, text);
    b.type = "button";
    if (title) b.title = title;
    if (onClick) b.addEventListener("click", onClick);
    return b;
  }
  function notify(type, title, text, onClick) {
    if (window.toastr) {
      var method = type === "error" ? "error" : type === "warn" ? "warning" : type === "ok" ? "success" : "info";
      var opts = { timeOut: type === "error" ? 10000 : type === "warn" ? 7000 : 6000, closeButton: true, positionClass: "toast-top-center" };
      if (onClick) opts.onclick = onClick;
      window.toastr[method](text, title, opts);
    } else {
      window.alert(title + "\n" + text);
    }
  }
  function govConfirm(title, message, onOk, okText, danger) {
    var back = el("div", "dg-gov-modal-back");
    var m = el("div", "dg-gov-modal");
    m.style.maxWidth = "440px";
    m.setAttribute("role", "dialog");
    m.setAttribute("aria-modal", "true");
    var h = el("div", "dg-gov-head");
    h.appendChild(el("div", "dg-gov-title", title || "Xác nhận"));
    var close = function () { back.remove(); document.removeEventListener("keydown", onEsc); };
    var onEsc = function (e) { if (e.key === "Escape") close(); };
    h.appendChild(btn("dg-gov-x", "✕", close, "Đóng"));
    m.appendChild(h);
    var body = el("div", "dg-gov-body");
    var p = el("div", "dg-gov-muted", message || "");
    p.style.fontSize = "13.5px";
    p.style.lineHeight = "1.55";
    p.style.marginBottom = "16px";
    body.appendChild(p);
    var acts = el("div", "dg-gov-actions");
    acts.style.justifyContent = "flex-end";
    acts.appendChild(btn("dg-gov-btn", "Hủy", close));
    var okB = btn("dg-gov-btn " + (danger ? "bad" : "pri"), okText || "Xác nhận", function () { close(); if (onOk) onOk(); });
    acts.appendChild(okB);
    body.appendChild(acts);
    m.appendChild(body);
    back.appendChild(m);
    back.addEventListener("mousedown", function (e) { if (e.target === back) close(); });
    document.addEventListener("keydown", onEsc);
    document.body.appendChild(back);
    setTimeout(function () { okB.focus(); }, 40);
  }
  var STATUS = {
    PENDING: ["Chờ duyệt", "pend"], APPROVED: ["Đang áp dụng", "pend"], APPLIED: ["Đã áp dụng", "ok"], FAILED: ["Áp dụng lỗi", "bad"],
    REJECTED: ["Bị từ chối", "bad"], CANCELLED: ["Đã hủy", "mute"], EMERGENCY: ["Khẩn cấp · đã áp dụng", "bad"]
  };
  function statusChip(s) {
    var st = STATUS[s] || [s, "mute"];
    return el("span", "dg-gov-chip dg-gov-" + st[1], st[0]);
  }
  var ACTION = { UPDATE: "Sửa", INSERT: "Thêm", DELETE: "Xóa", UPLOAD: "Nhập Excel", ACCESS: "Xin quyền" };

  // ------------------------------------------------------------------ header button + badge
  function ensureButton() {
    var host = document.querySelector(".header-right-side");
    if (!host || document.getElementById("dgGovBtn")) return;
    var b = btn("dg-gov-hdr-btn", "", function () { toggleDrawer(); }, "Quản trị dữ liệu: phê duyệt thay đổi, hồ sơ tài sản");
    b.id = "dgGovBtn";
    b.appendChild(el("span", "dg-gov-hdr-ico", "✔"));
    b.appendChild(el("span", "dg-gov-hdr-lbl", "Quản trị"));
    var badge = el("span", "dg-gov-badge", "");
    badge.id = "dgGovBadge";
    badge.style.display = "none";
    b.appendChild(badge);
    var user = document.getElementById("dgUserWrap");
    if (user && user.parentNode === host) host.insertBefore(b, user); else host.insertBefore(b, host.firstChild);
    refreshSummary();
  }
  function refreshSummary() {
    if (!document.getElementById("dgGovBtn") && !window.dgWorkspace) return;
    call("summary").then(function (s) {
      state.summary = s;
      var badge = document.getElementById("dgGovBadge");
      if (!badge) return;
      var n = s.pendingForMe || 0;
      badge.textContent = n > 99 ? "99+" : String(n);
      badge.style.display = n > 0 ? "" : "none";
      var b = document.getElementById("dgGovBtn");
      if (b) b.title = n > 0 ? n + " đề xuất đang chờ bạn duyệt" : (s.myPending ? s.myPending + " đề xuất của bạn đang chờ duyệt" : "Quản trị dữ liệu: phê duyệt thay đổi, hồ sơ tài sản");
      applyEmergencyBanner();
      applyGateIndicator();
    }).catch(function () { /* not logged in yet */ });
  }
  function emergencyOn() { return !!(state.summary && state.summary.emergencyLeftMin > 0); }
  function applyEmergencyBanner() {
    var bar = document.getElementById("dgGovEmergency");
    if (!emergencyOn()) { if (bar) bar.parentNode.removeChild(bar); document.body.classList.remove("dg-gov-emergency"); return; }
    document.body.classList.add("dg-gov-emergency");
    if (!bar) {
      bar = el("div", "dg-gov-emergency-bar");
      bar.id = "dgGovEmergency";
      bar.setAttribute("role", "status");
      document.body.appendChild(bar);
    }
    bar.innerHTML = "";
    bar.appendChild(el("span", "dg-gov-emergency-ico", "⚠"));
    bar.appendChild(el("span", null, "Chế độ khẩn cấp: thay đổi được lưu thẳng và ghi nhật ký · còn " + state.summary.emergencyLeftMin + " phút"));
    bar.appendChild(btn("dg-gov-emergency-end", "Kết thúc", function () {
      call("emergency", { enabled: false }).then(function () { notify("info", "Đã kết thúc", "Chế độ khẩn cấp đã tắt."); refreshSummary(); })
        .catch(function (e) { notify("error", "Không tắt được", e.message); });
    }));
  }

  // ------------------------------------------------------------------ gate indicator on the open table
  function currentTable() {
    try { return String((window.gAllObj && gAllObj.CurrentMeta && gAllObj.CurrentMeta.MyTable) || "").toUpperCase(); } catch (e) { return ""; }
  }
  // Grid modes on a table that needs approval (UX phase 1):
  //  "view"  : read-only preview - cells cannot be edited, Thêm/Chép/Xóa/Tải lên/Lưu are hidden, "✎ Đề xuất thay đổi" shown
  //  "draft" : the user prepares a proposal with the usual grid tools; "Gửi duyệt" opens a review (before -> after + reason)
  // Tables without approval and the ADMIN emergency window keep the classic grid. The server holds every save on a gated
  // table anyway (Java GovernanceService): the modes are the user experience, not the control.
  function gridMode() {
    var gated = state.gate && state.gate.enabled && state.gate.table === state.table;
    if (!gated || emergencyOn()) return "classic";
    return state.draft ? "draft" : "view";
  }
  function canEditTable() {
    var save = document.getElementById("btnTableSave");
    return !!save && !save.classList.contains("disabled");
  }
  function applyGateIndicator() {
    var title = document.getElementById("divTableName001");
    var chip = document.getElementById("dgGovGateChip");
    var save = document.getElementById("btnTableSave");
    var gated = state.gate && state.gate.enabled && state.gate.table === state.table;
    var mode = gridMode();
    state.mode = mode;
    if (title && gated && !chip) {
      chip = el("span", "dg-gov-gatechip", "Cần phê duyệt");
      chip.id = "dgGovGateChip";
      chip.addEventListener("click", function () { openDrawer("table"); });
      title.appendChild(chip);
    } else if (chip && !gated) {
      chip.parentNode.removeChild(chip);
    }
    if (chip) {
      chip.textContent = emergencyOn() ? "Khẩn cấp: lưu thẳng" : "Cần phê duyệt";
      chip.classList.toggle("emergency", emergencyOn());
      chip.title = emergencyOn() ? "Chế độ khẩn cấp: thay đổi được lưu ngay và ghi nhật ký"
        : "Thay đổi trên bảng này được gửi để duyệt (người duyệt: " + (state.gate.checkerRoles || "") + ")";
    }
    if (save) {
      var label = save.querySelector("snap, span:not(.svg-inline--fa)");
      if (label) {
        if (!save.__dgOrigLabel) save.__dgOrigLabel = label.textContent;
        label.textContent = mode === "draft" ? "Gửi duyệt" : save.__dgOrigLabel;
      }
    }
    document.body.classList.toggle("dg-gov-viewmode", mode === "view");
    document.body.classList.toggle("dg-gov-draftmode", mode === "draft");
    applyDraftControls(mode);
  }
  function applyDraftControls(mode) {
    var save = document.getElementById("btnTableSave");
    var draftBtn = document.getElementById("dgGovDraftBtn");
    if (mode === "view" && save && canEditTable()) {
      if (!draftBtn) {
        draftBtn = btn("myButton btn-group-custom dg-gov-draft-btn", "", function () { state.draft = true; applyGateIndicator(); }, "Soạn đề xuất thay đổi: sửa, thêm, xóa dòng rồi gửi duyệt");
        draftBtn.id = "dgGovDraftBtn";
        draftBtn.appendChild(el("span", "dg-gov-draft-ico", "✎"));
        draftBtn.appendChild(el("span", null, " Đề xuất thay đổi"));
      }
      if (draftBtn.parentNode !== save.parentNode || draftBtn.nextSibling !== save) save.parentNode.insertBefore(draftBtn, save);
      draftBtn.style.display = "";
    } else if (draftBtn) {
      draftBtn.style.display = "none";
    }
    var grid = document.getElementById("divTableList001");
    var banner = document.getElementById("dgGovDraftBanner");
    if (mode === "draft" && grid) {
      if (!banner) {
        banner = el("div", "dg-gov-draft-banner");
        banner.id = "dgGovDraftBanner";
        var txt = el("div", "dg-gov-draft-text");
        txt.appendChild(el("b", null, "Đang soạn đề xuất. "));
        txt.appendChild(el("span", null, "Sửa trực tiếp trên lưới, thêm hoặc xóa dòng; thay đổi chỉ có hiệu lực sau khi được duyệt."));
        banner.appendChild(txt);
        var acts = el("div", "dg-gov-draft-acts");
        var send = btn("dg-gov-btn pri", "Xem lại và gửi duyệt", function () { openReview(); });
        send.id = "dgGovReviewBtn";
        acts.appendChild(send);
        acts.appendChild(btn("dg-gov-btn", "Hủy nháp", function () { discardDraft(); }));
        banner.appendChild(acts);
      }
      if (banner.nextSibling !== grid) grid.parentNode.insertBefore(banner, grid);
    } else if (banner) {
      banner.parentNode.removeChild(banner);
    }
  }
  function discardDraft() {
    state.draft = false;
    applyGateIndicator();
    var s = document.getElementById("btnTableSearch");
    if (s) s.click();                                   // reload: local edits are thrown away
  }
  // read-only cells: wrap Tabulator's per-column edit check (cheap, re-applied when the app rebuilds the grid)
  function patchGrid() {
    var t = window.gTable;
    if (!t || typeof t.getColumns !== "function") return;
    var cols;
    try { cols = t.getColumns(); } catch (e) { return; }
    cols.forEach(function (col) {
      var c = col && col._column;
      var ed = c && c.modules && c.modules.edit;
      if (!ed || ed.__dg) return;
      var orig = ed.check;
      ed.check = function (cell) {
        if (state.mode === "view") return false;
        if (typeof orig === "function") return orig(cell);
        if (typeof orig === "string") return !!(cell.getData() || {})[orig];
        return orig !== false;
      };
      ed.__dg = true;
    });
  }
  // "Gửi duyệt" in draft mode: review first (the legacy confirm dialog is skipped, fnSave() runs after the review)
  function onToolbarClick(e) {
    var save = e.target && e.target.closest ? e.target.closest("#btnTableSave") : null;
    if (!save || state.mode !== "draft" || save.classList.contains("disabled")) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    openReview();
  }
  function cellTitle(c) {
    try { var d = c.getColumn().getDefinition(); return d.title || d.field; } catch (e) { return ""; }
  }
  function rowLabel(r) {
    var parts = [];
    r.getCells().forEach(function (c) {
      var f = c.getField();
      if (parts.length >= 2 || f === "0" || f === undefined) return;
      var v = c.getValue();
      if (v !== null && v !== undefined && String(v).trim() !== "" && !c.getColumn().getDefinition().formatter) parts.push(String(v).slice(0, 40));
    });
    return parts.join(" · ");
  }
  function collectChanges() {
    var t = window.gTable;
    if (!t) return [];
    var del = (window.gAllObj && gAllObj.TableData && gAllObj.TableData.Delete) || {};
    var out = [];
    t.getSelectedRows().forEach(function (r) {
      var d = r.getData();
      var rid = d["0"] === null || d["0"] === undefined ? "" : String(d["0"]).trim();
      if (rid && Object.prototype.hasOwnProperty.call(del, rid)) { out.push({ op: "DELETE", label: rowLabel(r), fields: [] }); return; }
      if (!rid) {
        var nf = [];
        r.getCells().forEach(function (c) {
          var v = c.getValue();
          if (c.getField() !== "0" && v !== null && v !== undefined && String(v).trim() !== "") nf.push({ label: cellTitle(c), old: null, val: v });
        });
        out.push({ op: "INSERT", label: rowLabel(r), fields: nf });
        return;
      }
      var f = [];
      r.getCells().forEach(function (c) {
        if (!(c.isEdited && c.isEdited())) return;
        var o = c.getInitialValue ? c.getInitialValue() : c.getOldValue();
        var n = c.getValue();
        if (String(o === null || o === undefined ? "" : o) !== String(n === null || n === undefined ? "" : n)) f.push({ label: cellTitle(c), old: o, val: n });
      });
      if (f.length) out.push({ op: "UPDATE", label: rowLabel(r), fields: f });
    });
    return out;
  }
  function openReview() {
    var changes = collectChanges();
    if (!changes.length) {
      notify("warn", "Chưa có thay đổi", "Hãy sửa ô, thêm hoặc xóa dòng trước (dòng có thay đổi được chọn tự động).");
      return;
    }
    closeReview();
    var back = el("div", "dg-gov-modal-back");
    back.id = "dgGovReview";
    var m = el("div", "dg-gov-modal");
    m.setAttribute("role", "dialog");
    m.setAttribute("aria-label", "Xem lại đề xuất");
    var h = el("div", "dg-gov-head");
    h.appendChild(el("div", "dg-gov-title", "Xem lại đề xuất · " + state.table));
    h.appendChild(btn("dg-gov-x", "✕", closeReview, "Đóng"));
    m.appendChild(h);
    var body = el("div", "dg-gov-body");
    var counts = { INSERT: 0, UPDATE: 0, DELETE: 0 };
    changes.forEach(function (c) { counts[c.op]++; });
    body.appendChild(el("div", "dg-gov-muted", [counts.UPDATE ? counts.UPDATE + " dòng sửa" : "", counts.INSERT ? counts.INSERT + " dòng thêm" : "",
      counts.DELETE ? counts.DELETE + " dòng xóa" : ""].filter(Boolean).join(" · ") + ". Người duyệt: " + (state.gate.checkerRoles || "")));
    var wrap = el("div", "dg-gov-diff");
    changes.slice(0, 50).forEach(function (c) {
      var card = el("div", "dg-gov-diff-row");
      card.appendChild(el("div", "dg-gov-diff-h", (ACTION[c.op] || c.op) + (c.label ? " · " + c.label : "")));
      if (c.fields.length) {
        var t = el("table", "dg-gov-diff-t");
        var tr0 = el("tr");
        ["Trường", "Hiện tại", "Đề xuất"].forEach(function (x) { tr0.appendChild(el("th", null, x)); });
        t.appendChild(tr0);
        c.fields.slice(0, 30).forEach(function (f) {
          var tr = el("tr", "chg");
          tr.appendChild(el("td", "f", f.label));
          tr.appendChild(el("td", "o", f.old === null || f.old === undefined || f.old === "" ? "∅" : String(f.old)));
          tr.appendChild(el("td", "n", f.val === null || f.val === undefined || f.val === "" ? "∅" : String(f.val)));
          t.appendChild(tr);
        });
        card.appendChild(t);
      }
      wrap.appendChild(card);
    });
    if (changes.length > 50) wrap.appendChild(el("div", "dg-gov-muted", "Hiển thị 50/" + changes.length + " dòng."));
    body.appendChild(wrap);
    body.appendChild(el("div", "dg-gov-sec", "Lý do thay đổi (bắt buộc)"));
    var reason = el("textarea", "dg-gov-input");
    reason.id = "dgGovReviewReason";
    reason.rows = 3;
    reason.placeholder = "Ví dụ: cập nhật theo công văn số..., sửa sai mô tả chỉ tiêu...";
    body.appendChild(reason);
    var acts = el("div", "dg-gov-actions");
    var send = btn("dg-gov-btn pri", "Gửi duyệt", function () {
      var text = reason.value.trim();
      if (text.length < 5) { notify("warn", "Thiếu lý do", "Hãy ghi lý do (ít nhất 5 ký tự) để người duyệt hiểu vì sao cần thay đổi."); reason.focus(); return; }
      state.pendingReason = { text: text, at: Date.now() };
      closeReview();
      if (typeof window.fnSave !== "function" || typeof window.fnTableCRUD !== "function") {
        notify("error", "Không gửi được", "Không tìm thấy chức năng lưu của bảng.");
        return;
      }
      // fnTableCRUD computes the field positions (indexOf...) fnSave relies on; an id it does not handle makes it
      // stop right after that, so this is the legacy save path minus its confirm box (our review replaced it)
      window.fnTableCRUD({ id: "dgGovPrepareSave" });
      window.fnSave();
    });
    send.id = "dgGovReviewSend";
    acts.appendChild(send);
    acts.appendChild(btn("dg-gov-btn", "Quay lại sửa", closeReview));
    body.appendChild(acts);
    m.appendChild(body);
    back.appendChild(m);
    back.addEventListener("click", function (e) { if (e.target === back) closeReview(); });
    back._esc = function (e) { if (e.key === "Escape") closeReview(); };
    document.addEventListener("keydown", back._esc);
    document.body.appendChild(back);
    setTimeout(function () { reason.focus(); }, 50);
  }
  function closeReview() {
    var r = document.getElementById("dgGovReview");
    if (r) {
      if (r._esc) document.removeEventListener("keydown", r._esc);
      r.parentNode.removeChild(r);
    }
  }
  function watchTable() {
    var t = currentTable();
    if (t && t !== state.lastTable) {
      state.lastTable = t;
      state.table = t;
      state.gate = null;
      state.draft = false;
      closeReview();
      applyGateIndicator();
      call("gate", { table: t }).then(function (g) { state.gate = g; applyGateIndicator(); if (state.open && state.tab === "table") render(); })
        .catch(function () { /* ignore */ });
    } else if (t && state.gate) {
      applyGateIndicator();   // the title / buttons are rebuilt by the app when a table opens
    }
  }

  // ------------------------------------------------------------------ drawer
  function drawer() {
    var d = document.getElementById("dgGovDrawer");
    if (d) return d;
    var back = el("div", "dg-gov-back");
    back.id = "dgGovBack";
    back.addEventListener("click", closeDrawer);
    d = el("aside", "dg-gov-drawer");
    d.id = "dgGovDrawer";
    d.setAttribute("role", "dialog");
    d.setAttribute("aria-label", "Quản trị dữ liệu");
    document.body.appendChild(back);
    document.body.appendChild(d);
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && state.open) closeDrawer(); });
    return d;
  }
  function openDrawer(tab, detailId) {
    // the workspace (dg-workspace.js) has the full pages: requests open there instead of in the drawer
    var ws = window.dgWorkspace;
    if (ws && ws.openRequest && (tab === "mine" || tab === "inbox" || tab === "history")) { ws.openRequest(tab, detailId); return; }
    if (ws && ws.openPolicy && tab === "policy") { ws.openPolicy(); return; }
    drawer();
    state.open = true;
    state.tab = tab || state.tab || "inbox";
    state.detailId = detailId || null;
    if (tab && tab !== "assets") { state.assetFqn = null; state.assetEdit = false; }
    document.getElementById("dgGovDrawer").classList.add("open");
    document.getElementById("dgGovBack").classList.add("open");
    render();
  }
  function closeDrawer() {
    state.open = false;
    var d = document.getElementById("dgGovDrawer");
    var b = document.getElementById("dgGovBack");
    if (d) d.classList.remove("open");
    if (b) b.classList.remove("open");
  }
  function toggleDrawer() { if (state.open) closeDrawer(); else openDrawer(state.summary && state.summary.pendingForMe ? "inbox" : state.tab); }

  function render() {
    var d = drawer();
    d.innerHTML = "";
    var head = el("div", "dg-gov-head");
    head.appendChild(el("div", "dg-gov-title", "Quản trị dữ liệu"));
    head.appendChild(btn("dg-gov-x", "✕", closeDrawer, "Đóng (Esc)"));
    d.appendChild(head);
    if (state.detailId) { renderDetail(d, state.detailId); return; }
    if (state.assetFqn) { renderAsset(d, state.assetFqn); return; }
    var tabs = el("div", "dg-gov-tabs");
    var s = state.summary || {};
    var defs = [["inbox", "Chờ tôi duyệt" + (s.pendingForMe ? " (" + s.pendingForMe + ")" : "")], ["mine", "Tôi đã gửi"],
                ["assets", "Hồ sơ dữ liệu"], ["table", "Bảng đang mở"], ["history", "Lịch sử"]];
    if (s.isAdmin) defs.push(["policy", "Chính sách"]);
    defs.forEach(function (t) {
      var b = btn("dg-gov-tab" + (state.tab === t[0] ? " on" : ""), t[1], function () { state.tab = t[0]; render(); });
      b.setAttribute("data-tab", t[0]);
      tabs.appendChild(b);
    });
    d.appendChild(tabs);
    var body = el("div", "dg-gov-body");
    d.appendChild(body);
    if (state.tab === "assets") { renderAssets(body); return; }
    if (state.tab === "policy") { renderPolicy(body); return; }
    if (state.tab === "table") renderGate(body);
    var list = el("div", "dg-gov-list");
    list.appendChild(el("div", "dg-gov-empty", "Đang tải..."));
    body.appendChild(list);
    var args = { scope: state.tab };
    if (state.tab === "table") {
      if (!state.table) { list.innerHTML = ""; list.appendChild(el("div", "dg-gov-empty", "Chưa mở bảng nào.")); return; }
      args.table = state.table;
    }
    call("list", args).then(function (items) { fillList(list, items); })
      .catch(function (e) { list.innerHTML = ""; list.appendChild(el("div", "dg-gov-err", e.message)); });
  }

  function renderGate(body) {
    var box = el("div", "dg-gov-gate");
    var g = state.gate;
    box.appendChild(el("div", "dg-gov-gate-t", state.table || "(chưa mở bảng)"));
    if (!g) { box.appendChild(el("div", "dg-gov-muted", "Đang kiểm tra...")); body.appendChild(box); return; }
    var src = g.source === "default" ? " (theo chính sách chung cho mọi bảng có menu)" : g.source === "explicit" ? " (thiết lập riêng cho bảng)" : "";
    box.appendChild(el("div", "dg-gov-muted", g.enabled ? "Thay đổi trên bảng này cần được duyệt" + src + ". Người duyệt: " + g.checkerRoles + (g.allowSelf ? " (cho phép tự duyệt)" : "")
      : (g.source === "explicit" && g.menuTable && g.defaultGate ? "Bảng này được miễn duyệt: lưu trực tiếp." : "Bảng này đang lưu trực tiếp, không qua phê duyệt.")));
    if (g.canEdit) {
      var row = el("div", "dg-gov-gate-row");
      var roles = el("input", "dg-gov-input");
      roles.value = g.checkerRoles || "ADMIN,VNPT_STEWARD";
      roles.title = "Vai trò được duyệt, cách nhau bởi dấu phẩy";
      row.appendChild(roles);
      var label = g.enabled ? (g.source === "default" ? "Miễn duyệt bảng này" : "Tắt yêu cầu duyệt") : "Bật yêu cầu duyệt";
      row.appendChild(btn("dg-gov-btn " + (g.enabled ? "" : "pri"), label, function () {
        call("setGate", { table: state.table, enabled: !g.enabled, checkerRoles: roles.value, allowSelf: false }).then(function (ng) {
          state.gate = ng;
          applyGateIndicator();
          notify("info", "Đã cập nhật", ng.enabled ? "Bảng " + ng.table + " giờ cần phê duyệt." : "Bảng " + ng.table + " lưu trực tiếp như trước.");
          render();
        }).catch(function (e) { notify("error", "Không cập nhật được", e.message); });
      }));
      if (g.enabled) {
        row.appendChild(btn("dg-gov-btn", "Lưu người duyệt", function () {
          call("setGate", { table: state.table, enabled: true, checkerRoles: roles.value, allowSelf: false }).then(function (ng) {
            state.gate = ng; notify("info", "Đã cập nhật", "Người duyệt của " + ng.table + ": " + ng.checkerRoles); render();
          }).catch(function (e) { notify("error", "Không cập nhật được", e.message); });
        }));
      }
      box.appendChild(row);
    }
    body.appendChild(box);
  }

  function fillList(list, items) {
    list.innerHTML = "";
    if (!items || !items.length) {
      list.appendChild(el("div", "dg-gov-empty", state.tab === "inbox" ? "Không có đề xuất nào chờ bạn duyệt." : "Chưa có đề xuất."));
      return;
    }
    items.forEach(function (it) {
      var row = el("div", "dg-gov-item");
      row.tabIndex = 0;
      var top = el("div", "dg-gov-item-top");
      top.appendChild(el("span", "dg-gov-item-t", "#" + it.id + " · " + it.title));
      top.appendChild(statusChip(it.status));
      row.appendChild(top);
      var meta = (it.requester || "?") + " · " + (it.requestedAt || "").slice(0, 16);
      if (it.reviewer) meta += " · duyệt bởi " + it.reviewer;
      row.appendChild(el("div", "dg-gov-item-m", meta));
      if (it.reason && it.reason !== "(chưa có lý do)") row.appendChild(el("div", "dg-gov-item-r", "Lý do: " + it.reason));
      var open = function () { state.detailId = it.id; render(); };
      row.addEventListener("click", open);
      row.addEventListener("keydown", function (e) { if (e.key === "Enter") open(); });
      list.appendChild(row);
    });
  }

  // after: redraw callback when rendered outside the drawer (workspace "Phê duyệt" page); the drawer redraws itself
  function renderDetail(d, id, after) {
    var redraw = after || render;
    var body = el("div", "dg-gov-body");
    d.appendChild(body);
    if (!after) body.appendChild(btn("dg-gov-back-btn", "← Danh sách", function () { state.detailId = null; render(); }));
    var box = el("div", "dg-gov-detail");
    box.appendChild(el("div", "dg-gov-empty", "Đang tải..."));
    body.appendChild(box);
    call("get", { id: id }).then(function (cr) {
      box.innerHTML = "";
      var h = el("div", "dg-gov-detail-h");
      h.appendChild(el("div", "dg-gov-detail-t", "#" + cr.id + " · " + cr.title));
      h.appendChild(statusChip(cr.status));
      box.appendChild(h);
      var meta = el("div", "dg-gov-kv");
      [["Người đề xuất", cr.requester + (cr.requesterRole ? " (" + cr.requesterRole + ")" : "")], ["Thời điểm", cr.requestedAt],
       ["Bảng", cr.table], ["Loại", ACTION[cr.action] || cr.action], ["Số dòng", cr.rows], ["Người được duyệt", cr.checkers]]
        .forEach(function (kv) { meta.appendChild(el("span", "k", kv[0])); meta.appendChild(el("span", "v", kv[1])); });
      if (cr.reviewer) { meta.appendChild(el("span", "k", "Người duyệt")); meta.appendChild(el("span", "v", cr.reviewer + " · " + cr.reviewedAt)); }
      box.appendChild(meta);
      box.appendChild(el("div", "dg-gov-sec", "Lý do"));
      box.appendChild(el("div", "dg-gov-reason", cr.reason));
      if (cr.isRequester && cr.status === "PENDING") {
        var ta = el("textarea", "dg-gov-input");
        ta.rows = 2;
        ta.placeholder = "Viết lý do để người duyệt hiểu vì sao cần thay đổi";
        if (cr.reason !== "(chưa có lý do)") ta.value = cr.reason;
        box.appendChild(ta);
        var r = el("div", "dg-gov-actions");
        r.appendChild(btn("dg-gov-btn pri", "Lưu lý do", function () {
          call("note", { id: cr.id, text: ta.value }).then(function () { notify("ok", "Đã lưu", "Đã cập nhật lý do."); redraw(); })
            .catch(function (e) { notify("error", "Không lưu được", e.message); });
        }));
        r.appendChild(btn("dg-gov-btn", "Hủy đề xuất", function () {
          govConfirm("Hủy đề xuất #" + cr.id + "?", "Đề xuất này sẽ chuyển sang trạng thái Đã hủy và không áp dụng thay đổi.", function () {
            call("cancel", { id: cr.id }).then(function () { refreshSummary(); redraw(); })
              .catch(function (e) { notify("error", "Không hủy được", e.message); });
          }, "Hủy đề xuất", true);
        }));
        box.appendChild(r);
      }
      box.appendChild(el("div", "dg-gov-sec", "Thay đổi đề xuất"));
      box.appendChild(diffTable(cr.diff || [], cr.rows));
      if (cr.reviewComment) { box.appendChild(el("div", "dg-gov-sec", "Ghi chú người duyệt")); box.appendChild(el("div", "dg-gov-reason", cr.reviewComment)); }
      if (cr.status === "FAILED" && cr.applyResult) {
        box.appendChild(el("div", "dg-gov-sec", "Lỗi khi áp dụng"));
        box.appendChild(el("pre", "dg-gov-err", cr.applyResult));
      }
      if (cr.canDecide) {
        var c = el("textarea", "dg-gov-input");
        c.rows = 2;
        c.placeholder = "Ghi chú (bắt buộc khi từ chối)";
        box.appendChild(c);
        var acts = el("div", "dg-gov-actions");
        var busy = false;
        var decide = function (decision) {
          if (busy) return;
          if (decision === "REJECT" && !c.value.trim()) { notify("warn", "Thiếu ghi chú", "Hãy ghi lý do từ chối."); c.focus(); return; }
          busy = true;
          acts.querySelectorAll("button").forEach(function (b) { b.disabled = true; });
          call("decide", { id: cr.id, decision: decision, comment: c.value }).then(function (r) {
            if (r.status === "APPLIED") notify("ok", "Đã duyệt", "Đề xuất #" + cr.id + " đã được áp dụng.");
            else if (r.status === "REJECTED") notify("info", "Đã từ chối", "Đề xuất #" + cr.id + " bị từ chối.");
            else notify("error", "Áp dụng lỗi", r.error || "Thay đổi không áp dụng được.");
            refreshSummary();
            if (currentTable() === cr.table && document.getElementById("btnTableSearch")) document.getElementById("btnTableSearch").click();
            redraw();
          }).catch(function (e) { busy = false; acts.querySelectorAll("button").forEach(function (b) { b.disabled = false; }); notify("error", "Không thực hiện được", e.message); });
        };
        acts.appendChild(btn("dg-gov-btn ok", "✔ Duyệt và áp dụng", function () { decide("APPROVE"); }));
        acts.appendChild(btn("dg-gov-btn bad", "✕ Từ chối", function () { decide("REJECT"); }));
        box.appendChild(acts);
      } else if (cr.status === "PENDING" && !cr.isRequester) {
        box.appendChild(el("div", "dg-gov-muted", "Bạn không có quyền duyệt đề xuất này (cần vai trò: " + cr.checkers + ")."));
      } else if (cr.status === "PENDING") {
        box.appendChild(el("div", "dg-gov-muted", "Đang chờ người có vai trò " + cr.checkers + " duyệt. Người đề xuất không tự duyệt được."));
      }
    }).catch(function (e) { box.innerHTML = ""; box.appendChild(el("div", "dg-gov-err", e.message)); });
  }

  function diffTable(diff, rows) {
    var wrap = el("div", "dg-gov-diff");
    if (!diff.length) { wrap.appendChild(el("div", "dg-gov-muted", "Không có chi tiết (" + (rows || 0) + " dòng).")); return wrap; }
    diff.forEach(function (row, i) {
      var card = el("div", "dg-gov-diff-row");
      var head = (ACTION[row.op] || row.op) + " · dòng " + (i + 1);
      card.appendChild(el("div", "dg-gov-diff-h", head));
      var t = el("table", "dg-gov-diff-t");
      var thead = el("tr");
      ["Trường", "Hiện tại", "Đề xuất"].forEach(function (h) { thead.appendChild(el("th", null, h)); });
      t.appendChild(thead);
      (row.fields || []).forEach(function (f) {
        var tr = el("tr");
        var changed = String(f.old) !== String(f.new);
        if (row.op === "UPDATE" && changed) tr.className = "chg";
        var name = el("td", "f", f.label || f.field);
        name.title = f.field;
        tr.appendChild(name);
        tr.appendChild(el("td", "o", f.old === null || f.old === undefined ? "∅" : f.old));
        tr.appendChild(el("td", "n", row.op === "DELETE" ? "(xóa)" : (f.new === null || f.new === undefined ? "∅" : f.new)));
        t.appendChild(tr);
      });
      card.appendChild(t);
      wrap.appendChild(card);
    });
    if (rows > diff.length) wrap.appendChild(el("div", "dg-gov-muted", "Hiển thị " + diff.length + "/" + rows + " dòng."));
    return wrap;
  }

  // ------------------------------------------------------------------ home page ("Tổng quan"): search, my work, health, changes
  // Inserted into the app shell's home view (#dgHomeView) right under its greeting banner and re-inserted whenever the
  // shell re-renders the view; the shell's generic counters row is hidden by CSS while these sections are present.
  var ICON = {
    search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.6-3.6"/></svg>',
    inbox: '<svg viewBox="0 0 24 24"><path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5.1 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-6.9A2 2 0 0 0 16.8 4H7.2a2 2 0 0 0-1.7 1.1z"/></svg>',
    send: '<svg viewBox="0 0 24 24"><path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/></svg>',
    db: '<svg viewBox="0 0 24 24"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14c0 1.7 4 3 9 3s9-1.3 9-3V5"/><path d="M3 12c0 1.7 4 3 9 3s9-1.3 9-3"/></svg>',
    shield: '<svg viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg>',
    clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    gear: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>'
  };
  function icon(name, cls) { var s = el("span", cls || "dg-gh-ico"); s.innerHTML = ICON[name]; return s; }
  function openAssetsFiltered(filter, q) {
    state.assetFilter = filter || "all";
    state.assetQ = q || "";
    state.assetFqn = null;
    state.assetEdit = false;
    openDrawer("assets");
  }
  function ensureHome() {
    var view = document.getElementById("dgHomeView");
    if (!view) return;
    if (!view.__dgGovObs && window.MutationObserver) {
      view.__dgGovObs = new MutationObserver(function () { placeHome(); });
      view.__dgGovObs.observe(view, { childList: true });
    }
    placeHome();
  }
  function placeHome() {
    var view = document.getElementById("dgHomeView");
    var inner = view && view.querySelector(".dg-home-inner");
    if (!inner) return;
    var box = document.getElementById("dgGovHome");
    if (!box || box.parentNode !== inner) {
      if (box && box.parentNode) box.parentNode.removeChild(box);
      box = el("div", "dg-gh");
      box.id = "dgGovHome";
      var banner = inner.querySelector(".dg-home-banner");
      inner.insertBefore(box, banner ? banner.nextSibling : inner.firstChild);
      document.body.classList.add("dg-gov-home-on");
      renderHome(box);
    }
    if (Date.now() - (state.homeAt || 0) > 30000 && !state.homeLoading) loadHome();
  }
  function loadHome() {
    state.homeLoading = true;
    call("home").then(function (h) {
      state.home = h;
      state.homeAt = Date.now();
      state.homeLoading = false;
      var b = document.getElementById("dgGovHome");
      if (b) renderHome(b);
    }).catch(function () { state.homeLoading = false; state.homeAt = Date.now() - 20000; });
  }
  function renderHome(box) {
    var h = state.home;
    var keepQ = (document.getElementById("dgGhSearch") || {}).value || "";
    box.innerHTML = "";
    box.appendChild(homeSearch(keepQ));
    if (!h) { box.appendChild(el("div", "dg-gh-loading", "Đang tải tình hình dữ liệu…")); return; }
    var s = h.summary || {}, k = h.kpi || {};
    // my work
    var head = el("div", "dg-section-head");
    head.appendChild(el("h2", null, "Việc của tôi"));
    box.appendChild(head);
    var tiles = el("div", "dg-gh-tiles");
    var tile = function (id, ic, val, label, sub, urgent, onClick) {
      var t = el("button", "dg-gh-tile" + (urgent ? " urgent" : ""));
      t.type = "button";
      t.id = id;
      t.appendChild(icon(ic));
      var txt = el("div", "dg-gh-tile-txt");
      txt.appendChild(el("div", "dg-gh-val", val));
      txt.appendChild(el("div", "dg-gh-lbl", label));
      txt.appendChild(el("div", "dg-gh-sub", sub));
      t.appendChild(txt);
      t.addEventListener("click", onClick);
      tiles.appendChild(t);
    };
    if (s.isChecker) {
      tile("dgGhInbox", "inbox", s.pendingForMe || 0, "Chờ tôi duyệt", s.pendingForMe ? "Đề xuất thay đổi đang chờ bạn quyết định" : "Không có đề xuất nào tồn",
        s.pendingForMe > 0, function () { openDrawer("inbox"); });
    }
    tile("dgGhMine", "send", s.myPending || 0, "Đề xuất của tôi", s.myPending ? "Đang chờ người duyệt" : "Bấm \"Đề xuất thay đổi\" trên một bảng để bắt đầu",
      false, function () { openDrawer("mine"); });
    tile("dgGhAssets", "db", h.myAssets || 0, "Tài sản tôi phụ trách", h.myAssets ? (h.myAssetsOpen || 0) + " chưa công bố" : "Chưa được giao tài sản nào",
      false, function () { openAssetsFiltered("mine"); });
    tile("dgGhPii", "shield", k.piiToConfirm || 0, "Dữ liệu cá nhân cần xác nhận", "Máy quét phát hiện · Luật BVDLCN 91/2025",
      (k.piiToConfirm || 0) > 0 && s.isChecker, function () { openAssetsFiltered("pii"); });
    box.appendChild(tiles);
    // health + recent changes
    var cols = el("div", "dg-gh-cols");
    cols.appendChild(homeHealth(k));
    cols.appendChild(homeRecent(h.recent || []));
    box.appendChild(cols);
    if (h.policy) box.appendChild(homePolicy(h.policy));
  }
  function homeSearch(initial) {
    var wrap = el("div", "dg-gh-search");
    wrap.appendChild(icon("search", "dg-gh-search-ico"));
    var inp = el("input");
    inp.type = "search";
    inp.id = "dgGhSearch";
    inp.autocomplete = "off";
    inp.placeholder = "Tìm trong danh mục dữ liệu: tên bảng, view, mô tả, hệ thống nguồn…";
    inp.value = initial || "";
    wrap.appendChild(inp);
    wrap.appendChild(el("span", "dg-gh-search-hint", "Enter"));
    var res = el("div", "dg-gh-results");
    res.id = "dgGhResults";
    wrap.appendChild(res);
    var timer = null, seqNo = 0, items = [];
    var close = function () { res.classList.remove("open"); };
    var show = function (r, q) {
      res.innerHTML = "";
      items = r.items || [];
      if (!items.length) { res.appendChild(el("div", "dg-gh-res-empty", "Không tìm thấy tài sản nào khớp \"" + q + "\".")); res.classList.add("open"); return; }
      items.slice(0, 8).forEach(function (a, i) {
        var row = el("button", "dg-gh-res" + (i === 0 ? " active" : ""));
        row.type = "button";
        row.setAttribute("data-fqn", a.fqn);
        var main = el("div", "dg-gh-res-main");
        main.appendChild(el("div", "dg-gh-res-t", a.name || a.fqn));
        main.appendChild(el("div", "dg-gh-res-m", (a.name ? a.fqn + " · " : "") + (a.type === "VIEW" ? "View" : "Bảng") + (a.system ? " · " + a.system : "")
          + (a.owner ? " · chủ sở hữu " + a.owner : "")));
        if (a.description) main.appendChild(el("div", "dg-gh-res-d", a.description));
        row.appendChild(main);
        var side = el("div", "dg-gh-res-side");
        side.appendChild(lifeChip(a.lifecycle));
        side.appendChild(scoreBadge(a.score));
        row.appendChild(side);
        row.addEventListener("click", function () { close(); window.dgGovernance.openAsset(a.fqn); });
        res.appendChild(row);
      });
      var more = el("button", "dg-gh-res-more", r.total > 8 ? "Xem tất cả " + r.total + " kết quả trong Hồ sơ dữ liệu →" : "Mở Hồ sơ dữ liệu →");
      more.type = "button";
      more.addEventListener("click", function () { close(); openAssetsFiltered("all", q); });
      res.appendChild(more);
      res.classList.add("open");
    };
    var run = function () {
      var q = inp.value.trim();
      if (q.length < 2) { close(); return; }
      var my = ++seqNo;
      res.innerHTML = "";
      res.appendChild(el("div", "dg-gh-res-empty", "Đang tìm…"));
      res.classList.add("open");
      call("assets", { filter: "all", q: q }).then(function (r) { if (my === seqNo) show(r, q); })
        .catch(function (e) { if (my === seqNo) { res.innerHTML = ""; res.appendChild(el("div", "dg-gh-res-empty", e.message)); } });
    };
    inp.addEventListener("input", function () { clearTimeout(timer); timer = setTimeout(run, 300); });
    inp.addEventListener("keydown", function (e) {
      if (e.key === "Escape") { close(); inp.blur(); }
      if (e.key === "Enter") {
        e.preventDefault();
        if (items.length && res.classList.contains("open")) { close(); window.dgGovernance.openAsset(items[0].fqn); } else run();
      }
    });
    inp.addEventListener("focus", function () { if (res.childNodes.length && inp.value.trim().length >= 2) res.classList.add("open"); });
    document.addEventListener("click", function (e) { if (!wrap.contains(e.target)) close(); });
    return wrap;
  }
  function homeHealth(k) {
    var card = el("div", "dg-gh-card dg-gh-health");
    var head = el("div", "dg-gh-card-h");
    head.appendChild(el("div", "dg-gh-card-t", "Sức khỏe dữ liệu"));
    var link = btn("dg-link-btn", "Hồ sơ dữ liệu →", function () { openAssetsFiltered("all"); });
    head.appendChild(link);
    card.appendChild(head);
    var body = el("div", "dg-gh-health-b");
    var score = Math.max(0, Math.min(100, k.avgScore || 0));
    var ring = el("div", "dg-gh-ring " + (score >= 80 ? "hi" : score >= 40 ? "mid" : "lo"));
    var len = 2 * Math.PI * 50;
    ring.innerHTML = '<svg viewBox="0 0 120 120"><circle class="bg" cx="60" cy="60" r="50"/><circle class="fg" cx="60" cy="60" r="50" stroke-dasharray="'
      + (len * score / 100).toFixed(1) + " " + len.toFixed(1) + '" transform="rotate(-90 60 60)"/></svg>';
    var center = el("div", "dg-gh-ring-c");
    center.appendChild(el("div", "dg-gh-ring-v", String(score)));
    center.appendChild(el("div", "dg-gh-ring-l", "điểm đầy đủ"));
    ring.appendChild(center);
    body.appendChild(ring);
    var bars = el("div", "dg-gh-bars");
    var n = k.assets || 0;
    [["Có mô tả", k.withDescription], ["Có chủ sở hữu", k.withOwner], ["Đã phân loại (Luật Dữ liệu, DLCN, truy cập)", k.classified], ["Đã công bố, chứng nhận", k.published]]
      .forEach(function (b) {
        var pct = n ? Math.round(100 * (b[1] || 0) / n) : 0;
        var row = el("div", "dg-gh-bar");
        var top = el("div", "dg-gh-bar-top");
        top.appendChild(el("span", null, b[0]));
        top.appendChild(el("b", null, pct + "%"));
        row.appendChild(top);
        var track = el("div", "dg-gh-track");
        var fill = el("div", "dg-gh-fill " + (pct >= 70 ? "hi" : pct >= 30 ? "mid" : "lo"));
        fill.style.width = Math.max(pct, 1) + "%";
        track.appendChild(fill);
        row.appendChild(track);
        row.appendChild(el("div", "dg-gh-bar-sub", (b[1] || 0) + " / " + n + " tài sản"));
        bars.appendChild(row);
      });
    body.appendChild(bars);
    card.appendChild(body);
    card.appendChild(el("div", "dg-gh-foot", n + " tài sản (bảng lake + view) · " + (k.pending || 0) + " đề xuất hồ sơ đang chờ duyệt"));
    return card;
  }
  function homeRecent(list) {
    var card = el("div", "dg-gh-card dg-gh-recent");
    var head = el("div", "dg-gh-card-h");
    head.appendChild(el("div", "dg-gh-card-t", "Thay đổi gần đây"));
    head.appendChild(btn("dg-link-btn", "Lịch sử →", function () { openDrawer("history"); }));
    card.appendChild(head);
    if (!list.length) {
      var empty = el("div", "dg-gh-empty");
      empty.appendChild(icon("clock"));
      empty.appendChild(el("div", null, "Chưa có thay đổi nào. Mọi đề xuất, phê duyệt và lần lưu khẩn cấp sẽ hiện ở đây."));
      card.appendChild(empty);
      return card;
    }
    var ul = el("div", "dg-gh-tl");
    list.forEach(function (it) {
      var row = el("button", "dg-gh-tl-i");
      row.type = "button";
      row.appendChild(el("span", "dg-gh-tl-dot " + ((STATUS[it.status] || [0, "mute"])[1])));
      var txt = el("div", "dg-gh-tl-txt");
      var top = el("div", "dg-gh-tl-top");
      top.appendChild(el("span", "dg-gh-tl-t", "#" + it.id + " · " + it.title));
      top.appendChild(statusChip(it.status));
      txt.appendChild(top);
      var when = (it.reviewedAt || it.requestedAt || "").slice(0, 16);
      txt.appendChild(el("div", "dg-gh-tl-m", it.requester + (it.reviewer ? " → " + it.reviewer : "") + " · " + when));
      row.appendChild(txt);
      row.addEventListener("click", function () { openDrawer("history", it.id); });
      ul.appendChild(row);
    });
    card.appendChild(ul);
    return card;
  }
  function homePolicy(p) {
    var strip = el("div", "dg-gh-policy");
    strip.appendChild(icon("gear"));
    strip.appendChild(el("span", "dg-gh-policy-t", "Chính sách quản trị:"));
    var pill = function (txt, cls) { strip.appendChild(el("span", "dg-gh-pill " + (cls || ""), txt)); };
    pill(p.defaultGate ? "Phê duyệt mặc định · Bật (" + p.menuTables + " bảng)" : "Phê duyệt mặc định · Tắt", p.defaultGate ? "ok" : "warn");
    pill("Kiểm quyền theo bảng · " + ({ LOG: "Ghi nhật ký", ENFORCE: "Chặn ghi ngoài quyền", OFF: "Tắt" }[p.authzMode] || p.authzMode), p.authzMode === "ENFORCE" ? "ok" : "info");
    pill("Ghi ngoài quyền 7 ngày · " + p.outsideWrites7d, p.outsideWrites7d ? "warn" : "ok");
    if (state.summary && state.summary.emergencyLeftMin > 0) pill("Khẩn cấp đang bật · còn " + state.summary.emergencyLeftMin + " phút", "bad");
    var b = btn("dg-gov-btn", "Cài đặt", function () { openDrawer("policy"); });
    b.id = "dgGhPolicyBtn";
    strip.appendChild(b);
    return strip;
  }

  // ------------------------------------------------------------------ policy (ADMIN)
  function renderPolicy(body, after) {
    var redraw = after || render;
    var box = el("div", "dg-gov-list");
    box.appendChild(el("div", "dg-gov-empty", "Đang tải..."));
    body.appendChild(box);
    call("policy").then(function (p) {
      box.innerHTML = "";
      var card = function (title, text) {
        var c = el("div", "dg-gov-gate dg-gov-policy");
        c.appendChild(el("div", "dg-gov-detail-t", title));
        if (text) c.appendChild(el("div", "dg-gov-muted", text));
        box.appendChild(c);
        return c;
      };
      var set = function (args, ok) {
        call("setPolicy", args).then(function () { notify("info", "Đã cập nhật", ok); refreshSummary(); state.lastTable = ""; redraw(); })
          .catch(function (e) { notify("error", "Không cập nhật được", e.message); });
      };
      // 1. approval for every menu table
      var c1 = card("Phê duyệt mặc định", p.defaultGate
        ? "Đang bật: mọi lần lưu trên " + p.menuTables + " bảng có menu thành đề xuất chờ duyệt (người duyệt: " + p.defaultCheckers + "). " + p.exemptTables + " bảng được miễn, " + p.explicitGates + " bảng có thiết lập riêng."
        : "Đang tắt: chỉ " + p.explicitGates + " bảng có thiết lập riêng cần duyệt; các bảng khác lưu trực tiếp.");
      var r1 = el("div", "dg-gov-gate-row");
      var b1 = btn("dg-gov-btn " + (p.defaultGate ? "" : "pri"), p.defaultGate ? "Tắt phê duyệt mặc định" : "Bật phê duyệt mặc định", function () {
        if (p.defaultGate) {
          govConfirm("Tắt phê duyệt mặc định?", "Các bảng không có thiết lập riêng sẽ lưu trực tiếp mà không qua hàng đợi duyệt.", function () {
            set({ defaultGate: false }, "Đã tắt phê duyệt mặc định.");
          }, "Tắt phê duyệt", true);
          return;
        }
        set({ defaultGate: true }, "Mọi bảng có menu giờ cần phê duyệt.");
      });
      b1.id = "dgPolicyDefaultGate";
      r1.appendChild(b1);
      c1.appendChild(r1);
      // 2. table-level rights
      var modes = { LOG: "Ghi nhật ký (không chặn)", ENFORCE: "Chặn ghi ngoài quyền", OFF: "Tắt" };
      var c2 = card("Kiểm soát quyền theo bảng", "Server đối chiếu mỗi lần đọc/ghi với các bảng trong menu của vai trò. Chế độ hiện tại: " + (modes[p.authzMode] || p.authzMode)
        + ". Nên ghi nhật ký 1 tuần, xem bảng bên dưới, cấp thêm quyền cho các trường hợp hợp lệ rồi mới chuyển sang chặn.");
      var r2 = el("div", "dg-gov-gate-row");
      var sel = el("select", "dg-gov-input");
      Object.keys(modes).forEach(function (k) { var o = el("option", null, modes[k]); o.value = k; sel.appendChild(o); });
      sel.value = p.authzMode;
      r2.appendChild(sel);
      r2.appendChild(btn("dg-gov-btn", "Áp dụng", function () {
        if (sel.value === p.authzMode) return;
        if (sel.value === "ENFORCE") {
          govConfirm("Bật chặn ghi ngoài quyền?", "Chặn mọi thao tác ghi vào bảng không có trong menu của vai trò?", function () {
            set({ authzMode: "ENFORCE" }, "Chế độ kiểm quyền: " + modes.ENFORCE + ".");
          }, "Bật chặn", true);
          return;
        }
        set({ authzMode: sel.value }, "Chế độ kiểm quyền: " + modes[sel.value] + ".");
      }));
      c2.appendChild(r2);
      // 3. emergency
      var s = state.summary || {};
      var c3 = card("Chế độ khẩn cấp", s.emergencyLeftMin > 0 ? "Đang bật, còn " + s.emergencyLeftMin + " phút. Mọi lần lưu của bạn vào bảng cần duyệt được áp dụng ngay và ghi nhật ký (trạng thái \"Khẩn cấp\")."
        : "Dùng khi cần sửa gấp mà không chờ người duyệt. Chỉ ADMIN, có thời hạn, mỗi lần lưu đều được ghi lại kèm lý do và so sánh trước/sau.");
      if (s.emergencyLeftMin > 0) {
        var r3a = el("div", "dg-gov-gate-row");
        r3a.appendChild(btn("dg-gov-btn bad", "Kết thúc chế độ khẩn cấp", function () {
          call("emergency", { enabled: false }).then(function () { refreshSummary(); setTimeout(redraw, 400); }).catch(function (e) { notify("error", "Lỗi", e.message); });
        }));
        c3.appendChild(r3a);
      } else {
        var why = el("textarea", "dg-gov-input");
        why.rows = 2;
        why.id = "dgEmergencyReason";
        why.placeholder = "Lý do khẩn cấp (bắt buộc), ví dụ: sửa sai tham số đang làm hỏng báo cáo ngày";
        c3.appendChild(why);
        var r3 = el("div", "dg-gov-gate-row");
        var mins = el("select", "dg-gov-input");
        [15, 30, 60].forEach(function (m) { var o = el("option", null, m + " phút"); o.value = m; mins.appendChild(o); });
        mins.value = "30";
        r3.appendChild(mins);
        var on = btn("dg-gov-btn bad", "Bật chế độ khẩn cấp", function () {
          call("emergency", { enabled: true, minutes: +mins.value, text: why.value }).then(function () {
            notify("info", "Đã bật chế độ khẩn cấp", "Thay đổi của bạn được lưu thẳng trong " + mins.value + " phút và ghi nhật ký.");
            refreshSummary(); setTimeout(redraw, 400);
          }).catch(function (e) { notify("error", "Không bật được", e.message); });
        });
        on.id = "dgEmergencyOn";
        r3.appendChild(on);
        c3.appendChild(r3);
      }
      // 3b. notifications leaving the platform (in-app notifications are always on)
      var c5 = card("Thông báo qua email và Teams", "Thông báo trong ứng dụng luôn bật (chuông trên thanh đầu trang). Có thể gửi thêm: email "
        + (p.smtpReady ? "(máy chủ SMTP đã cấu hình)" : "(chưa cấu hình máy chủ SMTP phía server)") + ", Microsoft Teams qua Incoming Webhook của một kênh.");
      var r5 = el("div", "dg-gov-gate-row");
      var mail = btn("dg-gov-btn " + (p.notifyEmail ? "" : "pri"), p.notifyEmail ? "Tắt gửi email" : "Bật gửi email", function () {
        set({ notifyEmail: !p.notifyEmail }, p.notifyEmail ? "Đã tắt gửi email." : "Thông báo sẽ được gửi thêm qua email.");
      });
      mail.id = "dgPolicyMail";
      r5.appendChild(mail);
      c5.appendChild(r5);
      var r6 = el("div", "dg-gov-gate-row");
      var hook = el("input", "dg-gov-input");
      hook.id = "dgPolicyTeams";
      hook.placeholder = p.teamsHost ? "Đang gửi tới " + p.teamsHost + " (dán địa chỉ mới để thay)" : "https://...webhook.office.com/... (Incoming Webhook của kênh Teams)";
      r6.appendChild(hook);
      r6.appendChild(btn("dg-gov-btn", "Lưu webhook", function () {
        if (!hook.value.trim()) { notify("warn", "Thiếu địa chỉ", "Dán địa chỉ Incoming Webhook của kênh Teams."); return; }
        set({ teamsWebhook: hook.value.trim() }, "Thông báo sẽ được gửi tới kênh Teams.");
      }));
      if (p.teamsHost) r6.appendChild(btn("dg-gov-btn", "Ngừng gửi Teams", function () { set({ teamsWebhook: "" }, "Đã ngừng gửi Teams."); }));
      c5.appendChild(r6);
      // channel checks: SMTP login (nothing sent), a test mail to the ADMIN's own address, a test card to Teams
      var r7 = el("div", "dg-gov-gate-row");
      var out7 = el("div", "dg-gov-muted");
      out7.id = "dgPolicyTestOut";
      var runTest = function (args, b) {
        b.disabled = true;
        out7.textContent = "Đang kiểm tra…";
        call("notifyTest", args).then(function (r) { out7.textContent = (r.ok ? "✔ " : "✕ ") + r.message; out7.style.color = r.ok ? "#15803d" : "#b91c1c"; })
          .catch(function (e) { out7.textContent = "✕ " + e.message; out7.style.color = "#b91c1c"; })
          .then(function () { b.disabled = false; });
      };
      var t1 = btn("dg-gov-btn", "Kiểm tra máy chủ email", function () { runTest({ channel: "email", send: false }, t1); });
      t1.id = "dgPolicyMailCheck";
      var t2 = btn("dg-gov-btn", "Gửi thư thử cho tôi", function () { runTest({ channel: "email", send: true }, t2); });
      var t3 = btn("dg-gov-btn", "Gửi thử Teams", function () { runTest({ channel: "teams" }, t3); });
      r7.appendChild(t1);
      r7.appendChild(t2);
      if (p.teamsHost) r7.appendChild(t3);
      c5.appendChild(r7);
      c5.appendChild(out7);
      // AI drafts of descriptions (Claude): needs ANTHROPIC_API_KEY on the server, then this switch
      var c6 = card("Gợi ý mô tả bằng AI", p.aiReady
        ? "Khóa API đã cấu hình (mô hình " + p.aiModel + "). Khi bật, trang tài sản có nút \"Tạo bản nháp\": chỉ gửi tên bảng, hệ thống nguồn và mô tả cột, không gửi dữ liệu thật; người dùng rà soát rồi gửi duyệt như mọi thay đổi."
        : "Chưa có khóa API AI trên máy chủ. Gợi ý theo luật (mô tả cột, danh mục sẵn có, máy quét) vẫn chạy tự động.");
      if (p.aiReady) {
        var r8 = el("div", "dg-gov-gate-row");
        var ab = btn("dg-gov-btn " + (p.aiSuggest ? "" : "pri"), p.aiSuggest ? "Tắt gợi ý AI" : "Bật gợi ý AI", function () {
          set({ aiSuggest: !p.aiSuggest }, p.aiSuggest ? "Đã tắt gợi ý AI." : "Đã bật gợi ý AI trên trang tài sản.");
        });
        ab.id = "dgPolicyAi";
        r8.appendChild(ab);
        c6.appendChild(r8);
      }
      // 4. outside-rights log
      var c4 = card("Truy cập ngoài quyền (7 ngày)", p.outsideRights.length ? "Ghi/đọc vào bảng không có trong menu của vai trò. Thao tác ghi được xếp trước." : "Chưa ghi nhận trường hợp nào.");
      if (p.outsideRights.length) {
        var t = el("table", "dg-gov-diff-t dg-gov-authz-t");
        var hr = el("tr");
        ["Người dùng", "Vai trò", "Bảng", "Thao tác", "Lần", "Bị chặn", "Gần nhất"].forEach(function (x) { hr.appendChild(el("th", null, x)); });
        t.appendChild(hr);
        p.outsideRights.forEach(function (a) {
          var tr = el("tr", /INSERT|UPDATE|DELETE|UPLOAD/.test(a.action) ? "chg" : "");
          [a.user, a.role, a.table, a.action, a.hits, a.blocked, (a.last || "").slice(0, 16)].forEach(function (v) { tr.appendChild(el("td", null, String(v))); });
          t.appendChild(tr);
        });
        c4.appendChild(t);
      }
    }).catch(function (e) { box.innerHTML = ""; box.appendChild(el("div", "dg-gov-err", e.message)); });
  }

  // ------------------------------------------------------------------ asset profile ("Hồ sơ dữ liệu")
  var ENUM_VI = {
    DATA_CATEGORY: { CORE: "Cốt lõi", IMPORTANT: "Quan trọng", OTHER: "Khác" },
    PERSONAL_DATA: { NONE: "Không có", BASIC: "Cơ bản", SENSITIVE: "Nhạy cảm" },
    ACCESS_LEVEL: { PUBLIC: "Công khai", INTERNAL: "Nội bộ", CONFIDENTIAL: "Bảo mật", RESTRICTED: "Hạn chế" },
    CRITICALITY: { TIER1: "Tier 1 - trọng yếu", TIER2: "Tier 2", TIER3: "Tier 3" },
    LIFECYCLE: { DRAFT: "Nháp", IN_REVIEW: "Đang rà soát", PUBLISHED: "Đã công bố", DEPRECATED: "Ngừng sử dụng" }
  };
  var MISSING_VI = {
    DESC: "Mô tả", OWNER: "Chủ sở hữu", STEWARD: "Người quản lý dữ liệu", DOMAIN: "Miền dữ liệu", CATEGORY: "Phân loại theo Luật Dữ liệu",
    PERSONAL: "Xác nhận dữ liệu cá nhân", ACCESS: "Mức truy cập", COLDESC: "Mô tả ≥ 80% cột", DQ: "Quy tắc chất lượng",
    LINEAGE: "Bảng nguồn của view", REVIEW: "Duyệt logic view", CERT: "Công bố / chứng nhận"
  };
  var LIFE_CHIP = { DRAFT: "mute", IN_REVIEW: "pend", PUBLISHED: "ok", DEPRECATED: "bad" };
  var FILTERS = [["all", "Tất cả"], ["mine", "Tôi phụ trách"], ["unowned", "Chưa có chủ sở hữu"], ["pii", "DLCN cần xác nhận"],
                 ["pending", "Đang chờ duyệt"], ["published", "Đã công bố"], ["overdue", "Quá hạn rà soát"]];
  function vi(field, code) { return code ? ((ENUM_VI[field] || {})[code] || code) : ""; }
  function scoreBadge(score) {
    var s = Number(score) || 0;
    var b = el("span", "dg-gov-score " + (s >= 80 ? "hi" : s >= 40 ? "mid" : "lo"), s + "/100");
    b.title = "Độ đầy đủ hồ sơ: " + s + " điểm (10 tiêu chí x 10 điểm)";
    return b;
  }
  function lifeChip(code) { return el("span", "dg-gov-chip dg-gov-" + (LIFE_CHIP[code] || "mute"), vi("LIFECYCLE", code || "DRAFT")); }
  function options() {
    if (state.options) return Promise.resolve(state.options);
    return call("assetOptions").then(function (o) { state.options = o; return o; });
  }
  function openAsset(fqn) { state.assetFqn = fqn; state.assetEdit = false; render(); }

  function renderAssets(body) {
    var kpi = el("div", "dg-gov-kpis");
    body.appendChild(kpi);
    var bar = el("div", "dg-gov-filters");
    FILTERS.forEach(function (f) {
      var b = btn("dg-gov-filter" + (state.assetFilter === f[0] ? " on" : ""), f[1], function () { state.assetFilter = f[0]; render(); });
      b.setAttribute("data-filter", f[0]);
      bar.appendChild(b);
    });
    body.appendChild(bar);
    var search = el("input", "dg-gov-input dg-gov-search");
    search.type = "search";
    search.placeholder = "Tìm theo tên bảng/view, tên nghiệp vụ, mô tả...";
    search.value = state.assetQ;
    body.appendChild(search);
    var info = el("div", "dg-gov-muted", "");
    body.appendChild(info);
    var list = el("div", "dg-gov-list");
    list.appendChild(el("div", "dg-gov-empty", "Đang tải..."));
    body.appendChild(list);
    var timer = null;
    var load = function () {
      var myTurn = ++state.assetSeq;
      call("assets", { filter: state.assetFilter, q: state.assetQ }).then(function (r) {
        if (myTurn !== state.assetSeq) return;          // a newer search is on its way
        fillKpis(kpi, r.kpi || {});
        info.textContent = r.total > r.items.length ? "Hiển thị " + r.items.length + "/" + r.total + " tài sản, hãy thu hẹp bằng ô tìm kiếm."
          : r.total + " tài sản";
        fillAssets(list, r.items || []);
      }).catch(function (e) { list.innerHTML = ""; list.appendChild(el("div", "dg-gov-err", e.message)); });
    };
    search.addEventListener("input", function () {
      clearTimeout(timer);
      timer = setTimeout(function () { state.assetQ = search.value.trim(); load(); }, 350);
    });
    state.assetSeq = state.assetSeq || 0;
    load();
  }
  function fillKpis(box, k) {
    box.innerHTML = "";
    var n = k.assets || 0;
    var pct = function (x) { return n ? Math.round(100 * (x || 0) / n) + "%" : "-"; };
    [["Tài sản", n, "bảng lake + view đang quản trị"], ["Điểm đầy đủ TB", (k.avgScore || 0) + "/100", "10 tiêu chí x 10 điểm"],
     ["Có chủ sở hữu", pct(k.withOwner), (k.withOwner || 0) + " tài sản"], ["Đã phân loại", pct(k.classified), "Luật Dữ liệu + DLCN + mức truy cập"],
     ["Đã công bố", pct(k.published), (k.published || 0) + " tài sản có chứng nhận"], ["DLCN cần xác nhận", k.piiToConfirm || 0, "máy quét phát hiện, chưa xác nhận"]]
      .forEach(function (t) {
        var tile = el("div", "dg-gov-kpi");
        tile.appendChild(el("div", "dg-gov-kpi-v", t[1]));
        tile.appendChild(el("div", "dg-gov-kpi-l", t[0]));
        tile.title = t[2];
        box.appendChild(tile);
      });
  }
  function fillAssets(list, items) {
    list.innerHTML = "";
    if (!items.length) { list.appendChild(el("div", "dg-gov-empty", state.assetFilter === "mine" ? "Bạn chưa được giao tài sản nào." : "Không có tài sản phù hợp.")); return; }
    items.forEach(function (a) {
      var row = el("div", "dg-gov-item dg-gov-asset");
      row.tabIndex = 0;
      row.setAttribute("data-fqn", a.fqn);
      var top = el("div", "dg-gov-item-top");
      top.appendChild(el("span", "dg-gov-item-t", a.name || a.fqn));
      var right = el("span", "dg-gov-asset-r");
      right.appendChild(lifeChip(a.lifecycle));
      right.appendChild(scoreBadge(a.score));
      top.appendChild(right);
      row.appendChild(top);
      row.appendChild(el("div", "dg-gov-item-m", (a.name ? a.fqn + " · " : "") + (a.type === "VIEW" ? "View" : "Bảng") + (a.system ? " · " + a.system : "")
        + (a.domain ? " · " + a.domain : "") + (a.owner ? " · chủ sở hữu " + a.owner : "")));
      if (a.description) row.appendChild(el("div", "dg-gov-item-r", a.description));
      var tags = el("div", "dg-gov-tags");
      if (a.piiSuggested && !a.personal) tags.appendChild(el("span", "dg-gov-chip dg-gov-bad", "DLCN " + vi("PERSONAL_DATA", a.piiSuggested).toLowerCase() + " (gợi ý)"));
      if (a.pending) tags.appendChild(el("span", "dg-gov-chip dg-gov-pend", a.pending + " đề xuất chờ duyệt"));
      if (a.overdue) tags.appendChild(el("span", "dg-gov-chip dg-gov-bad", "Quá hạn rà soát"));
      if (!a.hasProfile) tags.appendChild(el("span", "dg-gov-chip dg-gov-mute", "Chưa có hồ sơ"));
      if (tags.childNodes.length) row.appendChild(tags);
      var open = function () { openAsset(a.fqn); };
      row.addEventListener("click", open);
      row.addEventListener("keydown", function (e) { if (e.key === "Enter") open(); });
      list.appendChild(row);
    });
  }

  function renderAsset(d, fqn) {
    var body = el("div", "dg-gov-body");
    d.appendChild(body);
    body.appendChild(btn("dg-gov-back-btn", "← Hồ sơ dữ liệu", function () { state.assetFqn = null; state.assetEdit = false; state.tab = "assets"; render(); }));
    var box = el("div", "dg-gov-detail");
    box.appendChild(el("div", "dg-gov-empty", "Đang tải..."));
    body.appendChild(box);
    Promise.all([call("asset", { fqn: fqn }), options()]).then(function (res) {
      var a = res[0], opt = res[1];
      box.innerHTML = "";
      if (state.assetEdit) { renderAssetForm(box, a, opt); return; }
      var h = el("div", "dg-gov-detail-h");
      var ht = el("div");
      ht.appendChild(el("div", "dg-gov-detail-t", a.DISPLAY_NAME || a.ASSET_FQN));
      ht.appendChild(el("div", "dg-gov-muted", (a.DISPLAY_NAME ? a.ASSET_FQN + " · " : "") + (a.ASSET_TYPE === "VIEW" ? "View" : "Bảng lake")));
      h.appendChild(ht);
      var hr = el("div", "dg-gov-asset-r");
      hr.appendChild(lifeChip(a.LIFECYCLE));
      hr.appendChild(scoreBadge(a.SCORE));
      h.appendChild(hr);
      box.appendChild(h);
      var missing = (a.MISSING || "").split(",").filter(Boolean);
      if (missing.length) {
        box.appendChild(el("div", "dg-gov-sec", "Cần bổ sung (" + missing.length + ")"));
        var ml = el("div", "dg-gov-tags");
        missing.forEach(function (m) { ml.appendChild(el("span", "dg-gov-chip dg-gov-pend", MISSING_VI[m] || m)); });
        box.appendChild(ml);
      }
      box.appendChild(el("div", "dg-gov-sec", "Mô tả"));
      if (a.DESCRIPTION) box.appendChild(el("div", "dg-gov-reason", a.DESCRIPTION));
      else box.appendChild(el("div", "dg-gov-reason dg-gov-muted", a.DESCRIPTION_HINT ? "Chưa có. Gợi ý từ sổ đăng ký cũ: " + a.DESCRIPTION_HINT : "Chưa có mô tả."));
      var names = a.names || {};
      var person = function (col) { var c = a[col]; return c ? c + (names[col] ? " - " + names[col] : "") : ""; };
      box.appendChild(el("div", "dg-gov-sec", "Trách nhiệm và phân loại"));
      var kv = el("div", "dg-gov-kv");
      var pii = a.PERSONAL_DATA ? vi("PERSONAL_DATA", a.PERSONAL_DATA) : (a.PII_SUGGESTED ? "Chưa xác nhận (máy quét gợi ý: " + vi("PERSONAL_DATA", a.PII_SUGGESTED).toLowerCase() + ", " + a.PII_COLUMNS + " cột)" : "");
      [["Miền dữ liệu", a.DOMAIN_NAME ? a.DOMAIN_NAME + " (" + a.DOMAIN_CODE + ")" : ""], ["Chủ sở hữu", person("DATA_OWNER")],
       ["Người quản lý", person("DATA_STEWARD")], ["Phụ trách kỹ thuật", person("TECH_OWNER")],
       ["Gợi ý người phụ trách", a.DATA_OWNER ? "" : a.OWNER_HINT], ["Phân loại (Luật Dữ liệu)", vi("DATA_CATEGORY", a.DATA_CATEGORY)],
       ["Dữ liệu cá nhân", pii], ["Mức truy cập", vi("ACCESS_LEVEL", a.ACCESS_LEVEL)], ["Mức trọng yếu", vi("CRITICALITY", a.CRITICALITY)],
       ["Hệ thống nguồn", [a.SOURCE_SYSTEM, a.SOURCE_SCHEMA, a.SOURCE_OBJECT].filter(Boolean).join(".")],
       ["Tần suất cập nhật", a.UPDATE_FREQUENCY], ["Thời hạn lưu trữ", a.RETENTION],
       ["Chứng nhận", a.CERTIFIED_BY ? person("CERTIFIED_BY") + " · " + a.CERTIFIED_AT : ""],
       ["Hạn rà soát", a.REVIEW_DUE ? a.REVIEW_DUE.slice(0, 10) + (a.REVIEW_OVERDUE === "Y" ? " (quá hạn)" : "") : ""]]
        .forEach(function (p) {
          if (p[0] === "Gợi ý người phụ trách" && !p[1]) return;
          kv.appendChild(el("span", "k", p[0]));
          kv.appendChild(el("span", "v" + (p[1] ? "" : " dg-gov-muted"), p[1] || "chưa có"));
        });
      box.appendChild(kv);
      box.appendChild(el("div", "dg-gov-sec", "Chỉ số kỹ thuật (tự động)"));
      var tk = el("div", "dg-gov-kv");
      var cols = Number(a.COLS_TOTAL) || 0;
      [["Cột có mô tả", cols ? a.COLS_DESCRIBED + "/" + cols + " (" + Math.round(100 * a.COLS_DESCRIBED / cols) + "%)" : "chưa có từ điển cột"],
       ["Cột gắn thuật ngữ", cols ? a.COLS_WITH_TERM + "/" + cols : "-"], ["Quy tắc chất lượng", String(a.DQ_RULES || 0)],
       ["Tỷ lệ hợp lệ gần nhất", a.DQ_VALID_PCT !== null && a.DQ_VALID_PCT !== "" ? a.DQ_VALID_PCT + "% · " + a.DQ_LAST_CHECK : "-"],
       ["Liên kết dòng dữ liệu", String(a.LINEAGE_LINKS || 0)]]
        .forEach(function (p) { tk.appendChild(el("span", "k", p[0])); tk.appendChild(el("span", "v", p[1])); });
      box.appendChild(tk);
      if (a.openRequests && a.openRequests.length) {
        box.appendChild(el("div", "dg-gov-sec", "Đề xuất đang chờ duyệt"));
        a.openRequests.forEach(function (r) {
          var it = el("div", "dg-gov-item");
          it.tabIndex = 0;
          it.appendChild(el("div", "dg-gov-item-t", "#" + r.id + " · " + r.requester + " · " + (r.requestedAt || "").slice(0, 16)));
          if (r.reason && r.reason !== "(chưa có lý do)") it.appendChild(el("div", "dg-gov-item-r", "Lý do: " + r.reason));
          it.addEventListener("click", function () { state.detailId = r.id; render(); });
          box.appendChild(it);
        });
      }
      var acts = el("div", "dg-gov-actions");
      var editBtn = btn("dg-gov-btn pri", a.needsApproval ? "Đề xuất cập nhật" : "Cập nhật hồ sơ", function () { state.assetEdit = true; render(); });
      editBtn.id = "dgAssetEdit";
      acts.appendChild(editBtn);
      box.appendChild(acts);
      if (a.needsApproval) box.appendChild(el("div", "dg-gov-muted", "Mọi thay đổi hồ sơ được gửi để " + a.checkers + " duyệt. Duyệt một hồ sơ \"Đã công bố\" là chứng nhận hồ sơ trong 12 tháng."));
    }).catch(function (e) { box.innerHTML = ""; box.appendChild(el("div", "dg-gov-err", e.message)); });
  }

  // ext (workspace page): { preset: {COL: value} to pre-fill (e.g. a suggestion), after(result), cancel() }
  function renderAssetForm(box, a, opt, ext) {
    ext = ext || {};
    box.appendChild(el("div", "dg-gov-detail-t", (a.needsApproval ? "Đề xuất cập nhật · " : "Cập nhật · ") + (a.DISPLAY_NAME || a.ASSET_FQN)));
    var form = el("div", "dg-gov-form");
    var inputs = {};
    var field = function (col, label, node, hint) {
      var wrap = el("label", "dg-gov-field");
      wrap.appendChild(el("span", "dg-gov-field-l", label));
      node.setAttribute("data-col", col);
      wrap.appendChild(node);
      if (hint) wrap.appendChild(el("span", "dg-gov-field-h", hint));
      inputs[col] = node;
      form.appendChild(wrap);
    };
    var text = function (col, multi) {
      var i = el(multi ? "textarea" : "input", "dg-gov-input");
      if (multi) i.rows = 3;
      i.value = a[col] || "";
      return i;
    };
    var select = function (col, items, emptyLabel) {
      var s = el("select", "dg-gov-input");
      var o0 = el("option", null, emptyLabel || "(chưa chọn)");
      o0.value = "";
      s.appendChild(o0);
      items.forEach(function (it) { var o = el("option", null, it[1]); o.value = it[0]; s.appendChild(o); });
      s.value = a[col] || "";
      return s;
    };
    var enumItems = function (col) { return (opt.enums[col] || []).map(function (c) { return [c, vi(col, c)]; }); };
    var users = document.getElementById("dgGovUsers");
    if (!users) {
      users = el("datalist");
      users.id = "dgGovUsers";
      (opt.users || []).forEach(function (u) { var o = el("option"); o.value = u.code; o.label = u.name ? u.name + " (" + u.role + ")" : u.role; users.appendChild(o); });
      document.body.appendChild(users);
    }
    var person = function (col) { var i = text(col); i.setAttribute("list", "dgGovUsers"); i.placeholder = "Mã tài khoản, ví dụ HUONGTT"; return i; };
    field("DISPLAY_NAME", "Tên nghiệp vụ", text("DISPLAY_NAME"));
    var desc = text("DESCRIPTION", true);
    if (!a.DESCRIPTION && a.DESCRIPTION_HINT) desc.placeholder = "Gợi ý: " + a.DESCRIPTION_HINT;
    field("DESCRIPTION", "Mô tả", desc);
    field("DOMAIN_CODE", "Miền dữ liệu", select("DOMAIN_CODE", (opt.domains || []).map(function (dm) {
      return [dm.code, new Array(Math.max(0, dm.level - 1) * 2 + 1).join(" ") + dm.code + " · " + dm.name];
    })));
    field("DATA_OWNER", "Chủ sở hữu dữ liệu", person("DATA_OWNER"), "Người chịu trách nhiệm giải trình về dữ liệu");
    field("DATA_STEWARD", "Người quản lý dữ liệu", person("DATA_STEWARD"), "Người giữ định nghĩa, chất lượng, trả lời câu hỏi");
    field("TECH_OWNER", "Phụ trách kỹ thuật", person("TECH_OWNER"), "Người phụ trách nguồn / pipeline");
    field("DATA_CATEGORY", "Phân loại (Luật Dữ liệu 60/2024)", select("DATA_CATEGORY", enumItems("DATA_CATEGORY")),
      "Cốt lõi / quan trọng theo danh mục của Thủ tướng; còn lại là Khác");
    field("PERSONAL_DATA", "Dữ liệu cá nhân (Luật 91/2025)", select("PERSONAL_DATA", enumItems("PERSONAL_DATA")),
      a.PII_SUGGESTED ? "Máy quét gợi ý: " + vi("PERSONAL_DATA", a.PII_SUGGESTED).toLowerCase() + " (" + a.PII_COLUMNS + " cột) - cần người quản lý xác nhận" : "");
    field("ACCESS_LEVEL", "Mức truy cập", select("ACCESS_LEVEL", enumItems("ACCESS_LEVEL")));
    field("CRITICALITY", "Tier (mức trọng yếu)", select("CRITICALITY", enumItems("CRITICALITY")));
    var tagsIn = text("TAGS");
    tagsIn.placeholder = "Ví dụ: KPI, Báo cáo tháng";
    field("TAGS", "Thẻ", tagsIn, "Phân tách bằng dấu phẩy, tối đa 12 thẻ");
    field("LIFECYCLE", "Trạng thái", select("LIFECYCLE", enumItems("LIFECYCLE")), "Công bố cần đủ: mô tả, chủ sở hữu, người quản lý, miền, 3 phân loại");
    field("UPDATE_FREQUENCY", "Tần suất cập nhật", text("UPDATE_FREQUENCY"));
    field("RETENTION", "Thời hạn lưu trữ", text("RETENTION"));
    box.appendChild(form);
    if (ext.preset) Object.keys(ext.preset).forEach(function (col) {
      if (inputs[col] && ext.preset[col]) { inputs[col].value = ext.preset[col]; inputs[col].classList.add("dg-gov-preset"); }
    });
    var reason = el("textarea", "dg-gov-input");
    reason.rows = 2;
    reason.id = "dgAssetReason";
    if (ext.reason) reason.value = ext.reason;
    reason.placeholder = a.needsApproval ? "Lý do / căn cứ (giúp người duyệt quyết định nhanh)" : "Ghi chú";
    box.appendChild(reason);
    var acts = el("div", "dg-gov-actions");
    var busy = false;
    var submit = btn("dg-gov-btn pri", a.needsApproval ? "Gửi đề xuất" : "Lưu", function () {
      if (busy) return;
      var fields = {};
      Object.keys(inputs).forEach(function (col) {
        var v = inputs[col].value.trim();
        if (v !== String(a[col] || "").trim()) fields[col] = v;
      });
      if (!Object.keys(fields).length) { notify("warn", "Chưa có thay đổi", "Hãy sửa ít nhất một thông tin."); return; }
      busy = true;
      submit.disabled = true;
      call("proposeAsset", { fqn: a.ASSET_FQN, fields: fields, text: reason.value.trim() }).then(function (r) {
        if (r.status === "PENDING") notify("ok", "Đã gửi duyệt", "Đề xuất #" + r.id + " cho hồ sơ " + a.ASSET_FQN + " đang chờ duyệt.", function () { openDrawer("mine", r.id); });
        else if (r.status === "APPLIED") notify("ok", "Đã lưu", r.message || "Đã cập nhật hồ sơ.");
        else notify("error", "Không lưu được", r.error || "Lỗi không rõ.");
        refreshSummary();
        if (ext.after) { ext.after(r); return; }
        state.assetEdit = false;
        refreshSummary();
        render();
      }).catch(function (e) { busy = false; submit.disabled = false; notify("error", "Không gửi được", e.message); });
    });
    submit.id = "dgAssetSubmit";
    acts.appendChild(submit);
    acts.appendChild(btn("dg-gov-btn", "Hủy", function () { if (ext.cancel) { ext.cancel(); return; } state.assetEdit = false; render(); }));
    box.appendChild(acts);
  }

  // ------------------------------------------------------------------ boot
  function tick() {
    if (!attach()) return;
    ensureButton();
    if (!window.dgWorkspace) ensureHome();   // the workspace replaces the home sections
    if (!document.body.classList.contains("dg-ws-on") && document.getElementById("MainTabs001")) watchTable();
  }
  setInterval(tick, 1800);
  setInterval(function () { if (!document.body.classList.contains("dg-ws-on") && (state.mode === "view" || state.mode === "draft")) patchGrid(); }, 500);
  setInterval(refreshSummary, 60000);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", tick); else tick();
  window.dgGovernance = {
    open: openDrawer, openAsset: function (fqn) { openDrawer("assets"); openAsset(fqn); }, refresh: refreshSummary, call: call,
    // workspace (dg-workspace.js) hooks
    renderRequest: function (container, id, after) { container.innerHTML = ""; renderDetail(container, id, after); },
    startDraft: function () { state.draft = true; applyGateIndicator(); },
    summary: function () { return state.summary; },
    // in-page profile form (workspace asset page): same fields, validation and approval path as the drawer
    assetForm: function (container, fqn, ext) {
      container.innerHTML = "";
      var box = el("div", "dg-gov-detail");
      box.appendChild(el("div", "dg-gov-empty", "Đang tải hồ sơ..."));
      container.appendChild(box);
      Promise.all([call("asset", { fqn: fqn }), options()]).then(function (res) {
        box.innerHTML = "";
        renderAssetForm(box, res[0], res[1], ext);
      }).catch(function (e) { box.innerHTML = ""; box.appendChild(el("div", "dg-gov-err", e.message)); });
    },
    asset: function (fqn) { return call("asset", { fqn: fqn }); },
    renderPolicy: function (container, after) { container.innerHTML = ""; renderPolicy(container, after); },
    label: function (col, code) { return vi(col, code); },
    missingLabel: function (m) { return MISSING_VI[m] || m; },
    homeData: function () { return state.home; }
  };
})();
