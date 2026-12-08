# 17 · Quản trị hệ thống — Vai trò & phân quyền

> **Menu**: Quản trị hệ thống › Vai trò & phân quyền · **Ai dùng**: chỉ ADMIN; thay đổi là đề xuất, một ADMIN khác duyệt

![Vai trò & phân quyền](../images/qt-vai-tro.png)

## Mục đích
Mỗi người dùng có một vai trò. Vai trò quyết định **menu nào hiện ra**, **tính năng nào dùng được** và **bảng tham số nào được xem / đề xuất sửa**.

## Bố cục
- **Bên trái**: ô tìm vai trò, nút **Tạo**; danh sách vai trò — mã, mô tả, nhãn mức (*Quản trị* / *Kỹ sư* / *Phân tích dữ liệu* / *Chỉ xem*),
  số người dùng, số menu, nhãn *steward*.
- **Bên phải**: vai trò đang chọn (mã, mô tả, số người dùng), nút **Sao chép quyền từ vai trò khác…**, và 3 tab:

| Tab | Nội dung |
|---|---|
| **Menu & tính năng** | *Menu được thấy*: công tắc từng menu theo nhóm (Trang chủ, Phê duyệt luôn có). *Tính năng*: **Mức dùng SQL Workspace & Biến đổi dữ liệu** (Chỉ xem · Phân tích · Kỹ sư · Quản trị), **Quản lý dữ liệu (steward)**, **Xem dữ liệu cá nhân không bị che** (kèm số chính sách che vai trò đang được miễn), **Duyệt đề xuất thay đổi** (đổi ở Chính sách duyệt) |
| **Người dùng** | Ai đang mang vai trò này |
| **Bảng tham số được dùng** | Mỗi bảng tham số: **Không** · **Xem** · **Đề xuất sửa** |

![Bảng tham số được dùng](../images/qt-vai-tro-bang-tham-so.png)

## Ý nghĩa các mức dùng

| Mức | SQL Workspace | Biến đổi dữ liệu |
|---|---|---|
| Chỉ xem | Không chạy được truy vấn | Xem model, phả hệ, kiểm tra cú pháp |
| Phân tích | Chạy truy vấn, xuất CSV / Excel | + Chạy thử, tạo biến, lưu model của mình |
| Kỹ sư | Như Phân tích | + Lưu mọi model, nạp dữ liệu, lập lịch, chạy luồng / đồng bộ nguồn |
| Quản trị | Như Phân tích | + Chạy toàn bộ kho |

Mức mặc định khi chưa cấu hình: theo vai trò (ADMIN, VNPT_ADMIN, SYSTEMOWNER = Quản trị; VNPT_DE, VNPT_EXTRACTOR, VNPT_IT_JOB, VNPT_PARAM_ADMIN = Kỹ sư;
VNPT_PARAM, VNPT_DA, VNPT_STEWARD, VNPT_USE_EDITOR… = Phân tích; còn lại = Chỉ xem). Vai trò mức Quản trị không bị hạ mức từ màn hình này.

Menu mặc định khi chưa cấu hình: *Danh mục, Lineage, Chất lượng, Giám sát* từ mức Chỉ xem; *Bảo mật & DLCN, SQL Workspace, Biến đổi dữ liệu,
Tham số dùng chung* từ mức Phân tích.

## Thao tác

### Tạo vai trò mới
1. Bấm **Tạo**, đặt mã và tên vai trò.
2. Dùng **Sao chép quyền từ vai trò khác…** để bắt đầu từ một vai trò gần giống, rồi bật / tắt menu và tính năng.
3. Ở tab **Bảng tham số được dùng**, chọn Không / Xem / Đề xuất sửa cho từng bảng.
4. Gửi đề xuất; ADMIN khác duyệt.

### Thu hẹp quyền của một vai trò
1. Xem tab **Người dùng** để biết ai bị ảnh hưởng.
2. Tắt menu không cần — menu bị tắt **ẩn khỏi thanh bên và bị chặn ở máy chủ**.
3. Hạ mức SQL Workspace & Biến đổi dữ liệu nếu cần; gửi đề xuất.

### Cho phép một vai trò xem DLCN không bị che
Bật **Xem dữ liệu cá nhân không bị che** (tương đương thêm vai trò vào danh sách miễn của các chính sách che). Chỉ cấp cho vai trò thật sự cần,
vì mọi người mang vai trò sẽ thấy dữ liệu rõ trong SQL Workspace và màn chạy thử.

## Lưu ý
- Thay đổi có hiệu lực trong khoảng 1 phút sau khi được duyệt (người dùng tải lại trang để thấy menu mới).
- Bộ cờ Thêm / Sửa / Xóa của giao diện cũ được gộp thành hai mức *Xem* / *Đề xuất sửa*: mọi thay đổi dữ liệu đều đi qua đề xuất.
- Người được duyệt đề xuất cấu hình ở [Chính sách duyệt & thông báo](19-qt-chinh-sach-duyet.md), không ở đây.

Liên quan: [Người dùng](16-qt-nguoi-dung.md) · [Chính sách duyệt](19-qt-chinh-sach-duyet.md) · [Bảo mật & DLCN](10-bao-mat-dlcn.md)
