# Bộ tài liệu VNPT DataGov

Phiên bản 1.0 · 01/12/2026 · áp dụng cho hệ thống đang chạy trên máy chủ ứng dụng DataGov (cổng web 8080).

DataGov là nền tảng quản trị và khai thác dữ liệu tập trung của VNPT COE Big Data. Trên cùng một giao diện web tiếng Việt,
người dùng tra cứu danh mục tài sản dữ liệu và thuật ngữ nghiệp vụ, đề xuất và phê duyệt thay đổi (maker – checker), theo dõi
dòng chảy dữ liệu (lineage), kiểm tra chất lượng, bảo vệ dữ liệu cá nhân theo Nghị định 13/2023/NĐ-CP, truy vấn kho dữ liệu
StarRocks và xây dựng các model biến đổi dữ liệu chạy hằng ngày.

## Bộ tài liệu gồm ba phần

| Phần | Dành cho | Nội dung |
|---|---|---|
| [GIOITHIEU_DATAGOV.pptx](GIOITHIEU_DATAGOV.pptx) | Lãnh đạo, đơn vị nghiệp vụ, người dùng mới | Tài liệu giới thiệu sản phẩm: bài toán, kiến trúc, chức năng chính kèm ảnh màn hình, quản trị và bảo mật, số liệu hiện trạng |
| [Hướng dẫn sử dụng](huong-dan-su-dung/README.md) | Người dùng nghiệp vụ, người quản lý dữ liệu (steward), quản trị viên | Từng màn hình: mục đích, ai dùng được, bố cục, các thao tác từng bước, quy tắc và giới hạn, lỗi thường gặp; bảng tổng hợp mọi chức năng theo vai trò |
| [Tài liệu vận hành](van-hanh/README.md) | Nhóm vận hành, kỹ sư dữ liệu, quản trị hệ thống | Kiến trúc, sổ tay vận hành hằng ngày, triển khai và cập nhật, cấu hình, phân quyền và bảo mật, xử lý sự cố, sao lưu và phục hồi |

## Đọc nhanh theo vai trò

- **Lần đầu dùng DataGov**: [Làm quen](huong-dan-su-dung/00-lam-quen.md) → [Trang chủ](huong-dan-su-dung/01-trang-chu.md) → [Danh mục dữ liệu](huong-dan-su-dung/03-danh-muc-du-lieu.md).
- **Người phân tích dữ liệu (DA)**: [SQL Workspace](huong-dan-su-dung/11-sql-workspace.md), [Biến đổi dữ liệu](huong-dan-su-dung/12-bien-doi-du-lieu.md), [Tham số dùng chung](huong-dan-su-dung/14-tham-so-dung-chung.md).
- **Người quản lý dữ liệu (steward)**: [Phê duyệt](huong-dan-su-dung/02-phe-duyet.md), [Chỉnh sửa hàng loạt cột](huong-dan-su-dung/06-sua-hang-loat-cot.md), [Chất lượng](huong-dan-su-dung/09-chat-luong-du-lieu.md), [Bảo mật & DLCN](huong-dan-su-dung/10-bao-mat-dlcn.md).
- **Quản trị viên (ADMIN)**: [Quản trị hệ thống](huong-dan-su-dung/16-qt-nguoi-dung.md) và [Phân quyền & bảo mật](van-hanh/05-phan-quyen-bao-mat.md).
- **Người trực vận hành**: [Sổ tay vận hành hằng ngày](van-hanh/02-so-tay-van-hanh.md) và [Xử lý sự cố](van-hanh/06-xu-ly-su-co.md).

## Nguồn của tài liệu

Nội dung được đối chiếu với mã nguồn và dữ liệu thật ngày 01/12/2026: cấu hình dịch vụ `ops\services.psd1`, gateway `index.js`,
dịch vụ Java `datagov\`, API Python `service\Ora2SrCompiler\dg\`, giao diện `public\`, bảng cấu hình `DG_SETTING`, `DG_SCHEDULE`
trên Oracle. Ảnh màn hình trong `images\` được chụp bằng bộ kiểm thử giao diện trên môi trường staging ngày 26/11/2026
(cùng menu, cùng bố cục với production).

Hướng dẫn hiển thị trong ứng dụng (nút **Hướng dẫn**, phím **F1**) lấy từ `public/js/main/dg-ws-help-content.js`; bản
Markdown tự sinh của nó nằm ở `document/huong-dan/`. Khi giao diện thay đổi, cập nhật cả file trợ giúp đó và trang tương ứng
trong `docs/huong-dan-su-dung/`.

## Cấu trúc thư mục

```
docs\
├─ README.md                       trang này
├─ GIOITHIEU_DATAGOV.pptx          tài liệu giới thiệu sản phẩm (PowerPoint)
├─ huong-dan-su-dung\              hướng dẫn sử dụng từng màn hình (00–20) + danh mục chức năng (21)
├─ van-hanh\                       tài liệu vận hành (01–07)
└─ images\                         ảnh màn hình dùng trong tài liệu
```
