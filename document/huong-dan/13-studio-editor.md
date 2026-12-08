---
screen: studio.editor
title: Biến đổi dữ liệu — trình soạn model
menu: Khai thác & Vận hành › Biến đổi dữ liệu › (mở một model)
source: public/js/main/dg-ws-help-content.js
---

# Biến đổi dữ liệu — trình soạn model

**Vị trí:** Khai thác & Vận hành › Biến đổi dữ liệu › (mở một model)  
**Mở hướng dẫn trong ứng dụng:** nút **Hướng dẫn** cạnh tiêu đề trang, nút **?** trên thanh đầu hoặc phím **F1**.

**Mục đích:** Soạn một model SQL: viết SQL kiểu Oracle, xem bản StarRocks biên dịch tự động, chạy thử tối đa 200 dòng (chỉ đọc), xem phả hệ nguồn, lưu phiên bản, cấu hình luồng hằng ngày / đích báo cáo / lịch sử, nạp dữ liệu vào kho và đặt lịch chạy.

## Ai dùng được

- Như danh sách model: tùy mức dùng của vai trò (Chỉ xem / Phân tích / Kỹ sư / Quản trị).

## Bố cục màn hình

- **Thanh trên**: ← Danh sách, ☰, **Mở**, **Mới**, tên model (`DM_` / `RPT_`), trạng thái; **Chạy thử**, **Lưu**, **Nạp dữ liệu**, **Giám sát**, ⋯ (**Lập lịch chạy hằng ngày**, **Chốt giá trị biến động**, **Hướng dẫn & phím tắt**).
- **Bên trái**: **Phả hệ** (bảng nguồn & model con, gợi ý tái sử dụng), **Bảng** (cây bảng kho), **Biến** (biến @@, nút **Thêm**).
- **Trình soạn**: **Soạn SQL** (Oracle), **SQL biên dịch** (StarRocks, chỉ đọc), **Song song** (hai bản cạnh nhau); công cụ **Định dạng**, **Phả hệ** (đồ thị), **Thử biến**, **Thuộc tính** (mô tả, chuyên đề, nhóm luồng DD/BR_T1/BR/Tự tạo, đích báo cáo tổng hợp, lưu lịch sử HIST, kiểu nạp Atomic SWAP / Incremental).
- **Bên dưới**: **Kết quả** chạy thử, **Cột đầu ra**, **Lịch sử chạy**; thanh trạng thái (bản, số bảng nguồn, dòng / cột con trỏ).

## Luồng 1 — Viết và chạy thử

1. Viết SQL ở **Soạn SQL** (cú pháp Oracle; dùng @@BIẾN@@ cho tham số).
2. Nhấn **Ctrl + Enter** / **Chạy thử**: tối đa 200 dòng, chỉ đọc, DLCN bị che.
3. Xem **SQL biên dịch** nếu cần kiểm tra bản StarRocks; lỗi biên dịch hiện ở thanh trạng thái.

## Luồng 2 — Lưu, nạp dữ liệu và đặt lịch

1. **Lưu** (Ctrl + S): kiểm tra cú pháp và tạo phiên bản mới.
2. **Nạp dữ liệu**: tạo / thay bảng đích trên kho (nếu bật chặn xuất bản, quy tắc chất lượng chạy trước khi thay).
3. **Thuộc tính** để gán vào luồng hằng ngày (DD / BR_T1 / BR), đích đẩy báo cáo hoặc lưu lịch sử; hoặc dùng ⋯ → **Lập lịch chạy hằng ngày** để đặt lịch riêng.

## Mẹo

- Ctrl + K mở nhanh danh sách model đã lưu.
- Gợi ý tái sử dụng (≥ 85% trùng nguồn) giúp tránh viết trùng model đã có.

## Xem thêm

- [Biến đổi dữ liệu — danh sách model](12-studio.md)
- [Giám sát & lịch chạy](15-monitor.md)
- [Tham số dùng chung (biến @@)](14-vars.md)
- [Lineage & tác động](08-lineage.md)
