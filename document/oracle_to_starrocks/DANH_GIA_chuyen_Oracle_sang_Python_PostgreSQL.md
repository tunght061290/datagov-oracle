# Đánh giá: bỏ thủ tục Oracle, chuyển sang backend Python và PostgreSQL

Ngày 19/11/2026. Số liệu đo trực tiếp trên Oracle 204 (19c Enterprise Edition) và mã nguồn `c:\app_datagov`, chỉ bằng truy vấn đọc.

## 0. Kết luận

**Nên bỏ Oracle, nhưng không bê nguyên thủ tục PL/SQL sang PostgreSQL.** Cách đúng là đổi vai trò từng thành phần:

| Hiện nay (Oracle làm) | Sau khi chuyển |
|---|---|
| Lưu metadata/cấu hình (calcmap, registry, biến, phân quyền, log) | **PostgreSQL 18** (chỉ là kho OLTP, khoảng 40 GB) |
| Sinh SQL view từ calcmap (PL/SQL nối chuỗi) | **Dịch vụ Python** dựng SQL bằng cây cú pháp (sqlglot), xuất **thẳng cú pháp StarRocks** |
| "Kiểm tra" SQL bằng cách CREATE VIEW Oracle trên 36.460 bảng rỗng | **Biên dịch thử trên StarRocks** (`LIMIT 0`) và so schema với bảng đích thật |
| Dịch Oracle sang StarRocks (regex 4.745 dòng, nay là compiler v2.1) | **Không cần nữa** khi công thức đã viết theo cú pháp StarRocks; compiler chỉ dùng một lần để chuyển công thức cũ |
| CRUD chung cho UI (`PR_CRUD_HANDLER001` + `PR_TABLE_*`) | **Java** (backend sẵn có), câu SQL tham số hoá trên PostgreSQL |
| DBMS_SCHEDULER chạy file `.bat` | Bộ lập lịch Java đã có (`SyncTableSchedulerEngine`) |

**Không nên** viết lại toàn bộ backend Java sang Python. Python chỉ đảm nhận phần nó thật sự mạnh: xử lý SQL (sinh, biên dịch, xác minh, lineage), vì thư viện sqlglot là công cụ dịch SQL tốt nhất hiện có và đã được dùng trong `Ora2SrCompiler` lẫn `PubSubLineage`.

Chuyển dần theo kiểu "strangler" qua 5 giai đoạn. Ở mỗi giai đoạn, hệ cũ vẫn chạy song song và kết quả hai bên được so khớp tự động. Ước tính khoảng **5–7 tháng với 2–3 người** (mục 6).

## 1. Oracle đang thực sự làm gì

| Hạng mục | Số đo | Nhận xét |
|---|---:|---|
| PL/SQL | 407 đơn vị, **62.607 dòng** | 126 đơn vị INVALID |
| PL/SQL được gọi tới từ điểm vào thật (Java, trigger, view) | **85 đơn vị, 13.267 dòng** | **79% mã là mã chết** (bản sao, backup, thử nghiệm) |
| trong đó: regex chuyển sang SingleStore | 4.745 dòng | Vô dụng với StarRocks |
| trong đó: bộ sinh view | 3.292 dòng | Phần phải viết lại |
| trong đó: CRUD / query / report chung | 3.764 dòng | Lõi của ứng dụng |
| trong đó: cây phụ thuộc, sinh bảng lake | 573 dòng | |
| trong đó: log, lưu CLOB, job | 421 dòng | |
| trong đó: 15 trigger | 303 dòng | Nghiệp vụ task/ETL |
| trong đó: phân quyền (`PKG_VNPT_SEC`) | 142 dòng | Không dùng VPD thật (`USER_POLICIES` rỗng) |
| Bảng | 42.481 | **36.460 bảng `TBENGEN_*` rỗng**, chỉ để view Oracle biên dịch được |
| Bảng mà code đang chạy tham chiếu tĩnh | **141** (13,9 triệu dòng) | Cộng thêm bảng UI gọi theo tên động qua CRUD (cần đo, mục 9) |
| Dung lượng | 40 GB bảng + 11,6 GB LOB | **18,5 GB nằm trong recycle bin** (11.212 bảng bị DROP không PURGE) |
| Đối tượng JOB | **109.262** (không cái nào đang bật) | Mỗi lần chạy `run_jar.bat` sinh 1 job, không bao giờ xoá |
| Công thức nghiệp vụ (calcmap) | 36.673 dòng / 7.252 purpose | **3.321 purpose (46%)** dùng hàm riêng của Oracle: NVL, TO_CHAR, TO_DATE, SYSDATE, DECODE… |
| Java gọi thẳng Oracle | 7 thủ tục + `PR_CRUD_HANDLER001` + `PKG_VNPT_SEC`; SQL riêng của Oracle ở khoảng 6 file | Node.js **không** nối Oracle (đi qua Redis tới Java) |
| DB link, materialized view, VPD | 0 | Không có tính năng khó chuyển |

Kết luận phần đo: dữ liệu xử lý đã nằm trên StarRocks. Oracle còn giữ 3 vai trò:

1. Kho metadata nhỏ.
2. "Trình kiểm tra cú pháp" cho SQL viết bằng Oracle.
3. Nơi chạy khoảng 8.500 dòng PL/SQL còn sống thật sự (13.267 dòng trừ 4.745 dòng regex).

Cả ba vai trò đều thay được mà không cần tính năng đặc thù nào của Oracle.

## 2. So sánh ba phương án

| Tiêu chí | A. Giữ Oracle | B. Bê nguyên sang PostgreSQL (ora2pg + PL/pgSQL) | **C. Python + PostgreSQL + StarRocks (đề xuất)** |
|---|---|---|---|
| License | Enterprise Edition niêm yết **$47.500/processor** (hoặc $950/Named User Plus), chưa kể phí support hằng năm và option | 0 | 0 |
| Khối lượng | 0 | Port khoảng 8.500 dòng PL/SQL + **6.412 view Oracle viết bằng cú pháp Oracle** (PostgreSQL không chạy được nếu không dịch) | Viết khoảng 2.000 dòng Python + khoảng 2.000 dòng Java; chuyển 141 bảng (cộng bảng UI) |
| Lỗi tiềm ẩn | Như hiện nay | **Cao.** Oracle coi `''` là NULL, PostgreSQL thì không; 21/85 đơn vị còn sống kiểm tra chuỗi bằng `IS NULL`, `TRIM(x) IS NOT NULL`. Ngoài ra: autonomous transaction (12 đơn vị), DBMS_LOB (20), EXECUTE IMMEDIATE DDL (16). ora2pg chỉ chuyển được một phần PL/SQL | **Thấp.** Logic viết lại có kiểm thử; mỗi bước so khớp với hệ cũ |
| Bài toán chuyển cú pháp SQL | Oracle → StarRocks (đang có) | **Gấp đôi:** Oracle → PostgreSQL để kiểm tra, **và** Oracle → StarRocks để chạy | **Biến mất** sau khi chuyển công thức một lần sang cú pháp StarRocks |
| Nợ kỹ thuật | Giữ nguyên | Giữ nguyên (generator nối chuỗi, bảng rỗng, regex) | Bỏ được (AST, không còn bảng rỗng, không còn regex) |
| Kiến thức nhóm | PL/SQL | PL/pgSQL (mới) | Python/Java (đã có: `Ora2SrCompiler`, `PubSubLineage`) |

Phương án B chỉ thay hoá đơn license bằng một khoản nợ kỹ thuật khác, nên bị loại.

## 3. Kiến trúc đích

```mermaid
flowchart LR
  UI[Node.js UI] -- Redis pub/sub --> J[Java backend<br/>CRUD · phân quyền · lập lịch · executor]
  J -- JDBC --> PG[(PostgreSQL 18<br/>metadata · calcmap · registry<br/>biến · SR_ARTIFACT · log)]
  J -- Redis queue --> PY[Python engine<br/>sinh SQL từ calcmap · xác minh · lineage]
  PY --> PG
  PY -- LIMIT 0 / EXPLAIN --> SR[(StarRocks 4.1<br/>dữ liệu · TBENGEN)]
  J -- CTAS + SWAP --> SR
  SRC[(Hệ thống nguồn<br/>Oracle/SingleStore của nghiệp vụ)] -- sync --> SR
```

- **Python engine** chạy dạng worker Redis, giống `PubSubLineage`. Nó giữ catalog trong bộ nhớ, nên không còn cảnh mỗi view sinh một tiến trình và nạp lại catalog 13 giây. Nó khoá theo purpose trong chính tiến trình, thay cho `ENGINE_RUN_LOCK`.
- **Sinh SQL bằng AST:** calcmap được đọc thành mô hình (bảng gốc, các join theo `FIELD_SEQ`, cột select/sum, where, group, having, union, order). Từ đó dựng cây `exp.Select` bằng sqlglot rồi xuất cú pháp StarRocks. Cách này loại bỏ cả một họ lỗi:
  - thay `b.` nhầm;
  - ngoặc lệch;
  - template `*002` chép từ `*001`;
  - cắt ở 32K;
  - dò alias bằng chuỗi.
- **Xác minh khi không còn Oracle:**
  - G2: biên dịch trên StarRocks và so schema với contract;
  - golden corpus;
  - so dữ liệu giữa phiên bản cũ và mới của cùng view trên StarRocks.

  Oracle chỉ còn được dùng **lần cuối** để chứng nhận đợt chuyển công thức (giai đoạn 2).
- **Biến động:** chỉ còn một bảng, cú pháp StarRocks, gắn vào SQL lúc sinh. Như vậy hết tình trạng hai bảng `PARTB_STATIC_ALLCODES` / `_PRO` lệch nhau (đo ngày 18/11: lệch 1 năm).
- **PostgreSQL:** chỉ chứa metadata. Không chạy view nghiệp vụ, không còn bảng rỗng.

## 4. Điểm khó và cách xử lý

| Vấn đề | Cách xử lý |
|---|---|
| **`''` khác NULL** trên PostgreSQL | Quy ước một chiều: tầng ghi (Java CRUD) đổi `''` thành NULL trước khi ghi. Các cột chuỗi bắt buộc có thêm `CHECK (col <> '')`. Mã Python dùng hàm `blank()` rõ ràng. Phải xử lý ngay khi chuyển dữ liệu (ora2pg giữ nguyên NULL) |
| **Công thức viết bằng Oracle** (46% purpose) | Compiler v2.1 chuyển **từng công thức** (biểu thức nhỏ, dễ kiểm hơn cả view) sang cú pháp StarRocks, lưu vào cột mới. Kiểm bằng cách so dữ liệu view sinh từ công thức mới với artifact cũ (G3 ngay trên StarRocks). UI nhận cả cú pháp cũ trong giai đoạn chuyển và hiển thị bản đã chuyển để người dùng duyệt |
| **CRUD chung theo tên bảng lấy từ request** | Viết lại trong Java: allow-list bảng/cột lấy từ metadata, câu SQL tham số hoá. Hiện `performProc` ghép tên thủ tục từ JSON, có nguy cơ SQL injection. Kiểm bằng cách ghi lại request thật vài tuần rồi phát lại trên hệ mới và so kết quả |
| `PKG_ENVVAR001` (biến phiên, 18 view dùng) | `current_setting('app.<key>', true)` hoặc tham số truyền vào truy vấn |
| `PKG_VNPT_SEC` | Logic phân quyền nằm ở Java. Nếu cần bảo mật theo dòng thì dùng Row-Level Security của PostgreSQL |
| 15 trigger | Port sang PL/pgSQL (303 dòng, đơn giản) hoặc chuyển vào nghiệp vụ Java |
| Autonomous transaction (log) | Log ghi bằng kết nối riêng, hoặc ghi ra hàng đợi. Không cần `dblink` hay `pg_background` |
| `PubSubLineage` đọc `ALL_TAB_COLS` của Oracle | Đọc `information_schema` của PostgreSQL/StarRocks |
| 36.460 bảng TBENGEN rỗng, 6.412 view Oracle | Không chuyển. Schema đích lấy từ StarRocks |

## 5. Lộ trình (mỗi bước có so khớp tự động và đường lui)

| Giai đoạn | Thời gian | Nội dung | Tiêu chí nghiệm thu |
|---|---|---|---|
| **0. Dọn và đo** | 2 tuần | Đóng băng PL/SQL (chỉ sửa lỗi); duyệt và xoá mã chết; PURGE recycle bin (18,5 GB); xoá 109 nghìn job; ghi log tên bảng mà CRUD gọi (để biết phạm vi bảng động); chạy `ora2pg SHOW_REPORT --estimate_cost` trên phần còn sống | Danh sách bảng, thủ tục thật sự dùng; báo cáo chi phí của ora2pg |
| **1. Generator Python "bóng"** | 4–6 tuần | Viết lại bộ sinh view bằng Python. Giai đoạn này vẫn xuất SQL Oracle **giống hệt** PL/SQL để so | Với cả 7.252 purpose, SQL Python khớp `ALLTB_CODE2VARCHAR001` (đã chuẩn hoá khoảng trắng); mọi khác biệt được giải thích (là lỗi cũ đã sửa). Sau đó Python thay PL/SQL làm generator |
| **2. Sinh thẳng StarRocks** | 4–6 tuần | Generator xuất AST StarRocks; chuyển công thức sang cú pháp StarRocks; gộp biến động | Mọi view của executor: G2 PASS, và **dữ liệu khớp** với artifact đã VERIFIED hiện hành trên cùng dữ liệu StarRocks |
| **3. Metadata sang PostgreSQL** | 8–10 tuần | ora2pg cho 141 bảng (cộng bảng động); port CRUD, phân quyền, trigger vào Java; chuẩn hoá `''`; chạy song song đọc–ghi; cutover trong cửa sổ đóng băng | Phát lại request 2 tuần ra kết quả giống nhau; đối soát số dòng và checksum từng bảng |
| **4. Tắt Oracle** | 2–4 tuần + lưu trữ | Oracle chỉ đọc 1–3 tháng, export lưu trữ, dừng license **trước ngày gia hạn support** | Không còn kết nối tới Oracle trong log 30 ngày |

## 6. Ước lượng khối lượng (để lập kế hoạch, chưa phải cam kết)

Giả định: 2–3 lập trình viên quen Java/Python; dùng lại compiler v2.1 và golden corpus đã có.

| Phần | Khối lượng |
|---|---|
| Generator Python + harness so khớp | khoảng 1.500–2.000 dòng Python; 1 người × 6–8 tuần (giai đoạn 1–2) |
| Chuyển công thức (đã có compiler) | 1 người × 3–4 tuần, chủ yếu duyệt các ca fail-closed |
| CRUD, phân quyền, trigger sang Java | khoảng 2.000 dòng Java; 1–2 người × 6–8 tuần |
| Chuyển dữ liệu metadata (ora2pg) | 1 người × 2–3 tuần, phần lớn là đối soát |
| Tổng | **khoảng 5–7 tháng tính theo lịch** |

## 7. Rủi ro còn lại

- **Bảng UI gọi theo tên động** có thể nhiều hơn 141. Giai đoạn 0 phải đo bằng log, không đoán.
- **Người dùng quen viết công thức kiểu Oracle.** Cần UI xem trước và tài liệu ánh xạ hàm (NVL → IFNULL, TO_CHAR → DATE_FORMAT…). Giai đoạn đầu vẫn nhận cú pháp cũ.
- **Mất "trọng tài" Oracle.** Sau giai đoạn 2, độ đúng dựa vào golden corpus và so dữ liệu giữa các phiên bản. Hai thứ này phải chạy trong CI cho mọi thay đổi generator.
- **Hệ thống nguồn của nghiệp vụ vẫn là Oracle.** Đó là DB của đơn vị khác. Việc sync từ đó vào StarRocks không cần license Oracle của hệ này.

## 8. Không làm

- Không port 1:1 PL/SQL sang PL/pgSQL.
- Không viết lại backend Java sang Python.
- Không dựng microservice mới ngoài một worker Python.
- Không giữ cú pháp Oracle làm ngôn ngữ công thức lâu dài khi đã không còn Oracle để đối chiếu.

## 9. Làm ngay (không phụ thuộc quyết định cuối)

1. Duyệt `plsql/90_cleanup_candidates.sql` và xoá mã chết (79% số dòng PL/SQL).
2. PURGE recycle bin và xoá 109 nghìn job rác (cần DBA).
3. Thêm log tên bảng trong `ClsJavaJdbc.performClob`, để đo phạm vi CRUD động.
4. Cài ora2pg và chạy báo cáo chi phí trên 85 đơn vị còn sống và các bảng thật.

## Nguồn tham khảo

- Giá niêm yết Oracle Database EE: [Oracle Technology Price List (bản lưu)](https://oracle.com/au/a/ocom/docs/corporate/pricing/technology-price-list-070617.pdf), [Redress Compliance – Oracle Database pricing 2026](https://redresscompliance.com/oracle-database-pricing-2026). Cần xác nhận với bảng giá Oracle hiện hành và hợp đồng thực tế.
- ora2pg: [đánh giá chi phí chuyển đổi](https://ora2pg.darold.net/docs/configuration/migration-cost-assessment), [chuyển PL/SQL (một phần, vẫn cần sửa tay)](https://ora2pg.darold.net/docs/configuration/plsql-conversion), [tin phát hành](https://ora2pg.darold.net/news).
- orafce: [extension giả lập hàm Oracle cho PostgreSQL](https://pigsty.io/ext/sim/orafce).
- PostgreSQL 18 (phát hành 25/09/2025): [release notes](https://www.postgresql.org/docs/current/release-18.html).
- Khác biệt chuỗi rỗng và NULL: [AWS – Handle empty strings when migrating from Oracle to PostgreSQL](https://aws.amazon.com/blogs/database/handle-empty-strings-when-migrating-from-oracle-to-postgresql); autonomous transaction: [ora2pg PL/SQL conversion](https://ora2pg.darold.net/docs/configuration/plsql-conversion).
