# 06 · Xử lý sự cố

## 1. Cách tiếp cận

1. `datagov status` — dịch vụ nào không `READY`? watchdog có chạy không?
2. `datagov logs supervisor -Tail 100` — dịch vụ có bị khởi động lại liên tục, có file `logs\<tên>.disabled` không?
3. `datagov logs <dịch vụ> -Tail 200` và `logs\<dịch vụ>.err.log` — lỗi cụ thể.
4. Log ứng dụng: Java `E:\TEMP\app_data_gov.log`, Node `E:\TEMP\LOG_NODEJS`.
5. Kiểm tra phụ thuộc: Oracle (`lsnrctl status`), Redis (`redis-cli PING`), StarRocks (màn *Giám sát* hoặc SQL Workspace chạy `SELECT 1`).

Nguyên tắc: không dừng tiến trình bằng Task Manager (watchdog sẽ bật lại); dùng `datagov stop <tên>`. Trước khi dừng một
`python.exe` hay `java.exe`, xem dòng lệnh của nó — có thể là tiến trình của staging hoặc công cụ khác.

## 2. Triệu chứng thường gặp

### 2.1 Truy cập và đăng nhập

| Triệu chứng | Nguyên nhân thường gặp | Xử lý |
|---|---|---|
| Không mở được `http://<máy chủ>:8080` | `web` không chạy | `datagov status`; `datagov restart web`; xem `logs\web.err.log` |
| Báo sai tài khoản / mật khẩu dù đúng | Tài khoản không ở trạng thái `Enable` (`USER_STATUS` trống cũng bị từ chối); tài khoản vừa tạo chưa vào cache | Kiểm tra `SECTB_USER_DEF.USER_STATUS`; tài khoản mới vào cache sau ≤ 15 s |
| "Người dùng đang login ở máy khác và đang hoạt động" | Tài khoản đang có phiên hoạt động trong 5 phút gần nhất ở máy khác | Đăng xuất ở máy kia hoặc chờ 5 phút |
| Đang dùng thì bị đưa về trang đăng nhập "đang log vào máy khác" | Cùng tài khoản vừa đăng nhập ở máy khác | Mỗi tài khoản một phiên — không dùng chung tài khoản |
| Tự đăng xuất | 60 phút không thao tác | Đăng nhập lại |
| SSO quay về sai địa chỉ | `ServerName` / cổng trong `MainParams.js` không khớp địa chỉ người dùng truy cập | Sửa `ServerName`, `datagov restart web` |

### 2.2 Giao diện

| Triệu chứng | Nguyên nhân | Xử lý |
|---|---|---|
| Bấm một nút quản trị (lưu, duyệt…) mà không có phản hồi | Thao tác / tham số `DgGov` chưa có trong danh sách cho phép của `index.js` (sau khi triển khai tính năng mới); hoặc Java không chạy | Kiểm tra `redis-cli PUBSUB NUMSUB SubToDB` = 1; bổ sung danh sách cho phép rồi `datagov restart web` |
| Màn *Biến đổi dữ liệu / SQL Workspace / Giám sát* hiện "Cần đăng nhập DataGov" hoặc "Phiên làm việc đã hết hạn" | Vé phiên Studio mất (Redis bị xóa, đăng xuất ở tab khác) | Tải lại trang chính DataGov (F5) rồi mở lại màn hình |
| "Máy chủ không phản hồi khi mở màn hình Biến đổi dữ liệu" / nút **Thử kết nối lại** | `studio` hoặc `web` không chạy | `datagov status`; `datagov restart studio` |
| Màn Lineage / Bảo mật / Thu thập metadata báo lỗi tải | `studio` lỗi kết nối Oracle / StarRocks | Xem `logs\studio.err.log` |
| Không thấy menu được cấp | Vai trò chưa được bật menu; cache quyền | Kiểm tra *Vai trò & phân quyền*; thay đổi có hiệu lực ≤ 60 s (mở lại trang) |
| Trình duyệt vẫn chạy giao diện cũ sau khi cập nhật | Chưa tăng `?v=` của file JS / CSS | Tăng `?v=` trong `MainLogin.html`; người dùng tải lại trang |
| Xuất / nhập Excel .xlsx lỗi sau khi build Java mới | Jar build không dùng descriptor gộp `META-INF/services` | Build lại bằng `mvn -B package` với `src\assembly\jar-with-dependencies.xml` |

### 2.3 Phê duyệt

| Triệu chứng | Nguyên nhân | Xử lý |
|---|---|---|
| Đề xuất ở trạng thái **Lỗi áp dụng** | Dữ liệu bị người khác đổi sau khi tạo đề xuất, hoặc vi phạm ràng buộc của bảng | Mở chi tiết xem lỗi; gửi đề xuất mới trên dữ liệu hiện tại |
| Không duyệt được đề xuất của chính mình | Quy tắc maker – checker | Người duyệt khác (cùng nhóm duyệt) thực hiện |
| Không ai nhận được thông báo e-mail | `NOTIFY_EMAIL = N`, chưa khai báo `SMTP_*` | Xem [vấn đề đang mở](#4-các-vấn-đề-đang-mở); hiện chỉ có thông báo trong ứng dụng (chuông) |
| Cần sửa gấp khi không có người duyệt | — | ADMIN bật **chế độ khẩn cấp** (ghi lý do, ≤ 60 phút) ở *Chính sách duyệt & thông báo* |

### 2.4 Dịch vụ và hạ tầng

| Triệu chứng | Nguyên nhân | Xử lý |
|---|---|---|
| Có file `logs\<tên>.disabled`, dịch vụ không được bật lại | Chết 5 lần / 10 phút, hoặc ai đó `datagov stop <tên>` | Đọc `logs\<tên>.err.log`, sửa nguyên nhân, `datagov start <tên>` |
| Watchdog liên tục cố bật bản thứ hai của java / web | Dịch vụ chạy elevated, watchdog chạy quyền thường (không đọc được dòng lệnh) | Giữ bằng `logs\java.disabled` / `logs\web.disabled`; khởi động lại toàn bộ từ cùng một cửa sổ, hoặc `datagov install-autostart` |
| `PUBSUB NUMSUB SubToDB` = 2 | Có hai Java cùng chạy (ví dụ staging dùng nhầm Redis production) | Tìm `java.exe` có dòng lệnh khác thường; dừng bản thừa |
| studio log: `Service "DATAGOV" is not registered with the listener` | Oracle đang khởi động / dừng (đã gặp 01/12/2026 01:27–08:32) | `lsnrctl status`; chờ Oracle lên; studio tự kết nối lại. Nếu dịch vụ khác lỗi theo: `datagov restart java studio lineage` |
| Redis chết; máy chủ hết bộ nhớ ảo | Commit charge gần trần (Oracle SGA ~33 GB cùng máy) | Heap Java giới hạn 12 GB (mềm 6 GB); pagefile `E:\pagefile.sys` 16–32 GB; xem Task Manager → Commit |
| Redis trống sau khi khởi động lại | Mất `dump.rdb` | `index.js` tự phát hiện và nạp lại cache; người dùng đăng nhập lại; vé Studio cũ mất |
| `ORA-01000 maximum open cursors exceeded` | Rò con trỏ DBMS_SQL (đã sửa ngày 21/11 bằng `SQL\governance_20261120\06_fix_cursor_leak.sql`) | Nếu tái diễn: kiểm tra `PR_QUERY2FLDLST` / `PR_QUERY2FLDARR` còn bản đã sửa |
| DDL (`CREATE OR REPLACE VIEW`, `DROP`) treo | Khóa library cache bởi phiên Oracle mồ côi của tiến trình Python đã chết | Tìm trong `V$SESSION` (PROGRAM chứa `python`, PROCESS không còn tồn tại); dừng bằng `orakill VNPTDATA <spid>` (elevated, DBA) |

### 2.5 Dữ liệu, truy vấn, biến đổi

| Triệu chứng | Nguyên nhân | Xử lý |
|---|---|---|
| SQL Workspace: "chỉ chạy câu đọc dữ liệu" | Câu không phải SELECT / WITH, hoặc nhiều câu | Chỉ chạy một câu đọc; bỏ dấu `;` ở giữa |
| SQL Workspace: "Biến @@X@@ chưa được khai báo" | Biến chưa có trong *Tham số dùng chung* | Đề xuất thêm tham số |
| SQL Workspace: "Không được dùng hàm …" | Hàm đọc file / hệ thống ngoài (FILES, S3, HDFS…) bị cấm | Không hỗ trợ trong SQL Workspace |
| Truy vấn bị dừng do quá thời gian | Mặc định 60 s | Thêm điều kiện lọc, chọn ít cột; câu nặng nên làm thành model chạy theo lịch |
| Lượt nạp model FAIL với lý do chất lượng | `DQ_GATE = Y`, quy tắc mức Nghiêm trọng không đạt trên bảng tạm | Dữ liệu cũ được giữ; xem quy tắc trong *Chất lượng dữ liệu*, sửa dữ liệu / model hoặc quy tắc |
| Model bị bỏ qua `SOURCE_INCOMPLETE` | Bảng nguồn chưa đủ dữ liệu (đang ở chế độ mẫu, hoãn, lỗi) | *Giám sát → Luồng hằng ngày & Nguồn*: xem trạng thái bảng nguồn |
| Đồng bộ nguồn: trạng thái `DEFERRED` | Vượt hạn mức (dòng SingleStore, MB câu lệnh), trong khung giờ yên lặng, hoặc FE StarRocks không khỏe | Giữ nguyên dữ liệu cũ, không tự thử lại. Chạy lại ngoài khung giờ; không nâng giới hạn (mục 3.2) |
| Số liệu StarRocks lệch SingleStore | Luồng chạy song song khác nguồn từ khóa (`KEYWORD_GROUP_SOURCE`) hoặc khác dữ liệu nguồn | *Giám sát → Đối chiếu với SingleStore*: so số dòng và tổng cột số từng model |

## 3. Bài học từ các sự cố đã xảy ra

### 3.1 26/11/2026 10:05 — khởi động lại toàn bộ bị dừng giữa chừng
Lệnh `datagov restart` chạy elevated đã dừng mọi dịch vụ, rồi lúc bật lại gặp lỗi ghi `redis.out.log` (file còn bị tiến trình cũ
giữ) và lỗi thay jar → script dừng với mọi dịch vụ tắt (2 phút). **Đã sửa**: các bước này có try / catch, thay jar lỗi thì báo
ERROR và bật bằng jar hiện tại. **Bài học**: sau mọi lệnh restart, luôn chạy `datagov status`; không để `.new.jar` chờ sẵn.

### 3.2 27/11/2026 — StarRocks FE ngừng do đầy đĩa audit
Lượt nạp ban đầu của luồng đồng bộ nguồn đặt dữ liệu trực tiếp trong câu `INSERT` (24 MB / câu, tới 8 luồng × 3 bảng). FE ghi
toàn văn mọi câu lệnh vào `fe.audit.log` (khoảng 39 GB / ngày), đĩa các FE follower đầy, FE .124 chết lúc ~08:53; mọi DDL /
INSERT của cả cụm bị treo khoảng 5 giờ (SELECT vẫn chạy). Từ đó **bắt buộc**:
- Mỗi câu lệnh ≤ 2 MB, tối đa 2 luồng; hạn mức MB mỗi lượt `SOURCE_SYNC_SQL_MAX_MB` (512).
- Kiểm tra `SHOW FRONTENDS` trước lượt, trước mỗi bảng và mỗi 30 s; FE chết hoặc journal lệch > 5.000 → dừng ngay, không thử lại,
  bảng thật giữ nguyên (`DEFERRED`).
- **Không nâng các giới hạn này để chép đầy đủ.** Chép khối lượng lớn phải dùng Stream Load (cần mở máy này → CN :8040) hoặc để
  cụm tự kéo dữ liệu (Iceberg), và báo trước cho nhóm vận hành StarRocks.
- Không tạo lại các job lấy dữ liệu hằng ngày khi chưa có quyết định mới (quyết định ngày 27/11: chỉ lấy dữ liệu mẫu).

### 3.3 20/11/2026 — `npm install` xóa 134 gói
`package.json` khi đó chỉ khai báo 2 gói nên `npm install <gói>` gỡ mọi gói không khai báo. Đã khôi phục từ git và khai báo đủ
15 dependency. **Bài học**: luôn `npm install <gói>@<phiên bản> --save` rồi `npm ls --depth=0`.

### 3.4 19/11/2026 — Redis chết vì hết bộ nhớ ảo
Commit charge ~74 / 75,5 GB (Oracle SGA ~33 GB, JVM -Xmx28g, pagefile 10 GB). **Đã sửa**: JVM -Xms2g -Xmx12g (SoftMax 6 GB),
pagefile 16–32 GB trên E:, Redis ghi log ra file, Java không còn `FLUSHALL` khi khởi động.

### 3.5 21/11/2026 — ORA-01000 sau khoảng 300 truy vấn lưới
Thủ tục `PR_QUERY2FLDLST` / `PR_QUERY2FLDARR` để lại một con trỏ DBMS_SQL mỗi truy vấn. **Đã sửa** bằng
`06_fix_cursor_leak.sql` (rollback `95_`).

## 4. Các vấn đề đang mở

Cập nhật ngày 01/12/2026, theo thứ tự ưu tiên.

| # | Vấn đề | Ảnh hưởng | Đề xuất xử lý |
|---|---|---|---|
| 1 | **Thu thập metadata (`HARVEST_LAKE`) lỗi `ORA-01858` mỗi ngày từ 27/11/2026** (lần thành công cuối 26/11). Nguyên nhân trong log: `dg\harvest.py` dòng 107, câu `UPDATE DG_HARVEST_TABLE SET STATUS='DROPPED', CHANGED_AT = :2 … WHERE TABLE_NAME = :1` truyền `[tên bảng, thời điểm]`; Oracle gán bind theo vị trí xuất hiện nên tên bảng bị đưa vào cột ngày. Lỗi chỉ xảy ra khi có bảng đã bị xóa khỏi kho (từ 27/11) | Trang *Thu thập metadata* không cập nhật bảng mới / đổi cấu trúc / đã xóa | Đổi thứ tự tham số thành `[[now, t] for t in gone]` (hoặc dùng bind có tên), `datagov restart studio`, bấm **Chạy ngay** ở *Thu thập metadata* |
| 2 | **Backup Oracle hằng tuần chưa đăng ký**: chỉ có một bản RMAN thủ công ngày 20/11/2026 (`E:\DATAGOV_BACKUP\rman`) | Không có bản sao lưu mới; backup nằm cùng máy | Chạy (elevated) `ops\backup\install-backup-task.ps1`; chép `E:\DATAGOV_BACKUP` sang máy / NAS khác (xem [Sao lưu §2](07-sao-luu-phuc-hoi.md)) |
| 3 | **Tải tài liệu không giới hạn vai trò**: `/downloadDocument` trong `index.js` đang tắt kiểm tra ADMIN, mọi người dùng đã đăng nhập tải được mọi file trong `C:\gov_document` (đã chặn path traversal) | Lộ tài liệu cho người không có quyền | Bật lại kiểm tra vai trò (hoặc kiểm tra quyền theo tài liệu), `datagov restart web` |
| 4 | **Chưa có kênh thông báo ngoài ứng dụng**: `NOTIFY_EMAIL = N`, không có khóa `SMTP_*`, `TEAMS_WEBHOOK` trống | Người duyệt chỉ biết việc khi mở DataGov | Khai báo SMTP (mật khẩu ứng dụng) hoặc webhook Teams ở *Chính sách duyệt & thông báo*; bấm **Gửi thư thử cho tôi** |
| 5 | Chặn xuất bản theo chất lượng (`DQ_GATE`) chỉ áp cho model chạy bằng Python; view CalcMap do executor Java nạp chưa có cổng này | Dữ liệu CalcMap kém chất lượng vẫn có thể được công bố | Đưa cổng chất lượng vào executor Java khi chuyển các view này sang model |
| 6 | Luồng biến đổi hằng ngày không có lịch (quyết định 27/11: chỉ lấy dữ liệu mẫu); 156 / 268 bảng nguồn chưa có lần đồng bộ nào | Bảng báo cáo trên StarRocks không được làm mới tự động | Khi cần chạy thật: kiểm tra `DG_PIPELINE_RUN` và trạng thái `DG_SOURCE_SYNC`, giải quyết đường chép dữ liệu lớn (Stream Load / Iceberg) với nhóm StarRocks, rồi mới bật lịch |
| 7 | Máy quét DLCN mới phủ một phần nhỏ bảng; khoảng 2.567 cột DLCN chờ steward xác nhận (26/11) | Cột chưa xác nhận vẫn bị che (an toàn) nhưng báo cáo tuân thủ chưa đầy đủ | Mở rộng quét; steward xác nhận theo kế hoạch |
| 8 | Hướng dẫn trong ứng dụng có hai chỗ lệch với giao diện: (a) SQL Workspace ghi "chọn máy StarRocks / Oracle" — thực tế "Oracle" là **cú pháp** được biên dịch sang StarRocks, mọi câu đều chạy trên StarRocks; (b) Bảo mật & DLCN ghi "sửa lọc dòng (RLS) là đề xuất" — tab RLS hiện chỉ xem | Người dùng hiểu nhầm | Sửa mục `sqlws` và `security` trong `public\js\main\dg-ws-help-content.js`, chạy `node ops\docs\gen_huong_dan.js` |
