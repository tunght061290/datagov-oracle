# Oracle → StarRocks 4.0: Review plan v1 & Kiến trúc v2

> **Fail-closed Compiler + Verified Atomic Publish**
> Bản review và thiết kế lại cho `oracle_to_starrocks_conversion_plan.md` (v1). Ngày 2026-11-18.

---

## 0. Kết luận

**Plan v1 đi đúng hướng nhưng chưa hoàn hảo, và nếu làm đúng như viết thì sẽ không đạt "100% confidence".**

| | Đánh giá |
|---|---|
| **Đúng và giữ lại** | Chẩn đoán gốc rễ (ghép chuỗi + 2.300 dòng regex, `FORCE VIEW`, cắt 32KB, DAG bằng chuỗi); bỏ regex, chuyển sang AST với sqlglot; catalog kiểu dữ liệu; gate trước khi chạy; DAG lấy từ AST; publish nguyên tử; CLOB xuyên suốt. |
| **Sai kỹ thuật (13 điểm)** | Có rule **không chạy được** trên StarRocks 4.0.16 (`WITH RECURSIVE`), có rule **sai ngữ nghĩa** (`MONTHS_DIFF`, `DATEDIFF`), và "atomic swap" thực ra **không nguyên tử** (`DROP` + `RENAME`). Chi tiết ở mục 2.2. |
| **Bỏ sót (16 điểm)** | Bỏ sót hoàn toàn **lớp sync dữ liệu nguồn**, nơi đang **làm mất phần thập phân** của cột `NUMBER`. Khi đó Gate 3 không bao giờ pass, dù compiler có đúng hoàn toàn. Plan cũng bỏ sót các bẫy ngữ nghĩa kinh điển của Oracle (`''` ≡ NULL, `\|\|` với NULL, `DATE` có giờ, `DECIMAL` mặc định (10,0)). Nguy hiểm nhất: **sqlglot mặc định lặng lẽ xóa `(+)`, `PIVOT`, `IGNORE NULLS`**, SQL sinh ra **vẫn qua `EXPLAIN`**. |
| **Làm quá (over-engineer)** | Viết lại bộ sinh view Oracle bằng Python (dual-target) ngay từ đầu. Đây là rủi ro lớn nhất vì nó thay đổi chính "chuẩn đối chiếu" (Oracle). Thuật toán đồ thị để đoán alias. Dựng thêm FastAPI service mới. |
| **Làm chưa tới (under-engineer)** | Định nghĩa "100% confidence": `EXPLAIN` chỉ bắt lỗi ồn ào, không bắt lỗi im lặng. Không đo corpus trước khi viết rule. Không có golden regression. Không có shadow rollout. Không có đường xử lý tay (manual) có kiểm soát. |

**Kiến trúc v2 giữ xương sống của v1 và thay đổi 5 điểm:**
1. **Đo trước, viết rule sau (assessment-first)**: chạy census corpus thật, chỉ viết rule cho construct thực sự xuất hiện.
2. **Compiler fail-closed**: mỗi rule có ID, fixture và probe. Construct nào chưa có rule đã kiểm chứng thì **FAIL kèm lý do**, không bao giờ đoán.
3. **Thêm L0 – Source Data Contract**: thống nhất ánh xạ kiểu Oracle → StarRocks và đối soát dữ liệu nguồn trước khi đối soát view.
4. **Executor publish nguyên tử** bằng `SWAP WITH` / `INSERT OVERWRITE`, chạy song song theo DAG, và chạy **đúng từng byte SQL đã được kiểm chứng**.
5. **Bỏ dual-target ở giai đoạn đầu**: Oracle tiếp tục là chuẩn đối chiếu (test oracle) cho tới khi StarRocks thành engine chính.

---

## 1. Phạm vi review & bằng chứng

| Đã kiểm chứng | Cách làm |
|---|---|
| Code Java hiện hữu | Đọc [StateInsertData.java](../../datagov/src/main/java/vnpt/coe/bigdata/service/function/StateInsertData.java), [ExecuteSqlTree001.java](../../datagov/src/main/java/vnpt/coe/bigdata/service/ExecuteSqlTree001.java), [ClsJavaJdbc.java](../../datagov/src/main/java/vnpt/coe/bigdata/database/ClsJavaJdbc.java#L793), [ProcessSyncTableData.java](../../datagov/src/main/java/vnpt/coe/bigdata/service/function/ProcessSyncTableData.java#L592-L626), [DatasetImportToLakeService.java](../../datagov/src/main/java/vnpt/coe/bigdata/service/function/DatasetImportToLakeService.java#L319-L359), [SyncParTbStaticAllCodeOraToSS.java](../../datagov/src/main/java/vnpt/coe/bigdata/service/function/SyncParTbStaticAllCodeOraToSS.java#L205-L316), `ParamJdbc.properties` (dev + production). |
| Hành vi sqlglot | Chạy thực nghiệm trên **đúng bản sqlglot 28.1.0** trong `venv313` với khoảng 70 câu Oracle mẫu (mục 11). |
| Ngữ nghĩa StarRocks | Đối chiếu tài liệu chính thức của StarRocks (ALTER TABLE SWAP, INSERT OVERWRITE, DECIMAL, substring, concat, concat_ws, date_trunc, group_concat, window functions, CTE, months_diff, STRING, system limits). |
| **Chưa làm được** | Census corpus thật trên Oracle 204 và probe trực tiếp trên StarRocks: phiên review này không được cấp quyền truy cập DB. Hai việc này đã được đóng gói thành [census_views.py](census_views.py) (chỉ đọc, đã test offline) và [sr_semantic_probes.sql](sr_semantic_probes.sql), là **việc đầu tiên của Phase 0**. Các số dòng PL/SQL mà v1 trích dẫn (`PR_ENGINE_CALCMAP_VIEW001_NEW`…) nằm trong DB nên chưa được kiểm chứng lại. |

---

## 2. Đánh giá plan v1

### 2.1. Giữ nguyên

- **Chẩn đoán A1–A5 và 1.2.1–1.2.5.** Riêng lỗi `builSqlSchema` đã được xác nhận trong code và **còn tệ hơn v1 mô tả** (xem M9).
- **Dùng sqlglot làm lõi.** sqlglot đã có sẵn trong stack (`PubSubLineage` đang dùng nó), là thư viện Python và có dialect StarRocks.
- **Loại bỏ `FORCE VIEW`** và `WHEN OTHERS THEN NULL`; dùng CLOB xuyên suốt.
- **DAG từ AST** thay cho bóc chuỗi; Kahn topological sort; phát hiện chu trình.
- **Kiểm schema contract** (số cột, tên, nhóm kiểu) giữa Oracle và StarRocks.

### 2.2. Sai kỹ thuật (phải sửa)

| # | v1 nói | Thực tế | Bằng chứng | Sửa thành |
|---|---|---|---|---|
| S1 | `CONNECT BY` → `WITH RECURSIVE` | Recursive CTE **chỉ có từ StarRocks 4.1**, mặc định tắt (`enable_recursive_cte=false`), độ sâu mặc định 5. **Không chạy trên 4.0.16.** | [SELECT CTE docs](https://docs.starrocks.io/docs/sql-reference/sql-statements/table_bucket_part_index/SELECT/SELECT_CTE/) | Rule F1/F2 (mục 6.3) + nâng cấp 4.1 (mục 12) |
| S2 | `MONTHS_BETWEEN` → `MONTHS_DIFF` | `months_diff` trả **BIGINT** (nguyên tháng). Oracle trả **số lẻ** (1.4838…). Sai số liệu im lặng. | [months_diff docs](https://docs.starrocks.io/docs/sql-reference/sql-functions/date-time-functions/months_diff) | Rule B6: công thức đầy đủ của Oracle |
| S3 | `date1 - date2` → `DATEDIFF` | Oracle trả **số ngày có phần lẻ, tính cả giờ** (12 tiếng = 0.5). `DATEDIFF` bỏ giờ, trả số nguyên. | Ngữ nghĩa Oracle DATE; probe P11/P12 | `seconds_diff(d1,d2)/86400` |
| S4 | "Atomic swap" = `DROP TABLE` + `ALTER … RENAME` | **Không nguyên tử.** Có khoảng thời gian bảng không tồn tại; nếu `RENAME` lỗi thì mất luôn bảng. | [ALTER TABLE docs](https://docs.starrocks.io/docs/sql-reference/sql-statements/table_bucket_part_index/ALTER_TABLE/): *"Swap supports atomic exchange of two tables"* | `ALTER TABLE t SWAP WITH t_stage` hoặc `INSERT OVERWRITE` (mục 6.5) |
| S5 | `PROPERTIES ("replication_num" = "1")` | Bỏ mất khả năng chịu lỗi (HA): mất 1 BE là mất bảng. Script scratch cũng đang hardcode giá trị này. | — | Không set; dùng mặc định của cluster |
| S6 | Gate 2 `EXPLAIN` "chặn đứng 100% lỗi"; `DESCRIBE (<sql>)` | `EXPLAIN` chỉ bắt lỗi ồn ào. Toàn bộ nhóm lỗi im lặng (M2–M6) **đều qua `EXPLAIN`**. `DESCRIBE (query)` không phải cú pháp StarRocks. | Thực nghiệm mục 11 | `SELECT * FROM (<sql>) t LIMIT 0` + `ResultSetMetaData`; Gate 3 bắt buộc |
| S7 | Bỏ `preCountTableRow` → "nhanh gấp 2 lần" | preCount **chỉ chạy khi status NULL/FAIL** ([StateInsertData.java:114-121](../../datagov/src/main/java/vnpt/coe/bigdata/service/function/StateInsertData.java#L114-L121)). Phần lớn các lần chạy không gọi nó. | Code | Vẫn bỏ. Mức tăng tốc thật nằm ở **chạy song song theo DAG** (hiện tại chạy tuần tự từng view) |
| S8 | `TO_NUMBER` → `DECIMAL(38,9)` "hoặc `DOUBLE`" | `DOUBLE` gây sai số cho tiền. Scale cố định 9 cộng với phép nhân dễ tràn, và **tràn trả NULL im lặng** (mặc định StarRocks). | [DECIMAL docs](https://docs.starrocks.io/docs/sql-reference/data-types/numeric/DECIMAL/), [issue #73784](https://github.com/StarRocks/starrocks/issues/73784) | Rule C3/C4/C6: chính sách precision + `ERROR_IF_OVERFLOW` |
| S9 | Type-aware lowering "chính xác tuyệt đối" nhờ `annotate_types` | sqlglot 28.1 gán `DATE − DATE` là **DATE** (Oracle trả NUMBER), `ADD_MONTHS` là **UNKNOWN**. Parser biến **mọi** `TRUNC` thành `DateTrunc`, nên `TRUNC(AMT, 2)` bị đổi thành unit `'2'`. | Thực nghiệm mục 11 | Viết dialect con + annotator riêng; **kiểu UNKNOWN tại điểm cần quyết định → FAIL** |
| S10 | `ROWNUM <= N` → `LIMIT N` | Bỏ qua pattern phổ biến `SELECT * FROM (… ORDER BY x) WHERE ROWNUM <= N`. Optimizer có thể bỏ `ORDER BY` trong subquery không có `LIMIT`. | — | Rule E2: đưa `LIMIT` vào cùng cấp với `ORDER BY` |
| S11 | Tên > 64 ký tự → map `TBENGEN_<ID>` | Docs StarRocks ghi tên bảng/cột tối đa **1024** ký tự (có một bản docs ghi 64, mâu thuẫn). Tên `TBENGEN_*` vốn đã ngắn. | [System limit](https://docs.starrocks.io/docs/sql-reference/System_limit/) | Chạy probe B1. Chỉ làm mapping nếu probe fail |
| S12 | `LISTAGG` → `GROUP_CONCAT` | `group_concat_max_len` **mặc định 1024**: kết quả bị **cắt im lặng**. Oracle thì báo lỗi khi vượt giới hạn. | [group_concat docs](https://docs.starrocks.io/docs/sql-reference/sql-functions/aggregate-functions/group_concat/) | Rule G1 + session variable |
| S13 | `Deps = Tables − CTE aliases` | Sai khi tên bị che (shadowing), ví dụ `WITH T AS (SELECT * FROM T)` làm mất dependency thật là `T`. | — | Dùng scope resolution của sqlglot (`traverse_scope`, đã test) |

### 2.3. Bỏ sót (quan trọng hơn cả phần sai)

| # | Bỏ sót | Bằng chứng / Hậu quả |
|---|---|---|
| **M1** | **Lớp sync dữ liệu nguồn đang làm hỏng dữ liệu.** Trong code có **3 bảng ánh xạ kiểu Oracle → StarRocks khác nhau**. | [ProcessSyncTableData.java:410-411](../../datagov/src/main/java/vnpt/coe/bigdata/service/function/ProcessSyncTableData.java#L410-L411) lấy precision/scale từ JDBC metadata. Với `NUMBER` không khai báo precision, ojdbc trả `precision=0, scale=-127`, nên [dòng 601-613](../../datagov/src/main/java/vnpt/coe/bigdata/service/function/ProcessSyncTableData.java#L601-L613) sinh ra **`DECIMAL(38,0)` và mất toàn bộ phần thập phân** (FLOAT cũng vậy). [DatasetImportToLakeService.java:343](../../datagov/src/main/java/vnpt/coe/bigdata/service/function/DatasetImportToLakeService.java#L343): `DATE → DATE` làm **mất giờ**. Script scratch lại map `NUMBER → decimal(38,6)`. `VARCHAR2(n CHAR)` → `VARCHAR(n)` byte: tiếng Việt lên tới 3 byte/ký tự nên gây "Data too long" (lỗi này đúng là đang được bắt trong [StateInsertData.java:440](../../datagov/src/main/java/vnpt/coe/bigdata/service/function/StateInsertData.java#L440)). `CLOB → STRING`, mà STRING tối đa **65.533 byte**. **⇒ Compiler có đúng 100% thì số liệu vẫn lệch.** |
| M2 | **Oracle `''` ≡ NULL** | StarRocks `substring` khi vượt độ dài trả `''`, khi pos 0 trả `''` ([docs](https://docs.starrocks.io/docs/sql-reference/sql-functions/string-functions/substring/)). `TRIM('  ')` trả `''`. Hệ quả: `NVL(TRIM(x),'N/A')`, `x IS NULL`, `COUNT(x)` cho kết quả khác Oracle. `WHERE C = ''` trên Oracle không bao giờ đúng, trên StarRocks lại khớp các chuỗi rỗng. |
| M3 | **`a \|\| b` với NULL** | Oracle coi NULL là `''`. StarRocks `concat` trả **NULL** nếu có bất kỳ đối số NULL nào ([docs](https://docs.starrocks.io/docs/sql-reference/sql-functions/string-functions/concat/)). sqlglot sinh `CONCAT(a, b)`, nên cả chuỗi bị NULL. |
| M4 | **`CAST(x AS NUMBER)` → `CAST(x AS DECIMAL)`** | Trong StarRocks, `DECIMAL` không khai báo = **`DECIMAL(10,0)`** ([docs](https://docs.starrocks.io/docs/sql-reference/data-types/numeric/DECIMAL/)): mất phần lẻ và tràn ở 10 chữ số. sqlglot sinh đúng câu này. |
| M5 | **Oracle `DATE` luôn có giờ** | `CAST(x AS DATE)` trên StarRocks cắt mất giờ. `ADD_MONTHS('2026-02-28',1)` trên Oracle là **2026-03-31** (quy tắc cuối tháng), `months_add` của StarRocks cho 2026-03-28. Báo cáo KPI theo tháng hay dùng ngày cuối tháng nên rủi ro cao. |
| M6 | **sqlglot lặng lẽ sinh SQL chạy được nhưng sai** (với mức mặc định WARN) | `(+)` bị **xóa**, biến thành INNER JOIN và mất dòng. `PIVOT/UNPIVOT` bị **xóa**. `IGNORE NULLS` bị xóa. `TO_CHAR(d,fmt)` thành `CAST AS STRING`. `TRUNC(n,2)` thành `DATE_TRUNC('2', n)`. `SUBSTR(s,0,n)` giữ pos 0. `INSTR` mất tham số occurrence. `FROM T PARTITION (P1)` bị parse thành alias `PARTITION`. `q'[...]'` không tokenize được. (Mục 11.) |
| M7 | **NLS và chuyển kiểu ngầm định** | `TO_DATE(s)` không có format, `DATE_COL = '01/01/2026'` phụ thuộc `NLS_DATE_FORMAT`. `'0123' = 123`: Oracle ép chuỗi sang số. Compiler cần tham số NLS của DB làm đầu vào. |
| M8 | **Biến động `@@VAR@@`** (`DYNAMIC_SYSTEMVAR`) | Các thủ tục thay biến chạy trên SingleStore đang **bị skip trên StarRocks** ([SyncParTbStaticAllCodeOraToSS.java:206-209](../../datagov/src/main/java/vnpt/coe/bigdata/service/function/SyncParTbStaticAllCodeOraToSS.java#L206-L209), [466-469](../../datagov/src/main/java/vnpt/coe/bigdata/service/function/SyncParTbStaticAllCodeOraToSS.java#L466-L469)). v1 không nhắc tới tham số. |
| **M9** | **SQL được validate ≠ SQL được chạy** | [ExecuteSqlTree001.java:165](../../datagov/src/main/java/vnpt/coe/bigdata/service/ExecuteSqlTree001.java#L165) kiểm `SQL_SINGLESTORE` nguyên bản. Nhưng [StateInsertData](../../datagov/src/main/java/vnpt/coe/bigdata/service/function/StateInsertData.java#L706-L732) lại chạy `builSqlSchema(FINAL_SQL_SINGLESTORE)`, tức một văn bản khác đã bị regex sửa. `builSqlSchema` còn: (a) **nối mọi dòng thành một**, nên `-- comment` nuốt luôn phần SQL phía sau; (b) **gộp khoảng trắng bên trong chuỗi literal** (`'A  B'` → `'A B'`), làm điều kiện lọc đổi nghĩa mà không báo lỗi; (c) gắn schema vào tên CTE. Thêm nữa, cả production lẫn dev đều có `ss_schema_raw = ss_schema_tbgen = vnptraw_daily` và JDBC URL đã mặc định DB `vnptraw_daily`, nên **regex này không mang lại gì, chỉ có rủi ro**. |
| M10 | **Tên bảng StarRocks phân biệt hoa thường** | Code đã phải xử lý bằng `LOWER(TABLE_NAME)` ([StateInsertData.java:553](../../datagov/src/main/java/vnpt/coe/bigdata/service/function/StateInsertData.java#L553)). Cần chuẩn hóa một kiểu chữ và quote toàn bộ định danh (cách này cũng tránh luôn việc trùng từ khóa). |
| M11 | **StarRocks "nuốt lỗi" thành NULL** | `CAST('abc' AS DECIMAL)` trả NULL, trong khi Oracle báo ORA-01722. Tràn số trả NULL (trừ khi bật `sql_mode=ERROR_IF_OVERFLOW`). |
| M12 | **Timezone** | `SYSDATE` theo giờ của server Oracle, còn `NOW()` theo `time_zone` của session StarRocks. |
| M13 | **Nhiều đường convert song song, mỗi đường tự nuốt lỗi** | `PR_CONVERT_ORA_SS_002` ([ExecuteSqlTree001.java:20](../../datagov/src/main/java/vnpt/coe/bigdata/service/ExecuteSqlTree001.java#L20)), `PR_CONVERT_SS001_DYNAMIC` + `PR_REPLACE_TBGEN_ONE` ([SyncParTbStaticAllCodeOraToSS.java:269-306](../../datagov/src/main/java/vnpt/coe/bigdata/service/function/SyncParTbStaticAllCodeOraToSS.java#L269-L306)): mỗi đường log lỗi rồi `continue`. Cần **một compiler và một bảng artifact** duy nhất. |
| M14 | Thiếu kỷ luật vận hành | Không đo corpus trước. Không có golden corpus và regression diff. Không có shadow mode. Không có rule versioning. Không có trạng thái MANUAL có kiểm soát. |
| M15 | Đối soát không dùng **snapshot đóng** | Thời điểm sync Oracle và StarRocks lệch nhau, nên Gate 3 sẽ báo lệch giả. Phải đối soát nguồn trước, trên một kỳ dữ liệu đã đóng. |
| M16 | **Ảo giác transaction** | `ssConn.setAutoCommit(false)` / `rollback()` ([StateInsertData.java:87,173](../../datagov/src/main/java/vnpt/coe/bigdata/service/function/StateInsertData.java#L87)) không có tác dụng với DDL/`TRUNCATE` trên StarRocks. Trạng thái lại được ghi ở hai DB, không nguyên tử. |

### 2.4. Over-engineering cần cắt

| v1 đề xuất | Vì sao cắt | Thay bằng |
|---|---|---|
| Dual-target: Python sinh lại **cả view Oracle** từ IR ngay Phase 1 | Thay đổi chính chuẩn đối chiếu trong lúc đang chuyển đổi, và gấp đôi bề mặt cần kiểm thử. Mọi lệch số liệu sau đó sẽ không biết do generator mới hay do translator. | Giữ generator PL/SQL và **vá có mục tiêu** (L1). Dual-target để Phase cuối (tùy chọn), khi StarRocks là engine chính. |
| Thuật toán đồ thị để **đoán** alias `A, B1, B2` | Vẫn là suy luận, và người dùng đã gõ cứng alias trong `FIELD_FORMULA`. | **Lưu alias tường minh** (thêm 1 cột), backfill một lần. Alias trở thành dữ liệu, không phải kết quả tính toán. |
| FastAPI service mới | Thêm hạ tầng mới. | Worker Redis pub/sub, đúng pattern của `PubSubLineage` đang chạy, cộng thêm CLI batch. |
| Map định danh > 64 ký tự | Có thể không cần (S11). | Chạy probe B1 trước. |
| Hash từng dòng xuyên hai engine | Chuẩn hóa hash giữa Oracle và StarRocks rất khó (định dạng số, ngày). | Chỉ khi aggregate lệch mới kéo lát dữ liệu nhỏ về Python để diff. |

---

## 3. Định nghĩa lại "Confidence 100%"

Bài toán chứng minh hai câu SQL bất kỳ luôn tương đương là **không giải được trong trường hợp tổng quát**. Hứa "100% câu dịch đúng" là hứa suông. Những gì **có thể đạt 100% và đo được** là bốn bất biến sau:

| Bất biến | Nghĩa |
|---|---|
| **I1. Không có lỗi im lặng** | Mỗi view luôn ở **đúng một** trạng thái: `VERIFIED` / `FAILED(reason)` / `UNSUPPORTED(reason)` / `MANUAL`. Không tồn tại trạng thái "chạy được nhưng chưa biết đúng hay sai". |
| **I2. Chỉ VERIFIED mới được publish** | `VERIFIED` = chỉ dùng rule đã có fixture và probe + schema contract khớp + data parity khớp trên snapshot đóng. |
| **I3. Không regression** | Mỗi lần đổi compiler hoặc rule đều phải biên dịch lại **toàn bộ corpus** và diff. View nào có output thay đổi phải kiểm chứng lại. |
| **I4. Publish nguyên tử** | Người đọc (BI) luôn thấy **toàn bộ bản cũ** hoặc **toàn bộ bản mới**. Không bao giờ thấy bảng rỗng, bảng thiếu hay bảng đang ghi dở. |

**KPI vận hành:** tỷ lệ % view ở trạng thái `VERIFIED`. Mục tiêu đặt sau khi có census; số liệu thực tế từ Phase 0 sẽ quyết định. Phần còn lại là `MANUAL`: SQL viết tay nhưng **vẫn phải qua cùng các gate**.

---

## 4. Tinh hoa từ các nền tảng hàng đầu

| Nền tảng | Tinh hoa lấy về | Áp dụng ở đâu |
|---|---|---|
| **Google BigQuery Migration Service / AWS SCT** | Đánh giá corpus *trước* khi dịch. Bộ dịch nhận **metadata** làm đầu vào. Phần không dịch được thì báo thành "action item" có mã lỗi. | Phase 0 census. Catalog là đầu vào bắt buộc. `UNSUPPORTED(reason_code)` |
| **sqlglot / SQLMesh (Tobiko)** | Optimizer AST (`qualify`, `annotate_types`, `scope`). "Plan": thấy diff trước khi apply. Audits. Table diff. Test bằng fixture. | Lõi compiler. Golden corpus diff. Audit sau khi publish |
| **LinkedIn Coral / Apache Calcite** | IR có kiểu, chặt chẽ; construct lạ không được đi qua. | Allow-list + fail-closed |
| **Google Data Validation Tool / Datafold data-diff** | Kiểm chứng nhiều tầng: schema → aggregate theo cột → diff mức dòng chỉ khi cần. | Gate G1–G3 |
| **dbt** | DAG; chạy song song theo dependency; cha fail thì con skip; materialization; tests. | Executor L4 |
| **StarRocks native** | `SWAP WITH` / `INSERT OVERWRITE` nguyên tử. Resource group để cô lập tải ETL. | Publish |
| **Strangler Fig (Martin Fowler)** | Thay từng phần, chạy cũ và mới song song (shadow), chuyển dần theo cờ. | Rollout theo từng view |

---

## 5. Kiến trúc v2

```mermaid
flowchart TB
    subgraph L0["L0 · Source Data Contract"]
        TM["Type Mapping duy nhất<br/>(thay 3 bản hiện có)"]
        GS["Gate S: đối soát bảng nguồn<br/>(count/sum/min/max, kỳ đã đóng)"]
    end
    subgraph L1["L1 · Oracle Definition (vá có mục tiêu)"]
        R["PARATB_ENGINE_CALCMAP001<br/>+ cột TABLE_ALIAS tường minh"]
        G0["Gate 0 (lúc lưu cấu hình):<br/>parse FIELD_FORMULA, alias, cột, trùng cột"]
        OV["Oracle VIEW VALID<br/>(parse trước, KHÔNG FORCE, CLOB)"]
    end
    subgraph L2["L2 · Fail-closed Compiler (Python, sqlglot pinned)"]
        P["Pre-process → Parse (dialect OracleX)<br/>→ Qualify/expand * → Annotate types"]
        RW["Rewrite rules có ID<br/>(mỗi rule: fixture + probe)"]
        CV["Coverage allow-list<br/>(construct lạ → FAIL + reason)"]
        GEN["Generate StarRocks (RAISE, quote định danh)<br/>→ self-check → Artifact + hash"]
    end
    subgraph L3["L3 · Verification"]
        G1["G1 Oracle contract<br/>(cursor.parse → schema)"]
        G2["G2 SR compile<br/>(LIMIT 0 + ResultSetMetaData)"]
        G3["G3 Data parity<br/>(aggregate → diff lát cắt)"]
    end
    subgraph L4["L4 · Executor (Java)"]
        DAG["DAG từ artifact.deps<br/>ready-queue, song song N"]
        PUB["Atomic publish:<br/>INSERT OVERWRITE | CTAS stage + SWAP"]
        AUD["Audit sau publish + run log"]
    end
    ART[("SR_ARTIFACT<br/>(bất biến, có version, hash)")]
    GOLD[("Golden corpus<br/>(snapshot SR SQL trong git)")]

    TM --> GS
    R --> G0 --> OV --> P --> RW --> CV --> GEN --> ART
    GEN -.diff.-> GOLD
    ART --> G1 & G2
    GS --> G3
    G1 --> G2 --> G3 -->|VERIFIED| DAG --> PUB --> AUD
```

**Nguyên tắc xuyên suốt:**
- **Oracle là chuẩn đối chiếu.** Mọi kết quả trên StarRocks được đo bằng diff với Oracle trên cùng một snapshot.
- **Kiểm chứng gì thì chạy đúng cái đó.** Artifact là bất biến, có hash; executor không được sửa chuỗi SQL.
- **Construct lạ thì FAIL ồn ào.** Không có đường fallback về regex.

---

## 6. Chi tiết từng lớp

### 6.1. L0 · Source Data Contract

**Một module ánh xạ kiểu duy nhất**, dùng chung cho mọi đường sync (ProcessSyncTableData, DatasetImportToLake, SyncTblToLake, các script):

| Oracle | StarRocks | Ghi chú |
|---|---|---|
| `NUMBER(p,0)`, p ≤ 9 / ≤ 18 / ≤ 38 | `INT` / `BIGINT` / `DECIMAL(p,0)` | Giữ như hiện tại |
| `NUMBER(p,s)` | `DECIMAL(p,s)` | |
| `NUMBER` không p,s · `FLOAT` | `DECIMAL(38, S)` với **S = scale lớn nhất quan sát được qua profiling** (giới hạn trên 10); dữ liệu toàn số nguyên thì dùng `BIGINT` | **Sửa lỗi `scale=-127` → DECIMAL(38,0)**. Lưu quyết định vào `SRC_TYPE_CONTRACT` |
| `DATE`, `TIMESTAMP(n)` | `DATETIME` | **Không bao giờ map sang `DATE`** |
| `VARCHAR2(n BYTE\|CHAR)`, `CHAR`, `NVARCHAR2` | `VARCHAR(min(n×4, 1048576))` | StarRocks lưu VARCHAR theo độ dài thực, nên khai báo rộng không tốn chi phí |
| `CLOB` | `VARCHAR(1048576)` | `STRING` chỉ tối đa 65.533 byte |

**Gate S (source parity)**: với mỗi bảng nguồn mà ít nhất một view dùng tới, chạy cùng một truy vấn profile trên Oracle và StarRocks, lọc theo cùng một **kỳ dữ liệu đã đóng**: `COUNT(*)`; với cột số `SUM/MIN/MAX/COUNT(col)`; với cột ngày `MIN/MAX`. Bảng nào lệch thì mọi view phụ thuộc bị đánh `INCONCLUSIVE` thay vì `FAILED`, để không đổ lỗi oan cho compiler.

### 6.2. L1 · Oracle Definition (vá có mục tiêu, không viết lại)

1. **Alias tường minh**: thêm cột `TABLE_ALIAS` cho các dòng JOIN trong `PARATB_ENGINE_CALCMAP001`. Backfill **một lần** bằng cách parse các view VALID hiện có để lấy mapping alias → bảng. Generator đọc alias từ cột này. UI kiểm alias là duy nhất trong mỗi `VIEW_NAME`.
2. **Gate 0 khi lưu cấu hình (UI)**: parse từng `FIELD_FORMULA` bằng sqlglot (dialect oracle). Kiểm alias có tồn tại không, cột có trong catalog không. `FIELD_FROM` dạng biểu thức (`A.MALUONG IN (...) AND 1`) được parse thành điều kiện boolean, không dùng `FN_ADD_ALIAS` để cắt ghép chuỗi.
3. **Projection tường minh**: khi mở rộng cột mà bị trùng tên thì **báo lỗi kèm danh sách cột trùng**, không tự đổi tên ngầm (Oracle hiện cũng đang lỗi ở chỗ này nên không phá hành vi đang chạy). Sửa luôn lỗi alias của cột DATE (v1, A2).
4. **Bỏ `FORCE VIEW` và `WHEN OTHERS THEN NULL`**: parse câu SELECT trước, bằng `cursor.parse()` của python-oracledb hoặc `DBMS_SQL.PARSE` (chỉ parse câu SELECT; `DBMS_SQL.PARSE` một câu DDL sẽ **thực thi** nó luôn). Sau đó mới `CREATE OR REPLACE VIEW` (không FORCE). Nếu lỗi thì **giữ bản VALID cũ** và ghi lý do.
5. **CLOB xuyên suốt**: sửa `FN_GET_SELECT002`, `PR_UPDATE_CLOB001_SS`, `PR_CONVERT_SS001` (bỏ toàn bộ các điểm 32000/31999).
6. **Đầu vào của compiler luôn là SQL của view đang VALID**, không bao giờ là SQL INVALID.

### 6.3. L2 · Fail-closed Compiler

**Pipeline (mỗi bước có trách nhiệm rõ ràng):**

| # | Bước | Nội dung |
|---|---|---|
| 1 | Pre-process | Chuyển `q'[...]'` thành literal thường. Thay `@@VAR@@` bằng **node Parameter có kiểu** (lấy kiểu từ registry `DYNAMIC_SYSTEMVAR`). Bỏ hint Oracle. |
| 2 | Parse | Dialect `OracleX` kế thừa dialect Oracle của sqlglot. `TRUNC`/`ROUND` được parse thành node **mơ hồ** (`OraTrunc`/`OraRound`), để quyết định sau khi đã biết kiểu. |
| 3 | Resolve | `qualify` với catalog Oracle: **mở rộng `*` thành danh sách cột tường minh**; cột mơ hồ thì báo lỗi giống ORA-00918; tables phân giải theo scope: bảng nguồn / view con → `TBENGEN_x` / CTE / derived table. |
| 4 | Annotate | Kiểu từ catalog Oracle, trong đó **DATE ≡ DATETIME**. Annotator riêng cho các hàm Oracle (`ADD_MONTHS`, `LAST_DAY`, `TO_DATE`, `DATE−DATE → NUMBER`…). **Rewrite nào cần kiểu mà kiểu là UNKNOWN thì FAIL `R-TYPE-UNKNOWN`.** |
| 5 | Rewrite | Áp các rule ở mục 6.3.1. Mỗi rule có ID và được ghi vào `RULES_APPLIED`. |
| 6 | Coverage | Duyệt cây theo allow-list (node class + tên hàm đã kiểm chứng trên StarRocks). Còn sót node đặc thù Oracle (`join_mark`, `Connect`, `Pivot`, `ROWNUM`, `OraTrunc`…) thì FAIL kèm reason. |
| 7 | Generate | `dialect="starrocks"`, `unsupported_level=RAISE`, `identify=True` (quote mọi định danh), viết tên bảng thành `` `vnptraw_daily`.`<UPPER>` ``. Session settings là một phần của artifact. |
| 8 | Self-check | Parse lại output bằng dialect StarRocks, kiểm không còn token Oracle, tính `SHA-256`. |

**Artifact** (mỗi view, mỗi version): `sr_sql`, `sr_sql_hash`, `ora_sql_hash`, `deps[]`, `output_schema[]`, `params[]`, `session_settings{}`, `rules_applied[]`, `warnings[]`, `compiler_version`, `catalog_hash`, `status`, `reason_code`.

#### 6.3.1. Danh mục rule ngữ nghĩa Oracle → StarRocks

Cột "sqlglot 28.1" cho biết hành vi **mặc định hiện tại**, đã thực nghiệm: ✅ đúng, ❌ sai lặng lẽ, ⛔ để lọt cú pháp Oracle (StarRocks sẽ báo lỗi). Cột Probe tham chiếu [sr_semantic_probes.sql](sr_semantic_probes.sql).

> **Kỷ luật để không over-engineer:** chỉ hiện thực những rule mà **census cho thấy construct có xuất hiện**. Construct không có rule thì FAIL. Thứ tự làm: rule phủ nhiều view nhất làm trước.

**A. NULL & chuỗi rỗng**

| ID | Oracle | Rewrite StarRocks | sqlglot 28.1 | Probe |
|---|---|---|---|---|
| A1 | Literal `''` (Oracle hiểu là NULL) | `NULL` | ❌ giữ `''` | — |
| A2 | Hàm chuỗi có thể trả `''` trên StarRocks (SUBSTR, TRIM/LTRIM/RTRIM, REPLACE, REGEXP_REPLACE, LPAD/RPAD) | Bọc `NULLIF(expr, '')` khi kiểu là VARCHAR | ❌ | P02, P06 |
| A3 | `a \|\| b \|\| …` | `NULLIF(CONCAT_WS('', a, b, …), '')` | ❌ `CONCAT(a,b)` | P03–P05 |
| A4 | `NVL`, `NVL2`, `DECODE` (so sánh NULL-safe) | `COALESCE`, `CASE`, `CASE … OR (a IS NULL AND b IS NULL)` | ✅ | — |

**B. Ngày giờ**

| ID | Oracle | Rewrite StarRocks | sqlglot 28.1 | Probe |
|---|---|---|---|---|
| B1 | `DATE` (có giờ); `CAST(x AS DATE)` | Catalog: DATE → `DATETIME`; `CAST(x AS DATETIME)` | ❌ | P36 |
| B2 | `d ± n` (n ngày, có thể lẻ) | n nguyên: `DATE_ADD/DATE_SUB(d, INTERVAL n DAY)`; n lẻ: `DATE_ADD(d, INTERVAL CAST(ROUND(n*86400) AS BIGINT) SECOND)` | ❌ giữ `d - 30` (ra số rác) | — |
| B3 | `d1 - d2` | `seconds_diff(d1, d2) / 86400` | ❌ (v1 cũng sai) | P11, P12 |
| B4 | `TRUNC(d[, fmt])` | `date_trunc(unit, d)`: (none/DD/DDD/J)→day; (MM/MON/MONTH/RM)→month; (YYYY/YEAR/YY/Y)→year; Q→quarter; **IW→week** (Thứ Hai); HH/HH24→hour; MI→minute. **WW/W/D/DY/DAY/IYYY → FAIL** | ⛔ sinh `'MM'` (StarRocks báo lỗi) | P16, P17 |
| B5 | `ADD_MONTHS(d, n)` | Nếu `d` là ngày cuối tháng thì `LAST_DAY(months_add(d,n))` (giữ phần giờ), ngược lại `months_add(d,n)`. **Lưu ý lỗi optimizer** (sửa ở 4.1.8): StarRocks coi phép cộng tháng là khả nghịch khi viết lại điều kiện lọc, ví dụ `WHERE months_add(d,1) = X`, nên có thể trả **sai kết quả** | ⛔ để nguyên | P13, P14, B7 |
| B6 | `MONTHS_BETWEEN(d1, d2)` | Cùng ngày trong tháng hoặc cả hai là ngày cuối tháng → số nguyên tháng; ngược lại `(y1−y2)*12 + (m1−m2) + (dd1−dd2)/31 + Δtime/(31·86400)` | ⛔ (v1 sai) | P15 |
| B7 | `TO_CHAR(d, fmt)` | `DATE_FORMAT` với bảng token (YYYY→%Y, MM→%m, DD→%d, HH24→%H, HH/HH12→%h, MI→%i, SS→%s, AM/PM→%p); `Q`→`QUARTER()`; `IW`→`%v`. `MON/MONTH/DY/DAY` phụ thuộc `NLS_DATE_LANGUAGE`; `FM`, `TH` → **FAIL** trừ khi census cho thấy cần | ❌ thành `CAST(d AS STRING)` khi không có catalog | P21 |
| B8 | `TO_DATE(s, fmt)`; không có fmt | `STR_TO_DATE(s, fmt')`; không fmt thì dùng `NLS_DATE_FORMAT` lấy từ catalog | ✅ có fmt / ❌ không fmt | P20 |
| B9 | So sánh ngầm DATE với chuỗi | `STR_TO_DATE` tường minh theo NLS | ❌ | — |
| B10 | `SYSDATE`, `SYSTIMESTAMP` | `NOW()` + `time_zone` session = TZ của Oracle | ⛔ để lọt `SYSTIMESTAMP` | P29 |
| B11 | `LAST_DAY(d)` (Oracle giữ giờ) | Giữ nguyên khi `d` không có giờ; còn lại cộng lại phần giờ | — | P34 |

**C. Số**

| ID | Oracle | Rewrite StarRocks | sqlglot 28.1 | Probe |
|---|---|---|---|---|
| C1 | `TRUNC(n[, d])` (n là số) | `TRUNCATE(n, COALESCE(d,0))`, chỉ sau khi đã biết n là số | ❌ `DATE_TRUNC('2', n)` | P18 |
| C2 | `ROUND(n, d)` | Giữ nguyên với DECIMAL; DOUBLE cần chạy probe (half-even?); `ROUND(date, fmt)` → FAIL | ⛔ với date | P19 |
| C3 | `CAST(x AS NUMBER)` (không p,s) | `DECIMAL(38, S_policy)`, **không bao giờ dùng `DECIMAL` trần** | ❌ `DECIMAL` = (10,0) | P07 |
| C4 | `TO_NUMBER(s)`; `TO_NUMBER(s, fmt)` | `CAST(s AS DECIMAL(38,S))`. fmt có ký tự nhóm/tiền tệ → FAIL. StarRocks trả NULL thay vì lỗi. Trên ≥ 4.1 có thể giữ đúng ngữ nghĩa lỗi của Oracle: `IF(s IS NOT NULL AND CAST(...) IS NULL, raise_error('ORA-01722 …'), CAST(...))`; trên 4.0 thì để Gate 3 bắt | ❌ `DOUBLE`; fmt bị bỏ | P08, P38 |
| C5 | So sánh VARCHAR với NUMBER | `CAST` tường minh phía chuỗi sang số (đúng quy tắc của Oracle) | ❌ | P23 |
| C6 | Tràn số | Session `sql_mode` có `ERROR_IF_OVERFLOW`; phép chia DECIMAL(38,18) cần probe | — | P09, P10 |

**D. Join / tập hợp**

| ID | Oracle | Rewrite StarRocks | sqlglot 28.1 | Probe |
|---|---|---|---|---|
| D1 | `(+)` | `transforms.eliminate_join_marks` (đã test: ra `LEFT JOIN … ON …`), sau đó kiểm không còn `join_mark`. `(+)` nằm trong OR/IN/subquery → FAIL | ❌❌ **xóa `(+)`, thành INNER JOIN** | — |
| D2 | `MINUS` | `EXCEPT` | ✅ | — |
| D3 | `(a,b) IN (subquery)` | Giữ nguyên nếu probe pass; ngược lại → `EXISTS` | — | P32 |

**E. ROWNUM / top-N**

| ID | Pattern | Rewrite |
|---|---|---|
| E1 | `WHERE ROWNUM <= n` ở cấp ngoài cùng, không có ORDER BY | `LIMIT n` |
| E2 | `SELECT * FROM (SELECT … ORDER BY x) WHERE ROWNUM <= n` | Đưa `LIMIT n` vào cùng cấp với `ORDER BY x` |
| E3 | `ROWNUM` trong SELECT | `ROW_NUMBER() OVER ()` |
| E4 | Các dạng khác (`ROWNUM > n`, trong JOIN…) | FAIL (sqlglot hiện để lọt ⛔) |

**F. Truy vấn phân cấp** (StarRocks 4.0.16 không có recursive CTE)

| ID | Pattern | Rewrite |
|---|---|---|
| F1 | `SELECT LEVEL FROM DUAL CONNECT BY LEVEL <= n` (sinh dãy tháng/ngày) | `TABLE(generate_series(1, n))` (P28) |
| F2 | `START WITH … CONNECT BY PRIOR …` | **Trên 4.0.x**: `MANUAL`, vật chất hóa **bảng closure** trên Oracle rồi sync sang. **Trên ≥ 4.1** (mục 12): compiler dịch sang `WITH RECURSIVE` (sqlglot không tự làm), session đặt `enable_recursive_cte=true` và `recursive_cte_max_depth` = 2 × độ sâu tối đa đo được trên Oracle. **Cảnh báo**: StarRocks *dừng im lặng* khi chạm max depth (kết quả bị cụt) và không có phát hiện chu trình, nên `NOCYCLE` → FAIL; phải thêm assertion `raise_error` khi `MAX(level) >= max_depth`. `SYS_CONNECT_BY_PATH`, `CONNECT_BY_ROOT`, `ORDER SIBLINGS BY` → mô phỏng tay hoặc FAIL |

**G. Tổng hợp & analytic**

| ID | Oracle | Rewrite StarRocks | sqlglot 28.1 | Probe |
|---|---|---|---|---|
| G1 | `LISTAGG(c, sep) WITHIN GROUP (ORDER BY o)` | `GROUP_CONCAT(c ORDER BY o SEPARATOR sep)` + session `group_concat_max_len` ≥ 32767. Dạng `LISTAGG … OVER()` → FAIL | ⛔ để nguyên `LISTAGG` | P30 |
| G2 | `FIRST_VALUE/LAST_VALUE/LEAD/LAG … IGNORE NULLS` | Giữ `IGNORE NULLS` (StarRocks hỗ trợ: FIRST/LAST_VALUE từ v2.5, LEAD/LAG từ v3.0); **vá generator của sqlglot** | ❌ làm rơi `IGNORE NULLS` | P27 |
| G3 | Thứ tự NULL (ASC→NULLS LAST, DESC→NULLS FIRST) | Giữ cách sqlglot đang mô phỏng | ✅ | P31 |
| G4 | `PIVOT` / `UNPIVOT` | PIVOT → aggregate có điều kiện (`SUM(CASE WHEN m='01' THEN v END) AS T1` … `GROUP BY` các cột ngầm, lấy từ `qualify`); UNPIVOT → `UNION ALL`. *StarRocks có PIVOT native từ v3.3, nhưng tên cột sinh ra kiểu `sum_c1_1` và danh sách `IN` không nhận alias, khác Oracle (`T1`, `T1_<agg>`). Vì vậy vẫn rewrite để kiểm soát chính xác tên cột theo schema contract* | ❌❌ **xóa luôn PIVOT** | — |
| G5 | `MAX(x) KEEP (DENSE_RANK FIRST/LAST ORDER BY k)` | Viết lại chính xác bằng window. `max_by/min_by` chỉ dùng khi `k` là duy nhất | ⛔ sinh rác | P35 |
| G6 | `RATIO_TO_REPORT`, `MEDIAN`, `WM_CONCAT` | `x / SUM(x) OVER(...)`, `percentile_cont(x, 0.5)` ✅, `GROUP_CONCAT` | — | — |

**H. Chuỗi**

| ID | Oracle | Rewrite StarRocks | sqlglot 28.1 | Probe |
|---|---|---|---|---|
| H1 | `SUBSTR(s, 0, n)`; pos là biểu thức | `SUBSTRING(s, 1, n)`; `SUBSTRING(s, IF(p=0,1,p), n)` | ❌ giữ pos 0 → `''` | P01 |
| H2 | `INSTR(s, sub[, pos[, occ]])` | `LOCATE(sub, s[, pos])` khi pos > 0 và occ = 1; còn lại → FAIL | ❌ **làm rơi occurrence** | P24 |
| H3 | `LENGTH`, `LENGTHB` | `CHAR_LENGTH`, `LENGTH` | ✅ | P25 |
| H4 | `REPLACE(s, x)` (2 tham số) | `REPLACE(s, x, '')` | — | — |
| H5 | `REGEXP_*` (Oracle POSIX ERE ≠ StarRocks RE2) | Chỉ cho qua pattern có trong allow-list đã kiểm chứng; `REGEXP_LIKE` → `REGEXP` ✅; occurrence > 1 → FAIL | — | P26 |
| H6 | `TO_CHAR(number)` không fmt | `CAST AS VARCHAR`, nhưng **cảnh báo** khi kết quả dùng làm khóa join hoặc so sánh chuỗi (`.5` khác `0.50`) | ❌ | P22 |

**I. Định danh, cấu trúc & tham số**

| ID | Nội dung |
|---|---|
| I1 | Tên bảng StarRocks phân biệt hoa thường: chuẩn hóa UPPER (khớp với bảng do sync tạo) và quote **mọi** định danh (`identify=True`), chống luôn trùng từ khóa StarRocks. Probe B2. |
| I2 | Bảng nguồn → `` `vnptraw_daily`.`T` ``; view con → `TBENGEN_<id>` qua bảng mapping; CTE và derived table không bị đụng (phân giải theo scope); `FROM DUAL` → bỏ. |
| I3 | Hint Oracle → bỏ. DB link, `PARTITION (p)`, `SAMPLE`, `MODEL`, `XMLTABLE`, `MULTISET` → FAIL (sqlglot hiện parse `PARTITION (P1)` thành alias ❌). |
| I4 | `SELECT *` → danh sách cột tường minh theo catalog Oracle, để thứ tự và tập cột giống hệt Oracle, không phụ thuộc bảng StarRocks. |
| I5 | `@@VAR@@` → node Parameter. **Bind lúc chạy** thành literal đúng kiểu qua AST (không replace chuỗi); giá trị đã bind được ghi vào run log. |

#### 6.3.2. Kỷ luật kỹ thuật cho rule (đây là thứ tạo ra confidence)

- **Mỗi rule** = `ID` + điều kiện tiền đề về kiểu + hàm rewrite + **≥ 3 fixture** (ca thường, ca NULL, ca biên) + **probe ID** đã chạy trên StarRocks 4.0.16 và khớp kỳ vọng. Thiếu một trong các thành phần này thì rule **không được bật**.
- **Golden corpus**: SQL Oracle của toàn bộ view thật → snapshot SQL StarRocks lưu thành file text trong git. Đổi rule hoặc nâng sqlglot thì biên dịch lại toàn bộ, `git diff`, người review duyệt, rồi các view có output thay đổi phải kiểm chứng lại (I3).
- **Pin phiên bản** sqlglot (`==28.1.0`); chỉ nâng cấp qua golden diff. Môi trường hiện tại cần dọn: venv py3.10 đã hỏng, còn `venv` có **2 bản dist-info sqlglot** (27.7.0 và 30.8.0) cùng tồn tại.

#### 6.3.3. Tích hợp

- **Worker Redis pub/sub** (cùng pattern với [pubsublineage.py](../../service/PubSubLineage/pubsublineage.py)) cho tác vụ convert do UI kích hoạt, cộng thêm **CLI** `compile --all` cho batch hằng đêm và golden diff. Không dựng thêm FastAPI.
- Dùng chung module parse và catalog với lineage, vì column-level lineage lấy được từ chính cây AST đã qualify.

### 6.4. L3 · Verification Gates

| Gate | Khi nào | Nội dung | Chi phí |
|---|---|---|---|
| **G0** | Lúc lưu cấu hình (UI) | Mục 6.2 | ms |
| **G1** Oracle contract | Sau khi tạo view | View VALID; lấy schema đầu ra (`cursor.parse` / `DESCRIBE_COLUMNS3`): tên, thứ tự, nhóm kiểu | ms |
| **G2** SR compile | Mỗi lần biên dịch | Chạy **đúng byte của artifact** cùng session settings: `SELECT * FROM (<sr_sql>) t LIMIT 0`, lấy `ResultSetMetaData` rồi so với contract G1 (số cột, tên, thứ tự, nhóm NUMERIC/STRING/DATETIME) | ms–giây |
| **G3** Data parity | Khi artifact đổi + mẫu cuốn chiếu hằng đêm | **T1**: profile aggregate trên kỳ đã đóng: `COUNT(*)`; với cột số `SUM/MIN/MAX/COUNT(col)`; với cột ngày `MIN/MAX`; với cột chuỗi `COUNT(col)/SUM(CHAR_LENGTH)`. Dung sai: count, số nguyên, chuỗi khớp tuyệt đối; DECIMAL ≤ 1e-9; DOUBLE tương đối ≤ 1e-6. **T2** (chỉ khi T1 lệch): kéo một lát dữ liệu nhỏ (theo khóa/đơn vị/ngày) từ hai phía về Python, chuẩn hóa (`''`↔NULL, Decimal, datetime) rồi diff theo khóa để chỉ ra cột và rule gây lệch | giây–phút, chạy giờ thấp điểm |

**Tiền điều kiện của G3**: mọi bảng nguồn trong `deps` phải PASS Gate S trên cùng kỳ. Nếu không, kết quả là `INCONCLUSIVE`.

### 6.5. L4 · Executor (viết lại luồng `StateInsertData`)

1. **Đầu vào là artifact**: kiểm hash, **không thao tác chuỗi** (xóa `builSqlSchema`).
2. **Lập lịch theo DAG**: đọc `deps` từ artifact (không dùng `LEVEL_FINAL`). Hàng đợi node sẵn sàng (ready-queue) với **N luồng song song** (cấu hình được, bắt đầu từ 4), không chờ cả level xong mới chạy level sau.
3. **Publish nguyên tử** cho mỗi view:

```sql
-- (a) Lần đầu: bảng đích chưa tồn tại
CREATE TABLE `vnptraw_daily`.`TBENGEN_X__STG_<run>` AS <sr_sql>;
ALTER TABLE `vnptraw_daily`.`TBENGEN_X__STG_<run>` RENAME `TBENGEN_X`;

-- (b) Schema không đổi (schema_hash trùng): ghi đè nguyên tử, giữ nguyên bảng, quyền và MV
INSERT OVERWRITE `vnptraw_daily`.`TBENGEN_X` (`C1`, `C2`, ...) <sr_sql>;   -- probe B3; nếu fail thì dùng (c)

-- (c) Schema thay đổi: dựng bảng stage rồi hoán đổi nguyên tử
CREATE TABLE `vnptraw_daily`.`TBENGEN_X__STG_<run>` AS <sr_sql>;
ALTER TABLE `vnptraw_daily`.`TBENGEN_X` SWAP WITH `TBENGEN_X__STG_<run>`;
DROP TABLE `vnptraw_daily`.`TBENGEN_X__STG_<run>`;   -- lúc này bảng stage đang chứa bản cũ
```

   Lưu ý khi dùng `SWAP`: MV phụ thuộc chuyển sang inactive (theo docs). Quyền (GRANT) đi theo tên hay theo bảng thì cần probe B4.
4. **Session của mỗi node**: `time_zone`, `group_concat_max_len`, `sql_mode` (có `ERROR_IF_OVERFLOW`), `query_timeout`; chạy trong **resource group ETL** để không tranh tài nguyên với truy vấn BI.
5. **Lỗi**: node lỗi → `FAILED`; các node con → `SKIPPED(UPSTREAM_FAILED)`. Bảng cũ vẫn nguyên vẹn nên BI vẫn đọc bản tốt gần nhất. Chỉ retry **một lần** cho lỗi tạm thời (mất kết nối, timeout), không retry lỗi SQL.
6. **Audit sau publish**: `rows = 0` trong khi lần trước > 0 → FAIL (cấu hình được); `|Δrows|` > X% → WARN. Đếm dòng bằng `COUNT(*)` trên bảng đã publish (rẻ); xóa hẳn `preCountTableRow`.
7. **Run log ghi ở một nơi duy nhất (Oracle)**: mỗi `(run_id, view_code)` có `artifact_hash`, `params`, `start/end`, `rows`, `status`, `error_class`. `TBL_SUCCESS_SQL_LOG` phía StarRocks vẫn được cập nhật để tương thích, cho tới khi gỡ bỏ. Không dựa vào `setAutoCommit/rollback` trên StarRocks.

---

## 7. Mô hình dữ liệu tối thiểu (3 bảng mới ở Oracle)

| Bảng | Cột chính | Vai trò |
|---|---|---|
| `SRC_TYPE_CONTRACT` | TABLE_NAME, COLUMN_NAME, ORA_TYPE, SR_TYPE, DECISION (rule/profile/manual), PROFILED_SCALE, UPDATED_AT | L0: nguồn sự thật duy nhất về ánh xạ kiểu |
| `SR_ARTIFACT` | VIEW_CODE, ARTIFACT_VER, ORA_SQL_HASH, SR_SQL (CLOB), SR_SQL_HASH, STATUS, REASON_CODE, RULES_APPLIED, DEPS, OUTPUT_SCHEMA, PARAMS, SESSION_SETTINGS, COMPILER_VER, CATALOG_HASH, IS_MANUAL, CUTOVER_FLAG, CREATED_AT | Artifact bất biến; con trỏ tới version VERIFIED |
| `SR_VERIFY_RESULT` | VIEW_CODE, ARTIFACT_VER, GATE, PERIOD, RESULT, DETAIL (JSON), CREATED_AT | Kết quả G1/G2/G3/S |

Tương thích ngược: `VWPAR_AUTO_VIEW_INSERT001.FINAL_SQL_SINGLESTORE` đọc từ `SR_ARTIFACT` khi `CUTOVER_FLAG = 'Y'`; khi cờ chưa bật thì vẫn đọc từ nguồn cũ. Run log mở rộng `TBL_INSERT_COUNT_LOG(_HIST)` thêm `RUN_ID`, `ARTIFACT_HASH`.

---

## 8. Không làm (non-goals), để tránh over-engineering

- **Không dùng Calcite/Coral**: đó là JVM, không có sẵn dialect Oracle → StarRocks; sqlglot đủ dùng và đã có trong stack.
- **Không viết lại generator Oracle** ở giai đoạn chuyển đổi (xem 2.4).
- **Không dùng async MV của StarRocks thay cho executor**: `SWAP` làm MV phụ thuộc inactive; khó gắn gate và parity. Có thể xem lại khi hệ đã ổn định.
- **Không thêm CDC/Kafka, FastAPI, k8s.**
- **Không cố dịch 100% construct.** `MANUAL` là trạng thái hợp lệ và vẫn phải qua cùng các gate.

---

## 9. Lộ trình & tiêu chí nghiệm thu

| Phase | Nội dung | Exit criteria (đo được) |
|---|---|---|
| **0 · Assessment** (~1 tuần) | Chạy [census_views.py](census_views.py) trên Oracle 204. Chạy [sr_semantic_probes.sql](sr_semantic_probes.sql) phần A trên FE, phần B trên sandbox. Audit kiểu cột ở lớp sync. | Mọi rule ở 6.3.1 được đánh dấu *cần / không cần* theo số view; mọi probe có kết quả thực tế được ghi lại. |
| **1 · Source Contract** (song song) | Type mapping duy nhất; sửa lỗi `scale=-127`; VARCHAR ×4; CLOB → VARCHAR(1048576); sync lại các bảng bị ảnh hưởng; Gate S. | 100% bảng nguồn mà view dùng tới PASS Gate S trên một kỳ đã đóng. |
| **2 · Compiler + Shadow** | Pipeline 6.3 + rule theo thứ tự ưu tiên; golden corpus; **biên dịch toàn bộ view hằng đêm ở chế độ shadow** (không đổi luồng chạy thật). | 0 view ở trạng thái "không xác định"; mọi FAIL có reason_code; tỷ lệ COMPILED được báo cáo theo đêm. |
| **3 · Gates** | G1–G3 cho mọi view COMPILED; sửa rule; các view còn lại vào hàng MANUAL. | Tỷ lệ VERIFIED đạt mục tiêu đặt ra sau Phase 0; mọi ca lệch parity đều quy được về rule hoặc dữ liệu cụ thể. |
| **4 · Executor + Cutover** | Executor mới cho view VERIFIED (theo cờ); view khác vẫn chạy đường cũ; publish nguyên tử; DAG song song. | 2 tuần liên tiếp: **0** lỗi runtime "doesn't exist/unknown column"; **0** khoảng thời gian bảng rỗng; thời gian chạy cây đo được so với baseline. |
| **U · Nâng StarRocks lên 4.1** (song song Phase 2–3, **xong trước Phase 4**) | Mục 12: dựng staging trên bản 4.1 đích; chạy probe A/B/C; chạy **G2 cho toàn bộ view** trên staging, so sánh với 4.0.16; xử lý `Expression too complex` và hành vi transaction; rolling upgrade production. | 100% view đang PASS G2 trên 4.0.16 cũng PASS trên 4.1; probe B7 (month arithmetic) đúng; rule gắn `min_sr_version` được bật. |
| **5 · L1 Hardening** (làm song song từ Phase 2) | Cột alias tường minh, bỏ FORCE, CLOB, Gate 0 trên UI. | 0 view INVALID được tạo mới; 0 SQL bị cắt ở 32K. |
| **6 · Gỡ bỏ** | Gỡ `PR_CONVERT_SS001`, `PR_CONVERT_ORA_SS_002`, `PR_CONVERT_SS001_DYNAMIC`, `PR_REPLACE_TBGEN_ONE`, `builSqlSchema` sau 2 tuần shadow sạch. *(Tùy chọn về sau: rule-matrix → IR → StarRocks trực tiếp, khi StarRocks là engine chính.)* | Không còn đường convert nào ngoài compiler. |

### Quick wins: làm ngay, rủi ro thấp, không phụ thuộc compiler

1. **Sửa `oracleToStarRockType`** cho trường hợp `precision=0/scale=-127` ([ProcessSyncTableData.java:601-613](../../datagov/src/main/java/vnpt/coe/bigdata/service/function/ProcessSyncTableData.java#L601-L613)). Đây là chỗ đang làm mất phần thập phân.
2. **Gỡ `builSqlSchema`** ([StateInsertData.java:706-732](../../datagov/src/main/java/vnpt/coe/bigdata/service/function/StateInsertData.java#L706-L732)): cả hai schema đều là `vnptraw_daily` và đó cũng là DB mặc định của JDBC URL, nên regex chỉ còn tác dụng xấu (nuốt comment, gộp khoảng trắng trong literal, làm hỏng CTE/EXTRACT). Trước khi gỡ, cần xác nhận không có cấu hình nào đặt hai schema khác nhau.
3. **Thay `DROP + CTAS` và `TRUNCATE + INSERT` bằng `SWAP WITH` / `INSERT OVERWRITE`** ([StateInsertData.java:393-429](../../datagov/src/main/java/vnpt/coe/bigdata/service/function/StateInsertData.java#L393-L429)) để hết khoảng thời gian bảng rỗng hoặc không tồn tại.
4. Sau khi chạy probe P30/P09: đặt session `group_concat_max_len` và `ERROR_IF_OVERFLOW`.
5. Bỏ `replication_num = 1` ở mọi DDL.

---

## 10. Rủi ro còn lại (nói thẳng)

| Rủi ro | Giảm thiểu |
|---|---|
| Census có thể cho thấy tỷ lệ parse thấp hơn kỳ vọng (ví dụ nhiều `q'[...]'` hoặc cú pháp lạ) | Bước pre-process; vá dialect; số liệu thật quyết định thứ tự ưu tiên |
| Parity bị nhiễu do dữ liệu nguồn vẫn đang thay đổi | Dùng kỳ đã đóng + Gate S trước; `INCONCLUSIVE` khác `FAILED` |
| `INSERT OVERWRITE` trên bảng không partition chưa chắc nguyên tử (docs không nói rõ) | Probe B3; nếu fail thì luôn dùng CTAS + `SWAP` |
| Rule phức tạp (B5/B6/G4/G5) tốn công | Chỉ làm khi census cho thấy cần; ngược lại để MANUAL |
| Nâng sqlglot làm đổi hành vi | Pin phiên bản + golden diff |

---

## 11. Phụ lục: bằng chứng thực nghiệm sqlglot 28.1.0 (`read="oracle", write="starrocks"`, mức mặc định)

| Oracle | StarRocks sinh ra | Đánh giá |
|---|---|---|
| `FROM A, B WHERE A.ID = B.ID(+) AND B.STATUS(+) = 1` | `FROM A, B WHERE A.ID = B.ID AND B.STATUS = 1` | ❌❌ outer join thành **inner join**, chỉ có một dòng warning |
| `SELECT * FROM (…) PIVOT (SUM(V) FOR M IN (…))` | `SELECT * FROM (…)` | ❌❌ PIVOT bị xóa |
| `FIRST_VALUE(A IGNORE NULLS) OVER (…)` | `FIRST_VALUE(A) OVER (…)` | ❌ |
| `TRUNC(AMT, 2)` / `TRUNC(AMT)` | `DATE_TRUNC('2', AMT)` / `DATE_TRUNC('DD', AMT)` | ❌ |
| `TRUNC(NGAY_BC, 'MM')` | `DATE_TRUNC('MM', NGAY_BC)` | ⛔ StarRocks chỉ nhận `'month'` |
| `TO_CHAR(NGAY_BC, 'YYYYMMDD')` (không có catalog) | `CAST(NGAY_BC AS STRING)` | ❌ mất format |
| `SUBSTR(S, 0, 3)` | `SUBSTRING(S, 0, 3)` | ❌ StarRocks trả `''` |
| `INSTR(S, 'a', 1, 2)` | `LOCATE('a', S, 1)` | ❌ mất occurrence |
| `A \|\| B \|\| 'x'` | `CONCAT(A, B, 'x')` | ❌ NULL lan ra cả chuỗi |
| `CAST(A AS NUMBER)` | `CAST(A AS DECIMAL)` | ❌ = DECIMAL(10,0) |
| `NGAY_BC - 30` / `D1 - D2` | giữ nguyên | ❌ số rác |
| `TO_NUMBER(S)` | `CAST(S AS DOUBLE)` | ⚠ mất độ chính xác |
| `FROM T PARTITION (P1)` | `` FROM T AS `PARTITION`(P1) `` | ❌ parse sai |
| `q'[It's (VNPT)]'` | TokenError | ⛔ |
| `DECODE(A, B, 1, 0)` | `CASE WHEN A = B OR (A IS NULL AND B IS NULL) …` | ✅ |
| `NVL2`, `MINUS`, `LENGTH`, `REGEXP_LIKE`, NULL ordering | `CASE`, `EXCEPT`, `CHAR_LENGTH`, `REGEXP`, `CASE WHEN x IS NULL …` | ✅ |
| `unsupported_level=RAISE` | Bắt được `(+)`, `PIVOT`, `TO_CHAR fmt` | ✅ nhưng **không** bắt được TRUNC số, SUBSTR 0, CONCAT, `''`. Vì vậy vẫn phải có allow-list và rule riêng |
| `transforms.eliminate_join_marks` | `FROM A LEFT JOIN B ON A.ID = B.ID AND B.STATUS = 1 WHERE A.K > 0` | ✅ dùng cho rule D1 |
| `qualify` + `annotate_types` | Mở rộng `*`, phát hiện cột mơ hồ/trùng; nhưng `DATE−DATE` → DATE, `ADD_MONTHS` → UNKNOWN | ⚠ cần annotator riêng |

*Tái hiện bằng [sqlglot_experiments.py](sqlglot_experiments.py). Các ca trên có thể dùng làm fixture đầu tiên của golden corpus.*

---

## 12. Phiên bản StarRocks đích (cập nhật 2026-11-18)

### 12.1. Hiện trạng các dòng phiên bản

| Dòng | Bản mới nhất | Ngày phát hành | Ghi chú |
|---|---|---|---|
| 4.0 | 4.0.17 | 24/10/2026 | Production đang chạy 4.0.16 |
| **4.1** | **4.1.7** (GitHub gắn nhãn *Latest*) | 26/10/2026 | GA từ 4.1.0 (13/04/2026). Sau 7 bản patch, dòng này đã chín |
| 4.1 | 4.1.8 | **18/11/2026** (vừa ra) | Sửa 2 lỗi **sai kết quả** liên quan trực tiếp: phép cộng tháng bị coi là khả nghịch khi viết lại điều kiện; `UNION` trộn giá trị sai thứ tự. Release note có cảnh báo về upgrade/downgrade liên quan MV và FE image |
| 4.2 | — | Chưa phát hành | |

**CHỐT: StarRocks 4.1.8** cho cả staging và production.
- **Lý do chọn 4.1.8**: đây là bản duy nhất sửa 2 lỗi sai kết quả liên quan trực tiếp (cộng tháng trong điều kiện lọc, `UNION`), đồng thời có đủ tính năng của 4.1 (recursive CTE, `raise_error`, `initcap`, ETL mode) trên một dòng đã qua 8 bản patch.
- **Không chọn 4.1.7**: còn 2 lỗi sai kết quả nói trên. **Không chọn 4.0.17**: thiếu tính năng 4.1, và chưa rõ bản sửa lỗi cộng tháng đã được backport hay chưa. **Không chọn 4.1.0**: lỗi môi trường container. **4.2** chưa có.
- **Điều kiện lên production**: (1) staging 4.1.8 pass probe A/B/C và G2 cho toàn bộ view; (2) 4.1.8 đã ra được ≥ 2 tuần mà không có hotfix 4.1.9 cho lỗi nghiêm trọng (nếu có 4.1.9 thì lấy 4.1.9 và áp cùng điều kiện).
- **Phương án dự phòng**: nếu staging phát hiện regression trên 4.1.8 thì dùng 4.1.7, và compiler tránh sinh điều kiện lọc trên kết quả `months_add` (đặt hàm sang phía hằng số).
- Hạ cấp từ 4.1 được về **≥ 4.0.6**, nên luôn còn đường lui về 4.0.16/4.0.17.

### 12.2. Nâng cấp giải quyết được gì và không giải quyết được gì

| Vấn đề (ID trong plan) | 4.1 giải quyết? |
|---|---|
| F2 `CONNECT BY` | **Một phần.** Có `WITH RECURSIVE`, nhưng mặc định tắt, độ sâu mặc định 5, chạm giới hạn thì **cụt im lặng**, không phát hiện chu trình, không hỗ trợ lồng nhiều cấp, 4.1.5 và 4.1.7 vẫn đang sửa lỗi. Compiler vẫn phải tự dịch |
| `INITCAP` | **Có** (hàm mới ở 4.1.0). Cần probe so với ngữ nghĩa Oracle (ký tự phân tách từ) |
| M11 lỗi bị nuốt thành NULL | **Một phần.** Dùng `raise_error` (4.1.0) để mô phỏng lỗi Oracle (C4) và để assert trong SQL |
| Hiệu năng CTAS / INSERT SELECT | **Có.** ETL execution mode được bật mặc định |
| Lỗi sai kết quả: month arithmetic, UNION | **Có** (4.1.8) |
| `months_diff` trả −1, `FULL OUTER JOIN USING` sai | Đã sửa sẵn ở 4.0.16 |
| `''` ≡ NULL, `\|\|` gặp NULL, `substring` pos 0, `DECIMAL` = (10,0), DATE/DATETIME, `ADD_MONTHS` cuối tháng, `MONTHS_BETWEEN` số lẻ, `d1−d2`, `TRUNC(số)`, `TO_CHAR` fmt, `group_concat_max_len`, tràn số → NULL, tên bảng phân biệt hoa thường | **Không.** Đây là ngữ nghĩa kiểu MySQL, cố ý như vậy, không phải lỗi. Không phiên bản nào thay đổi |
| `(+)`, PIVOT, IGNORE NULLS bị xóa | **Không.** Đây là lỗi của sqlglot |
| M1 sync làm mất phần lẻ, M9 `builSqlSchema`, executor không nguyên tử | **Không.** Đây là code của chính hệ thống |

**Kết luận: nâng cấp chỉ xử lý khoảng 3–4 trong gần 30 vấn đề.** Nên làm, nhưng **không thay thế** được compiler, L0 và executor.

### 12.3. Rủi ro nâng cấp riêng cho hệ thống này (bắt buộc test trên staging)

1. **`max_scalar_operator_flat_children` (mặc định 10000) áp cho mọi biểu thức** (thay đổi hành vi ở 4.1.0). Các view KPI có `SUM(DECODE(...))` hàng trăm cột (DECODE nở thành CASE) có thể gặp lỗi *"Expression too complex"*. Cách test: chạy G2 (`LIMIT 0`) cho **toàn bộ** view trên staging. Nếu lỗi: tăng giới hạn (đổi được động) hoặc tách biểu thức.
2. **`enable_sql_transaction` gating.** Java đang gọi `setAutoCommit(false)` / `commit()` / `rollback()` trên kết nối StarRocks ([StateInsertData.java:87,166,173](../../datagov/src/main/java/vnpt/coe/bigdata/service/function/StateInsertData.java#L87), [SyncParTbStaticAllCodeOraToSS.java:379,407](../../datagov/src/main/java/vnpt/coe/bigdata/service/function/SyncParTbStaticAllCodeOraToSS.java#L379)). Hành vi trên 4.1 chưa được docs mô tả. Nên **gỡ các lệnh này trước khi nâng** (chúng vốn vô nghĩa với DDL của StarRocks, M16).
3. **`query_queue_v2` bật mặc định**: cách xếp hàng truy vấn thay đổi. Cần cấu hình resource group ETL và BI trước khi chạy executor song song.
4. **`FULL OUTER JOIN … USING`** chuyển sang ngữ nghĩa chuẩn (cột USING chỉ xuất hiện một lần): `SELECT *` sẽ đổi số cột. Census cần đếm construct này.
5. **`CAST(x AS CHAR(N))` cắt về N ký tự** (thay đổi ở 4.1.7).
6. **Quy trình**: chạy thử trên 1 FE + 1 BE; tắt tablet balance/clone; `ALTER SYSTEM CREATE IMAGE`; nâng **BE/CN trước, FE sau** (các Follower trước, Leader sau); rolling upgrade, không cần dừng dịch vụ. Môi trường container không dùng 4.1.0.

### 12.4. Phương án cân nhắc: dùng JDBC catalog đọc thẳng Oracle

StarRocks đọc được Oracle trực tiếp qua JDBC catalog (từ 3.2.9/3.3.1; 4.1.0 cải thiện ánh xạ kiểu), nên có thể thay một phần code sync Java bằng `INSERT OVERWRITE t SELECT CAST(...) FROM oracle_cat.<schema>.<tbl>`. Tuy nhiên **mặc định rất nguy hiểm**:
- `DATE → DATE` làm **mất giờ**; phải đặt `oracle.temporal.to-datetime=true`.
- `NUMBER` không precision → scale 6 (`oracle.number.default-scale`).
- `TIMESTAMP → VARCHAR(64)`.
- Docs chưa nói rõ về pushdown và khả năng đọc song song.

⇒ Chỉ đánh giá phương án này **sau khi đã có `SRC_TYPE_CONTRACT`**, luôn dùng `CAST` tường minh theo contract, và đo tải lên Oracle. Không quyết định ngay.

### 12.5. Môi trường staging (hiện CHƯA có, phải dựng)

- **Production** là cụm StarRocks đang phục vụ báo cáo thật, tức FE `10.165.13.128:9030` (4.0.16). Cả `jdbcUrl_SS` và `jdbcUrl_SS_ROOT` trong **cả hai** file `ParamJdbc.properties` (`datagov/src/main/resources/` và `java/`) đều trỏ vào cụm này, nên hiện tại chỉ có **một** môi trường. Hệ quả phụ: chạy code ở máy dev cũng DROP/CTAS bảng `TBENGEN_*` thật trong `vnptraw_daily`.
- **Staging** là một cụm StarRocks **riêng**, cài bản đích (4.1.8), dùng để diễn tập. Không thể nâng thử một phần cụm production để test, vì một cụm chỉ chạy một phiên bản.
- **Cấu hình tối thiểu**:
  - **Phần cứng**: 1 FE + 1 BE (máy ảo dư). Nếu thiếu máy, dùng image all-in-one `starrocks/allin1-ubuntu:4.1.8`; image này đủ cho probe A/B/C và G2, không dùng để đo hiệu năng.
  - **Schema**: tạo đủ bảng nguồn mà các view tham chiếu. G2 (`LIMIT 0`) chỉ cần schema, không cần dữ liệu.
  - **Dữ liệu mẫu**: chỉ cần cho G3 (so kết quả với Oracle). Chạy luồng sync hiện có với `jdbcUrl_SS` trỏ sang staging, chỉ lấy 1–3 kỳ báo cáo.
  - **Cấu hình Java**: tách thành 3 profile (dev, staging, prod). Profile dev không trỏ vào production.
- **Chi phí**: giữ cụm staging lâu dài. Mọi thay đổi rule compiler và mọi lần nâng patch sau này đều chạy G2 + golden corpus trên staging trước (I3).
