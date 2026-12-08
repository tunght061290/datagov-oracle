# 18 · Quản trị hệ thống — Cơ cấu tổ chức

> **Menu**: Quản trị hệ thống › Cơ cấu tổ chức · **Ai dùng**: chỉ ADMIN · **Chỉ xem**

## Mục đích
Cây đơn vị và nhân sự (lấy từ dữ liệu nhân sự HRM trên kho), dùng để chọn chủ sở hữu dữ liệu, người quản lý và phạm vi dữ liệu theo đơn vị.

## Bố cục
- **Cây tổ chức**: một gốc (Tập đoàn VNPT, theo tên đầy đủ trong dữ liệu nhân sự), các đơn vị con theo đường dẫn cấp trên; số đơn vị; nguồn đồng
  bộ từ hệ thống nhân sự HRM.
- Ô **Tìm đơn vị theo tên hoặc mã…**; nút **Thu gọn**.
- Mỗi đơn vị liệt kê nhân sự (mỗi người đếm một lần); nhân sự chưa khớp đơn vị nào được báo riêng.

## Thao tác

### Tra cứu ai phụ trách dữ liệu của một đơn vị
1. Gõ tên hoặc mã đơn vị vào ô tìm, mở đơn vị để xem nhân sự.
2. Dùng tên người phụ trách khi đề xuất chủ sở hữu / người quản lý ở hồ sơ tài sản; ở Danh mục dữ liệu gõ `owner:<tài khoản>` để xem tài sản họ phụ trách.

## Lưu ý
- Cơ cấu tổ chức chỉ đọc: muốn sửa, sửa ở hệ thống nhân sự nguồn.
- Bảng nhân sự trên kho hiện là **bản mẫu** (lấy 2.000 dòng / bảng theo chế độ đồng bộ mẫu), nên cây có thể thiếu đơn vị / nhân sự so với thực tế
  cho tới khi dữ liệu nhân sự được đồng bộ đầy đủ.

Liên quan: [Người dùng](16-qt-nguoi-dung.md) · [Danh mục dữ liệu](03-danh-muc-du-lieu.md)
