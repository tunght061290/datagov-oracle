# Cấu trúc dữ liệu quản trị của DataGov: đánh giá và mô hình chuẩn tối thiểu

Ngày 20/11/2026. Dữ liệu đo trực tiếp trên DB test (PDB DATAGOV, schema C##DATADMIN).

## 1. Kết luận

Chưa đạt chuẩn của một nền tảng DataGov hàng đầu. Gần như mọi khái niệm cần có đều đã có bảng, nhưng bị chia ra nhiều nơi,
không có khoá chung, phần lớn còn trống và không có quy trình xác nhận:

| Hạng mục | Hiện trạng đo được |
|---|---|
| Tài sản dữ liệu đang quản trị | 808 (420 bảng lake + 388 view), nằm rải ở 3 sổ đăng ký: `TBL_TABLE_DICTIONARY`, `METADATA_TABLE` (trùng nhau 38 bảng), `METADATA_VIEW` |
| Điểm đầy đủ hồ sơ trung bình | **12/100** (thang 10 tiêu chí ở mục 3) |
| Có chủ sở hữu là tài khoản thật | **0/808**. Chủ sở hữu được ghi dạng chữ tự do ở 5 nơi; `TBL_DATAGOV_USER_LIST` có 0/51 người khớp tài khoản đăng nhập; `METADATA_VIEW.NGUOI_CHU_TRI` là mã nhân sự, không phải tài khoản |
| Phân loại theo Luật Dữ liệu và Luật Bảo vệ dữ liệu cá nhân (BVDLCN) | 0/808. `DICT_COLUMNS001.LABEL` = `RESTRICTED` cho 99% cột, tức giá trị mặc định chứ không phải phân loại thật |
| Mô tả cột | 1% của 155.766 dòng `DICT_COLUMNS001`; gắn thuật ngữ: 0% |
| Thuật ngữ nghiệp vụ | 3.218 thuật ngữ, **0 thuật ngữ đã duyệt** (1.723 chờ duyệt, 1.471 nháp, 24 kế hoạch); `DATA_OWNER` của cả 3.218 thuật ngữ là `VNPT087` (giá trị giữ chỗ); bảng nối thuật ngữ với cột trống |
| Miền dữ liệu | 3 bảng: `PARTB_TAXONOMY_DOMAIN001` (136 nút, 5 cấp, dùng được), `DATA_DOMAIN_TAXONOMY` (8 dòng thử), `DG_DATA_DOMAIN` (trống) |
| Dữ liệu cá nhân | 4 nơi: kết quả quét `DS_PII_SCAN_RESULTS` (87.343 cột, 104 tài sản có gợi ý), file xác nhận tạm, `DICT_DATA_LABEL001`, `DICT_DATA_LABEL_PII001`. Chưa nơi nào ghi kết luận cuối cùng |
| Chất lượng dữ liệu | Có quy tắc cho 40 bảng (`DS_DQ_TECHNICAL_RULE`), kết quả cho 12 trường |
| Dòng dữ liệu (lineage) | Mức view: 161 tài sản có liên kết (`METADATA_VIEW_BANG` / `_DEPENDENCY`). Mức cột: 12 bảng `TBMETA_*LINEAGE*` đều trống |
| Nhật ký thay đổi | `TBL_AUDIT_LOG` chỉ có dữ liệu 2 ngày (22–23/07/2025), sau đó ngừng ghi |
| Bảng trống hoặc trùng chức năng | Khoảng 25 bảng (mục 4.3) |

Hôm nay đã triển khai phần lõi để đo và sửa được tình trạng trên (mục 5). Không tạo thêm một "hệ thống catalog" mới.
Cả nền tảng chỉ có **1 bảng mới** là `DG_ASSET`; các bảng khác được dùng lại.

## 2. Chuẩn tham chiếu

- **DAMA-DMBOK2 / DCAM:** mỗi tài sản cần đủ 3 lớp metadata (nghiệp vụ, kỹ thuật, vận hành), có người chịu trách nhiệm rõ
  ràng (data owner, data steward) và có quy trình duyệt khi thay đổi.
- **Các nền tảng dẫn đầu:** Collibra, Atlan, Informatica (Gartner MQ 2026); OpenMetadata, DataHub, Microsoft Purview.
  Các nền tảng này dùng chung một "thẻ tài sản" gồm: owner tham chiếu tới người/nhóm (không ghi chữ tự do), domain, glossary
  term, classification tag, tier, certification, lifecycle, data quality test, lineage. Thay đổi được đưa qua task hoặc
  approval. OpenMetadata và DataHub chặn người đề xuất tự duyệt.
- **Pháp lý Việt Nam:**
  - Luật Dữ liệu 60/2024/QH15 (hiệu lực 01/07/2025; Nghị định 165/2025/NĐ-CP hướng dẫn) chia dữ liệu thành **cốt lõi /
    quan trọng / khác**. Danh mục dữ liệu cốt lõi và quan trọng do Thủ tướng ban hành.
  - Luật Bảo vệ dữ liệu cá nhân 91/2025/QH15 (hiệu lực 01/01/2026) phân biệt dữ liệu cá nhân **cơ bản / nhạy cảm**. Nhãn
    CNCB / CNNC của máy quét hiện tại khớp với cách phân loại này.
- **E:\dataplatform (tham khảo chức năng):** `metadata_workflows` gồm các bước onboarding → enriching → taxonomy_review →
  published → deprecated, có 4 vai trò stewardship, phải qua kiểm tra trước khi công bố, có tái chứng nhận định kỳ và
  nhật ký chuyển trạng thái chỉ ghi thêm. Ngoài ra có `approval_gates` / `approval_requests`, `masking_policies`,
  `metadata_access_requests`. DataGov lấy phần cốt lõi của các ý tưởng này, nhưng làm theo stack và luồng hiện tại
  (Redis, Java MultiRun, PR_CRUD_HANDLER001, giao diện jQuery).

## 3. Thông tin tối thiểu cho mỗi tài sản (8 nhóm)

| # | Nhóm | Thông tin bắt buộc | Lưu ở đâu (chuẩn) | Tiêu chí chấm điểm |
|---|---|---|---|---|
| 1 | Định danh | FQN, loại, hệ thống/schema/bảng nguồn | `DG_ASSET.ASSET_FQN` (= tên bảng lake `HỆTHỐNG_SCHEMA_BẢNG` hoặc VIEW_ID), `SOURCE_*` | - |
| 2 | Ý nghĩa nghiệp vụ | Tên nghiệp vụ, mô tả, miền dữ liệu; mô tả và thuật ngữ của từng cột | `DG_ASSET.DISPLAY_NAME/DESCRIPTION/DOMAIN_CODE`; cột: `DICT_COLUMNS001.COLUMN_DESC/BUSINESS_TERM` | Mô tả; Miền; ≥ 80% cột có mô tả (với view: biết bảng nguồn) |
| 3 | Trách nhiệm | Chủ sở hữu (chịu trách nhiệm giải trình), người quản lý dữ liệu, người phụ trách kỹ thuật, đều là **tài khoản thật** | `DG_ASSET.DATA_OWNER/DATA_STEWARD/TECH_OWNER` → `SECTB_USER_DEF.USER_CODE` | Chủ sở hữu; Người quản lý |
| 4 | Phân loại và bảo vệ | Loại theo Luật Dữ liệu; mức dữ liệu cá nhân; mức truy cập; mức trọng yếu | `DG_ASSET.DATA_CATEGORY/PERSONAL_DATA/ACCESS_LEVEL/CRITICALITY` (có ràng buộc CHECK); cột: `DICT_COLUMNS001.DATA_TAG/MASKING_POLICY` | Phân loại; Dữ liệu cá nhân; Mức truy cập |
| 5 | Vòng đời và chứng nhận | Trạng thái, người/ngày chứng nhận, hạn rà soát lại | `DG_ASSET.LIFECYCLE/CERTIFIED_BY/CERTIFIED_AT/REVIEW_DUE` | Đã công bố, chứng nhận còn hạn |
| 6 | Chất lượng | Quy tắc, ngưỡng, kết quả gần nhất | `DS_DQ_TECHNICAL_RULE`, `DS_DQ_SUMMARY` | ≥ 1 quy tắc (với view: logic đã được duyệt) |
| 7 | Dòng dữ liệu | Nguồn và đích, phụ thuộc giữa các view | `METADATA_VIEW_BANG`, `METADATA_VIEW_DEPENDENCY` | (thay cho tiêu chí cột khi tài sản là view) |
| 8 | Thay đổi và kiểm toán | Ai đề xuất gì, ai duyệt, kết quả áp dụng | `DICT_CHANGE_REQUEST` (diff từng trường) + `DG_APPROVAL_GATE` | - |

Thông tin vận hành (tần suất cập nhật, thời hạn lưu trữ) cũng nằm trong `DG_ASSET` nhưng không tính điểm.
Điểm = 10 tiêu chí × 10 điểm, tính tự động trong view `VW_DG_ASSET_SCORECARD`.

## 4. Mô hình đích tối thiểu

### 4.1 Nguyên tắc
1. **Mỗi khái niệm chỉ có một nơi lưu chuẩn.** Các bảng cũ vẫn dùng cho nghiệp vụ vận hành (cấu hình đồng bộ, yêu cầu
   onboard), nhưng không còn là nguồn sự thật cho quản trị.
2. **Người là tài khoản**, không ghi chữ tự do. Nhờ vậy phân quyền duyệt, thông báo và "việc của tôi" đều dựa trên cùng
   một mã tài khoản.
3. **Giá trị phân loại là danh sách đóng** (ràng buộc CHECK trong DB), bám theo luật.
4. **Mọi thay đổi đi qua đề xuất → duyệt.** Người đề xuất không tự duyệt. Lịch sử tự sinh từ `DICT_CHANGE_REQUEST`.
5. **Đo được.** View scorecard cho biết tài sản nào thiếu gì, ai cần làm gì.

### 4.2 Vai trò của các bảng

| Khái niệm | Bảng chuẩn (giữ) | Bảng gợi ý / vận hành (giữ, không phải nguồn sự thật) |
|---|---|---|
| Tài sản | **`DG_ASSET`** (mới) | `TBL_TABLE_DICTIONARY` (cấu hình đồng bộ lake), `METADATA_TABLE` (yêu cầu onboard), `METADATA_VIEW` (vòng đời view KPI) |
| Cột | `DICT_COLUMNS001` | `DICT_COLUMNS001_ONEBSS`, `DICTIONARY_FIELDDEF001` (từ điển nguồn) |
| Thuật ngữ | `TBL_BUSINESS_GLOSSARY` + `DICT_COLUMNS001.BUSINESS_TERM` | `DICT_FIELDS_MAPPING001` (nối nhiều-nhiều, khi cần) |
| Miền dữ liệu | `PARTB_TAXONOMY_DOMAIN001` | `PARTB_TAXONOMY_DETAILS001` |
| Người | `SECTB_USER_DEF` | `TBL_DATAGOV_USER_LIST`, `DG_DATA_OWNER_INFO`, `METADATA_NHANSU` (cần nối về `USER_CODE`, xem P2) |
| Dữ liệu cá nhân | `DG_ASSET.PERSONAL_DATA` (mức tài sản), `DICT_COLUMNS001.DATA_TAG` (mức cột) | `DS_PII_SCAN_RESULTS` (gợi ý của máy quét), `DS_PII_CONFIRM_UPLOAD_TEMP` |
| Chất lượng | `DS_DQ_TECHNICAL_RULE`, `DS_DQ_SUMMARY`, `DS_DQ_DETAIL` | `DQ_RULE_REQUEST`, `TBL_BUSINESS_RULE` (yêu cầu quy tắc) |
| Dòng dữ liệu | `METADATA_VIEW_BANG`, `METADATA_VIEW_DEPENDENCY` | `TBL_KPI_KEY_COLUMN_JOIN` |
| Thay đổi và duyệt | `DICT_CHANGE_REQUEST`, `DG_APPROVAL_GATE` | `TBL_AUDIT_LOG` (đã ngừng ghi) |
| Hệ thống nguồn | `DICT_SYSTEM001` | - |

### 4.3 Bảng trống hoặc trùng chức năng: đề xuất đóng băng (ẩn menu), xoá sau một phiên bản
`DG_DICT_TABLE`, `DG_DICT_COLUMN`, `DG_BUSINESS_GLOSSARY`, `DG_DATA_DOMAIN`, `DG_CDE_INFO`, `DICT_METADATA_TABLES001`,
`DICT_METADATA_FIELDS001`, `DICT_FIELDS001`, `DICT_FIELDS0011`, `DICT_GLOSSARY_FIELDS001`, `DICT_GLOSSARY_GROUP001`,
`DICT_GLOSSARY_MAPPING001`, `DICTIONARY_TABLEMAP001`, `DICTIONARY_FIELDMAP001`, `DICT_SYSTEM`, `DICT_SYSTEM002`,
`DICT_TAXONOMY_DOMAIN001`, `DATA_DOMAIN_TAXONOMY` (8 dòng thử), `DICT_COLUMNS001_001`, `DICT_COLUMNS001_MENU`,
`DICT_COLUMNS001_LINEAGE`, `DQ_BUSINESS_RULE`, `DQ_BUSINESS_RULE_NEW`, `DS_DQ_*_9610_V2`, `DS_DQ_*_KH_TB`.
Chưa xoá ngay vì một số màn hình hoặc procedure cũ có thể còn tham chiếu. Cần quét `USER_DEPENDENCIES` và menu trước khi xoá.

## 5. Đã triển khai hôm nay (staging → production)

**DB** (`SQL/governance_20261120/02_asset_profile.sql`, chạy lại nhiều lần vẫn an toàn; rollback: `98_rollback_asset_profile.sql`):
- `DG_ASSET`: 25 cột, có ràng buộc giá trị cho loại, phân loại, dữ liệu cá nhân, mức truy cập, mức trọng yếu và trạng thái.
  Trigger chuẩn hoá FQN và ghi thời điểm cập nhật.
- Nạp ban đầu 808 thẻ từ 3 sổ đăng ký (người tạo `DG_SEED_20261120`), lấy được 582 mô tả có sẵn. Chủ sở hữu và phân loại
  để trống, chờ steward xác nhận: không đoán thay họ.
- `VW_DG_ASSET_SCORECARD`: liệt kê mọi tài sản đã biết (kể cả tài sản mới đăng ký nhưng chưa có thẻ), gồm điểm, danh sách
  còn thiếu, gợi ý dữ liệu cá nhân từ máy quét, độ phủ mô tả cột, số quy tắc chất lượng, liên kết dòng dữ liệu và số đề
  xuất đang chờ. Truy vấn toàn bộ mất khoảng 0,9 s.
- Bật cổng duyệt cho `DG_ASSET` (người duyệt: ADMIN, VNPT_STEWARD).

**Java** (`GovernanceService`): thêm các thao tác `assets` (danh sách việc cần làm, 7 bộ lọc, tìm kiếm, KPI cache 60 s),
`asset` (thẻ đầy đủ), `assetOptions` (miền, tài khoản, danh sách giá trị), `proposeAsset`.
- Đề xuất được ghi thành một lần lưu bình thường trên `DG_ASSET`, nên đi đúng đường phê duyệt đã kiểm thử. Tài sản chưa có
  thẻ thì tạo bằng INSERT.
- Kiểm tra phía server: chỉ cho phép sửa các trường trong danh sách cho phép, kiểm tra độ dài, giá trị phân loại, tài khoản
  và miền có tồn tại hay không.
- **Không cho công bố** khi còn thiếu một trong 7 trường: mô tả, chủ sở hữu, người quản lý, miền, và 3 phân loại.
- **Duyệt một thẻ đang ở trạng thái PUBLISHED = chứng nhận:** hệ thống tự ghi người duyệt, ngày duyệt và hạn rà soát 12 tháng.

**Giao diện** (`dg-governance.js`): nút "Quản trị" trên header mở ngăn "Hồ sơ dữ liệu", gồm:
- 6 chỉ số toàn nền tảng.
- Bộ lọc việc cần làm: tôi phụ trách / chưa có chủ sở hữu / dữ liệu cá nhân cần xác nhận / chờ duyệt / đã công bố /
  quá hạn rà soát.
- Thẻ tài sản ghi rõ "cần bổ sung" những gì.
- Form "Đề xuất cập nhật" dùng ngôn ngữ nghiệp vụ, có gợi ý của máy quét.

Bảng dữ liệu chỉ còn dùng để xem; thay đổi đều đi qua thẻ và qua duyệt.

**Sửa thêm trong lúc kiểm thử:**
- F5 (khôi phục phiên) đôi khi làm mất menu bên trái: khung trang được gửi sau menu nên ghi đè lên menu. Đã sửa ở
  `util/socket-handler-lock-record.js`.
- `datagov restart java web`: watchdog tự bật lại web trong lúc java còn đang khởi động. Đã sửa ở `ops/datagov.ps1`.
- Bộ lọc op trong `index.js` chưa cho các op mới đi qua; bài test trình duyệt đã phát hiện lỗi này.

**Kiểm thử (staging, tài khoản DGT_*):**
- `ops/e2e/governance_check.js`: 37/37.
- `ops/e2e/asset_check.js`: 37/37 (đọc, chặn dữ liệu sai, đề xuất → duyệt, công bố = chứng nhận, từ chối, tạo thẻ mới,
  tắt cổng thì lưu thẳng, khôi phục đúng từng byte).
- `ops/e2e/governance_ui.js`: 15/15.
- `ops/e2e/asset_ui.js`: 14/14 (2 người dùng thật trên trình duyệt, không có lỗi JS).
- Smoke staging và production: 0 lỗi.

## 6. Các vấn đề đã nêu và cách đã xử lý (cập nhật 20/11/2026 tối)

1. **Bảo mật: server không kiểm quyền theo bảng.** Đã xử lý theo hai lớp:
   - Lưu: mọi bảng có menu cần duyệt (`DEFAULT_GATE=Y`). Bảng phân quyền (`SECTB_*`, `SEC_*`, `PARTB_MENU*`,
     `FREQ_RUN_FINAL_VIEW`) chỉ ADMIN khác người đề xuất được duyệt. Mọi kiểm tra chạy ở server, không phụ thuộc trình duyệt.
   - Quyền theo bảng: Java đối chiếu mỗi lần đọc/ghi với `VWSEC_ONLYROLE_MENUTABLES`. Đang ở chế độ **LOG** (ghi
     `DG_AUTHZ_LOG`, không chặn). Sau khoảng 1 tuần, ADMIN xem bảng "Truy cập ngoài quyền", cấp quyền cho các trường hợp hợp
     lệ, rồi chuyển **ENFORCE** (chặn ghi; đọc vẫn chỉ ghi log). Câu SELECT vẫn do trình duyệt soạn: việc chặn đọc cần làm
     lại tầng truy vấn, nằm trong P3.
2. **Mẫu dữ liệu cá nhân chưa che:** đã xoá 43.960 giá trị chưa che (bản đã che vẫn giữ đủ). Trigger
   `TRG_PII_RESULTS_NO_RAW` buộc mọi lần ghi sau này chỉ lưu bản đã che, kể cả khi máy quét bên ngoài vẫn gửi bản gốc.
3. **`DICT_SYSTEM001.USERNAME/PASS`:** ràng buộc `CK_DICT_SYSTEM001_NO_CRED` cấm lưu giá trị vào hai cột này. Không dùng
   DROP COLUMN vì lưới cũ đánh số cột theo vị trí: xoá cột giữa bảng sẽ làm lệch dữ liệu khi lưu.
4. **Bảng trống:** 10 bảng đã có đủ bằng chứng không dùng (không menu, view, PL/SQL hay code nào tham chiếu) được chuyển
   READ ONLY, đảo ngược được. Các bảng `DG_*` trống còn menu và các bảng `DS_DQ_*`/`DS_PII_*` (công cụ ngoài có thể ghi)
   được giữ nguyên.
5. **Special mission:** `DeleteFreqDataset`/`RegisterFreqDataset` trên bảng cần duyệt được hoãn và gắn vào chính đề xuất
   của lần lưu đi kèm. Khi duyệt, các bước này chạy trước theo thứ tự, và nếu một bước lỗi thì không chạy gì thêm. Khi từ
   chối thì không chạy gì.
6. Còn lại, cần nghiệp vụ quyết định: chỉ định người duyệt thật cho 3.218 thuật ngữ (thay `VNPT087`); danh sách bảng nên
   miễn duyệt (ví dụ bảng theo dõi tiến độ hằng ngày) nếu quy trình duyệt quá nặng.

## 7. Lộ trình tiếp (giữ ở mức vừa đủ)

- **P1 (xong hôm nay):** thẻ tài sản, scorecard, đề xuất → duyệt → chứng nhận, giao diện theo việc cần làm.
- **P2 (2–4 tuần, chủ yếu là việc của con người):**
  - Giao chủ sở hữu và người quản lý trước cho 104 tài sản có dữ liệu cá nhân và các tài sản TIER1; xác nhận mức dữ liệu cá nhân.
  - Nối thuật ngữ → cột: gợi ý theo tên cột, steward duyệt.
  - Nối `TBL_DATAGOV_USER_LIST` / `METADATA_NHANSU` về `USER_CODE`.
  - Kiểm quyền theo bảng phía server (mục 6.1).
  - Xoá mẫu dữ liệu cá nhân chưa che (mục 6.2).
- **P3:**
  - Đóng băng rồi xoá ~25 bảng trống.
  - Lineage mức cột từ service PubSubLineage.
  - Quy tắc chất lượng cho mọi tài sản TIER1.
  - Nhắc tái chứng nhận khi `REVIEW_DUE` đến hạn.
- **Mục tiêu đo bằng scorecard:** tài sản TIER1 đạt ≥ 80 điểm; 100% tài sản có dữ liệu cá nhân có chủ sở hữu và đã xác nhận phân loại.

## 8. Vận hành

```
venv313\Scripts\python.exe SQL\governance_20261120\run_sql.py SQL\governance_20261120\02_asset_profile.sql   # thêm thẻ cho tài sản mới đăng ký (an toàn khi chạy lại)
node ops\staging\seed-test-user.js            # đăng nhập staging cho DGT_MAKER / DGT_CHECKER / DGT_ADMIN
node ops\e2e\governance_check.js && node ops\e2e\asset_check.js
node ops\e2e\governance_ui.js && node ops\e2e\asset_ui.js
```
Tài khoản thử `DGT_MAKER` / `DGT_CHECKER` / `DGT_ADMIN` (mật khẩu trong DB không dùng được, chỉ đăng nhập ở staging) và
bảng `DGT_GOV_TEST` chỉ phục vụ kiểm thử; xoá được bằng `99_rollback.sql` cùng các dòng `CREATED_USER = 'GOV_TEST_20261120'`.
