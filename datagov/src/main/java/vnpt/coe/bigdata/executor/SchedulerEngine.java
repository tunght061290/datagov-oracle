package vnpt.coe.bigdata.executor;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.ExecutorService;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import vnpt.coe.bigdata.database.ConnPoolHikari;
import vnpt.coe.bigdata.model.Notification;

public class SchedulerEngine {
    private static final Logger LOGGER = LogManager.getLogger(SchedulerEngine.class);

    private final ScheduledExecutorService pollingExecutor;
    private final ExecutorService workerPool;
    private final int pollingIntervalSeconds;

    // Set dùng để track các ID đang được xử lý, tránh chạy trùng (lock-in-memory)
    private final Set<Long> runningTasks = ConcurrentHashMap.newKeySet();

    public SchedulerEngine(int pollingIntervalSeconds, int workerThreads) {
        this.pollingIntervalSeconds = pollingIntervalSeconds;
        this.pollingExecutor = Executors.newSingleThreadScheduledExecutor();
        this.workerPool = Executors.newFixedThreadPool(workerThreads);
    }

    public void start() {
        LOGGER.info("Starting SchedulerEngine with polling interval {} seconds", pollingIntervalSeconds);
        // Chạy poll loop định kỳ X giây
        pollingExecutor.scheduleAtFixedRate(this::pollAndDispatch, 0, pollingIntervalSeconds, TimeUnit.SECONDS);
    }

    public void stop() {
        LOGGER.info("Stopping SchedulerEngine...");
        pollingExecutor.shutdown();
        workerPool.shutdown();
    }

    private void pollAndDispatch() {
        try {
            LOGGER.debug("Polling for notifications...");
            // Thực tế: Query từ bảng TB_NOTIFICATION
            List<Notification> allNotifications = loadNotifications();
            LocalDateTime now = LocalDateTime.now();

            if (allNotifications.isEmpty()) {
                LOGGER.info("No active notifications found in this poll.");
            } else {
                LOGGER.info("Found {} active notifications to process.", allNotifications.size());
            }
            for (Notification n : allNotifications) {
                // Filter 1: isActive = "1" (Giả định "1" là active)
                if (n.isActive == null || !"ACTIVE".equals(n.isActive.trim())) {
                    continue;
                }

                // Filter 2: nextRunTime <= now OR scheduleType = IMMEDIATE
                boolean isImmediate = "IMMEDIATE".equalsIgnoreCase(n.scheduleType);
                // boolean isDue = n.nextRunTime != null && !n.nextRunTime.isAfter(now);

                if(n.sendTime != null && n.sendTime.isAfter(now) && !isImmediate){
                    LOGGER.debug("Notification {} scheduled for future: {}", n.notificationId, n.sendTime);
                    continue;
                }

                // Kiểm tra lịch sử gửi
                if ("INTERVAL".equalsIgnoreCase(n.scheduleType)) {
                    // Nếu là INTERVAL, kiểm tra xem đã đến lúc gửi lần tiếp theo chưa
                    if (!isIntervalDue(n, now)) {
                        continue;
                    }
                } else {
                    // Nếu không phải INTERVAL, chỉ gửi 1 lần thành công duy nhất
                    if (isAlreadySentSuccessfully(n.notificationId)) {
                        LOGGER.info("Notification {} already sent successfully. Skipping.", n.notificationId);
                        continue;
                    }
                }

                // if (isImmediate) {
                if (runningTasks.add(n.notificationId)) {
                    LOGGER.info("Dispatching notification {} to worker pool", n.notificationId);

                    workerPool.submit(() -> {
                        try {
                            createExecutor(n).execute();
                        } finally {
                            // Giải phóng lock sau khi chạy xong
                            runningTasks.remove(n.notificationId);
                        }
                    });

                } else {
                    LOGGER.debug("Notification {} is already running. Skipping.", n.notificationId);
                }
                // }
            }
        } catch (Exception e) {
            LOGGER.error("Error during polling", e);
        }
    }

    // Tách method để dễ dàng override khi Unit Test
    protected NotificationExecutor createExecutor(Notification n) {
        return new NotificationExecutor(n);
    }

    protected List<Notification> loadNotifications() {
        List<Notification> list = new ArrayList<>();
        // Query các cấu hình đang active
        String sql = "SELECT * FROM TB_NOTIFICATION WHERE IS_ACTIVE = 'ACTIVE'";

        try (java.sql.Connection conn = ConnPoolHikari.getOracleConn();
             java.sql.PreparedStatement ps = conn.prepareStatement(sql);
             java.sql.ResultSet rs = ps.executeQuery()) {

            while (rs.next()) {
                Notification n = new Notification();
                n.notificationId = rs.getLong("MYID");
                n.description = rs.getString("DESCRIPTION");
                n.tableName = rs.getString("TABLE_NAME");
                n.columnName = rs.getString("COLUMN_NAME");
                n.ruleBase = rs.getString("RULE_BASE");
                n.title = rs.getString("TITLE");
                n.message = rs.getString("MESSAGE");

                n.channelType = rs.getString("CHANNEL_TYPE");
                n.recipient = rs.getString("RECIPIENT");

                java.sql.Timestamp sendTime = rs.getTimestamp("SEND_TIME");
                if (sendTime != null) n.sendTime = sendTime.toLocalDateTime();

                n.scheduleType = rs.getString("SCHEDULE_TYPE");

                n.intervalValue = rs.getInt("INTERVAL_VALUE");
                if (rs.wasNull()) n.intervalValue = null;

                n.intervalUnit = rs.getString("INTERVAL_UNIT");

                // java.sql.Timestamp startTime = rs.getTimestamp("START_TIME");
                // if (startTime != null) n.startTime = startTime.toLocalDateTime();

                // java.sql.Timestamp endTime = rs.getTimestamp("END_TIME");
                // if (endTime != null) n.endTime = endTime.toLocalDateTime();

                // java.sql.Timestamp lastRunTime = rs.getTimestamp("LAST_RUN_TIME");
                // if (lastRunTime != null) n.lastRunTime = lastRunTime.toLocalDateTime();

                // java.sql.Timestamp nextRunTime = rs.getTimestamp("NEXT_RUN_TIME");
                // if (nextRunTime != null) n.nextRunTime = nextRunTime.toLocalDateTime();

                n.isActive = rs.getString("IS_ACTIVE");

                list.add(n);
            }
        } catch (Exception e) {
            LOGGER.error("Error loading notifications from DB", e);
        }
        return list;
    }

    private boolean isAlreadySentSuccessfully(long notificationId) {
        String sql = "SELECT COUNT(*) FROM TB_NOTIFICATION_LOG WHERE NOTIFICATION_ID = ? AND STATUS = 'SUCCESS'";
        try (java.sql.Connection conn = ConnPoolHikari.getOracleConn();
             java.sql.PreparedStatement ps = conn.prepareStatement(sql)) {

            ps.setLong(1, notificationId);
            try (java.sql.ResultSet rs = ps.executeQuery()) {
                if (rs.next()) {
                    return rs.getInt(1) > 0;
                }
            }
        } catch (Exception e) {
            LOGGER.error("Error checking log for notification {}", notificationId, e);
        }
        return false;
    }

    private boolean isIntervalDue(Notification n, LocalDateTime now) {
        if (n.intervalValue == null || n.intervalValue <= 0 || n.intervalUnit == null) {
            return true; // Thiếu cấu hình interval thì coi như gửi được luôn
        }

        LocalDateTime lastSuccess = getLastSuccessTime(n.notificationId);
        if (lastSuccess == null) {
            return true; // Chưa bao giờ gửi thành công, cho phép gửi lần đầu
        }

        LocalDateTime nextDueTime = lastSuccess;
        switch (n.intervalUnit.toUpperCase()) {
            case "MINUTE":
                nextDueTime = lastSuccess.plusMinutes(n.intervalValue);
                break;
            case "HOUR":
                nextDueTime = lastSuccess.plusHours(n.intervalValue);
                break;
            case "DAY":
                nextDueTime = lastSuccess.plusDays(n.intervalValue);
                break;
            default:
                return true;
        }

        return !now.isBefore(nextDueTime);
    }

    private LocalDateTime getLastSuccessTime(long notificationId) {
        String sql = "SELECT MAX(END_PROCESS_TIME) FROM TB_NOTIFICATION_LOG WHERE NOTIFICATION_ID = ? AND STATUS = 'SUCCESS'";
        try (java.sql.Connection conn = ConnPoolHikari.getOracleConn();
             java.sql.PreparedStatement ps = conn.prepareStatement(sql)) {

            ps.setLong(1, notificationId);
            try (java.sql.ResultSet rs = ps.executeQuery()) {
                if (rs.next()) {
                    java.sql.Timestamp ts = rs.getTimestamp(1);
                    return (ts != null) ? ts.toLocalDateTime() : null;
                }
            }
        } catch (Exception e) {
            LOGGER.error("Error getting last success time for notification {}", notificationId, e);
        }
        return null;
    }
}
