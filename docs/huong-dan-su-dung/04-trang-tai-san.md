# 04 · Trang tài sản dữ liệu (360°)

> **Mở từ**: Danh mục dữ liệu (bấm một tài sản), kết quả tìm kiếm, Lineage, thông báo · **Ai dùng**: mọi người dùng trong phạm vi vai trò

![Trang tài sản — tab Dữ liệu của bảng tham số](../images/tai-san-du-lieu.png)

## Mục đích
Mọi thông tin về một bảng / view: mô tả nghiệp vụ, từ điển cột, chất lượng, quan hệ, nơi sử dụng, lịch sử thay đổi và hồ sơ quản trị
(chủ sở hữu, người quản lý, phân loại, DLCN). Với **bảng tham số nghiệp vụ** còn có tab **Dữ liệu** để xem và đề xuất sửa dữ liệu.

## Ai làm được gì

| Việc | Ai |
|---|---|
| Xem hồ sơ, cột, quan hệ, lịch sử | Mọi người dùng thấy được tài sản |
| **Đề xuất cập nhật hồ sơ**, **Sửa hàng loạt** cột | Chủ sở hữu, người quản lý của tài sản, steward hoặc ADMIN |
| **Sửa dữ liệu** bảng tham số | Vai trò có bảng đó ở mức *Đề xuất sửa*; cột nhạy cảm bị che, cột ẩn theo vai trò không hiển thị |
| **Gửi yêu cầu quyền** (bảng chưa có quyền) | Mọi người dùng; chỉ ADMIN duyệt |

## Bố cục
- **Đầu trang**: tên, mã kỹ thuật (bấm biểu tượng để sao chép), nhãn trạng thái / loại / hệ thống / số dòng; các nút:
  **Đề xuất cập nhật hồ sơ** · **Theo dõi** (☆ — tài sản hiện ở "Xem gần đây" trên Trang chủ) · **Truy vấn SQL** (mở SQL Workspace với
  câu `SELECT` sẵn) — hoặc **Sửa dữ liệu** với bảng tham số · menu **⋯**.
- **Các tab** (tùy loại tài sản): bảng / view trên kho có *Tổng quan · Cột · Chất lượng · Quan hệ · Sử dụng · Lịch sử*;
  bảng tham số nghiệp vụ có *Tổng quan · Dữ liệu · Cột · Quan hệ · Lịch sử*.
- **Tổng quan**: mô tả; **Gợi ý mô tả** (ghép từ tên hệ thống và mô tả cột — bấm **Dùng gợi ý** để đưa vào đề xuất); thuật ngữ có thể liên
  quan; các con số (số cột, cột DLCN, xây từ, được dùng bởi, điểm hồ sơ).
- **Cột bên phải**: **Hồ sơ dữ liệu** (điểm, chủ sở hữu, người quản lý, phụ trách kỹ thuật, miền, phân loại, DLCN, mức truy cập),
  **Còn thiếu** (mục cần bổ sung để đạt điểm tối đa), **Chỉ số kỹ thuật**.

| Tab | Nội dung |
|---|---|
| Dữ liệu | (bảng tham số) Lưới dữ liệu: phân trang / lọc / sắp xếp trên máy chủ, lọc ở dòng đầu mỗi cột, bấm tên cột để sắp xếp |
| Cột | Từ điển cột: tên, kiểu, mô tả, thuật ngữ, nhãn DLCN, phân loại; nút **Sửa hàng loạt** |
| Chất lượng | Quy tắc chất lượng của bảng và kết quả lần kiểm tra gần nhất |
| Quan hệ | Bảng này được xây từ bảng nào, được dùng bởi view / model nào |
| Sử dụng | Nơi dùng (model, view, báo cáo) |
| Lịch sử | Các đề xuất / thay đổi đã áp dụng trên tài sản |

## Thao tác

### Bổ sung hồ sơ tài sản
1. Bấm **Đề xuất cập nhật hồ sơ** (hoặc **Dùng gợi ý** ở khung *Gợi ý mô tả*).
2. Điền mô tả, chủ sở hữu, người quản lý dữ liệu, miền, phân loại theo Luật Dữ liệu, xác nhận DLCN, mức truy cập.
3. Ghi lý do và gửi đề xuất — ADMIN / steward duyệt. Duyệt hồ sơ ở trạng thái "Đã công bố" là **chứng nhận trong 12 tháng**
   (quá hạn sẽ vào nhóm "Quá hạn rà soát").

### Sửa mô tả, thuật ngữ, nhãn của nhiều cột
1. Mở tab **Cột**, bấm **Sửa hàng loạt** — trình sửa mở rộng toàn trang (giống màn [Chỉnh sửa hàng loạt cột](06-sua-hang-loat-cot.md)).
2. Sửa từng ô hoặc tích nhiều cột rồi dùng **Gán nhãn DLCN / Gán phân loại / Gán thuật ngữ**.
3. **Bỏ thay đổi** đưa các ô về giá trị ban đầu và vẫn ở lại trình sửa; **Đóng** (trên tiêu đề) quay về danh sách cột. Gửi bằng **Gửi đề xuất**.

### Sửa dữ liệu bảng tham số
1. Mở tab **Dữ liệu**, bấm **Sửa dữ liệu** để bật chế độ soạn đề xuất.
2. Sửa ô (ô đã sửa tô vàng), **Thêm dòng** (tô xanh), chọn dòng rồi **Xóa dòng đã chọn** (gạch ngang).
3. Bấm **Xem lại & gửi duyệt**, kiểm tra bảng so sánh, ghi lý do rồi **Gửi duyệt**. **Hủy thay đổi** bỏ toàn bộ bản nháp.

### Xin quyền một bảng
Mở bảng chưa có quyền → **Gửi yêu cầu quyền**, ghi lý do. ADMIN duyệt = cấp quyền thật cho **vai trò** của bạn (Xem hoặc Xem + đề xuất sửa),
có hiệu lực trong khoảng 1 phút.

## Quy tắc và giới hạn
- Một đề xuất dữ liệu tối đa 200 dòng sửa + 200 dòng thêm + 200 dòng xóa.
- Ô đang bị che (`••••••`) không sửa được.
- Bảng tham số miễn duyệt (thiết lập ở *Chính sách duyệt*) được lưu thẳng; bảng còn lại luôn qua đề xuất.
- Bảng > 10.000 dòng được tải theo khối trên máy chủ, tổng số dòng là số thật.

## Lỗi thường gặp

| Hiện tượng | Cách xử lý |
|---|---|
| Không thấy nút **Sửa dữ liệu** | Vai trò chỉ có quyền *Xem* bảng này — gửi yêu cầu quyền |
| Đề xuất bị **Lỗi áp dụng** | Dữ liệu đã đổi sau khi bạn tạo đề xuất — tải lại tab Dữ liệu và gửi lại |
| Gửi đề xuất nhưng màn hình vẫn hiện giá trị cũ | Đúng: dữ liệu chỉ đổi khi được duyệt |

Liên quan: [Danh mục dữ liệu](03-danh-muc-du-lieu.md) · [Chỉnh sửa hàng loạt cột](06-sua-hang-loat-cot.md) · [Lineage](08-lineage.md) · [Phê duyệt](02-phe-duyet.md)
