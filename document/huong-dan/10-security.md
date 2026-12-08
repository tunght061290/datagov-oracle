---
screen: security
title: Bảo mật & dữ liệu cá nhân
menu: Quản trị dữ liệu › Bảo mật & DLCN
source: public/js/main/dg-ws-help-content.js
---

# Bảo mật & dữ liệu cá nhân

**Vị trí:** Quản trị dữ liệu › Bảo mật & DLCN  
**Mở hướng dẫn trong ứng dụng:** nút **Hướng dẫn** cạnh tiêu đề trang, nút **?** trên thanh đầu hoặc phím **F1**.

**Mục đích:** Cột nào là dữ liệu cá nhân (DLCN), được che ra sao, ai được xem rõ — theo Nghị định 13/2023/NĐ-CP. Che áp dụng ngay cho SQL Workspace và màn chạy thử của Biến đổi dữ liệu; mọi lần chạy được ghi nhật ký.

## Ai dùng được

- Mọi người có menu Bảo mật & DLCN xem được.
- **Xác nhận / loại trừ DLCN**: steward hoặc ADMIN. **Sửa chính sách che, lọc dòng (RLS)**: đề xuất, ADMIN duyệt.

## Bố cục màn hình

- **5 tab**: Tổng quan · Trường nhạy cảm · Chính sách che · Báo cáo tuân thủ · Lọc dòng (RLS) & bản che.
- **Phạm vi**: Trên kho (áp dụng che) hoặc Hệ thống nguồn (đã quét); nút **Làm mới số liệu**.
- **Tổng quan**: số cột / bảng có DLCN, chờ steward xác nhận, đã xác nhận, chính sách che đang bật; sơ đồ 4 bước Nhận diện → Steward xác nhận → Chính sách che → Áp dụng ngay; bảng theo loại DLCN kèm chính sách áp dụng.

## Luồng 1 — Xác nhận cột dữ liệu cá nhân (steward)

1. Mở tab **Trường nhạy cảm**, lọc **Chờ xác nhận**, theo loại DLCN, mức rủi ro hoặc tìm bảng / cột.
2. Tích các cột, bấm **Xác nhận là DLCN** (chọn loại: cơ bản / nhạy cảm, kiểu dữ liệu) hoặc **Loại trừ** (không phải DLCN).
3. Cột chưa xác nhận vẫn được che (an toàn trước); cột bị loại trừ thôi che và ADMIN được thông báo.

## Luồng 2 — Xem và điều chỉnh chính sách che

1. Mở tab **Chính sách che**: mỗi loại DLCN có một cách che (giữ 3 số cuối điện thoại, chỉ giữ năm sinh, che toàn bộ địa chỉ…) và danh sách vai trò được miễn.
2. Sửa cách che hoặc vai trò được miễn rồi gửi đề xuất; ADMIN duyệt xong, chính sách mới áp dụng ngay cho SQL Workspace và màn chạy thử.

## Luồng 3 — Lập báo cáo tuân thủ

1. Mở tab **Báo cáo tuân thủ**: tổng hợp DLCN theo loại, theo hệ thống, bảng chưa có chủ sở hữu, biện pháp bảo vệ.
2. Bấm **Xuất báo cáo** để gửi bộ phận pháp chế / an toàn thông tin.

## Mẹo

- Che áp dụng theo nguồn gốc của cột: đổi tên cột hay lồng câu truy vấn vẫn bị che.
- Vai trò có quyền "Xem dữ liệu cá nhân không bị che" (Vai trò & phân quyền) mới thấy dữ liệu rõ.

## Tour trong ứng dụng

Bấm **Xem hướng dẫn từng bước** trong ngăn Hướng dẫn để được chỉ lần lượt:

1. **5 tab bảo mật** — Tổng quan, Trường nhạy cảm, Chính sách che, Báo cáo tuân thủ, Lọc dòng (RLS).
2. **Số liệu DLCN** — Cột / bảng có DLCN, chờ xác nhận, đã xác nhận, chính sách che đang bật.

## Xem thêm

- [Chỉnh sửa hàng loạt cột](06-bulkcols.md)
- [SQL Workspace](11-sqlws.md)
- [Quản trị hệ thống — Vai trò & phân quyền](17-admin-roles.md)
