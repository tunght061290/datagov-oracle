package vnpt.coe.bigdata.service.function;

import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.json.JSONObject;
import vnpt.coe.bigdata.database.ConnPoolHikari;
import vnpt.coe.bigdata.database.ClsJavaJdbc;
import vnpt.coe.bigdata.model.ActionRequest;
import vnpt.coe.bigdata.model.TableDataResult;
import vnpt.coe.bigdata.util.CommonUtil;

import java.sql.*;
import java.util.*;
import java.util.stream.Collectors;

public class SyncParTbStaticAllCodeOraToSS {
    private static final String TABLE_NAME = "PARTB_STATIC_ALLCODES_PRO";
    private static final String VIEWS_TABLE_NAME = "ALLTB_CODE2VARCHAR001_ORG";
    private static final String UNIQUE_COLUMN = "LOV_CODE";
    private static final int BATCH_SIZE = 50;
    private final static Logger LOGGER = LogManager.getLogger(SyncParTbStaticAllCodeOraToSS.class);


    public static boolean isSyncParTbStaticAllCodes(String mainDataString) {
        try {
            JSONObject mainData = new JSONObject(mainDataString);

            String tableName = mainData.getJSONObject("UserData").getString("TableName");

            String action = mainData.getJSONObject("UserData").getString("MyAction");

            return action.equals("UPDATE") && tableName.equals(TABLE_NAME);
        } catch (Exception e) {
            LOGGER.error("Error get isSyncParTbStaticAllCodes: {}", e.getMessage());
            return false;
        }
    }

    public void processSyncParTbStaticAllCodeSS(String mainDataString) {
        try {
            JSONObject mainData = new JSONObject(mainDataString);
            HashSet<String> lovCodes = new HashSet<>(getNewLovCode(mainData));
            lovCodes.addAll(getUpdatedLovCode(mainData));
            if(!lovCodes.isEmpty()) {
                syncToSingleStore();
                syncToSingleStoreAfterConfig(lovCodes);
            }

        } catch (Exception e){
            LOGGER.error("Sync TBStaticAllCode to SS error: {}", e.getMessage());
        }
    }

    private void syncToSingleStoreAfterConfig(HashSet<String> lovCodes) {
        List<Map<String, Object>> views;

        List<String> validParams = lovCodes.stream()
                .filter(SyncParTbStaticAllCodeOraToSS::isValidLovCode).toList();
        LOGGER.info("Sync view with valid lov_code {}", validParams);

        String regex = String.join("|", validParams);

        String sql = "SELECT A.PURPOSE_CODE,A.VIEW_CODE, A.MYCODE, A.FINAL_SQL_CODE_ORACLE_ORG AS MYVALUE " +
                "FROM VWPAR_AUTO_VIEW_REGISTRY001 A WHERE REGEXP_LIKE(A.FINAL_SQL_CODE_ORACLE_ORG, ?, 'i') and A.VIEW_STATUS='Y'";
        TableDataResult tableDataResult;

        try (Connection connection = ConnPoolHikari.getOracleConn();
             PreparedStatement preparedStatement = connection.prepareStatement(sql)) {
            preparedStatement.setString(1, regex);
            tableDataResult = CommonUtil.getTableDataWithColumns(preparedStatement);
        } catch (Exception e) {
            LOGGER.error("Error get views to sync {} ", e.getMessage(), e);
            return;
        }

        if (tableDataResult.getRows().isEmpty()) {
            return;
        }
        List<Map<String, Object>> rows = tableDataResult.getRows();

        // ROW is in table ALLTB_CODE2VARCHAR001_ORG
        Set<String> viewYs = rows.stream().
                map(it -> it.get("VIEW_CODE").toString())
                .collect(Collectors.toSet());
        LOGGER.info("Process for views: {}", viewYs);
        if (ConnPoolHikari.isStarRocks()) {
            // StarRocks: recompile each affected view from its @@VAR@@ template with the new values
            // (Ora2SrCompiler binds PARTB_STATIC_ALLCODES_PRO at compile time and re-verifies G1/G2).
            // The SingleStore regex path below (PR_CONVERT_SS001_DYNAMIC / pr_transform_query) does not apply.
            // One Python process for all affected views (catalog and variables are loaded once).
            List<String> notVerified = new ArrayList<>(viewYs);
            try (Connection oraConn = ConnPoolHikari.getOracleConn()) {
                notVerified = vnpt.coe.bigdata.service.ExecuteSqlTree001.recompileViewsForStarRocks(oraConn, viewYs);
            } catch (Exception e) {
                LOGGER.error("Error recompiling dynamic var views via Ora2SrCompiler: {}", e.getMessage(), e);
            }
            if (!notVerified.isEmpty()) {
                LOGGER.error("Views NOT re-verified after dynamic variable change (they will not run until fixed): {}", notVerified);
            }
            return;
        }
        views = genSqlReplacedTBGen(viewYs);
        try {
            List<String> viewCodes = new ArrayList<>();
            for (Map<String, Object> view : views) {
                String viewCode = (String) view.get("VIEW_CODE");
                viewCodes.add(viewCode);
            }

            if (!views.isEmpty()) {
                boolean resultTransform = callTransformQueryProcedureBatch(views);

                if (resultTransform) {
                    List<Map<String, Object>> finalResultTransform = getResultAfterTransformSS(viewCodes);

                    if (!finalResultTransform.isEmpty()) {
                        String updateLogQuery = "UPDATE TBL_SUCCESS_SQL_LOG SET FLAG_REPLACE_GENVIEW= 0, FLAG_INSERT_DATA_TBLGEN= 0, STATUS=1, SQL_SINGLESTORE = ?,  EXECUTE_AT=NOW() " +
                                "WHERE VIEWCODE= ?";
                        try (Connection connection = ConnPoolHikari.getSingleStoreConnRoot();
                             PreparedStatement updateLogStmt = connection.prepareStatement(updateLogQuery)) {
                            int count = 0;
                            for (Map<String, Object> row : finalResultTransform) {
                                String viewCode = row.get("VIEW_NAME").toString();
                                LOGGER.info("Check update view name: {}", viewCode);
                                try {
                                    String sqlCommand = row.get("INSERT_SQL").toString();

                                    updateLogStmt.setString(1, sqlCommand);
                                    updateLogStmt.setString(2, viewCode);
                                    updateLogStmt.addBatch();
                                } catch (Exception e){
                                    LOGGER.error("Error process get final result transform log view_code: {}", viewCode);
                                }

                                count++;
                                if (count % BATCH_SIZE == 0) {
                                    updateLogStmt.executeBatch();
                                }
                                updateLogStmt.executeUpdate();
                            }
                            if (count % BATCH_SIZE != 0) {
                                updateLogStmt.executeBatch();
                            }
                        } catch (Exception e){
                            LOGGER.error("=======> Error update tbl_success_sql log to single store {}", e.getMessage(), e);
                        }
                    }
                }
            }
        } catch (Exception e) {
            LOGGER.error("=======> Error sync view to single store {}", e.getMessage(), e);
        }
    }
    public List<Map<String, Object>> getResultAfterTransformSS(List<String> codes) {
        List<Map<String, Object>> rows = new ArrayList<>();

        String inClause = codes.stream()
                .map(id -> "?")
                .collect(Collectors.joining(","));
        String sql = String.format("SELECT t.* FROM TABLE_TRANSFORM_LOG t JOIN ( SELECT VIEW_NAME, MAX(END_TIME) " +
                        "AS max_end_time FROM TABLE_TRANSFORM_LOG WHERE ERROR = 'SUCCESS' AND VIEW_NAME IN (%s) " +
                        "GROUP BY VIEW_NAME ) latest ON t.VIEW_NAME = latest.VIEW_NAME AND t.END_TIME = latest.max_end_time " +
                        "WHERE t.ERROR = 'SUCCESS'",
                inClause);

        try (
                Connection connection = ConnPoolHikari.getSingleStoreConnRoot();
                PreparedStatement stmt = connection.prepareStatement(sql)) {
            int index = 1;
            for (String view : codes) {
                stmt.setString(index++, view);
            }
            extractRows(rows, stmt);
        } catch (Exception e) {
            LOGGER.error("Error get view success from single store {}", e.getMessage(), e);
        }
        return rows;
    }

    private void extractRows(List<Map<String, Object>> rows, PreparedStatement preparedStatement) throws SQLException {
        try (ResultSet rs = preparedStatement.executeQuery()) {
            ResultSetMetaData meta = rs.getMetaData();
            int columnCount = meta.getColumnCount();
            while (rs.next()) {
                Map<String, Object> row = new HashMap<>();
                for (int i = 1; i <= columnCount; i++) {
                    row.put(meta.getColumnName(i), rs.getObject(i));
                }
                rows.add(row);
            }
        }
    }


    private boolean callTransformQueryProcedureBatch(List<Map<String, Object>> views) {
        if (ConnPoolHikari.isStarRocks()) {
            LOGGER.info("Skipping pr_transform_query stored procedure call on StarRocks.");
            return true;
        }
        String sql = "{ CALL pr_transform_query(?, ?) }";

        try (Connection conn = ConnPoolHikari.getSingleStoreConnRoot();
             CallableStatement stmt = conn.prepareCall(sql)) {

            for (Map<String, Object> view : views) {
                String viewName = view.get("VIEW_CODE").toString();
                try {
                    String originalQuery = view.get("MYVALUE").toString();
                    stmt.setString(1, viewName);
                    stmt.setString(2, originalQuery);
                    stmt.execute();
//                    LOGGER.info("Executed procedure for view: {}", viewName);
                } catch (Exception e){
                    LOGGER.error("Error executing stored procedure PR_transform_query for view: {} \n {}", viewName, e.getMessage());
                }

            }
            return true;
        } catch (Exception e) {
            LOGGER.error("Error executing stored procedure PR_transform_query : {}", e.getMessage(), e);
            return false;
        }
    }

    private Set<String> getExistingViewCodesInALLTBORG(Set<String> views) {
        Set<String> viewCodes = new HashSet<>();

        String inClause = views.stream()
                .map(id -> "?")
                .collect(Collectors.joining(","));
        String sql = String.format("SELECT VIEW_CODE FROM  %s WHERE VIEW_CODE in (%S)", VIEWS_TABLE_NAME, inClause);

        try (Connection conn = ConnPoolHikari.getSingleStoreConnRoot();
             PreparedStatement stmt = conn.prepareStatement(sql)) {
            int index = 1;
            for (String id : views) {
                stmt.setString(index++, id);
            }
            try (ResultSet rs = stmt.executeQuery()) {
                while (rs.next()) {
                    viewCodes.add(rs.getString("VIEW_CODE"));
                }
            }
        } catch (Exception e) {
            LOGGER.error("Error getting existing view code from single store {}", e.getMessage(), e);
        }

        return viewCodes;
    }

    private List<Map<String, Object>> genSqlReplacedTBGen(Set<String> viewYs) {
        List<Map<String, Object>> viewCode2SqlReplaced = new ArrayList<>();
        //2. call PR_CONVERT_SS001_DYNAMIC('VIEW_CODE') để convert lệnh từ Ora sang SS trên Oracle

        // Run preprocessing procedures
        // PR_CONVERT_SS001_DYNAMIC vẫn chứa các biến @@
//        LOGGER.info("Start to execute PR_CONVERT_SS001_DYNAMIC: {}", viewYs.toString());
        try (Connection connection = ConnPoolHikari.getOracleConn();
             CallableStatement stmt = connection.prepareCall("{ call PR_CONVERT_SS001_DYNAMIC(?) }")) {
            for (String viewCode: viewYs) {
                try {
                    stmt.setString(1, viewCode);
                    stmt.executeUpdate();
                } catch (Exception e){
                    LOGGER.error("Error execute PR_CONVERT_SS001_DYNAMIC for viewCodes: {} ", viewCode);
                }
//                LOGGER.info("==================> Executed procedure for view: {}", viewCode);
            }
        } catch (Exception e) {
            LOGGER.error("Error execute PR_CONVERT_SS001_DYNAMIC: {} ", e.getMessage(), e);
            throw new RuntimeException("Error execute PR_CONVERT_SS001_DYNAMIC: " + e.getMessage(), e);
        }

        //3. call PR_REPLACE_TBGEN_ONE('VIEW_CODE',v_tbgen OUT VARCHAR2, v_sql_replaced OUT CLOB) để replace view con thành bảng TBENGEN trên Oracle
//        LOGGER.info("Start to execute PR_REPLACE_TBGEN_ONE: {}", viewYs.toString());

        try (Connection connection = ConnPoolHikari.getOracleConn();
             CallableStatement stmt = connection.prepareCall("{ call PR_REPLACE_TBGEN_ONE(?, ?, ?) }")) {
            for (String viewCode : viewYs) {
                try {
                    stmt.setString(1, viewCode);
                    stmt.registerOutParameter(2, Types.VARCHAR);
                    stmt.registerOutParameter(3, Types.CLOB);

                    stmt.execute();
                    Clob clob = stmt.getClob(3);
                    String replacedSql = ClsJavaJdbc.convertClobToString(clob);
                    String myCode = stmt.getString(2);
                    Map<String, Object> map = new HashMap<>();
                    map.put("VIEW_CODE", viewCode);
                    map.put("MYVALUE", replacedSql);
                    map.put("MYCODE", myCode);
                    viewCode2SqlReplaced.add(map);
                } catch (Exception e){
                    LOGGER.error("Error execute PR_REPLACE_TBGEN_ONE for viewCodes: {} ", viewCode);
                }
//                LOGGER.info("view_code: {} - sql_replace: {} - my_code: {}", viewCode, replacedSql, myCode);
            }

        } catch (Exception e) {
            LOGGER.error("Error execute PR_REPLACE_TBGEN_ONE: {} ", e.getMessage(), e);
            throw new RuntimeException("Error executePR_REPLACE_TBGEN_ONE: " + e.getMessage(), e);
        }

        return viewCode2SqlReplaced;
    }

    private List<String> getNewLovCode(JSONObject mainData) {
        List<String> lovCodes = new ArrayList<>();
        try {
            JSONObject insertObject = mainData
                    .getJSONArray("ActionArray")
                    .getJSONObject(0)
                    .getJSONObject("INSERT");
            List<String> columnNames = getColumnNames();
            for(int i = 1; i <= insertObject.length(); i++){
                try {
                    JSONObject data = insertObject.getJSONObject(String.valueOf(i)).getJSONObject("Data");
                    for(int j = 0; j < columnNames.size(); j++){
                        if(columnNames.get(j).equals(UNIQUE_COLUMN)){
                            String lovCode = data.optString(String.valueOf(j+1), null);
                            if(lovCode != null){
                                lovCodes.add(lovCode);
                            }
                        }
                    }
                } catch (Exception e) {
                    LOGGER.error("Get row insert failed: {} - Message: {}", insertObject, e.getMessage());
                }
            }
        }catch (Exception e){
            LOGGER.error("Error get insert rows from ParTbStaticAllCodes: {} ", e.getMessage());
        }
        return lovCodes;
    }
    private List<String> getUpdatedLovCode(JSONObject mainData) {
        List<String> lovCodes = new ArrayList<>();
        List<String> updatedIds = CommonUtil.extractRowIdsFromJson(mainData, ActionRequest.UPDATE);
        if(!updatedIds.isEmpty()){
            String placeholders = String.join(",", Collections.nCopies(updatedIds.size(), "?"));

            String sql = String.format("SELECT * FROM %s WHERE ROWID IN (", TABLE_NAME) + placeholders + ") " +
                    "and PURPOSE_CODE = 'DYNAMIC_SYSTEMVAR'";

//            LOGGER.info("======== sql {}", sql);

            try (Connection connection = ConnPoolHikari.getOracleConn()) {
                try (PreparedStatement preparedStatement = connection.prepareStatement(sql)) {
                    for (int i = 0; i < updatedIds.size(); i++) {
                        preparedStatement.setString(i + 1, updatedIds.get(i));
                    }
                    try (ResultSet rs = preparedStatement.executeQuery()) {
                        while (rs.next()) {
                            lovCodes.add(rs.getString(UNIQUE_COLUMN));
                        }
                    }
                }
            } catch (Exception e) {
                LOGGER.error("Error get rows from ParTbStaticAllCodes with rowID {} ", updatedIds, e);
            }
        }
        return lovCodes;
    }

    private void syncToSingleStore(){
        Connection ssConn = null;
        try {
            ssConn = ConnPoolHikari.getSingleStoreConnRoot();
            if (!ConnPoolHikari.isStarRocks()) {
                ssConn.setAutoCommit(false);
            }
            List<String> columns = new ArrayList<>();
            List<Map<String, Object>> rows = getRowsFromOra(columns);

            String truncateSql = String.format("TRUNCATE TABLE %s", TABLE_NAME);
            Statement stmt = ssConn.createStatement();
            stmt.execute(truncateSql);

            String insertSql = genInsertSql(columns);

            PreparedStatement ps = ssConn.prepareStatement(insertSql);
            int count = 0;
            LOGGER.info("Parameter: {}", rows.toString());
            for(Map<String, Object> row: rows){
                count++;
                for(int i = 0; i < columns.size(); i++){
                    ps.setObject(i+1, row.get(columns.get(i)));
                }
                ps.addBatch();
                if(count % BATCH_SIZE == 0){
                    ps.executeBatch();
                }
            }
            if(count % BATCH_SIZE != 0){
                ps.executeBatch();
            }
            if (!ConnPoolHikari.isStarRocks()) {
                ssConn.commit();
            }

            callTransformTBLAllCodesProcedure();
        } catch (Exception e) {
            e.printStackTrace();
            LOGGER.error("Sync to Single Store failed: {}", e.getMessage());
            try {
                if (ssConn != null && !ConnPoolHikari.isStarRocks()) ssConn.rollback();
            } catch (Exception rbEx) {
                LOGGER.error("====================> Rollback failed: {}", rbEx.getMessage(), rbEx);
            }
        } finally {
            try {
                if(ssConn != null){
                    ssConn.close();
                }
            } catch (Exception ignore){

            }
        }
    }

    private String genInsertSql(List<String> columns){
        String columnNames = String.join(", ", columns);
        String placeholders = columns.stream().map(col -> "?").collect(Collectors.joining(", "));
        return  String.format("INSERT INTO %s (%s) VALUES (%s)",
                TABLE_NAME, columnNames, placeholders);
    }

    private List<Map<String, Object>> getRowsFromOra(List<String> columns) {
        List<Map<String, Object>> rows = new ArrayList<>();
        String sql = String.format("SELECT * FROM %s WHERE PURPOSE_CODE = 'DYNAMIC_SYSTEMVAR'", TABLE_NAME);
        try(Connection connection = ConnPoolHikari.getOracleConn();
            PreparedStatement ps = connection.prepareStatement(sql)){
            ResultSet rs = ps.executeQuery();
            ResultSetMetaData metaData = rs.getMetaData();
            int columnCount = metaData.getColumnCount();
            for(int i = 1; i <= columnCount; i++) {
                columns.add(metaData.getColumnName(i));
            }
            while (rs.next()){
                Map<String, Object> row = new HashMap<>();
                for(String column: columns){
                    Object value = rs.getObject(column);
                    if (value instanceof oracle.sql.TIMESTAMP) {
                        value = ((oracle.sql.TIMESTAMP) value).timestampValue();
                    }
                    row.put(column, value);
                }
                rows.add(row);
            }
        } catch (Exception e){
            LOGGER.error("Get row from Ora failed: {}", e.getMessage());
        }
        return rows;
    }


    private void callTransformTBLAllCodesProcedure() {
        if (ConnPoolHikari.isStarRocks()) {
            LOGGER.info("Skipping PR_TRANSFROM_TBL_ALLCCODES stored procedure call on StarRocks.");
            return;
        }
        String procedureCall = "{CALL PR_TRANSFROM_TBL_ALLCCODES()}";

        try (Connection conn = ConnPoolHikari.getSingleStoreConnRoot();
             CallableStatement stmt = conn.prepareCall(procedureCall)) {
            stmt.execute();
            LOGGER.info("Stored procedure PR_TRANSFROM_TBL_ALLCCODES executed successfully.");
        } catch (Exception e) {
            LOGGER.error("Error executing stored procedure PR_TRANSFROM_TBL_ALLCCODES : {}", e.getMessage(), e);
        }
    }
    private List<String> getColumnNames() {
        List<String> columns = new ArrayList<>();
        String sql = String.format("SELECT * FROM %s", TABLE_NAME);
        try (Connection connection = ConnPoolHikari.getOracleConn();
             PreparedStatement preparedStatement = connection.prepareStatement(sql)) {
            ResultSetMetaData meta= preparedStatement.getMetaData();
            int columnCount = meta.getColumnCount();
            for(int i = 1; i <= columnCount; i++) {
                columns.add(meta.getColumnName(i));
            }
        } catch (Exception e) {
            LOGGER.error("Can not get meta data from table: {}", TABLE_NAME);
        }
        return columns;
    }
    public static boolean isValidLovCode(String input) {
        if (input == null) return false;
        return input.matches("^@@.*?@@$");
    }

}

