# 00 · Làm quen với DataGov

DataGov là nơi quản trị dữ liệu tập trung: tra cứu danh mục tài sản dữ liệu và thuật ngữ nghiệp vụ, theo dõi dòng chảy dữ liệu
(lineage), kiểm tra chất lượng, bảo vệ dữ liệu cá nhân, truy vấn và xây dựng model SQL trên kho dữ liệu phân tích StarRocks.
Mọi thay đổi dữ liệu quản trị đi theo nguyên tắc **đề xuất → duyệt**.

## 1. Đăng nhập

![Trang đăng nhập](../images/dang-nhap.png)

1. Mở địa chỉ DataGov do quản trị cung cấp (dạng `http://<máy chủ>:8080/`). Nên dùng Chrome hoặc Edge bản mới.
2. Chọn một trong hai cách:
   - **Đăng nhập bằng tài khoản**: nhập *Tên đăng nhập* và *Mật khẩu* (biểu tượng con mắt để hiện / ẩn mật khẩu), nhấn **Enter**.
   - **Đăng nhập qua VNPT SSO (CAS)**: chuyển sang trang xác thực tập trung của VNPT, đăng nhập xong tự quay về DataGov.
3. Sau khi đăng nhập, DataGov mở **Trang chủ**.

Quy tắc phiên làm việc:

| Tình huống | Hệ thống xử lý |
|---|---|
| Tài khoản đang mở ở máy khác và còn thao tác trong 5 phút gần nhất | Từ chối đăng nhập mới: "Người dùng đang login ở máy khác và đang hoạt động" |
| Tài khoản đang mở ở máy khác nhưng đã rảnh | Máy cũ bị đăng xuất, máy mới vào bình thường |
| Không thao tác 60 phút | Tự đăng xuất |
| Tài khoản bị khóa / chưa kích hoạt | Báo sai tài khoản hoặc mật khẩu — liên hệ quản trị |

Cần tài khoản hoặc thêm quyền: liên hệ nhóm quản trị VNPT COE Big Data (hoặc dùng **Gửi yêu cầu quyền** trên bảng cần dùng).

## 2. Bố cục chung

![Bố cục chung — Trang chủ](../images/trang-chu.png)

| Vùng | Có gì |
|---|---|
| **Thanh bên trái** | Nhóm menu: *Trang chủ · Phê duyệt*; **Quản trị dữ liệu** (Danh mục dữ liệu, Lineage & tác động, Chất lượng dữ liệu, Bảo mật & DLCN); **Khai thác & Vận hành** (SQL Workspace, Biến đổi dữ liệu, Tham số dùng chung, Giám sát & lịch chạy); cuối thanh: *Quản trị hệ thống* (chỉ ADMIN) và *Đăng xuất*. Rê chuột lên một mục để xem mô tả. Số đỏ cạnh *Phê duyệt* = số đề xuất đang chờ bạn |
| **Nút ☰** (góc trên trái) hoặc **Ctrl + \\** | Thu gọn thanh bên chỉ còn biểu tượng / mở rộng lại; trình duyệt nhớ lựa chọn |
| **Ô tìm kiếm giữa thanh đầu** | Tìm nhanh toàn hệ thống (mục 3) |
| **Nút ?** | Mở hướng dẫn của màn hình đang xem |
| **Mặt trăng / mặt trời** | Đổi giao diện tối / sáng (các màn nhúng như SQL Workspace đổi theo) |
| **Chuông** | Thông báo (mục 4) |
| **Tên tài khoản** (góc phải) | Tên, vai trò; menu *Chế độ giao diện*, *Đổi mật khẩu*, *Hướng dẫn & phím tắt*, *Đăng xuất* |
| **Đầu mỗi trang** | Dòng điều hướng (breadcrumb) và nút **Hướng dẫn** cạnh tiêu đề |

## 3. Tìm nhanh mọi thứ

1. Nhấn **/** hoặc **Ctrl + K** ở bất kỳ đâu (hoặc bấm vào ô tìm kiếm).
2. Gõ vài chữ, **không cần dấu**: "mo ta campaign" vẫn ra "Mô tả Campaign". Kết quả gồm màn hình, tài sản, bảng, cột, thuật ngữ,
   model SQL, biến `@@`.
3. Lọc nhanh bằng tiền tố: `col:` cột · `model:` model SQL · `kpi:` chỉ tiêu · `pii:` dữ liệu cá nhân · `var:` biến `@@` ·
   `owner:` chủ sở hữu (ví dụ `owner:tuanpt`).
4. Mũi tên lên / xuống để chọn, **Enter** để mở, **Tab** để đổi nhóm kết quả. Enter khi chưa chọn kết quả nào → mở *Danh mục dữ liệu*
   với đúng từ khóa đó.

Bấm vào ô tìm kiếm khi chưa gõ gì sẽ mở bảng **lối tắt**: đi nhanh tới các màn hình, mục xem gần đây, tạo mới.

## 4. Thông báo

Chuông trên thanh đầu hiện số thông báo chưa đọc (cập nhật khoảng 45 giây một lần): đề xuất của bạn được duyệt / bị từ chối, đề xuất
cần bạn duyệt, kho dữ liệu có thay đổi cấu trúc, quy tắc chất lượng không đạt… Bấm vào một thông báo để mở thẳng đối tượng liên quan.
Nếu quản trị bật, thông báo cũng được gửi qua e-mail / Microsoft Teams.

## 5. Hướng dẫn trong ứng dụng

- Nút **Hướng dẫn** cạnh tiêu đề trang, nút **?** trên thanh đầu hoặc phím **F1**: mở ngăn hướng dẫn của đúng màn hình đang xem
  (mục đích, ai dùng được, bố cục, các bước thao tác, mẹo).
- **Tour từng bước**: tô sáng từng vùng trên màn hình kèm giải thích.
- **Bản in / PDF**: in toàn bộ hướng dẫn.

![Tour từng bước](../images/huong-dan-tour.png)

## 6. Phím tắt

| Phím | Tác dụng |
|---|---|
| **/** hoặc **Ctrl + K** | Tìm nhanh toàn hệ thống |
| **F1** | Hướng dẫn của màn hình hiện tại |
| **Esc** | Đóng hộp thoại / ngăn trượt |
| **Ctrl + \\** | Thu gọn / mở rộng thanh bên |
| **Ctrl + Enter** | Chạy câu SQL (SQL Workspace) / chạy thử model (Biến đổi dữ liệu) |
| **Ctrl + S** | Lưu câu truy vấn / lưu model |
| **@@** (khi soạn SQL) | Gợi ý biến dùng chung |
| **Shift + Alt + F** | Định dạng câu SQL (SQL Workspace) |
| **Alt + N** | Tab truy vấn mới (SQL Workspace) |

## 7. Đề xuất và duyệt — quy trình chung

1. Ở màn hình nghiệp vụ, sửa nội dung rồi bấm **Gửi đề xuất** / **Xem lại & gửi duyệt**.
2. Xem lại bảng so sánh *Hiện tại → Đề xuất*, ghi **lý do** cho người duyệt. Dữ liệu thật **chưa đổi**.
3. Người duyệt nhận thông báo, vào *Phê duyệt → Chờ tôi duyệt*, bấm **Duyệt và áp dụng** hoặc **Từ chối** (bắt buộc ghi chú).
4. Bạn nhận kết quả ở chuông; theo dõi ở *Phê duyệt → Tôi đã gửi*.

![Xem lại và gửi duyệt](../images/gui-duyet.png)

Thay đổi chưa gửi được giữ khi bạn còn ở trang; rời trang, đổi tab hoặc mở màn hình khác thì hệ thống hỏi trước khi bỏ.

## 8. Đổi mật khẩu, đăng xuất

- **Đổi mật khẩu**: bấm tên tài khoản (góc phải) → *Đổi mật khẩu* (áp dụng cho tài khoản DataGov; tài khoản SSO đổi ở hệ thống SSO).
- **Đăng xuất**: mục *Đăng xuất* cuối thanh bên hoặc trong menu tài khoản; hệ thống hỏi xác nhận.
