---
screen: explore
title: Danh mục dữ liệu — Tài sản dữ liệu
menu: Quản trị dữ liệu › Danh mục dữ liệu
source: public/js/main/dg-ws-help-content.js
---

# Danh mục dữ liệu — Tài sản dữ liệu

**Vị trí:** Quản trị dữ liệu › Danh mục dữ liệu  
**Mở hướng dẫn trong ứng dụng:** nút **Hướng dẫn** cạnh tiêu đề trang, nút **?** trên thanh đầu hoặc phím **F1**.

**Mục đích:** Khám phá mọi bảng & view trên kho dữ liệu phân tích và các bảng tham số nghiệp vụ: lọc theo hệ thống, miền, tier, loại, trạng thái hồ sơ; mở trang 360° của từng tài sản.

## Ai dùng được

- Mọi người dùng có menu Danh mục dữ liệu. **Gắn tier / thẻ hàng loạt** dành cho steward và ADMIN (là đề xuất, cần duyệt).

## Bố cục màn hình

- **Thanh tab danh mục**: Tài sản dữ liệu · Thuật ngữ · Chỉnh sửa hàng loạt cột · Thu thập metadata.
- **Ô tìm kiếm** (không cần dấu) và **sắp xếp** (Phù hợp nhất, Tên A → Z, Hồ sơ đầy đủ nhất, Hồ sơ thiếu nhiều nhất; bảng tham số: Nhiều dòng nhất, Có đề xuất chờ). Nút **Xuất danh mục** tải danh sách đang lọc ra Excel.
- **Nhóm kết quả**: Bảng & view trên kho · Bảng tham số nghiệp vụ · Tất cả (kèm số lượng).
- **Bộ lọc bên trái**: Hệ thống nguồn, Miền dữ liệu, Tier, Loại (bảng / view), Trạng thái hồ sơ, Cần chú ý (thiếu chủ sở hữu, thiếu mô tả, có DLCN…). Tích nhiều ô để kết hợp; số bên cạnh là số tài sản khớp.
- **Thẻ kết quả**: tên, mô tả, nhãn trạng thái (Nháp / Đã công bố), hệ thống, cảnh báo (Chưa có chủ sở hữu…) và **điểm hồ sơ** (0–100) ở góc phải.

## Luồng 1 — Tìm một bảng và xem hồ sơ

1. Gõ tên bảng hoặc nội dung mô tả vào ô tìm kiếm — kết quả cập nhật ngay khi gõ.
2. Thu hẹp bằng bộ lọc bên trái (ví dụ Hệ thống nguồn = ONEBSS).
3. Bấm vào thẻ kết quả để mở trang tài sản (mô tả, cột, chất lượng, quan hệ, lịch sử).

## Luồng 2 — Tìm tài sản cần bổ sung hồ sơ

1. Ở nhóm **Cần chú ý**, tích "Chưa có chủ sở hữu" hoặc "Chưa có mô tả".
2. Chọn sắp xếp **Hồ sơ thiếu nhiều nhất** để xử lý tài sản thiếu nhiều nhất trước.
3. Mở từng tài sản và bấm **Đề xuất cập nhật hồ sơ**.

## Luồng 3 — Gắn tier / thẻ cho nhiều tài sản

1. Lọc ra nhóm tài sản cần gắn, bấm **Gắn tier / thẻ hàng loạt**.
2. Chọn tài sản, chọn tier hoặc thẻ cần thêm / bỏ, ghi lý do rồi gửi đề xuất.

## Mẹo

- Kết quả tìm kiếm khớp cả tên kỹ thuật, tên hiển thị, mô tả, nhóm và chủ sở hữu.
- Xuất danh mục giữ nguyên bộ lọc đang chọn.

## Tour trong ứng dụng

Bấm **Xem hướng dẫn từng bước** trong ngăn Hướng dẫn để được chỉ lần lượt:

1. **Bốn màn hình của Danh mục** — Tài sản dữ liệu, Thuật ngữ, Chỉnh sửa hàng loạt cột, Thu thập metadata.
2. **Tìm tài sản** — Gõ tên bảng, view, mô tả… không cần dấu; kết quả cập nhật ngay.
3. **Bộ lọc** — Kết hợp nhiều điều kiện: hệ thống, miền, tier, loại, trạng thái hồ sơ, cần chú ý.
4. **Thẻ tài sản** — Bấm để mở trang tài sản. Số ở góc phải là điểm hồ sơ (càng cao càng đầy đủ).

## Xem thêm

- [Trang tài sản dữ liệu (360°)](04-asset.md)
- [Thuật ngữ nghiệp vụ](05-glossary.md)
- [Chỉnh sửa hàng loạt cột](06-bulkcols.md)
- [Thu thập metadata tự động](07-harvest.md)
