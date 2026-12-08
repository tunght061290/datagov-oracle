# Bộ sinh view bằng Python (thay PL/SQL) — 19/11/2026

Phạm vi: Oracle 204 (metadata) + StarRocks. Viết kèm [CONVERT_PYTHON_20261119.md](CONVERT_PYTHON_20261119.md) (bước convert).

## 1. Tóm tắt

Toàn bộ chuỗi sinh view của menu UI đã có bản Python, kèm bằng chứng tương đương đối chiếu trên **toàn bộ 7.252 purpose**:

| PL/SQL | Python |
|---|---|
| `PR_GENVIEWCODE_JOB001` (dọn calcmap, dựng `PARGEN_TREE_ENGINE_CALC_MAP000ORG` từ `VWTREE_ENGINE_CALC_MAP000ORG_NEW`) | `viewgen.build_tree`, `viewcreate.write_text_step` |
| `PR_ENGINE_CALCMAP_VIEW001_NEW` (1.849 dòng) + `FN_STANDARD_SELECT001(_ORG)`, `FN_ADD_ALIAS`, `FN_GET_ALIAS_NEW(_V2)`, `FN_GET_ROOTTBL`, `FN_PARAM_JOIN`, các view `VWTREE_ENGINE_CALC_MAP001_TEST`, `VWPARA_ENGINE_CALCMAP002(_TEST)`, `VWGRP_ENGINE_CALC_MAP001_2`, `VW_GET_DES_METADATA` | `viewgen.PurposeGenerator` (dịch từng câu lệnh, giữ tên biến) |
| `PR_ENGINE_GENENGINECALCRUN001` + `FN_GET_SELECT002` + `COMPARE_TABLE_COLUMNS` (CREATE VIEW, placeholder TBENGEN, CHECKMD, registry Y/ERROR) | `viewcreate.create_view_step` |
| `PR_CONVERT_ORA_SS_002` + `PR_ENGINE_GENTABLE_LAKEDYN001_PARAM` gọi trong `GENENGINECALCRUN001` | `cli.py convert-view` (xem tài liệu convert) |

Lệnh CLI (thư mục `service/Ora2SrCompiler`):

```
python -I cli.py gen-diff [--out kq.json]          # đối chiếu chỉ đọc với output PL/SQL đã lưu (≈60 giây, 7.252 purpose)
python -I cli.py gen-view P1 P2 ...                 # dry-run: sinh SQL, lập kế hoạch, Oracle parse từng view (không ghi)
python -I cli.py gen-view P1 --execute              # ghi bảng, CREATE VIEW, rồi convert-view cho các view tạo được
python -I cli.py gen-worker [--once]                # xử lý hàng đợi ENGINE_GEN_REQUEST (yêu cầu từ UI)
```

## 2. Bản port được kiểm chứng thế nào

Ngữ nghĩa Oracle được giữ đúng ở các chỗ ảnh hưởng tới kết quả:

- `''` là NULL nhưng `' '` thì không, nên `UPPER(TRIM(NVL(' ','*')))` cho NULL. PL/SQL đặt lại `L_PREV_TABLE_TO := ' '` sau mỗi lần flush.
- `TRIM` chỉ cắt dấu cách.
- So sánh có NULL cho kết quả UNKNOWN.
- `ORDER BY ... DESC` mặc định đặt NULL lên đầu.
- CONNECT BY xét điều kiện WHERE **sau khi** dựng cây.
- `MIN(ROWID)`.
- `SELECT INTO` trả nhiều dòng thì cả purpose dừng.
- `DBMS_LOB.APPEND` với nguồn NULL thì báo lỗi.
- Nén khoảng trắng khi SQL dài hơn 31.999 ký tự.
- Các literal nhiều dòng (`L_SEP_JOIN`, `L_TEMP_JOIN ... ON`, `L_SEP_WHERE`) khớp từng byte với `USER_SOURCE`.

Có ba chế độ: `v2` là thủ tục đang deploy (từ 19/11 08:07, mặc định); `v1` là bản trước đó, sinh gần như toàn bộ dữ liệu đang lưu; `v0` là bản tháng 12/2025, chỉ dùng trong harness. Những chỗ PL/SQL không tất định (`ROWNUM = 1` khi chọn bảng root, thứ tự `DISTINCT`, `ROW_NUMBER` khi bằng nhau) được harness lấy theo lựa chọn của lần chạy cũ (`LOG_ROOT_TABLE`, `LOG_ALIAS_MAP`). Khi chạy thật thì dùng quy tắc cố định (dòng sớm nhất theo FIELD_SEQ, MYID).

### Kết quả `gen-diff`: 7.252 purpose, 7.215 có registry

| Nhóm | Số purpose | Ý nghĩa |
|---|---:|---|
| EXACT | **4.011** | SQL view, template `@@VAR@@`, tên rule, EXECUTE_LEVEL và CLOB **giống từng ký tự** |
| EXACT_BUT_DRIFT | **1.896** | Chỉ khác ở (a) giá trị biến động tại thời điểm sinh; (b) GEN do bộ sinh cũ của menu 001 ghi, cùng logic, khác separator; (c) GEN bị ghi đè sau khi sinh |
| OLD_VERSION_V0 | 57 | Khớp tuyệt đối với bản tháng 12/2025 (tra alias chưa có điều kiện FIELD_SEQ) |
| DES_METADATA_DRIFT | 73 | Khớp tuyệt đối nếu thêm lại các bảng mà `ALLTB_DEF_TABLEMAP` vừa đồng bộ mất (chứng minh bằng counterfactual) |
| EXPLAINED | 656 | Output của phiên bản cũ hơn (trước đợt sửa JOIN 15/12/2025), hoặc bảng đầu vào hiện không còn cột |
| STALE | 451 | Calcmap đã đổi sau lần sinh cuối, nên SQL đã lưu mô tả một calcmap khác |
| DIFF | 71 | Đã soi mẫu 34 purpose sinh từ 03/2026: đều do phiên bản cũ hơn hoặc môi trường đã đổi (view con INVALID, cột `UNDEFINED`, bảng tạo lại hôm 18/11). **Chưa phát hiện lỗi port nào** |
| NO_REGISTRY | 37 | Không có output để so |

Chạy harness với ép `v2`: 4.011 purpose vẫn khớp tuyệt đối, không purpose nào đang khớp bị đổi. v2 chỉ khác v1 ở **96 template**, nơi v2 giữ `@@VAR@@` thay vì đóng băng giá trị (lỗi P1-6 đã sửa).

`gen-view` dry-run trên 60 purpose ngẫu nhiên: 57 view parse được bằng Oracle. 3 view còn lại cũng đang INVALID hoặc không tồn tại trong Oracle, tức PL/SQL cũng sẽ ghi `ERROR`.

Unit test: `tests/test_viewgen.py` 46/46, `tests/test_convert.py` 33/33, `tests/test_rules.py` 87/87.

## 3. Những gì phát hiện được khi port

1. **Có hai bộ sinh song song.**
   - Menu `PR_MENURULE_GENENGINECALC001` gọi `PR_ENGINE_CALCMAP_VIEW001` (bản cũ, không ghi template ORG).
   - Menu `PR_MENURULE_GENENGINECALC002` gọi `PR_ENGINE_CALCMAP_VIEW001_NEW`.
   - Cả hai ghi chung `ALLTB_CODE2VARCHAR001` với cùng định dạng mã rule. Khoảng 870 GEN đang lưu là của bộ cũ.
   - Nên khoá menu 001.
2. **Tra alias khi `FIELD_SEQ` NULL luôn ra `B1`.** NULL = NULL cho UNKNOWN, nên các join có FIELD_SEQ rỗng đều dùng alias B1, kể cả khi alias map ghi B2/B3.
3. **`FN_GET_SELECT002` DROP/CREATE bảng placeholder TBENGEN** làm các view phụ thuộc thành INVALID, kiểu cột thành `UNDEFINED`. Lần sinh sau của view cha vì thế có thể đổi cách viết cột ngày (`A.X` hay `A.X X`). Kết quả sinh phụ thuộc vào trạng thái DDL lúc chạy.
4. **`ALLTB_DEF_TABLEMAP` được đồng bộ lại** (42 dòng xoá và 42 dòng thêm hôm nay) làm tập `VW_GET_DES_METADATA` thay đổi, nên alias của điều kiện JOIN thay đổi khi sinh lại.
5. `LOG_ALIAS_MAP` của một số purpose bị xoá trống, nên không thể tái hiện lựa chọn alias cũ của chúng.
6. Mỗi lần chạy, `PR_GENVIEWCODE_JOB001` xoá các dòng calcmap thiếu DESTINATION_VIEW hoặc PURPOSE_CODE **của mọi purpose**. Bản Python chỉ xoá trong purpose đang sinh.
7. `LOGTB_GENMATRIX_TBLFLD001` (470 nghìn dòng) chỉ được ghi, không ai đọc. Bản Python không ghi bảng này.
8. Bản PL/SQL commit từng lệnh DELETE một. Purpose lỗi giữa chừng mất registry, alias và CLOB. Bản Python ghi phần text trong **một transaction**: lỗi thì không đổi gì.

### 3.1 Chế độ v3: sửa lỗi alias khi FIELD_SEQ rỗng (19/11, chiều)

Khi chạy lại toàn bộ, những purpose sinh từ tháng 12/2025 (bằng bản không có điều kiện FIELD_SEQ, hoặc bằng bộ sinh của menu 001) và có dòng JOIN thiếu FIELD_SEQ đều **bị hỏng nếu sinh lại bằng thủ tục hiện tại**. Mọi nhánh JOIN nhận alias `B1`, gây ORA-00904/00918. Bản port trung thành tái hiện đúng lỗi này.

- Chế độ `v3` = v2, chỉ khác một điểm: hai FIELD_SEQ cùng NULL được coi là bằng nhau khi tra alias map.
- Kiểm chứng trên toàn bộ 7.252 purpose: v3 chỉ đổi kết quả ở 169 purpose. Trong cả 169 purpose đó, SQL v2 đều lỗi khi Oracle parse; v3 parse được 149. **Không có purpose nào đang parse được ở v2 mà hỏng ở v3.**
- `v3` là mặc định của `gen-view`, `gen-worker` và `fullrun.py`.
- Thủ tục PL/SQL được vá cùng điểm đó (`plsql/11_PR_ENGINE_CALCMAP_VIEW001_NEW_V3.sql`, deploy 19/11 14:02, có backup). Nhờ vậy nhánh dự phòng PL/SQL cũng không còn làm hỏng các view này.

## 4. Đưa vào vận hành

| Bước | Việc | Trạng thái |
|---|---|---|
| 1 | `deploy_plsql_v3.py --execute --only 10`: tạo `ENGINE_SWITCH` (mặc định `PLSQL`), `ENGINE_GEN_REQUEST`, `PR_GENVIEWCODE_JOB001` có công tắc. Hành vi chưa đổi | Chờ quyền DDL |
| 2 | Chạy worker thường trực: `python -I cli.py gen-worker` (Task Scheduler, "At startup", restart on failure) | Chờ bước 1 |
| 3 | Thử 1 purpose: `gen-view <P> --execute`, so registry/ORG/view Oracle/SR_ARTIFACT trước và sau | Chờ quyền DDL (lệnh CREATE VIEW/TABLE) |
| 4 | Bật: `UPDATE ENGINE_SWITCH SET SWITCH_VALUE = 'PYTHON' WHERE SWITCH_NAME = 'VIEW_GENERATOR'` | Sau bước 3 |
| 5 | Theo dõi `ENGINE_GEN_REQUEST` (STATUS, RESULT); chạy lại `gen-diff` định kỳ | |
| Rollback | Đặt công tắc về `PLSQL` (không cần deploy lại) | |

Khi bộ sinh Python chạy, view vừa sinh được convert ngay. Lỗ hổng "artifact cũ sau khi sinh lại view" (tài liệu convert §4) vì thế hết từ gốc, và PL/SQL trên StarRocks chỉ còn các hàm phụ trợ cho nhánh dự phòng.

## 5. Giới hạn

- Harness đối chiếu với output đã lưu, nên không tái hiện được các phiên bản thủ tục cũ hơn tháng 12/2025 hay trạng thái metadata của quá khứ. Những trường hợp đó được phân loại và giải thích, không tính là khớp.
- `gen-view --execute` chưa chạy trên DB thật: phiên làm việc này không có quyền chạy DDL trên Oracle production.
