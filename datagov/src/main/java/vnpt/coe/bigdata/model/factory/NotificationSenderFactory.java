package vnpt.coe.bigdata.model.factory;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Properties;
import java.io.UnsupportedEncodingException;

// Yêu cầu thư viện javax.mail (hoặc jakarta.mail) trong classpath
import javax.mail.Message;
import javax.mail.PasswordAuthentication;
import javax.mail.Session;
import javax.mail.Transport;
import javax.mail.internet.InternetAddress;
import javax.mail.internet.MimeMessage;
import javax.mail.internet.MimeUtility;

import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import vnpt.coe.bigdata.database.ClsJavaJdbc;
import vnpt.coe.bigdata.model.Notification;

class EmailSender implements NotificationSender {
    private static final Logger LOGGER = LogManager.getLogger(EmailSender.class);


    // Giả sử các thông tin cấu hình SMTP của Google đã có
    private String getSmtpHost() { return ClsJavaJdbc.gSmtpHost; }
    private String getSmtpPort() { return ClsJavaJdbc.gSmtpPort; }
    private String getSmtpUser() { return ClsJavaJdbc.gSmtpUser; }
    private String getSmtpPassword() { return ClsJavaJdbc.gSmtpPassword; }

    @Override
    public boolean send(Notification notification) {
        String titleEncode;

        try {
            titleEncode = MimeUtility.encodeText(
                    notification.title != null ? notification.title : "No Subject",
                    "UTF-8",
                    null
            );
        } catch (UnsupportedEncodingException e) {
            // fallback nếu có lỗi (hiếm khi xảy ra)
            titleEncode = notification.title != null ? notification.title : "No Subject";
        }

        LOGGER.info("Sending EMAIL to recipient [{}]: Title: {}, Message: {}",
                notification.recipient, titleEncode, notification.message);
        try {
            Properties props = new Properties();
            props.put("mail.smtp.auth", "true");
            props.put("mail.smtp.starttls.enable", "true");
            props.put("mail.smtp.host", getSmtpHost());
            props.put("mail.smtp.port", getSmtpPort());

            Session session = Session.getInstance(props, new javax.mail.Authenticator() {
                protected PasswordAuthentication getPasswordAuthentication() {
                    return new PasswordAuthentication(getSmtpUser(), getSmtpPassword());
                }
            });

            Message message = new MimeMessage(session);
            message.setFrom(new InternetAddress(getSmtpUser()));
            message.setRecipients(Message.RecipientType.TO, InternetAddress.parse(notification.recipient));
            message.setSubject(titleEncode);
            message.setContent(notification.message, "text/plain; charset=UTF-8");

            Transport.send(message);

            LOGGER.info("Email sent successfully to {}", notification.recipient);
            return true;
        } catch (Exception e) {
            LOGGER.error("Failed to send EMAIL", e);
            return false;
        }
    }

    // Giả sử đã có OAuth2 Access Token hợp lệ cho Gmail API
    private static final String GMAIL_API_ACCESS_TOKEN = "YOUR_GMAIL_OAUTH_TOKEN";
    private static final String GMAIL_API_URL = "https://gmail.googleapis.com/gmail/v1/users/me/messages/send";

    public boolean sendViaGmailApi(Notification notification) {
        LOGGER.info("Sending EMAIL via GMAIL API to recipient [{}]: Title: {}",
                notification.recipient, notification.title);
        try {
            // 1. Tạo nội dung email chuẩn RFC 2822 (MIME) bằng Java thuần không cần thư viện bên ngoài
            String fromEmail = "your_email@gmail.com"; // Thay bằng email được cấp quyền token
            String subject = notification.title != null ? notification.title : "No Subject";

            // Encode subject để hỗ trợ tiếng Việt (UTF-8)
            String encodedSubject = "=?UTF-8?B?" +
                    java.util.Base64.getEncoder().encodeToString(subject.getBytes(java.nio.charset.StandardCharsets.UTF_8)) +
                    "?=";

            StringBuilder rawEmailBuilder = new StringBuilder();
            rawEmailBuilder.append("From: ").append(fromEmail).append("\r\n");
            rawEmailBuilder.append("To: ").append(notification.recipient).append("\r\n");
            rawEmailBuilder.append("Subject: ").append(encodedSubject).append("\r\n");
            rawEmailBuilder.append("Content-Type: text/plain; charset=\"UTF-8\"\r\n");
            rawEmailBuilder.append("\r\n");
            rawEmailBuilder.append(notification.message);

            // 2. Encode sang Base64 URL-safe (bắt buộc bởi Gmail API)
            byte[] rawBytes = rawEmailBuilder.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8);
            String encodedEmail = java.util.Base64.getUrlEncoder().encodeToString(rawBytes);

            // 3. Tạo JSON payload
            String jsonPayload = String.format("{\"raw\":\"%s\"}", encodedEmail);

            // 4. Gửi HTTP POST request với Java 11 HttpClient
            HttpClient httpClient = HttpClient.newBuilder()
                    .version(HttpClient.Version.HTTP_2)
                    .connectTimeout(Duration.ofSeconds(10))
                    .build();

            HttpRequest request = HttpRequest.newBuilder()
                    .uri(URI.create(GMAIL_API_URL))
                    .header("Authorization", "Bearer " + GMAIL_API_ACCESS_TOKEN)
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(jsonPayload))
                    .build();

            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());

            if (response.statusCode() == 200) {
                LOGGER.info("Email sent successfully via Gmail API");
                return true;
            } else {
                LOGGER.error("Failed to send Email via Gmail API. Status: {}, Response: {}",
                        response.statusCode(), response.body());
                return false;
            }
        } catch (Exception e) {
            LOGGER.error("Failed to send EMAIL via Gmail API", e);
            return false;
        }
    }
}

class TelegramSender implements NotificationSender {
    private static final Logger LOGGER = LogManager.getLogger(TelegramSender.class);

    // Giả sử token của bot đã được tạo
    private static final String BOT_TOKEN = "YOUR_TELEGRAM_BOT_TOKEN";
    private static final String TELEGRAM_API_URL = "https://api.telegram.org/bot" + BOT_TOKEN + "/sendMessage";

    // Sử dụng HttpClient của Java thuần (Java 11+)
    private final HttpClient httpClient = HttpClient.newBuilder()
            .version(HttpClient.Version.HTTP_2)
            .connectTimeout(Duration.ofSeconds(10))
            .build();

    @Override
    public boolean send(Notification notification) {
        LOGGER.info("Sending TELEGRAM to chatId [{}]: Message: {}",
                notification.recipient, notification.message);
        try {
            // Chuẩn bị payload JSON đơn giản
            String jsonPayload = String.format("{\"chat_id\": \"%s\", \"text\": \"%s\"}",
                    escapeJson(notification.recipient),
                    escapeJson(notification.message));

            HttpRequest request = HttpRequest.newBuilder()
                    .uri(URI.create(TELEGRAM_API_URL))
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(jsonPayload))
                    .build();

            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());

            if (response.statusCode() == 200) {
                LOGGER.info("Telegram message sent successfully");
                return true;
            } else {
                LOGGER.error("Failed to send Telegram. HTTP Status: {}, Response: {}",
                        response.statusCode(), response.body());
                return false;
            }
        } catch (Exception e) {
            LOGGER.error("Failed to send TELEGRAM", e);
            return false;
        }
    }

    // Hàm escape JSON đơn giản để tránh lỗi cú pháp
    private String escapeJson(String input) {
        if (input == null) return "";
        return input.replace("\\", "\\\\")
                .replace("\"", "\\\"")
                .replace("\n", "\\n")
                .replace("\r", "\\r");
    }
}

class ViberSender implements NotificationSender {
    private static final Logger LOGGER = LogManager.getLogger(ViberSender.class);

    // Giả sử token xác thực của Viber bot đã có
    private static final String VIBER_AUTH_TOKEN = "YOUR_VIBER_AUTH_TOKEN";
    private static final String VIBER_API_URL = "https://chatapi.viber.com/pa/send_message";

    // Sử dụng HttpClient của Java thuần (Java 11+)
    private final HttpClient httpClient = HttpClient.newBuilder()
            .version(HttpClient.Version.HTTP_2)
            .connectTimeout(Duration.ofSeconds(10))
            .build();

    @Override
    public boolean send(Notification notification) {
        LOGGER.info("Sending VIBER to userId/phone [{}]: Message: {}",
                notification.recipient, notification.message);
        try {
            // Chuẩn bị payload JSON theo chuẩn Viber API
            String jsonPayload = String.format("{\"receiver\": \"%s\", \"type\": \"text\", \"text\": \"%s\", \"sender\": {\"name\": \"SystemApp\"}}",
                    escapeJson(notification.recipient),
                    escapeJson(notification.message));

            HttpRequest request = HttpRequest.newBuilder()
                    .uri(URI.create(VIBER_API_URL))
                    .header("Content-Type", "application/json")
                    .header("X-Viber-Auth-Token", VIBER_AUTH_TOKEN)
                    .POST(HttpRequest.BodyPublishers.ofString(jsonPayload))
                    .build();

            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());

            // Viber trả về status 200 OK nhưng cần kiểm tra thuộc tính "status" trong body
            if (response.statusCode() == 200 && response.body().contains("\"status\":0")) {
                LOGGER.info("Viber message sent successfully");
                return true;
            } else {
                LOGGER.error("Failed to send Viber. HTTP Status: {}, Response: {}",
                        response.statusCode(), response.body());
                return false;
            }
        } catch (Exception e) {
            LOGGER.error("Failed to send VIBER", e);
            return false;
        }
    }

    // Hàm escape JSON đơn giản để tránh lỗi cú pháp
    private String escapeJson(String input) {
        if (input == null) return "";
        return input.replace("\\", "\\\\")
                .replace("\"", "\\\"")
                .replace("\n", "\\n")
                .replace("\r", "\\r");
    }
}

public class NotificationSenderFactory {
    public static NotificationSender getSender(String channelType) {
        if (channelType == null) {
            throw new IllegalArgumentException("Channel type cannot be null");
        }

        switch (channelType.toUpperCase()) {
            case "EMAIL":
                return new EmailSender();
            case "TELEGRAM":
                return new TelegramSender();
            case "VIBER":
                return new ViberSender();
            default:
                throw new IllegalArgumentException("Unsupported channel type: " + channelType);
        }
    }
}
