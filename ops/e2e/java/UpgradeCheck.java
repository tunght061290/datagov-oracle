import io.lettuce.core.RedisClient;
import io.lettuce.core.RedisURI;
import io.lettuce.core.api.sync.RedisCommands;
import io.lettuce.core.pubsub.RedisPubSubAdapter;
import io.lettuce.core.pubsub.StatefulRedisPubSubConnection;
import org.apache.poi.hssf.usermodel.HSSFWorkbook;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.ss.usermodel.WorkbookFactory;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.dhatim.fastexcel.reader.ReadableWorkbook;
import org.json.JSONObject;
import vnpt.coe.bigdata.database.ClsJavaJdbc;
import vnpt.coe.bigdata.database.ConnPoolHikari;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

/**
 * Read-only integration check of the libraries upgraded on 2026-11-20 (ojdbc11, mysql-connector-j/StarRocks,
 * POI, fastexcel, lettuce, HikariCP), run against the jar under test:
 *   javac -cp <jar> -d out UpgradeCheck.java
 *   java -Ddatagov.redis.port=6380 -cp "<jar>;out" UpgradeCheck        (staging Redis only)
 * Exit code 0 = every check passed.
 */
public class UpgradeCheck {
    static int failed = 0;

    static void check(String name, ThrowingRunnable r) {
        long t = System.currentTimeMillis();
        try {
            String detail = r.run();
            System.out.printf("PASS %-34s %5d ms  %s%n", name, System.currentTimeMillis() - t, detail);
        } catch (Throwable e) {
            failed++;
            System.out.printf("FAIL %-34s %5d ms  %s%n", name, System.currentTimeMillis() - t, e);
        }
    }

    interface ThrowingRunnable { String run() throws Exception; }

    public static void main(String[] args) throws Exception {
        int redisPort = Integer.getInteger("datagov.redis.port", 6380);
        if (redisPort == 6379) throw new IllegalStateException("use the staging Redis (6380)");

        check("oracle ojdbc11 query", () -> {
            try (Connection c = ConnPoolHikari.getOracleConn(); Statement s = c.createStatement();
                 ResultSet rs = s.executeQuery("SELECT COUNT(*), MAX(ORA_ROWSCN) FROM SECTB_ROLE_DEF")) {
                rs.next();
                return "roles=" + rs.getLong(1) + " driver=" + c.getMetaData().getDriverVersion();
            }
        });
        check("oracle PR_CRUD_HANDLER001 CLOB", () -> {
            String body = "{\"UserData\":{\"User\":\"%\",\"TableName\":\"C##DATADMIN.SEC_PERM_TABLES\",\"SocketChannel\":\"Data\","
                    + "\"MyAction\":\"SELECT\",\"SpecialMission\":\"UpgradeCheck\",\"SpecialMessage\":{}},\"ActionArray\":[{"
                    + "\"Select\":\"SELECT cast('  ' as varchar2(100)) myrowid, SCOPE_CODE, TABLE_NAME FROM C##DATADMIN.SEC_PERM_TABLES\","
                    + "\"Where\":\" \",\"GroupBy\":\" \",\"Having\":\" \",\"OrderBy\":\" \",\"Paging\":\" \"}]}";
            String out = new ClsJavaJdbc().performClob("SELECT", body);
            Object first = new org.json.JSONArray(out).get(0);
            int rows = ((JSONObject) first).getJSONArray("Data").length();
            if (rows == 0) throw new IllegalStateException("no rows: " + out.substring(0, Math.min(200, out.length())));
            return "rows=" + rows + " chars=" + out.length();
        });
        check("starrocks mysql-connector-j", () -> {
            try (Connection c = ConnPoolHikari.getSingleStoreConn(); Statement s = c.createStatement()) {
                String v;
                try (ResultSet rs = s.executeQuery("SELECT current_version()")) { rs.next(); v = rs.getString(1); }
                long n;
                try (ResultSet rs = s.executeQuery("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE()")) { rs.next(); n = rs.getLong(1); }
                return "SR " + v + ", tables in " + c.getCatalog() + "=" + n + ", driver=" + c.getMetaData().getDriverVersion();
            }
        });
        File xlsx = File.createTempFile("upgradecheck", ".xlsx");
        check("poi write xlsx", () -> {
            try (XSSFWorkbook wb = new XSSFWorkbook(); FileOutputStream fo = new FileOutputStream(xlsx)) {
                Sheet sh = wb.createSheet("data");
                Row h = sh.createRow(0);
                String[] cols = {"MA_TINH", "TEN_DON_VI", "SO_LUONG", "NGAY_TAO"};
                for (int i = 0; i < cols.length; i++) h.createCell(i).setCellValue(cols[i]);
                for (int r = 1; r <= 50; r++) {
                    Row row = sh.createRow(r);
                    row.createCell(0).setCellValue("T" + (r % 63));
                    row.createCell(1).setCellValue("Đơn vị số " + r + " – Hà Nội");
                    row.createCell(2).setCellValue(r * 1.5);
                    row.createCell(3).setCellValue(new java.util.Date());
                }
                wb.write(fo);
            }
            return xlsx.length() + " bytes";
        });
        // DatasetUploadService.parseExcelToMetadata INSERTs into TBL_IMPORT_DATASET: never call it here. Check the
        // POI entry point it relies on instead (WorkbookFactory needs the merged META-INF/services providers).
        check("poi WorkbookFactory xlsx", () -> {
            try (FileInputStream in = new FileInputStream(xlsx); Workbook wb = WorkbookFactory.create(in)) {
                Sheet sh = wb.getSheetAt(0);
                String h = sh.getRow(0).getCell(1).getStringCellValue();
                String v = sh.getRow(3).getCell(1).getStringCellValue();
                if (!"TEN_DON_VI".equals(h) || !v.contains("Hà Nội")) throw new IllegalStateException(h + " / " + v);
                return "rows=" + (sh.getLastRowNum() + 1) + " sample='" + v + "'";
            }
        });
        check("poi WorkbookFactory xls", () -> {
            File xls = File.createTempFile("upgradecheck", ".xls");
            try (HSSFWorkbook wb = new HSSFWorkbook(); FileOutputStream fo = new FileOutputStream(xls)) {
                wb.createSheet("s").createRow(0).createCell(0).setCellValue("Tỉnh");
                wb.write(fo);
            }
            try (FileInputStream in = new FileInputStream(xls); Workbook wb = WorkbookFactory.create(in)) {
                return "cell='" + wb.getSheetAt(0).getRow(0).getCell(0).getStringCellValue() + "'";
            } finally {
                xls.delete();
            }
        });
        check("fastexcel read", () -> {
            try (FileInputStream in = new FileInputStream(xlsx); ReadableWorkbook wb = new ReadableWorkbook(in)) {
                long rows = wb.getFirstSheet().openStream().count();
                if (rows != 51) throw new IllegalStateException("rows=" + rows);
                return "rows=" + rows;
            }
        });
        check("lettuce pub/sub round trip", () -> {
            RedisClient client = RedisClient.create(RedisURI.Builder.redis("127.0.0.1", redisPort).build());
            try {
                StatefulRedisPubSubConnection<String, String> sub = client.connectPubSub();
                CountDownLatch got = new CountDownLatch(1);
                sub.addListener(new RedisPubSubAdapter<String, String>() {
                    @Override public void message(String channel, String message) { if ("ping-7".equals(message)) got.countDown(); }
                });
                sub.sync().subscribe("UpgradeCheck");
                RedisCommands<String, String> cmd = client.connect().sync();
                long receivers = cmd.publish("UpgradeCheck", "ping-7");
                if (!got.await(5, TimeUnit.SECONDS)) throw new IllegalStateException("message not received");
                return "receivers=" + receivers;
            } finally {
                client.shutdown();
            }
        });
        xlsx.delete();
        System.out.println(failed == 0 ? "ALL PASSED" : failed + " CHECK(S) FAILED");
        System.exit(failed == 0 ? 0 : 1);
    }
}
