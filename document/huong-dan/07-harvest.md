---
screen: harvest
title: Thu thập metadata tự động
menu: Quản trị dữ liệu › Danh mục dữ liệu › Thu thập metadata
source: public/js/main/dg-ws-help-content.js
---

# Thu thập metadata tự động

**Vị trí:** Quản trị dữ liệu › Danh mục dữ liệu › Thu thập metadata  
**Mở hướng dẫn trong ứng dụng:** nút **Hướng dẫn** cạnh tiêu đề trang, nút **?** trên thanh đầu hoặc phím **F1**.

**Mục đích:** Mỗi ngày hệ thống quét kho dữ liệu và so với lần trước: phát hiện bảng mới, bảng đổi cấu trúc cột (thêm / bớt / đổi kiểu), bảng đã xóa và bảng chưa có trong danh mục, để steward đưa vào quản trị.

## Ai dùng được

- Mọi người có menu Danh mục xem được. **Chạy ngay, Đổi lịch, Đăng ký vào danh mục**: steward hoặc ADMIN.

## Bố cục màn hình

- **Lịch thu thập**: giờ chạy hằng ngày (mặc định 05:30), kết quả lần gần nhất; nút **Đổi lịch**, **Chạy ngay**.
- **4 thẻ số**: Bảng mới (7 ngày), Đổi cấu trúc (7 ngày), Đã xóa khỏi kho, Chưa có trong danh mục.
- **Tab** tương ứng 4 nhóm, ô **Lọc theo tên bảng**, ô **Gồm bảng kỹ thuật** (TBENGEN_, _TMP, _BK…; mặc định ẩn).

## Luồng 1 — Xử lý bảng mới / chưa có trong danh mục

1. Mở tab **Bảng mới** hoặc **Chưa có trong danh mục**.
2. Bấm tên bảng để xem cột; chọn các bảng cần quản trị và bấm **Đăng ký vào danh mục**.
3. Bảng xuất hiện trong Danh mục dữ liệu; tiếp tục **Đề xuất cập nhật hồ sơ** cho từng bảng.

## Luồng 2 — Rà soát bảng đổi cấu trúc

1. Mở tab **Đổi cấu trúc**: mỗi dòng liệt kê cột thêm / bớt / đổi kiểu.
2. Cập nhật mô tả cột mới ở Chỉnh sửa hàng loạt cột; kiểm tra model / báo cáo bị ảnh hưởng ở Lineage & tác động.

## Mẹo

- Chạy ngay mất vài phút với hơn 8.000 bảng; trong lúc chạy trang tự cập nhật trạng thái.

## Tour trong ứng dụng

Bấm **Xem hướng dẫn từng bước** trong ngăn Hướng dẫn để được chỉ lần lượt:

1. **Lịch & kết quả** — Giờ quét hằng ngày, lần quét gần nhất; Đổi lịch hoặc Chạy ngay.
2. **Thay đổi phát hiện** — Bảng mới, đổi cấu trúc, đã xóa, chưa có trong danh mục.
3. **Danh sách theo nhóm** — Chọn nhóm, lọc theo tên, đăng ký bảng vào danh mục.

## Xem thêm

- [Danh mục dữ liệu — Tài sản dữ liệu](03-explore.md)
- [Chỉnh sửa hàng loạt cột](06-bulkcols.md)
- [Lineage & tác động](08-lineage.md)
