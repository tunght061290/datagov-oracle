# 08 · Lineage & tác động

> **Menu**: Quản trị dữ liệu › Lineage & tác động · **Ai dùng**: mọi vai trò có menu Lineage (mặc định từ mức Chỉ xem)

![Lineage theo bảng](../images/lineage.png)

## Mục đích
Dữ liệu đi từ đâu tới đâu, và những gì bị ảnh hưởng khi một bảng thay đổi: đồ thị **nguồn phía trên → tài sản đang xem → nơi dùng phía
dưới**, theo bảng hoặc theo từng cột. Đồ thị được dựng từ SQL thật của view / model và metadata nạp dữ liệu, tự cập nhật vài phút một lần.

## Bố cục
- **Thanh công cụ**: ô tìm bảng / view / model; lọc loại (*Bảng trên kho*, *View tham số*, *Model biến đổi*, *Báo cáo cuối*…);
  **Theo bảng / Theo cột**; số **tầng phía trên** và **phía dưới** (1–n).
- **Danh sách bên trái**: mọi tài sản có quan hệ (hơn 3.000 mục), xếp theo mức được dùng; mỗi dòng có loại và **↑ số nguồn / ↓ số nơi dùng**.
- **Đồ thị bên phải**: vẽ trái → phải; chú giải *Nguồn (phía trên)* · *Đang xem* · *Nơi dùng (phía dưới)*; nút **Phân tích tác động**;
  phóng to / thu nhỏ / vừa màn hình ở góc dưới phải. Tầng quá đông được gộp thành nút "+N".

## Thao tác

### Xem nguồn gốc và nơi dùng của một bảng
1. Tìm hoặc chọn tài sản ở danh sách trái — đồ thị vẽ tài sản ở giữa.
2. Rê chuột lên một nút để làm sáng cả chuỗi liên quan; **kéo** để di chuyển, **lăn chuột** để phóng to.
3. Tăng **Tầng phía trên / phía dưới** để xem xa hơn; bấm nút "+N" để mở tầng đã gộp.
4. Bấm vào một nút để chuyển sang xem tài sản đó.

### Phân tích tác động trước khi sửa bảng
1. Chọn bảng sắp thay đổi (đổi cột, đổi logic, ngừng nạp), bấm **Phân tích tác động**.
2. Danh sách liệt kê mọi view / model / báo cáo phía dưới theo tầng, kèm lịch chạy và trạng thái lần chạy gần nhất.
3. Gửi danh sách cho các bên liên quan trước khi sửa.

### Lineage theo cột
1. Chọn một view hoặc model, bấm **Theo cột**.
2. Mỗi cột đầu ra được nối tới cột nguồn tạo ra nó (phân tích từ câu SQL của model / view).

![Lineage theo cột](../images/lineage-theo-cot.png)

## Lưu ý
- Bảng có hàng trăm nơi dùng (ví dụ bảng danh mục tỉnh, nhân viên) chỉ hiện những mục gần nhất; dùng *Phân tích tác động* để có danh sách đầy đủ.
- Cùng bộ vẽ đồ thị được dùng ở **Phả hệ** trong [trình soạn model](13-trinh-soan-model.md).

Liên quan: [Trang tài sản](04-trang-tai-san.md) · [Biến đổi dữ liệu](12-bien-doi-du-lieu.md) · [Thu thập metadata](07-thu-thap-metadata.md)
