---
screen: admin.roles
title: Quản trị hệ thống — Vai trò & phân quyền
menu: Quản trị hệ thống › Vai trò & phân quyền
source: public/js/main/dg-ws-help-content.js
---

# Quản trị hệ thống — Vai trò & phân quyền

**Vị trí:** Quản trị hệ thống › Vai trò & phân quyền  
**Mở hướng dẫn trong ứng dụng:** nút **Hướng dẫn** cạnh tiêu đề trang, nút **?** trên thanh đầu hoặc phím **F1**.

**Mục đích:** Mỗi người dùng có một vai trò. Vai trò quyết định menu nào hiện ra, tính năng nào dùng được và bảng tham số nào được xem / đề xuất sửa.

## Ai dùng được

- Chỉ ADMIN; thay đổi là đề xuất, một ADMIN khác duyệt.

## Bố cục màn hình

- **Bên trái**: danh sách vai trò (số người dùng, số menu, steward), nút **Tạo**.
- **Bên phải**: vai trò đang chọn với 3 tab **Menu & tính năng** · **Người dùng** · **Bảng tham số được dùng**; nút **Sao chép quyền từ vai trò khác…**.
- **Menu được thấy**: bật / tắt từng menu (Trang chủ, Phê duyệt luôn có).
- **Tính năng**: Mức dùng SQL Workspace & Biến đổi dữ liệu (Chỉ xem / Phân tích / Kỹ sư / Quản trị), Quản lý dữ liệu (steward), Xem dữ liệu cá nhân không bị che, Duyệt đề xuất thay đổi (cấu hình ở Chính sách duyệt).

## Luồng 1 — Tạo vai trò mới

1. Bấm **Tạo**, đặt mã và tên vai trò.
2. Dùng **Sao chép quyền từ vai trò khác** để bắt đầu từ một vai trò gần giống, rồi bật / tắt menu và tính năng.
3. Ở tab **Bảng tham số được dùng**, chọn mức Không / Xem / Đề xuất sửa cho từng bảng.
4. Gửi đề xuất.

## Luồng 2 — Thu hẹp quyền của một vai trò

1. Chọn vai trò, tắt menu không cần; menu bị tắt ẩn khỏi thanh bên và bị chặn ở máy chủ.
2. Hạ mức SQL Workspace & Biến đổi dữ liệu nếu cần; gửi đề xuất.

## Mẹo

- Tab Người dùng cho biết ai đang mang vai trò này — kiểm tra trước khi thu hẹp quyền.

## Tour trong ứng dụng

Bấm **Xem hướng dẫn từng bước** trong ngăn Hướng dẫn để được chỉ lần lượt:

1. **Menu & tính năng** — Bật / tắt menu và chọn mức dùng cho vai trò đang chọn.

## Xem thêm

- [Quản trị hệ thống — Người dùng](16-admin-users.md)
- [Quản trị hệ thống — Chính sách duyệt & thông báo](19-admin-policy.md)
- [Bảo mật & dữ liệu cá nhân](10-security.md)
