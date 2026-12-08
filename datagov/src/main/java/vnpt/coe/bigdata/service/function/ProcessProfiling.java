package vnpt.coe.bigdata.service.function;

import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.json.JSONObject;
import vnpt.coe.bigdata.database.ConnPoolHikari;
import vnpt.coe.bigdata.model.ColumnProfileResult;
import vnpt.coe.bigdata.model.MetricType;

import java.sql.*;
import java.util.*;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

public class ProcessProfiling {
    private final static Logger LOGGER = LogManager.getLogger(ProcessProfiling.class);
    private static final String TABLE_NAME = "MANAGE_PROFILING";

    public static boolean isProcessProfiling(String mainDataString) {
        try {
            JSONObject mainData = new JSONObject(mainDataString);
            String tableName = "";
            String action = "";
            if (mainData.has("UserHeader")) {
                tableName = mainData.getJSONObject("UserHeader").optString("TableName", "");
                action = mainData.getJSONObject("UserHeader").optString("MyAction", "");
            } else if (mainData.has("UserData")) {
                tableName = mainData.getJSONObject("UserData").optString("TableName", "");
                action = mainData.getJSONObject("UserData").optString("MyAction", "");
            }
            return TABLE_NAME.equalsIgnoreCase(tableName) &&
                    (action.equalsIgnoreCase("INSERT") || action.equalsIgnoreCase("UPDATE") || action.equalsIgnoreCase("UPLOAD"));
        } catch (Exception e) {
            LOGGER.error("Error checking isProcessProfiling: {}", e.getMessage());
            return false;
        }
    }

    public void processAsynchronously() {
        new Thread(() -> {
            executeProfiling();
        }).start();
    }


    private void executeProfiling() {
        String selectSql = "SELECT MYID, TABLE_NAME, COLUMNS, METRICS FROM " + TABLE_NAME + " WHERE STATUS = 0";
        List<Map<String, Object>> jobs = new ArrayList<>();

        try (Connection conn = ConnPoolHikari.getOracleConn();
             PreparedStatement ps = conn.prepareStatement(selectSql);
             ResultSet rs = ps.executeQuery()) {

            while (rs.next()) {
                Map<String, Object> job = new HashMap<>();
                job.put("MYID", rs.getObject("MYID"));
                job.put("TABLE", rs.getString("TABLE_NAME"));
                job.put("COLUMNS", rs.getString("COLUMNS"));
                job.put("METRICS", rs.getString("METRICS"));
                jobs.add(job);
            }
        } catch (Exception e) {
            LOGGER.error("Error querying pending profiling tasks: {}", e.getMessage(), e);
        }
        LOGGER.info("Total process profiling: {}", jobs.size());

        for (Map<String, Object> job : jobs) {
            Object myid = job.get("MYID");
            String table = (String) job.get("TABLE");
            String columns = (String) job.get("COLUMNS");
            String metricsStr = (String) job.get("METRICS");

            updateStatus(myid, 1);
            LOGGER.info("Process profiling: {}", myid);
            try {
                Map<String, List<String>> tableColumnMap = new HashMap<>();
                if (table != null && !table.trim().isEmpty()) {
                    if (table.isEmpty()) {
                        continue;
                    }
                    List<String> cols = new ArrayList<>();
                    if (columns != null && !columns.trim().isEmpty()) {
                        String[] colArray = columns.split(",");
                        for (String c : colArray) {
                            String colName = c.trim();
                            if (!colName.isEmpty()) {
                                cols.add(colName);
                            }
                        }
                    }
                    tableColumnMap.put(table, cols);
                }

                List<MetricType> metricTypes = new ArrayList<>();
                if (metricsStr != null && !metricsStr.trim().isEmpty()) {
                    String[] metrics = metricsStr.split(",");
                    for (String m : metrics) {
                        String metricName = m.trim();
                        if (!metricName.isEmpty()) {
                            try {
                                metricTypes.add(MetricType.valueOf(metricName.toUpperCase()));
                            } catch (Exception ex) {
                                LOGGER.warn("Unknown metric: {}", metricName);
                            }
                        }
                    }
                }

                if (metricTypes.isEmpty()) {
                    metricTypes.add(MetricType.ALL);
                }

                if (!tableColumnMap.isEmpty()) {
                    DataProfiler dataProfiler = new DataProfiler();
                    dataProfiler.profileTables(tableColumnMap, metricTypes);
                }

                updateStatus(myid, 2);

            } catch (Exception e) {
                LOGGER.error("Error profiling job MYID {}: {}", myid, e.getMessage(), e);
            }
        }
    }

    private void updateStatus(Object myid, int status) {
        String updateSql = "UPDATE " + TABLE_NAME + " SET STATUS = ? WHERE MYID = ?";
        try (Connection conn = ConnPoolHikari.getOracleConn();
             PreparedStatement ps = conn.prepareStatement(updateSql)) {
            ps.setInt(1, status);
            ps.setObject(2, myid);
            ps.executeUpdate();
        } catch (Exception e) {
            LOGGER.error("Error updating status for MYID {}: {}", myid, e.getMessage(), e);
        }
    }

    public static class  DataProfiler {
        private final static Logger LOGGER = LogManager.getLogger(DataProfiler.class);
        private static final Map<String, List<String>> KEYWORD_MAP = Map.of(
                "full_name", List.of("hovaten", "hoten"),
                "phone_number", List.of("sdt", "phone"),
                "email", List.of("email"),
                "id_number", List.of("cmnd", "cccd"),
                "address", List.of("diachi"),
                "datetime", List.of("created_at", "updated_at"),
                "identifier", List.of("id", "code"),
                "free_text", List.of("mota", "description")
        );

        private static final Map<String, String> REGEX_MAP = Map.of(
                "email", "[\\w\\.-]+@[\\w\\.-]+\\.\\w+",
                "phone_number", "(\\+84|0)[0-9]{9,10}",
                "id_number", "[0-9]{9,12}"
        );

        private final ExecutorService executor = Executors.newFixedThreadPool(4);
        public DataProfiler() {
        }

        /**
         * @param tableColumnMap Map<tableName, List<columnName>> — list rỗng = all columns
         * @param metrics        danh sách metric cần tính
         */
        public void profileTables(Map<String, List<String>> tableColumnMap, List<MetricType> metrics) throws Exception {

            List<Future<?>> futures = new ArrayList<>();

            for (Map.Entry<String, List<String>> entry : tableColumnMap.entrySet()) {
                String table = entry.getKey();
                List<String> requestedCols = entry.getValue();
                LOGGER.info(String.format("Processing table: %s", table));

                try (Connection conn = ConnPoolHikari.getSingleStoreConnRoot()) {
                    // Lấy schema thực tế, lọc giao nếu có danh sách cột chỉ định
                    List<String[]> schema = getSchema(conn, table, requestedCols);
                    LOGGER.info("Handle schema: {}", schema);
                    for (String[] col : schema) {
                        String colName = col[0];
                        String dataType = col[1];

                        Future<?> future = executor.submit(() -> {
                            try (Connection threadConn = ConnPoolHikari.getSingleStoreConnRoot()) {

                                ColumnProfileResult result = new ColumnProfileResult();
                                result.tableName = table;
                                result.columnName = colName;
                                result.dataType = dataType;

                                computeMetricsOptimized(threadConn, table, colName, dataType, metrics, result);

                                try (Connection oracleConn = ConnPoolHikari.getOracleConn()) {
                                    insertOrUpdateProfile(oracleConn, result);
                                }
                                LOGGER.info("{}.{} done", table, colName);

                            } catch (Exception e) {
                                LOGGER.error("{}.{} failed", table, colName, e);
                            }
                        });

                        futures.add(future);
                    }
                } catch (Exception e) {
                    LOGGER.error("{}.{} failed", table, requestedCols, e);
                }
            }

            for (Future<?> f : futures) {
                f.get();
            }

            executor.shutdown();
        }

        /**
         * Lấy danh sách cột từ INFORMATION_SCHEMA.
         * - targetColumns rỗng → trả về tất cả cột.
         * - targetColumns khác rỗng → trả về giao (cột tồn tại thực tế trong schema).
         */
        private List<String[]> getSchema(Connection conn, String table, List<String> targetColumns) throws Exception {
            String sql = "SELECT COLUMN_NAME, DATA_TYPE FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = LOWER(?)";
            List<String[]> result = new ArrayList<>();

            // Chuẩn hoá targetColumns thành Set (upper-case) để so sánh case-insensitive
            Set<String> filterSet = new HashSet<>();
            if (targetColumns != null && !targetColumns.isEmpty()) {
                for (String c : targetColumns) {
                    filterSet.add(c.trim().toUpperCase());
                }
            }

            try (PreparedStatement ps = conn.prepareStatement(sql)) {
                ps.setString(1, table);
                ResultSet rs = ps.executeQuery();
                while (rs.next()) {
                    String colName  = rs.getString(1);
                    String dataType = rs.getString(2);
                    // Nếu filterSet rỗng → lấy all; ngược lại chỉ lấy cột nằm trong filterSet
                    if (filterSet.isEmpty() || filterSet.contains(colName.toUpperCase())) {
                        result.add(new String[]{colName, dataType});
                    }
                }
            }
            return result;
        }



        private void computeMetricsOptimized(Connection conn,
                                             String table,
                                             String col,
                                             String dataType,
                                             List<MetricType> metrics,
                                             ColumnProfileResult r) throws Exception {

            String sql = buildProfileQuery(table, col, dataType, metrics);

            try (Statement st = conn.createStatement();
                 ResultSet rs = st.executeQuery(sql)) {

                rs.next();

                r.totalCount = rs.getLong("total_count");

                if (hasColumn(rs, "null_count")) {
                    r.nullCount = rs.getLong("null_count");
                    r.nullRatio = r.totalCount == 0 ? 0.0 : (double) r.nullCount / r.totalCount;
                }

                if (hasColumn(rs, "distinct_count")) {
                    r.distinctCount = rs.getLong("distinct_count");
                    r.distinctRatio = r.totalCount == 0 ? 0.0 : (double) r.distinctCount / r.totalCount;
                }

                if (hasColumn(rs, "min_val")) {
                    r.minValue = rs.getObject("min_val");
                }

                if (hasColumn(rs, "max_val")) {
                    r.maxValue = rs.getObject("max_val");
                }

                if (hasColumn(rs, "avg_val")) {
                    Object avgObj = rs.getObject("avg_val");
                    if (avgObj instanceof Number n) {
                        r.avgValue = n.doubleValue();
                    }
                }

                if (hasColumn(rs, "stddev_val")) {
                    Object stddevObject = rs.getObject("stddev_val");
                    if (stddevObject instanceof Number n) {
                        r.stddevValue = n.doubleValue();
                    }
                }

                if (hasColumn(rs, "len_avg")) {
                    Object lenAvgObject = rs.getObject("len_avg");
                    if (lenAvgObject instanceof Number n) {
                        r.stringLenAvg = n.doubleValue();
                    }
                }

                if (hasColumn(rs, "empty_count")) {
                    r.emptyCount = rs.getLong("empty_count");
                    r.emptyRatio = r.totalCount == 0 ? 0.0 : (double) r.emptyCount / r.totalCount;
                }
            }

            postProcess(r, dataType);
        }

        private void postProcess(ColumnProfileResult r, String dataType) {

            Double avgLen = r.stringLenAvg;

            r.inferredType = inferType(
                    r.columnName,
                    dataType,
                    r.distinctRatio != null ? r.distinctRatio : 0.0,
                    avgLen
            );

            r.classificationLabel = classify(
                    dataType,
                    r.distinctCount != null ? r.distinctCount : 0,
                    r.nullCount != null ? r.nullCount : 0,
                    r.totalCount,
                    avgLen
            );

            if (REGEX_MAP.containsKey(r.inferredType)) {
                r.regexPattern = REGEX_MAP.get(r.inferredType);
            }

            r.isSafeKey = "Cardin Key".equals(r.classificationLabel)
                    && r.distinctRatio != null
                    && r.distinctRatio >= 0.85;
        }

        private boolean hasColumn(ResultSet rs, String colName) {
            try {
                rs.findColumn(colName);
                return true;
            } catch (SQLException e) {
                return false;
            }
        }

        private Object sanitizeNumber(Object value) {

            if (value instanceof Double d) {
                if (Double.isNaN(d) || Double.isInfinite(d)) {
                    return null;
                }
            }

            if (value instanceof Float f) {
                if (Float.isNaN(f) || Float.isInfinite(f)) {
                    return null;
                }
            }

            return value;
        }

        private String buildProfileQuery(String table, String col, String dataType, List<MetricType> metrics) {

            boolean all = MetricType.isAll(metrics);
            List<String> selects = new ArrayList<>();

            String quotedCol = "`" + col + "`";
            String quotedTable = "`" + table + "`";

            selects.add("COUNT(*) AS total_count");

            if (all || metrics.contains(MetricType.NULL_COUNT)) {
                selects.add("COUNT(*) - COUNT(" + quotedCol + ") AS null_count");
            }

            if (all || metrics.contains(MetricType.DISTINCT_COUNT)) {
                selects.add("COUNT(DISTINCT " + quotedCol + ") AS distinct_count");
            }

            if (isNumeric(dataType)) {
                if (all || metrics.contains(MetricType.MIN)) {
                    selects.add("MIN(" + quotedCol + ") AS min_val");
                }
                if (all || metrics.contains(MetricType.MAX)) {
                    selects.add("MAX(" + quotedCol + ") AS max_val");
                }
                if (all || metrics.contains(MetricType.AVG)) {
                    selects.add("AVG(" + quotedCol + ") AS avg_val");
                }
                if (all || metrics.contains(MetricType.STDDEV)) {
                    selects.add("STDDEV_POP(" + quotedCol + ") AS stddev_val");
                }
            }

            if (isString(dataType)) {
                if (all || metrics.contains(MetricType.STRING_LENGTH)) {
                    selects.add("MIN(CHAR_LENGTH(" + quotedCol + ")) AS len_min");
                    selects.add("MAX(CHAR_LENGTH(" + quotedCol + ")) AS len_max");
                    selects.add("AVG(CHAR_LENGTH(" + quotedCol + ")) AS len_avg");
                }

                if (all || metrics.contains(MetricType.EMPTY_COUNT)) {
                    selects.add("SUM(CASE WHEN " + quotedCol + " IS NOT NULL AND TRIM(" + quotedCol + ") = '' THEN 1 ELSE 0 END) AS empty_count");
                }
            }

            return "SELECT " + String.join(", ", selects) + " FROM " + quotedTable;
        }


        // =========================================================================
        // INSERT OR UPDATE vào TABLE_PROFILE_OUTPUT_V2
        // =========================================================================
        private void insertOrUpdateProfile(Connection conn, ColumnProfileResult r) throws Exception {

            List<String> cols    = new ArrayList<>();
            List<Object> vals    = new ArrayList<>();
            List<String> updates = new ArrayList<>();

            addField(cols, vals, updates, "TABLE_NAME",  r.tableName,  true);
            addField(cols, vals, updates, "COLUMN_NAME", r.columnName, true);
            addField(cols, vals, updates, "DATA_TYPE",   r.dataType,   true);

            if (r.inferredType       != null) addField(cols, vals, updates, "INFERRED_TYPE",       r.inferredType,       false);
            if (r.totalCount         != null) addField(cols, vals, updates, "TOTAL_COUNT",         r.totalCount,         false);
            if (r.distinctCount      != null) addField(cols, vals, updates, "DISTINCT_COUNT",      r.distinctCount,      false);
            if (r.nullCount          != null) addField(cols, vals, updates, "NULL_COUNT",          r.nullCount,          false);
            if (r.nullRatio          != null) addField(cols, vals, updates, "NULL_RATIO",          toLongRatio(r.nullRatio), false);
            if (r.emptyCount         != null) addField(cols, vals, updates, "EMPTY_COUNT",         r.emptyCount,         false);
            if (r.emptyRatio         != null) addField(cols, vals, updates, "EMPTY_RATIO",         toLongRatio(r.emptyRatio), false);
            if (r.distinctRatio      != null) addField(cols, vals, updates, "DISTINCT_RATIO",      r.distinctRatio,      false);
            if (r.classificationLabel!= null) addField(cols, vals, updates, "CLASSIFICATION_LABEL",r.classificationLabel,false);
            addField(cols, vals, updates, "PII_FLAG",    Boolean.TRUE.equals(r.piiFlag)    ? 1 : 0, false);
            if (r.minValue           != null) addField(cols, vals, updates, "MIN_VALUE",           r.minValue.toString(),false);
            if (r.maxValue           != null) addField(cols, vals, updates, "MAX_VALUE",           r.maxValue.toString(),false);
            if (r.avgValue           != null) addField(cols, vals, updates, "AVG_VALUE",           r.avgValue.toString(),false);
            if (r.stddevValue        != null) addField(cols, vals, updates, "STDDEV_VALUE",        r.stddevValue.toString(), false);
            if (r.stringLenMin       != null) addField(cols, vals, updates, "STRING_LEN_MIN",      r.stringLenMin,       false);
            if (r.stringLenMax       != null) addField(cols, vals, updates, "STRING_LEN_MAX",      r.stringLenMax,       false);
            if (r.stringLenAvg       != null) addField(cols, vals, updates, "STRING_LEN_AVG",      r.stringLenAvg,       false);
            if (r.topValues          != null && !r.topValues.isEmpty())
                addField(cols, vals, updates, "TOP_VALUES", r.topValues.toString(), false);
            if (r.regexPattern       != null) addField(cols, vals, updates, "REGEX_PATTERN",       r.regexPattern,       false);
            if (r.regexMatchRate     != null) addField(cols, vals, updates, "REGEX_MATCH_RATE",    r.regexMatchRate,     false);
            if (r.inferredFrom       != null) addField(cols, vals, updates, "INFERRED_FROM",       r.inferredFrom,       false);
            if (r.piiReason          != null) addField(cols, vals, updates, "PII_REASON",          r.piiReason,          false);
            addField(cols, vals, updates, "IS_SAFE_KEY",  Boolean.TRUE.equals(r.isSafeKey)  ? 1 : 0, false);

            String colList      = String.join(", ", cols);

            String sql = "MERGE INTO TABLE_PROFILE_OUTPUT_V2 t "
                    + "USING (SELECT " + buildDualSelect(cols, vals) + " FROM DUAL) s "
                    + "ON (t.TABLE_NAME = s.TABLE_NAME AND t.COLUMN_NAME = s.COLUMN_NAME) "
                    + "WHEN MATCHED THEN UPDATE SET " + buildMatchedSet(cols) + " "
                    + "WHEN NOT MATCHED THEN INSERT (" + colList + ") VALUES (" + buildSourceCols(cols) + ")";

            try (PreparedStatement ps = conn.prepareStatement(sql)) {
                int idx = 1;
                for (Object v : vals) {
                    ps.setObject(idx++, sanitizeNumber(v));
                }
                // MATCHED THEN UPDATE starts parameter binding from index 2 of `cols`/`vals`
                for (int i = 2; i < vals.size(); i++) {
                    ps.setObject(idx++, sanitizeNumber(vals.get(i)));
                }
                ps.executeUpdate();
            } catch (Exception ex) {
                ex.printStackTrace();
                System.err.println("⚠️ insertOrUpdateProfile failed for "
                        + r.tableName + "." + r.columnName + ": " + ex.getMessage());
            }
        }

        /** Thêm một field vào danh sách cols/vals/updates. */
        private void addField(List<String> cols, List<Object> vals, List<String> updates,
                              String colName, Object value, boolean pkCol) {
            cols.add(colName);
            vals.add(value);
            if (!pkCol) {
                updates.add(colName + " = ?");
            }
        }

        /** Sinh phần SELECT cho USING clause: val1 col1, val2 col2, ... */
        private String buildDualSelect(List<String> cols, List<Object> vals) {
            List<String> parts = new ArrayList<>();
            for (String col : cols) {
                parts.add("? AS " + col);
            }
            return String.join(", ", parts);
        }

        private String buildMatchedSet(List<String> cols) {
            List<String> parts = new ArrayList<>();
            for (int i = 2; i < cols.size(); i++) {
                parts.add("t." + cols.get(i) + " = ?");
            }
            parts.add("t.PROFILE_TIME = CURRENT_TIMESTAMP");
            return String.join(", ", parts);
        }

        /** Sinh phần VALUES s.col1, s.col2, ... */
        private String buildSourceCols(List<String> cols) {
            List<String> parts = new ArrayList<>();
            for (String col : cols) {
                parts.add("s." + col);
            }
            return String.join(", ", parts);
        }

        /** Chuyển double ratio (0.0-1.0) sang long integer (nhân 100 cho NULL_RATIO/EMPTY_RATIO). */
        private long toLongRatio(double ratio) {
            return Math.round(ratio * 100);
        }

        private boolean isNumeric(String type) {
            return Arrays.asList("tinyint", "smallint", "int", "bigint", "largeint", "decimal", "float", "double").contains(type);
        }

        private boolean isString(String type) {
            return Arrays.asList("varchar", "text", "longtext", "char").contains(type);
        }

        private String inferType(String colName, String dataType, double distinctRatio, Double avgLen) {

            String lower = colName.toLowerCase();

            for (var entry : KEYWORD_MAP.entrySet()) {
                for (String kw : entry.getValue()) {
                    if (lower.contains(kw)) return entry.getKey();
                }
            }

            if (dataType.contains("date")) return "datetime";

            if (dataType.matches("tinyint|smallint|int|bigint|largeint|decimal|float|double")) {
                return distinctRatio > 0.9 ? "numeric" : "categorical_numeric";
            }

            if (avgLen != null && avgLen > 100) return "free_text";

            return "unknown";
        }

        private String classify(String dataType,
                                long distinctCount,
                                long nullCount,
                                long totalCount,
                                Double avgLen) {

            double distinctRatio = totalCount == 0 ? 0.0 : (double) distinctCount / totalCount;
            double nullRatio = totalCount == 0? 0.0 : (double) nullCount / totalCount;

            if (dataType.contains("date")) {
                return (distinctCount >= 2 && distinctCount <= 100) ? "Single Key" : "DateTime";
            }

            if (avgLen != null && avgLen >= 50) return "Free Text";

            if (distinctCount >= 100 && distinctRatio >= 0.85) return "Cardin Key";

            if (distinctCount <= 200 && nullRatio <= 0.2) return "RDM";

            if (distinctRatio <= 0.6) return "Single Key";

            return "unknown";
        }

        public static void main(String[] args) throws Exception {
            List<MetricType> metrics = new ArrayList<>();
            metrics.add(MetricType.valueOf("ALL"));

            Map<String, List<String>> tableColumnMap = new LinkedHashMap<>();
            tableColumnMap.put("ONEBSS_BCSS_CT_NO", new ArrayList<>());  // all columns
            tableColumnMap.put("ONEBSS_CSS_TINH",   List.of("MA_TINH", "TEN_TINH", "NONEXISTENT_COL")); // chỉ các cột này (giao với schema thực)

            DataProfiler dataProfiler = new DataProfiler();
            dataProfiler.profileTables(tableColumnMap, metrics);
        }
    }
}
