---
screen: quality
title: Chất lượng dữ liệu
menu: Quản trị dữ liệu › Chất lượng dữ liệu
source: public/js/main/dg-ws-help-content.js
---

# Chất lượng dữ liệu

**Vị trí:** Quản trị dữ liệu › Chất lượng dữ liệu  
**Mở hướng dẫn trong ứng dụng:** nút **Hướng dẫn** cạnh tiêu đề trang, nút **?** trên thanh đầu hoặc phím **F1**.

**Mục đích:** Quy tắc kiểm tra theo 7 tiêu chí DAMA (đầy đủ, duy nhất, hợp lệ, nhất quán, toàn vẹn, kịp thời, chính xác), chạy trực tiếp trên kho dữ liệu; điểm chất lượng, bản ghi lỗi, lịch chạy tự động, cảnh báo và chặn xuất bản dữ liệu kém chất lượng.

## Ai dùng được

- Mọi người có menu Chất lượng xem được kết quả.
- **Tạo / sửa / xóa quy tắc**: đề xuất, cần duyệt. **Chạy ngay, Đặt lịch, Chặn xuất bản**: steward hoặc ADMIN.

## Bố cục màn hình

- **Kiểm tra tự động & cảnh báo**: trạng thái lịch chạy, ai nhận cảnh báo; nút **Đặt lịch**, **Chạy tất cả ngay**; ô **Chặn xuất bản khi chất lượng không đạt**.
- **4 thẻ số**: điểm chất lượng trung bình, quy tắc đang áp dụng, tài sản có quy tắc, lần kiểm tra gần nhất.
- **Tab Tổng quan**: điểm theo tiêu chí DAMA, kiểm tra lỗi nhiều nhất, lần chạy gần nhất, tài sản có nhiều quy tắc nhất. **Tab Quy tắc**: danh sách quy tắc (lọc, chạy thử, sửa, xóa). **Tab Kết quả kiểm tra**: kết quả từng lần.

## Luồng 1 — Tạo quy tắc kiểm tra

1. Bấm **Tạo quy tắc**, chọn bảng, cột, tiêu chí DAMA và loại kiểm tra (không rỗng, duy nhất, trong miền giá trị, khớp mẫu, tham chiếu bảng khác…), mức nghiêm trọng.
2. Bấm **Chạy thử** để xem số bản ghi lỗi và vài bản ghi mẫu trước khi gửi.
3. Gửi đề xuất; quy tắc áp dụng sau khi được duyệt. Câu SQL kiểm tra do hệ thống sinh từ biểu mẫu.

## Luồng 2 — Bật kiểm tra tự động

1. Bấm **Đặt lịch**, chọn giờ chạy hằng ngày và người nhận cảnh báo.
2. Quy tắc không đạt sẽ gửi thông báo trong ứng dụng (và email / Teams nếu đã cấu hình).

## Luồng 3 — Chặn xuất bản dữ liệu kém chất lượng

1. Tích **Chặn xuất bản khi chất lượng không đạt**.
2. Trước khi thay dữ liệu của một model, hệ thống chạy các quy tắc mức Nghiêm trọng trên bảng tạm; vi phạm thì giữ nguyên dữ liệu cũ và báo lỗi ở Giám sát & lịch chạy.

## Mẹo

- Bấm một dòng ở "Kiểm tra lỗi nhiều nhất" để xem bản ghi lỗi mẫu.
- Quy tắc của một bảng cũng hiển thị ở tab Chất lượng của trang tài sản.

## Tour trong ứng dụng

Bấm **Xem hướng dẫn từng bước** trong ngăn Hướng dẫn để được chỉ lần lượt:

1. **Kiểm tra tự động** — Đặt lịch chạy hằng ngày, chạy ngay và bật chặn xuất bản khi chất lượng không đạt.
2. **Số liệu chất lượng** — Điểm trung bình, số quy tắc, tài sản có quy tắc, lần kiểm tra gần nhất.
3. **Tổng quan · Quy tắc · Kết quả** — Điểm theo tiêu chí DAMA, quản lý quy tắc và xem kết quả từng lần chạy.

## Xem thêm

- [Trang tài sản dữ liệu (360°)](04-asset.md)
- [Giám sát & lịch chạy](15-monitor.md)
- [Phê duyệt](02-inbox.md)
