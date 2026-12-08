# 07 · Sao lưu và phục hồi

## 1. Cần bảo vệ những gì

| Thành phần | Mức quan trọng | Đang được bảo vệ bằng | Ghi chú |
|---|---|---|---|
| CSDL Oracle `VNPTDATA` (PDB `DATAGOV`) — metadata, phân quyền, phê duyệt, quy tắc, model | **Rất cao** | RMAN (`ops\backup\oracle-backup.ps1`) + ARCHIVELOG | Lịch hằng tuần **chưa đăng ký** (xem §2.3) |
| Tài liệu và tệp người dùng tải lên: `C:\gov_document`, `C:\UPLOAD` | Cao | — | Chưa có cơ chế sao lưu; đưa vào chính sách sao lưu file của máy chủ |
| File cấu hình chứa bí mật: `java\ParamJdbc.properties`, `service\Ora2SrCompiler\ora2sr.ini`, `.studio_internal_key`, `service\PubSubLineage\.env`, `MainParams.js` | Cao | — (không commit) | Lưu bản sao mã hóa ở nơi an toàn ngoài máy chủ |
| Mã nguồn | Cao | Git, Bitbucket | Commit và đẩy sau mỗi đợt thay đổi |
| Jar Java | Trung bình | `backup\jars\` (supervisor tự cất khi deploy) | Giữ 3 bản gần nhất |
| Redis (`C:\Redis\dump.rdb`) | Thấp | Snapshot của Redis | Chỉ là cache + phiên, tự dựng lại |
| Dữ liệu trên StarRocks / Iceberg | Do nhóm StarRocks quản lý | Cơ chế của cụm | Bảng model dựng lại được bằng cách chạy lại model; bảng lịch sử (`*_HIST`) cần nguồn gốc riêng |
| File đã dọn khỏi repo ngày 25/11/2026 | Thấp | `E:\DATAGOV_ARCHIVE\app_datagov_cleanup_20261125\` | `manifest.csv` ghi lý do; `restore.ps1` khôi phục |

## 2. Backup Oracle bằng RMAN

### 2.1 Script làm gì
`ops\backup\oracle-backup.ps1` (chạy với quyền có thể dùng `rman target /`):
1. `BACKUP AS COMPRESSED BACKUPSET DATABASE` — 2 kênh, giới hạn tốc độ đọc 80 MB/s mỗi kênh để production vẫn chạy.
2. `ALTER SYSTEM ARCHIVE LOG CURRENT` và backup archivelog 3 giờ gần nhất → bản backup khôi phục được.
3. Backup control file và spfile.
4. `RESTORE DATABASE VALIDATE` — đọc và kiểm tra mọi mảnh backup (không khôi phục thật).
5. Xóa bản backup cũ hơn 15 ngày (`-KeepDays`). Archivelog do tác vụ `DATAGOV_Oracle_ArchivelogRetention` (07:30 hằng ngày) giữ 7 ngày.

Kết quả: `E:\DATAGOV_BACKUP\rman\`; tóm tắt mỗi lần một dòng trong `logs\oracle-backup.log`, log RMAN đầy đủ ở
`logs\oracle-backup-<thời điểm>.log`. Bản ngày 20/11/2026: 27 phút, 6,4 GB, 0 lỗi.

### 2.2 Chạy tay
```
powershell -ExecutionPolicy Bypass -File C:\app_datagov\ops\backup\oracle-backup.ps1
                                              [-Dest E:\DATAGOV_BACKUP\rman] [-KeepDays 15] [-RatePerChannel 80M] [-SkipValidate]
```

### 2.3 Đặt lịch hằng tuần (làm một lần, elevated)
```
powershell -ExecutionPolicy Bypass -File C:\app_datagov\ops\backup\install-backup-task.ps1
```
Tạo tác vụ `DataGov Oracle Backup` chạy Chủ nhật 01:00 dưới SYSTEM, tối đa 6 giờ. Kiểm tra: `Get-ScheduledTask 'DataGov Oracle Backup'`
(cửa sổ elevated) và dòng mới trong `logs\oracle-backup.log` sau Chủ nhật.

### 2.4 Đưa backup ra khỏi máy
Backup nằm **cùng máy** với CSDL: bảo vệ trước thao tác nhầm / hỏng dữ liệu, **không** bảo vệ khi mất máy. Sau mỗi lần backup,
chép `E:\DATAGOV_BACKUP\rman\` (các file `*.bkp`, `ctl_*`, `spf_*`) sang máy chủ / NAS khác, giữ ít nhất 2 bản gần nhất.

## 3. Phục hồi

### 3.1 Java — quay về jar trước
```
copy C:\app_datagov\backup\jars\datagov-2.0.0-jar-with-dependencies.<thời điểm>.jar ^
     C:\app_datagov\java\datagov-2.0.0-jar-with-dependencies.new.jar
datagov restart java
```

### 3.2 Node, giao diện, Python — quay về bản trước
- Có commit: `git -c safe.directory=C:/app_datagov checkout <commit> -- <đường dẫn>`; hoặc chép từ `backup\<đợt>\`
  (ví dụ `backup\fe_20261125_v4\` là giao diện trước v4).
- Sau đó: `datagov restart web` (Node) / `datagov restart studio` (Python); giao diện: tăng `?v=`.

### 3.3 Thay đổi CSDL theo đợt
Chạy script rollback của đợt, **theo thứ tự ngược** (ví dụ đợt 25/11: `99_` rồi `98_`, `97_`, `96_`). Các đợt hiệu năng:
`deploy_perf.py rollback`, `deploy_idx.py rollback`.

### 3.4 Dữ liệu quản trị bị sửa nhầm qua giao diện
Mọi thay đổi qua phê duyệt lưu trạng thái trước (`PRE_PAYLOAD_JSON`) và diff trong `DICT_CHANGE_REQUEST`. Tra cứu ở
*Nhật ký kiểm toán* / *Phê duyệt → Lịch sử*, rồi gửi một đề xuất mới đưa giá trị về như cũ (cần người duyệt). Lưu khẩn cấp cũng
có diff để làm tương tự.

### 3.5 Redis mất dữ liệu
Không cần thao tác: `index.js` phát hiện cache trống và tự nạp lại; người dùng đăng nhập lại; vé phiên Studio cũ mất (tải lại trang).
Nếu Redis không khởi động: xem `C:\Redis\logs\redis.log`; có thể đổi tên `dump.rdb` hỏng rồi `datagov start redis`.

### 3.6 Khôi phục CSDL Oracle (DBA thực hiện)
Chỉ dùng khi CSDL hỏng không sửa được bằng cách khác. Trình tự tổng quát:
1. `datagov stop` (dừng mọi dịch vụ DataGov để không ghi thêm).
2. Dùng RMAN với backup trong `E:\DATAGOV_BACKUP\rman\`: khôi phục spfile / control file nếu mất, `RESTORE DATABASE`,
   `RECOVER DATABASE` (tới thời điểm mong muốn nếu cần), `ALTER DATABASE OPEN [RESETLOGS]`.
3. Mở PDB `DATAGOV`, kiểm tra listener có service `DATAGOV`.
4. `datagov start`, kiểm tra theo [Sổ tay §3](02-so-tay-van-hanh.md#3-kiểm-tra-sức-khỏe-nhanh--2-phút).
5. Thay đổi sau thời điểm khôi phục bị mất: đối chiếu với *Nhật ký kiểm toán* trước sự cố (nếu còn) để nhập lại.

Lưu ý: control file chỉ giữ 464 bản ghi archivelog (keep_time 7 ngày) — khôi phục dựa vào catalog trong control file của bản backup.
Thử khôi phục định kỳ (ví dụ mỗi quý) trên máy khác để chắc chắn bản backup dùng được.

### 3.7 Khôi phục file đã dọn khỏi repo (25/11/2026)
```
powershell -File E:\DATAGOV_ARCHIVE\app_datagov_cleanup_20261125\restore.ps1               (tất cả)
powershell -File E:\DATAGOV_ARCHIVE\app_datagov_cleanup_20261125\restore.ps1 -Only <đường dẫn>
```
