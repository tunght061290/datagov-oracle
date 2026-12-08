package vnpt.coe.bigdata.database;

import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import vnpt.coe.bigdata.secure.Encryptor;
import vnpt.coe.bigdata.util.CommonUtil;

import java.sql.Connection;
import java.sql.SQLException;
import java.util.Properties;

public class ConnPoolHikari {
    private static HikariDataSource oracleDs;
    private static HikariDataSource singlestoreDs;
    private static HikariDataSource singleStoreRootDs;
    private static HikariDataSource singleStoreOpDS;
    private static boolean starRocks;
    private static final String DEFAULT_STARROCKS_SESSION_SQL =
            "SET time_zone = '+07:00', group_concat_max_len = 65536, enable_recursive_cte = true, "
                    + "recursive_cte_max_depth = 50, sql_mode = 'ONLY_FULL_GROUP_BY,ERROR_IF_OVERFLOW'";
    private static String starRocksSessionInitSql = DEFAULT_STARROCKS_SESSION_SQL;
    private static final Logger LOGGER = LogManager.getLogger(ConnPoolHikari.class);

    static {
        try {
            Properties prop = CommonUtil.getPropertiesFromClasspath("ParamJdbc.properties");
            String ssUrl = prop.getProperty("jdbcUrl_SS", "");
            String ssDriver = resolveLakeDriver(prop.getProperty("driverName_SS"), ssUrl);
            starRocks = (ssUrl != null && ssUrl.startsWith("jdbc:mysql:"))
                    || (ssDriver != null && ssDriver.contains("mysql"));
            starRocksSessionInitSql = prop.getProperty("starrocks.sessionInitSql", DEFAULT_STARROCKS_SESSION_SQL);
            oracleDs = confOrclDataSource(prop);
            singlestoreDs = confSSDataSource(prop);
            singleStoreRootDs = confSSRootDataSource(prop);
//            singleStoreOpDS = confSSOPDataSource(prop);
        } catch (Exception e) {
            LOGGER.error(e);
        }
    }

    private ConnPoolHikari() {
        super();
    }

    public static Connection getOracleConn() throws SQLException {
        Connection conn = oracleDs.getConnection();
        LOGGER.info("convertclobToString()~ data ORACLE - Total={} | Idle={} | Active={}", oracleDs.getHikariPoolMXBean().getTotalConnections(), oracleDs.getHikariPoolMXBean().getIdleConnections(), oracleDs.getHikariPoolMXBean().getActiveConnections());
        return conn;
    }

    public static Connection getSingleStoreConn() throws SQLException {
        Connection conn = singlestoreDs.getConnection();
        LOGGER.info("SINGLESTORE - Total={} | Idle={} | Active={}", singlestoreDs.getHikariPoolMXBean().getTotalConnections(), singlestoreDs.getHikariPoolMXBean().getIdleConnections(), singlestoreDs.getHikariPoolMXBean().getActiveConnections());
        return conn;
    }

    public static Connection getSingleStoreConnRoot() throws Exception {
        Connection conn = singleStoreRootDs.getConnection();
        LOGGER.info("SINGLESTORE ROOR- Total={} | Idle={} | Active={}", singleStoreRootDs.getHikariPoolMXBean().getTotalConnections(), singleStoreRootDs.getHikariPoolMXBean().getIdleConnections(), singleStoreRootDs.getHikariPoolMXBean().getActiveConnections());
        return conn;
    }

    public static Connection getSingleStoreConnOP() throws Exception {
        Connection conn = singleStoreOpDS.getConnection();
        LOGGER.info("SINGLE STORE OP- Total={} | Idle={} | Active={}", singleStoreOpDS.getHikariPoolMXBean().getTotalConnections(),
                singleStoreOpDS.getHikariPoolMXBean().getIdleConnections(), singleStoreOpDS.getHikariPoolMXBean().getActiveConnections());
        return conn;
    }

    private static HikariDataSource confOrclDataSource(Properties prop) {
        String stringUrl = prop.getProperty("stringUrl");
        String serverName = prop.getProperty("serverName");
        String portNumber = prop.getProperty("portNumber");
        String sid = prop.getProperty("SID");
        String serviceName = prop.getProperty("ServiceName");

        String url = (serviceName != null && !serviceName.isEmpty())
                ? stringUrl + serverName + ":" + portNumber + "/" + serviceName
                : stringUrl + serverName + ":" + portNumber + ":" + sid;

        String username = prop.getProperty("username");
        String password = decrypt(prop.getProperty("Pwd"));
        String driverName = prop.getProperty("driverName", "oracle.jdbc.OracleDriver");
        // 20261120: no test query - ojdbc11 implements JDBC4 isValid() (a ping, no parse); Hikari recommends it.
        return createHikariDataSource(prop, url, username, password, driverName, null);
    }

    private static HikariDataSource confSSDataSource(Properties prop) {
        String url = prop.getProperty("jdbcUrl_SS");
        String username = decrypt(prop.getProperty("userName_SS"));
        String password = decrypt(prop.getProperty("password_SS"));
        String driverName = resolveLakeDriver(prop.getProperty("driverName_SS"), url);

        HikariDataSource ds = createHikariDataSource(prop, url, username, password, driverName, "SELECT 1",
                starRocks ? starRocksSessionInitSql : null);
        return ds;
    }

    private static HikariDataSource confSSRootDataSource(Properties prop) {
        String url = prop.getProperty("jdbcUrl_SS_ROOT");
        String username = decrypt(prop.getProperty("userName_SS_ROOT"));
        String password = decrypt(prop.getProperty("password_SS_ROOT"));
        String driverName = resolveLakeDriver(prop.getProperty("driverName_SS_ROOT"), url);

        return createHikariDataSource(prop, url, username, password, driverName, "SELECT 1",
                starRocks ? starRocksSessionInitSql : null);
    }

    /**
     * Session settings every StarRocks connection must have so that executed SQL behaves exactly like the SQL
     * verified by Ora2SrCompiler (G2): Oracle SYSDATE time zone, LISTAGG length, recursive CTE for CONNECT BY,
     * overflow raises instead of returning NULL. Set once per pooled connection (Hikari connectionInitSql).
     */
    public static String getStarRocksSessionInitSql() {
        return starRocksSessionInitSql;
    }

    private static HikariDataSource confSSOPDataSource(Properties prop) {
        String url = prop.getProperty("jdbcUrl_op");
        String username = decrypt(prop.getProperty("userName_op"));
        String password = decrypt(prop.getProperty("password_op"));
        String driverName = resolveLakeDriver(prop.getProperty("driverName_op"), url);

        return createHikariDataSource(prop, url, username, password, driverName, "SELECT 1");
    }

    private static String resolveLakeDriver(String configuredDriver, String jdbcUrl) {
        if (configuredDriver != null && !configuredDriver.trim().isEmpty()) {
            return configuredDriver.trim();
        }
        if (jdbcUrl != null && jdbcUrl.startsWith("jdbc:mysql:")) {
            return "com.mysql.cj.jdbc.Driver";
        }
        return "com.singlestore.jdbc.Driver";
    }

    public static boolean isStarRocks() {
        return starRocks;
    }

    private static HikariDataSource createHikariDataSource(Properties prop, String url, String username, String password, String driverClassName, String testQuery) {
        return createHikariDataSource(prop, url, username, password, driverClassName, testQuery, null);
    }

    private static HikariDataSource createHikariDataSource(Properties prop, String url, String username, String password,
                                                           String driverClassName, String testQuery, String initSql) {
        HikariConfig config = new HikariConfig();
        config.setJdbcUrl(url);
        config.setUsername(username);
        config.setPassword(password);
        config.setDriverClassName(driverClassName);
        if (initSql != null && !initSql.trim().isEmpty()) {
            config.setConnectionInitSql(initSql);
        }

        config.setMinimumIdle(Integer.parseInt(prop.getProperty("hiraki.initial.minimum.ide")));
        config.setMaximumPoolSize(Integer.parseInt(prop.getProperty("hiraki.max.poolSize")));
//        config.setScheduledExecutor(Executors.newScheduledThreadPool(4));
        config.setIdleTimeout(Long.parseLong(prop.getProperty("hiraki.Idle.Timeout")));
        config.setMaxLifetime(Long.parseLong(prop.getProperty("hiraki.MaxLife.time")));
        config.setValidationTimeout(Long.parseLong(prop.getProperty("hiraki.Validation.Timeout")));
        config.setConnectionTestQuery(testQuery);

        // Optional settings:
        // config.setConnectionTimeout(30000);
        // config.setLeakDetectionThreshold(20000);

        return new HikariDataSource(config);
    }

    private static String decrypt(String encryptPassword) {
        String password = Encryptor.decrypt(encryptPassword).replaceAll("h.I.T", "");
        password = Encryptor.decrypt(password).replaceAll("h.V.T", "");
        return password;
    }

    private static String encrypt(String pass) {
        String password = Encryptor.encrypt(pass + "h.V.T");
        password = Encryptor.encrypt(password + "h.I.T");
        return password;
    }

    /**
     * Encrypts a password for ParamJdbc.properties (Pwd / password_SS ...). 20261120: the previous test main() had
     * a plain-text password in the source and printed a decrypted one; pass the password as an argument instead:
     * java -cp datagov-...jar vnpt.coe.bigdata.database.ConnPoolHikari "&lt;password&gt;"
     */
    public static void main(String[] args) {
        if (args.length != 1) {
            System.err.println("usage: ConnPoolHikari <password-to-encrypt>");
            return;
        }
        System.out.println(encrypt(args[0]));
    }

}
