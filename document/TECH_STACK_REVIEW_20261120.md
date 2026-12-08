# Rà soát tech-stack DataGov, 20/11/2026

Nguyên tắc đánh giá: **phù hợp với quy mô thật** (1 máy chủ Windows, Oracle chạy cùng máy, ~150 người dùng, vài trăm
truy vấn/ngày, kiểm thử tải chịu ~17 truy vấn/giây với phản hồi trung bình 450 KB). Chỉ nâng cấp khi có lý do cụ thể
(lỗ hổng, hết hỗ trợ, hiệu năng đo được). Không chạy theo xu hướng nếu không giải quyết được vấn đề thật.

## 1. Bảng tổng hợp

| Thành phần | Trước 20/11 | Hiện tại | Tình trạng hỗ trợ | Kết luận |
|---|---|---|---|---|
| **Oracle Database** | 19c **19.3.0.0** (bản gốc 2019, 0 bản vá) | như cũ | 19c là bản dài hạn, nhưng chỉ an toàn khi áp Release Update theo quý | **Ưu tiên cao nhất:** áp RU 19c mới nhất (có backup trước, đã có từ 20/11) |
| Hệ điều hành | Windows Server 2019 | như cũ | hỗ trợ mở rộng tới 01/2029 | Giữ; thay khi đổi phần cứng |
| Java runtime | Temurin 17.0.14 | **Temurin 25.0.5 LTS** | LTS mới nhất | Xong |
| Thư viện Java | lettuce 2.3.3 (2013), POI 4.1.2, ojdbc 23.7, mysql-connector 8.0.33, HikariCP 6.2.1 | lettuce 7.9, POI 5.5.1, ojdbc 23.26.4, mysql-connector 8.4.0 LTS, HikariCP 6.3.3 | bản ổn định mới nhất cùng nhánh / LTS | Xong (POI 6.0, log4j 3 chưa nâng: vừa ra, chưa cần) |
| Build Java | vá jar bằng `jar uf`, không có Maven | Maven 3.9.16, `mvn -B package` ra đúng jar triển khai | | Xong |
| Node.js | 22.15.0 | **24.22.3 LTS** | LTS tới 04/2028 | Xong (26 là Active LTS, chưa cần) |
| Gói npm | express 4.17.1, redis 3.1.2, 20 lỗ hổng (1 critical) | express 4.22.3, ioredis 5.11.1, socket.io 4.8.4, xlsx 0.20.3..., `npm audit` = **0** | | Xong. Express 5: chỉ khi sửa routing |
| Python (Studio, Lineage) | 3.13.3 | như cũ | 3.13 đang ở giai đoạn chỉ vá bảo mật | Nâng lên bản vá 3.13 mới nhất; 3.14 ở đợt bảo trì sau. Cập nhật `cryptography` (45 → 50), `certifi` trong venv313 |
| Redis | 5.0.14.1 bản Windows (dự án đã dừng), mở ra LAN | như cũ nhưng chỉ nghe 127.0.0.1, không MISCONF, buffer pub/sub đúng cỡ | không còn bảo trì | **Giữ.** Dữ liệu nhỏ, chỉ dùng nội bộ máy. Khi chuyển sang Linux hoặc cần HA thì dùng Valkey |
| StarRocks | 4.1.8 | như cũ | nhánh 4.x hiện hành | Giữ |
| jQuery / jQuery UI / Bootstrap JS | 1.12.4 / 1.12.1 / 4.5.2 (có CVE XSS) | **3.7.1** (+Migrate) / **1.14.2** / 4.6.2 | | Xong. jQuery 4 chưa cần |
| Bootstrap CSS | 4.x | như cũ | Bootstrap 4 hết hỗ trợ từ 01/2023 | Chuyển sang 5 cùng đợt làm lại App Shell (thay đổi lớn, không làm riêng) |
| Tabulator | 5.5.0 | như cũ | 6.7.1 là bản hiện hành | Nâng cùng lúc với phân trang phía server (có breaking change ở phần chọn dòng) |
| Biểu đồ | Plotly 2.5 (3,6 MB) + Chart.js 3.7 + ApexCharts 3.35 + d3 v4 | như cũ | đều cũ 2–4 major | **Gộp còn 1–2 thư viện** và chỉ nạp khi mở tab biểu đồ: giảm vài MB tải ban đầu |
| Ngày giờ | moment 2.29 + luxon | như cũ | moment ở chế độ bảo trì | Bỏ dần moment, dùng luxon |
| SheetJS phía trình duyệt | 0.18.5 | như cũ | 0.20.3 (máy chủ đã nâng) | Đồng bộ lên 0.20.3 |
| Trình soạn SQL | CodeMirror 5 | như cũ | CodeMirror 6 là bản hiện hành | Giữ (SQL Studio mới đã tách riêng) |
| Vận hành | 7 file .bat, cửa sổ console, Java FLUSHALL Redis | `datagov.cmd`, watchdog, log tập trung, staging cô lập, e2e tự động | | Xong |
| Backup Oracle | **không có** | RMAN nén hằng tuần + kiểm tra toàn vẹn (`ops\backup`) | | Xong phần cài đặt; cần nơi lưu ngoài máy |

## 2. Xu hướng đã cân nhắc và **không** áp dụng (không phù hợp quy mô)

| Xu hướng | Vì sao không |
|---|---|
| Kubernetes / Docker / microservices | Một máy chủ Windows, Oracle chạy cùng máy, 150 người dùng: thêm tầng vận hành mà không giải quyết vấn đề nào đang có |
| Kafka / event streaming thay Redis pub/sub | Redis pub/sub đủ cho lưu lượng gấp 100 lần hiện tại; sự cố trước đây do cấu hình, không do công nghệ |
| Thay Redis bằng Garnet/Valkey ngay | Không có lợi ích đo được khi Redis chỉ chạy nội bộ và chứa ~20 MB |
| Viết lại FE bằng React/Angular/Vue | Hơn 1 MB JS nghiệp vụ dựa vào DOM ID; viết lại tốn hàng tháng. Hiện đại hóa từng phần (theme, Ctrl+K, nạp lười) hiệu quả hơn |
| Spring Boot, Virtual Threads, "fast-path JDBC" | Nút thắt thật là PL/SQL ghi log debug (đã sửa: nhanh hơn 3–5 lần). Fast-path phải viết lại cả bộ lọc USERCODE trong PL/SQL, rủi ro bảo mật |
| GraphQL, SSR, OpenTelemetry/Prometheus/Grafana | Quá nặng so với nhu cầu; `datagov status` + log + `TB_PROC_LOG` đã đủ để quan sát |
| Oracle 26ai (23ai) ngay bây giờ | Nâng major DB là dự án riêng. Trước mắt áp RU cho 19c, lên kế hoạch nâng major khi 19c gần hết hỗ trợ |

## 3. Xu hướng **nên** áp dụng dần (phù hợp, chi phí thấp)

1. **Phân trang phía server cho bảng lớn.** Hiện mỗi lần mở bảng tải tới 10.000 dòng rồi chỉ hiện 20. Đây là đòn bẩy
   hiệu năng và chịu tải lớn nhất còn lại (payload giảm hàng trăm lần). Đi kèm nâng Tabulator 6.
2. **Nạp lười (lazy-load) thư viện nặng** (Plotly, ApexCharts, d3, CodeMirror) chỉ khi mở tab cần dùng; gộp thư viện biểu đồ.
3. **CI nhẹ trên Bitbucket Pipelines:** `mvn -B package`, `npm ci` + `npm audit`, chạy `ops\e2e\java\UpgradeCheck`. Mỗi
   lần merge có jar dựng sẵn và cảnh báo lỗ hổng tự động.
4. **Đưa bí mật ra khỏi file cấu hình** (`ParamJdbc.properties` có token API dạng chữ thường) sang biến môi trường của
   dịch vụ.
5. **Vá định kỳ theo quý:** Oracle RU, Temurin/Node bản vá, `npm audit` / Maven, đi qua staging + e2e như quy trình hiện có.

## 4. Thứ tự đề xuất

1. Đưa backup ra ngoài máy (NAS/máy khác) → áp **Oracle 19c RU** mới nhất (cần cửa sổ bảo trì ~1–2 giờ).
2. Python bản vá 3.13 + cập nhật gói venv313 (qua staging).
3. Phân trang phía server + Tabulator 6 + nạp lười thư viện biểu đồ.
4. Bootstrap 5 / App Shell mới khi có thời gian thiết kế lại giao diện tổng thể.
