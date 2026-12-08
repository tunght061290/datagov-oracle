# 04 · Cấu hình và tham số

> Tài liệu chỉ ghi **tên** khóa cấu hình. Không chép mật khẩu, khóa API, chuỗi kết nối có mật khẩu vào tài liệu, ticket hay chat.

## 1. File cấu hình

| File | Thuộc | Nội dung chính | Đổi xong thì |
|---|---|---|---|
| `ops\services.psd1` | Supervisor | Danh sách dịch vụ, tầng khởi động, exe / tham số (JVM), điều kiện sẵn sàng, chờ cổng Oracle, thay jar | `datagov restart <dịch vụ>` |
| `ops\staging\staging.psd1` | Staging | Như trên cho staging (Redis 6380, web 8081, Java không chạy lịch) | — |
| `MainParams.js` | web | `Port` (8080), trang `HtmlLogin` / `HtmlTable`, thư mục tải lên `UploadDir` (`C:/UPLOAD`), tài liệu `DocUploadDir` (`C:/gov_document`), `CasServer` (`https://id.vnpt.com.vn/cas`), `ServerName` (địa chỉ quay về sau SSO), `TimeOut`, `AuthTimeOut`, `AuthSecret` | `datagov restart web` |
| `java\ParamJdbc.properties` | java | Kết nối Oracle (`serverName`, `portNumber`, `ServiceName`, `username`, `Pwd` — đã mã hóa), pool Hikari (`hiraki.*`), SingleStore (`*_SS`), Redis (`RedisUrl`, `RedisPort`), giới hạn Excel / CSV / LOB, log, cầu nối studio (`ora2sr.studioUrl`, `ora2sr.timeoutSec`…), `cache.watch.intervalSec` (0 = tắt), e-mail `SMTP_*` (chưa khai báo) | `datagov restart java` |
| `service\Ora2SrCompiler\ora2sr.ini` (mẫu: `ora2sr.ini.example`) | studio | `[oracle]` dsn; `[starrocks]` FE, cổng 9030, DB `vnptraw_daily`; `[starrocks_ro]` tài khoản chỉ đọc `studio_ro`; `[singlestore]`; `[safety]` DB production / sandbox; `[catalog]` thư mục cache; `[studio]` DB sandbox, file khóa nội bộ, file kiểm toán; `[studio_roles]` ánh xạ vai trò → mức | `datagov restart studio` |
| `service\Ora2SrCompiler\.studio_internal_key` | studio, web, java | Khóa bí mật chung để studio tin header danh tính (tự tạo lần đầu) | restart cả `studio`, `web`, `java` nếu đổi |
| `service\PubSubLineage\.env` (mẫu: `.env.example`) | lineage | Kênh Redis vào / ra, kết nối Oracle, Redis, thư mục log | `datagov restart lineage` |
| `C:\Redis\redis.windows.conf` | redis | `bind 127.0.0.1`, `protected-mode yes`, `port 6379`, `logfile C:/Redis/logs/redis.log`, `save 900 1 / 300 10 / 60 10000`, `stop-writes-on-bgsave-error no` | `datagov restart redis` |

Mọi khóa của `ora2sr.ini` có thể ghi đè bằng biến môi trường `ORA2SR_<MỤC>_<KHÓA>` (ví dụ `ORA2SR_STARROCKS_PASSWORD`);
`ORA2SR_CONFIG` trỏ tới một file ini khác.

## 2. Biến môi trường

| Biến | Dùng bởi | Ý nghĩa |
|---|---|---|
| `DG_WEB_PORT` | web | Cổng web (staging: 8081) |
| `DG_REDIS_PORT` | Node | Cổng Redis (staging: 6380) |
| `DG_NODE_LOG_DIR` | Node | Thư mục log Node |
| `ORA2SR_DG_SCHEDULER=0` | studio | Tắt bộ lập lịch nội bộ của studio |
| `ORA2SR_STUDIO_INTERNAL_KEY` | studio | Khóa nội bộ (≥ 32 ký tự) thay cho file `.studio_internal_key` |
| `PYTHONUTF8=1` | Python | Đã đặt trong dòng lệnh dịch vụ |

Tiến trình dịch vụ được tạo qua WMI nên nhận biến môi trường của **người dùng trong registry**, không phải của cửa sổ đang mở:
biến cần cho dịch vụ phải đặt trong dòng lệnh (`services.psd1`, khóa `Env`) hoặc biến hệ thống.

## 3. Chính sách đang chạy — bảng `DG_SETTING`

Đổi bằng giao diện *Quản trị hệ thống → Chính sách duyệt & thông báo* (ADMIN) khi có ô tương ứng; hiệu lực ≤ 15 s.

| Khóa | Giá trị 01/12/2026 | Ý nghĩa |
|---|---|---|
| `DEFAULT_GATE` | `Y` | Mọi bảng có menu dạng TABLE cần phê duyệt khi lưu (trừ bảng có dòng `ENABLED=N` trong `DG_APPROVAL_GATE`) — hiện 109 bảng |
| `DEFAULT_CHECKERS` | `ADMIN,VNPT_ADMIN,VNPT_STEWARD` | Vai trò duyệt mặc định |
| `AUTHZ_MODE` | `ENFORCE` | Chặn ghi vào bảng ngoài menu của vai trò (từ 25/11/2026 ~22:00). `LOG` = chỉ ghi nhật ký `DG_AUTHZ_LOG` |
| `EMERGENCY_MAX_MINUTES` | `60` | Thời gian tối đa của chế độ khẩn cấp (ADMIN lưu trực tiếp, có ghi nhật ký) |
| `NOTIFY_EMAIL` | `N` | `Y` = gửi e-mail cho người duyệt / người đề xuất (cần `SMTP_*` trong `ParamJdbc.properties`) |
| `TEAMS_WEBHOOK` | (trống) | URL Incoming Webhook của kênh Microsoft Teams; trống = không gửi |
| `AI_SUGGEST` | `N` | Gợi ý mô tả bằng AI (cần khóa API trên máy chủ); gợi ý theo luật luôn chạy |
| `DQ_GATE` | (chưa có dòng = tắt) | `Y` = chặn xuất bản model khi quy tắc chất lượng mức Nghiêm trọng không đạt |
| `SOURCE_SYNC_MODE` | `SAMPLE` | Đồng bộ bảng nguồn chỉ lấy dữ liệu mẫu; để trống = dùng cơ chế riêng từng bảng (FULL / PARTITION / INCREMENTAL) |
| `SOURCE_SYNC_SAMPLE_ROWS` | `2000` | Số dòng mẫu mỗi bảng (bảng có cột kỳ: lấy kỳ mới nhất; cột ngày giờ: 30 ngày gần nhất) |
| `SOURCE_SYNC_QUIET_HOURS` | `00:25-03:15` | Khung giờ không bắt đầu chép từ SingleStore (luồng SingleStore đang chạy) |
| `SOURCE_SYNC_SQL_MAX_MB` | `512` | Hạn mức MB câu lệnh SQL mỗi lượt đồng bộ được gửi lên StarRocks — **không nâng** (xem sự cố 27/11) |
| `KEYWORD_GROUP_SOURCE` | `SS` | Nguồn nhóm từ khóa `@@` cho luồng hằng ngày: `SS` (bảng đồng bộ từ SingleStore) hoặc `ORACLE` |

## 4. Lịch — bảng `DG_SCHEDULE`

| Mã | Loại | Đích | Cron | Bật | Người nhận cảnh báo |
|---|---|---|---|---|---|
| `HARVEST_LAKE` | HARVEST | `vnptraw_daily` | `30 5 * * *` | Y | — |
| `DQ_ALL_DAILY` | DQ_ALL | — | `0 7 * * *` | N | `ADMIN,VNPT_STEWARD` |

Cron 5 trường (phút giờ ngày tháng thứ), hỗ trợ `*`, `N`, `*/N`, `a-b`, `a,b`; giờ của máy chủ (giờ Việt Nam). Lịch riêng của
từng model nằm ở `DG_SQL_MODEL.CRON_EXPR` + `SCHEDULE_ENABLED` (đặt trong màn Biến đổi dữ liệu).

## 5. Vai trò → mức dùng (SQL Workspace, Biến đổi dữ liệu, API nền tảng)

Mức mặc định theo vai trò (`studio_auth.py`, ghi đè được bằng `[studio_roles]` trong `ora2sr.ini`; ADMIN chọn lại mức của
từng vai trò ở *Vai trò & phân quyền*, trừ vai trò mức Quản trị):

| Mức | Vai trò mặc định |
|---|---|
| **Quản trị** (ADMIN) | `ADMIN`, `VNPT_ADMIN`, `SYSTEMOWNER` |
| **Kỹ sư dữ liệu** (DE) | `VNPT_DE`, `DE`, `VNPT_EXTRACTOR`, `VNPT_IT_JOB`, `VNPT_PARAM_ADMIN` |
| **Phân tích dữ liệu** (DA) | `VNPT_DA`, `DA`, `VNPT_DA_PARAM`, `VNPT_PARAM`, `VNPT_LEAD`, `VNPT_USE_EDITOR`, `VNPT_STEWARD`, `STEWARD_ADMIN`, `VNPT_CREATE_VIEW`, `VNPT_IT`, `ADMIN_BI` |
| **Chỉ xem** (VIEWER) | `VNPT_VIEWER`, `VNPT_VIEWER_BGD`, `VNPT_READ`, `RBVIEWER`, `RBADMIN` và mọi vai trò không có trong danh sách |

Quyền theo mức (mức cao có mọi quyền của mức thấp hơn):

| Quyền | Mức tối thiểu |
|---|---|
| Xem model, catalog, biến, DAG, phả hệ, kiểm tra cú pháp, lịch sử chạy | Chỉ xem |
| Chạy thử (xem dữ liệu thật), chạy SQL Workspace, xuất CSV, lưu model của mình, tạo biến | Phân tích |
| Lưu mọi model (kể cả model production, của người khác), nạp dữ liệu, chạy DAG, lập lịch, chốt biến, nạp lại catalog | Kỹ sư |
| Chạy toàn bộ kho (DAG không lọc), ghi bảng CalcMap cũ | Quản trị |

Menu mặc định theo mức (khi vai trò chưa có dòng `MODULE` trong `DG_ROLE_ACCESS`): *Danh mục, Lineage, Chất lượng, Giám sát*
từ mức Chỉ xem; *Bảo mật & DLCN, SQL Workspace, Biến đổi dữ liệu, Tham số dùng chung* từ mức Phân tích. *Trang chủ* và *Phê duyệt*
luôn có. Vai trò mức Quản trị thấy mọi menu. Steward mặc định: `VNPT_STEWARD`, `STEWARD_ADMIN` (và mọi ADMIN).

## 6. Chính sách che dữ liệu — bảng `DG_MASK_POLICY`

| Mã | Áp cho loại DLCN | Cách che | Ví dụ | Vai trò thấy rõ |
|---|---|---|---|---|
| `PHONE` | phone_number | Giữ 3 số cuối | 0912345678 → •••••••678 | ADMIN |
| `ID_NUMBER` | CCCD, hộ chiếu, MST | Giữ 4 số cuối | 001203004567 → ••••••••4567 | ADMIN |
| `PERSON_NAME` | họ tên | Chữ cái đầu | Nguyễn Văn An → N. V. A. | ADMIN |
| `ADDRESS` | địa chỉ, vị trí | Che toàn bộ | •••••• | ADMIN |
| `BIRTH_DATE` | ngày sinh / mất | Chỉ giữ năm | 1990-05-17 → 1990 | ADMIN |
| `EMAIL` | email | Ký tự đầu + tên miền | an.nguyen@vnpt.vn → a•••@vnpt.vn | ADMIN |
| `SENSITIVE_ATTR` | giới tính, quốc tịch, tôn giáo, ảnh | Che toàn bộ | | ADMIN |
| `DEFAULT_PII` | mọi DLCN khác | Che toàn bộ | | ADMIN |

Sửa chính sách che là đề xuất, một ADMIN khác duyệt (cổng duyệt ADMIN trên `DG_MASK_POLICY`).

## 7. Giới hạn hệ thống

| Hạng mục | Giới hạn |
|---|---|
| SQL Workspace | 1 câu đọc / lần; tối đa 1.000 dòng trên màn hình (chọn 100 / 200 / 500 / 1.000), 50.000 dòng khi xuất CSV; thời gian chờ mặc định 60 s (5–300 s); câu SQL ≤ 200.000 ký tự; cấm hàm đọc file / hệ thống ngoài (FILES, S3, HDFS…) |
| Chạy thử model (Biến đổi dữ liệu) | Tối đa 200 dòng, chỉ đọc, DLCN bị che |
| Đề xuất sửa dữ liệu bảng | ≤ 200 dòng sửa + 200 dòng thêm + 200 dòng xóa mỗi đề xuất |
| Đề xuất sửa cột hàng loạt | ≤ 500 cột mỗi đề xuất |
| Gắn tier / thẻ hàng loạt | ≤ 200 tài sản mỗi đề xuất |
| Chạy quy tắc chất lượng | Tối đa 2 lượt chạy đồng thời, 180 s mỗi câu |
| Chế độ khẩn cấp | ≤ `EMERGENCY_MAX_MINUTES` (60 phút) |
| Bảng lớn trong lưới | > 10.000 dòng: phân khối "dòng trước / tiếp" trên máy chủ, tổng số dòng thật |
| Phiên đăng nhập | 1 phiên / tài khoản; tự đăng xuất sau 60 phút không thao tác |
| Đồng bộ nguồn SingleStore → StarRocks | ≤ 2 MB / câu lệnh, ≤ 2 luồng, `SOURCE_SYNC_SQL_MAX_MB` / lượt, kiểm tra FE trước và trong khi chép |
