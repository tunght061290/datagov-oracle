---
screen: monitor
title: Giám sát & lịch chạy
menu: Khai thác & Vận hành › Giám sát & lịch chạy
source: public/js/main/dg-ws-help-content.js
---

# Giám sát & lịch chạy

**Vị trí:** Khai thác & Vận hành › Giám sát & lịch chạy  
**Mở hướng dẫn trong ứng dụng:** nút **Hướng dẫn** cạnh tiêu đề trang, nút **?** trên thanh đầu hoặc phím **F1**.

**Mục đích:** Theo dõi các luồng biến đổi hằng ngày, đồng bộ bảng nguồn về StarRocks và các lượt nạp dữ liệu: tiến trình đang chạy, tỷ lệ thành công, lỗi theo nhóm nguyên nhân, model chạy chậm và mọi lịch chạy của hệ thống.

## Ai dùng được

- Vai trò có menu Giám sát & lịch chạy. Kích hoạt luồng / đồng bộ nguồn / chạy lại: Kỹ sư trở lên.

## Bố cục màn hình

- **Khoảng thời gian**: 1 giờ · 6 giờ · 24 giờ · 7 ngày; **Tự cập nhật** (15 giây) và nút làm mới.
- **Tab**: **Tổng quan** · **Luồng hằng ngày & Nguồn** · **Lượt chạy** · **Lịch chạy** · **Sức khỏe model**.
- **Tổng quan**: Lượt chạy, Tỷ lệ thành công, Lỗi chưa xử lý, Đang chạy, Dòng đã nạp, Thời gian p95; biểu đồ lượt chạy theo thời gian; Chạy chậm nhất; Lỗi theo nhóm nguyên nhân.
- **Luồng hằng ngày & Nguồn**: các luồng DD / BR_T1 / BR (Đồng bộ nguồn → Chốt biến @@ → Chạy DAG → Đẩy báo cáo → Lưu lịch sử), nhật ký pha chạy, và bảng cấu hình đồng bộ nguồn SingleStore / Iceberg → StarRocks.

## Luồng 1 — Theo dõi hoặc chạy luồng hằng ngày & đồng bộ nguồn

1. Mở tab **Luồng hằng ngày & Nguồn** để xem trạng thái từng luồng (DD, BR_T1, BR) và từng pha gần nhất.
2. Lọc bảng nguồn theo chế độ (SS Full / Iceberg / SS Window) hoặc trạng thái (Thành công / Lỗi / Chờ chạy); bấm **Đồng bộ nguồn** để đồng bộ ngay.

## Luồng 2 — Xử lý một lượt chạy lỗi

1. Ở **Tổng quan** bấm nhóm lỗi, hoặc mở tab **Lượt chạy** và lọc Lỗi.
2. Mở lượt chạy để xem thông báo lỗi, câu SQL và log.
3. Sửa model ở Biến đổi dữ liệu rồi chạy lại.

## Luồng 3 — Xem mọi lịch chạy

1. Mở tab **Lịch chạy**: lịch của luồng hằng ngày, model biến đổi, thu thập metadata và kiểm tra chất lượng.
2. Mở model ở Biến đổi dữ liệu để đổi hoặc tắt lịch riêng.

## Mẹo

- Khi chặn xuất bản bật ở Chất lượng dữ liệu, lượt bị chặn do vi phạm quy tắc hiện ở nhóm lỗi "Chất lượng".

## Xem thêm

- [Biến đổi dữ liệu — danh sách model](12-studio.md)
- [Chất lượng dữ liệu](09-quality.md)
