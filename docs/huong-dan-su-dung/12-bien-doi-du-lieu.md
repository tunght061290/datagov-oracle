# 12 · Biến đổi dữ liệu — danh sách model

> **Menu**: Khai thác & Vận hành › Biến đổi dữ liệu · **Ai dùng**: vai trò có menu Biến đổi dữ liệu; mức dùng quyết định được làm gì (xem bảng dưới)

![Biến đổi dữ liệu — danh sách model](../images/bien-doi-danh-sach.png)

## Mục đích
Quản lý tập trung các **model biến đổi dữ liệu**: mỗi model là một câu SELECT (viết theo cú pháp Oracle) tạo ra một bảng trên kho StarRocks —
bảng `DM_` (xử lý / trung gian) hoặc `RPT_` (kết quả báo cáo cuối). Hệ thống tự biên dịch sang StarRocks, chạy thử, nạp dữ liệu và chạy theo lịch.
Hiện có 2.776 model: Di động DD 578, Băng rộng T-1 357, Băng rộng BR 1.841; 136 model đẩy báo cáo cuối, 8 model lưu lịch sử.

## Ai làm được gì

| Mức dùng | Được làm |
|---|---|
| **Chỉ xem** | Xem model, SQL, nguồn gốc cột, phả hệ; kiểm tra cú pháp |
| **Phân tích (DA)** | + Chạy thử xem dữ liệu thật, tạo biến `@@`, lưu model **của mình** (chưa đưa vào production) |
| **Kỹ sư dữ liệu (DE)** | + Lưu mọi model (kể cả model production, của người khác), **nạp dữ liệu**, chạy cùng các model phụ thuộc, **lập lịch**, chốt giá trị biến |
| **Quản trị** | + Chạy toàn bộ kho |

## Bố cục
- **Thanh luồng chạy**: lọc nhanh **Tất cả · Di động · DD · Băng rộng T-1 · Băng rộng · BR · Tự tạo** (kèm số model), cùng số model đẩy báo cáo
  cuối và model lưu lịch sử.
- **Bộ lọc**: ô tìm theo tên model, mã cũ (VW_…), bảng đích, người tạo; **loại model** (Báo cáo cuối RPT_ · Lưu lịch sử HIST · Trung gian DM_ ·
  Chạy lặp 65 tỉnh · Nạp bù Incremental); **chuyên đề** (kể cả *Chưa gán chuyên đề*); **trạng thái** (Sẵn sàng chạy · Chạy gần nhất thành công ·
  Chạy gần nhất lỗi · Có lịch chạy riêng); ô **Của tôi**.
- **Bảng model** (25 / 50 / 100 dòng mỗi trang):

| Cột | Nội dung |
|---|---|
| Model | Tên model (bấm để mở trình soạn) và mã view cũ tương ứng (← `VW_…`) |
| Luồng · Tầng | Nhóm luồng hằng ngày (DD / BR_T1 / BR / Tự tạo) và tầng trong DAG (tầng cao = phụ thuộc nhiều model phía trên) |
| Loại & đích | Báo cáo cuối / trung gian / lịch sử, bảng đích đẩy báo cáo (ví dụ `→ REPORT_DATA_COE`) |
| Chuyên đề | Chọn trực tiếp trong ô (lưu ngay, cần mức Phân tích) |
| Trạng thái & chạy gần nhất | *Thành công / Lỗi* + thời điểm + số dòng; chưa chạy thì *Sẵn sàng* (đã biên dịch kiểm tra) / *Kiểm tra lỗi* / *Chưa chạy*; lỗi gần nhất hiện bên dưới |
| Phụ thuộc | ↑ số nguồn, ↓ số nơi dùng |
| Liên kết | **Lineage** (mở đồ thị) · **Dữ liệu** (mở SQL Workspace với bảng của model) |

- Nút **Giám sát & luồng hằng ngày** và **Model mới** ở góc trên.

## Thao tác

### Tạo model mới
1. Bấm **Model mới** — trình soạn mở với tiền tố mặc định `DM_` (đổi sang `RPT_` cho báo cáo cuối).
2. Viết SQL, chạy thử, gán nhóm luồng / đích xuất bản (nếu cần), rồi lưu — xem [Trình soạn model](13-trinh-soan-model.md).

### Tìm và xử lý model đang lỗi
1. Chọn trạng thái **Chạy gần nhất lỗi** (có thể kết hợp nhóm luồng).
2. Đọc lỗi rút gọn ở cột trạng thái (rê chuột để xem đầy đủ).
3. Bấm tên model để mở trình soạn và sửa SQL; hoặc **Lineage** / **Dữ liệu** để tra nguồn và kết quả.

### Gán chuyên đề cho model
Chọn chuyên đề ở cột *Chuyên đề* của dòng model. Danh sách chuyên đề là danh sách lĩnh vực của [Thuật ngữ](05-thuat-ngu.md).

## Lưu ý
- Model có nguồn trùng ≥ 85% với model đã có sẽ được gợi ý **tái sử dụng** trong trình soạn, tránh tính trùng.
- Luồng hằng ngày DD (00:30) / BR_T1 (00:45) / BR (01:10) hiện **không có lịch tự động** (quyết định 27/11/2026): chạy tay ở
  [Giám sát & lịch chạy](15-giam-sat-lich-chay.md).

Liên quan: [Trình soạn model](13-trinh-soan-model.md) · [Giám sát & lịch chạy](15-giam-sat-lich-chay.md) · [Tham số dùng chung](14-tham-so-dung-chung.md) · [SQL Workspace](11-sql-workspace.md)
