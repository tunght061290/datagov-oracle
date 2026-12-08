---
screen: inbox
title: Phê duyệt
menu: Phê duyệt
source: public/js/main/dg-ws-help-content.js
---

# Phê duyệt

**Vị trí:** Phê duyệt  
**Mở hướng dẫn trong ứng dụng:** nút **Hướng dẫn** cạnh tiêu đề trang, nút **?** trên thanh đầu hoặc phím **F1**.

**Mục đích:** Hộp thư đề xuất thay đổi: duyệt hoặc từ chối đề xuất của người khác, theo dõi đề xuất của chính bạn và tra cứu lịch sử quyết định.

## Ai dùng được

- **Người duyệt** (ADMIN, VNPT_ADMIN, VNPT_STEWARD hoặc vai trò được cấu hình cho từng bảng ở Chính sách duyệt): thấy tab Chờ tôi duyệt.
- **Mọi người dùng**: thấy đề xuất của mình (Tôi đã gửi) và Lịch sử.
- Người đề xuất **không** tự duyệt được đề xuất của mình.

## Bố cục màn hình

- **3 tab**: Chờ tôi duyệt (số đỏ trên menu = số đề xuất đang chờ bạn), Tôi đã gửi, Lịch sử.
- **Thẻ lọc** theo loại (Dữ liệu, Hồ sơ tài sản, Thuật ngữ…) và ô tìm theo tiêu đề, mã #đề xuất, người đề xuất.
- **Bên trái**: danh sách đề xuất; **bên phải**: chi tiết — người đề xuất, thời điểm, bảng, loại, số dòng, người được duyệt, lý do, bảng so sánh **Hiện tại → Đề xuất** cho từng trường.

## Luồng 1 — Duyệt một đề xuất

1. Mở tab **Chờ tôi duyệt**, chọn đề xuất ở danh sách trái.
2. Đọc lý do và bảng **Thay đổi đề xuất** (trường nào đổi từ giá trị nào sang giá trị nào; dòng thêm / xóa được đánh dấu).
3. Bấm **Duyệt và áp dụng**: hệ thống ghi thay đổi vào dữ liệu thật, lưu lịch sử và báo cho người đề xuất.
4. Hoặc ghi **Ghi chú** (bắt buộc) rồi bấm **Từ chối**; người đề xuất nhận được lý do.

## Luồng 2 — Theo dõi đề xuất của bạn

1. Mở tab **Tôi đã gửi**: trạng thái Chờ duyệt / Đã duyệt / Từ chối / Lỗi áp dụng.
2. Đề xuất còn chờ duyệt có thể bổ sung ghi chú hoặc hủy.

## Mẹo

- Bấm vào thông báo ở chuông để mở thẳng đề xuất liên quan.
- Nếu "Lỗi áp dụng": dữ liệu đã bị người khác đổi sau khi đề xuất được tạo hoặc vi phạm ràng buộc của bảng — gửi đề xuất mới trên dữ liệu hiện tại.

## Tour trong ứng dụng

Bấm **Xem hướng dẫn từng bước** trong ngăn Hướng dẫn để được chỉ lần lượt:

1. **Các hộp thư** — Chờ tôi duyệt, Tôi đã gửi, Lịch sử.
2. **Lọc & tìm** — Lọc theo loại đề xuất hoặc tìm theo tiêu đề, mã #, người đề xuất.
3. **Danh sách & chi tiết** — Chọn một đề xuất bên trái để xem so sánh Hiện tại → Đề xuất và quyết định bên phải.

## Xem thêm

- [Quản trị hệ thống — Chính sách duyệt & thông báo](19-admin-policy.md)
- [Trang tài sản dữ liệu (360°)](04-asset.md)
- [Thuật ngữ nghiệp vụ](05-glossary.md)
