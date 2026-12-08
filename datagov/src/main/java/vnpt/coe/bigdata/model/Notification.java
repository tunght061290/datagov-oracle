package vnpt.coe.bigdata.model;

import java.time.LocalDateTime;

public class Notification {
    public Long notificationId;
    public String description;
    public String tableName;
    public String columnName;
    public String ruleBase;
    public String title;
    public String message;

    // Channel
    public String channelType; // EMAIL | TELEGRAM | VIBER
    public String recipient;

    // Scheduling
    public LocalDateTime sendTime;
    public String scheduleType; // ONCE | CRON | INTERVAL | IMMEDIATE
    public Integer intervalValue;
    public String intervalUnit; // MINUTE | HOUR | DAY

    public LocalDateTime startTime;
    public LocalDateTime endTime;
    public LocalDateTime lastRunTime;
    public LocalDateTime nextRunTime;

    // Control
    public String isActive; // "1" / "0" hoặc "ACTIVE" / "INACTIVE"

    public String createdUser;
    public String updatedUser;
    public LocalDateTime createdTime;
    public LocalDateTime updatedTime;
}
