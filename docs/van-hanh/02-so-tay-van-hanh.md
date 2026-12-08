# 02 · Sổ tay vận hành hằng ngày

## 1. Một lệnh cho mọi thao tác

Mọi việc bật / tắt / theo dõi đi qua `C:\app_datagov\datagov.cmd` (gọi `ops\datagov.ps1`, đọc cấu hình `ops\services.psd1`).

| Lệnh | Tác dụng |
|---|---|
| `datagov status` | Trạng thái 7 dịch vụ: tầng, trạng thái (READY / running / stopped), PID, RAM, thời điểm bật, dung lượng log; và trạng thái watchdog |
| `datagov start` | Bật mọi dịch vụ theo tầng (redis → java, authorcache, globalstore, lineage, studio → web) + watchdog. ~20 s |
| `datagov start studio` | Bật một (hoặc vài) dịch vụ; xóa dấu "đã dừng tay" để watchdog theo dõi lại |
| `datagov stop` | Dừng tất cả. Redis được `SHUTDOWN SAVE` nên phiên và cache không mất |
| `datagov stop studio` | Dừng hẳn một dịch vụ; watchdog **không** bật lại cho tới khi `datagov start studio` |
| `datagov restart` | Dừng rồi bật lại tất cả (~25 s) |
| `datagov restart java web` | Khởi động lại một vài dịch vụ: `redis java authorcache globalstore lineage studio web` |
| `datagov logs web -Tail 200` | Xem 200 dòng cuối log của một dịch vụ |
| `datagov logs studio -Follow` | Theo dõi log trực tiếp (Ctrl+C để thoát) |
| `datagov logs supervisor` | Nhật ký bật / dừng / tự phục hồi của supervisor |
| `datagov install-autostart` **(elevated)** | Đăng ký tự bật toàn bộ khi khởi động lại máy; gỡ: `datagov uninstall-autostart` |

`RunServer_DATAGOV.bat` và `KillServer_DATAGOV.bat` vẫn còn cho thói quen cũ, chúng gọi `datagov start` / `datagov stop`.

Ví dụ kết quả `datagov status` khi hệ thống bình thường:

```
Service     Stage State PID   Mem MB Since       Log MB
redis           1 READY 33536     18 11-26 10:06      0
java            2 READY 3080     920 12-01 09:08    6.6
authorcache     2 READY 33568     65 11-27 09:28    5.5
globalstore     2 READY 35432     77 11-27 09:28    1.5
lineage         2 READY 31084    107 12-01 08:34      0
studio          2 READY 7488     469 12-01 09:06    3.9
web             3 READY 15904    125 12-01 09:06    0.9

watchdog: running (pid 28580)
```

## 2. Watchdog — tự phục hồi

- Cứ **10 giây** watchdog kiểm tra; dịch vụ nào chết thì bật lại và ghi vào `logs\supervisor.log`.
- Một dịch vụ chết **5 lần trong 10 phút** thì watchdog thôi thử và tạo `logs\<tên>.disabled`. Sửa nguyên nhân rồi
  chạy `datagov start <tên>`.
- Dịch vụ được nhận diện theo **dòng lệnh** của tiến trình, nên bản do ai đó bật bằng tay cũng được nhận, không bao giờ chạy trùng.
- Tiến trình được tạo qua WMI, chạy ẩn: đóng nhầm cửa sổ console không làm sập dịch vụ.

> **Quan trọng — cùng quyền**: dịch vụ và watchdog phải chạy cùng mức quyền. Nếu một dịch vụ được bật từ cửa sổ
> *Run as administrator* mà watchdog chạy quyền thường, watchdog không đọc được dòng lệnh của tiến trình đó, tưởng là đã chết
> và cứ 10 s cố bật bản thứ hai. Cách xử lý: tạm giữ bằng file `logs\<tên>.disabled`, rồi khởi động lại **toàn bộ** (kể cả
> watchdog) từ cùng một cửa sổ, hoặc dùng `datagov install-autostart` (chạy dưới SYSTEM). Hiện tại (01/12/2026) mọi dịch vụ
> và watchdog chạy quyền thường.

## 3. Kiểm tra sức khỏe nhanh (≈ 2 phút)

| # | Kiểm tra | Cách làm | Kết quả đúng |
|---|---|---|---|
| 1 | Dịch vụ | `datagov status` | 7 dòng `READY`, `watchdog: running` |
| 2 | Trang web | Mở `http://<máy chủ>:8080/` | Trang **Đăng nhập hệ thống** hiện ra |
| 3 | Đúng một Java | `C:\Redis\redis-cli.exe PUBSUB NUMSUB SubToDB` | `SubToDB` = **1** (0 = Java chưa sẵn sàng; 2 = có Java thừa) |
| 4 | Redis | `C:\Redis\redis-cli.exe PING` | `PONG` |
| 5 | Studio | `curl -s -o NUL -w "%{http_code}" http://127.0.0.1:8095/api/studio/health` | Có mã HTTP trả về (401 là bình thường khi gọi không kèm khóa nội bộ) |
| 6 | Oracle | `lsnrctl status` | Có service `DATAGOV` ở trạng thái READY |
| 7 | Lịch chạy | Giao diện → *Giám sát & lịch chạy* → tab **Lịch chạy** | Không có lịch nào ở trạng thái lỗi kéo dài |
| 8 | Log lỗi | `datagov logs studio -Tail 50`, `datagov logs java -Tail 50` | Không có lỗi lặp lại liên tục |

Mẹo: sau khi đăng nhập bằng tài khoản ADMIN, mở **Giám sát & lịch chạy** để xem lượt chạy lỗi và **Thu thập metadata** để
xem lần quét gần nhất.

## 4. Log ở đâu

| Thành phần | File | Ghi chú |
|---|---|---|
| Supervisor | `logs\supervisor.log` | Bật / dừng / tự phục hồi / thay jar |
| Mỗi dịch vụ | `logs\<dịch vụ>.out.log`, `logs\<dịch vụ>.err.log` | Xoay vòng khi > 20 MB (giữ 3 bản) mỗi lần dịch vụ khởi động |
| Java (đầy đủ) | `E:\TEMP\app_data_gov.log` | `logs\java.out.log` chỉ có WARN trở lên; thao tác DgGov ≥ 300 ms ghi `governance slow op` |
| Java GC | `logs\gc.log*` | 5 file × 20 MB |
| Node (ứng dụng) | `E:\TEMP\LOG_NODEJS` | Log nghiệp vụ của index.js |
| Studio (kiểm toán) | `service\Ora2SrCompiler\logs\studio_audit.jsonl` | Mỗi lần chạy thử, lưu, nạp, truy vấn |
| Lineage | `E:\TEMP\LOG_PubSubLineage\` | Theo `.env` |
| Redis | `C:\Redis\logs\redis.log` | |
| Backup Oracle | `logs\oracle-backup.log`, `logs\oracle-backup-<thời điểm>.log` | Tóm tắt + log RMAN |

## 5. Các tác vụ chạy tự động

| Tác vụ | Chạy ở | Lịch | Trạng thái 01/12/2026 |
|---|---|---|---|
| `HARVEST_LAKE` — thu thập metadata kho | studio (`DG_SCHEDULE`) | 05:30 hằng ngày | **Bật, nhưng lỗi ORA-01858 từ 27/11** — xem [Xử lý sự cố §4](06-xu-ly-su-co.md#4-các-vấn-đề-đang-mở) |
| `DQ_ALL_DAILY` — chạy mọi quy tắc chất lượng | studio (`DG_SCHEDULE`) | 07:00 hằng ngày | Tắt (bật ở *Chất lượng dữ liệu → Đặt lịch*) |
| Lịch riêng của từng model | studio (`DG_SQL_MODEL.CRON_EXPR`) | theo model | 0 model đang bật lịch |
| Luồng hằng ngày DD / BR_T1 / BR, đồng bộ nguồn | studio | — | Đã xóa theo quyết định 27/11/2026: chỉ chạy tay, nguồn lấy mẫu |
| Theo dõi thay đổi cache | java (`CacheChangeWatcher`) | mỗi 15 s | Chạy |
| Thông báo định kỳ / đồng bộ bảng cũ | java (`SchedulerEngine`, `SyncTableSchedulerEngine`) | theo bảng cấu hình | Chạy |
| Dọn archivelog Oracle | Task Scheduler `DATAGOV_Oracle_ArchivelogRetention` (SYSTEM) | 07:30 hằng ngày | Chạy (log ở `E:\Oracle\admin\maint\arch_retention_*.log`) |
| Backup Oracle (RMAN) | Task Scheduler `DataGov Oracle Backup` (SYSTEM) | Chủ nhật 01:00 | **Chưa đăng ký** — chỉ có một bản backup thủ công ngày 20/11 |

Xem mọi lịch trên giao diện: *Giám sát & lịch chạy → Lịch chạy*.

## 6. Việc định kỳ

### Hằng ngày (đầu giờ sáng)
1. `datagov status` — 7 dịch vụ READY, watchdog chạy.
2. *Giám sát & lịch chạy → Tổng quan*: lượt lỗi trong 24 giờ, nhóm nguyên nhân lỗi.
3. *Danh mục dữ liệu → Thu thập metadata*: lần quét 05:30 có thành công không, có bảng mới / đổi cấu trúc / đã xóa không.
4. *Phê duyệt*: không có đề xuất tồn quá lâu (thông báo cho người duyệt nếu cần).
5. Lướt `logs\supervisor.log`: có dịch vụ nào bị watchdog khởi động lại trong đêm không.

### Hằng tuần
1. Kiểm tra backup Oracle mới nhất (`logs\oracle-backup.log`, thư mục `E:\DATAGOV_BACKUP\rman`) và chép sang máy / NAS khác.
2. *Quản trị hệ thống → Nhật ký kiểm toán*: lưu khẩn cấp, truy cập ngoài quyền, truy vấn SQL bất thường.
3. *Quản trị hệ thống → Chính sách duyệt*: bảng "truy cập ngoài quyền" (DG_AUTHZ_LOG) — cấp thêm quyền nếu hợp lệ.
4. Dung lượng đĩa C: và E: (log, archivelog, backup).

### Hằng tháng
1. Rà tài khoản: khóa người đã nghỉ / chuyển công tác (*Quản trị hệ thống → Người dùng*).
2. Rà vai trò và menu (*Vai trò & phân quyền*), đặc biệt vai trò có mức Kỹ sư / Quản trị.
3. Rà chính sách che dữ liệu và các cột DLCN chờ steward xác nhận (*Bảo mật & DLCN*).
4. Dọn jar cũ trong `backup\jars\` (giữ 3 bản gần nhất).

## 7. Tác vụ thường gặp

### 7.1 Khởi động lại sau khi máy chủ reboot
- Nếu đã chạy `datagov install-autostart`: dịch vụ tự bật, Java / lineage / studio tự chờ Oracle mở cổng 1521.
- Nếu chưa: mở cửa sổ PowerShell (cùng mức quyền với lần chạy trước) và chạy `datagov start`.
- Kiểm tra theo mục 3. Nếu Oracle chưa lên (listener chưa có service DATAGOV), studio sẽ ghi lỗi "not registered with the
  listener" và tự kết nối lại khi Oracle sẵn sàng.

### 7.2 Nạp lại cache người dùng / quyền
Không cần làm gì: thay đổi qua giao diện được áp dụng dưới 1 s; sửa trực tiếp bằng Toad / DBeaver được nhận trong ≤ 15 s.
Trường hợp khẩn cấp: ADMIN bấm **Recache Redis** trên giao diện, hoặc `datagov restart web`.

### 7.3 Sinh mật khẩu
```
ops\tools\gen-password.cmd gov-user <mật khẩu>       mật khẩu đăng nhập DataGov (bcrypt) để ghi vào SECTB_USER_DEF
ops\tools\gen-password.cmd param-jdbc <chuỗi>        mã hóa user / password trong java\ParamJdbc.properties
```
Tài khoản mới, khóa / mở khóa, đổi vai trò: làm trên giao diện *Quản trị hệ thống → Người dùng* (là đề xuất, một ADMIN khác
duyệt). Tài khoản phải có `USER_STATUS = 'Enable'` mới đăng nhập được.

### 7.4 Dừng một dịch vụ để bảo trì
```
datagov stop studio          watchdog để yên
... bảo trì ...
datagov start studio
```
Dừng `studio` làm các màn *SQL Workspace, Biến đổi dữ liệu, Giám sát, Lineage, Bảo mật & DLCN, Thu thập metadata* báo lỗi
kết nối, các màn *Chất lượng* và *Tham số dùng chung* thiếu phần lịch chạy / giá trị hiện tại; các màn danh mục, phê duyệt,
quản trị vẫn chạy (đi qua Java). Dừng `java` làm gần như mọi màn hình dừng.

### 7.5 Chạy tay luồng biến đổi / đồng bộ nguồn
Giao diện → *Giám sát & lịch chạy → Luồng hằng ngày & Nguồn*: **Chạy ngay** từng luồng, **Đồng bộ nguồn** (lấy mẫu).
Cần mức Kỹ sư (DE) trở lên. Trước khi chạy, đọc [quy tắc ghi dữ liệu lên StarRocks](06-xu-ly-su-co.md#32-27112026--starrocks-fe-ngừng-do-đầy-đĩa-audit).

## 8. Liên hệ và phân công (điền theo đơn vị)

| Hạng mục | Người / nhóm phụ trách | Kênh liên hệ |
|---|---|---|
| Máy chủ ứng dụng + Oracle | | |
| Cụm StarRocks, MinIO | Nhóm vận hành StarRocks | |
| SingleStore | | |
| VNPT SSO | | |
| Quản trị DataGov (ADMIN) | | |
