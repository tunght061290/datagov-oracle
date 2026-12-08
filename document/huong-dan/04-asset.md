---
screen: asset
title: Trang tài sản dữ liệu (360°)
menu: Danh mục dữ liệu › (bấm vào một tài sản)
source: public/js/main/dg-ws-help-content.js
---

# Trang tài sản dữ liệu (360°)

**Vị trí:** Danh mục dữ liệu › (bấm vào một tài sản)  
**Mở hướng dẫn trong ứng dụng:** nút **Hướng dẫn** cạnh tiêu đề trang, nút **?** trên thanh đầu hoặc phím **F1**.

**Mục đích:** Mọi thông tin về một bảng / view: mô tả nghiệp vụ, từ điển cột, chất lượng, quan hệ, nơi sử dụng, lịch sử thay đổi và hồ sơ quản trị (chủ sở hữu, người quản lý, phân loại, DLCN). Với **bảng tham số nghiệp vụ** còn có tab **Dữ liệu** để xem và đề xuất sửa dữ liệu.

## Ai dùng được

- Mọi người dùng xem được tài sản trong phạm vi vai trò.
- **Đề xuất cập nhật hồ sơ / Sửa hàng loạt cột**: chủ sở hữu, người quản lý của tài sản, steward hoặc ADMIN.
- **Sửa dữ liệu** bảng tham số: vai trò có bảng đó trong menu; cột nhạy cảm được che, cột ẩn theo vai trò không hiển thị.

## Bố cục màn hình

- **Đầu trang**: tên, mã kỹ thuật (bấm biểu tượng để sao chép), nhãn trạng thái / loại / hệ thống; nút **Đề xuất cập nhật hồ sơ**, **Theo dõi** (☆ — tài sản hiện ở "Xem gần đây" trên Trang chủ), **Truy vấn SQL** (mở SQL Workspace với câu SELECT sẵn) hoặc **Sửa dữ liệu** với bảng tham số.
- **Các tab**: Tổng quan · (Dữ liệu) · Cột · Chất lượng · Quan hệ · Sử dụng · Lịch sử.
- **Tổng quan**: mô tả, **Gợi ý mô tả** (từ tên hệ thống và mô tả cột — bấm **Dùng gợi ý** để đưa vào đề xuất), thuật ngữ có thể liên quan, các con số (cột, cột DLCN, xây từ, được dùng bởi, điểm hồ sơ).
- **Cột bên phải**: **Hồ sơ dữ liệu** (điểm, chủ sở hữu, người quản lý, phụ trách kỹ thuật, miền, phân loại, DLCN, mức truy cập), **Còn thiếu** (các mục cần bổ sung để đạt điểm tối đa) và **Chỉ số kỹ thuật**.

## Luồng 1 — Bổ sung hồ sơ tài sản

1. Bấm **Đề xuất cập nhật hồ sơ** (hoặc **Dùng gợi ý** ở khung Gợi ý mô tả).
2. Điền mô tả, chủ sở hữu, người quản lý dữ liệu, miền, phân loại theo Luật Dữ liệu, xác nhận DLCN, mức truy cập.
3. Ghi lý do và gửi đề xuất — ADMIN / steward duyệt. Duyệt hồ sơ "Đã công bố" là chứng nhận trong 12 tháng.

## Luồng 2 — Sửa mô tả, thuật ngữ, nhãn của nhiều cột

1. Mở tab **Cột**, bấm **Sửa hàng loạt** — trình sửa mở rộng toàn trang.
2. Sửa trực tiếp từng ô hoặc tích chọn nhiều cột rồi dùng ô **Gán nhãn DLCN / Gán phân loại / Gán thuật ngữ**.
3. **Bỏ thay đổi** đưa các ô về giá trị ban đầu và vẫn ở lại trình sửa; **Đóng** (trên tiêu đề) quay về danh sách cột. Gửi bằng **Gửi đề xuất**.

## Luồng 3 — Sửa dữ liệu bảng tham số

1. Mở tab **Dữ liệu**, bấm **Sửa dữ liệu** để bật chế độ soạn đề xuất.
2. Sửa ô (ô đã sửa tô vàng), **Thêm dòng** (tô xanh), chọn dòng rồi **Xóa dòng đã chọn** (gạch ngang). Lọc ở dòng đầu mỗi cột, bấm tên cột để sắp xếp.
3. Bấm **Xem lại & gửi duyệt**, kiểm tra bảng so sánh, ghi lý do rồi gửi. **Hủy thay đổi** bỏ toàn bộ bản nháp.

## Mẹo

- Điểm hồ sơ tăng khi bổ sung đủ các mục ở khung "Còn thiếu".
- Tab Quan hệ cho biết bảng được xây từ những bảng nào và được dùng bởi view / model nào; xem dạng đồ thị ở Lineage & tác động.

## Tour trong ứng dụng

Bấm **Xem hướng dẫn từng bước** trong ngăn Hướng dẫn để được chỉ lần lượt:

1. **Các tab của tài sản** — Tổng quan, Dữ liệu (bảng tham số), Cột, Chất lượng, Quan hệ, Sử dụng, Lịch sử.
2. **Gợi ý mô tả** — Mô tả nháp ghép từ tên hệ thống và mô tả cột. Bấm Dùng gợi ý để đưa vào đề xuất rồi sửa lại.
3. **Hồ sơ dữ liệu** — Chủ sở hữu, người quản lý, phân loại, DLCN và các mục còn thiếu. Điểm hồ sơ ở góc phải.

## Xem thêm

- [Danh mục dữ liệu — Tài sản dữ liệu](03-explore.md)
- [Chỉnh sửa hàng loạt cột](06-bulkcols.md)
- [Lineage & tác động](08-lineage.md)
- [Phê duyệt](02-inbox.md)
