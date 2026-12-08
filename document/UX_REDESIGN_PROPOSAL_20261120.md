# Đề xuất trải nghiệm mới cho DataGov: từ "bảng để sửa" sang "thao tác quản trị dữ liệu"

Nguyên mẫu bấm thử: `http://<máy chủ>:8080/html/ux_proposal.html` (tĩnh, dữ liệu minh họa, không nối backend).

## 1. Đánh giá giao diện hiện tại

Lớp giao diện mới (theme, App Shell, Ctrl+K) làm app **trông** hiện đại hơn, nhưng **cách làm việc** vẫn y như cũ:
mỗi menu vẫn mở ra một lưới dữ liệu với Thêm / Chép / Xóa / Lưu. Với một nền tảng quản trị dữ liệu, điều đó sai ở gốc:

- **Sửa trực tiếp trên lưới:** không có người duyệt, không thấy được thay đổi trước/sau, khó truy vết ai sửa gì vì sao.
- **Lưới là màn hình duy nhất:** người dùng phải tự hiểu tên cột kỹ thuật. Không ai cho họ biết bảng dùng để làm gì, ai phụ trách, chất lượng ra sao.
- **Tìm kiếm chỉ tìm được menu,** không tìm được dữ liệu, thuật ngữ hay người phụ trách.
- Những thứ DataGov **đã có** nhưng bị giấu: Maker/Checker, bảng bước workflow (`PARTB_WORKFLOW_STEPS001`), nhật ký kiểm toán
  (`TBL_AUDIT_LOG`), view phê duyệt thuật ngữ (`VIEW_METADATA_BUSINESS_GLOSSARY_APPROVAL_PENDING`).

## 2. Các nền tảng hàng đầu làm thế nào (11/2026)

Gartner Magic Quadrant 2026 cho nền tảng quản trị dữ liệu xếp **Informatica, Collibra, Atlan** ở nhóm Leader. Mã nguồn mở
nổi bật là **DataHub** và **OpenMetadata**; Microsoft đang gộp Purview Unified Catalog vào Fabric. Điểm chung đáng học:

| Tinh túy | Ví dụ thực tế | Áp dụng cho DataGov |
|---|---|---|
| **Tìm kiếm là cửa vào** | Atlan, DataHub: trang chủ là ô tìm kiếm + bộ lọc (miền, chủ sở hữu, nhãn, chứng nhận) | Trang chủ + "Khám phá" tìm trên bảng/thuật ngữ/người, không chỉ menu |
| **Trang toàn cảnh cho mỗi tài sản** | Atlan asset profile; đầu trang ghim thông tin quản trị; hiện trạng thái chất lượng ngay trên trang (01/2026) | Trang bảng: mô tả, owner/steward, cột, **xem trước chỉ đọc**, lineage, lịch sử |
| **Thay đổi đi qua đề xuất + duyệt** | DataHub 2.4: đề xuất mở ra trang review có **diff** hiện tại/đề xuất; OpenMetadata 1.13: task duyệt hiển thị thay đổi, **chặn tự duyệt** | "Đề xuất thay đổi" → hộp "Phê duyệt" → áp dụng bằng PR_CRUD_HANDLER001 hiện có → ghi lịch sử |
| **Quyền truy cập theo yêu cầu** | Atlan: workflow cấp quyền có điều kiện duyệt, tự động hoặc thủ công | "Yêu cầu quyền" thay cho admin sửa bảng quyền |
| **Miền dữ liệu & thuật ngữ có vòng đời** | Purview governance domains; DataHub: vòng đời thuật ngữ | 14 nhóm menu thành miền; thuật ngữ: Nháp → Đã duyệt → Ngừng dùng |
| **Giao diện theo vai trò (persona)** | Atlan: trang mặc định, bộ lọc, tab hiển thị theo persona | 4 vai trò thật: VNPT_PARAM, VNPT_USE_EDITOR, VNPT_STEWARD, ADMIN |
| **Chỉ số sức khỏe metadata** | Collibra / Atlan: độ phủ mô tả, chủ sở hữu, nhãn PII | 4 thẻ KPI trên trang chủ |

Không cần mua hay cài thêm nền tảng nào. Các mẫu trên làm được trên chính backend DataGov (PL/SQL + Java + Node).

## 3. Nguyên tắc thiết kế

1. **Lưới = xem.** Mọi lưới mặc định chỉ đọc (xem trước, lọc, xuất). Sửa trực tiếp chỉ còn ở "chế độ khẩn cấp" của ADMIN, có ghi log.
2. **Thay đổi = biểu mẫu + lý do + người duyệt**, người đề xuất không tự duyệt; thay đổi hàng loạt đi qua **trình nhập Excel**
   (kiểm tra → xem trước khác biệt → gửi duyệt).
3. **Mỗi màn hình bắt đầu từ việc người dùng cần làm**, không phải từ tên bảng.
4. **Dùng lại cái đã có:** PR_CRUD_HANDLER001, Maker/Checker, TBL_AUDIT_LOG, workflow tables, SQL Studio.

## 4. Kiến trúc màn hình

| Màn hình | Ai dùng | Thay cho |
|---|---|---|
| Trang chủ: tìm kiếm, Việc của tôi, xem gần đây, KPI sức khỏe metadata | mọi người | ảnh minh họa "Data System" |
| Khám phá: kết quả dạng thẻ + bộ lọc | mọi người | cây 150 menu |
| Trang bảng: Tổng quan / Cột / Xem trước / Lineage / Lịch sử + nút Đề xuất, Nhập hàng loạt, Mở SQL Studio | mọi người | lưới CRUD |
| Phê duyệt: danh sách, diff, Duyệt / Từ chối / Yêu cầu sửa | Steward, Admin | sửa trực tiếp |
| Thuật ngữ nghiệp vụ | mọi người | (đang ẩn trong view) |
| Quản trị: ma trận quyền theo vai trò, danh sách người dùng dạng thẻ | Admin | sửa SECTB_ROLE_PRIVILEGES bằng lưới |
| SQL Studio | DA, DE | giữ nguyên |

Phân loại 14 nhóm menu: **Quản lý Siêu dữ liệu / Metadata** → trang tài sản. **Tham số Tĩnh / Động / ETL** → xem + đề xuất +
nhập Excel có duyệt. **Bảo mật / Phân quyền** → ma trận quyền + yêu cầu quyền. **Xử lý** → thẻ tác vụ có trạng thái chạy.

## 5. Lộ trình (làm dần, mỗi bước dùng được ngay)

| Giai đoạn | Nội dung | Ước lượng |
|---|---|---|
| 1 | Lưới chỉ đọc mặc định; ngăn chi tiết dòng (đã có trong App Shell) chuyển thành **Đề xuất thay đổi**; bảng yêu cầu thay đổi + hộp Phê duyệt có diff; ghi TBL_AUDIT_LOG | 2 tuần |
| 2 | Trang chủ (Việc của tôi, KPI) + Trang bảng (Tổng quan / Cột / Xem trước / Lịch sử) dựng từ ALLTB_DEF_* | 2–3 tuần |
| 3 | Trình nhập Excel có kiểm tra + diff; ma trận quyền; Thuật ngữ | 2–3 tuần |
| Sau | Trực quan, Chất lượng, Giám sát ETL: thiết kế lại khi có nhu cầu (đang ẩn) | |

## Nguồn

- Gartner MQ 2026 Leaders: [Atlan](https://atlan.com/atlan-named-leader-in-gartner-da-governance-magic-quadrant/), [Collibra](https://www.collibra.com/resources/2026-gartner-magic-quadrant-for-data-analytics-platforms), [Informatica](https://www.informatica.com/data-governance-magic-quadrant.html), [Ataccama (phân tích thay đổi)](https://www.ataccama.com/blog/gartner-magic-quadrant-for-data-and-analytics-governance-platforms-2026-explained-what-changed-this-year)
- Atlan release notes: [01/2026 (DQ trên search/profile/lineage)](https://shipped.atlan.com/date/2026/1), [04/2026 (featured custom metadata)](https://shipped.atlan.com/date/2026/4), [09/2025 (workflow cấp quyền)](https://shipped.atlan.com/date/2025/9), [persona](https://docs.atlan.com/tags/governance)
- [DataHub v2.4.0 (trang review đề xuất có diff)](https://docs.datahub.com/docs/managed-datahub/release-notes/v_2_4_0), [OpenMetadata 1.13 (task duyệt, chặn tự duyệt)](https://docs.open-metadata.org/v1.13.x/releases/1.13-release)
- [Microsoft Purview governance domains](https://learn.microsoft.com/purview/concept-governance-domain), [Unified Catalog](https://learn.microsoft.com/purview/unified-catalog)
