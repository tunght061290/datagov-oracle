package vnpt.coe.bigdata.service.governance;

import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.json.JSONArray;
import org.json.JSONObject;
import vnpt.coe.bigdata.database.ClsJavaJdbc;
import vnpt.coe.bigdata.database.ConnPoolHikari;
import vnpt.coe.bigdata.model.Notification;
import vnpt.coe.bigdata.model.factory.NotificationSenderFactory;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * DataGov notifications (2026-11-20): one DG_NOTIFICATION row per recipient role (new request to approve) or per user
 * (decision on my request). The in-app centre reads them; e-mail (existing NotificationSenderFactory EMAIL sender,
 * SMTP_* in ParamJdbc.properties, DG_SETTING NOTIFY_EMAIL=Y) and Microsoft Teams (DG_SETTING TEAMS_WEBHOOK) are sent in
 * the background and never delay or fail the request itself; the outcome is written to OUTBOUND_STATUS.
 */
final class Notifier {
    private static final Logger LOGGER = LogManager.getLogger(Notifier.class);
    private static final HttpClient HTTP = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();
    private static final ExecutorService OUT = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "dg-notify");
        t.setDaemon(true);
        return t;
    });

    private Notifier() {
    }

    /** a change / access request waits for these roles */
    static void requested(long id, Collection<String> roles, String requester, String title, String reason) {
        for (String role : roles) {
            insert(null, role, "REQUEST_NEW", "Đề xuất #" + id + " chờ duyệt: " + title, requester + " đề xuất. Lý do: " + reason, "request", String.valueOf(id), requester);
        }
    }

    /** the requester learns the outcome */
    static void decided(long id, String requester, String title, String status, String reviewer, String comment) {
        String verb = "REJECTED".equals(status) ? "bị từ chối" : "FAILED".equals(status) ? "được duyệt nhưng áp dụng lỗi" : "đã được duyệt và áp dụng";
        insert(requester, null, "REQUEST_DECIDED", "Đề xuất #" + id + " " + verb, title + (comment == null || comment.isEmpty() ? "" : " · Ghi chú: " + comment),
                "request", String.valueOf(id), reviewer);
    }

    private static void insert(String user, String role, String kind, String title, String body, String linkKind, String linkId, String actor) {
        long nid = 0;
        try (Connection c = ConnPoolHikari.getOracleConn();
             PreparedStatement ps = c.prepareStatement("INSERT INTO DG_NOTIFICATION (RECIPIENT_USER, RECIPIENT_ROLE, KIND, TITLE, BODY, LINK_KIND, LINK_ID, ACTOR)"
                     + " VALUES (?, ?, ?, ?, ?, ?, ?, ?)", new String[]{"MYID"})) {
            ps.setString(1, user);
            ps.setString(2, role);
            ps.setString(3, kind);
            ps.setString(4, clip(title, 400));
            ps.setString(5, clip(body, 2000));
            ps.setString(6, linkKind);
            ps.setString(7, linkId);
            ps.setString(8, clip(actor, 100));
            ps.executeUpdate();
            try (ResultSet k = ps.getGeneratedKeys()) {
                if (k.next()) nid = k.getLong(1);
            }
            if (!c.getAutoCommit()) c.commit();
        } catch (SQLException e) {
            if (e.getErrorCode() != 942) LOGGER.warn("notify: not stored ({}): {}", title, e.getMessage());
            return;
        }
        final long notificationId = nid;
        OUT.submit(() -> outbound(notificationId, user, role, title, body));
    }

    private static void outbound(long nid, String user, String role, String title, String body) {
        List<String> done = new ArrayList<>();
        try (Connection c = ConnPoolHikari.getOracleConn()) {
            if ("Y".equalsIgnoreCase(GovernanceService.setting("NOTIFY_EMAIL", "N"))) {
                if (ClsJavaJdbc.gSmtpUser == null || ClsJavaJdbc.gSmtpUser.isEmpty()) {
                    done.add("email: chưa cấu hình SMTP_USER");
                } else {
                    int sent = 0, failed = 0;
                    for (String mail : emails(c, user, role)) {
                        Notification n = new Notification();
                        n.channelType = "EMAIL";
                        n.recipient = mail;
                        n.title = "[DataGov] " + title;
                        n.message = body + "\n\nMở DataGov > Phê duyệt để xem chi tiết.";
                        if (NotificationSenderFactory.getSender("EMAIL").send(n)) sent++; else failed++;
                    }
                    done.add("email: " + sent + " gửi, " + failed + " lỗi");
                }
            }
            String hook = GovernanceService.setting("TEAMS_WEBHOOK", "");
            if (hook.startsWith("https://")) {
                JSONObject card = new JSONObject().put("@type", "MessageCard").put("@context", "https://schema.org/extensions")
                        .put("summary", title).put("themeColor", "0B5FAE").put("title", "DataGov · " + title).put("text", body);
                HttpResponse<String> r = HTTP.send(HttpRequest.newBuilder(URI.create(hook)).timeout(Duration.ofSeconds(15))
                        .header("Content-Type", "application/json").POST(HttpRequest.BodyPublishers.ofString(card.toString())).build(),
                        HttpResponse.BodyHandlers.ofString());
                done.add("teams: HTTP " + r.statusCode());
            }
            if (!done.isEmpty()) {
                try (PreparedStatement ps = c.prepareStatement("UPDATE DG_NOTIFICATION SET OUTBOUND_STATUS = ? WHERE MYID = ?")) {
                    ps.setString(1, clip(String.join("; ", done), 400));
                    ps.setLong(2, nid);
                    ps.executeUpdate();
                }
                if (!c.getAutoCommit()) c.commit();
            }
        } catch (Exception e) {
            LOGGER.warn("notify: outbound for #{} failed: {}", nid, e.getMessage());
        }
    }

    private static List<String> emails(Connection c, String user, String role) throws SQLException {
        List<String> out = new ArrayList<>();
        String sql = user != null ? "SELECT USER_EMAIL FROM SECTB_USER_DEF WHERE UPPER(USER_CODE) = UPPER(?) AND USER_EMAIL LIKE '%@%'"
                : "SELECT USER_EMAIL FROM SECTB_USER_DEF WHERE ROLE_CODE = ? AND USER_EMAIL LIKE '%@%' AND NVL(UPPER(USER_STATUS), 'ENABLE') <> 'DISABLE'"
                + " FETCH FIRST 50 ROWS ONLY";
        try (PreparedStatement ps = c.prepareStatement(sql)) {
            ps.setString(1, user != null ? user : role);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) out.add(rs.getString(1).trim());
            }
        }
        return out;
    }

    // ------------------------------------------------------------------ channel check (ADMIN, Quản trị page)
    /**
     * email: log in to the SMTP server (nothing sent) or, with send, mail a test to the ADMIN's own address only;
     * teams: post a test card to the configured webhook. Returns {ok, message}.
     */
    static JSONObject test(Connection c, String user, String channel, boolean send) throws Exception {
        if ("teams".equalsIgnoreCase(channel)) {
            String hook = GovernanceService.setting("TEAMS_WEBHOOK", "");
            if (!hook.startsWith("https://")) return new JSONObject().put("ok", false).put("message", "Chưa có địa chỉ webhook Teams.");
            JSONObject card = new JSONObject().put("@type", "MessageCard").put("@context", "https://schema.org/extensions")
                    .put("summary", "DataGov: kiểm tra kết nối").put("themeColor", "0B5FAE").put("title", "DataGov · kiểm tra kết nối")
                    .put("text", "Thông báo thử do " + user + " gửi từ trang Quản trị.");
            HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();
            HttpResponse<String> r = http.send(HttpRequest.newBuilder(URI.create(hook)).timeout(Duration.ofSeconds(15))
                    .header("Content-Type", "application/json").POST(HttpRequest.BodyPublishers.ofString(card.toString())).build(),
                    HttpResponse.BodyHandlers.ofString());
            boolean ok = r.statusCode() >= 200 && r.statusCode() < 300;
            return new JSONObject().put("ok", ok).put("message", ok ? "Đã gửi thử tới kênh Teams (HTTP " + r.statusCode() + ")." : "Teams trả lời HTTP " + r.statusCode() + ".");
        }
        if (ClsJavaJdbc.gSmtpUser == null || ClsJavaJdbc.gSmtpUser.isEmpty()) {
            return new JSONObject().put("ok", false).put("message", "Chưa cấu hình SMTP (SMTP_HOST/PORT/USER/PASSWORD trong ParamJdbc.properties).");
        }
        java.util.Properties props = new java.util.Properties();
        props.put("mail.smtp.auth", "true");
        props.put("mail.smtp.starttls.enable", "true");
        props.put("mail.smtp.host", ClsJavaJdbc.gSmtpHost);
        props.put("mail.smtp.port", ClsJavaJdbc.gSmtpPort);
        props.put("mail.smtp.connectiontimeout", "10000");
        props.put("mail.smtp.timeout", "15000");
        if (!send) {
            javax.mail.Session s = javax.mail.Session.getInstance(props);
            try (javax.mail.Transport t = s.getTransport("smtp")) {
                t.connect(ClsJavaJdbc.gSmtpHost, Integer.parseInt(ClsJavaJdbc.gSmtpPort.trim()), ClsJavaJdbc.gSmtpUser, ClsJavaJdbc.gSmtpPassword);
            } catch (javax.mail.AuthenticationFailedException e) {
                return new JSONObject().put("ok", false).put("message", "Máy chủ " + ClsJavaJdbc.gSmtpHost + " từ chối tài khoản SMTP đang cấu hình"
                        + " (sai mật khẩu hoặc mật khẩu ứng dụng đã bị thu hồi). Cần cập nhật SMTP_USER / SMTP_PASSWORD.");
            } catch (javax.mail.MessagingException e) {
                String m = e.getMessage() == null ? e.toString() : e.getMessage();
                return new JSONObject().put("ok", false).put("message", "Không kết nối được " + ClsJavaJdbc.gSmtpHost + ":" + ClsJavaJdbc.gSmtpPort + " - "
                        + (m.length() > 200 ? m.substring(0, 200) : m));
            }
            return new JSONObject().put("ok", true).put("message", "Đăng nhập máy chủ " + ClsJavaJdbc.gSmtpHost + " thành công (chưa gửi thư nào).");
        }
        List<String> to = emails(c, user, null);
        if (to.isEmpty()) return new JSONObject().put("ok", false).put("message", "Tài khoản " + user + " chưa có email trong Người dùng hệ thống.");
        Notification n = new Notification();
        n.channelType = "EMAIL";
        n.recipient = to.get(0);
        n.title = "[DataGov] Thư kiểm tra thông báo";
        n.message = "Thư thử do " + user + " gửi từ DataGov > Quản trị > Chính sách. Không cần trả lời.";
        boolean ok = NotificationSenderFactory.getSender("EMAIL").send(n);
        return new JSONObject().put("ok", ok).put("message", ok ? "Đã gửi thư thử tới " + n.recipient + "." : "Không gửi được thư (xem log Java).");
    }

    // ------------------------------------------------------------------ in-app centre
    static JSONObject list(Connection c, String user, String role) throws SQLException {
        Timestamp seen = null;
        try (PreparedStatement ps = c.prepareStatement("SELECT SEEN_AT FROM DG_NOTIFY_SEEN WHERE USER_CODE = ?")) {
            ps.setString(1, user.toUpperCase());
            try (ResultSet rs = ps.executeQuery()) {
                if (rs.next()) seen = rs.getTimestamp(1);
            }
        }
        JSONArray items = new JSONArray();
        int unread = 0;
        try (PreparedStatement ps = c.prepareStatement("SELECT MYID, CREATED_TIME, KIND, TITLE, BODY, LINK_KIND, LINK_ID, ACTOR FROM DG_NOTIFICATION"
                + " WHERE (UPPER(RECIPIENT_USER) = UPPER(?) OR RECIPIENT_ROLE = ?) AND NVL(UPPER(ACTOR), '-') <> UPPER(?)"
                + " ORDER BY CREATED_TIME DESC FETCH FIRST 40 ROWS ONLY")) {
            ps.setString(1, user);
            ps.setString(2, role);
            ps.setString(3, user);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    Timestamp t = rs.getTimestamp(2);
                    boolean isNew = seen == null || (t != null && t.after(seen));
                    if (isNew) unread++;
                    items.put(new JSONObject().put("id", rs.getLong(1)).put("at", t == null ? "" : t.toLocalDateTime().toString().replace('T', ' '))
                            .put("kind", rs.getString(3)).put("title", rs.getString(4)).put("body", rs.getString(5) == null ? "" : rs.getString(5))
                            .put("linkKind", rs.getString(6) == null ? "" : rs.getString(6)).put("linkId", rs.getString(7) == null ? "" : rs.getString(7))
                            .put("actor", rs.getString(8) == null ? "" : rs.getString(8)).put("unread", isNew));
                }
            }
        }
        return new JSONObject().put("items", items).put("unread", unread);
    }

    static JSONObject seen(Connection c, String user) throws SQLException {
        try (PreparedStatement ps = c.prepareStatement("MERGE INTO DG_NOTIFY_SEEN s USING (SELECT ? u FROM dual) x ON (s.USER_CODE = x.u)"
                + " WHEN MATCHED THEN UPDATE SET SEEN_AT = SYSTIMESTAMP WHEN NOT MATCHED THEN INSERT (USER_CODE, SEEN_AT) VALUES (x.u, SYSTIMESTAMP)")) {
            ps.setString(1, user.toUpperCase());
            ps.executeUpdate();
        }
        if (!c.getAutoCommit()) c.commit();
        return new JSONObject().put("unread", 0);
    }

    private static String clip(String s, int n) {
        if (s == null) return null;
        return s.length() <= n ? s : s.substring(0, n);
    }
}
