# 02 · Phê duyệt

> **Menu**: Phê duyệt · **Ai dùng**: mọi người dùng (xem đề xuất của mình); người duyệt (duyệt / từ chối)

![Phê duyệt — chi tiết một đề xuất](../images/phe-duyet.png)

## Mục đích
Hộp thư đề xuất thay đổi: duyệt hoặc từ chối đề xuất của người khác, theo dõi đề xuất của chính bạn và tra cứu lịch sử quyết định.

## Ai dùng được

| Người dùng | Thấy |
|---|---|
| **Người duyệt** — mặc định `ADMIN`, `VNPT_ADMIN`, `VNPT_STEWARD`, hoặc vai trò được cấu hình riêng cho từng bảng ở *Chính sách duyệt* | Tab **Chờ tôi duyệt** |
| **Mọi người dùng** | **Tôi đã gửi** và **Lịch sử** |
| Đề xuất trên bảng phân quyền, chính sách che, vai trò, người dùng | Chỉ **ADMIN** duyệt — và phải là ADMIN khác người đề xuất |

Người đề xuất **không** tự duyệt được đề xuất của mình (trừ bảng được cấu hình cho phép tự duyệt).

## Bố cục
- **3 tab**: *Chờ tôi duyệt* (số = đề xuất đang chờ bạn), *Tôi đã gửi*, *Lịch sử*.
- **Thẻ lọc** theo loại (Dữ liệu, Hồ sơ tài sản, Thuật ngữ, Cột, Quy tắc chất lượng…) và ô tìm theo tiêu đề, mã `#đề xuất`, người đề xuất.
- **Bên trái**: danh sách đề xuất (tiêu đề, mã, người gửi, thời điểm, lý do, trạng thái).
- **Bên phải**: chi tiết — người đề xuất (kèm vai trò), thời điểm, bảng, loại (Thêm / Sửa / Xóa), số dòng, vai trò được duyệt, **lý do**,
  bảng **Thay đổi đề xuất** so sánh *Hiện tại → Đề xuất* cho từng trường; ô **Ghi chú**; nút **Duyệt và áp dụng**, **Từ chối**.

## Thao tác

### Duyệt một đề xuất
1. Mở tab **Chờ tôi duyệt**, chọn đề xuất ở danh sách trái.
2. Đọc **lý do** và bảng **Thay đổi đề xuất**: trường nào đổi từ giá trị nào sang giá trị nào (ø = trống); dòng thêm / xóa được đánh dấu.
3. Bấm **Duyệt và áp dụng**: hệ thống ghi thay đổi vào dữ liệu thật trong một giao dịch, lưu lịch sử và báo cho người đề xuất.
4. Hoặc ghi **Ghi chú** (bắt buộc) rồi bấm **Từ chối**; người đề xuất nhận được lý do.

### Theo dõi đề xuất của bạn
1. Mở tab **Tôi đã gửi**. Trạng thái: *Chờ duyệt*, *Đã duyệt*, *Từ chối*, *Lỗi áp dụng*.
2. Đề xuất còn chờ duyệt có thể **bổ sung ghi chú** hoặc **hủy**.

### Tra cứu một quyết định cũ
Mở tab **Lịch sử**, tìm theo mã `#`, tiêu đề hoặc người đề xuất; mở để xem diff, người duyệt và ghi chú.

## Trạng thái đề xuất

| Trạng thái | Ý nghĩa |
|---|---|
| Chờ duyệt | Đã gửi, dữ liệu thật chưa đổi |
| Đã duyệt | Đã áp dụng vào dữ liệu thật |
| Từ chối | Người duyệt từ chối (có ghi chú) |
| Lỗi áp dụng | Lúc duyệt, dữ liệu đã bị người khác đổi sau khi đề xuất được tạo, hoặc vi phạm ràng buộc của bảng — gửi đề xuất mới trên dữ liệu hiện tại |
| Khẩn cấp | ADMIN lưu trực tiếp trong chế độ khẩn cấp (có lý do và diff) |

## Lưu ý
- Bấm vào thông báo ở chuông để mở thẳng đề xuất liên quan.
- Duyệt đề xuất **Xin quyền** (chỉ ADMIN) là cấp quyền thật cho **vai trò** của người xin.
- Duyệt hồ sơ tài sản ở trạng thái "Đã công bố" là chứng nhận hồ sơ trong 12 tháng.

Liên quan: [Chính sách duyệt & thông báo](19-qt-chinh-sach-duyet.md) · [Trang tài sản](04-trang-tai-san.md) · [Thuật ngữ](05-thuat-ngu.md) · [Nhật ký kiểm toán](20-qt-nhat-ky-kiem-toan.md)
