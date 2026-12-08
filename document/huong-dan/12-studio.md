---
screen: studio
title: Biến đổi dữ liệu — danh sách model
menu: Khai thác & Vận hành › Biến đổi dữ liệu
source: public/js/main/dg-ws-help-content.js
---

# Biến đổi dữ liệu — danh sách model

**Vị trí:** Khai thác & Vận hành › Biến đổi dữ liệu  
**Mở hướng dẫn trong ứng dụng:** nút **Hướng dẫn** cạnh tiêu đề trang, nút **?** trên thanh đầu hoặc phím **F1**.

**Mục đích:** Quản lý tập trung các model biến đổi dữ liệu hằng ngày: bảng DM_ (xử lý trung gian) và RPT_ (báo cáo cuối) chạy trực tiếp trên kho phân tích StarRocks. Viết SQL kiểu Oracle, hệ thống tự biên dịch sang StarRocks, chạy thử, nạp và đặt lịch.

## Ai dùng được

- Vai trò có menu Biến đổi dữ liệu. Mức dùng của vai trò (Chỉ xem / Phân tích / Kỹ sư / Quản trị) quyết định được chạy thử, lưu, nạp dữ liệu, lập lịch và sửa model của người khác hay không.

## Bố cục màn hình

- **Thanh luồng chạy**: lọc nhanh **Tất cả / Di động · DD / Băng rộng T-1 / Băng rộng · BR / Tự tạo**, kèm số model đẩy báo cáo cuối và model lưu lịch sử.
- **Bộ lọc**: tìm theo tên, mã cũ, bảng đích, người tạo; nhóm luồng chạy; loại model (Báo cáo cuối, Lưu lịch sử chi tiết, Bảng xử lý trung gian, Chạy lặp 65 tỉnh, Nạp bù theo khóa); chuyên đề; trạng thái; ô **Của tôi**.
- **Bảng model**: tên model, luồng & tầng chạy, loại & đích xuất bản/lịch sử, chuyên đề (đổi trực tiếp), trạng thái & lần chạy gần nhất, số phụ thuộc (↑ nguồn, ↓ nơi dùng), liên kết **Lineage** / **Dữ liệu**.
- Nút **Giám sát & luồng hằng ngày** và **Model mới**.

## Luồng 1 — Tạo model mới

1. Bấm **Model mới** — trình soạn mở với tiền tố mặc định `DM_` (có thể đổi sang `RPT_` cho báo cáo cuối).
2. Viết SQL, chạy thử, gán nhóm luồng / đích xuất bản (nếu cần), rồi lưu (xem hướng dẫn của trình soạn model).

## Luồng 2 — Tìm và kiểm tra model đang lỗi

1. Chọn luồng chạy (DD / BR_T1 / BR / Tự tạo) hoặc chọn trạng thái **Chạy gần nhất lỗi**.
2. Bấm tên model để mở trình soạn sửa SQL, hoặc bấm **Lineage** / **Dữ liệu** để tra cứu nguồn và kết quả.

## Mẹo

- Model trùng nguồn với model có sẵn (≥ 85%) được gợi ý tái sử dụng để tránh tính trùng.

## Tour trong ứng dụng

Bấm **Xem hướng dẫn từng bước** trong ngăn Hướng dẫn để được chỉ lần lượt:

1. **Nhóm luồng & bộ lọc** — Lọc nhanh theo luồng chạy hằng ngày (DD, BR_T1, BR, Tự tạo), loại model, chuyên đề và trạng thái.
2. **Tạo model & giám sát** — Bấm Model mới để soạn model, hoặc mở Giám sát & luồng hằng ngày.

## Xem thêm

- [Biến đổi dữ liệu — trình soạn model](13-studio-editor.md)
- [Giám sát & lịch chạy](15-monitor.md)
- [Tham số dùng chung (biến @@)](14-vars.md)
- [SQL Workspace](11-sqlws.md)
