/* DataGov workspace v4 (2026-11-25) — administration and execution pages written outside dg-workspace.js:
 *   admin   Quản trị hệ thống: one page, a section list on the left (users, roles & permissions, organisation,
 *           approval policy & notifications, audit). Roles & permissions = role list + menu x action matrix (like the
 *           Data Platform "Vai trò & truy cập"); changed cells go out as ONE proposal on SECTB_ROLE_PRIVILEGES.
 *   vars    Tham số dùng chung (@@ variables): compact table, value right now, usage, problems; the legacy rule map is gone.
 *   studio  Biến đổi dữ liệu: the list of models (subject, status, schedule, last run); a model opens in the editor pane. */
(function () {
  "use strict";
  function reg(name, fn, opts) {
    if (window.dgWsExt) window.dgWsExt.register(name, fn, opts);
    else (window.dgWsExtQueue = window.dgWsExtQueue || []).push([name, fn, opts]);
  }
  var K;
  function el(t, c, x) { return K.el(t, c, x); }
  function nfmt(n) { return n === null || n === undefined || n === "" ? "–" : Number(n).toLocaleString("vi-VN"); }
  function when(s) { return s ? String(s).replace("T", " ").slice(0, 16) : "—"; }

  // ================================================================== Quản trị hệ thống
  var AD = { sec: "users", role: "" };
  var SECTIONS = [["users", "Người dùng", "users"], ["roles", "Vai trò & phân quyền", "shield"], ["org", "Cơ cấu tổ chức", "tree"],
    ["policy", "Chính sách duyệt & thông báo", "gear"], ["audit", "Nhật ký kiểm toán", "audit"]];
  function pageAdmin(view, kit, arg) {
    K = kit;
    if (arg && SECTIONS.some(function (s) { return s[0] === arg; })) AD.sec = arg;
    if (!K.isAdmin()) { K.pageHead(view, "Quản trị hệ thống"); K.empty(view, "Chỉ dành cho quản trị viên (ADMIN)", "Liên hệ quản trị hệ thống nếu bạn cần quyền này."); return; }
    var wrap = el("div", "x-admin");
    var side = el("nav", "x-admin-nav ws-card");
    side.appendChild(el("div", "x-admin-h", "Quản trị hệ thống"));
    var main = el("div", "x-admin-main");
    SECTIONS.forEach(function (s) {
      var b = K.btn("x-admin-i" + (AD.sec === s[0] ? " on" : ""), null, function () { AD.sec = s[0]; try { history.replaceState(null, "", "#/admin/" + s[0]); } catch (e) { } paint(); });
      b.setAttribute("data-sec", s[0]);
      b.appendChild(K.svg(K.P[s[2]] || K.P.gear, "ws-bi"));
      b.appendChild(el("span", null, s[1]));
      side.appendChild(b);
    });
    side.appendChild(el("p", "x-muted x-admin-foot", "Mọi thay đổi về người dùng, vai trò, quyền là đề xuất; một ADMIN khác duyệt rồi mới áp dụng."));
    wrap.appendChild(side);
    wrap.appendChild(main);
    view.appendChild(wrap);
    function paint() {
      side.querySelectorAll(".x-admin-i").forEach(function (b) { b.classList.toggle("on", b.getAttribute("data-sec") === AD.sec); });
      main.innerHTML = "";
      var sec = el("div", "x-admin-sec");
      main.appendChild(sec);
      ({ users: secUsers, roles: secRoles, org: secOrg, policy: secPolicy, audit: secAudit }[AD.sec] || secUsers)(sec);
    }
    paint();
  }
  function secHead(host, title, sub, right) { K.pageHead(host, title, sub, right); }
  function secUsers(host) {
    secHead(host, "Người dùng");
    var pane = el("div");
    host.appendChild(pane);
    K.usersTab(pane).then(function (people) {
      var head = host.querySelector(".ws-head");
      if (head) head.appendChild(K.ibtn("ws-btn pri", K.P.plus, "Thêm người dùng", function () { K.userForm(null, people); }));
    }).catch(function (e) { K.fail(pane, e); });
  }
  function secOrg(host) {
    secHead(host, "Cơ cấu tổ chức");
    var pane = el("div");
    host.appendChild(pane);
    K.orgTab(pane);
  }
  function secPolicy(host) {
    secHead(host, "Chính sách duyệt & thông báo");
    var card = el("section", "ws-card ws-pol");
    host.appendChild(card);
    var inner = el("div");
    card.appendChild(inner);
    var draw = function () { K.renderPolicy(inner, draw); };
    draw();
  }
  function secAudit(host) {
    var v = el("div", "x-embed-page");
    host.appendChild(v);
    K.pageAudit(v);
    var sub = v.querySelector(".ws-sys-subnav");
    if (sub) sub.remove();
  }

  // ---------------------------------------------------------------- roles & permissions (v4.1, 2026-11-26)
  // Like the Data Platform "Vai trò & truy cập module": a role decides which menus of the new workspace a user sees,
  // which features he may use, and which parameter tables he may read or propose changes to. No add / edit / delete
  // flags any more: in the new flow every change is a proposal. Saving = proposals (DG_ROLE_ACCESS, DG_MASK_POLICY,
  // SECTB_ROLE_PRIVILEGES, SECTB_USER_DEF), approved by another ADMIN.
  var MOD_ICON = { explore: "catalog", lineage: "lineage", quality: "gauge", security: "lock", sqlws: "terminal", studio: "code", vars: "braces", monitor: "pulse" };
  var TIERS = [["VIEWER", "Chỉ xem", "Xem danh mục, lineage, kết quả chất lượng; không chạy truy vấn dữ liệu."],
    ["DA", "Phân tích", "Chạy truy vấn trong SQL Workspace, chạy thử và lưu model của mình."],
    ["DE", "Kỹ sư", "Thêm: nạp dữ liệu, chạy chuỗi phụ thuộc, lập lịch, sửa mọi model."],
    ["ADMIN", "Quản trị", "Toàn quyền, gồm Quản trị hệ thống."]];
  var RL = { role: "", tab: "access", q: "" };
  var AD_CACHE = { roles: null, role: {}, tables: {}, inflight: {} };
  var AD_TTL = 60000;
  function adClearCache() { AD_CACHE.roles = null; AD_CACHE.role = {}; AD_CACHE.tables = {}; }
  function adGet(bucket, key, url) {
    var hit = key ? AD_CACHE[bucket][key] : AD_CACHE[bucket];
    if (hit && Date.now() - hit.at < AD_TTL) return Promise.resolve(hit.data);
    var fk = bucket + "|" + (key || "");
    if (AD_CACHE.inflight[fk]) return AD_CACHE.inflight[fk];
    var p = K.api(url).then(function (d) {
      delete AD_CACHE.inflight[fk];
      var entry = { at: Date.now(), data: d };
      if (key) AD_CACHE[bucket][key] = entry;
      else AD_CACHE[bucket] = entry;
      return d;
    }, function (e) { delete AD_CACHE.inflight[fk]; throw e; });
    AD_CACHE.inflight[fk] = p;
    return p;
  }
  window.dgAdminWarm = function () {
    var kit = K || window.dgWsKit;
    if (!kit || !kit.api || !kit.isAdmin || !kit.isAdmin()) return;
    K = kit;
    adGet("roles", "", "/dg/access/roles").catch(function () {});
  };
  function secRoles(host) {
    secHead(host, "Vai trò & phân quyền");
    var body = el("div", "x-roles");
    host.appendChild(body);
    var left = el("div", "x-roles-l");
    var right = el("div", "x-roles-r");
    body.appendChild(left);
    body.appendChild(right);
    if (!AD_CACHE.roles || Date.now() - AD_CACHE.roles.at >= AD_TTL) K.skel(left, 6, "row");
    adGet("roles", "", "/dg/access/roles").then(function (d) {
      left.innerHTML = "";
      var top = el("div", "x-roles-top");
      var q = el("input", "ws-input"); q.type = "search"; q.placeholder = "Lọc vai trò…"; q.value = RL.q;
      top.appendChild(q);
      if (d.can_edit) top.appendChild(K.ibtn("ws-btn pri sm", K.P.plus, "Tạo", function () { roleForm(d.items, function () { adClearCache(); host.innerHTML = ""; secRoles(host); }); }, "Tạo vai trò mới"));
      left.appendChild(top);
      var list = el("div", "x-role-list");
      left.appendChild(list);
      var draw = function () {
        list.innerHTML = "";
        var f = K.fold(q.value.trim());
        d.items.filter(function (r) { return !f || K.fold(r.role_code + " " + (r.role_desc || "")).indexOf(f) >= 0; }).forEach(function (r) {
          var b = K.btn("x-role-i" + (RL.role === r.role_code ? " on" : ""), null, function () { RL.role = r.role_code; draw(); roleDetail(right, r.role_code, d.items, function () { adClearCache(); host.innerHTML = ""; secRoles(host); }); });
          b.setAttribute("data-role", r.role_code);
          var t = el("div", "x-role-t");
          t.appendChild(el("span", "n", r.role_code));
          t.appendChild(el("span", "x-tag " + ({ ADMIN: "warn", DE: "dom", DA: "info" }[r.tier] || ""), r.tier_vi));
          b.appendChild(t);
          if (r.role_desc) b.appendChild(el("div", "x-role-d", r.role_desc));
          b.appendChild(el("div", "x-role-m", nfmt(r.users) + " người dùng · " + r.modules + "/" + r.modules_total + " menu" + (r.steward ? " · steward" : "")));
          list.appendChild(b);
        });
      };
      q.addEventListener("input", K.debounce(function () { RL.q = q.value; draw(); }, 120));
      if (!RL.role && d.items.length) RL.role = (d.items.filter(function (r) { return r.tier !== "ADMIN" && r.users; })[0] || d.items[0]).role_code;
      draw();
      roleDetail(right, RL.role, d.items, function () { adClearCache(); host.innerHTML = ""; secRoles(host); });
    }).catch(function (e) { K.fail(left, e); });
  }
  function roleDetail(host, rc, roles, reload) {
    var hit = AD_CACHE.role[rc];
    if (!hit || Date.now() - hit.at >= AD_TTL) { host.innerHTML = ""; K.skel(host, 8, "row"); }
    adGet("role", rc, "/dg/access/role?role=" + encodeURIComponent(rc)).then(function (d) {
      host.innerHTML = "";
      var card = el("section", "x-role-card");
      host.appendChild(card);
      var head = el("div", "x-role-head");
      var hl = el("div");
      hl.appendChild(el("h3", null, d.role.role_code));
      hl.appendChild(el("p", "x-muted", (d.role.role_desc || "Chưa có mô tả") + " · " + nfmt(d.users.length) + " người dùng"
        + (d.pending ? " · " + d.pending + " đề xuất liên quan đang chờ duyệt" : "")));
      head.appendChild(hl);
      if (d.can_edit && !d.locked) head.appendChild(K.btn("ws-btn sm", "Sao chép quyền từ vai trò khác…", function () { copyFrom(); }));
      card.appendChild(head);
      var tabsHost = el("div");
      card.appendChild(tabsHost);
      var pane = el("div", "x-role-pane");
      card.appendChild(pane);
      var foot = el("div", "x-role-foot hidden");
      card.appendChild(foot);
      // draft of the access tab: module code -> bool, tier, steward, bypass
      var dr = { mods: {}, tier: null, steward: null, bypass: null };
      var eff = d.effective;
      var cur = function () {
        var m = {};
        d.modules.forEach(function (x) { m[x.code] = dr.mods[x.code] !== undefined ? dr.mods[x.code] : x.enabled; });
        var bypassNow = d.bypass.length > 0 && d.bypass.every(function (b) { return b.on; });
        return { mods: m, tier: dr.tier || eff.tier, steward: dr.steward !== null ? dr.steward : eff.steward, bypass: dr.bypass !== null ? dr.bypass : bypassNow, bypassNow: bypassNow };
      };
      var changes = function () {
        var c = cur(), n = 0;
        d.modules.forEach(function (x) { if (c.mods[x.code] !== x.enabled) n++; });
        if (c.tier !== eff.tier) n++;
        if (c.steward !== eff.steward) n++;
        if (c.bypass !== c.bypassNow) n++;
        return n;
      };
      var paintFoot = function () {
        var n = RL.tab === "access" ? changes() : 0;
        foot.classList.toggle("hidden", !n);
        foot.innerHTML = "";
        if (!n) return;
        foot.appendChild(el("b", null, n + " thay đổi chưa gửi"));
        var a = el("div", "x-acts");
        a.appendChild(K.btn("ws-btn", "Hoàn tác", function () { dr = { mods: {}, tier: null, steward: null, bypass: null }; paint(); }));
        var s = K.ibtn("ws-btn pri", K.P.send, "Gửi đề xuất", function () { submitAccess(); });
        s.id = "dgWsGrant";
        a.appendChild(s);
        foot.appendChild(a);
      };
      K.segTabs(tabsHost, [["access", "Menu & tính năng"], ["users", "Người dùng", d.users.length], ["data", "Bảng tham số được dùng"]], RL.tab, function (t) { RL.tab = t; paint(); });
      function paint() {
        pane.innerHTML = "";
        if (RL.tab === "users") paneUsers();
        else if (RL.tab === "data") paneData();
        else paneAccess();
        paintFoot();
      }
      function sw(on, disabled, onChange, title) {
        var l = el("label", "x-switch" + (disabled ? " dis" : ""));
        if (title) l.title = title;
        var i = el("input"); i.type = "checkbox"; i.checked = !!on; i.disabled = !!disabled;
        i.onchange = function () { onChange(i.checked); };
        l.appendChild(i);
        l.appendChild(el("span", "x-switch-t"));
        return l;
      }
      function paneAccess() {
        var c = cur();
        var editable = d.can_edit && !d.locked;
        if (d.locked) pane.appendChild(el("p", "x-note", "Vai trò mức Quản trị luôn thấy mọi menu và dùng mọi tính năng; không chỉnh ở đây để tránh tự khóa quản trị."));
        var groups = {};
        d.modules.forEach(function (m) { (groups[m.group] = groups[m.group] || []).push(m); });
        var mc = el("div", "x-mods");
        mc.appendChild(el("div", "x-sec-h", "Menu được thấy"));
        var always = el("div", "x-mod fixed");
        always.appendChild(K.svg(K.P.home, "x-mod-ic"));
        var at = el("div", "x-mod-t"); at.appendChild(el("b", null, "Trang chủ, Phê duyệt")); at.appendChild(el("span", null, "Luôn có với mọi vai trò"));
        always.appendChild(at);
        always.appendChild(sw(true, true, function () { }));
        mc.appendChild(always);
        Object.keys(groups).forEach(function (g) {
          mc.appendChild(el("div", "x-mod-g", g));
          groups[g].forEach(function (m) {
            var r = el("div", "x-mod" + (c.mods[m.code] ? " on" : ""));
            r.appendChild(K.svg(K.P[MOD_ICON[m.code]] || K.P.grid, "x-mod-ic"));
            var t = el("div", "x-mod-t");
            t.appendChild(el("b", null, m.label));
            t.appendChild(el("span", null, m.desc + (m.explicit ? "" : " · mặc định theo mức")));
            r.appendChild(t);
            r.appendChild(sw(c.mods[m.code], !editable, function (v) { dr.mods[m.code] = v; paint(); }));
            mc.appendChild(r);
          });
        });
        var adm = el("div", "x-mod fixed");
        adm.appendChild(K.svg(K.P.gear, "x-mod-ic"));
        var adt = el("div", "x-mod-t"); adt.appendChild(el("b", null, "Quản trị hệ thống")); adt.appendChild(el("span", null, "Chỉ vai trò mức Quản trị"));
        adm.appendChild(adt);
        adm.appendChild(sw(c.tier === "ADMIN", true, function () { }));
        mc.appendChild(adm);
        var fc = el("div", "x-feats");
        fc.appendChild(el("div", "x-sec-h", "Tính năng"));
        var tierBox = el("div", "x-feat");
        var tt = el("div", "x-feat-t");
        tt.appendChild(el("b", null, "Mức dùng SQL Workspace & Biến đổi dữ liệu"));
        tt.appendChild(el("span", null, TIERS.filter(function (x) { return x[0] === c.tier; })[0][2]));
        tierBox.appendChild(tt);
        var seg = el("div", "x-tier");
        TIERS.forEach(function (x) {
          var b = K.btn("x-tier-b" + (c.tier === x[0] ? " on" : ""), x[1], function () { if (editable && x[0] !== "ADMIN") { dr.tier = x[0]; paint(); } });
          b.disabled = !editable || x[0] === "ADMIN";
          b.title = x[0] === "ADMIN" ? "Mức Quản trị gắn với vai trò ADMIN, không chọn ở đây" : x[2];
          seg.appendChild(b);
        });
        tierBox.appendChild(seg);
        fc.appendChild(tierBox);
        var feat = function (title, desc, on, dis, fn, note) {
          var r = el("div", "x-feat row");
          var t = el("div", "x-feat-t");
          t.appendChild(el("b", null, title));
          t.appendChild(el("span", null, desc));
          if (note) t.appendChild(el("span", "x-feat-note", note));
          r.appendChild(t);
          r.appendChild(sw(on, dis, fn));
          fc.appendChild(r);
        };
        feat("Quản lý dữ liệu (steward)", "Xác nhận dữ liệu cá nhân, đặt lịch kiểm tra chất lượng, đăng ký bảng mới vào danh mục.", c.steward, !editable,
          function (v) { dr.steward = v; paint(); });
        feat("Xem dữ liệu cá nhân không bị che", "SĐT, CCCD, họ tên, địa chỉ… hiện rõ trong SQL Workspace và màn chạy thử.", c.bypass, !editable,
          function (v) { dr.bypass = v; paint(); }, "Theo " + d.bypass.filter(function (b) { return b.on; }).length + "/" + d.bypass.length + " chính sách che (Bảo mật & DLCN).");
        var apr = el("div", "x-feat row");
        var at2 = el("div", "x-feat-t");
        at2.appendChild(el("b", null, "Duyệt đề xuất thay đổi"));
        at2.appendChild(el("span", null, d.approver ? "Có — vai trò nằm trong danh sách người duyệt mặc định." : "Không — chỉ đề xuất, người khác duyệt."));
        at2.appendChild(K.btn("ws-link", "Đổi ở Chính sách duyệt", function () { AD.sec = "policy"; K.go("admin", "policy"); }));
        apr.appendChild(at2);
        apr.appendChild(sw(d.approver, true, function () { }));
        fc.appendChild(apr);
        var grid = el("div", "x-access-grid");
        grid.appendChild(mc);
        grid.appendChild(fc);
        pane.appendChild(grid);
      }
      function submitAccess() {
        var c = cur(), now = new Date().toISOString().slice(0, 10);
        var ins = [], upd = [], lines = [];
        d.modules.forEach(function (m) {
          if (c.mods[m.code] === m.enabled) return;
          var v = { ENABLED: c.mods[m.code] ? "Y" : "N" };
          if (m.rid) upd.push({ rid: m.rid, values: v });
          else ins.push({ values: Object.assign({ ROLE_CODE: d.role.role_code, ITEM_TYPE: "MODULE", ITEM_CODE: m.code }, v) });
          lines.push((c.mods[m.code] ? "Thấy" : "Ẩn") + " menu " + m.label);
        });
        var feat = function (code, val, en, label) {
          var f = d.features[code];
          var v = { ENABLED: en ? "Y" : "N", VALUE_TEXT: val || "" };
          if (f.rid) upd.push({ rid: f.rid, values: v });
          else ins.push({ values: Object.assign({ ROLE_CODE: d.role.role_code, ITEM_TYPE: "FEATURE", ITEM_CODE: code }, v) });
          lines.push(label);
        };
        if (c.tier !== eff.tier) feat("TIER", c.tier, true, "Mức SQL / Biến đổi dữ liệu: " + TIERS.filter(function (x) { return x[0] === c.tier; })[0][1]);
        if (c.steward !== eff.steward) feat("STEWARD", "", c.steward, (c.steward ? "Bật" : "Tắt") + " quyền quản lý dữ liệu (steward)");
        var pol = [];
        if (c.bypass !== c.bypassNow) {
          d.bypass.forEach(function (b) {
            var rs = b.roles.split(",").map(function (x) { return x.trim().toUpperCase(); }).filter(Boolean).filter(function (x) { return x !== d.role.role_code; });
            if (c.bypass) rs.push(d.role.role_code);
            if (rs.join(",") !== b.roles.replace(/\s+/g, "").toUpperCase()) pol.push({ rid: b.rid, values: { BYPASS_ROLES: rs.join(",") } });
          });
          lines.push((c.bypass ? "Được xem" : "Không được xem") + " dữ liệu cá nhân không che");
        }
        K.modal("Gửi đề xuất cho vai trò " + d.role.role_code, function (b, close) {
          b.appendChild(el("p", null, "Một ADMIN khác duyệt thì thay đổi có hiệu lực (người dùng tải lại trang để thấy menu mới)."));
          var ul = el("ul", "x-list");
          lines.forEach(function (l) { ul.appendChild(el("li", null, l)); });
          b.appendChild(ul);
          var why = el("textarea", "ws-input"); why.placeholder = "Lý do (bắt buộc)";
          b.appendChild(why);
          var a = el("div", "ws-acts"); a.appendChild(K.btn("ws-btn", "Hủy", close));
          a.appendChild(K.ibtn("ws-btn pri", K.P.send, "Gửi", function () {
            if (why.value.trim().length < 5) { K.toast("warn", "Nhập lý do", "Người duyệt cần biết vì sao đổi quyền."); return; }
            var jobs = [];
            if (ins.length || upd.length) jobs.push(["DG_ROLE_ACCESS", { inserts: ins.length ? ins : undefined, updates: upd.length ? upd : undefined }, "Quyền vai trò " + d.role.role_code]);
            if (pol.length) jobs.push(["DG_MASK_POLICY", { updates: pol }, "Xem DLCN không che: " + d.role.role_code]);
            jobs.reduce(function (p, j) { return p.then(function () { var args = { text: why.value.trim() }; Object.keys(j[1]).forEach(function (k) { if (j[1][k]) args[k] = j[1][k]; }); return K.propose(j[0], args, j[2]); }); }, Promise.resolve())
              .then(function () { close(); dr = { mods: {}, tier: null, steward: null, bypass: null }; roleDetail(host, rc, roles, reload); });
          }));
          b.appendChild(a);
        });
      }
      function paneUsers() {
        var bar = el("div", "x-row-between");
        bar.appendChild(el("p", "x-muted", "Mỗi người dùng có đúng một vai trò. Thêm người vào vai trò này = chuyển họ từ vai trò hiện tại sang (đề xuất chờ duyệt)."));
        if (d.can_edit) bar.appendChild(K.ibtn("ws-btn pri sm", K.P.plus, "Thêm người dùng vào vai trò", function () { addUser(); }));
        pane.appendChild(bar);
        if (!d.users.length) { K.empty(pane, "Chưa có người dùng nào", "Bấm \"Thêm người dùng vào vai trò\"."); return; }
        pane.appendChild(K.tableOf(["Tài khoản", "Họ tên", "E-mail", "Đơn vị / tỉnh", "Trạng thái", ""], d.users.map(function (u) {
          var mv = d.can_edit ? K.btn("ws-link", "Chuyển vai trò…", function () { moveUser(u); }) : "";
          return [{ mono: u.user_code }, u.user_desc || "", u.user_email || "", u.province_code || "", String(u.user_status) === "0" ? K.chip("Đã khóa", "mute") : K.chip("Hoạt động", "ok"), mv];
        })));
      }
      function propUser(rid, code, to, done) {
        K.modal("Đổi vai trò " + code + " → " + to, function (b, close) {
          var why = el("textarea", "ws-input"); why.placeholder = "Lý do (bắt buộc)";
          b.appendChild(why);
          var a = el("div", "ws-acts"); a.appendChild(K.btn("ws-btn", "Hủy", close));
          a.appendChild(K.ibtn("ws-btn pri", K.P.send, "Gửi đề xuất", function () {
            if (why.value.trim().length < 5) { K.toast("warn", "Nhập lý do", ""); return; }
            K.propose("SECTB_USER_DEF", { updates: [{ rid: rid, values: { ROLE_CODE: to } }], text: why.value.trim() }, "Đổi vai trò " + code + " → " + to).then(function () { close(); if (done) done(); });
          }));
          b.appendChild(a);
        });
      }
      function addUser() {
        K.api("/dg/access/all-users").then(function (all) {
          K.modal("Thêm người dùng vào vai trò " + d.role.role_code, function (b, close) {
            var opts = all.items.filter(function (u) { return u.role_code !== d.role.role_code; }).map(function (u) { return [u.user_code, u.user_code + (u.user_desc ? " · " + u.user_desc : ""), "đang là " + (u.role_code || "—")]; });
            var c = K.combo(opts, { placeholder: "Gõ tài khoản hoặc tên…", cls: "ws-input" });
            b.appendChild(c);
            var a = el("div", "ws-acts"); a.appendChild(K.btn("ws-btn", "Hủy", close));
            a.appendChild(K.btn("ws-btn pri", "Tiếp tục", function () {
              var u = all.items.filter(function (x) { return x.user_code === c.value; })[0];
              if (!u) { K.toast("warn", "Chọn người dùng", ""); return; }
              close();
              propUser(u.rid, u.user_code, d.role.role_code);
            }));
            b.appendChild(a);
          });
        }).catch(function (e) { K.toast("error", "Không tải được người dùng", e.message); });
      }
      function moveUser(u) {
        K.modal("Chuyển " + u.user_code + " sang vai trò khác", function (b, close) {
          var s = K.selectOf(roles.filter(function (r) { return r.role_code !== d.role.role_code; }).map(function (r) { return [r.role_code, r.role_code + " · " + r.tier_vi]; }), "");
          b.appendChild(s);
          var a = el("div", "ws-acts"); a.appendChild(K.btn("ws-btn", "Hủy", close));
          a.appendChild(K.btn("ws-btn pri", "Tiếp tục", function () { close(); propUser(u.rid, u.user_code, s.value); }));
          b.appendChild(a);
        });
      }
      function paneData() {
        pane.appendChild(el("p", "x-muted", "Bảng tham số là các bảng cấu hình sửa qua phê duyệt. \"Xem\": thấy và tải dữ liệu; \"Đề xuất sửa\": gửi đề xuất thêm / sửa / xóa / nhập Excel (người khác duyệt)."));
        var host2 = el("div");
        pane.appendChild(host2);
        var thit = AD_CACHE.tables[d.role.role_code];
        if (!thit || Date.now() - thit.at >= AD_TTL) K.skel(host2, 6, "row");
        adGet("tables", d.role.role_code, "/dg/access/tables?role=" + encodeURIComponent(d.role.role_code)).then(function (t) {
          host2.innerHTML = "";
          var draft = {};
          var tools = el("div", "x-filters");
          var q = el("input", "ws-input"); q.placeholder = "Tìm bảng…";
          var only = el("label", "x-check"); var oc = el("input"); oc.type = "checkbox"; only.appendChild(oc); only.appendChild(el("span", null, "Chỉ bảng đã cấp"));
          tools.appendChild(q); tools.appendChild(only);
          host2.appendChild(tools);
          var list = el("div", "x-tbl-acc");
          host2.appendChild(list);
          var ft = el("div", "x-role-foot hidden");
          host2.appendChild(ft);
          var lvl = function (m) { return draft[m.menu_code] || m.level; };
          var paintT = function () {
            list.innerHTML = "";
            var f = K.fold(q.value.trim()), grp = null;
            t.items.forEach(function (m) {
              if (f && K.fold((m.menu_desc_vn || "") + " " + (m.menu_table_name || "") + " " + m.menu_code).indexOf(f) < 0) return;
              if (oc.checked && lvl(m) === "none") return;
              if (m.parent_name !== grp) { grp = m.parent_name; list.appendChild(el("div", "x-mod-g", grp || "Khác")); }
              var r = el("div", "x-tbl-r" + (draft[m.menu_code] ? " chg" : ""));
              var tx = el("div", "x-mod-t");
              tx.appendChild(el("b", null, m.menu_desc_vn || m.menu_code));
              tx.appendChild(el("span", "mono", m.menu_table_name || ""));
              r.appendChild(tx);
              var seg = el("div", "x-tier sm");
              [["none", "Không"], ["view", "Xem"], ["propose", "Đề xuất sửa"]].forEach(function (x) {
                var b = K.btn("x-tier-b" + (lvl(m) === x[0] ? " on" : ""), x[1], function () { if (!t.can_edit) return; if (x[0] === m.level) delete draft[m.menu_code]; else draft[m.menu_code] = x[0]; paintT(); });
                b.disabled = !t.can_edit;
                seg.appendChild(b);
              });
              r.appendChild(seg);
              list.appendChild(r);
            });
            var n = Object.keys(draft).length;
            ft.classList.toggle("hidden", !n);
            ft.innerHTML = "";
            if (n) {
              ft.appendChild(el("b", null, n + " bảng có thay đổi"));
              var a = el("div", "x-acts");
              a.appendChild(K.btn("ws-btn", "Hoàn tác", function () { draft = {}; paintT(); }));
              a.appendChild(K.ibtn("ws-btn pri", K.P.send, "Gửi đề xuất", function () { sendData(); }));
              ft.appendChild(a);
            }
          };
          var sendData = function () {
            var ins = [], upd = [], parentsNeeded = {};
            Object.keys(draft).forEach(function (code) {
              var m = t.items.filter(function (x) { return x.menu_code === code; })[0];
              var L = draft[code], a = L === "none" ? "0" : "1", w = L === "propose" ? "1" : "0";
              var v = { FLAG_ALLOW: a, FLAG_SEARCH: a, FLAG_FILTER: a, FLAG_DOWNLOAD: a, FLAG_ADD: w, FLAG_UPDATE: w, FLAG_DELETE: w, FLAG_UPLOAD: w, FLAG_COPY: w };
              if (m.rid) upd.push({ rid: m.rid, values: v });
              else ins.push({ values: Object.assign({ ROLE_CODE: d.role.role_code, FUNCTION_TYPE: "MENU", FUNCTION_CODE: code, EFF_DT_FR: "1990-01-01", EFF_DT_TO: "2099-12-31" }, v) });
              if (a === "1" && m.parent_id) parentsNeeded[m.parent_id] = 1;
            });
            K.modal("Gửi đề xuất quyền bảng tham số", function (b, close) {
              b.appendChild(el("p", null, Object.keys(draft).length + " bảng sẽ đổi quyền cho vai trò " + d.role.role_code + "."));
              var why = el("textarea", "ws-input"); why.placeholder = "Lý do (bắt buộc)";
              b.appendChild(why);
              var a2 = el("div", "ws-acts"); a2.appendChild(K.btn("ws-btn", "Hủy", close));
              a2.appendChild(K.ibtn("ws-btn pri", K.P.send, "Gửi", function () {
                if (why.value.trim().length < 5) { K.toast("warn", "Nhập lý do", ""); return; }
                var args = { text: why.value.trim() };
                if (ins.length) args.inserts = ins;
                if (upd.length) args.updates = upd;
                K.propose("SECTB_ROLE_PRIVILEGES", args, "Quyền bảng tham số " + d.role.role_code).then(function () { close(); paneDataReload(); });
              }));
              b.appendChild(a2);
            });
          };
          var paneDataReload = function () { pane.innerHTML = ""; paneData(); };
          q.addEventListener("input", K.debounce(paintT, 150));
          oc.onchange = paintT;
          paintT();
        }).catch(function (e) { K.fail(host2, e); });
      }
      function copyFrom() {
        K.modal("Sao chép menu & tính năng sang " + d.role.role_code, function (b, close) {
          b.appendChild(el("p", null, "Lấy menu, mức SQL và quyền steward của một vai trò khác làm bản nháp. Bạn xem lại rồi gửi đề xuất."));
          var s = K.selectOf(roles.filter(function (r) { return r.role_code !== d.role.role_code; }).map(function (r) { return [r.role_code, r.role_code + " · " + r.tier_vi]; }), "");
          b.appendChild(s);
          var a = el("div", "ws-acts"); a.appendChild(K.btn("ws-btn", "Hủy", close));
          a.appendChild(K.btn("ws-btn pri", "Áp vào bản nháp", function () {
            K.api("/dg/access/role?role=" + encodeURIComponent(s.value)).then(function (src) {
              src.modules.forEach(function (m) { dr.mods[m.code] = m.enabled; });
              if (src.effective.tier !== "ADMIN") dr.tier = src.effective.tier;
              dr.steward = src.effective.steward;
              close();
              RL.tab = "access";
              paint();
              K.toast("ok", "Đã áp vào bản nháp", "Xem lại rồi bấm Gửi đề xuất.");
            }).catch(function (e) { K.toast("error", "Không tải được", e.message); });
          }));
          b.appendChild(a);
        });
      }
      paint();
    }).catch(function (e) { K.fail(host, e); });
  }
  function roleForm(roles, after) {
    K.modal("Tạo vai trò mới", function (b, close) {
      var form = el("div", "ws-form");
      var code = el("input", "ws-input"); code.placeholder = "VD: VNPT_DA_TINH";
      var desc = el("input", "ws-input"); desc.placeholder = "Mô tả ngắn: ai dùng, để làm gì";
      K.fieldOf(form, "Mã vai trò", code, "Chữ IN HOA, số, gạch dưới");
      K.fieldOf(form, "Mô tả", desc);
      b.appendChild(form);
      b.appendChild(el("p", "x-muted", "Sau khi được duyệt, mở vai trò để chọn menu, tính năng (hoặc sao chép từ vai trò khác) và thêm người dùng."));
      var a = el("div", "ws-acts"); a.appendChild(K.btn("ws-btn", "Hủy", close));
      a.appendChild(K.ibtn("ws-btn pri", K.P.send, "Gửi đề xuất", function () {
        var c = code.value.trim().toUpperCase();
        if (!/^[A-Z][A-Z0-9_]{2,59}$/.test(c)) { K.toast("warn", "Mã chưa hợp lệ", "3–60 ký tự IN HOA, số, gạch dưới, bắt đầu bằng chữ."); return; }
        if (roles.some(function (r) { return r.role_code === c; })) { K.toast("warn", "Đã có vai trò này", c); return; }
        K.propose("SECTB_ROLE_DEF", { inserts: [{ values: { ROLE_CODE: c, ROLE_DESC: desc.value.trim(), ROLE_TYPE: "1", ROLE_STATUS: "1" } }], text: "Tạo vai trò " + c }, "Vai trò " + c)
          .then(function (r) { if (r && r.status !== "ERROR") { close(); after(); } });
      }));
      b.appendChild(a);
    });
  }

  reg("admin", pageAdmin);
  reg("people", function (view, kit) { AD.sec = "users"; pageAdmin(view, kit); }, { nav: "admin" });
  reg("audit", function (view, kit) { AD.sec = "audit"; pageAdmin(view, kit); }, { nav: "admin" });

  // ================================================================== Tham số dùng chung (@@)
  var PV = { q: "", f: "", page: 1, size: 25 };
  var PV_CACHE = { eval: null, inflight: null };
  var PV_TTL = 60000;
  function pvEvalCached() {
    if (PV_CACHE.eval && Date.now() - PV_CACHE.eval.at < PV_TTL) return Promise.resolve(PV_CACHE.eval.data);
    if (PV_CACHE.inflight) return PV_CACHE.inflight;
    var p = K.api("/dg/params/eval").then(function (d) {
      PV_CACHE.inflight = null;
      PV_CACHE.eval = { at: Date.now(), data: d };
      return d;
    }, function (e) { PV_CACHE.inflight = null; throw e; });
    PV_CACHE.inflight = p;
    return p;
  }
  window.dgVarsWarm = function () {
    var kit = K || window.dgWsKit;
    if (!kit || !kit.api) return;
    K = kit;
    pvEvalCached().catch(function () {});
  };
  function kindOf(v, ev) {
    var k = (ev && ev.kind) || "";
    if (/LITERAL/.test(k)) return ["Giá trị cố định", "mute"];
    if (/EXPR|ORACLE/.test(k)) return ["Tự tính (công thức)", "info"];
    return v.starrocks ? ["Giá trị cố định", "mute"] : ["Chưa đồng bộ kho", "warn"];
  }
  function pageVars(view, kit) {
    K = kit;
    var data = null, ev = {};
    var nm = function (v) { return String(v.code || "").replace(/^@@|@@$/g, "").toUpperCase(); };
    var acts = el("div", "x-acts");
    acts.appendChild(K.exportBtn("Xuất danh sách", function () {
      if (!data) return null;
      return {
        filename: "tham-so-dung-chung", sheetName: "ThamSo",
        columns: ["Tham số", "Ý nghĩa", "Giá trị hiện tại", "Giá trị trên kho", "Giá trị Oracle", "Số câu SQL dùng", "Ghi chú lỗi"],
        rows: data.variables.map(function (v) { var e = ev[nm(v)] || {}; return ["@@" + nm(v) + "@@", v.desc || "", e.now === undefined || e.now === null ? "" : e.now, v.starrocks || "", v.oracle || "", v.used || 0, e.problem || ""]; })
      };
    }));
    var addV = K.ibtn("ws-btn pri", K.P.plus, "Thêm tham số", function () { K.varForm(null); });
    addV.id = "dgWsVarAdd";
    acts.appendChild(addV);
    K.pageHead(view, "Tham số dùng chung", null, acts);
    var tools = el("div", "x-filters ws-card");
    var q = el("input", "ws-input"); q.type = "search"; q.placeholder = "Lọc theo tên, giá trị, mô tả…"; q.value = PV.q;
    var f = K.selectOf([["", "Tất cả"], ["used", "Đang được dùng"], ["unused", "Chưa câu SQL nào dùng"], ["issue", "Cần xử lý (lỗi / thiếu giá trị trên kho)"]], PV.f);
    tools.appendChild(q);
    tools.appendChild(f);
    var stat = el("span", "x-muted");
    tools.appendChild(stat);
    view.appendChild(tools);
    var host = el("div", "ws-card x-vars");
    view.appendChild(host);
    if (!PV_CACHE.eval || Date.now() - PV_CACHE.eval.at >= PV_TTL) K.skel(host, 8, "row");
    Promise.all([K.call("variables"), pvEvalCached().catch(function () { return { items: {} }; })]).then(function (r) {
      data = r[0];
      ev = r[1].items || {};
      draw();
    }).catch(function (e) { K.fail(host, e); });
    var issue = function (v) { var e = ev[nm(v)]; return !v.starrocks || (e && e.problem); };
    function draw() {
      host.innerHTML = "";
      var ff = K.fold(q.value.trim());
      var rows = data.variables.filter(function (v) {
        if (ff && K.fold(v.code + " " + (v.desc || "") + " " + (v.starrocks || "") + " " + (v.oracle || "")).indexOf(ff) < 0) return false;
        if (f.value === "used") return v.used > 0;
        if (f.value === "unused") return !v.used;
        if (f.value === "issue") return issue(v);
        return true;
      }).sort(function (a, b) { return b.used - a.used || a.code.localeCompare(b.code); });
      stat.textContent = nfmt(rows.length) + " / " + nfmt(data.variables.length) + " tham số · " + nfmt(data.templates) + " câu SQL đang dùng tham số";
      var pages = Math.max(1, Math.ceil(rows.length / PV.size));
      if (PV.page > pages) PV.page = pages;
      var stIdx = (PV.page - 1) * PV.size;
      var tb = el("table", "ws-t x-vt");
      var hr = el("tr");
      ["Tham số", "Ý nghĩa", "Giá trị hiện tại", "Cách tính", "Dùng ở", ""].forEach(function (h) { hr.appendChild(el("th", null, h)); });
      tb.appendChild(hr);
      rows.slice(stIdx, stIdx + PV.size).forEach(function (v) {
        var e = ev[nm(v)] || {};
        var tok = "@@" + nm(v) + "@@";
        var tr = el("tr", issue(v) ? "warn" : "");
        var c1 = el("td");
        c1.appendChild(K.btn("ws-tech", tok, function () { K.copy(tok, "Đã chép " + tok); }, "Bấm để chép"));
        tr.appendChild(c1);
        tr.appendChild(el("td", "x-desc", v.desc || "—"));
        var c3 = el("td");
        if (e.now !== undefined && e.now !== null) c3.appendChild(el("b", "mono", String(e.now)));
        else if (v.starrocks) c3.appendChild(el("span", "mono", v.starrocks));
        else c3.appendChild(K.chip("Chưa có trên kho", "warn"));
        if (e.problem) { var pr = el("div", "x-err sm", e.problem); c3.appendChild(pr); }
        tr.appendChild(c3);
        var k = kindOf(v, e);
        var c4 = el("td");
        c4.appendChild(K.chip(k[0], k[1]));
        if (e.expr && /EXPR|ORACLE/.test(e.kind || "")) { var ex = el("div", "mono sm x-muted", String(e.expr).slice(0, 120)); ex.title = String(e.expr); c4.appendChild(ex); }
        tr.appendChild(c4);
        tr.appendChild(el("td", "c", v.used ? nfmt(v.used) + " câu SQL" : "—"));
        var c6 = el("td");
        c6.appendChild(K.btn("ws-btn sm", "Sửa", function () { K.varForm(v); }));
        tr.appendChild(c6);
        tb.appendChild(tr);
      });
      var wrap = el("div", "ws-t-wrap");
      wrap.appendChild(tb);
      host.appendChild(wrap);
      if (K.pager) K.pager(host, { total: rows.length, page: PV.page, size: PV.size, sizes: [25, 50, 100], label: "tham số", onChange: function (p, sz) { PV.page = p; PV.size = sz; draw(); } });
      var note = el("p", "x-muted x-pad");
      note.textContent = "Giá trị hiện tại được tính tại thời điểm mở trang. Các biến đánh dấu \"Chưa đồng bộ kho\" cần bấm Sửa để bổ sung công thức/giá trị cho kho phân tích.";
      host.appendChild(note);
    }
    q.addEventListener("input", K.debounce(function () { PV.q = q.value; PV.page = 1; if (data) draw(); }, 150));
    f.onchange = function () { PV.f = f.value; PV.page = 1; if (data) draw(); };
  }
  reg("vars", pageVars);

  // ================================================================== Biến đổi dữ liệu: unified v5 model list (DM_ / RPT_ only)
  var TM = { q: "", group: "", target: "", subject: "", status: "", mine: false, page: 1, size: 25 };
  var TM_CACHE = { models: null, inflight: null };
  var TM_TTL = 60000;
  function tmModelsCached() {
    if (TM_CACHE.models && Date.now() - TM_CACHE.models.at < TM_TTL) return Promise.resolve(TM_CACHE.models.data);
    if (TM_CACHE.inflight) return TM_CACHE.inflight;
    var p = K.api("/dg/transform/models").then(function (d) {
      TM_CACHE.inflight = null;
      if (d && Array.isArray(d.items)) {
        d.items.forEach(function (m) {
          m._f = K.fold(m.view_code + " " + (m.legacy_view_code || "") + " " + (m.publish_target || "") + " " + (m.view_name_vi || "") + " " + (m.description || "") + " " + (m.created_user || ""));
        });
      }
      TM_CACHE.models = { at: Date.now(), data: d };
      return d;
    }, function (e) { TM_CACHE.inflight = null; throw e; });
    TM_CACHE.inflight = p;
    return p;
  }
  window.dgTmWarm = function () {
    var kit = K || window.dgWsKit;
    if (!kit || !kit.api) return;
    K = kit;
    tmModelsCached().catch(function () {});
  };
  var GRP_META = {
    DD: ["Di động (DD)", "info"],
    BR_T1: ["Băng rộng T-1", "dom"],
    BR: ["Băng rộng (BR)", "ok"],
    CUSTOM: ["Tự tạo", "mute"],
  };
  function pageStudioList(view, kit) {
    K = kit;
    var acts = el("div", "x-acts");
    acts.appendChild(K.ibtn("ws-btn", K.P.pulse, "Giám sát & luồng hằng ngày", function () { K.go("monitor"); }));
    acts.appendChild(K.ibtn("ws-btn pri", K.P.plus, "Model mới", function () { K.go("studio", { view: "__new__" }); }));
    K.pageHead(view, "Biến đổi dữ liệu", null, acts);
    var last = K.state.studioView;
    if (last && last !== "__new__" && last !== "__seed__") {
      var cont = el("div", "x-continue ws-card");
      cont.appendChild(el("span", null, "Đang mở dở: "));
      cont.appendChild(el("b", "mono", last));
      cont.appendChild(K.btn("ws-btn sm pri", "Tiếp tục soạn", function () { K.go("studio", { view: last }); }));
      view.appendChild(cont);
    }
    var pane = el("div");
    view.appendChild(pane);
    if (!TM_CACHE.models || Date.now() - TM_CACHE.models.at >= TM_TTL) K.skel(pane, 8, "row");
    tmModelsCached().then(function (d) {
      pane.innerHTML = "";
      modelList(pane, d);
    }).catch(function (e) { K.fail(pane, e); });
  }
  function modelList(pane, d) {
    var gc = d.groups_count || {};
    var barCard = el("div", "ws-card x-models-bar");
    var sumRow = el("div", "x-models-top");
    var pills = el("div", "x-acts");
    pills.style.flexWrap = "wrap";
    [
      ["", "Tất cả (" + nfmt(d.items.length) + ")"],
      ["DD", "Di động · DD (" + nfmt(gc.DD || 0) + ")"],
      ["BR_T1", "Băng rộng T-1 (" + nfmt(gc.BR_T1 || 0) + ")"],
      ["BR", "Băng rộng · BR (" + nfmt(gc.BR || 0) + ")"],
      ["CUSTOM", "Tự tạo (" + nfmt(gc.CUSTOM || 0) + ")"],
    ].forEach(function (item) {
      var b = K.btn("ws-btn sm" + (TM.group === item[0] ? " pri" : ""), item[1], function () {
        TM.group = item[0];
        TM.page = 1;
        pills.querySelectorAll("button").forEach(function (x, idx) { x.classList.toggle("pri", ["", "DD", "BR_T1", "BR", "CUSTOM"][idx] === TM.group); });
        draw();
      });
      pills.appendChild(b);
    });
    sumRow.appendChild(pills);
    sumRow.appendChild(el("span", "x-muted sm", nfmt(d.reports_count || 0) + " báo cáo cuối · " + nfmt(d.hists_count || 0) + " lưu lịch sử"));
    barCard.appendChild(sumRow);

    var f = el("div", "x-filters x-models-filters");
    var q = el("input", "ws-input"); q.type = "search"; q.placeholder = "Lọc model theo tên, mã cũ, bảng đích, người tạo…"; q.value = TM.q;
    var tgtSel = K.selectOf([
      ["", "Tất cả loại model"],
      ["RPT", "Báo cáo cuối (RPT_)"],
      ["HIST", "Lưu lịch sử (HIST)"],
      ["DM", "Trung gian (DM_)"],
      ["PV", "Chạy lặp 65 tỉnh"],
      ["INC", "Nạp bù (Incremental)"],
    ], TM.target);
    var subj = K.selectOf([["", "Tất cả chuyên đề"], ["-", "Chưa gán chuyên đề"]].concat(d.subjects.map(function (s) { return [s.code, s.name]; })), TM.subject);
    var st = K.selectOf([["", "Tất cả trạng thái"], ["verified", "Sẵn sàng chạy"], ["ok", "Chạy gần nhất thành công"], ["fail", "Chạy gần nhất lỗi"], ["sched", "Có lịch chạy riêng"]], TM.status);
    var mine = el("label", "x-check"); var mc = el("input"); mc.type = "checkbox"; mc.checked = TM.mine; mine.appendChild(mc); mine.appendChild(el("span", null, "Của tôi"));
    [q, tgtSel, subj, st, mine].forEach(function (x) { f.appendChild(x); });
    barCard.appendChild(f);
    pane.appendChild(barCard);
    var host = el("div", "ws-card x-models-card");
    pane.appendChild(host);
    function draw() {
      host.innerHTML = "";
      var ff = K.fold(q.value.trim());
      var rows = d.items.filter(function (m) {
        if (ff && (m._f || K.fold(m.view_code + " " + (m.legacy_view_code || "") + " " + (m.publish_target || "") + " " + (m.view_name_vi || "") + " " + (m.description || "") + " " + (m.created_user || ""))).indexOf(ff) < 0) return false;
        if (TM.group && String(m.pipeline_group || "CUSTOM").toUpperCase() !== TM.group) return false;
        if (tgtSel.value === "RPT" && !(m.kind === "RPT" || m.publish_target)) return false;
        if (tgtSel.value === "HIST" && !m.hist_target) return false;
        if (tgtSel.value === "DM" && m.kind !== "DM") return false;
        if (tgtSel.value === "PV" && String(m.exec_mode || "").toUpperCase() !== "PARTITION_LOOP") return false;
        if (tgtSel.value === "INC" && String(m.materialization || "").toUpperCase() !== "INCREMENTAL") return false;
        if (subj.value === "-" && m.subject_code) return false;
        if (subj.value && subj.value !== "-" && m.subject_code !== subj.value) return false;
        var s = (m.last_run_status || "").toUpperCase();
        if (st.value === "verified" && String(m.status || "").toUpperCase() !== "VERIFIED") return false;
        if (st.value === "ok" && s !== "SUCCESS") return false;
        if (st.value === "fail" && !/FAIL|ERROR/.test(s)) return false;
        if (st.value === "sched" && m.schedule_enabled !== "Y") return false;
        if (mc.checked && !m.mine) return false;
        return true;
      });
      if (!d.items.length) {
        K.empty(host, "Chưa có model nào", "Bấm \"Model mới\" để viết model đầu tiên, hoặc mở một câu từ SQL Workspace và chọn \"Chuyển thành model\".",
          K.ibtn("ws-btn pri", K.P.plus, "Model mới", function () { K.go("studio", { view: "__new__" }); }));
        return;
      }
      if (!rows.length) { K.empty(host, "Không có model khớp bộ lọc", ""); return; }
      var pages = Math.max(1, Math.ceil(rows.length / TM.size));
      if (TM.page > pages) TM.page = pages;
      var stIdx = (TM.page - 1) * TM.size;
      host.appendChild(K.tableOf(["Model", "Luồng · Tầng", "Loại & Đích", "Chuyên đề", "Trạng thái", "Phụ thuộc", ""], rows.slice(stIdx, stIdx + TM.size).map(function (m) {
        var name = el("div", "x-model-name");
        var lnk = K.btn("ws-link mono", m.view_code, function () { K.go("studio", { view: m.view_code }); });
        lnk.title = m.view_code;
        name.appendChild(lnk);
        if (m.legacy_view_code && m.legacy_view_code !== m.view_code) {
          var sub1 = el("div", "x-muted sm mono", "← " + m.legacy_view_code);
          sub1.title = m.legacy_view_code;
          name.appendChild(sub1);
        } else if (m.view_name_vi || m.description) {
          var sub2 = el("div", "x-muted sm", m.view_name_vi || m.description);
          sub2.title = m.view_name_vi || m.description;
          name.appendChild(sub2);
        }
        var pg = String(m.pipeline_group || "CUSTOM").toUpperCase();
        var gm = GRP_META[pg] || [pg, "mute"];
        var lane = el("div");
        lane.appendChild(K.chip(gm[0], gm[1]));
        lane.appendChild(el("div", "x-muted sm", "Tầng " + (m.run_level || 1) + (m.schedule_enabled === "Y" ? " · " + cronText(m.cron_expr) : "")));

        var kindBox = el("div");
        kindBox.style.display = "flex";
        kindBox.style.flexWrap = "wrap";
        kindBox.style.gap = "4px";
        kindBox.appendChild(K.chip(m.kind === "RPT" ? "Báo cáo cuối" : "Xử lý", m.kind === "RPT" ? "warn" : "info"));
        if (m.publish_target) kindBox.appendChild(K.chip("→ " + m.publish_target, "ok"));
        if (m.hist_target) kindBox.appendChild(K.chip("HIST: " + m.hist_target, "dom"));
        if (String(m.exec_mode || "").toUpperCase() === "PARTITION_LOOP") kindBox.appendChild(K.chip("65 tỉnh", "mute"));
        if (String(m.materialization || "").toUpperCase() === "INCREMENTAL") kindBox.appendChild(K.chip("Nạp bù", "mute"));

        var sj = el("div");
        var sel = K.selectOf([["", "—"]].concat(d.subjects.map(function (s) { return [s.code, s.name]; })), m.subject_code || "", "ws-select sm");
        sel.disabled = !(m.mine || d.can_write);
        sel.onchange = function () {
          K.api("/dg/transform/subject", { body: { view_code: m.view_code, subject_code: sel.value } }).then(function () { m.subject_code = sel.value; K.toast("ok", "Đã gán chuyên đề", ""); })
            .catch(function (e) { sel.value = m.subject_code || ""; K.toast("error", "Không gán được", e.message); });
        };
        sj.appendChild(sel);

        var s = (m.last_run_status || "").toUpperCase();
        var run = el("div");
        if (m.last_run_at) {
          run.appendChild(K.chip(s === "SUCCESS" ? "Thành công" : /FAIL|ERROR/.test(s) ? "Lỗi" : s || "—", s === "SUCCESS" ? "ok" : /FAIL|ERROR/.test(s) ? "bad" : "mute"));
          run.appendChild(el("div", "x-muted sm", when(m.last_run_at) + (m.last_run_rows !== null ? " · " + nfmt(m.last_run_rows) + " dòng" : "")));
        } else {
          var ast = String(m.status || "").toUpperCase();
          run.appendChild(K.chip(ast === "VERIFIED" ? "Sẵn sàng" : ast === "FAILED" ? "Kiểm tra lỗi" : "Chưa chạy", ast === "VERIFIED" ? "ok" : ast === "FAILED" ? "bad" : "mute"));
        }
        if (m.last_run_error) { var er = el("div", "x-err sm", String(m.last_run_error).slice(0, 100)); er.title = m.last_run_error; run.appendChild(er); }

        var acts = el("div", "x-acts");
        acts.appendChild(K.btn("ws-link", "Lineage", function () { K.go("lineage", m.view_code); }));
        acts.appendChild(K.btn("ws-link", "Dữ liệu", function () { K.sqlws(m.view_code); }));
        return [name, lane, kindBox, sj, run, "↑" + m.up + " ↓" + m.down, acts];
      })));
      if (K.pager) K.pager(host, { total: rows.length, page: TM.page, size: TM.size, sizes: [25, 50, 100], label: "model", onChange: function (p, sz) { TM.page = p; TM.size = sz; draw(); } });
    }
    q.addEventListener("input", K.debounce(function () { TM.q = q.value; TM.page = 1; draw(); }, 150));
    [tgtSel, subj, st].forEach(function (x) { x.onchange = function () { TM.target = tgtSel.value; TM.subject = subj.value; TM.status = st.value; TM.page = 1; draw(); }; });
    mc.onchange = function () { TM.mine = mc.checked; TM.page = 1; draw(); };
    draw();
  }
  function cronText(c) {
    var p = String(c || "").split(/\s+/);
    if (p.length === 5 && /^\d+$/.test(p[0]) && /^\d+$/.test(p[1]) && p[2] === "*" && p[3] === "*") return (p[4] === "*" ? "Hằng ngày " : p[4] === "1-5" ? "Thứ 2–6 " : "") + ("0" + p[1]).slice(-2) + ":" + ("0" + p[0]).slice(-2);
    return c || "—";
  }
  reg("studio", pageStudioList);
})();
/* 20261126: menus of the role (Vai trò & phân quyền) - hide the ones switched off; go() refuses them (window.dgWsAccess) */
(function () {
  "use strict";
  var tries = 0;
  function apply() {
    var kit = window.dgWsKit;
    if (!kit || !document.getElementById("dgWs")) { if (tries++ < 120) setTimeout(apply, 1000); return; }
    kit.api("/dg/access/me").then(function (me) {
      window.dgWsAccess = me;
      var hide = function () {
        document.querySelectorAll("#dgWs .ws-nav-i[data-page]").forEach(function (b) {
          var p = b.getAttribute("data-page");
          b.style.display = me.modules && me.modules[p] === false ? "none" : "";
        });
        document.querySelectorAll("#dgWs .ws-nav-sec").forEach(function (sec) {
          var vis = Array.prototype.some.call(sec.querySelectorAll(".ws-nav-i"), function (b) { return b.style.display !== "none"; });
          sec.style.display = vis ? "" : "none";
        });
      };
      hide();
      setTimeout(hide, 1500);
    }).catch(function () { /* the API answers for every logged-in user; if not, nothing is hidden */ });
  }
  apply();
})();
