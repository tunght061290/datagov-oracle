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
import java.sql.Statement;
import java.sql.Timestamp;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.regex.Pattern;

/**
 * Write side of the workspace task pages (2026-11-21, workspace v3):
 * <ul>
 *   <li>data quality rules: built from a typed form (the violation SQL is generated here from checked identifiers, never
 *   taken from the browser), tried on the lake before they are proposed, proposed / changed / switched off through the
 *   approval flow, and run on StarRocks (result in DG_DQ_RUN and DS_DQ_SUMMARY)</li>
 *   <li>the column dictionary of a lake asset in bulk (description, business term, tags)</li>
 *   <li>audit trail (change requests, decisions, access outside rights, SQL Studio, rule runs) and the organisation tree</li>
 * </ul>
 * Every change is a normal grid save (column positions, PR_CRUD_HANDLER001) submitted through GovernanceService.submit:
 * held as a change request when the table is gated (DS_DQ_TECHNICAL_RULE: 07_workspace_v3.sql; DICT_COLUMNS001 and DG_ASSET
 * by the default gate).
 */
final class Stewardship {
    private static final Logger LOGGER = LogManager.getLogger(Stewardship.class);
    private static final Pattern IDENT = Pattern.compile("^[A-Z0-9_$#]{1,128}$");
    private static final Pattern RID = Pattern.compile("^[A-Za-z0-9+/]{18}$");
    private static final Pattern PII_COL = Pattern.compile(".*(EMAIL|PHONE|SO_DT|SDT|DIEN_THOAI|MOBILE|CMND|CCCD|SO_GT|HO_CHIEU|PASSPORT|DIA_CHI|ADDRESS|HO_TEN|TEN_KH|FULL_NAME|NGAY_SINH|NGAY_SN|BIRTH|IDENTIFICATION).*");
    private static final String LAKE = "vnptraw_daily";
    private static final int RUN_TIMEOUT_S = 180;
    private static final Semaphore RUNS = new Semaphore(2);
    private static final String DQ_TABLE = "DS_DQ_TECHNICAL_RULE";

    private Stewardship() {
    }

    static boolean handles(String op) {
        switch (op) {
            case "dqColumns":
            case "dqPreview":
            case "dqTry":
            case "dqRun":
            case "dqRuns":
            case "dqPropose":
            case "proposeColumns":
            case "audit":
            case "org":
                return true;
            default:
                return false;
        }
    }

    static JSONObject handle(Connection c, String user, String role, String op, JSONObject req) throws Exception {
        switch (op) {
            case "dqColumns":
                return new JSONObject().put("columns", lakeColumns(ident(req.optString("table"), "bảng")));
            case "dqPreview": {
                steward(role);
                Rule r = Rule.build(req.optJSONObject("spec"), role);
                return new JSONObject().put("sql", r.sql).put("code", r.code).put("dimension", r.dimension).put("typeLabel", r.typeLabel).put("rule", r.text);
            }
            case "dqTry": {
                steward(role);
                Rule r = Rule.build(req.optJSONObject("spec"), role);
                return run(r.table, r.filter, r.sql, "freshness".equals(r.type), role).put("sql", r.sql);
            }
            case "dqRun":
                steward(role);
                return runStored(c, user, role, req.optString("code", ""));
            case "dqRuns":
                return runs(c, req.optString("code", ""));
            case "dqPropose":
                steward(role);
                return dqPropose(c, user, role, req);
            case "proposeColumns":
                return proposeColumns(c, user, role, req);
            case "audit":
                admin(role);
                return audit(c, req);
            case "org":
                admin(role);
                return org(c);
            default:
                throw new IllegalArgumentException("op không hợp lệ: " + op);
        }
    }

    private static void admin(String role) {
        if (!"ADMIN".equalsIgnoreCase(role)) throw new SecurityException("chỉ ADMIN dùng được chức năng này");
    }

    /** data stewards: ADMIN and the roles that approve changes (DEFAULT_CHECKERS, gate checker roles) */
    private static void steward(String role) {
        if (!GovernanceService.isAnyChecker(role)) throw new SecurityException("chỉ người quản lý dữ liệu (steward) hoặc ADMIN dùng được chức năng này");
    }

    private static String ident(String s, String what) {
        String v = s == null ? "" : s.trim().toUpperCase();
        if (!IDENT.matcher(v).matches()) throw new IllegalArgumentException(what + " không hợp lệ: " + s);
        return v;
    }

    // ================================================================== data quality
    /** columns of a lake table (StarRocks information_schema), with the key columns StarRocks knows */
    static JSONArray lakeColumns(String table) throws SQLException {
        JSONArray out = new JSONArray();
        try (Connection lk = ConnPoolHikari.getSingleStoreConn();
             PreparedStatement ps = lk.prepareStatement("SELECT COLUMN_NAME, DATA_TYPE, COLUMN_KEY FROM information_schema.columns"
                     + " WHERE TABLE_SCHEMA = ? AND UPPER(TABLE_NAME) = ? ORDER BY ORDINAL_POSITION")) {
            ps.setString(1, LAKE);
            ps.setString(2, table.toUpperCase(Locale.ROOT));
            ps.setQueryTimeout(30);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) out.put(new JSONObject().put("code", rs.getString(1).toUpperCase()).put("type", nz(rs.getString(2)))
                        .put("key", !nz(rs.getString(3)).isEmpty()));
            }
        }
        if (out.length() == 0) throw new IllegalArgumentException("không thấy bảng " + LAKE + "." + table + " trên lake");
        return out;
    }

    private static Map<String, String> colTypes(String table) throws SQLException {
        Map<String, String> m = new LinkedHashMap<>();
        JSONArray a = lakeColumns(table);
        for (int i = 0; i < a.length(); i++) m.put(a.getJSONObject(i).getString("code"), a.getJSONObject(i).getString("type").toLowerCase(Locale.ROOT));
        return m;
    }

    /** type code -> label, DAMA dimension (vi, en), method name of the batch runner, default business rule */
    private static final Map<String, String[]> TYPES = new LinkedHashMap<>();
    static {
        TYPES.put("completeness", new String[]{"Kiểm tra đầy đủ (không NULL/rỗng)", "Tính đầy đủ", "Completeness", "check_completeness_batch", "Không để trống"});
        TYPES.put("uniqueness", new String[]{"Kiểm tra tính duy nhất", "Tính duy nhất", "Uniqueness", "check_uniqueness_batch", "Mỗi bản ghi là duy nhất, không trùng với bản ghi khác"});
        TYPES.put("numeric_strict", new String[]{"Kiểm tra trường chỉ chứa chữ số 0-9", "Tính hợp lệ", "Validity", "check_numeric_strict_batch", "Chỉ gồm chữ số 0-9"});
        TYPES.put("pattern", new String[]{"Kiểm tra theo mẫu (biểu thức chính quy)", "Tính hợp lệ", "Validity", "check_pattern_batch", "Giá trị khớp mẫu quy định"});
        TYPES.put("allowed_values", new String[]{"Kiểm tra giá trị thuộc danh sách cho phép", "Tính hợp lệ", "Validity", "check_allowed_values_batch", "Giá trị thuộc danh sách cho phép"});
        TYPES.put("date_format_ddmmyyyy", new String[]{"Kiểm tra định dạng ngày DDMMYYYY", "Tính hợp lệ", "Validity", "check_date_format_ddmmyyyy_batch", "Ngày tháng năm theo định dạng DDMMYYYY"});
        TYPES.put("date_format_yyyymm", new String[]{"Kiểm tra định dạng tháng YYYYMM", "Tính hợp lệ", "Validity", "check_date_format_yyyymm_batch", "Tháng theo định dạng YYYYMM"});
        TYPES.put("range", new String[]{"Kiểm tra giá trị số trong khoảng", "Tính chính xác", "Accuracy", "check_range_batch", "Giá trị nằm trong khoảng cho phép"});
        TYPES.put("referential_integrity", new String[]{"Kiểm tra toàn vẹn tham chiếu", "Tính nhất quán", "Consistency", "check_referential_integrity_batch", "Giá trị có trong bảng tham chiếu"});
        TYPES.put("freshness", new String[]{"Kiểm tra dữ liệu được cập nhật kịp thời", "Tính kịp thời", "Timeliness", "check_freshness_batch", "Dữ liệu mới nhất không cũ quá số ngày quy định"});
        TYPES.put("custom_sql", new String[]{"Câu SQL tự viết (trả về các bản ghi vi phạm)", "", "", "sql_violation_count", ""});
    }
    private static final Map<String, String> DIM_EN = new HashMap<>();
    static {
        String[][] d = {{"Tính đầy đủ", "Completeness"}, {"Tính duy nhất", "Uniqueness"}, {"Tính hợp lệ", "Validity"}, {"Tính chính xác", "Accuracy"},
                {"Tính nhất quán", "Consistency"}, {"Tính kịp thời", "Timeliness"}, {"Tính toàn vẹn", "Integrity"}};
        for (String[] p : d) DIM_EN.put(p[0], p[1]);
    }
    private static final Set<String> SEVERITY = new LinkedHashSet<>(Arrays.asList("CRITICAL", "HIGH", "MEDIUM", "LOW"));

    /** a rule as the form describes it, with its generated violation SQL */
    static final class Rule {
        String type, table, field, code, sql, dimension, dimensionEn, typeLabel, method, text, severity, filter = "", refTable = "", refField = "";
        List<String> keys = new ArrayList<>();
        JSONObject params = new JSONObject();

        static Rule build(JSONObject spec, String role) throws SQLException {
            if (spec == null) throw new IllegalArgumentException("thiếu mô tả quy tắc");
            Rule r = new Rule();
            r.type = spec.optString("type", "").trim().toLowerCase(Locale.ROOT);
            String[] t = TYPES.get(r.type);
            if (t == null) throw new IllegalArgumentException("loại quy tắc không hợp lệ: " + r.type);
            if ("custom_sql".equals(r.type) && !"ADMIN".equalsIgnoreCase(role)) throw new SecurityException("chỉ ADMIN được viết SQL tự do cho quy tắc");
            r.table = ident(spec.optString("table"), "bảng");
            r.field = ident(spec.optString("field"), "trường");
            Map<String, String> cols = colTypes(r.table);
            if (!cols.containsKey(r.field)) throw new IllegalArgumentException("bảng " + r.table + " không có trường " + r.field);
            JSONArray ks = spec.optJSONArray("keys");
            if (ks != null) {
                for (int i = 0; i < ks.length() && r.keys.size() < 5; i++) {
                    String k = ident(ks.optString(i), "cột khóa");
                    if (!cols.containsKey(k)) throw new IllegalArgumentException("bảng " + r.table + " không có cột " + k);
                    if (!k.equals(r.field) && !r.keys.contains(k)) r.keys.add(k);
                }
            }
            r.typeLabel = t[0];
            r.method = t[3];
            r.dimension = t[1];
            r.dimensionEn = t[2];
            if ("custom_sql".equals(r.type)) {
                r.dimension = spec.optString("dimension", "").trim();
                if (!DIM_EN.containsKey(r.dimension)) throw new IllegalArgumentException("chọn tiêu chí chất lượng cho quy tắc SQL tự viết");
                r.dimensionEn = DIM_EN.get(r.dimension);
            }
            r.severity = spec.optString("severity", "MEDIUM").trim().toUpperCase(Locale.ROOT);
            if (!SEVERITY.contains(r.severity)) throw new IllegalArgumentException("mức độ không hợp lệ: " + r.severity);
            r.filter = filter(spec.optString("filter", ""));
            String f = "t." + r.field;
            String nul = "(" + f + " IS NULL OR TRIM(" + f + ") = '' OR LOWER(" + f + ") = 'null')";
            String has = f + " IS NOT NULL AND TRIM(" + f + ") != '' AND LOWER(" + f + ") != 'null'";
            String tbl = LAKE + "." + r.table;
            String flt = r.filter.isEmpty() ? "" : " AND (" + r.filter + ")";
            StringBuilder sel = new StringBuilder();
            for (String k : r.keys) sel.append("t.").append(k).append(", ");
            sel.append(f);
            String head = "SELECT " + sel + " FROM " + tbl + " t WHERE ";
            String text = t[4];
            switch (r.type) {
                case "completeness":
                    r.sql = head + nul + flt;
                    break;
                case "uniqueness":
                    r.sql = head + nul + flt + "\nUNION ALL\nSELECT " + sel + " FROM " + tbl + " t JOIN (SELECT t." + r.field + " AS _v FROM " + tbl
                            + " t WHERE t." + r.field + " IS NOT NULL AND TRIM(t." + r.field + ") != '' AND LOWER(t." + r.field + ") != 'null'"
                            + (r.filter.isEmpty() ? "" : " AND (" + r.filter + ")") + " GROUP BY t." + r.field + " HAVING COUNT(*) > 1) d ON " + f + " = d._v"
                            + (r.filter.isEmpty() ? "" : " WHERE (" + r.filter + ")");
                    break;
                case "numeric_strict":
                    r.sql = head + has + " AND " + f + " NOT REGEXP '^[0-9]+$'" + flt;
                    r.params.put("pattern", "^[0-9]+$");
                    break;
                case "pattern": {
                    String p = spec.optString("pattern", "").trim();
                    if (p.isEmpty() || p.length() > 300) throw new IllegalArgumentException("nhập mẫu (biểu thức chính quy, tối đa 300 ký tự)");
                    try {
                        Pattern.compile(p);
                    } catch (Exception e) {
                        throw new IllegalArgumentException("mẫu không hợp lệ: " + e.getMessage());
                    }
                    r.sql = head + has + " AND " + f + " NOT REGEXP " + lit(p) + flt;
                    r.params.put("pattern", p);
                    text = "Giá trị khớp mẫu " + p;
                    break;
                }
                case "allowed_values": {
                    JSONArray vs = spec.optJSONArray("values");
                    List<String> vals = new ArrayList<>();
                    if (vs != null) for (int i = 0; i < vs.length(); i++) {
                        String v = vs.optString(i, "").trim();
                        if (!v.isEmpty() && v.length() <= 200 && !vals.contains(v)) vals.add(v);
                    }
                    if (vals.isEmpty() || vals.size() > 200) throw new IllegalArgumentException("nhập từ 1 đến 200 giá trị cho phép");
                    StringBuilder in = new StringBuilder();
                    for (String v : vals) in.append(in.length() == 0 ? "" : ", ").append(lit(v));
                    r.sql = head + has + " AND TRIM(" + f + ") NOT IN (" + in + ")" + flt;
                    r.params.put("values", new JSONArray(vals));
                    text = "Giá trị thuộc: " + String.join(", ", vals.subList(0, Math.min(vals.size(), 12))) + (vals.size() > 12 ? "…" : "");
                    break;
                }
                case "date_format_ddmmyyyy":
                    r.sql = head + "(" + nul + " OR " + f + " NOT REGEXP '^[0-9]{8}$' OR STR_TO_DATE(" + f + ", '%d%m%Y') IS NULL)" + flt;
                    r.params.put("format", "DDMMYYYY");
                    break;
                case "date_format_yyyymm":
                    r.sql = head + "(" + nul + " OR " + f + " NOT REGEXP '^[0-9]{6}$' OR STR_TO_DATE(CONCAT(" + f + ", '01'), '%Y%m%d') IS NULL)" + flt;
                    r.params.put("format", "YYYYMM");
                    break;
                case "range": {
                    Double min = num(spec.opt("min")), max = num(spec.opt("max"));
                    if (min == null && max == null) throw new IllegalArgumentException("nhập giá trị nhỏ nhất và/hoặc lớn nhất");
                    if (min != null && max != null && min > max) throw new IllegalArgumentException("giá trị nhỏ nhất lớn hơn giá trị lớn nhất");
                    List<String> out = new ArrayList<>();
                    if (min != null) out.add("CAST(" + f + " AS DOUBLE) < " + plain(min));
                    if (max != null) out.add("CAST(" + f + " AS DOUBLE) > " + plain(max));
                    out.add("CAST(" + f + " AS DOUBLE) IS NULL");
                    r.sql = head + has + " AND (" + String.join(" OR ", out) + ")" + flt;
                    if (min != null) r.params.put("min", min);
                    if (max != null) r.params.put("max", max);
                    text = "Giá trị số" + (min != null ? " từ " + plain(min) : "") + (max != null ? " đến " + plain(max) : "");
                    break;
                }
                case "referential_integrity": {
                    r.refTable = ident(spec.optString("refTable"), "bảng tham chiếu");
                    r.refField = ident(spec.optString("refField"), "trường tham chiếu");
                    if (!colTypes(r.refTable).containsKey(r.refField)) throw new IllegalArgumentException("bảng " + r.refTable + " không có trường " + r.refField);
                    r.sql = "SELECT " + sel + " FROM " + tbl + " t LEFT JOIN (SELECT DISTINCT " + r.refField + " AS _ref FROM " + LAKE + "." + r.refTable
                            + " WHERE " + r.refField + " IS NOT NULL) r ON " + f + " = r._ref WHERE " + has + " AND r._ref IS NULL" + flt;
                    r.params.put("ref_table", r.refTable).put("ref_field", r.refField);
                    text = "Giá trị có trong " + r.refTable + "." + r.refField;
                    break;
                }
                case "freshness": {
                    String ty = cols.get(r.field);
                    if (!(ty.startsWith("date") || ty.startsWith("datetime") || ty.startsWith("timestamp"))) {
                        throw new IllegalArgumentException("kiểm tra kịp thời cần trường kiểu ngày giờ (" + r.field + " là " + ty + ")");
                    }
                    int days = spec.optInt("days", 1);
                    if (days < 1 || days > 3650) throw new IllegalArgumentException("số ngày từ 1 đến 3650");
                    r.keys.clear();
                    r.sql = "SELECT MAX(" + f + ") AS last_value FROM " + tbl + " t" + (r.filter.isEmpty() ? "" : " WHERE (" + r.filter + ")")
                            + " HAVING MAX(" + f + ") IS NULL OR MAX(" + f + ") < DATE_SUB(NOW(), INTERVAL " + days + " DAY)";
                    r.params.put("days", days);
                    text = "Bản ghi mới nhất không cũ quá " + days + " ngày";
                    break;
                }
                default: {                                     // custom_sql (ADMIN)
                    r.sql = selectOnly(spec.optString("sql", ""));
                    if (r.sql.length() > 3800) throw new IllegalArgumentException("câu SQL dài tối đa 3800 ký tự");
                    text = "";
                }
            }
            String given = spec.optString("rule", "").trim();
            r.text = clip(given.isEmpty() ? text : given, 1000);
            if (r.text.isEmpty()) throw new IllegalArgumentException("nhập mô tả quy tắc nghiệp vụ");
            String code = r.table + "_" + r.field + "_" + r.type.toUpperCase(Locale.ROOT);
            r.code = code.length() > 280 ? code.substring(0, 280) : code;
            return r;
        }
    }

    /** a WHERE predicate typed by a steward: no statement separators or comments, read-only words only */
    private static String filter(String s) {
        String f = s == null ? "" : s.trim();
        if (f.isEmpty()) return "";
        if (f.length() > 500) throw new IllegalArgumentException("điều kiện lọc dài tối đa 500 ký tự");
        if (f.contains(";") || f.contains("--") || f.contains("/*") || f.contains("*/")) throw new IllegalArgumentException("điều kiện lọc không được chứa ; hoặc chú thích");
        // a predicate on the rule's own table: no sub-query or second SELECT (UNION ... FROM other_table would read
        // other tables through the sample rows), no write words
        if (Pattern.compile("(?i)\\b(SELECT|FROM|UNION|JOIN|WHERE|HAVING|GROUP|ORDER|LIMIT|INTO|OUTFILE|LOAD|LOAD_FILE|INFORMATION_SCHEMA|SLEEP|BENCHMARK"
                + "|INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|TRUNCATE|GRANT|REVOKE|SET|CALL|EXEC|EXECUTE)\\b").matcher(f).find()) {
            throw new IllegalArgumentException("điều kiện lọc chỉ được là một biểu thức so sánh trên chính bảng này");
        }
        int depth = 0, quotes = 0;
        for (char ch : f.toCharArray()) {
            if (ch == '\'') quotes++;
            if (quotes % 2 == 1) continue;
            if (ch == '(') depth++;
            if (ch == ')' && --depth < 0) break;
        }
        if (depth != 0 || quotes % 2 != 0 || f.indexOf('\\') >= 0 || f.indexOf('`') >= 0) {
            throw new IllegalArgumentException("điều kiện lọc: dấu ngoặc / nháy không cân hoặc có ký tự không cho phép");
        }
        return f;
    }

    /** one SELECT (or WITH) statement, comments removed, no statement separator */
    static String selectOnly(String sql) {
        String s = sql == null ? "" : sql;
        String code = s.replaceAll("(?s)/\\*.*?\\*/", " ").replaceAll("--[^\\n]*", " ").trim();
        if (code.endsWith(";")) code = code.substring(0, code.length() - 1).trim();
        if (code.isEmpty()) throw new IllegalArgumentException("chưa có câu SQL phát hiện vi phạm");
        if (code.contains(";")) throw new IllegalArgumentException("câu SQL chỉ được có một lệnh");
        String u = code.toUpperCase(Locale.ROOT);
        if (!(u.startsWith("SELECT") || u.startsWith("WITH") || u.startsWith("("))) throw new IllegalArgumentException("câu SQL phải là SELECT");
        if (Pattern.compile("\\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|TRUNCATE|GRANT|REVOKE|OUTFILE|LOAD|LOAD_FILE|FILES|HDFS|S3|BROKER_LOAD|TABLE_FUNCTION)\\b").matcher(u).find()) {
            throw new IllegalArgumentException("câu SQL chỉ được đọc dữ liệu");
        }
        return code;
    }

    private static String lit(String v) {
        return "'" + v.replace("\\", "\\\\").replace("'", "''") + "'";
    }

    private static Double num(Object o) {
        if (o == null || o == JSONObject.NULL || o.toString().trim().isEmpty()) return null;
        try {
            double d = Double.parseDouble(o.toString().trim());
            if (Double.isNaN(d) || Double.isInfinite(d)) throw new NumberFormatException();
            return d;
        } catch (NumberFormatException e) {
            throw new IllegalArgumentException("không phải số: " + o);
        }
    }

    private static String plain(double d) {
        return d == Math.rint(d) && Math.abs(d) < 1e15 ? String.valueOf((long) d) : String.valueOf(d);
    }

    /** count the records of the table and the violations, and read up to 20 violating records */
    private static Set<String> scannedPii(String table) {
        Set<String> out = new LinkedHashSet<>();
        try (Connection c = ConnPoolHikari.getOracleConn();
             PreparedStatement ps = c.prepareStatement("SELECT DISTINCT UPPER(COLUMN_NAME) FROM DS_PII_SCAN_RESULTS WHERE UPPER(FQN) = ?")) {
            ps.setString(1, table);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) if (rs.getString(1) != null) out.add(rs.getString(1));
            }
        } catch (SQLException e) {
            LOGGER.warn("stewardship: PII scan results not read for {}: {}", table, e.getMessage());
        }
        return out;
    }

    private static JSONObject run(String table, String filter, String sql, boolean single, String role) throws Exception {
        if (!RUNS.tryAcquire(20, TimeUnit.SECONDS)) throw new IllegalStateException("đang có 2 lần chạy quy tắc khác, hãy thử lại sau ít phút");
        long t0 = System.currentTimeMillis();
        try (Connection lk = ConnPoolHikari.getSingleStoreConn(); Statement st = lk.createStatement()) {
            st.setQueryTimeout(RUN_TIMEOUT_S);
            long total = 1;
            if (!single) {
                try (ResultSet rs = st.executeQuery("SELECT COUNT(*) FROM " + LAKE + "." + table + (filter == null || filter.isEmpty() ? "" : " WHERE (" + filter + ")"))) {
                    total = rs.next() ? rs.getLong(1) : 0;
                }
            }
            long invalid;
            try (ResultSet rs = st.executeQuery("SELECT COUNT(*) FROM (\n" + sql + "\n) v")) {
                invalid = rs.next() ? rs.getLong(1) : 0;
            }
            JSONArray cols = new JSONArray(), rows = new JSONArray();
            boolean admin = "ADMIN".equalsIgnoreCase(role);
            Set<String> pii = admin || invalid == 0 ? new LinkedHashSet<>() : scannedPii(table);
            if (invalid > 0) {
                try (ResultSet rs = st.executeQuery("SELECT * FROM (\n" + sql + "\n) v LIMIT 20")) {
                    ResultSetMetaData md = rs.getMetaData();
                    int n = md.getColumnCount();
                    for (int i = 1; i <= n; i++) cols.put(md.getColumnLabel(i).toUpperCase());
                    while (rs.next()) {
                        JSONArray row = new JSONArray();
                        for (int i = 1; i <= n; i++) {
                            String v = rs.getString(i);
                            String col = md.getColumnLabel(i).toUpperCase();
                            if (v != null && !admin && (PII_COL.matcher(col).matches() || pii.contains(col))) v = mask(v);
                            row.put(v == null ? JSONObject.NULL : clip(v, 200));
                        }
                        rows.put(row);
                    }
                }
            }
            double pct = total <= 0 ? 100.0 : Math.max(0, Math.round((total - Math.min(invalid, total)) * 10000.0 / total) / 100.0);
            return new JSONObject().put("total", total).put("invalid", invalid).put("validPct", pct).put("ms", System.currentTimeMillis() - t0)
                    .put("sample", new JSONObject().put("columns", cols).put("rows", rows));
        } catch (SQLException e) {
            throw new IllegalStateException("lake báo lỗi khi chạy quy tắc: " + clip(e.getMessage(), 600));
        } finally {
            RUNS.release();
        }
    }

    private static String mask(String v) {
        if (v.length() <= 3) return "•••";
        int keep = Math.max(1, v.length() / 4);
        return v.substring(0, keep) + "••••••" + v.substring(v.length() - keep);
    }

    private static JSONObject runStored(Connection c, String user, String role, String codeIn) throws Exception {
        String code = codeIn == null ? "" : codeIn.trim();
        if (code.isEmpty() || code.length() > 300) throw new IllegalArgumentException("mã quy tắc không hợp lệ");
        String table, field, sql, filter, type, dim, text;
        try (PreparedStatement ps = c.prepareStatement("SELECT UPPER(TEN_BANG), UPPER(TEN_TRUONG), SQL_PHAT_HIEN_VI_PHAM, DIEU_KIEN_LOC_NGUON, LOAI_RULE_KY_THUAT,"
                + " CHIEU_CL_VI, RULE_NGHIEP_VU FROM " + DQ_TABLE + " WHERE MA_RULE = ?")) {
            ps.setString(1, code);
            try (ResultSet rs = ps.executeQuery()) {
                if (!rs.next()) throw new IllegalArgumentException("không có quy tắc " + code);
                table = ident(rs.getString(1), "bảng");
                field = nz(rs.getString(2));
                sql = nz(rs.getString(3));
                filter = nz(rs.getString(4)).trim();
                type = nz(rs.getString(5));
                dim = nz(rs.getString(6));
                text = nz(rs.getString(7));
            }
        }
        sql = selectOnly(sql);
        if (!filter.isEmpty()) filter = filter(filter);
        JSONObject res;
        long t0 = System.currentTimeMillis();
        try {
            res = run(table, filter, sql, "freshness".equals(type), role);
        } catch (Exception e) {
            logRun(c, code, table, field, user, "ERROR", null, System.currentTimeMillis() - t0, e.getMessage());
            throw e;
        }
        logRun(c, code, table, field, user, "OK", res, res.optLong("ms"), null);
        synchronized (Stewardship.class) {
            try (PreparedStatement ps = c.prepareStatement("INSERT INTO DS_DQ_SUMMARY (ID, DATABASE_NAME, TABLE_NAME, FIELD_NAME, TOTAL_RECORDS, VALID_RECORDS,"
                    + " INVALID_RECORDS, VALID_RATE_PCT, INVALID_RATE_PCT, RULE_TYPE, BUSINESS_RULE, QUALITY_DIMENSION, CHECK_DATE)"
                    + " SELECT NVL(MAX(ID), 0) + 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, SYSTIMESTAMP FROM DS_DQ_SUMMARY")) {
                long total = res.getLong("total"), bad = Math.min(res.getLong("invalid"), total);
                double pct = res.getDouble("validPct");
                ps.setString(1, LAKE);
                ps.setString(2, table);
                ps.setString(3, clip(field, 100));
                ps.setLong(4, total);
                ps.setLong(5, total - bad);
                ps.setLong(6, res.getLong("invalid"));
                ps.setDouble(7, pct);
                ps.setDouble(8, Math.round((100 - pct) * 100) / 100.0);
                ps.setString(9, clip(type, 50));
                ps.setString(10, text);
                ps.setString(11, clip(dim, 100));
                ps.executeUpdate();
            }
        }
        GovernanceService.invalidateScorecard();
        return res.put("code", code);
    }

    private static void logRun(Connection c, String code, String table, String field, String user, String status, JSONObject res, long ms, String error) {
        try (PreparedStatement ps = c.prepareStatement("INSERT INTO DG_DQ_RUN (RULE_CODE, TABLE_NAME, FIELD_NAME, RUN_BY, STATUS, TOTAL_RECORDS, INVALID_RECORDS,"
                + " VALID_RATE_PCT, DURATION_MS, ERROR_MESSAGE) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")) {
            ps.setString(1, clip(code, 300));
            ps.setString(2, clip(table, 200));
            ps.setString(3, clip(field, 200));
            ps.setString(4, clip(user, 100));
            ps.setString(5, status);
            if (res == null) {
                ps.setNull(6, java.sql.Types.NUMERIC);
                ps.setNull(7, java.sql.Types.NUMERIC);
                ps.setNull(8, java.sql.Types.NUMERIC);
            } else {
                ps.setLong(6, res.getLong("total"));
                ps.setLong(7, res.getLong("invalid"));
                ps.setDouble(8, res.getDouble("validPct"));
            }
            ps.setLong(9, ms);
            ps.setString(10, error == null ? null : clip(error, 2000));
            ps.executeUpdate();
        } catch (SQLException e) {
            LOGGER.warn("stewardship: could not log the run of {}: {}", code, e.getMessage());
        }
    }

    private static JSONObject runs(Connection c, String code) throws SQLException {
        String sql = "";
        try (PreparedStatement ps = c.prepareStatement("SELECT DBMS_LOB.SUBSTR(SQL_PHAT_HIEN_VI_PHAM, 4000, 1) FROM " + DQ_TABLE + " WHERE MA_RULE = ?")) {
            ps.setString(1, code);
            try (ResultSet rs = ps.executeQuery()) {
                if (rs.next()) sql = nz(rs.getString(1));
            }
        }
        JSONArray out = new JSONArray();
        try (PreparedStatement ps = c.prepareStatement("SELECT RUN_AT, RUN_BY, STATUS, TOTAL_RECORDS, INVALID_RECORDS, VALID_RATE_PCT, DURATION_MS, ERROR_MESSAGE"
                + " FROM DG_DQ_RUN WHERE RULE_CODE = ? ORDER BY RUN_AT DESC FETCH FIRST 20 ROWS ONLY")) {
            ps.setString(1, code);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    double p = rs.getDouble(6);
                    boolean none = rs.wasNull();
                    out.put(new JSONObject().put("at", ts(rs.getTimestamp(1))).put("by", nz(rs.getString(2))).put("status", nz(rs.getString(3)))
                            .put("total", rs.getLong(4)).put("invalid", rs.getLong(5)).put("validPct", none ? JSONObject.NULL : p)
                            .put("ms", rs.getLong(7)).put("error", nz(rs.getString(8))));
                }
            }
        }
        return new JSONObject().put("runs", out).put("sql", sql);
    }

    /** create / change / switch on-off / delete a rule: one change request on DS_DQ_TECHNICAL_RULE */
    private static JSONObject dqPropose(Connection c, String user, String role, JSONObject req) throws Exception {
        String action = req.optString("action", "");
        String text = req.optString("text", "");
        List<String> order = GovernanceService.tableColumns(c, DQ_TABLE);
        JSONObject ins = new JSONObject(), upd = new JSONObject(), del = new JSONObject();
        String code;
        if ("create".equals(action) || "update".equals(action)) {
            Rule r = Rule.build(req.optJSONObject("spec"), role);
            Map<String, String> v = new LinkedHashMap<>();
            v.put("TRANG_THAI", "1");
            v.put("HE_THONG", "Lake");
            v.put("TEN_BANG", r.table);
            v.put("TEN_TRUONG", r.field);
            v.put("MO_TA_TRUONG", clip(columnDesc(c, r.table, r.field), 500));
            v.put("TEN_KEY", String.join(", ", r.keys));
            v.put("SO_COT_KEY", String.valueOf(r.keys.size()));
            v.put("CHIEU_CL_VI", r.dimension);
            v.put("CHIEU_CL_EN", r.dimensionEn);
            v.put("RULE_NGHIEP_VU", r.text);
            v.put("LOAI_RULE_KY_THUAT", r.type);
            v.put("TEN_LOAI_RULE_VI", r.typeLabel);
            v.put("METHOD_PYTHON", r.method);
            v.put("MUC_DO_NGHIEM_TRONG", r.severity);
            v.put("XU_LY_NULL", "completeness".equals(r.type) || "uniqueness".equals(r.type) ? "INVALID" : "SKIP");
            v.put("AP_DUNG_TRIM", "1");
            v.put("SQL_PHAT_HIEN_VI_PHAM", r.sql);
            v.put("BANG_THAM_CHIEU", r.refTable);
            v.put("TRUONG_THAM_CHIEU", r.refField);
            v.put("DIEU_KIEN_LOC_NGUON", r.filter);
            v.put("THAM_SO_KY_THUAT_JSON", r.params.length() == 0 ? "" : r.params.toString());
            if ("create".equals(action)) {
                code = uniqueCode(c, r.code);
                v.put("MA_RULE", code);
                v.put("NGUOI_TAO", user);
                ins.put("1", new JSONObject().put("Data", WorkspaceService.positions(order, v)));
            } else {
                String rid = rid(req.optString("rowid"));
                code = current(c, rid, user, role, false);
                upd.put("1", new JSONObject().put("Key", rid).put("Data", WorkspaceService.positions(order, v)));
            }
        } else if ("toggle".equals(action)) {
            String rid = rid(req.optString("rowid"));
            code = current(c, rid, user, role, false);
            Map<String, String> v = new LinkedHashMap<>();
            v.put("TRANG_THAI", req.optBoolean("active", true) ? "1" : "0");
            upd.put("1", new JSONObject().put("Key", rid).put("Data", WorkspaceService.positions(order, v)));
        } else if ("delete".equals(action)) {
            String rid = rid(req.optString("rowid"));
            code = current(c, rid, user, role, true);
            del.put("1", new JSONObject().put("Data", rid));
        } else {
            throw new IllegalArgumentException("thao tác không hợp lệ: " + action);
        }
        JSONObject out = save(user, DQ_TABLE, "DgQualityRule", ins, upd, del, text, code);
        return out.put("code", code);
    }

    private static String current(Connection c, String rid, String user, String role, boolean deleting) throws SQLException {
        try (PreparedStatement ps = c.prepareStatement("SELECT MA_RULE, NGUOI_TAO FROM " + DQ_TABLE + " WHERE ROWID = CHARTOROWID(?)")) {
            ps.setString(1, rid);
            try (ResultSet rs = ps.executeQuery()) {
                if (!rs.next()) throw new IllegalArgumentException("quy tắc không còn tồn tại");
                if (deleting && !"ADMIN".equalsIgnoreCase(role) && !user.equalsIgnoreCase(nz(rs.getString(2)))) {
                    throw new SecurityException("chỉ ADMIN hoặc người tạo được xóa quy tắc; hãy tắt quy tắc thay vì xóa");
                }
                return rs.getString(1);
            }
        }
    }

    private static String uniqueCode(Connection c, String base) throws SQLException {
        Set<String> taken = new LinkedHashSet<>();
        try (PreparedStatement ps = c.prepareStatement("SELECT MA_RULE FROM " + DQ_TABLE + " WHERE MA_RULE = ? OR MA_RULE LIKE ? ESCAPE '\\'")) {
            ps.setString(1, base);
            ps.setString(2, base.replace("\\", "\\\\").replace("_", "\\_").replace("%", "\\%") + "\\_%");
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) taken.add(rs.getString(1));
            }
        }
        if (!taken.contains(base)) return base;
        for (int i = 2; i < 1000; i++) if (!taken.contains(base + "_" + i)) return base + "_" + i;
        throw new IllegalStateException("quá nhiều quy tắc cùng loại cho trường này");
    }

    private static String columnDesc(Connection c, String table, String field) {
        try (PreparedStatement ps = c.prepareStatement("SELECT MAX(COLUMN_DESC) FROM DICT_COLUMNS001 WHERE UPPER(TARGET_TABLE) = ? AND UPPER(COLUMN_NAME) = ?")) {
            ps.setString(1, table);
            ps.setString(2, field);
            try (ResultSet rs = ps.executeQuery()) {
                return rs.next() ? nz(rs.getString(1)) : "";
            }
        } catch (SQLException e) {
            return "";
        }
    }

    private static String rid(String r) {
        if (r == null || !RID.matcher(r).matches()) throw new IllegalArgumentException("dòng không hợp lệ");
        return r;
    }

    /** a server-built grid save, through the approval flow */
    private static JSONObject save(String user, String table, String menuCode, JSONObject ins, JSONObject upd, JSONObject del, String text, String objectId)
            throws Exception {
        int n = ins.length() + upd.length() + del.length();
        if (n == 0) throw new IllegalArgumentException("không có thay đổi nào");
        if (n > 200) throw new IllegalArgumentException("tối đa 200 dòng cho một đề xuất");
        JSONObject msg = WorkspaceService.crudMessage(user, table, menuCode, ins, upd, del);
        JSONObject out = GovernanceService.submit(msg.getJSONObject("UserHeader"), msg, objectId, text);
        WorkspaceService.invalidate(table);
        return out;
    }

    // ================================================================== column dictionary in bulk
    private static final Set<String> COL_FIELDS = new LinkedHashSet<>(Arrays.asList("COLUMN_DESC", "BUSINESS_TERM", "DATA_TAG", "LABEL"));
    private static final Set<String> DATA_TAGS = new LinkedHashSet<>(Arrays.asList("NONE", "BASIC", "SENSITIVE"));
    private static final Set<String> LABELS = new LinkedHashSet<>(Arrays.asList("PUBLIC", "INTERNAL", "CONFIDENTIAL", "RESTRICTED", "SENSITIVE"));

    private static JSONObject proposeColumns(Connection c, String user, String role, JSONObject req) throws Exception {
        String fqn = req.optString("fqn", "").trim().toUpperCase();
        if (!Pattern.compile("^[A-Z0-9_$#.]{1,200}$").matcher(fqn).matches()) throw new IllegalArgumentException("định danh tài sản không hợp lệ");
        if (!GovernanceService.isAnyChecker(role)) {
            boolean mine = false;
            try (PreparedStatement ps = c.prepareStatement("SELECT COUNT(*) FROM DG_ASSET WHERE ASSET_FQN = ? AND (UPPER(DATA_OWNER) = UPPER(?) OR UPPER(DATA_STEWARD) = UPPER(?))")) {
                ps.setString(1, fqn);
                ps.setString(2, user);
                ps.setString(3, user);
                try (ResultSet rs = ps.executeQuery()) {
                    mine = rs.next() && rs.getInt(1) > 0;
                }
            }
            if (!mine) throw new SecurityException("chỉ chủ sở hữu, người quản lý dữ liệu của tài sản hoặc steward được sửa từ điển cột");
        }
        Map<String, List<String[]>> current = new LinkedHashMap<>();   // column -> [rid, desc, term, tag, label]
        try (PreparedStatement ps = c.prepareStatement("SELECT ROWIDTOCHAR(ROWID), UPPER(COLUMN_NAME), COLUMN_DESC, BUSINESS_TERM, DATA_TAG, LABEL"
                + " FROM DICT_COLUMNS001 WHERE UPPER(TARGET_TABLE) = ?")) {
            ps.setString(1, fqn);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) current.computeIfAbsent(rs.getString(2), k -> new ArrayList<>())
                        .add(new String[]{rs.getString(1), nz(rs.getString(3)), nz(rs.getString(4)), nz(rs.getString(5)), nz(rs.getString(6))});
            }
        }
        if (current.isEmpty()) throw new IllegalArgumentException("tài sản " + fqn + " chưa có trong từ điển cột (DICT_COLUMNS001)");
        List<String> order = GovernanceService.tableColumns(c, "DICT_COLUMNS001");
        String today = java.time.LocalDate.now().toString();
        JSONObject upd = new JSONObject();
        int n = 0, cols = 0;
        JSONArray rows = req.optJSONArray("rows");
        if (rows == null) throw new IllegalArgumentException("không có thay đổi nào");
        for (int i = 0; i < rows.length(); i++) {
            JSONObject r = rows.getJSONObject(i);
            String col = r.optString("column", "").trim().toUpperCase();
            List<String[]> recs = current.get(col);
            if (recs == null) throw new IllegalArgumentException("tài sản không có cột " + col);
            JSONObject in = r.optJSONObject("values");
            if (in == null) continue;
            Map<String, String> want = new LinkedHashMap<>();
            for (String k : in.keySet()) {
                String f = k.toUpperCase();
                if (!COL_FIELDS.contains(f)) throw new IllegalArgumentException("trường " + f + " không sửa được ở đây");
                String v = in.isNull(k) ? "" : in.get(k).toString().trim();
                if (f.equals("COLUMN_DESC") && v.length() > 1000) throw new IllegalArgumentException(col + ": mô tả dài tối đa 1000 ký tự");
                if (f.equals("BUSINESS_TERM") && v.length() > 255) throw new IllegalArgumentException(col + ": thuật ngữ dài tối đa 255 ký tự");
                if (f.equals("DATA_TAG") && !v.isEmpty() && !DATA_TAGS.contains(v.toUpperCase())) throw new IllegalArgumentException(col + ": nhãn dữ liệu cá nhân không hợp lệ " + v);
                if (f.equals("LABEL") && !v.isEmpty() && !LABELS.contains(v.toUpperCase())) throw new IllegalArgumentException(col + ": mức phân loại không hợp lệ " + v);
                if (f.equals("DATA_TAG") || f.equals("LABEL")) v = v.toUpperCase();
                want.put(f, v);
            }
            boolean changed = false;
            for (String[] rec : recs) {
                Map<String, String> v = new LinkedHashMap<>();
                String[] now = {rec[1], rec[2], rec[3], rec[4]};
                int j = 0;
                for (String f : COL_FIELDS) {
                    if (want.containsKey(f) && !want.get(f).equals(now[j])) v.put(f, want.get(f));
                    j++;
                }
                if (v.isEmpty()) continue;
                v.put("UPDATED_TIME", today);
                upd.put(String.valueOf(++n), new JSONObject().put("Key", rec[0]).put("Data", WorkspaceService.positions(order, v)));
                changed = true;
            }
            if (changed) cols++;
        }
        if (n == 0) throw new IllegalArgumentException("không có thay đổi nào so với từ điển hiện tại");
        String text = req.optString("text", "").trim();
        if (text.isEmpty()) text = "Cập nhật từ điển " + cols + " cột của " + fqn;
        JSONObject out = save(user, "DICT_COLUMNS001", "DictField", new JSONObject(), upd, new JSONObject(), text, fqn);
        GovernanceService.invalidateScorecard();
        return out.put("columns", cols);
    }

    // ================================================================== audit trail (ADMIN)
    private static final String[][] KINDS = {{"change", "Đề xuất thay đổi"}, {"decision", "Quyết định duyệt"}, {"emergency", "Lưu khẩn cấp"},
            {"access", "Truy cập ngoài quyền"}, {"studio", "Truy vấn SQL Studio"}, {"dq", "Chạy quy tắc chất lượng"}};

    private static JSONObject audit(Connection c, JSONObject req) throws SQLException {
        int days = Math.max(1, Math.min(366, req.optInt("days", 7)));
        String kind = req.optString("kind", "");
        String who = req.optString("actor", "").trim().toUpperCase();
        int limit = Math.max(50, Math.min(2000, req.optInt("limit", 400)));
        Timestamp since = new Timestamp(System.currentTimeMillis() - days * 86_400_000L);
        List<JSONObject> ev = new ArrayList<>();
        Map<String, Integer> counts = new LinkedHashMap<>();
        for (String[] k : KINDS) counts.put(k[0], 0);
        boolean all = kind.isEmpty();
        if (all || "change".equals(kind) || "emergency".equals(kind) || "decision".equals(kind)) {
            try (PreparedStatement ps = c.prepareStatement("SELECT MYID, REQUESTED_AT, REQUESTER_ID, CR_ACTION, TARGET_TABLE, TARGET_OBJECT_ID, CR_TITLE, CR_STATUS,"
                    + " DS_REVIEWER, DS_REVIEWED_AT, NVL(REVIEW_COMMENT, REJECT_REASON), ROW_COUNT, CR_DETAIL FROM DICT_CHANGE_REQUEST"
                    + " WHERE REQUESTED_AT >= ? OR DS_REVIEWED_AT >= ? ORDER BY MYID DESC FETCH FIRST 3000 ROWS ONLY")) {
                ps.setTimestamp(1, since);
                ps.setTimestamp(2, since);
                try (ResultSet rs = ps.executeQuery()) {
                    while (rs.next()) {
                        long id = rs.getLong(1);
                        Timestamp at = rs.getTimestamp(2);
                        String status = nz(rs.getString(8)), obj = nz(rs.getString(5)) + (nz(rs.getString(6)).isEmpty() || nz(rs.getString(6)).equals(rs.getString(5)) ? "" : " · " + rs.getString(6));
                        boolean emergency = "EMERGENCY".equalsIgnoreCase(status) || "EMERGENCY".equalsIgnoreCase(rs.getString(4));
                        if (at != null && !at.before(since)) {
                            String k = emergency ? "emergency" : "change";
                            counts.merge(k, 1, Integer::sum);
                            ev.add(new JSONObject().put("kind", k).put("at", ts(at)).put("actor", nz(rs.getString(3))).put("action", nz(rs.getString(4)))
                                    .put("object", obj).put("title", nz(rs.getString(7))).put("status", status).put("id", id)
                                    .put("detail", clip(nz(rs.getString(13)), 300)).put("rows", rs.getInt(12)));
                        }
                        Timestamp dec = rs.getTimestamp(10);
                        if (dec != null && !dec.before(since) && rs.getString(9) != null) {
                            counts.merge("decision", 1, Integer::sum);
                            ev.add(new JSONObject().put("kind", "decision").put("at", ts(dec)).put("actor", rs.getString(9))
                                    .put("action", "REJECTED".equalsIgnoreCase(status) ? "REJECT" : "CANCELLED".equalsIgnoreCase(status) ? "CANCEL" : "APPROVE").put("object", obj)
                                    .put("title", nz(rs.getString(7))).put("status", status).put("id", id).put("detail", clip(nz(rs.getString(11)), 300))
                                    .put("requester", nz(rs.getString(3))));
                        }
                    }
                }
            }
        }
        if (all || "access".equals(kind)) {
            try (PreparedStatement ps = c.prepareStatement("SELECT LAST_SEEN, USER_CODE, ROLE_CODE, TABLE_NAME, ACTION, HITS, BLOCKED FROM DG_AUTHZ_LOG"
                    + " WHERE LAST_SEEN >= ? ORDER BY LAST_SEEN DESC FETCH FIRST 1000 ROWS ONLY")) {
                ps.setTimestamp(1, since);
                try (ResultSet rs = ps.executeQuery()) {
                    while (rs.next()) {
                        counts.merge("access", 1, Integer::sum);
                        boolean system = "%".equals(rs.getString(2)) || nz(rs.getString(2)).isEmpty();
                        ev.add(new JSONObject().put("kind", "access").put("at", ts(rs.getTimestamp(1))).put("actor", system ? "(hệ thống)" : rs.getString(2))
                                .put("action", nz(rs.getString(5))).put("object", nz(rs.getString(4)))
                                .put("title", nz(rs.getString(5)) + (system ? " của tác vụ hệ thống (không gắn với tài khoản)"
                                        : " trên bảng ngoài quyền của vai trò " + nz(rs.getString(3))))
                                .put("status", rs.getInt(7) > 0 ? "BLOCKED" : "LOGGED").put("detail", rs.getInt(6) + " lượt, " + rs.getInt(7) + " bị chặn"));
                    }
                }
            } catch (SQLException e) {
                if (e.getErrorCode() != 942) throw e;
            }
        }
        if (all || "studio".equals(kind)) {
            try (PreparedStatement ps = c.prepareStatement("SELECT CREATE_TIME, USER_NAME, STATUS, DURATION_MS, DBMS_LOB.SUBSTR(QUERY_TEXT, 400, 1), ERROR_MESSAGE"
                    + " FROM TBL_QUERY_EDITOR_LOG WHERE CREATE_TIME >= ? ORDER BY CREATE_TIME DESC FETCH FIRST 1000 ROWS ONLY")) {
                ps.setTimestamp(1, since);
                ps.setQueryTimeout(30);
                try (ResultSet rs = ps.executeQuery()) {
                    while (rs.next()) {
                        counts.merge("studio", 1, Integer::sum);
                        String q = nz(rs.getString(5)).replaceAll("\\s+", " ").trim();
                        ev.add(new JSONObject().put("kind", "studio").put("at", ts(rs.getTimestamp(1))).put("actor", nz(rs.getString(2)))
                                .put("action", "QUERY").put("object", "SQL Studio").put("title", clip(q, 160)).put("status", nz(rs.getString(3)))
                                .put("detail", (rs.getLong(4) > 0 ? rs.getLong(4) + " ms" : "") + (rs.getString(6) == null ? "" : " · " + clip(rs.getString(6), 200)))
                                .put("sql", clip(q, 400)));
                    }
                }
            } catch (SQLException e) {
                if (e.getErrorCode() != 942) throw e;
            }
        }
        if (all || "dq".equals(kind)) {
            try (PreparedStatement ps = c.prepareStatement("SELECT RUN_AT, RUN_BY, RULE_CODE, STATUS, VALID_RATE_PCT, INVALID_RECORDS, TOTAL_RECORDS, ERROR_MESSAGE, TABLE_NAME"
                    + " FROM DG_DQ_RUN WHERE RUN_AT >= ? ORDER BY RUN_AT DESC FETCH FIRST 1000 ROWS ONLY")) {
                ps.setTimestamp(1, since);
                try (ResultSet rs = ps.executeQuery()) {
                    while (rs.next()) {
                        counts.merge("dq", 1, Integer::sum);
                        ev.add(new JSONObject().put("kind", "dq").put("at", ts(rs.getTimestamp(1))).put("actor", nz(rs.getString(2))).put("action", "RUN")
                                .put("object", nz(rs.getString(9))).put("title", nz(rs.getString(3))).put("status", nz(rs.getString(4)))
                                .put("detail", "OK".equals(rs.getString(4)) ? rs.getDouble(5) + "% hợp lệ · " + rs.getLong(6) + " / " + rs.getLong(7) + " bản ghi lỗi"
                                        : clip(nz(rs.getString(8)), 300)));
                    }
                }
            } catch (SQLException e) {
                if (e.getErrorCode() != 942) throw e;
            }
        }
        Map<String, Integer> actors = new HashMap<>();
        List<JSONObject> kept = new ArrayList<>();
        for (JSONObject e : ev) {
            if (!kind.isEmpty() && !kind.equals(e.optString("kind"))) continue;
            actors.merge(e.optString("actor").toUpperCase(), 1, Integer::sum);
            if (!who.isEmpty() && !who.equalsIgnoreCase(e.optString("actor"))) continue;
            kept.add(e);
        }
        kept.sort((a, b) -> b.optString("at").compareTo(a.optString("at")));
        JSONArray out = new JSONArray();
        for (int i = 0; i < kept.size() && i < limit; i++) out.put(kept.get(i));
        JSONArray top = new JSONArray();
        actors.entrySet().stream().sorted((a, b) -> b.getValue() - a.getValue()).limit(30)
                .forEach(e -> top.put(new JSONObject().put("user", e.getKey()).put("events", e.getValue())));
        JSONArray kinds = new JSONArray();
        for (String[] k : KINDS) kinds.put(new JSONObject().put("code", k[0]).put("name", k[1]).put("count", counts.get(k[0])));
        return new JSONObject().put("events", out).put("total", kept.size()).put("kinds", kinds).put("actors", top).put("days", days);
    }

    // ================================================================== organisation tree (HRM, lake, stale-while-revalidate)
    private static volatile JSONObject orgCache;
    private static volatile long orgAt = 0;
    private static final AtomicBoolean orgLoading = new AtomicBoolean(false);

    static void warm(Connection c) {
        try {
            loadOrg(c);
        } catch (Exception e) {
            LOGGER.warn("stewardship: org warm-up skipped: {}", e.getMessage());
        }
    }

    private static final String NO_PARENT = "Đơn vị chưa xác định cấp trên";

    private static List<String> segs(String path) {
        List<String> out = new ArrayList<>();
        if (path != null) for (String x : path.split(" / ")) if (!x.trim().isEmpty()) out.add(x.trim());
        return out;
    }

    private static JSONObject org(Connection c) throws SQLException {
        JSONObject cached = orgCache;
        if (cached != null) {
            if (System.currentTimeMillis() - orgAt >= 10 * 60_000 && orgLoading.compareAndSet(false, true)) {
                Thread t = new Thread(() -> {
                    try (Connection c2 = ConnPoolHikari.getOracleConn()) {
                        loadOrg(c2);
                    } catch (Exception e) {
                        LOGGER.warn("stewardship: org refresh failed: {}", e.getMessage());
                    } finally {
                        orgLoading.set(false);
                    }
                }, "dg-org-refresh");
                t.setDaemon(true);
                t.start();
            }
            return cached;
        }
        return loadOrg(c);
    }

    private static JSONObject loadOrg(Connection c) throws SQLException {
        List<Object[]> staffRows = new ArrayList<>();                 // department id, department code, people
        List<JSONObject> units = new ArrayList<>();
        Map<String, JSONObject> byId = new HashMap<>(), byCode = new HashMap<>();
        Map<String, Set<String>> prefixesByName = new HashMap<>();
        try (Connection lk = ConnPoolHikari.getSingleStoreConn(); Statement st = lk.createStatement()) {
            st.setQueryTimeout(60);
            try (ResultSet rs = st.executeQuery("SELECT DEPARTMENT_ID, DEPARTMENT_CODE, COUNT(*) FROM " + LAKE + ".HRM_STAFF GROUP BY DEPARTMENT_ID, DEPARTMENT_CODE")) {
                while (rs.next()) staffRows.add(new Object[]{nz(rs.getString(1)).replaceAll("\\.0+$", ""), nz(rs.getString(2)), rs.getInt(3)});
            } catch (SQLException e) {
                LOGGER.warn("stewardship: no staff counts: {}", e.getMessage());
            }
            try (ResultSet rs = st.executeQuery("SELECT ID, NAME, VNPT_MA_DON_VI, COMPLETE_NAME, ACTIVE, VNPT_CAPDV FROM " + LAKE + ".HRM_PUBLIC_HR_DEPARTMENT")) {
                while (rs.next()) {
                    String name = nz(rs.getString(2)).trim();
                    List<String> path = segs(rs.getString(4));
                    if (name.isEmpty() || path.isEmpty()) continue;
                    if (!path.get(path.size() - 1).equals(name)) path.add(name);
                    String id = nz(rs.getString(1)).replaceAll("\\.0+$", ""), code = nz(rs.getString(3)).trim();
                    JSONObject u = new JSONObject().put("code", code.isEmpty() ? "HR" + id : code).put("name", name).put("path", String.join(" / ", path))
                            .put("level", rs.getInt(6)).put("active", "t".equalsIgnoreCase(nz(rs.getString(5))) || "true".equalsIgnoreCase(nz(rs.getString(5))))
                            .put("staff", 0);
                    units.add(u);
                    byId.put(id, u);
                    if (!code.isEmpty()) byCode.put(code.toUpperCase(), u);
                    for (int i = 1; i <= path.size(); i++) prefixesByName.computeIfAbsent(path.get(i - 1), k -> new LinkedHashSet<>()).add(String.join(" / ", path.subList(0, i)));
                }
            } catch (SQLException e) {
                LOGGER.warn("stewardship: HRM_PUBLIC_HR_DEPARTMENT not read: {}", e.getMessage());
            }
            try (ResultSet rs = st.executeQuery("SELECT DEPARTMENT_CODE, DEPARTMENT_NAME, DEPARTMENT_PATH, STATE, CAP FROM " + LAKE + ".HRM_DEPARTMENT")) {
                while (rs.next()) {
                    String code = nz(rs.getString(1)).trim(), name = nz(rs.getString(2)).trim();
                    if (code.isEmpty() || name.isEmpty() || byCode.containsKey(code.toUpperCase())) continue;
                    List<String> rel = segs(rs.getString(3));
                    if (rel.isEmpty() || !rel.get(rel.size() - 1).equals(name)) rel.add(name);
                    Set<String> anchors = prefixesByName.get(rel.get(0));
                    String full = anchors != null && anchors.size() == 1
                            ? anchors.iterator().next() + (rel.size() > 1 ? " / " + String.join(" / ", rel.subList(1, rel.size())) : "")
                            : NO_PARENT + " / " + String.join(" / ", rel);
                    JSONObject u = new JSONObject().put("code", code).put("name", name).put("path", full).put("level", rs.getInt(5))
                            .put("active", "active".equalsIgnoreCase(nz(rs.getString(4)))).put("staff", 0);
                    units.add(u);
                    byCode.put(code.toUpperCase(), u);
                }
            }
        }
        int unassigned = 0;
        for (Object[] r : staffRows) {                                  // every person counted once: HR id first, then code
            JSONObject u = byId.get((String) r[0]);
            if (u == null) u = byCode.get(((String) r[1]).toUpperCase());
            if (u == null) { unassigned += (Integer) r[2]; continue; }
            u.put("staff", u.getInt("staff") + (Integer) r[2]);
        }
        JSONArray out = new JSONArray();
        for (JSONObject u : units) out.put(u);
        JSONArray owners = new JSONArray();
        try (PreparedStatement ps = c.prepareStatement("SELECT NAME, DIVISION, DATA_ROLE, DESCRIPTION, EMAIL, STATUS FROM DG_DATA_OWNER_INFO ORDER BY DESCRIPTION, DIVISION");
             ResultSet rs = ps.executeQuery()) {
            while (rs.next()) owners.put(new JSONObject().put("name", nz(rs.getString(1))).put("division", nz(rs.getString(2))).put("role", nz(rs.getString(3)))
                    .put("group", nz(rs.getString(4))).put("email", nz(rs.getString(5))).put("status", nz(rs.getString(6))));
        } catch (SQLException e) {
            if (e.getErrorCode() != 942) throw e;
        }
        JSONArray rls = new JSONArray();
        try (PreparedStatement ps = c.prepareStatement("SELECT p.FILTER_TYPE, p.CONTROL_TYPE, p.IS_ACTIVE, COUNT(t.TABLE_NAME) FROM SEC_RLS_POLICY_DEF p"
                + " LEFT JOIN SEC_RLS_CONFIG_DEF t ON t.FILTER_TYPE = p.FILTER_TYPE AND NVL(t.IS_ACTIVE, 'Y') = 'Y' GROUP BY p.FILTER_TYPE, p.CONTROL_TYPE, p.IS_ACTIVE");
             ResultSet rs = ps.executeQuery()) {
            while (rs.next()) rls.put(new JSONObject().put("filter", nz(rs.getString(1))).put("control", nz(rs.getString(2)))
                    .put("active", "Y".equalsIgnoreCase(rs.getString(3))).put("tables", rs.getInt(4)));
        }
        JSONObject res = new JSONObject().put("units", out).put("owners", owners).put("rls", rls).put("unassignedStaff", unassigned)
                .put("source", LAKE + ".HRM_PUBLIC_HR_DEPARTMENT + HRM_DEPARTMENT").put("at", ts(new Timestamp(System.currentTimeMillis())));
        orgCache = res;
        orgAt = System.currentTimeMillis();
        return res;
    }

    // ------------------------------------------------------------------ helpers
    private static String nz(String s) {
        return s == null ? "" : s;
    }

    private static String clip(String s, int n) {
        if (s == null) return "";
        return s.length() <= n ? s : s.substring(0, n) + "…";
    }

    private static String ts(Timestamp t) {
        return t == null || t.getTime() == 0 ? "" : t.toLocalDateTime().withNano(0).toString().replace('T', ' ');
    }
}
