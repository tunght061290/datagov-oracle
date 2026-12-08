# Hướng dẫn sử dụng DataGov

Phiên bản nội dung: 2026-11-26. Mỗi màn hình có một trang: mục đích, ai dùng được, bố cục, các luồng thao tác từng bước, mẹo.

Trong ứng dụng, cùng nội dung này mở bằng nút **Hướng dẫn** cạnh tiêu đề mỗi trang, nút **?** trên thanh đầu hoặc phím **F1**; ngăn hướng dẫn có **tour từng bước** tô sáng đúng vùng trên màn hình và **Bản in / PDF** cho toàn bộ tài liệu.

> Tài liệu này được sinh tự động: sửa nội dung ở `public/js/main/dg-ws-help-content.js`, rồi chạy `node ops\docs\gen_huong_dan.js`.

## Bắt đầu

| Màn hình | Vị trí trên menu | Dùng để |
|---|---|---|
| [Làm quen với DataGov](00-general.md) | Mọi màn hình | DataGov là nơi quản trị dữ liệu tập trung: tra cứu danh mục tài sản dữ liệu và thuật ngữ nghiệp vụ, theo dõi dòng chảy dữ liệu (lineage), kiểm tra chất lượng, bảo vệ dữ liệu cá nhân, truy vấn và xây dựng model SQL trên kho. |
| [Trang chủ](01-home.md) | Trang chủ | Điểm bắt đầu mỗi ngày: việc đang chờ bạn, các thay đổi gần đây, sức khỏe quản trị dữ liệu và lối tắt tới các phân hệ. |
| [Phê duyệt](02-inbox.md) | Phê duyệt | Hộp thư đề xuất thay đổi: duyệt hoặc từ chối đề xuất của người khác, theo dõi đề xuất của chính bạn và tra cứu lịch sử quyết định. |

## Quản trị dữ liệu

| Màn hình | Vị trí trên menu | Dùng để |
|---|---|---|
| [Danh mục dữ liệu — Tài sản dữ liệu](03-explore.md) | Quản trị dữ liệu › Danh mục dữ liệu | Khám phá mọi bảng & view trên kho dữ liệu phân tích và các bảng tham số nghiệp vụ: lọc theo hệ thống, miền, tier, loại, trạng thái hồ sơ; mở trang 360° của từng tài sản. |
| [Trang tài sản dữ liệu (360°)](04-asset.md) | Danh mục dữ liệu › (bấm vào một tài sản) | Mọi thông tin về một bảng / view: mô tả nghiệp vụ, từ điển cột, chất lượng, quan hệ, nơi sử dụng, lịch sử thay đổi và hồ sơ quản trị (chủ sở hữu, người quản lý, phân loại, DLCN). |
| [Thuật ngữ nghiệp vụ](05-glossary.md) | Quản trị dữ liệu › Danh mục dữ liệu › Thuật ngữ | Từ điển thuật ngữ nghiệp vụ và chỉ tiêu KPI dùng chung: định nghĩa, loại, người quản lý, đơn vị quản lý dữ liệu, lĩnh vực, thuật ngữ liên quan; vòng đời Kế hoạch → Nháp → Chờ phê duyệt → Đã công bố. |
| [Chỉnh sửa hàng loạt cột](06-bulkcols.md) | Quản trị dữ liệu › Danh mục dữ liệu › Chỉnh sửa hàng loạt cột | Biên tập từ điển cột của từng tài sản trên một màn hình: mô tả nghiệp vụ, thuật ngữ, nhãn dữ liệu cá nhân (DLCN) và phân loại — sửa từng ô, gán hàng loạt cho nhiều cột, hoặc nhập / xuất Excel. |
| [Thu thập metadata tự động](07-harvest.md) | Quản trị dữ liệu › Danh mục dữ liệu › Thu thập metadata | Mỗi ngày hệ thống quét kho dữ liệu và so với lần trước: phát hiện bảng mới, bảng đổi cấu trúc cột (thêm / bớt / đổi kiểu), bảng đã xóa và bảng chưa có trong danh mục, để steward đưa vào quản trị. |
| [Lineage & tác động](08-lineage.md) | Quản trị dữ liệu › Lineage & tác động | Dữ liệu đi từ đâu tới đâu, và những gì bị ảnh hưởng khi một bảng thay đổi: đồ thị nguồn phía trên → tài sản đang xem → nơi dùng phía dưới, theo bảng hoặc theo từng cột. |
| [Chất lượng dữ liệu](09-quality.md) | Quản trị dữ liệu › Chất lượng dữ liệu | Quy tắc kiểm tra theo 7 tiêu chí DAMA (đầy đủ, duy nhất, hợp lệ, nhất quán, toàn vẹn, kịp thời, chính xác), chạy trực tiếp trên kho dữ liệu; điểm chất lượng, bản ghi lỗi, lịch chạy tự động, cảnh báo và chặn xuất bản dữ liệu kém chất lượng. |
| [Bảo mật & dữ liệu cá nhân](10-security.md) | Quản trị dữ liệu › Bảo mật & DLCN | Cột nào là dữ liệu cá nhân (DLCN), được che ra sao, ai được xem rõ — theo Nghị định 13/2023/NĐ-CP. |

## Khai thác & Vận hành

| Màn hình | Vị trí trên menu | Dùng để |
|---|---|---|
| [SQL Workspace](11-sqlws.md) | Khai thác & Vận hành › SQL Workspace | Viết và chạy câu truy vấn nhanh trên kho dữ liệu (StarRocks) hoặc Oracle — chỉ đọc, kết quả tự che dữ liệu cá nhân; lưu câu hay dùng, xuất CSV / Excel, chuyển câu truy vấn thành model biến đổi. |
| [Biến đổi dữ liệu — danh sách model](12-studio.md) | Khai thác & Vận hành › Biến đổi dữ liệu | Quản lý tập trung các model biến đổi dữ liệu hằng ngày: bảng DM_ (xử lý trung gian) và RPT_ (báo cáo cuối) chạy trực tiếp trên kho phân tích StarRocks. |
| [Biến đổi dữ liệu — trình soạn model](13-studio-editor.md) | Khai thác & Vận hành › Biến đổi dữ liệu › (mở một model) | Soạn một model SQL: viết SQL kiểu Oracle, xem bản StarRocks biên dịch tự động, chạy thử tối đa 200 dòng (chỉ đọc), xem phả hệ nguồn, lưu phiên bản, cấu hình luồng hằng ngày / đích báo cáo / lịch sử, nạp dữ liệu vào kho và đặt lịch chạy. |
| [Tham số dùng chung (biến @@)](14-vars.md) | Khai thác & Vận hành › Tham số dùng chung | Khai báo một lần, dùng ở mọi câu SQL bằng @@TÊN@@ (Biến đổi dữ liệu, SQL Workspace). |
| [Giám sát & lịch chạy](15-monitor.md) | Khai thác & Vận hành › Giám sát & lịch chạy | Theo dõi các luồng biến đổi hằng ngày, đồng bộ bảng nguồn về StarRocks và các lượt nạp dữ liệu: tiến trình đang chạy, tỷ lệ thành công, lỗi theo nhóm nguyên nhân, model chạy chậm và mọi lịch chạy của hệ thống. |

## Quản trị hệ thống (ADMIN)

| Màn hình | Vị trí trên menu | Dùng để |
|---|---|---|
| [Quản trị hệ thống — Người dùng](16-admin-users.md) | Quản trị hệ thống › Người dùng | Danh sách tài khoản: vai trò, trạng thái, đơn vị, phạm vi dữ liệu, lần hoạt động gần nhất. |
| [Quản trị hệ thống — Vai trò & phân quyền](17-admin-roles.md) | Quản trị hệ thống › Vai trò & phân quyền | Mỗi người dùng có một vai trò. |
| [Quản trị hệ thống — Cơ cấu tổ chức](18-admin-org.md) | Quản trị hệ thống › Cơ cấu tổ chức | Cây đơn vị và nhân sự (lấy từ dữ liệu nhân sự), dùng để gán chủ sở hữu dữ liệu, người quản lý và phạm vi dữ liệu theo đơn vị. |
| [Quản trị hệ thống — Chính sách duyệt & thông báo](19-admin-policy.md) | Quản trị hệ thống › Chính sách duyệt & thông báo | Bảng nào cần duyệt và ai được duyệt, kiểm soát quyền ghi theo bảng, chế độ khẩn cấp, thông báo email / Teams và gợi ý mô tả bằng AI. |
| [Quản trị hệ thống — Nhật ký kiểm toán](20-admin-audit.md) | Quản trị hệ thống › Nhật ký kiểm toán | Một dòng thời gian duy nhất: ai đã đề xuất, duyệt, từ chối, lưu khẩn cấp, truy cập ngoài quyền, truy vấn SQL và chạy quy tắc chất lượng — lọc và xuất được. |
