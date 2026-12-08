---
screen: general
title: Làm quen với DataGov
menu: Mọi màn hình
source: public/js/main/dg-ws-help-content.js
---

# Làm quen với DataGov

**Vị trí:** Mọi màn hình  
**Mở hướng dẫn trong ứng dụng:** nút **Hướng dẫn** cạnh tiêu đề trang, nút **?** trên thanh đầu hoặc phím **F1**.

**Mục đích:** DataGov là nơi quản trị dữ liệu tập trung: tra cứu danh mục tài sản dữ liệu và thuật ngữ nghiệp vụ, theo dõi dòng chảy dữ liệu (lineage), kiểm tra chất lượng, bảo vệ dữ liệu cá nhân, truy vấn và xây dựng model SQL trên kho. Mọi thay đổi dữ liệu quản trị đi theo nguyên tắc **đề xuất → duyệt**: người đề xuất không tự duyệt được, mỗi quyết định đều được lưu lịch sử.

## Ai dùng được

- Mọi tài khoản đã đăng nhập. Menu nhìn thấy được tùy theo vai trò (ADMIN cấu hình ở Quản trị hệ thống → Vai trò & phân quyền).

## Bố cục màn hình

- **Thanh bên trái**: các nhóm menu Trang chủ · Phê duyệt, Quản trị dữ liệu, Khai thác & Vận hành; Quản trị hệ thống (chỉ ADMIN) ở cuối. Nút ☰ góc trên thu gọn / mở rộng thanh bên (Ctrl + \).
- **Ô tìm kiếm trên cùng**: tìm bảng, cột, thuật ngữ, model SQL, biến @@… ở bất kỳ màn hình nào. Gõ tiền tố để lọc nhanh: `col:` cột, `model:` model SQL, `kpi:` chỉ tiêu, `pii:` dữ liệu cá nhân, `var:` biến @@, `owner:` chủ sở hữu.
- **Nút ?**: mở hướng dẫn của màn hình đang xem. **Mặt trăng / mặt trời**: đổi giao diện tối / sáng. **Chuông**: thông báo (đề xuất được duyệt, bị từ chối, cần bạn duyệt…).
- **Mỗi trang** có dòng điều hướng (breadcrumb) ở đầu và nút **Hướng dẫn** cạnh tiêu đề.

## Luồng 1 — Đề xuất và duyệt một thay đổi

1. Ở màn hình nghiệp vụ (hồ sơ tài sản, thuật ngữ, dữ liệu bảng tham số, mô tả cột, quy tắc chất lượng, người dùng…), sửa nội dung rồi bấm **Gửi đề xuất** / **Xem lại & gửi duyệt**.
2. Ghi lý do cho người duyệt (nên ghi rõ căn cứ). Dữ liệu thật **chưa đổi** cho tới khi được duyệt.
3. Người có quyền duyệt nhận thông báo, vào **Phê duyệt → Chờ tôi duyệt**, xem so sánh Hiện tại → Đề xuất và bấm **Duyệt và áp dụng** hoặc **Từ chối** (bắt buộc ghi chú).
4. Bạn nhận thông báo kết quả ở chuông; trạng thái đề xuất xem ở **Phê duyệt → Tôi đã gửi**.

## Luồng 2 — Tìm nhanh bất cứ thứ gì

1. Nhấn phím **/** (hoặc bấm vào ô tìm kiếm trên cùng).
2. Gõ vài chữ, không cần dấu ("mo ta campaign" vẫn ra "Mô tả Campaign"). Mũi tên lên / xuống để chọn, **Enter** để mở, **Tab** để đổi nhóm kết quả.
3. Enter khi chưa chọn kết quả nào sẽ mở trang Danh mục dữ liệu với đúng từ khóa đó.

## Mẹo

- Phím tắt: **/** tìm kiếm · **F1** hướng dẫn màn hình hiện tại · **Esc** đóng hộp thoại / ngăn trượt · **Ctrl + \** thu gọn thanh bên.
- Trong SQL Workspace và Biến đổi dữ liệu: **Ctrl + Enter** chạy, **Ctrl + S** lưu, gõ **@@** để chèn biến dùng chung.
- Thay đổi chưa gửi được giữ khi bạn còn ở trang; rời trang, đổi tab hoặc mở màn hình khác thì hệ thống hỏi trước khi bỏ.

## Tour trong ứng dụng

Bấm **Xem hướng dẫn từng bước** trong ngăn Hướng dẫn để được chỉ lần lượt:

1. **Thanh menu** — Các phân hệ của DataGov. Rê chuột lên một mục để xem mô tả; menu hiển thị theo vai trò của bạn.
2. **Tìm kiếm mọi thứ** — Bảng, cột, thuật ngữ, model SQL, biến @@. Nhấn phím / ở bất kỳ đâu để mở nhanh; gõ col:, kpi:, pii:… để lọc.
3. **Thông báo** — Đề xuất của bạn được duyệt / bị từ chối, việc cần bạn duyệt, cảnh báo chất lượng.
4. **Hướng dẫn** — Mở hướng dẫn của đúng màn hình đang xem (hoặc nhấn F1).

## Xem thêm

- [Trang chủ](01-home.md)
- [Phê duyệt](02-inbox.md)
- [Danh mục dữ liệu — Tài sản dữ liệu](03-explore.md)
