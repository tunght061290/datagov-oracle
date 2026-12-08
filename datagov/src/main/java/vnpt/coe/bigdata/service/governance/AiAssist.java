package vnpt.coe.bigdata.service.governance;

import com.anthropic.client.AnthropicClient;
import com.anthropic.client.okhttp.AnthropicOkHttpClient;
import com.anthropic.models.beta.messages.BetaFallbacksParam;
import com.anthropic.models.beta.messages.BetaMessage;
import com.anthropic.models.beta.messages.BetaOutputConfig;
import com.anthropic.models.beta.messages.BetaStopReason;
import com.anthropic.models.beta.messages.MessageCreateParams;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.json.JSONObject;
import vnpt.coe.bigdata.util.CommonUtil;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Properties;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Optional AI draft of an asset description (Claude, Messages API) for the workspace asset page (2026-11-21).
 * Off unless an API key is configured (ParamJdbc.properties ANTHROPIC_API_KEY, or the ANTHROPIC_API_KEY environment
 * variable) and an ADMIN turned it on (DG_SETTING AI_SUGGEST=Y). Only metadata leaves the server: table / view name,
 * source system, the existing description hints and the column names with their dictionary descriptions - never row
 * values or scanner samples. The draft is shown to the user, who edits it and sends it through the normal approval.
 */
final class AiAssist {
    private static final Logger LOGGER = LogManager.getLogger(AiAssist.class);
    static final String DEFAULT_MODEL = "claude-opus-5-5";
    private static final int MAX_PER_USER_HOUR = 30;
    private static final Map<String, long[]> USAGE = new ConcurrentHashMap<>();   // user -> {hour, count}
    private static volatile AnthropicClient client;
    private static volatile String clientKey = "";

    private AiAssist() {
    }

    private static String key() {
        String k = System.getProperty("datagov.ai.key", "");
        if (k.isEmpty()) {
            try {
                Properties p = CommonUtil.getPropertiesFromClasspath("ParamJdbc.properties");
                k = p.getProperty("ANTHROPIC_API_KEY", "").trim();
            } catch (Exception e) {
                k = "";
            }
        }
        if (k.isEmpty()) k = System.getenv().getOrDefault("ANTHROPIC_API_KEY", "").trim();
        return k;
    }

    /** a key is configured (the feature can be turned on) */
    static boolean configured() {
        return !key().isEmpty();
    }

    static boolean enabled() {
        return configured() && "Y".equalsIgnoreCase(GovernanceService.setting("AI_SUGGEST", "N"));
    }

    static String model() {
        return GovernanceService.setting("AI_MODEL", DEFAULT_MODEL);
    }

    private static AnthropicClient client() {
        String k = key();
        if (client == null || !k.equals(clientKey)) {
            synchronized (AiAssist.class) {
                if (client == null || !k.equals(clientKey)) {
                    AnthropicOkHttpClient.Builder b = AnthropicOkHttpClient.builder().apiKey(k).timeout(Duration.ofSeconds(60)).maxRetries(2);
                    String base = System.getProperty("datagov.ai.baseUrl", "");          // tests / an approved proxy
                    if (!base.isEmpty()) b.baseUrl(base);
                    if (client != null) client.close();
                    client = b.build();
                    clientKey = k;
                }
            }
        }
        return client;
    }

    private static void quota(String user) {
        long hour = System.currentTimeMillis() / 3_600_000L;
        long[] u = USAGE.compute(user.toUpperCase(), (k, v) -> v == null || v[0] != hour ? new long[]{hour, 0} : v);
        synchronized (u) {
            if (u[1] >= MAX_PER_USER_HOUR) throw new IllegalStateException("đã dùng " + MAX_PER_USER_HOUR + " lượt gợi ý AI trong giờ này, thử lại sau");
            u[1]++;
        }
    }

    /** {description, model, source} - a draft for the card of fqn (lake table / view or managed table) */
    static JSONObject describe(Connection c, String user, String fqn) throws SQLException {
        if (!configured()) throw new IllegalStateException("chưa cấu hình khóa API cho gợi ý AI (ADMIN: ANTHROPIC_API_KEY)");
        if (!"Y".equalsIgnoreCase(GovernanceService.setting("AI_SUGGEST", "N"))) throw new IllegalStateException("ADMIN chưa bật gợi ý AI (Quản trị > Chính sách)");
        quota(user);
        StringBuilder meta = new StringBuilder();
        String kind = "Bảng";
        try (PreparedStatement ps = c.prepareStatement("SELECT ASSET_TYPE, DISPLAY_NAME, SOURCE_SYSTEM, SOURCE_SCHEMA, SOURCE_OBJECT, DESCRIPTION, DESCRIPTION_HINT,"
                + " DOMAIN_NAME FROM VW_DG_ASSET_SCORECARD WHERE ASSET_FQN = ?")) {
            ps.setString(1, fqn);
            try (ResultSet rs = ps.executeQuery()) {
                if (!rs.next()) throw new IllegalArgumentException("không tìm thấy tài sản " + fqn);
                kind = "VIEW".equals(rs.getString(1)) ? "View" : "Bảng";
                meta.append("Loại: ").append(kind).append('\n').append("Tên kỹ thuật: ").append(fqn).append('\n');
                line(meta, "Tên nghiệp vụ", rs.getString(2));
                line(meta, "Hệ thống nguồn", join(rs.getString(3), rs.getString(4), rs.getString(5)));
                line(meta, "Miền dữ liệu", rs.getString(8));
                line(meta, "Mô tả hiện có", rs.getString(6));
                line(meta, "Ghi chú trong sổ đăng ký cũ", clip(rs.getString(7), 1500));
            }
        }
        List<String> cols = new ArrayList<>();
        try (PreparedStatement ps = c.prepareStatement("SELECT COLUMN_NAME, MAX(COLUMN_DESC) FROM DICT_COLUMNS001 WHERE UPPER(TARGET_TABLE) = ? GROUP BY COLUMN_NAME"
                + " UNION SELECT FIELD_CODE, MAX(FIELD_DESC) FROM ALLTB_DEF_ALLTABLES001 WHERE TABLE_CODE = ? GROUP BY FIELD_CODE")) {
            ps.setString(1, fqn);
            ps.setString(2, fqn);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next() && cols.size() < 120) {
                    String d = rs.getString(2);
                    cols.add(rs.getString(1) + (d == null || d.trim().isEmpty() ? "" : ": " + clip(d.trim(), 160)));
                }
            }
        }
        if (cols.isEmpty()) {
            try (PreparedStatement ps = c.prepareStatement("SELECT COLUMN_NAME FROM USER_TAB_COLUMNS WHERE TABLE_NAME = ? ORDER BY COLUMN_ID")) {
                ps.setString(1, fqn);
                try (ResultSet rs = ps.executeQuery()) {
                    while (rs.next() && cols.size() < 120) cols.add(rs.getString(1));
                }
            }
        }
        meta.append("Các cột (").append(cols.size()).append("):\n");
        for (String col : cols) meta.append("- ").append(col).append('\n');
        String system = "Bạn là chuyên viên quản trị dữ liệu của một doanh nghiệp viễn thông Việt Nam. Từ siêu dữ liệu của một "
                + kind.toLowerCase() + " dữ liệu, hãy viết mô tả nghiệp vụ bằng tiếng Việt cho danh mục dữ liệu: 2 đến 3 câu, nói bảng chứa "
                + "thông tin gì, về đối tượng nào, dùng cho việc gì. Chỉ dựa vào siêu dữ liệu được cung cấp; không bịa số liệu, tên đơn vị hay "
                + "mục đích không có căn cứ; nếu siêu dữ liệu không đủ, viết thận trọng (\"có vẻ\", \"theo tên cột\"). Không lặp lại nguyên "
                + "tên kỹ thuật, không dùng định dạng markdown, không thêm lời chào. Chỉ trả về đoạn mô tả.";
        MessageCreateParams params = MessageCreateParams.builder()
                .model(model())
                .maxTokens(16000L)
                .system(system)
                .outputConfig(BetaOutputConfig.builder().effort(BetaOutputConfig.Effort.LOW).build())
                .addBeta("server-side-fallback-2026-07-01")
                .fallbacks(BetaFallbacksParam.ofDefault())
                .addUserMessage(meta.toString())
                .build();
        long t0 = System.currentTimeMillis();
        BetaMessage msg = client().beta().messages().create(params);
        if (msg.stopReason().map(BetaStopReason.REFUSAL::equals).orElse(false)) {
            throw new IllegalStateException("mô hình AI không viết gợi ý cho tài sản này");
        }
        StringBuilder text = new StringBuilder();
        msg.content().forEach(b -> b.text().ifPresent(t -> text.append(t.text())));
        String d = text.toString().trim();
        if (d.isEmpty()) throw new IllegalStateException("mô hình AI không trả về nội dung");
        LOGGER.info("ai: description draft for {} by {} ({} ms, model {})", fqn, user, System.currentTimeMillis() - t0, msg.model());
        return new JSONObject().put("description", clip(d, 2000)).put("model", String.valueOf(msg.model().asString()))
                .put("source", "AI (" + msg.model().asString() + ") từ tên bảng, hệ thống nguồn và " + cols.size() + " cột; không gửi dữ liệu thật");
    }

    private static void line(StringBuilder b, String k, String v) {
        if (v != null && !v.trim().isEmpty()) b.append(k).append(": ").append(v.trim()).append('\n');
    }

    private static String join(String... parts) {
        StringBuilder b = new StringBuilder();
        for (String p : parts) if (p != null && !p.trim().isEmpty()) b.append(b.length() > 0 ? "." : "").append(p.trim());
        return b.toString();
    }

    private static String clip(String s, int n) {
        if (s == null) return "";
        return s.length() <= n ? s : s.substring(0, n) + "…";
    }
}
