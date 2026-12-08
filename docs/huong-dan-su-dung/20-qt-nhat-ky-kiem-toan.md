# 20 · Quản trị hệ thống — Nhật ký kiểm toán

> **Menu**: Quản trị hệ thống › Nhật ký kiểm toán · **Ai dùng**: chỉ ADMIN

![Nhật ký kiểm toán](../images/qt-kiem-toan.png)

## Mục đích
Một dòng thời gian duy nhất: ai đã **đề xuất, duyệt, từ chối, lưu khẩn cấp, truy cập ngoài quyền, truy vấn SQL** và **chạy quy tắc chất lượng** —
lọc và xuất được.

## Bố cục
- **Bộ lọc**: khoảng thời gian (24 giờ · 7 ngày · 30 ngày · 90 ngày · 12 tháng), loại hành động, người thực hiện, ô **Lọc theo nội dung, bảng, câu SQL…**.
- **Bảng**: Thời điểm · Người thực hiện · Hành động · Đối tượng · Nội dung · Trạng thái · Mã đề xuất (bấm để mở đề xuất) · **Chi tiết**.
- Nút **Xuất nhật ký**: tải các dòng đang lọc (CSV).

## Các loại hành động

| Hành động | Nguồn |
|---|---|
| Đề xuất, Duyệt, Từ chối, Lỗi áp dụng | Hộp thư phê duyệt |
| Lưu khẩn cấp | Chế độ khẩn cấp của ADMIN |
| Truy cập ngoài quyền | Kiểm soát quyền ghi theo bảng |
| Truy vấn SQL | SQL Workspace và các màn truy vấn |
| Chạy quy tắc chất lượng | Chất lượng dữ liệu |

## Thao tác

### Tra cứu một thay đổi
1. Chọn khoảng thời gian, gõ tên bảng hoặc mã đề xuất vào ô lọc.
2. Bấm **Chi tiết** để xem nội dung đầy đủ; bấm mã đề xuất để mở trang Phê duyệt (xem diff, người duyệt, ghi chú).

### Kiểm tra truy vấn SQL của một người
1. Chọn người thực hiện và loại "Truy vấn SQL".
2. Đọc câu SQL, bảng đã dùng, cột bị che; **Xuất nhật ký** nếu cần nộp báo cáo.

### Rà soát định kỳ (hằng tuần)
Lọc 7 ngày, loại *Lưu khẩn cấp* và *Truy cập ngoài quyền*: mỗi dòng phải có lý do hợp lệ; trường hợp truy cập ngoài quyền hợp lệ thì cấp quyền
cho vai trò ở [Vai trò & phân quyền](17-qt-vai-tro-phan-quyen.md).

## Lưu ý
- Nhật ký được giữ lâu dài; dùng khoảng 12 tháng khi rà soát định kỳ.
- Nhật ký chi tiết của màn Biến đổi dữ liệu (chạy thử, lưu, nạp, lập lịch) còn được ghi ở file trên máy chủ — hỏi nhóm vận hành khi cần.

Liên quan: [Chính sách duyệt](19-qt-chinh-sach-duyet.md) · [Phê duyệt](02-phe-duyet.md)
