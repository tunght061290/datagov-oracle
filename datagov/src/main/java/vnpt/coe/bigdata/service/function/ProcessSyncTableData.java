package vnpt.coe.bigdata.service.function;

import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.json.JSONObject;
import vnpt.coe.bigdata.database.ConnPoolHikari;
import vnpt.coe.bigdata.executor.SyncTableSchedulerEngine;
import vnpt.coe.bigdata.model.ActionRequest;
import vnpt.coe.bigdata.util.CommonUtil;

import java.sql.*;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * Xu ly dong bo du lieu dua tren bang SYNC_TBL_GOV_AND_LAKE.
 *
 * Luong hoat dong:
 * - fnPub2DB goi process(mainDataString) SAU khi performClob hoan tat.
 * - INSERT: lay ban ghi co SYNC_TIME IS NULL (ban ghi moi vua insert).
 * - UPDATE: dung ROWID tu ActionArray tra ra ban ghi duoc update (tuong tu
 * getUpdatedLovCode).
 * - Moi ban ghi se goi TableSync roi cap nhat SYNC_TIME, SYNC_STATUS.
 */
public class ProcessSyncTableData {

    private final static Logger LOGGER = LogManager.getLogger(ProcessSyncTableData.class);

    public static final String TABLE_NAME = "SYNC_TBL_GOV_AND_LAKE";

    public static boolean isSyncTableData(String mainDataString) {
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
                    (action.equalsIgnoreCase("INSERT") || action.equalsIgnoreCase("UPDATE")
                            || action.equalsIgnoreCase("UPLOAD"));
        } catch (Exception e) {
            LOGGER.error("Error checking isProcessProfiling: {}", e.getMessage());
            return false;
        }
    }

    /**
     * Xu ly dong bo bat dong bo (non-blocking).
     * Goi tu fnPub2DB sau khi performClob hoan tat.
     *
     * @param mainDataString chuoi JSON Redis (lMainDataString)
     */
    public void process(String mainDataString) {
        new Thread(() -> execute(mainDataString), "ProcessSyncTableData-Thread").start();
    }

    private void execute(String mainDataString) {
        LOGGER.info("ProcessSyncTableData - execute start");
        try {
            JSONObject mainData = new JSONObject(mainDataString);

            List<SyncRecord> records = new ArrayList<>();

            records.addAll(getNewInsertedRecords());

            records.addAll(getUpdatedRecords(mainData));

            LOGGER.info("ProcessSyncTableData - total {} record(s) to process", records.size());

            for (SyncRecord rec : records) {
                Long myIdLong = Long.parseLong(rec.myId.toString());
                if (SyncTableSchedulerEngine.runningTasks.add(myIdLong)) {
                    LOGGER.info("ProcessSyncTableData - processing MYID={} table={} target={} option={}",
                            rec.myId, rec.oraTable, rec.syncTarget, rec.syncOption);
                    try {
                        updateSyncResult(rec.myId, "PROCESSING");
                        processSingleRecord(rec);
                        updateSyncResult(rec.myId, "SUCCESS");
                        LOGGER.info("ProcessSyncTableData - MYID={} SUCCESS", rec.myId);
                    } catch (Exception e) {
                        String errMsg = buildErrorMessage(e);
                        updateSyncResult(rec.myId, errMsg);
                        LOGGER.error("ProcessSyncTableData - MYID={} FAILED: {}", rec.myId, errMsg, e);
                    } finally {
                        SyncTableSchedulerEngine.runningTasks.remove(myIdLong);
                    }
                } else {
                    LOGGER.info(
                            "ProcessSyncTableData - MYID={} is already running by another thread/scheduler. Skipping.",
                            rec.myId);
                }
            }
        } catch (Exception e) {
            LOGGER.error("ProcessSyncTableData - execute error: {}", e.getMessage(), e);
        }
        LOGGER.info("ProcessSyncTableData - execute done");
    }

    /**
     * Doc cac ban ghi vua duoc INSERT ma chua co SYNC_TIME.
     * nhung SYNC_TIME van la NULL vi chua duoc dong bo lan nao.
     */
    private List<SyncRecord> getNewInsertedRecords() {
        List<SyncRecord> records = new ArrayList<>();
        String sql = "SELECT MYID, ORA_TABLE, LAKE_SCHEMA, LAKE_TABLE, SYNC_TARGET, SYNC_OPTION, TARGET_DB " +
                "FROM " + TABLE_NAME + " " +
                "WHERE SYNC_TIME IS NULL " +
                "ORDER BY MYID";
        try (Connection conn = ConnPoolHikari.getOracleConn();
                PreparedStatement ps = conn.prepareStatement(sql);
                ResultSet rs = ps.executeQuery()) {
            while (rs.next()) {
                records.add(mapRecord(rs));
            }
        } catch (Exception e) {
            LOGGER.error("getNewInsertedRecords - error: {}", e.getMessage(), e);
        }
        LOGGER.info("getNewInsertedRecords - found {} new record(s)", records.size());
        return records;
    }

    /**
     * Lay cac ban ghi da duoc UPDATE dua vao ROWID tu ActionArray.
     * ROWID duoc trich tu ActionArray UPDATE (Key field), sau do query
     * lai toan bo thong tin tu Oracle bang menh de ROWID IN (...).
     */
    private List<SyncRecord> getUpdatedRecords(JSONObject mainData) {
        List<SyncRecord> records = new ArrayList<>();
        List<String> updatedRowIds = CommonUtil.extractRowIdsFromJson(mainData, ActionRequest.UPDATE);
        if (updatedRowIds.isEmpty()) {
            return records;
        }

        String placeholders = String.join(",", Collections.nCopies(updatedRowIds.size(), "?"));
        String sql = "SELECT MYID, ORA_TABLE, LAKE_SCHEMA, LAKE_TABLE, SYNC_TARGET, SYNC_OPTION, TARGET_DB " +
                "FROM " + TABLE_NAME + " " +
                "WHERE ROWID IN (" + placeholders + ") " +
                "ORDER BY MYID";

        try (Connection conn = ConnPoolHikari.getOracleConn();
                PreparedStatement ps = conn.prepareStatement(sql)) {
            for (int i = 0; i < updatedRowIds.size(); i++) {
                ps.setString(i + 1, updatedRowIds.get(i));
            }
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    records.add(mapRecord(rs));
                }
            }
        } catch (Exception e) {
            LOGGER.error("getUpdatedRecords - error querying by ROWID {}: {}", updatedRowIds, e.getMessage(), e);
        }
        LOGGER.info("getUpdatedRecords - found {} updated record(s)", records.size());
        return records;
    }

    /**
     * Xu ly dong bo mot ban ghi theo SYNC_OPTION:
     * 0 = DELETE du lieu cu roi INSERT lai
     * 1 = chi CREATE (neu chua co) roi INSERT, khong drop
     * 2 = DROP neu ton tai, CREATE roi INSERT
     */
    private void processSingleRecord(SyncRecord rec) throws Exception {
        TableSync.SyncOption direction;
        if ("ORA_TO_LAKE".equalsIgnoreCase(rec.syncTarget)) {
            direction = TableSync.SyncOption.ORA_TO_LAKE;
        } else if ("LAKE_TO_ORA".equalsIgnoreCase(rec.syncTarget)) {
            direction = TableSync.SyncOption.LAKE_TO_ORA;
        } else {
            throw new IllegalArgumentException("Unknown SYNC_TARGET: " + rec.syncTarget);
        }
        // Xac dinh he thong dich: "starrock" hoac "singlestore" (mac dinh theo cau hinh
        // ket noi)
        String defaultTarget = ConnPoolHikari.isStarRocks()
                ? TableSync.TARGET_STARROCK
                : TableSync.TARGET_SINGLESTORE;
        String targetDb = ConnPoolHikari.isStarRocks()
                ? TableSync.TARGET_STARROCK
                : ((rec.targetDb != null && !rec.targetDb.isEmpty()) ? rec.targetDb : defaultTarget);
        TableSync tableSync = new TableSync(direction);
        tableSync.run(rec.oraTable, rec.lakeSchema, rec.lakeTable, rec.syncOption, targetDb);
    }

    /**
     * Cap nhat SYNC_TIME = SYSTIMESTAMP va SYNC_STATUS vao Oracle.
     *
     * @param myId   khoa ban ghi
     * @param status "SUCCESS" hoac thong dieu loi
     */
    private void updateSyncResult(Object myId, String status) {
        String updateSql = "UPDATE " + TABLE_NAME +
                " SET SYNC_STATUS = ?, SYNC_TIME = SYSTIMESTAMP" +
                " WHERE MYID = ?";
        try (Connection conn = ConnPoolHikari.getOracleConn();
                PreparedStatement ps = conn.prepareStatement(updateSql)) {
            String statusVal = (status != null && status.length() > 4000)
                    ? status.substring(0, 4000)
                    : status;
            ps.setString(1, statusVal);
            ps.setObject(2, myId);
            ps.executeUpdate();
        } catch (Exception e) {
            LOGGER.error("updateSyncResult - failed MYID={}: {}", myId, e.getMessage(), e);
        }
    }

    private SyncRecord mapRecord(ResultSet rs) throws SQLException {
        SyncRecord rec = new SyncRecord();
        rec.myId = rs.getObject("MYID");
        rec.oraTable = rs.getString("ORA_TABLE");
        rec.lakeSchema = rs.getString("LAKE_SCHEMA");
        rec.lakeTable = rs.getString("LAKE_TABLE");
        rec.syncTarget = rs.getString("SYNC_TARGET");
        rec.syncOption = rs.getInt("SYNC_OPTION");
        rec.targetDb = rs.getString("TARGET_DB");
        return rec;
    }

    private String buildErrorMessage(Exception e) {
        StringBuilder sb = new StringBuilder("ERROR: ");
        sb.append(e.getClass().getSimpleName()).append(": ").append(e.getMessage());
        if (e.getCause() != null) {
            sb.append(" | Cause: ").append(e.getCause().getMessage());
        }
        return sb.toString();
    }

    // -------------------------------------------------------------------
    // Inner DTO
    // -------------------------------------------------------------------

    public static class SyncRecord {
        Object myId;
        String oraTable;
        String lakeSchema;
        String lakeTable;
        String syncTarget;
        int syncOption;
        String targetDb;
    }

    public static class TableSync {

        private final Logger LOGGER = LogManager.getLogger(TableSync.class);

        public enum SyncOption {
            ORA_TO_LAKE,
            LAKE_TO_ORA
        }

        public static final String TARGET_SINGLESTORE = "singlestore";
        public static final String TARGET_STARROCK = "starrock";

        private final SyncOption option;

        public TableSync(SyncOption option) {
            this.option = option;
        }

        /**
         * Thuc hien dong bo voi chinh sach do {@code syncOption} quy dinh va co the chi
         * dinh
         * he thong dich la SingleStore hay StarRocks.
         *
         * @param sourceTable  ten bang nguon
         * @param targetSchema schema dich
         * @param targetTable  ten bang dich
         * @param syncOption   0 / 1 / 2
         * @param targetDb     "singlestore" hoac "starrock" (chi co hieu luc voi
         *                     ORA_TO_LAKE)
         */
        public void run(String sourceTable, String targetSchema, String targetTable, int syncOption, String targetDb) {
            try {
                if (option == SyncOption.LAKE_TO_ORA) {
                    syncLakeToOracle(sourceTable, targetSchema, targetTable, syncOption);
                } else if (SyncOption.ORA_TO_LAKE.equals(option)) {
                    syncOracleToLake(sourceTable, targetSchema, targetTable, syncOption, targetDb);
                } else {
                    throw new IllegalArgumentException("Unknown sync direction: " + option);
                }
            } catch (Exception e) {
                LOGGER.error("run: ", e);
                throw new RuntimeException(e);
            }
        }

        /**
         * Dong bo du lieu tu Oracle sang he thong Lake (SingleStore hoac StarRocks).
         *
         * @param oraTable   ten bang nguon Oracle
         * @param lakeSchema schema dich
         * @param lakeTable  ten bang dich
         * @param syncOption 0=xoa du lieu cu roi insert / 1=chi create+insert /
         *                   2=drop+create+insert
         * @param targetDb   "singlestore" hoac "starrock" – quyet dinh cach build
         *                   CREATE TABLE
         *                   va lenh xoa du lieu (StarRocks dung TRUNCATE, SingleStore
         *                   dung DELETE)
         */
        private void syncOracleToLake(String oraTable, String lakeSchema, String lakeTable,
                int syncOption, String targetDb) throws Exception {
            String fullLakeTable = lakeSchema + "." + lakeTable;
            boolean isStarRock = ConnPoolHikari.isStarRocks() || TARGET_STARROCK.equalsIgnoreCase(targetDb);

            try (Connection oraConn = ConnPoolHikari.getOracleConn();
                    Connection lakeConn = ConnPoolHikari.getSingleStoreConnRoot();
                    Statement metaStmt = oraConn.createStatement();
                    ResultSet metaRs = metaStmt.executeQuery("SELECT * FROM " + oraTable + " WHERE ROWNUM = 1")) {

                ResultSetMetaData meta = metaRs.getMetaData();
                int columnCount = meta.getColumnCount();

                try (Statement lakeStmt = lakeConn.createStatement()) {
                    if (syncOption == 2) {
                        LOGGER.info("syncOracleToLake [option=2, targetDb={}] – DROP TABLE IF EXISTS {}", targetDb,
                                fullLakeTable);
                        lakeStmt.executeUpdate("DROP TABLE IF EXISTS " + fullLakeTable);
                        lakeStmt.executeUpdate(
                                buildCreateLakeTable(lakeSchema, lakeTable, meta, columnCount, false, isStarRock));
                    } else if (syncOption == 1) {
                        LOGGER.info("syncOracleToLake [option=1, targetDb={}] – CREATE TABLE IF NOT EXISTS {}",
                                targetDb, fullLakeTable);
                        lakeStmt.executeUpdate(
                                buildCreateLakeTable(lakeSchema, lakeTable, meta, columnCount, true, isStarRock));
                        if (isStarRock) {
                            lakeStmt.executeUpdate("TRUNCATE TABLE " + fullLakeTable);
                        } else {
                            lakeStmt.executeUpdate("DELETE FROM " + fullLakeTable);
                        }
                    } else {
                        LOGGER.info(
                                "syncOracleToLake [option=0, targetDb={}] – ensure table exists then clear data from {}",
                                targetDb, fullLakeTable);
                        // lakeStmt.executeUpdate(buildCreateLakeTable(lakeSchema, lakeTable, meta,
                        // columnCount, true, isStarRock));
                        if (isStarRock) {
                            lakeStmt.executeUpdate("TRUNCATE TABLE " + fullLakeTable);
                        } else {
                            lakeStmt.executeUpdate("DELETE FROM " + fullLakeTable);
                        }
                    }
                }

                insertData(oraConn, lakeConn, oraTable, fullLakeTable, meta);
                LOGGER.info("syncOracleToLake – done {} [targetDb={}]", fullLakeTable, targetDb);

            } catch (Exception e) {
                LOGGER.error("syncOracleToLake: ", e);
                throw e;
            }
        }

        /**
         * Tao cau lenh CREATE TABLE cho he thong Lake.
         *
         * @param isStarRock neu true – build syntax StarRocks (DUPLICATE KEY,
         *                   ENGINE=OLAP);
         *                   neu false – build syntax SingleStore (backtick column
         *                   names)
         */
        private String buildCreateLakeTable(String lakeSchema, String lakeTable,
                ResultSetMetaData meta, int colCount,
                boolean ifNotExists, boolean isStarRock) throws SQLException {
            if (isStarRock) {
                return buildCreateStarRock(lakeSchema, lakeTable, meta, colCount, ifNotExists);
            }
            return buildCreateSingleStore(lakeSchema, lakeTable, meta, colCount, ifNotExists);
        }

        /** Tao cau lenh CREATE TABLE cho SingleStore (cu la buildCreateLake). */
        private String buildCreateSingleStore(String lakeSchema, String lakeTable,
                ResultSetMetaData meta, int colCount,
                boolean ifNotExists) throws SQLException {
            StringBuilder sql = new StringBuilder("CREATE TABLE ");
            if (ifNotExists)
                sql.append("IF NOT EXISTS ");
            sql.append(lakeSchema).append(".").append(lakeTable).append(" (");
            for (int i = 1; i <= colCount; i++) {
                sql.append("`").append(meta.getColumnName(i)).append("` ")
                        .append(oracleToSingleStoreType(meta.getColumnTypeName(i), meta.getColumnDisplaySize(i)));
                if (i < colCount)
                    sql.append(", ");
            }
            sql.append(") DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
            return sql.toString();
        }

        /**
         * Tao cau lenh CREATE TABLE cho StarRocks.
         * StarRocks yeu cau it nhat mot DUPLICATE KEY va ENGINE=OLAP.
         * Cot dau tien se duoc dung lam DUPLICATE KEY mac dinh.
         */
        private String buildCreateStarRock(String lakeSchema, String lakeTable,
                ResultSetMetaData meta, int colCount,
                boolean ifNotExists) throws SQLException {
            StringBuilder sql = new StringBuilder("CREATE TABLE ");
            if (ifNotExists)
                sql.append("IF NOT EXISTS ");
            sql.append(lakeSchema).append(".").append(lakeTable).append(" (");
            String firstColType = "";
            for (int i = 1; i <= colCount; i++) {
                String colName = meta.getColumnName(i);
                String oraType = meta.getColumnTypeName(i);
                int typeLen = "NUMBER".equalsIgnoreCase(oraType) ? meta.getPrecision(i) : meta.getColumnDisplaySize(i);
                String colType = oracleToStarRockType(oraType, typeLen, meta.getScale(i));
                if (i == 1)
                    firstColType = colType;
                sql.append("`").append(colName).append("` ").append(colType);
                if (i < colCount)
                    sql.append(",\n  ");
            }
            // StarRocks requires key column(s) to be leading prefix of schema
            String firstCol = "`" + meta.getColumnName(1) + "`";
            boolean canHashFirst = !"STRING".equalsIgnoreCase(firstColType)
                    && !"VARBINARY".equalsIgnoreCase(firstColType);
            sql.append("\n)\nDUPLICATE KEY(").append(firstCol).append(")");
            if (canHashFirst) {
                sql.append("\nDISTRIBUTED BY HASH(").append(firstCol).append(") BUCKETS 4");
            } else {
                sql.append("\nDISTRIBUTED BY RANDOM");
            }
            return sql.toString();
        }

        private void syncLakeToOracle(String oraTable, String lakeSchema, String lakeTable, int syncOption)
                throws Exception {
            String fullLakeTable = lakeSchema + "." + lakeTable;

            try (Connection oraConn = ConnPoolHikari.getOracleConn();
                    Connection lakeConn = ConnPoolHikari.getSingleStoreConnRoot();
                    Statement metaStmt = lakeConn.createStatement();
                    ResultSet metaRs = metaStmt.executeQuery("SELECT * FROM " + fullLakeTable + " LIMIT 1")) {

                ResultSetMetaData meta = metaRs.getMetaData();
                int columnCount = meta.getColumnCount();

                try (Statement oraStmt = oraConn.createStatement()) {
                    if (syncOption == 2) {
                        LOGGER.info("syncLakeToOracle [option=2] – DROP TABLE {}", oraTable);
                        try {
                            oraStmt.executeUpdate("DROP TABLE " + oraTable);
                        } catch (SQLException ignore) {
                        }
                        oraStmt.executeUpdate(buildCreateOracle(oraTable, meta, columnCount));
                    } else if (syncOption == 1) {
                        LOGGER.info("syncLakeToOracle [option=1] – CREATE TABLE (skip if exists) {}", oraTable);
                        oraStmt.executeUpdate(buildCreateOracle(oraTable, meta, columnCount));
                        oraStmt.executeUpdate("DELETE FROM " + oraTable);
                    } else {
                        LOGGER.info("syncLakeToOracle [option=0] – ensure table exists then DELETE all from {}",
                                oraTable);
                        // oraStmt.executeUpdate(buildCreateOracle(oraTable, meta, columnCount));
                        oraStmt.executeUpdate("DELETE FROM " + oraTable);
                    }
                }

                insertData(lakeConn, oraConn, fullLakeTable, oraTable, meta);
                LOGGER.info("syncLakeToOracle – done {}", oraTable);

            } catch (Exception e) {
                LOGGER.error("syncLakeToOracle: ", e);
                throw e;
            }
        }

        /** Tạo câu lệnh CREATE TABLE cho Oracle. */
        private String buildCreateOracle(String oraTable, ResultSetMetaData meta, int colCount) throws SQLException {
            StringBuilder sql = new StringBuilder("CREATE TABLE ").append(oraTable).append(" (");
            for (int i = 1; i <= colCount; i++) {
                sql.append(meta.getColumnName(i))
                        .append(" ")
                        .append(lakeToOracleType(meta.getColumnTypeName(i), meta.getPrecision(i)));
                if (i < colCount)
                    sql.append(", ");
            }
            sql.append(")");
            return sql.toString();
        }

        private void insertData(Connection srcConn,
                Connection destConn,
                String srcTable,
                String destTable,
                ResultSetMetaData meta) throws SQLException {

            int columnCount = meta.getColumnCount();
            int batchSize = 1000;
            boolean quoteCols = destTable.contains(".");
            StringBuilder insertSQL = new StringBuilder("INSERT INTO " + destTable + " (");
            for (int i = 1; i <= columnCount; i++) {
                if (quoteCols)
                    insertSQL.append("`").append(meta.getColumnName(i)).append("`");
                else
                    insertSQL.append(meta.getColumnName(i));
                if (i < columnCount) {
                    insertSQL.append(", ");
                }
            }
            insertSQL.append(") VALUES (");
            insertSQL.append("?,".repeat(columnCount));
            insertSQL.setLength(insertSQL.length() - 1);
            insertSQL.append(")");
            destConn.setAutoCommit(false);
            try (Statement stmt = srcConn.createStatement(
                    ResultSet.TYPE_FORWARD_ONLY,
                    ResultSet.CONCUR_READ_ONLY);
                    ResultSet rs = stmt.executeQuery("SELECT * FROM " + srcTable);
                    PreparedStatement ps = destConn.prepareStatement(insertSQL.toString())) {
                int count = 0;
                while (rs.next()) {
                    for (int i = 1; i <= columnCount; i++) {
                        int columnType = meta.getColumnType(i);
                        switch (columnType) {
                            case Types.TIMESTAMP:
                            case Types.TIMESTAMP_WITH_TIMEZONE:
                                ps.setTimestamp(i, rs.getTimestamp(i));
                                break;
                            case Types.DATE:
                                ps.setTimestamp(i, rs.getTimestamp(i));
                                break;
                            case Types.CLOB:
                                Clob clob = rs.getClob(i);
                                if (clob != null) {
                                    ps.setString(i, clob.getSubString(1, (int) clob.length()));
                                } else {
                                    ps.setNull(i, Types.CLOB);
                                }
                                break;
                            case Types.BLOB:
                                Blob blob = rs.getBlob(i);
                                if (blob != null) {
                                    ps.setBytes(i, blob.getBytes(1, (int) blob.length()));
                                } else {
                                    ps.setNull(i, Types.BLOB);
                                }
                                break;
                            default:
                                ps.setObject(i, rs.getObject(i));
                        }
                    }
                    ps.addBatch();
                    count++;
                    if (count % batchSize == 0) {
                        ps.executeBatch();
                        destConn.commit();
                    }
                }
                ps.executeBatch();
                destConn.commit();
                LOGGER.info("Insert completed. Total rows inserted: {}", count);
            } catch (Exception e) {
                destConn.rollback();
                LOGGER.error("insertData rollback", e);
                throw e;
            }
        }

        /** Mapping kieu du lieu Oracle -> SingleStore. */
        private static String oracleToSingleStoreType(String oracleType, int precision) {
            oracleType = oracleType.toUpperCase();
            switch (oracleType) {
                case "VARCHAR2":
                case "NVARCHAR2":
                case "CHAR":
                case "NCHAR":
                    int safeLength = (precision > 0 && precision <= 21845) ? precision : 255;
                    return (precision > 21845) ? "TEXT" : "VARCHAR(" + safeLength + ")";
                case "NUMBER":
                    return "DOUBLE";
                case "DATE":
                    return "DATETIME";
                case "TIMESTAMP":
                    return "TIMESTAMP";
                case "CLOB":
                case "NCLOB":
                    return "TEXT";
                case "BLOB":
                    return "LONGBLOB";
                default:
                    return "TEXT";
            }
        }

        /** Mapping kieu du lieu Oracle -> StarRocks (L0 Source Data Contract - PLAN_V2). */
        public static String oracleToStarRockType(String oracleType, int precision, int scale) {
            oracleType = (oracleType == null ? "VARCHAR2" : oracleType.toUpperCase().trim());
            if (oracleType.startsWith("TIMESTAMP")) {
                return "DATETIME";
            }
            switch (oracleType) {
                case "VARCHAR2":
                case "NVARCHAR2":
                case "CHAR":
                case "NCHAR":
                case "VARCHAR":
                    int baseLen = precision > 0 ? precision : 255;
                    int safeLen = Math.min(Math.max(baseLen * 4, 64), 1048576);
                    return "VARCHAR(" + safeLen + ")";
                case "NUMBER":
                case "DECIMAL":
                case "NUMERIC":
                    if (precision <= 0 || scale < 0) {
                        // Unconstrained Oracle NUMBER (precision=0, scale=-127 in ojdbc) -> preserve decimal fraction!
                        return "DECIMAL(38,6)";
                    }
                    int clampedP = Math.min(precision, 38);
                    if (scale == 0) {
                        if (clampedP <= 9) {
                            return "INT";
                        }
                        if (clampedP <= 18) {
                            return "BIGINT";
                        }
                        return "DECIMAL(" + clampedP + ",0)";
                    }
                    int s = Math.min(Math.max(scale, 0), clampedP);
                    return "DECIMAL(" + clampedP + "," + s + ")";
                case "FLOAT":
                case "BINARY_FLOAT":
                case "BINARY_DOUBLE":
                    return "DECIMAL(38,6)";
                case "DATE":
                    return "DATETIME";
                case "CLOB":
                case "NCLOB":
                case "LONG":
                    return "VARCHAR(1048576)";
                case "BLOB":
                case "RAW":
                    return "VARBINARY";
                default:
                    return "VARCHAR(1048576)";
            }
        }

        private static String lakeToOracleType(String lakeType, int precision) {
            lakeType = lakeType.toUpperCase();
            switch (lakeType) {
                case "VARCHAR":
                case "CHAR":
                case "TEXT":
                case "STRING":
                    int safeLen = (precision > 0 && precision <= 4000) ? precision : 4000;
                    return "VARCHAR2(" + safeLen + ")";
                case "INT":
                case "BIGINT":
                case "TINYINT":
                case "SMALLINT":
                case "MEDIUMINT":
                    return "NUMBER";
                case "DOUBLE":
                case "DECIMAL":
                case "FLOAT":
                    return "NUMBER";
                case "DATETIME":
                    return "DATE";
                case "TIMESTAMP":
                    return "TIMESTAMP";
                case "VARBINARY":
                    return "BLOB";
                default:
                    return "VARCHAR2(4000)";
            }
        }
    }
}
