package vnpt.coe.bigdata.executor;

import io.lettuce.core.api.sync.RedisCommands;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import vnpt.coe.bigdata.database.ConnPoolHikari;

import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Properties;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Detects committed changes in the small tables behind the Redis caches (users, roles, menus, permissions, static
 * codes) - whether they come from the DataGov UI or from SQL run directly by a DBA - and publishes
 * {@code DgCacheChanged} so index.js reloads the caches. No trigger or DDL: one statement over ~12 tables of at most a
 * few thousand rows, {@code COUNT(*) + MAX(ORA_ROWSCN)} per table (ORA_ROWSCN is read-consistent, so only committed
 * changes are seen; COUNT catches deletes that empty a block). A false positive only costs one extra reload.
 *
 * <p>Large, constantly-written tables (ALLTB_DEF_ALLTABLES001, 1.1 M rows) are deliberately not watched.
 * Config (ParamJdbc.properties): {@code cache.watch.tables}, {@code cache.watch.intervalSec} (0 = off).
 */
public final class CacheChangeWatcher {
    private static final Logger LOGGER = LogManager.getLogger(CacheChangeWatcher.class);
    public static final String CHANNEL = "DgCacheChanged";
    private static final String DEFAULT_TABLES = String.join(",",
            "SECTB_USER_DEF", "SECTB_ROLE_DEF", "SECTB_ROLE_PRIVILEGES", "SEC_PERM_TABLES", "SEC_PERM_COLUMNS",
            "PARTB_MENU_DEF", "PARTB_STATIC_ALLCODES", "ALLTB_DEF_TABLEMAP", "PARTB_RULE_TABLE_MAP",
            "PARTB_REPORT_CONFIG001", "PARTB_MENUFUNCTION_RULEPROC", "PARTB_MENUTAB_TABLES001",
            "PARTB_MENUROLE_AUTHSTATUS001", "PARTB_GENLOG_MATRIX001");

    private static volatile CacheChangeWatcher instance;

    private final List<String> tables;
    private final int intervalSec;
    private final RedisCommands<String, String> redis;
    private final ScheduledExecutorService scheduler;
    private final Map<String, String> last = new HashMap<>();
    private final AtomicBoolean checkQueued = new AtomicBoolean(false);
    private String sql;

    private CacheChangeWatcher(Properties prop, RedisCommands<String, String> redis) {
        this.tables = new ArrayList<>();
        for (String t : prop.getProperty("cache.watch.tables", DEFAULT_TABLES).split(",")) {
            String name = t.trim().toUpperCase();
            if (name.matches("[A-Z0-9_$#]+")) {
                tables.add(name);
            }
        }
        this.intervalSec = Integer.parseInt(prop.getProperty("cache.watch.intervalSec", "15").trim());
        this.redis = redis;
        this.scheduler = Executors.newSingleThreadScheduledExecutor(r -> {
            Thread th = new Thread(r, "dg-cache-watcher");
            th.setDaemon(true);
            return th;
        });
    }

    /** Starts the watcher once; safe to call when disabled or misconfigured (logs and does nothing). */
    public static synchronized void start(Properties prop, RedisCommands<String, String> redis) {
        if (instance != null) {
            return;
        }
        try {
            CacheChangeWatcher w = new CacheChangeWatcher(prop, redis);
            if (w.intervalSec <= 0 || w.tables.isEmpty()) {
                LOGGER.info("CacheChangeWatcher disabled");
                return;
            }
            w.sql = w.buildSql();
            instance = w;
            w.scheduler.scheduleWithFixedDelay(w::checkSafely, 0, w.intervalSec, TimeUnit.SECONDS);
            LOGGER.info("CacheChangeWatcher started: every {}s on {}", w.intervalSec, w.tables);
        } catch (Exception e) {
            LOGGER.error("CacheChangeWatcher not started: {}", e.getMessage(), e);
        }
    }

    /** Called after a successful write from the UI: check right away instead of waiting for the next poll. */
    public static void checkSoon() {
        CacheChangeWatcher w = instance;
        if (w != null && w.checkQueued.compareAndSet(false, true)) {
            w.scheduler.schedule(() -> {
                w.checkQueued.set(false);
                w.checkSafely();
            }, 300, TimeUnit.MILLISECONDS);
        }
    }

    public static void stop() {
        CacheChangeWatcher w = instance;
        if (w != null) {
            w.scheduler.shutdownNow();
        }
    }

    private String buildSql() throws Exception {
        // Only tables that exist (a missing one would fail the whole UNION every poll).
        List<String> existing = new ArrayList<>();
        try (Connection conn = ConnPoolHikari.getOracleConn(); Statement st = conn.createStatement();
             ResultSet rs = st.executeQuery("SELECT table_name FROM user_tables")) {
            while (rs.next()) {
                existing.add(rs.getString(1));
            }
        }
        tables.retainAll(existing);
        if (tables.isEmpty()) {
            throw new IllegalStateException("none of the watched tables exist");
        }
        StringBuilder sb = new StringBuilder();
        for (String t : tables) {
            if (sb.length() > 0) {
                sb.append(" UNION ALL ");
            }
            sb.append("SELECT '").append(t).append("', COUNT(*) || ':' || NVL(MAX(ORA_ROWSCN), 0) FROM ").append(t);
        }
        return sb.toString();
    }

    private void checkSafely() {
        try {
            check();
        } catch (Throwable e) {
            LOGGER.warn("CacheChangeWatcher check failed: {}", e.getMessage());
        }
    }

    private synchronized void check() throws Exception {
        Map<String, String> now = new HashMap<>();
        try (Connection conn = ConnPoolHikari.getOracleConn(); Statement st = conn.createStatement()) {
            st.setQueryTimeout(20);
            try (ResultSet rs = st.executeQuery(sql)) {
                while (rs.next()) {
                    now.put(rs.getString(1), rs.getString(2));
                }
            }
        }
        if (last.isEmpty()) {
            last.putAll(now);
            return;
        }
        List<String> changed = new ArrayList<>();
        for (Map.Entry<String, String> e : now.entrySet()) {
            if (!e.getValue().equals(last.get(e.getKey()))) {
                changed.add(e.getKey());
            }
        }
        last.clear();
        last.putAll(now);
        if (!changed.isEmpty()) {
            String msg = "{\"Tables\":" + toJsonArray(changed) + ",\"At\":" + System.currentTimeMillis() + "}";
            synchronized (redis) {
                redis.publish(CHANNEL, msg);
            }
            LOGGER.info("CacheChangeWatcher: changed {} -> published {}", changed, CHANNEL);
            // 2026-11-21: role rights cached by the governance / workspace APIs follow the same tables
            vnpt.coe.bigdata.service.governance.GovernanceService.invalidateRights();
        }
    }

    private static String toJsonArray(List<String> names) {
        StringBuilder sb = new StringBuilder("[");
        for (int i = 0; i < names.size(); i++) {
            sb.append(i == 0 ? "" : ",").append('"').append(names.get(i)).append('"');
        }
        return sb.append(']').toString();
    }

    /** Exposed for logs/tests. */
    public static List<String> watchedTables() {
        CacheChangeWatcher w = instance;
        return w == null ? Arrays.asList() : new ArrayList<>(w.tables);
    }
}
