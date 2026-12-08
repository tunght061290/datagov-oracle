---
screen: lineage
title: Lineage & tác động
menu: Quản trị dữ liệu › Lineage & tác động
source: public/js/main/dg-ws-help-content.js
---

# Lineage & tác động

**Vị trí:** Quản trị dữ liệu › Lineage & tác động  
**Mở hướng dẫn trong ứng dụng:** nút **Hướng dẫn** cạnh tiêu đề trang, nút **?** trên thanh đầu hoặc phím **F1**.

**Mục đích:** Dữ liệu đi từ đâu tới đâu, và những gì bị ảnh hưởng khi một bảng thay đổi: đồ thị nguồn phía trên → tài sản đang xem → nơi dùng phía dưới, theo bảng hoặc theo từng cột.

## Ai dùng được

- Mọi người dùng có menu Lineage & tác động.

## Bố cục màn hình

- **Thanh công cụ**: tìm bảng / view / model, lọc loại (bảng trên kho, view tham số, model, báo cáo…), **Theo bảng / Theo cột**, số **tầng phía trên** và **phía dưới**.
- **Danh sách bên trái**: mọi tài sản có quan hệ, xếp theo mức được dùng (↑ số nguồn, ↓ số nơi dùng).
- **Đồ thị bên phải**: trái → phải; chú giải Nguồn (phía trên) · Đang xem · Nơi dùng (phía dưới); nút **Phân tích tác động**; phóng to / thu nhỏ / vừa màn hình ở góc dưới.

## Luồng 1 — Xem nguồn gốc và nơi dùng của một bảng

1. Tìm hoặc chọn tài sản ở danh sách trái — đồ thị vẽ tài sản ở giữa.
2. Rê chuột lên một nút để làm sáng cả chuỗi liên quan; kéo để di chuyển, lăn chuột để phóng to.
3. Tăng **Tầng phía trên / phía dưới** để xem xa hơn; tầng đông được gộp thành nút "+N", bấm để mở.
4. Bấm vào một nút để chuyển sang xem tài sản đó.

## Luồng 2 — Phân tích tác động trước khi sửa bảng

1. Chọn bảng sắp thay đổi, bấm **Phân tích tác động**.
2. Danh sách liệt kê mọi view / model / báo cáo phía dưới theo tầng, kèm lịch chạy và trạng thái lần chạy gần nhất — gửi cho các bên liên quan trước khi sửa.

## Luồng 3 — Lineage theo cột

1. Chọn một view hoặc model, bấm **Theo cột**.
2. Mỗi cột đầu ra nối tới cột nguồn tạo ra nó (theo câu SQL của model / view).

## Mẹo

- Đồ thị được vẽ từ SQL thật của view / model và metadata nạp dữ liệu, tự cập nhật vài phút một lần.

## Tour trong ứng dụng

Bấm **Xem hướng dẫn từng bước** trong ngăn Hướng dẫn để được chỉ lần lượt:

1. **Công cụ** — Tìm, lọc loại, chọn Theo bảng / Theo cột và số tầng phía trên / phía dưới.
2. **Danh sách tài sản** — ↑ số nguồn, ↓ số nơi dùng. Bấm để vẽ đồ thị.
3. **Đồ thị** — Rê chuột để làm sáng chuỗi; kéo / lăn chuột để di chuyển, phóng to; Phân tích tác động ở góc trên.

## Xem thêm

- [Trang tài sản dữ liệu (360°)](04-asset.md)
- [Biến đổi dữ liệu — danh sách model](12-studio.md)
- [Thu thập metadata tự động](07-harvest.md)
