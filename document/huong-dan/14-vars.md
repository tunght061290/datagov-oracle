---
screen: vars
title: Tham số dùng chung (biến @@)
menu: Khai thác & Vận hành › Tham số dùng chung
source: public/js/main/dg-ws-help-content.js
---

# Tham số dùng chung (biến @@)

**Vị trí:** Khai thác & Vận hành › Tham số dùng chung  
**Mở hướng dẫn trong ứng dụng:** nút **Hướng dẫn** cạnh tiêu đề trang, nút **?** trên thanh đầu hoặc phím **F1**.

**Mục đích:** Khai báo một lần, dùng ở mọi câu SQL bằng @@TÊN@@ (Biến đổi dữ liệu, SQL Workspace). Giá trị tự tính được cập nhật mỗi lần chạy; sửa một nơi, mọi model dùng nó nhận giá trị mới.

## Ai dùng được

- Mọi vai trò có menu xem được. **Thêm / sửa** tham số là đề xuất, cần duyệt.

## Bố cục màn hình

- Nút **Xuất danh sách**, **Thêm tham số**.
- **Tìm** theo tên, giá trị, mô tả; lọc **Tất cả / Đang được dùng / Chưa câu SQL nào dùng / Cần xử lý (lỗi / thiếu giá trị trên kho)**; tổng số tham số và số câu SQL đang dùng.
- **Bảng**: Tham số, Ý nghĩa, Giá trị hiện tại, Cách tính (**Tự tính (công thức)** hoặc **Giá trị cố định**, kèm công thức), Dùng ở (số câu SQL), **Sửa**. Tham số có lỗi tính hiện thông báo lỗi màu đỏ.

## Luồng 1 — Thêm tham số

1. Bấm **Thêm tham số**, đặt tên (chữ hoa, gạch dưới), ý nghĩa.
2. Chọn **Giá trị cố định** và nhập giá trị, hoặc **Tự tính** và nhập công thức (ví dụ `TO_CHAR(SYSDATE - 1, 'YYYYMMDD')`); xem trước giá trị tính được.
3. Gửi đề xuất; dùng trong SQL bằng @@TÊN@@ sau khi được duyệt.

## Luồng 2 — Sửa một tham số đang dùng

1. Xem cột **Dùng ở** để biết bao nhiêu câu SQL bị ảnh hưởng.
2. Bấm **Sửa**, đổi giá trị / công thức, ghi lý do và gửi đề xuất.

## Mẹo

- Tham số có thể tham chiếu tham số khác (@@A@@ trong công thức của @@B@@).

## Tour trong ứng dụng

Bấm **Xem hướng dẫn từng bước** trong ngăn Hướng dẫn để được chỉ lần lượt:

1. **Thêm & xuất** — Thêm tham số mới (đề xuất) hoặc xuất danh sách.
2. **Danh sách tham số** — Giá trị hiện tại, cách tính, số câu SQL đang dùng; bấm Sửa để đề xuất thay đổi.

## Xem thêm

- [Biến đổi dữ liệu — trình soạn model](13-studio-editor.md)
- [SQL Workspace](11-sqlws.md)
