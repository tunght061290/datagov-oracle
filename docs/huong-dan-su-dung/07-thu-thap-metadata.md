# 07 · Thu thập metadata tự động

> **Menu**: Quản trị dữ liệu › Danh mục dữ liệu › tab *Thu thập metadata* · **Ai dùng**: mọi người có menu Danh mục xem;
> **Chạy ngay, Đổi lịch, Đăng ký vào danh mục**: steward hoặc ADMIN

![Thu thập metadata](../images/thu-thap-metadata.png)

## Mục đích
Mỗi ngày hệ thống quét kho dữ liệu StarRocks (`vnptraw_daily`) và so với lần trước để phát hiện: **bảng mới**, **bảng đổi cấu trúc cột**
(thêm / bớt / đổi kiểu), **bảng đã xóa** và **bảng chưa có trong danh mục** — để steward đưa vào quản trị.

## Bố cục
- **Lịch thu thập**: giờ chạy hằng ngày (mặc định 05:30), kết quả lần gần nhất (số bảng / view, mới, đổi cấu trúc, đã xóa); nút **Đổi lịch**, **Chạy ngay**.
- **4 thẻ số**: Bảng mới (7 ngày) · Đổi cấu trúc (7 ngày) · Đã xóa khỏi kho · Chưa có trong danh mục.
- **Tab** tương ứng 4 nhóm; ô **Lọc theo tên bảng**; ô **Gồm bảng tạm / sao lưu** (`_TMP`, `_STG`, `_BK`, `TBENGEN_`…; mặc định ẩn).

## Thao tác

### Xử lý bảng mới / chưa có trong danh mục
1. Mở tab **Bảng mới** hoặc **Chưa có trong danh mục**.
2. Bấm tên bảng để xem danh sách cột; chọn các bảng cần quản trị và bấm **Đăng ký vào danh mục**.
3. Bảng xuất hiện trong *Danh mục dữ liệu* (sau khi tải lại trang); tiếp tục **Đề xuất cập nhật hồ sơ** cho từng bảng.

### Rà soát bảng đổi cấu trúc
1. Mở tab **Đổi cấu trúc**: mỗi dòng ghi cột thêm / bỏ / đổi kiểu (ví dụ `SO_TB VARCHAR(20)→VARCHAR(50)`).
2. Cập nhật mô tả cột mới ở [Chỉnh sửa hàng loạt cột](06-sua-hang-loat-cot.md); kiểm tra model / báo cáo bị ảnh hưởng ở [Lineage & tác động](08-lineage.md).

### Đổi giờ chạy hoặc chạy ngay
- **Đổi lịch**: chọn giờ chạy hằng ngày (cron), lưu.
- **Chạy ngay**: quét ngay (vài phút với hàng nghìn bảng); trang tự cập nhật trạng thái. Chỉ một lượt quét được chạy tại một thời điểm.

## Thông báo
Khi phát hiện bảng mới / đổi cấu trúc / đã xóa, hệ thống gửi thông báo cho ADMIN và VNPT_STEWARD (chuông), kèm liên kết tới trang này.

## Lưu ý
- Lần quét đầu tiên (25/11/2026) chỉ ghi nhận mốc: 8.143 bảng / view, 184.152 cột — chưa coi là "mới".
- **Hiện trạng 01/12/2026**: lịch quét 05:30 báo lỗi `ORA-01858` mỗi ngày từ 27/11 (lỗi phần mềm khi có bảng bị xóa khỏi kho,
  đã xác định nguyên nhân — xem [tài liệu vận hành](../van-hanh/06-xu-ly-su-co.md#4-các-vấn-đề-đang-mở)). Số liệu trên trang là của lần
  quét thành công gần nhất (26/11) cho tới khi lỗi được sửa.

Liên quan: [Danh mục dữ liệu](03-danh-muc-du-lieu.md) · [Chỉnh sửa hàng loạt cột](06-sua-hang-loat-cot.md) · [Lineage](08-lineage.md)
