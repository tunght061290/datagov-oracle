package vnpt.coe.bigdata.service.function;

import org.apache.poi.ss.usermodel.*;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import vnpt.coe.bigdata.database.ConnPoolHikari;
import vnpt.coe.bigdata.model.ActionRequest;
import vnpt.coe.bigdata.service.MultiRun;
import vnpt.coe.bigdata.util.CommonUtil;

import java.io.File;
import java.io.FileInputStream;
import java.math.BigDecimal;
import java.sql.*;
import java.text.SimpleDateFormat;
import java.util.*;
import java.util.Date;
import java.util.stream.Collectors;

public class DatasetImportToLakeService {
    private static final Logger LOGGER = LogManager.getLogger(DatasetImportToLakeService.class);
    private static final String TABLE_NAME = "TBL_IMPORT_DATASET";
    private static SimpleDateFormat format = new SimpleDateFormat("yyyy-MM-dd");
    public static final Set<String> ALLOWED_ROLES = new HashSet<>(List.of(new String[]{"ADMIN"}));

    public static boolean isDatasetApproval(String mainDataString) {
        try {
            JSONObject mainData = new JSONObject(mainDataString);
            JSONObject userData = mainData.getJSONObject("UserData");
            String action = userData.getString("MyAction");
            String tableName = userData.getString("TableName");
            return action.equals("UPDATE") && TABLE_NAME.equals(tableName);
        } catch (Exception e) {
            // Ignore parse errors for non-matching structures
        }
        return false;
    }

    public static void processDatasetImport(String mainDataString) {
        Connection oracleConn = null;
        Connection ssConn = null;
        try {
            LOGGER.info("Processing Dataset Import");
            JSONObject mainData = new JSONObject(mainDataString);
            List<String> updatedIds = CommonUtil.extractRowIdsFromJson(mainData, ActionRequest.UPDATE);
            String userName = mainData.getJSONObject("UserData").getString("User");
            String placeholders = String.join(",", Collections.nCopies(updatedIds.size(), "?"));
            oracleConn = ConnPoolHikari.getOracleConn();
            String sql = "SELECT MYID, DOCUMENT_PATH, DATASET_METADATA, DATASET_DESC, CREATED_USER, IMPORT_OPTION," +
                    String.format(" DATASET_NAME, TABLE_RAW FROM %s WHERE IMPORT_STATUS = 'APPROVED' AND ROWID IN ( ", TABLE_NAME) + placeholders + " ) ";

            PreparedStatement ps = oracleConn.prepareStatement(sql);
            for (int i = 0; i < updatedIds.size(); i++) {
                ps.setString(i + 1, updatedIds.get(i));
            }
            ResultSet rs = ps.executeQuery();
            while (rs.next()) {
                long myId = rs.getLong("MYID");
                try {
                    String docPath = rs.getString("DOCUMENT_PATH");
                    String metadataStr = rs.getString("DATASET_METADATA");
                    String importOption = rs.getString("IMPORT_OPTION");
                    String datasetName = rs.getString("DATASET_NAME");
                    String datasetDesc = rs.getString("DATASET_DESC");
                    String tableRaw = rs.getString("TABLE_RAW");
                    String createdUser = rs.getString("CREATED_USER");

                    if (importOption == null) importOption = "APPEND_ONLY";
                    if (tableRaw == null || tableRaw.trim().isEmpty()) {
                        tableRaw = "RAW_" + datasetName.replaceAll("[^a-zA-Z0-9_]", "_").toUpperCase() + "_DATA";
                    } else {
                        tableRaw = tableRaw.trim().toUpperCase();
                    }

                    JSONObject metadata = new JSONObject(metadataStr);
                    JSONArray columns = metadata.getJSONArray("columns");

                    ssConn = ConnPoolHikari.getSingleStoreConnRoot();

                    if ("create".equalsIgnoreCase(importOption)) {
                        createNewTable(tableRaw, columns, oracleConn, ssConn, myId);

                    } else if ("TRUNCATE_INSERT".equalsIgnoreCase(importOption)) {
                        try (Statement stmt = ssConn.createStatement()) {
                            stmt.execute("TRUNCATE TABLE " + tableRaw);
                        }
                    }

                    // Read Excel and Insert to SingleStore
                    long successCount = insertDataToSingleStore(docPath, tableRaw, columns, ssConn);

                    handleGrantDatasetBI(oracleConn, tableRaw, datasetName, datasetDesc, createdUser);

                    // Update success record count in Oracle
                    try (PreparedStatement updatePs = oracleConn.prepareStatement("UPDATE TBL_IMPORT_DATASET SET SUCCESS_RECORD = ?, IMPORT_STATUS = 'COMPLETED', ERROR_MESSAGE = 'SUCCESS' , APPROVED_USER = ?, APPROVED_TIME = SYSTIMESTAMP WHERE MYID = ?")) {
                        updatePs.setLong(1, successCount);
                        updatePs.setString(2, userName);
                        updatePs.setLong(3, myId);
                        updatePs.executeUpdate();
                    }
                } catch (Exception e) {
                    // Update success record count in Oracle
                    try (PreparedStatement updatePs = oracleConn.prepareStatement("UPDATE TBL_IMPORT_DATASET SET ERROR_MESSAGE = ?, IMPORT_STATUS = 'FAILED', APPROVED_USER = ?, APPROVED_TIME = SYSTIMESTAMP WHERE MYID = ?")) {
                        updatePs.setString(1, e.getMessage());
                        updatePs.setString(2, userName);
                        updatePs.setLong(3, myId);
                        updatePs.executeUpdate();
                    }
                }

            }

        } catch (Exception e) {
            e.printStackTrace();
            LOGGER.error("processDatasetImport failed", e);
        } finally {
            try { if (oracleConn != null) oracleConn.close(); } catch (Exception e) {}
            try { if (ssConn != null) ssConn.close(); } catch (Exception e) {}
        }
    }

    private static void handleGrantDatasetBI(Connection conn, String tableRaw, String datasetName, String datasetDesc, String userName) {
        try {
            // Sonvh ~ 20260630 ~ Cap quyen SEC_PERM_TABLES qua PKG_VNPT_SEC.PR_GRANT_VIEW_PERMISSION (theo SCOPE_CODE)
            try (CallableStatement cg = conn.prepareCall(
                    "BEGIN C##DATADMIN.PKG_VNPT_SEC.PR_GRANT_VIEW_PERMISSION(?, ?, ?); END;")) {
                cg.setString(1, (userName == null) ? "" : userName.toLowerCase());
                cg.setString(2, tableRaw.toUpperCase());
                cg.setString(3, "vnptraw_daily");
                cg.execute();
            }
            PreparedStatement psSelect = conn.prepareStatement("SELECT DATASET_NAME FROM TBL_DATASET_INFO WHERE DATASET_NAME = ? ");
            psSelect.setString(1, tableRaw);
            if(!psSelect.executeQuery().next()){
                insertNewDatasetInfo(tableRaw, datasetName, datasetDesc, userName);
                PreparedStatement psDs = conn.prepareStatement("SELECT * FROM TBL_DATASET_INFO WHERE DATASET_NAME = ? ");
                psDs.setString(1, tableRaw);
                ResultSet rs = psDs.executeQuery();
                List<Map<String, Object>> insertRows = new ArrayList<>();
                List<String> columnNames = CommonUtil.getColumnNames("TBL_DATASET_INFO", conn);
                SyncTblToLake.getListRowsFromResultSet(rs, columnNames, insertRows);
                LOGGER.info("insertRows: {}", insertRows);
                insertIntoSs(insertRows);
                LOGGER.info("Done insert row final");
            }


        } catch (Exception e) {
            throw new RuntimeException(e);
        }
    }

    private static void insertIntoSs(List<Map<String, Object>> insertRows) {
        if (insertRows == null || insertRows.isEmpty()) return;

        Map<String, Object> firstRow = insertRows.get(0);
        List<String> columns = new ArrayList<>(firstRow.keySet());

        String columnList = String.join(", ", columns);
        String placeholderList = columns.stream()
                .map(c -> "?")
                .collect(Collectors.joining(", "));

        String sql = String.format("INSERT INTO %s (%s) VALUES (%s)", "TBL_DATASET_INFO", columnList, placeholderList);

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

    public static String insertNewDatasetInfo(String tableRaw, String datasetName, String datasetDesc, String userName) throws Exception {
        JSONObject insertObj = new JSONObject();
        String date = format.format(new Date());
        insertObj.put("1", 1);
        insertObj.put("2", date);
        insertObj.put("3", datasetDesc);
        insertObj.put("4", tableRaw);
        insertObj.put("5", datasetName);
        insertObj.put("6", "vnptraw_daily." + tableRaw);
        insertObj.put("7", "TABLE");
        insertObj.put("8", "");
        insertObj.put("9", "VNPT");
        insertObj.put("10", "DAILY");
        insertObj.put("11", "DATA_RAW");
        insertObj.put("12", "Y");
        insertObj.put("13", 12);
        insertObj.put("14", date);
        insertObj.put("16", userName);

        JSONObject dataObj = new JSONObject();
        dataObj.put("1", insertObj); // Row 1

        JSONObject actionObj = new JSONObject();
        actionObj.put("INSERT", new JSONObject().put("1", new JSONObject().put("Data", insertObj)));

        JSONArray actionArray = new JSONArray();
        actionArray.put(actionObj);

        JSONObject userHeader = new JSONObject();
        userHeader.put("User", userName);
        userHeader.put("MyAction", "UPDATE");
        userHeader.put("TableName", "TBL_DATASET_INFO");
        userHeader.put("SpecialMission", "No");
        userHeader.put("SpecialMessage", new Object());
        userHeader.put("SpecialMenuItem", "DatasetManageBI");
        userHeader.put("SocketChannel", "Data");
        userHeader.put("SocketId", "Internal");

        JSONObject mainObj = new JSONObject();
        mainObj.put("UserData", userHeader);
        mainObj.put("ActionArray", actionArray);
        mainObj.put("TransferToTable", false);

        return MultiRun.gClsJavaJdbc001.performClob("UPDATE", mainObj.toString());
    }

    private static void createNewTable(String tableRaw, JSONArray columns, Connection oracleConn, Connection ssConn, long myId) throws JSONException, SQLException {
        // Generate DDL riêng cho từng engine, vì kiểu dữ liệu Oracle (NUMBER, VARCHAR2, TIMESTAMP...)
        // không tương đương 1-1 với SingleStore (BIGINT/DECIMAL/VARCHAR/DATETIME...)
        String oracleDdl = generateOracleDDL(tableRaw, columns);
        try (Statement stmt = oracleConn.createStatement()) {
            try {
                stmt.execute("DROP TABLE " + tableRaw);
            } catch (Exception ignore) {}
            LOGGER.info("Create table (Oracle) " + oracleDdl);
            stmt.execute(oracleDdl);
            LOGGER.info("Created table {} in Oracle", tableRaw);
        }

        String singleStoreDdl = generateSingleStoreDDL(tableRaw, columns);
        try (Statement stmt = ssConn.createStatement()) {
            try {
                stmt.execute("DROP TABLE " + tableRaw);
            } catch (Exception ignore) {}
            LOGGER.info("Create table (SingleStore) " + singleStoreDdl);
            stmt.execute(singleStoreDdl);
            LOGGER.info("Created table {} in SingleStore", tableRaw);
        }

        // Update TABLE_RAW in TBL_IMPORT_DATASET
        try (PreparedStatement updatePs = oracleConn.prepareStatement("UPDATE TBL_IMPORT_DATASET SET TABLE_RAW = ? WHERE MYID = ?")) {
            updatePs.setString(1, tableRaw);
            updatePs.setLong(2, myId);
            updatePs.executeUpdate();
        }
    }

    /**
     * Sinh DDL CREATE TABLE cho Oracle dựa trên metadata cột (dataType đã là kiểu Oracle chuẩn:
     * NUMBER, NUMBER(p,s), VARCHAR2(n), DATE, TIMESTAMP).
     */
    private static String generateOracleDDL(String tableName, JSONArray columns) throws JSONException {
        StringBuilder ddl = new StringBuilder();
        ddl.append("CREATE TABLE ").append(tableName).append(" (\n");
        for (int i = 0; i < columns.length(); i++) {
            JSONObject col = columns.getJSONObject(i);
            String colName = col.getString("columnName").trim();
            String dataType = col.optString("dataType", "VARCHAR2");
            ddl.append("    \"").append(colName).append("\" ");

            switch (dataType) {
                case "NUMBER" -> {
                    if (col.has("precision")) {
                        int precision = col.optInt("precision", 18);
                        int scale = col.optInt("scale", 2);
                        ddl.append("NUMBER(").append(precision).append(",").append(scale).append(")");
                    } else {
                        // số nguyên -> NUMBER không precision
                        ddl.append("NUMBER");
                    }
                }
                case "VARCHAR2" -> {
                    int len = col.optInt("length", 50);
                    ddl.append("VARCHAR2(").append(len).append(")");
                }
                case "DATE" -> ddl.append("DATE");
                case "TIMESTAMP" -> ddl.append("TIMESTAMP");
                // Tương thích ngược nếu metadata cũ còn lưu kiểu generic (BIGINT/DECIMAL/VARCHAR)
                case "BIGINT" -> ddl.append("NUMBER");
                case "DECIMAL" -> {
                    int precision = col.optInt("precision", 18);
                    int scale = col.optInt("scale", 2);
                    ddl.append("NUMBER(").append(precision).append(",").append(scale).append(")");
                }
                case "VARCHAR" -> {
                    int len = col.optInt("length", 50);
                    ddl.append("VARCHAR2(").append(len).append(")");
                }
                default -> ddl.append("VARCHAR2(255)");
            }

            if (i < columns.length() - 1) {
                ddl.append(",\n");
            }
        }
        ddl.append("\n)");
        return ddl.toString();
    }

    /**
     * Sinh DDL CREATE TABLE cho SingleStore, map từ dataType Oracle (NUMBER, VARCHAR2, DATE, TIMESTAMP)
     * sang kiểu tương ứng của SingleStore (BIGINT/DECIMAL, VARCHAR, DATE, DATETIME).
     */
    private static String generateSingleStoreDDL(String tableName, JSONArray columns) throws JSONException {
        StringBuilder ddl = new StringBuilder();
        ddl.append("CREATE TABLE ").append(tableName).append(" (\n");
        for (int i = 0; i < columns.length(); i++) {
            JSONObject col = columns.getJSONObject(i);
            String colName = col.getString("columnName");
            String dataType = col.optString("dataType", "VARCHAR2");
            ddl.append("    `").append(colName).append("` ");

            switch (dataType) {
                case "NUMBER" -> {
                    if (col.has("precision")) {
                        int precision = Math.min(Math.max(col.optInt("precision", 18), 1), 38);
                        int scale = Math.min(Math.max(col.optInt("scale", 2), 0), precision);
                        ddl.append("DECIMAL(").append(precision).append(",").append(scale).append(")");
                    } else {
                        ddl.append(ConnPoolHikari.isStarRocks() ? "DECIMAL(38,6)" : "BIGINT");
                    }
                }
                case "VARCHAR2", "VARCHAR", "NVARCHAR2", "CHAR" -> {
                    int len = col.optInt("length", 255);
                    int safeLen = ConnPoolHikari.isStarRocks() ? Math.min(Math.max(len * 4, 64), 1048576) : len;
                    ddl.append("VARCHAR(").append(safeLen).append(")");
                }
                case "DATE" -> ddl.append(ConnPoolHikari.isStarRocks() ? "DATETIME" : "DATE");
                case "CLOB", "NCLOB" -> ddl.append(ConnPoolHikari.isStarRocks() ? "VARCHAR(1048576)" : "TEXT");
                case "TIMESTAMP" -> ddl.append("DATETIME");
                // Tương thích ngược nếu metadata cũ còn lưu kiểu generic
                case "BIGINT" -> ddl.append("BIGINT");
                case "DECIMAL" -> {
                    int precision = Math.min(Math.max(col.optInt("precision", 18), 1), 38);
                    int scale = Math.min(Math.max(col.optInt("scale", 2), 0), precision);
                    ddl.append("DECIMAL(").append(precision).append(",").append(scale).append(")");
                }
                default -> ddl.append(ConnPoolHikari.isStarRocks() ? "VARCHAR(1048576)" : "VARCHAR(255)");
            }

            if (i < columns.length() - 1) {
                ddl.append(",\n");
            }
        }
        ddl.append("\n)");
        if (ConnPoolHikari.isStarRocks() && columns.length() > 0) {
            String firstCol = columns.getJSONObject(0).getString("columnName");
            ddl.append("\nDUPLICATE KEY(`").append(firstCol).append("`)")
               .append("\nDISTRIBUTED BY RANDOM");
        }
        return ddl.toString();
    }

    private static long insertDataToSingleStore(String docPath, String tableName, JSONArray columns, Connection ssConn) throws Exception {
        File file = new File(docPath);
        long successCount = 0;
        try (FileInputStream fis = new FileInputStream(file);
             Workbook workbook = WorkbookFactory.create(fis)) {

            Sheet sheet = workbook.getSheetAt(0);
            int lastRowNum = sheet.getLastRowNum();
            if (lastRowNum <= 0) return 0;

            StringBuilder sql = new StringBuilder("INSERT INTO ").append(tableName).append(" (");
            for (int i = 0; i < columns.length(); i++) {
                sql.append("`").append(columns.getJSONObject(i).getString("columnName").trim()).append("`");
                if (i < columns.length() - 1) sql.append(", ");
            }
            sql.append(") VALUES (");
            for (int i = 0; i < columns.length(); i++) {
                sql.append("?");
                if (i < columns.length() - 1) sql.append(", ");
            }
            sql.append(")");

            PreparedStatement ps = ssConn.prepareStatement(sql.toString());
            int batchSize = 0;

            // Assuming row 0 is header
            for (int i = 1; i <= lastRowNum; i++) {
                Row row = sheet.getRow(i);
                if (row == null) continue;

                for (int j = 0; j < columns.length(); j++) {
                    Cell cell = row.getCell(j, Row.MissingCellPolicy.CREATE_NULL_AS_BLANK);
                    String val = getCellValue(cell);
                    String type = columns.getJSONObject(j).getString("dataType");
                    if (val == null || val.isEmpty()) {
                        ps.setNull(j + 1, java.sql.Types.NULL);
                    } else if ("NUMBER".equals(type) && !columns.getJSONObject(j).has("precision")) {
                        ps.setLong(j + 1, Long.parseLong(val));
                    } else if ("NUMBER".equals(type)) {
                        ps.setBigDecimal(j + 1, new BigDecimal(val));
                    } else if ("BIGINT".equals(type)) {
                        ps.setLong(j + 1, Long.parseLong(val));
                    } else if ("DECIMAL".equals(type)) {
                        ps.setBigDecimal(j + 1, new BigDecimal(val));
                    } else if ("DATE".equals(type)) {
                        ps.setDate(j + 1, java.sql.Date.valueOf(val));
                    } else if ("TIMESTAMP".equals(type)) {
                        ps.setTimestamp(j + 1, java.sql.Timestamp.valueOf(val.replace("T", " ")));
                    } else {
                        ps.setString(j + 1, val);
                    }
                }
                ps.addBatch();
                batchSize++;

                if (batchSize % 1000 == 0) {
                    ps.executeBatch();
                    successCount += batchSize;
                    batchSize = 0;
                }
            }

            if (batchSize > 0) {
                ps.executeBatch();
                successCount += batchSize;
            }

            ps.close();
        }
        return successCount;
    }

    private static String getCellValue(Cell cell) {
        if (cell == null) return "";
        return switch (cell.getCellType()) {
            case STRING -> cell.getStringCellValue();
            case NUMERIC -> {
                if (DateUtil.isCellDateFormatted(cell)) {
                    java.time.LocalDateTime dt = cell.getLocalDateTimeCellValue();
                    if (cellFormatHasTimeComponent(cell)) {
                        // Giữ phần giờ:phút:giây cho cột TIMESTAMP
                        yield dt.format(java.time.format.DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss"));
                    }
                    yield dt.toLocalDate().toString();
                }
                yield BigDecimal.valueOf(cell.getNumericCellValue())
                        .stripTrailingZeros()
                        .toPlainString();
            }
            case BOOLEAN -> String.valueOf(cell.getBooleanCellValue());
            default -> "";
        };
    }

    /**
     * Kiểm tra format string của cell có chứa ký tự giờ/phút/giây hay không,
     * để phân biệt cell chỉ chứa ngày với cell chứa cả ngày-giờ.
     * Phải đồng bộ logic này với DatasetUploadService.cellFormatHasTimeComponent().
     */
    private static boolean cellFormatHasTimeComponent(Cell cell) {
        try {
            String fmt = cell.getCellStyle().getDataFormatString();
            if (fmt == null) return false;
            String cleaned = fmt.replaceAll("\"[^\"]*\"", "").replaceAll("\\[[^\\]]*\\]", "");
            return cleaned.toLowerCase().matches(".*[hms].*");
        } catch (Exception e) {
            return false;
        }
    }
}