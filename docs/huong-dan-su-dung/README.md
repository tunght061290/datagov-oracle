# Hướng dẫn sử dụng DataGov

Dành cho người dùng nghiệp vụ, người phân tích dữ liệu, người quản lý dữ liệu (steward) và quản trị viên.
Phiên bản 1.0 · 01/12/2026.

Mỗi trang mô tả một màn hình: mục đích, ai dùng được, bố cục, thao tác từng bước, quy tắc / giới hạn và lỗi thường gặp.
Trong ứng dụng, nút **Hướng dẫn** cạnh tiêu đề trang (hoặc phím **F1**) mở bản rút gọn của chính trang đó, kèm **tour từng bước**
tô sáng từng vùng trên màn hình.

![Ngăn hướng dẫn trong ứng dụng](../images/huong-dan-trong-ung-dung.png)

## Bắt đầu

| # | Màn hình | Vị trí trên menu |
|---|---|---|
| 00 | [Làm quen: đăng nhập, bố cục, tìm kiếm, thông báo, phím tắt](00-lam-quen.md) | Mọi màn hình |
| 01 | [Trang chủ](01-trang-chu.md) | Trang chủ |
| 02 | [Phê duyệt](02-phe-duyet.md) | Phê duyệt |

## Quản trị dữ liệu

| # | Màn hình | Vị trí trên menu |
|---|---|---|
| 03 | [Danh mục dữ liệu — tài sản dữ liệu](03-danh-muc-du-lieu.md) | Quản trị dữ liệu › Danh mục dữ liệu |
| 04 | [Trang tài sản dữ liệu (360°)](04-trang-tai-san.md) | Danh mục dữ liệu › bấm một tài sản |
| 05 | [Thuật ngữ nghiệp vụ](05-thuat-ngu.md) | Danh mục dữ liệu › Thuật ngữ |
| 06 | [Chỉnh sửa hàng loạt cột](06-sua-hang-loat-cot.md) | Danh mục dữ liệu › Chỉnh sửa hàng loạt cột |
| 07 | [Thu thập metadata tự động](07-thu-thap-metadata.md) | Danh mục dữ liệu › Thu thập metadata |
| 08 | [Lineage & tác động](08-lineage.md) | Quản trị dữ liệu › Lineage & tác động |
| 09 | [Chất lượng dữ liệu](09-chat-luong-du-lieu.md) | Quản trị dữ liệu › Chất lượng dữ liệu |
| 10 | [Bảo mật & dữ liệu cá nhân](10-bao-mat-dlcn.md) | Quản trị dữ liệu › Bảo mật & DLCN |

## Khai thác & Vận hành

| # | Màn hình | Vị trí trên menu |
|---|---|---|
| 11 | [SQL Workspace](11-sql-workspace.md) | Khai thác & Vận hành › SQL Workspace |
| 12 | [Biến đổi dữ liệu — danh sách model](12-bien-doi-du-lieu.md) | Khai thác & Vận hành › Biến đổi dữ liệu |
| 13 | [Biến đổi dữ liệu — trình soạn model](13-trinh-soan-model.md) | Biến đổi dữ liệu › mở một model |
| 14 | [Tham số dùng chung (biến @@)](14-tham-so-dung-chung.md) | Khai thác & Vận hành › Tham số dùng chung |
| 15 | [Giám sát & lịch chạy](15-giam-sat-lich-chay.md) | Khai thác & Vận hành › Giám sát & lịch chạy |

## Quản trị hệ thống (ADMIN)

| # | Màn hình | Vị trí trên menu |
|---|---|---|
| 16 | [Người dùng](16-qt-nguoi-dung.md) | Quản trị hệ thống › Người dùng |
| 17 | [Vai trò & phân quyền](17-qt-vai-tro-phan-quyen.md) | Quản trị hệ thống › Vai trò & phân quyền |
| 18 | [Cơ cấu tổ chức](18-qt-co-cau-to-chuc.md) | Quản trị hệ thống › Cơ cấu tổ chức |
| 19 | [Chính sách duyệt & thông báo](19-qt-chinh-sach-duyet.md) | Quản trị hệ thống › Chính sách duyệt & thông báo |
| 20 | [Nhật ký kiểm toán](20-qt-nhat-ky-kiem-toan.md) | Quản trị hệ thống › Nhật ký kiểm toán |

## Tra cứu

- [21 · Danh mục chức năng theo vai trò](21-danh-muc-chuc-nang.md) — mọi chức năng, ở màn hình nào, ai làm được, có cần duyệt không.
- [Thuật ngữ dùng trong tài liệu](21-danh-muc-chuc-nang.md#thuật-ngữ).

## Nguyên tắc chung cần nhớ

1. **Đề xuất → duyệt.** Sửa dữ liệu quản trị (hồ sơ tài sản, mô tả cột, thuật ngữ, dữ liệu bảng tham số, quy tắc chất lượng,
   tham số `@@`, người dùng, vai trò…) tạo một **đề xuất**; dữ liệu thật chỉ đổi khi người có quyền duyệt. Người đề xuất không tự duyệt.
2. **Menu theo vai trò.** Bạn chỉ thấy những menu vai trò của mình được bật; nút nào không dùng được sẽ ẩn hoặc mờ.
3. **Dữ liệu cá nhân luôn được che** với người không có quyền xem rõ, kể cả khi đổi tên cột hay lồng câu truy vấn.
4. **Mọi thao tác quan trọng đều được ghi nhật ký**: đề xuất, quyết định, truy vấn SQL, chạy quy tắc, lưu khẩn cấp.
