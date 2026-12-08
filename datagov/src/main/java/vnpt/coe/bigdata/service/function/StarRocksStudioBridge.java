package vnpt.coe.bigdata.service.function;

import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.json.JSONArray;
import org.json.JSONObject;
import vnpt.coe.bigdata.util.CommonUtil;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Properties;

/**
 * Drop-in Java HTTP bridge to the DataGov NextGen SQL Studio & Daily Runner backend
 * (studio_server.py on 127.0.0.1:8095).
 *
 * Replaces legacy SingleStore stored procedures that StarRocks 4.1.8 does not support:
 *  - CALL PR_INSERT_DATA_VIEW_PV(...)       -> StarRocksStudioBridge.runViewPv(...)
 *  - CALL pr_transform_sql_statistic(...)   -> StarRocksStudioBridge.transformSql(...)
 *  - Dynamic variable snapshot per batch    -> StarRocksStudioBridge.freezeVariables(...)
 *  - Full topological daily DAG run         -> StarRocksStudioBridge.runDailyDag(...)
 */
public final class StarRocksStudioBridge {
    private static final Logger LOGGER = LogManager.getLogger(StarRocksStudioBridge.class);
    private static final HttpClient HTTP = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(15))
            .build();

    private StarRocksStudioBridge() {}

    public static String getBaseUrl() {
        String configured = null;
        try {
            Properties props = CommonUtil.getPropertiesFromClasspath("ParamJdbc.properties");
            if (props != null) {
                configured = props.getProperty("ora2sr.studioUrl");
            }
        } catch (Throwable ignored) {
            // Allow standalone use outside classpath properties
        }
        if (configured == null || configured.trim().isEmpty()) {
            configured = System.getenv("ORA2SR_STUDIO_URL");
        }
        if (configured == null || configured.trim().isEmpty()) {
            configured = "http://127.0.0.1:8095";
        }
        return configured.replaceAll("/+$", "");
    }

    /**
     * Freeze all dynamic variables (@@...@@) into SR_VAR_SNAPSHOT for a consistent daily batch.
     */
    public static JSONObject freezeVariables(String runningId) throws Exception {
        JSONObject payload = new JSONObject();
        if (runningId != null && !runningId.trim().isEmpty()) {
            payload.put("running_id", runningId.trim());
        }
        return postJson("/api/studio/jobs/freeze-vars", payload, 120);
    }

    /**
     * Replacement for SingleStore CALL pr_transform_sql_statistic(...):
     * Resolves dynamic variables (from frozen snapshot or live), compiles Oracle -> StarRocks 4.1.8,
     * and logs to TABLE_TRANSFORM_LOG.
     */
    public static JSONObject transformSql(String viewName, String rawSql, String runningId, Map<String, String> overrides) throws Exception {
        JSONObject payload = new JSONObject();
        payload.put("view_name", viewName != null ? viewName : "JAVA_TRANSFORM");
        payload.put("sql", rawSql != null ? rawSql : "");
        if (runningId != null && !runningId.trim().isEmpty()) {
            payload.put("running_id", runningId.trim());
        }
        if (overrides != null && !overrides.isEmpty()) {
            payload.put("overrides", new JSONObject(overrides));
        }
        return postJson("/api/studio/jobs/transform-sql", payload, 120);
    }

    /**
     * Replacement for SingleStore CALL PR_INSERT_DATA_VIEW_PV(...):
     * Executes SINGLE_SHOT, PARTITION_LOOP (65 provinces -> single atomic SWAP WITH),
     * or INCREMENTAL (p_coe_run_col delete+insert + atomic SWAP WITH) on StarRocks 4.1.8,
     * and writes execution telemetry to HIS_RUN_VIEW.
     */
    public static JSONObject runViewPv(
            String viewCode,
            String tableName,
            String sql,
            int level,
            String runCol,
            String runningId,
            String targetDb,
            String execMode,
            boolean async
    ) throws Exception {
        JSONObject payload = new JSONObject();
        payload.put("view_code", viewCode);
        if (tableName != null && !tableName.trim().isEmpty()) payload.put("table_name", tableName.trim());
        if (sql != null && !sql.trim().isEmpty()) payload.put("sql", sql);
        payload.put("level", level > 0 ? level : 1);
        if (runCol != null && !runCol.trim().isEmpty()) payload.put("run_col", runCol.trim());
        if (runningId != null && !runningId.trim().isEmpty()) payload.put("running_id", runningId.trim());
        if (targetDb != null && !targetDb.trim().isEmpty()) payload.put("target_db", targetDb.trim());
        payload.put("exec_mode", (execMode != null && !execMode.trim().isEmpty()) ? execMode.trim() : "AUTO");
        payload.put("async", async);
        return postJson("/api/studio/jobs/run-view-pv", payload, async ? 30 : 1800);
    }

    /**
     * Trigger a topological daily DAG run (asynchronous: returns {job_id}) for the given views and their verified
     * upstream views. viewCodes must not be empty (a whole-warehouse run is refused by the server).
     */
    public static JSONObject runDailyDag(List<String> viewCodes, String runningId, int workers, String targetDb) throws Exception {
        if (viewCodes == null || viewCodes.isEmpty()) {
            throw new IllegalArgumentException("runDailyDag needs at least one view code");
        }
        JSONObject payload = new JSONObject();
        payload.put("view_codes", new JSONArray(viewCodes));
        if (runningId != null && !runningId.trim().isEmpty()) payload.put("running_id", runningId.trim());
        payload.put("workers", workers > 0 ? workers : 4);
        if (targetDb != null && !targetDb.trim().isEmpty()) payload.put("target_db", targetDb.trim());
        return postJson("/api/studio/jobs/daily-dag", payload, 60);
    }

    /**
     * Shared secret studio_server.py requires on every call (written by it on first start).
     * Order: env ORA2SR_STUDIO_INTERNAL_KEY, property ora2sr.studioKeyFile, default key file path.
     */
    static String getInternalKey() {
        String env = System.getenv("ORA2SR_STUDIO_INTERNAL_KEY");
        if (env != null && env.trim().length() >= 32) {
            return env.trim();
        }
        String keyFile = null;
        try {
            Properties props = CommonUtil.getPropertiesFromClasspath("ParamJdbc.properties");
            if (props != null) {
                keyFile = props.getProperty("ora2sr.studioKeyFile");
            }
        } catch (Throwable ignored) {
            // fall back to the default path
        }
        if (keyFile == null || keyFile.trim().isEmpty()) {
            keyFile = "C:/app_datagov/service/Ora2SrCompiler/.studio_internal_key";
        }
        try {
            String val = new String(Files.readAllBytes(Paths.get(keyFile.trim())), StandardCharsets.UTF_8).trim();
            if (val.length() >= 32) {
                return val;
            }
        } catch (Exception e) {
            LOGGER.error("StarRocksStudioBridge cannot read internal key file {}: {}", keyFile, e.getMessage());
        }
        throw new IllegalStateException("SQL Studio internal key not available (start studio_server.py once)");
    }

    private static JSONObject postJson(String path, JSONObject body, int timeoutSeconds) throws Exception {
        String url = getBaseUrl() + path;
        HttpRequest req = HttpRequest.newBuilder()
                .uri(URI.create(url))
                .timeout(Duration.ofSeconds(timeoutSeconds))
                .header("Content-Type", "application/json; charset=UTF-8")
                .header("X-Studio-User", "JAVA_BRIDGE")
                .header("X-Studio-Role", "SERVICE")
                .header("X-Studio-Internal-Key", getInternalKey())
                .POST(HttpRequest.BodyPublishers.ofString(body.toString(), StandardCharsets.UTF_8))
                .build();
        HttpResponse<String> resp = HTTP.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        String respBody = resp.body() != null ? resp.body() : "{}";
        if (resp.statusCode() >= 400) {
            LOGGER.error("StarRocksStudioBridge POST {} returned HTTP {}: {}", url, resp.statusCode(), respBody);
            throw new RuntimeException("StarRocksStudioBridge HTTP " + resp.statusCode() + ": " + respBody);
        }
        return new JSONObject(respBody);
    }
}
