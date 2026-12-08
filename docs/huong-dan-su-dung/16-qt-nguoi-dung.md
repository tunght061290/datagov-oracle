# 16 · Quản trị hệ thống — Người dùng

> **Menu**: Quản trị hệ thống › Người dùng · **Ai dùng**: chỉ ADMIN. Mọi thay đổi là đề xuất; **một ADMIN khác** duyệt rồi mới áp dụng

![Người dùng](../images/qt-nguoi-dung.png)

## Mục đích
Danh sách tài khoản: vai trò, trạng thái, đơn vị, phạm vi dữ liệu, lần hoạt động gần nhất. Thêm người dùng, khóa / mở khóa, đổi vai trò.

## Bố cục
- **Thanh bên trang Quản trị hệ thống**: *Người dùng* · *Vai trò & phân quyền* · *Cơ cấu tổ chức* · *Chính sách duyệt & thông báo* · *Nhật ký kiểm toán*.
- **Tìm** theo tài khoản, tên, email; lọc **Tất cả vai trò**, **Tất cả trạng thái**; tổng số tài khoản.
- **Bảng**: Tài khoản · Họ tên · Vai trò · Trạng thái (*Hoạt động* / *Đã khóa*) · Đơn vị · Phạm vi · Hoạt động gần nhất; nút **Đổi vai trò**,
  **Khóa** / **Mở khóa** từng dòng.
- Nút **Thêm người dùng** ở góc trên.

## Thao tác

### Thêm người dùng
1. Bấm **Thêm người dùng**, nhập tài khoản, họ tên, email, đơn vị, vai trò.
2. Gửi đề xuất; tài khoản dùng được sau khi một ADMIN khác duyệt (cache người dùng tự cập nhật trong ≤ 15 s).
3. Tài khoản đăng nhập bằng SSO chỉ cần tồn tại trong danh sách với vai trò đúng. Tài khoản đăng nhập bằng mật khẩu: quản trị đặt mật khẩu
   ban đầu (xem [tài liệu vận hành](../van-hanh/02-so-tay-van-hanh.md#73-sinh-mật-khẩu)) và yêu cầu người dùng đổi ở lần đăng nhập đầu.

### Đổi vai trò / khóa tài khoản
1. Tìm người dùng, bấm **Đổi vai trò** (chọn vai trò mới) hoặc **Khóa**.
2. Ghi lý do, gửi đề xuất. Sau khi duyệt, người dùng bị khóa không đăng nhập được; người đổi vai trò nhận menu mới ở lần tải trang sau.

## Lưu ý
- Mỗi người dùng có đúng **một vai trò**. Cần quyền khác → đổi vai trò hoặc chỉnh quyền của vai trò ở [Vai trò & phân quyền](17-qt-vai-tro-phan-quyen.md).
- Chỉ tài khoản ở trạng thái *Hoạt động* (`Enable`) đăng nhập được.
- Người dùng tự đổi mật khẩu ở menu tài khoản (góc trên bên phải).
- Định kỳ hằng tháng rà soát và khóa tài khoản của người đã nghỉ / chuyển công tác.

Liên quan: [Vai trò & phân quyền](17-qt-vai-tro-phan-quyen.md) · [Nhật ký kiểm toán](20-qt-nhat-ky-kiem-toan.md)
