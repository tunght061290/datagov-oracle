# 06 · Chỉnh sửa hàng loạt cột

> **Menu**: Quản trị dữ liệu › Danh mục dữ liệu › tab *Chỉnh sửa hàng loạt cột* (hoặc tab *Cột* của trang tài sản → **Sửa hàng loạt**)
> · **Ai dùng**: chủ sở hữu, người quản lý của tài sản, steward hoặc ADMIN gửi đề xuất; người khác chỉ xem

![Chỉnh sửa hàng loạt cột](../images/sua-hang-loat-cot.png)

## Mục đích
Biên tập từ điển cột của từng tài sản trên một màn hình: mô tả nghiệp vụ, thuật ngữ, nhãn dữ liệu cá nhân (DLCN) và phân loại — sửa từng ô,
gán hàng loạt cho nhiều cột, hoặc nhập / xuất Excel. Mọi thay đổi của một lần gửi thành **một đề xuất**.

## Bố cục
- **4 thẻ số**: tài sản dữ liệu kho, tài sản đã có mô tả, tài sản có DLCN, thuật ngữ để gắn cột.
- **Bên trái**: danh sách tài sản (tìm theo tên; nhãn DLCN đỏ = máy quét nghi có dữ liệu cá nhân). Tài sản đang sửa được tô nền.
- **Bên phải**: trình sửa cột của tài sản đang chọn (tiêu đề: tên tài sản · số cột):
  - ô **Lọc cột…**;
  - thanh **gán hàng loạt**: *Gán nhãn DLCN*, *Gán phân loại*, *Gán thuật ngữ*, **Áp dụng gợi ý máy quét**, **Xuất Excel cột**, **Nhập Excel/CSV cột**;
  - bảng cột: *Cột*, *Mô tả*, *Thuật ngữ*, *Dữ liệu cá nhân*, *Phân loại*; dòng chữ hồng "Máy quét: …" dưới ô DLCN nếu máy quét có gợi ý.
- **Thanh dưới** (chỉ hiện khi có cột đã sửa): số cột đã sửa, **Bỏ thay đổi**, **Gửi đề xuất**. Ô đã sửa tô vàng.

![Ô đã sửa được tô vàng, thanh dưới hiện số cột đã sửa](../images/sua-cot-da-sua.png)

## Giá trị hợp lệ

| Cột | Giá trị |
|---|---|
| Dữ liệu cá nhân (`DATA_TAG`) | `BASIC` = DLCN cơ bản · `SENSITIVE` = DLCN nhạy cảm · `NONE` = Không phải DLCN |
| Phân loại (`LABEL`) | `PUBLIC` Công khai · `INTERNAL` Nội bộ · `CONFIDENTIAL` Mật · `RESTRICTED` Hạn chế |
| Thuật ngữ | Chọn từ danh sách thuật ngữ nghiệp vụ |

## Thao tác

### Sửa mô tả từng cột
1. Chọn tài sản ở danh sách trái.
2. Gõ vào ô **Mô tả** của cột; ô đổi màu vàng và thanh dưới hiện "N cột đã sửa".
3. Bấm **Gửi đề xuất**, ghi lý do (có thể để trống) rồi gửi.

### Gán nhãn / thuật ngữ cho nhiều cột cùng lúc
1. Tích ô đầu dòng các cột cần gán (ô ở tiêu đề = chọn tất cả cột trên trang).
2. Chọn giá trị ở **Gán nhãn DLCN**, **Gán phân loại** hoặc **Gán thuật ngữ** — giá trị được điền cho mọi cột đã tích.
3. Kiểm tra lại rồi **Gửi đề xuất**.

### Dùng kết quả máy quét DLCN
1. Với tài sản có cột bị máy quét đánh dấu (dòng chữ hồng "Máy quét: …"), bấm **Áp dụng gợi ý máy quét**.
2. Nhãn được điền theo gợi ý (chưa gửi) — rà soát, sửa nếu cần rồi gửi đề xuất.

### Làm việc bằng Excel
1. **Xuất Excel cột**: tải từ điển hiện tại (gồm cả các ô bạn đang sửa).
2. Sửa trong Excel, **giữ nguyên cột `COLUMN_NAME`**. Cột `DATA_TAG` nhận `BASIC` / `SENSITIVE` / `NONE` hoặc "DLCN cơ bản", "DLCN nhạy cảm",
   "Không phải DLCN"; cột `LABEL` nhận `PUBLIC` / `INTERNAL` / `CONFIDENTIAL` / `RESTRICTED` hoặc tên tiếng Việt.
3. **Nhập Excel/CSV cột**: các ô khác giá trị hiện tại được điền vào bảng; cột không thuộc tài sản bị bỏ qua và được báo lại. Rà soát rồi gửi.

### Bỏ thay đổi hoặc chuyển tài sản
- **Bỏ thay đổi** (thanh dưới): hỏi xác nhận rồi đưa các ô về giá trị ban đầu — bạn vẫn ở lại trình sửa.
- Chọn tài sản khác khi còn thay đổi chưa gửi: hệ thống hỏi trước; **Hủy** để giữ nguyên phần đang sửa.
- Rời trang / đổi menu khi còn thay đổi chưa gửi cũng được hỏi trước.

## Quy tắc và giới hạn
- Một đề xuất tối đa **500 cột**. Bảng nhiều cột: dùng ô *Lọc cột* và phân trang (25–200 cột / trang).
- Sau khi gửi, màn hình vẫn hiện giá trị đang lưu cho tới khi đề xuất được duyệt.
- Nhãn DLCN ở đây (từ điển cột) là một nguồn nhận diện DLCN; quyết định của steward ở màn [Bảo mật & DLCN](10-bao-mat-dlcn.md) luôn được ưu tiên.

Liên quan: [Trang tài sản](04-trang-tai-san.md) · [Thuật ngữ](05-thuat-ngu.md) · [Bảo mật & DLCN](10-bao-mat-dlcn.md) · [Phê duyệt](02-phe-duyet.md)
