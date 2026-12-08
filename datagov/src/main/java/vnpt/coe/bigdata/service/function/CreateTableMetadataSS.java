package vnpt.coe.bigdata.service.function;

import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.json.JSONObject;
import vnpt.coe.bigdata.database.ConnPoolHikari;
import vnpt.coe.bigdata.model.ActionRequest;
import vnpt.coe.bigdata.util.CommonUtil;

import java.sql.*;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

public class CreateTableMetadataSS {
    private static final Logger LOGGER = LogManager.getLogger(CreateTableMetadataSS.class);

    private static final String TABLE_NAME = "TBL_SOURCE_UPDATE";

    private static final String DB_DEV = "coedev";

    private static final String DB_DAILY = "vnptraw_daily";

    public static boolean isCreateMetaData(String l_MainDataString) {
        try {
            JSONObject mainData = new JSONObject(l_MainDataString);

            String tableName = mainData.getJSONObject("UserData").getString("TableName");

            String action = mainData.getJSONObject("UserData").getString("MyAction");

            return action.equals("UPDATE") && tableName.equals(TABLE_NAME);

        } catch (Exception e) {
            LOGGER.error("Error get action insert data: {}", e.getMessage());
            return false;
        }
    }

    public void process(String lMainDataString){
        try (Connection oraConn = ConnPoolHikari.getOracleConn();
             Connection ssConn = ConnPoolHikari.getSingleStoreConnRoot();) {
            oraConn.setAutoCommit(false);
            ssConn.setAutoCommit(false);
            JSONObject mainData = new JSONObject(lMainDataString);
            List<String> updatedIds = CommonUtil.extractRowIdsFromJson(mainData, ActionRequest.UPDATE);
            if(!updatedIds.isEmpty()) {
                updateTableMetaData(ssConn, oraConn, updatedIds);
            }
            List<String> newTables = getNewTables(mainData, oraConn);
            if(!newTables.isEmpty()) {
                insertTableMetaData(ssConn, oraConn, newTables);
            }

        } catch (SQLException e) {
            LOGGER.error("Error when create connection: {}", e.getMessage());
        } catch (Exception e) {
            LOGGER.error("Error processing : {}", e.getMessage());
        }
    }

    private void insertTableMetaData(Connection ssConn, Connection oraConn, List<String> newTables) throws SQLException {
        String selectSql = String.format("SELECT A.* FROM %s A WHERE SYSTEM_NAME = ? AND SOURCE_SCHEMA = ?  AND SOURCE_TABLE = ? ", TABLE_NAME);
        PreparedStatement ps = oraConn.prepareStatement(selectSql);

        for (String nameStr : newTables) {
            String[] names = nameStr.split(", ");
            String tableName = StringUtils.join(names, "_");
            LOGGER.info("Process table: {}", tableName);
            String messageLog = "";
            int act = 6;
            try {
                ps.setString(1, names[0]);
                ps.setString(2, names[1]);
                ps.setString(3, names[2]);
                ResultSet rs = ps.executeQuery();

                if (rs.next()) {
                    act = rs.getInt("ACT");
                    if(act != 6) {
                        continue;
                    }
                    String tableNameTmp = tableName + "_TEMP001";
                    if (ConnPoolHikari.isStarRocks()) {
                        String srSql = getStarRocksDdl(rs);
                        String dailyDb = vnpt.coe.bigdata.database.ClsJavaJdbc.ssSchemaTbgen;
                        String dailyInfo = processTableCreation(ssConn, dailyDb, tableName, tableNameTmp, srSql);
                        messageLog = "SR " + dailyDb + ": " + dailyInfo;
                        act = "Create OK".equals(dailyInfo) ? 8 : 7;
                    } else {
                        // Process DB_DEV
                        String devInfo = processTableCreation(ssConn, DB_DEV, tableName, tableNameTmp, rs.getString("SQL_SSL_COEDEV"));
                        messageLog = "SSL " + DB_DEV + ": " + devInfo;

                        // Process DB_DAILY
                        String dailyInfo = processTableCreation(ssConn, DB_DAILY, tableName, tableNameTmp, rs.getString("SQL_SSL_DAILY"));
                        messageLog = messageLog + "| SSL " + DB_DAILY + ": " + dailyInfo;

                        if(devInfo.equals("Create OK") && dailyInfo.equals("Create OK")) {
                            act = 8;
                        } else act = 7;
                    }
                }

            } catch (Exception e) {
                messageLog = e.getMessage();
                LOGGER.error("Process table failed: {}", tableName);
            }
            ssConn.commit();

            // update to table log
            updateLog(oraConn, messageLog, act, tableName);
            insertLog(oraConn, tableName, messageLog);
            oraConn.commit();
        }
    }

    private List<String> getNewTables(JSONObject mainData, Connection oraConn) {
        List<String> tables = new ArrayList<>();
        try {
            JSONObject insertObject = mainData
                    .getJSONArray("ActionArray")
                    .getJSONObject(0)
                    .getJSONObject("INSERT");
            Map<String, String> tableMap = CommonUtil.getTableMetaData(TABLE_NAME, oraConn);
            for(int i = 1; i <= insertObject.length(); i++){
                try {
                    JSONObject data = insertObject.getJSONObject(String.valueOf(i)).getJSONObject("Data");
                    String sourceTable = data.optString(tableMap.getOrDefault("SOURCE_TABLE", "-1"), null);
                    String sourceSchema = data.optString(tableMap.getOrDefault("SOURCE_SCHEMA", "-1"), null);
                    String systemName = data.optString(tableMap.getOrDefault("SYSTEM_NAME", "-1"), null);
                    if(sourceTable != null && sourceSchema != null && systemName != null ) {
                        tables.add(systemName + ", " + sourceSchema + ", " + sourceTable);
                    }
                } catch (Exception e) {
                    LOGGER.error("Get row insert failed: {} - Message: {}", insertObject, e.getMessage());
                }
            }
        }catch (Exception e){
            LOGGER.error("Error get insert rows from ParTbStaticAllCodes: {} ", e.getMessage());
        }
        return tables;
    }

    private void updateTableMetaData(Connection ssConn, Connection oraConn, List<String> values) throws SQLException {
        String selectSql = String.format("SELECT A.* FROM %s A WHERE rowid = ? ", TABLE_NAME);
        PreparedStatement ps = oraConn.prepareStatement(selectSql);

        for (String rowId : values) {
            LOGGER.info("Process rowid: {}", rowId);
            String tableName = null;
            String messageLog = "";
            int act = 6;
            try {
                ps.setString(1, rowId);
                ResultSet rs = ps.executeQuery();

                if (rs.next()) {

                    act = rs.getInt("ACT");
                    if(act != 6) {
                        continue;
                    }
                    String systemName = rs.getString("SYSTEM_NAME");
                    String sourceSchema = rs.getString("SOURCE_SCHEMA");
                    String sourceTable = rs.getString("SOURCE_TABLE");
                    if(systemName != null && sourceSchema != null && sourceTable != null){
                        tableName = systemName + "_" + sourceSchema + "_" + sourceTable;
                    }
                    String tableNameTmp = tableName + "_TEMP001";
                    if (ConnPoolHikari.isStarRocks()) {
                        String srSql = getStarRocksDdl(rs);
                        String dailyDb = vnpt.coe.bigdata.database.ClsJavaJdbc.ssSchemaTbgen;
                        String dailyInfo = processTableCreation(ssConn, dailyDb, tableName, tableNameTmp, srSql);
                        messageLog = "SR " + dailyDb + ": " + dailyInfo;
                        act = "Create OK".equals(dailyInfo) ? 8 : 7;
                    } else {
                        // Process DB_DEV
                        String devInfo = processTableCreation(ssConn, DB_DEV, tableName, tableNameTmp, rs.getString("SQL_SSL_COEDEV"));
                        messageLog = "SSL " + DB_DEV + ": " + devInfo;

                        // Process DB_DAILY
                        String dailyInfo = processTableCreation(ssConn, DB_DAILY, tableName, tableNameTmp, rs.getString("SQL_SSL_DAILY"));
                        messageLog = messageLog + " | SSL " + DB_DAILY + ": " + dailyInfo;

                        if(devInfo.equals("Create OK") && dailyInfo.equals("Create OK")) {
                            act = 8;
                        } else {
                            act = 7;
                        }
                    }
                }

            } catch (Exception e) {
                messageLog = e.getMessage();
                LOGGER.error("Process rowid failed: {}", rowId);
            }

            ssConn.commit();

            // update to table log
            updateLogByRowId(oraConn, messageLog,act, rowId);
            insertLog(oraConn, tableName, messageLog);
            oraConn.commit();
        }
    }

    private static String getStarRocksDdl(ResultSet rs) throws SQLException {
        String srSql = rs.getString("SQL_STAR_DAILY");
        if (srSql != null && !srSql.trim().isEmpty()) {
            return srSql;
        }
        return rs.getString("SQL_SSL_DAILY");
    }

    private String processTableCreation(Connection ssConn, String database, String tableName, String tableNameTmp, String sql) {
        boolean isStarRocks = ConnPoolHikari.isStarRocks();
        String renameTbl = isStarRocks ? "ALTER TABLE %s.%s RENAME %s" : "ALTER TABLE  %s.%s RENAME TO %s.%s";
        try {
            // Check if temp table already exists
            boolean existTable = CommonUtil.checkExistedTable(ssConn, database, tableNameTmp);

            if (existTable) {
                String info = String.format("Error - Table temp %s is existed", tableNameTmp);
                LOGGER.info(info);
                return info;
            }

            // Rename existing table to temp if it exists
            if (CommonUtil.checkExistedTable(ssConn, database, tableName)) {
                String renameSql = isStarRocks
                        ? String.format(renameTbl, database, tableName, tableNameTmp)
                        : String.format(renameTbl, database, tableName, database, tableNameTmp);
                try (PreparedStatement preparedStatement = ssConn.prepareStatement(renameSql)) {
                    preparedStatement.executeUpdate();
                }
            }

            // Execute the creation SQL
            if (sql == null || sql.trim().isEmpty()) {
                return "Error - SQL field is null or empty";
            }

            try (PreparedStatement preparedStatement = ssConn.prepareStatement(sql)) {
                preparedStatement.executeUpdate();
            }

            if (CommonUtil.checkExistedTable(ssConn, database, tableNameTmp)) {
                insertDataTmp(ssConn, database, tableName, tableNameTmp);

            }
            return "Create OK";

        } catch (Exception e) {
            return "Error - " + e.getMessage();
        }
    }

    private void insertDataTmp(Connection ssConn, String database, String tableName, String tableNameTmp) throws SQLException {
        Map<String, String> columnTempMap = CommonUtil.getTableMetaData(database + "." + tableNameTmp, ssConn);
        Map<String, String> columnNewMap = CommonUtil.getTableMetaData(database + "." + tableName, ssConn);
        List<String> sameColumn = new ArrayList<>();
        for (String column: columnNewMap.keySet()){
            if(columnTempMap.containsKey(column)){
                sameColumn.add(column);
            }
        }
        if(!sameColumn.isEmpty()){
            String insertSql = buildInsertSql(database, tableNameTmp, tableName, sameColumn);
            PreparedStatement psInsert = ssConn.prepareStatement(insertSql);
            psInsert.executeUpdate();
            String dropSql = String.format("DROP TABLE %s.%s", database, tableNameTmp);
            PreparedStatement psDrop = ssConn.prepareStatement(dropSql);
            psDrop.executeUpdate();
        }
    }

    private String buildInsertSql(String database, String tableFrom, String tableTo, List<String> columns) {
        String columnStr = StringUtils.join(columns, ", ");
        String format = "INSERT INTO %s.%s (%s) SELECT %s FROM %s.%s ";
        return String.format(format, database, tableTo, columnStr, columnStr, database, tableFrom);
    }

    private void insertLog(Connection oraConn, String tableName, String messageLog) {
        try {
            if (tableName != null) {
                String sql = "INSERT INTO TBL_META_MERGE_LOG (LOG_TIME, TABLE_NAME, UPDATED_ROWS, INSERTED_ROWS, NOTE) VALUES " +
                        "(?, ?, null, null, ?)";
                PreparedStatement preparedStatement = oraConn.prepareStatement(sql);
                preparedStatement.setTimestamp(1, new Timestamp(System.currentTimeMillis()));
                preparedStatement.setString(2, tableName);
                preparedStatement.setString(3, messageLog);
                preparedStatement.executeUpdate();
            }
        } catch (Exception e) {
            LOGGER.error("Error when update log: {}", e.getMessage());
        }
    }
    private void updateLog(Connection oraConn, String messageLog, int act, String tableName) {
        try {
            if (tableName != null) {
                String sql = String.format("UPDATE %s SET STATUSMERGE_SSL = ?, ACT = ? WHERE TARGET_TABLE = ?", TABLE_NAME);
                PreparedStatement preparedStatement = oraConn.prepareStatement(sql);
                preparedStatement.setString(1, messageLog);
                preparedStatement.setInt(2, act);
                preparedStatement.setString(3, tableName);
                preparedStatement.executeUpdate();
            }
        } catch (Exception e) {
            LOGGER.error("Error when update log: {}", e.getMessage());
        }
    }

    private void updateLogByRowId(Connection oraConn, String messageLog,int act, String rowId) {
        try {
            String sql = String.format("UPDATE %s SET STATUSMERGE_SSL = ?, ACT = ? WHERE ROWID = ?", TABLE_NAME);
            PreparedStatement preparedStatement = oraConn.prepareStatement(sql);
            preparedStatement.setString(1, messageLog);
            preparedStatement.setInt(2, act);
            preparedStatement.setString(3, rowId);
            preparedStatement.executeUpdate();
        } catch (Exception e) {
            LOGGER.error("Error when update log: {}", e.getMessage());
        }
    }

}

