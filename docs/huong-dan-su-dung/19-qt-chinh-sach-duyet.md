# 19 · Quản trị hệ thống — Chính sách duyệt & thông báo

> **Menu**: Quản trị hệ thống › Chính sách duyệt & thông báo · **Ai dùng**: chỉ ADMIN

![Chính sách duyệt & thông báo](../images/qt-chinh-sach.png)

## Mục đích
Bảng nào cần duyệt và ai được duyệt, kiểm soát quyền ghi theo bảng, chế độ khẩn cấp, thông báo e-mail / Teams và gợi ý mô tả bằng AI.

## Bố cục

| Khối | Nội dung | Hiện trạng 01/12/2026 |
|---|---|---|
| **Phê duyệt mặc định** | Bật thì mọi lần lưu trên các bảng có menu thành đề xuất chờ duyệt; số bảng áp dụng, số bảng miễn, số bảng có thiết lập riêng; nút **Tắt / Bật phê duyệt mặc định**; danh sách thiết lập riêng | Bật — 109 bảng, người duyệt ADMIN, VNPT_ADMIN, VNPT_STEWARD; 21 bảng có thiết lập riêng |
| **Kiểm soát quyền theo bảng** | *Chỉ ghi nhật ký* hoặc *Chặn ghi ngoài quyền*; nút **Áp dụng**; bảng các lượt truy cập ngoài quyền gần đây | Chặn ghi ngoài quyền |
| **Chế độ khẩn cấp** | Ô lý do (bắt buộc), thời hạn (ví dụ 30 phút), nút **Bật chế độ khẩn cấp** | Tối đa 60 phút |
| **Thông báo qua email và Teams** | **Bật / Tắt gửi email**; ô webhook Teams + **Lưu webhook**; **Kiểm tra máy chủ email**; **Gửi thư thử cho tôi** | Chỉ thông báo trong ứng dụng (e-mail tắt, chưa có webhook) |
| **Gợi ý mô tả bằng AI** | Trạng thái khóa API; gợi ý theo luật (mô tả cột, danh mục sẵn có, máy quét) luôn chạy | Tắt (chưa có khóa API) |

## Thao tác

### Cấu hình người duyệt cho một bảng
1. Ở danh sách thiết lập riêng, chọn bảng, chọn vai trò được duyệt và có cho phép tự duyệt hay không (hoặc miễn duyệt).
2. Lưu; áp dụng ngay cho các đề xuất mới.

### Chuyển chế độ kiểm soát quyền ghi
1. Chọn *Chỉ ghi nhật ký* (LOG) hoặc *Chặn ghi ngoài quyền* (ENFORCE), bấm **Áp dụng**.
2. Trước khi chuyển sang chặn, nên để chế độ ghi nhật ký khoảng 1 tuần và xem bảng truy cập ngoài quyền bên dưới; cấp thêm quyền cho các trường hợp hợp lệ.

### Sửa gấp không chờ duyệt (khẩn cấp)
1. Ghi **lý do khẩn cấp** (ví dụ "sửa sai tham số đang làm hỏng báo cáo ngày"), chọn thời hạn, bấm **Bật chế độ khẩn cấp**.
2. Trong thời hạn đó, các lần lưu của bạn áp dụng ngay nhưng vẫn được ghi lại kèm lý do và so sánh trước / sau.
3. Chế độ tự tắt khi hết hạn; mọi lần lưu khẩn cấp hiện ở [Nhật ký kiểm toán](20-qt-nhat-ky-kiem-toan.md).

### Bật thông báo Teams
1. Tạo *Incoming Webhook* trong kênh Teams, dán địa chỉ vào ô webhook, bấm **Lưu webhook**.
2. Bấm kiểm tra / **Gửi thư thử cho tôi** để xác nhận kênh hoạt động.

### Bật thông báo e-mail
1. Nhóm vận hành khai báo máy chủ SMTP (`SMTP_*` trong `java\ParamJdbc.properties`, mật khẩu ứng dụng) và khởi động lại Java.
2. Bấm **Kiểm tra máy chủ email**, rồi **Bật gửi email**, **Gửi thư thử cho tôi**.

## Lưu ý
- Thay đổi chính sách có hiệu lực trong ≤ 15 giây.
- Bảng phân quyền, chính sách che, vai trò, người dùng luôn chỉ ADMIN duyệt, không đổi được ở đây.
- Gợi ý mô tả theo luật không gửi dữ liệu ra ngoài; AI (nếu bật) chỉ nhận metadata.

Liên quan: [Phê duyệt](02-phe-duyet.md) · [Nhật ký kiểm toán](20-qt-nhat-ky-kiem-toan.md) · [Vai trò & phân quyền](17-qt-vai-tro-phan-quyen.md)
