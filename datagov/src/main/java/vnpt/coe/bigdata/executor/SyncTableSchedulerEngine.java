package vnpt.coe.bigdata.executor;

import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import vnpt.coe.bigdata.database.ConnPoolHikari;
import vnpt.coe.bigdata.service.function.ProcessSyncTableData;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

public class SyncTableSchedulerEngine {
    private static final Logger LOGGER = LogManager.getLogger(SyncTableSchedulerEngine.class);

    private final ScheduledExecutorService pollingExecutor;
    private final ExecutorService workerPool;
    private final int pollingIntervalSeconds;

    // Set dùng để track các MYID đang được xử lý, tránh chạy trùng (lock-in-memory) giữa Scheduler và ProcessSyncTableData
    public static final Set<Long> runningTasks = ConcurrentHashMap.newKeySet();

    public SyncTableSchedulerEngine(int pollingIntervalSeconds, int workerThreads) {
        this.pollingIntervalSeconds = pollingIntervalSeconds;
        this.pollingExecutor = Executors.newSingleThreadScheduledExecutor();
        this.workerPool = Executors.newFixedThreadPool(workerThreads);
    }

    public void start() {
        LOGGER.info("Starting SyncTableSchedulerEngine with polling interval {} seconds", pollingIntervalSeconds);
        // Chạy poll loop định kỳ X giây
        pollingExecutor.scheduleAtFixedRate(this::pollAndDispatch, 0, pollingIntervalSeconds, TimeUnit.SECONDS);
    }

    public void stop() {
        LOGGER.info("Stopping SyncTableSchedulerEngine...");
        pollingExecutor.shutdown();
        workerPool.shutdown();
    }

    private void pollAndDispatch() {
        try {
            LOGGER.debug("Polling for sync tables...");
            List<SyncJob> jobs = loadSyncJobs();
            LocalDateTime now = LocalDateTime.now();

            int scheduledCount = 0;
            for (SyncJob job : jobs) {
                // Kiểm tra xem đến thời gian chạy chưa
                if (isDue(job, now)) {
                    // Nếu đang không chạy thì đưa vào worker pool
                    if (runningTasks.add(job.myId)) {
                        LOGGER.info("Dispatching sync job MYID={} to worker pool", job.myId);
                        scheduledCount++;

                        workerPool.submit(() -> {
                            try {
                                executeSync(job);
                            } finally {
                                // Giải phóng lock sau khi chạy xong
                                runningTasks.remove(job.myId);
                            }
                        });
                    } else {
                        LOGGER.debug("Sync job MYID={} is already running. Skipping.", job.myId);
                    }
                }
            }
            if (scheduledCount > 0) {
                LOGGER.info("Dispatched {} sync jobs in this poll.", scheduledCount);
            }
        } catch (Exception e) {
            LOGGER.error("Error during polling sync tables", e);
        }
    }

    /**
     * Lấy danh sách các bảng có định cấu hình SYNC_FREQUENCY
     */
    private List<SyncJob> loadSyncJobs() {
        List<SyncJob> list = new ArrayList<>();
        // Query các cấu hình có SYNC_FREQUENCY
        String sql = "SELECT MYID, ORA_TABLE, LAKE_SCHEMA, LAKE_TABLE, SYNC_TARGET, SYNC_OPTION, TARGET_DB, SYNC_TIME, SYNC_FREQUENCY " +
                     "FROM SYNC_TBL_GOV_AND_LAKE WHERE SYNC_FREQUENCY IS NOT NULL";

        try (Connection conn = ConnPoolHikari.getOracleConn();
             PreparedStatement ps = conn.prepareStatement(sql);
             ResultSet rs = ps.executeQuery()) {

            while (rs.next()) {
                SyncJob job = new SyncJob();
                job.myId = rs.getLong("MYID");
                job.oraTable = rs.getString("ORA_TABLE");
                job.lakeSchema = rs.getString("LAKE_SCHEMA");
                job.lakeTable = rs.getString("LAKE_TABLE");
                job.syncTarget = rs.getString("SYNC_TARGET");
                job.syncOption = rs.getInt("SYNC_OPTION");
                job.targetDb = rs.getString("TARGET_DB");
                
                Timestamp syncTime = rs.getTimestamp("SYNC_TIME");
                if (syncTime != null) {
                    job.syncTime = syncTime.toLocalDateTime();
                }
                
                job.syncFrequency = rs.getString("SYNC_FREQUENCY");
                list.add(job);
            }
        } catch (Exception e) {
            LOGGER.error("Error loading sync jobs from DB", e);
        }
        return list;
    }

    /**
     * Kiểm tra xem job này đã đến thời gian chạy chưa.
     */
    private boolean isDue(SyncJob job, LocalDateTime now) {
        if (job.syncFrequency == null || job.syncFrequency.trim().isEmpty()) {
            return false;
        }

        // Parse SYNC_FREQUENCY sang số phút
        long freqMinutes = parseFrequencyToMinutes(job.syncFrequency);
        if (freqMinutes <= 0) {
            return false; // Lỗi parse hoặc không hợp lệ, bỏ qua
        }

        // Chưa từng chạy -> Chạy luôn
        if (job.syncTime == null) {
            return true;
        }

        // Đã chạy, kiểm tra thời gian cộng thêm tần suất đã vượt quá 'now' chưa
        LocalDateTime nextRunTime = job.syncTime.plusMinutes(freqMinutes);
        return !now.isBefore(nextRunTime);
    }

    /**
     * Parse chuỗi frequency sang số phút (hỗ trợ các dạng '10M', '15m', '1H', '24h', '10')
     */
    private long parseFrequencyToMinutes(String freqStr) {
        freqStr = freqStr.trim().toUpperCase();
        try {
            if (freqStr.endsWith("M")) {
                return Long.parseLong(freqStr.substring(0, freqStr.length() - 1).trim());
            } else if (freqStr.endsWith("H")) {
                return Long.parseLong(freqStr.substring(0, freqStr.length() - 1).trim()) * 60;
            } else if (freqStr.endsWith("D")) {
                return Long.parseLong(freqStr.substring(0, freqStr.length() - 1).trim()) * 24 * 60;
            } else {
                // Mặc định coi là phút nếu không có ký tự
                return Long.parseLong(freqStr);
            }
        } catch (NumberFormatException e) {
            LOGGER.warn("Invalid SYNC_FREQUENCY format: {}. Cannot parse to minutes.", freqStr);
            return 0;
        }
    }

    /**
     * Thực thi đồng bộ sử dụng TableSync
     */
    private void executeSync(SyncJob job) {
        LOGGER.info("Executing sync for MYID={} table={} target={}", job.myId, job.oraTable, job.syncTarget);
        try {
            updateSyncResult(job.myId, "PROCESSING");
            
            ProcessSyncTableData.TableSync.SyncOption direction;
            if ("ORA_TO_LAKE".equalsIgnoreCase(job.syncTarget)) {
                direction = ProcessSyncTableData.TableSync.SyncOption.ORA_TO_LAKE;
            } else if ("LAKE_TO_ORA".equalsIgnoreCase(job.syncTarget)) {
                direction = ProcessSyncTableData.TableSync.SyncOption.LAKE_TO_ORA;
            } else {
                throw new IllegalArgumentException("Unknown SYNC_TARGET: " + job.syncTarget);
            }

            String defaultTarget = ConnPoolHikari.isStarRocks()
                                ? ProcessSyncTableData.TableSync.TARGET_STARROCK
                                : ProcessSyncTableData.TableSync.TARGET_SINGLESTORE;
            String targetDb = ConnPoolHikari.isStarRocks()
                                ? ProcessSyncTableData.TableSync.TARGET_STARROCK
                                : ((job.targetDb != null && !job.targetDb.isEmpty()) ? job.targetDb : defaultTarget);

            ProcessSyncTableData.TableSync tableSync = new ProcessSyncTableData.TableSync(direction);
            tableSync.run(job.oraTable, job.lakeSchema, job.lakeTable, job.syncOption, targetDb);
            
            updateSyncResult(job.myId, "SUCCESS");
            LOGGER.info("Successfully executed sync for MYID={} table={}", job.myId, job.oraTable);
        } catch (Exception e) {
            String errMsg = buildErrorMessage(e);
            updateSyncResult(job.myId, errMsg);
            LOGGER.error("Failed to execute sync for MYID={} table={}. Error: {}", job.myId, job.oraTable, errMsg, e);
        }
    }

    /**
     * Cập nhật thời gian và trạng thái đồng bộ
     */
    private void updateSyncResult(Long myId, String status) {
        String updateSql = "UPDATE SYNC_TBL_GOV_AND_LAKE SET SYNC_STATUS = ?, SYNC_TIME = SYSTIMESTAMP WHERE MYID = ?";
        try (Connection conn = ConnPoolHikari.getOracleConn();
             PreparedStatement ps = conn.prepareStatement(updateSql)) {
            String statusVal = (status != null && status.length() > 4000)
                    ? status.substring(0, 4000) : status;
            ps.setString(1, statusVal);
            ps.setLong(2, myId);
            ps.executeUpdate();
        } catch (Exception e) {
            LOGGER.error("Failed to update sync result for MYID={}: {}", myId, e.getMessage(), e);
        }
    }

    private String buildErrorMessage(Exception e) {
        StringBuilder sb = new StringBuilder("ERROR: ");
        sb.append(e.getClass().getSimpleName()).append(": ").append(e.getMessage());
        if (e.getCause() != null) {
            sb.append(" | Cause: ").append(e.getCause().getMessage());
        }
        return sb.toString();
    }

    private static class SyncJob {
        Long myId;
        String oraTable;
        String lakeSchema;
        String lakeTable;
        String syncTarget;
        int syncOption;
        String targetDb;
        LocalDateTime syncTime;
        String syncFrequency;
    }
}
