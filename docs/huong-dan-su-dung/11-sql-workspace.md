# 11 · SQL Workspace

> **Menu**: Khai thác & Vận hành › SQL Workspace · **Ai dùng**: vai trò có menu SQL Workspace và mức dùng từ **Phân tích** trở lên
> (mức Chỉ xem mở được màn hình nhưng không chạy được truy vấn)

![SQL Workspace](../images/sql-workspace.png)

## Mục đích
Viết và chạy nhanh câu truy vấn **chỉ đọc** trên kho dữ liệu StarRocks (`vnptraw_daily`): xem nhanh, phân tích, đối chiếu số liệu. Kết quả tự
che dữ liệu cá nhân theo chính sách; lưu câu hay dùng; xuất CSV / Excel; chuyển câu truy vấn thành model chạy hằng ngày.

## Bố cục

| Vùng | Nội dung |
|---|---|
| **Câu truy vấn của tôi** (trái, trên) | Câu đã lưu (của bạn và câu được chia sẻ), ô tìm; nút **＋** mở tab truy vấn mới (Alt+N) |
| **Kho dữ liệu** (trái, dưới) | Tên kho và số bảng; ô **Lọc bảng hoặc cột…**; cây bảng **nhóm theo hệ thống** (tiền tố tên: DM, ONEBSS, RPT, VW, BI, HRM, CCBS…) kèm số bảng; mở bảng để xem cột và kiểu. Bấm tên để **chèn** vào câu SQL, **▶** xem nhanh 100 dòng, **🔒** = cột được che; **⟳** tải lại danh sách |
| **Thanh công cụ** | **▶ Chạy** (Ctrl+Enter; nếu đang bôi đen chỉ chạy phần bôi đen) · cú pháp **StarRocks / Oracle** · **Tối đa** 100 / 200 / 500 / 1.000 dòng · **Định dạng** (Shift+Alt+F) · **Lưu** (Ctrl+S) · **Xuất CSV** · **Xuất Excel** · **Chuyển thành model →** · **?** |
| **Trình soạn** | Nhiều tab; tô màu cú pháp; gợi ý tên bảng / cột / biến `@@` khi gõ |
| **Kết quả** (dưới) | Tab **Kết quả** (số dòng) và **Lịch sử chạy**; ô **Lọc trong kết quả**; số dòng · thời gian chạy; cột bị che có biểu tượng khóa |

### Hai cú pháp — cùng chạy trên StarRocks
- **StarRocks**: chạy đúng câu bạn viết (cú pháp kiểu MySQL).
- **Oracle**: bạn viết theo cú pháp Oracle (`NVL`, `DECODE`, `TO_CHAR`, `SYSDATE`…), hệ thống **tự biên dịch sang StarRocks** như màn
  Biến đổi dữ liệu rồi chạy trên kho. Không truy vấn trực tiếp CSDL Oracle.

## Thao tác

### Chạy một truy vấn
1. Lọc tìm bảng ở cây *Kho dữ liệu*, bấm tên bảng để chèn vào trình soạn (hoặc **▶** để xem nhanh 100 dòng).
2. Viết câu `SELECT` (hoặc `WITH … SELECT`); dùng biến dùng chung bằng `@@TÊN@@` (gõ `@@` để chọn).
3. Chọn số dòng tối đa, nhấn **Ctrl + Enter**.
4. Lọc trong kết quả bằng ô *Lọc trong kết quả…*.

### Lưu và chia sẻ
1. **Lưu** (Ctrl+S): đặt *Tên*, *Ghi chú* (không bắt buộc); tích **Chia sẻ cho mọi người dùng DataGov (chỉ đọc)** nếu muốn người khác dùng lại.
2. Câu đã lưu hiện ở *Câu truy vấn của tôi*; bấm để mở lại trong tab mới.

### Xuất kết quả
- **Xuất CSV**: chạy lại câu và xuất **toàn bộ** kết quả, tối đa 50.000 dòng, mã hóa UTF-8 (mở được bằng Excel), cột DLCN vẫn bị che.
- **Xuất Excel**: xuất các dòng **đang hiển thị** ra file `.xlsx`.

### Biến câu truy vấn thành model chạy hằng ngày
Bấm **Chuyển thành model →**: câu SQL mở trong [Biến đổi dữ liệu](13-trinh-soan-model.md); đặt tên `DM_` / `RPT_`, chạy thử, lưu, nạp và đặt lịch.

### Xem lại các lần chạy
Tab **Lịch sử chạy**: các câu bạn đã chạy, thời điểm, trạng thái, số dòng, thời gian; bấm để mở lại câu.

## Quy tắc và giới hạn

| Quy tắc | Chi tiết |
|---|---|
| Chỉ đọc | Chỉ một câu `SELECT` / `WITH … SELECT` mỗi lần; câu ghi (INSERT, UPDATE, DELETE, CREATE, DROP…) bị từ chối; không có dấu `;` ở giữa |
| Hàm bị cấm | Hàm đọc file / hệ thống ngoài: `FILES`, `S3`, `HDFS`… |
| Số dòng | Tối đa 1.000 dòng trên màn hình; 50.000 dòng khi xuất CSV |
| Thời gian | Mỗi câu tối đa 60 giây (mặc định) |
| Biến `@@` | Phải được khai báo ở [Tham số dùng chung](14-tham-so-dung-chung.md) |
| Che dữ liệu | Theo nguồn gốc cột, kể cả khi đổi tên cột / lồng truy vấn; `COUNT(*)` không bị che |
| Nhật ký | Mọi lần chạy được ghi (người chạy, câu SQL, bảng, cột bị che, thời gian) và hiện ở *Nhật ký kiểm toán* |

## Lỗi thường gặp

| Thông báo | Cách xử lý |
|---|---|
| "SQL Workspace chỉ chạy câu đọc dữ liệu" | Chỉ dùng SELECT / WITH |
| "Mỗi lần chỉ chạy 1 câu lệnh" | Bôi đen một câu rồi Ctrl+Enter, hoặc bỏ dấu `;` ở giữa |
| "Biến @@X@@ chưa được khai báo" | Kiểm tra tên biến ở *Tham số dùng chung* hoặc đề xuất thêm |
| Quá thời gian | Thêm điều kiện lọc (theo kỳ, theo tỉnh), chọn ít cột; câu nặng nên chuyển thành model |
| "Cần đăng nhập DataGov — Phiên làm việc đã hết hạn" | Tải lại trang chính DataGov rồi mở lại SQL Workspace |

Liên quan: [Biến đổi dữ liệu](12-bien-doi-du-lieu.md) · [Tham số dùng chung](14-tham-so-dung-chung.md) · [Bảo mật & DLCN](10-bao-mat-dlcn.md)
