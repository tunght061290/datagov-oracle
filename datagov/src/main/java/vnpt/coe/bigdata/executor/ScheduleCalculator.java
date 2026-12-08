package vnpt.coe.bigdata.executor;

import vnpt.coe.bigdata.model.Notification;

import java.time.LocalDateTime;

public class ScheduleCalculator {

    public static LocalDateTime calculateNextRunTime(Notification n) {
        if (n == null || n.scheduleType == null) {
            return null;
        }

        switch (n.scheduleType.toUpperCase()) {
            case "IMMEDIATE":
            case "ONCE":
                // Chạy một lần rồi thôi
                return null;
            case "INTERVAL":
                return calculateIntervalNextRun(n);
            case "CRON":
                return calculateCronNextRun(n);
            default:
                return null;
        }
    }

    private static LocalDateTime calculateIntervalNextRun(Notification n) {
        LocalDateTime baseTime = (n.lastRunTime != null) ? n.lastRunTime : LocalDateTime.now();
        if (n.intervalValue == null || n.intervalUnit == null) {
            return null;
        }

        switch (n.intervalUnit.toUpperCase()) {
            case "MINUTE":
                return baseTime.plusMinutes(n.intervalValue);
            case "HOUR":
                return baseTime.plusHours(n.intervalValue);
            case "DAY":
                return baseTime.plusDays(n.intervalValue);
            default:
                return null;
        }
    }

    private static LocalDateTime calculateCronNextRun(Notification n) {
        // Tạm thời chưa xử lý cron chuẩn, cần dùng các thư viện như cron-utils
        // Mock bằng cách cộng thêm 1 ngày
        return LocalDateTime.now().plusDays(1);
    }
}
