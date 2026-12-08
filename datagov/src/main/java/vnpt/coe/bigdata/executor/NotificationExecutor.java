package vnpt.coe.bigdata.executor;

import java.time.LocalDateTime;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import vnpt.coe.bigdata.database.ConnPoolHikari;
import vnpt.coe.bigdata.model.Notification;
import vnpt.coe.bigdata.model.factory.NotificationSender;
import vnpt.coe.bigdata.model.factory.NotificationSenderFactory;

public class NotificationExecutor {
    private static final Logger LOGGER = LogManager.getLogger(NotificationExecutor.class);
    protected final Notification notification;

    public NotificationExecutor(Notification notification) {
        this.notification = notification;
    }

    public void execute() {
        Long id = notification.notificationId;
        LOGGER.info("START - Executing notification {}", id);
        try {
            LocalDateTime now = LocalDateTime.now();

            // 1. Kiểm tra time window
            // if (notification.startTime != null && now.isBefore(notification.startTime)) {
            //     LOGGER.info("Skipping notification {} - time is before startTime", id);
            //     return;
            // }

            // if (notification.endTime != null && now.isAfter(notification.endTime)) {
            //     LOGGER.info("Disabling notification {} - time is after endTime", id);
            //     disableNotification();
            //     return;
            // }

            // 2. Validate RULE_BASE
            // Quy tắc RULE_BASE: chuỗi điều kiện động, vd: "AMOUNT > 1000" trên bảng TB_TRANSACTION
            // Hệ thống cần parse điều kiện này và check trên DB.
            if (!validateRuleBase()) {
                LOGGER.info("Skipping notification {} - rule validation failed", id);
                return;
            }

            // 3. Lấy sender và gửi thông báo
            NotificationSender sender = NotificationSenderFactory.getSender(notification.channelType);
            boolean isSuccess = sender.send(notification);

            LocalDateTime endTime = LocalDateTime.now();

            // 4. Update status & Log
            if (isSuccess) {
                LOGGER.info("SUCCESS - Notification {} sent to {}", id, notification.recipient);
                // updateNotificationStatus(now);
                logExecution(now, endTime, "SUCCESS", null);
            } else {
                LOGGER.error("ERROR - Failed to send notification {} to {}", id, notification.recipient);
                logExecution(now, endTime, "FAILED", "Sender failed to deliver message");
            }
        } catch (Exception e) {
            LOGGER.error("ERROR - Exception while executing notification {}", id, e);
            // logExecution(LocalDateTime.now(), LocalDateTime.now(), "ERROR", e.getMessage());
        }
    }

    protected void disableNotification() {
        notification.isActive = "0";
        LOGGER.info("Notification {} disabled.", notification.notificationId);

        String sql = "UPDATE TB_NOTIFICATION SET IS_ACTIVE = '0' WHERE NOTIFICATION_ID = ?";
        try (java.sql.Connection conn = ConnPoolHikari.getOracleConn();
             java.sql.PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setLong(1, notification.notificationId);
            ps.executeUpdate();
        } catch (Exception e) {
            LOGGER.error("Error disabling notification {}", notification.notificationId, e);
        }
    }

    protected boolean validateRuleBase() {
        if (notification.ruleBase == null || notification.ruleBase.trim().isEmpty() || notification.tableName == null) {
            return true; // Không có rule thì luôn pass
        }

        // Tạo câu query kiểm tra rule trên bảng được cấu hình
        String sql = "SELECT COUNT(*) FROM " + notification.tableName + " WHERE " + notification.ruleBase;

        try (java.sql.Connection conn = ConnPoolHikari.getOracleConn();
             java.sql.PreparedStatement ps = conn.prepareStatement(sql);
             java.sql.ResultSet rs = ps.executeQuery()) {

            if (rs.next()) {
                long count = rs.getLong(1);
                return count > 0; // Thỏa mãn nếu có ít nhất 1 dòng trùng khớp
            }
        } catch (Exception e) {
            LOGGER.error("Error validating rule base for notification {}: {}", notification.notificationId, e.getMessage());
            return false;
        }
        return false;
    }

    protected void updateNotificationStatus(LocalDateTime execTime) {
        notification.lastRunTime = execTime;

        if ("ONCE".equalsIgnoreCase(notification.scheduleType) || "IMMEDIATE".equalsIgnoreCase(notification.scheduleType)) {
            disableNotification(); // Chạy 1 lần rồi vô hiệu hoá
        } else {
            notification.nextRunTime = ScheduleCalculator.calculateNextRunTime(notification);
            LOGGER.info("Notification {} next run scheduled for {}", notification.notificationId, notification.nextRunTime);

            String sql = "UPDATE TB_NOTIFICATION SET LAST_RUN_TIME = ?, NEXT_RUN_TIME = ? WHERE NOTIFICATION_ID = ?";
            try (java.sql.Connection conn = ConnPoolHikari.getOracleConn();
                 java.sql.PreparedStatement ps = conn.prepareStatement(sql)) {

                ps.setTimestamp(1, java.sql.Timestamp.valueOf(notification.lastRunTime));

                if (notification.nextRunTime != null) {
                    ps.setTimestamp(2, java.sql.Timestamp.valueOf(notification.nextRunTime));
                } else {
                    ps.setNull(2, java.sql.Types.TIMESTAMP);
                }

                ps.setLong(3, notification.notificationId);
                ps.executeUpdate();

            } catch (Exception e) {
                LOGGER.error("Error updating notification status {}", notification.notificationId, e);
            }
        }
    }

    protected void logExecution(LocalDateTime startTime, LocalDateTime endTime, String status, String errorMsg) {
        String sql = "INSERT INTO TB_NOTIFICATION_LOG (MYID, NOTIFICATION_ID, CHANNEL_TYPE, RECIPIENT, SEND_TIME, START_PROCESS_TIME, END_PROCESS_TIME, STATUS, ERROR_MESSAGE) "
                + "VALUES ((SELECT COALESCE(MAX(MYID), 0) + 1 FROM TB_NOTIFICATION_LOG), ?, ?, ?, ?, ?, ?, ?, ?)";

        try (java.sql.Connection conn = ConnPoolHikari.getOracleConn();
             java.sql.PreparedStatement ps = conn.prepareStatement(sql)) {

            ps.setLong(1, notification.notificationId);
            ps.setString(2, notification.channelType);
            ps.setString(3, notification.recipient);

            if (notification.sendTime != null) {
                ps.setTimestamp(4, java.sql.Timestamp.valueOf(notification.sendTime));
            } else {
                ps.setNull(4, java.sql.Types.TIMESTAMP);
            }

            ps.setTimestamp(5, java.sql.Timestamp.valueOf(startTime));
            ps.setTimestamp(6, java.sql.Timestamp.valueOf(endTime));
            ps.setString(7, status);
            ps.setString(8, errorMsg);

            ps.executeUpdate();

        } catch (Exception e) {
            LOGGER.error("Error inserting into TB_NOTIFICATION_LOG for notification {}", notification.notificationId, e);
        }
    }
}

