---
screen: admin.policy
title: Quản trị hệ thống — Chính sách duyệt & thông báo
menu: Quản trị hệ thống › Chính sách duyệt & thông báo
source: public/js/main/dg-ws-help-content.js
---

# Quản trị hệ thống — Chính sách duyệt & thông báo

**Vị trí:** Quản trị hệ thống › Chính sách duyệt & thông báo  
**Mở hướng dẫn trong ứng dụng:** nút **Hướng dẫn** cạnh tiêu đề trang, nút **?** trên thanh đầu hoặc phím **F1**.

**Mục đích:** Bảng nào cần duyệt và ai được duyệt, kiểm soát quyền ghi theo bảng, chế độ khẩn cấp, thông báo email / Teams và gợi ý mô tả bằng AI.

## Ai dùng được

- Chỉ ADMIN.

## Bố cục màn hình

- **Phê duyệt mặc định**: bật thì mọi lần lưu trên các bảng có menu thành đề xuất chờ duyệt; danh sách bảng được miễn / có thiết lập riêng.
- **Kiểm soát quyền theo bảng**: Chỉ ghi nhật ký hoặc **Chặn ghi ngoài quyền**; nút **Áp dụng**.
- **Chế độ khẩn cấp**: lý do (bắt buộc), thời hạn, nút **Bật chế độ khẩn cấp**.
- **Thông báo qua email và Teams**: bật gửi email, webhook Teams, **Kiểm tra máy chủ email**, **Gửi thư thử cho tôi**.
- **Gợi ý mô tả bằng AI**: trạng thái khóa API; gợi ý theo luật luôn chạy.

## Luồng 1 — Cấu hình người duyệt cho một bảng

1. Ở danh sách thiết lập riêng, chọn bảng, chọn vai trò được duyệt và có cho phép tự duyệt hay không.
2. Lưu; áp dụng ngay cho các đề xuất mới.

## Luồng 2 — Sửa gấp không chờ duyệt (khẩn cấp)

1. Ghi **lý do khẩn cấp**, chọn thời hạn (ví dụ 30 phút), bấm **Bật chế độ khẩn cấp**.
2. Trong thời hạn đó các lần lưu của bạn áp dụng ngay nhưng vẫn được ghi lại kèm lý do và so sánh trước / sau.
3. Chế độ tự tắt khi hết hạn; mọi lần lưu khẩn cấp hiện ở Nhật ký kiểm toán.

## Luồng 3 — Bật thông báo Teams

1. Tạo Incoming Webhook trong kênh Teams, dán địa chỉ vào ô webhook, bấm **Lưu webhook**.
2. Bấm **Gửi thư thử cho tôi** / kiểm tra để xác nhận kênh hoạt động.

## Mẹo

- Trước khi chuyển sang "Chặn ghi ngoài quyền", nên để chế độ ghi nhật ký 1 tuần và xem bảng truy cập ngoài quyền bên dưới.

## Xem thêm

- [Phê duyệt](02-inbox.md)
- [Quản trị hệ thống — Nhật ký kiểm toán](20-admin-audit.md)
- [Quản trị hệ thống — Vai trò & phân quyền](17-admin-roles.md)
