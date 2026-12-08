package vnpt.coe.bigdata.service;

import org.apache.commons.lang3.time.StopWatch;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import vnpt.coe.bigdata.database.ConnPoolHikari;
import vnpt.coe.bigdata.model.ViewCodePriorityInfo;
import vnpt.coe.bigdata.util.CommonUtil;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.sql.*;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.List;
import java.util.Properties;
import java.util.concurrent.TimeUnit;

public class ExecuteSqlTree001 {
    private final static Logger LOGGER = LogManager.getLogger(ExecuteSqlTree001.class);

    public static boolean processConvertViewsToSS(Connection connection, String viewCode) {
        if (ConnPoolHikari.isStarRocks()) {
            // StarRocks: the whole convert step is Python (Ora2SrCompiler convert-view): TBENGEN allocation in
            // PARGENTB_TABLE_LISTDYN001, compile + G1 (Oracle) + G2 (StarRocks contract), SR_ARTIFACT, the
            // TBL_CONVERTED_SS001 row and the UI tree job, in one transaction under the CONVERT_SS lease lock.
            // PR_CONVERT_ORA_SS_002 / PR_ENGINE_GENTABLE_LAKEDYN001_PARAM produced SingleStore SQL that StarRocks never runs.
            int exit = runOra2Sr(connection, viewCode,
                    Arrays.asList("convert-view", viewCode, "--execute", "--cutover"), null, defaultTimeoutSec());
            return exit == 0;
        }
        LOGGER.info("Start process convert view to SingleStore for view Code {}", viewCode);
        StopWatch watch = new StopWatch();
        watch.start();
        boolean success1 = false;
        boolean success2 = false;
        try (CallableStatement stmt = connection.prepareCall("{ call PR_CONVERT_ORA_SS_002(?) }")) {
            stmt.setString(1, viewCode);
            stmt.executeUpdate();
            success1 = true;
        } catch (Exception e) {
            logSQLError(connection, 0, viewCode, e.getMessage());
            LOGGER.error("Error execute convert sql oracle to sql single store for view code: {}, message: {} ", viewCode, e.getMessage(), e);
        } finally {
            watch.stop();
            if (success1) {
                LOGGER.info("Converted view '{}' successfully in {}s", viewCode, watch.getTime(TimeUnit.SECONDS));
            } else {
                LOGGER.warn("Failed to convert view '{}', process time before failure: {}s", viewCode, watch.getTime(TimeUnit.SECONDS));
            }
        }

        try (CallableStatement stmt = connection.prepareCall("{ call PR_ENGINE_GENTABLE_LAKEDYN001_PARAM(?) }")) {
            stmt.setString(1, viewCode);
            stmt.executeUpdate();
            success2 = true;
        } catch (Exception e) {
            logSQLError(connection, 0, viewCode, "Error invoke PR_ENGINE_GENTABLE_LAKEDYN001_PARAM: " + e.getMessage());
            LOGGER.error("Error invoke PR_ENGINE_GENTABLE_LAKEDYN001_PARAM", e);
        }

        return success1 && success2;
    }

    /**
     * StarRocks: re-verifies many views in ONE Python process (catalog loaded once), e.g. after a dynamic variable
     * change. Returns the views that are not VERIFIED (all of them if the process fails).
     */
    public static List<String> recompileViewsForStarRocks(Connection oracleConnection, Collection<String> viewCodes) {
        return runBatchConvert(oracleConnection, viewCodes, false);
    }

    /**
     * StarRocks, before an executor run: recompiles the views of the batch that were regenerated after their artifact
     * was compiled (PR_ENGINE_GENENGINECALCRUN001 does not recompile SR_ARTIFACT). Returns the stale views that are
     * still not VERIFIED; the process exits at once when nothing is stale.
     */
    public static List<String> refreshStaleViewsForStarRocks(Connection oracleConnection, Collection<String> viewCodes) {
        return runBatchConvert(oracleConnection, viewCodes, true);
    }

    private static List<String> runBatchConvert(Connection oracleConnection, Collection<String> viewCodes, boolean onlyStale) {
        List<String> notVerified = new ArrayList<>(viewCodes);
        if (viewCodes.isEmpty()) {
            return notVerified;
        }
        File listFile = null;
        File resultFile = null;
        try {
            listFile = File.createTempFile("ora2sr_views_", ".txt");
            resultFile = File.createTempFile("ora2sr_result_", ".json");
            Files.write(listFile.toPath(), String.join("\n", viewCodes).getBytes(StandardCharsets.UTF_8));
            long timeoutSec = Long.parseLong(getOra2SrProps().getProperty("ora2sr.batchTimeoutSec", "7200"));
            // --no-ui-tree: a variable value does not change the lineage tree, and a regenerated view already had its
            // tree job queued by PR_ENGINE_GENENGINECALCRUN001
            List<String> args = new ArrayList<>(Arrays.asList("convert-view", "--views-file", listFile.getAbsolutePath(),
                    "--execute", "--cutover", "--no-ui-tree", "--result-file", resultFile.getAbsolutePath()));
            if (onlyStale) {
                args.add("--only-stale");
            }
            runOra2Sr(oracleConnection, onlyStale ? "STALE_REFRESH" : "BATCH", args, null, timeoutSec);
            String json = new String(Files.readAllBytes(resultFile.toPath()), StandardCharsets.UTF_8).trim();
            if (!json.isEmpty()) {
                org.json.JSONObject results = new org.json.JSONObject(json);
                notVerified.clear();
                for (String vc : viewCodes) {
                    org.json.JSONObject r = results.optJSONObject(vc.trim().toUpperCase());
                    if (onlyStale ? (r != null && !"VERIFIED".equals(r.optString("status")))
                                  : (r == null || !"VERIFIED".equals(r.optString("status")))) {
                        notVerified.add(vc);
                    }
                }
            }
        } catch (Exception e) {
            LOGGER.error("Ora2SrCompiler batch convert failed: {}", e.getMessage(), e);
        } finally {
            deleteQuietly(listFile);
            deleteQuietly(resultFile);
        }
        return notVerified;
    }

    private static void deleteQuietly(File f) {
        if (f != null && !f.delete()) {
            f.deleteOnExit();
        }
    }

    private static long defaultTimeoutSec() {
        return Long.parseLong(getOra2SrProps().getProperty("ora2sr.timeoutSec", "300"));
    }

    private static Properties ora2srProps;

    private static synchronized Properties getOra2SrProps() {
        if (ora2srProps == null) {
            try {
                ora2srProps = CommonUtil.getPropertiesFromClasspath("ParamJdbc.properties");
            } catch (Exception e) {
                ora2srProps = new Properties();
            }
        }
        return ora2srProps;
    }

    /**
     * Runs one Ora2SrCompiler CLI command (python -I cli.py [--config f] args...).
     * Exit code 0 = every view VERIFIED, 2 = not verified / blocked (reason in SR_ARTIFACT and the JSON output),
     * 1 = error, -1 = timeout or launch failure. A non-zero exit is logged to SQL_ERROR_LOG under logViewCode.
     */
    private static int runOra2Sr(Connection oracleConnection, String logViewCode, List<String> args, File outFileOrNull,
                                 long timeoutSec) {
        Properties p = getOra2SrProps();
        String python = p.getProperty("ora2sr.python", "c:\\app_datagov\\service\\PubSubLineage\\venv313\\Scripts\\python.exe");
        String cli = p.getProperty("ora2sr.cli", "c:\\app_datagov\\service\\Ora2SrCompiler\\cli.py");
        String config = p.getProperty("ora2sr.config", "");

        List<String> cmd = new ArrayList<>(Arrays.asList(python, "-I", cli));
        if (!config.trim().isEmpty()) {
            cmd.add("--config");
            cmd.add(config.trim());
        }
        cmd.addAll(args);

        File outFile = outFileOrNull;
        try {
            if (outFile == null) {
                outFile = File.createTempFile("ora2sr_", ".log");
            }
            ProcessBuilder pb = new ProcessBuilder(cmd);
            pb.redirectErrorStream(true);
            pb.redirectOutput(outFile); // file, not pipe: a full pipe buffer would block the child process
            Process proc = pb.start();
            if (!proc.waitFor(timeoutSec, TimeUnit.SECONDS)) {
                proc.destroyForcibly();
                logSQLError(oracleConnection, 0, logViewCode, "Ora2SrCompiler timed out after " + timeoutSec + "s");
                LOGGER.warn("Ora2SrCompiler timed out for {}", logViewCode);
                return -1;
            }
            String out = new String(Files.readAllBytes(outFile.toPath()), StandardCharsets.UTF_8).trim();
            int exit = proc.exitValue();
            String tail = out.length() > 1900 ? out.substring(out.length() - 1900) : out;
            if (exit == 0) {
                LOGGER.info("Ora2SrCompiler {} VERIFIED: {}", logViewCode, tail);
            } else {
                // SQL_ERROR_LOG.ERROR_MESSAGE is VARCHAR2(2000)
                logSQLError(oracleConnection, 0, logViewCode, "Ora2SrCompiler exit=" + exit + ": " + tail);
                LOGGER.warn("Ora2SrCompiler {} not verified (exit {}): {}", logViewCode, exit, tail);
            }
            return exit;
        } catch (Exception e) {
            logSQLError(oracleConnection, 0, logViewCode, "Ora2SrCompiler invocation error: " + e.getMessage());
            LOGGER.error("Ora2SrCompiler invocation error for {}", logViewCode, e);
            return -1;
        } finally {
            if (outFileOrNull == null) {
                deleteQuietly(outFile);
            }
        }
    }

    // TUANPT THEM MAN HINH PRIORITY
    public static void updateFlagPriority(Connection oracleConnection, Connection singlestoreConnection, String viewCode, ViewCodePriorityInfo vpInfo)
            throws SQLException {

        ResultSet resultCheckView = null;
        StopWatch watch = new StopWatch();
        watch.start();
        LOGGER.info("Start update priority of view '{}' to SingleStore", viewCode);

        try {
            String checkSuccessViewQuery = "SELECT COUNT(*) FROM TBL_SUCCESS_SQL_LOG WHERE VIEWCODE = ?";
            try (PreparedStatement checkSuccessView = singlestoreConnection.prepareStatement(checkSuccessViewQuery)) {
                checkSuccessView.setString(1, vpInfo.viewCode);
                resultCheckView = checkSuccessView.executeQuery();
                if (resultCheckView.next() && resultCheckView.getInt(1) > 0) {
                    String updateLogQuery = "UPDATE TBL_SUCCESS_SQL_LOG SET FLAG_INSERT_DATA_TBLGEN=?, PRIORITY=?, FLAG_CHANGE_COL = ? " +
                            "WHERE VIEWCODE=?";
                    try (PreparedStatement updateLogStmt = singlestoreConnection.prepareStatement(updateLogQuery)) {
                        updateLogStmt.setInt(1, vpInfo.flagInsert);
                        updateLogStmt.setInt(2, vpInfo.priority);
                        updateLogStmt.setInt(3, vpInfo.flagChangeCol);
                        updateLogStmt.setString(4, vpInfo.viewCode);
                        updateLogStmt.executeUpdate();
                        LOGGER.debug("UPDATE TBL_SUCCESS_SQL_LOG PRIORITY FOR VIEW_CODE {} SUCCESS !!!!!", vpInfo.viewCode);

                        // Update SS thanh cong thi update log tren Oracle TBL_CONVERTED_SS001
                        String updateQuery = "UPDATE TBL_CONVERTED_SS001 SET FLAG_INSERT_DATA_TBLGEN = ? , PRIORITY = ? , FLAG_CHANGE_COL = ? " +
                                "WHERE VIEW_CODE=?";
                        try (PreparedStatement updateStmt = oracleConnection.prepareStatement(updateQuery)) {
                            updateStmt.setInt(1, vpInfo.flagInsert);
                            updateStmt.setInt(2, vpInfo.priority);
                            updateStmt.setInt(3, vpInfo.flagChangeCol);
                            updateStmt.setString(4, vpInfo.viewCode);
                            updateStmt.executeUpdate();
                            LOGGER.debug("UPDATE TBL_CONVERTED_SS001 PRIORITY FOR VIEW_CODE {} SUCCESS !!!!!", vpInfo.viewCode);
                        } catch (SQLException e) {
                            throw new SQLException("Error update priority for view_code: " + vpInfo.viewCode);
                        }

                        // Update SS thanh cong thi update log tren Oracle PARGEN_AUTO_VIEW_REGISTRY001
                        String updatePargenQuery = "UPDATE PARGEN_AUTO_VIEW_REGISTRY001 SET FLAG_CHANGE_COL = ? " +
                                "WHERE VIEW_CODE=?";
                        try (PreparedStatement updatePargenStmt = oracleConnection.prepareStatement(updatePargenQuery)) {
                            updatePargenStmt.setInt(1, vpInfo.flagChangeCol);
                            updatePargenStmt.setString(2, vpInfo.viewCode);
                            updatePargenStmt.executeUpdate();
                            LOGGER.debug("UPDATE PARGEN_AUTO_VIEW_REGISTRY001 PRIORITY FOR VIEW_CODE {} SUCCESS !!!!!", vpInfo.viewCode);
                        } catch (SQLException e) {
                            throw new SQLException("Error update priority for view_code: " + vpInfo.viewCode);
                        }
                    } catch (SQLException e) {
                        throw new SQLException("Error update priority for view_code: " + vpInfo.viewCode);
                    }

                }
            } catch (SQLException e) {
                throw new SQLException("Error update priority for view_code:" + vpInfo.viewCode);
            }
        } catch (Exception e) {
            // logSQLError(oracleConnection, 0, vpInfo.viewCode, e.getMessage());
            LOGGER.error("Error processing convert view to SingleStore for view code: {}, message: {} ", vpInfo.viewCode, e.getMessage());
        } finally {
            watch.stop();
            LOGGER.info("Finished processing view '{}'. Total time: {}s", viewCode, watch.getTime(TimeUnit.SECONDS));
            closeQuietly(resultCheckView);
        }
    }

    /////////////
    ///
    public static void processRunViewsToSS(Connection oracleConnection, Connection singlestoreConnection, String viewCode)
            throws SQLException {
        StopWatch watch = new StopWatch();
        watch.start();
        LOGGER.info("Start processing view '{}' from Oracle to SingleStore", viewCode);
        ResultSet resultCheckView = null;
        PreparedStatement viewGenStatement = null;
        ResultSet viewGenRs = null;
        PreparedStatement insertStmt = null;

        try {
            String query = "SELECT ID, MYLEVEL, VIEW_CODE,NAME_TABLE,CREATE_TABLE_SQL,FINAL_SQL_CODE, SQL_SINGLESTORE " +
                    "FROM VW_TBL_CONVERTED_SS001 " +
//            "FROM TBL_CONVERTED_SS001 " +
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

                        LOGGER.info("Executing viewCode='{}', MYLEVEL={}, SQL CREATE VIEW ={}", viewCode, myLevelMin, sqlCommand);

                        boolean isSelectStatement = sqlCommand != null && sqlCommand.toLowerCase().contains("select");

                        if (isSelectStatement) {
//                          //  ------------------- OLD
//                            String dropViewQuery = "DROP VIEW IF EXISTS " + viewCode;
//                            try (Statement dropViewStmt = singlestoreConnection.createStatement()) {
//                                dropViewStmt.execute(dropViewQuery);
//                                LOGGER.info("Dropped existing view '{}'", viewCode);
//                            }
//
//                            String createViewQuery = "CREATE VIEW " + viewCode + " AS " + sqlCommand;
//                            try (Statement createViewStmt = singlestoreConnection.createStatement()) {
//                                createViewStmt.execute(createViewQuery);
                            //----------------- OLD-END

                            //  ------------------- NEW
                            String checkQuery = "SELECT * FROM ( " + sqlCommand + " ) AS _chk WHERE 1 = 0";
                            try (Statement checkViewStmt = singlestoreConnection.createStatement()) {
                                checkViewStmt.execute(checkQuery);
                                //  ------------------- NEW-END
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

