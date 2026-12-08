package vnpt.coe.bigdata.service.function;

import oracle.sql.TIMESTAMP;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.json.JSONObject;
import vnpt.coe.bigdata.connect.RedisBI;
import vnpt.coe.bigdata.database.ConnPoolHikari;
import vnpt.coe.bigdata.model.ActionRequest;
import vnpt.coe.bigdata.util.CommonUtil;

import java.sql.*;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Collectors;

public class SyncTblToLake {

    public static class TableConfig {
        private String[] procedures;
        private List<String> uniqueColumns;
        private String timeColumn;

        public TableConfig(String[] procedures) {
            this(procedures, Collections.singletonList("MYID"), "MYTIME");
        }

        public TableConfig(String[] procedures, List<String> uniqueColumns, String timeColumn) {
            this.procedures = procedures;
            this.uniqueColumns = uniqueColumns;
            this.timeColumn = timeColumn;
        }

        public String[] getProcedures() {
            return procedures;
        }

        public List<String> getUniqueColumns() {
            return uniqueColumns;
        }

        public String getTimeColumn() {
            return timeColumn;
        }
    }

    private static final Map<String, TableConfig> TABLES = new ConcurrentHashMap<>();
    private String tableName;
    private TableConfig currentTableConfig;
    private final static Logger LOGGER = LogManager.getLogger(SyncTblToLake.class);

    static {
        loadConfigFromDb();
    }

    public static void loadConfigFromDb() {
        LOGGER.info("Reloading SyncTblToLake configurations from DB...");
        try (Connection conn = ConnPoolHikari.getOracleConn()) {
            String sql = "SELECT TABLE_NAME, PROCEDURES, UNIQUE_COLUMNS, TIME_COLUMN FROM TBL_SYNC_LAKE_CONFIG WHERE IS_ACTIVE = 1";
            try (PreparedStatement ps = conn.prepareStatement(sql);
                 ResultSet rs = ps.executeQuery()) {
                
                Map<String, TableConfig> newTables = new HashMap<>();
                while (rs.next()) {
                    String tbName = rs.getString("TABLE_NAME");
                    String procs = rs.getString("PROCEDURES");
                    String uniqueCols = rs.getString("UNIQUE_COLUMNS");
                    String timeCol = rs.getString("TIME_COLUMN");
                    
                    String[] procedures = (procs != null && !procs.trim().isEmpty()) ? procs.split(",") : new String[]{};
                    for (int i = 0; i < procedures.length; i++) procedures[i] = procedures[i].trim();
                    
                    List<String> uCols = new ArrayList<>();
                    if (uniqueCols != null && !uniqueCols.trim().isEmpty()) {
                        for (String c : uniqueCols.split(",")) uCols.add(c.trim());
                    } else {
                        uCols.add("MYID");
                    }
                    
                    String tCol = (timeCol != null && !timeCol.trim().isEmpty()) ? timeCol.trim() : "MYTIME";
                    
                    newTables.put(tbName, new TableConfig(procedures, uCols, tCol));
                }
                
                TABLES.clear();
                TABLES.putAll(newTables);
                LOGGER.info("Successfully loaded {} table configs from DB", newTables.size());
            }
        } catch (Exception e) {
            LOGGER.error("Error loading sync configurations from DB", e);
        }
    }

    public static boolean isSyncConfigChanged(String mainDataString) {
        try {
            JSONObject mainData = new JSONObject(mainDataString);
            String tableName = mainData.getJSONObject("UserData").getString("TableName");
            String action = mainData.getJSONObject("UserData").getString("MyAction");
            return "TBL_SYNC_LAKE_CONFIG".equalsIgnoreCase(tableName) 
                   && Arrays.asList("UPDATE", "UPLOAD").contains(action.toUpperCase());
        } catch (Exception e) {
            return false;
        }
    }

    public static boolean isSyncTblToLake(String mainDataString) {
        try {
            JSONObject mainData = new JSONObject(mainDataString);
            String tableName = mainData.getJSONObject("UserData").getString("TableName");
            String action = mainData.getJSONObject("UserData").getString("MyAction");
            return (action.equals("UPDATE") || action.equals("UPLOAD")) && TABLES.containsKey(tableName);
        } catch (Exception e) {
            LOGGER.error("Error get is sync database: {}", e.getMessage());
            return false;
        }
    }

    private boolean isInsertRow(JSONObject mainData){
        try {
            JSONObject insertObject = mainData
                    .getJSONArray("ActionArray")
                    .getJSONObject(0)
                    .getJSONObject("INSERT");
            return insertObject.length() > 0;
        } catch (Exception ignore) {
        }
        return false;
    }

    private List<Map<String, Object>> getUpdateRow(JSONObject mainDataString) {
        List<Map<String, Object>> updateRows = new ArrayList<>();
        List<String> updatedIds = CommonUtil.extractRowIdsFromJson(mainDataString, ActionRequest.UPDATE);
        if(!updatedIds.isEmpty()){
            String placeholders = String.join(",", Collections.nCopies(updatedIds.size(), "?"));
            List<String> columns = new ArrayList<>();
            String sql = String.format("SELECT * FROM %s WHERE ROWID IN (", tableName) + placeholders + ") ";

            try (Connection connection = ConnPoolHikari.getOracleConn()) {
                PreparedStatement preparedStatement = connection.prepareStatement(sql);
                for (int i = 0; i < updatedIds.size(); i++) {
                    preparedStatement.setString(i + 1, updatedIds.get(i));
                }
                ResultSetMetaData metaData = preparedStatement.getMetaData();
                int columnCount = metaData.getColumnCount();
                for(int i = 1; i <= columnCount; i++) {
                    columns.add(metaData.getColumnName(i));
                }
                ResultSet rs = preparedStatement.executeQuery();
                getListRowsFromResultSet(rs, columns, updateRows);
            } catch (Exception e) {
                LOGGER.error("Error get rows from ParTbStaticAllCodes with rowID {} ", updatedIds, e);
            }
        }
        return updateRows;
    }

    public static void getListRowsFromResultSet(ResultSet rs, List<String> columns, List<Map<String, Object>> updateRows) throws SQLException {
        while (rs.next()) {
            Map<String, Object> row = new HashMap<>();
            for(String column: columns){
                Object value = rs.getObject(column);
                if (value instanceof TIMESTAMP) {
                    value = ((TIMESTAMP) value).timestampValue();
                }
                row.put(column, value);
            }
            updateRows.add(row);
        }
    }

    public void process(String mainDataString, List<Map<String, Object>> myids) {
        try {
            JSONObject mainData = new JSONObject(mainDataString);
            this.tableName = mainData.getJSONObject("UserData").getString("TableName");
            this.currentTableConfig = TABLES.get(this.tableName);
            if (this.currentTableConfig == null) return;
            
            List<Map<String, Object>> updateRows = getUpdateRow(mainData);
            updateIntoSs(updateRows);
            if(mainData.getJSONObject("UserData").getString("MyAction").equals("UPLOAD")
                    || isInsertRow(mainData)) {
                handleUploadData();
            }
            deleteFromIds(myids);
            if(tableName.equals("TBL_KPI_INFO001") || tableName.equals("SECTB_GROUP_PRIVILEGES")) {
                LOGGER.info("Publish message sync data to BI");
                RedisBI.publishMessage("{\"action\":\"syncPrivileges\",\"metadata\":null}");
            }
            callProcedures(tableName);
        } catch (Exception e) {
            LOGGER.error("Error process Sync: {}", e.getMessage());
        }
    }

    private void callProcedures(String tableName){
        if (ConnPoolHikari.isStarRocks()) {
            LOGGER.info("Skipping lakehouse stored procedure call on StarRocks for table {}", tableName);
            return;
        }
        TableConfig config = TABLES.get(tableName);
        if (config == null || config.getProcedures() == null) return;
        String[] procedures = config.getProcedures();
        try (Connection ssConn = ConnPoolHikari.getSingleStoreConnRoot()){
            for (String procedure : procedures) {
                String procedureCall = String.format("{CALL %s()}", procedure);
                CallableStatement callStmt = ssConn.prepareCall(procedureCall);
                callStmt.execute();
                LOGGER.info("Call procedure {} successfully", procedureCall);
            }
        } catch (Exception e) {
            LOGGER.error("Error call procedure: {}", e.getMessage());
        }
    }

    private void handleUploadData() {
        try (Connection ssConn = ConnPoolHikari.getSingleStoreConn();
             Connection oracleConn = ConnPoolHikari.getOracleConn()) {
             
            String timeCol = currentTableConfig.getTimeColumn();
             
            String selectTime = String.format("SELECT MAX(%s) as %s FROM %s ", timeCol, timeCol, this.tableName);
            String select = String.format("SELECT * FROM %s WHERE %s > ? ", this.tableName, timeCol);
            PreparedStatement psSelect = ssConn.prepareStatement(selectTime);
            PreparedStatement ps = oracleConn.prepareStatement(select);
            ResultSet rs = psSelect.executeQuery();
            List<Map<String, Object>> insertRows = new ArrayList<>();
            if(rs.next()){
                Timestamp maxTs = rs.getTimestamp(timeCol);
                if(maxTs != null){
                    ps.setTimestamp(1, maxTs);
                } else {
                    ps.setTimestamp(1, new Timestamp(1L));
                }
            } else {
                ps.setTimestamp(1, new Timestamp(1L));
            }

            ResultSet resultSet = ps.executeQuery();
            List<String> columnNames = CommonUtil.getColumnNames(tableName, oracleConn);
            getListRowsFromResultSet(resultSet, columnNames, insertRows);
            insertIntoSs(insertRows);
            LOGGER.info("Sync tbl to singlestore for upload action successfully");
        } catch (Exception e) {
            e.printStackTrace();
            LOGGER.error("Sync tbl to singlestore for upload action failed");
        }
    }

    public static List<Map<String, Object>> getDeletedRows(JSONObject mainData) {
        List<Map<String, Object>> myids = new ArrayList<>();
        try {
            List<String> rowIds = CommonUtil.extractRowIdsFromJson(mainData, ActionRequest.DELETE);
            String tableName = mainData.getJSONObject("UserData").getString("TableName");
            TableConfig config = TABLES.get(tableName);
            if (config == null) return myids;
            
            if(!rowIds.isEmpty()){
                String placeholders = String.join(",", Collections.nCopies(rowIds.size(), "?"));
                String cols = String.join(", ", config.getUniqueColumns());
                String sql = String.format("SELECT %s FROM %s WHERE ROWID IN (", cols, tableName) + placeholders + ") ";

                try (Connection connection = ConnPoolHikari.getOracleConn()) {
                    PreparedStatement preparedStatement = connection.prepareStatement(sql);
                    for (int i = 0; i < rowIds.size(); i++) {
                        preparedStatement.setString(i + 1, rowIds.get(i));
                    }
                    ResultSet rs = preparedStatement.executeQuery();
                    while (rs.next()) {
                        Map<String, Object> keys = new HashMap<>();
                        for (String col : config.getUniqueColumns()) {
                            keys.put(col, rs.getObject(col));
                        }
                        myids.add(keys);
                    }
                } catch (Exception e) {
                    LOGGER.error("Error get rows from ParTbStaticAllCodes with rowID {} ", rowIds, e);
                }
            }
        } catch (Exception e) {
            LOGGER.error("Error when get deleted rows");
        }

        return myids;
    }


    private void deleteFromIds(List<Map<String, Object>> deleteIds) {
        if (deleteIds == null || deleteIds.isEmpty()) {
            return;
        }

        List<String> uniqueCols = currentTableConfig.getUniqueColumns();
        String whereClause = uniqueCols.stream().map(c -> c + " = ?").collect(Collectors.joining(" AND "));
        String sql = String.format("DELETE FROM %s WHERE %s", tableName, whereClause);

        try (Connection conn = ConnPoolHikari.getSingleStoreConnRoot();
             PreparedStatement ps = conn.prepareStatement(sql)) {

            for (Map<String, Object> keys : deleteIds) {
                for (int i = 0; i < uniqueCols.size(); i++) {
                    ps.setObject(i + 1, keys.get(uniqueCols.get(i)));
                }
                ps.addBatch();
            }

            ps.executeBatch();

        } catch (Exception e) {
            LOGGER.error("Error deleting rows from FREQ_RUN_KPI_PERIODIC", e);
        }
    }


    private void insertIntoSs(List<Map<String, Object>> insertRows) {
        if (insertRows == null || insertRows.isEmpty()) return;

        Map<String, Object> firstRow = insertRows.get(0);
        List<String> columns = new ArrayList<>(firstRow.keySet());

        String columnList = String.join(", ", columns);
        String placeholderList = columns.stream()
                .map(c -> "?")
                .collect(Collectors.joining(", "));

        String sql = String.format("INSERT INTO %s (%s) VALUES (%s)", tableName, columnList, placeholderList);

        try (Connection conn = ConnPoolHikari.getSingleStoreConnRoot();
             PreparedStatement ps = conn.prepareStatement(sql)) {

            for (Map<String, Object> row : insertRows) {
                for (int i = 0; i < columns.size(); i++) {
                    ps.setObject(i + 1, row.get(columns.get(i)));
                }
                ps.addBatch();
            }

            ps.executeBatch();

        } catch (Exception e) {
            LOGGER.error("Error inserting into FREQ_RUN_KPI_PERIODIC: ", e);
        }
    }

    private void updateIntoSs(List<Map<String, Object>> rows) {
        if (rows == null || rows.isEmpty()) return;

        try (Connection conn = ConnPoolHikari.getSingleStoreConnRoot()) {
            List<String> uniqueCols = currentTableConfig.getUniqueColumns();
            String whereClause = uniqueCols.stream().map(c -> c + " = ?").collect(Collectors.joining(" AND "));
            String checkSql = String.format("SELECT COUNT(1) FROM %s WHERE %s", tableName, whereClause);
            
            String updateTemplateSql = null;
            String insertTemplateSql = null;

            PreparedStatement checkStmt = conn.prepareStatement(checkSql);

            for (Map<String, Object> row : rows) {
                try {
                    for (int i = 0; i < uniqueCols.size(); i++) {
                        checkStmt.setObject(i + 1, row.get(uniqueCols.get(i)));
                    }
                    ResultSet rs = checkStmt.executeQuery();
                    boolean exists = false;
                    if (rs.next()) exists = rs.getInt(1) > 0;
                    rs.close();

                    if (insertTemplateSql == null) {
                        List<String> columns = new ArrayList<>(row.keySet());

                        String colList = String.join(", ", columns);
                        String placeholders = columns.stream()
                                .map(c -> "?")
                                .collect(Collectors.joining(", "));

                        insertTemplateSql = String.format( "INSERT INTO %s (%s) VALUES (%s)", tableName, colList, placeholders);

                        String updateSet = columns.stream()
                                .filter(c -> !uniqueCols.contains(c))
                                .map(c -> c + " = ?")
                                .collect(Collectors.joining(", "));

                        updateTemplateSql = String.format("UPDATE %s SET %s WHERE %s", tableName, updateSet, whereClause);
                    }

                    if (exists) {
                        try (PreparedStatement psUpdate = conn.prepareStatement(updateTemplateSql)) {
                            int i = 1;
                            for (String col : row.keySet()) {
                                if (!uniqueCols.contains(col)) {
                                    psUpdate.setObject(i++, row.get(col));
                                }
                            }
                            for (String uCol : uniqueCols) {
                                psUpdate.setObject(i++, row.get(uCol));
                            }
                            psUpdate.executeUpdate();
                        }
                    } else {
                        try (PreparedStatement psInsert = conn.prepareStatement(insertTemplateSql)) {
                            int i = 1;
                            for (String col : row.keySet()) {
                                psInsert.setObject(i++, row.get(col));
                            }
                            psInsert.executeUpdate();
                        }
                    }
                } catch (Exception e) {
                    LOGGER.error("Update rows error: {}", row);
                }
            }
        } catch (Exception e) {
            LOGGER.error("Update");
        }
    }

}
