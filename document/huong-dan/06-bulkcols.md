---
screen: bulkcols
title: Chỉnh sửa hàng loạt cột
menu: Quản trị dữ liệu › Danh mục dữ liệu › Chỉnh sửa hàng loạt cột
source: public/js/main/dg-ws-help-content.js
---

# Chỉnh sửa hàng loạt cột

**Vị trí:** Quản trị dữ liệu › Danh mục dữ liệu › Chỉnh sửa hàng loạt cột  
**Mở hướng dẫn trong ứng dụng:** nút **Hướng dẫn** cạnh tiêu đề trang, nút **?** trên thanh đầu hoặc phím **F1**.

**Mục đích:** Biên tập từ điển cột của từng tài sản trên một màn hình: mô tả nghiệp vụ, thuật ngữ, nhãn dữ liệu cá nhân (DLCN) và phân loại — sửa từng ô, gán hàng loạt cho nhiều cột, hoặc nhập / xuất Excel. Mọi thay đổi gửi thành một đề xuất.

## Ai dùng được

- Chủ sở hữu, người quản lý của tài sản, steward hoặc ADMIN. Người khác xem được nhưng không gửi được đề xuất.

## Bố cục màn hình

- **4 thẻ số**: tài sản dữ liệu kho, tài sản đã có mô tả, tài sản có DLCN, thuật ngữ để gắn cột.
- **Bên trái**: danh sách tài sản (tìm theo tên, nhãn DLCN đỏ = máy quét nghi có dữ liệu cá nhân). Tài sản đang sửa được tô nền.
- **Bên phải**: trình sửa cột của tài sản đang chọn (tiêu đề là tên tài sản · số cột): ô **Lọc cột…**, thanh **gán hàng loạt** (Gán nhãn DLCN, Gán phân loại, Gán thuật ngữ, Áp dụng gợi ý máy quét, Xuất Excel cột, Nhập Excel/CSV cột), bảng cột (Cột, Mô tả, Thuật ngữ, Dữ liệu cá nhân, Phân loại).
- **Thanh dưới** chỉ hiện khi có cột đã sửa: số cột đã sửa, **Bỏ thay đổi**, **Gửi đề xuất**. Ô đã sửa được tô vàng.

## Luồng 1 — Sửa mô tả từng cột

1. Chọn tài sản ở danh sách trái.
2. Gõ vào ô **Mô tả** của cột; ô đổi màu vàng và thanh dưới hiện "N cột đã sửa".
3. Bấm **Gửi đề xuất**, ghi lý do (có thể để trống) rồi gửi.

## Luồng 2 — Gán nhãn / thuật ngữ cho nhiều cột cùng lúc

1. Tích ô đầu dòng các cột cần gán (ô ở tiêu đề = chọn tất cả cột trên trang).
2. Chọn giá trị ở **Gán nhãn DLCN**, **Gán phân loại** hoặc **Gán thuật ngữ** — giá trị được điền cho mọi cột đã tích.
3. Kiểm tra lại rồi **Gửi đề xuất**.

## Luồng 3 — Dùng kết quả máy quét DLCN

1. Với tài sản có cột bị máy quét đánh dấu (dòng chữ hồng "Máy quét: …" dưới ô DLCN), bấm **Áp dụng gợi ý máy quét**.
2. Nhãn được điền theo gợi ý (chưa gửi) — rà soát, sửa nếu cần rồi gửi đề xuất.

## Luồng 4 — Làm việc bằng Excel

1. Bấm **Xuất Excel cột** để tải từ điển hiện tại (có cả các ô bạn đang sửa).
2. Sửa trong Excel, giữ nguyên cột COLUMN_NAME. Cột DATA_TAG nhận BASIC / SENSITIVE / NONE hoặc "DLCN cơ bản", "DLCN nhạy cảm", "Không phải DLCN"; LABEL nhận PUBLIC / INTERNAL / CONFIDENTIAL / RESTRICTED hoặc tên tiếng Việt.
3. Bấm **Nhập Excel/CSV cột**: các ô khác giá trị hiện tại được điền vào bảng; cột không thuộc tài sản bị bỏ qua và được báo lại. Rà soát rồi gửi đề xuất.

## Luồng 5 — Bỏ thay đổi hoặc chuyển tài sản

1. **Bỏ thay đổi** (thanh dưới): hỏi xác nhận rồi đưa các ô về giá trị ban đầu — bạn vẫn ở lại trình sửa để làm tiếp.
2. Chọn tài sản khác khi còn thay đổi chưa gửi: hệ thống hỏi trước; **Hủy** để giữ nguyên phần đang sửa.
3. Rời trang / đổi menu khi còn thay đổi chưa gửi cũng được hỏi trước.

## Mẹo

- Một đề xuất tối đa 500 cột. Bảng nhiều cột: dùng ô Lọc cột và phân trang (25–200 cột/trang).
- Sau khi gửi, giá trị trên màn hình vẫn là giá trị đang lưu cho tới khi đề xuất được duyệt.

## Tour trong ứng dụng

Bấm **Xem hướng dẫn từng bước** trong ngăn Hướng dẫn để được chỉ lần lượt:

1. **Chọn tài sản** — Tìm và chọn tài sản cần sửa cột. Nhãn DLCN đỏ: máy quét nghi có dữ liệu cá nhân.
2. **Gán hàng loạt & Excel** — Tích chọn cột rồi gán nhãn DLCN, phân loại, thuật ngữ; xuất / nhập Excel; áp dụng gợi ý máy quét.
3. **Bảng cột** — Sửa trực tiếp từng ô. Ô đã sửa tô vàng; thanh dưới hiện khi có thay đổi để Gửi đề xuất hoặc Bỏ thay đổi.

## Xem thêm

- [Trang tài sản dữ liệu (360°)](04-asset.md)
- [Thuật ngữ nghiệp vụ](05-glossary.md)
- [Bảo mật & dữ liệu cá nhân](10-security.md)
- [Phê duyệt](02-inbox.md)
