# 10 · Bảo mật & dữ liệu cá nhân (DLCN)

> **Menu**: Quản trị dữ liệu › Bảo mật & DLCN · **Ai dùng**: mọi vai trò có menu (mặc định từ mức Phân tích) xem;
> **xác nhận / loại trừ DLCN**: steward hoặc ADMIN; **sửa chính sách che**: đề xuất, ADMIN duyệt; lọc dòng (RLS): chỉ xem

![Bảo mật & DLCN — Tổng quan](../images/bao-mat.png)

## Mục đích
Cột nào là dữ liệu cá nhân, được che ra sao, ai được xem rõ — theo **Nghị định 13/2023/NĐ-CP**. Che dữ liệu áp dụng ngay cho
SQL Workspace và màn chạy thử của Biến đổi dữ liệu; mọi lần chạy được ghi nhật ký.

## Che dữ liệu hoạt động thế nào

1. **Nhận diện**: máy quét đánh dấu cột có dấu hiệu DLCN (rủi ro cao / trung bình); với bảng chưa quét, hệ thống nhận theo tên cột
   (SDT, CCCD, HO_TEN, DIA_CHI, NGAY_SINH, EMAIL…). Nhãn DLCN trong từ điển cột cũng được dùng.
2. **Steward xác nhận**: ở tab *Trường nhạy cảm*, xác nhận đúng là DLCN (chọn loại) hoặc loại trừ. Cột chưa xác nhận **vẫn bị che** (an toàn trước).
3. **Chính sách che**: mỗi loại DLCN có một cách che (giữ 3 số cuối điện thoại, chỉ giữ năm sinh…); vai trò trong danh sách miễn thấy dữ liệu rõ.
4. **Áp dụng ngay**: SQL Workspace và màn chạy thử che theo **nguồn gốc cột** — đổi tên cột hay lồng câu truy vấn vẫn bị che.

Thứ tự ưu tiên khi nhận diện: quyết định của steward > nhãn trong từ điển cột > máy quét > tên cột.

## Bố cục
- **5 tab**: *Tổng quan* · *Trường nhạy cảm* · *Chính sách che* · *Báo cáo tuân thủ* · *Lọc dòng (RLS) & bản che*.
- **Phạm vi**: *Trên kho (áp dụng che)* hoặc *Hệ thống nguồn (đã quét)*; nút **Làm mới số liệu**.
- **Tổng quan**: số cột DLCN trên kho, số bảng có DLCN, số cột chờ steward xác nhận, đã xác nhận, số chính sách che đang bật; sơ đồ 4 bước;
  dòng nhắc vai trò của bạn được miễn che với loại nào; bảng *Theo loại dữ liệu cá nhân* (loại, số cột, số bảng, chính sách áp dụng, **Xem cột**).

| Tab | Nội dung |
|---|---|
| Trường nhạy cảm | Danh sách cột DLCN: bảng, cột, loại, mức rủi ro, nguồn nhận diện, trạng thái xác nhận; lọc *Chờ xác nhận*, theo loại / rủi ro / tìm bảng, cột; nút **Xác nhận là DLCN**, **Loại trừ** |
| Chính sách che | 8 chính sách: tên, loại DLCN áp dụng, cách che, ví dụ, vai trò được miễn; sửa = đề xuất |
| Báo cáo tuân thủ | Tổng hợp DLCN theo loại, theo hệ thống, bảng chưa có chủ sở hữu, biện pháp bảo vệ; **Xuất báo cáo** |
| Lọc dòng (RLS) & bản che | **Chỉ xem.** Lọc dòng giới hạn mỗi người chỉ thấy dữ liệu đơn vị / địa bàn của mình trên các bảng tham số: danh sách bảng áp dụng, cột liên kết (`PHANVUNG_ID`, `AGENT_PARENT_CODE`…), kiểu lọc, trạng thái; "bản che" (schema MASK) là bản sao đã che của bảng nguồn |

![Trường nhạy cảm](../images/bao-mat-truong-nhay-cam.png)

## Chính sách che đang dùng

| Loại | Cách che | Ví dụ |
|---|---|---|
| Số điện thoại | Giữ 3 số cuối | 0912345678 → •••••••678 |
| Số giấy tờ (CCCD, hộ chiếu, MST) | Giữ 4 số cuối | 001203004567 → ••••••••4567 |
| Họ tên | Chỉ giữ chữ cái đầu | Nguyễn Văn An → N. V. A. |
| Địa chỉ, vị trí | Che toàn bộ | •••••• |
| Ngày sinh | Chỉ giữ năm | 1990-05-17 → 1990 |
| Email | Ký tự đầu + tên miền | an.nguyen@vnpt.vn → a•••@vnpt.vn |
| Đặc điểm nhạy cảm (giới tính, quốc tịch, tôn giáo, ảnh) | Che toàn bộ | |
| Mọi DLCN khác | Che toàn bộ | |

Mặc định chỉ vai trò **ADMIN** được miễn che. Vai trò có tính năng "Xem dữ liệu cá nhân không bị che" (ở *Vai trò & phân quyền*) mới thấy dữ liệu rõ.

## Thao tác

### Xác nhận cột dữ liệu cá nhân (steward)
1. Mở tab **Trường nhạy cảm**, lọc **Chờ xác nhận**, theo loại DLCN, mức rủi ro hoặc tìm bảng / cột.
2. Tích các cột, bấm **Xác nhận là DLCN** (chọn loại: cơ bản / nhạy cảm, kiểu dữ liệu) hoặc **Loại trừ** (không phải DLCN).
3. Cột bị loại trừ thôi bị che và ADMIN được thông báo; mọi quyết định được lưu lịch sử.

### Xem và điều chỉnh chính sách che
1. Mở tab **Chính sách che**.
2. Sửa cách che hoặc danh sách vai trò được miễn rồi gửi đề xuất; một ADMIN khác duyệt xong, chính sách mới áp dụng ngay.

### Lập báo cáo tuân thủ
1. Mở tab **Báo cáo tuân thủ** (chọn phạm vi trên kho / hệ thống nguồn).
2. Bấm **Xuất báo cáo** để gửi bộ phận pháp chế / an toàn thông tin.

![Báo cáo tuân thủ](../images/bao-mat-bao-cao.png)

## Lưu ý
- `COUNT(*)` và các phép đếm không bị che; giá trị cột DLCN thì luôn bị che với người không được miễn.
- Nếu hệ thống không tính được cách che cho một câu truy vấn, màn chạy thử tạm ẩn dòng kết quả (an toàn trước).
- Máy quét hiện mới phủ một phần hệ thống nguồn; phần lớn cột trên kho được nhận diện theo tên cột — cần steward xác nhận dần.

Liên quan: [Chỉnh sửa hàng loạt cột](06-sua-hang-loat-cot.md) · [SQL Workspace](11-sql-workspace.md) · [Vai trò & phân quyền](17-qt-vai-tro-phan-quyen.md)
