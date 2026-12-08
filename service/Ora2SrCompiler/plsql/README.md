# Thủ tục gen view v2 — Oracle 204 (môi trường StarRocks)

Bản sửa ngày 18/11/2026, lấy gốc từ mã nguồn **đang deploy trên 204** cùng ngày. Bản gốc được lưu nguyên vẹn trong `backup_db_20261118/`.
Chỉ áp dụng cho 204. Môi trường SingleStore (Oracle .61) do dự án `Convert_logic_Orc_SS` quản lý riêng.

| File | Nội dung |
|---|---|
| `01_ENGINE_RUN_LOCK.sql` | Bảng `ENGINE_RUN_LOCK` và 2 thủ tục khoá/nhả, để hai phiên gen không ghi đè bảng làm việc của nhau |
| `02_FN_STANDARD_SELECT001.sql` | Thay alias `b.` chỉ khi đứng riêng; bản `_ORG` không còn biến `b.` thành `.` khi alias rỗng |
| `03_FN_ADD_ALIAS.sql` | Hết ORA-06502 với biểu thức dài; ghi log không còn commit giao dịch của bên gọi; không còn thay nhầm chuỗi con |
| `04_FN_GET_SELECT002.sql` | Bỏ bảng tạm dùng chung; dựng DDL trước rồi mới DROP; cột theo `COLUMN_ID`; thay tên view lặp đến khi ổn định |
| `05_PR_ENGINE_CALCMAP_VIEW001_NEW.sql` | Khoá; bỏ 27 lệnh debug (gồm `DBMS_OUTPUT` in CLOB, gây ORA-06502 khi SQL > 32.767 ký tự); sửa template `@@VAR@@`; sửa xoá chéo purpose |
| `06_PR_ENGINE_GENENGINECALCRUN001.sql` | Khoá; đọc SQL đầy đủ từ CLOB; chỉ xoá dòng chuyển đổi sau khi CREATE VIEW thành công; không còn nuốt lỗi |
| `07_PR_CONVERT_ORA_SS_002.sql` | Khoá; chỉ xoá dòng của view đang xử lý; báo lỗi ra ngoài (Java nhận biết được) |
| `08_VW_TBL_CONVERTED_SS001.sql` | Executor **chỉ** chạy SQL đã VERIFIED; bỏ đường lui về SQL regex SingleStore |
| `09_VW_TBL_CONVERTED_SS001_FRESHNESS.sql` | (19/11, **chưa deploy**) Chỉ đưa SQL StarRocks ra khi artifact mới hơn lần sinh view gần nhất. `GENENGINECALCRUN001` sinh lại view nhưng không compile lại artifact. Đi kèm lệnh `cli.py convert-view --pending executor --execute --cutover` |
| `10_ENGINE_GEN_QUEUE.sql` | (19/11, **chưa deploy**) Hàng đợi `ENGINE_GEN_REQUEST` và công tắc `ENGINE_SWITCH.VIEW_GENERATOR` (mặc định `PLSQL`, nên deploy chưa đổi hành vi). Khi bật `PYTHON`, UI chỉ ghi yêu cầu, `cli.py gen-worker` sinh view bằng Python. Xem `document/oracle_to_starrocks/PYTHON_VIEWGEN_20261119.md` |
| `11_PR_ENGINE_CALCMAP_VIEW001_NEW_V3.sql` | (19/11 14:02, **đã deploy**) Tra alias map với FIELD_SEQ NULL-an-toàn. Trước đây, các dòng JOIN thiếu FIELD_SEQ đều nhận alias B1. Sửa 149 purpose, không làm hỏng purpose nào; chi tiết ở PYTHON_VIEWGEN_20261119.md §3.1 |
| `deploy_plsql_v3.py` | Deploy 09/10 (dry-run mặc định, `--execute`, `--only 09\|10`, `--rollback --backup <thư mục>`). Script backup trước khi chạy, rồi kiểm tra USER_ERRORS và tập view còn SQL |
| `90_cleanup_candidates.sql` | Danh sách để duyệt (mọi lệnh đều đã comment): 130 đối tượng INVALID không còn ai dùng, cùng dữ liệu debug |
| `deploy_plsql_v2.py` | Triển khai: tự backup, chạy 01..07 (thêm 08 nếu truyền `--with-view`), kiểm tra `USER_ERRORS`; có `--rollback` |

## Thứ tự triển khai (bắt buộc)

1. **Compiler v2.1 trước.** Biên dịch và xác minh lại toàn bộ view active rồi ghi vào `SR_ARTIFACT`:
   `python -I ..\cli.py compile-batch --verify --save-db --cutover`
   Lệnh này đổi trạng thái các view đang chạy sai (hằng biến cũ, kiểu ngày sai...) sang FAILED/UNSUPPORTED kèm lý do.
2. **Dry-run:** `python -I deploy_plsql_v2.py`. Lệnh này chỉ in kế hoạch, không thực thi gì.
3. **01..07:** `python -I deploy_plsql_v2.py --execute`. Script tự backup sang `backup_db_<thời điểm>`, sau đó compile và in trạng thái.
4. **Kiểm thử một purpose thật:** chọn một purpose có `@@VAR@@`, chạy `PR_ENGINE_CALCMAP_VIEW001_NEW` và `PR_ENGINE_GENENGINECALCRUN001`.
   - So `ALLTB_CODE2VARCHAR001.MYVALUE` trước và sau: phải giống hệt.
   - So `ALLTB_CODE2VARCHAR001_ORG.MYVALUE`: chỉ được khác ở chỗ giờ còn giữ `@@VAR@@`.
5. **08:** `python -I deploy_plsql_v2.py --execute --with-view`. Chỉ làm sau bước 1. Từ thời điểm này, view nào chưa VERIFIED sẽ **dừng chạy và báo lỗi** chứ không còn chạy bằng SQL regex.
6. **Rollback** (nếu cần): `python -I deploy_plsql_v2.py --rollback --execute`.

## Trạng thái

- 01–07 đã deploy lúc 08:07 ngày 19/11/2026; 08 deploy lúc 08:43 (backup trong `backup_db_20261119_080707/` và `backup_db_20261119_084313/`).
- Từ 19/11, trên StarRocks bước convert chạy hoàn toàn bằng Python (`cli.py convert-view`, file `convert.py`).
  Java không còn gọi `PR_CONVERT_ORA_SS_002` và `PR_ENGINE_GENTABLE_LAKEDYN001_PARAM`; cần rebuild jar để có hiệu lực.
  Các thủ tục này chỉ còn được `PR_ENGINE_GENENGINECALCRUN001` gọi (tạo dòng TBL_CONVERTED_SS001 chứa SQL regex, StarRocks không chạy).
  Chúng chỉ được bỏ hẳn khi bộ sinh view cũng chuyển sang Python.
