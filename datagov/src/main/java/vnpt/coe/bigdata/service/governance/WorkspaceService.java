package vnpt.coe.bigdata.service.governance;

import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.json.JSONArray;
import org.json.JSONObject;
import vnpt.coe.bigdata.database.ConnPoolHikari;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.ResultSetMetaData;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.regex.Pattern;

/**
 * Read API of the DataGov workspace UI (2026-11-20, dg-workspace.js): catalog of the user's tables, the 360° page of
 * one table (description, columns, dependencies, history), a read-only data preview, the business glossary and the
 * role/capability matrix. Everything is filtered by the caller's role (VWSEC_ONLYROLE_MENU / _MENUFIELDS, the same
 * metadata the classic grid uses): a table outside the role's menus is refused (ADMIN sees everything), columns hidden
 * for the role are never sent, and sensitive columns are masked in the preview.
 */
final class WorkspaceService {
    private static final Pattern IDENT = Pattern.compile("^[A-Z0-9_$#]{1,128}$");
    /** never shown, whoever asks */
    private static final Pattern SECRET_COL = Pattern.compile(".*(PASS|PWD|SECRET|TOKEN|PRIVATE_KEY|API_KEY).*");
    /** personal data: masked in the preview (open the governed grid for authorised work) */
    private static final Pattern PII_COL = Pattern.compile(".*(EMAIL|PHONE|SO_DT|SDT|DIEN_THOAI|MOBILE|CMND|CCCD|HO_CHIEU|PASSPORT|DIA_CHI|ADDRESS|HO_TEN|FULL_NAME|NGAY_SINH|BIRTH).*");
    private static final int PREVIEW_ROWS = 20;

    private WorkspaceService() {
    }

    static JSONObject handle(Connection c, String user, String role, String op, JSONObject req) throws Exception {
        switch (op) {
            case "catalog":
                return catalog(c, role);
            case "table":
                return table(c, user, role, table(req));
            case "preview":
                return preview(c, role, table(req));
            case "glossary":
                return glossary(c, req.optString("q", ""), req.optString("status", ""), req.optInt("page", 0));
            case "access":
                return access(c, role);
            case "index":
                return index(c, user, role);
            case "rows":
                return rows(c, role, req);
            case "proposeRows":
                return proposeRows(c, user, role, req);
            case "requestAccess":
                return requestAccess(c, user, role, req);
            case "notifications":
                return Notifier.list(c, user, role);
            case "notificationsSeen":
                return Notifier.seen(c, user);
            case "assetDetail":
                return assetDetail(c, req.optString("fqn", "").trim().toUpperCase());
            case "suggest":
                return suggest(c, req.optString("fqn", "").trim().toUpperCase());
            case "term":
                return term(c, req.optString("rowid", ""));
            case "suggestAi":
                return AiAssist.describe(c, user, fqnOf(req));
            case "assetUsage":
                return usage(c, fqnOf(req));
            case "notifyTest":
                if (!isAdmin(role)) throw new SecurityException("chỉ ADMIN được kiểm tra kênh thông báo");
                return Notifier.test(c, user, req.optString("channel", "email"), req.optBoolean("send", false));
            default:
                if (Stewardship.handles(op)) return Stewardship.handle(c, user, role, op, req);
                return Insights.handle(c, user, role, op, req);
        }
    }

    // ------------------------------------------------------------------ caches (stale-while-revalidate)
    private static final Logger LOGGER = LogManager.getLogger(WorkspaceService.class);
    private static volatile List<JSONObject> managedCache = null;   // every managed (menu) table, all roles
    private static volatile long managedAt = 0;
    private static final AtomicBoolean managedLoading = new AtomicBoolean(false);
    private static volatile List<JSONObject> glossaryCache = null;
    private static volatile long glossaryAt = 0;
    private static final AtomicBoolean glossaryLoading = new AtomicBoolean(false);

    /** 20261126: menu tables and glossary loaded at start (GovernanceService.warmUp) */
    static void warm(Connection c) throws SQLException {
        loadManaged(c);
        loadGlossaryAll(c);
    }

    static void invalidate(String table) {
        if ("TBL_BUSINESS_GLOSSARY".equalsIgnoreCase(table)) {
            glossaryAt = 0;
            glossaryCache = null;
        }
        managedAt = 0;
        managedCache = null;
    }

    private static List<JSONObject> managed(Connection c) throws SQLException {
        List<JSONObject> m = managedCache;
        if (m != null) {
            if (System.currentTimeMillis() - managedAt >= 120_000 && managedLoading.compareAndSet(false, true)) {
                Thread t = new Thread(() -> {
                    try (Connection c2 = ConnPoolHikari.getOracleConn()) {
                        loadManaged(c2);
                    } catch (Exception e) {
                        LOGGER.warn("workspace: managed refresh failed: {}", e.getMessage());
                    } finally {
                        managedLoading.set(false);
                    }
                }, "dg-managed-refresh");
                t.setDaemon(true);
                t.start();
            }
            return m;
        }
        return loadManaged(c);
    }

    private static List<JSONObject> loadManaged(Connection c) throws SQLException {
        List<JSONObject> out = new ArrayList<>();
        Set<String> seen = new LinkedHashSet<>();
        try (PreparedStatement ps = c.prepareStatement("SELECT m.MENU_CODE, m.MENU_DESC_VN, UPPER(TRIM(m.MENU_TABLE_NAME)) T, UPPER(TRIM(m.MENU_VIEW_NAME)) V,"
                + " p.MENU_DESC_VN G, t.NUM_ROWS, o.LAST_DDL_TIME, d.TABLE_DESC_VN"
                + " FROM PARTB_MENU_DEF m LEFT JOIN PARTB_MENU_DEF p ON p.MENU_ID = m.PARENT_ID"
                + " JOIN USER_TABLES t ON t.TABLE_NAME = UPPER(TRIM(m.MENU_TABLE_NAME))"
                + " LEFT JOIN USER_OBJECTS o ON o.OBJECT_NAME = t.TABLE_NAME AND o.OBJECT_TYPE = 'TABLE'"
                + " LEFT JOIN (SELECT UPPER(TABLE_CODE) TC, MAX(TABLE_DESC_VN) TABLE_DESC_VN FROM ALLTB_DEF_TABLEMAP GROUP BY UPPER(TABLE_CODE)) d ON d.TC = t.TABLE_NAME"
                + " WHERE m.MENU_ACTION_TYPE = 'TABLE' ORDER BY p.MENU_SEQ, m.MENU_SEQ");
             ResultSet rs = ps.executeQuery()) {
            while (rs.next()) {
                String t = rs.getString("T");
                if (t == null || !seen.add(t)) continue;
                long n = rs.getLong("NUM_ROWS");
                boolean noRows = rs.wasNull();
                out.add(new JSONObject().put("code", nz(rs.getString(1))).put("label", nz(rs.getString(2))).put("table", t)
                        .put("view", nz(rs.getString("V"))).put("group", nz(rs.getString("G")).isEmpty() ? "Khác" : rs.getString("G"))
                        .put("rows", noRows ? JSONObject.NULL : n).put("ddl", ts(rs.getTimestamp("LAST_DDL_TIME")))
                        .put("description", nz(rs.getString("TABLE_DESC_VN"))));
            }
        }
        managedCache = out;
        managedAt = System.currentTimeMillis();
        return out;
    }

    private static List<JSONObject> glossaryAll(Connection c) throws SQLException {
        List<JSONObject> g = glossaryCache;
        if (g != null) {
            if (System.currentTimeMillis() - glossaryAt >= 120_000 && glossaryLoading.compareAndSet(false, true)) {
                Thread t = new Thread(() -> {
                    try (Connection c2 = ConnPoolHikari.getOracleConn()) {
                        loadGlossaryAll(c2);
                    } catch (Exception e) {
                        LOGGER.warn("workspace: glossary refresh failed: {}", e.getMessage());
                    } finally {
                        glossaryLoading.set(false);
                    }
                }, "dg-glossary-refresh");
                t.setDaemon(true);
                t.start();
            }
            return g;
        }
        return loadGlossaryAll(c);
    }

    private static List<JSONObject> loadGlossaryAll(Connection c) throws SQLException {
        List<JSONObject> out = new ArrayList<>();
        try (PreparedStatement ps = c.prepareStatement("SELECT ROWIDTOCHAR(ROWID), GLOSSARY_CODE, GLOSSARY_NAME, GLOSSARY_DESC, MYSTATUS, KPI_CODE,"
                + " BUSINESS_STEWARD, DATA_OWNER, REPORT_NAME, GLOSSARY_TYPE, GLOSSARY_RELATED FROM TBL_BUSINESS_GLOSSARY ORDER BY GLOSSARY_NAME")) {
            ps.setFetchSize(1000);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    out.add(new JSONObject().put("rid", rs.getString(1)).put("code", nz(rs.getString(2))).put("name", nz(rs.getString(3)))
                            .put("desc", clip(rs.getString(4), 180)).put("status", nz(rs.getString(5))).put("kpi", nz(rs.getString(6)))
                            .put("steward", nz(rs.getString(7))).put("owner", nz(rs.getString(8)))
                            .put("report", nz(rs.getString(9))).put("type", nz(rs.getString(10))).put("related", nz(rs.getString(11))));
                }
            }
        }
        glossaryCache = out;
        glossaryAt = System.currentTimeMillis();
        return out;
    }

    // ------------------------------------------------------------------ search index (loaded once by the browser)
    private static JSONObject index(Connection c, String user, String role) throws SQLException {
        Set<String> mine = isAdmin(role) ? null : GovernanceService.roleTables(role);
        Map<String, JSONObject> cards = new HashMap<>();
        JSONArray assets = new JSONArray();
        for (JSONObject r : GovernanceService.scorecard(c)) {
            JSONObject it = GovernanceService.assetItem(r);
            if (it.optBoolean("managed")) cards.put(it.optString("fqn"), it); else assets.put(it);
        }
        Map<String, Integer> pending = new HashMap<>();
        try (PreparedStatement ps = c.prepareStatement("SELECT TARGET_TABLE, COUNT(*) FROM DICT_CHANGE_REQUEST WHERE CR_STATUS = 'PENDING'"
                + " AND TARGET_OBJECT_TYPE = 'TABLE_DATA' GROUP BY TARGET_TABLE");
             ResultSet rs = ps.executeQuery()) {
            while (rs.next()) pending.put(rs.getString(1), rs.getInt(2));
        }
        JSONArray tables = new JSONArray();
        for (JSONObject m : managed(c)) {
            String t = m.getString("table");
            JSONObject o = new JSONObject(m.toString());
            GovernanceService.Gate g = GovernanceService.gateFor(t);
            o.put("access", mine == null || mine.contains(t) || (!m.optString("view").isEmpty() && mine.contains(m.optString("view"))));
            o.put("gated", g != null && g.enabled);
            o.put("adminOnly", g != null && g.enabled && g.checkerRoles.size() == 1 && g.checkerRoles.contains("ADMIN"));
            o.put("checkers", g == null ? "" : String.join(", ", g.checkerRoles));
            o.put("pending", pending.getOrDefault(t, 0));
            o.put("sensitive", t.startsWith("SEC") || t.contains("USER") || t.contains("PASS"));
            JSONObject card = cards.get(t);
            if (card != null) {
                o.put("owner", card.optString("owner")).put("steward", card.optString("steward")).put("lifecycle", card.optString("lifecycle"))
                        .put("score", card.optInt("score")).put("category", card.optString("category")).put("personal", card.optString("personal"))
                        .put("domain", card.optString("domain")).put("tier", card.optString("tier")).put("tags", card.optString("tags"));
                if (o.optString("description").isEmpty()) o.put("description", card.optString("description"));
            }
            tables.put(o);
        }
        JSONArray terms = new JSONArray();
        for (JSONObject g : glossaryAll(c)) {
            terms.put(new JSONObject().put("rid", g.optString("rid")).put("code", g.optString("code")).put("name", g.optString("name"))
                    .put("desc", clip(g.optString("desc"), 110)).put("status", g.optString("status")).put("kpi", g.optString("kpi"))
                    .put("steward", g.optString("steward")).put("owner", g.optString("owner"))
                    .put("report", g.optString("report")).put("type", g.optString("type")).put("related", g.optString("related")));
        }
        return new JSONObject().put("tables", tables).put("assets", assets).put("terms", terms).put("at", System.currentTimeMillis())
                .put("role", role).put("user", user);
    }

    private static JSONObject term(Connection c, String rid) throws SQLException {
        if (!rid.matches("^[A-Za-z0-9+/]{18}$")) throw new IllegalArgumentException("mã thuật ngữ không hợp lệ");
        try (PreparedStatement ps = c.prepareStatement("SELECT * FROM TBL_BUSINESS_GLOSSARY WHERE ROWID = CHARTOROWID(?)")) {
            ps.setString(1, rid);
            try (ResultSet rs = ps.executeQuery()) {
                if (!rs.next()) throw new IllegalArgumentException("không tìm thấy thuật ngữ");
                ResultSetMetaData md = rs.getMetaData();
                JSONObject o = new JSONObject().put("rid", rid);
                for (int i = 1; i <= md.getColumnCount(); i++) {
                    String v;
                    try { v = rs.getString(i); } catch (SQLException e) { v = null; }
                    o.put(md.getColumnName(i), v == null ? "" : v);
                }
                JSONArray pending = new JSONArray();
                try (PreparedStatement p2 = c.prepareStatement("SELECT MYID, REQUESTER_ID, REQUESTED_AT FROM DICT_CHANGE_REQUEST WHERE TARGET_TABLE = 'TBL_BUSINESS_GLOSSARY'"
                        + " AND CR_STATUS = 'PENDING' AND DBMS_LOB.INSTR(PAYLOAD_JSON, ?) > 0")) {
                    p2.setString(1, rid);
                    try (ResultSet r2 = p2.executeQuery()) {
                        while (r2.next()) pending.put(new JSONObject().put("id", r2.getLong(1)).put("requester", r2.getString(2)).put("at", ts(r2.getTimestamp(3))));
                    }
                }
                return o.put("pending", pending);
            }
        }
    }

    // ------------------------------------------------------------------ data tab: paged, filtered, sorted, masked
    private static JSONObject rows(Connection c, String role, JSONObject req) throws SQLException {
        String table = table(req);
        Map<String, String> menu = menuOf(c, role, table);
        if (menu.isEmpty() && !isAdmin(role)) throw new SecurityException("bảng " + table + " không có trong danh mục của vai trò " + role);
        String base = menu.getOrDefault("table", table);
        String view = nz(menu.get("view"));
        String src = view.isEmpty() ? base : view;
        boolean direct = src.equals(base);
        List<Map<String, String>> cols = visibleColumns(c, role, base, view);
        if (cols.isEmpty()) throw new IllegalStateException("không có cột nào được phép xem");
        Map<String, String> types = new HashMap<>();
        try (PreparedStatement ps = c.prepareStatement("SELECT COLUMN_NAME, DATA_TYPE, CHAR_LENGTH FROM USER_TAB_COLUMNS WHERE TABLE_NAME = ?")) {
            ps.setString(1, src);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) types.put(rs.getString(1), rs.getString(2) + "|" + rs.getInt(3));
            }
        }
        StringBuilder sel = new StringBuilder(direct ? "ROWIDTOCHAR(A.ROWID) \"_RID\"" : "NULL \"_RID\"");
        Set<String> allowed = new LinkedHashSet<>();
        for (Map<String, String> col : cols) {
            sel.append(", A.\"").append(col.get("code")).append('"');
            allowed.add(col.get("code"));
        }
        StringBuilder where = new StringBuilder(" WHERE 1 = 1");
        List<String> args = new ArrayList<>();
        JSONObject filters = req.optJSONObject("filters");
        if (filters != null) {
            for (String k : filters.keySet()) {
                String col = k.toUpperCase();
                String v = filters.optString(k, "").trim();
                if (v.isEmpty() || !allowed.contains(col)) continue;
                String t = types.getOrDefault(col, "VARCHAR2|0");
                String expr = t.startsWith("DATE") || t.startsWith("TIMESTAMP") ? "TO_CHAR(A.\"" + col + "\", 'YYYY-MM-DD HH24:MI:SS')" : "TO_CHAR(A.\"" + col + "\")";
                where.append(" AND UPPER(").append(expr).append(") LIKE ? ESCAPE '\\'");
                args.add("%" + v.toUpperCase().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%");
            }
        }
        String sortCol = req.optString("sort", "").toUpperCase();
        String order = allowed.contains(sortCol) ? " ORDER BY A.\"" + sortCol + "\" " + ("desc".equalsIgnoreCase(req.optString("dir")) ? "DESC" : "ASC") + " NULLS LAST"
                : direct ? " ORDER BY A.ROWID" : " ORDER BY 2";
        int size = Math.max(10, Math.min(100, req.optInt("size", 25)));
        int page = Math.max(1, req.optInt("page", 1));
        int total;
        try (PreparedStatement ps = c.prepareStatement("SELECT COUNT(*) FROM \"" + src + "\" A" + where)) {
            for (int i = 0; i < args.size(); i++) ps.setString(i + 1, args.get(i));
            ps.setQueryTimeout(30);
            try (ResultSet rs = ps.executeQuery()) {
                rs.next();
                total = rs.getInt(1);
            }
        }
        JSONArray data = new JSONArray();
        try (PreparedStatement ps = c.prepareStatement("SELECT " + sel + " FROM \"" + src + "\" A" + where + order + " OFFSET ? ROWS FETCH NEXT ? ROWS ONLY")) {
            int i = 1;
            for (String a : args) ps.setString(i++, a);
            ps.setInt(i++, (page - 1) * size);
            ps.setInt(i, size);
            ps.setQueryTimeout(30);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    JSONObject r = new JSONObject();
                    r.put("_rid", nz(rs.getString(1)));
                    int k = 2;
                    for (Map<String, String> col : cols) {
                        String v;
                        try { v = rs.getString(k); } catch (SQLException e) { v = "(không đọc được)"; }
                        k++;
                        if (v != null && !col.get("sensitive").isEmpty()) v = "••••••";
                        else if (v != null && v.length() > 2000) v = v.substring(0, 2000) + "…";
                        if (v != null && v.endsWith(".0") && types.getOrDefault(col.get("code"), "").startsWith("DATE")) v = v.substring(0, v.length() - 2);
                        r.put(col.get("code"), v == null ? JSONObject.NULL : v);
                    }
                    data.put(r);
                }
            }
        }
        JSONArray cdef = new JSONArray();
        for (Map<String, String> col : cols) {
            String t = types.getOrDefault(col.get("code"), "VARCHAR2|0");
            boolean canWrite = direct && writable(col, t.split("\\|")[0], role);
            cdef.put(new JSONObject().put("code", col.get("code")).put("label", col.get("label").isEmpty() ? col.get("code") : col.get("label"))
                    .put("type", t.split("\\|")[0]).put("length", Integer.parseInt(t.split("\\|")[1]))
                    .put("masked", !col.get("sensitive").isEmpty()).put("key", "Y".equals(col.get("key"))).put("required", "Y".equals(col.get("required")))
                    .put("editable", canWrite && col.get("sensitive").isEmpty() && !"Y".equals(col.get("key")) && !"Y".equals(col.get("readonly")))
                    .put("insertable", canWrite));
        }
        return new JSONObject().put("columns", cdef).put("rows", data).put("total", total).put("page", page).put("size", size)
                .put("lastPage", Math.max(1, (total + size - 1) / size)).put("editable", direct).put("table", base);
    }

    /** a column the data tab may fill in: not filled by the platform, not secret / personal, a type a text box can carry */
    private static boolean writable(Map<String, String> col, String dataType, String role) {
        if (AUTO_COLS.contains(col.get("code")) || "secret".equals(col.get("sensitive"))) return false;
        if ("pii".equals(col.get("sensitive")) && !isAdmin(role)) return false;
        return !dataType.startsWith("TIMESTAMP") && !dataType.contains("RAW") && !dataType.equals("BLOB");
    }

    private static final Pattern DAY = Pattern.compile("^\\d{4}-\\d{2}-\\d{2}$");
    private static final Set<String> AUTO_COLS = new LinkedHashSet<>(java.util.Arrays.asList(
            "MYID", "MYTIME", "CREATED_USER", "CREATED_TIME", "UPDATED_USER", "UPDATED_TIME"));
    private static final Pattern RID = Pattern.compile("^[A-Za-z0-9+/]{18}$");

    /**
     * Changes made in the data tab (or the glossary page), sent as one proposal: updates by row id, new rows, deleted row
     * ids. Built exactly like a grid save (column positions, CREATED_USER / UPDATED_USER / UPDATED_TIME like the classic
     * grid) so approval replays it through PR_CRUD_HANDLER001 and the row guards apply.
     */
    private static JSONObject proposeRows(Connection c, String user, String role, JSONObject req) throws Exception {
        String table = table(req);
        boolean glossary = "TBL_BUSINESS_GLOSSARY".equals(table);
        Map<String, String> menu = menuOf(c, role, table);
        if (menu.isEmpty() && !isAdmin(role) && !glossary) throw new SecurityException("bảng " + table + " không có trong danh mục của vai trò " + role);
        boolean canAdd = isAdmin(role) || glossary, canUpd = isAdmin(role) || glossary, canDel = isAdmin(role) || glossary;
        if (!isAdmin(role) && !glossary) {
            String mc = nz(menu.get("code"));
            try (PreparedStatement ps = c.prepareStatement("SELECT MAX(NVL(FLAG_ADD,0)), MAX(NVL(FLAG_UPDATE,0)), MAX(NVL(FLAG_DELETE,0))"
                    + " FROM SECTB_ROLE_PRIVILEGES WHERE ROLE_CODE = ? AND FUNCTION_CODE = ? AND NVL(FUNCTION_TYPE,'MENU') = 'MENU' AND NVL(FLAG_ALLOW,0) = 1")) {
                ps.setString(1, role);
                ps.setString(2, mc);
                try (ResultSet rs = ps.executeQuery()) {
                    if (rs.next()) {
                        canAdd = rs.getInt(1) > 0;
                        canUpd = rs.getInt(2) > 0;
                        canDel = rs.getInt(3) > 0;
                    }
                }
            }
            if (req.optJSONArray("updates") != null && req.optJSONArray("updates").length() > 0 && !canUpd) {
                throw new SecurityException("vai trò " + role + " không có quyền cập nhật bảng " + table);
            }
            if (req.optJSONArray("inserts") != null && req.optJSONArray("inserts").length() > 0 && !canAdd) {
                throw new SecurityException("vai trò " + role + " không có quyền thêm mới vào bảng " + table);
            }
            if (req.optJSONArray("deletes") != null && req.optJSONArray("deletes").length() > 0 && !canDel) {
                throw new SecurityException("vai trò " + role + " không có quyền xóa dòng trên bảng " + table);
            }
        }
        String base = menu.getOrDefault("table", table);
        String view = nz(menu.get("view"));
        if (!view.isEmpty() && !view.equals(base)) throw new IllegalStateException("bảng này hiển thị qua view " + view + ": hãy dùng lưới nâng cao");
        Map<String, String[]> meta = new LinkedHashMap<>();
        try (PreparedStatement ps = c.prepareStatement("SELECT COLUMN_NAME, DATA_TYPE, CHAR_LENGTH, DATA_PRECISION FROM USER_TAB_COLUMNS WHERE TABLE_NAME = ? ORDER BY COLUMN_ID")) {
            ps.setString(1, base);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) meta.put(rs.getString(1), new String[]{rs.getString(2), String.valueOf(rs.getInt(3))});
            }
        }
        List<String> order = GovernanceService.tableColumns(c, base);
        Set<String> editable = new LinkedHashSet<>(), insertable = new LinkedHashSet<>();
        List<Map<String, String>> vis = glossary && !isAdmin(role) ? visibleColumns(c, "ADMIN", base, "") : visibleColumns(c, role, base, view);
        for (Map<String, String> col : vis) {
            String code = col.get("code");
            String[] m = meta.get(code);
            if (m == null || !writable(col, m[0], role)) continue;
            insertable.add(code);
            if (!"Y".equals(col.get("key")) && !"Y".equals(col.get("readonly"))) editable.add(code);
        }
        String today = java.time.LocalDate.now().toString();
        JSONObject ins = new JSONObject(), upd = new JSONObject(), del = new JSONObject();
        int n = 0;
        JSONArray updates = req.optJSONArray("updates");
        if (updates != null) {
            for (int i = 0; i < updates.length(); i++) {
                JSONObject u = updates.getJSONObject(i);
                String rid = u.optString("rid", "");
                if (!RID.matcher(rid).matches()) throw new IllegalArgumentException("dòng không hợp lệ");
                JSONObject vals = values(u.optJSONObject("values"), editable, meta, order);
                if (vals.length() == 0) continue;
                if (meta.containsKey("UPDATED_USER")) vals.put(idx(order, "UPDATED_USER"), user);
                if (meta.containsKey("UPDATED_TIME")) vals.put(idx(order, "UPDATED_TIME"), today);
                else if (meta.containsKey("MYTIME")) vals.put(idx(order, "MYTIME"), today);
                upd.put(String.valueOf(++n), new JSONObject().put("Key", rid).put("Data", vals));
            }
        }
        JSONArray inserts = req.optJSONArray("inserts");
        if (inserts != null) {
            for (int i = 0; i < inserts.length(); i++) {
                JSONObject vals = values(inserts.getJSONObject(i).optJSONObject("values"), insertable, meta, order);
                if (vals.length() == 0) continue;
                if (meta.containsKey("CREATED_USER")) vals.put(idx(order, "CREATED_USER"), user);
                if (meta.containsKey("MYID")) vals.put(idx(order, "MYID"), "1");
                if (meta.containsKey("MYTIME")) vals.put(idx(order, "MYTIME"), today);
                if (meta.containsKey("CREATED_TIME")) vals.put(idx(order, "CREATED_TIME"), today);
                ins.put(String.valueOf(++n), new JSONObject().put("Data", vals));
            }
        }
        JSONArray deletes = req.optJSONArray("deletes");
        if (deletes != null) {
            for (int i = 0; i < deletes.length(); i++) {
                String rid = deletes.getString(i);
                if (!RID.matcher(rid).matches()) throw new IllegalArgumentException("dòng không hợp lệ");
                del.put(String.valueOf(++n), new JSONObject().put("Data", rid));
            }
        }
        if (n == 0) throw new IllegalArgumentException("không có thay đổi nào");
        if (n > 200) throw new IllegalArgumentException("tối đa 200 dòng cho một đề xuất; hãy dùng Nhập hàng loạt");
        JSONObject h = new JSONObject();
        h.put("User", user);
        h.put("SocketId", "");
        h.put("SocketChannel", "DgGovApply");
        h.put("MyAction", "UPDATE");
        h.put("TableName", base);
        h.put("SpecialMission", "No");
        h.put("SpecialMessage", new JSONObject());
        h.put("SpecialMenuItem", nz(menu.get("code")).isEmpty() ? "DgWorkspace" : menu.get("code"));
        h.put("RequestId", "dgws-" + System.nanoTime());
        h.put("KeyLockView", "");
        JSONObject data = new JSONObject().put("UserData", new JSONObject(h.toString()))
                .put("ActionArray", new JSONArray().put(new JSONObject().put("INSERT", ins).put("UPDATE", upd).put("DELETE", del)));
        int before = n;
        vnpt.coe.bigdata.service.MultiRun.gClsJavaJdbc001.enforceCrudRowRules(data);
        JSONObject a0 = data.getJSONArray("ActionArray").getJSONObject(0);
        int after = a0.optJSONObject("INSERT").length() + a0.optJSONObject("UPDATE").length() + a0.optJSONObject("DELETE").length();
        if (after == 0) throw new SecurityException("bạn chỉ được đề xuất xóa dòng do mình tạo");
        JSONObject msg = new JSONObject().put("UserHeader", h).put("Data", data);
        JSONObject out = GovernanceService.submit(h, msg, null, req.optString("text", ""));
        if (after < before) out.put("trimmed", before - after);
        invalidate(base);
        return out;
    }

    private static String idx(List<String> order, String col) {
        return String.valueOf(order.indexOf(col) + 1);
    }

    private static JSONObject values(JSONObject in, Set<String> editable, Map<String, String[]> meta, List<String> order) {
        JSONObject vals = new JSONObject();
        if (in == null) return vals;
        for (String k : in.keySet()) {
            String col = k.toUpperCase();
            if (!editable.contains(col)) throw new IllegalArgumentException("cột " + col + " không sửa được ở đây");
            Object raw = in.opt(k);
            String v = raw == null || raw == JSONObject.NULL ? "" : raw.toString().trim();
            // the mask shown for personal / secret values must never be written back over the real value
            if (v.contains("••••••")) throw new IllegalArgumentException("cột " + col + ": giá trị đang bị che, không lưu được");
            String[] m = meta.get(col);
            if (m[0].equals("NUMBER") || m[0].equals("FLOAT")) {
                if (!v.isEmpty() && !v.matches("^-?\\d+(\\.\\d+)?$")) throw new IllegalArgumentException("cột " + col + " phải là số: " + v);
            } else if (m[0].equals("DATE")) {
                if (!v.isEmpty() && !DAY.matcher(v).matches()) throw new IllegalArgumentException("cột " + col + " là ngày, nhập dạng YYYY-MM-DD: " + v);
            } else if (m[0].contains("CHAR")) {
                int len = Integer.parseInt(m[1]);
                if (len > 0 && v.length() > len) throw new IllegalArgumentException("cột " + col + " dài tối đa " + len + " ký tự");
            }
            vals.put(String.valueOf(order.indexOf(col) + 1), v);
        }
        return vals;
    }

    // ------------------------------------------------------------------ access requests
    private static JSONObject requestAccess(Connection c, String user, String role, JSONObject req) throws SQLException {
        String table = table(req);
        String reason = req.optString("text", "").trim();
        if (reason.length() < 5) throw new IllegalArgumentException("hãy ghi lý do cần quyền (ít nhất 5 ký tự)");
        JSONObject m = null;
        for (JSONObject x : managed(c)) if (table.equals(x.optString("table"))) m = x;
        if (m == null) throw new IllegalArgumentException("không tìm thấy bảng " + table);
        if (isAdmin(role) || GovernanceService.roleTables(role).contains(table)) throw new IllegalStateException("bạn đã có quyền với bảng này");
        try (PreparedStatement ps = c.prepareStatement("SELECT COUNT(*) FROM DICT_CHANGE_REQUEST WHERE CR_ACTION = 'ACCESS' AND CR_STATUS = 'PENDING'"
                + " AND TARGET_TABLE = ? AND UPPER(REQUESTER_ID) = UPPER(?)")) {
            ps.setString(1, table);
            ps.setString(2, user);
            try (ResultSet rs = ps.executeQuery()) {
                rs.next();
                if (rs.getInt(1) > 0) throw new IllegalStateException("bạn đã gửi yêu cầu quyền cho bảng này, đang chờ duyệt");
            }
        }
        if (role.isEmpty()) throw new IllegalStateException("tài khoản chưa được gán vai trò: liên hệ ADMIN");
        String menuCode = m.optString("code");
        if (menuCode.isEmpty()) throw new IllegalStateException("bảng " + table + " không có menu để cấp quyền");
        boolean edit = "edit".equalsIgnoreCase(req.optString("level", "view"));
        List<String> roles = new ArrayList<>();
        try (PreparedStatement ps = c.prepareStatement("SELECT DISTINCT ROLE_CODE FROM VWSEC_ONLYROLE_MENUTABLES WHERE UPPER(TABLE_CODE) = ? ORDER BY 1")) {
            ps.setString(1, table);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) roles.add(rs.getString(1));
            }
        }
        int roleUsers = 0;
        try (PreparedStatement ps = c.prepareStatement("SELECT COUNT(*) FROM SECTB_USER_DEF WHERE ROLE_CODE = ? AND NVL(UPPER(USER_STATUS), 'ENABLE') <> 'DISABLE'")) {
            ps.setString(1, role);
            try (ResultSet rs = ps.executeQuery()) {
                if (rs.next()) roleUsers = rs.getInt(1);
            }
        }
        // the grant itself, prepared now and replayed through the normal save pipeline when an ADMIN approves:
        // a privilege row of the role for the table's menu (SECTB_ROLE_PRIVILEGES; CacheChangeWatcher reloads the menus)
        String existing = null;
        try (PreparedStatement ps = c.prepareStatement("SELECT ROWIDTOCHAR(ROWID) FROM " + PRIV + " WHERE ROLE_CODE = ? AND FUNCTION_CODE = ?"
                + " AND NVL(FUNCTION_TYPE, 'MENU') = 'MENU' FETCH FIRST 1 ROWS ONLY")) {
            ps.setString(1, role);
            ps.setString(2, menuCode);
            try (ResultSet rs = ps.executeQuery()) {
                if (rs.next()) existing = rs.getString(1);
            }
        }
        List<String> order = GovernanceService.tableColumns(c, PRIV);
        Map<String, String> vals = new LinkedHashMap<>();
        String[] viewFlags = {"FLAG_ALLOW", "FLAG_SEARCH", "FLAG_FILTER", "FLAG_DOWNLOAD"};
        String[] editFlags = {"FLAG_ADD", "FLAG_COPY", "FLAG_DELETE", "FLAG_UPLOAD", "FLAG_UPDATE"};
        for (String f : viewFlags) vals.put(f, "1");
        for (String f : editFlags) vals.put(f, edit ? "1" : "0");
        JSONObject ins = new JSONObject(), upd = new JSONObject();
        if (existing == null) {
            vals.put("EFF_DT_FR", java.time.LocalDate.now().toString());
            vals.put("EFF_DT_TO", "2099-12-31");
            vals.put("ROLE_CODE", role);
            vals.put("FUNCTION_TYPE", "MENU");
            vals.put("FUNCTION_CODE", menuCode);
            vals.put("CREATED_USER", user);
            ins.put("1", new JSONObject().put("Data", positions(order, vals)));
        } else {
            vals.put("UPDATED_USER", user);
            upd.put("1", new JSONObject().put("Key", existing).put("Data", positions(order, vals)));
        }
        JSONObject payload = crudMessage(user, PRIV, "DgAccess", ins, upd, new JSONObject());
        String level = edit ? "Xem và đề xuất sửa (tìm, lọc, tải về, thêm/sửa/xóa qua phê duyệt)" : "Xem (tìm, lọc, tải về)";
        String title = "Yêu cầu quyền · " + m.optString("label") + " (" + table + ")";
        JSONArray diff = new JSONArray().put(new JSONObject().put("op", "ACCESS").put("rowKey", table).put("fields", new JSONArray()
                .put(new JSONObject().put("field", "USER").put("label", "Người xin quyền").put("old", JSONObject.NULL).put("new", user))
                .put(new JSONObject().put("field", "TABLE").put("label", "Bảng").put("old", JSONObject.NULL).put("new", m.optString("label") + " (" + table + ")"))
                .put(new JSONObject().put("field", "LEVEL").put("label", "Mức quyền").put("old", JSONObject.NULL).put("new", level))
                .put(new JSONObject().put("field", "ROLE").put("label", "Cấp cho vai trò").put("old", JSONObject.NULL)
                        .put("new", role + " (" + roleUsers + " người dùng sẽ thấy bảng này)"))
                .put(new JSONObject().put("field", "GRANT").put("label", "Thay đổi phân quyền").put("old", JSONObject.NULL)
                        .put("new", (existing == null ? "Thêm dòng " : "Bật quyền trên dòng có sẵn ") + PRIV + " · menu " + menuCode))
                .put(new JSONObject().put("field", "ROLES").put("label", "Vai trò đang có bảng này").put("old", JSONObject.NULL)
                        .put("new", roles.isEmpty() ? "(chưa vai trò nào)" : String.join(", ", roles)))));
        long id;
        try (PreparedStatement ps = c.prepareStatement("INSERT INTO DICT_CHANGE_REQUEST (TARGET_OBJECT_TYPE, TARGET_OBJECT_ID, CR_TYPE, CR_TITLE, CR_DETAIL,"
                + " REQUESTER_ROLE, REQUESTER_ID, REQUESTED_AT, CR_STATUS, PRIORITY, TARGET_TABLE, CR_ACTION, MENU_CODE, ROW_COUNT, PAYLOAD_JSON, DIFF_JSON)"
                + " VALUES ('TABLE_DATA', ?, 'ACCESS', ?, ?, ?, ?, SYSTIMESTAMP, 'PENDING', 'NORMAL', ?, 'ACCESS', ?, 1, ?, ?)", new String[]{"MYID"})) {
            ps.setString(1, table);
            ps.setString(2, clip(title, 300));
            ps.setString(3, clip(reason, 2000));
            ps.setString(4, clip(role, 30));
            ps.setString(5, user);
            ps.setString(6, table);
            ps.setString(7, clip(menuCode, 200));
            String p = payload.toString();
            ps.setCharacterStream(8, new java.io.StringReader(p), p.length());
            String d = diff.toString();
            ps.setCharacterStream(9, new java.io.StringReader(d), d.length());
            ps.executeUpdate();
            try (ResultSet k = ps.getGeneratedKeys()) {
                id = k.next() ? k.getLong(1) : 0L;
            }
        }
        if (!c.getAutoCommit()) c.commit();
        Notifier.requested(id, java.util.Collections.singletonList("ADMIN"), user, title, reason);
        return new JSONObject().put("status", "PENDING").put("id", id).put("message", "Đã gửi yêu cầu quyền #" + id + ". ADMIN sẽ xem xét.");
    }

    static final String PRIV = "SECTB_ROLE_PRIVILEGES";

    /** column name -> value, as the column positions PR_CRUD_HANDLER001 expects (USER_TAB_COLUMNS order, 1-based) */
    static JSONObject positions(List<String> order, Map<String, String> vals) {
        JSONObject o = new JSONObject();
        for (Map.Entry<String, String> e : vals.entrySet()) {
            int i = order.indexOf(e.getKey());
            if (i < 0) throw new IllegalStateException("bảng thiếu cột " + e.getKey());
            o.put(String.valueOf(i + 1), e.getValue());
        }
        return o;
    }

    /** a grid save as the classic grid sends it (MyAction UPDATE + ActionArray INSERT/UPDATE/DELETE) */
    static JSONObject crudMessage(String user, String table, String menuCode, JSONObject ins, JSONObject upd, JSONObject del) {
        JSONObject h = new JSONObject();
        h.put("User", user);
        h.put("SocketId", "");
        h.put("SocketChannel", "DgGovApply");
        h.put("MyAction", "UPDATE");
        h.put("TableName", table);
        h.put("SpecialMission", "No");
        h.put("SpecialMessage", new JSONObject());
        h.put("SpecialMenuItem", menuCode == null || menuCode.isEmpty() ? "DgWorkspace" : menuCode);
        h.put("RequestId", "dgws-" + System.nanoTime());
        h.put("KeyLockView", "");
        JSONObject data = new JSONObject().put("UserData", new JSONObject(h.toString()))
                .put("ActionArray", new JSONArray().put(new JSONObject().put("INSERT", ins).put("UPDATE", upd).put("DELETE", del)));
        return new JSONObject().put("UserHeader", h).put("Data", data);
    }

    private static String fqnOf(JSONObject req) {
        String f = req.optString("fqn", "").trim().toUpperCase();
        if (!Pattern.compile("^[A-Z0-9_$#.]{1,200}$").matcher(f).matches()) throw new IllegalArgumentException("định danh tài sản không hợp lệ");
        return f;
    }

    // ------------------------------------------------------------------ usage in SQL Studio (90 days, counts only)
    private static final Map<String, Object[]> USAGE_CACHE = new java.util.concurrent.ConcurrentHashMap<>();

    /** how often the asset was queried in SQL Studio: totals and users with counts; the query texts are not returned */
    private static JSONObject usage(Connection c, String fqn) throws SQLException {
        if (USAGE_CACHE.size() > 500) USAGE_CACHE.clear();
        Object[] hit = USAGE_CACHE.get(fqn);
        if (hit != null && System.currentTimeMillis() - (Long) hit[0] < 10 * 60_000) return (JSONObject) hit[1];
        JSONArray users = new JSONArray();
        int total = 0;
        String last = "";
        try (PreparedStatement ps = c.prepareStatement("SELECT USER_NAME, COUNT(*), MAX(START_TIME), SUM(CASE WHEN STATUS = 'ERROR' THEN 1 ELSE 0 END)"
                + " FROM TBL_QUERY_EDITOR_LOG WHERE START_TIME > SYSDATE - 90 AND (DBMS_LOB.INSTR(QUERY_TEXT, ?) > 0 OR DBMS_LOB.INSTR(QUERY_TEXT, ?) > 0)"
                + " GROUP BY USER_NAME ORDER BY 2 DESC")) {
            ps.setString(1, fqn);
            ps.setString(2, fqn.toLowerCase());
            ps.setQueryTimeout(30);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    total += rs.getInt(2);
                    String t = ts(rs.getTimestamp(3));
                    if (t.compareTo(last) > 0) last = t;
                    if (users.length() < 12) users.put(new JSONObject().put("user", nz(rs.getString(1))).put("queries", rs.getInt(2)).put("last", t).put("errors", rs.getInt(4)));
                }
            }
        }
        JSONObject out = new JSONObject().put("days", 90).put("queries", total).put("users", users).put("last", last).put("at", ts(new Timestamp(System.currentTimeMillis())));
        USAGE_CACHE.put(fqn, new Object[]{System.currentTimeMillis(), out});
        return out;
    }

    // ------------------------------------------------------------------ lake asset: columns, lineage, relations, history
    private static JSONObject assetDetail(Connection c, String fqn) throws SQLException {
        if (!Pattern.compile("^[A-Z0-9_$#.]{1,200}$").matcher(fqn).matches()) throw new IllegalArgumentException("định danh tài sản không hợp lệ");
        JSONArray cols = new JSONArray();
        try (PreparedStatement ps = c.prepareStatement("SELECT COLUMN_NAME, MAX(DATA_TYPE), MAX(DATA_LENGTH), MAX(COLUMN_DESC), MAX(BUSINESS_TERM), MAX(DATA_TAG),"
                + " MAX(LABEL), MIN(COLUMN_ID) FROM DICT_COLUMNS001 WHERE UPPER(TARGET_TABLE) = ? GROUP BY COLUMN_NAME ORDER BY MIN(COLUMN_ID)")) {
            ps.setString(1, fqn);
            ps.setQueryTimeout(30);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    cols.put(new JSONObject().put("code", nz(rs.getString(1))).put("type", nz(rs.getString(2)) + (rs.getString(3) == null ? "" : "(" + rs.getString(3) + ")"))
                            .put("label", nz(rs.getString(4))).put("term", nz(rs.getString(5))).put("tag", nz(rs.getString(6))).put("classification", nz(rs.getString(7))));
                }
            }
        }
        if (cols.length() == 0) {                              // views and local tables: the database dictionary
            try (PreparedStatement ps = c.prepareStatement("SELECT c.COLUMN_NAME, c.DATA_TYPE || CASE WHEN c.DATA_TYPE LIKE '%CHAR%' THEN '(' || c.CHAR_LENGTH || ')' END,"
                    + " (SELECT MAX(FIELD_DESC) FROM ALLTB_DEF_ALLTABLES001 f WHERE f.TABLE_CODE = c.TABLE_NAME AND UPPER(f.FIELD_CODE) = c.COLUMN_NAME),"
                    + " (SELECT MAX(COMMENTS) FROM USER_COL_COMMENTS m WHERE m.TABLE_NAME = c.TABLE_NAME AND m.COLUMN_NAME = c.COLUMN_NAME)"
                    + " FROM USER_TAB_COLUMNS c WHERE c.TABLE_NAME = ? ORDER BY c.COLUMN_ID")) {
                ps.setString(1, fqn);
                try (ResultSet rs = ps.executeQuery()) {
                    while (rs.next()) {
                        cols.put(new JSONObject().put("code", rs.getString(1)).put("type", nz(rs.getString(2)))
                                .put("label", nz(rs.getString(3) != null ? rs.getString(3) : rs.getString(4))).put("term", "").put("tag", "").put("classification", ""));
                    }
                }
            }
        }
        JSONArray pii = new JSONArray();
        try (PreparedStatement ps = c.prepareStatement("SELECT COLUMN_NAME, MAX(PII_TAG), MAX(PII_SUBTYPE), MAX(RISK_LEVEL) FROM DS_PII_SCAN_RESULTS"
                + " WHERE UPPER(FQN) = ? GROUP BY COLUMN_NAME ORDER BY 1")) {
            ps.setString(1, fqn);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) pii.put(new JSONObject().put("column", rs.getString(1)).put("tag", nz(rs.getString(2))).put("subtype", nz(rs.getString(3))).put("risk", nz(rs.getString(4))));
            }
        }
        JSONArray uses = new JSONArray(), usedBy = new JSONArray();
        try (PreparedStatement ps = c.prepareStatement("SELECT 'U', UPPER(BANG_ID) FROM METADATA_VIEW_BANG WHERE UPPER(VIEW_ID) = ?"
                + " UNION SELECT 'U', UPPER(VIEW_ID_CHA) FROM METADATA_VIEW_DEPENDENCY WHERE UPPER(VIEW_ID_CON) = ? AND NVL(IS_ACTIVE, 1) = 1"
                + " UNION SELECT 'B', UPPER(VIEW_ID) FROM METADATA_VIEW_BANG WHERE UPPER(BANG_ID) = ?"
                + " UNION SELECT 'B', UPPER(VIEW_ID_CON) FROM METADATA_VIEW_DEPENDENCY WHERE UPPER(VIEW_ID_CHA) = ? AND NVL(IS_ACTIVE, 1) = 1")) {
            for (int i = 1; i <= 4; i++) ps.setString(i, fqn);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    if (rs.getString(2) == null) continue;
                    JSONObject d = new JSONObject().put("name", rs.getString(2)).put("type", "VIEW");
                    if ("U".equals(rs.getString(1))) uses.put(d); else usedBy.put(d);
                }
            }
        }
        JSONArray hist = new JSONArray();
        try (PreparedStatement ps = c.prepareStatement("SELECT MYID, CR_TITLE, CR_DETAIL, REQUESTER_ID, REQUESTED_AT, CR_STATUS, DS_REVIEWER, DS_REVIEWED_AT"
                + " FROM DICT_CHANGE_REQUEST WHERE TARGET_TABLE = 'DG_ASSET' AND TARGET_OBJECT_ID = ? ORDER BY MYID DESC FETCH FIRST 30 ROWS ONLY")) {
            ps.setString(1, fqn);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    hist.put(new JSONObject().put("id", rs.getLong(1)).put("title", nz(rs.getString(2))).put("reason", nz(rs.getString(3)))
                            .put("requester", nz(rs.getString(4))).put("requestedAt", ts(rs.getTimestamp(5))).put("status", nz(rs.getString(6)))
                            .put("reviewer", nz(rs.getString(7))).put("reviewedAt", ts(rs.getTimestamp(8))));
                }
            }
        }
        // data quality: the rules defined for the table and the latest check per field
        JSONArray rules = new JSONArray();
        try (PreparedStatement ps = c.prepareStatement("SELECT MA_RULE, TEN_TRUONG, CHIEU_CL_VI, TEN_LOAI_RULE_VI, RULE_NGHIEP_VU, MUC_DO_NGHIEM_TRONG, TRANG_THAI"
                + " FROM DS_DQ_TECHNICAL_RULE WHERE UPPER(TEN_BANG) = ? ORDER BY TEN_TRUONG, MA_RULE FETCH FIRST 200 ROWS ONLY")) {
            ps.setString(1, fqn);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    rules.put(new JSONObject().put("code", nz(rs.getString(1))).put("field", nz(rs.getString(2))).put("dimension", nz(rs.getString(3)))
                            .put("type", nz(rs.getString(4))).put("rule", clip(rs.getString(5), 400)).put("severity", nz(rs.getString(6)))
                            .put("active", !"0".equals(rs.getString(7)) && !"N".equalsIgnoreCase(rs.getString(7))));
                }
            }
        }
        JSONArray checks = new JSONArray();
        try (PreparedStatement ps = c.prepareStatement("SELECT FIELD_NAME, QUALITY_DIMENSION, RULE_TYPE, TOTAL_RECORDS, INVALID_RECORDS, VALID_RATE_PCT, CHECK_DATE"
                + " FROM (SELECT d.*, ROW_NUMBER() OVER (PARTITION BY FIELD_NAME, RULE_TYPE ORDER BY CHECK_DATE DESC) rn FROM DS_DQ_SUMMARY d"
                + " WHERE UPPER(TABLE_NAME) = ?) WHERE rn = 1 ORDER BY VALID_RATE_PCT NULLS LAST FETCH FIRST 100 ROWS ONLY")) {
            ps.setString(1, fqn);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    long tot = rs.getLong(4), bad = rs.getLong(5);
                    double pct = rs.getDouble(6);
                    boolean noPct = rs.wasNull();
                    checks.put(new JSONObject().put("field", nz(rs.getString(1))).put("dimension", nz(rs.getString(2))).put("type", nz(rs.getString(3)))
                            .put("total", tot).put("invalid", bad).put("validPct", noPct ? JSONObject.NULL : pct).put("at", ts(rs.getTimestamp(7))));
                }
            }
        }
        return new JSONObject().put("columns", cols).put("pii", pii).put("uses", uses).put("usedBy", usedBy).put("history", hist)
                .put("relations", relations(c, fqn)).put("quality", new JSONObject().put("rules", rules).put("checks", checks));
    }

    /** join keys recorded for KPI views (TBL_KPI_KEY_COLUMN_JOIN) and foreign keys: the useful part of an ERD, per table */
    static JSONArray relations(Connection c, String table) throws SQLException {
        JSONArray out = new JSONArray();
        try (PreparedStatement ps = c.prepareStatement("SELECT UPPER(TABLE_FROM), UPPER(FIELD_FROM), UPPER(TABLE_TO), UPPER(FIELD_TO), COUNT(*)"
                + " FROM TBL_KPI_KEY_COLUMN_JOIN WHERE UPPER(TABLE_FROM) = ? OR UPPER(TABLE_TO) = ?"
                + " GROUP BY UPPER(TABLE_FROM), UPPER(FIELD_FROM), UPPER(TABLE_TO), UPPER(FIELD_TO) ORDER BY 5 DESC FETCH FIRST 40 ROWS ONLY")) {
            ps.setString(1, table);
            ps.setString(2, table);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    boolean outgoing = table.equals(rs.getString(1));
                    out.put(new JSONObject().put("other", outgoing ? rs.getString(3) : rs.getString(1)).put("myField", outgoing ? rs.getString(2) : rs.getString(4))
                            .put("otherField", outgoing ? rs.getString(4) : rs.getString(2)).put("uses", rs.getInt(5)).put("kind", "join"));
                }
            }
        }
        try (PreparedStatement ps = c.prepareStatement("SELECT r.TABLE_NAME, rc.COLUMN_NAME, p.TABLE_NAME, pc.COLUMN_NAME FROM USER_CONSTRAINTS r"
                + " JOIN USER_CONSTRAINTS p ON p.CONSTRAINT_NAME = r.R_CONSTRAINT_NAME JOIN USER_CONS_COLUMNS rc ON rc.CONSTRAINT_NAME = r.CONSTRAINT_NAME"
                + " JOIN USER_CONS_COLUMNS pc ON pc.CONSTRAINT_NAME = p.CONSTRAINT_NAME AND pc.POSITION = rc.POSITION"
                + " WHERE r.CONSTRAINT_TYPE = 'R' AND (r.TABLE_NAME = ? OR p.TABLE_NAME = ?)")) {
            ps.setString(1, table);
            ps.setString(2, table);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    boolean outgoing = table.equals(rs.getString(1));
                    out.put(new JSONObject().put("other", outgoing ? rs.getString(3) : rs.getString(1)).put("myField", outgoing ? rs.getString(2) : rs.getString(4))
                            .put("otherField", outgoing ? rs.getString(4) : rs.getString(2)).put("uses", 0).put("kind", "fk"));
                }
            }
        }
        return out;
    }

    // ------------------------------------------------------------------ suggestions (rule based, nothing leaves the server)
    private static JSONObject suggest(Connection c, String fqn) throws SQLException {
        if (!Pattern.compile("^[A-Z0-9_$#.]{1,200}$").matcher(fqn).matches()) throw new IllegalArgumentException("định danh tài sản không hợp lệ");
        JSONObject card = null;
        for (JSONObject r : GovernanceService.scorecard(c)) if (fqn.equals(r.optString("ASSET_FQN"))) card = r;
        JSONObject out = new JSONObject();
        List<String> colNames = new ArrayList<>();
        List<String> colDesc = new ArrayList<>();
        try (PreparedStatement ps = c.prepareStatement("SELECT COLUMN_NAME, MAX(COLUMN_DESC) FROM DICT_COLUMNS001 WHERE UPPER(TARGET_TABLE) = ? GROUP BY COLUMN_NAME"
                + " UNION SELECT FIELD_CODE, MAX(FIELD_DESC) FROM ALLTB_DEF_ALLTABLES001 WHERE TABLE_CODE = ? GROUP BY FIELD_CODE")) {
            ps.setString(1, fqn);
            ps.setString(2, fqn);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next() && colNames.size() < 400) {
                    colNames.add(nz(rs.getString(1)).toUpperCase());
                    if (rs.getString(2) != null && !rs.getString(2).trim().isEmpty()) colDesc.add(rs.getString(2).trim());
                }
            }
        }
        // description draft
        if (card != null) {
            String hint = card.optString("DESCRIPTION_HINT");
            if (card.optString("DESCRIPTION").isEmpty() && !hint.isEmpty()) {
                out.put("description", hint).put("descriptionSource", "Mô tả có sẵn trong sổ đăng ký cũ");
            } else if (card.optString("DESCRIPTION").isEmpty()) {
                String sys = card.optString("SOURCE_SYSTEM"), sch = card.optString("SOURCE_SCHEMA"), obj = card.optString("SOURCE_OBJECT");
                StringBuilder d = new StringBuilder(card.optString("ASSET_TYPE").equals("VIEW") ? "View " : "Bảng ");
                d.append(obj.isEmpty() ? fqn : obj);
                if (!sys.isEmpty()) d.append(" của hệ thống ").append(sys);
                if (!sch.isEmpty()) d.append(" (schema ").append(sch).append(")");
                if (!colDesc.isEmpty()) d.append(". Thông tin chính: ").append(String.join(", ", colDesc.subList(0, Math.min(6, colDesc.size())))).append(".");
                out.put("description", d.toString()).put("descriptionSource", "Ghép từ tên hệ thống và mô tả cột");
            }
            if (!card.optString("PII_SUGGESTED").isEmpty() && card.optString("PERSONAL_DATA").isEmpty()) {
                out.put("personalData", card.optString("PII_SUGGESTED")).put("personalDataSource", card.optInt("PII_COLUMNS") + " cột do máy quét phát hiện");
            }
        }
        // glossary terms whose words appear in the column / table names
        Set<String> tokens = new LinkedHashSet<>();
        for (String s : colNames) for (String t : s.split("[_\\s]+")) if (t.length() >= 3) tokens.add(t);
        for (String t : fqn.split("[_.]+")) if (t.length() >= 3) tokens.add(t);
        List<JSONObject> scored = new ArrayList<>();
        for (JSONObject g : glossaryAll(c)) {
            String code = g.optString("kpi").toUpperCase() + " " + g.optString("code").toUpperCase();
            String name = GovernanceService.fold(g.optString("name")).toUpperCase();
            int s = 0;
            for (String t : tokens) {
                if (code.contains(t)) s += 2;
                else if (name.contains(GovernanceService.fold(t).toUpperCase())) s += 1;
            }
            if (s >= 3) scored.add(new JSONObject().put("code", g.optString("code")).put("name", g.optString("name")).put("score", s));
        }
        scored.sort((a, b) -> Integer.compare(b.getInt("score"), a.getInt("score")));
        JSONArray terms = new JSONArray();
        for (int i = 0; i < scored.size() && i < 6; i++) terms.put(scored.get(i));
        return out.put("terms", terms).put("fqn", fqn).put("ai", AiAssist.enabled());
    }

    private static String table(JSONObject req) {
        String t = req.optString("table", "").trim().toUpperCase();
        if (!IDENT.matcher(t).matches()) throw new IllegalArgumentException("tên bảng không hợp lệ: " + t);
        return t;
    }

    private static boolean isAdmin(String role) {
        return "ADMIN".equalsIgnoreCase(role);
    }

    /** the role's menu rows for a table (table name or view name); empty = not visible to the role */
    private static Map<String, String> menuOf(Connection c, String role, String table) throws SQLException {
        Map<String, String> m = new HashMap<>();
        String sql = "SELECT m.MENU_CODE, m.MENU_DESC_VN, UPPER(m.MENU_TABLE_NAME), UPPER(m.MENU_VIEW_NAME), p.MENU_DESC_VN"
                + " FROM VWSEC_ONLYROLE_MENU m LEFT JOIN VWSEC_ONLYROLE_MENU p ON p.ROLE_CODE = m.ROLE_CODE AND p.MENU_ID = m.PARENT_ID"
                + " WHERE m.MENU_ACTION_TYPE = 'TABLE' AND (UPPER(m.MENU_TABLE_NAME) = ? OR UPPER(m.MENU_VIEW_NAME) = ?)"
                + (isAdmin(role) ? "" : " AND m.ROLE_CODE = ?") + " ORDER BY m.MENU_SEQ FETCH FIRST 1 ROWS ONLY";
        try (PreparedStatement ps = c.prepareStatement(sql)) {
            ps.setString(1, table);
            ps.setString(2, table);
            if (!isAdmin(role)) ps.setString(3, role);
            try (ResultSet rs = ps.executeQuery()) {
                if (rs.next()) {
                    m.put("code", rs.getString(1));
                    m.put("label", rs.getString(2));
                    m.put("table", rs.getString(3));
                    m.put("view", rs.getString(4));
                    m.put("group", rs.getString(5));
                }
            }
        }
        return m;
    }

    // ------------------------------------------------------------------ catalog (Khám phá)
    private static JSONObject catalog(Connection c, String role) throws SQLException {
        JSONArray items = new JSONArray();
        Map<String, Integer> pending = new HashMap<>();
        Map<String, String> lastChange = new HashMap<>();
        try (PreparedStatement ps = c.prepareStatement("SELECT TARGET_TABLE, SUM(CASE WHEN CR_STATUS = 'PENDING' THEN 1 ELSE 0 END),"
                + " MAX(NVL(APPLIED_AT, REQUESTED_AT)) FROM DICT_CHANGE_REQUEST WHERE TARGET_OBJECT_TYPE = 'TABLE_DATA' GROUP BY TARGET_TABLE");
             ResultSet rs = ps.executeQuery()) {
            while (rs.next()) {
                pending.put(rs.getString(1), rs.getInt(2));
                lastChange.put(rs.getString(1), ts(rs.getTimestamp(3)));
            }
        }
        String sql = "SELECT m.MENU_CODE, m.MENU_DESC_VN, UPPER(m.MENU_TABLE_NAME) T, UPPER(m.MENU_VIEW_NAME) V, p.MENU_DESC_VN G,"
                + " t.NUM_ROWS, o.LAST_DDL_TIME, d.TABLE_DESC_VN"
                + " FROM VWSEC_ONLYROLE_MENU m"
                + " LEFT JOIN VWSEC_ONLYROLE_MENU p ON p.ROLE_CODE = m.ROLE_CODE AND p.MENU_ID = m.PARENT_ID"
                + " LEFT JOIN USER_TABLES t ON t.TABLE_NAME = UPPER(m.MENU_TABLE_NAME)"
                + " LEFT JOIN USER_OBJECTS o ON o.OBJECT_NAME = UPPER(m.MENU_TABLE_NAME) AND o.OBJECT_TYPE = 'TABLE'"
                + " LEFT JOIN (SELECT UPPER(TABLE_CODE) TC, MAX(TABLE_DESC_VN) TABLE_DESC_VN FROM ALLTB_DEF_TABLEMAP GROUP BY UPPER(TABLE_CODE)) d"
                + "   ON d.TC = UPPER(m.MENU_TABLE_NAME)"
                + " WHERE m.ROLE_CODE = ? AND m.MENU_ACTION_TYPE = 'TABLE' AND m.MENU_TABLE_NAME IS NOT NULL ORDER BY p.MENU_SEQ, m.MENU_SEQ";
        Set<String> seen = new LinkedHashSet<>();
        Map<String, Integer> groups = new LinkedHashMap<>();
        try (PreparedStatement ps = c.prepareStatement(sql)) {
            ps.setString(1, role);
            ps.setQueryTimeout(30);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    String t = rs.getString("T");
                    if (t == null || !seen.add(t)) continue;
                    GovernanceService.Gate g = GovernanceService.gateFor(t);
                    String grp = nz(rs.getString("G"));
                    groups.merge(grp.isEmpty() ? "Khác" : grp, 1, Integer::sum);
                    JSONObject o = new JSONObject();
                    o.put("code", nz(rs.getString(1)));
                    o.put("label", nz(rs.getString(2)));
                    o.put("table", t);
                    o.put("view", nz(rs.getString("V")));
                    o.put("group", grp.isEmpty() ? "Khác" : grp);
                    long n = rs.getLong("NUM_ROWS");
                    o.put("rows", rs.wasNull() ? JSONObject.NULL : n);
                    o.put("ddl", ts(rs.getTimestamp("LAST_DDL_TIME")));
                    o.put("description", nz(rs.getString("TABLE_DESC_VN")));
                    o.put("gated", g != null && g.enabled);
                    o.put("checkers", g == null ? "" : String.join(", ", g.checkerRoles));
                    o.put("adminOnly", g != null && g.enabled && g.checkerRoles.size() == 1 && g.checkerRoles.contains("ADMIN"));
                    o.put("pending", pending.getOrDefault(t, 0));
                    o.put("lastChange", lastChange.getOrDefault(t, ""));
                    o.put("sensitive", t.startsWith("SEC") || t.contains("USER"));
                    items.put(o);
                }
            }
        }
        JSONArray g = new JSONArray();
        groups.forEach((k, v) -> g.put(new JSONObject().put("name", k).put("count", v)));
        return new JSONObject().put("items", items).put("groups", g);
    }

    // ------------------------------------------------------------------ one table (Trang toàn cảnh)
    private static JSONObject table(Connection c, String user, String role, String table) throws SQLException {
        Map<String, String> menu = menuOf(c, role, table);
        if (menu.isEmpty() && !isAdmin(role)) throw new SecurityException("bảng " + table + " không có trong danh mục của vai trò " + role);
        String base = menu.getOrDefault("table", table);
        JSONObject o = new JSONObject();
        o.put("table", base);
        o.put("view", nz(menu.get("view")));
        o.put("code", nz(menu.get("code")));
        o.put("label", menu.getOrDefault("label", base));
        o.put("group", nz(menu.get("group")));
        try (PreparedStatement ps = c.prepareStatement("SELECT t.NUM_ROWS, t.LAST_ANALYZED, o.CREATED, o.LAST_DDL_TIME,"
                + " (SELECT MAX(TABLE_DESC_VN) FROM ALLTB_DEF_TABLEMAP WHERE UPPER(TABLE_CODE) = ?),"
                + " (SELECT COMMENTS FROM USER_TAB_COMMENTS WHERE TABLE_NAME = ?)"
                + " FROM USER_OBJECTS o LEFT JOIN USER_TABLES t ON t.TABLE_NAME = o.OBJECT_NAME WHERE o.OBJECT_NAME = ? AND o.OBJECT_TYPE IN ('TABLE','VIEW')")) {
            ps.setString(1, base);
            ps.setString(2, base);
            ps.setString(3, base);
            try (ResultSet rs = ps.executeQuery()) {
                if (rs.next()) {
                    long n = rs.getLong(1);
                    o.put("rows", rs.wasNull() ? JSONObject.NULL : n);
                    o.put("analyzed", ts(rs.getTimestamp(2)));
                    o.put("created", ts(rs.getTimestamp(3)));
                    o.put("ddl", ts(rs.getTimestamp(4)));
                    String d = rs.getString(5);
                    o.put("description", nz(d != null ? d : rs.getString(6)));
                }
            }
        }
        // columns as the role sees them in the grid
        JSONArray cols = new JSONArray();
        for (Map<String, String> col : visibleColumns(c, role, base, nz(menu.get("view")))) {
            JSONObject x = new JSONObject();
            col.forEach(x::put);
            cols.put(x);
        }
        o.put("columns", cols);
        // who uses it / what it is built from
        o.put("usedBy", deps(c, "SELECT NAME, TYPE FROM USER_DEPENDENCIES WHERE REFERENCED_NAME = ? AND REFERENCED_TYPE IN ('TABLE','VIEW')"
                + " AND NAME <> ? ORDER BY CASE TYPE WHEN 'VIEW' THEN 0 ELSE 1 END, NAME", base));
        String v = nz(menu.get("view"));
        o.put("uses", deps(c, "SELECT REFERENCED_NAME, REFERENCED_TYPE FROM USER_DEPENDENCIES WHERE NAME = ? AND REFERENCED_TYPE IN ('TABLE','VIEW')"
                + " AND REFERENCED_NAME <> ? ORDER BY REFERENCED_NAME", v.isEmpty() || v.equals(base) ? base : v));
        // governance
        GovernanceService.Gate g = GovernanceService.gateFor(base);
        o.put("gated", g != null && g.enabled);
        o.put("checkers", g == null ? "" : String.join(", ", g.checkerRoles));
        o.put("gateSource", g == null ? "none" : g.byDefault ? "default" : "explicit");
        JSONArray hist = new JSONArray();
        int pendingCount = 0;
        try (PreparedStatement ps = c.prepareStatement("SELECT MYID, CR_ACTION, CR_TITLE, CR_DETAIL, REQUESTER_ID, REQUESTED_AT, CR_STATUS,"
                + " DS_REVIEWER, DS_REVIEWED_AT, ROW_COUNT FROM DICT_CHANGE_REQUEST WHERE TARGET_OBJECT_TYPE = 'TABLE_DATA' AND TARGET_TABLE = ?"
                + " ORDER BY NVL(DS_REVIEWED_AT, REQUESTED_AT) DESC FETCH FIRST 30 ROWS ONLY")) {
            ps.setString(1, base);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    if ("PENDING".equals(rs.getString(7))) pendingCount++;
                    hist.put(new JSONObject().put("id", rs.getLong(1)).put("action", nz(rs.getString(2))).put("title", nz(rs.getString(3)))
                            .put("reason", nz(rs.getString(4))).put("requester", nz(rs.getString(5))).put("requestedAt", ts(rs.getTimestamp(6)))
                            .put("status", nz(rs.getString(7))).put("reviewer", nz(rs.getString(8))).put("reviewedAt", ts(rs.getTimestamp(9)))
                            .put("rows", rs.getInt(10)));
                }
            }
        }
        o.put("history", hist);
        o.put("relations", relations(c, base));
        o.put("pending", pendingCount);
        o.put("canEdit", !menu.isEmpty() || isAdmin(role));
        return o;
    }

    private static JSONArray deps(Connection c, String sql, String name) throws SQLException {
        JSONArray a = new JSONArray();
        try (PreparedStatement ps = c.prepareStatement(sql)) {
            ps.setString(1, name);
            ps.setString(2, name);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next() && a.length() < 200) a.put(new JSONObject().put("name", rs.getString(1)).put("type", rs.getString(2)));
            }
        }
        return a;
    }

    /** grid metadata of the role (VWSEC_ONLYROLE_MENUFIELDS), hidden fields removed; falls back to the dictionary for ADMIN */
    private static List<Map<String, String>> visibleColumns(Connection c, String role, String table, String view) throws SQLException {
        List<Map<String, String>> out = new ArrayList<>();
        Set<String> real = new LinkedHashSet<>();
        String src = view.isEmpty() ? table : view;
        try (PreparedStatement ps = c.prepareStatement("SELECT COLUMN_NAME FROM USER_TAB_COLUMNS WHERE TABLE_NAME = ? ORDER BY COLUMN_ID")) {
            ps.setString(1, src);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) real.add(rs.getString(1));
            }
        }
        String sql = "SELECT FIELD_CODE, MAX(FIELD_DESC), MAX(DATA_TYPE), MAX(DATA_LENGTH), MAX(MYKEY), MAX(REQUIRED), MAX(MYHIDE), MAX(LOV_TABLE), MIN(SEQ), MAX(MYREADONLY)"
                + " FROM " + (isAdmin(role) ? "ALLTB_DEF_ALLTABLES001 WHERE" : "VWSEC_ONLYROLE_MENUFIELDS WHERE ROLE_CODE = ? AND")
                + " UPPER(TABLE_CODE) IN (?, ?) GROUP BY FIELD_CODE ORDER BY MIN(SEQ)";
        try (PreparedStatement ps = c.prepareStatement(sql)) {
            int i = 1;
            if (!isAdmin(role)) ps.setString(i++, role);
            ps.setString(i++, table);
            ps.setString(i, src);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    String code = rs.getString(1) == null ? "" : rs.getString(1).toUpperCase();
                    if (!real.contains(code) || "Y".equals(rs.getString(7))) continue;
                    Map<String, String> m = new LinkedHashMap<>();
                    m.put("code", code);
                    m.put("label", nz(rs.getString(2)));
                    m.put("type", nz(rs.getString(3)) + (rs.getString(4) == null ? "" : "(" + rs.getString(4) + ")"));
                    m.put("key", "Y".equals(rs.getString(5)) || "1".equals(rs.getString(5)) ? "Y" : "");
                    m.put("required", "Y".equals(rs.getString(6)) ? "Y" : "");
                    m.put("lov", nz(rs.getString(8)));
                    m.put("readonly", "Y".equals(rs.getString(10)) ? "Y" : "");
                    m.put("sensitive", SECRET_COL.matcher(code).matches() ? "secret" : PII_COL.matcher(code).matches() ? "pii" : "");
                    out.add(m);
                }
            }
        }
        if (out.isEmpty() && isAdmin(role)) {                  // no grid metadata: the dictionary columns
            for (String code : real) {
                Map<String, String> m = new LinkedHashMap<>();
                m.put("code", code);
                m.put("label", code.toLowerCase().replace('_', ' '));
                m.put("type", "");
                m.put("key", "");
                m.put("required", "");
                m.put("lov", "");
                m.put("readonly", "");
                m.put("sensitive", SECRET_COL.matcher(code).matches() ? "secret" : PII_COL.matcher(code).matches() ? "pii" : "");
                out.add(m);
            }
        }
        return out;
    }

    // ------------------------------------------------------------------ read-only preview
    private static JSONObject preview(Connection c, String role, String table) throws SQLException {
        Map<String, String> menu = menuOf(c, role, table);
        if (menu.isEmpty() && !isAdmin(role)) throw new SecurityException("bảng " + table + " không có trong danh mục của vai trò " + role);
        String base = menu.getOrDefault("table", table);
        String view = nz(menu.get("view"));
        String src = view.isEmpty() ? base : view;
        List<Map<String, String>> cols = visibleColumns(c, role, base, view);
        if (cols.isEmpty()) throw new IllegalStateException("không có cột nào được phép xem");
        StringBuilder sel = new StringBuilder();
        for (Map<String, String> col : cols) {
            if (sel.length() > 0) sel.append(", ");
            sel.append('"').append(col.get("code")).append('"');      // names come from USER_TAB_COLUMNS
        }
        JSONArray rows = new JSONArray();
        try (PreparedStatement ps = c.prepareStatement("SELECT " + sel + " FROM \"" + src + "\" FETCH FIRST " + PREVIEW_ROWS + " ROWS ONLY")) {
            ps.setQueryTimeout(30);
            try (ResultSet rs = ps.executeQuery()) {
                ResultSetMetaData md = rs.getMetaData();
                while (rs.next()) {
                    JSONArray r = new JSONArray();
                    for (int i = 1; i <= md.getColumnCount(); i++) {
                        String sens = cols.get(i - 1).get("sensitive");
                        String v;
                        try { v = rs.getString(i); } catch (SQLException e) { v = "(không đọc được)"; }
                        if (v != null && !sens.isEmpty()) v = "••••••";
                        r.put(v == null ? JSONObject.NULL : (v.length() > 200 ? v.substring(0, 200) + "…" : v));
                    }
                    rows.put(r);
                }
            }
        }
        JSONArray c2 = new JSONArray();
        for (Map<String, String> col : cols) c2.put(new JSONObject().put("code", col.get("code")).put("label", col.get("label")).put("masked", !col.get("sensitive").isEmpty()));
        Long total = null;
        try (PreparedStatement ps = c.prepareStatement("SELECT NUM_ROWS FROM USER_TABLES WHERE TABLE_NAME = ?")) {
            ps.setString(1, base);
            try (ResultSet rs = ps.executeQuery()) {
                if (rs.next()) { long n = rs.getLong(1); if (!rs.wasNull()) total = n; }
            }
        }
        return new JSONObject().put("columns", c2).put("rows", rows).put("total", total == null ? JSONObject.NULL : total).put("limit", PREVIEW_ROWS);
    }

    // ------------------------------------------------------------------ glossary (Thuật ngữ)
    private static JSONObject glossary(Connection c, String q, String status, int page) throws SQLException {
        StringBuilder where = new StringBuilder(" WHERE 1 = 1");
        List<String> args = new ArrayList<>();
        String term = q == null ? "" : q.trim().toUpperCase();
        if (!term.isEmpty()) {
            String like = "%" + (term.length() > 100 ? term.substring(0, 100) : term).replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%";
            where.append(" AND (UPPER(GLOSSARY_NAME) LIKE ? ESCAPE '\\' OR UPPER(GLOSSARY_CODE) LIKE ? ESCAPE '\\' OR UPPER(GLOSSARY_DESC) LIKE ? ESCAPE '\\'"
                    + " OR UPPER(KPI_CODE) LIKE ? ESCAPE '\\')");
            for (int i = 0; i < 4; i++) args.add(like);
        }
        if (!status.isEmpty()) {
            if (!status.matches("^[A-Z_]{1,30}$")) throw new IllegalArgumentException("trạng thái không hợp lệ");
            where.append(" AND MYSTATUS = ?");
            args.add(status);
        }
        int p = Math.max(0, page);
        JSONArray items = new JSONArray();
        int total = 0;
        try (PreparedStatement ps = c.prepareStatement("SELECT GLOSSARY_CODE, GLOSSARY_NAME, GLOSSARY_DESC, MYSTATUS, BUSINESS_STEWARD, DATA_OWNER,"
                + " KPI_CODE, GLOSSARY_FORMULA, GLOSSARY_TYPE, BUSINESS_CONTEXT, COUNT(*) OVER () N FROM TBL_BUSINESS_GLOSSARY" + where
                + " ORDER BY GLOSSARY_NAME OFFSET ? ROWS FETCH NEXT 60 ROWS ONLY")) {
            int i = 1;
            for (String a : args) ps.setString(i++, a);
            ps.setInt(i, p * 60);
            ps.setQueryTimeout(30);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    total = rs.getInt("N");
                    items.put(new JSONObject().put("code", nz(rs.getString(1))).put("name", nz(rs.getString(2))).put("desc", clip(rs.getString(3), 600))
                            .put("status", nz(rs.getString(4))).put("steward", nz(rs.getString(5))).put("owner", nz(rs.getString(6)))
                            .put("kpi", nz(rs.getString(7))).put("formula", clip(rs.getString(8), 400)).put("type", nz(rs.getString(9)))
                            .put("context", clip(rs.getString(10), 300)));
                }
            }
        }
        JSONArray counts = new JSONArray();
        try (PreparedStatement ps = c.prepareStatement("SELECT NVL(MYSTATUS, '-'), COUNT(*) FROM TBL_BUSINESS_GLOSSARY GROUP BY MYSTATUS ORDER BY 2 DESC");
             ResultSet rs = ps.executeQuery()) {
            while (rs.next()) counts.put(new JSONObject().put("status", rs.getString(1)).put("count", rs.getInt(2)));
        }
        return new JSONObject().put("items", items).put("total", total).put("page", p).put("pageSize", 60).put("statuses", counts);
    }

    // ------------------------------------------------------------------ role x capability matrix (Quản trị)
    private static JSONObject access(Connection c, String role) throws SQLException {
        Map<String, int[]> roles = new LinkedHashMap<>();
        try (PreparedStatement ps = c.prepareStatement("SELECT ROLE_CODE, COUNT(*) FROM SECTB_USER_DEF WHERE ROLE_CODE IS NOT NULL"
                + " AND NVL(UPPER(USER_STATUS), 'ENABLE') <> 'DISABLE' GROUP BY ROLE_CODE ORDER BY 2 DESC");
             ResultSet rs = ps.executeQuery()) {
            while (rs.next()) roles.put(rs.getString(1).toUpperCase(), new int[]{rs.getInt(2), 0});
        }
        try (PreparedStatement ps = c.prepareStatement("SELECT ROLE_CODE, COUNT(DISTINCT TABLE_CODE) FROM VWSEC_ONLYROLE_MENUTABLES GROUP BY ROLE_CODE");
             ResultSet rs = ps.executeQuery()) {
            while (rs.next()) {
                int[] v = roles.get(rs.getString(1).toUpperCase());
                if (v != null) v[1] = rs.getInt(2);
            }
        }
        Set<String> checkers = new LinkedHashSet<>();
        for (String r : GovernanceService.setting("DEFAULT_CHECKERS", "ADMIN").split(",")) if (!r.trim().isEmpty()) checkers.add(r.trim().toUpperCase());
        Set<String> deTier = new LinkedHashSet<>(java.util.Arrays.asList("ADMIN", "VNPT_DE", "DE", "VNPT_EXTRACTOR", "VNPT_IT_JOB", "VNPT_PARAM_ADMIN"));
        Set<String> daTier = new LinkedHashSet<>(java.util.Arrays.asList("VNPT_PARAM", "VNPT_DA", "VNPT_DA_PARAM", "VNPT_STEWARD", "VNPT_ADMIN", "VNPT_USE_EDITOR"));
        JSONArray cols = new JSONArray();
        for (Map.Entry<String, int[]> e : roles.entrySet()) {
            String r = e.getKey();
            boolean hasTables = e.getValue()[1] > 0 || "ADMIN".equals(r);
            JSONObject o = new JSONObject();
            o.put("role", r);
            o.put("users", e.getValue()[0]);
            o.put("tables", e.getValue()[1]);
            o.put("view", hasTables);
            o.put("propose", hasTables);
            o.put("approve", checkers.contains(r) || "ADMIN".equals(r));
            o.put("approvePermissions", "ADMIN".equals(r));
            o.put("studioRun", deTier.contains(r));
            o.put("studioPreview", deTier.contains(r) || daTier.contains(r));
            o.put("admin", "ADMIN".equals(r));
            cols.put(o);
        }
        return new JSONObject().put("roles", cols).put("defaultGate", GovernanceService.defaultGateOn())
                .put("authzMode", GovernanceService.setting("AUTHZ_MODE", "LOG").toUpperCase()).put("isAdmin", isAdmin(role));
    }

    private static String nz(String s) {
        return s == null ? "" : s;
    }

    private static String clip(String s, int n) {
        if (s == null) return "";
        return s.length() <= n ? s : s.substring(0, n) + "…";
    }

    private static String ts(Timestamp t) {
        return t == null ? "" : t.toLocalDateTime().toString().replace('T', ' ');
    }
}
