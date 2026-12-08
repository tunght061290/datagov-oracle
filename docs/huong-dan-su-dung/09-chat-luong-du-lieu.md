# 09 · Chất lượng dữ liệu

> **Menu**: Quản trị dữ liệu › Chất lượng dữ liệu · **Ai dùng**: mọi vai trò có menu Chất lượng xem kết quả;
> tạo / sửa / tắt / xóa quy tắc là đề xuất (steward duyệt); **Chạy tất cả ngay, Đặt lịch**: steward hoặc ADMIN; **Chặn xuất bản**: chỉ ADMIN

![Chất lượng dữ liệu](../images/chat-luong.png)

## Mục đích
Quy tắc kiểm tra theo **7 tiêu chí DAMA** (đầy đủ, duy nhất, hợp lệ, nhất quán, toàn vẹn, kịp thời, chính xác), chạy trực tiếp trên kho
StarRocks; điểm chất lượng, bản ghi lỗi mẫu, lịch chạy tự động, cảnh báo và **chặn xuất bản** dữ liệu kém chất lượng.

Hiện trạng: 271 quy tắc đang áp dụng (217 đầy đủ, 33 duy nhất, 20 hợp lệ, 1 nhất quán), phủ khoảng 40 / 420 tài sản trên kho.

## Bố cục
- **Kiểm tra tự động & cảnh báo**: trạng thái lịch chạy, ai nhận cảnh báo; nút **Đặt lịch**, **Chạy tất cả ngay**; ô
  **Chặn xuất bản khi chất lượng không đạt**.
- **4 thẻ số**: điểm chất lượng trung bình · quy tắc đang áp dụng · tài sản có quy tắc · lần kiểm tra gần nhất.
- **Tab Tổng quan**: điểm theo tiêu chí DAMA (thanh màu, số quy tắc, số lần kiểm tra), *Kiểm tra lỗi nhiều nhất* (cột, tiêu chí, bảng,
  số bản ghi lỗi / tổng, tỷ lệ đạt), *Lần chạy gần nhất*, *Tài sản có nhiều quy tắc nhất*.
- **Tab Quy tắc**: danh sách quy tắc — lọc theo tiêu chí, mức nghiêm trọng, trạng thái; **Chạy thử**, **Sửa**, **Tắt**, **Xóa** (đề xuất).
- **Tab Kết quả kiểm tra**: kết quả từng lần chạy.
- Nút **Tạo quy tắc** góc trên phải.

## Các loại kiểm tra (khi tạo quy tắc)

| Loại | Bản ghi bị coi là lỗi khi |
|---|---|
| Đầy đủ (không rỗng) | Trường NULL, rỗng hoặc chuỗi `'null'` |
| Duy nhất | Giá trị bị trùng (hoặc rỗng) |
| Chỉ gồm chữ số | Có ký tự khác 0–9 |
| Khớp mẫu (regex) | Không khớp biểu thức chính quy |
| Thuộc danh sách cho phép | Giá trị ngoài danh sách |
| Số trong khoảng | Ngoài [nhỏ nhất, lớn nhất] hoặc không phải số |
| Ngày dạng DDMMYYYY | Sai định dạng hoặc ngày không có thật |
| Tháng dạng YYYYMM | Sai định dạng |
| Toàn vẹn tham chiếu | Giá trị không có trong bảng tham chiếu |
| Kịp thời | Bản ghi mới nhất cũ hơn số ngày quy định (trường ngày giờ) |
| SQL tự viết (**chỉ ADMIN**) | Câu SELECT trả về các bản ghi vi phạm |

Mức nghiêm trọng: **Nghiêm trọng** (CRITICAL) · **Cao** · **Trung bình** · **Thấp**. Chỉ quy tắc mức Nghiêm trọng tham gia chặn xuất bản.

## Thao tác

### Tạo quy tắc kiểm tra
1. Bấm **Tạo quy tắc**; chọn bảng, cột, tiêu chí DAMA, loại kiểm tra và tham số (danh sách, khoảng, regex, bảng tham chiếu…), điều kiện lọc
   (nếu chỉ kiểm một phần dữ liệu), mức nghiêm trọng.
2. Bấm **Chạy thử**: xem số bản ghi lỗi và vài bản ghi mẫu — không ghi gì.
3. Gửi đề xuất; quy tắc áp dụng sau khi được duyệt. Câu SQL kiểm tra do **hệ thống sinh** từ biểu mẫu (tên bảng / cột được kiểm tra trên kho).

### Chạy kiểm tra
- Một quy tắc: tab **Quy tắc** → **Chạy**. Tất cả: **Chạy tất cả ngay**.
- Mỗi lượt ghi kết quả (số bản ghi lỗi / tổng, tỷ lệ đạt) vào lịch sử; xem ở tab **Kết quả kiểm tra** và tab *Chất lượng* của trang tài sản.

### Bật kiểm tra tự động
1. Bấm **Đặt lịch**, chọn phạm vi (mọi quy tắc đang bật, hoặc quy tắc của một bảng), giờ chạy (cron, mặc định 07:00 hằng ngày) và vai trò
   nhận cảnh báo (mặc định ADMIN, VNPT_STEWARD).
2. Quy tắc không đạt sẽ gửi thông báo trong ứng dụng (và e-mail / Teams nếu đã cấu hình).

### Chặn xuất bản dữ liệu kém chất lượng (ADMIN)
1. Tích **Chặn xuất bản khi chất lượng không đạt**.
2. Từ đó, trước khi thay dữ liệu của một model ([Biến đổi dữ liệu](12-bien-doi-du-lieu.md)), hệ thống chạy các quy tắc mức **Nghiêm trọng** của
   bảng đích trên **bảng tạm**; vi phạm thì **giữ nguyên dữ liệu cũ**, lượt chạy thất bại với lý do, hiện ở nhóm lỗi "Chất lượng" của
   [Giám sát & lịch chạy](15-giam-sat-lich-chay.md).

## Quy tắc và giới hạn
- Tối đa 2 lượt chạy đồng thời; mỗi câu kiểm tra tối đa 180 giây.
- Bản ghi lỗi mẫu che DLCN với người không phải ADMIN.
- Chặn xuất bản chỉ áp cho model chạy bằng màn Biến đổi dữ liệu; view CalcMap cũ do Java nạp chưa có cổng này.
- Hiện trạng 01/12/2026: lịch chạy hằng ngày đang **tắt**, chặn xuất bản đang **tắt**; lần kiểm tra gần nhất 15/10/2025.

## Mẹo
- Bấm một dòng ở *Kiểm tra lỗi nhiều nhất* để xem bản ghi lỗi mẫu.
- Quy tắc của một bảng cũng hiện ở tab *Chất lượng* của trang tài sản.

Liên quan: [Trang tài sản](04-trang-tai-san.md) · [Giám sát & lịch chạy](15-giam-sat-lich-chay.md) · [Phê duyệt](02-phe-duyet.md)
