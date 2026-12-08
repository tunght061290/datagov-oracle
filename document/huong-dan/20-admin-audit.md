---
screen: admin.audit
title: Quản trị hệ thống — Nhật ký kiểm toán
menu: Quản trị hệ thống › Nhật ký kiểm toán
source: public/js/main/dg-ws-help-content.js
---

# Quản trị hệ thống — Nhật ký kiểm toán

**Vị trí:** Quản trị hệ thống › Nhật ký kiểm toán  
**Mở hướng dẫn trong ứng dụng:** nút **Hướng dẫn** cạnh tiêu đề trang, nút **?** trên thanh đầu hoặc phím **F1**.

**Mục đích:** Một dòng thời gian duy nhất: ai đã đề xuất, duyệt, từ chối, lưu khẩn cấp, truy cập ngoài quyền, truy vấn SQL và chạy quy tắc chất lượng — lọc và xuất được.

## Ai dùng được

- Chỉ ADMIN.

## Bố cục màn hình

- **Bộ lọc**: khoảng thời gian (24 giờ, 7 ngày, 30 ngày, 90 ngày, 12 tháng), loại hành động, người thực hiện, ô **Lọc theo nội dung, bảng, câu SQL…**.
- **Bảng**: Thời điểm, Người thực hiện, Hành động, Đối tượng, Nội dung, Trạng thái, Mã đề xuất (bấm để mở đề xuất), **Chi tiết**.
- Nút **Xuất nhật ký** tải các dòng đang lọc.

## Luồng 1 — Tra cứu một thay đổi

1. Chọn khoảng thời gian, gõ tên bảng hoặc mã đề xuất vào ô lọc.
2. Bấm **Chi tiết** để xem nội dung đầy đủ; bấm mã đề xuất để mở trang Phê duyệt.

## Luồng 2 — Kiểm tra truy vấn SQL của một người

1. Chọn người thực hiện và loại "Truy vấn SQL".
2. Xuất nhật ký nếu cần nộp báo cáo.

## Mẹo

- Nhật ký được giữ lâu dài; dùng khoảng 12 tháng khi rà soát định kỳ.

## Xem thêm

- [Quản trị hệ thống — Chính sách duyệt & thông báo](19-admin-policy.md)
- [Phê duyệt](02-inbox.md)
