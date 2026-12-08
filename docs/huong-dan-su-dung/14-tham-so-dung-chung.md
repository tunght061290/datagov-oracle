# 14 · Tham số dùng chung (biến @@)

> **Menu**: Khai thác & Vận hành › Tham số dùng chung · **Ai dùng**: mọi vai trò có menu (mặc định từ mức Phân tích) xem; thêm / sửa là đề xuất

![Tham số dùng chung](../images/tham-so.png)

## Mục đích
Khai báo một lần, dùng ở mọi câu SQL bằng `@@TÊN@@` (Biến đổi dữ liệu, SQL Workspace). Giá trị tự tính được cập nhật mỗi lần chạy; sửa một nơi,
mọi model dùng nó nhận giá trị mới. Hiện có 270 tham số, được dùng trong 1.379 câu SQL.

## Bố cục
- Nút **Xuất danh sách** (Excel), **Thêm tham số**.
- **Tìm** theo tên, giá trị, mô tả; lọc **Tất cả / Đang được dùng / Chưa câu SQL nào dùng / Cần xử lý** (lỗi tính, thiếu giá trị trên kho);
  tổng số tham số và số câu SQL đang dùng.
- **Bảng**:

| Cột | Nội dung |
|---|---|
| Tham số | Tên dạng `@@COE_CD7_NGAY@@` |
| Ý nghĩa | Mô tả nghiệp vụ |
| Giá trị hiện tại | Giá trị đang có hiệu lực (tính trên kho với tham số tự tính) |
| Cách tính | **Giá trị cố định** hoặc **Tự tính (công thức)** kèm công thức; lỗi tính hiện bằng chữ đỏ |
| Dùng ở | Số câu SQL đang dùng tham số |
| | Nút **Sửa** |

## Thao tác

### Thêm tham số
1. Bấm **Thêm tham số**, đặt tên (chữ hoa, gạch dưới), ý nghĩa.
2. Chọn **Giá trị cố định** và nhập giá trị, hoặc **Tự tính** và nhập công thức (ví dụ `TO_CHAR(SYSDATE - 1, 'YYYYMMDD')`); xem trước giá trị tính được.
3. Gửi đề xuất; dùng trong SQL bằng `@@TÊN@@` sau khi được duyệt.

### Sửa một tham số đang dùng
1. Xem cột **Dùng ở** để biết bao nhiêu câu SQL bị ảnh hưởng.
2. Bấm **Sửa**, đổi giá trị / công thức, ghi lý do và gửi đề xuất.

### Tạo nhanh trong lúc soạn model
Trong [trình soạn model](13-trinh-soan-model.md), tab **Biến** → **Thêm** → *Tạo biến* hoặc *Tạo & chèn* vào câu SQL (mức Phân tích).

## Lưu ý
- Tham số có thể tham chiếu tham số khác (`@@A@@` trong công thức của `@@B@@`); hệ thống tính theo đúng thứ tự phụ thuộc.
- Có hai nơi lưu: bản Oracle (`PARTB_STATIC_ALLCODES`, nhóm `DYNAMIC_SYSTEMVAR`) cho luồng cũ và bản StarRocks (`PARTB_STATIC_ALLCODES_PRO`)
  cho Biến đổi dữ liệu / SQL Workspace. Màn hình này đọc cả hai nơi; số "Dùng ở" đếm các mẫu SQL đang chứa biến.
- Trong luồng hằng ngày, nhóm từ khóa thắng giá trị trong `PARTB_STATIC_ALLCODES_PRO` (nguồn nhóm từ khóa: `DG_SETTING KEYWORD_GROUP_SOURCE`).
- Đổi giá trị một tham số được nhiều câu SQL dùng (ví dụ ngày chạy) ảnh hưởng mọi model đó ở lượt chạy sau — kiểm tra kỹ trước khi duyệt.

Liên quan: [Trình soạn model](13-trinh-soan-model.md) · [SQL Workspace](11-sql-workspace.md)
