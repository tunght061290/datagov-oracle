package vnpt.coe.bigdata.service.function;

import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.time.StopWatch;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.json.JSONException;
import org.json.JSONObject;
import vnpt.coe.bigdata.database.ClsJavaJdbc;
import vnpt.coe.bigdata.database.ConnPoolHikari;
import vnpt.coe.bigdata.model.TableDataResult;
import vnpt.coe.bigdata.model.ViewInfo;
import vnpt.coe.bigdata.util.CommonUtil;

import java.math.BigDecimal;
import java.sql.*;
import java.util.*;
import java.util.concurrent.TimeUnit;
import java.util.stream.Collectors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public class StateInsertData {
    private static final Logger LOGGER = LogManager.getLogger(StateInsertData.class);

    public static boolean isInsertData(String l_MainDataString) {
        try {
            JSONObject mainData = new JSONObject(l_MainDataString);

            String tableName = mainData.getJSONObject("UserData").getString("TableName");

            String action = mainData.getJSONObject("UserData").getString("MyAction");

            return action.equals("UPDATE") && tableName.equals("VWPAR_AUTO_VIEW_INSERT001");

        } catch (Exception e) {
            LOGGER.error("Error get action insert data: {}", e.getMessage());
            return false;
        }
    }

    public static boolean isTransferToTable(String l_MainDataString) {
        try {
            JSONObject mainData = new JSONObject(l_MainDataString);
            return  !mainData.getBoolean("TransferToTable");

        } catch (Exception e) {
            LOGGER.error("Error get TransferToTable: {}", e.getMessage());
            return true;
        }
    }

    public static String processInsertData(String l_MainDataString) {
        Connection oracleConn = null;
        Connection ssConn = null;
        List<String> heavyViews = new ArrayList<>();
        List<String> errorViews = new ArrayList<>();
        long count = 0;
        long duration = 0;
        try {
            HashSet<String> viewCodes = new HashSet<>();
            boolean isTransfer = !isTransferToTable(l_MainDataString);
            getViewCodes(l_MainDataString, viewCodes);

            if (viewCodes.isEmpty()) {
                LOGGER.error("No view code found in insert data");
                return "No view code found in insert data";
            }
            Map<String, String> mapPurposeCode = new HashMap<>();
            Map<String, Set<String>> viewDeps = new HashMap<>();
            List<String> orderListView = getOrderListView(viewCodes, mapPurposeCode, viewDeps);

            if (ConnPoolHikari.isStarRocks()) {
                // Views regenerated after their artifact was compiled get a new artifact first; the ones that fail stay
                // without StarRocks SQL and are reported below as "No VERIFIED StarRocks SQL".
                try (Connection refreshConn = ConnPoolHikari.getOracleConn()) {
                    List<String> stillStale = vnpt.coe.bigdata.service.ExecuteSqlTree001.refreshStaleViewsForStarRocks(refreshConn, orderListView);
                    if (!stillStale.isEmpty()) {
                        LOGGER.warn("Regenerated views not re-verified (they will not run): {}", stillStale);
                    }
                } catch (Exception e) {
                    LOGGER.warn("Stale-artifact refresh skipped: {}", e.getMessage());
                }
            }

            for (String viewCode: orderListView) {
                // PLAN_V2 Section 6.5.5: If any upstream dependency in this batch failed, skip child view
                Set<String> deps = viewDeps.getOrDefault(viewCode, Collections.emptySet());
                String failedUpstream = deps.stream().filter(errorViews::contains).findFirst().orElse(null);
                if (failedUpstream != null) {
                    LOGGER.warn("Skipping view {} because upstream dependency {} failed (SKIPPED(UPSTREAM_FAILED))", viewCode, failedUpstream);
                    errorViews.add(viewCode);
                    continue;
                }
                StopWatch watch = new StopWatch();
                watch.start();
                Timestamp startTime = new Timestamp(System.currentTimeMillis());
                try {
                    LOGGER.info("=============================> Processing view code: {}", viewCode);

                    oracleConn = ConnPoolHikari.getOracleConn();
                    oracleConn.setAutoCommit(false);
                    callLogProcess(oracleConn, mapPurposeCode.get(viewCode), "Insert data", "Start process", startTime);

                    // Lấy trạng thái viewcode đang ở bảng hay view từ oracle
                    boolean isTable = getIsTableInOra(oracleConn, viewCode);

                    ssConn = ConnPoolHikari.getSingleStoreConnRoot();
                    if (!ConnPoolHikari.isStarRocks()) {
                        ssConn.setAutoCommit(false);
                    } else {
                        configureStarRocksSession(ssConn);
                    }

                    // Fetch view config
                    TableDataResult tableDataResult;
                    try (PreparedStatement preparedStatement = oracleConn.prepareStatement("select * from VWPAR_AUTO_VIEW_INSERT001 where VIEW_CODE = ?")) {
                        preparedStatement.setString(1, viewCode);
                        tableDataResult = CommonUtil.getTableDataWithColumns(preparedStatement);
                    } catch (Exception e) {
                        LOGGER.error("Error get views to insert data {} ", e.getMessage(), e);
                        throw new RuntimeException("Error get views to insert data " + e.getMessage());
                    }

                    List<Map<String, Object>> rows = tableDataResult.getRows();

                    Map<String, Object> row = rows.stream().filter(it -> it.get("VIEW_CODE").equals(viewCode))
                            .findFirst()
                            .orElseThrow(() -> new RuntimeException("No view code found in view definition"));

                    String tableName = row.get("TABLE_NAME") != null ? row.get("TABLE_NAME").toString() : null;
                    if (tableName == null || !tableName.toUpperCase().startsWith("TBENGEN_") ) {
                        throw new RuntimeException("Missing TABLE_NAME");
                    }
                    String finalSQLSingleStore = row.get("FINAL_SQL_SINGLESTORE") != null ? row.get("FINAL_SQL_SINGLESTORE").toString() : null;
                    if ((finalSQLSingleStore == null || finalSQLSingleStore.trim().isEmpty()) && ConnPoolHikari.isStarRocks()) {
                        // >32KB SQL cannot pass through VWPAR_AUTO_VIEW_INSERT001 (SELECT DISTINCT forbids CLOB);
                        // read the verified CLOB directly from SR_ARTIFACT, with the same freshness rule as
                        // VW_TBL_CONVERTED_SS001 (plsql/09): an artifact older than the last successful view generation
                        // stays hidden, otherwise this fallback would run the stale SQL the view gate just hid.
                        try (PreparedStatement artStmt = oracleConn.prepareStatement(
                                "SELECT a.SR_SQL FROM SR_ARTIFACT a "
                                + "LEFT JOIN (SELECT VIEW_CODE, MAX(MYTIME) AS LAST_GEN FROM PARGEN_AUTO_VIEW_REGISTRY001 "
                                + "           WHERE VIEW_STATUS = 'Y' AND VIEW_CODE = ? GROUP BY VIEW_CODE) g ON g.VIEW_CODE = a.VIEW_CODE "
                                + "WHERE a.VIEW_CODE = ? AND a.IS_ACTIVE = 'Y' AND a.STATUS = 'VERIFIED' AND a.CUTOVER_FLAG = 'Y' "
                                + "AND (g.LAST_GEN IS NULL OR a.CREATED_AT >= g.LAST_GEN)")) {
                            artStmt.setString(1, viewCode);
                            artStmt.setString(2, viewCode);
                            try (ResultSet artRs = artStmt.executeQuery()) {
                                if (artRs.next()) {
                                    Clob clob = artRs.getClob(1);
                                    if (clob != null && clob.length() > 0) {
                                        finalSQLSingleStore = clob.getSubString(1, (int) clob.length());
                                    }
                                }
                            }
                        } catch (Exception clobEx) {
                            LOGGER.warn("Fallback SR_ARTIFACT CLOB lookup failed for {}: {}", viewCode, clobEx.getMessage());
                        }
                    }
                    if (finalSQLSingleStore == null || finalSQLSingleStore.trim().isEmpty()) {
                        // On StarRocks VW_TBL_CONVERTED_SS001 only exposes SR_ARTIFACT SQL that is VERIFIED + cutover.
                        throw new RuntimeException(ConnPoolHikari.isStarRocks()
                                ? "No VERIFIED StarRocks SQL for this view (see SR_ARTIFACT.STATUS/REASON_CODE)"
                                : "FinalSQLSingleStore is null or empty not process");
                    }
                    // SingleStore only: skip very heavy views on first load / after failure (behaviour before PLAN_V2)
                    if (!ConnPoolHikari.isStarRocks()) {
                        String status = row.get("TABLE_STATUS_SINGLESTORE") != null ? row.get("TABLE_STATUS_SINGLESTORE").toString() : null;
                        if (status == null || status.equals("FAIL")) {
                            long preCount = preCountTableRow(ssConn, oracleConn, viewCode, finalSQLSingleStore);
                            if (preCount > 100000000L) {
                                heavyViews.add(viewCode);
                                continue;
                            }
                        }
                    }
                    // Update log status to PROCESSING
                    updateStatusProcessing(viewCode, oracleConn);

                    // update FLAG_INSERT_DATA_TBLGEN in TBL_SUCCESS_SQL_LOG
                    updateFlagTblgen(viewCode, ssConn);

                    // Nếu phía redis pub trường trạng thái không phải là table và trường isTable từ oracle không phải là Y
                    boolean isView = isTransfer && !isTable;

                    if(isTransfer) {
                        createViewSS(ssConn, viewCode, finalSQLSingleStore);
                    } else if (tableExists(ssConn, tableName)) {
                        LOGGER.info("Table {} already exists", tableName);
                        reinsertDataTable(viewCode, ssConn, row, tableName, finalSQLSingleStore, oracleConn, mapPurposeCode, startTime);
                    } else {
                        createDataTable(viewCode, tableName, ssConn, finalSQLSingleStore);
                    }

                    count = countTableOrView(isView, viewCode, tableName, ssConn);

                    callLogProcess(oracleConn, mapPurposeCode.get(viewCode), "Insert data", "Process completely", startTime);

                    insertLogSS(ssConn, viewCode, "", count, true, row);
                    // Update IS_TABLE
                    try (PreparedStatement preparedStatement = oracleConn.prepareStatement("UPDATE TBL_CONVERTED_SS001 " +
                            "SET IS_TABLE = ? WHERE VIEW_CODE = ?")) {
                        if(isView) {
                            preparedStatement.setString(1, "N");
                        } else {
                            preparedStatement.setString(1, "Y");
                        }
                        preparedStatement.setString(2, viewCode);
                        preparedStatement.executeUpdate();
                    } catch (Exception e) {
                        LOGGER.error("Error update is_table for view {}: {}", viewCode, e.getMessage(), e);
                        return "Error update is_table for view " + viewCode + " : " + e.getMessage();
                    }
                    updateFlagChangeColOra(oracleConn, viewCode);
                    watch.stop();

                    duration = watch.getTime(TimeUnit.SECONDS);

                    insertLogOra(viewCode, oracleConn, count, duration);
                    oracleConn.commit();
                    if (!ConnPoolHikari.isStarRocks()) {
                        ssConn.commit();
                    }
                    LOGGER.info("Processed view code {} successfully. Count: {}, Duration: {}s", viewCode, count, duration);
                } catch (Exception e) {
                    LOGGER.error("Error process insert data: {}", e.getMessage(), e);
                    errorViews.add(viewCode);
                    try {
                        if (oracleConn != null) oracleConn.rollback();
                        if (ssConn != null && !ConnPoolHikari.isStarRocks()) ssConn.rollback();
                    } catch (Exception rbEx) {
                        LOGGER.error("==========================> Rollback failed: {}", rbEx.getMessage(), rbEx);
                    }

                    try (Connection conn = oracleConn != null ? oracleConn : ConnPoolHikari.getOracleConn()) {
                        callLogProcess(conn, mapPurposeCode.get(viewCode), "Insert data", "Error", startTime);
                        insertLogOra(viewCode, e, conn, count, duration);
                    } catch (Exception ex1) {
                        LOGGER.error("Error update status fail", e);
                        //return "Error update fail status for view " + viewCode + " : " + e.getMessage();
                    }
                    try (Connection conn = ssConn != null ? ssConn : ConnPoolHikari.getSingleStoreConnRoot()) {
                        insertLogSS(conn, viewCode, e.getMessage(), 0L, false, new HashMap<>());
                        if (!conn.getAutoCommit()) {
                            conn.commit();
                        }
                    } catch (Exception ex) {
                        LOGGER.error("Error update status fail", e);
                        //return "Error update fail status for view " + viewCode + " : " + e.getMessage();
                    }
                } finally {
                    // Return both pooled connections after every view (previously only the last pair was closed).
                    try {
                        if (oracleConn != null) oracleConn.close();
                    } catch (Exception closeEx) {
                        LOGGER.warn("Error closing Oracle connection for {}", viewCode, closeEx);
                    }
                    try {
                        if (ssConn != null) ssConn.close();
                    } catch (Exception closeEx) {
                        LOGGER.warn("Error closing lake connection for {}", viewCode, closeEx);
                    }
                    oracleConn = null;
                    ssConn = null;
                }

            }
            LOGGER.info("Done processing for list view: {}", viewCodes);
            String message = "";
            if(!errorViews.isEmpty()){
                message = "Process view error: " + StringUtils.join(errorViews, ", ") + "\n";
            }
            if(!heavyViews.isEmpty()) {
                message += "View with over 1M rows: " + StringUtils.join(heavyViews, ", ");
            }
            if(!message.isEmpty()){
                return message;
            }
            return "OK";
        } catch (Exception e) {
            LOGGER.warn("Error process", e);
            return "Error: " + e.getMessage();
        } finally {
            try {
                if (oracleConn != null) oracleConn.close();
                if (ssConn != null) ssConn.close();
            } catch (Exception e) {
                LOGGER.warn("Error closing connections", e);
            }
        }
    }

    /**
     * Update the number of rows in the table by select query
     * @param ssConn
     * @param oracleConn
     * @param viewCode
     * @param finalSQLSingleStore
     */
    private static long preCountTableRow(Connection ssConn, Connection oracleConn, String viewCode, String finalSQLSingleStore) throws SQLException {
        long count = 0;
        try (Statement countStmt = ssConn.createStatement();
             ResultSet countRs = countStmt.executeQuery(String.format("SELECT COUNT(1) FROM ( %s ) AS A", builSqlSchema(finalSQLSingleStore)))) {
            if (countRs.next()) count =  countRs.getLong(1);
        } catch (Exception e) {
            throw new RuntimeException("precount table row error, " + e.getMessage());
        }
        try {
            if(checkExistLog(viewCode, oracleConn)) {
                PreparedStatement preparedStatement = oracleConn.prepareStatement(
                        "UPDATE TBL_INSERT_COUNT_LOG SET STATUS ='RECHECK', " +
                                "LOG_INSERT_TBL = NULL, TABLE_COUNT = ?, DURATION = NULL WHERE VIEW_CODE = ?");
                preparedStatement.setLong(1, count);
                preparedStatement.setString(2, viewCode);
                preparedStatement.executeUpdate();
            } else {
                PreparedStatement insertStmt = oracleConn.prepareStatement(
                        "INSERT INTO TBL_INSERT_COUNT_LOG (INSERT_TIME, VIEW_CODE,TABLE_COUNT, STATUS, LOG_INSERT_TBL, DURATION) " +
                                "VALUES (NULL, ?,?, 'RECHECK', NULL, NULL)");
                insertStmt.setString(1, viewCode);
                insertStmt.setLong(2, count);
                insertStmt.executeUpdate();
            }
        } catch (Exception e) {
            throw new RuntimeException("Error update table count for view " + viewCode + " : " + e.getMessage());
        }
        oracleConn.commit();
        return count;
    }

    /**
     * Update FlagTblgen for TBL_SUCCESS_SQL_LOG.
     * @param viewCode
     * @param ssConn
     */
    private static void updateFlagTblgen(String viewCode, Connection ssConn) {
        String updateLogQuery = "UPDATE TBL_SUCCESS_SQL_LOG SET FLAG_INSERT_DATA_TBLGEN=2 " +
                "WHERE VIEWCODE= ?";
        try (PreparedStatement updateLogStmt = ssConn.prepareStatement(updateLogQuery)) {
            updateLogStmt.setString(1, viewCode);
            updateLogStmt.executeUpdate();
        } catch (Exception e) {
            LOGGER.error("Error update FLAG_INSERT_DATA_TBLGEN for view {}: {}", viewCode, e.getMessage(), e);
            throw new RuntimeException("Error update FLAG_INSERT_DATA_TBLGEN for view " + viewCode + " : " + e.getMessage());
        }
    }

    private static void updateStatusProcessing(String viewCode, Connection oracleConn) {
        try (PreparedStatement preparedStatement = oracleConn.prepareStatement(
                "UPDATE TBL_INSERT_COUNT_LOG SET STATUS ='PROCESSING', " +
                        "LOG_INSERT_TBL = NULL, TABLE_COUNT = NULL, DURATION = NULL WHERE VIEW_CODE = ?")) {
            preparedStatement.setString(1, viewCode);
            preparedStatement.executeUpdate();
        } catch (Exception e) {
            LOGGER.error("Error update status for view {}: {}", viewCode, e.getMessage(), e);
            throw new RuntimeException("Error update processing status for view " + viewCode + " : " + e.getMessage());
        }
    }

    private static void getViewCodes(String l_MainDataString, HashSet<String> viewCodes) throws JSONException {
        JSONObject mainData = new JSONObject(l_MainDataString);

        JSONObject insertObject = mainData
                .getJSONArray("ActionArray")
                .getJSONObject(0)
                .getJSONObject("INSERT");

        Iterator<String> keys = (Iterator<String>) insertObject.keys();
        Map<String, String> tableMd = new HashMap<>();
        try (Connection oraCnt = ConnPoolHikari.getOracleConn();){
            tableMd = CommonUtil.getTableMetaData("VWPAR_AUTO_VIEW_INSERT001", oraCnt);
        } catch (Exception e) {
            LOGGER.error("Error when get table metadata: {}", e.getMessage());
        }

        String keyViewCode = tableMd.getOrDefault("VIEW_CODE", "4");
        while (keys.hasNext()) {
            String key = keys.next();
            JSONObject dataObj = insertObject.getJSONObject(key).getJSONObject("Data");

            String viewCodeOb = dataObj.optString(keyViewCode, null);

            if (viewCodeOb != null) {
                viewCodes.add(viewCodeOb.trim());
            }
        }
    }

    private static List<String> getOrderListView(HashSet<String> viewCodes, Map<String, String> mapPurposeCode, Map<String, Set<String>> viewDeps) {
        List<String> orderListView;
        try {
            String joinedCodes = viewCodes.stream()
                    .map(code -> "'" + code.replace("'", "''") + "'") // quote and escape each code
                    .collect(Collectors.joining(", "));

            String sql = String.format("SELECT * FROM VWPAR_AUTO_VIEW_INSERT001 WHERE VIEW_CODE IN (%s)", joinedCodes);
            TableDataResult viewInfos;
            Map<String, Integer> levelMap = new HashMap<>();
            try (Connection oraCnt = ConnPoolHikari.getOracleConn();
                 PreparedStatement preparedStatement = oraCnt.prepareStatement(sql)) {
                viewInfos = CommonUtil.getTableDataWithColumns(preparedStatement);
                String depSql = String.format("SELECT VIEW_CODE, DEPS FROM SR_ARTIFACT WHERE IS_ACTIVE = 'Y' AND VIEW_CODE IN (%s)", joinedCodes);
                try (PreparedStatement depStmt = oraCnt.prepareStatement(depSql);
                     ResultSet depRs = depStmt.executeQuery()) {
                    while (depRs.next()) {
                        String vc = depRs.getString("VIEW_CODE");
                        String depsJson = depRs.getString("DEPS");
                        if (vc != null && depsJson != null && depsJson.startsWith("[")) {
                            org.json.JSONArray arr = new org.json.JSONArray(depsJson);
                            Set<String> dset = new HashSet<>();
                            for (int i = 0; i < arr.length(); i++) {
                                String d = arr.optString(i, "").toUpperCase();
                                if (viewCodes.contains(d) && !d.equalsIgnoreCase(vc)) {
                                    dset.add(d);
                                }
                            }
                            viewDeps.put(vc, dset);
                        }
                    }
                } catch (Exception ignore) {}
            } catch (Exception e) {
                LOGGER.error("Error when get view level info: {}", e.getMessage());
                throw new RuntimeException("Get view info error");
            }

            List<ViewInfo> viewInfoList = new ArrayList<>();
            viewInfos.getRows().forEach((map) -> {
                String viewCode = (String)map.get("VIEW_CODE");
                String purposeCode = (String) map.get("PURPOSE_CODE");
                mapPurposeCode.put(viewCode, purposeCode);
                BigDecimal bd = (BigDecimal) map.get("LEVEL_FINAL");
                int lever = 10000;
                if (bd != null) {
                    lever = bd.intValue();
                }
                levelMap.put(viewCode, lever);
                ViewInfo viewInfo = new ViewInfo(viewCode, lever);
                viewInfoList.add(viewInfo);
            });
            viewInfoList.sort(Comparator.comparing(ViewInfo::getLever));
            List<String> baseSorted = new ArrayList<>();
            for(ViewInfo viewInfo: viewInfoList) {
                baseSorted.add(viewInfo.getView());
            }

            // Kahn's topological sort using AST DEPS from SR_ARTIFACT with LEVEL_FINAL tie-breaking
            Map<String, Integer> inDegree = new HashMap<>();
            Map<String, List<String>> adj = new HashMap<>();
            for (String v : baseSorted) {
                Set<String> ds = viewDeps.getOrDefault(v, Collections.emptySet());
                inDegree.put(v, ds.size());
                for (String u : ds) {
                    adj.computeIfAbsent(u, k -> new ArrayList<>()).add(v);
                }
            }
            PriorityQueue<String> readyQueue = new PriorityQueue<>(Comparator.comparingInt(v -> levelMap.getOrDefault(v, 10000)));
            for (String v : baseSorted) {
                if (inDegree.getOrDefault(v, 0) == 0) {
                    readyQueue.add(v);
                }
            }
            List<String> topoSorted = new ArrayList<>();
            while (!readyQueue.isEmpty()) {
                String u = readyQueue.poll();
                topoSorted.add(u);
                for (String nxt : adj.getOrDefault(u, Collections.emptyList())) {
                    int deg = inDegree.get(nxt) - 1;
                    inDegree.put(nxt, deg);
                    if (deg == 0) {
                        readyQueue.add(nxt);
                    }
                }
            }
            for (String v : baseSorted) {
                if (!topoSorted.contains(v)) {
                    topoSorted.add(v);
                }
            }
            orderListView = topoSorted;
        } catch (Exception e){
            LOGGER.error("Can not sort view by lever: {}", e.getMessage());
            throw new RuntimeException(e);
        }
        return orderListView;
    }

    /**
     * Count the number of rows in the table or view.
     * @param isView
     * @param viewCode
     * @param tableName
     * @param ssConn
     * @return
     */
    private static long countTableOrView(boolean isView, String viewCode, String tableName, Connection ssConn) {
        if(isView) {
            try (Statement countStmt = ssConn.createStatement();
                 ResultSet countRs = countStmt.executeQuery("SELECT COUNT(*) FROM " + ClsJavaJdbc.ssSchemaTbgen + "." + viewCode)) {
                if (countRs.next()) return countRs.getLong(1);
            } catch (Exception e) {
                LOGGER.warn("View {} does not existed in SS", tableName);
            }
        } else {
            try (Statement countStmt = ssConn.createStatement();
                 ResultSet countRs = countStmt.executeQuery("SELECT COUNT(*) FROM " + ClsJavaJdbc.ssSchemaTbgen + "." + tableName)) {
                if (countRs.next()) return countRs.getLong(1);
            } catch (Exception e) {
                LOGGER.warn("TABLE {} does not existed in SS", tableName);
            }
        }
        return 0L;
    }

    /**
     * Create new table by select query.
     * @param viewCode
     * @param tableName
     * @param ssConn
     * @param finalSQLSingleStore
     */
    private static void configureStarRocksSession(Connection ssConn) {
        // Same statement as the pool's connectionInitSql; repeated defensively because executor correctness
        // (time zone of NOW(), recursive CTE, overflow behaviour) depends on it.
        try (Statement st = ssConn.createStatement()) {
            st.execute(ConnPoolHikari.getStarRocksSessionInitSql());
        } catch (Exception e) {
            throw new RuntimeException("Could not set StarRocks session variables: " + e.getMessage(), e);
        }
    }

    private static void atomicPublishStarRocks(String tableName, Connection ssConn, String finalSQLSingleStore) throws SQLException {
        String schema = ClsJavaJdbc.ssSchemaTbgen;
        // StarRocks table names are case-sensitive: use the existing table's real name for SWAP.
        String liveName = findTableName(ssConn, tableName);
        String targetName = liveName != null ? liveName : tableName;
        String stgTable = targetName + "__STG";
        String fullStg = schema + ".`" + stgTable + "`";
        String fullLive = schema + ".`" + targetName + "`";
        try (Statement innerStmt = ssConn.createStatement()) {
            innerStmt.executeUpdate("DROP TABLE IF EXISTS " + fullStg);
            String src = builSqlSchema(finalSQLSingleStore);
            try {
                innerStmt.executeUpdate(String.format("CREATE TABLE %s AS SELECT * FROM ( %s ) AS `_atomic_src`", fullStg, src));
            } catch (SQLException e) {
                // A column selected straight from an AGGREGATE-model table keeps its aggregate type in CTAS
                // ("DUP_KEYS table should not specify aggregate type for non-key column"): create the staging table
                // explicitly from the column types (strings widened) and fill it with INSERT ... SELECT.
                if (e.getMessage() == null || !e.getMessage().contains("should not specify aggregate type")) {
                    throw e;
                }
                innerStmt.executeUpdate("DROP TABLE IF EXISTS " + fullStg);
                explicitStage(innerStmt, schema, stgTable, src);
            }
            if (liveName != null) {
                innerStmt.executeUpdate("ALTER TABLE " + fullLive + " SWAP WITH `" + stgTable + "`");
                innerStmt.executeUpdate("DROP TABLE IF EXISTS " + fullStg);
            } else {
                innerStmt.executeUpdate("ALTER TABLE " + fullStg + " RENAME `" + targetName + "`");
            }
        }
    }

    /** Same fallback as service/Ora2SrCompiler/executor.py (_explicit_stage). */
    private static void explicitStage(Statement st, String schema, String stgTable, String src) throws SQLException {
        String tmpView = schema + ".`" + stgTable + "__V`";
        st.executeUpdate("DROP VIEW IF EXISTS " + tmpView);
        st.executeUpdate("CREATE VIEW " + tmpView + " AS SELECT * FROM ( " + src + " ) AS `_atomic_src`");
        List<String[]> cols = new ArrayList<>();
        try (ResultSet rs = st.executeQuery("DESC " + tmpView)) {
            while (rs.next()) {
                String type = rs.getString(2);
                String lower = type == null ? "" : type.toLowerCase();
                // DESC of a view over a recursive CTE reports varchar(1) for strings that are returned in full
                cols.add(new String[]{rs.getString(1), lower.startsWith("varchar") || lower.startsWith("char") ? "varchar(65533)" : type});
            }
        } finally {
            st.executeUpdate("DROP VIEW IF EXISTS " + tmpView);
        }
        String key = null;
        for (String[] c : cols) {
            String t = c[1].toLowerCase();
            if (!(t.startsWith("float") || t.startsWith("double") || t.startsWith("json") || t.startsWith("array")
                    || t.startsWith("map") || t.startsWith("struct") || t.startsWith("bitmap") || t.startsWith("hll")
                    || t.startsWith("percentile") || t.startsWith("varbinary") || t.startsWith("binary"))) {
                key = c[0];
                break;
            }
        }
        if (key == null) {
            throw new SQLException("no column can be a DUPLICATE KEY");
        }
        StringBuilder ddl = new StringBuilder("CREATE TABLE " + schema + ".`" + stgTable + "` (");
        for (int i = 0; i < cols.size(); i++) {
            ddl.append(i > 0 ? ", " : "").append('`').append(cols.get(i)[0]).append("` ").append(cols.get(i)[1]).append(" NULL");
        }
        ddl.append(") DUPLICATE KEY(`").append(key).append("`) DISTRIBUTED BY RANDOM");
        st.executeUpdate(ddl.toString());
        st.executeUpdate("INSERT INTO " + schema + ".`" + stgTable + "` SELECT * FROM ( " + src + " ) AS `_atomic_src`");
    }

    /** Real (case-sensitive) name of a base table in ss_schema_tbgen, or null when absent. */
    private static String findTableName(Connection conn, String tableName) throws SQLException {
        String sql = "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND LOWER(TABLE_NAME) = LOWER(?) "
                + "AND TABLE_TYPE = 'BASE TABLE' ORDER BY (TABLE_NAME = ?) DESC LIMIT 1";
        try (PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setString(1, ClsJavaJdbc.ssSchemaTbgen);
            ps.setString(2, tableName);
            ps.setString(3, tableName);
            try (ResultSet rs = ps.executeQuery()) {
                return rs.next() ? rs.getString(1) : null;
            }
        }
    }

    private static void createDataTable(String viewCode, String tableName, Connection ssConn, String finalSQLSingleStore) {
        LOGGER.info("Table {} not exists then create and insert", tableName);
        try {
            if (ConnPoolHikari.isStarRocks()) {
                atomicPublishStarRocks(tableName, ssConn, finalSQLSingleStore);
                return;
            }
            try (Statement innerStmt = ssConn.createStatement()) {
                innerStmt.executeUpdate("DROP TABLE IF EXISTS " + ClsJavaJdbc.ssSchemaTbgen + "." + tableName);
                innerStmt.executeUpdate(String.format("CREATE TABLE %s AS SELECT * FROM ( %s ) AS A ", ClsJavaJdbc.ssSchemaTbgen + "." + tableName, builSqlSchema(finalSQLSingleStore)));
            }
        } catch (Exception e) {
            if (e.getMessage() != null && e.getMessage().contains("Feature 'CREATE TABLE SELECT null' is not supported by SingleStore")) {
                insertDataWithView(ssConn, viewCode, tableName, finalSQLSingleStore);
            } else {
                throw new RuntimeException("Error create and insert table " + tableName + ", message: " + e.getMessage(), e);
            }
        }
    }

    /**
     * Truncate data and insert when table has already existed or Drop table when metadata change.
     */
    private static void reinsertDataTable(String viewCode, Connection ssConn, Map<String, Object> row, String tableName, String finalSQLSingleStore, Connection oracleConn, Map<String, String> mapPurposeCode, Timestamp startTime) {
        try {
            if (ConnPoolHikari.isStarRocks()) {
                // True atomic publish via CTAS Staging + SWAP WITH (zero empty-table window, handles schema evolution)
                atomicPublishStarRocks(tableName, ssConn, finalSQLSingleStore);
                return;
            }
            try (Statement innerStmt = ssConn.createStatement()) {
                try {
                    int flagChangeCol = row.get("FLAG_CHANGE_COL") == null ? 0 : Integer.parseInt(row.get("FLAG_CHANGE_COL").toString());
                    if (flagChangeCol > 0) {
                        LOGGER.info("Change in table exist then drop create and insert");
                        createDataTable(viewCode, tableName, ssConn, finalSQLSingleStore);
                    } else {
                        String clearSql = "DELETE FROM " + ClsJavaJdbc.ssSchemaTbgen + "." + tableName;
                        innerStmt.executeUpdate(clearSql);
                        innerStmt.executeUpdate("INSERT INTO " + ClsJavaJdbc.ssSchemaTbgen + "." + tableName + " " + builSqlSchema(finalSQLSingleStore));
                    }
                } catch (SQLException e) {
                    String sqlError = e.getMessage();
                    if ("21S01".equals(e.getSQLState())
                            || sqlError.contains("Column count doesn't match")
                            || sqlError.contains("doesn't exist")
                            || sqlError.contains("Data invalid for column")
                            || sqlError.contains("Invalid DATE/TIME in type conversion")
                            || sqlError.contains("Out of range value for column")
                            || sqlError.contains("Data too long")
                            || sqlError.contains("data cannot be converted")) {
                        createDataTable(viewCode, tableName, ssConn, finalSQLSingleStore);
                    } else {
                        throw e;
                    }
                }
            }
        } catch (Exception e) {
            throw new RuntimeException("Error delete and reinsert or recreate table " + tableName + ", message: " + e.getMessage(), e);
        }
    }

    private static void insertLogOra(String viewCode, Connection oracleConn, long count, long duration) {
        // Delete log
        try (PreparedStatement deleteStmt = oracleConn.prepareStatement("DELETE FROM TBL_INSERT_COUNT_LOG WHERE VIEW_CODE = ?")) {
            deleteStmt.setString(1, viewCode);
            deleteStmt.executeUpdate();
        } catch (Exception e) {
            LOGGER.error("Error delete TBL_INSERT_COUNT_LOG for view {}: {}", viewCode, e.getMessage(), e);
            throw new RuntimeException("Error delete TBL_INSERT_COUNT_LOG for view " + viewCode + " : " + e.getMessage());
        }

        // insert log
        try (PreparedStatement insertStmt = oracleConn.prepareStatement(
                "INSERT INTO TBL_INSERT_COUNT_LOG (INSERT_TIME, VIEW_CODE,TABLE_COUNT, STATUS, LOG_INSERT_TBL, DURATION) " +
                        "VALUES (SYSTIMESTAMP, ?,?, 'SUCCESS', ?,?)")) {
            insertStmt.setString(1, viewCode);
            insertStmt.setLong(2, count);
            insertStmt.setString(3, "");
            insertStmt.setLong(4, duration);
            insertStmt.executeUpdate();
        } catch (Exception e) {
            throw new RuntimeException("Error insert TBL_INSERT_COUNT_LOG for view " + viewCode + " : " + e.getMessage(), e);
        }

        //insert log history
        try (PreparedStatement insertStmt = oracleConn.prepareStatement(
                "INSERT INTO TBL_INSERT_COUNT_LOG_HIST (INSERT_TIME, VIEW_CODE,TABLE_COUNT, STATUS, LOG_INSERT_TBL, DURATION) " +
                        "VALUES (SYSTIMESTAMP, ?,?, 'SUCCESS', ?,?)")) {
            insertStmt.setString(1, viewCode);
            insertStmt.setLong(2, count);
            insertStmt.setString(3, "");
            insertStmt.setLong(4, duration);
            insertStmt.executeUpdate();
        } catch (Exception e) {
            throw new RuntimeException("Error insert TBL_INSERT_COUNT_LOG_HIST for view " + viewCode + " : " + e.getMessage(), e);
        }
    }

    private static void insertLogOra(String viewCode, Exception e, Connection conn, long count, long duration) throws SQLException {
        if (checkExistLog(viewCode, conn)) {
            PreparedStatement updateStmt = conn.prepareStatement(
                    "UPDATE TBL_INSERT_COUNT_LOG SET INSERT_TIME = SYSTIMESTAMP, STATUS = 'FAIL', " +
                            "LOG_INSERT_TBL = ?, TABLE_COUNT = ?, DURATION = ?  WHERE VIEW_CODE = ?");
            updateStmt.setString(1, e.getMessage());
            updateStmt.setLong(2, count);
            updateStmt.setLong(3, duration);
            updateStmt.setString(4, viewCode);
            updateStmt.executeUpdate();

        } else {
            PreparedStatement insertStmt = conn.prepareStatement(
                    "INSERT INTO TBL_INSERT_COUNT_LOG (INSERT_TIME, VIEW_CODE,TABLE_COUNT, STATUS, LOG_INSERT_TBL, DURATION) " +
                            "VALUES (SYSTIMESTAMP, ?,?, 'FAIL', ?,?)");
            insertStmt.setString(1, viewCode);
            insertStmt.setLong(2, count);
            insertStmt.setString(3, e.getMessage());
            insertStmt.setLong(4, duration);
            insertStmt.executeUpdate();

        }
        //insert log history
        PreparedStatement insertStmt = conn.prepareStatement(
                "INSERT INTO TBL_INSERT_COUNT_LOG_HIST (INSERT_TIME, VIEW_CODE,TABLE_COUNT, STATUS, LOG_INSERT_TBL, DURATION) " +
                        "VALUES (SYSTIMESTAMP, ?,?, 'FAIL', ?,?)");
        insertStmt.setString(1, viewCode);
        insertStmt.setLong(2, count);
        insertStmt.setString(3, "");
        insertStmt.setLong(4, duration);
        insertStmt.executeUpdate();
        conn.commit();
    }

    private static boolean getIsTableInOra(Connection oracleConn, String viewCode) {
        try (PreparedStatement preparedStatement = oracleConn.prepareStatement("SELECT IS_TABLE FROM " +
                "TBL_CONVERTED_SS001 WHERE VIEW_CODE = ? AND IS_TABLE = 'Y' ")) {
            preparedStatement.setString(1, viewCode);
            ResultSet rs = preparedStatement.executeQuery();
            if(rs.next()){
                return true;
            }
        } catch (Exception e) {
            LOGGER.error("Error get is_table for view {} ", e.getMessage(), e);
            throw new RuntimeException("Error get is_table for view " + e.getMessage());
        }
        return false;
    }

    private static boolean checkExistLog(String viewCode, Connection conn) {
        String checkExistSQL = "SELECT COUNT(*) FROM TBL_INSERT_COUNT_LOG WHERE VIEW_CODE = ?";
        try (PreparedStatement checkStmt = conn.prepareStatement(checkExistSQL)) {
            checkStmt.setString(1, viewCode);
            try (ResultSet rs = checkStmt.executeQuery()) {
                return rs.next() && rs.getInt(1) > 0;
            }
        } catch (Exception e) {
            LOGGER.error("Error check exist log: {}", e.getMessage(), e);
        }
        return false;
    }

    private static boolean tableExists(Connection conn, String tableName) throws SQLException {
        if (ConnPoolHikari.isStarRocks()) {
            String sql = "SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND LOWER(TABLE_NAME) = LOWER(?) AND TABLE_TYPE = 'BASE TABLE' LIMIT 1";
            try (PreparedStatement ps = conn.prepareStatement(sql)) {
                ps.setString(1, ClsJavaJdbc.ssSchemaTbgen);
                ps.setString(2, tableName);
                try (ResultSet rs = ps.executeQuery()) {
                    return rs.next();
                }
            }
        }
        try (ResultSet rs = conn.getMetaData().getTables(ClsJavaJdbc.ssSchemaTbgen, null, tableName.toUpperCase(), new String[]{"TABLE"})) {
            return rs.next();
        }
    }

    public static void insertLogSS(Connection singlestoreConnection,
                                   String viewCode,
                                   String errorMessage,
                                   Long count,
                                   boolean isSuccess,
                                   Map<String, Object> row) {
        try {
            String checkSuccessViewQuery = "SELECT COUNT(*) FROM TBL_SUCCESS_SQL_LOG WHERE VIEWCODE = ?";
            try (PreparedStatement checkSuccessView = singlestoreConnection.prepareStatement(checkSuccessViewQuery)) {
                checkSuccessView.setString(1, viewCode);
                try (ResultSet resultCheckView = checkSuccessView.executeQuery()) {
                    if (resultCheckView.next() && resultCheckView.getInt(1) > 0) {
                        if (isSuccess) {
                            String updateLogQuery = "UPDATE TBL_SUCCESS_SQL_LOG SET FLAG_INSERT_DATA_TBLGEN=1, row_count=?, EXECUTE_AT=NOW(), ERROR_MESSAGE = '', SQL_SINGLESTORE = ?, FLAG_CHANGE_COL = ? " +
                                    "WHERE VIEWCODE= ?";
                            try (PreparedStatement updateLogStmt = singlestoreConnection.prepareStatement(updateLogQuery)) {
                                updateLogStmt.setLong(1, count);
                                setStatement(viewCode, row, updateLogStmt);
                            }
                        } else {
                            String updateLogQuery = "UPDATE TBL_SUCCESS_SQL_LOG SET FLAG_INSERT_DATA_TBLGEN=-1, row_count=0, EXECUTE_AT=NOW(), ERROR_MESSAGE = ?, SQL_SINGLESTORE = ?, FLAG_CHANGE_COL = ? " +
                                    "WHERE VIEWCODE= ?";
                            try (PreparedStatement updateLogStmt = singlestoreConnection.prepareStatement(updateLogQuery)) {
                                updateLogStmt.setString(1, errorMessage);
                                setStatement(viewCode, row, updateLogStmt);
                            }
                        }
                    } else {
                        String insertLogQuery = "INSERT INTO TBL_SUCCESS_SQL_LOG (LEVELTREE,VIEWCODE,NAME_TABLE,SQL_SINGLESTORE,STATUS,FLAG_INSERT_DATA_TBLGEN,EXECUTE_AT,PRIORITY,row_count,FLAG_CHANGE_COL) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?,?)";
                        if (isSuccess) {
                            try (PreparedStatement insertLogStmt = singlestoreConnection.prepareStatement(insertLogQuery)) {
                                insertLogStmt.setInt(1, row.get("MYLEVEL") == null ? 0 : Integer.parseInt(row.get("MYLEVEL").toString()));
                                insertLogStmt.setString(2, viewCode);
                                insertLogStmt.setString(3, row.get("TABLE_NAME") == null ? "" : row.get("TABLE_NAME").toString());
                                insertLogStmt.setString(4, row.get("FINAL_SQL_SINGLESTORE") == null ? "" : row.get("FINAL_SQL_SINGLESTORE").toString());
                                insertLogStmt.setLong(5, 1);
                                insertLogStmt.setLong(6, 1);
                                insertLogStmt.setTimestamp(7, new Timestamp(System.currentTimeMillis()));
                                insertLogStmt.setInt(8, 0);
                                insertLogStmt.setLong(9, count);
//                                insertLogStmt.setString(10, row.get("FLAG_CHANGE_COL") == null ? "" : row.get("FLAG_CHANGE_COL").toString());
                                insertLogStmt.setString(10, "0");
                                insertLogStmt.executeUpdate();
                            }
                        }
                    }
                }
            }
        } catch (Exception e) {
            throw new RuntimeException("Error updating TBL_SUCCESS_SQL_LOG: " + e.getMessage(), e);
        }
    }

    public static void updateFlagChangeColOra(Connection oraConnection, String viewCode) {
        try (PreparedStatement preparedStatement = oraConnection.prepareStatement("UPDATE PARGEN_AUTO_VIEW_REGISTRY001 SET FLAG_CHANGE_COL = 0 WHERE VIEW_CODE = ?")){
            preparedStatement.setString(1, viewCode);
            preparedStatement.executeUpdate();
        } catch (Exception e){
            LOGGER.error("Can not update flag_change_col for view_code: {} - {}", viewCode, e.getMessage());
            throw new RuntimeException("Can not update flag_change_col");
        }
    }

    private static void setStatement(String viewCode, Map<String, Object> row, PreparedStatement updateLogStmt) throws SQLException {
        updateLogStmt.setString(2, row.get("FINAL_SQL_SINGLESTORE") == null ? "" : row.get("FINAL_SQL_SINGLESTORE").toString());
//        updateLogStmt.setString(3, row.get("FLAG_CHANGE_COL") == null ? "" : row.get("FLAG_CHANGE_COL").toString());
        updateLogStmt.setString(3, "0");
        updateLogStmt.setString(4, viewCode);
        updateLogStmt.executeUpdate();
    }

    private static void insertDataWithView(Connection ssConn, String viewCode, String tableName, String finalSqlSingleStore) {
        LOGGER.info("Insert data with views: {}, table: {}", viewCode, tableName);
        try (Statement innerStmt = ssConn.createStatement()) {
            innerStmt.executeUpdate("drop table if exists " + ClsJavaJdbc.ssSchemaTbgen + "." + tableName);
            innerStmt.executeUpdate("drop view if exists " + ClsJavaJdbc.ssSchemaTbgen + "."  + viewCode);
            innerStmt.executeUpdate("create view " + ClsJavaJdbc.ssSchemaTbgen + "."  + viewCode + " as " + builSqlSchema(finalSqlSingleStore));
            innerStmt.executeUpdate("create table " + ClsJavaJdbc.ssSchemaTbgen + "."  + tableName + " as select * from " + ClsJavaJdbc.ssSchemaTbgen + "."  + viewCode);
            innerStmt.executeUpdate("drop view if exists " + ClsJavaJdbc.ssSchemaTbgen + "."  + viewCode);
        } catch (Exception e) {
            throw new RuntimeException("Error insertDataWithView " + viewCode + ", message: " + e.getMessage(), e);
        }
    }

    /**
     * Create view in single store by query.
     * @param ssConn
     * @param viewCode
     * @param finalSqlSingleStore
     */
    private static void createViewSS(Connection ssConn,String viewCode, String finalSqlSingleStore) {
        try (Statement innerStmt = ssConn.createStatement()) {
            innerStmt.executeUpdate("drop view if exists " + ClsJavaJdbc.ssSchemaTbgen + "." + viewCode);
            innerStmt.executeUpdate("create view " + ClsJavaJdbc.ssSchemaTbgen + "."  + viewCode + " as " + builSqlSchema(finalSqlSingleStore));
            LOGGER.info("CreateViewSS view {} successfully for view_code: {} ", viewCode, viewCode);
        } catch (Exception e) {
            throw new RuntimeException("Error createViewSS " + viewCode + ", message: " + e.getMessage(), e);
        }
    }

    /**
     * Logging for parameter data.
     * @param conn
     * @param purposeCode
     * @param processName
     * @param message
     * @param startTime
     */
    private static void callLogProcess(Connection conn,
                                       String purposeCode,
                                       String processName,
                                       String message,
                                       Timestamp startTime) {
        CallableStatement stmt = null;
        try {
            String sql = "{call PR_LOG_PROCESS_CALC(?, ?, ?, ?)}";
            stmt = conn.prepareCall(sql);

            stmt.setString(1, purposeCode);
            stmt.setString(2, processName);
            stmt.setString(3, message);

            if (startTime != null) {
                stmt.setTimestamp(4, startTime);
            } else {
                stmt.setNull(4, Types.TIMESTAMP);
            }

            stmt.execute();

        } catch (SQLException e) {
            LOGGER.warn("Write log process error: ", e);
        } finally {
            try {
                if (stmt != null) stmt.close();
            } catch (SQLException ignored) {}
        }
    }

    private static String builSqlSchema(String sqlFinalView) {
        if (sqlFinalView == null) {
            return "";
        }
        // PLAN_V2 Invariant M9 & Quick Win #2:
        // When running on StarRocks (where ssSchemaRaw == ssSchemaTbgen == default JDBC DB)
        // or when SQL is already compiled by Ora2SrCompiler, execute exact verified SQL bytes without regex mangling!
        if (ConnPoolHikari.isStarRocks()
                && ClsJavaJdbc.ssSchemaRaw != null
                && ClsJavaJdbc.ssSchemaRaw.equalsIgnoreCase(ClsJavaJdbc.ssSchemaTbgen)) {
            return sqlFinalView.trim();
        }
        String sql_view = sqlFinalView.replaceAll("\\r?\\n", " ").replaceAll("\\s{2,}", " ").trim();
        try{
            Pattern pattern_schema = Pattern.compile("(?i)\\b(FROM|JOIN)\\s+([a-zA-Z0-9_]+)\\b(?!\\s*\\.)");
            Matcher matcher_schema = pattern_schema.matcher(sql_view);

            StringBuffer sb = new StringBuffer();
            String keyword = "", tableName="", replacement="";
            while (matcher_schema.find()) {
                keyword = matcher_schema.group(1);
                tableName = matcher_schema.group(2);
                if (tableName.toUpperCase().startsWith("TBENGEN")) {
                    replacement = keyword + " " + ClsJavaJdbc.ssSchemaTbgen + "." + tableName;
                } else if (tableName.equalsIgnoreCase("DUAL")) {
                    replacement = keyword + " " + tableName;
                } else {
                    replacement = keyword + " " + ClsJavaJdbc.ssSchemaRaw + "." + tableName;
                }

                matcher_schema.appendReplacement(sb, Matcher.quoteReplacement(replacement));
            }
            matcher_schema.appendTail(sb);
            sql_view =  sb.toString();
        } catch(Exception e){}

        return sql_view;
    }
}