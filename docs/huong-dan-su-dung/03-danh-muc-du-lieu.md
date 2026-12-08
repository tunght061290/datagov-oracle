# 03 · Danh mục dữ liệu — Tài sản dữ liệu

> **Menu**: Quản trị dữ liệu › Danh mục dữ liệu · **Ai dùng**: mọi vai trò có menu Danh mục (mặc định từ mức Chỉ xem)

![Danh mục dữ liệu](../images/danh-muc.png)

## Mục đích
Khám phá mọi bảng & view trên kho dữ liệu phân tích (StarRocks) và các bảng tham số nghiệp vụ: lọc theo hệ thống nguồn, miền, tier,
loại, trạng thái hồ sơ; mở trang 360° của từng tài sản.

## Bố cục

| Vùng | Nội dung |
|---|---|
| **Thanh tab danh mục** | *Tài sản dữ liệu* · *Thuật ngữ* · *Chỉnh sửa hàng loạt cột* · *Thu thập metadata* |
| **Ô tìm kiếm** | Tìm theo tên kỹ thuật, tên hiển thị, mô tả, nhóm, chủ sở hữu — không cần dấu, kết quả cập nhật ngay khi gõ |
| **Sắp xếp** | Phù hợp nhất · Tên A → Z · Hồ sơ đầy đủ nhất · Hồ sơ thiếu nhiều nhất; với bảng tham số thêm: Nhiều dòng nhất · Có đề xuất chờ |
| **Nhóm kết quả** | *Bảng & view trên kho* · *Bảng tham số nghiệp vụ* · *Tất cả* (kèm số lượng) |
| **Bộ lọc bên trái** | Hệ thống nguồn (ONEBSS, BI, HRM, VNP, CSDH, BRIS, BILND2…), Miền dữ liệu, Tier, Loại (Bảng / View), Trạng thái hồ sơ (Nháp / Đã công bố), Cần chú ý (thiếu chủ sở hữu, thiếu mô tả, có DLCN…). Số bên cạnh là số tài sản khớp |
| **Thẻ kết quả** | Tên, mô tả, nhãn trạng thái, hệ thống, cảnh báo (*Chưa có chủ sở hữu*…), **điểm hồ sơ** 0–100 ở góc phải |
| **Nút** | **Xuất danh mục** (Excel, theo bộ lọc đang chọn) · **Gắn tier / thẻ hàng loạt** (steward / ADMIN) |

## Thao tác

### Tìm một bảng và xem hồ sơ
1. Gõ tên bảng hoặc nội dung mô tả vào ô tìm kiếm.
2. Thu hẹp bằng bộ lọc bên trái (ví dụ *Hệ thống nguồn = ONEBSS*, *Loại = View*). Tích nhiều ô để kết hợp.
3. Bấm vào thẻ kết quả để mở [trang tài sản](04-trang-tai-san.md).

### Tìm tài sản cần bổ sung hồ sơ
1. Ở nhóm **Cần chú ý**, tích "Chưa có chủ sở hữu" hoặc "Chưa có mô tả".
2. Chọn sắp xếp **Hồ sơ thiếu nhiều nhất**.
3. Mở từng tài sản và bấm **Đề xuất cập nhật hồ sơ**.

### Gắn tier / thẻ cho nhiều tài sản (steward, ADMIN)
1. Lọc ra nhóm tài sản cần gắn, bấm **Gắn tier / thẻ hàng loạt**.
2. Chọn tài sản (tối đa 200), chọn tier hoặc thẻ cần thêm / bỏ, ghi lý do rồi gửi đề xuất.

### Xuất danh mục
Bấm **Xuất danh mục**: tải file Excel gồm các tài sản đang hiển thị theo bộ lọc.

## Điểm hồ sơ
Điểm 0–100 phản ánh mức đầy đủ của hồ sơ: mô tả nghiệp vụ, chủ sở hữu, người quản lý dữ liệu, miền, phân loại, xác nhận DLCN, mức truy cập,
thuật ngữ… Trang tài sản liệt kê **Còn thiếu** để biết cần bổ sung gì.

## Lưu ý
- Danh mục được tải một lần khi mở và lọc ngay trên trình duyệt, nên tìm và lọc rất nhanh. Tài sản mới đăng ký ở *Thu thập metadata*
  xuất hiện sau khi tải lại trang.
- Chỉ những bảng tham số nằm trong menu của vai trò mới hiện ở nhóm *Bảng tham số nghiệp vụ*.

Liên quan: [Trang tài sản](04-trang-tai-san.md) · [Thuật ngữ](05-thuat-ngu.md) · [Chỉnh sửa hàng loạt cột](06-sua-hang-loat-cot.md) · [Thu thập metadata](07-thu-thap-metadata.md)
