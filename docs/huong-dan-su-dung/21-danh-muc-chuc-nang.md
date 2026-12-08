# 21 · Danh mục chức năng theo vai trò

Bảng tổng hợp mọi chức năng của DataGov: ở màn hình nào, ai làm được, có phải qua phê duyệt không.

Ký hiệu cột **Ai làm được**: *Mọi người* = mọi tài khoản thấy được menu đó · **CX / PT / KS / QT** = mức dùng Chỉ xem / Phân tích / Kỹ sư / Quản trị
(xem [Vai trò & phân quyền](17-qt-vai-tro-phan-quyen.md)) · **Steward** = vai trò có tính năng Quản lý dữ liệu (mặc định VNPT_STEWARD, STEWARD_ADMIN, ADMIN)
· **Chủ sở hữu** = chủ sở hữu / người quản lý ghi trong hồ sơ tài sản · **ADMIN** = vai trò ADMIN, VNPT_ADMIN, SYSTEMOWNER.

Cột **Duyệt**: **Có** = tạo đề xuất, dữ liệu chỉ đổi khi người có quyền duyệt · **ADMIN khác** = một ADMIN khác người đề xuất duyệt · **Không** = áp dụng ngay (vẫn ghi nhật ký).

## A. Dùng chung

| # | Chức năng | Màn hình | Ai làm được | Duyệt |
|---|---|---|---|---|
| A1 | Đăng nhập bằng tài khoản DataGov / VNPT SSO (CAS) | Trang đăng nhập | Tài khoản `Enable` | — |
| A2 | Đổi mật khẩu | Menu tài khoản | Mọi người (tài khoản DataGov) | Không |
| A3 | Tìm nhanh toàn hệ thống (`/`, Ctrl+K; tiền tố `col:` `model:` `kpi:` `pii:` `var:` `owner:`) | Thanh đầu | Mọi người | — |
| A4 | Xem / mở thông báo | Chuông | Mọi người | — |
| A5 | Hướng dẫn màn hình (F1), tour từng bước, bản in / PDF | Mọi màn hình | Mọi người | — |
| A6 | Giao diện sáng / tối, thu gọn thanh bên | Thanh đầu / thanh bên | Mọi người | — |
| A7 | Đăng xuất | Thanh bên / menu tài khoản | Mọi người | — |

## B. Trang chủ và Phê duyệt

| # | Chức năng | Màn hình | Ai làm được | Duyệt |
|---|---|---|---|---|
| B1 | Xem việc của tôi, hoạt động gần đây, sức khỏe quản trị dữ liệu, xem gần đây | Trang chủ | Mọi người | — |
| B2 | Lọc nhanh quản trị (thiếu chủ sở hữu, chưa có mô tả, cần xác nhận DLCN, thuật ngữ gắn KPI, quá hạn rà soát) | Trang chủ | Mọi người | — |
| B3 | Duyệt và áp dụng / từ chối đề xuất | Phê duyệt › Chờ tôi duyệt | Người duyệt của bảng (mặc định ADMIN, VNPT_ADMIN, VNPT_STEWARD); không phải người đề xuất | — |
| B4 | Theo dõi, bổ sung ghi chú, hủy đề xuất của mình | Phê duyệt › Tôi đã gửi | Người đề xuất | — |
| B5 | Tra cứu lịch sử quyết định | Phê duyệt › Lịch sử | Mọi người | — |

## C. Danh mục dữ liệu, tài sản, thuật ngữ, cột, thu thập metadata

| # | Chức năng | Màn hình | Ai làm được | Duyệt |
|---|---|---|---|---|
| C1 | Tìm, lọc tài sản (hệ thống, miền, tier, loại, trạng thái hồ sơ, cần chú ý), sắp xếp | Danh mục dữ liệu | Mọi người (CX+) | — |
| C2 | Xuất danh mục ra Excel | Danh mục dữ liệu | Mọi người | — |
| C3 | Gắn tier / thẻ hàng loạt (≤ 200 tài sản) | Danh mục dữ liệu | Steward, ADMIN | Có |
| C4 | Xem hồ sơ 360°: tổng quan, cột, chất lượng, quan hệ, sử dụng, lịch sử | Trang tài sản | Mọi người trong phạm vi vai trò | — |
| C5 | Đề xuất cập nhật hồ sơ (mô tả, chủ sở hữu, người quản lý, miền, phân loại, DLCN, mức truy cập); dùng gợi ý mô tả | Trang tài sản | Chủ sở hữu, steward, ADMIN | Có (công bố = chứng nhận 12 tháng) |
| C6 | Theo dõi tài sản (☆) | Trang tài sản | Mọi người | Không |
| C7 | Truy vấn SQL từ trang tài sản | Trang tài sản → SQL Workspace | PT+ | — |
| C8 | Xem dữ liệu bảng tham số (lọc, sắp xếp, phân trang trên máy chủ; cột nhạy cảm che) | Trang tài sản › Dữ liệu | Vai trò có quyền *Xem* bảng | — |
| C9 | Sửa / thêm / xóa dòng bảng tham số (≤ 200 mỗi loại / đề xuất) | Trang tài sản › Dữ liệu | Vai trò có quyền *Đề xuất sửa* | Có (trừ bảng miễn duyệt) |
| C10 | Gửi yêu cầu quyền bảng | Trang tài sản | Mọi người | ADMIN (duyệt = cấp quyền cho vai trò) |
| C11 | Xem danh sách / cây / đồ thị thuật ngữ; tìm, lọc theo lĩnh vực, người quản lý, trạng thái | Thuật ngữ | Mọi người | — |
| C12 | Tạo / sửa thuật ngữ | Thuật ngữ | Mọi người | Có (steward / ADMIN) |
| C13 | Đề xuất công bố thuật ngữ | Thuật ngữ | Mọi người | Có |
| C14 | Nhập thuật ngữ từ Excel / CSV (một đề xuất cho các dòng hợp lệ) | Thuật ngữ | Mọi người | Có |
| C15 | Quản lý lĩnh vực (domain) | Thuật ngữ | Mọi người đề xuất | Có |
| C16 | Sửa mô tả / thuật ngữ / nhãn DLCN / phân loại của cột; gán hàng loạt (≤ 500 cột / đề xuất) | Chỉnh sửa hàng loạt cột, tab Cột | Chủ sở hữu, steward, ADMIN | Có |
| C17 | Áp dụng gợi ý máy quét DLCN | Chỉnh sửa hàng loạt cột | Chủ sở hữu, steward, ADMIN | Có (khi gửi) |
| C18 | Xuất / nhập Excel từ điển cột | Chỉnh sửa hàng loạt cột | Xuất: mọi người · Nhập: chủ sở hữu, steward, ADMIN | Có (khi gửi) |
| C19 | Xem bảng mới / đổi cấu trúc / đã xóa / chưa có trong danh mục | Thu thập metadata | Mọi người có menu Danh mục | — |
| C20 | Chạy thu thập ngay, đổi lịch thu thập | Thu thập metadata | Steward, ADMIN | Không |
| C21 | Đăng ký bảng vào danh mục | Thu thập metadata | Steward, ADMIN | Không (hồ sơ tài sản sau đó là đề xuất) |

## D. Lineage, chất lượng, bảo mật

| # | Chức năng | Màn hình | Ai làm được | Duyệt |
|---|---|---|---|---|
| D1 | Xem lineage theo bảng / theo cột, số tầng phía trên / dưới | Lineage & tác động | CX+ có menu | — |
| D2 | Phân tích tác động | Lineage & tác động | CX+ có menu | — |
| D3 | Xem điểm chất lượng theo DAMA, kiểm tra lỗi nhiều nhất, kết quả | Chất lượng dữ liệu | CX+ có menu | — |
| D4 | Tạo / sửa / tắt / xóa quy tắc (11 loại; SQL tự viết chỉ ADMIN) | Chất lượng dữ liệu | Mọi người có menu đề xuất | Có (steward) |
| D5 | Chạy thử quy tắc (không ghi) | Chất lượng dữ liệu | Mọi người có menu | — |
| D6 | Chạy quy tắc / chạy tất cả ngay | Chất lượng dữ liệu | Steward, ADMIN | Không |
| D7 | Đặt / xóa lịch kiểm tra tự động, chọn người nhận cảnh báo | Chất lượng dữ liệu | Steward, ADMIN | Không |
| D8 | Bật / tắt chặn xuất bản khi chất lượng không đạt | Chất lượng dữ liệu | ADMIN | Không |
| D9 | Xem tổng quan DLCN, trường nhạy cảm, chính sách che, RLS | Bảo mật & DLCN | PT+ có menu | — |
| D10 | Xác nhận là DLCN / loại trừ | Bảo mật & DLCN › Trường nhạy cảm | Steward, ADMIN | Không (ghi lịch sử; loại trừ báo ADMIN) |
| D11 | Sửa chính sách che (cách che, vai trò được miễn) | Bảo mật & DLCN › Chính sách che | ADMIN đề xuất | ADMIN khác |
| D12 | Xuất báo cáo tuân thủ (NĐ 13/2023) | Bảo mật & DLCN › Báo cáo tuân thủ | PT+ có menu | — |
| D13 | Làm mới số liệu bảo mật | Bảo mật & DLCN | PT+ có menu | — |

## E. Khai thác & Vận hành

| # | Chức năng | Màn hình | Ai làm được | Duyệt |
|---|---|---|---|---|
| E1 | Duyệt cây bảng / cột của kho, xem nhanh 100 dòng | SQL Workspace | PT+ | — |
| E2 | Chạy truy vấn chỉ đọc (cú pháp StarRocks hoặc Oracle; ≤ 1.000 dòng; 60 s) | SQL Workspace | PT+ | — |
| E3 | Lưu câu truy vấn, chia sẻ chỉ đọc cho mọi người | SQL Workspace | PT+ | Không |
| E4 | Xuất CSV (≤ 50.000 dòng) / Excel (dòng đang hiển thị) | SQL Workspace | PT+ | — |
| E5 | Chuyển câu truy vấn thành model | SQL Workspace → Biến đổi dữ liệu | PT+ | — |
| E6 | Xem danh sách model, lọc theo luồng / loại / chuyên đề / trạng thái | Biến đổi dữ liệu | CX+ có menu | — |
| E7 | Gán chuyên đề cho model | Biến đổi dữ liệu | PT+ | Không |
| E8 | Xem SQL, SQL biên dịch, phả hệ, cột đầu ra; kiểm tra cú pháp | Trình soạn model | CX+ | — |
| E9 | Chạy thử model (≤ 200 dòng, chỉ đọc, che DLCN); thử biến | Trình soạn model | PT+ | — |
| E10 | Lưu model của mình (phiên bản mới) | Trình soạn model | PT+ | Không |
| E11 | Lưu mọi model (production, của người khác) | Trình soạn model | KS+ | Không |
| E12 | Nạp dữ liệu (Atomic SWAP / Incremental), nạp cùng phụ thuộc | Trình soạn model | KS+ | Không |
| E13 | Cấu hình luồng hằng ngày, đích báo cáo, lưu lịch sử HIST, kiểu nạp | Trình soạn model › Thuộc tính | KS+ (lưu model) | Không |
| E14 | Lập lịch chạy riêng (cron) | Trình soạn model | KS+ | Không |
| E15 | Chốt giá trị biến động | Trình soạn model | KS+ | Không |
| E16 | Tạo biến `@@` ngay trong trình soạn | Trình soạn model › Biến | PT+ | Không |
| E17 | Xem tham số, giá trị hiện tại, cách tính, số câu SQL đang dùng; xuất danh sách | Tham số dùng chung | PT+ có menu | — |
| E18 | Thêm / sửa tham số (giá trị cố định hoặc công thức) | Tham số dùng chung | Mọi người có menu đề xuất | Có |
| E19 | Theo dõi lượt chạy, lỗi theo nhóm, chạy chậm nhất, mọi lịch chạy, sức khỏe model | Giám sát & lịch chạy | CX+ có menu | — |
| E20 | Chạy ngay luồng hằng ngày DD / BR_T1 / BR | Giám sát › Luồng hằng ngày & Nguồn | KS+ | Không |
| E21 | Đồng bộ bảng nguồn (hiện: lấy mẫu) | Giám sát › Luồng hằng ngày & Nguồn | KS+ | Không |
| E22 | Đối chiếu số liệu với SingleStore | Giám sát › Luồng hằng ngày & Nguồn | KS+ | Không |

## F. Quản trị hệ thống (ADMIN)

| # | Chức năng | Màn hình | Ai làm được | Duyệt |
|---|---|---|---|---|
| F1 | Xem, tìm, lọc người dùng | Người dùng | ADMIN | — |
| F2 | Thêm người dùng, đổi vai trò, khóa / mở khóa | Người dùng | ADMIN | ADMIN khác |
| F3 | Tạo vai trò, sao chép quyền từ vai trò khác | Vai trò & phân quyền | ADMIN | ADMIN khác |
| F4 | Bật / tắt menu, chọn mức dùng, steward, xem DLCN không che cho vai trò | Vai trò & phân quyền | ADMIN | ADMIN khác |
| F5 | Quyền bảng tham số theo vai trò (Không / Xem / Đề xuất sửa) | Vai trò & phân quyền | ADMIN | ADMIN khác |
| F6 | Xem cây tổ chức và nhân sự | Cơ cấu tổ chức | ADMIN | — |
| F7 | Bật / tắt phê duyệt mặc định; thiết lập người duyệt, miễn duyệt từng bảng | Chính sách duyệt & thông báo | ADMIN | Không |
| F8 | Chuyển kiểm soát quyền ghi: chỉ ghi nhật ký / chặn ghi ngoài quyền | Chính sách duyệt & thông báo | ADMIN | Không |
| F9 | Bật chế độ khẩn cấp (lý do, ≤ 60 phút) | Chính sách duyệt & thông báo | ADMIN | Không (ghi EMERGENCY + diff) |
| F10 | Cấu hình e-mail, webhook Teams; kiểm tra, gửi thư thử | Chính sách duyệt & thông báo | ADMIN | Không |
| F11 | Bật gợi ý mô tả bằng AI | Chính sách duyệt & thông báo | ADMIN | Không |
| F12 | Xem, lọc, xuất nhật ký kiểm toán | Nhật ký kiểm toán | ADMIN | — |
| F13 | Nạp lại cache (khẩn cấp) | Giao diện cũ / nút Recache Redis | ADMIN, VNPT_ADMIN | — |

## Thuật ngữ

| Thuật ngữ | Nghĩa |
|---|---|
| **Tài sản dữ liệu** | Một bảng / view trên kho hoặc một bảng tham số nghiệp vụ được quản trị trong danh mục |
| **Hồ sơ tài sản** | Thông tin quản trị của tài sản: mô tả, chủ sở hữu, người quản lý, miền, phân loại, DLCN, mức truy cập; có điểm 0–100 |
| **Bảng tham số nghiệp vụ** | Bảng cấu hình / danh mục trên Oracle được người dùng nghiệp vụ duy trì qua giao diện (có menu dạng TABLE) |
| **Maker – checker** | Người tạo thay đổi (maker) và người duyệt (checker) phải là hai người khác nhau |
| **Đề xuất** | Một thay đổi chờ duyệt; dữ liệu thật chỉ đổi khi được duyệt |
| **Steward** | Người quản lý dữ liệu: xác nhận DLCN, đặt lịch chất lượng, đăng ký bảng, duyệt thay đổi thuộc phạm vi |
| **Mức dùng** | Chỉ xem / Phân tích / Kỹ sư / Quản trị — quyết định được làm gì ở SQL Workspace và Biến đổi dữ liệu |
| **DLCN** | Dữ liệu cá nhân theo Nghị định 13/2023/NĐ-CP; *cơ bản* hoặc *nhạy cảm* |
| **Che dữ liệu** | Hiển thị giá trị đã che (giữ vài ký tự cuối, chữ cái đầu, năm…) với người không được miễn |
| **RLS** | Row-level security — lọc dòng để mỗi người chỉ thấy dữ liệu đơn vị / địa bàn của mình |
| **Lineage / Phả hệ** | Quan hệ nguồn → đích giữa bảng, view, model (theo bảng hoặc theo cột) |
| **DAMA** | Bộ tiêu chí chất lượng: đầy đủ, duy nhất, hợp lệ, nhất quán, toàn vẹn, kịp thời, chính xác |
| **Model** | Một câu SELECT tạo ra một bảng trên kho; `DM_` = trung gian, `RPT_` = báo cáo cuối |
| **Luồng DD / BR_T1 / BR** | Nhóm luồng hằng ngày: Di động · Băng rộng T-1 · Băng rộng |
| **Atomic SWAP** | Nạp vào bảng tạm rồi thay bảng đích trong một bước — người dùng không thấy bảng nạp dở |
| **Incremental** | Nạp bù theo khóa thay vì thay toàn bộ bảng |
| **HIST** | Bảng lưu lịch sử chi tiết theo kỳ (`REPORT_DETAIL_KPI_*_HIST`) |
| **Biến `@@`** | Tham số dùng chung trong SQL, dạng `@@TÊN@@` |
| **Kho dữ liệu / StarRocks** | Kho phân tích nơi chạy truy vấn và chứa bảng model (`vnptraw_daily`) |
| **Tier** | Mức quan trọng của tài sản do steward gắn |
