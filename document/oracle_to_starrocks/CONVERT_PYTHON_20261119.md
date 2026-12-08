# Chuyển bước convert view sang Python (môi trường StarRocks)

Ngày 19/11/2026. Phạm vi: Oracle 204 làm metadata, StarRocks 4.1.8 làm engine. Môi trường SingleStore không đổi.

## 1. Tóm tắt

Trên StarRocks, bước convert không còn chạy bằng PL/SQL nữa. Lệnh `cli.py convert-view` (module `service/Ora2SrCompiler/convert.py`) thay toàn bộ chuỗi:

```
PR_CONVERT_ORA_SS_002
  ├─ PR_ENGINE_GENTREEDYN001 ─ PR_ENGINE_MAPTABLEDYN001_PARAM   (cấp TBENGEN)
  │                          ├─ xoá + ghi lại TOÀN BỘ PARGEN_ENGINE_DYNVIEWTABLE001 (37k dòng calcmap) cho mỗi view
  │                          └─ job JOBGENTREE_<view>          (cây lineage cho UI)
  ├─ TBL_FINAL_SQL_TREE (bảng làm việc dùng chung)
  └─ PR_CONVERT_SS001  (2.300 dòng regex Oracle→SingleStore, DELETE + INSERT TBL_CONVERTED_SS001)
PR_ENGINE_GENTABLE_LAKEDYN001_PARAM  (TBL_CONVERTED_SS001_FINAL_002)
```

Trên StarRocks, SQL regex do chuỗi này sinh ra **không bao giờ được chạy**: `VW_TBL_CONVERTED_SS001` chỉ lấy SQL từ `SR_ARTIFACT` (VERIFIED + cutover).
Chuỗi PL/SQL vẫn được giữ chỉ vì nó ghi dòng metadata. Nhưng chỉ cần nó lỗi là Java coi cả lần convert là hỏng, kể cả khi compiler đã VERIFIED.

`convert-view` chỉ làm những việc mà executor và UI thực sự đọc. Tất cả trong **một transaction**, giữ lease lock `CONVERT_SS`:

| Bước | Thay cho | Ghi vào |
|---|---|---|
| 1. Cấp tên TBENGEN cho TABLE_FROM / TABLE_TO / DESTINATION_VIEW chưa có | `PR_ENGINE_MAPTABLEDYN001_PARAM` | `PARGENTB_TABLE_LISTDYN001` |
| 2. Compile + G1 (Oracle parse) + G2 (StarRocks, hợp đồng kiểu cột) | regex `PR_CONVERT_SS001` | `SR_ARTIFACT`, `SR_VERIFY_RESULT` |
| 3. Dòng metadata của view | `PR_CONVERT_SS001` (phần INSERT) | `TBL_CONVERTED_SS001` |
| 4. Job cây lineage cho UI | `PR_ENGINE_GENTREEDYN001` (phần job) | job `JOBGENTREE_<view>` → `PR_INSERT_LISTTREE_VIEW_ONE` (giữ nguyên) |

## 2. Khác biệt có chủ đích so với PL/SQL

- SR_ARTIFACT và TBL_CONVERTED_SS001 được commit cùng lúc. Bản PL/SQL commit lệnh DELETE trước, nên nếu lỗi giữa chừng thì view mất dòng.
- **MYLEVEL** = chiều cao của view trong đồ thị calcmap (1 = chỉ dựng từ bảng gốc). Bản cũ dùng bộ đếm vòng lặp của GENTREEDYN, giá trị 1–3 không có ý nghĩa. Cột này chỉ dùng để sắp xếp và hiển thị.
- **PRIORITY** được giữ khi convert lại. Bản cũ dùng DELETE + INSERT nên mất giá trị màn hình ưu tiên đã đặt. Các cột IS_PROCESSED / IS_TABLE / FLAG_* vẫn reset như cũ.
- Tên TBENGEN so khớp theo `UPPER(TRIM())`, để `' VW_X'` và `'VW_X'` không bị cấp hai bảng khác nhau.
- Các trường hợp bản cũ bỏ qua im lặng giờ được báo kèm mã lý do:
  - `DOUBLE_PURPOSE`: view có 2 purpose;
  - `NOT_IN_REGISTRY`: không có dòng registry;
  - `VIEW_STATUS_NOT_Y`: VIEW_STATUS khác 'Y';
  - `SOURCE_NOT_FOUND`: không có SQL nguồn;
  - `MANUAL_ARTIFACT_ACTIVE`: đang có artifact viết tay, cần `--force` mới thay.
- Lệnh không còn ghi `PARGENTB_CALC_TREEDYN001`, `PARGEN_ENGINE_DYNVIEWTABLE001`, `TBL_FINAL_SQL_TREE`, `TBL_CONVERTED_SS001_FINAL_002`. Các bảng này chỉ có các thủ tục convert cũ đọc.
- Khi Java kill tiến trình Python do quá thời gian, lease của session đã chết được giải phóng ngay ở lần chạy sau (kiểm tra `V$SESSION`), không phải chờ hết 120 phút.

## 3. Đối chiếu với dữ liệu thật (chỉ đọc)

| Kiểm tra | Kết quả |
|---|---|
| Lập kế hoạch metadata cho 7.075 view đang có trong TBL_CONVERTED_SS001 (`--skip-compile --any-status`) | NAME_TABLE và CREATE_TABLE_SQL **khớp 100%**. Trong 4.179 chỗ lệch CREATED_VIEW_DATE, 4.161 chỉ khác phần lẻ dưới 1 giây, 18 là view đã sinh lại sau lần convert cuối. Có 1 tên TBENGEN mới cần cấp. |
| Bị chặn | 22 view: 18 `NOT_IN_REGISTRY`, 1 `DOUBLE_PURPOSE` (purpose chỉ khác chữ hoa/thường), 3 view tên có `Đ` (đã sửa regex, không còn bị chặn). PL/SQL cũng loại đúng các view này. |
| Convert đầy đủ (compile + G1 + G2) cho 40 view thuộc phạm vi executor | 39/40 có cùng trạng thái và lý do với SR_ARTIFACT của batch 08:35. View còn lại lệch do BOM trong file danh sách (đã sửa). |
| Unit test | `tests/test_convert.py` 33/33, `tests/test_rules.py` 87/87 |
| Java | `ExecuteSqlTree001`, `ExecuteSqlTree002`, `SyncParTbStaticAllCodeOraToSS`, `StateInsertData`, `ClsJavaJdbc` biên dịch được bằng javac 17 với jar hiện tại |

## 4. Lỗ hổng phát hiện thêm: artifact cũ sau khi sinh lại view

`PR_ENGINE_GENENGINECALCRUN001` sinh lại view Oracle, đặt `VIEW_STATUS='Y'` rồi gọi chuỗi convert PL/SQL, nhưng **không compile lại SR_ARTIFACT**.
Vì vậy executor StarRocks sẽ tiếp tục chạy SQL đã compile từ phiên bản trước của view. Tháng 11 có 25–150 lần sinh lại mỗi ngày.
Hôm nay số artifact bị cũ là 0, vì batch 08:35 vừa quét hết.

Hai lớp chặn:

1. **Java (đã sửa, cần rebuild jar):** trước mỗi lượt chạy, `StateInsertData.processInsertData` gọi `convert-view --only-stale`.
   Lệnh này compile lại những view trong lô có artifact cũ hơn `MAX(PARGEN_AUTO_VIEW_REGISTRY001.MYTIME)`. Nếu không có view nào như vậy thì mất 0,8 giây.
   View compile lại không VERIFIED sẽ bị gỡ artifact cũ và báo lỗi, chứ không chạy SQL cũ.
2. **View (chưa deploy):** `plsql/09_VW_TBL_CONVERTED_SS001_FRESHNESS.sql` chỉ đưa SQL ra khi artifact mới hơn lần sinh view. Lớp này phòng cho mọi đường chạy khác ngoài `processInsertData`.

Có thể chạy quét thủ công: `cli.py convert-view --pending executor --execute --cutover`.

## 5. Cách dùng

```
# dry-run (mặc định): tính toàn bộ kể cả G1/G2, in dòng sẽ ghi và chênh lệch so với dòng hiện có
python -I cli.py convert-view VW_A VW_B
python -I cli.py convert-view --views-file views.txt --skip-compile --any-status --result-file plan.json

# ghi thật (Java gọi đúng lệnh này khi một view được đặt VIEW_STATUS = 'Y')
python -I cli.py convert-view VW_A --execute --cutover

# sau khi đổi biến động: một tiến trình cho cả lô (SyncParTbStaticAllCodeOraToSS)
python -I cli.py convert-view --views-file f --execute --cutover --no-ui-tree --result-file r.json
```

Mã thoát: 0 = mọi view VERIFIED; 2 = có view chưa VERIFIED hoặc bị chặn; 1 = lỗi.

## 6. Trạng thái và việc cần duyệt

| Việc | Trạng thái |
|---|---|
| `convert.py`, `cli.py convert-view`, test | Xong |
| Chạy `--execute` trên 1 view thật (`VW_COE_PROCEDURE_SL_BRTT_TAMNGUNG_YC_TTHTKH_LK_T1_COE_TB2_FINAL`, 19/11 10:39) | **Xong.** SR_ARTIFACT v7 VERIFIED + cutover, SQL giống hệt v6 (cùng hash), G1/G2 PASS, dòng TBL_CONVERTED_SS001 thay mới, job cây UI đã chạy, lock đã nhả, không view nào có 2 artifact active. Trạng thái trước/sau lưu trong `plsql/backup_db_20261119_convert_exec/` |
| Jar mới | **Đã build**: `datagov/target/datagov-2.0.0-jar-with-dependencies.20261119-ora2sr.jar` (jar production + 5 class + ParamJdbc.properties; đúng 6 entry khác). Smoke test cầu nối Java→Python đạt. Chưa thay vào `C:\app_datagov\java` vì phải restart ứng dụng (xem §7) |
| `09_VW_TBL_CONVERTED_SS001_FRESHNESS.sql` | **Chưa deploy**: lệnh DDL bị chặn bởi quyền của phiên làm việc. Dùng `plsql/deploy_plsql_v3.py --execute --only 09` |

Ghi chú về cây UI: `PR_INSERT_LISTTREE_VIEW_ONE` (luồng cũ và mới gọi giống nhau) xoá cây có `FINAL_VIEW_NAME` = chính view, rồi ghi lại cây dưới view gốc cuối cùng của nó. View gốc được chọn bằng `FETCH FIRST 1 ROW`, nên với view có nhiều cha thì lựa chọn không cố định. Sau lần chạy thử, cây của view thử nằm dưới `VW_COE_KPI_GHTT_BM9_NAM`; cây đầy đủ của chính nó nằm trong `TBL_GETALL_TREE_ALL`.

## 7. Thay jar (cần restart ứng dụng)

Jar đang chạy trên production (build 18/11 21:01) **chưa có** sửa lỗi Java nào của các ngày 18/11 và 19/11. Nó vẫn gọi chuỗi convert PL/SQL và bản `invokeAstCompilerForView` cũ. Restart sẽ cắt ngang các lượt executor đang chạy, nên cần chọn lúc rảnh:

```
copy C:\app_datagov\java\datagov-2.0.0-jar-with-dependencies.jar C:\app_datagov\java\datagov-2.0.0-jar-with-dependencies_20261118.jar
copy C:\app_datagov\datagov\target\datagov-2.0.0-jar-with-dependencies.20261119-ora2sr.jar C:\app_datagov\java\datagov-2.0.0-jar-with-dependencies.jar
C:\app_datagov\java\runGui.bat        (dừng vnpt.coe.bigdata.Application và mở lại trong cửa sổ mới)
```

Rollback: chép lại file `_20261118.jar` rồi chạy `runGui.bat`.

Jar mới **không** gồm các thay đổi chưa review của người khác trong `DatasetImportToLakeService` và `ProcessSyncTableData` (sửa lúc 20:34 ngày 18/11, sau khi jar production được build).

## 7. Bước tiếp theo: bộ sinh view sang Python

Sau thay đổi này, PL/SQL trên StarRocks chỉ còn ở **bước sinh view**:

- `PR_ENGINE_CALCMAP_VIEW001_NEW`: 1.849 dòng; ghép SELECT/JOIN/GROUP BY/UNION từ calcmap, map alias, kiểm tra trùng cột.
- `PR_ENGINE_GENENGINECALCRUN001`: 323 dòng; chạy CREATE VIEW trên Oracle, so cột cũ/mới, cập nhật registry.

Hai thủ tục này dùng thêm 6 hàm (`FN_GET_SELECT002`, `FN_STANDARD_SELECT001(_ORG)`, `FN_ADD_ALIAS`, `FN_GET_ALIAS_NEW`, `FN_GET_ROOTTBL`, `FN_PARAM_JOIN`), 5 view và 3 thủ tục ghi CLOB/registry.
`GENENGINECALCRUN001` vẫn gọi `PR_CONVERT_ORA_SS_002`. Lệnh gọi này vô hại trên StarRocks nhưng tốn tài nguyên; nó sẽ được bỏ khi bộ sinh view chạy bằng Python.

Cách làm đề xuất:

1. `viewgen.py` sinh **template có `@@VAR@@`** cho một purpose, chỉ chạy trong bộ nhớ.
2. Harness `viewgen diff --all` so với `ALLTB_CODE2VARCHAR001_ORG` (và `ALLTB_CODE2VARCHAR001` sau khi gán biến) cho toàn bộ 7.252 purpose. Đạt 100% khớp, hoặc mọi chỗ lệch đều có giải thích, thì mới chuyển.
3. Bước ghi (CREATE VIEW Oracle, registry, CHECKMD) chuyển sau cùng. Sinh xong thì gọi thẳng `convert-view`; khi đó lỗ hổng ở mục 4 cũng hết từ gốc.
