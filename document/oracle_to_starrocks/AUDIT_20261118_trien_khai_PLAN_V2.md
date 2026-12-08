# Audit triển khai PLAN_V2 và các thủ tục gen view (18/11/2026)

Phạm vi audit:
- `service/Ora2SrCompiler` (compiler, verifier, catalog, cli);
- 16 file Java đã sửa;
- `ParamJdbc.properties`;
- 9 đối tượng PL/SQL gen view trên Oracle 204: `PR_ENGINE_CALCMAP_VIEW001_NEW`, `PR_ENGINE_GENENGINECALCRUN001`, `FN_GET_SELECT002`, `PR_CONVERT_ORA_SS_002`, `FN_STANDARD_SELECT001(_ORG)`, `FN_ADD_ALIAS`, `FN_GET_ALIAS_NEW_V2`, `PR_UPDATE_*`;
- các view đầu vào của generator.

Phương pháp:
- Đọc mã nguồn đang chạy trên 204 (`USER_SOURCE`), không dùng bản sao trên Desktop.
- Truy vấn **chỉ đọc** trên Oracle 204 và StarRocks.
- StarRocks chỉ chạy `SELECT` hằng số và `LIMIT 0`.
- **Không ghi gì vào DB.**

## 0. Kết luận

Phần hạ tầng đã đúng hướng:
- StarRocks đã lên **4.1.8-b16342f**.
- Đã có compiler AST, `SR_ARTIFACT`, publish nguyên tử bằng SWAP, executor theo DAG có bỏ qua view con khi view cha lỗi.

Tuy nhiên, **con số "1.309 view VERIFIED" chưa có nghĩa là dữ liệu đúng.** Có 5 lỗi P0 làm sai dữ liệu mà không báo lỗi, và các lỗi này đang chạy trên production. Tất cả đã được sửa trong code. Phần cần thao tác trên DB (biên dịch lại, deploy PL/SQL, dọn dữ liệu) đang chờ anh/chị duyệt (mục 5).

## ⚠ Sự cố đang diễn ra (phát hiện lúc 22:45)

- Lúc **22:18:35–22:18:39**, một tiến trình **không phải compiler CLI** đã ghi **7.216 artifact active** vào `SR_ARTIFACT` mang nhãn `COMPILER_VER = 2.1.0-sr4.1.8` (nhãn phiên bản của bản compiler đang sửa). Trong đó có **6.539 dòng `VERIFIED` + `CUTOVER_FLAG='Y'`**.
- Các artifact này **không có bằng chứng xác minh**:
  - chỉ 8 dòng G2 PASS (965 INCONCLUSIVE, 13 FAIL);
  - không có G1;
  - `OUTPUT_SCHEMA` rỗng;
  - `PARAMS` NULL (CLI luôn ghi JSON vào cột này).
- Ghi 7.216 view trong 4 giây cũng không thể đã chạy G1/G2 thật.
- `VW_TBL_CONVERTED_SS001` hiện đang cấp các SQL này cho executor.
- Từ 22:18 executor **chưa chạy view nào**, nên chưa có dữ liệu sai.
- 1.308 artifact VERIFIED cũ vẫn còn (`IS_ACTIVE='N'`) và khôi phục được.
- Cùng thời điểm, `compiler.py` bị chỉnh song song (thêm rule `TIMESTAMPDIFF`). Rất có thể có một agent/script khác đang chạy trên cùng repo và cùng DB.

**Đề xuất:** dừng tác nhân kia, rồi chạy `compile-batch --verify --save-db --cutover`. Lệnh này ghi đè bằng trạng thái đã qua G1+G2. Nếu cần chặn ngay trước đó: `UPDATE SR_ARTIFACT SET CUTOVER_FLAG='N' WHERE IS_ACTIVE='Y' AND OUTPUT_SCHEMA IS NULL`. (Chưa thực hiện: cần anh/chị duyệt.)

Phạm vi thực tế:
- executor (`VWPAR_AUTO_VIEW_INSERT001`) có **1.321 view**;
- trước sự cố: 1.262 view có SQL VERIFIED, **61 view chạy bằng SQL regex SingleStore** (fail-open, P0-2);
- registry có calcmap: 7.216 view.

## 1. P0: sai dữ liệu nhưng không báo lỗi

| # | Vấn đề | Bằng chứng | Đã sửa |
|---|---|---|---|
| P0-1 | **Biến động bị đóng băng.** Compiler lấy SQL từ `ALLTB_CODE2VARCHAR001`, nơi `@@VAR@@` đã bị thay bằng giá trị *tại lúc gen view*. Ngoài ra, chính bảng biến phía Oracle cũng cũ. | **646/1.309** artifact VERIFIED có template chứa `@@VAR@@` nhưng `PARAMS` rỗng. Golden corpus chứa `202505`, `20250701`, `'30/09/2025'`. Đo ngày 18/11: biến tính từ `PARTB_STATIC_ALLCODES` (cú pháp Oracle) cho **202511 / 2025**, còn `PARTB_STATIC_ALLCODES_PRO` (giá trị lake đang chạy, cú pháp SingleStore) cho **202611 / 2026**, tức lệch đúng 1 năm. | Compiler dùng template `ALLTB_CODE2VARCHAR001_ORG` (khớp `SQL_CODE`). Cách gắn biến: literal lấy từ `_PRO` (giá trị hiện hành); biểu thức thì dùng bản Oracle hoặc bản dịch từ `_PRO`, **chỉ khi tính ra cùng giá trị** trên Oracle và SingleStore (SELECT hằng). Kết quả: 63/64 biến lake được xác minh, 1 biến fail-closed. Đối chiếu 670 template: 664 tái tạo đúng SQL đã gen, 6 hỏng (thiếu JOIN) bị G1 chặn. View không có template thì FAILED với `DYNAMIC_TEMPLATE_MISSING`. |
| P0-2 | **Fail-open.** `VW_TBL_CONVERTED_SS001` lùi về SQL **regex SingleStore** cho mọi view chưa VERIFIED. `--update-legacy` ghi cả SQL mới COMPILED (chưa xác minh) và cắt cụt ở 31.999 ký tự. | Trong 1.321 view của executor, **61 view** được cấp SQL regex SingleStore để chạy trên StarRocks (trước sự cố 22:18). | `plsql/08_VW_TBL_CONVERTED_SS001.sql` chỉ trả SQL VERIFIED. Java bỏ `--update-legacy`. Verifier chỉ ghi legacy khi VERIFIED và không vượt độ dài. |
| P0-3 | **Compiler sinh SQL chạy được nhưng sai ngữ nghĩa.** | Đo trực tiếp trên StarRocks: `datetime - 1` = `20261118099999.0`; `CONCAT('a',NULL)` = NULL; `SUBSTRING`/`TRIM`/`REGEXP_EXTRACT` trả `''` thay vì NULL; DECIMAL ép sang chuỗi ra `'1.500000'`. | Compiler v2.1, chi tiết ở mục 1.1. |
| P0-4 | **Cổng xác minh quá lỏng.** Batch không chạy G1. G2 chỉ so tên cột, không so kiểu. | 337 view active đang INVALID trên Oracle vẫn được đánh VERIFIED. Lỗi "ngày bị tính thành số" không bị phát hiện. | Batch chạy G1 + G2. G2 so **nhóm kiểu** cột với Oracle; riêng mã 1/254 (NULL, LARGEINT) được cho qua. |
| P0-5 | **Ghi dữ liệu thử vào production.** `sync-sample-from-ss` chèn tới 2.000 dòng SingleStore vào các bảng nguồn đang rỗng trong `vnptraw_daily`. `run-dag-load-test` SWAP bảng TBENGEN thật bằng kết quả tính trên dữ liệu đó. | Mã cũ trỏ thẳng vào `10.165.13.128 / vnptraw_daily`. | Hai lệnh này **từ chối** chạy vào DB production. DAG test mặc định chỉ đọc (`COUNT(*)`); chế độ `materialize` chỉ ghi vào sandbox. **Dữ liệu mẫu đã chèn cần dọn (mục 5).** |

### 1.1. Các lỗi ngữ nghĩa đã sửa trong compiler (v2.1)

Mỗi lỗi có fixture riêng; tổng cộng **78/78 test qua**.

| Rule | Lỗi trong v2.0 | v2.1 |
|---|---|---|
| A3 | `CONCAT(a,b)` của Oracle được giữ nguyên thành `CONCAT` StarRocks: gặp NULL thì cả kết quả NULL | Xử lý như `\|\|`: `NULLIF(CONCAT_WS('', …), '')` |
| A3 / H6 | Số ép sang chuỗi ra `'1.500000'`, `'123.000000'` (unconstrained NUMBER map sang DECIMAL(38,6)). Khoá ghép kiểu `MA \|\| '_' \|\| ID` lệch với Oracle | Số nguyên: `CAST`. DECIMAL: bỏ số 0 thừa và số 0 đứng đầu (`'1.5'`, `'-.5'`), đã thử trên StarRocks |
| H6 | `TO_CHAR(n, '00')` / `'999,999'`: định dạng bị bỏ âm thầm | Fail-closed (`H6-NUM-FMT`) |
| B7 | `TO_CHAR(date)` không có định dạng ra `'2026-11-18 00:00:00'` | Theo NLS: `UPPER(DATE_FORMAT(x,'%d-%b-%y'))` ra `18-NOV-26` |
| B2/B3 | `T.D - 1`, `MAX(d) - 1`, `DECODE(..)-1`, `GREATEST(..)-1`, cột của CTE: để nguyên phép trừ số | Suy luận kiểu theo scope (subquery, CTE, `*`, aggregate, CASE/DECODE). Phép cộng trừ ngày còn sót thì **fail-closed** |
| A2 | `NVL(SUBSTR(x,5,2),'N/A')` trả `''` thay vì `'N/A'` | `SUBSTRING`/`TRIM`/`REPLACE`/`REGEXP_*`/`LPAD`/`TRANSLATE` được bọc `NULLIF(…,'')` |
| B9 | `ROUND(date)` bị tính như phép làm tròn số | Làm tròn đến ngày gần nhất |
| E1/E4 | `ROWNUM <= 1 OR x=5` thành `TRUE OR …`. `COUNT(*) … WHERE ROWNUM<=10` thành LIMIT sau khi đã gộp | Fail-closed |
| B8 | `'HH'` map sang 24h; `'DDMONYYYY'` lọt qua | `%h`; mọi ký tự không dịch được thì fail-closed |
| F2 | CONNECT BY có WHERE: điều kiện bị áp trong lúc duyệt nên cắt mất nhánh con. `SYS_CONNECT_BY_PATH` gặp NULL thì cả chuỗi NULL | Có WHERE thì fail-closed; đường dẫn dùng `CONCAT_WS` |
| G1 | `LISTAGG(DISTINCT …)` gây lỗi nội bộ | `GROUP_CONCAT(DISTINCT …)` |
| I2/I6 | Bảng đổi tên sang TBENGEN mất alias, nên cột `VW_X.COL` hỏng. Subquery trong FROM không có alias thì StarRocks báo lỗi | Giữ tên cũ làm alias; tự đặt alias `_SQn` |
| – | SQL dài hơn 32.000 ký tự / 32.767 byte bị cắt khi đi qua view executor | `SR_SQL_TOO_LONG` (FAILED) |

## 2. P1: vận hành và an toàn

| # | Vấn đề | Đã sửa |
|---|---|---|
| P1-1 | `cli.py` chứa mật khẩu dạng rõ của Oracle, StarRocks `root` và SingleStore | Chuyển sang `ora2sr.ini` (git-ignore) hoặc biến môi trường `ORA2SR_*`. **Nên đổi các mật khẩu này và tạo user StarRocks quyền tối thiểu.** |
| P1-2 | Java gọi compiler: timeout 30 giây, trong khi mỗi lần nạp catalog mất khoảng 13 giây; đọc pipe sau `waitFor` có thể treo; đường dẫn hard-code; bỏ qua kết quả (báo convert thành công cả khi chưa VERIFIED) | Đọc cấu hình `ora2sr.*`; timeout 300 giây; ghi output ra file; mã thoát 0/2; ghi `SQL_ERROR_LOG`; `processConvertViewsToSS` trả false nếu chưa VERIFIED. Catalog được cache (cột cache 1 giờ; biến động và bảng ánh xạ TBENGEN luôn đọc mới) |
| P1-3 | Biến global của StarRocks: `time_zone=Etc/UTC`, recursive CTE tắt, `group_concat_max_len=1024`. Chỉ executor tự SET; bước kiểm tra `WHERE 1=0` của `processRunViewsToSS` không SET nên view dùng `WITH RECURSIVE` bị trượt | Hikari `connectionInitSql` cho mọi kết nối StarRocks (`starrocks.sessionInitSql`). Lệnh SET nhiều biến trên một dòng đã thử chạy được |
| P1-4 | `StateInsertData` lấy 2 kết nối mới cho mỗi view nhưng chỉ đóng cặp cuối (lỗi có từ trước) | Đóng kết nối trong `finally` của từng view |
| P1-5 | Bản triển khai xoá luôn chốt chặn view > 100 triệu dòng ở luồng SingleStore | Khôi phục cho SingleStore |
| P1-6 | Luồng biến động trên StarRocks vẫn chạy regex SingleStore và ghi SQL còn `@@VAR@@` vào `TBL_SUCCESS_SQL_LOG` | Trên StarRocks chỉ biên dịch lại (G1+G2) các view bị ảnh hưởng và log những view không VERIFIED |
| P1-7 | Bộ test được báo "100% pass" nhưng `F2_FAIL` thực tế đang trượt | Sửa test; bổ sung 34 fixture hồi quy |
| P1-8 | **Có tác nhân khác đang sửa `compiler.py` cùng lúc**: thêm rule `TIMESTAMPDIFF` (khoảng dòng 1085), đơn vị lạ thì mặc định `SECONDS_DIFF` (fail-open) | Giữ nguyên rule, chỉ đổi đơn vị lạ thành fail-closed (`B-TIMESTAMPDIFF-UNIT`). Cần thống nhất ai sở hữu file |
| P1-10 | Đường batch `ExecuteSqlTree002` (`TBL_TARGET_KPI_RUN_ALL`) có bản `processConvertViewsToSS` riêng **không gọi compiler**, đồng thời `setAutoCommit(false)`/`commit` trên kết nối StarRocks | Gộp về `ExecuteSqlTree001.processConvertViewsToSS`; chỉ dùng autocommit/commit khi chạy SingleStore |
| P1-9 | G1 (`cursor.parse` trên Oracle) có thể **treo vô hạn** khi Oracle recompile một view INVALID và chờ library-cache lock. Batch đã treo hơn 25 phút sau 435 view. Phía Java, timeout 300 giây sẽ giết tiến trình nhưng không ra kết luận gì | `call_timeout` 60 giây cho Oracle, `read_timeout` cho StarRocks. Hết giờ thì G1 = INCONCLUSIVE (`ORACLE_PARSE_TIMEOUT`); view không được VERIFIED |

## 3. Các thủ tục gen view

### 3.1. Sai sót

| # | Thủ tục | Vấn đề | Đo trên 204 | Sửa ở file |
|---|---|---|---|---|
| P2-1 | CALCMAP, GENENGINE, `FN_GET_SELECT002`, `PR_CONVERT_ORA_SS_002` | Bảng làm việc dùng chung bị xoá sạch ở đầu mỗi lần chạy (`TM_*`, `TMTREE_*`, `TBL_TMP_GET_VIEW_TO_REP`, `TBL_CHECKMD_*`, `TBL_FINAL_SQL_TREE`). `VWPARA_ENGINE_CALCMAP002_TEST` đọc `TM_PARATB_ENGINE_CALCMAP001` không lọc purpose. Hai phiên chạy cùng lúc sẽ dựng SQL từ dữ liệu của nhau | Có 3 đường gọi đồng thời: UI, batch `PR_GEN_VIEW_FROM_PURPOSE_CODE`, Java | 01 (khoá lease, vì user không được cấp trực tiếp `DBMS_LOCK`), 04, 06, 07 |
| P2-2 | CALCMAP | 27 lệnh debug. `DBMS_OUTPUT.PUT_LINE(<CLOB>)` gây **ORA-06502 khi SQL > 32.767 ký tự**, nên các view lớn không gen được. Census ghi "0 SQL > 32.000" chính là vì vậy. `PR_UPDATE_ALLTBCLOB001('chk_…')` thực hiện DELETE+INSERT+COMMIT trong vòng lặp từng dòng | 6 dòng debug còn trong `ALLTB_CODE2CLOB` | 05 |
| P2-3 | `FN_GET_SELECT002` | DROP bảng TBENGEN placeholder trước khi dựng DDL (view con lỗi thì bảng mất, view cha lỗi ORA-00942). Cột không theo `COLUMN_ID`, nên `A.*` lệch thứ tự giữa Oracle và StarRocks. `NAME_TABLE` NULL thì tên view bị xoá khỏi SQL. Regex bỏ sót lần xuất hiện thứ 2 khi hai tên chỉ cách nhau một ký tự. Lỗi trả về SQL thay dở dang | – | 04 |
| P2-4 | CALCMAP | Bảng `TMTREE_…_BK081026` phình thêm mỗi lần chạy, không ai đọc | 8.224 dòng | 05 |
| P2-5 | CALCMAP | `DELETE … LIKE 'AUTOGEN~ENGINECALC~'‖P‖'%'` xoá luôn code của purpose khác có cùng tiền tố; `_` trong LIKE khớp mọi ký tự | **1.236** purpose bị ảnh hưởng | 05 |
| P1-6' | CALCMAP | Template `@@VAR@@` (`*002`) chép từ bản đã thay biến (WHERE/HAVING/SELECT), nên các dòng trước bị đóng băng giá trị | 6 template hỏng | 05 |
| P2-6 | GENENGINE | Đọc SQL từ `ALLTB_CODE2VARCHAR001`, đã nén khoảng trắng rồi **cắt ở 31.999 ký tự** (có thể ra SQL hợp lệ nhưng thiếu nhánh) | – | 06 |
| P2-7 | GENENGINE | Xoá `TBL_CONVERTED_SS001` của view **trước** CREATE VIEW. Nếu CREATE lỗi, view Oracle cũ vẫn còn nhưng phía lake không còn gì để chạy | – | 06 |
| P2-8 | GENENGINE, `PR_CONVERT_ORA_SS_002` | `WHEN OTHERS THEN NULL` / ROLLBACK rồi `DBMS_OUTPUT`: lỗi mất dấu. Java báo convert thành công trong khi không có dòng `TBL_CONVERTED_SS001` | – | 06, 07 |
| P3-1 | `FN_STANDARD_SELECT001(_ORG)` | `REPLACE('b.')` sửa cả đuôi định danh (`TB.` thành `TB1.`). Bản `_ORG` với alias NULL biến `b.` thành `.` | 0 dòng hiện tại (rủi ro tiềm ẩn) | 02 |
| P3-2 | `FN_ADD_ALIAS` | `VARCHAR2(100)` gây ORA-06502. `WRITE_LOG` commit giao dịch của bên gọi. `REPLACE` thay cả chuỗi con | – | 03 |
| P3-3 | CALCMAP | Purpose nhiều view: nhánh flush lấy nhầm `WHERE001/GROUP001` cho template, bỏ CONNECT BY/ORDER BY, reset `LEVEL` thành `' SELECT '` | 1 purpose | 05 |
| P3-4 | CALCMAP | `SELECT *` của nhánh UNION sắp cột theo **tên** (`ORDER BY COLUMN_NAME`). Hai bảng khác bộ cột nhưng cùng số cột thì UNION ghép lệch cột mà không báo lỗi | Chưa đo | Chưa sửa (cần quyết định thiết kế) |
| P3-5 | Schema | 130 đối tượng INVALID không còn ai tham chiếu (33 bản `_BK/_TEST/_TUNGHT…`) | – | 90 (chỉ để duyệt) |

### 3.2. Phần thừa

- Trên 204, `PR_CONVERT_SS001` (2.303 dòng regex SingleStore) và `PR_ENGINE_GENTABLE_LAKEDYN001_PARAM` không còn sinh SQL để chạy. Chúng chỉ còn duy trì dòng metadata `TBL_CONVERTED_SS001`. Khi muốn bỏ hẳn, cần cho `VW_TBL_CONVERTED_SS001` đọc từ registry/`SR_ARTIFACT` thay cho `TBL_CONVERTED_SS001` (thay đổi ở Java `processRunViewsToSS`).
- Mỗi lần gen view phải chạy song song hai luồng SQL (`*001` và `*002`). Về lâu dài, chỉ cần dựng template `*002`; bản Oracle có thể suy ra bằng cách gắn biến (đúng như compiler đang làm).

## 4. Kết quả kiểm chứng

- **Compiler:** 78/78 fixture pass. Dry-run toàn bộ 1.326 view active (G1 trên Oracle, G2 trên StarRocks, không ghi DB): xem mục 4.1.
- **Java:** 4 file sửa biên dịch sạch bằng `javac 17` với classpath là jar dependency hiện có.
- **PL/SQL:** đã rà tĩnh, **chưa compile trên DB**. `plsql/deploy_plsql_v2.py` tự backup, compile, in `USER_ERRORS`, và có `--rollback`.

### 4.1. Dry-run compiler v2.1 (G1 trên Oracle + G2 có so kiểu trên StarRocks, không ghi DB)

**1.321 view của executor** (`VWPAR_AUTO_VIEW_INSERT001`). Golden corpus lưu ở `service/Ora2SrCompiler/golden_v2.1/`.

| | v2.0 (artifact gốc) | v2.1 |
|---|---:|---:|
| VERIFIED | 1.306 (cổng lỏng) | **1.170** |
| trong đó view động, dùng giá trị biến **hiện hành** | 0 | **567** |
| không VERIFIED | 15 | 151 |

**140 view trước đây "VERIFIED" giờ bị chặn**, toàn bộ là vấn đề thật, compiler không gây hồi quy:

| Lý do | Số view | Ý nghĩa và việc cần làm |
|---|---:|---|
| `DYNAMIC_TEMPLATE_MISSING` | 70 | View động không có template ORG khớp `SQL_CODE`, nên trước đây chạy bằng giá trị cũ. **Gen lại view** sau khi deploy 05. |
| `G2_CONTRACT_MISMATCH` | 36 | Kiểu cột trên StarRocks khác Oracle. Ví dụ: `TBENGEN_0212620521.HTTT_ID` là `varchar(1020)` trong khi Oracle là NUMBER, nên UNION ALL ra chuỗi. Cần dựng lại bảng upstream / sửa kiểu L0. |
| `G1_ORACLE_FAIL` | 23 | Định nghĩa Oracle với giá trị hiện hành không hợp lệ (ví dụ ORA-00904 thiếu cột). |
| `G2_COMPILE_FAIL` | 7 | 6 ca: bảng TBENGEN trên StarRocks **thiếu cột** mà view con Oracle đã có (ví dụ `LOAI_KH`); bản cũ `A.*` âm thầm bỏ cột. 1 ca: lỗi nội bộ StarRocks. |
| Khác | 4 | 1 biến không xác minh được, 1 biến không tồn tại, 1 ORA-00942, 1 `TO_CHAR(number, mask ngày)` |

Toàn bộ **7.216 view** trong registry có calcmap (lần chạy trước khi sửa phần gắn biến): 4.605 VERIFIED. Chạy lại với bản cuối sẽ cao hơn.

Biến động: 63/64 biến lake được xác minh bằng cách tính giá trị trên cả Oracle và SingleStore. Biến còn lại là `@@COE_CD7_KYHOADON@@` (mask `'%Y%m01'`).

## 5. Việc cần anh/chị duyệt (theo thứ tự)

1. **Ghi kết quả compiler v2.1** vào `SR_ARTIFACT`: `compile-batch --verify --save-db --cutover`. Các view hiện chạy sai sẽ chuyển sang FAILED/UNSUPPORTED kèm lý do.
2. **Deploy PL/SQL 01–07**, kiểm thử một purpose động, sau đó **deploy 08**. Xem `service/Ora2SrCompiler/plsql/README.md`.
3. **Build lại jar** từ các file Java đã sửa và restart service.
4. **Dọn dữ liệu mẫu** đã chèn vào bảng nguồn production. Cần biết lệnh `sync-sample-from-ss` đã chạy lúc nào; các bảng đó tự sạch ở lần sync thật kế tiếp (option 0/1 có TRUNCATE).
5. **Đổi mật khẩu** đã lộ trong `cli.py`. Tạo user StarRocks riêng cho compiler (chỉ SELECT; DDL chỉ trên sandbox).
6. **Gen lại các purpose động** sau bước 2, để 6 template hỏng được dựng lại đúng.
7. Tạo DB sandbox (`vnptraw_daily_sandbox`) làm nơi diễn tập, đúng như mục 12.5 của plan.
