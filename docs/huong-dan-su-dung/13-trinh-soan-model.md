# 13 · Biến đổi dữ liệu — trình soạn model

> **Mở từ**: Biến đổi dữ liệu (bấm tên model hoặc **Model mới**), SQL Workspace (**Chuyển thành model →**), tìm kiếm toàn hệ thống (`model:`)
> · **Ai dùng**: như danh sách model — tùy mức dùng (Chỉ xem / Phân tích / Kỹ sư / Quản trị)

![Trình soạn model](../images/bien-doi-trinh-soan.png)

## Mục đích
Soạn một model SQL: viết SQL kiểu Oracle, xem bản StarRocks biên dịch tự động, chạy thử tối đa 200 dòng (chỉ đọc), xem phả hệ nguồn, lưu
phiên bản, cấu hình luồng hằng ngày / đích báo cáo / lưu lịch sử, nạp dữ liệu vào kho và đặt lịch chạy.

## Bố cục

### Thanh trên
**← Danh sách** · **☰** (ẩn / hiện thanh bên) · **Mở** (Ctrl+K, chọn model đã lưu) · **Mới** · loại bảng **DM_ / RPT_** + tên model ·
trạng thái (*Đã lưu · bản N*, loại bảng) · **Chạy thử** (Ctrl+Enter) · **Lưu** (Ctrl+S) · **Nạp dữ liệu** · **Giám sát** · **⋯**
(*Lập lịch chạy hằng ngày*, *Chốt giá trị biến động*, *Hướng dẫn & phím tắt*).

### Thanh bên trái
| Tab | Nội dung |
|---|---|
| **Phả hệ** | *Bảng nguồn & model con* của câu SQL đang soạn (nhãn `SQL` = model, `RAW` = bảng gốc trên kho); nhãn **65 tỉnh** nếu SQL dùng biến tỉnh (tự chạy lặp theo 65 tỉnh); gợi ý **tái sử dụng** khi trùng nguồn ≥ 85% với model đã có; danh sách biến `@@` đang dùng |
| **Bảng** | Tìm bảng hoặc model trên kho, bấm để chèn |
| **Biến** | Tìm biến `@@…@@`; **Thêm** để tạo biến mới ngay tại đây (*Tạo biến* hoặc *Tạo & chèn*) |

### Trình soạn
- Tab **Soạn SQL** (cú pháp Oracle, sửa được) · **SQL biên dịch** (StarRocks, chỉ đọc; *Biên dịch lại*, *Sao chép*, *Quay lại soạn*) ·
  **Song song** (hai bản cạnh nhau).
- Công cụ: **Định dạng** · **Phả hệ** (đồ thị) · **Thử biến** (gán giá trị tạm cho biến `@@` khi chạy thử, không ảnh hưởng dữ liệu thật;
  *Áp dụng* / *Đặt lại*) · **Thuộc tính** (bảng bên phải).
- Gợi ý khi gõ: `alias.` → gợi ý cột; `@@` → gợi ý biến. **Ctrl + bấm** tên một model trong SQL để mở SQL của model nguồn.
- Thanh trạng thái: *Sẵn sàng (bản N)* / lỗi biên dịch, số bảng / view nguồn, *Đã lưu* / chưa lưu, dòng / cột con trỏ. Bấm vào trạng thái
  để kiểm tra và biên dịch lại.

### Phía dưới
**Kết quả** chạy thử (xuất được) · **Cột đầu ra** (tên, kiểu) · **Lịch sử chạy** (các lượt nạp của model; nút *Nạp cùng phụ thuộc* — nạp model này
cùng các model phụ thuộc phía trên).

### Bảng Thuộc tính (bên phải)

| Mục | Trường | Ý nghĩa |
|---|---|---|
| Loại bảng đầu ra | **DM_** Xử lý / trung gian (mặc định) · **RPT_** Kết quả báo cáo cuối | Chỉ chọn RPT_ ở bước cuối cùng lưu kết quả cho báo cáo / KPI |
| | Mô tả ngắn, **Chuyên đề** | Chuyên đề gán được sau khi đã lưu model |
| Bảng lưu & Luồng hằng ngày | Tên bảng (sao chép được), Cách chạy | *Một lần cho toàn quốc* hoặc tự lặp 65 tỉnh |
| | **Nhóm luồng hằng ngày** | Tự tạo (chạy riêng / theo lịch) · Di động DD (00:30) · Băng rộng T-1 BR_T1 (00:45) · Băng rộng BR (01:10) |
| | **Đẩy vào bảng báo cáo tổng hợp** | `REPORT_DATA_COE`, `IOC_DATA_COE`, `DD_IOC_DATA_COE`, `IOC_DATA_DAILY_COE`, `DD_IOC_DATA_DAILY_COE`, `IOC_DATA_ALL_COE`, `DD_IOC_DATA_ALL_COE` |
| | **Lưu lịch sử chi tiết (HIST)** | `DD_PTM` → `REPORT_DETAIL_KPI_MOBILE_HIST` · `DD_PTM_BM` → `REPORT_DETAIL_KPI_MOBILE_HH_HIST` · `BRCD` → `REPORT_DETAIL_KPI_BROADBAND_HIST` |
| | **Kiểu nạp dữ liệu** | *Thay toàn bộ bảng (Atomic SWAP)* hoặc *Nạp bù theo khóa (Incremental)* — nhập khóa, ví dụ `PHANVUNG_ID, NGAY, THANG` |
| Trạng thái & Lịch chạy | Kiểm tra, Chạy gần nhất, Lịch tự động; nút **Đặt lịch**, **Giám sát** | |

## Thao tác

### Viết và chạy thử
1. Viết SQL ở **Soạn SQL** (cú pháp Oracle; dùng `@@BIẾN@@` cho tham số).
2. Nhấn **Ctrl + Enter** / **Chạy thử**: tối đa 200 dòng, chỉ đọc, DLCN bị che. Cần mức Phân tích.
3. Xem **SQL biên dịch** nếu cần kiểm tra bản StarRocks; lỗi biên dịch hiện ở thanh trạng thái.
4. Muốn thử với giá trị biến khác (ví dụ một ngày cũ): **Thử biến** → nhập giá trị → **Áp dụng** → chạy thử.

### Lưu
**Lưu** (Ctrl+S): kiểm tra cú pháp, biên dịch và tạo **phiên bản mới** (*bản N*). Mức Phân tích chỉ lưu được model của mình chưa đưa vào
production; mức Kỹ sư lưu được mọi model.

### Nạp dữ liệu (mức Kỹ sư)
1. Bấm **Nạp dữ liệu**: hệ thống tạo bảng tạm từ câu SQL, (nếu bật chặn xuất bản) chạy các quy tắc chất lượng mức Nghiêm trọng trên bảng tạm,
   rồi **thay bảng đích trong một bước** (Atomic SWAP) — người dùng không bao giờ thấy bảng nạp dở. Kiểu *Incremental* thì chỉ nạp bù theo khóa.
2. Nếu có cấu hình *Đẩy vào bảng báo cáo* / *Lưu lịch sử*, hệ thống đẩy / lưu sau khi nạp xong.
3. Theo dõi tiến trình ở tab **Lịch sử chạy** hoặc **Giám sát**. Dùng **Nạp cùng phụ thuộc** khi các model phía trên cũng cần làm mới.

### Đặt lịch chạy riêng (mức Kỹ sư)
1. **⋯ → Lập lịch chạy hằng ngày** (hoặc **Đặt lịch** trong Thuộc tính).
2. Tích **Bật chạy tự động theo lịch**; chọn nhanh *00:30 mỗi ngày*, *05:00*, *07:00*, *Mỗi 2 giờ*, *06:00 thứ 2–6*, hoặc nhập cron 5 trường
   (phút giờ ngày tháng thứ) — dòng giải thích bằng lời hiện bên dưới.
3. **Lưu lịch**. Đến giờ, hệ thống cập nhật biến ngày, chạy lần lượt các bảng phụ thuộc phía trên và lưu dữ liệu mới vào bảng đích.

### Đưa model vào luồng hằng ngày
Trong **Thuộc tính**, chọn *Nhóm luồng hằng ngày* (DD / BR_T1 / BR), đích báo cáo hoặc HIST nếu cần, rồi **Lưu**. Model sẽ chạy trong DAG của
luồng đó (chạy tay ở [Giám sát & lịch chạy](15-giam-sat-lich-chay.md) trong giai đoạn hiện tại).

### Chốt giá trị biến động (mức Kỹ sư)
**⋯ → Chốt giá trị biến động**: tính một lần mọi biến `@@` (theo đúng thứ tự phụ thuộc, trên StarRocks) và lưu thành một **bản chốt**
gắn với mã lượt chạy (`SR_VAR_SNAPSHOT`), để mọi model trong cùng một lượt dùng cùng một bộ giá trị dù lượt chạy kéo dài nhiều giờ.
Luồng hằng ngày tự làm bước này ("Chốt biến @@"); chốt tay khi cần chạy lại một nhóm model với bộ giá trị cố định.

### Xem phả hệ
Công cụ **Phả hệ** mở đồ thị: *Phụ thuộc bảng* (model đọc từ đâu, ai dùng nó) hoặc *Nguồn gốc từng cột*; chọn *Độ sâu* (số tầng), xem dạng
*Sơ đồ* hoặc *Bảng*; bấm đúp một model để mở.

![Phả hệ theo cột](../images/pha-he-cot.png)

## Phím tắt
**Ctrl + K** mở model · **Ctrl + S** lưu · **Ctrl + Enter** chạy thử · **Ctrl + bấm** tên model mở model nguồn · gõ `alias.` / `@@` để gợi ý.

## Lỗi thường gặp

| Hiện tượng | Cách xử lý |
|---|---|
| Thanh trạng thái báo lỗi biên dịch | Đọc thông báo, sửa câu SQL; hàm Oracle chưa hỗ trợ thì viết lại tương đương |
| Nút Nạp dữ liệu / Lập lịch bị mờ | Vai trò ở mức Phân tích — cần mức Kỹ sư |
| Lưu bị từ chối "không có quyền sửa model" | Model của người khác hoặc đã ở production — cần mức Kỹ sư |
| Lượt nạp thất bại do chất lượng | Chặn xuất bản đang bật và có quy tắc Nghiêm trọng không đạt; dữ liệu cũ được giữ — xem [Chất lượng](09-chat-luong-du-lieu.md) |
| Chạy thử không ra dòng nào, có cảnh báo che | Hệ thống không tính được cách che DLCN cho câu này nên ẩn dòng (an toàn trước) |

Liên quan: [Danh sách model](12-bien-doi-du-lieu.md) · [Giám sát & lịch chạy](15-giam-sat-lich-chay.md) · [Tham số dùng chung](14-tham-so-dung-chung.md) · [Lineage](08-lineage.md)
