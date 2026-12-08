package vnpt.coe.bigdata.database;

import oracle.jdbc.OracleTypes;
import org.apache.commons.lang3.time.StopWatch;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import vnpt.coe.bigdata.model.TextArr2File;
import vnpt.coe.bigdata.model.ViewCodePriorityInfo;
import vnpt.coe.bigdata.service.ExecuteSqlTree001;
import vnpt.coe.bigdata.service.function.SyncParTbStaticAllCodeOraToSS;
import vnpt.coe.bigdata.util.CommonUtil;
import vnpt.coe.bigdata.util.clsJavaExcel;

import java.io.*;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.sql.*;
import java.text.SimpleDateFormat;
import java.util.*;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;


public class ClsJavaJdbc {
    private String timeStamp = "";
    public String CSVDir = "C:/TEMP";
    public String gLogFile = "Query2Excel.log";
    public String FlagExcelExport = "Y";
    public long Log_Limit = 1000000;
    public int CSVMin = 1;
    public int RPTMax = 100;
    public int StrBuildMax = 400;
    public long Lob_limit = 50000000;
    public String gUser = "";
    public int FetchSize = 0;
    public int gExcelRecLimit = 300000;
    public String gExcelDir = "C:/TEMP";
    public String gExcelDefaultFile = "StdExcelExp";
    public String gDefaultExcelSQL = "SELECT 1 MYNUM FROM DUAL";
    public int gHardFileLimit = 100;
    protected String url = null;
    public String gCursor_Option = "N";
    public String gZip_Option = "N";
    public String gMsgLog;
    public int gMaxLogLength = 2000000;
    public int gUploadLineSize = 10000;


    public int gConnectionMax = 10;

    public int gFormatRecLimit = 200000;
    public int gRedisCache = 1000000;
    public String gFormatTemplate = "HTMLTemplate001.html";
    public String gFormatDir = "C:/TEMP";
    public String gRedisUrl = "localhost";
    public int gRedisPort = 6379;
    public String gFormatDefaultFile = "";

    // Cấu hình Notification (Lấy từ ParamJdbc.properties)
    public static String gSmtpHost = "smtp.gmail.com";
    public static String gSmtpPort = "587";
    public static String gSmtpUser = "";
    public static String gSmtpPassword = "";
    public static String gTelegramBotToken = "";
    public static String gViberAuthToken = "";
    public static String gGmailApiAccessToken = "";
    //Sonvh ~ 20260705 ~ API dong bo phan quyen theo role
    public static String gSyncRoleApiUrl   = "";
    public static String gSyncRoleApiToken = "";

    public static String ssSchemaRaw = "";
    public static String ssSchemaTbgen = "";

    public static ConnectionPool gPool;
    //public static ConnectionPool gPoolSS;
    //public static ConnectionPool gPoolSSPro;
    public static boolean isCheckConnSS = true;
    private static final Logger LOGGER = LogManager.getLogger(ClsJavaJdbc.class);
    private static final String APPLY_VIEW_RLS_UNSUPPORTED_SQL_MSG =
            "Cú pháp SQL này hiện chưa được hỗ trợ áp dụng phân quyền dữ liệu tự động. "
                    + "Vui lòng liên hệ quản trị viên để được hỗ trợ.";
    private static final String APPLY_VIEW_RLS_DEFAULT_FILTER_TYPE = "DEPT_CODE";
    private static final String APPLY_VIEW_RLS_DEFAULT_VALUE_TYPE = "VARCHAR2";
    public void fnStartPool() throws Exception {

        try {

            Properties properties = getPropertiesFromClasspath("ParamJdbc.properties");

            gLogFile = properties.getProperty("LogFile");
            gFormatDefaultFile = properties.getProperty("FormatDefaultFile");
            gExcelDefaultFile = properties.getProperty("ExcelDefaultFile");
            gDefaultExcelSQL = properties.getProperty("DefaultExcelSQL");

            gCursor_Option = properties.getProperty("Cursor_Option");
            gZip_Option = properties.getProperty("Zip_Option");
            gMaxLogLength = Integer.parseInt(properties.getProperty("MaxLogLength"));
            gHardFileLimit = Integer.parseInt(properties.getProperty("HardFileLimit"));
            gExcelRecLimit = Integer.parseInt(properties.getProperty("ExcelRecLimit"));

            gFormatRecLimit = Integer.parseInt(properties.getProperty("FormatRecLimit"));
            gUploadLineSize = Integer.parseInt(properties.getProperty("UploadLineSize"));
            gRedisCache = Integer.parseInt(properties.getProperty("RedisCache"));
            gFormatTemplate = properties.getProperty("FormatTemplate");
            gFormatTemplate = gFormatTemplate.trim();
            gFormatDir = properties.getProperty("FormatDir");
            gFormatDir = gFormatDir.trim();
            gRedisUrl = properties.getProperty("RedisUrl");
            gRedisUrl = gRedisUrl.trim();
            gRedisPort = Integer.parseInt(properties.getProperty("RedisPort"));
            // 20261120: an isolated staging JVM points at its own Redis (-Ddatagov.redis.port=6380)
            gRedisUrl = System.getProperty("datagov.redis.host", gRedisUrl);
            gRedisPort = Integer.getInteger("datagov.redis.port", gRedisPort);
            gConnectionMax = Integer.parseInt(properties.getProperty("ConnectionMax"));


            gExcelDir = properties.getProperty("ExcelDir");
            gExcelDir = gExcelDir.trim();
            CSVMin = Integer.parseInt(properties.getProperty("CSVMin"));


            RPTMax = Integer.parseInt(properties.getProperty("RPTMax"));
            FetchSize = Integer.parseInt(properties.getProperty("FetchSize"));
            if (FetchSize <= 0) {
                FetchSize = Integer.MIN_VALUE;
            }
            Lob_limit = Long.parseLong(properties.getProperty("LOBLimit"));
            FlagExcelExport = properties.getProperty("FlagExcelExport");

            // Load cấu hình Notification
            gSmtpHost = properties.getProperty("SMTP_HOST", "smtp.gmail.com");
            gSmtpPort = properties.getProperty("SMTP_PORT", "587");
            gSmtpUser = properties.getProperty("SMTP_USER", "");
            gSmtpPassword = properties.getProperty("SMTP_PASSWORD", "");
            gTelegramBotToken = properties.getProperty("TelegramBotToken", "");
            gViberAuthToken = properties.getProperty("ViberAuthToken", "");
            gGmailApiAccessToken = properties.getProperty("GmailApiToken", "");
            //Sonvh ~ 20260705 ~ API dong bo phan quyen
            gSyncRoleApiUrl   = properties.getProperty("SyncRoleApiUrl",   "");
            gSyncRoleApiToken = properties.getProperty("SyncRoleApiToken", "");

            // Load cấu hình schema SS
            ssSchemaRaw = properties.getProperty("ss_schema_raw", "vnptraw_daily");
            ssSchemaTbgen = properties.getProperty("ss_schema_tbgen", "vnptraw_daily");

            try (Connection connOrcl = ConnPoolHikari.getOracleConn()) {
                if (connOrcl != null) {
                    LOGGER.info("fnStartPool()~ oracle connected! ~ ok!!!");
                }
            } catch (Exception e) {
                LOGGER.error("fnStartPool() ~ Can't connect ORCL! ~ fail!!!");
            }

            try (Connection connSS = ConnPoolHikari.getSingleStoreConn()) {
                if (connSS != null) {
                    LOGGER.info("fnStartPool()~ Singlestore connected!");
                }
            } catch (Exception e) {
                isCheckConnSS = false;
                LOGGER.error("fnStartPool() ~ Can't connect SingleStore! ~ fail!!!");
            }

        } catch (Exception e) {
            LOGGER.error("fnStartPool() ~ ex : ", e);
            throw e;
        }
    }

    public ClsJavaJdbc() throws Exception {
        LOGGER.info("clsJavaJdbc:start:");
    }

    public String fnGetDefaultConnection() throws Exception {
        String l_return = "";
        //Connection connection = null;
        LOGGER.info("fnGetDefaultConnection:before getDataSource:");
        try (Connection conn = ConnPoolHikari.getOracleConn()) {
            if (isCheckConnSS) {
                try (Connection connectionSS = ConnPoolHikari.getSingleStoreConn()) {
                    if (connectionSS == null) {
                        l_return = "Cannot connect to SingleStore Database";
                    }
                } catch (Exception e) {
                    System.err.println("fnGetDefaultConnection, Can't connect SingleStore!");
                }
            }
            if (conn == null) {
                l_return = "Cannot connect to Oracle Database";
            }
        } catch (Exception e) {
            LOGGER.error("fnGetDefaultConnection:Error {}", e.getMessage(), e);
            l_return = "Cannot connect to the Database: Invalid password!";
        }
        LOGGER.info("fnGetDefaultConnection:after getDataSource:");

        return l_return;
    }

    public String fnGetConnection(String pPwd) throws Exception {
        String l_return = "";
        LOGGER.info("fnGetConnection:before getDataSource:");
        // Connection connection = null;
        try {
            Connection connection = ConnPoolHikari.getOracleConn();
            if (isCheckConnSS) {
                try (
                        Connection connectionSS = ConnPoolHikari.getSingleStoreConn()) {
                } catch (Exception e) {
                    System.err.println("fnGetConnection, Can't connect SingleStore!");
                }
            }
        } catch (Exception e) {
            LOGGER.error("fnGetConnection:Error {}", e.getMessage(), e);
            l_return = "Cannot connect to the Database: Invalid password!";
        }
        LOGGER.info("fnGetConnection:after getDataSource:");

        return l_return;
    }

    public Properties getPropertiesFromClasspath(String propFileName)
            throws IOException {
        return CommonUtil.getPropertiesFromClasspath(propFileName);
    }


    public ResultSet performTable(String pTable) throws Exception {
        Statement stmt = null;
        ResultSet pRs = null;
        Connection connection = null;
        try {
            String l_query = "SELECT * FROM " + pTable;
            stmt = connection.createStatement(ResultSet.TYPE_FORWARD_ONLY, ResultSet.CONCUR_READ_ONLY);
            stmt.setFetchSize(FetchSize);
            pRs = stmt.executeQuery(l_query);

            return pRs;
        } catch (Exception e) {
            LOGGER.error(e);
            throw e;

        }

    }

    public ResultSet performQuery(String pQuery) throws Exception {
        Statement stmt = null;
        ResultSet pRs = null;
        Connection connection = null;
        try {
            // Get the fetch size of a statement
            stmt = connection.createStatement(ResultSet.TYPE_FORWARD_ONLY, ResultSet.CONCUR_READ_ONLY);
            stmt.setFetchSize(FetchSize);
            //fnLog("Going to call query:"+pQuery);
            pRs = stmt.executeQuery(pQuery);

            return pRs;
        } catch (Exception e) {
            LOGGER.error(e);
            throw e;

        }

    }

    public void setClobAsString(CallableStatement ps, int paramIndex, String content)
            throws SQLException {

        if (content != null) {
            ps.setClob(paramIndex, new StringReader(content), content.length());
        } else {
            ps.setClob(paramIndex, (Clob) null);
        }

    }

    public static String convertClobToString(Clob data) {
//        LOGGER.info("convertClobToString()~ data {}", data);

        if (data == null) {
            LOGGER.warn("convertClobToString() ~ Clob is null");
            return null;
        }

        StringBuilder sb = new StringBuilder();

        try (Reader reader = data.getCharacterStream();
             BufferedReader br = new BufferedReader(reader)) {

            char[] buffer = new char[32768];
            int bytesRead;
            while ((bytesRead = br.read(buffer)) != -1) {
                sb.append(buffer, 0, bytesRead);
            }

        } catch (SQLException e) {
            LOGGER.error("SQL error converting CLOB to string: {}", e.getMessage(), e);
            return null;
        } catch (IOException e) {
            LOGGER.error("IO error converting CLOB to string: {}", e.getMessage(), e);
            return "";
        }

//        LOGGER.info("convertClobToString() ~ done, length: {}", sb.length());
        return sb.toString();
    }


    /**
     * Thực thi thủ tục phía Oracle.
     * @param pAction
     * @param pClobIn
     * @return
     * @throws Exception
     */
    public String performClob(String pAction, String pClobIn) throws Exception {
        String pClob = rebuildPerformClob(pClobIn);
        String l_Final_Str = "";
        String result = "";
        String l_Sql = "begin PR_CRUD_HANDLER001(?,?,?); end;";
        String l_temp_str;
        StopWatch watch = new StopWatch();
        watch.start();
        try (Connection conn = ConnPoolHikari.getOracleConn();
             CallableStatement stmt = conn.prepareCall(l_Sql)
        ) {
            stmt.setString(1, pAction);

            LOGGER.info("Step - 8a: Start execute setClobAsString");
            setClobAsString(stmt, 2, pClob);

            stmt.registerOutParameter(3, Types.CLOB);

            LOGGER.info("Step - 8b: Start execute executeUpdate");
            stmt.executeUpdate();
            Clob outputClob = stmt.getClob(3);

            LOGGER.info("Step - 8c: Start execute convertClobToString");
            try {
                result = convertClobToString(outputClob);
            } finally {
                // 20261120: the OUT CLOB is a session temporary LOB; without free() it stays in TEMP until the pooled
                // connection is retired (that is why maxLifetime had to be 5 minutes).
                if (outputClob != null) {
                    try {
                        outputClob.free();
                    } catch (SQLException e) {
                        LOGGER.warn("performClob: free() of output CLOB failed: {}", e.getMessage());
                    }
                }
            }

            LOGGER.info("Step - 8d: Start parse result");
            if (result == null) {
                JSONObject err = new JSONObject();
                err.put("error", "JSON fail");
                err.put("message", "value is null");
                l_temp_str = err.toString(2);
                l_Final_Str = l_temp_str;
                LOGGER.info("l_Final_Str is null");
                LOGGER.info("Step - 8e: Done perform Clob");
                return l_Final_Str;
            }

        } catch (Exception e) {
            LOGGER.error("Exception during performClob: {}", e.getMessage(), e);
            JSONObject err = new JSONObject();
            err.put("error", "JSON fail");
            err.put("message", "value is null");
            result = err.toString(2);
        } finally {
            watch.stop();
            // 20261120: the request body (user data, possibly sensitive) only at DEBUG; INFO keeps size and time.
            LOGGER.info("PerformClob finish with action {}, request {} chars, response {} chars. Total time: {} ms",
                    pAction, pClob == null ? 0 : pClob.length(), result == null ? 0 : result.length(),
                    watch.getTime(TimeUnit.MILLISECONDS));
            LOGGER.debug("PerformClob request body: {}", pClob);
        }
        LOGGER.info("Step - 8e: Done perform Clob");
        return result;
    }

    private String rebuildPerformClob(String pClob){
        JSONObject mainData;
        try {
            mainData = new JSONObject(pClob);
        } catch (Exception e) {
            // PR_CRUD_HANDLER001 parses the same text and rejects it the same way
            LOGGER.error("Error process rebuildPerformClob (unreadable JSON): {}", e.getMessage());
            return pClob;
        }
        // Security guards first, failing closed (MultiRun already applied them; this covers every other caller)
        boolean changed = enforceCrudRowRules(mainData);

        // 20261120: the approval check only matters for UPDATE/DELETE; SELECT/INSERT/UPLOAD no longer borrow a
        // second pooled connection and run an extra query on every request.
        JSONObject firstAction = null;
        try {
            firstAction = mainData.getJSONArray("ActionArray").getJSONObject(0);
        } catch (Exception ignored) {
            // no ActionArray: nothing to filter (same outcome as before, minus the error log)
        }
        if (firstAction == null || (firstAction.optJSONObject("UPDATE") == null && firstAction.optJSONObject("DELETE") == null)) {
            return changed ? mainData.toString() : pClob;
        }

        Connection oracleConn = null;
        try {
            oracleConn = ConnPoolHikari.getOracleConn();
            String tableName = mainData.getJSONObject("UserData").getString("TableName");
            int check_table_approve = checkTableApprove(oracleConn, tableName);
            JSONObject actionRoot = firstAction;

            if(check_table_approve > 0){
                for (String action : new String[]{"UPDATE", "DELETE"}) {
                    JSONObject actionObj = actionRoot.optJSONObject(action);
                    if (actionObj != null) {
                        removeApprovedKeys(oracleConn, tableName, action, actionObj);
                        changed = true;
                    }
                }
            }
        } catch (Exception e) {
            LOGGER.error("Error process rebuildPerformClob: {}", e.getMessage());
        } finally {
            try {
                if (oracleConn != null) oracleConn.close();
            } catch (Exception e) {
                LOGGER.warn("Error closing connections", e);
            }
        }
        return changed ? mainData.toString() : pClob;
    }

    // ===== Row-level guards of the generic CRUD (PR_CRUD_HANDLER001), 2026-11-19 =====
    // PR_TABLE_UPDATE001 / PR_TABLE_DELETE001 splice the client key into dynamic SQL ("where rowid='<key>'"):
    // only rowid characters may pass (base64 ROWID, '*' of an UROWID, the blank myrowid of view rows).
    private static final Pattern CRUD_SAFE_ROWID = Pattern.compile("^[A-Za-z0-9+/*\\s]{0,4000}$");
    private static final Pattern CRUD_TABLE_NAME = Pattern.compile("^(?:[A-Za-z0-9_$#]{1,128}\\.)?([A-Za-z0-9_$#]{1,128})$");
    /** Roles that may delete rows created by other users (pentest rule 82a7bf40: a user deletes only own rows). */
    public static final Set<String> CRUD_DELETE_ANY_ROLES =
            Collections.unmodifiableSet(new HashSet<>(Arrays.asList("ADMIN", "VNPT_ADMIN", "SYSTEMOWNER")));

    /**
     * Drops UPDATE / DELETE entries that must not reach PR_CRUD_HANDLER001:
     *  - a key / rowid that is not a rowid (SQL injection into the dynamic WHERE rowid='...');
     *  - a DELETE of a row whose CREATED_USER is another user, unless the user has a CRUD_DELETE_ANY_ROLES role.
     * Mutates mainData ({"UserData":{User,TableName},"ActionArray":[{"UPDATE":{..},"DELETE":{..}}]});
     * returns true when something was removed. When ownership cannot be checked, the deletes are dropped.
     */
    public boolean enforceCrudRowRules(JSONObject mainData) {
        if (mainData == null) return false;
        JSONArray actions = mainData.optJSONArray("ActionArray");
        JSONObject userData = mainData.optJSONObject("UserData");
        if (actions == null || userData == null) return false;
        String tableName = userData.optString("TableName", "").trim();
        String userName = userData.optString("User", "").trim();
        boolean changed = false;
        for (int a = 0; a < actions.length(); a++) {
            JSONObject actionRoot = actions.optJSONObject(a);
            if (actionRoot == null) continue;
            changed |= removeUnsafeRowKeys(tableName, userName, actionRoot.optJSONObject("UPDATE"), "Key");
            JSONObject deletes = actionRoot.optJSONObject("DELETE");
            changed |= removeUnsafeRowKeys(tableName, userName, deletes, "Data");
            if (deletes != null && deletes.length() > 0) {
                changed |= removeNotOwnedDeletes(tableName, userName, deletes);
            }
        }
        return changed;
    }

    private static boolean removeUnsafeRowKeys(String tableName, String userName, JSONObject entries, String keyField) {
        if (entries == null || entries.length() == 0) return false;
        List<String> bad = new ArrayList<>();
        for (String k : entries.keySet()) {
            JSONObject e = entries.optJSONObject(k);
            Object key = e == null ? null : e.opt(keyField);
            if (key != null && !(key instanceof String && CRUD_SAFE_ROWID.matcher((String) key).matches())) {
                bad.add(k);
            }
        }
        for (String k : bad) {
            LOGGER.warn("[SECURITY] CRUD entry dropped: {} is not a rowid. table={} user={} entry={}",
                    keyField, tableName, userName, entries.opt(k));
            entries.remove(k);
        }
        return !bad.isEmpty();
    }

    private boolean removeNotOwnedDeletes(String tableName, String userName, JSONObject deletes) {
        Matcher tm = CRUD_TABLE_NAME.matcher(tableName);
        if (!tm.matches()) {
            return dropAllDeletes(deletes, tableName, userName, "table name not checkable");
        }
        String baseTable = tm.group(1).toUpperCase(Locale.ROOT);
        try (Connection conn = ConnPoolHikari.getOracleConn()) {
            try (PreparedStatement ps = conn.prepareStatement(
                    "SELECT ROLE_CODE FROM SECTB_USER_DEF WHERE UPPER(TRIM(USER_CODE)) = UPPER(TRIM(?))")) {
                ps.setString(1, userName);
                try (ResultSet rs = ps.executeQuery()) {
                    while (rs.next()) {
                        String role = rs.getString(1);
                        if (role != null && CRUD_DELETE_ANY_ROLES.contains(role.trim().toUpperCase(Locale.ROOT))) {
                            return false; // may delete any row
                        }
                    }
                }
            }
            boolean hasOwnerColumn;
            try (PreparedStatement ps = conn.prepareStatement(
                    "SELECT COUNT(*) FROM USER_TAB_COLUMNS WHERE TABLE_NAME = ? AND COLUMN_NAME = 'CREATED_USER'")) {
                ps.setString(1, baseTable);
                try (ResultSet rs = ps.executeQuery()) {
                    hasOwnerColumn = rs.next() && rs.getInt(1) > 0;
                }
            }
            if (!hasOwnerColumn) return false; // no owner concept on this table: menu privileges decide
            List<String> notOwned = new ArrayList<>();
            String ownerSql = "SELECT CREATED_USER FROM " + tableName + " WHERE ROWID = ?";
            for (String k : deletes.keySet()) {
                JSONObject e = deletes.optJSONObject(k);
                String rowid = e == null ? "" : e.optString("Data", "").trim();
                if (rowid.isEmpty()) continue; // blank myrowid (view row): PR_TABLE_DELETE001 cannot delete it either
                try (PreparedStatement ps = conn.prepareStatement(ownerSql)) {
                    ps.setString(1, rowid);
                    try (ResultSet rs = ps.executeQuery()) {
                        if (!rs.next()) continue; // already gone: the DELETE is a no-op
                        String owner = rs.getString(1);
                        if (owner == null || !owner.trim().equalsIgnoreCase(userName)) {
                            notOwned.add(k);
                        }
                    }
                } catch (SQLException rowEx) {
                    // The same "WHERE rowid=" also fails inside PR_TABLE_DELETE001: dropping it changes nothing but is safe
                    LOGGER.warn("[SECURITY] Owner lookup failed table={} rowid={}: {}", tableName, rowid, rowEx.getMessage());
                    notOwned.add(k);
                }
            }
            for (String k : notOwned) {
                LOGGER.warn("[SECURITY] DELETE dropped: row of another user. table={} user={} entry={}",
                        tableName, userName, deletes.opt(k));
                deletes.remove(k);
            }
            return !notOwned.isEmpty();
        } catch (Exception ex) {
            return dropAllDeletes(deletes, tableName, userName, "ownership check failed: " + ex.getMessage());
        }
    }

    private static boolean dropAllDeletes(JSONObject deletes, String tableName, String userName, String reason) {
        if (deletes.length() == 0) return false;
        LOGGER.error("[SECURITY] All {} DELETE entries dropped ({}). table={} user={}", deletes.length(), reason, tableName, userName);
        for (String k : new ArrayList<>(deletes.keySet())) {
            deletes.remove(k);
        }
        return true;
    }

    private void removeApprovedKeys(Connection oracleConn, String tableName, String action, JSONObject dataObject) throws Exception {
        List<String> keysToRemove = new ArrayList<>();

        Iterator<String> keys = (Iterator<String>) dataObject.keys();
        String keyObj = "";
        while (keys.hasNext()) {
            String key = keys.next();
            if(action.equals("UPDATE")){
                keyObj = dataObject.getJSONObject(key).getString("Key");
            } else if(action.equals("DELETE")){
                keyObj = dataObject.getJSONObject(key).getString("Data");
            }
            int isApprove = checkStatusApprove(oracleConn, tableName, keyObj);
            if (isApprove == 2) {
                keysToRemove.add(key);
            }
        }

        for (String key : keysToRemove) {
            dataObject.remove(key);
        }
    }

    private int checkTableApprove(Connection oracleConn, String tableName){
        int result = 0;
        PreparedStatement statement = null;
        ResultSet resultSet = null;
        try {            
            statement = oracleConn.prepareStatement(" SELECT COUNT(1) FROM USER_TAB_COLUMNS WHERE TABLE_NAME = ? AND COLUMN_NAME = ? ");            
            statement.setString(1, tableName.toUpperCase());
            statement.setString(2, "APPROVED_STATUS");
            resultSet = statement.executeQuery();
            if(resultSet.next()){
                result = resultSet.getInt(1);
            }
        } catch (Exception e) {
            LOGGER.error("Error checkTableApprove: {}", e.getMessage());
        } finally {
            try {
                if(resultSet != null) resultSet.close();
            } catch (Exception e) {
            }

            try {
                if(statement != null) statement.close();
            } catch (Exception e) {
            }
        }
        return result;
    }

    private int checkStatusApprove(Connection oracleConn, String tableName, String approveRowId){
        int result = 0;
        PreparedStatement statement = null;
        ResultSet resultSet = null;
        try {            
            statement = oracleConn.prepareStatement("SELECT APPROVED_STATUS FROM " + tableName + " A WHERE A.ROWID = ?");
            statement.setString(1, approveRowId);
            resultSet = statement.executeQuery();
            if(resultSet.next()){
                result = resultSet.getInt(1); // 0: DRAFT | 1: PENDING | 2: APPROVE | 3:REJECT
            }
        } catch (Exception e) {
            LOGGER.error("Error checkStatusApprove: {}", e.getMessage());
        } finally {
            try {
                if(resultSet != null) resultSet.close();
            } catch (Exception e) {
            }

            try {
                if(statement != null) statement.close();
            } catch (Exception e) {
            }
        }
        return result;
    }


    public String performClobIDE(String l_MainDataString, String tabulatorIDE, String queryEngine) throws IOException {
        String l_sql_returnSS = "[]";
        LOGGER.info("==> performClobIDE() START ~ tabulatorIDE: {}, ~ queryEngine: {}, ~ l_MainDataString: {}", tabulatorIDE, queryEngine, l_MainDataString);
        Connection connectionIde = null;
        PreparedStatement stmt = null;
        ResultSet rs = null;
        StopWatch watch = new StopWatch();
        watch.start();
        Connection connectionRoot = null; //Sonvh bổ sung ~ 20251229
        PreparedStatement stmtCreateView = null; //Sonvh bổ sung ~ 20251229
        try {
            try {
                if ("oracle".equalsIgnoreCase(queryEngine)) {
                    connectionIde = ConnPoolHikari.getOracleConn();
                } else {
                    connectionIde = ConnPoolHikari.getSingleStoreConn();
                }
            } catch (SQLException connEx) {
                LOGGER.error("Cannot connect to Database: {}", connEx.getMessage(), connEx);
                JSONObject err = new JSONObject();
                err.put("error", "Cannot connect to Database");
                err.put("message", connEx.getMessage());
                return err.toString(2);
            }

            JSONObject json = new JSONObject(l_MainDataString);
            if (!json.has("ActionArray") || json.getJSONArray("ActionArray").length() == 0) {
                LOGGER.warn("Missing or empty 'ActionArray' in JSON: {}", json.toString(2));
            }

            JSONObject actionObject = json.getJSONArray("ActionArray").getJSONObject(0);
            if (!actionObject.has("Select")) {
                LOGGER.warn("Missing 'Select' key in ActionObject in JSON {}", actionObject.toString(2));
                JSONObject err = new JSONObject();
                err.put("error", "No 'Select' in action");
                return err.toString(2);
            }

            String validationError = validateEditorSqlRequest(json, actionObject, queryEngine);
            if (validationError != null) {
                LOGGER.warn("Blocked invalid editor SQL request: {}", validationError);
                return errSS(validationError).toString().replaceAll("'", "");
            }

            String selectQuery = stripTrailingSemicolon(actionObject.getString("Select"));
            String pagingJoin = actionObject.optString("Paging", "");
            if(pagingJoin.trim().isEmpty()) {
                if("oracle".equalsIgnoreCase(queryEngine)) {
                    pagingJoin = "FETCH FIRST 1000 ROWS ONLY ";
                } else {
                    pagingJoin = "LIMIT 1000 ";
                }
            }
            String finalQuery = selectQuery + " " + pagingJoin;

            finalQuery = finalQuery.trim();
            LOGGER.info("Execute query {}", finalQuery);
            if (!startsWithEditorKeyword(selectQuery, "SELECT")) {
                JSONObject err = new JSONObject();
                err.put("error", "SQL invalid");
                err.put("received", selectQuery);
                return err.toString(2);
            }

            LOGGER.info("Final SQL to execute: {}", finalQuery);
            // Sonvh tạo connection root ~ 20251229
            try {
                if ("oracle".equalsIgnoreCase(queryEngine)) {
                    connectionRoot = ConnPoolHikari.getOracleConn();
                } else {
                    connectionRoot = ConnPoolHikari.getSingleStoreConnRoot();
                }
            } catch (Exception connEx) {
                LOGGER.error("Cannot connect to Database: {}", connEx.getMessage(), connEx);
                JSONObject err = new JSONObject();
                err.put("error", "Cannot connect to Database");
                err.put("message", connEx.getMessage());
                return err.toString(2);
            }
            // Sonvh tạo connection root ~ 20251229

            try {
                // Sonvh bổ sung CreateView ~ 20260225
                if (actionObject.has("Create View") && !"oracle".equalsIgnoreCase(queryEngine)) {
                    String ddlAction = actionObject.optString("DDL Action", "").trim().toUpperCase(Locale.ROOT);
                    if ("SELECT".equals(ddlAction)) {
                        String userName = json.getJSONObject("UserData").getString("User");

                        long startTime = System.currentTimeMillis();

                        // Query user gửi lên (ưu tiên key Select)
                        String baseQuery = stripTrailingSemicolon(actionObject.optString("Select", "").trim());
                        if (baseQuery.isEmpty()) baseQuery = stripTrailingSemicolon(actionObject.optString("Create View", "").trim());
                        // Sonvh ~ 20260612 ~ TD_: check một lần, dùng lại cho toàn luồng SELECT
                        boolean isTdRole = false;
                        try (Connection connOraRls = ConnPoolHikari.getOracleConn()) {
                            isTdRole = hasTdRole(connOraRls, userName);
                            if (!isTdRole) {
                                baseQuery = applyApplyViewRls(connOraRls, connectionIde, baseQuery, userName);
                            }
                        } catch (SQLException ex) {
                            JSONArray err = errSS(ex.getMessage());
                            err.getJSONObject(0).put("ExecutedTime", System.currentTimeMillis() - startTime);
                            return err.toString().replaceAll("'", "");
                        }

                        // (1) Parse danh sách object sau FROM/JOIN -- Ví dụ: select * from abc join def ... => {ABC, DEF}
                        Set<String> namesUpper = extractFromJoinNamesUpper(baseQuery);

                        // (1.5) Check quyền truy cập bảng qua SEC_PERM_TABLES
                        if (!isTdRole && !namesUpper.isEmpty()) {
                            try {
                                checkApplyViewTablePermission(userName, namesUpper, connectionRoot);
                            } catch (SQLException ex) {
                                JSONArray err = errSS(ex.getMessage());
                                err.getJSONObject(0).put("ExecutedTime", System.currentTimeMillis() - startTime);
                                return err.toString().replaceAll("'", "");
                            }
                        }

                        // (1.7) Filter cột theo SEC_PERM_TABLES/SEC_PERM_COLUMNS
                        List<String> colWarnings = new ArrayList<>();
                        if (!isTdRole && !namesUpper.isEmpty()) {
                            Map<String, List<String>> colPermMap = getColumnPermissionMap(userName, namesUpper);
                            if (!colPermMap.isEmpty()) {
                                FilterResult fr = filterSelectColumns(baseQuery, colPermMap);
                                baseQuery = fr.sql;
                                colWarnings.addAll(fr.warnings);
                            }
                        }

                        // (2) Lấy định nghĩa view từ bảng log (SingleStore) cho các object đó
                        Map<String, String> logMap = getLogViewSqlMap(connectionRoot, namesUpper);

                        // (3) Nếu có view mới trong log => check quyền Oracle bằng FN_GET_PREDICATE
                        if (!logMap.isEmpty()) {
                            try {
                                oracleCheckPermissionForViews(userName, logMap.keySet());
                            } catch (SQLException ex) {
                                JSONArray err = errSS(ex.getMessage());
                                err.getJSONObject(0).put("ExecutedTime", System.currentTimeMillis() - startTime);
                                return err.toString().replaceAll("'", "");
                            }

                            // (4) Rewrite query: thay FROM/JOIN ABC => FROM/JOIN ( <sql_statement> ) ABC/alias
                            baseQuery = rewriteQueryUsingLogViews(baseQuery, logMap);
                        }

                        // (5) Ghép paging như luồng cũ
                        finalQuery = (baseQuery + " " + pagingJoin).trim();

                        // (6) Execute trên SingleStore (giữ nguyên cách bạn đang query)
                        try {
                            stmt = connectionIde.prepareStatement(finalQuery);
                            rs = stmt.executeQuery();
                            long endTime = System.currentTimeMillis();

                            JSONArray jsonArray = resultSetToJsonArray(rs, endTime - startTime);
                            // Gắn warnings cột vào SpecialMessage nếu có
                            if (!colWarnings.isEmpty() && jsonArray.length() > 0) {
                                JSONObject sm = jsonArray.getJSONObject(0).optJSONObject("SpecialMessage");
                                if (sm == null) { sm = new JSONObject(); jsonArray.getJSONObject(0).put("SpecialMessage", sm); }
                                sm.put("Warnings", new JSONArray(colWarnings));
                            }
                            l_sql_returnSS = jsonArray.toString();
                            return l_sql_returnSS;

                        } catch (SQLException ex) {
                            // trả lỗi theo format cũ
                            JSONArray err = errSS(ex.getMessage());
                            err.getJSONObject(0).put("ExecutedTime", System.currentTimeMillis() - startTime);
                            return err.toString().replaceAll("'", "");
                        }
                    }

                    // LUỒNG CREATE VIEW / DROP VIEW
                    else {
                        String userName = json.getJSONObject("UserData").getString("User");

                        // (A) Pre-validate SS: lấy columns + check duplicate (chỉ CREATE VIEW)
                        String ddlActionOuter = actionObject.optString("DDL Action", "").trim().toUpperCase(Locale.ROOT);
                        if (!"DROP VIEW".equals(ddlActionOuter)) {
                            JSONArray preErr = preValidateApplyView(connectionRoot, actionObject, userName);
                            if (preErr != null) return preErr.toString().replaceAll("'", "");

                            // Sinh MYID một lần duy nhất để Oracle + SS dùng chung (đồng bộ 1-1)
                            String schemaNameForId = actionObject.optString("_schemaName", "vnptraw_daily").trim();
                            long sharedDatasetId = nextSingleStoreId(connectionRoot,
                                    quoteSSQualifiedName(schemaNameForId, "TBL_DATASET_INFO"));
                            actionObject.put("_datasetId", sharedDatasetId);
                        }

                        //Sonvh ~ 20260705 ~ Thu thap roles de sync sau khi View thanh cong
                        List<String> syncRoleCodes = new ArrayList<>();
                        JSONArray oraResp = new JSONArray();
                        try (Connection connOra = ConnPoolHikari.getOracleConn()) {
                            try {
                                applyApplyViewRlsToActionObject(connOra, connectionIde, actionObject, userName);
                            } catch (SQLException ex) {
                                JSONArray err = errSS(ex.getMessage());
                                err.getJSONObject(0).put("ExecutedTime", 0);
                                return err.toString().replaceAll("'", "");
                            }
                            callSetUserOracle(connOra, userName);
                            oraResp = handleOracleViewDDL(connOra, actionObject, userName);
                            //Sonvh ~ 20260705 ~ Lay roles truoc khi dong connOra
                            if (!hasError(oraResp, "msgErrSS")) {
                                syncRoleCodes = getUserRoleCodes(connOra, userName);
                            }
                        } catch (Exception e) {
                            LOGGER.error("handleOracleViewDDL() ~ Can't connect ORCL!", e);
                            JSONArray err = errSS("Không kết nối được Oracle: " + e.getMessage());
                            err.getJSONObject(0).put("ExecutedTime", 0);
                            return err.toString().replaceAll("'", "");
                        }

                        if (hasError(oraResp, "msgErrSS")) {
                            LOGGER.warn("Oracle ApplyView failed: {}", oraResp.toString());
                            return oraResp.toString().replaceAll("'", "");
                        }

                        JSONArray ssResp = addActionView(connectionRoot, actionObject, userName);
                        //Sonvh ~ 20260705 ~ Goi sync API sau khi Create/Drop View thanh cong
                        if (!hasError(ssResp, "msgErrSS") && !syncRoleCodes.isEmpty()) {
                            callSyncRoleApiAsync(syncRoleCodes);
                        }
                        l_sql_returnSS = ssResp.toString();
                        return l_sql_returnSS;
                    }
                }
                // Sonvh bổ sung CreateView ~ 20260225
                else {
                    // Sonvh ~ 20260528 ~ Apply RLS row security cho dataset query (khong phai Create View)
                    String rlsUserName = "";
                    try { rlsUserName = json.getJSONObject("UserData").optString("User", ""); } catch (Exception ignored) {}
                    if (!rlsUserName.isEmpty()) {
                        try (Connection connOraRls = ConnPoolHikari.getOracleConn()) {
                            finalQuery = applyApplyViewRls(connOraRls, connectionIde, finalQuery, rlsUserName);
                        } catch (SQLException ex) {
                            LOGGER.warn("Apply RLS dataset query failed, execute without RLS: {}", ex.getMessage());
                        }
                    }
                    stmt = connectionIde.prepareStatement(finalQuery);
                    Long startTime = System.currentTimeMillis();
                    rs = stmt.executeQuery();
                    Long endTime = System.currentTimeMillis();
                    JSONArray jsonArray = resultSetToJsonArray(rs, endTime - startTime);
                    LOGGER.info("Query executed successfully, rows returned length: {}", jsonArray.length());
                    l_sql_returnSS = jsonArray.toString();
                }
            } catch (SQLException ex) {
                ex.printStackTrace();
                String message = ex.getMessage().toLowerCase();
                LOGGER.error("SQLException while executing query: {}", message, ex);
                if (message.contains("not exist") || message.contains("unknown table")) {
                    LOGGER.warn("Table does not exist or name mismatch (case sensitivity)");
                    l_sql_returnSS = "[]";
                } else {
                    System.err.println("performClobIDE() ~ fail SQL: " + ex.getMessage());
                    JSONObject resultObject = new JSONObject();
                    JSONArray jsonArray = new JSONArray();

                    resultObject.put("FieldList", new JSONArray());
                    resultObject.put("Data", new JSONArray());

                    resultObject.put("msgErrSS", ex.getMessage());

                    jsonArray.put(resultObject);

                    l_sql_returnSS = jsonArray.toString().replaceAll("'", "");

                    LOGGER.debug("Returning error response JSON: {}", l_sql_returnSS);
                }
            }
        } catch (JSONException e) {
            LOGGER.error("JSONException while parsing input or building result: {}", e.getMessage(), e);
            System.err.println("JSON fail: " + e.getMessage());
            JSONObject err = new JSONObject();
            try {
                err.put("error", "JSON fail");
                err.put("message", e.getMessage());
                l_sql_returnSS = err.toString(2);
            } catch (JSONException e1) {
                e1.printStackTrace();
            }
        } finally {
            watch.stop();
            LOGGER.info("==> performClobIDE() END. Time taken: {} s", watch.getTime(TimeUnit.SECONDS));
            try {
                if (rs != null) rs.close();
                if (stmt != null) stmt.close();
            } catch (SQLException ignored) {
                LOGGER.debug("ResultSet closed");
            }
            if (connectionIde != null) {
                try {
                    connectionIde.close();
                } catch (SQLException e) {
                    LOGGER.debug("PreparedStatement closed");
                }
            }
            if (connectionRoot != null) {
                try {
                    connectionRoot.close();
                } catch (SQLException e) {
                    LOGGER.debug("PreparedStatement closed");
                }
            }
        }
        return l_sql_returnSS;
    }

    public String performConvertToSingleStore(String l_MainDataString) {
        StopWatch watch = new StopWatch();
        watch.start();
        String l_sql_returnSS = "[]";
        Connection connectionSS = null;
        Connection connectionOrc = null;
        List<String> viewCodes = new ArrayList<>();
        try {
            JSONObject mainData = new JSONObject(l_MainDataString);
            String action = mainData.getJSONObject("UserData").getString("MyAction");
            String tableName = "";
            if (mainData.getJSONObject("UserData").has("TableName")) {
                tableName = mainData.getJSONObject("UserData").getString("TableName");
            }

            String specialMenuItem = "";
            if (mainData.getJSONObject("UserData").has("SpecialMenuItem")) {
                specialMenuItem = mainData.getJSONObject("UserData").getString("SpecialMenuItem");
            }

            if (action.equals("UPDATE") && tableName.equals("VWPAR_AUTO_VIEW_REGISTRY001") && specialMenuItem.equals("StatusEngineCalc")) {
                LOGGER.info("Start perform convert view to single store with request {}", mainData.toString(2));
                JSONObject insertObject = mainData
                        .getJSONArray("ActionArray")
                        .getJSONObject(0)
                        .getJSONObject("INSERT");


                Map<String, String> viewCodeMap = new HashMap<>();
                Iterator<String> keys = (Iterator<String>) insertObject.keys();

                while (keys.hasNext()) {
                    String key = keys.next();
                    JSONObject dataObj = insertObject.getJSONObject(key).getJSONObject("Data");

                    String status = dataObj.optString("3", null);
                    String viewCode = dataObj.optString("4", null);

                    if (status != null && viewCode != null) {
                        viewCodeMap.put(viewCode, status);
                    }
                }

                if (!viewCodeMap.isEmpty()) {
                    connectionOrc = ConnPoolHikari.getOracleConn();
                    connectionSS = ConnPoolHikari.getSingleStoreConnRoot();
                    for (Map.Entry<String, String> entry : viewCodeMap.entrySet()) {
                        String status = entry.getValue();
                        String viewCode = entry.getKey().trim();

                        if (status.equals("Y")) {
                            viewCodes.add(viewCode);
                            // Truncate SQL_ERROR_LOG
                            ExecuteSqlTree001.fnDELETE_SQL_ERROR_LOG(connectionOrc, viewCode);
                            // Convert Oracle SQL to SS
                            boolean convertSuccess = ExecuteSqlTree001.processConvertViewsToSS(connectionOrc, viewCode);

                            if (!convertSuccess) {
                                throw new RuntimeException("Convert views failed");
                            }

                            // Select TBL_CONVERTED_SS001 Oracle, DROP VIEW SS, CREATE VIEW SS
                            // UPDATE TBL_CONVERTED_SS001 SET IS_PROCESSED = 1
                            // Insert TBL_SUCCESS_SQL_LOG SS, Insert SQL_ERROR_LOG Oracle
                            ExecuteSqlTree001.processRunViewsToSS(connectionOrc, connectionSS, viewCode);
                        }
                    }
                }
            }

            // TUANPT THEM MAN HINH PRIORITY
            if (action.equals("UPDATE") && tableName.equals("VWPAR_AUTO_VIEW_PRIORITY") && specialMenuItem.equals("TblviewPriority")) {
                LOGGER.info("Start perform convert view to single store with request {}", mainData.toString(2));
                JSONObject insertPriObject = mainData
                        .getJSONArray("ActionArray")
                        .getJSONObject(0)
                        .getJSONObject("INSERT");


                Map<String, ViewCodePriorityInfo> viewCodeMapPri = new HashMap<>();
                Iterator<String> keysPri = (Iterator<String>) insertPriObject.keys();

                while (keysPri.hasNext()) {
                    String key = keysPri.next();
                    JSONObject dataObj = insertPriObject.getJSONObject(key).getJSONObject("Data");

                    String status = dataObj.optString("3", null);
                    String viewCode = dataObj.optString("4", null);
                    int priority = dataObj.optInt("5", 0);
                    int flagInsert = dataObj.optInt("7", 0);
                    int flagChangeCol = dataObj.optInt("8", 0);
                    int tempPri = 0;
                    int tempFlagInsert = 0;
                    int tempFlagChangeCol = 0;

                    if (priority == 0 || priority == 1) {
                        tempPri = priority;
                    }

                    if (flagInsert == 0 || flagInsert == 1 || flagInsert == 3) {
                        tempFlagInsert = flagInsert;
                    }

                    if (flagChangeCol == 0 || flagChangeCol == 1) {
                        tempFlagChangeCol = flagChangeCol;
                    }

                    if (status != null && viewCode != null) {
                        ViewCodePriorityInfo vpInfo = new ViewCodePriorityInfo(viewCode, status, tempPri, tempFlagInsert, tempFlagChangeCol);
                        viewCodeMapPri.put(viewCode, vpInfo);
                    }
                }

                if (!viewCodeMapPri.isEmpty()) {
                    connectionOrc = ConnPoolHikari.getOracleConn();
                    connectionSS = ConnPoolHikari.getSingleStoreConnRoot();
                    for (Map.Entry<String, ViewCodePriorityInfo> entry : viewCodeMapPri.entrySet()) {
                        ViewCodePriorityInfo vpInfoValue = entry.getValue();
                        String viewCode = entry.getKey().trim();

                        if (vpInfoValue.status.equals("Y")) {
                            viewCodes.add(viewCode);

                            // Update flag insert and priority at SS

                            ExecuteSqlTree001.updateFlagPriority(connectionOrc, connectionSS, viewCode, vpInfoValue);
                        }
                    }
                }
            }


            JSONObject result = new JSONObject();
            result.put("status", "success");
            return result.toString();
        } catch (Exception e) {
            LOGGER.error("Error in performConvertToSingleStore: {}", e.getMessage(), e);
            JSONObject err = new JSONObject();
            try {
                err.put("error", "Fail to perform convertToSingleStore: " + e.getMessage());
                err.put("message", e.getMessage());
                l_sql_returnSS = err.toString(2);
            } catch (JSONException e1) {
                LOGGER.error("Error while generating error JSON: {}", e1.getMessage(), e1);
            }
        } finally {
            closeConnection(connectionSS, connectionOrc);
            watch.stop();
            LOGGER.info("Finished processing views '{}'. Total time: {}s", String.join(",", viewCodes), watch.getTime(TimeUnit.SECONDS));
        }

        return l_sql_returnSS;
    }

    public String performSyncParTBStaticAllCodes(String l_result, String l_MainDataString) {
        if (!SyncParTbStaticAllCodeOraToSS.isSyncParTbStaticAllCodes(l_MainDataString)) {
            return "OK";
        }
        StopWatch watch = new StopWatch();
        watch.start();
        try {
            JSONArray resultArray = new JSONArray(l_result);
            if (resultArray.length() > 0) {
                JSONObject resultObject = resultArray.optJSONObject(0);
                JSONObject specialMessage = (resultObject != null) ? resultObject.optJSONObject("SpecialMessage") : null;
                if (specialMessage != null && specialMessage.has("error")) {
                    return "PerformClob not successes";
                }
            }
            SyncParTbStaticAllCodeOraToSS sync = new SyncParTbStaticAllCodeOraToSS();
            sync.processSyncParTbStaticAllCodeSS(l_MainDataString);

            return "OK";
        } catch (Exception e) {
            LOGGER.error("performSyncParTBStaticAllCodesSS error  ------------ :{}", e.getMessage(), e);
            return "NOT OK";
        } finally {
            watch.stop();
            LOGGER.info("SyncParTBStaticAllCodesSS finish with time {} (s)", watch.getTime(TimeUnit.SECONDS));
        }
    }

//    public boolean isExceedingJobGenViewLimit(String l_MainDataString) {
//        try {
//            boolean isGenView = CommonUtil.isJobGenView(l_MainDataString);
//            LOGGER.info("========================================> is gen view: {}", isGenView);
//            if (CommonUtil.isJobGenView(l_MainDataString)) {
//                try (Connection connection = ConnPool_Hikari.getOracleConn();
//                     PreparedStatement statement = connection.prepareStatement("SELECT count(1) FROM user_scheduler_jobs WHERE job_name LIKE 'JOBGENVIEWCODE%'");
//                     ResultSet resultSet = statement.executeQuery();) {
//                    if (resultSet.next()) {
//                        int count = resultSet.getInt(1);
//                        return count > maxJobGenViewCnt;
//                    }
//                }
//            }
//        } catch (Exception e) {
//            LOGGER.error("================== Error block job gen view : {}", e.getMessage(), e);
//        }
//        return false;
//    }

    private void closeConnection(Connection connectionSS, Connection connectionOrc) {
        try {
            if (connectionOrc != null && !connectionOrc.isClosed()) connectionOrc.close();
        } catch (Exception ex) {
            LOGGER.error("Error closing Oracle connection: {}", ex.getMessage());
        }

        try {
            if (connectionSS != null && !connectionSS.isClosed()) connectionSS.close();
        } catch (Exception ex) {
            LOGGER.error("Error closing SingleStore connection: {}", ex.getMessage());
        }
    }


    public static JSONArray resultSetToJsonArray(ResultSet rs, Long executedTime) throws SQLException, JSONException {
        JSONArray jsonArray = new JSONArray();
        JSONObject resultObject = new JSONObject();

        JSONArray fieldList = new JSONArray();
        JSONArray dataArray = new JSONArray();

        ResultSetMetaData metaData = rs.getMetaData();
        int columnCount = metaData.getColumnCount();

        for (int i = 1; i <= columnCount; i++) {
            JSONObject field = new JSONObject();
            field.put("FieldName", metaData.getColumnLabel(i));
            field.put("FieldType", metaData.getColumnTypeName(i));
            fieldList.put(field);
        }

        while (rs.next()) {
            JSONObject rowData = new JSONObject();
            for (int i = 1; i <= columnCount; i++) {
                rowData.put(String.valueOf(i - 1), rs.getObject(i));
            }
            dataArray.put(rowData);
        }
        resultObject.put("FieldList", fieldList);
        resultObject.put("Data", dataArray);
        resultObject.put("ExecutedTime", executedTime);
        jsonArray.put(resultObject);

        return jsonArray;
    }

//	 public void fnProcessCreateTBLSS(String pStrJson) {
//		    Statement stmt = null;
//		    PreparedStatement pstmt = null;
//
//		    try {
//		        connectionSSPro = gPoolSSPro.checkout();
//		        connection = gPool.checkout();
//		        if (connectionSSPro == null) {
//		            throw new SQLException("not conn pool");
//		        }
//		    } catch (SQLException e) {
//		        e.printStackTrace();
//		        return;
//		    }
//
//		    fnLog("1.++++++++++++:" + pStrJson);
//
//		    try {
//		        JSONObject jsonObj = new JSONObject(pStrJson);
//
//		        if (!jsonObj.has("Data")) {
//		            System.out.println("not found this key in JSON");
//		            return;
//		        }
//
//		        JSONObject data = jsonObj.getJSONObject("Data");
//		        //JSONObject userData = data.getJSONObject("UserData");
//
//		        if (!data.has("ActionArray")) {
//		            System.out.println("ActionArray not exists");
//		            return;
//		        }
//
//		        pstmt = connectionSSPro.prepareStatement(
//		            "INSERT INTO TBL_GEN_TABLES_REPLACE (MYLEVEL, TABLE_CODE, NAME_TABLE, CREATE_TABLE_SQL, FINAL_SQL_CODE) " +
//		            "VALUES (?, ?, ?, ?, ?)"
//		        );
//
//		        stmt = connectionSSPro.createStatement();
//		        JSONArray actionArray = data.getJSONArray("ActionArray");
//		        for (int i = 0; i < actionArray.length(); i++) {
//		            JSONObject actionObj = actionArray.getJSONObject(i);
//
//		            String myLevel = "";
//		            String tableCode = "";
//		            String nameTable = "";
//		            String createTableSql = "";
//		            String finalSqlCode = "";
//
//		            if (actionObj.has("INSERT")) {
//		                JSONObject insertDataObj = actionObj.getJSONObject("INSERT");
//
//		                // forEach key: "1", "2" ...
//		                Iterator<String> insertKeys = insertDataObj.keys();
//
//
//		                while (insertKeys.hasNext()) {
//		                    String insertKey = insertKeys.next();
//		                    JSONObject itemObj = insertDataObj.getJSONObject(insertKey);
//
//		                    if (!itemObj.has("Data")) {
//		                        System.out.println("No find key Data in INSERT[" + insertKey + "]");
//		                        continue;
//		                    }
//
//		                    JSONObject dataItem = itemObj.getJSONObject("Data");
//
//		                     myLevel = dataItem.optString("1", "0");
//		                     tableCode = dataItem.optString("2", "");
//		                     nameTable = dataItem.optString("3", "");
//		                     createTableSql = dataItem.optString("4", "");
//		                     finalSqlCode = dataItem.optString("5", "");
//
//
//		                }
//		             // 1. Create
//	                    try (Statement stmtCreate = connectionSSPro.createStatement()) {
//	                    	stmtCreate.execute(createTableSql);
//	                        fnLog("1.Create tbl successfully: " + nameTable);
//	                    } catch (SQLException e) {
//	                        fnLog("Fail Create tbl: " + nameTable + ": " + e.getMessage());
//	                        continue;
//	                    }
//
//	                    // 2. Update
//	                    try (CallableStatement updateStmt = (CallableStatement) connection.prepareCall(
//	                            "UPDATE tbl_gen_tables SET STATUS = 1 WHERE TABLE_CODE = ?")) {
//	                        updateStmt.setString(1, tableCode);
//	                        updateStmt.executeUpdate();
//	                        fnLog("2.Update tbl_gen_tables successfully: " + nameTable);
//	                    } catch (SQLException e) {
//	                        fnLog("fail update tbl_gen_tables: " + e.getMessage());
//	                    }
//
//	                    // 3.Insert
//	                    try (PreparedStatement pstmInsert = connectionSSPro.prepareStatement(
//	                            "INSERT INTO TBL_GEN_TABLES_REPLACE (MYLEVEL, TABLE_CODE, NAME_TABLE, CREATE_TABLE_SQL, FINAL_SQL_CODE) VALUES (?, ?, ?, ?, ?)")) {
//	                    	pstmInsert.setLong(1, Long.parseLong(myLevel));
//	                    	pstmInsert.setString(2, tableCode);
//	                    	pstmInsert.setString(3, nameTable);
//	                    	pstmInsert.setString(4, createTableSql);
//	                    	pstmInsert.setString(5, finalSqlCode);
//	                    	pstmInsert.executeUpdate();
//	                    	fnLog("3.INSERT TBL_GEN_TABLES_REPLACE successfully: " + nameTable);
//	                    } catch (SQLException e) {
//	                        fnLog("fail insert TBL_GEN_TABLES_REPLACE: " + e.getMessage());
//	                    }
//
//		            }
//		          }
//			    } catch (Exception e) {
//			        fnLog("Error all func: " + e.getMessage());
//			    } finally {
//			        try {
//			            if (stmt != null) stmt.close();
//			            if (pstmt != null) pstmt.close();
//			            if (connectionSSPro != null) {
//			                try {
//			                    gPoolSSPro.checkin(connectionSSPro);
//			                } catch (Exception e) {
//			                    fnLog("pool SS fail: " + e.getMessage());
//			                }
//			            }else if(connection != null) {
//			            	 try {
//				                    gPool.checkin(connection);
//				                } catch (Exception e) {
//				                    fnLog("pool oracle fail: " + e.getMessage());
//				                }
//			            }
//			        } catch (SQLException e) {
//			            fnLog("close fail: " + e.getMessage());
//			        }
//			    }
//			}


    public ResultSet performProc(String pJson) throws Exception {
        Statement stmt = null;
        ResultSet pRs = null;
        JSONObject l_JsonObjMain001 = new JSONObject();
        JSONArray l_JsonArrParam001 = new JSONArray();
        JSONObject l_JsonObjRefCur001 = new JSONObject("{\"Main\":0,\"Format\":0}");
        String l_ProcName;
        String l_runProcCommand, l_Sep;
        CallableStatement l_callStateObj;
        ResultSet l_resultMain = null;
        ResultSet l_resultFormat = null;
        Connection connection = null;
        try {

            l_JsonObjMain001 = new JSONObject(pJson);
            l_JsonArrParam001 = l_JsonObjMain001.getJSONArray("Parameters");
            l_ProcName = l_JsonObjMain001.getString("ProcName");
            l_runProcCommand = "{call " + l_ProcName + "(";
            l_Sep = "";
            for (int i = 0; i < l_JsonArrParam001.length(); i++) {
                l_runProcCommand += l_Sep + "?";
                JSONObject l_JsonObjectTemp = l_JsonArrParam001.getJSONObject(i);
                if ((l_JsonObjectTemp.getString("ParOut").compareTo("Y") == 0) && (l_JsonObjectTemp.getString("ParRefMain").compareTo("Y") == 0)) {
                    l_JsonObjRefCur001.put("Main", i + 1);
                }
                if ((l_JsonObjectTemp.getString("ParOut").compareTo("Y") == 0) && (l_JsonObjectTemp.getString("ParRefMain").compareTo("F") == 0)) {
                    l_JsonObjRefCur001.put("Format", i + 1);
                }
                l_Sep = ",";
            }
            l_Sep = "";
            if ((l_JsonObjRefCur001.getInt("Main") == 0) && (l_JsonObjRefCur001.getInt("Format") > 0)) {
                l_JsonObjRefCur001.put("Main", l_JsonObjRefCur001.getInt("Format"));
            }
            l_runProcCommand += ") }";
            LOGGER.info("Query: Procedure & Cursor case, l_runProcCommand=" + l_runProcCommand);
            l_callStateObj = connection.prepareCall(l_runProcCommand);
            for (int i = 0; i < l_JsonArrParam001.length(); i++) {
                JSONObject l_JsonObjectTemp = l_JsonArrParam001.getJSONObject(i);
                if ((l_JsonObjectTemp.getString("ParIn").compareTo("Y") == 0)) {
                    LOGGER.info("Query: Procedure & Cursor case, parameter IN (" + (i + 1) + ") with type=" + l_JsonObjectTemp.getString("ParType"));
                    if ((l_JsonObjectTemp.getString("ParType").contains("NUM"))) {
                        l_callStateObj.setDouble(i + 1, l_JsonObjectTemp.getDouble("Value"));
                    }
                    if ((l_JsonObjectTemp.getString("ParType").contains("CHAR"))) {
                        l_callStateObj.setString(i + 1, l_JsonObjectTemp.getString("Value"));
                    }
                    if ((l_JsonObjectTemp.getString("ParType").contains("DATE"))) {
                        l_callStateObj.setString(i + 1, l_JsonObjectTemp.getString("Value"));
                    }
                }
                if ((l_JsonObjectTemp.getString("ParOut").compareTo("Y") == 0)) {
                    LOGGER.info("Query: Procedure & Cursor case, parameter OUT (" + (i + 1) + ")  with type=" + l_JsonObjectTemp.getString("ParType"));
                    if ((l_JsonObjectTemp.getString("ParType").contains("NUM"))) {
                        l_callStateObj.registerOutParameter(i + 1, OracleTypes.NUMBER);
                    }
                    if ((l_JsonObjectTemp.getString("ParType").contains("CHAR"))) {
                        l_callStateObj.registerOutParameter(i + 1, OracleTypes.VARCHAR);
                    }
                    if ((l_JsonObjectTemp.getString("ParType").contains("DATE"))) {
                        l_callStateObj.registerOutParameter(i + 1, OracleTypes.DATE);
                    }
                    if ((l_JsonObjectTemp.getString("ParType").contains("SYS_REFCURSOR"))) {
                        l_callStateObj.registerOutParameter(i + 1, OracleTypes.CURSOR);
                    }
                }
            }


            l_callStateObj.execute();
            if (l_JsonObjRefCur001.getInt("Main") > 0) {
                l_resultMain = (ResultSet) l_callStateObj.getObject(l_JsonObjRefCur001.getInt("Main"));
            }
            if (l_JsonObjRefCur001.getInt("Format") > 0) {
                l_resultFormat = (ResultSet) l_callStateObj.getObject(l_JsonObjRefCur001.getInt("Format"));
                clsJavaExcel l_clsJavaExcel001 = new clsJavaExcel();
                clsJavaExcel.fnWriteAllFormats(l_resultFormat);
            }


        } catch (Exception e) {
            LOGGER.error(e);
            throw e;

        }
        return l_resultMain;

    }

    public String fnGetFieldString(ResultSet pRs, int pColIdx, JSONArray pMeta) throws SQLException, JSONException {

        JSONObject l_jsonObj = pMeta.getJSONObject(pColIdx);
        int l_ColType = l_jsonObj.getInt("ColType");
        String l_ColName = l_jsonObj.getString("ColName");
        String l_strValue = "";

        try {
            if (l_ColType == Types.BIGINT) {
                l_strValue = "" + (pRs.getInt(l_ColName));
            } else if (l_ColType == Types.BOOLEAN) {
                l_strValue = "" + (pRs.getBoolean(l_ColName));
            } else if (l_ColType == Types.CLOB) {
                l_strValue = "" + (pRs.getClob(l_ColName));
            } else if (l_ColType == Types.BLOB) {
                l_strValue = "" + (pRs.getBlob(l_ColName));
            } else if (l_ColType == Types.DOUBLE) {
                l_strValue = "" + (pRs.getDouble(l_ColName));
            } else if (l_ColType == Types.FLOAT) {
                l_strValue = "" + (pRs.getDouble(l_ColName));
            } else if (l_ColType == Types.INTEGER) {
                l_strValue = "" + (pRs.getInt(l_ColName));
            } else if (l_ColType == Types.NVARCHAR) {
                l_strValue = "" + pRs.getNString(l_ColName);
            } else if (l_ColType == Types.VARCHAR) {
                if (pRs.getString(l_ColName) != null) {
                    l_strValue = "" + pRs.getString(l_ColName).replaceAll("\n", " ").replaceAll("\r", " ");
                } else {
                    l_strValue = "";
                }
            } else if (l_ColType == Types.TINYINT) {
                l_strValue = "" + (pRs.getInt(l_ColName));
            } else if (l_ColType == Types.SMALLINT) {
                l_strValue = "" + (pRs.getInt(l_ColName));
            } else if (l_ColType == Types.DATE) {
                String strDate = new SimpleDateFormat("dd-MM-yyyy").format(pRs.getDate(l_ColName));
                l_strValue = strDate;
            } else if (l_ColType == Types.TIMESTAMP) {
                l_strValue = "" + pRs.getTimestamp(l_ColName);
            } else {
                l_strValue = "" + pRs.getString(l_ColName);
            }
        } catch (SQLException e) {
            LOGGER.error(e);
            throw e;
        }
        return l_strValue;

    }


    public JSONObject fnGetMeta(ResultSet pRs) throws SQLException, JSONException {

        JSONArray jsonArr001 = new JSONArray();
        JSONObject jsonObj = new JSONObject();
        JSONObject jsonObj001 = new JSONObject();
        JSONObject jsonObj002 = new JSONObject();
        JSONObject jsonObj003 = new JSONObject();

        String l_ColName = "";
        int l_ColType = 0;

        try {

            ResultSetMetaData l_Rsmd = pRs.getMetaData();
            int numColumns = l_Rsmd.getColumnCount();
            for (int i = 1; i < numColumns + 1; i++) {

                l_ColName = l_Rsmd.getColumnName(i);
                l_ColType = l_Rsmd.getColumnType(i);
                jsonObj002 = new JSONObject();
                jsonObj002.put("ColName", l_ColName);
                jsonObj002.put("ColType", l_ColType);
                jsonObj003 = new JSONObject();
                jsonObj003.put("ColIdx", i);
                jsonObj003.put("ColType", l_ColType);
                jsonObj001.put("ColName", jsonObj003);
                jsonArr001.put(jsonObj002);
            }
            jsonObj.put("MetaObject", jsonObj001);
            jsonObj.put("MetaArray", jsonArr001);

        } catch (SQLException | JSONException e) {

            throw e;
        }
        return jsonObj;
    }

//	public void fnCloseConnection() throws Exception {
//		try {
//			if (connection!=null)
//			{
//				connection.close();
//				connection = null;
//			}
//		} catch (Exception e) {
//			e.printStackTrace();fnLog(""+e);
//			throw e;
//		}
//	}

    public void fnLog(String pEventMsg) {
        String l_timeStamp = new SimpleDateFormat("yyyy.MM.dd.HH.mm.ss.SSS").format(new Timestamp(System.currentTimeMillis()));
        String l_String = pEventMsg + "~ at:" + l_timeStamp + "\n";
        System.out.println(l_String);
        gMsgLog += "\n" + l_String;

        if (gMsgLog.length() >= gMaxLogLength) {

            TextArr2File myLogFile = new TextArr2File();

            try {
                myLogFile.writeBuffered(gExcelDir, gLogFile, l_String, 8 * (int) myLogFile.MEG);
            } catch (Exception e) {
                e.printStackTrace();
                System.out.println("fnLog:my Log writing error:" + e);
            }

            gMsgLog = "";
        }

    }

    //Sonvh ~ 20260705 ~ Lay danh sach ROLE_CODE cua user tu Oracle
    private static List<String> getUserRoleCodes(Connection connOra, String userName) {
        List<String> roles = new ArrayList<>();
        String sql = "SELECT DISTINCT rd.ROLE_CODE " +
                     "FROM C##DATADMIN.SEC_USER_ROLES ur " +
                     "JOIN C##DATADMIN.SEC_ROLEDEF rd ON ur.ROLE_ID = rd.ROLE_ID " +
                     "WHERE LOWER(ur.USER_NAME) = LOWER(?)";
        try (PreparedStatement ps = connOra.prepareStatement(sql)) {
            ps.setString(1, userName);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) roles.add(rs.getString(1));
            }
        } catch (SQLException ex) {
            LOGGER.warn("getUserRoleCodes() failed for {}: {}", userName, ex.getMessage());
        }
        return roles;
    }

    //Sonvh ~ 20260705 ~ Goi API dong bo phan quyen sau Create/Drop View (fire-and-forget)
    private static void callSyncRoleApiAsync(List<String> roleCodes) {
        if (gSyncRoleApiUrl == null || gSyncRoleApiUrl.isEmpty()) return;
        if (roleCodes == null || roleCodes.isEmpty()) return;

        Thread t = new Thread(() -> {
            for (String roleCode : roleCodes) {
                try {
                    URL apiUrl = new URL(gSyncRoleApiUrl);
                    HttpURLConnection conn = (HttpURLConnection) apiUrl.openConnection();
                    conn.setRequestMethod("POST");
                    conn.setRequestProperty("Content-Type", "application/json");
                    conn.setRequestProperty("Authorization", "Bearer " + gSyncRoleApiToken);
                    conn.setDoOutput(true);
                    conn.setConnectTimeout(5000);
                    conn.setReadTimeout(10000);

                    byte[] body = ("{\"roleCode\":\"" + roleCode + "\"}").getBytes(StandardCharsets.UTF_8);
                    try (OutputStream os = conn.getOutputStream()) {
                        os.write(body);
                    }

                    int httpCode = conn.getResponseCode();
                    if (httpCode == 200) {
                        try (InputStream is = conn.getInputStream();
                             BufferedReader br = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8))) {
                            String resp = br.lines().reduce("", String::concat);
                            LOGGER.info("syncRole OK: roleCode={}, resp={}", roleCode, resp);
                        }
                    } else {
                        LOGGER.warn("syncRole FAILED: roleCode={}, httpCode={}", roleCode, httpCode);
                    }
                    conn.disconnect();
                } catch (Exception ex) {
                    LOGGER.warn("callSyncRoleApiAsync() error: roleCode={}, {}", roleCode, ex.getMessage());
                }
            }
        });
        t.setDaemon(true);
        t.setName("sync-role-" + System.currentTimeMillis());
        t.start();
    }

    //Sonvh~ Add Create View ~ 20260225 ~ BEGIN
    //Sonvh ~ 20260520 ~ Ghi log + metadata ApplyView trên SingleStore (không tạo view thật)
    public static JSONArray addActionView(Connection connectionSSRoot, JSONObject actionObject, String userName)
            throws SQLException, JSONException {

        long start = System.currentTimeMillis();

        String ddlAction  = actionObject.optString("DDL Action", "").trim();
        String viewName   = actionObject.optString("View Name", "").trim();
        String viewNameVi = actionObject.optString("View Name VI", "").trim();
        String schemaName = actionObject.optString("_schemaName", "vnptraw_daily").trim();

        if (viewName.isEmpty()) {
            viewName = parseViewNameFromCreateOrDrop(actionObject.optString("Create View", "").trim());
        }

        // ===== DROP: xóa physical view + log + dataset metadata =====
        if ("DROP VIEW".equalsIgnoreCase(ddlAction)) {
            try (PreparedStatement psDdl = connectionSSRoot.prepareStatement(
                    "DROP VIEW IF EXISTS " + quoteSSQualifiedName(schemaName, viewName))) {
                psDdl.executeUpdate();
            }
            try (PreparedStatement ps = connectionSSRoot.prepareStatement(
                    "DELETE FROM " + quoteSSQualifiedName(schemaName, "TBL_VIEW_DDL_AUDIT_LOG") + " WHERE LOWER(view_name) = LOWER(?)")) {
                ps.setString(1, viewName);
                ps.executeUpdate();
            }
            deleteSingleStoreDatasetMetadata(connectionSSRoot, schemaName, viewName);
            JSONArray res = okSS();
            res.getJSONObject(0).put("ExecutedTime", System.currentTimeMillis() - start);
            return res;
        }

        // ===== CREATE: lấy columns + selectSql đã chuẩn bị từ preValidateApplyView =====
        JSONArray colArr  = actionObject.optJSONArray("_columns");
        String selectSql  = actionObject.optString("_selectSql", "").trim();

        if (colArr == null || colArr.length() == 0 || selectSql.isEmpty()) {
            JSONArray res = errSS("Thiếu thông tin columns/SQL từ bước pre-validate.");
            res.getJSONObject(0).put("ExecutedTime", System.currentTimeMillis() - start);
            return res;
        }

        List<String> columns = new ArrayList<>();
        for (int i = 0; i < colArr.length(); i++) columns.add(colArr.getString(i));

        // Đọc MYID đã sinh chung từ main flow (Oracle + SS dùng cùng 1 giá trị)
        long datasetId = actionObject.optLong("_datasetId", 0);
        if (datasetId <= 0) {
            datasetId = nextSingleStoreId(connectionSSRoot, quoteSSQualifiedName(schemaName, "TBL_DATASET_INFO"));
        }
        long columnIdStart = nextSingleStoreId(connectionSSRoot, quoteSSQualifiedName(schemaName, "TBL_COLUMN_INFO"));

        boolean oldAutoCommit = connectionSSRoot.getAutoCommit();
        try {
            connectionSSRoot.setAutoCommit(false);

            insertSingleStoreViewLog(connectionSSRoot, schemaName, viewName, viewNameVi, selectSql, userName);
            insertSingleStoreDatasetInfo(connectionSSRoot, schemaName, datasetId, viewName, viewNameVi, selectSql, userName);
            insertSingleStoreColumnInfo(connectionSSRoot, schemaName, datasetId, columnIdStart, columns, userName);

            connectionSSRoot.commit();
            JSONArray res = okSS();
            res.getJSONObject(0).put("ExecutedTime", System.currentTimeMillis() - start);
            return res;

        } catch (SQLException ex) {
            try { connectionSSRoot.rollback(); } catch (SQLException rb) { LOGGER.warn("SS rollback failed: {}", rb.getMessage()); }
            JSONArray res = errSS(ex.getMessage());
            res.getJSONObject(0).put("ExecutedTime", System.currentTimeMillis() - start);
            return res;
        } finally {
            connectionSSRoot.setAutoCommit(oldAutoCommit);
        }
    }

    private static JSONArray okSS() throws JSONException {
        JSONObject ok = new JSONObject();
        ok.put("FieldList", new JSONArray());
        ok.put("Data", new JSONArray());
        ok.put("ExecutedTime", 0);   // [ADD] tránh NaN
        JSONArray arr = new JSONArray();
        arr.put(ok);
        return arr;
    }

    private static JSONArray errSS(String msg) throws JSONException {
        JSONObject obj = new JSONObject();
        obj.put("FieldList", new JSONArray());
        obj.put("Data", new JSONArray());
        obj.put("msgErrSS", msg);
        obj.put("error", "Error");
        obj.put("message", msg);
        obj.put("ExecutedTime", 0);  // [ADD] tránh NaN
        JSONArray arr = new JSONArray();
        arr.put(obj);
        return arr;
    }

    private static String validateEditorSqlRequest(JSONObject json, JSONObject actionObject, String queryEngine) {
        String selectSql = actionObject.optString("Select", "").trim();
        String selectErr = validateEditorSingleStatement(selectSql);
        if (selectErr != null) return selectErr;
        if (!startsWithEditorKeyword(selectSql, "SELECT") && !startsWithEditorKeyword(selectSql, "WITH")){
            return "SQL Editor backend only allows SELECT, CREATE VIEW, or DROP VIEW.";
        }

        String ddlAction = actionObject.optString("DDL Action", "").trim().toUpperCase(Locale.ROOT);
        String viewSql = actionObject.optString("Create View", "").trim();
        if (viewSql.isEmpty()) {
            if (!ddlAction.isEmpty() && !"SELECT".equals(ddlAction)) {
                return "Invalid SQL Editor DDL Action: " + ddlAction;
            }
            return null;
        }

        String viewErr = validateEditorSingleStatement(viewSql);
        if (viewErr != null) return viewErr;

        boolean viewIsSelect = startsWithEditorKeyword(viewSql, "SELECT") || startsWithEditorKeyword(viewSql, "WITH");
        boolean viewIsCreateOrReplace = startsWithEditorKeyword(viewSql, "CREATE OR REPLACE VIEW");
        boolean viewIsCreateView = startsWithEditorKeyword(viewSql, "CREATE VIEW");
        boolean viewIsDropView = startsWithEditorKeyword(viewSql, "DROP VIEW");

        if (ddlAction.isEmpty()) {
            if (viewIsSelect) {
                ddlAction = "SELECT";
            } else if (viewIsDropView) {
                ddlAction = "DROP VIEW";
            } else if (viewIsCreateView || viewIsCreateOrReplace) {
                ddlAction = "CREATE VIEW";
            } else {
                return "SQL Editor backend only allows SELECT, CREATE VIEW, or DROP VIEW.";
            }
        }

        if ("SELECT".equals(ddlAction)) {
            if (!viewIsSelect) {
                return "DDL Action SELECT must contain a SELECT statement.";
            }
            return null;
        }

        if ("CREATE VIEW".equals(ddlAction)) {
            if ("oracle".equalsIgnoreCase(queryEngine)) {
                return "CREATE VIEW from SQL Editor is only supported through SingleStore Apply View flow.";
            }
            if (viewIsCreateOrReplace) {
                return "CREATE OR REPLACE VIEW is not allowed from SQL Editor.";
            }
            if (!viewIsCreateView) {
                return "DDL Action CREATE VIEW must contain a CREATE VIEW statement.";
            }
            return validateEditorViewDdlRole(json);
        }

        if ("DROP VIEW".equals(ddlAction)) {
            if ("oracle".equalsIgnoreCase(queryEngine)) {
                return "DROP VIEW from SQL Editor is only supported through SingleStore Apply View flow.";
            }
            if (!viewIsDropView) {
                return "DDL Action DROP VIEW must contain a DROP VIEW statement.";
            }
            return validateEditorViewDdlRole(json);
        }

        return "SQL Editor backend only allows SELECT, CREATE VIEW, or DROP VIEW.";
    }

    private static String validateEditorSingleStatement(String sql) {
        if (sql == null || sql.trim().isEmpty()) {
            return "SQL statement is empty.";
        }
        if (hasNonTrailingSqlSemicolon(sql)) {
            return "SQL Editor backend does not allow multiple SQL statements in one request.";
        }
        return null;
    }

    private static String validateEditorViewDdlRole(JSONObject json) {
        String userName = "";
        JSONObject userData = json.optJSONObject("UserData");
        if (userData != null) {
            userName = userData.optString("User", "").trim();
        }
        if (userName.isEmpty()) {
            return "Cannot identify SQL Editor user for CREATE/DROP VIEW permission check.";
        }

        try (Connection connOra = ConnPoolHikari.getOracleConn()) {
            if (hasEditorViewDdlRole(connOra, userName)) return null;
            return "User does not have permission to execute CREATE/DROP VIEW from SQL Editor.";
        } catch (SQLException ex) {
            LOGGER.error("Cannot validate SQL Editor DDL role for user {}: {}", userName, ex.getMessage(), ex);
            return "Cannot validate CREATE/DROP VIEW permission: " + ex.getMessage();
        }
    }

    private static boolean hasEditorViewDdlRole(Connection connOra, String userName) throws SQLException {
        String sql = "SELECT COUNT(*) " +
                "FROM C##DATADMIN.SEC_USER_ROLES ur " +
                "JOIN C##DATADMIN.SEC_ROLEDEF rd ON ur.ROLE_ID = rd.ROLE_ID " +
                "WHERE LOWER(ur.USER_NAME) = LOWER(?)";
        try (PreparedStatement ps = connOra.prepareStatement(sql)) {
            ps.setString(1, userName);
            try (ResultSet rs = ps.executeQuery()) {
                return rs.next() && rs.getInt(1) > 0;
            }
        }
    }

    private static boolean startsWithEditorKeyword(String sql, String keyword) {
        return startsWithKeyword(stripLeadingSqlComments(stripTrailingSemicolon(sql)), keyword);
    }

    private static String stripLeadingSqlComments(String sql) {
        String s = sql == null ? "" : sql.trim();
        boolean changed;
        do {
            changed = false;
            if (s.startsWith("/*")) {
                int end = s.indexOf("*/", 2);
                if (end >= 0) {
                    s = s.substring(end + 2).trim();
                    changed = true;
                }
            } else if (s.startsWith("--")) {
                int end = s.indexOf('\n');
                if (end >= 0) {
                    s = s.substring(end + 1).trim();
                    changed = true;
                } else {
                    return "";
                }
            }
        } while (changed);
        return s;
    }

    private static boolean hasNonTrailingSqlSemicolon(String sql) {
        if (sql == null) return false;
        boolean inSingle = false;
        boolean inDouble = false;
        boolean inBacktick = false;
        boolean inBracket = false;
        boolean inLineComment = false;
        boolean inBlockComment = false;
        for (int i = 0; i < sql.length(); i++) {
            char c = sql.charAt(i);
            char next = (i + 1 < sql.length()) ? sql.charAt(i + 1) : '\0';

            if (inLineComment) {
                if (c == '\n' || c == '\r') inLineComment = false;
                continue;
            }
            if (inBlockComment) {
                if (c == '*' && next == '/') {
                    inBlockComment = false;
                    i++;
                }
                continue;
            }
            if (inSingle) {
                if (c == '\'' && next == '\'') {
                    i++;
                } else if (c == '\'') {
                    inSingle = false;
                }
                continue;
            }
            if (inDouble) {
                if (c == '"') inDouble = false;
                continue;
            }
            if (inBacktick) {
                if (c == '`') inBacktick = false;
                continue;
            }
            if (inBracket) {
                if (c == ']') inBracket = false;
                continue;
            }

            if (c == '-' && next == '-') {
                inLineComment = true;
                i++;
                continue;
            }
            if (c == '/' && next == '*') {
                inBlockComment = true;
                i++;
                continue;
            }
            if (c == '\'') {
                inSingle = true;
                continue;
            }
            if (c == '"') {
                inDouble = true;
                continue;
            }
            if (c == '`') {
                inBacktick = true;
                continue;
            }
            if (c == '[') {
                inBracket = true;
                continue;
            }
            if (c == ';') {
                return !sql.substring(i + 1).trim().isEmpty();
            }
        }
        return false;
    }

    private static String parseViewNameFromCreateOrDrop(String originalSql) {
        String s = originalSql.trim();
        boolean isCreateView = s.regionMatches(true, 0, "CREATE VIEW", 0, "CREATE VIEW".length())
                || s.regionMatches(true, 0, "CREATE OR REPLACE VIEW", 0, "CREATE OR REPLACE VIEW".length());
        boolean isDropView = s.regionMatches(true, 0, "DROP VIEW", 0, "DROP VIEW".length());

        if (!(isCreateView || isDropView)) return "";

        int idx = isCreateView
                ? (s.regionMatches(true, 0, "CREATE OR REPLACE VIEW", 0, "CREATE OR REPLACE VIEW".length())
                ? "CREATE OR REPLACE VIEW".length()
                : "CREATE VIEW".length())
                : "DROP VIEW".length();

        int n = s.length();
        while (idx < n && Character.isWhitespace(s.charAt(idx))) idx++;

        if (isDropView) {
            if (idx + "IF EXISTS".length() <= n && s.regionMatches(true, idx, "IF EXISTS", 0, "IF EXISTS".length())) {
                idx += "IF EXISTS".length();
                while (idx < n && Character.isWhitespace(s.charAt(idx))) idx++;
            }
        }

        int j = idx;
        while (j < n) {
            char c = s.charAt(j);
            if (Character.isWhitespace(c) || c == ';') break;
            j++;
        }
        return (j > idx) ? s.substring(idx, j) : "";
    }
    private static String extractSelectFromCreateView(String sql) {
        if (sql == null) return "";

        String s = sql.trim();
        int n = s.length();

        boolean inSingleQuote = false;
        int asPos = -1;

        for (int i = 0; i < n - 1; i++) {
            char c = s.charAt(i);

            // Handle single quotes (SQL standard: '' escapes)
            if (c == '\'') {
                if (inSingleQuote && i + 1 < n && s.charAt(i + 1) == '\'') {
                    i++; // skip escaped quote ''
                } else {
                    inSingleQuote = !inSingleQuote;
                }
                continue;
            }

            if (!inSingleQuote) {
                // Match "AS" with word boundaries
                if ((c == 'A' || c == 'a') && (s.charAt(i + 1) == 'S' || s.charAt(i + 1) == 's')) {
                    boolean leftOk  = (i == 0) || Character.isWhitespace(s.charAt(i - 1));
                    boolean rightOk = (i + 2 >= n) || Character.isWhitespace(s.charAt(i + 2));

                    if (leftOk && rightOk) {
                        asPos = i;
                        break;
                    }
                }
            }
        }

        if (asPos < 0) return ""; // Không tìm thấy AS => không extract được

        String afterAs = s.substring(asPos + 2).trim();

        // Bỏ dấu ; cuối (nếu có)
        if (afterAs.endsWith(";")) {
            afterAs = afterAs.substring(0, afterAs.length() - 1).trim();
        }

        return afterAs;
    }

    //gọi package để set CLIENT_IDENTIFIER
    private static void callSetUserOracle(Connection conn, String userName) throws SQLException {
        String plsql = "BEGIN \"C##DATADMIN\".PKG_VNPT_SEC.SET_USER(?); END;";
        try (CallableStatement cs = conn.prepareCall(plsql)) {
            cs.setString(1, userName);
            cs.execute();
        }
    }

    //Sonvh ~ 20260525 ~ Container kết quả filter cột: SQL đã clean + danh sách warnings
    private static class FilterResult {
        final String sql;
        final List<String> warnings;
        FilterResult(String sql, List<String> warnings) { this.sql = sql; this.warnings = warnings; }
    }

    private static class ApplyViewTableRef {
        final String tableNameUpper;
        final String qualifier;
        final String joinType;   // "DRIVING", "INNER", "LEFT", "RIGHT", "CROSS"
        final int onClauseEnd;   // vi tri inject predicate vao ON clause, -1 neu khong ap dung

        ApplyViewTableRef(String tableNameUpper, String qualifier) {
            this(tableNameUpper, qualifier, "DRIVING", -1);
        }
        //Sonvh ~ 20260614 ~ Bo sung joinType va onClauseEnd de inject predicate dung vi tri (ON vs WHERE)
        ApplyViewTableRef(String tableNameUpper, String qualifier, String joinType, int onClauseEnd) {
            this.tableNameUpper = tableNameUpper;
            this.qualifier = qualifier;
            this.joinType = joinType != null ? joinType : "INNER";
            this.onClauseEnd = onClauseEnd;
        }
    }

    private static class ApplyViewRlsConfig {
        final String columnLink;
        final String filterType;

        ApplyViewRlsConfig(String columnLink, String filterType) {
            this.columnLink = columnLink;
            this.filterType = normalizeRlsFilterType(filterType);
        }
    }

    private static class ApplyViewRlsPolicy {
        final String valueSql;
        final String predicateTemplate;
        final String valueDataType;
        final String noValuePredicate;
        final String valueSqlDb;

        ApplyViewRlsPolicy(String valueSql, String predicateTemplate, String valueDataType,
                           String noValuePredicate, String valueSqlDb) {
            this.valueSql = valueSql;
            this.predicateTemplate = (predicateTemplate == null || predicateTemplate.trim().isEmpty())
                    ? "<COL> IN (<VALUES>)"
                    : predicateTemplate.trim();
            this.valueDataType = (valueDataType == null || valueDataType.trim().isEmpty())
                    ? APPLY_VIEW_RLS_DEFAULT_VALUE_TYPE
                    : valueDataType.trim().toUpperCase(Locale.ROOT);
            this.noValuePredicate = (noValuePredicate == null || noValuePredicate.trim().isEmpty())
                    ? "1 = 0"
                    : noValuePredicate.trim();
            this.valueSqlDb = (valueSqlDb == null || valueSqlDb.trim().isEmpty())
                    ? "SS"
                    : valueSqlDb.trim().toUpperCase(Locale.ROOT);
        }
    }

    private static class RlsValueSql {
        final String sql;
        final List<String> bindNames;

        RlsValueSql(String sql, List<String> bindNames) {
            this.sql = sql;
            this.bindNames = bindNames;
        }
    }

    //Sonvh ~ 20260512 ~ Apply RLS cho Apply View
    private static void applyApplyViewRlsToActionObject(Connection connOra, Connection connSS,
                                                        JSONObject actionObject, String userName)
            throws SQLException {
        if (actionObject == null) return;

        String ddlAction = actionObject.optString("DDL Action", "").trim();
        String originalSql = actionObject.optString("Create View", "").trim();
        if (originalSql.isEmpty() || "DROP VIEW".equalsIgnoreCase(ddlAction)) return;

        boolean isDropView = startsWithKeyword(originalSql, "DROP VIEW");
        if (isDropView) return;

        boolean isCreateView = startsWithKeyword(originalSql, "CREATE VIEW")
                || startsWithKeyword(originalSql, "CREATE OR REPLACE VIEW");
        boolean isSelect = startsWithKeyword(originalSql, "SELECT");
        if (!isCreateView && !isSelect && !"CREATE VIEW".equalsIgnoreCase(ddlAction)) return;

        String selectPart = isCreateView ? extractSelectFromCreateView(originalSql) : originalSql;
        if (selectPart == null || selectPart.trim().isEmpty()) return;

        String filteredSelect = applyApplyViewRls(connOra, connSS, selectPart, userName);
        try {
            actionObject.put("Select", filteredSelect);
            //Sonvh ~ 20260526 ~ Dong bo SQL da gan RLS de log view dung dieu kien row
            actionObject.put("_selectSql", filteredSelect);
            if (isCreateView) {
                actionObject.put("Create View", replaceCreateViewSelect(originalSql, filteredSelect));
            } else {
                actionObject.put("Create View", filteredSelect);
            }
        } catch (JSONException ex) {
            throw new SQLException(ex.getMessage(), ex);
        }
    }

    //Sonvh ~ 20260526 ~ Gan predicate RLS generic vao SQL Apply View
    private static String applyApplyViewRls(Connection connOra, Connection connSS, String selectSql, String userName) throws SQLException {
        String sql = stripTrailingSemicolon(selectSql);
        if (sql.isEmpty()) return sql;
        if (startsWithKeyword(sql, "WITH")
                || findTopLevelKeyword(sql, "UNION", 0) >= 0
                || findTopLevelKeyword(sql, "INTERSECT", 0) >= 0
                || findTopLevelKeyword(sql, "EXCEPT", 0) >= 0
                || findTopLevelKeyword(sql, "MINUS", 0) >= 0) {
            throw new SQLException(APPLY_VIEW_RLS_UNSUPPORTED_SQL_MSG);
        }
        if (!startsWithKeyword(sql, "SELECT")) return sql;

        //Sonvh ~ 20260614 ~ Ap dung RLS de quy cho cac subquery truoc khi xu ly menh de chinh
        sql = applyRlsToSubqueries(connOra, connSS, sql, userName);

        List<ApplyViewTableRef> tableRefs = extractApplyViewTableRefs(sql);
        if (tableRefs.isEmpty()) return sql;

        Set<String> tableNames = new LinkedHashSet<>();
        for (ApplyViewTableRef ref : tableRefs) {
            tableNames.add(ref.tableNameUpper);
        }

        Map<String, ApplyViewRlsConfig> rlsConfigs = getApplyViewRlsConfigs(connOra, tableNames);
        if (rlsConfigs.isEmpty()) return sql;

        // Sonvh ~ 20260612 ~ VNP_ hoặc TD_: bypass RLS, xem toan bo du lieu
        if (hasVnpRole(connOra, userName) || hasTdRole(connOra, userName)) return sql;

        //Sonvh ~ 20260614 ~ Tach predicate: LEFT JOIN inject vao ON clause; con lai append vao WHERE
        List<String> wherePredicates = new ArrayList<>();
        List<int[]> onClausePositions = new ArrayList<>();
        List<String> onClausePredicates = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        // Cache predicate theo (filterType, qualifiedColumn) de tranh query DB lap lai
        // cho nhieu bang dung cung filter type trong mot request
        Map<String, String> predicateCache = new HashMap<>();
        for (ApplyViewTableRef ref : tableRefs) {
            ApplyViewRlsConfig config = rlsConfigs.get(ref.tableNameUpper);
            if (config == null) continue;

            String columnLink = config.columnLink;
            if (columnLink == null || columnLink.trim().isEmpty()) continue;

            String qualifiedColumn = qualifyColumn(ref.qualifier, columnLink.trim());
            String cacheKey = config.filterType + "|" + qualifiedColumn;
            String predicate = predicateCache.get(cacheKey);
            if (predicate == null) {
                predicate = buildApplyViewRlsPredicate(connOra, connSS, userName, qualifiedColumn, config.filterType);
                predicateCache.put(cacheKey, predicate == null ? "" : predicate);
            }
            if (predicate == null || predicate.trim().isEmpty()) continue;
            if ("1 = 1".equalsIgnoreCase(predicate.trim()) || "1=1".equalsIgnoreCase(predicate.trim())) continue;

            String key = ref.qualifier + "." + columnLink + "|" + config.filterType + "|" + predicate;
            if (!seen.add(key)) continue;

            if ("LEFT".equals(ref.joinType) && ref.onClauseEnd >= 0) {
                onClausePositions.add(new int[]{ref.onClauseEnd});
                onClausePredicates.add("(" + predicate + ")");
            } else {
                wherePredicates.add("(" + predicate + ")");
            }
        }

        //Sonvh ~ 20260614 ~ Inject ON clause predicates tu phai sang trai de offset khong bi lech
        if (!onClausePositions.isEmpty()) {
            int n = onClausePositions.size();
            for (int i = 0; i < n - 1; i++) {
                for (int j = i + 1; j < n; j++) {
                    if (onClausePositions.get(j)[0] > onClausePositions.get(i)[0]) {
                        int[] tmp = onClausePositions.get(i);
                        onClausePositions.set(i, onClausePositions.get(j));
                        onClausePositions.set(j, tmp);
                        String tmpP = onClausePredicates.get(i);
                        onClausePredicates.set(i, onClausePredicates.get(j));
                        onClausePredicates.set(j, tmpP);
                    }
                }
            }
            StringBuilder sbSql = new StringBuilder(sql);
            for (int i = 0; i < n; i++) {
                sbSql.insert(onClausePositions.get(i)[0], " AND " + onClausePredicates.get(i));
            }
            sql = sbSql.toString();
        }

        if (wherePredicates.isEmpty()) return sql;
        return appendTopLevelPredicate(sql, String.join(" AND ", wherePredicates));
    }

    //Sonvh ~ 20260526 ~ Lay cau hinh RLS Apply View theo table va filter type
    private static Map<String, ApplyViewRlsConfig> getApplyViewRlsConfigs(Connection connOra, Set<String> tableNamesUpper)
            throws SQLException {
        Map<String, ApplyViewRlsConfig> map = new HashMap<>();
        if (tableNamesUpper == null || tableNamesUpper.isEmpty()) return map;

        List<String> names = new ArrayList<>(tableNamesUpper);
        StringBuilder in = new StringBuilder();
        for (int i = 0; i < names.size(); i++) {
            if (i > 0) in.append(",");
            in.append("?");
        }

        String sqlNew = "SELECT UPPER(TABLE_NAME), COLUMN_LINK, NVL(FILTER_TYPE, ?) "
                + "FROM SEC_RLS_CONFIG_DEF "
                + "WHERE NVL(IS_ACTIVE, 'Y') IN ('Y', '1') "
                + "AND UPPER(TABLE_NAME) IN (" + in + ")";
        try (PreparedStatement ps = connOra.prepareStatement(sqlNew)) {
            ps.setString(1, APPLY_VIEW_RLS_DEFAULT_FILTER_TYPE);
            for (int i = 0; i < names.size(); i++) {
                ps.setString(i + 2, names.get(i));
            }
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    map.put(rs.getString(1), new ApplyViewRlsConfig(rs.getString(2), rs.getString(3)));
                }
            }
            return map;
        } catch (SQLException ex) {
            if (!isMissingRlsMetadata(ex)) throw ex;
            LOGGER.warn("SEC_RLS_CONFIG_DEF FILTER_TYPE not ready, fallback DEPT_CODE config: {}", ex.getMessage());
        }

        String sqlOld = "SELECT UPPER(TABLE_NAME), COLUMN_LINK "
                + "FROM SEC_RLS_CONFIG_DEF "
                + "WHERE NVL(IS_ACTIVE, 'Y') IN ('Y', '1') "
                + "AND UPPER(TABLE_NAME) IN (" + in + ")";
        try (PreparedStatement ps = connOra.prepareStatement(sqlOld)) {
            for (int i = 0; i < names.size(); i++) {
                ps.setString(i + 1, names.get(i));
            }
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    map.put(rs.getString(1),
                            new ApplyViewRlsConfig(rs.getString(2), APPLY_VIEW_RLS_DEFAULT_FILTER_TYPE));
                }
            }
        }
        return map;
    }

    //Sonvh ~ 20260526 ~ Build predicate RLS Apply View theo policy moi hoac fallback DEPT_CODE cu
    private static String buildApplyViewRlsPredicate(Connection connOra, Connection connSS,
                                                     String userName, String qualifiedColumn, String filterType)
            throws SQLException {
        String u = (userName == null) ? "" : userName.trim();
        if (u.isEmpty()) return "1 = 0";

        String ft = normalizeRlsFilterType(filterType);
        ApplyViewRlsPolicy policy = getApplyViewRlsPolicy(connOra, ft);
        if (policy != null) {
            return buildApplyViewRlsPredicateByPolicy(connOra, connSS, u, qualifiedColumn, ft, policy);
        }

        if (APPLY_VIEW_RLS_DEFAULT_FILTER_TYPE.equals(ft)) {
            return buildLegacyApplyViewDeptRlsPredicate(connOra, u, qualifiedColumn);
        }

        LOGGER.warn("Missing SEC_RLS_POLICY_DEF for filter type {}", ft);
        return "1 = 0";
    }

    //Sonvh ~ 20260526 ~ Lay policy RLS generic theo filter type
    private static ApplyViewRlsPolicy getApplyViewRlsPolicy(Connection connOra, String filterType) throws SQLException {
        String sql = "SELECT VALUE_SQL, PREDICATE_TEMPLATE, VALUE_DATA_TYPE, NO_VALUE_PREDICATE "
                + "FROM SEC_RLS_POLICY_DEF "
                + "WHERE NVL(IS_ACTIVE, 'Y') IN ('Y', '1') "
                + "AND UPPER(FILTER_TYPE) = ?";
        try (PreparedStatement ps = connOra.prepareStatement(sql)) {
            ps.setString(1, normalizeRlsFilterType(filterType));
            try (ResultSet rs = ps.executeQuery()) {
                if (rs.next()) {
                    String valueSql = getResultSetStringOrClob(rs, 1);
                    String predicateTemplate = getResultSetStringOrClob(rs, 2);
                    return new ApplyViewRlsPolicy(valueSql, predicateTemplate, rs.getString(3), rs.getString(4), null);
                }
            }
        } catch (SQLException ex) {
            if (!isMissingRlsMetadata(ex)) throw ex;
            LOGGER.warn("SEC_RLS_POLICY_DEF not ready, fallback legacy RLS: {}", ex.getMessage());
        }
        return null;
    }

    //Sonvh ~ 20260526 ~ Sinh predicate tu VALUE_SQL cua policy RLS
    private static String buildApplyViewRlsPredicateByPolicy(Connection connOra, Connection connSS,
                                                             String userName, String qualifiedColumn,
                                                             String filterType, ApplyViewRlsPolicy policy)
            throws SQLException {
        if (policy.valueSql == null || policy.valueSql.trim().isEmpty()) {
            return policy.noValuePredicate;
        }

        Connection connForValues = "SS".equals(policy.valueSqlDb) ? connSS : connOra;
        RlsValueSql parsed = prepareRlsValueSql(policy.valueSql);
        Set<String> values = new LinkedHashSet<>();
        try (PreparedStatement ps = connForValues.prepareStatement(parsed.sql)) {
            for (int i = 0; i < parsed.bindNames.size(); i++) {
                String bindName = parsed.bindNames.get(i);
                if ("USER_NAME".equals(bindName)) {
                    ps.setString(i + 1, userName);
                } else if ("FILTER_TYPE".equals(bindName)) {
                    ps.setString(i + 1, filterType);
                } else {
                    throw new SQLException("Bind khong ho tro trong SEC_RLS_POLICY_DEF.VALUE_SQL: :" + bindName);
                }
            }
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    String value = rs.getString(1);
                    if (value == null || value.trim().isEmpty()) continue;
                    value = value.trim();
                    if ("__ALL__".equalsIgnoreCase(value) || "*".equals(value)) {
                        return "1 = 1";
                    }
                    values.add(formatRlsScopeValue(value, policy.valueDataType));
                }
            }
        }

        // Sonvh ~ 20260528 ~ PHANVUNG_ID: union manual entries tu Oracle SEC_USER_ROLES_MANUAL
        if ("PHANVUNG_ID".equals(normalizeRlsFilterType(filterType)) && connOra != null) {
            String manualSql = "SELECT DISTINCT TO_CHAR(PHANVUNG_ID) "
                    + "FROM C##DATADMIN.SEC_USER_ROLES_MANUAL "
                    + "WHERE LOWER(USER_NAME) = LOWER(?) "
                    + "  AND UPPER(FILTER_TYPE) = 'PHANVUNG_ID' "
                    + "  AND PHANVUNG_ID IS NOT NULL "
                    + "  AND NVL(IS_ACTIVE, 'Y') = 'Y'";
            try (PreparedStatement ps = connOra.prepareStatement(manualSql)) {
                ps.setString(1, userName);
                try (ResultSet rs = ps.executeQuery()) {
                    while (rs.next()) {
                        String value = rs.getString(1);
                        if (value == null || value.trim().isEmpty()) continue;
                        value = value.trim();
                        if ("__ALL__".equalsIgnoreCase(value) || "*".equals(value)) return "1 = 1";
                        values.add(formatRlsScopeValue(value, policy.valueDataType));
                    }
                }
            }
        }

        // Sonvh ~ 20260630 ~ PHANVUNG_ID: union tu SEC_ROLE_PHANVUNG_EXT theo province role (HNI_DEV -> SCOPE_CODE=HNI)
        if ("PHANVUNG_ID".equals(normalizeRlsFilterType(filterType)) && connOra != null) {
            String extSql = "SELECT DISTINCT TO_CHAR(e.PHANVUNG_ID) "
                    + "FROM C##DATADMIN.SEC_ROLE_PHANVUNG_EXT e "
                    + "WHERE e.SCOPE_CODE IN ( "
                    + "  SELECT SUBSTR(rd.ROLE_CODE, 1, INSTR(rd.ROLE_CODE, '_') - 1) "
                    + "  FROM C##DATADMIN.SEC_USER_ROLES ur "
                    + "  JOIN C##DATADMIN.SEC_ROLEDEF rd ON ur.ROLE_ID = rd.ROLE_ID "
                    + "  JOIN C##DATADMIN.DIC_VTTTP_PROVINCE p "
                    + "    ON p.COD = SUBSTR(rd.ROLE_CODE, 1, INSTR(rd.ROLE_CODE, '_') - 1) "
                    + "  WHERE LOWER(ur.USER_NAME) = LOWER(?) "
                    + ") AND NVL(e.IS_ACTIVE, 'Y') = 'Y' "
                    + "  AND e.PHANVUNG_ID IS NOT NULL";
            try (PreparedStatement ps = connOra.prepareStatement(extSql)) {
                ps.setString(1, userName);
                try (ResultSet rs = ps.executeQuery()) {
                    while (rs.next()) {
                        String value = rs.getString(1);
                        if (value == null || value.trim().isEmpty()) continue;
                        value = value.trim();
                        if ("__ALL__".equalsIgnoreCase(value) || "*".equals(value)) return "1 = 1";
                        values.add(formatRlsScopeValue(value, policy.valueDataType));
                    }
                }
            }
        }

        if (values.isEmpty()) return policy.noValuePredicate;
        String valueList = String.join(",", values);
        return policy.predicateTemplate
                .replace("<COL>", qualifiedColumn)
                .replace("<VALUES>", valueList)
                .replace("<FILTER_TYPE>", filterType);
    }

    //Sonvh ~ 20260526 ~ Fallback DEPT_CODE theo view RLS cu
    private static String buildLegacyApplyViewDeptRlsPredicate(Connection connOra, String userName, String qualifiedColumn)
            throws SQLException {
        String sqlGlobal = "SELECT COUNT(*) FROM C##DATADMIN.VW_USER_RLS_WHERE "
                + "WHERE LOWER(USER_NAME) = LOWER(?) AND WHERE_TEMPLATE = '1 = 1'";
        try (PreparedStatement ps = connOra.prepareStatement(sqlGlobal)) {
            ps.setString(1, userName);
            try (ResultSet rs = ps.executeQuery()) {
                if (rs.next() && rs.getInt(1) > 0) {
                    return "1 = 1";
                }
            }
        }

        List<String> parts = new ArrayList<>();
        String sqlTemplates = "SELECT DISTINCT WHERE_TEMPLATE "
                + "FROM C##DATADMIN.VW_USER_RLS_WHERE "
                + "WHERE LOWER(USER_NAME) = LOWER(?) "
                + "AND NVL(ORG_MODEL, 'UNKNOWN') <> 'FLAT_ROOT' "
                + "AND WHERE_TEMPLATE IS NOT NULL "
                + "AND WHERE_TEMPLATE <> '1 = 1' "
                + "ORDER BY WHERE_TEMPLATE";
        try (PreparedStatement ps = connOra.prepareStatement(sqlTemplates)) {
            ps.setString(1, userName);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    String template = rs.getString(1);
                    if (template != null && !template.trim().isEmpty()) {
                        parts.add("(" + template.replace("<COL>", qualifiedColumn) + ")");
                    }
                }
            }
        }

        List<String> flatDepartments = new ArrayList<>();
        String sqlFlat = "SELECT DISTINCT W2.DEPARTMENT_CODE "
                + "FROM C##DATADMIN.VW_USER_RLS_WHERE W1 "
                + "JOIN C##DATADMIN.VW_USER_RLS_WHERE W2 "
                + "ON W1.PARENT_CODE = W2.PARENT_CODE AND W2.ORG_MODEL = 'FLAT_ROOT' "
                + "WHERE LOWER(W1.USER_NAME) = LOWER(?) "
                + "AND W1.ORG_MODEL = 'FLAT_ROOT' "
                + "AND ( "
                + "  (W1.ROLE_LEVEL = 'DIR' AND W2.ROLE_LEVEL IN ('DIR','HOD','STF')) "
                + "  OR (W1.ROLE_LEVEL = 'HOD' AND W2.ROLE_LEVEL IN ('HOD','STF')) "
                + "  OR (W1.ROLE_LEVEL = 'STF' AND W2.ROLE_LEVEL IN ('STF')) "
                + ") "
                + "ORDER BY W2.DEPARTMENT_CODE";
        try (PreparedStatement ps = connOra.prepareStatement(sqlFlat)) {
            ps.setString(1, userName);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    String dept = rs.getString(1);
                    if (dept != null && !dept.trim().isEmpty()) {
                        flatDepartments.add("'" + dept.replace("'", "''") + "'");
                    }
                }
            }
        }

        if (!flatDepartments.isEmpty()) {
            parts.add("(" + qualifiedColumn + " IN (" + String.join(",", flatDepartments) + "))");
        }

        if (parts.isEmpty()) return "1 = 0";
        return String.join(" OR ", parts);
    }

    //Sonvh ~ 20260603 ~ Kiem tra user co role VNP_ de bypass RLS
    private static boolean hasVnpRole(Connection connOra, String userName) throws SQLException {
        String sql = "SELECT COUNT(*) FROM SEC_USER_ROLES UR "
                + "JOIN SEC_ROLEDEF R ON UR.ROLE_ID = R.ROLE_ID "
                + "WHERE LOWER(UR.USER_NAME) = LOWER(?) "
                + "AND UPPER(R.ROLE_CODE) LIKE 'VNP\\_%' ESCAPE '\\'";
        try (PreparedStatement ps = connOra.prepareStatement(sql)) {
            ps.setString(1, userName);
            try (ResultSet rs = ps.executeQuery()) {
                return rs.next() && rs.getInt(1) > 0;
            }
        }
    }

    //Sonvh ~ 20260612 ~ Kiem tra user co role TD_ de bypass RLS + table + column permission
    private static boolean hasTdRole(Connection connOra, String userName) throws SQLException {
        String sql = "SELECT COUNT(*) FROM SEC_USER_ROLES UR "
                + "JOIN SEC_ROLEDEF R ON UR.ROLE_ID = R.ROLE_ID "
                + "WHERE LOWER(UR.USER_NAME) = LOWER(?) "
                + "AND UPPER(R.ROLE_CODE) LIKE 'TD\\_%' ESCAPE '\\'";
        try (PreparedStatement ps = connOra.prepareStatement(sql)) {
            ps.setString(1, userName);
            try (ResultSet rs = ps.executeQuery()) {
                return rs.next() && rs.getInt(1) > 0;
            }
        }
    }

    //Sonvh ~ 20260526 ~ Chuan hoa filter type RLS
    private static String normalizeRlsFilterType(String filterType) {
        String ft = (filterType == null) ? "" : filterType.trim();
        if (ft.isEmpty()) ft = APPLY_VIEW_RLS_DEFAULT_FILTER_TYPE;
        return ft.toUpperCase(Locale.ROOT);
    }

    //Sonvh ~ 20260526 ~ Nhan dien loi metadata RLS chua rollout
    private static boolean isMissingRlsMetadata(SQLException ex) {
        int code = ex.getErrorCode();
        return code == 942 || code == 904;
    }

    //Sonvh ~ 20260526 ~ Doc gia tri policy dang String hoac CLOB
    private static String getResultSetStringOrClob(ResultSet rs, int index) throws SQLException {
        Object value = rs.getObject(index);
        if (value == null) return null;
        if (value instanceof Clob) return convertClobToString((Clob) value);
        return rs.getString(index);
    }

    //Sonvh ~ 20260526 ~ Chuyen named bind policy thanh PreparedStatement bind
    private static RlsValueSql prepareRlsValueSql(String valueSql) throws SQLException {
        String sql = stripTrailingSemicolon(valueSql);
        if (sql.isEmpty() || (!startsWithKeyword(sql, "SELECT") && !startsWithKeyword(sql, "WITH"))) {
            throw new SQLException("SEC_RLS_POLICY_DEF.VALUE_SQL chi duoc phep bat dau bang SELECT hoac WITH.");
        }

        StringBuilder out = new StringBuilder();
        List<String> bindNames = new ArrayList<>();
        boolean inSingleQuote = false;
        boolean inDoubleQuote = false;

        for (int i = 0; i < sql.length(); i++) {
            char c = sql.charAt(i);
            if (c == '\'' && !inDoubleQuote) {
                out.append(c);
                if (inSingleQuote && i + 1 < sql.length() && sql.charAt(i + 1) == '\'') {
                    out.append(sql.charAt(i + 1));
                    i++;
                } else {
                    inSingleQuote = !inSingleQuote;
                }
                continue;
            }
            if (c == '"' && !inSingleQuote) {
                inDoubleQuote = !inDoubleQuote;
                out.append(c);
                continue;
            }
            if (!inSingleQuote && !inDoubleQuote && c == ':' && i + 1 < sql.length()
                    && isSqlWordChar(sql.charAt(i + 1))) {
                int j = i + 1;
                while (j < sql.length() && isSqlWordChar(sql.charAt(j))) j++;
                String bindName = sql.substring(i + 1, j).toUpperCase(Locale.ROOT);
                bindNames.add(bindName);
                out.append("?");
                i = j - 1;
                continue;
            }
            out.append(c);
        }

        return new RlsValueSql(out.toString(), bindNames);
    }

    //Sonvh ~ 20260526 ~ Format gia tri scope de ghep predicate SingleStore
    private static String formatRlsScopeValue(String value, String valueDataType) throws SQLException {
        String type = (valueDataType == null || valueDataType.trim().isEmpty())
                ? APPLY_VIEW_RLS_DEFAULT_VALUE_TYPE
                : valueDataType.trim().toUpperCase(Locale.ROOT);
        if (type.contains("NUMBER") || type.contains("NUMERIC") || type.contains("INTEGER")
                || type.equals("INT") || type.equals("DECIMAL")) {
            if (!value.matches("[-+]?\\d+(\\.\\d+)?")) {
                throw new SQLException("Gia tri RLS NUMBER khong hop le: " + value);
            }
            return value;
        }
        return "'" + value.replace("'", "''") + "'";
    }

    //Sonvh ~ 20260614 ~ Them joinType detection va null-check ref cho truong hop subquery
    private static List<ApplyViewTableRef> extractApplyViewTableRefs(String sql) throws SQLException {
        List<ApplyViewTableRef> refs = new ArrayList<>();
        int pos = 0;
        while (pos < sql.length()) {
            int fromPos = findTopLevelKeyword(sql, "FROM", pos);
            int joinPos = findTopLevelKeyword(sql, "JOIN", pos);
            int keywordPos;
            String keyword;
            if (fromPos < 0 && joinPos < 0) break;
            if (fromPos >= 0 && (joinPos < 0 || fromPos < joinPos)) {
                keywordPos = fromPos;
                keyword = "FROM";
            } else {
                keywordPos = joinPos;
                keyword = "JOIN";
            }

            String joinType = "DRIVING";
            if ("JOIN".equals(keyword)) {
                joinType = getJoinType(sql, keywordPos);
            }

            int nameStart = skipWhitespace(sql, keywordPos + keyword.length());
            ParseTableResult parsed = parseApplyViewTableRef(sql, nameStart, keywordPos, joinType);
            if (parsed.ref != null) refs.add(parsed.ref);
            pos = parsed.nextPos;

            if ("FROM".equals(keyword)) {
                while (true) {
                    int commaPos = skipWhitespace(sql, pos);
                    if (commaPos >= sql.length() || sql.charAt(commaPos) != ',') break;
                    parsed = parseApplyViewTableRef(sql, skipWhitespace(sql, commaPos + 1), commaPos, "DRIVING");
                    if (parsed.ref != null) refs.add(parsed.ref);
                    pos = parsed.nextPos;
                }
            }

            pos = Math.max(pos, keywordPos + keyword.length());
        }
        return refs;
    }

    private static class ParseTableResult {
        final ApplyViewTableRef ref;
        final int nextPos;

        ParseTableResult(ApplyViewTableRef ref, int nextPos) {
            this.ref = ref;
            this.nextPos = nextPos;
        }
    }

    //Sonvh ~ 20260614 ~ Xu ly subquery (tra null ref), tinh onClauseEnd cho LEFT JOIN
    private static ParseTableResult parseApplyViewTableRef(String sql, int nameStart, int joinKeywordPos, String joinType) throws SQLException {
        if (nameStart >= sql.length()) {
            return new ParseTableResult(null, nameStart);
        }

        if (sql.charAt(nameStart) == '(') {
            // Subquery trong FROM/JOIN: bo qua, tra ve null ref va vi tri sau close paren
            int closeParen = findMatchingCloseParen(sql, nameStart);
            if (closeParen < 0) throw new SQLException(APPLY_VIEW_RLS_UNSUPPORTED_SQL_MSG);
            int aliasPos = skipWhitespace(sql, closeParen + 1);
            int nextPos = closeParen + 1;
            if (isKeywordAt(sql, aliasPos, "AS")) {
                int aliasStart = skipWhitespace(sql, aliasPos + 2);
                int aliasEnd = readSqlNameEnd(sql, aliasStart);
                if (aliasEnd > aliasStart) nextPos = aliasEnd;
            } else {
                int aliasEnd = readSqlNameEnd(sql, aliasPos);
                if (aliasEnd > aliasPos) {
                    String aliasToken = sql.substring(aliasPos, aliasEnd).trim();
                    if (!isAliasStopWord(aliasToken)) nextPos = aliasEnd;
                }
            }
            return new ParseTableResult(null, nextPos);
        }

        int nameEnd = readSqlNameEnd(sql, nameStart);
        if (nameEnd <= nameStart) {
            throw new SQLException(APPLY_VIEW_RLS_UNSUPPORTED_SQL_MSG);
        }

        String tableToken = sql.substring(nameStart, nameEnd).trim();
        String tableNameUpper = getBaseSqlNameUpper(tableToken);
        String qualifier = getDefaultQualifier(tableToken);

        int aliasPos = skipWhitespace(sql, nameEnd);
        int nextPos = nameEnd;
        if (isKeywordAt(sql, aliasPos, "AS")) {
            int aliasStart = skipWhitespace(sql, aliasPos + 2);
            int aliasEnd = readSqlNameEnd(sql, aliasStart);
            if (aliasEnd > aliasStart) {
                qualifier = sql.substring(aliasStart, aliasEnd).trim();
                nextPos = aliasEnd;
            }
        } else {
            int aliasEnd = readSqlNameEnd(sql, aliasPos);
            if (aliasEnd > aliasPos) {
                String aliasToken = sql.substring(aliasPos, aliasEnd).trim();
                if (!isAliasStopWord(aliasToken)) {
                    qualifier = aliasToken;
                    nextPos = aliasEnd;
                }
            }
        }

        int onClauseEnd = -1;
        if ("LEFT".equals(joinType)) {
            onClauseEnd = findOnClauseEnd(sql, nextPos);
        }

        return new ParseTableResult(new ApplyViewTableRef(tableNameUpper, qualifier, joinType, onClauseEnd), nextPos);
    }

    //Sonvh ~ 20260614 ~ Ap dung RLS de quy cho tat ca (SELECT...) o depth 0 trong SQL
    private static String applyRlsToSubqueries(Connection connOra, Connection connSS, String sql, String userName) throws SQLException {
        List<int[]> spans = findTopLevelSelectSpans(sql);
        if (spans.isEmpty()) return sql;
        StringBuilder result = new StringBuilder();
        int lastEnd = 0;
        for (int[] span : spans) {
            int openParen = span[0];
            int closeParen = span[1];
            int selectStart = span[2];
            result.append(sql, lastEnd, openParen + 1);
            String innerSql = sql.substring(selectStart, closeParen).trim();
            String rlsInner;
            try {
                rlsInner = applyApplyViewRls(connOra, connSS, innerSql, userName);
            } catch (SQLException e) {
                rlsInner = innerSql;
            }
            result.append(rlsInner);
            result.append(")");
            lastEnd = closeParen + 1;
        }
        result.append(sql, lastEnd, sql.length());
        return result.toString();
    }

    //Sonvh ~ 20260614 ~ Tim cac span (SELECT...) o depth 0, tra ve [{openParen, closeParen, selectStart}]
    private static List<int[]> findTopLevelSelectSpans(String sql) {
        List<int[]> spans = new ArrayList<>();
        boolean inSingle = false, inDouble = false, inBacktick = false, inBracket = false;
        int depth = 0;
        int n = sql.length();
        for (int i = 0; i < n; i++) {
            char c = sql.charAt(i);
            if (!inDouble && !inBacktick && !inBracket && c == '\'') {
                if (inSingle && i + 1 < n && sql.charAt(i + 1) == '\'') i++;
                else inSingle = !inSingle;
                continue;
            }
            if (!inSingle && !inBacktick && !inBracket && c == '"') { inDouble = !inDouble; continue; }
            if (!inSingle && !inDouble && !inBracket && c == '`') { inBacktick = !inBacktick; continue; }
            if (!inSingle && !inDouble && !inBacktick && c == '[') { inBracket = true; continue; }
            if (inBracket && c == ']') { inBracket = false; continue; }
            if (inSingle || inDouble || inBacktick || inBracket) continue;
            if (c == '-' && i + 1 < n && sql.charAt(i + 1) == '-') {
                int end = sql.indexOf('\n', i + 2); i = end < 0 ? n : end; continue;
            }
            if (c == '/' && i + 1 < n && sql.charAt(i + 1) == '*') {
                int end = sql.indexOf("*/", i + 2); i = end < 0 ? n : end + 1; continue;
            }
            if (c == '(') {
                if (depth == 0) {
                    int selectStart = skipWhitespace(sql, i + 1);
                    if (isKeywordAt(sql, selectStart, "SELECT")) {
                        int closeParen = findMatchingCloseParen(sql, i);
                        if (closeParen > i) {
                            spans.add(new int[]{i, closeParen, selectStart});
                            i = closeParen;
                            continue;
                        }
                    }
                }
                depth++;
            } else if (c == ')') {
                if (depth > 0) depth--;
            }
        }
        return spans;
    }

    //Sonvh ~ 20260614 ~ Tim vi tri dong ngoac ) tuong ung voi mo ngoac tai openParen
    private static int findMatchingCloseParen(String sql, int openParen) {
        boolean inSingle = false, inDouble = false, inBacktick = false, inBracket = false;
        int depth = 0;
        int n = sql.length();
        for (int i = openParen; i < n; i++) {
            char c = sql.charAt(i);
            if (!inDouble && !inBacktick && !inBracket && c == '\'') {
                if (inSingle && i + 1 < n && sql.charAt(i + 1) == '\'') i++;
                else inSingle = !inSingle;
                continue;
            }
            if (!inSingle && !inBacktick && !inBracket && c == '"') { inDouble = !inDouble; continue; }
            if (!inSingle && !inDouble && !inBracket && c == '`') { inBacktick = !inBacktick; continue; }
            if (!inSingle && !inDouble && !inBacktick && c == '[') { inBracket = true; continue; }
            if (inBracket && c == ']') { inBracket = false; continue; }
            if (inSingle || inDouble || inBacktick || inBracket) continue;
            if (c == '(') depth++;
            else if (c == ')') { if (--depth == 0) return i; }
        }
        return -1;
    }

    //Sonvh ~ 20260614 ~ Xac dinh loai JOIN (LEFT/RIGHT/INNER/CROSS) tu vi tri tu khoa JOIN
    private static String getJoinType(String sql, int joinPos) {
        int i = joinPos - 1;
        while (i >= 0 && Character.isWhitespace(sql.charAt(i))) i--;
        if (i < 0) return "INNER";
        int wordEnd = i + 1;
        while (i >= 0 && isSqlWordChar(sql.charAt(i))) i--;
        String word = sql.substring(i + 1, wordEnd).toUpperCase(Locale.ROOT);
        if ("LEFT".equals(word)) return "LEFT";
        if ("RIGHT".equals(word)) return "RIGHT";
        if ("CROSS".equals(word)) return "CROSS";
        if ("FULL".equals(word)) return "LEFT";
        if ("OUTER".equals(word)) {
            int j = i;
            while (j >= 0 && Character.isWhitespace(sql.charAt(j))) j--;
            if (j < 0) return "INNER";
            int w2End = j + 1;
            while (j >= 0 && isSqlWordChar(sql.charAt(j))) j--;
            String w2 = sql.substring(j + 1, w2End).toUpperCase(Locale.ROOT);
            if ("LEFT".equals(w2)) return "LEFT";
            if ("RIGHT".equals(w2)) return "RIGHT";
        }
        return "INNER";
    }

    //Sonvh ~ 20260614 ~ Tim vi tri cuoi ON clause de inject predicate RLS cho LEFT JOIN
    private static int findOnClauseEnd(String sql, int afterAliasPos) {
        int onPos = findTopLevelKeyword(sql, "ON", afterAliasPos);
        if (onPos < 0) return -1;
        int nextBoundary = findFirstTopLevelKeyword(sql, onPos + 2,
                "JOIN", "WHERE", "GROUP BY", "HAVING", "ORDER BY", "LIMIT", "OFFSET", "FETCH",
                "UNION", "INTERSECT", "EXCEPT", "MINUS");
        if (nextBoundary < 0) return sql.length();
        return backUpBeforeJoinQualifier(sql, nextBoundary);
    }

    //Sonvh ~ 20260614 ~ Lui ve truoc qualifier (LEFT/RIGHT/INNER/CROSS/FULL/OUTER) truoc tu khoa JOIN
    private static int backUpBeforeJoinQualifier(String sql, int keywordPos) {
        int i = keywordPos - 1;
        while (i >= 0 && Character.isWhitespace(sql.charAt(i))) i--;
        if (i < 0) return keywordPos;
        int resultPos = keywordPos;
        while (i >= 0) {
            int wordEnd = i + 1;
            while (i >= 0 && isSqlWordChar(sql.charAt(i))) i--;
            if (i + 1 >= wordEnd) break;
            String word = sql.substring(i + 1, wordEnd).toUpperCase(Locale.ROOT);
            if ("LEFT".equals(word) || "RIGHT".equals(word) || "INNER".equals(word)
                    || "CROSS".equals(word) || "FULL".equals(word) || "OUTER".equals(word)) {
                resultPos = i + 1;
                while (i >= 0 && Character.isWhitespace(sql.charAt(i))) i--;
            } else {
                break;
            }
        }
        return resultPos;
    }

    private static boolean isAliasStopWord(String token) {
        if (token == null || token.trim().isEmpty()) return true;
        String t = cleanSqlName(token).toUpperCase(Locale.ROOT);
        return Arrays.asList(
                "ON", "WHERE", "GROUP", "ORDER", "HAVING", "LIMIT", "OFFSET", "FETCH",
                "JOIN", "LEFT", "RIGHT", "INNER", "FULL", "CROSS", "UNION", "INTERSECT",
                "EXCEPT", "MINUS", "USING", "USE", "FORCE", "IGNORE", "STRAIGHT_JOIN"
        ).contains(t);
    }

    private static String appendTopLevelPredicate(String sql, String predicate) {
        int wherePos = findTopLevelKeyword(sql, "WHERE", 0);
        int tailSearchFrom = wherePos >= 0 ? wherePos + "WHERE".length() : 0;
        int tailPos = findFirstTopLevelKeyword(sql, tailSearchFrom,
                "GROUP BY", "HAVING", "ORDER BY", "LIMIT", "OFFSET", "FETCH", "FOR UPDATE");

        if (wherePos >= 0) {
            int conditionStart = wherePos + "WHERE".length();
            int conditionEnd = tailPos >= 0 ? tailPos : sql.length();
            String beforeWhere = sql.substring(0, wherePos);
            String currentWhere = sql.substring(conditionStart, conditionEnd).trim();
            String tail = sql.substring(conditionEnd);
            String tailOut = tail.trim().isEmpty() ? "" : " " + tail.trim();
            if (currentWhere.isEmpty()) {
                return beforeWhere + "WHERE " + predicate + tailOut;
            }
            return beforeWhere + "WHERE (" + currentWhere + ") AND (" + predicate + ")" + tailOut;
        }

        int insertPos = tailPos >= 0 ? tailPos : sql.length();
        return sql.substring(0, insertPos) + " WHERE " + predicate + " " + sql.substring(insertPos).trim();
    }

    private static String replaceCreateViewSelect(String originalSql, String filteredSelect) {
        int asPos = findCreateViewAsPosition(originalSql);
        if (asPos < 0) return originalSql;
        return originalSql.substring(0, asPos + 2).trim() + " " + filteredSelect;
    }

    private static int findCreateViewAsPosition(String sql) {
        if (sql == null) return -1;
        boolean inSingleQuote = false;
        int n = sql.length();
        for (int i = 0; i < n - 1; i++) {
            char c = sql.charAt(i);
            if (c == '\'') {
                if (inSingleQuote && i + 1 < n && sql.charAt(i + 1) == '\'') {
                    i++;
                } else {
                    inSingleQuote = !inSingleQuote;
                }
                continue;
            }
            if (!inSingleQuote && (c == 'A' || c == 'a')
                    && (sql.charAt(i + 1) == 'S' || sql.charAt(i + 1) == 's')) {
                boolean leftOk = (i == 0) || Character.isWhitespace(sql.charAt(i - 1));
                boolean rightOk = (i + 2 >= n) || Character.isWhitespace(sql.charAt(i + 2));
                if (leftOk && rightOk) return i;
            }
        }
        return -1;
    }

    private static int findFirstTopLevelKeyword(String sql, int from, String... keywords) {
        int best = -1;
        for (String keyword : keywords) {
            int pos = findTopLevelKeyword(sql, keyword, from);
            if (pos >= 0 && (best < 0 || pos < best)) {
                best = pos;
            }
        }
        return best;
    }

    private static int findTopLevelKeyword(String sql, String keyword, int from) {
        boolean inSingle = false;
        boolean inDouble = false;
        boolean inBacktick = false;
        boolean inBracket = false;
        int depth = 0;

        for (int i = Math.max(0, from); i < sql.length(); i++) {
            char c = sql.charAt(i);

            if (!inSingle && !inDouble && !inBacktick && !inBracket) {
                if (c == '-' && i + 1 < sql.length() && sql.charAt(i + 1) == '-') {
                    int end = sql.indexOf('\n', i + 2);
                    if (end < 0) return -1;
                    i = end;
                    continue;
                }
                if (c == '/' && i + 1 < sql.length() && sql.charAt(i + 1) == '*') {
                    int end = sql.indexOf("*/", i + 2);
                    if (end < 0) return -1;
                    i = end + 1;
                    continue;
                }
            }

            if (!inDouble && !inBacktick && !inBracket && c == '\'') {
                if (inSingle && i + 1 < sql.length() && sql.charAt(i + 1) == '\'') {
                    i++;
                } else {
                    inSingle = !inSingle;
                }
                continue;
            }
            if (!inSingle && !inBacktick && !inBracket && c == '"') {
                inDouble = !inDouble;
                continue;
            }
            if (!inSingle && !inDouble && !inBracket && c == '`') {
                inBacktick = !inBacktick;
                continue;
            }
            if (!inSingle && !inDouble && !inBacktick && c == '[') {
                inBracket = true;
                continue;
            }
            if (inBracket && c == ']') {
                inBracket = false;
                continue;
            }

            if (inSingle || inDouble || inBacktick || inBracket) continue;
            if (c == '(') {
                depth++;
                continue;
            }
            if (c == ')') {
                if (depth > 0) depth--;
                continue;
            }
            if (depth == 0 && isKeywordAt(sql, i, keyword)) {
                return i;
            }
        }
        return -1;
    }

    private static boolean hasNestedSelect(String sql) {
        boolean inSingle = false;
        boolean inDouble = false;
        boolean inBacktick = false;
        boolean inBracket = false;
        int depth = 0;

        for (int i = 0; i < sql.length(); i++) {
            char c = sql.charAt(i);

            if (!inSingle && !inDouble && !inBacktick && !inBracket) {
                if (c == '-' && i + 1 < sql.length() && sql.charAt(i + 1) == '-') {
                    int end = sql.indexOf('\n', i + 2);
                    if (end < 0) return false;
                    i = end;
                    continue;
                }
                if (c == '/' && i + 1 < sql.length() && sql.charAt(i + 1) == '*') {
                    int end = sql.indexOf("*/", i + 2);
                    if (end < 0) return false;
                    i = end + 1;
                    continue;
                }
            }

            if (!inDouble && !inBacktick && !inBracket && c == '\'') {
                if (inSingle && i + 1 < sql.length() && sql.charAt(i + 1) == '\'') {
                    i++;
                } else {
                    inSingle = !inSingle;
                }
                continue;
            }
            if (!inSingle && !inBacktick && !inBracket && c == '"') {
                inDouble = !inDouble;
                continue;
            }
            if (!inSingle && !inDouble && !inBracket && c == '`') {
                inBacktick = !inBacktick;
                continue;
            }
            if (!inSingle && !inDouble && !inBacktick && c == '[') {
                inBracket = true;
                continue;
            }
            if (inBracket && c == ']') {
                inBracket = false;
                continue;
            }

            if (inSingle || inDouble || inBacktick || inBracket) continue;
            if (c == '(') {
                depth++;
                continue;
            }
            if (c == ')') {
                if (depth > 0) depth--;
                continue;
            }
            if (depth > 0 && isKeywordAt(sql, i, "SELECT")) {
                return true;
            }
        }
        return false;
    }

    private static boolean isKeywordAt(String sql, int pos, String keyword) {
        if (pos < 0 || pos >= sql.length()) return false;
        String[] parts = keyword.trim().split("\\s+");
        int cursor = pos;

        if (pos > 0 && isSqlWordChar(sql.charAt(pos - 1))) return false;
        for (int i = 0; i < parts.length; i++) {
            if (i > 0) {
                int wsStart = cursor;
                cursor = skipWhitespace(sql, cursor);
                if (cursor == wsStart) return false;
            }
            String part = parts[i];
            if (cursor + part.length() > sql.length()) return false;
            if (!sql.regionMatches(true, cursor, part, 0, part.length())) return false;
            cursor += part.length();
        }
        return cursor >= sql.length() || !isSqlWordChar(sql.charAt(cursor));
    }

    private static boolean startsWithKeyword(String sql, String keyword) {
        if (sql == null) return false;
        int pos = skipWhitespace(sql, 0);
        return isKeywordAt(sql, pos, keyword);
    }

    private static int skipWhitespace(String sql, int pos) {
        int i = Math.max(0, pos);
        while (i < sql.length() && Character.isWhitespace(sql.charAt(i))) i++;
        return i;
    }

    private static int readSqlNameEnd(String sql, int start) {
        int i = skipWhitespace(sql, start);
        while (i < sql.length()) {
            char c = sql.charAt(i);
            if (c == '"') {
                i = readQuotedIdentifierEnd(sql, i, '"');
                continue;
            }
            if (c == '`') {
                i = readQuotedIdentifierEnd(sql, i, '`');
                continue;
            }
            if (c == '[') {
                int end = sql.indexOf(']', i + 1);
                i = end < 0 ? sql.length() : end + 1;
                continue;
            }
            if (isSqlWordChar(c) || c == '.') {
                i++;
                continue;
            }
            break;
        }
        return i;
    }

    private static int readQuotedIdentifierEnd(String sql, int start, char quote) {
        int i = start + 1;
        while (i < sql.length()) {
            if (sql.charAt(i) == quote) return i + 1;
            i++;
        }
        return sql.length();
    }

    private static boolean isSqlWordChar(char c) {
        return Character.isLetterOrDigit(c) || c == '_' || c == '$' || c == '#';
    }

    private static String getBaseSqlNameUpper(String sqlName) {
        String cleaned = sqlName == null ? "" : sqlName.trim().replaceAll("\\s*\\.\\s*", ".");
        int dot = cleaned.lastIndexOf('.');
        String base = dot >= 0 ? cleaned.substring(dot + 1) : cleaned;
        base = cleanSqlName(base);
        return base.toUpperCase(Locale.ROOT);
    }

    private static String getDefaultQualifier(String sqlName) {
        String s = sqlName == null ? "" : sqlName.trim().replaceAll("\\s*\\.\\s*", ".");
        int dot = s.lastIndexOf('.');
        return dot >= 0 ? s.substring(dot + 1).trim() : s;
    }

    private static String cleanSqlName(String sqlName) {
        if (sqlName == null) return "";
        String s = sqlName.trim();
        if ((s.startsWith("\"") && s.endsWith("\""))
                || (s.startsWith("`") && s.endsWith("`"))
                || (s.startsWith("[") && s.endsWith("]"))) {
            s = s.substring(1, s.length() - 1);
        }
        return s;
    }

    private static String qualifyColumn(String qualifier, String columnName) {
        String col = columnName == null ? "" : columnName.trim();
        String q = qualifier == null ? "" : qualifier.trim();
        if (q.isEmpty()) return col;
        return q + "." + col;
    }

    private static String stripTrailingSemicolon(String sql) {
        if (sql == null) return "";
        String s = sql.trim();
        while (s.endsWith(";")) {
            s = s.substring(0, s.length() - 1).trim();
        }
        return s;
    }

    //check lỗi trong JSONArray trả về
    private static boolean hasError(JSONArray arr, String key) {
        if (arr == null || arr.length() == 0) return false;
        JSONObject o = arr.optJSONObject(0);
        return o != null && o.has(key) && o.optString(key, "").trim().length() > 0;
    }

    //Sonvh ~ 20260520 ~ Tạo Oracle skeleton view (columns từ SS) + phân quyền + ghi log
    private static JSONArray handleOracleViewDDL(Connection conn, JSONObject actionObject, String userName)
            throws SQLException, JSONException {

        long start = System.currentTimeMillis();

        if (actionObject == null) {
            JSONArray res = errSS("Thiếu ActionObject.");
            res.getJSONObject(0).put("ExecutedTime", System.currentTimeMillis() - start);
            return res;
        }

        String originalSql = actionObject.optString("Create View", "").trim();
        String ddlAction   = actionObject.optString("DDL Action", "").trim();
        String viewName    = actionObject.optString("View Name", "").trim();
        String viewNameVi  = actionObject.optString("View Name VI", "").trim();

        if (originalSql.isEmpty()) {
            JSONArray res = errSS("Thiếu SQL (Create View).");
            res.getJSONObject(0).put("ExecutedTime", System.currentTimeMillis() - start);
            return res;
        }

        boolean isDropView = originalSql.regionMatches(true, 0, "DROP VIEW", 0, "DROP VIEW".length());
        if (ddlAction.isEmpty()) ddlAction = isDropView ? "DROP VIEW" : "CREATE VIEW";

        if (viewName.isEmpty()) viewName = parseViewNameFromCreateOrDrop(originalSql);
        if (viewName.isEmpty()) {
            JSONArray res = errSS("Không xác định được View Name.");
            res.getJSONObject(0).put("ExecutedTime", System.currentTimeMillis() - start);
            return res;
        }

        conn.setAutoCommit(false);
        try {
            if ("DROP VIEW".equalsIgnoreCase(ddlAction)) {
                try (Statement st = conn.createStatement()) {
                    st.execute("DROP VIEW " + viewName);
                }
                try (PreparedStatement pd = conn.prepareStatement(
                        "DELETE FROM SEC_PERM_TABLES WHERE owner = ? AND table_name = ?")) {
                    pd.setString(1, "vnptraw_daily");
                    pd.setString(2, viewName.toUpperCase());
                    pd.executeUpdate();
                }
                try (PreparedStatement pl = conn.prepareStatement(
                        "DELETE FROM TBL_VIEW_DDL_AUDIT_LOG WHERE view_name = ?")) {
                    pl.setString(1, viewName);
                    pl.executeUpdate();
                }
                deleteOracleDatasetInfo(conn, viewName);

            } else {
                // CREATE VIEW: tạo skeleton từ danh sách cột lấy từ SS
                JSONArray colArr = actionObject.optJSONArray("_columns");
                if (colArr == null || colArr.length() == 0)
                    throw new SQLException("Không có danh sách cột từ bước pre-validate.");

                List<String> columns = new ArrayList<>();
                for (int i = 0; i < colArr.length(); i++) columns.add(colArr.getString(i));

                try (Statement st = conn.createStatement()) {
                    st.execute(buildOracleSkeletonDdl(viewName, columns));
                }

                // Sonvh ~ 20260630 ~ Cap quyen SEC_PERM_TABLES qua PKG_VNPT_SEC.PR_GRANT_VIEW_PERMISSION (theo SCOPE_CODE)
                try (CallableStatement cg = conn.prepareCall(
                        "BEGIN C##DATADMIN.PKG_VNPT_SEC.PR_GRANT_VIEW_PERMISSION(?, ?, ?); END;")) {
                    cg.setString(1, (userName == null) ? "" : userName.toLowerCase());
                    cg.setString(2, viewName.toUpperCase());
                    cg.setString(3, "vnptraw_daily");
                    cg.execute();
                }

                // Gắn VPD policy
                try (CallableStatement cs = conn.prepareCall(
                        "BEGIN \"C##DATADMIN\".PKG_VNPT_SEC.APPLY_POLICIES; END;")) {
                    cs.execute();
                }

                // Ghi TBL_VIEW_DDL_AUDIT_LOG (lưu SQL gốc SingleStore)
                String selectToLog = actionObject.optString("_selectSql", "").trim();
                if (selectToLog.isEmpty()) selectToLog = actionObject.optString("Select", "").trim();
                try (PreparedStatement pi = conn.prepareStatement(
                        "INSERT INTO TBL_VIEW_DDL_AUDIT_LOG " +
                                "(user_name, view_name, view_name_vi, ddl_action, sql_statement, execution_status, create_date) " +
                                "VALUES (?, ?, ?, ?, ?, ?, SYSTIMESTAMP)")) {
                    pi.setString(1, userName);
                    pi.setString(2, viewName);
                    pi.setString(3, (viewNameVi == null || viewNameVi.isEmpty()) ? null : viewNameVi);
                    pi.setString(4, "CREATE VIEW");
                    pi.setString(5, selectToLog);
                    pi.setString(6, "SUCCESS");
                    pi.executeUpdate();
                }

            }

            conn.commit();

            // Ghi TBL_DATASET_INFO sau commit (lỗi không rollback view đã tạo)
            if (!"DROP VIEW".equalsIgnoreCase(ddlAction)) {
                String selectToLogDs = actionObject.optString("_selectSql", "").trim();
                if (selectToLogDs.isEmpty()) selectToLogDs = actionObject.optString("Select", "").trim();
                long datasetId = actionObject.optLong("_datasetId", 0);
                try {
                    insertOracleDatasetInfo(conn, datasetId, viewName, viewNameVi, selectToLogDs, userName);
                } catch (SQLException dsEx) {
                    LOGGER.warn("insertOracleDatasetInfo failed (non-critical): {}", dsEx.getMessage());
                }
            }
            long end = System.currentTimeMillis();
            JSONArray res = okSS();
            res.getJSONObject(0).put("ExecutedTime", end - start);
            return res;

        } catch (Exception ex) {
            conn.rollback();
            long end = System.currentTimeMillis();
            JSONArray res = errSS(ex.getMessage());
            res.getJSONObject(0).put("ExecutedTime", end - start);
            return res;
        } finally {
            conn.setAutoCommit(true);
        }
    }

    // Check quyền truy cập bảng qua SEC_PERM_TABLES (user -> role -> table)
    private static void checkApplyViewTablePermission(String userName, Set<String> tableNamesUpper,
                                                      Connection connSS) throws SQLException {
        if (tableNamesUpper == null || tableNamesUpper.isEmpty()) return;
        String user = (userName == null) ? "" : userName.trim().toLowerCase();

        List<String> tables = new ArrayList<>(tableNamesUpper);
        StringBuilder in = new StringBuilder();
        for (int i = 0; i < tables.size(); i++) {
            if (i > 0) in.append(",");
            in.append("?");
        }

        // Lấy danh sách bảng user có quyền từ Oracle SEC_PERM_TABLES
        Set<String> allowed = new HashSet<>();
        try (Connection connOra = ConnPoolHikari.getOracleConn();
             PreparedStatement ps = connOra.prepareStatement(
                     "SELECT UPPER(table_name) FROM C##DATADMIN.SEC_PERM_TABLES " +
                             "WHERE UPPER(table_name) IN (" + in + ") " +
                             "AND scope_code IN (" +
                             "  SELECT CASE " +
                             "    WHEN rd.ROLE_CODE LIKE 'VNPTAI_%' THEN 'VNPTAI' " +
                             "    WHEN rd.ROLE_CODE LIKE 'VNPTIT_%' THEN 'VNPTIT' " +
                             "    WHEN rd.ROLE_CODE LIKE 'VNPTI_%'  THEN 'VNPTI' " +
                             "    WHEN rd.ROLE_CODE LIKE 'VNP_%'    THEN 'VNP' " +
                             "    WHEN rd.ROLE_CODE LIKE 'NET_%'    THEN 'NET' " +
                             "    WHEN rd.ROLE_CODE LIKE 'MEDIA_%'  THEN 'MEDIA' " +
                             "    WHEN rd.ROLE_CODE LIKE 'TD_%'     THEN 'TD' " +
                             "    ELSE SUBSTR(rd.ROLE_CODE, 1, INSTR(rd.ROLE_CODE, '_') - 1) " +
                             "  END " +
                             "  FROM C##DATADMIN.SEC_USER_ROLES ur " +
                             "  JOIN C##DATADMIN.SEC_ROLEDEF rd ON ur.ROLE_ID = rd.ROLE_ID " +
                             "  WHERE LOWER(ur.USER_NAME) = ?" +
                             ")")) {
            for (int i = 0; i < tables.size(); i++) ps.setString(i + 1, tables.get(i));
            ps.setString(tables.size() + 1, user);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) allowed.add(rs.getString(1).toUpperCase());
            }
        }

        for (String tbl : tableNamesUpper) {
            if (allowed.contains(tbl)) continue;

            // Phân biệt: bảng không tồn tại vs có nhưng không có quyền
            if (tableExistsAnywhere(connSS, tbl)) {
                throw new SQLException("Bạn không có quyền truy cập bảng " + tbl);
            } else {
                throw new SQLException("Bảng/view '" + tbl + "' không tồn tại.");
            }
        }
    }

    // Kiểm tra bảng/view có tồn tại trong SS DB hoặc trong log view không
    private static boolean tableExistsAnywhere(Connection connSS, String tableNameUpper) {
        try {
            String schema = getSSSchemaName(connSS);
            // Check SS information_schema (bảng thật hoặc view legacy)
            try (PreparedStatement ps = connSS.prepareStatement(
                    "SELECT COUNT(*) FROM information_schema.TABLES " +
                            "WHERE TABLE_SCHEMA = ? AND UPPER(TABLE_NAME) = ?")) {
                ps.setString(1, schema);
                ps.setString(2, tableNameUpper);
                try (ResultSet rs = ps.executeQuery()) {
                    if (rs.next() && rs.getLong(1) > 0) return true;
                }
            }
            // Check TBL_VIEW_DDL_AUDIT_LOG (view do hệ thống quản lý)
            try (PreparedStatement ps = connSS.prepareStatement(
                    "SELECT COUNT(*) FROM " + quoteSSQualifiedName(schema, "TBL_VIEW_DDL_AUDIT_LOG") +
                            " WHERE UPPER(view_name) = ? AND ddl_action = 'CREATE VIEW' AND execution_status = 'SUCCESS'")) {
                ps.setString(1, tableNameUpper);
                try (ResultSet rs = ps.executeQuery()) {
                    if (rs.next() && rs.getLong(1) > 0) return true;
                }
            }
        } catch (SQLException ignored) {}
        return false;
    }

    // Check quyền Oracle bằng FN_GET_PREDICATE
    private static void oracleCheckPermissionForViews(String userName, Set<String> viewNamesUpper) throws SQLException {
        try (Connection connOra = ConnPoolHikari.getOracleConn()) {
            callSetUserOracle(connOra, userName);

            try (PreparedStatement ps = connOra.prepareStatement(
                    "SELECT \"C##DATADMIN\".PKG_VNPT_SEC.FN_GET_PREDICATE(?, ?) FROM dual")) {
                for (String v : viewNamesUpper) {
                    ps.setString(1, "C##DATADMIN");
                    ps.setString(2, v);
                    try (ResultSet rs = ps.executeQuery()) { /* chỉ cần không throw */ }
                }
            }
        }
    }

    // Lấy danh sách object sau From/ Join
    private static Set<String> extractFromJoinNamesUpper(String sql) {
        Set<String> names = new HashSet<>();
        if (sql == null) return names;

        // remove comments
        String s = sql.replaceAll("(?s)/\\*.*?\\*/", " ")
                .replaceAll("(?m)--.*?$", " ");

        Pattern p = Pattern.compile("(?is)\\b(from|join)\\s+([A-Za-z0-9_$#]+(?:\\s*\\.\\s*[A-Za-z0-9_$#]+)*)");
        Matcher m = p.matcher(s);
        while (m.find()) {
            String full = m.group(2).replaceAll("\\s*\\.\\s*", ".");
            String base = full.contains(".") ? full.substring(full.lastIndexOf('.') + 1) : full;
            names.add(base.toUpperCase());
        }
        return names;
    }

    //Sonvh ~ 20260525 ~ Lấy map table -> cột được phép (null=all, []=none, [col...]=list hạn chế)
    private static Map<String, List<String>> getColumnPermissionMap(String userName, Set<String> tableNamesUpper) {
        Map<String, List<String>> result = new HashMap<>();
        if (tableNamesUpper == null || tableNamesUpper.isEmpty()) return result;
        String user = (userName == null) ? "" : userName.trim().toLowerCase();

        List<String> tables = new ArrayList<>(tableNamesUpper);
        StringBuilder in = new StringBuilder();
        for (int i = 0; i < tables.size(); i++) {
            if (i > 0) in.append(",");
            in.append("?");
        }

        String sql =
                "SELECT UPPER(t.table_name), t.allowallfields, c.column_name " +
                "FROM C##DATADMIN.SEC_PERM_TABLES t " +
                "LEFT JOIN C##DATADMIN.SEC_PERM_COLUMNS c ON c.perm_table_id = t.perm_table_id " +
                "WHERE UPPER(t.table_name) IN (" + in + ") " +
                "AND t.scope_code IN (" +
                "  SELECT CASE " +
                "    WHEN rd.ROLE_CODE LIKE 'VNPTAI_%' THEN 'VNPTAI' " +
                "    WHEN rd.ROLE_CODE LIKE 'VNPTIT_%' THEN 'VNPTIT' " +
                "    WHEN rd.ROLE_CODE LIKE 'VNPTI_%'  THEN 'VNPTI' " +
                "    WHEN rd.ROLE_CODE LIKE 'VNP_%'    THEN 'VNP' " +
                "    WHEN rd.ROLE_CODE LIKE 'NET_%'    THEN 'NET' " +
                "    WHEN rd.ROLE_CODE LIKE 'MEDIA_%'  THEN 'MEDIA' " +
                "    WHEN rd.ROLE_CODE LIKE 'TD_%'     THEN 'TD' " +
                "    ELSE SUBSTR(rd.ROLE_CODE, 1, INSTR(rd.ROLE_CODE, '_') - 1) " +
                "  END " +
                "  FROM C##DATADMIN.SEC_USER_ROLES ur " +
                "  JOIN C##DATADMIN.SEC_ROLEDEF rd ON ur.ROLE_ID = rd.ROLE_ID " +
                "  WHERE LOWER(ur.USER_NAME) = ?" +
                ")";

        try (Connection connOra = ConnPoolHikari.getOracleConn();
             PreparedStatement ps = connOra.prepareStatement(sql)) {
            for (int i = 0; i < tables.size(); i++) ps.setString(i + 1, tables.get(i));
            ps.setString(tables.size() + 1, user);
            try (ResultSet rsCol = ps.executeQuery()) {
                while (rsCol.next()) {
                    String tbl = rsCol.getString(1);
                    String allowAll = rsCol.getString(2);
                    String colName = rsCol.getString(3);
                    if ("Y".equalsIgnoreCase(allowAll)) {
                        result.put(tbl, null); // null = toàn bộ cột được phép
                    } else {
                        result.computeIfAbsent(tbl, k -> new ArrayList<>());
                        if (colName != null && !colName.trim().isEmpty() && result.get(tbl) != null) {
                            result.get(tbl).add(colName.toUpperCase());
                        }
                    }
                }
            }
        } catch (SQLException e) {
            LOGGER.warn("getColumnPermissionMap failed: {}", e.getMessage());
        }
        return result;
    }

    //Sonvh ~ 20260525 ~ Xây dựng map alias -> tên bảng thật từ FROM/JOIN clause
    private static Map<String, String> buildAliasTableMap(String sql) {
        Map<String, String> map = new HashMap<>();
        if (sql == null) return map;
        Set<String> keywords = new HashSet<>();
        Collections.addAll(keywords, "WHERE", "ON", "GROUP", "ORDER", "HAVING",
                "LIMIT", "UNION", "LEFT", "RIGHT", "INNER", "FULL", "CROSS", "JOIN", "OUTER", "SET");
        String s = sql.replaceAll("(?s)/\\*.*?\\*/", " ").replaceAll("(?m)--.*?$", " ");
        Pattern p = Pattern.compile("(?i)\\b(FROM|JOIN)\\s+([A-Za-z0-9_.#$]+)(?:\\s+([A-Za-z0-9_]+))?");
        Matcher m = p.matcher(s);
        while (m.find()) {
            String fullTbl = m.group(2).toUpperCase();
            String baseName = fullTbl.contains(".") ? fullTbl.substring(fullTbl.lastIndexOf('.') + 1) : fullTbl;
            map.put(baseName, baseName);
            String alias = m.group(3);
            if (alias != null && !keywords.contains(alias.toUpperCase())) {
                map.put(alias.toUpperCase(), baseName);
            }
        }
        return map;
    }

    //Sonvh ~ 20260525 ~ Tách column list theo dấu phẩy, không tách bên trong ngoặc đơn
    private static List<String> splitTopLevelCommas(String s) {
        List<String> parts = new ArrayList<>();
        int depth = 0;
        StringBuilder cur = new StringBuilder();
        for (char c : s.toCharArray()) {
            if (c == '(') depth++;
            else if (c == ')') depth--;
            else if (c == ',' && depth == 0) {
                parts.add(cur.toString());
                cur = new StringBuilder();
                continue;
            }
            cur.append(c);
        }
        if (cur.length() > 0) parts.add(cur.toString());
        return parts;
    }

    //Sonvh ~ 20260525 ~ Lọc SELECT list theo quyền cột, trả FilterResult gồm SQL sạch + warnings
    private static FilterResult filterSelectColumns(String sql, Map<String, List<String>> permMap) {
        List<String> warnings = new ArrayList<>();
        // Không có bảng nào bị restricted -> bỏ qua
        boolean needsFilter = false;
        for (List<String> cols : permMap.values()) {
            if (cols != null) { needsFilter = true; break; }
        }
        if (!needsFilter) return new FilterResult(sql, warnings);

        // Map table -> set cột được phép (chỉ với allowallfields='N')
        Map<String, Set<String>> tablePermittedCols = new HashMap<>();
        for (Map.Entry<String, List<String>> e : permMap.entrySet()) {
            if (e.getValue() != null) {
                tablePermittedCols.put(e.getKey().toUpperCase(), new HashSet<>(e.getValue()));
            }
        }

        // Parse: SELECT <cols> FROM <rest>
        Pattern selectPat = Pattern.compile("(?is)^(\\s*SELECT\\s+)(.+?)(\\s+FROM\\s+.+)$");
        Matcher m = selectPat.matcher(sql);
        if (!m.find()) return new FilterResult(sql, warnings);

        String prefix = m.group(1); // "SELECT "
        String colStr = m.group(2); // "col1, t.col2, ..."
        String suffix = m.group(3); // " FROM ..."

        Map<String, String> aliasMap = buildAliasTableMap(sql);

        // Trường hợp SELECT *
        if (colStr.trim().equals("*")) {
            List<String> permCols = new ArrayList<>();
            for (Set<String> cols : tablePermittedCols.values()) permCols.addAll(cols);
            if (permCols.isEmpty()) {
                warnings.add("Không có cột nào được phép truy cập. Trả về kết quả rỗng.");
                return new FilterResult(prefix + "1 AS no_access" + suffix + " WHERE 1=0", warnings);
            }
            warnings.add("SELECT * được giới hạn còn: " + String.join(", ", permCols));
            return new FilterResult(prefix + String.join(", ", permCols) + suffix, warnings);
        }

        // Lọc explicit column list
        List<String> rawCols = splitTopLevelCommas(colStr);
        List<String> allowedCols = new ArrayList<>();

        for (String rawCol : rawCols) {
            String col = rawCol.trim();
            if (col.isEmpty()) continue;
            // Bỏ " AS alias" ở cuối để lấy column ref thật
            String colForCheck = col.replaceAll("(?i)\\s+AS\\s+\\S+\\s*$", "").trim();
            String qualifier = null;
            String colName;
            if (colForCheck.contains(".")) {
                int dot = colForCheck.lastIndexOf('.');
                qualifier = colForCheck.substring(0, dot).trim().toUpperCase();
                colName = colForCheck.substring(dot + 1).trim().toUpperCase();
            } else {
                colName = colForCheck.toUpperCase();
            }
            // Resolve alias -> tên bảng thật
            String resolvedTable = (qualifier != null) ? aliasMap.getOrDefault(qualifier, qualifier) : null;

            boolean allowed = true;
            if (resolvedTable != null && tablePermittedCols.containsKey(resolvedTable)) {
                Set<String> permitted = tablePermittedCols.get(resolvedTable);
                allowed = (permitted != null && permitted.contains(colName));
            }
            // Không xác định được bảng -> cho phép qua (frontend đã xử lý trước)

            if (allowed) {
                allowedCols.add(rawCol);
            } else {
                warnings.add("Bỏ cột không có quyền: " + col);
            }
        }

        if (allowedCols.isEmpty()) {
            warnings.add("Tất cả cột đều bị loại bỏ do không có quyền. Trả về kết quả rỗng.");
            return new FilterResult(prefix + "1 AS no_access" + suffix + " WHERE 1=0", warnings);
        }
        return new FilterResult(prefix + String.join(", ", allowedCols) + suffix, warnings);
    }

    // Lấy map view_name -> sql_statement từ log SingleStore
    private static Map<String, String> getLogViewSqlMap(Connection ssRoot, Set<String> viewNamesUpper) throws SQLException {
        Map<String, String> map = new HashMap<>();
        if (viewNamesUpper == null || viewNamesUpper.isEmpty()) return map;

        List<String> names = new ArrayList<>(viewNamesUpper);
        StringBuilder in = new StringBuilder();
        for (int i = 0; i < names.size(); i++) {
            if (i > 0) in.append(",");
            in.append("?");
        }

        String auditLogTable = quoteSSQualifiedName(ssSchemaRaw, "TBL_VIEW_DDL_AUDIT_LOG");
        String sql =
                "SELECT t.view_name, t.sql_statement " +
                        "FROM " + auditLogTable + " t " +
                        "JOIN ( " +
                        "  SELECT view_name, MAX(create_date) AS max_dt " +
                        "  FROM " + auditLogTable + " " +
                        "  WHERE ddl_action='CREATE VIEW' AND execution_status='SUCCESS' AND view_name IN (" + in + ") " +
                        "  GROUP BY view_name " +
                        ") m ON t.view_name = m.view_name AND t.create_date = m.max_dt";

        try (PreparedStatement ps = ssRoot.prepareStatement(sql)) {
            for (int i = 0; i < names.size(); i++) ps.setString(i + 1, names.get(i));
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    map.put(rs.getString(1).toUpperCase(), rs.getString(2).trim());
                }
            }
        }
        return map;
    }

    // Rewrite SQL thay From/Join View thành From/Join (sql_statement) VIEW
    private static String rewriteQueryUsingLogViews(String sql, Map<String, String> logMap) {
        if (sql == null || logMap == null || logMap.isEmpty()) return sql;

        String out = sql;

        // Regex: bắt FROM/JOIN + viewName + optional alias (không nuốt keyword)
        // group(1) = from|join
        // group(2) = view name
        // group(3) = alias part (có khoảng trắng phía trước), có thể null
        final Pattern p = Pattern.compile(
                "(?is)\\b(from|join)\\s+([A-Za-z0-9_$#]+)\\b(\\s+(?!where|group|order|limit|on|join|left|right|inner|full|cross|union)\\w+)?"
        );

        for (Map.Entry<String, String> e : logMap.entrySet()) {
            String viewUpper = e.getKey();   // ABC (UPPER)
            String def = e.getValue();       // SELECT ... (đã lưu)
            if (def == null) continue;

            Matcher m = p.matcher(out);
            StringBuffer sb = new StringBuffer(out.length() + 256);

            while (m.find()) {
                String kw = m.group(1);         // FROM/JOIN (theo case gốc)
                String view = m.group(2);       // tên trong query (có thể abc/ABC)
                String aliasPart = m.group(3);  // có thể null

                // Chỉ rewrite khi view trong query match với viewUpper (case-insensitive)
                if (!viewUpper.equalsIgnoreCase(view)) {
                    m.appendReplacement(sb, Matcher.quoteReplacement(m.group(0)));
                    continue;
                }

                String alias = (aliasPart != null && !aliasPart.trim().isEmpty())
                        ? aliasPart.trim()
                        : view; // nếu không có alias -> dùng chính view

                String replacement = kw + " (" + def + ") " + alias;
                m.appendReplacement(sb, Matcher.quoteReplacement(replacement));
            }

            m.appendTail(sb);
            out = sb.toString();
        }

        return out;
    }
    //Sonvh ~ 20260520 ~ Pre-validate: lấy cột SS + check duplicate trước khi Oracle xử lý
    private static JSONArray preValidateApplyView(Connection connSS, JSONObject actionObject, String userName) {
        long start = System.currentTimeMillis();
        try {
            String viewName = actionObject.optString("View Name", "").trim();
            String errName  = validateApplyViewName(viewName);
            if (errName != null) {
                JSONArray err = errSS(errName);
                err.getJSONObject(0).put("ExecutedTime", System.currentTimeMillis() - start);
                return err;
            }

            String schemaName  = getSSSchemaName(connSS);
            String originalSql = actionObject.optString("Create View", "").trim();
            boolean isCreate   = startsWithKeyword(originalSql, "CREATE VIEW")
                    || startsWithKeyword(originalSql, "CREATE OR REPLACE VIEW");
            String selectSql   = isCreate ? extractSelectFromCreateView(originalSql) : originalSql;
            if (selectSql == null || selectSql.trim().isEmpty()) {
                JSONArray err = errSS("Không tách được SELECT từ câu lệnh.");
                err.getJSONObject(0).put("ExecutedTime", System.currentTimeMillis() - start);
                return err;
            }
            selectSql = stripTrailingSemicolon(selectSql);

            List<String> columns = getSingleStoreSelectColumns(connSS, selectSql);
            checkApplyViewDuplicate(connSS, schemaName, viewName);

            actionObject.put("_columns",    new JSONArray(columns));
            actionObject.put("_schemaName", schemaName);
            actionObject.put("_selectSql",  selectSql);
            return null;
        } catch (SQLException | JSONException ex) {
            try {
                JSONArray err = errSS(ex.getMessage());
                err.getJSONObject(0).put("ExecutedTime", System.currentTimeMillis() - start);
                return err;
            } catch (JSONException je) { return new JSONArray(); }
        }
    }

    //Sonvh ~ 20260520 ~ Lấy danh sách tên cột từ câu SELECT trên SingleStore (LIMIT 0)
    private static List<String> getSingleStoreSelectColumns(Connection conn, String selectSql) throws SQLException {
        List<String> columns = new ArrayList<>();
        Set<String>  seen    = new HashSet<>();
        try (PreparedStatement ps = conn.prepareStatement(
                "SELECT * FROM (" + selectSql + ") AS _v LIMIT 0");
             ResultSet rs = ps.executeQuery()) {
            ResultSetMetaData md = rs.getMetaData();
            for (int i = 1; i <= md.getColumnCount(); i++) {
                String col = md.getColumnLabel(i);
                if (col == null || col.trim().isEmpty()) col = md.getColumnName(i);
                col = (col == null) ? "" : col.trim();
                if (col.isEmpty())
                    throw new SQLException("Cột thứ " + i + " không có tên. Vui lòng đặt alias.");
                if (!seen.add(col.toLowerCase(Locale.ROOT)))
                    throw new SQLException("Tên cột bị trùng: " + col + ". Vui lòng đặt alias khác nhau.");
                columns.add(col);
            }
        }
        if (columns.isEmpty()) throw new SQLException("SELECT không trả về cột nào.");
        return columns;
    }

    //Sonvh~AddSchemaSelectSS~20260723~BEGIN
    // Lấy danh sách bảng/cột của 1 schema SingleStore (vnptraw_daily / coe_dev) cho Database Explorer sidebar.
    // Trả về đúng shape mà fnConvertTableInfoToSchema() bên Node đang parse cho AllTableInfo (Oracle):
    // Data: [ { "Data": [ [myrowid, TABLE_NAME, COLUMN_NAME], ... ] } ]
    private static final Set<String> ALLOWED_SS_SCHEMAS = new HashSet<>(Arrays.asList("vnptraw_daily", "coe_dev"));

    public String getAllTableInfoSS(String pStrJson) {
        JSONArray dataWrapperArr = new JSONArray();
        JSONArray rows = new JSONArray();
        String schema = "";
        try {
            JSONObject json = new JSONObject(pStrJson);
            JSONObject userHeader = json.getJSONObject("UserHeader");
            JSONObject specialMessage = userHeader.optJSONObject("SpecialMessage");
            schema = (specialMessage != null) ? specialMessage.optString("Schema", "") : "";

            boolean schemaAllowed = ALLOWED_SS_SCHEMAS.contains(schema)
                    || (!schema.isEmpty() && (schema.equalsIgnoreCase(ssSchemaRaw) || schema.equalsIgnoreCase(ssSchemaTbgen)));
            if (!schemaAllowed) {
                LOGGER.warn("getAllTableInfoSS: schema not allowed: {}", schema);
            } else {
                try (Connection connSS = ConnPoolHikari.getSingleStoreConn();
                     PreparedStatement ps = connSS.prepareStatement(
                             "SELECT TABLE_NAME, COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS " +
                                     "WHERE TABLE_SCHEMA = ? ORDER BY TABLE_NAME, ORDINAL_POSITION")) {
                    ps.setString(1, schema);
                    try (ResultSet rs = ps.executeQuery()) {
                        while (rs.next()) {
                            JSONArray row = new JSONArray();
                            row.put(""); // myrowid giả - giữ đúng vị trí cột như luồng VW_TABLE_INFO (Oracle)
                            row.put(rs.getString("TABLE_NAME"));
                            row.put(rs.getString("COLUMN_NAME"));
                            rows.put(row);
                        }
                    }
                }
            }
        } catch (Exception e) {
            LOGGER.error("Error in getAllTableInfoSS (schema={}): {}", schema, e.getMessage(), e);
        }

        JSONObject wrapper = new JSONObject();
        wrapper.put("Data", rows);
        dataWrapperArr.put(wrapper);
        return dataWrapperArr.toString();
    }
    //Sonvh~AddSchemaSelectSS~20260723~END

    //Sonvh ~ 20260520 ~ Check trùng tên view trong SS DB (legacy) và bảng Log
    private static void checkApplyViewDuplicate(Connection connSS, String schemaName, String viewName) throws SQLException {
        try (PreparedStatement ps = connSS.prepareStatement(
                "SELECT COUNT(*) FROM information_schema.TABLES " +
                        "WHERE TABLE_SCHEMA = ? AND LOWER(TABLE_NAME) = LOWER(?) AND TABLE_TYPE = 'VIEW'")) {
            ps.setString(1, schemaName);
            ps.setString(2, viewName);
            try (ResultSet rs = ps.executeQuery()) {
                if (rs.next() && rs.getLong(1) > 0)
                    throw new SQLException("View '" + viewName + "' đã tồn tại trong database.");
            }
        }
        try (PreparedStatement ps = connSS.prepareStatement(
                "SELECT COUNT(*) FROM " + quoteSSQualifiedName(schemaName, "TBL_VIEW_DDL_AUDIT_LOG") +
                        " WHERE LOWER(view_name) = LOWER(?) AND ddl_action = 'CREATE VIEW' AND execution_status = 'SUCCESS'")) {
            ps.setString(1, viewName);
            try (ResultSet rs = ps.executeQuery()) {
                if (rs.next() && rs.getLong(1) > 0)
                    throw new SQLException("View '" + viewName + "' đã được đăng ký trong hệ thống.");
            }
        }
    }

    //Sonvh ~ 20260520 ~ Build Oracle skeleton view với cột NULL, không chạy SQL thật
    private static String buildOracleSkeletonDdl(String viewName, List<String> columns) {
        StringBuilder sb = new StringBuilder("CREATE OR REPLACE VIEW ").append(viewName).append(" AS SELECT ");
        for (int i = 0; i < columns.size(); i++) {
            if (i > 0) sb.append(", ");
            sb.append("NULL \"").append(columns.get(i).replace("\"", "\"\"")).append("\"");
        }
        sb.append(" FROM DUAL WHERE 1=0");
        return sb.toString();
    }

    //Sonvh ~ 20260520 ~ Ghi TBL_DATASET_INFO trên Oracle khi CREATE VIEW
    private static void insertOracleDatasetInfo(Connection conn, long datasetId, String viewName, String viewNameVi,
                                                String selectSql, String userName) throws SQLException {
        String desc = (viewNameVi == null || viewNameVi.trim().isEmpty()) ? viewName : viewNameVi.trim();
        try (PreparedStatement ps = conn.prepareStatement(
                "INSERT INTO TBL_DATASET_INFO " +
                        "(MYID, DATASET_NAME, DATASET_NAME_VI, TABLE_NAME, DATASET_TYPE, SQL_TEXT, OWNER, " +
                        "ACTIVE_STATUS, CREATED_USER, UPDATED_USER, CREATED_TIME, UPDATED_TIME) " +
                        "VALUES (?, ?, ?, ?, 'VIEW', ?, 'vnptraw_daily', 'Y', ?, ?, SYSTIMESTAMP, SYSTIMESTAMP)")) {
            ps.setLong(1,   datasetId);
            ps.setString(2, viewName);
            ps.setString(3, desc);
            ps.setString(4, "vnptraw_daily." + viewName);
            ps.setString(5, selectSql);
            ps.setString(6, userName);
            ps.setString(7, userName);
            ps.executeUpdate();
        }
    }

    //Sonvh ~ 20260520 ~ Xóa TBL_DATASET_INFO trên Oracle khi DROP VIEW
    private static void deleteOracleDatasetInfo(Connection conn, String viewName) throws SQLException {
        try (PreparedStatement ps = conn.prepareStatement(
                "DELETE FROM TBL_DATASET_INFO WHERE LOWER(DATASET_NAME) = LOWER(?) OR LOWER(TABLE_NAME) = LOWER(?)")) {
            ps.setString(1, viewName);
            ps.setString(2, viewName);
            ps.executeUpdate();
        }
    }

    //Sonvh ~ 20260520 ~ Ghi TBL_VIEW_DDL_AUDIT_LOG trên SingleStore
    private static void insertSingleStoreViewLog(Connection conn, String schemaName, String viewName,
                                                 String viewNameVi, String selectSql, String userName) throws SQLException {
        try (PreparedStatement ps = conn.prepareStatement(
                "INSERT INTO " + quoteSSQualifiedName(schemaName, "TBL_VIEW_DDL_AUDIT_LOG") +
                        " (user_name, view_name, view_name_vi, ddl_action, sql_statement, execution_status)" +
                        " VALUES (?, ?, ?, ?, ?, ?)")) {
            ps.setString(1, userName);
            ps.setString(2, viewName);
            ps.setString(3, (viewNameVi == null || viewNameVi.isEmpty()) ? null : viewNameVi);
            ps.setString(4, "CREATE VIEW");
            ps.setString(5, selectSql);
            ps.setString(6, "SUCCESS");
            ps.executeUpdate();
        }
    }

    //Sonvh ~ 20260520 ~ Ghi TBL_DATASET_INFO trên SingleStore khi CREATE VIEW
    private static void insertSingleStoreDatasetInfo(Connection conn, String schemaName, long datasetId,
                                                     String viewName, String viewNameVi,
                                                     String selectSql, String userName) throws SQLException {
        String desc = (viewNameVi == null || viewNameVi.trim().isEmpty()) ? viewName : viewNameVi.trim();
        try (PreparedStatement ps = conn.prepareStatement(
                "INSERT INTO " + quoteSSQualifiedName(schemaName, "TBL_DATASET_INFO") +
                        " (MYID, MYTIME, DESCRIPTION, DATASET_NAME, DATASET_NAME_VI, TABLE_NAME, DATASET_TYPE, SQL_TEXT," +
                        "  OWNER, FREQUENCY, CATEGORY, ACTIVE_STATUS, TAXONOMY_ID, CREATED_TIME, UPDATED_TIME," +
                        "  CREATED_USER, UPDATED_USER, DATASET_ID)" +
                        " VALUES (?, CURRENT_TIMESTAMP, ?, ?, ?, ?, 'VIEW', ?, ?, ?, ?, 'Y', ?," +
                        "  CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, ?, ?, ?)")) {
            ps.setLong(1,    datasetId);
            ps.setString(2,  desc);
            ps.setString(3,  viewName);
            ps.setString(4,  desc);
            ps.setString(5,  schemaName + "." + viewName);
            ps.setString(6,  selectSql);
            ps.setString(7,  "VNPT_COE");
            ps.setString(8,  "DAILY");
            ps.setString(9,  "DATA_QUALITY");
            ps.setInt(10,    12);
            ps.setString(11, userName);
            ps.setString(12, userName);
            ps.setLong(13,   datasetId);
            ps.executeUpdate();
        }
    }

    //Sonvh ~ 20260520 ~ Ghi TBL_COLUMN_INFO trên SingleStore (batch)
    private static void insertSingleStoreColumnInfo(Connection conn, String schemaName, long datasetId,
                                                    long columnIdStart, List<String> columns,
                                                    String userName) throws SQLException {
        try (PreparedStatement ps = conn.prepareStatement(
                "INSERT INTO " + quoteSSQualifiedName(schemaName, "TBL_COLUMN_INFO") +
                        " (MYID, MYTIME, DATASET_ID, COLUMN_NAME, COLUMN_DESC, COLUMN_VI," +
                        "  CREATED_TIME, UPDATED_TIME, CREATED_USER, UPDATED_USER)" +
                        " VALUES (?, CURRENT_TIMESTAMP, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, ?, ?)")) {
            long myId = columnIdStart;
            for (String col : columns) {
                ps.setLong(1,   myId++);
                ps.setLong(2,   datasetId);
                ps.setString(3, col);
                ps.setString(4, col);
                ps.setString(5, col);
                ps.setString(6, userName);
                ps.setString(7, userName);
                ps.addBatch();
            }
            ps.executeBatch();
        }
    }

    //Sonvh ~ 20260520 ~ Xóa TBL_DATASET_INFO + TBL_COLUMN_INFO trên SingleStore khi DROP VIEW
    private static void deleteSingleStoreDatasetMetadata(Connection conn, String schemaName, String viewName) throws SQLException {
        List<Long> ids = new ArrayList<>();
        try (PreparedStatement ps = conn.prepareStatement(
                "SELECT MYID FROM " + quoteSSQualifiedName(schemaName, "TBL_DATASET_INFO") +
                        " WHERE LOWER(TABLE_NAME) = LOWER(?) OR LOWER(DATASET_NAME) = LOWER(?)")) {
            ps.setString(1, schemaName + "." + viewName);
            ps.setString(2, viewName);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) ids.add(rs.getLong(1));
            }
        }
        if (!ids.isEmpty()) {
            try (PreparedStatement ps = conn.prepareStatement(
                    "DELETE FROM " + quoteSSQualifiedName(schemaName, "TBL_COLUMN_INFO") + " WHERE DATASET_ID = ?")) {
                for (Long id : ids) { ps.setLong(1, id); ps.addBatch(); }
                ps.executeBatch();
            }
        }
        try (PreparedStatement ps = conn.prepareStatement(
                "DELETE FROM " + quoteSSQualifiedName(schemaName, "TBL_DATASET_INFO") +
                        " WHERE LOWER(TABLE_NAME) = LOWER(?) OR LOWER(DATASET_NAME) = LOWER(?)")) {
            ps.setString(1, schemaName + "." + viewName);
            ps.setString(2, viewName);
            ps.executeUpdate();
        }
    }

    //Sonvh ~ 20260520 ~ Lấy ID tiếp theo từ bảng SingleStore (MAX MYID + 1)
    private static long nextSingleStoreId(Connection conn, String qualifiedTable) throws SQLException {
        try (Statement st = conn.createStatement();
             ResultSet rs = st.executeQuery("SELECT COALESCE(MAX(MYID), 0) + 1 FROM " + qualifiedTable)) {
            rs.next();
            return rs.getLong(1);
        }
    }

    //Sonvh ~ 20260520 ~ Validate tên view (không có schema, ký tự đặc biệt)
    private static String validateApplyViewName(String viewName) {
        if (viewName == null || viewName.trim().isEmpty()) return "Không xác định được View Name.";
        String v = viewName.trim();
        if (v.contains("."))               return "Tên view không được chứa schema.";
        if (!v.matches("[A-Za-z0-9_$#]+")) return "Tên view không hợp lệ. Chỉ dùng chữ, số, _, $, #.";
        return null;
    }

    //Sonvh ~ 20260520 ~ Lấy schema name từ connection SingleStore
    private static String getSSSchemaName(Connection conn) throws SQLException {
        String catalog = conn.getCatalog();
        if (catalog != null && !catalog.trim().isEmpty()) return catalog.trim();
        throw new SQLException("Không xác định được schema SingleStore từ connection.");
    }

    //Sonvh ~ 20260520 ~ Sinh `schema`.`table` cho SingleStore
    private static String quoteSSQualifiedName(String schema, String objectName) {
        return quoteSSIdentifier(schema) + "." + quoteSSIdentifier(objectName);
    }

    //Sonvh ~ 20260520 ~ Quote identifier SingleStore bằng backtick
    private static String quoteSSIdentifier(String identifier) {
        return "`" + identifier.replace("`", "``") + "`";
    }

    // =========================================================================
    // Sonvh ~ 20260714 ~ FREQ_RUN_FINAL_VIEW: kiểm tra trạng thái đăng ký TBL_DATASET_INFO
    // Hỗ trợ 2 nguồn VIEW_CODE:
    //   - VWPAR path: VIEW_CODE tồn tại trong VWPAR_AUTO_VIEW_INSERT001 (luồng data pipeline)
    //   - Create View path: VIEW_CODE không có trong VWPAR nhưng đã có trong TBL_DATASET_INFO
    // Input JSON: { "Data": { "ViewCodes": ["VC001", "VC002"] } }
    // Output: { "Items": [{viewCode, tableName, datasetNameVi, isRegistered}] }
    //         hoặc { "error": "..." }
    // =========================================================================
    public String checkFreqDatasetInfo(String mainDataString) {
        try {
            JSONObject mainJson  = new JSONObject(mainDataString);
            JSONArray  rawCodes  = mainJson.getJSONObject("Data").getJSONArray("ViewCodes");
            if (rawCodes.length() == 0) return new JSONObject().put("Items", new JSONArray()).toString();

            List<String> viewCodes = new ArrayList<>();
            for (int i = 0; i < rawCodes.length(); i++) {
                String vc = rawCodes.getString(i).trim().toUpperCase();
                if (!vc.isEmpty()) viewCodes.add(vc);
            }

            String placeholders = String.join(",", java.util.Collections.nCopies(viewCodes.size(), "?"));

            try (Connection connOra = ConnPoolHikari.getOracleConn()) {
                // Bước 1: batch query VWPAR_AUTO_VIEW_INSERT001 để lấy TABLE_NAME
                java.util.Map<String, String> vwparMap = new java.util.LinkedHashMap<>();
                try (PreparedStatement ps = connOra.prepareStatement(
                        "SELECT UPPER(VIEW_CODE) AS VIEW_CODE, TABLE_NAME " +
                        "  FROM VWPAR_AUTO_VIEW_INSERT001 " +
                        " WHERE UPPER(VIEW_CODE) IN (" + placeholders + ")")) {
                    for (int i = 0; i < viewCodes.size(); i++) ps.setString(i + 1, viewCodes.get(i));
                    try (ResultSet rs = ps.executeQuery()) {
                        while (rs.next()) vwparMap.put(rs.getString("VIEW_CODE"), rs.getString("TABLE_NAME"));
                    }
                }

                // Bước 2: với mỗi VIEW_CODE, kiểm tra TBL_DATASET_INFO
                JSONArray items = new JSONArray();
                for (String viewCode : viewCodes) {
                    String tableName = vwparMap.get(viewCode);

                    if (tableName != null) {
                        // VWPAR path: kiểm tra TBL_DATASET_INFO theo TABLE_NAME
                        String dsNameVi = null;
                        boolean isReg = false;
                        try (PreparedStatement ps = connOra.prepareStatement(
                                "SELECT DATASET_NAME_VI FROM TBL_DATASET_INFO " +
                                " WHERE UPPER(DATASET_NAME) = UPPER(?) AND ROWNUM = 1")) {
                            ps.setString(1, tableName);
                            try (ResultSet rs = ps.executeQuery()) {
                                if (rs.next()) { isReg = true; dsNameVi = rs.getString("DATASET_NAME_VI"); }
                            }
                        }
                        JSONObject item = new JSONObject();
                        item.put("viewCode",     viewCode);
                        item.put("tableName",    tableName);
                        item.put("isRegistered", isReg);
                        item.put("datasetNameVi", dsNameVi != null ? dsNameVi : JSONObject.NULL);
                        items.put(item);

                    } else {
                        // Create View path: VIEW_CODE không có trong VWPAR
                        // → kiểm tra TBL_DATASET_INFO trực tiếp bằng VIEW_CODE làm DATASET_NAME
                        String actualTableName = null;
                        String dsNameVi = null;
                        try (PreparedStatement ps = connOra.prepareStatement(
                                "SELECT DATASET_NAME, DATASET_NAME_VI FROM TBL_DATASET_INFO " +
                                " WHERE UPPER(DATASET_NAME) = UPPER(?) AND ROWNUM = 1")) {
                            ps.setString(1, viewCode);
                            try (ResultSet rs = ps.executeQuery()) {
                                if (rs.next()) {
                                    actualTableName = rs.getString("DATASET_NAME");
                                    dsNameVi = rs.getString("DATASET_NAME_VI");
                                }
                            }
                        }
                        if (actualTableName == null)
                            return toErrorJson("VIEW_CODE không tồn tại: " + viewCode);

                        // Create View item luôn được coi là đã đăng ký (isRegistered = true)
                        JSONObject item = new JSONObject();
                        item.put("viewCode",     viewCode);
                        item.put("tableName",    actualTableName);
                        item.put("isRegistered", true);
                        item.put("datasetNameVi", dsNameVi != null ? dsNameVi : JSONObject.NULL);
                        items.put(item);
                    }
                }

                return new JSONObject().put("Items", items).toString();
            }

        } catch (Exception e) {
            LOGGER.error("checkFreqDatasetInfo error: {}", e.getMessage(), e);
            return toErrorJson(e.getMessage());
        }
    }

    // =========================================================================
    // Sonvh ~ 20260714 ~ FREQ_RUN_FINAL_VIEW: đăng ký metadata + quyền cho các view chưa có
    // Input JSON: {
    //   "UserHeader": { "User": "..." },
    //   "Data": {
    //     "RegistrationItems": [{ viewCode, tableName, datasetNameVi }],  // chỉ item chưa đăng ký
    //   }
    // }
    // Output: { "success": true } hoặc { "error": "..." }
    // Rollback toàn bộ nếu bất kỳ bước nào thất bại.
    // =========================================================================
    public String registerFreqDataset(String mainDataString) {
        try {
            JSONObject mainJson = new JSONObject(mainDataString);
            String     userName = mainJson.getJSONObject("UserHeader").optString("User", "").trim().toLowerCase();
            if (userName.isEmpty()) return toErrorJson("Thiếu thông tin user.");

            JSONArray registrationItems = mainJson.getJSONObject("Data").optJSONArray("RegistrationItems");
            if (registrationItems == null || registrationItems.length() == 0)
                return new JSONObject().put("success", true).toString();

            // --- Backend validation ---
            for (int i = 0; i < registrationItems.length(); i++) {
                JSONObject ri = registrationItems.getJSONObject(i);
                String viewCode     = ri.optString("viewCode",     "").trim().toUpperCase();
                String tableName    = ri.optString("tableName",    "").trim().toUpperCase();
                String datasetNameVi = ri.optString("datasetNameVi", "").trim();

                if (viewCode.isEmpty() || tableName.isEmpty())
                    return toErrorJson("Thiếu viewCode hoặc tableName.");
                if (datasetNameVi.isEmpty())
                    return toErrorJson("Tên hiển thị không được để trống: " + tableName);
            }

            try (Connection connOra = ConnPoolHikari.getOracleConn()) {
                connOra.setAutoCommit(false);
                try {
                    for (int i = 0; i < registrationItems.length(); i++) {
                        JSONObject ri = registrationItems.getJSONObject(i);
                        String viewCode      = ri.getString("viewCode").trim().toUpperCase();
                        String tableName     = ri.getString("tableName").trim().toUpperCase();
                        String datasetNameVi = ri.getString("datasetNameVi").trim();

                        // Kiểm tra đã có trong TBL_DATASET_INFO chưa (idempotent — ưu tiên trước)
                        int existCount = 0;
                        try (PreparedStatement ps = connOra.prepareStatement(
                                "SELECT COUNT(*) FROM TBL_DATASET_INFO " +
                                "WHERE UPPER(DATASET_NAME) = ? OR UPPER(TABLE_NAME) = ?")) {
                            ps.setString(1, tableName);
                            ps.setString(2, "VNPTRAW_DAILY." + tableName);
                            try (ResultSet rs = ps.executeQuery()) {
                                if (rs.next()) existCount = rs.getInt(1);
                            }
                        }

                        if (existCount == 0) {
                        // Security: xác nhận tableName thực sự map với viewCode trong VWPAR
                        // (chỉ áp dụng cho item chưa đăng ký — Create View item đã registered sẽ skip)
                        String expectedTable = null;
                        String isTableFlag   = "N";
                        try (PreparedStatement ps = connOra.prepareStatement(
                                "SELECT TABLE_NAME, IS_TABLE FROM VWPAR_AUTO_VIEW_INSERT001 WHERE UPPER(VIEW_CODE) = ?")) {
                            ps.setString(1, viewCode);
                            try (ResultSet rs = ps.executeQuery()) {
                                if (rs.next()) {
                                    expectedTable = rs.getString("TABLE_NAME");
                                    isTableFlag   = rs.getString("IS_TABLE");
                                }
                            }
                        }
                        if (expectedTable == null)
                            throw new Exception("VIEW_CODE không tồn tại: " + viewCode);
                        if (!expectedTable.equalsIgnoreCase(tableName))
                            throw new Exception("TABLE_NAME không khớp với VIEW_CODE: " + viewCode);
                            // Sinh MYID từ SingleStore (đồng bộ 1-1)
                            long datasetId;
                            try (Connection connSS = ConnPoolHikari.getSingleStoreConnRoot()) {
                                datasetId = nextSingleStoreId(connSS,
                                        quoteSSQualifiedName("vnptraw_daily", "TBL_DATASET_INFO"));
                            }

                            String datasetType = "Y".equalsIgnoreCase(isTableFlag) ? "TABLE" : "VIEW";

                            // INSERT Oracle TBL_DATASET_INFO
                            try (PreparedStatement ps = connOra.prepareStatement(
                                    "INSERT INTO TBL_DATASET_INFO " +
                                    "(MYID, DATASET_NAME, DATASET_NAME_VI, TABLE_NAME, DATASET_TYPE, " +
                                    " OWNER, ACTIVE_STATUS, CREATED_USER, UPDATED_USER, CREATED_TIME, UPDATED_TIME) " +
                                    "VALUES (?, ?, ?, ?, ?, 'vnptraw_daily', 'Y', ?, ?, SYSTIMESTAMP, SYSTIMESTAMP)")) {
                                ps.setLong(1,   datasetId);
                                ps.setString(2, tableName);
                                ps.setString(3, datasetNameVi);
                                ps.setString(4, "vnptraw_daily." + tableName);
                                ps.setString(5, datasetType);
                                ps.setString(6, userName);
                                ps.setString(7, userName);
                                ps.executeUpdate();
                            }

                            // Cấp quyền SEC_PERM_TABLES (SCOPE_CODE của user)
                            try (CallableStatement cs = connOra.prepareCall(
                                    "BEGIN C##DATADMIN.PKG_VNPT_SEC.PR_GRANT_VIEW_PERMISSION(?, ?, ?); END;")) {
                                cs.setString(1, userName);
                                cs.setString(2, tableName);
                                cs.setString(3, "vnptraw_daily");
                                cs.execute();
                            }

                            // INSERT SingleStore TBL_DATASET_INFO (best-effort, không rollback Oracle)
                            final long   dsId     = datasetId;
                            final String tblName  = tableName;
                            final String dsNameVi = datasetNameVi;
                            final String dsType   = datasetType;
                            try (Connection connSS = ConnPoolHikari.getSingleStoreConnRoot()) {
                                insertSingleStoreDatasetInfo(connSS, "vnptraw_daily", dsId, tblName, dsNameVi, null, userName);
                            } catch (Exception ssEx) {
                                LOGGER.warn("registerFreqDataset: SS insert non-critical failed: {}", ssEx.getMessage());
                            }
                        } else {
                            LOGGER.info("registerFreqDataset: {} already in TBL_DATASET_INFO, skip insert", tableName);
                        }
                    }

                    connOra.commit();
                    return new JSONObject().put("success", true).toString();

                } catch (Exception e) {
                    connOra.rollback();
                    LOGGER.error("registerFreqDataset rolled back: {}", e.getMessage(), e);
                    return toErrorJson(e.getMessage());
                }
            }
        } catch (Exception e) {
            LOGGER.error("registerFreqDataset error: {}", e.getMessage(), e);
            return toErrorJson(e.getMessage());
        }
    }

    // =========================================================================
    // Sonvh ~ 20260714 ~ FREQ_RUN_FINAL_VIEW: xóa cascade khi xóa bản ghi FREQ
    // Với mỗi ROWID bị xóa:
    //   1. Lấy VIEW_CODE từ FREQ_RUN_FINAL_VIEW
    //   2. Lấy TABLE_NAME từ VWPAR (hoặc dùng VIEW_CODE nếu là Create View)
    //   3. Xóa Oracle TBL_DATASET_INFO + SEC_PERM_TABLES (rollback nếu lỗi)
    //   4. Best-effort xóa SingleStore TBL_DATASET_INFO
    // Input JSON: { "UserHeader": { "User": "..." }, "Data": { "RowIds": ["ROWID1"] } }
    // Output: { "success": true } hoặc { "error": "..." }
    // =========================================================================
    public String deleteFreqDatasetAndMetadata(String mainDataString) {
        try {
            JSONObject mainJson = new JSONObject(mainDataString);
            String     userName = mainJson.getJSONObject("UserHeader").optString("User", "").trim().toLowerCase();
            if (userName.isEmpty()) return toErrorJson("Thiếu thông tin user.");

            JSONArray rowIds = mainJson.getJSONObject("Data").optJSONArray("RowIds");
            if (rowIds == null || rowIds.length() == 0)
                return new JSONObject().put("success", true).toString();

            List<String> tableNamesForSS = new ArrayList<>();

            try (Connection connOra = ConnPoolHikari.getOracleConn()) {
                connOra.setAutoCommit(false);
                try {
                    for (int i = 0; i < rowIds.length(); i++) {
                        String rowId = rowIds.getString(i).trim();
                        if (rowId.isEmpty()) continue;

                        // Lấy VIEW_CODE từ ROWID
                        String viewCode = null;
                        try (PreparedStatement ps = connOra.prepareStatement(
                                "SELECT VIEW_CODE FROM FREQ_RUN_FINAL_VIEW WHERE ROWID = CHARTOROWID(?)")) {
                            ps.setString(1, rowId);
                            try (ResultSet rs = ps.executeQuery()) {
                                if (rs.next()) viewCode = rs.getString("VIEW_CODE");
                            }
                        }
                        if (viewCode == null) {
                            LOGGER.warn("deleteFreqDatasetAndMetadata: ROWID {} not found in FREQ, skipping", rowId);
                            continue;
                        }

                        // Lấy TABLE_NAME: thử VWPAR trước, nếu không có thì dùng VIEW_CODE (Create View path)
                        String tableName = null;
                        try (PreparedStatement ps = connOra.prepareStatement(
                                "SELECT TABLE_NAME FROM VWPAR_AUTO_VIEW_INSERT001 WHERE UPPER(VIEW_CODE) = ?")) {
                            ps.setString(1, viewCode.toUpperCase());
                            try (ResultSet rs = ps.executeQuery()) {
                                if (rs.next()) tableName = rs.getString("TABLE_NAME");
                            }
                        }
                        if (tableName == null) tableName = viewCode; // Create View path

                        tableNamesForSS.add(tableName);

                        // Xóa TBL_DATASET_INFO trên Oracle
                        try (PreparedStatement ps = connOra.prepareStatement(
                                "DELETE FROM TBL_DATASET_INFO WHERE UPPER(DATASET_NAME) = UPPER(?)")) {
                            ps.setString(1, tableName);
                            ps.executeUpdate();
                        }

                        // Xóa SEC_PERM_TABLES theo SCOPE_CODE của user (trích từ ROLE_CODE)
                        try (PreparedStatement ps = connOra.prepareStatement(
                                "DELETE FROM SEC_PERM_TABLES " +
                                " WHERE UPPER(TABLE_NAME) = UPPER(?) " +
                                "   AND UPPER(OWNER) = 'VNPTRAW_DAILY' " +
                                "   AND SCOPE_CODE IN (" +
                                "       SELECT DISTINCT " +
                                "           CASE WHEN INSTR(RD.ROLE_CODE, '_') = 0 THEN RD.ROLE_CODE " +
                                "                ELSE SUBSTR(RD.ROLE_CODE, 1, INSTR(RD.ROLE_CODE, '_') - 1) " +
                                "           END " +
                                "         FROM SEC_USER_ROLES UR " +
                                "         JOIN SEC_ROLEDEF RD ON UR.ROLE_ID = RD.ROLE_ID " +
                                "        WHERE LOWER(UR.USER_NAME) = LOWER(?) " +
                                "          AND RD.ROLE_CODE IS NOT NULL)")) {
                            ps.setString(1, tableName);
                            ps.setString(2, userName);
                            ps.executeUpdate();
                        }
                    }

                    connOra.commit();

                    // Best-effort: xóa TBL_DATASET_INFO trên SingleStore
                    for (String tblName : tableNamesForSS) {
                        try (Connection connSS = ConnPoolHikari.getSingleStoreConnRoot();
                             PreparedStatement ps = connSS.prepareStatement(
                                "DELETE FROM `vnptraw_daily`.`TBL_DATASET_INFO` WHERE UPPER(DATASET_NAME) = UPPER(?)")) {
                            ps.setString(1, tblName);
                            ps.executeUpdate();
                        } catch (Exception ssEx) {
                            LOGGER.warn("deleteFreqDatasetAndMetadata: SS delete non-critical failed for {}: {}", tblName, ssEx.getMessage());
                        }
                    }

                    return new JSONObject().put("success", true).toString();

                } catch (Exception e) {
                    connOra.rollback();
                    LOGGER.error("deleteFreqDatasetAndMetadata rolled back: {}", e.getMessage(), e);
                    return toErrorJson(e.getMessage());
                }
            }
        } catch (Exception e) {
            LOGGER.error("deleteFreqDatasetAndMetadata error: {}", e.getMessage(), e);
            return toErrorJson(e.getMessage());
        }
    }

    private static String toErrorJson(String msg) {
        try { return new JSONObject().put("error", msg).toString(); }
        catch (Exception ignored) { return "{\"error\":\"" + msg.replace("\"", "'") + "\"}"; }
    }

    //Sonvh ~ 20260225 ~ END
}
