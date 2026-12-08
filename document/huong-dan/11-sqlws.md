---
screen: sqlws
title: SQL Workspace
menu: Khai thác & Vận hành › SQL Workspace
source: public/js/main/dg-ws-help-content.js
---

# SQL Workspace

**Vị trí:** Khai thác & Vận hành › SQL Workspace  
**Mở hướng dẫn trong ứng dụng:** nút **Hướng dẫn** cạnh tiêu đề trang, nút **?** trên thanh đầu hoặc phím **F1**.

**Mục đích:** Viết và chạy câu truy vấn nhanh trên kho dữ liệu (StarRocks) hoặc Oracle — chỉ đọc, kết quả tự che dữ liệu cá nhân; lưu câu hay dùng, xuất CSV / Excel, chuyển câu truy vấn thành model biến đổi.

## Ai dùng được

- Vai trò có menu SQL Workspace. Mức dùng của vai trò (Chỉ xem / Phân tích / Kỹ sư / Quản trị — Vai trò & phân quyền) quyết định được chạy những gì và tối đa bao nhiêu dòng.

## Bố cục màn hình

- **Bên trái**: **Câu truy vấn của tôi** (câu đã lưu, tìm theo tên) và **Kho dữ liệu** — cây bảng nhóm theo hệ thống; lọc theo tên bảng hoặc tên cột. Bấm tên để chèn vào câu SQL, ▶ để xem nhanh 100 dòng, 🔒 = cột được che.
- **Thanh công cụ**: **Chạy** (Ctrl + Enter), chọn máy **StarRocks / Oracle**, **Tối đa N dòng**, **Định dạng**, **Lưu** (Ctrl + S), **Xuất CSV**, **Xuất Excel**, **Chuyển thành model →**.
- **Trình soạn** nhiều tab (+ để mở tab mới); gợi ý tên bảng / cột / biến @@ khi gõ.
- **Bên dưới**: **Kết quả** (lọc trong kết quả, số dòng, thời gian chạy) và **Lịch sử chạy**.

## Luồng 1 — Chạy một truy vấn

1. Lọc tìm bảng ở cây Kho dữ liệu, bấm tên bảng để chèn vào trình soạn (hoặc ▶ để xem nhanh).
2. Viết câu SELECT; dùng biến dùng chung bằng @@TÊN@@ (gõ @@ để chọn).
3. Nhấn **Ctrl + Enter** (hoặc **Chạy**).

## Luồng 2 — Lưu và chia sẻ kết quả

1. **Lưu** (Ctrl + S) để giữ câu ở mục Câu truy vấn của tôi.
2. **Xuất CSV / Excel** để tải kết quả (cột DLCN vẫn bị che theo vai trò).

## Luồng 3 — Biến câu truy vấn thành model chạy hằng ngày

1. Bấm **Chuyển thành model →**: câu SQL mở trong Biến đổi dữ liệu.
2. Đặt tên DM_ / RPT_, chạy thử, lưu, rồi nạp dữ liệu và đặt lịch.

## Mẹo

- Chỉ chạy được câu đọc (SELECT / WITH); câu ghi bị từ chối.
- Mọi lần chạy được ghi vào Nhật ký kiểm toán (người chạy, câu SQL, thời gian).

## Xem thêm

- [Biến đổi dữ liệu — danh sách model](12-studio.md)
- [Tham số dùng chung (biến @@)](14-vars.md)
- [Bảo mật & dữ liệu cá nhân](10-security.md)
