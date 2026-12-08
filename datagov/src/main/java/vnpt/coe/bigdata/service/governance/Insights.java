package vnpt.coe.bigdata.service.governance;

import org.json.JSONArray;
import org.json.JSONObject;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Read side of the task pages of the workspace (2026-11-21): people and permissions, data security, data quality,
 * system variables (@@VAR@@) and rules. Every change made from these pages goes through WorkspaceService.proposeRows
 * (a change request on the underlying table: SECTB_USER_DEF, SECTB_ROLE_PRIVILEGES, PARTB_STATIC_ALLCODES[_PRO]).
 */
final class Insights {
    private static final Pattern VAR = Pattern.compile("@@[A-Za-z0-9_]+@@");
    private static final Pattern CODE = Pattern.compile("^[A-Za-z0-9_.$#-]{1,100}$");
    private static volatile Map<String, Integer> varUsage = null;
    private static volatile long varUsageAt = 0;

    private Insights() {
    }

    static JSONObject handle(Connection c, String user, String role, String op, JSONObject req) throws Exception {
        switch (op) {
            case "people":
                admin(role);
                return people(c);
            case "role":
                admin(role);
                return role(c, code(req));
            case "security":
                return security(c, role);
            case "quality":
                return quality(c);
            case "variables":
                return variables(c, req.optBoolean("refresh", false));
            default:
                throw new IllegalArgumentException("op không hợp lệ: " + op);
        }
    }

    private static void admin(String role) {
        if (!"ADMIN".equalsIgnoreCase(role)) throw new SecurityException("chỉ ADMIN xem được trang người dùng và phân quyền");
    }

    private static String code(JSONObject req) {
        String c = req.optString("code", "").trim();
        if (!CODE.matcher(c).matches()) throw new IllegalArgumentException("mã không hợp lệ");
        return c;
    }

    // ------------------------------------------------------------------ people and permissions
    private static JSONObject people(Connection c) throws SQLException {
        Map<String, Integer> scopes = new HashMap<>();
        try (PreparedStatement ps = c.prepareStatement("SELECT LOWER(USER_NAME), COUNT(*) FROM SEC_USER_ROLES GROUP BY LOWER(USER_NAME)");
             ResultSet rs = ps.executeQuery()) {
            while (rs.next()) scopes.put(rs.getString(1), rs.getInt(2));
        }
        Map<String, Timestamp> lastSeen = new HashMap<>();
        try (PreparedStatement ps = c.prepareStatement("SELECT UPPER(USER_CODE), MAX(LAST_SEEN) FROM DG_AUTHZ_LOG GROUP BY UPPER(USER_CODE)");
             ResultSet rs = ps.executeQuery()) {
            while (rs.next()) lastSeen.put(rs.getString(1), rs.getTimestamp(2));
        } catch (SQLException e) {
            if (e.getErrorCode() != 942) throw e;
        }
        JSONArray users = new JSONArray();
        Map<String, int[]> perRole = new LinkedHashMap<>();
        try (PreparedStatement ps = c.prepareStatement("SELECT ROWIDTOCHAR(ROWID), USER_CODE, USER_DESC, USER_EMAIL, ROLE_CODE, USER_STATUS, PROVINCE_CODE,"
                + " USER_EXPIRY_DATE, MYTIME, UPDATED_TIME, CREATED_USER FROM SECTB_USER_DEF ORDER BY USER_CODE")) {
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    String code = nz(rs.getString(2)), r = nz(rs.getString(5)).toUpperCase();
                    boolean enabled = !"DISABLE".equalsIgnoreCase(nz(rs.getString(6)).trim());
                    perRole.computeIfAbsent(r, k -> new int[2])[enabled ? 0 : 1]++;
                    Timestamp seen = lastSeen.get(code.toUpperCase());
                    users.put(new JSONObject().put("rid", rs.getString(1)).put("code", code).put("name", nz(rs.getString(3))).put("email", nz(rs.getString(4)))
                            .put("role", r).put("status", nz(rs.getString(6))).put("enabled", enabled).put("province", nz(rs.getString(7)))
                            .put("expiry", ts(rs.getTimestamp(8))).put("created", ts(rs.getTimestamp(9))).put("updated", ts(rs.getTimestamp(10)))
                            .put("scopes", scopes.getOrDefault(code.toLowerCase(), 0)).put("lastSeen", ts(seen)));
                }
            }
        }
        Map<String, Integer> menus = new HashMap<>();
        try (PreparedStatement ps = c.prepareStatement("SELECT UPPER(ROLE_CODE), COUNT(*) FROM SECTB_ROLE_PRIVILEGES GROUP BY UPPER(ROLE_CODE)");
             ResultSet rs = ps.executeQuery()) {
            while (rs.next()) menus.put(rs.getString(1), rs.getInt(2));
        }
        Map<String, Integer> tables = new HashMap<>();
        try (PreparedStatement ps = c.prepareStatement("SELECT UPPER(ROLE_CODE), COUNT(DISTINCT TABLE_CODE) FROM VWSEC_ONLYROLE_MENUTABLES GROUP BY UPPER(ROLE_CODE)");
             ResultSet rs = ps.executeQuery()) {
            while (rs.next()) tables.put(rs.getString(1), rs.getInt(2));
        }
        Set<String> checkers = new LinkedHashSet<>();
        for (String r : GovernanceService.setting("DEFAULT_CHECKERS", "ADMIN").split(",")) if (!r.trim().isEmpty()) checkers.add(r.trim().toUpperCase());
        JSONArray roles = new JSONArray();
        try (PreparedStatement ps = c.prepareStatement("SELECT ROWIDTOCHAR(ROWID), ROLE_CODE, ROLE_DESC, ROLE_STATUS FROM SECTB_ROLE_DEF ORDER BY ROLE_CODE");
             ResultSet rs = ps.executeQuery()) {
            while (rs.next()) {
                String r = nz(rs.getString(2)).toUpperCase();
                int[] u = perRole.getOrDefault(r, new int[2]);
                roles.put(new JSONObject().put("rid", rs.getString(1)).put("code", r).put("name", nz(rs.getString(3))).put("users", u[0]).put("disabled", u[1])
                        .put("menus", menus.getOrDefault(r, 0)).put("tables", tables.getOrDefault(r, 0)).put("checker", checkers.contains(r) || "ADMIN".equals(r)));
            }
        }
        return new JSONObject().put("users", users).put("roles", roles);
    }

    private static JSONObject role(Connection c, String code) throws SQLException {
        JSONArray privs = new JSONArray();
        try (PreparedStatement ps = c.prepareStatement("SELECT ROWIDTOCHAR(p.ROWID), p.FUNCTION_CODE, m.MENU_DESC_VN, UPPER(m.MENU_TABLE_NAME), m.MENU_ACTION_TYPE,"
                + " pm.MENU_DESC_VN, p.FLAG_ALLOW, p.FLAG_SEARCH, p.FLAG_ADD, p.FLAG_UPDATE, p.FLAG_DELETE, p.FLAG_UPLOAD, p.FLAG_DOWNLOAD, p.CREATED_USER"
                + " FROM SECTB_ROLE_PRIVILEGES p LEFT JOIN PARTB_MENU_DEF m ON m.MENU_CODE = p.FUNCTION_CODE LEFT JOIN PARTB_MENU_DEF pm ON pm.MENU_ID = m.PARENT_ID"
                + " WHERE UPPER(p.ROLE_CODE) = UPPER(?) ORDER BY pm.MENU_SEQ, m.MENU_SEQ")) {
            ps.setString(1, code);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    privs.put(new JSONObject().put("rid", rs.getString(1)).put("menu", nz(rs.getString(2))).put("label", nz(rs.getString(3)))
                            .put("table", nz(rs.getString(4))).put("type", nz(rs.getString(5))).put("group", nz(rs.getString(6)))
                            .put("allow", one(rs, 7)).put("search", one(rs, 8)).put("add", one(rs, 9)).put("update", one(rs, 10))
                            .put("delete", one(rs, 11)).put("upload", one(rs, 12)).put("download", one(rs, 13)).put("createdBy", nz(rs.getString(14))));
                }
            }
        }
        JSONArray users = new JSONArray();
        try (PreparedStatement ps = c.prepareStatement("SELECT USER_CODE, USER_DESC, USER_STATUS FROM SECTB_USER_DEF WHERE UPPER(ROLE_CODE) = UPPER(?) ORDER BY USER_CODE")) {
            ps.setString(1, code);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) users.put(new JSONObject().put("code", nz(rs.getString(1))).put("name", nz(rs.getString(2))).put("status", nz(rs.getString(3))));
            }
        }
        return new JSONObject().put("role", code.toUpperCase()).put("privileges", privs).put("users", users);
    }

    private static boolean one(ResultSet rs, int i) throws SQLException {
        int v = rs.getInt(i);
        return !rs.wasNull() && v == 1;
    }

    // ------------------------------------------------------------------ data security
    private static JSONObject security(Connection c, String role) throws SQLException {
        JSONObject o = new JSONObject();
        JSONArray byTag = new JSONArray();
        try (PreparedStatement ps = c.prepareStatement("SELECT PII_TAG, RISK_LEVEL, COUNT(*), COUNT(DISTINCT FQN) FROM DS_PII_SCAN_RESULTS GROUP BY PII_TAG, RISK_LEVEL ORDER BY 1, 2");
             ResultSet rs = ps.executeQuery()) {
            while (rs.next()) byTag.put(new JSONObject().put("tag", nz(rs.getString(1))).put("risk", nz(rs.getString(2))).put("columns", rs.getInt(3)).put("assets", rs.getInt(4)));
        }
        o.put("piiByTag", byTag);
        JSONArray bySubtype = new JSONArray();
        try (PreparedStatement ps = c.prepareStatement("SELECT CASE WHEN PII_SUBTYPE IS NULL OR LOWER(PII_SUBTYPE) = 'null' THEN '(chưa rõ loại)' ELSE PII_SUBTYPE END s,"
                + " COUNT(*) FROM DS_PII_SCAN_RESULTS GROUP BY CASE WHEN PII_SUBTYPE IS NULL OR LOWER(PII_SUBTYPE) = 'null' THEN '(chưa rõ loại)' ELSE PII_SUBTYPE END"
                + " ORDER BY 2 DESC FETCH FIRST 12 ROWS ONLY");
             ResultSet rs = ps.executeQuery()) {
            while (rs.next()) bySubtype.put(new JSONObject().put("subtype", rs.getString(1)).put("columns", rs.getInt(2)));
        }
        o.put("piiBySubtype", bySubtype);
        // assets with the most high-risk personal columns, and whether their card confirms it
        JSONArray top = new JSONArray();
        try (PreparedStatement ps = c.prepareStatement("SELECT UPPER(r.FQN), SUM(CASE WHEN r.RISK_LEVEL = 'HIGH' THEN 1 ELSE 0 END) hi, COUNT(*) n, MAX(a.PERSONAL_DATA), MAX(a.DATA_OWNER)"
                + " FROM DS_PII_SCAN_RESULTS r JOIN DG_ASSET a ON a.ASSET_FQN = UPPER(r.FQN) GROUP BY UPPER(r.FQN)"
                + " ORDER BY 2 DESC, 3 DESC FETCH FIRST 15 ROWS ONLY");
             ResultSet rs = ps.executeQuery()) {
            while (rs.next()) top.put(new JSONObject().put("fqn", rs.getString(1)).put("high", rs.getInt(2)).put("columns", rs.getInt(3))
                    .put("confirmed", nz(rs.getString(4))).put("owner", nz(rs.getString(5))));
        }
        o.put("piiTopAssets", top);
        // catalogued assets (DG_ASSET) are what the platform governs; the scanner also covers tables never registered
        int[] conf = new int[4];
        try (PreparedStatement ps = c.prepareStatement("SELECT COUNT(DISTINCT CASE WHEN a.ASSET_FQN IS NOT NULL THEN UPPER(r.FQN) END),"
                + " COUNT(DISTINCT CASE WHEN a.PERSONAL_DATA IS NOT NULL THEN UPPER(r.FQN) END), COUNT(DISTINCT CASE WHEN a.ASSET_FQN IS NULL THEN UPPER(r.FQN) END),"
                + " SUM(CASE WHEN a.ASSET_FQN IS NOT NULL AND r.RISK_LEVEL = 'HIGH' THEN 1 ELSE 0 END)"
                + " FROM DS_PII_SCAN_RESULTS r LEFT JOIN DG_ASSET a ON a.ASSET_FQN = UPPER(r.FQN)");
             ResultSet rs = ps.executeQuery()) {
            if (rs.next()) { conf[0] = rs.getInt(1); conf[1] = rs.getInt(2); conf[2] = rs.getInt(3); conf[3] = rs.getInt(4); }
        }
        o.put("piiAssets", conf[0]).put("piiConfirmed", conf[1]).put("piiNoCard", conf[2]).put("piiHighCatalog", conf[3]);
        JSONArray rules = new JSONArray();
        try (PreparedStatement ps = c.prepareStatement("SELECT COLUMN_RULE_ID, COLUMN_RULE_NAME, PII_TYPE, PII_LABEL, ACTIVE_STATUS, ROWIDTOCHAR(ROWID),"
                + " DBMS_LOB.SUBSTR(NOTE, 2000, 1), TO_CHAR(EFFECTIVE_BEGIN_DATE, 'YYYY-MM-DD'), TO_CHAR(EFFECTIVE_END_DATE, 'YYYY-MM-DD'), NVL(UPDATED_USER, CREATED_USER)"
                + " FROM DICT_PII_RULE001 ORDER BY PII_TYPE, COLUMN_RULE_ID");
             ResultSet rs = ps.executeQuery()) {
            while (rs.next()) rules.put(new JSONObject().put("id", nz(rs.getString(1))).put("name", nz(rs.getString(2))).put("type", nz(rs.getString(3)))
                    .put("label", nz(rs.getString(4))).put("status", nz(rs.getString(5))).put("rid", rs.getString(6)).put("note", nz(rs.getString(7)))
                    .put("begin", nz(rs.getString(8))).put("end", nz(rs.getString(9))).put("by", nz(rs.getString(10))));
        }
        o.put("piiRules", rules);
        // masking: source tables mapped to masked copies, and the plans that build them
        JSONArray masks = new JSONArray();
        try (PreparedStatement ps = c.prepareStatement("SELECT OWNER, TABLE_NAME, MASK_OWNER, MASK_TABLE_NAME, FLAG_MAPMASK, MASK_KEYID, ROWIDTOCHAR(ROWID), MYTIME"
                + " FROM PAR_TABLE_MAPMASK ORDER BY OWNER, TABLE_NAME");
             ResultSet rs = ps.executeQuery()) {
            while (rs.next()) masks.put(new JSONObject().put("owner", nz(rs.getString(1))).put("table", nz(rs.getString(2))).put("maskOwner", nz(rs.getString(3)))
                    .put("maskTable", nz(rs.getString(4))).put("on", rs.getInt(5) == 1).put("key", nz(rs.getString(6))).put("rid", rs.getString(7))
                    .put("at", nz(rs.getString(8))));
        }
        o.put("masks", masks);
        int plans = 0;
        try (PreparedStatement ps = c.prepareStatement("SELECT COUNT(*) FROM PAR_MAPMASK_PLAN"); ResultSet rs = ps.executeQuery()) {
            if (rs.next()) plans = rs.getInt(1);
        }
        o.put("maskPlans", plans);
        // SQL Studio rights by data scope (region): tables, tables with masking, column restrictions
        JSONArray scopes = new JSONArray();
        try (PreparedStatement ps = c.prepareStatement("SELECT t.SCOPE_CODE, COUNT(*), SUM(CASE WHEN t.FLAG_MAPMASK = 'Y' OR t.FLAG_MAPMASK = '1' THEN 1 ELSE 0 END),"
                + " SUM(CASE WHEN NVL(t.ALLOWALLFIELDS, 'Y') = 'N' THEN 1 ELSE 0 END), (SELECT COUNT(*) FROM SEC_PERM_COLUMNS c2 JOIN SEC_PERM_TABLES t2"
                + " ON t2.PERM_TABLE_ID = c2.PERM_TABLE_ID WHERE t2.SCOPE_CODE = t.SCOPE_CODE) FROM SEC_PERM_TABLES t GROUP BY t.SCOPE_CODE ORDER BY 1");
             ResultSet rs = ps.executeQuery()) {
            while (rs.next()) scopes.put(new JSONObject().put("scope", nz(rs.getString(1))).put("tables", rs.getInt(2)).put("masked", rs.getInt(3))
                    .put("restricted", rs.getInt(4)).put("columns", rs.getInt(5)));
        }
        o.put("scopes", scopes);
        JSONArray rls = new JSONArray();
        Map<String, Integer> rlsTables = new HashMap<>();
        JSONArray rlsConfig = new JSONArray();
        try (PreparedStatement ps = c.prepareStatement("SELECT ROWIDTOCHAR(ROWID), TABLE_NAME, COLUMN_LINK, FILTER_TYPE, IS_ACTIVE FROM SEC_RLS_CONFIG_DEF ORDER BY TABLE_NAME");
             ResultSet rs = ps.executeQuery()) {
            while (rs.next()) {
                boolean on = !"N".equalsIgnoreCase(rs.getString(5));
                if (on) rlsTables.merge(nz(rs.getString(4)), 1, Integer::sum);
                rlsConfig.put(new JSONObject().put("rid", rs.getString(1)).put("table", nz(rs.getString(2))).put("column", nz(rs.getString(3)))
                        .put("filter", nz(rs.getString(4))).put("active", on));
            }
        }
        try (PreparedStatement ps = c.prepareStatement("SELECT FILTER_TYPE, CONTROL_TYPE, VALUE_DATA_TYPE, IS_ACTIVE, NO_VALUE_PREDICATE, ROWIDTOCHAR(ROWID),"
                + " DBMS_LOB.SUBSTR(VALUE_SQL, 4000, 1), DBMS_LOB.SUBSTR(PREDICATE_TEMPLATE, 1000, 1), DBMS_LOB.SUBSTR(LOOKUP_SQL, 4000, 1), NVL(UPDATED_BY, CREATED_BY),"
                + " TO_CHAR(NVL(UPDATED_DATE, CREATED_DATE), 'YYYY-MM-DD') FROM SEC_RLS_POLICY_DEF ORDER BY 1");
             ResultSet rs = ps.executeQuery()) {
            while (rs.next()) rls.put(new JSONObject().put("filter", nz(rs.getString(1))).put("control", nz(rs.getString(2))).put("type", nz(rs.getString(3)))
                    .put("active", "Y".equalsIgnoreCase(rs.getString(4))).put("noValue", nz(rs.getString(5))).put("rid", rs.getString(6))
                    .put("valueSql", nz(rs.getString(7))).put("predicate", nz(rs.getString(8))).put("lookupSql", nz(rs.getString(9)))
                    .put("by", nz(rs.getString(10))).put("at", nz(rs.getString(11))).put("tables", rlsTables.getOrDefault(nz(rs.getString(1)), 0)));
        }
        o.put("rls", rls).put("rlsConfig", rlsConfig);
        // platform guards (from the governance layer)
        o.put("authzMode", GovernanceService.setting("AUTHZ_MODE", "LOG").toUpperCase());
        int outside = 0;
        try (PreparedStatement ps = c.prepareStatement("SELECT NVL(SUM(HITS), 0) FROM DG_AUTHZ_LOG WHERE LOG_DATE >= TRUNC(SYSDATE) - 7"); ResultSet rs = ps.executeQuery()) {
            if (rs.next()) outside = rs.getInt(1);
        } catch (SQLException e) {
            if (e.getErrorCode() != 942) throw e;
        }
        o.put("outsideRights7d", outside).put("isAdmin", "ADMIN".equalsIgnoreCase(role));
        return o;
    }

    // ------------------------------------------------------------------ data quality
    private static JSONObject quality(Connection c) throws SQLException {
        JSONObject o = new JSONObject();
        JSONArray dims = new JSONArray();
        try (PreparedStatement ps = c.prepareStatement("SELECT MY_CODE, DQ_DIMENSION, DESCRIPTION, STATUS FROM DQ_DIMENSION_INFO ORDER BY MY_CODE");
             ResultSet rs = ps.executeQuery()) {
            while (rs.next()) dims.put(new JSONObject().put("code", nz(rs.getString(1))).put("name", nz(rs.getString(2))).put("desc", nz(rs.getString(3))).put("status", nz(rs.getString(4))));
        }
        o.put("dimensions", dims);
        JSONArray rules = new JSONArray();
        Map<String, JSONObject> last = new HashMap<>();
        try (PreparedStatement ps = c.prepareStatement("SELECT RULE_CODE, RUN_AT, RUN_BY, STATUS, VALID_RATE_PCT, INVALID_RECORDS, TOTAL_RECORDS, ERROR_MESSAGE FROM"
                + " (SELECT r.*, ROW_NUMBER() OVER (PARTITION BY RULE_CODE ORDER BY RUN_AT DESC) rn FROM DG_DQ_RUN r) WHERE rn = 1");
             ResultSet rs = ps.executeQuery()) {
            while (rs.next()) {
                double p = rs.getDouble(5);
                boolean none = rs.wasNull();
                last.put(rs.getString(1), new JSONObject().put("at", ts(rs.getTimestamp(2))).put("by", nz(rs.getString(3))).put("status", nz(rs.getString(4)))
                        .put("validPct", none ? JSONObject.NULL : p).put("invalid", rs.getLong(6)).put("total", rs.getLong(7)).put("error", clip(rs.getString(8), 300)));
            }
        } catch (SQLException e) {
            if (e.getErrorCode() != 942) throw e;                 // 07_workspace_v3.sql not run yet
        }
        try (PreparedStatement ps = c.prepareStatement("SELECT MA_RULE, HE_THONG, UPPER(TEN_BANG), TEN_TRUONG, CHIEU_CL_VI, TEN_LOAI_RULE_VI, RULE_NGHIEP_VU, MUC_DO_NGHIEM_TRONG,"
                + " TRANG_THAI, NGUOI_TAO, NGAY_TAO, ROWIDTOCHAR(ROWID), LOAI_RULE_KY_THUAT, TEN_KEY, DIEU_KIEN_LOC_NGUON, BANG_THAM_CHIEU, TRUONG_THAM_CHIEU,"
                + " DBMS_LOB.SUBSTR(THAM_SO_KY_THUAT_JSON, 2000, 1) FROM DS_DQ_TECHNICAL_RULE ORDER BY UPPER(TEN_BANG), TEN_TRUONG, MA_RULE")) {
            ps.setFetchSize(500);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    JSONObject params;
                    try {
                        params = rs.getString(18) == null ? new JSONObject() : new JSONObject(rs.getString(18));
                    } catch (Exception e) {
                        params = new JSONObject();
                    }
                    String code = nz(rs.getString(1));
                    rules.put(new JSONObject().put("code", code).put("system", nz(rs.getString(2))).put("table", nz(rs.getString(3)))
                            .put("field", nz(rs.getString(4))).put("dimension", nz(rs.getString(5))).put("type", nz(rs.getString(6)))
                            .put("rule", clip(rs.getString(7), 300)).put("severity", nz(rs.getString(8)))
                            .put("active", !"0".equals(rs.getString(9)) && !"N".equalsIgnoreCase(nz(rs.getString(9)).trim()))
                            .put("by", nz(rs.getString(10))).put("at", ts(rs.getTimestamp(11))).put("rid", rs.getString(12))
                            .put("typeCode", nz(rs.getString(13))).put("keys", nz(rs.getString(14))).put("filter", nz(rs.getString(15)))
                            .put("refTable", nz(rs.getString(16))).put("refField", nz(rs.getString(17))).put("params", params)
                            .put("last", last.containsKey(code) ? last.get(code) : JSONObject.NULL));
                }
            }
        }
        o.put("rules", rules);
        JSONArray checks = new JSONArray();
        double sum = 0;
        int n = 0;
        try (PreparedStatement ps = c.prepareStatement("SELECT UPPER(TABLE_NAME), FIELD_NAME, QUALITY_DIMENSION, RULE_TYPE, TOTAL_RECORDS, INVALID_RECORDS, VALID_RATE_PCT, CHECK_DATE"
                + " FROM (SELECT d.*, ROW_NUMBER() OVER (PARTITION BY UPPER(TABLE_NAME), UPPER(FIELD_NAME), UPPER(RULE_TYPE) ORDER BY CHECK_DATE DESC) rn FROM DS_DQ_SUMMARY d)"
                + " WHERE rn = 1 ORDER BY VALID_RATE_PCT NULLS LAST");
             ResultSet rs = ps.executeQuery()) {
            while (rs.next()) {
                double p = rs.getDouble(7);
                boolean none = rs.wasNull();
                if (!none) { sum += p; n++; }
                checks.put(new JSONObject().put("table", nz(rs.getString(1))).put("field", nz(rs.getString(2))).put("dimension", nz(rs.getString(3)))
                        .put("type", nz(rs.getString(4))).put("total", rs.getLong(5)).put("invalid", rs.getLong(6))
                        .put("validPct", none ? JSONObject.NULL : p).put("at", ts(rs.getTimestamp(8))));
            }
        }
        o.put("checks", checks).put("score", n == 0 ? JSONObject.NULL : Math.round(sum / n * 10) / 10.0);
        // 20261126: counted on the cached scorecard (same view) instead of a 0.7 s scan of VW_DG_ASSET_SCORECARD per open
        int assets = 0, withRules = 0;
        for (JSONObject r : GovernanceService.scorecard(c)) {
            String src = r.optString("SOURCE_SYSTEM", "");
            if (src.isEmpty() || "DATAGOV".equals(src)) continue;      // SQL "SOURCE_SYSTEM <> 'DATAGOV'" also drops NULL
            assets++;
            Object q = r.opt("DQ_RULES");
            if (q instanceof Number && ((Number) q).doubleValue() > 0) withRules++;
        }
        int pending = 0;
        try (PreparedStatement ps = c.prepareStatement("SELECT COUNT(*) FROM DICT_CHANGE_REQUEST WHERE CR_STATUS = 'PENDING' AND TARGET_TABLE = 'DS_DQ_TECHNICAL_RULE'");
             ResultSet rs = ps.executeQuery()) {
            if (rs.next()) pending = rs.getInt(1);
        }
        return o.put("assets", assets).put("assetsWithRules", withRules).put("pending", pending);
    }

    // ------------------------------------------------------------------ system variables (@@VAR@@) and rules
    private static JSONObject variables(Connection c, boolean refresh) throws SQLException {
        Map<String, JSONObject> vars = new LinkedHashMap<>();
        try (PreparedStatement ps = c.prepareStatement("SELECT ROWIDTOCHAR(ROWID), LOV_CODE, LOV_VALUE, LOV_DESC, DATA_TYPE, UPDATED_USER, UPDATED_TIME FROM PARTB_STATIC_ALLCODES"
                + " WHERE PURPOSE_CODE = 'DYNAMIC_SYSTEMVAR' ORDER BY LOV_CODE");
             ResultSet rs = ps.executeQuery()) {
            while (rs.next()) {
                String code = nz(rs.getString(2)).trim();
                if (code.isEmpty()) continue;
                vars.put(code.toUpperCase(), new JSONObject().put("code", code).put("oraRid", rs.getString(1)).put("oracle", nz(rs.getString(3)))
                        .put("desc", nz(rs.getString(4))).put("type", nz(rs.getString(5))).put("updatedBy", nz(rs.getString(6))).put("updated", ts(rs.getTimestamp(7))));
            }
        }
        try (PreparedStatement ps = c.prepareStatement("SELECT ROWIDTOCHAR(ROWID), LOV_CODE, LOV_VALUE, LOV_DESC, DATA_TYPE FROM PARTB_STATIC_ALLCODES_PRO"
                + " WHERE PURPOSE_CODE = 'DYNAMIC_SYSTEMVAR' ORDER BY LOV_CODE");
             ResultSet rs = ps.executeQuery()) {
            while (rs.next()) {
                String code = nz(rs.getString(2)).trim();
                if (code.isEmpty()) continue;
                JSONObject v = vars.computeIfAbsent(code.toUpperCase(), k -> new JSONObject().put("code", code).put("oracle", "").put("desc", "").put("type", ""));
                v.put("srRid", rs.getString(1)).put("starrocks", nz(rs.getString(3)));
                if (v.optString("desc").isEmpty()) v.put("desc", nz(rs.getString(4)));
                if (v.optString("type").isEmpty()) v.put("type", nz(rs.getString(5)));
            }
        }
        Map<String, Integer> usage = usage(c, refresh);
        JSONArray out = new JSONArray();
        for (JSONObject v : vars.values()) {
            Set<String> deps = new LinkedHashSet<>();
            Matcher m = VAR.matcher(v.optString("oracle") + " " + v.optString("starrocks"));
            while (m.find()) if (!m.group().equalsIgnoreCase(v.optString("code"))) deps.add(m.group().toUpperCase());
            v.put("deps", new JSONArray(deps)).put("used", usage.getOrDefault(v.optString("code").toUpperCase(), 0));
            out.put(v);
        }
        // 20261126: legacy PARTB_RULE_TABLE_MAP retired in v5 (keep empty "rules" array for JSON compatibility)
        return new JSONObject().put("variables", out).put("rules", new JSONArray()).put("usageAt", ts(new Timestamp(varUsageAt))).put("templates", usage.getOrDefault("__ROWS__", 0));
    }

    /** filled at start (GovernanceService.warmUp), so the first open of "Tham số dùng chung" is instant */
    static void warm(Connection c) throws SQLException {
        usage(c, false);
    }

    /**
     * 20261126: count how many active v5 transform models (DG_SQL_MODEL.SQL_ORACLE) use each @@VAR@@
     * (replaces scanning the retired 2 GB legacy CalcMap table ALLTB_CODE2VARCHAR001_ORG).
     */
    private static Map<String, Integer> usage(Connection c, boolean refresh) throws SQLException {
        Map<String, Integer> u = varUsage;
        if (u != null && !refresh) {
            if (System.currentTimeMillis() - varUsageAt >= 30 * 60_000 && VAR_USAGE_LOADING.compareAndSet(false, true)) {
                Thread t = new Thread(() -> {
                    try (Connection c2 = vnpt.coe.bigdata.database.ConnPoolHikari.getOracleConn()) {
                        loadUsage(c2, false);
                    } catch (Exception e) {
                        varUsageAt = System.currentTimeMillis() - 25 * 60_000;   // retry in ~5 minutes, keep the old figures
                    } finally {
                        VAR_USAGE_LOADING.set(false);
                    }
                }, "dg-var-usage");
                t.setDaemon(true);
                t.start();
            }
            return u;
        }
        return loadUsage(c, refresh);
    }

    private static final java.util.concurrent.atomic.AtomicBoolean VAR_USAGE_LOADING = new java.util.concurrent.atomic.AtomicBoolean(false);

    private static Map<String, Integer> loadUsage(Connection c, boolean refresh) throws SQLException {
        synchronized (Insights.class) {
            if (varUsage != null && !refresh && System.currentTimeMillis() - varUsageAt < 30 * 60_000) return varUsage;
            Map<String, Integer> m = new HashMap<>();
            int rows = 0;
            try (PreparedStatement ps = c.prepareStatement("SELECT SQL_ORACLE FROM DG_SQL_MODEL WHERE NVL(IS_ACTIVE, 'Y') = 'Y' AND SQL_ORACLE IS NOT NULL AND DBMS_LOB.INSTR(SQL_ORACLE, '@@') > 0")) {
                ps.setFetchSize(200);
                ps.setQueryTimeout(60);
                try (ResultSet rs = ps.executeQuery()) {
                    while (rs.next()) {
                        rows++;
                        String v = rs.getString(1);
                        if (v == null) continue;
                        Set<String> seen = new LinkedHashSet<>();
                        Matcher mt = VAR.matcher(v);
                        while (mt.find()) seen.add(mt.group().toUpperCase());
                        for (String s : seen) m.merge(s, 1, Integer::sum);
                    }
                }
            }
            m.put("__ROWS__", rows);
            varUsage = m;
            varUsageAt = System.currentTimeMillis();
            return m;
        }
    }

    private static String nz(String s) {
        return s == null ? "" : s;
    }

    private static String clip(String s, int n) {
        if (s == null) return "";
        return s.length() <= n ? s : s.substring(0, n) + "…";
    }

    private static String ts(Timestamp t) {
        return t == null || t.getTime() == 0 ? "" : t.toLocalDateTime().toString().replace('T', ' ');
    }
}
