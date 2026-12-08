# 15 · Giám sát & lịch chạy

> **Menu**: Khai thác & Vận hành › Giám sát & lịch chạy (hoặc nút **Giám sát** trong Biến đổi dữ liệu) · **Ai dùng**: vai trò có menu
> (mặc định từ mức Chỉ xem); **chạy luồng, đồng bộ nguồn, đối chiếu**: mức Kỹ sư trở lên

![Giám sát & lịch chạy](../images/giam-sat.png)

## Mục đích
Theo dõi các luồng biến đổi hằng ngày, đồng bộ bảng nguồn về StarRocks và các lượt nạp dữ liệu: tiến trình đang chạy, tỷ lệ thành công, lỗi
theo nhóm nguyên nhân, model chạy chậm và mọi lịch chạy của hệ thống.

## Bố cục chung
- **Khoảng thời gian**: 1 giờ · 6 giờ · 24 giờ · 7 ngày; công tắc **Tự cập nhật** (15 giây), giờ cập nhật, nút làm mới.
- **5 tab**: *Tổng quan* · *Luồng hằng ngày & Nguồn* · *Lượt chạy* · *Lịch chạy* · *Sức khỏe model*.

| Tab | Nội dung |
|---|---|
| **Tổng quan** | 6 chỉ số: Lượt chạy, Tỷ lệ thành công, Lỗi chưa xử lý, Đang chạy, Dòng đã nạp, Thời gian p95; khung *Đang chạy*; biểu đồ *Lượt chạy theo thời gian* (xanh = thành công, đỏ = lỗi); *Chạy chậm nhất* (thời gian trung bình mỗi lượt); *Lỗi theo nhóm nguyên nhân* |
| **Luồng hằng ngày & Nguồn** | Thẻ từng luồng DD / BR_T1 / BR với các pha *Đồng bộ nguồn → Chốt biến @@ → Chạy DAG model → Đẩy báo cáo (Atomic SWAP) → Lưu lịch sử (HIST)* và nút **Chạy ngay**; *Nhật ký các pha chạy gần đây*; bảng **Đồng bộ bảng nguồn (SingleStore / Iceberg → StarRocks)** với lọc chế độ (*Toàn bảng / Theo kỳ*), trạng thái, tìm bảng và nút **Đồng bộ nguồn**; *Đối chiếu với SingleStore* và nút **Đối chiếu ngay** |
| **Lượt chạy** | *Dòng thời gian* (Lâu nhất · Gần nhất · Lỗi); *Lịch sử lượt chạy* lọc Tất cả / Thành công / Lỗi, tìm model; bấm một lượt để mở ngăn chi tiết |
| **Lịch chạy** | *Mọi lịch chạy*: model biến đổi, thu thập metadata, kiểm tra chất lượng — sắp theo lần chạy tới |
| **Sức khỏe model** | Trạng thái sẵn sàng của các model; *Lịch chạy đã đặt* |

### Trạng thái đồng bộ bảng nguồn

| Trạng thái | Ý nghĩa |
|---|---|
| Dữ liệu mẫu | Chế độ lấy mẫu (hiện tại): mỗi bảng 2.000 dòng — kỳ mới nhất / 30 ngày gần nhất |
| Nạp mới | Đã chép dữ liệu mới, số dòng đã đối soát |
| Đã khớp | Nguồn không đổi so với lần trước, bỏ qua |
| Hoãn | Vượt hạn mức, trong khung giờ yên lặng hoặc cụm StarRocks chưa khỏe — dữ liệu cũ giữ nguyên, không tự thử lại |
| Một phần | Chỉ một số kỳ được chép |
| Lỗi | Lỗi khi chép; bảng thật giữ nguyên |
| Chờ chạy | Chưa đồng bộ lần nào |

## Thao tác

### Theo dõi hằng ngày
1. Tab **Tổng quan**, khoảng **24 giờ**: xem Tỷ lệ thành công và *Lỗi theo nhóm nguyên nhân*.
2. Bấm một nhóm lỗi (hoặc mở tab **Lượt chạy** → lọc *Lỗi*), mở lượt chạy để xem thông báo lỗi, câu SQL và log.
3. Sửa model ở [Biến đổi dữ liệu](13-trinh-soan-model.md) rồi chạy lại.

### Chạy luồng hằng ngày hoặc đồng bộ nguồn (mức Kỹ sư)
1. Mở tab **Luồng hằng ngày & Nguồn**, xem trạng thái từng luồng (DD, BR_T1, BR) và từng pha gần nhất.
2. **Chạy ngay** một luồng; hoặc **Đồng bộ nguồn** để đồng bộ các bảng nguồn đang bật.
3. Theo dõi ở *Nhật ký các pha chạy gần đây*. Lượt chạy tự bỏ qua nếu đang có lượt đồng bộ / nạp lịch sử lớn chạy.

### Đối chiếu số liệu với SingleStore
**Đối chiếu ngay**: so số dòng và tổng các cột số của từng model đã chạy trên StarRocks hôm nay với bảng mà SingleStore tạo ra cùng ngày;
kết quả hiện ở bảng *Đối chiếu với SingleStore*.

### Xem mọi lịch chạy
Tab **Lịch chạy**: lịch của model, thu thập metadata, kiểm tra chất lượng. Đổi lịch model trong trình soạn model; lịch thu thập ở
[Thu thập metadata](07-thu-thap-metadata.md); lịch chất lượng ở [Chất lượng dữ liệu](09-chat-luong-du-lieu.md).

## Hiện trạng (01/12/2026)
- Theo quyết định ngày 27/11/2026, **không có lịch lấy dữ liệu / chạy luồng hằng ngày**; nguồn ở chế độ **Dữ liệu mẫu**. Luồng chỉ chạy tay.
- Không nâng hạn mức đồng bộ để chép đầy đủ — việc chép khối lượng lớn cần phối hợp nhóm vận hành StarRocks
  (xem [tài liệu vận hành](../van-hanh/06-xu-ly-su-co.md#32-27112026--starrocks-fe-ngừng-do-đầy-đĩa-audit)).
- Khi chặn xuất bản theo chất lượng được bật, lượt bị chặn hiện ở nhóm lỗi "Chất lượng".

Liên quan: [Biến đổi dữ liệu](12-bien-doi-du-lieu.md) · [Chất lượng dữ liệu](09-chat-luong-du-lieu.md)
