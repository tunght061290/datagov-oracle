package vnpt.coe.bigdata.service;

import org.apache.commons.lang3.time.StopWatch;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import vnpt.coe.bigdata.database.ConnPoolHikari;

import java.sql.*;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

public class ExecuteSqlTree002 {
    private final static Logger LOGGER = LogManager.getLogger(ExecuteSqlTree002.class);

    public static void main(String[] args) {
        List<String> viewCodes = getAllViews();
        LOGGER.info("Total view codes: {}", viewCodes.size());
        int chunkSize = 50;
        int totalChunks = (int) Math.ceil(viewCodes.size() / (double) chunkSize);
        int numThreads = totalChunks;

        LOGGER.info("Total number of threads: {}", numThreads);
        ExecutorService executor = Executors.newFixedThreadPool(numThreads);

        for (int i = 0; i < totalChunks; i++) {
            int start = i * chunkSize;
            int end = Math.min(start + chunkSize, viewCodes.size());
            List<String> subList = viewCodes.subList(start, end);

            executor.submit(() -> processChunk(subList));
        }

        executor.shutdown();
    }
    private static List<String> getAllViews() {
        List<String> views = new ArrayList<>();
        try (Connection oracleConn = getOracleConnection();
             Statement stmt = oracleConn.createStatement();
             ResultSet rs = stmt.executeQuery("SELECT * FROM TBL_TARGET_KPI_RUN_ALL where is_processed is null order by CHILD_VIEW asc")) {
            while (rs.next()) {
                views.add(rs.getString("CHILD_VIEW"));
            }
        }  catch (Exception e) {
            LOGGER.error(e.getMessage(), e);
        }
        return views;
    }

    private static void processChunk(List<String> chunk) {
        try (
                Connection oracleConn = getOracleConnection();
                Connection ssConn = getSinglestoreConnection();
        ) {
            oracleConn.setAutoCommit(false);
            if (!ConnPoolHikari.isStarRocks()) {
                ssConn.setAutoCommit(false);
            }

            for (String viewCode : chunk) {
                try {
                    LOGGER.info("🚀 [{}] Processing view: {}", Thread.currentThread().getName(), viewCode);

                    fnDELETE_SQL_ERROR_LOG(oracleConn, viewCode);

                    boolean converted = processConvertViewsToSS(oracleConn, viewCode);
                    if (!converted) {
                        LOGGER.warn("❌ [{}] Failed to convert view: {}", Thread.currentThread().getName(), viewCode);
                        continue;
                    }

                    boolean success = processRunViewsToSS(oracleConn, ssConn, viewCode);
                    if (success) {
                        markAsProcessed(oracleConn, viewCode);
                        LOGGER.info("✅ [{}] View {} processed", Thread.currentThread().getName(), viewCode);
                    }

                } catch (Exception ex) {
                    LOGGER.error("🔥 [{}] Error processing {}: {}", Thread.currentThread().getName(), viewCode, ex.getMessage(), ex);
                }
            }

            oracleConn.commit();
            if (!ConnPoolHikari.isStarRocks()) {
                ssConn.commit();
            }
        } catch (Exception e) {
            LOGGER.error("❌ [{}] Failed chunk: {}", Thread.currentThread().getName(), e.getMessage(), e);
        }
    }
    private static void markAsProcessed(Connection conn, String viewCode) throws SQLException {
        try (PreparedStatement ps = conn.prepareStatement("UPDATE TBL_TARGET_KPI_RUN_ALL SET IS_PROCESSED = 1 WHERE CHILD_VIEW = ?")) {
            ps.setString(1, viewCode);
            ps.executeUpdate();
        }
    }

    public static Connection getOracleConnection() {
        try {
            return ConnPoolHikari.getOracleConn();
        } catch (Exception e) {
            throw new RuntimeException(e);
        }
    }

    public static Connection getSinglestoreConnection() {
        try {
            return ConnPoolHikari.getSingleStoreConnRoot();
        } catch (Exception e) {
            throw new RuntimeException(e);
        }
    }

    public static boolean processConvertViewsToSS(Connection connection, String viewCode) {
        // Single implementation: on StarRocks this also compiles + verifies the view with Ora2SrCompiler
        // (the previous copy here skipped it, so views run through this batch path never got an SR_ARTIFACT).
        return ExecuteSqlTree001.processConvertViewsToSS(connection, viewCode);
    }

    public static boolean processRunViewsToSS(Connection oracleConnection, Connection singlestoreConnection, String viewCode)
            throws SQLException {
        StopWatch watch = new StopWatch();
        watch.start();
        LOGGER.info("Start processing view '{}' from Oracle to SingleStore", viewCode);
        ResultSet resultCheckView = null;
        PreparedStatement viewGenStatement = null;
        ResultSet viewGenRs = null;
        PreparedStatement insertStmt = null;
        boolean isSuccess = false;
        try {
            String query = "SELECT ID, MYLEVEL, VIEW_CODE,NAME_TABLE,CREATE_TABLE_SQL,FINAL_SQL_CODE, SQL_SINGLESTORE " +
                    "FROM VW_TBL_CONVERTED_SS001 " +
                    "WHERE VIEW_CODE = ? " +
                    "ORDER BY MYLEVEL ASC";

            try (PreparedStatement oracleStmt = oracleConnection.prepareStatement(query)) {
                oracleStmt.setString(1, viewCode);
                try (ResultSet rs = oracleStmt.executeQuery()) {
                    int processedCount = 0;
                    while (rs.next()) {
                        int viewId = rs.getInt("ID");
                        int myLevelMin = rs.getInt("MYLEVEL");
                        String sqlCreateView = rs.getString("FINAL_SQL_CODE");
                        String sqlCommand = rs.getString("SQL_SINGLESTORE");
                        String nameTable = rs.getString("NAME_TABLE");
                        String createTableSql = rs.getString("CREATE_TABLE_SQL");

                        LOGGER.info("Executing viewCode='{}', MYLEVEL={}, SQL CREATE VIEW ={}", viewCode, myLevelMin, sqlCreateView);

                        boolean isSelectStatement = sqlCreateView != null && sqlCreateView.toLowerCase().contains("select");

                        if (isSelectStatement) {
                            String createViewQuery = "select * from (" + sqlCreateView + " ) AS _chk where 1=0";
                            try (Statement createViewStmt = singlestoreConnection.createStatement()) {
                                createViewStmt.execute(createViewQuery);
                                LOGGER.info("Created view '{}', MYLEVEL={}", viewCode, myLevelMin);

                                String updateQuery = "UPDATE TBL_CONVERTED_SS001 SET IS_PROCESSED = 1 " +
                                        "WHERE ID = ?";
                                try (PreparedStatement updateStmt = oracleConnection.prepareStatement(updateQuery)) {
                                    updateStmt.setInt(1, viewId);
                                    updateStmt.executeUpdate();
                                    System.out.println("UPDATE  MYLEVEL = " + myLevelMin + ", VIEW_CODE = " + viewCode);

                                    /*try {
                                        // 4.1 Xoá và chèn lại dữ liệu vào TBL_CONVERTED_SS001_FINAL_002
                                        String deleteFinal002 = "DELETE FROM TBL_CONVERTED_SS001_FINAL_002";
                                        try (PreparedStatement deleteStmt = singlestoreConnection.prepareStatement(deleteFinal002)) {
                                            deleteStmt.executeUpdate();
                                        } catch (SQLException e) {
                                            throw new SQLException("Error deleting from TBL_CONVERTED_SS001_FINAL_002", e);
                                        }
                                        String viewGenSQL = "SELECT MYLEVEL, TABLE_CODE, NAME_TABLE, PARENT_TABLE, FINAL_SQL_CODE, SQL_SINGLESTORE, IS_PROCESSED,SQL_SINGLESTORE_REPLACE FROM TBL_CONVERTED_SS001_FINAL_002";
                                        viewGenStatement = oracleConnection.prepareStatement(viewGenSQL);
                                        viewGenRs = viewGenStatement.executeQuery();

                                        String insertSql = "INSERT INTO TBL_CONVERTED_SS001_FINAL_002 " +
                                                "(MYLEVEL, TABLE_CODE, NAME_TABLE, PARENT_TABLE, FINAL_SQL_CODE, SQL_SINGLESTORE, IS_PROCESSED, SQL_SINGLESTORE_REPLACE) " +
                                                "VALUES (?, ?, ?, ?, ?, ?, ?,?)";
                                        insertStmt = singlestoreConnection.prepareStatement(insertSql);
                                        int batchSize = 0;
                                        while (viewGenRs.next()) {
                                            insertStmt.setLong(1, viewGenRs.getLong("MYLEVEL"));
                                            insertStmt.setString(2, viewGenRs.getString("TABLE_CODE"));
                                            insertStmt.setString(3, viewGenRs.getString("NAME_TABLE"));
                                            insertStmt.setString(4, viewGenRs.getString("PARENT_TABLE"));
                                            insertStmt.setString(5, viewGenRs.getString("FINAL_SQL_CODE"));
                                            insertStmt.setString(6, viewGenRs.getString("SQL_SINGLESTORE"));
                                            insertStmt.setLong(7, viewGenRs.getLong("IS_PROCESSED"));
                                            insertStmt.setString(8, viewGenRs.getString("SQL_SINGLESTORE_REPLACE"));
                                            insertStmt.addBatch();
                                            if (++batchSize % 500 == 0) {
                                                insertStmt.executeBatch();
                                            }
                                        }

                                        insertStmt.executeBatch();
                                    } catch (SQLException e) {
                                        throw new SQLException("Error inserting to TBL_CONVERTED_SS001_FINAL_002 from VW_GENSQL_CREATE_TABLE002", e);
                                    }*/

                                    // 4.2 Xoá và chèn lại dữ liệu vào PARGENTB_CALC_TREEDYN001
                                    /*try {
                                        String deleteTreeDyn = "DELETE FROM PARGENTB_CALC_TREEDYN001";
                                        try (PreparedStatement deleteStmt = singlestoreConnection.prepareStatement(deleteTreeDyn)) {
                                            deleteStmt.executeUpdate();
                                        }

                                        String queryTreeDyn = "SELECT * FROM PARGENTB_CALC_TREEDYN001";
                                        try (PreparedStatement queryTreeDynStmt = oracleConnection.prepareStatement(queryTreeDyn)) {
                                            TableDataResult tableDataResult = CommonUtil.getTableDataWithColumns(queryTreeDynStmt);

                                            Map<Integer, String> columns = tableDataResult.getColumns();

                                            String queryInsertTreeDyn = CommonUtil.buildSmartInsertSql(columns, "PARGENTB_CALC_TREEDYN001");

                                            CommonUtil.executeBatchInsert(queryInsertTreeDyn, columns, tableDataResult.getRows());
                                        }
                                    } catch (SQLException e) {
                                        throw new SQLException("Error updating PARGENTB_CALC_TREEDYN001", e);
                                    }*/

                                    try {
                                        long flagChangeCol = 0L;
                                        String getFlagChangeCol = "SELECT FLAG_CHANGE_COL FROM VWPAR_AUTO_VIEW_REGISTRY001 WHERE VIEW_CODE = ?";
                                        try (PreparedStatement getFlagChangeStmt = oracleConnection.prepareStatement(getFlagChangeCol)) {
                                            getFlagChangeStmt.setString(1, viewCode);
                                            try (ResultSet resultSet = getFlagChangeStmt.executeQuery()) {
                                                while (resultSet.next()) {
                                                    flagChangeCol = resultSet.getLong("FLAG_CHANGE_COL");
                                                }
                                            }
                                        }

                                        LOGGER.info("====================================> FLAG_CHANGE_COL {}", flagChangeCol);

                                        String checkSuccessViewQuery = "SELECT COUNT(*) FROM TBL_SUCCESS_SQL_LOG WHERE VIEWCODE = ?";
                                        try (PreparedStatement checkSuccessView = singlestoreConnection.prepareStatement(checkSuccessViewQuery)) {
                                            checkSuccessView.setString(1, viewCode);
                                            resultCheckView = checkSuccessView.executeQuery();
                                            if (resultCheckView.next() && resultCheckView.getInt(1) > 0) {
                                                String updateLogQuery = "UPDATE TBL_SUCCESS_SQL_LOG SET FLAG_REPLACE_GENVIEW=0, FLAG_INSERT_DATA_TBLGEN=0, STATUS=1, EXECUTE_AT=NOW(), SQL_SINGLESTORE = ?, FLAG_CHANGE_COL = ? " +
                                                        "WHERE VIEWCODE= ?";
                                                try (PreparedStatement updateLogStmt = singlestoreConnection.prepareStatement(updateLogQuery)) {
                                                    updateLogStmt.setString(1, sqlCommand);
                                                    updateLogStmt.setLong(2, flagChangeCol);
                                                    updateLogStmt.setString(3, viewCode);
                                                    updateLogStmt.executeUpdate();
                                                    LOGGER.debug("UPDATE TBL_SUCCESS_SQL_LOG for view code {} SUCCESS !!!!!", viewCode);
                                                }
                                            } else {
                                                String insertLogQuery = "INSERT INTO TBL_SUCCESS_SQL_LOG (LEVELTREE, VIEWCODE,NAME_TABLE,CREATE_TABLE_SQL, SQL_SINGLESTORE, STATUS, FLAG_REPLACE_GENVIEW, FLAG_INSERT_DATA_TBLGEN,EXECUTE_AT,FLAG_CHANGE_COL) " +
                                                        "VALUES (?, ?, ?, ?, ?, ?,?,?,?,?)";
                                                try (PreparedStatement insertLogStmt = singlestoreConnection.prepareStatement(insertLogQuery)) {
                                                    insertLogStmt.setInt(1, myLevelMin);
                                                    insertLogStmt.setString(2, viewCode);
                                                    insertLogStmt.setString(3, nameTable);
                                                    insertLogStmt.setString(4, createTableSql);
                                                    insertLogStmt.setString(5, sqlCommand);
                                                    insertLogStmt.setInt(6, 1);
                                                    insertLogStmt.setInt(7, 0);
                                                    insertLogStmt.setInt(8, 0);
                                                    insertLogStmt.setTimestamp(9, new Timestamp(System.currentTimeMillis()));
                                                    insertLogStmt.setLong(10, flagChangeCol);
                                                    insertLogStmt.executeUpdate();
                                                    LOGGER.debug("INSERT TBL_SUCCESS_SQL_LOG for view code {} SUCCESS !!!!!", viewCode);
                                                }
                                            }
                                        }
                                    } catch (SQLException e) {
                                        throw new SQLException("Error updating TBL_SUCCESS_SQL_LOG: " + e.getMessage(), e);
                                    }
                                    processedCount++;
                                    isSuccess = true;
                                } catch (SQLException e) {
                                    throw new SQLException("Error updating TBL_CONVERTED_SS001", e);
                                }
                            } catch (SQLException e) {
                                LOGGER.error("Error creating view '{}' at MYLEVEL={}, cause: {}", viewCode, myLevelMin, e.getMessage(), e);
                                throw new RuntimeException("Error creating view " + viewCode + ": cause: " + e.getMessage(), e);
                            }
                        }
                    }
                    if (processedCount == 0) {
                        LOGGER.warn("No view for processing for view code {}", viewCode);
                        throw new RuntimeException("Convert view khong thanh cong");
                    }
                }
            } catch (Exception e) {
                LOGGER.error("Error execute convert sql oracle to sql single store for view code: {}, message: {} ", viewCode, e.getMessage(), e);
                throw new RuntimeException("Error execute convert sql oracle to sql single store for view code: " + viewCode + ", message: " + e.getMessage(), e);
            }
        } catch (Exception e) {
            logSQLError(oracleConnection, 0, viewCode, e.getMessage());
            LOGGER.error("Error processing convert view to SingleStore for view code: {}, message: {} ", viewCode, e.getMessage(), e);
        } finally {
            watch.stop();
            LOGGER.info("Finished processing view '{}'. Total time: {}s", viewCode, watch.getTime(TimeUnit.SECONDS));
            closeQuietly(resultCheckView);
        }
        return isSuccess;
    }

    private static void closeQuietly(AutoCloseable resource) {
        if (resource != null) {
            try {
                resource.close();
            } catch (Exception e) {
                LOGGER.warn("Error closing {}", e.getMessage());
            }
        }
    }

    private static void logSQLError(Connection oracleConnection, int myLevel, String viewCode, String errorMessage) {
        String insertErrorQuery = "INSERT INTO SQL_ERROR_LOG (MYLEVEL, VIEW_CODE, ERROR_MESSAGE) VALUES (?, ?, ?)";
        try (PreparedStatement insertStmt = oracleConnection.prepareStatement(insertErrorQuery)) {
            insertStmt.setInt(1, myLevel);
            insertStmt.setString(2, viewCode);
            insertStmt.setString(3, errorMessage);
            insertStmt.executeUpdate();
            System.out.println("Logged SQL_ERROR_LOG for MYLEVEL = " + myLevel);
        } catch (SQLException e) {
            System.err.println("Failed to log SQL error: " + e.getMessage());
        }
    }

    public static void fnDELETE_SQL_ERROR_LOG(Connection oracleConnection, String viewCode) {
        try (PreparedStatement truncateStmt = oracleConnection.prepareStatement("DELETE FROM SQL_ERROR_LOG WHERE VIEW_CODE = ?")) {
            truncateStmt.setString(1, viewCode);
            truncateStmt.executeUpdate();
        } catch (SQLException truncateEx) {
            System.err.println("Error truncate SQL_ERROR_LOG: " + truncateEx.getMessage());
        }
    }

    public static void fnDELETE_TBL_SUCCESS_SQL_LOG(Connection singlestoreConnection, String viewCode) {
        try (PreparedStatement truncateStmt = singlestoreConnection.prepareStatement("DELETE FROM TBL_SUCCESS_SQL_LOG WHERE VIEWCODE=?")) {
            truncateStmt.setString(1, viewCode);
            truncateStmt.executeUpdate();
        } catch (SQLException truncateEx) {
            System.err.println("Error truncate TBL_SUCCESS_SQL_LOG: " + truncateEx.getMessage());
        }
    }


}
