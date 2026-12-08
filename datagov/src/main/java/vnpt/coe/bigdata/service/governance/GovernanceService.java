package vnpt.coe.bigdata.service.governance;

import io.lettuce.core.api.sync.RedisCommands;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.json.JSONArray;
import org.json.JSONObject;
import vnpt.coe.bigdata.database.ConnPoolHikari;
import vnpt.coe.bigdata.service.MultiRun;

import java.io.StringReader;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.ResultSetMetaData;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * DataGov maker/checker (2026-11-20).
 *
 * <p>A save (INSERT/UPDATE/DELETE/UPLOAD) on a table listed and enabled in DG_APPROVAL_GATE is not executed: the
 * original SubToDB message is stored in DICT_CHANGE_REQUEST (status PENDING) with a field-level diff. A user whose
 * role is one of the gate's CHECKER_ROLES (and who is not the maker, unless ALLOW_SELF='Y') approves it; the stored
 * message is then replayed through {@link MultiRun#fnPub2DB} exactly like a normal save, so every post-save hook
 * runs, and the request ends APPLIED or FAILED with the handler's answer kept in APPLY_RESULT.
 *
 * <p>Identity: the user comes from UserHeader.User, which index.js sets from the authenticated socket; roles are
 * read from SECTB_USER_DEF, never taken from the client. The "approved replay" marker is a ThreadLocal set only by
 * {@link #decide}, so no client message can skip the gate.
 */
public final class GovernanceService {
    private static final Logger LOGGER = LogManager.getLogger(GovernanceService.class);
    public static final Set<String> WRITE_ACTIONS = Collections.unmodifiableSet(new HashSet<>(Arrays.asList("INSERT", "UPDATE", "DELETE", "UPLOAD")));
    private static final Pattern IDENT = Pattern.compile("^[A-Za-z0-9_$#]{1,128}(\\.[A-Za-z0-9_$#]{1,128})?$");
    private static final long GATE_TTL_MS = 15_000;
    private static final int MAX_DIFF_ROWS = 300;
    private static final int MAX_VALUE_LEN = 2000;
    private static final String DEFAULT_CHECKERS = "ADMIN";

    /** set by decide() around the replay; read by MultiRun.fnPub2DB */
    private static final ThreadLocal<Long> REPLAY_ID = new ThreadLocal<>();
    private static final ThreadLocal<String> REPLAY_RESULT = new ThreadLocal<>();
    /** set around a direct (ungated) asset save so its CRUD answer can be checked; does NOT bypass any gate */
    private static final ThreadLocal<Boolean> CAPTURE = new ThreadLocal<>();

    // ------------------------------------------------------------------ asset profile (DG_ASSET, 02_asset_profile.sql)
    public static final String ASSET_TABLE = "DG_ASSET";
    private static final Pattern FQN = Pattern.compile("^[A-Za-z0-9_$#.]{1,200}$");
    private static final Map<String, Integer> ASSET_TEXT = new LinkedHashMap<>();
    private static final Map<String, Set<String>> ASSET_ENUM = new LinkedHashMap<>();
    private static final Set<String> ASSET_PEOPLE = new LinkedHashSet<>(Arrays.asList("DATA_OWNER", "DATA_STEWARD", "TECH_OWNER"));
    /** what a card needs before it may be PUBLISHED (certified) */
    private static final List<String> PUBLISH_REQUIRES = Arrays.asList("DESCRIPTION", "DATA_OWNER", "DATA_STEWARD", "DOMAIN_CODE",
            "DATA_CATEGORY", "PERSONAL_DATA", "ACCESS_LEVEL");
    private static final Map<String, String> ASSET_LABELS = new LinkedHashMap<>();
    static {
        ASSET_TEXT.put("DISPLAY_NAME", 500);
        ASSET_TEXT.put("DESCRIPTION", 4000);
        ASSET_TEXT.put("UPDATE_FREQUENCY", 100);
        ASSET_TEXT.put("RETENTION", 200);
        ASSET_TEXT.put("TAGS", 1000);
        ASSET_ENUM.put("DATA_CATEGORY", new LinkedHashSet<>(Arrays.asList("CORE", "IMPORTANT", "OTHER")));
        ASSET_ENUM.put("PERSONAL_DATA", new LinkedHashSet<>(Arrays.asList("NONE", "BASIC", "SENSITIVE")));
        ASSET_ENUM.put("ACCESS_LEVEL", new LinkedHashSet<>(Arrays.asList("PUBLIC", "INTERNAL", "CONFIDENTIAL", "RESTRICTED")));
        ASSET_ENUM.put("CRITICALITY", new LinkedHashSet<>(Arrays.asList("TIER1", "TIER2", "TIER3")));
        ASSET_ENUM.put("LIFECYCLE", new LinkedHashSet<>(Arrays.asList("DRAFT", "IN_REVIEW", "PUBLISHED", "DEPRECATED")));
        String[][] l = {{"ASSET_FQN", "Tài sản"}, {"ASSET_TYPE", "Loại"}, {"DISPLAY_NAME", "Tên nghiệp vụ"}, {"DESCRIPTION", "Mô tả"},
                {"SOURCE_SYSTEM", "Hệ thống nguồn"}, {"DOMAIN_CODE", "Miền dữ liệu"}, {"DATA_OWNER", "Chủ sở hữu dữ liệu"},
                {"DATA_STEWARD", "Người quản lý dữ liệu"}, {"TECH_OWNER", "Phụ trách kỹ thuật"}, {"DATA_CATEGORY", "Phân loại (Luật Dữ liệu)"},
                {"PERSONAL_DATA", "Dữ liệu cá nhân"}, {"ACCESS_LEVEL", "Mức truy cập"}, {"CRITICALITY", "Mức trọng yếu"},
                {"LIFECYCLE", "Trạng thái"}, {"UPDATE_FREQUENCY", "Tần suất cập nhật"}, {"RETENTION", "Thời hạn lưu trữ"}, {"TAGS", "Thẻ"},
                {"CREATED_USER", "Người tạo"}, {"UPDATED_USER", "Người cập nhật"}};
        for (String[] p : l) ASSET_LABELS.put(p[0], p[1]);
    }
    private static final long ASSET_CACHE_MS = 60_000;
    private static volatile JSONObject assetKpiCache;
    private static volatile long assetKpiAt = 0;
    private static volatile JSONObject assetOptionsCache;
    private static volatile long assetOptionsAt = 0;

    private static volatile Map<String, Gate> gates = Collections.emptyMap();
    private static volatile long gatesLoadedAt = 0;

    private GovernanceService() {
    }

    public static final class Gate {
        public final String table;
        public final boolean enabled;
        public final Set<String> checkerRoles;
        public final boolean allowSelf;
        /** true when the gate comes from the DEFAULT_GATE policy (menu table without its own DG_APPROVAL_GATE row) */
        public final boolean byDefault;

        Gate(String table, boolean enabled, String roles, boolean allowSelf) {
            this(table, enabled, roles, allowSelf, false);
        }

        Gate(String table, boolean enabled, String roles, boolean allowSelf, boolean byDefault) {
            this.table = table;
            this.enabled = enabled;
            this.allowSelf = allowSelf;
            this.byDefault = byDefault;
            Set<String> r = new LinkedHashSet<>();
            for (String s : (roles == null ? DEFAULT_CHECKERS : roles).split(",")) {
                if (!s.trim().isEmpty()) r.add(s.trim().toUpperCase());
            }
            this.checkerRoles = Collections.unmodifiableSet(r);
        }
    }

    // ------------------------------------------------------------------ gates
    public static String normTable(String t) {
        if (t == null) return "";
        String s = t.trim().toUpperCase();
        int dot = s.lastIndexOf('.');
        return dot >= 0 ? s.substring(dot + 1) : s;
    }

    public static Gate gateFor(String table) {
        String key = normTable(table);
        if (key.isEmpty()) return null;
        if (System.currentTimeMillis() - gatesLoadedAt > GATE_TTL_MS) reloadGates();
        Gate g = gates.get(key);
        if (g != null) return g;                         // an explicit row wins (ENABLED='N' = exempt from the policy)
        if (defaultGateOn() && menuTables.contains(key)) {
            return new Gate(key, true, setting("DEFAULT_CHECKERS", "ADMIN,VNPT_ADMIN,VNPT_STEWARD"), false, true);
        }
        return null;
    }

    public static void invalidateGates() {
        gatesLoadedAt = 0;
    }

    /** DG_SETTING value (cached with the gates); def when missing or blank */
    public static String setting(String key, String def) {
        if (System.currentTimeMillis() - gatesLoadedAt > GATE_TTL_MS) reloadGates();
        String v = settings.get(key);
        return v == null || v.trim().isEmpty() ? def : v.trim();
    }

    static boolean defaultGateOn() {
        return "Y".equalsIgnoreCase(setting("DEFAULT_GATE", "N"));
    }

    private static volatile Map<String, String> settings = Collections.emptyMap();
    /** tables opened as grids from a menu (PARTB_MENU_DEF.MENU_ACTION_TYPE = 'TABLE'): the DEFAULT_GATE scope */
    private static volatile Set<String> menuTables = Collections.emptySet();

    private static synchronized void reloadGates() {
        if (System.currentTimeMillis() - gatesLoadedAt <= GATE_TTL_MS) return;
        Map<String, Gate> m = new HashMap<>();
        try (Connection c = ConnPoolHikari.getOracleConn()) {
            try (PreparedStatement ps = c.prepareStatement("SELECT TABLE_CODE, ENABLED, CHECKER_ROLES, ALLOW_SELF FROM DG_APPROVAL_GATE");
                 ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    String t = normTable(rs.getString(1));
                    m.put(t, new Gate(t, "Y".equals(rs.getString(2)), rs.getString(3), "Y".equals(rs.getString(4))));
                }
            }
            Map<String, String> s = new HashMap<>();
            try (PreparedStatement ps = c.prepareStatement("SELECT SETTING_KEY, SETTING_VALUE FROM DG_SETTING");
                 ResultSet rs = ps.executeQuery()) {
                while (rs.next()) if (rs.getString(1) != null) s.put(rs.getString(1).trim().toUpperCase(), rs.getString(2));
            } catch (SQLException e) {
                if (e.getErrorCode() != 942) throw e;       // no DG_SETTING (rolled back): policy off
            }
            Set<String> mt = new HashSet<>();
            try (PreparedStatement ps = c.prepareStatement("SELECT DISTINCT UPPER(TRIM(MENU_TABLE_NAME)) FROM PARTB_MENU_DEF"
                    + " WHERE MENU_ACTION_TYPE = 'TABLE' AND MENU_TABLE_NAME IS NOT NULL");
                 ResultSet rs = ps.executeQuery()) {
                while (rs.next()) mt.add(normTable(rs.getString(1)));
            }
            settings = Collections.unmodifiableMap(s);
            menuTables = Collections.unmodifiableSet(mt);
            gates = Collections.unmodifiableMap(m);
            gatesLoadedAt = System.currentTimeMillis();
        } catch (SQLException e) {
            if (e.getErrorCode() == 942) {          // table dropped (rollback): no gates
                gates = Collections.emptyMap();
                gatesLoadedAt = System.currentTimeMillis();
            } else {
                // keep the previous gates on a transient error, retry soon
                LOGGER.warn("governance: gate reload failed, keeping {} cached gates: {}", gates.size(), e.getMessage());
                gatesLoadedAt = System.currentTimeMillis() - GATE_TTL_MS + 3000;
            }
        }
    }

    // ------------------------------------------------------------------ replay hooks used by MultiRun
    public static long currentReplayId() {
        Long id = REPLAY_ID.get();
        return id == null ? 0L : id;
    }

    public static void captureReplayResult(String result) {
        if (REPLAY_ID.get() != null || CAPTURE.get() != null) REPLAY_RESULT.set(result);
    }

    /**
     * Called by MultiRun.fnPub2DB just before a save executes. Returns the info to send back to the browser when the
     * save was turned into a change request, or null when the save may run (no gate, not a write, approved replay).
     * Never throws: a failure to store the request blocks the save (fail closed) with an explanatory message.
     */
    public static JSONObject holdIfGated(String action, JSONObject userHeader, JSONObject fullMessage) {
        return hold(action, userHeader, fullMessage, null, null);
    }

    /** holdIfGated with the business object it is about (TARGET_OBJECT_ID, e.g. an asset FQN) and the maker's reason */
    private static JSONObject hold(String action, JSONObject userHeader, JSONObject fullMessage, String objectId, String reason) {
        if (currentReplayId() > 0) return null;
        if (action == null || !WRITE_ACTIONS.contains(action.trim().toUpperCase())) return null;
        String table = normTable(userHeader.optString("TableName", ""));
        Gate g = gateFor(table);
        if (g == null || !g.enabled) return null;
        // nothing left after the row guards (e.g. a DELETE of rows the user did not create): not a change request,
        // the normal path answers exactly as it did before governance existed
        if (countRows(fullMessage.optJSONObject("Data")) == 0) return null;
        String user = userHeader.optString("User", "").trim();
        JSONObject info = new JSONObject();
        info.put("Held", true);
        info.put("Table", table);
        try (Connection c = ConnPoolHikari.getOracleConn()) {
            JSONObject stored = new JSONObject(fullMessage.toString());
            JSONObject uh = stored.optJSONObject("UserHeader");
            if (uh != null) uh.put("SocketId", "");           // a replay answers nobody's browser
            JSONObject data = stored.optJSONObject("Data");
            JSONObject ud = data == null ? null : data.optJSONObject("UserData");
            if (ud != null && ud.has("SocketId")) ud.put("SocketId", "");
            JSONArray diff = buildDiff(c, table, data);
            int rows = countRows(data);
            String role = roleOf(c, user);
            // ADMIN emergency mode: the save runs at once, but is recorded exactly like a request (diff, payload, reason)
            String emergencyReason = "ADMIN".equals(role) ? emergencyReason(user) : null;
            boolean emergency = emergencyReason != null;
            List<String> pre = emergency ? Collections.emptyList() : takePreSteps(user, userHeader.optString("SocketId", ""));
            String title = objectId != null && ASSET_TABLE.equals(table) ? "Hồ sơ tài sản · " + objectId : titleFor(action, rows, table, c);
            if (!pre.isEmpty()) title += " · kèm " + preStepLabel(pre);
            String detail = emergency ? "KHẨN CẤP: " + emergencyReason
                    : (reason == null || reason.trim().isEmpty() ? "(chưa có lý do)" : reason.trim());
            long id;
            String sql = "INSERT INTO DICT_CHANGE_REQUEST (TARGET_OBJECT_TYPE, TARGET_OBJECT_ID, CR_TYPE, CR_TITLE, CR_DETAIL,"
                    + " REQUESTER_ROLE, REQUESTER_ID, REQUESTED_AT, CR_STATUS, PRIORITY, TARGET_TABLE, CR_ACTION, MENU_CODE,"
                    + " ROW_COUNT, PAYLOAD_JSON, DIFF_JSON, PRE_PAYLOAD_JSON, APPLIED_AT) VALUES ('TABLE_DATA', ?, ?, ?, ?, ?, ?, SYSTIMESTAMP, ?,"
                    + " ?, ?, ?, ?, ?, ?, ?, ?, " + (emergency ? "SYSTIMESTAMP" : "NULL") + ")";
            try (PreparedStatement ps = c.prepareStatement(sql, new String[]{"MYID"})) {
                ps.setString(1, objectId == null || objectId.isEmpty() ? table : trunc(objectId, 200));
                ps.setString(2, action.toUpperCase());
                ps.setString(3, trunc(title, 300));
                ps.setString(4, trunc(detail, 2000));
                ps.setString(5, trunc(role.isEmpty() ? "UNKNOWN" : role, 30));
                ps.setString(6, trunc(user, 100));
                ps.setString(7, emergency ? "EMERGENCY" : "PENDING");
                ps.setString(8, emergency ? "HIGH" : "NORMAL");
                ps.setString(9, table);
                ps.setString(10, action.toUpperCase());
                ps.setString(11, trunc(userHeader.optString("SpecialMenuItem", ""), 200));
                ps.setInt(12, rows);
                String payload = stored.toString();
                ps.setCharacterStream(13, new StringReader(payload), payload.length());
                String d = diff.toString();
                ps.setCharacterStream(14, new StringReader(d), d.length());
                if (pre.isEmpty()) {
                    ps.setNull(15, java.sql.Types.CLOB);
                } else {
                    String p = new JSONArray(pre).toString();
                    ps.setCharacterStream(15, new StringReader(p), p.length());
                }
                ps.executeUpdate();
                try (ResultSet k = ps.getGeneratedKeys()) {
                    id = k.next() ? k.getLong(1) : 0L;
                }
            }
            commit(c);
            if (emergency) {
                LOGGER.warn("governance: EMERGENCY {} {} rows on {} by {} applied directly, logged as #{} ({})", action, rows, table, user, id, emergencyReason);
                return null;                                  // run the save now
            }
            Notifier.requested(id, g.checkerRoles, user, title, detail);
            info.put("Status", "PENDING");
            info.put("Id", id);
            info.put("Rows", rows);
            info.put("Checkers", String.join(", ", g.checkerRoles));
            info.put("Message", "Đã gửi đề xuất #" + id + " (" + rows + " dòng). Thay đổi sẽ có hiệu lực sau khi được duyệt.");
            LOGGER.info("governance: {} {} rows on {} by {} held as change request #{}", action, rows, table, user, id);
        } catch (Exception e) {
            LOGGER.error("governance: could not store change request for {} on {}: {}", user, table, e.getMessage(), e);
            info.put("Status", "ERROR");
            info.put("Message", "Bảng " + table + " yêu cầu phê duyệt nhưng không lưu được đề xuất: " + e.getMessage()
                    + ". Dữ liệu chưa bị thay đổi.");
        }
        return info;
    }

    // ------------------------------------------------------------------ socket API (SpecialMission = DgGov)
    public static JSONObject handle(JSONObject userHeader, RedisCommands<String, String> redis) {
        JSONObject req = userHeader.optJSONObject("SpecialMessage");
        if (req == null) req = new JSONObject();
        String op = req.optString("op", "");
        String user = userHeader.optString("User", "").trim();
        JSONObject res = new JSONObject();
        res.put("op", op);
        res.put("rid", req.opt("rid"));
        long t0 = System.nanoTime();
        try {
            return handleOp(req, op, user, res);
        } finally {
            long ms = (System.nanoTime() - t0) / 1_000_000;   // 20261126: slow workspace calls show up in the log
            if (ms >= 300) LOGGER.info("governance slow op {} {} ms user={}", op, ms, user);
        }
    }

    private static JSONObject handleOp(JSONObject req, String op, String user, JSONObject res) {
        try (Connection c = ConnPoolHikari.getOracleConn()) {
            if (user.isEmpty()) throw new IllegalStateException("chưa đăng nhập");
            String role = roleOf(c, user);
            res.put("user", user);
            res.put("role", role);
            switch (op) {
                case "summary":
                    res.put("data", summary(c, user, role));
                    break;
                case "list":
                    res.put("data", list(c, user, role, req.optString("scope", "inbox"), normTable(req.optString("table", ""))));
                    break;
                case "get":
                    res.put("data", get(c, user, role, req.getLong("id")));
                    break;
                case "decide":
                    res.put("data", decide(c, user, role, req.getLong("id"), req.optString("decision", ""), req.optString("comment", "")));
                    break;
                case "note":
                    res.put("data", note(c, user, req.getLong("id"), req.optString("text", "")));
                    break;
                case "cancel":
                    res.put("data", cancel(c, user, req.getLong("id")));
                    break;
                case "gate":
                    res.put("data", gateInfo(normTable(req.optString("table", "")), role));
                    break;
                case "setGate":
                    res.put("data", setGate(c, user, role, normTable(req.optString("table", "")), req.optBoolean("enabled", false),
                            req.optString("checkerRoles", ""), req.optBoolean("allowSelf", false)));
                    break;
                case "assets":
                    res.put("data", assets(c, user, req.optString("filter", "all"), req.optString("q", "")));
                    break;
                case "asset":
                    res.put("data", asset(c, user, role, req.optString("fqn", "")));
                    break;
                case "assetOptions":
                    res.put("data", assetOptions(c));
                    break;
                case "proposeAsset":
                    res.put("data", proposeAsset(c, user, req.optString("fqn", ""), req.optJSONObject("fields"), req.optString("text", "")));
                    break;
                case "emergency":
                    res.put("data", emergency(c, user, role, req.optBoolean("enabled", false), req.optInt("minutes", 30), req.optString("text", "")));
                    break;
                case "policy":
                    res.put("data", policy(c, role));
                    break;
                case "home":
                    res.put("data", home(c, user, role));
                    break;
                case "catalog":
                case "table":
                case "preview":
                case "glossary":
                case "access":
                case "index":
                case "rows":
                case "proposeRows":
                case "requestAccess":
                case "notifications":
                case "notificationsSeen":
                case "assetDetail":
                case "suggest":
                case "term":
                case "suggestAi":
                case "assetUsage":
                case "notifyTest":
                case "people":
                case "role":
                case "security":
                case "quality":
                case "variables":
                case "dqColumns":
                case "dqPreview":
                case "dqTry":
                case "dqRun":
                case "dqRuns":
                case "dqPropose":
                case "proposeColumns":
                case "audit":
                case "org":
                    res.put("data", WorkspaceService.handle(c, user, role, op, req));
                    break;
                case "proposeAssets":
                    res.put("data", proposeAssets(c, user, role, req));
                    break;
                case "setPolicy":
                    res.put("data", setPolicy(c, user, role, req));
                    break;
                default:
                    throw new IllegalArgumentException("op không hợp lệ: " + op);
            }
            res.put("ok", true);
        } catch (Exception e) {
            res.put("ok", false);
            boolean userSafe = (e instanceof IllegalArgumentException || e instanceof IllegalStateException
                    || e instanceof SecurityException || e instanceof org.json.JSONException);
            if (!userSafe) {
                LOGGER.error("governance {} failed for {}: {}", op, user, e.getMessage(), e);
                res.put("error", "Lỗi xử lý hệ thống. Vui lòng thử lại hoặc liên hệ quản trị viên.");
            } else {
                res.put("error", e.getMessage() == null ? e.toString() : e.getMessage());
            }
        }
        return res;
    }

    private static JSONObject summary(Connection c, String user, String role) throws SQLException {
        JSONObject s = new JSONObject();
        int forMe = 0;
        int mine = 0;
        try (PreparedStatement ps = c.prepareStatement(
                "SELECT TARGET_TABLE, REQUESTER_ID, CR_ACTION FROM DICT_CHANGE_REQUEST WHERE CR_STATUS = 'PENDING' AND TARGET_OBJECT_TYPE = 'TABLE_DATA'")) {
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    if (user.equalsIgnoreCase(rs.getString(2))) mine++;
                    if (canDecide(user, role, rs.getString(1), rs.getString(2), rs.getString(3))) forMe++;
                }
            }
        }
        s.put("pendingForMe", forMe);
        s.put("myPending", mine);
        s.put("isChecker", isAnyChecker(role));
        s.put("isAdmin", "ADMIN".equalsIgnoreCase(role));
        long until = emergencyUntil(user);
        s.put("emergencyUntil", until > 0 ? new Timestamp(until).toString().substring(0, 16) : "");
        s.put("emergencyLeftMin", until > 0 ? Math.max(1, (until - System.currentTimeMillis() + 59_999) / 60_000) : 0);
        s.put("defaultGate", defaultGateOn());
        return s;
    }

    private static JSONArray list(Connection c, String user, String role, String scope, String table) throws SQLException {
        String where;
        switch (scope) {
            case "mine":
                where = "UPPER(REQUESTER_ID) = UPPER(?)";
                break;
            case "table":
                where = "TARGET_TABLE = ?";
                break;
            case "history":
                where = "CR_STATUS <> 'PENDING'";
                break;
            default:
                where = "CR_STATUS = 'PENDING'";
        }
        String sql = "SELECT MYID, TARGET_TABLE, TARGET_OBJECT_ID, CR_ACTION, CR_TITLE, CR_DETAIL, REQUESTER_ID, REQUESTER_ROLE, REQUESTED_AT,"
                + " CR_STATUS, DS_REVIEWER, DS_REVIEWED_AT, ROW_COUNT, REVIEW_COMMENT FROM DICT_CHANGE_REQUEST"
                + " WHERE TARGET_OBJECT_TYPE = 'TABLE_DATA' AND " + where + " ORDER BY REQUESTED_AT DESC FETCH FIRST 100 ROWS ONLY";
        JSONArray out = new JSONArray();
        try (PreparedStatement ps = c.prepareStatement(sql)) {
            if ("mine".equals(scope)) ps.setString(1, user);
            if ("table".equals(scope)) ps.setString(1, table);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    JSONObject o = rowSummary(rs);
                    String tbl = o.optString("table", "").toUpperCase();
                    boolean can = "PENDING".equals(o.optString("status")) && canDecide(user, role, tbl, o.optString("requester"), o.optString("action"));
                    if (tbl.startsWith("SEC") && !"ADMIN".equalsIgnoreCase(role) && !user.equalsIgnoreCase(o.optString("requester")) && !can) continue;
                    o.put("canDecide", can);
                    if ("inbox".equals(scope) && !can) continue;
                    out.put(o);
                }
            }
        }
        return out;
    }

    private static JSONObject rowSummary(ResultSet rs) throws SQLException {
        JSONObject o = new JSONObject();
        o.put("id", rs.getLong("MYID"));
        o.put("table", nz(rs.getString("TARGET_TABLE")));
        String obj = nz(rs.getString("TARGET_OBJECT_ID"));
        o.put("object", obj.equalsIgnoreCase(o.optString("table")) ? "" : obj);   // e.g. the asset FQN of a DG_ASSET change
        o.put("action", nz(rs.getString("CR_ACTION")));
        o.put("title", nz(rs.getString("CR_TITLE")));
        o.put("reason", nz(rs.getString("CR_DETAIL")));
        o.put("requester", nz(rs.getString("REQUESTER_ID")));
        o.put("requesterRole", nz(rs.getString("REQUESTER_ROLE")));
        o.put("requestedAt", ts(rs.getTimestamp("REQUESTED_AT")));
        o.put("status", nz(rs.getString("CR_STATUS")));
        o.put("reviewer", nz(rs.getString("DS_REVIEWER")));
        o.put("reviewedAt", ts(rs.getTimestamp("DS_REVIEWED_AT")));
        o.put("rows", rs.getInt("ROW_COUNT"));
        o.put("reviewComment", nz(rs.getString("REVIEW_COMMENT")));
        return o;
    }

    private static JSONObject get(Connection c, String user, String role, long id) throws SQLException {
        String sql = "SELECT MYID, TARGET_TABLE, TARGET_OBJECT_ID, CR_ACTION, CR_TITLE, CR_DETAIL, REQUESTER_ID, REQUESTER_ROLE, REQUESTED_AT,"
                + " CR_STATUS, DS_REVIEWER, DS_REVIEWED_AT, ROW_COUNT, REVIEW_COMMENT, DIFF_JSON, APPLIED_AT, APPLY_RESULT, PRE_PAYLOAD_JSON"
                + " FROM DICT_CHANGE_REQUEST WHERE MYID = ? AND TARGET_OBJECT_TYPE = 'TABLE_DATA'";
        try (PreparedStatement ps = c.prepareStatement(sql)) {
            ps.setLong(1, id);
            try (ResultSet rs = ps.executeQuery()) {
                if (!rs.next()) throw new IllegalArgumentException("không tìm thấy đề xuất #" + id);
                JSONObject o = rowSummary(rs);
                String tbl = o.optString("table", "").toUpperCase();
                boolean canDec = "PENDING".equals(o.optString("status")) && canDecide(user, role, tbl, o.optString("requester"), o.optString("action"));
                if (tbl.startsWith("SEC") && !"ADMIN".equalsIgnoreCase(role) && !user.equalsIgnoreCase(o.optString("requester")) && !canDec) {
                    throw new SecurityException("bạn không có quyền xem chi tiết đề xuất bảo mật #" + id);
                }
                String diff = rs.getString("DIFF_JSON");
                o.put("diff", diff == null ? new JSONArray() : new JSONArray(diff));
                o.put("appliedAt", ts(rs.getTimestamp("APPLIED_AT")));
                String ar = rs.getString("APPLY_RESULT");
                o.put("applyResult", ar == null ? "" : trunc(ar, 4000));
                JSONArray steps = new JSONArray();
                String pre = rs.getString("PRE_PAYLOAD_JSON");
                if (pre != null && !pre.trim().isEmpty()) {
                    JSONArray a = new JSONArray(pre);
                    for (int i = 0; i < a.length(); i++) {
                        String m = missionOf(a.getString(i));
                        steps.put(new JSONObject().put("mission", m).put("label", preStepLabel(Collections.singletonList(a.getString(i)))));
                    }
                }
                o.put("preSteps", steps);
                o.put("canDecide", "PENDING".equals(o.optString("status")) && canDecide(user, role, o.optString("table"), o.optString("requester"), o.optString("action")));
                o.put("isRequester", user.equalsIgnoreCase(o.optString("requester")));
                Gate g = gateFor(o.optString("table"));
                o.put("checkers", g == null ? DEFAULT_CHECKERS : String.join(", ", g.checkerRoles));
                return o;
            }
        }
    }

    /** Approve (replay the stored save) or reject. */
    private static JSONObject decide(Connection c, String user, String role, long id, String decision, String comment) throws Exception {
        String dec = decision.trim().toUpperCase();
        if (!"APPROVE".equals(dec) && !"REJECT".equals(dec)) throw new IllegalArgumentException("quyết định phải là APPROVE hoặc REJECT");
        String table;
        String requester;
        String payload;
        String objectId;
        String action;
        String title;
        List<String> preSteps = new ArrayList<>();
        try (PreparedStatement ps = c.prepareStatement("SELECT TARGET_TABLE, REQUESTER_ID, CR_STATUS, PAYLOAD_JSON, TARGET_OBJECT_ID, PRE_PAYLOAD_JSON,"
                + " CR_ACTION, CR_TITLE FROM DICT_CHANGE_REQUEST WHERE MYID = ? AND TARGET_OBJECT_TYPE = 'TABLE_DATA'")) {
            ps.setLong(1, id);
            try (ResultSet rs = ps.executeQuery()) {
                if (!rs.next()) throw new IllegalArgumentException("không tìm thấy đề xuất #" + id);
                table = rs.getString(1);
                requester = rs.getString(2);
                if (!"PENDING".equals(rs.getString(3))) throw new IllegalStateException("đề xuất #" + id + " đã ở trạng thái " + rs.getString(3));
                payload = rs.getString(4);
                objectId = rs.getString(5);
                String pre = rs.getString(6);
                if (pre != null && !pre.trim().isEmpty()) {
                    JSONArray a = new JSONArray(pre);
                    for (int i = 0; i < a.length(); i++) preSteps.add(a.getString(i));
                }
                action = nz(rs.getString(7));
                title = nz(rs.getString(8));
            }
        }
        if (!canDecide(user, role, table, requester, action)) {
            Gate g = gateFor(table);
            boolean self = user.equalsIgnoreCase(requester) && (g == null || !g.allowSelf);
            throw new SecurityException(self ? "người đề xuất không được tự duyệt đề xuất của mình"
                    : "vai trò " + role + " không có quyền duyệt bảng " + table);
        }
        String newStatus = "APPROVE".equals(dec) ? "APPROVED" : "REJECTED";
        try (PreparedStatement ps = c.prepareStatement("UPDATE DICT_CHANGE_REQUEST SET CR_STATUS = ?, DS_REVIEWER = ?, DS_REVIEWED_AT = SYSTIMESTAMP,"
                + " REVIEW_COMMENT = ?, REJECT_REASON = ? WHERE MYID = ? AND CR_STATUS = 'PENDING'")) {
            ps.setString(1, newStatus);
            ps.setString(2, trunc(user, 100));
            ps.setString(3, trunc(comment, 2000));
            ps.setString(4, "REJECTED".equals(newStatus) ? trunc(comment, 2000) : null);
            ps.setLong(5, id);
            if (ps.executeUpdate() != 1) {
                rollback(c);
                throw new IllegalStateException("đề xuất #" + id + " vừa được người khác xử lý");
            }
        }
        commit(c);
        JSONObject out = new JSONObject();
        out.put("id", id);
        if ("REJECTED".equals(newStatus)) {
            out.put("status", "REJECTED");
            LOGGER.info("governance: change request #{} on {} rejected by {}", id, table, user);
            Notifier.decided(id, requester, title, "REJECTED", user, comment);
            return out;
        }
        boolean accessGrant = "ACCESS".equalsIgnoreCase(action) && payload != null && payload.trim().startsWith("{\"")
                && payload.contains("\"" + WorkspaceService.PRIV + "\"");
        if ("ACCESS".equalsIgnoreCase(action) && !accessGrant) {
            // access requests made before 2026-11-21 carry no grant: a decision record only
            try (PreparedStatement ps = c.prepareStatement("UPDATE DICT_CHANGE_REQUEST SET CR_STATUS = 'APPLIED', APPLIED_AT = SYSTIMESTAMP,"
                    + " APPLY_RESULT = ? WHERE MYID = ?")) {
                ps.setString(1, "Đã chấp thuận yêu cầu quyền. Quyền được cấp theo vai trò (bảng phân quyền, qua đề xuất).");
                ps.setLong(2, id);
                ps.executeUpdate();
            }
            commit(c);
            Notifier.decided(id, requester, title, "APPLIED", user, comment);
            return out.put("status", "APPLIED");
        }
        // replay the original save through the normal pipeline (all post-save hooks run)
        String result;
        String error = null;
        REPLAY_ID.set(id);
        REPLAY_RESULT.remove();
        try {
            // steps deferred with the save (e.g. DeleteFreqDataset) run first, in order; the first failure stops everything
            for (String p : preSteps) {
                REPLAY_RESULT.remove();
                MultiRun.fnPub2DB(p);
                String f = failureOf(REPLAY_RESULT.get());
                if (f != null) {
                    error = "bước kèm theo " + missionOf(p) + " lỗi, bản lưu chính không chạy: " + f;
                    break;
                }
            }
            if (error == null) {
                REPLAY_RESULT.remove();
                MultiRun.fnPub2DB(payload);
            }
            result = REPLAY_RESULT.get();
        } catch (Exception e) {
            result = null;
            error = e.toString();
        } finally {
            REPLAY_ID.remove();
            REPLAY_RESULT.remove();
        }
        String failure = error != null ? error : failureOf(result);
        String finalStatus = failure == null ? "APPLIED" : "FAILED";
        try (PreparedStatement ps = c.prepareStatement(
                "UPDATE DICT_CHANGE_REQUEST SET CR_STATUS = ?, APPLIED_AT = SYSTIMESTAMP, APPLY_RESULT = ? WHERE MYID = ?")) {
            ps.setString(1, finalStatus);
            String r = failure != null ? failure : (result == null ? "" : result);
            r = trunc(r, 200_000);
            ps.setCharacterStream(2, new StringReader(r), r.length());
            ps.setLong(3, id);
            ps.executeUpdate();
        }
        commit(c);
        out.put("status", finalStatus);
        if (failure != null) out.put("error", trunc(failure, 2000));
        if (failure == null && ASSET_TABLE.equalsIgnoreCase(table) && objectId != null && !ASSET_TABLE.equalsIgnoreCase(objectId)) {
            certify(c, objectId, user);
        }
        if (failure == null) WorkspaceService.invalidate(table);
        if (failure == null && RIGHTS_TABLES.contains(normTable(table))) invalidateRights();
        String note = failure != null ? failure : comment;
        if (accessGrant && failure == null) {
            // the role now has the table: rights checks and the workspace index see it at once; the classic menu is
            // reloaded by CacheChangeWatcher (SECTB_ROLE_PRIVILEGES) within ~15 s
            RIGHTS_CACHE.clear();
            WorkspaceService.invalidate(WorkspaceService.PRIV);
            note = "Đã cấp quyền cho vai trò của bạn. Bảng xuất hiện trong Khám phá ngay; menu cũ cập nhật sau khi tải lại trang (F5)."
                    + (comment == null || comment.trim().isEmpty() ? "" : " Ghi chú: " + comment.trim());
            LOGGER.warn("governance: access request #{} ({}) granted by {}", id, table, user);
        }
        Notifier.decided(id, requester, title, finalStatus, user, note);
        LOGGER.info("governance: change request #{} on {} approved by {} -> {}", id, table, user, finalStatus);
        return out;
    }

    /**
     * An approved change to a PUBLISHED asset card = the checker reviewed the whole card: record who/when and the
     * re-certification date (12 months). A card that is not PUBLISHED carries no certification.
     */
    private static void certify(Connection c, String fqn, String checker) {
        try (PreparedStatement ps = c.prepareStatement("UPDATE DG_ASSET SET"
                + " CERTIFIED_BY = CASE WHEN LIFECYCLE = 'PUBLISHED' THEN ? END,"
                + " CERTIFIED_AT = CASE WHEN LIFECYCLE = 'PUBLISHED' THEN SYSDATE END,"
                + " REVIEW_DUE = CASE WHEN LIFECYCLE = 'PUBLISHED' THEN ADD_MONTHS(TRUNC(SYSDATE), 12) END"
                + " WHERE ASSET_FQN = ?")) {
            ps.setString(1, trunc(checker, 100));
            ps.setString(2, fqn.toUpperCase());
            ps.executeUpdate();
            commit(c);
            invalidateScorecard();
        } catch (SQLException e) {
            LOGGER.warn("governance: certification of {} not recorded: {}", fqn, e.getMessage());
        }
    }

    /** null when the CRUD handler answer shows no error */
    static String failureOf(String result) {
        if (result == null || result.trim().isEmpty()) return "không nhận được kết quả xử lý";
        String r = result.trim();
        if (r.contains("\"JSON fail\"")) return "PR_CRUD_HANDLER001 lỗi: " + trunc(r, 1000);
        try {
            Object parsed = r.startsWith("[") ? new JSONArray(r) : new JSONObject(r);
            return findError(parsed);
        } catch (Exception e) {
            return r.contains("ORA-") ? trunc(r, 1000) : null;
        }
    }

    private static String findError(Object o) {
        if (o instanceof JSONObject) {
            JSONObject j = (JSONObject) o;
            for (String k : j.keySet()) {
                Object v = j.opt(k);
                if (("Error".equalsIgnoreCase(k) || "error".equals(k)) && v != null && !v.toString().trim().isEmpty()
                        && !"{}".equals(v.toString().trim()) && !"null".equals(v.toString())) {
                    return trunc(v.toString(), 1000);
                }
                String inner = findError(v);
                if (inner != null) return inner;
            }
        } else if (o instanceof JSONArray) {
            JSONArray a = (JSONArray) o;
            for (int i = 0; i < a.length(); i++) {
                String inner = findError(a.opt(i));
                if (inner != null) return inner;
            }
        } else if (o instanceof String && ((String) o).contains("ORA-")) {
            return trunc((String) o, 1000);
        }
        return null;
    }

    private static JSONObject note(Connection c, String user, long id, String text) throws SQLException {
        if (text.trim().isEmpty()) throw new IllegalArgumentException("lý do trống");
        try (PreparedStatement ps = c.prepareStatement("UPDATE DICT_CHANGE_REQUEST SET CR_DETAIL = ? WHERE MYID = ? AND CR_STATUS = 'PENDING'"
                + " AND UPPER(REQUESTER_ID) = UPPER(?)")) {
            ps.setString(1, trunc(text.trim(), 2000));
            ps.setLong(2, id);
            ps.setString(3, user);
            if (ps.executeUpdate() != 1) throw new IllegalStateException("chỉ người đề xuất sửa được lý do khi đề xuất còn chờ duyệt");
        }
        commit(c);
        return new JSONObject().put("id", id).put("reason", text.trim());
    }

    private static JSONObject cancel(Connection c, String user, long id) throws SQLException {
        try (PreparedStatement ps = c.prepareStatement("UPDATE DICT_CHANGE_REQUEST SET CR_STATUS = 'CANCELLED', DS_REVIEWED_AT = SYSTIMESTAMP"
                + " WHERE MYID = ? AND CR_STATUS = 'PENDING' AND UPPER(REQUESTER_ID) = UPPER(?)")) {
            ps.setLong(1, id);
            ps.setString(2, user);
            if (ps.executeUpdate() != 1) throw new IllegalStateException("chỉ người đề xuất hủy được đề xuất còn chờ duyệt");
        }
        commit(c);
        return new JSONObject().put("id", id).put("status", "CANCELLED");
    }

    private static JSONObject gateInfo(String table, String role) {
        Gate g = gateFor(table);
        JSONObject o = new JSONObject();
        o.put("table", table);
        o.put("enabled", g != null && g.enabled);
        o.put("checkerRoles", g == null ? "ADMIN,VNPT_STEWARD" : String.join(",", g.checkerRoles));
        o.put("allowSelf", g != null && g.allowSelf);
        o.put("canEdit", "ADMIN".equalsIgnoreCase(role));
        // explicit = own DG_APPROVAL_GATE row; default = DEFAULT_GATE policy for menu tables; none
        o.put("source", g == null ? "none" : g.byDefault ? "default" : "explicit");
        o.put("menuTable", menuTables.contains(table));
        o.put("defaultGate", defaultGateOn());
        return o;
    }

    private static JSONObject setGate(Connection c, String user, String role, String table, boolean enabled, String roles, boolean allowSelf)
            throws SQLException {
        if (!"ADMIN".equalsIgnoreCase(role)) throw new SecurityException("chỉ ADMIN được bật/tắt yêu cầu phê duyệt");
        if (!IDENT.matcher(table).matches()) throw new IllegalArgumentException("tên bảng không hợp lệ: " + table);
        Gate g = new Gate(table, enabled, roles == null || roles.trim().isEmpty() ? "ADMIN,VNPT_STEWARD" : roles, allowSelf);
        String rolesCsv = String.join(",", g.checkerRoles);
        try (PreparedStatement ps = c.prepareStatement("MERGE INTO DG_APPROVAL_GATE g USING (SELECT ? t FROM dual) s ON (g.TABLE_CODE = s.t)"
                + " WHEN MATCHED THEN UPDATE SET ENABLED = ?, CHECKER_ROLES = ?, ALLOW_SELF = ?, UPDATED_USER = ?, UPDATED_TIME = SYSTIMESTAMP"
                + " WHEN NOT MATCHED THEN INSERT (TABLE_CODE, ENABLED, CHECKER_ROLES, ALLOW_SELF, UPDATED_USER) VALUES (?, ?, ?, ?, ?)")) {
            ps.setString(1, table);
            ps.setString(2, enabled ? "Y" : "N");
            ps.setString(3, rolesCsv);
            ps.setString(4, allowSelf ? "Y" : "N");
            ps.setString(5, user);
            ps.setString(6, table);
            ps.setString(7, enabled ? "Y" : "N");
            ps.setString(8, rolesCsv);
            ps.setString(9, allowSelf ? "Y" : "N");
            ps.setString(10, user);
            ps.executeUpdate();
        }
        commit(c);
        invalidateGates();
        LOGGER.info("governance: gate {} set by {} -> enabled={} checkers={} allowSelf={}", table, user, enabled, rolesCsv, allowSelf);
        return gateInfo(table, role);
    }

    // ------------------------------------------------------------------ ADMIN emergency mode
    /** user (upper) -> {untilMillis, reason}; in memory on purpose: a restart ends every emergency window */
    private static final Map<String, Object[]> EMERGENCY = new java.util.concurrent.ConcurrentHashMap<>();

    static String emergencyReason(String user) {
        Object[] e = user == null ? null : EMERGENCY.get(user.trim().toUpperCase());
        if (e == null) return null;
        if (System.currentTimeMillis() > (Long) e[0]) {
            EMERGENCY.remove(user.trim().toUpperCase());
            return null;
        }
        return (String) e[1];
    }

    private static long emergencyUntil(String user) {
        if (user == null) return 0L;
        Object[] e = EMERGENCY.get(user.trim().toUpperCase());
        return e == null || System.currentTimeMillis() > (Long) e[0] ? 0L : (Long) e[0];
    }

    private static JSONObject emergency(Connection c, String user, String role, boolean on, int minutes, String reason) throws SQLException {
        if (!"ADMIN".equalsIgnoreCase(role)) throw new SecurityException("chỉ ADMIN được dùng chế độ khẩn cấp");
        int max;
        try { max = Integer.parseInt(setting("EMERGENCY_MAX_MINUTES", "60")); } catch (NumberFormatException e) { max = 60; }
        String key = user.trim().toUpperCase();
        String text;
        if (on) {
            if (reason == null || reason.trim().length() < 10) throw new IllegalArgumentException("hãy ghi lý do khẩn cấp (ít nhất 10 ký tự)");
            int m = Math.max(5, Math.min(minutes <= 0 ? 30 : minutes, max));
            EMERGENCY.put(key, new Object[]{System.currentTimeMillis() + m * 60_000L, reason.trim()});
            text = "Bật chế độ khẩn cấp " + m + " phút";
        } else {
            EMERGENCY.remove(key);
            text = "Tắt chế độ khẩn cấp";
        }
        // the switch itself is logged (not listed with the data requests)
        try (PreparedStatement ps = c.prepareStatement("INSERT INTO DICT_CHANGE_REQUEST (TARGET_OBJECT_TYPE, TARGET_OBJECT_ID, CR_TYPE, CR_TITLE,"
                + " CR_DETAIL, REQUESTER_ROLE, REQUESTER_ID, REQUESTED_AT, CR_STATUS, PRIORITY) VALUES ('GOV_EVENT', 'EMERGENCY', ?, ?, ?, ?, ?,"
                + " SYSTIMESTAMP, ?, 'HIGH')")) {
            ps.setString(1, on ? "EMERGENCY_ON" : "EMERGENCY_OFF");
            ps.setString(2, text);
            ps.setString(3, trunc(on ? reason.trim() : "-", 2000));
            ps.setString(4, trunc(role, 30));
            ps.setString(5, trunc(user, 100));
            ps.setString(6, on ? "ACTIVE" : "ENDED");
            ps.executeUpdate();
        }
        commit(c);
        LOGGER.warn("governance: {} by {}{}", text, user, on ? " - " + reason.trim() : "");
        long until = emergencyUntil(user);
        return new JSONObject().put("active", until > 0).put("until", until > 0 ? new Timestamp(until).toString().substring(0, 16) : "")
                .put("max", max);
    }

    // ------------------------------------------------------------------ special missions that must wait for the save
    /** user|socketId -> deferred special-mission messages (pre steps of the save that follows from the same page) */
    private static final Map<String, List<Object[]>> PRE_STEPS = new java.util.concurrent.ConcurrentHashMap<>();
    private static final long PRE_STEP_TTL_MS = 10 * 60_000L;

    /**
     * A special mission with side effects (DeleteFreqDataset, RegisterFreqDataset) on a gated table must not run before
     * the save it belongs to is approved. Returns the answer for the browser ("deferred": the page continues with the
     * normal save, which is then held and carries this step), or null when the mission may run now.
     */
    public static JSONObject deferIfGated(String mission, JSONObject userHeader, String fullMessage) {
        if (currentReplayId() > 0) return null;
        Gate g = gateFor(userHeader.optString("TableName", ""));
        if (g == null || !g.enabled) return null;
        String user = userHeader.optString("User", "").trim();
        String sid = userHeader.optString("SocketId", "");
        if (user.isEmpty() || sid.isEmpty() || emergencyReason(user) != null) return null;
        JSONObject stored = new JSONObject(fullMessage);
        JSONObject uh = stored.optJSONObject("UserHeader");
        if (uh != null) uh.put("SocketId", "");
        JSONObject data = stored.optJSONObject("Data");
        JSONObject ud = data == null ? null : data.optJSONObject("UserData");
        if (ud != null && ud.has("SocketId")) ud.put("SocketId", "");
        String key = user.toUpperCase() + "|" + sid;
        PRE_STEPS.computeIfAbsent(key, k -> new java.util.concurrent.CopyOnWriteArrayList<>())
                .add(new Object[]{System.currentTimeMillis(), stored.toString()});
        LOGGER.info("governance: {} by {} deferred until the {} save is approved", mission, user, g.table);
        return new JSONObject().put("deferred", true).put("mission", mission)
                .put("message", "Thao tác sẽ chạy cùng đề xuất sau khi được duyệt.");
    }

    private static List<String> takePreSteps(String user, String sid) {
        if (user == null || sid == null || sid.isEmpty()) return Collections.emptyList();
        List<Object[]> l = PRE_STEPS.remove(user.toUpperCase() + "|" + sid);
        long now = System.currentTimeMillis();
        PRE_STEPS.values().forEach(v -> v.removeIf(o -> now - (Long) o[0] > PRE_STEP_TTL_MS));   // forget abandoned ones
        PRE_STEPS.entrySet().removeIf(e -> e.getValue().isEmpty());
        if (l == null) return Collections.emptyList();
        List<String> out = new ArrayList<>();
        for (Object[] o : l) if (now - (Long) o[0] <= PRE_STEP_TTL_MS) out.add((String) o[1]);
        return out;
    }

    private static String missionOf(String message) {
        try {
            return new JSONObject(message).getJSONObject("UserHeader").optString("SpecialMission", "");
        } catch (Exception e) {
            return "";
        }
    }

    private static String preStepLabel(List<String> pre) {
        Set<String> names = new LinkedHashSet<>();
        for (String p : pre) {
            String m = missionOf(p);
            names.add("DeleteFreqDataset".equals(m) ? "xóa metadata và quyền liên quan"
                    : "RegisterFreqDataset".equals(m) ? "đăng ký metadata và quyền" : m);
        }
        return String.join(", ", names);
    }

    // ------------------------------------------------------------------ table-level rights (audit, then enforce)
    private static final Map<String, Object[]> ROLE_CACHE = new java.util.concurrent.ConcurrentHashMap<>();   // user -> {at, role}
    private static final Map<String, Object[]> RIGHTS_CACHE = new java.util.concurrent.ConcurrentHashMap<>(); // role -> {at, Set}
    private static final Map<String, long[]> AUTHZ_HITS = new java.util.concurrent.ConcurrentHashMap<>();
    private static volatile java.util.concurrent.ScheduledExecutorService authzFlusher;

    /**
     * Called by MultiRun for every grid read/save. A table outside the role's menus (VWSEC_ONLYROLE_MENUTABLES) is
     * recorded in DG_AUTHZ_LOG; with AUTHZ_MODE=ENFORCE a write is refused (the message is returned). ADMIN and
     * approved replays are not checked. In LOG mode this never refuses anything, even when the check itself fails.
     */
    public static String checkAccess(String action, JSONObject userHeader) {
        String mode = "LOG";
        boolean write = action != null && WRITE_ACTIONS.contains(action.trim().toUpperCase());
        try {
            mode = setting("AUTHZ_MODE", "LOG").toUpperCase();
            if ("OFF".equals(mode) || currentReplayId() > 0) return null;
            String user = userHeader.optString("User", "").trim();
            String table = normTable(userHeader.optString("TableName", ""));
            if (user.isEmpty() || table.isEmpty() || !IDENT.matcher(table).matches()) return null;
            String role = cachedRole(user);
            if ("ADMIN".equals(role)) return null;
            if (allowedTables(role).contains(table)) return null;
            if (!schemaObjects().contains(table)) return null;   // pseudo names the UI sends (e.g. GetAdditionalData)
            boolean block = write && "ENFORCE".equals(mode);
            recordAccess(user, role, table, action == null ? "" : action.trim().toUpperCase(), block);
            return block ? "Vai trò " + (role.isEmpty() ? "(không rõ)" : role) + " không có quyền ghi bảng " + table + "." : null;
        } catch (Exception e) {
            LOGGER.warn("governance: rights check failed: {}", e.getMessage());
            return write && "ENFORCE".equals(mode) ? "Không kiểm tra được quyền ghi bảng, thao tác bị từ chối." : null;
        }
    }

    private static volatile Set<String> schemaObjectSet = Collections.emptySet();
    private static volatile long schemaObjectsAt = 0;

    /** tables and views of the schema (refreshed every 10 minutes) */
    private static Set<String> schemaObjects() throws SQLException {
        if (System.currentTimeMillis() - schemaObjectsAt < 10 * 60_000 && !schemaObjectSet.isEmpty()) return schemaObjectSet;
        synchronized (GovernanceService.class) {
            if (System.currentTimeMillis() - schemaObjectsAt < 10 * 60_000 && !schemaObjectSet.isEmpty()) return schemaObjectSet;
            Set<String> s = new HashSet<>(65_536);
            try (Connection c = ConnPoolHikari.getOracleConn();
                 PreparedStatement ps = c.prepareStatement("SELECT OBJECT_NAME FROM USER_OBJECTS WHERE OBJECT_TYPE IN ('TABLE', 'VIEW')")) {
                ps.setFetchSize(5000);
                try (ResultSet rs = ps.executeQuery()) {
                    while (rs.next()) s.add(rs.getString(1).toUpperCase());
                }
            }
            schemaObjectSet = Collections.unmodifiableSet(s);
            schemaObjectsAt = System.currentTimeMillis();
            return schemaObjectSet;
        }
    }

    private static String cachedRole(String user) throws SQLException {
        String k = user.toUpperCase();
        Object[] e = ROLE_CACHE.get(k);
        if (e != null && System.currentTimeMillis() - (Long) e[0] < 60_000) return (String) e[1];
        String role;
        try (Connection c = ConnPoolHikari.getOracleConn()) {
            role = roleOf(c, user);
        }
        ROLE_CACHE.put(k, new Object[]{System.currentTimeMillis(), role});
        return role;
    }

    private static final Set<String> RIGHTS_TABLES = new HashSet<>(Arrays.asList(
            "SECTB_ROLE_PRIVILEGES", "SECTB_ROLE_DEF", "SECTB_USER_DEF", "PARTB_MENU_DEF", "ALLTB_DEF_TABLEMAP"));

    /** role -> tables and user -> role caches: dropped when a permission table changes (CacheChangeWatcher, approvals) */
    public static void invalidateRights() {
        RIGHTS_CACHE.clear();
        ROLE_CACHE.clear();
    }

    @SuppressWarnings("unchecked")
    private static Set<String> allowedTables(String role) throws SQLException {
        Object[] e = RIGHTS_CACHE.get(role);
        if (e != null && System.currentTimeMillis() - (Long) e[0] < 60_000) return (Set<String>) e[1];
        Set<String> s = new HashSet<>();
        try (Connection c = ConnPoolHikari.getOracleConn();
             PreparedStatement ps = c.prepareStatement("SELECT UPPER(TRIM(TABLE_CODE)) FROM VWSEC_ONLYROLE_MENUTABLES WHERE ROLE_CODE = ?"
                     + " UNION SELECT UPPER(TRIM(m.MENU_VIEW_NAME)) FROM PARTB_MENU_DEF m JOIN VWSEC_ONLYROLE_MENUTABLES r"
                     + " ON UPPER(TRIM(r.TABLE_CODE)) = UPPER(TRIM(m.MENU_TABLE_NAME)) WHERE r.ROLE_CODE = ? AND m.MENU_VIEW_NAME IS NOT NULL")) {
            ps.setString(1, role);
            ps.setString(2, role);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) if (rs.getString(1) != null) s.add(normTable(rs.getString(1)));
            }
        }
        Set<String> u = Collections.unmodifiableSet(s);
        RIGHTS_CACHE.put(role, new Object[]{System.currentTimeMillis(), u});
        return u;
    }

    private static void recordAccess(String user, String role, String table, String action, boolean blocked) {
        String day = java.time.LocalDate.now().toString();
        String key = day + "|" + user.toUpperCase() + "|" + role + "|" + table + "|" + action;
        long now = System.currentTimeMillis();
        AUTHZ_HITS.compute(key, (k, v) -> {
            if (v == null) return new long[]{1, blocked ? 1 : 0, now, now};
            v[0]++;
            if (blocked) v[1]++;
            v[3] = now;
            return v;
        });
        if (authzFlusher == null) startAuthzFlusher();
    }

    private static synchronized void startAuthzFlusher() {
        if (authzFlusher != null) return;
        java.util.concurrent.ScheduledExecutorService ex = java.util.concurrent.Executors.newSingleThreadScheduledExecutor(r -> {
            Thread t = new Thread(r, "dg-authz-log");
            t.setDaemon(true);
            return t;
        });
        ex.scheduleWithFixedDelay(GovernanceService::flushAuthzLog, 60, 60, java.util.concurrent.TimeUnit.SECONDS);
        authzFlusher = ex;
    }

    /** writes the aggregated hits to DG_AUTHZ_LOG (public for tests and a clean shutdown) */
    public static void flushAuthzLog() {
        if (AUTHZ_HITS.isEmpty()) return;
        Map<String, long[]> batch = new LinkedHashMap<>();
        for (String k : new ArrayList<>(AUTHZ_HITS.keySet())) {
            long[] v = AUTHZ_HITS.remove(k);
            if (v != null) batch.put(k, v);
        }
        if (batch.isEmpty()) return;
        try (Connection c = ConnPoolHikari.getOracleConn();
             PreparedStatement ps = c.prepareStatement("MERGE INTO DG_AUTHZ_LOG l USING (SELECT TO_DATE(?, 'YYYY-MM-DD') d, ? u, ? r, ? t, ? a,"
                     + " ? h, ? b, ? f, ? s FROM dual) x ON (l.LOG_DATE = x.d AND l.USER_CODE = x.u AND l.TABLE_NAME = x.t AND l.ACTION = x.a)"
                     + " WHEN MATCHED THEN UPDATE SET HITS = l.HITS + x.h, BLOCKED = l.BLOCKED + x.b, LAST_SEEN = x.s, ROLE_CODE = x.r"
                     + " WHEN NOT MATCHED THEN INSERT (LOG_DATE, USER_CODE, ROLE_CODE, TABLE_NAME, ACTION, HITS, BLOCKED, FIRST_SEEN, LAST_SEEN)"
                     + " VALUES (x.d, x.u, x.r, x.t, x.a, x.h, x.b, x.f, x.s)")) {
            for (Map.Entry<String, long[]> entry : batch.entrySet()) {
                String[] p = entry.getKey().split("\\|", -1);
                long[] v = entry.getValue();
                ps.setString(1, p[0]);
                ps.setString(2, trunc(p[1], 100));
                ps.setString(3, trunc(p[2], 60));
                ps.setString(4, trunc(p[3], 128));
                ps.setString(5, trunc(p[4], 20));
                ps.setLong(6, v[0]);
                ps.setLong(7, v[1]);
                ps.setTimestamp(8, new Timestamp(v[2]));
                ps.setTimestamp(9, new Timestamp(v[3]));
                ps.addBatch();
            }
            ps.executeBatch();
            commit(c);
        } catch (SQLException e) {
            for (Map.Entry<String, long[]> entry : batch.entrySet()) {
                long[] lost = entry.getValue();
                AUTHZ_HITS.compute(entry.getKey(), (k, cur) -> {
                    if (cur == null) return lost;
                    cur[0] += lost[0];
                    cur[1] += lost[1];
                    cur[2] = Math.min(cur[2], lost[2]);
                    cur[3] = Math.max(cur[3], lost[3]);
                    return cur;
                });
            }
            LOGGER.warn("governance: DG_AUTHZ_LOG not written ({} entries restored for retry): {}", batch.size(), e.getMessage());
        }
    }

    // ------------------------------------------------------------------ policy (ADMIN)
    private static JSONObject policy(Connection c, String role) throws SQLException {
        JSONObject o = new JSONObject();
        o.put("defaultGate", defaultGateOn());
        o.put("defaultCheckers", setting("DEFAULT_CHECKERS", "ADMIN,VNPT_ADMIN,VNPT_STEWARD"));
        o.put("authzMode", setting("AUTHZ_MODE", "LOG").toUpperCase());
        o.put("menuTables", menuTables.size());
        int exempt = 0, explicit = 0;
        for (Gate g : gates.values()) {
            if (g.enabled) explicit++;
            else if (menuTables.contains(g.table)) exempt++;
        }
        o.put("explicitGates", explicit);
        o.put("exemptTables", exempt);
        o.put("canEdit", "ADMIN".equalsIgnoreCase(role));
        // notifications leaving the platform (Notifier): e-mail needs SMTP_* in ParamJdbc.properties, Teams an incoming webhook
        o.put("notifyEmail", "Y".equalsIgnoreCase(setting("NOTIFY_EMAIL", "N")));
        o.put("smtpReady", vnpt.coe.bigdata.database.ClsJavaJdbc.gSmtpUser != null && !vnpt.coe.bigdata.database.ClsJavaJdbc.gSmtpUser.isEmpty());
        String hook = setting("TEAMS_WEBHOOK", "");
        String host = "";
        try {
            if (hook.startsWith("https://")) host = java.net.URI.create(hook).getHost();
        } catch (IllegalArgumentException e) {
            host = "(địa chỉ không hợp lệ)";
        }
        o.put("teamsHost", host == null ? "" : host);
        o.put("aiReady", AiAssist.configured());
        o.put("aiSuggest", "Y".equalsIgnoreCase(setting("AI_SUGGEST", "N")));
        o.put("aiModel", AiAssist.model());
        JSONArray top = new JSONArray();
        if ("ADMIN".equalsIgnoreCase(role)) {
            flushAuthzLog();
            try (PreparedStatement ps = c.prepareStatement("SELECT USER_CODE, ROLE_CODE, TABLE_NAME, ACTION, SUM(HITS), SUM(BLOCKED), MAX(LAST_SEEN)"
                    + " FROM DG_AUTHZ_LOG WHERE LOG_DATE >= TRUNC(SYSDATE) - 7 GROUP BY USER_CODE, ROLE_CODE, TABLE_NAME, ACTION"
                    + " ORDER BY CASE WHEN ACTION IN ('INSERT','UPDATE','DELETE','UPLOAD') THEN 0 ELSE 1 END, SUM(HITS) DESC FETCH FIRST 50 ROWS ONLY");
                 ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    top.put(new JSONObject().put("user", nz(rs.getString(1))).put("role", nz(rs.getString(2))).put("table", nz(rs.getString(3)))
                            .put("action", nz(rs.getString(4))).put("hits", rs.getLong(5)).put("blocked", rs.getLong(6))
                            .put("last", ts(rs.getTimestamp(7))));
                }
            } catch (SQLException e) {
                if (e.getErrorCode() != 942) throw e;
            }
        }
        o.put("outsideRights", top);
        return o;
    }

    private static JSONObject setPolicy(Connection c, String user, String role, JSONObject req) throws SQLException {
        if (!"ADMIN".equalsIgnoreCase(role)) throw new SecurityException("chỉ ADMIN được đổi chính sách quản trị");
        Map<String, String> upd = new LinkedHashMap<>();
        if (req.has("defaultGate")) upd.put("DEFAULT_GATE", req.optBoolean("defaultGate") ? "Y" : "N");
        if (req.has("authzMode")) {
            String m = req.optString("authzMode", "").trim().toUpperCase();
            if (!Arrays.asList("LOG", "ENFORCE", "OFF").contains(m)) throw new IllegalArgumentException("chế độ kiểm quyền không hợp lệ: " + m);
            upd.put("AUTHZ_MODE", m);
        }
        if (req.has("notifyEmail")) upd.put("NOTIFY_EMAIL", req.optBoolean("notifyEmail") ? "Y" : "N");
        if (req.has("aiSuggest")) upd.put("AI_SUGGEST", req.optBoolean("aiSuggest") ? "Y" : "N");
        if (req.has("teamsWebhook")) {
            String w = req.optString("teamsWebhook", "").trim();
            if (!w.isEmpty()) {
                if (!w.matches("^https://[A-Za-z0-9.-]+(/[\\x21-\\x7e]{1,1500})$")) {
                    throw new IllegalArgumentException("địa chỉ webhook Teams phải là https://...");
                }
                String host;
                try {
                    java.net.URI u = java.net.URI.create(w);
                    host = u.getHost() == null ? "" : u.getHost().toLowerCase();
                } catch (IllegalArgumentException e) {
                    throw new IllegalArgumentException("địa chỉ webhook Teams không hợp lệ");
                }
                boolean allowed = host.endsWith(".webhook.office.com") || host.endsWith(".logic.azure.com")
                        || host.endsWith(".api.powerplatform.com");
                if (!allowed) {
                    throw new IllegalArgumentException("webhook Teams chỉ chấp nhận tên miền chính thức (*.webhook.office.com, *.logic.azure.com)");
                }
            }
            upd.put("TEAMS_WEBHOOK", w.isEmpty() ? " " : w);
        }
        if (upd.isEmpty()) throw new IllegalArgumentException("không có thay đổi");
        for (Map.Entry<String, String> e : upd.entrySet()) {
            try (PreparedStatement ps = c.prepareStatement("MERGE INTO DG_SETTING s USING (SELECT ? k FROM dual) x ON (s.SETTING_KEY = x.k)"
                    + " WHEN MATCHED THEN UPDATE SET SETTING_VALUE = ?, UPDATED_USER = ?, UPDATED_TIME = SYSTIMESTAMP"
                    + " WHEN NOT MATCHED THEN INSERT (SETTING_KEY, SETTING_VALUE, UPDATED_USER) VALUES (?, ?, ?)")) {
                ps.setString(1, e.getKey());
                ps.setString(2, e.getValue());
                ps.setString(3, user);
                ps.setString(4, e.getKey());
                ps.setString(5, e.getValue());
                ps.setString(6, user);
                ps.executeUpdate();
            }
            LOGGER.warn("governance: policy {} = {} set by {}", e.getKey(), e.getValue(), user);
        }
        commit(c);
        invalidateGates();
        reloadGates();
        return policy(c, role);
    }

    // ------------------------------------------------------------------ home page (one cheap call)
    /**
     * Everything the home page shows: my work (approvals, my requests, my assets), platform data health (cached
     * scorecard figures), the latest decided changes and, for ADMIN, the policy state. Only small indexed queries
     * run per call; the scorecard view is read at most once a minute (assetKpis cache).
     */
    private static JSONObject home(Connection c, String user, String role) throws SQLException {
        JSONObject h = new JSONObject();
        h.put("summary", summary(c, user, role));
        h.put("kpi", assetKpis(c));
        int mine = 0;
        try (PreparedStatement ps = c.prepareStatement("SELECT COUNT(*), SUM(CASE WHEN LIFECYCLE <> 'PUBLISHED' THEN 1 ELSE 0 END) FROM DG_ASSET"
                + " WHERE UPPER(DATA_OWNER) = UPPER(?) OR UPPER(DATA_STEWARD) = UPPER(?) OR UPPER(TECH_OWNER) = UPPER(?)")) {
            ps.setString(1, user);
            ps.setString(2, user);
            ps.setString(3, user);
            try (ResultSet rs = ps.executeQuery()) {
                if (rs.next()) {
                    mine = rs.getInt(1);
                    h.put("myAssetsOpen", rs.getInt(2));
                }
            }
        } catch (SQLException e) {
            if (e.getErrorCode() != 942) throw e;           // no DG_ASSET (rolled back)
        }
        h.put("myAssets", mine);
        JSONArray recent = new JSONArray();
        try (PreparedStatement ps = c.prepareStatement("SELECT MYID, TARGET_TABLE, TARGET_OBJECT_ID, CR_ACTION, CR_TITLE, CR_DETAIL, REQUESTER_ID,"
                + " REQUESTER_ROLE, REQUESTED_AT, CR_STATUS, DS_REVIEWER, DS_REVIEWED_AT, ROW_COUNT, REVIEW_COMMENT FROM DICT_CHANGE_REQUEST"
                + " WHERE TARGET_OBJECT_TYPE = 'TABLE_DATA' ORDER BY NVL(DS_REVIEWED_AT, REQUESTED_AT) DESC FETCH FIRST 25 ROWS ONLY");
             ResultSet rs = ps.executeQuery()) {
            while (rs.next() && recent.length() < 8) {
                JSONObject r = rowSummary(rs);
                String tbl = r.optString("table", "").toUpperCase();
                if (tbl.startsWith("SEC") && !"ADMIN".equalsIgnoreCase(role) && !user.equalsIgnoreCase(r.optString("requester"))) continue;
                recent.put(r);
            }
        }
        h.put("recent", recent);
        if ("ADMIN".equalsIgnoreCase(role)) {
            JSONObject p = new JSONObject();
            p.put("defaultGate", defaultGateOn());
            p.put("authzMode", setting("AUTHZ_MODE", "LOG").toUpperCase());
            p.put("menuTables", menuTables.size());
            int outside = 0;
            try (PreparedStatement ps = c.prepareStatement("SELECT COUNT(*) FROM (SELECT DISTINCT USER_CODE, TABLE_NAME FROM DG_AUTHZ_LOG"
                    + " WHERE LOG_DATE >= TRUNC(SYSDATE) - 7 AND ACTION IN ('INSERT','UPDATE','DELETE','UPLOAD'))");
                 ResultSet rs = ps.executeQuery()) {
                if (rs.next()) outside = rs.getInt(1);
            } catch (SQLException e) {
                if (e.getErrorCode() != 942) throw e;
            }
            p.put("outsideWrites7d", outside);
            h.put("policy", p);
        }
        return h;
    }

    // ------------------------------------------------------------------ asset profile API
    private static final String ASSET_LIST_COLS = "ASSET_FQN, ASSET_TYPE, HAS_PROFILE, DISPLAY_NAME, DESCRIPTION, DESCRIPTION_HINT,"
            + " SOURCE_SYSTEM, DOMAIN_NAME, DATA_OWNER, DATA_STEWARD, LIFECYCLE, PERSONAL_DATA, PII_SUGGESTED, SCORE, MISSING,"
            + " PENDING_REQUESTS, REVIEW_OVERDUE";

    // ------------------------------------------------------------------ scorecard cache (VW_DG_ASSET_SCORECARD, ~1 s per read)
    private static volatile List<JSONObject> scorecardRows = null;
    private static volatile long scorecardAt = 0;
    private static final java.util.concurrent.atomic.AtomicBoolean scorecardLoading = new java.util.concurrent.atomic.AtomicBoolean(false);

    private static volatile String scorecardSig = "";

    /** a cheap fingerprint of DG_ASSET (a few ms): a card changed outside the platform (SQL, another tool) is seen at once */
    private static String assetSignature(Connection c) throws SQLException {
        try (PreparedStatement ps = c.prepareStatement("SELECT COUNT(*) || '|' || TO_CHAR(MAX(UPDATED_TIME), 'YYYYMMDDHH24MISS') || '|'"
                + " || SUM(ORA_HASH(ASSET_FQN || '|' || LIFECYCLE || '|' || DATA_OWNER || '|' || DATA_STEWARD || '|' || TO_CHAR(UPDATED_TIME, 'YYYYMMDDHH24MISS')))"
                + " FROM DG_ASSET");
             ResultSet rs = ps.executeQuery()) {
            return rs.next() ? String.valueOf(rs.getString(1)) : "";
        }
    }

    /**
     * every asset card with its computed fields: kept for a minute (refreshed in the background), reloaded at once when
     * DG_ASSET itself changed (fingerprint), so lists never show a card that was edited or removed.
     */
    static List<JSONObject> scorecard(Connection c) throws SQLException {
        List<JSONObject> rows = scorecardRows;
        long age = System.currentTimeMillis() - scorecardAt;
        String sig = assetSignature(c);
        if (rows != null && !sig.equals(scorecardSig)) {
            synchronized (GovernanceService.class) {
                if (!sig.equals(scorecardSig)) loadScorecard(c);
                return scorecardRows;
            }
        }
        if (rows != null && age < ASSET_CACHE_MS) return rows;
        if (rows != null) {
            if (scorecardLoading.compareAndSet(false, true)) {
                Thread t = new Thread(() -> {
                    try (Connection c2 = ConnPoolHikari.getOracleConn()) {
                        loadScorecard(c2);
                    } catch (Exception e) {
                        LOGGER.warn("governance: scorecard refresh failed: {}", e.getMessage());
                    } finally {
                        scorecardLoading.set(false);
                    }
                }, "dg-scorecard");
                t.setDaemon(true);
                t.start();
            }
            return rows;
        }
        synchronized (GovernanceService.class) {
            if (scorecardRows == null) loadScorecard(c);
            return scorecardRows;
        }
    }

    /**
     * 20261126: fill the workspace read caches right after start (scorecard ~1 s, @@VAR@@ usage ~4 s, menu tables,
     * glossary) in the background, so the first users after a restart do not wait for them.
     */
    public static void warmUp() {
        Thread t = new Thread(() -> {
            long t0 = System.currentTimeMillis();
            try (Connection c = ConnPoolHikari.getOracleConn()) {
                scorecard(c);
                WorkspaceService.warm(c);
                Insights.warm(c);
                Stewardship.warm(c);
                LOGGER.info("governance: read caches warmed in {} ms", System.currentTimeMillis() - t0);
            } catch (Exception e) {
                LOGGER.warn("governance: cache warm-up failed: {}", e.getMessage());
            }
        }, "dg-warmup");
        t.setDaemon(true);
        t.start();
    }

    static void invalidateScorecard() {
        scorecardAt = 0;
        assetKpiAt = 0;
    }

    private static void loadScorecard(Connection c) throws SQLException {
        String sig = assetSignature(c);
        List<JSONObject> out = new ArrayList<>();
        try (PreparedStatement ps = c.prepareStatement("SELECT * FROM VW_DG_ASSET_SCORECARD")) {
            ps.setQueryTimeout(60);
            ps.setFetchSize(500);
            try (ResultSet rs = ps.executeQuery()) {
                ResultSetMetaData md = rs.getMetaData();
                while (rs.next()) out.add(rowJson(rs, md));
            }
        }
        scorecardRows = Collections.unmodifiableList(out);
        scorecardSig = sig;
        scorecardAt = System.currentTimeMillis();
        assetKpiAt = 0;
    }

    private static JSONObject rowJson(ResultSet rs, ResultSetMetaData md) throws SQLException {
        JSONObject o = new JSONObject();
        for (int i = 1; i <= md.getColumnCount(); i++) {
            String col = md.getColumnName(i).toUpperCase();
            Object v;
            switch (md.getColumnType(i)) {
                case java.sql.Types.NUMERIC:
                case java.sql.Types.DECIMAL:
                case java.sql.Types.INTEGER:
                    java.math.BigDecimal n = rs.getBigDecimal(i);
                    v = n == null ? JSONObject.NULL : n;
                    break;
                case java.sql.Types.DATE:
                case java.sql.Types.TIMESTAMP:
                    Timestamp t = rs.getTimestamp(i);
                    v = t == null ? "" : ts(t).substring(0, Math.min(16, ts(t).length()));
                    break;
                default:
                    String s = rs.getString(i);
                    v = s == null ? "" : s;
            }
            o.put(col, v);
        }
        return o;
    }

    /** lower case without Vietnamese accents, for search */
    static String fold(String s) {
        if (s == null) return "";
        String n = java.text.Normalizer.normalize(s, java.text.Normalizer.Form.NFD).replaceAll("\\p{M}+", "");
        return n.replace('đ', 'd').replace('Đ', 'D').toLowerCase();
    }

    /** worklist of asset cards + platform-wide completeness figures (filtered in memory, from the scorecard cache) */
    private static JSONObject assets(Connection c, String user, String filter, String q) throws SQLException {
        List<String> filters = Arrays.asList("all", "mine", "unowned", "pii", "pending", "published", "overdue");
        if (!filters.contains(filter)) throw new IllegalArgumentException("bộ lọc không hợp lệ: " + filter);
        String term = fold(q == null ? "" : q.trim());
        List<JSONObject> hits = new ArrayList<>();
        for (JSONObject r : scorecard(c)) {
            switch (filter) {
                case "mine":
                    if (!(user.equalsIgnoreCase(r.optString("DATA_OWNER")) || user.equalsIgnoreCase(r.optString("DATA_STEWARD"))
                            || user.equalsIgnoreCase(r.optString("TECH_OWNER")))) continue;
                    break;
                case "unowned":
                    if (!r.optString("DATA_OWNER").isEmpty()) continue;
                    break;
                case "pii":
                    if (r.optString("PII_SUGGESTED").isEmpty() || !r.optString("PERSONAL_DATA").isEmpty()) continue;
                    break;
                case "pending":
                    if (r.optInt("PENDING_REQUESTS") <= 0) continue;
                    break;
                case "published":
                    if (!"PUBLISHED".equals(r.optString("LIFECYCLE"))) continue;
                    break;
                case "overdue":
                    if (!"Y".equals(r.optString("REVIEW_OVERDUE"))) continue;
                    break;
                default:
            }
            if (!term.isEmpty() && !fold(r.optString("ASSET_FQN") + " " + r.optString("DISPLAY_NAME") + " " + r.optString("DESCRIPTION") + " "
                    + r.optString("DESCRIPTION_HINT")).contains(term)) continue;
            hits.add(r);
        }
        hits.sort((x, y) -> {
            int p = Integer.compare(y.optInt("PENDING_REQUESTS"), x.optInt("PENDING_REQUESTS"));
            if (p != 0) return p;
            int sc = Integer.compare(y.optInt("SCORE"), x.optInt("SCORE"));
            return sc != 0 ? sc : x.optString("ASSET_FQN").compareTo(y.optString("ASSET_FQN"));
        });
        JSONArray items = new JSONArray();
        for (int i = 0; i < hits.size() && i < 200; i++) items.put(assetItem(hits.get(i)));
        return new JSONObject().put("items", items).put("total", hits.size()).put("kpi", assetKpis(c));
    }

    static JSONObject assetItem(JSONObject r) {
        JSONObject o = new JSONObject();
        o.put("fqn", r.optString("ASSET_FQN"));
        o.put("type", r.optString("ASSET_TYPE"));
        o.put("managed", "DATAGOV".equals(r.optString("SOURCE_SYSTEM")));
        o.put("hasProfile", "Y".equals(r.optString("HAS_PROFILE")));
        o.put("name", r.optString("DISPLAY_NAME"));
        String d = r.optString("DESCRIPTION");
        o.put("description", trunc(d.isEmpty() ? r.optString("DESCRIPTION_HINT") : d, 240));
        o.put("system", r.optString("SOURCE_SYSTEM"));
        o.put("domain", r.optString("DOMAIN_NAME"));
        o.put("owner", r.optString("DATA_OWNER"));
        o.put("steward", r.optString("DATA_STEWARD"));
        o.put("lifecycle", r.optString("LIFECYCLE"));
        o.put("personal", r.optString("PERSONAL_DATA"));
        o.put("piiSuggested", r.optString("PII_SUGGESTED"));
        o.put("category", r.optString("DATA_CATEGORY"));
        o.put("score", r.optInt("SCORE"));
        o.put("missing", r.optString("MISSING"));
        o.put("pending", r.optInt("PENDING_REQUESTS"));
        o.put("overdue", "Y".equals(r.optString("REVIEW_OVERDUE")));
        o.put("tier", r.optString("CRITICALITY"));
        o.put("tags", r.optString("TAGS"));
        return o;
    }

    private static JSONObject assetKpis(Connection c) throws SQLException {
        JSONObject cached = assetKpiCache;
        if (cached != null && System.currentTimeMillis() - assetKpiAt < ASSET_CACHE_MS) return cached;
        int assets = 0, scoreSum = 0, published = 0, owner = 0, desc = 0, pii = 0, classified = 0, overdue = 0, pending = 0;
        for (JSONObject r : scorecard(c)) {
            assets++;
            scoreSum += r.optInt("SCORE");
            if ("PUBLISHED".equals(r.optString("LIFECYCLE"))) published++;
            if (!r.optString("DATA_OWNER").isEmpty()) owner++;
            if (!r.optString("DESCRIPTION").trim().isEmpty()) desc++;
            if (!r.optString("PII_SUGGESTED").isEmpty() && r.optString("PERSONAL_DATA").isEmpty()) pii++;
            if (!r.optString("DATA_CATEGORY").isEmpty() && !r.optString("PERSONAL_DATA").isEmpty() && !r.optString("ACCESS_LEVEL").isEmpty()) classified++;
            if ("Y".equals(r.optString("REVIEW_OVERDUE"))) overdue++;
            pending += r.optInt("PENDING_REQUESTS");
        }
        JSONObject k = new JSONObject().put("assets", assets).put("avgScore", assets == 0 ? 0 : Math.round((float) scoreSum / assets))
                .put("published", published).put("withOwner", owner).put("withDescription", desc).put("piiToConfirm", pii)
                .put("classified", classified).put("overdue", overdue).put("pending", pending);
        assetKpiCache = k;
        assetKpiAt = System.currentTimeMillis();
        return k;
    }

    /** one asset card with everything the platform knows about it */
    private static JSONObject asset(Connection c, String user, String role, String fqnIn) throws SQLException {
        String fqn = checkFqn(fqnIn);
        JSONObject o;
        {                                                      // one card: always read fresh (~0.1 s), lists use the cache
            try (PreparedStatement ps = c.prepareStatement("SELECT * FROM VW_DG_ASSET_SCORECARD WHERE ASSET_FQN = ?")) {
                ps.setString(1, fqn);
                ps.setQueryTimeout(30);
                try (ResultSet rs = ps.executeQuery()) {
                    if (!rs.next()) throw new IllegalArgumentException("không tìm thấy tài sản " + fqn);
                    o = rowJson(rs, rs.getMetaData());
                }
            }
        }
        // people: show names next to codes
        JSONObject names = new JSONObject();
        for (String col : ASSET_PEOPLE) {
            String code = o.optString(col, "");
            if (!code.isEmpty()) names.put(col, userName(c, code));
        }
        String cb = o.optString("CERTIFIED_BY", "");
        if (!cb.isEmpty()) names.put("CERTIFIED_BY", userName(c, cb));
        o.put("names", names);
        // open change requests about this card
        JSONArray open = new JSONArray();
        try (PreparedStatement ps = c.prepareStatement("SELECT MYID, REQUESTER_ID, REQUESTED_AT, CR_DETAIL FROM DICT_CHANGE_REQUEST"
                + " WHERE TARGET_TABLE = ? AND TARGET_OBJECT_ID = ? AND CR_STATUS = 'PENDING' ORDER BY MYID DESC")) {
            ps.setString(1, ASSET_TABLE);
            ps.setString(2, fqn);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    open.put(new JSONObject().put("id", rs.getLong(1)).put("requester", nz(rs.getString(2)))
                            .put("requestedAt", ts(rs.getTimestamp(3))).put("reason", nz(rs.getString(4))));
                }
            }
        }
        o.put("openRequests", open);
        Gate g = gateFor(ASSET_TABLE);
        o.put("needsApproval", g != null && g.enabled);
        o.put("checkers", g == null ? "" : String.join(", ", g.checkerRoles));
        o.put("publishRequires", new JSONArray(PUBLISH_REQUIRES));
        return o;
    }

    /** choices for the card form: domains (taxonomy) and active users */
    private static JSONObject assetOptions(Connection c) throws SQLException {
        JSONObject cached = assetOptionsCache;
        if (cached != null && System.currentTimeMillis() - assetOptionsAt < 5 * ASSET_CACHE_MS) return cached;
        JSONArray domains = new JSONArray();
        try (PreparedStatement ps = c.prepareStatement("SELECT MY_CODE, CRITERIA_DESCRIPTION, MYLEVEL FROM PARTB_TAXONOMY_DOMAIN001"
                + " WHERE MY_CODE IS NOT NULL AND NVL(MYLEVEL, 0) > 0 ORDER BY MYLEVEL, MY_CODE");
             ResultSet rs = ps.executeQuery()) {
            while (rs.next()) {
                domains.put(new JSONObject().put("code", rs.getString(1)).put("name", nz(rs.getString(2))).put("level", rs.getInt(3)));
            }
        }
        JSONArray users = new JSONArray();
        try (PreparedStatement ps = c.prepareStatement("SELECT USER_CODE, USER_DESC, ROLE_CODE FROM SECTB_USER_DEF"
                + " WHERE NVL(UPPER(USER_STATUS), 'ENABLE') <> 'DISABLE' AND (USER_EXPIRY_DATE IS NULL OR USER_EXPIRY_DATE >= TRUNC(SYSDATE))"
                + " ORDER BY USER_CODE");
             ResultSet rs = ps.executeQuery()) {
            while (rs.next()) {
                users.put(new JSONObject().put("code", rs.getString(1)).put("name", nz(rs.getString(2))).put("role", nz(rs.getString(3))));
            }
        }
        JSONObject enums = new JSONObject();
        for (Map.Entry<String, Set<String>> e : ASSET_ENUM.entrySet()) enums.put(e.getKey(), new JSONArray(e.getValue()));
        JSONObject out = new JSONObject().put("domains", domains).put("users", users).put("enums", enums)
                .put("labels", new JSONObject(ASSET_LABELS)).put("publishRequires", new JSONArray(PUBLISH_REQUIRES));
        assetOptionsCache = out;
        assetOptionsAt = System.currentTimeMillis();
        return out;
    }

    private static final Pattern TAG = Pattern.compile("^[\\p{L}\\p{N} _.&/+#-]{1,40}$");

    /** comma separated tags: trimmed, de-duplicated (case-insensitive), at most 12 tags of 40 characters; null when none */
    static String tags(String v) {
        if (v == null) return null;
        Map<String, String> out = new LinkedHashMap<>();
        for (String p : v.split(",")) {
            String t = p.trim().replaceAll("\\s+", " ");
            if (t.isEmpty()) continue;
            if (!TAG.matcher(t).matches()) throw new IllegalArgumentException("thẻ không hợp lệ (tối đa 40 ký tự: chữ, số, khoảng trắng, . _ - / & + #): " + t);
            out.putIfAbsent(t.toLowerCase(java.util.Locale.ROOT), t);
        }
        if (out.size() > 12) throw new IllegalArgumentException("tối đa 12 thẻ cho một tài sản");
        String s = String.join(", ", out.values());
        return s.isEmpty() ? null : s;
    }

    /**
     * Tier (CRITICALITY) and tags for many assets at once, from the catalogue: ONE change request on DG_ASSET with a row
     * per asset (UPDATE of the card, INSERT of a new card), approved like any card change. tier: absent = keep,
     * "" = clear; addTags / removeTags are merged into each card's own tags.
     */
    private static JSONObject proposeAssets(Connection c, String user, String role, JSONObject req) throws Exception {
        if (!isAnyChecker(role)) throw new SecurityException("chỉ steward hoặc ADMIN được gắn tier / thẻ hàng loạt");
        JSONArray fq = req.optJSONArray("fqns");
        if (fq == null || fq.length() == 0) throw new IllegalArgumentException("chọn ít nhất một tài sản");
        if (fq.length() > 200) throw new IllegalArgumentException("tối đa 200 tài sản cho một đề xuất");
        String tier = req.has("tier") && !req.isNull("tier") ? req.optString("tier", "").trim().toUpperCase() : null;
        if (tier != null && !tier.isEmpty() && !ASSET_ENUM.get("CRITICALITY").contains(tier)) throw new IllegalArgumentException("tier không hợp lệ: " + tier);
        List<String> add = new ArrayList<>(), remove = new ArrayList<>();
        JSONArray a = req.optJSONArray("addTags"), r = req.optJSONArray("removeTags");
        if (a != null) for (int i = 0; i < a.length(); i++) { String t = tags(a.optString(i)); if (t != null) add.add(t); }
        if (r != null) for (int i = 0; i < r.length(); i++) { String t = r.optString(i).trim(); if (!t.isEmpty()) remove.add(t.toLowerCase(java.util.Locale.ROOT)); }
        if (tier == null && add.isEmpty() && remove.isEmpty()) throw new IllegalArgumentException("chưa chọn tier hoặc thẻ");
        List<String> cols = columns(c, ASSET_TABLE);
        if (!cols.contains("TAGS")) throw new IllegalStateException("chưa có cột DG_ASSET.TAGS (chạy SQL/governance_20261120/07_workspace_v3.sql)");
        JSONObject ins = new JSONObject(), upd = new JSONObject();
        List<String> changed = new ArrayList<>();
        int n = 0;
        for (int i = 0; i < fq.length(); i++) {
            String fqn = checkFqn(fq.optString(i));
            String rowid = null, curTier = null, curTags = null, type = null, system = null;
            try (PreparedStatement ps = c.prepareStatement("SELECT ROWIDTOCHAR(ROWID), CRITICALITY, TAGS FROM DG_ASSET WHERE ASSET_FQN = ?")) {
                ps.setString(1, fqn);
                try (ResultSet rs = ps.executeQuery()) {
                    if (rs.next()) { rowid = rs.getString(1); curTier = rs.getString(2); curTags = rs.getString(3); }
                }
            }
            if (rowid == null) {
                try (PreparedStatement ps = c.prepareStatement("SELECT ASSET_TYPE, SOURCE_SYSTEM FROM VW_DG_ASSET_SCORECARD WHERE ASSET_FQN = ?")) {
                    ps.setString(1, fqn);
                    ps.setQueryTimeout(30);
                    try (ResultSet rs = ps.executeQuery()) {
                        if (!rs.next()) throw new IllegalArgumentException("không tìm thấy tài sản " + fqn);
                        type = rs.getString(1);
                        system = rs.getString(2);
                    }
                }
            }
            String newTier = tier == null ? curTier : (tier.isEmpty() ? null : tier);
            Map<String, String> tagSet = new LinkedHashMap<>();
            if (curTags != null) for (String t : curTags.split(",")) if (!t.trim().isEmpty()) tagSet.put(t.trim().toLowerCase(java.util.Locale.ROOT), t.trim());
            for (String t : add) tagSet.putIfAbsent(t.toLowerCase(java.util.Locale.ROOT), t);
            for (String t : remove) tagSet.remove(t);
            String newTags = tags(String.join(",", tagSet.values()));
            if (Objects.equals(blank(curTier), newTier) && Objects.equals(tags(curTags), newTags)) continue;
            JSONObject vals = new JSONObject();
            if (rowid == null) {
                putCol(vals, cols, "ASSET_FQN", fqn);
                putCol(vals, cols, "ASSET_TYPE", type == null ? "TABLE" : type);
                if (system != null) putCol(vals, cols, "SOURCE_SYSTEM", trunc(system, 100));
                putCol(vals, cols, "LIFECYCLE", "DRAFT");
                putCol(vals, cols, "CREATED_USER", user);
                if (newTier != null) putCol(vals, cols, "CRITICALITY", newTier);
                if (newTags != null) putCol(vals, cols, "TAGS", newTags);
                putCol(vals, cols, "UPDATED_USER", user);
                ins.put(String.valueOf(++n), new JSONObject().put("Data", vals));
            } else {
                putCol(vals, cols, "ASSET_FQN", fqn);
                putCol(vals, cols, "CRITICALITY", newTier == null ? "" : newTier);
                putCol(vals, cols, "TAGS", newTags == null ? "" : newTags);
                putCol(vals, cols, "UPDATED_USER", user);
                upd.put(String.valueOf(++n), new JSONObject().put("Key", rowid).put("Data", vals));
            }
            changed.add(fqn);
        }
        if (n == 0) throw new IllegalArgumentException("các tài sản đã chọn đã có đúng tier / thẻ này");
        JSONObject msg = WorkspaceService.crudMessage(user, ASSET_TABLE, "DgAssetBulk", ins, upd, new JSONObject());
        String reason = req.optString("text", "").trim();
        if (reason.isEmpty()) {
            reason = "Gắn " + (tier == null ? "" : tier.isEmpty() ? "bỏ tier, " : tier + ", ") + (add.isEmpty() ? "" : "thẻ " + String.join(", ", add) + " ")
                    + (remove.isEmpty() ? "" : "bỏ thẻ " + String.join(", ", remove) + " ") + "cho " + changed.size() + " tài sản";
        }
        JSONObject out = submit(msg.getJSONObject("UserHeader"), msg, changed.size() == 1 ? changed.get(0) : "*", reason);
        invalidateScorecard();
        return out.put("assets", changed.size()).put("fqns", new JSONArray(changed));
    }

    private static String blank(String s) {
        return s == null || s.trim().isEmpty() ? null : s.trim();
    }

    /**
     * Propose changes to an asset card. The change is written as a normal grid save on DG_ASSET (UPDATE of the card by
     * ROWID, or INSERT when the asset has no card yet) and goes through exactly the same path as any save: held as a
     * change request when DG_ASSET is gated (default), applied at once otherwise.
     */
    private static JSONObject proposeAsset(Connection c, String user, String fqnIn, JSONObject fields, String reason) throws Exception {
        String fqn = checkFqn(fqnIn);
        if (fields == null || fields.length() == 0) throw new IllegalArgumentException("không có trường nào để cập nhật");
        // current card
        Map<String, String> cur = new LinkedHashMap<>();
        String rowid = null;
        try (PreparedStatement ps = c.prepareStatement("SELECT ROWIDTOCHAR(a.ROWID) RID, a.* FROM DG_ASSET a WHERE ASSET_FQN = ?")) {
            ps.setString(1, fqn);
            try (ResultSet rs = ps.executeQuery()) {
                if (rs.next()) {
                    rowid = rs.getString("RID");
                    ResultSetMetaData md = rs.getMetaData();
                    for (int i = 2; i <= md.getColumnCount(); i++) cur.put(md.getColumnName(i).toUpperCase(), rs.getString(i));
                }
            }
        }
        String assetType = cur.get("ASSET_TYPE");
        String sourceSystem = cur.get("SOURCE_SYSTEM");
        if (rowid == null) {                                  // known asset without a card yet -> INSERT
            try (PreparedStatement ps = c.prepareStatement("SELECT ASSET_TYPE, SOURCE_SYSTEM FROM VW_DG_ASSET_SCORECARD WHERE ASSET_FQN = ?")) {
                ps.setString(1, fqn);
                ps.setQueryTimeout(30);
                try (ResultSet rs = ps.executeQuery()) {
                    if (!rs.next()) throw new IllegalArgumentException("không tìm thấy tài sản " + fqn);
                    assetType = rs.getString(1);
                    sourceSystem = rs.getString(2);
                }
            }
        }
        // validate and keep only real changes
        Map<String, String> changes = new LinkedHashMap<>();
        for (String key : fields.keySet()) {
            String col = key.trim().toUpperCase();
            Object raw = fields.opt(key);
            String v = raw == null || raw == JSONObject.NULL ? null : raw.toString().trim();
            if (v != null && v.isEmpty()) v = null;
            if ("TAGS".equals(col)) {
                v = tags(v);
            } else if (ASSET_TEXT.containsKey(col)) {
                if (v != null && v.length() > ASSET_TEXT.get(col)) {
                    throw new IllegalArgumentException(ASSET_LABELS.getOrDefault(col, col) + " dài quá " + ASSET_TEXT.get(col) + " ký tự");
                }
            } else if (ASSET_ENUM.containsKey(col)) {
                if (v != null) {
                    v = v.toUpperCase();
                    if (!ASSET_ENUM.get(col).contains(v)) throw new IllegalArgumentException(ASSET_LABELS.getOrDefault(col, col) + " không hợp lệ: " + v);
                }
            } else if (ASSET_PEOPLE.contains(col)) {
                if (v != null) {
                    String code = userCode(c, v);
                    if (code == null) throw new IllegalArgumentException(ASSET_LABELS.getOrDefault(col, col) + ": không có tài khoản " + v);
                    v = code;
                }
            } else if ("DOMAIN_CODE".equals(col)) {
                if (v != null && !domainExists(c, v)) throw new IllegalArgumentException("miền dữ liệu không tồn tại: " + v);
            } else {
                throw new IllegalArgumentException("trường không được phép đề xuất: " + key);
            }
            String old = cur.get(col);
            if (!Objects.equals(old == null || old.trim().isEmpty() ? null : old.trim(), v)) changes.put(col, v);
        }
        if (changes.isEmpty()) throw new IllegalArgumentException("không có thay đổi nào so với hồ sơ hiện tại");
        // a card can be PUBLISHED (certified) only when the essentials are filled in
        Map<String, String> after = new LinkedHashMap<>(cur);
        after.putAll(changes);
        if ("PUBLISHED".equals(after.get("LIFECYCLE"))) {
            List<String> lack = new ArrayList<>();
            for (String col : PUBLISH_REQUIRES) {
                String v = after.get(col);
                if (v == null || v.trim().isEmpty()) lack.add(ASSET_LABELS.getOrDefault(col, col));
            }
            if (!lack.isEmpty()) throw new IllegalArgumentException("chưa thể công bố: còn thiếu " + String.join(", ", lack));
        }
        // the save as the grid would send it (1-based column positions, see buildDiff)
        List<String> cols = columns(c, ASSET_TABLE);
        if (cols.isEmpty()) throw new IllegalStateException("chưa có bảng DG_ASSET (chạy SQL/governance_20261120/02_asset_profile.sql)");
        JSONObject vals = new JSONObject();
        boolean insert = rowid == null;
        if (insert) {
            putCol(vals, cols, "ASSET_FQN", fqn);
            putCol(vals, cols, "ASSET_TYPE", assetType == null ? "TABLE" : assetType);
            if (sourceSystem != null) putCol(vals, cols, "SOURCE_SYSTEM", trunc(sourceSystem, 100));
            if (!changes.containsKey("LIFECYCLE")) putCol(vals, cols, "LIFECYCLE", "DRAFT");
            putCol(vals, cols, "CREATED_USER", user);
        }
        for (Map.Entry<String, String> e : changes.entrySet()) {
            if (insert && e.getValue() == null) continue;
            putCol(vals, cols, e.getKey(), e.getValue() == null ? "" : e.getValue());
        }
        putCol(vals, cols, "UPDATED_USER", user);
        JSONObject h = new JSONObject();
        h.put("User", user);
        h.put("SocketId", "");
        h.put("SocketChannel", "DgGovApply");
        h.put("MyAction", "UPDATE");
        h.put("TableName", ASSET_TABLE);
        h.put("SpecialMission", "No");
        h.put("SpecialMessage", new JSONObject());
        h.put("SpecialMenuItem", "DgAssetProfile");
        h.put("RequestId", "dgasset-" + System.nanoTime());
        h.put("KeyLockView", "");
        JSONObject row = new JSONObject().put("Data", vals);
        if (!insert) row.put("Key", rowid);
        JSONObject act = new JSONObject().put("INSERT", new JSONObject()).put("UPDATE", new JSONObject()).put("DELETE", new JSONObject());
        act.getJSONObject(insert ? "INSERT" : "UPDATE").put("1", row);
        JSONObject msg = new JSONObject().put("UserHeader", h)
                .put("Data", new JSONObject().put("UserData", new JSONObject(h.toString())).put("ActionArray", new JSONArray().put(act)));

        JSONObject out = new JSONObject().put("fqn", fqn).put("fields", new JSONArray(changes.keySet()));
        Gate g = gateFor(ASSET_TABLE);
        if (g != null && g.enabled) {
            JSONObject held = hold("UPDATE", h, msg, fqn, reason);
            if (held == null || !"PENDING".equals(held.optString("Status"))) {
                throw new IllegalStateException(held == null ? "không tạo được đề xuất" : held.optString("Message"));
            }
            invalidateScorecard();
            return out.put("status", "PENDING").put("id", held.getLong("Id")).put("message", held.optString("Message"));
        }
        // no approval required for DG_ASSET right now: save through the normal pipeline and report its answer
        String result;
        CAPTURE.set(Boolean.TRUE);
        REPLAY_RESULT.remove();
        try {
            MultiRun.fnPub2DB(msg.toString());
            result = REPLAY_RESULT.get();
        } finally {
            CAPTURE.remove();
            REPLAY_RESULT.remove();
        }
        String failure = failureOf(result);
        invalidateScorecard();
        if (failure != null) return out.put("status", "FAILED").put("error", trunc(failure, 2000));
        return out.put("status", "APPLIED").put("message", "Đã lưu hồ sơ " + fqn + ".");
    }

    /**
     * A save built on the server (workspace data tab, glossary): held as a change request when the table is gated,
     * otherwise run at once through the normal pipeline. Returns {status PENDING|APPLIED|FAILED, id?, message|error}.
     */
    static JSONObject submit(JSONObject header, JSONObject msg, String objectId, String reason) throws Exception {
        checkShape(msg);
        String table = normTable(header.optString("TableName", ""));
        Gate g = gateFor(table);
        if (g != null && g.enabled) {
            JSONObject held = hold("UPDATE", header, msg, objectId, reason);
            if (held != null) {
                if (!"PENDING".equals(held.optString("Status"))) throw new IllegalStateException(held.optString("Message"));
                return new JSONObject().put("status", "PENDING").put("id", held.getLong("Id")).put("message", held.optString("Message"));
            }
            // null: ADMIN emergency mode (already logged as an EMERGENCY request) or nothing left after the row guards
        }
        String result;
        CAPTURE.set(Boolean.TRUE);
        REPLAY_RESULT.remove();
        try {
            MultiRun.fnPub2DB(msg.toString());
            result = REPLAY_RESULT.get();
        } finally {
            CAPTURE.remove();
            REPLAY_RESULT.remove();
        }
        String failure = failureOf(result);
        if (failure != null) return new JSONObject().put("status", "FAILED").put("error", trunc(failure, 2000));
        return new JSONObject().put("status", "APPLIED").put("message", "Đã lưu.");
    }

    /**
     * A save built on the server must have the grid's shape: PR_CRUD_HANDLER001 answers the same for a row it wrote and for
     * a row it could not read (e.g. an INSERT entry without its "Data" object), so a malformed save would be "APPLIED" on
     * approval and change nothing. INSERT {"n":{"Data":{pos:value}}}, UPDATE {"n":{"Key":rowid,"Data":{pos:value}}},
     * DELETE {"n":{"Data":rowid}}.
     */
    static void checkShape(JSONObject msg) {
        JSONObject data = msg == null ? null : msg.optJSONObject("Data");
        JSONArray acts = data == null ? null : data.optJSONArray("ActionArray");
        if (acts == null || acts.length() == 0) throw new IllegalStateException("đề xuất không có thao tác");
        int n = 0;
        for (int i = 0; i < acts.length(); i++) {
            JSONObject a = acts.optJSONObject(i);
            if (a == null) throw new IllegalStateException("thao tác không đúng định dạng");
            for (String kind : new String[]{"INSERT", "UPDATE", "DELETE"}) {
                JSONObject rows = a.optJSONObject(kind);
                if (rows == null) continue;
                for (String k : rows.keySet()) {
                    JSONObject r = rows.optJSONObject(k);
                    boolean ok = r != null;
                    if (ok && "DELETE".equals(kind)) ok = !r.optString("Data", "").trim().isEmpty();
                    else if (ok) {
                        JSONObject d = r.optJSONObject("Data");
                        ok = d != null && d.length() > 0 && d.keySet().stream().allMatch(c -> c.matches("\\d{1,4}"));
                        if (ok && "UPDATE".equals(kind)) ok = !r.optString("Key", "").trim().isEmpty();
                    }
                    if (!ok) throw new IllegalStateException(kind + " dòng " + k + " không đúng định dạng lưu của lưới");
                    n++;
                }
            }
        }
        if (n == 0) throw new IllegalArgumentException("không có thay đổi nào");
    }

    /** package access for WorkspaceService */
    static Set<String> roleTables(String role) throws SQLException {
        return allowedTables(role);
    }

    static List<String> tableColumns(Connection c, String table) throws SQLException {
        return columns(c, table);
    }

    private static void putCol(JSONObject vals, List<String> cols, String col, String value) {
        int i = cols.indexOf(col);
        if (i < 0) throw new IllegalStateException("DG_ASSET thiếu cột " + col);
        vals.put(String.valueOf(i + 1), value);
    }

    private static String checkFqn(String fqnIn) {
        String fqn = fqnIn == null ? "" : fqnIn.trim().toUpperCase();
        if (!FQN.matcher(fqn).matches()) throw new IllegalArgumentException("định danh tài sản không hợp lệ: " + fqnIn);
        return fqn;
    }

    private static String userCode(Connection c, String code) throws SQLException {
        try (PreparedStatement ps = c.prepareStatement("SELECT MAX(USER_CODE) FROM SECTB_USER_DEF WHERE UPPER(USER_CODE) = UPPER(?)")) {
            ps.setString(1, code);
            try (ResultSet rs = ps.executeQuery()) {
                return rs.next() ? rs.getString(1) : null;
            }
        }
    }

    private static String userName(Connection c, String code) {
        try (PreparedStatement ps = c.prepareStatement("SELECT MAX(USER_DESC) FROM SECTB_USER_DEF WHERE UPPER(USER_CODE) = UPPER(?)")) {
            ps.setString(1, code);
            try (ResultSet rs = ps.executeQuery()) {
                String n = rs.next() ? rs.getString(1) : null;
                return n == null ? "" : n;
            }
        } catch (SQLException e) {
            return "";
        }
    }

    private static boolean domainExists(Connection c, String code) throws SQLException {
        try (PreparedStatement ps = c.prepareStatement("SELECT COUNT(*) FROM PARTB_TAXONOMY_DOMAIN001 WHERE MY_CODE = ?")) {
            ps.setString(1, code);
            try (ResultSet rs = ps.executeQuery()) {
                return rs.next() && rs.getInt(1) > 0;
            }
        }
    }

    // ------------------------------------------------------------------ helpers
    /** access requests (CR_ACTION = ACCESS) are decided by an ADMIN other than the requester */
    static boolean canDecide(String user, String role, String table, String requester, String action) {
        if ("ACCESS".equalsIgnoreCase(action)) {
            return "ADMIN".equalsIgnoreCase(role) && (user == null || !user.equalsIgnoreCase(requester));
        }
        return canDecide(user, role, table, requester);
    }

    static boolean canDecide(String user, String role, String table, String requester) {
        Gate g = gateFor(table);
        Set<String> roles = g != null ? g.checkerRoles : new HashSet<>(Collections.singletonList(DEFAULT_CHECKERS));
        if (role == null || !roles.contains(role.toUpperCase())) return false;
        boolean self = user != null && user.equalsIgnoreCase(requester);
        return !self || (g != null && g.allowSelf);
    }

    static boolean isAnyChecker(String role) {
        if (role == null || role.isEmpty()) return false;
        if (System.currentTimeMillis() - gatesLoadedAt > GATE_TTL_MS) reloadGates();
        for (Gate g : gates.values()) {
            if (g.checkerRoles.contains(role.toUpperCase())) return true;
        }
        if (defaultGateOn()) {
            for (String r : setting("DEFAULT_CHECKERS", "").split(",")) if (r.trim().equalsIgnoreCase(role)) return true;
        }
        return "ADMIN".equalsIgnoreCase(role);
    }

    static String roleOf(Connection c, String user) throws SQLException {
        try (PreparedStatement ps = c.prepareStatement("SELECT ROLE_CODE FROM SECTB_USER_DEF WHERE UPPER(USER_CODE) = UPPER(?)")) {
            ps.setString(1, user);
            try (ResultSet rs = ps.executeQuery()) {
                return rs.next() && rs.getString(1) != null ? rs.getString(1).trim().toUpperCase() : "";
            }
        }
    }

    private static int countRows(JSONObject data) {
        int n = 0;
        JSONArray arr = data == null ? null : data.optJSONArray("ActionArray");
        if (arr == null) return 0;
        for (int i = 0; i < arr.length(); i++) {
            JSONObject el = arr.optJSONObject(i);
            if (el == null) continue;
            boolean hasOps = false;
            for (String op : new String[]{"INSERT", "UPDATE", "DELETE"}) {
                JSONObject o = el.optJSONObject(op);
                if (o != null) {
                    n += o.length();
                    hasOps = true;
                }
            }
            if (!hasOps) n++;                                   // UPLOAD rows are plain objects
        }
        return n;
    }

    private static String titleFor(String action, int rows, String table, Connection c) {
        String verb;
        switch (action.toUpperCase()) {
            case "INSERT": verb = "Thêm"; break;
            case "DELETE": verb = "Xóa"; break;
            case "UPLOAD": verb = "Nhập"; break;
            default: verb = "Thay đổi";
        }
        String desc = tableDesc(c, table);
        return verb + " " + rows + " dòng · " + (desc.isEmpty() ? table : desc + " (" + table + ")");
    }

    private static String tableDesc(Connection c, String table) {
        try (PreparedStatement ps = c.prepareStatement("SELECT MAX(MENU_DESC_VN) FROM PARTB_MENU_DEF WHERE UPPER(MENU_TABLE_NAME) = ?")) {
            ps.setString(1, table);
            try (ResultSet rs = ps.executeQuery()) {
                return rs.next() && rs.getString(1) != null ? rs.getString(1) : "";
            }
        } catch (SQLException e) {
            return "";
        }
    }

    /** column index (as the UI sends it, 1-based, ordered by column_id like VW_ALL_COLUMN001) -> column name */
    private static List<String> columns(Connection c, String table) throws SQLException {
        List<String> cols = new ArrayList<>();
        try (PreparedStatement ps = c.prepareStatement("SELECT COLUMN_NAME FROM USER_TAB_COLUMNS WHERE TABLE_NAME = ? ORDER BY COLUMN_ID")) {
            ps.setString(1, table);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) cols.add(rs.getString(1));
            }
        }
        return cols;
    }

    private static Map<String, String> labels(Connection c, String table) {
        Map<String, String> m = new HashMap<>();
        if (ASSET_TABLE.equalsIgnoreCase(table)) m.putAll(ASSET_LABELS);
        try (PreparedStatement ps = c.prepareStatement("SELECT FIELD_CODE, MAX(FIELD_DESC) FROM ALLTB_DEF_ALLTABLES001 WHERE TABLE_CODE = ? GROUP BY FIELD_CODE")) {
            ps.setString(1, table);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) if (rs.getString(1) != null && rs.getString(2) != null) m.put(rs.getString(1).toUpperCase(), rs.getString(2));
            }
        } catch (SQLException e) {
            LOGGER.debug("governance: no labels for {}: {}", table, e.getMessage());
        }
        return m;
    }

    /** Field-level diff for the reviewer; best effort, never blocks storing the request. */
    static JSONArray buildDiff(Connection c, String table, JSONObject data) {
        JSONArray out = new JSONArray();
        try {
            if (data == null || !IDENT.matcher(table).matches()) return out;
            List<String> cols = columns(c, table);
            Map<String, String> lab = labels(c, table);
            JSONArray arr = data.optJSONArray("ActionArray");
            if (arr == null) return out;
            int rows = 0;
            for (int i = 0; i < arr.length() && rows < MAX_DIFF_ROWS; i++) {
                JSONObject el = arr.optJSONObject(i);
                if (el == null) continue;
                for (String op : new String[]{"UPDATE", "INSERT", "DELETE"}) {
                    JSONObject ops = el.optJSONObject(op);
                    if (ops == null) continue;
                    for (String k : ops.keySet()) {
                        if (rows++ >= MAX_DIFF_ROWS) break;
                        JSONObject row = ops.optJSONObject(k);
                        if (row == null) continue;
                        // UPDATE rows carry the rowid in "Key"; DELETE rows send it as the "Data" string
                        String rowid = row.optString("Key", "");
                        if (rowid.isEmpty() && row.opt("Data") instanceof String) rowid = row.getString("Data").trim();
                        JSONObject vals = row.optJSONObject("Data");
                        Map<String, String> current = "INSERT".equals(op) || rowid.isEmpty() ? Collections.emptyMap() : currentRow(c, table, rowid);
                        JSONObject entry = new JSONObject();
                        entry.put("op", op);
                        entry.put("rowKey", rowid);
                        JSONArray fields = new JSONArray();
                        if (vals != null && !"DELETE".equals(op)) {
                            for (String idx : vals.keySet()) {
                                int n;
                                try { n = Integer.parseInt(idx); } catch (NumberFormatException e) { continue; }
                                if (n <= 0 || n > cols.size()) continue;
                                String col = cols.get(n - 1);
                                Object v = vals.opt(idx);
                                String nv = v == null || v == JSONObject.NULL ? null : trunc(v.toString(), MAX_VALUE_LEN);
                                if ("INSERT".equals(op) && nv == null) continue;
                                JSONObject f = new JSONObject();
                                f.put("field", col);
                                f.put("label", lab.getOrDefault(col, col));
                                f.put("old", current.containsKey(col) ? (current.get(col) == null ? JSONObject.NULL : current.get(col)) : JSONObject.NULL);
                                f.put("new", nv == null ? JSONObject.NULL : nv);
                                fields.put(f);
                            }
                        } else if ("DELETE".equals(op)) {
                            int shown = 0;
                            for (Map.Entry<String, String> e : current.entrySet()) {
                                if (shown++ >= 12) break;
                                JSONObject f = new JSONObject();
                                f.put("field", e.getKey());
                                f.put("label", lab.getOrDefault(e.getKey(), e.getKey()));
                                f.put("old", e.getValue() == null ? JSONObject.NULL : e.getValue());
                                f.put("new", JSONObject.NULL);
                                fields.put(f);
                            }
                        }
                        entry.put("fields", fields);
                        out.put(entry);
                    }
                }
            }
        } catch (Exception e) {
            LOGGER.warn("governance: diff for {} incomplete: {}", table, e.getMessage());
        }
        return out;
    }

    private static Map<String, String> currentRow(Connection c, String table, String rowid) {
        Map<String, String> m = new java.util.LinkedHashMap<>();
        if (!rowid.matches("^[A-Za-z0-9+/]{18}$")) return m;            // plain ROWID only
        try (PreparedStatement ps = c.prepareStatement("SELECT * FROM " + table + " WHERE ROWID = CHARTOROWID(?)")) {
            ps.setString(1, rowid);
            ps.setQueryTimeout(10);
            try (ResultSet rs = ps.executeQuery()) {
                if (rs.next()) {
                    ResultSetMetaData md = rs.getMetaData();
                    for (int i = 1; i <= md.getColumnCount(); i++) {
                        String v;
                        try { v = rs.getString(i); } catch (SQLException e) { v = "(không đọc được)"; }
                        m.put(md.getColumnName(i).toUpperCase(), v == null ? null : trunc(v, MAX_VALUE_LEN));
                    }
                }
            }
        } catch (SQLException e) {
            LOGGER.debug("governance: current row of {} {}: {}", table, rowid, e.getMessage());
        }
        return m;
    }

    /** Hikari connections are auto-commit by default: ojdbc refuses commit() then. */
    private static void commit(Connection c) throws SQLException {
        if (!c.getAutoCommit()) c.commit();
    }

    private static void rollback(Connection c) {
        try {
            if (!c.getAutoCommit()) c.rollback();
        } catch (SQLException ignored) {
            // nothing to undo
        }
    }

    private static String trunc(String s, int n) {
        if (s == null) return null;
        return s.length() <= n ? s : s.substring(0, n);
    }

    private static String nz(String s) {
        return s == null ? "" : s;
    }

    private static String ts(Timestamp t) {
        return t == null ? "" : t.toLocalDateTime().toString().replace('T', ' ');
    }
}
