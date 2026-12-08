# Kiến trúc mới: sinh view → convert → nạp StarRocks (19/11/2026)

Tài liệu mô tả luồng **đang chạy sau ngày 19/11/2026** trên môi trường Oracle 204 + StarRocks, để đối chiếu và duyệt.
Chi tiết kỹ thuật từng phần nằm trong [PYTHON_VIEWGEN_20261119.md](PYTHON_VIEWGEN_20261119.md) và [CONVERT_PYTHON_20261119.md](CONVERT_PYTHON_20261119.md).

## 1. Thành phần và trách nhiệm

| Thành phần | Vai trò | Ghi chú |
|---|---|---|
| **Oracle 204** (`C##DATADMIN`) | Kho metadata: calcmap, registry, mã SQL, view Oracle (dùng để lấy cấu trúc cột), log, khoá điều phối | Không còn là nơi chuyển đổi SQL. Các view Oracle trỏ vào bảng placeholder TBENGEN rỗng: chỉ để có cột, không chứa dữ liệu |
| **Python engine** `service/Ora2SrCompiler` | **Toàn bộ logic**: sinh SQL view (`viewgen.py`), tạo view Oracle (`viewcreate.py`), dịch Oracle → StarRocks và kiểm định (`compiler.py`, `verifier.py`), ghi metadata convert (`convert.py`), nạp dữ liệu (`executor.py`), chạy hàng loạt (`fullrun.py`), CLI (`cli.py`) | Chạy bằng venv `service/PubSubLineage/venv313`; cấu hình `ora2sr.ini` |
| **Java app** `C:\app_datagov\java` | UI/CRUD, nhận yêu cầu từ UI qua Redis, executor theo lịch (`StateInsertData`) cho các view trong `TBL_DS_PURPOSE_CODE` | Gọi Python qua `ProcessBuilder`; không còn gọi thủ tục convert PL/SQL trên nhánh StarRocks (sau khi thay jar) |
| **StarRocks** `vnptraw_daily` | Engine thực thi duy nhất: bảng nguồn và bảng kết quả `TBENGEN_*` | SQL được chạy **chỉ** khi là artifact VERIFIED + cutover |
| PL/SQL còn lại | Công cụ dự phòng (công tắc `PLSQL`), các hàm phụ trợ, `PR_INSERT_LISTTREE_VIEW_ONE` (cây lineage cho UI) | Bộ chuyển đổi regex 2.300 dòng không còn nằm trên đường chạy StarRocks |

## 2. Sơ đồ tổng quát

```
 UI (cấu hình calcmap)                                    UI (bật view / sửa biến)          UI / lịch (nạp dữ liệu)
        │                                                          │                                 │
        ▼                                                          ▼                                 ▼
 PARATB_ENGINE_CALCMAP001                             Java processConvertViewsToSS          Java StateInsertData
        │  menu "Gen" (PR_MENURULE_GENENGINECALC002)            │  (VIEW_STATUS='Y')          (view trong TBL_DS_PURPOSE_CODE)
        ▼                                                          │                                 │
 PR_GENVIEWCODE_JOB001 ── ENGINE_SWITCH.VIEW_GENERATOR ──┐          │                                 │ 1. convert-view --only-stale
        │ 'PLSQL' (mặc định)            'PYTHON'          │          │                                 │    (artifact cũ hơn lần sinh view)
        ▼                                 ▼               │          ▼                                 ▼
 job PL/SQL (dự phòng)          ENGINE_GEN_REQUEST        │   python cli.py convert-view      VW_TBL_CONVERTED_SS001
 CALCMAP_VIEW001_NEW +                  │                  │          │                         (chỉ SR_ARTIFACT VERIFIED+cutover,
 GENENGINECALCRUN001                    ▼                  │          │                          mới hơn lần sinh view thành công)
                              python cli.py gen-worker     │          │                                 │
                                        │                  │          │                                 ▼
                                        ▼                  │          │                       StarRocks: CTAS <TBENGEN>__STG
                     viewgen.py: SQL text (+ template @@VAR@@)          │                                 + ALTER TABLE SWAP
                     viewcreate.py: CREATE VIEW Oracle, registry 'Y'    │                                 │
                                        │                               │                                 ▼
                                        └──────────────► convert-view ◄─┘                       log: TBL_INSERT_COUNT_LOG(+_HIST),
                                                         (compile + G1 Oracle + G2 StarRocks)   TBL_SUCCESS_SQL_LOG, IS_TABLE
                                                         → SR_ARTIFACT, TBL_CONVERTED_SS001
```

## 3. Các luồng chi tiết

### 3.1 Sinh view (khi người dùng bấm "Gen" trên UI)

1. Menu UI gọi `PR_MENURULE_GENENGINECALC002`. Thủ tục này gọi `PR_GENVIEWCODE_JOB001(purpose)` (bản mới, deploy 19/11).
2. Thủ tục đọc `ENGINE_SWITCH.VIEW_GENERATOR`:
   - `PLSQL` (giá trị hiện tại): dựng cây và tạo job PL/SQL như trước. Dự phòng, không đổi hành vi.
   - `PYTHON`: chỉ ghi một dòng `ENGINE_GEN_REQUEST (PURPOSE_CODE, STATUS='NEW')` rồi trả về.
3. `python -I cli.py gen-worker` lấy yêu cầu `NEW`. Các yêu cầu trùng purpose được gộp thành một lần chạy. Rồi lần lượt:
   1. **Text** (`viewgen.py`): sinh SQL view và template `@@VAR@@` từ calcmap. Ghi `PARGEN_TREE_ENGINE_CALC_MAP000ORG`, `LOG_ALIAS_MAP`, `LOG_ROOT_TABLE`, registry `'O'`, `ALLTB_CODE2CLOB`, `ALLTB_CODE2VARCHAR001`, `ALLTB_CODE2VARCHAR001_ORG`. Tất cả trong **một transaction**.
   2. **Tạo view Oracle** (`viewcreate.py`): thay tên view con bằng placeholder TBENGEN rồi chạy `CREATE OR REPLACE VIEW`. Sau đó cập nhật `TBL_CHECKMD_VIEW_OLD/NEW`, `FLAG_CHANGE_COL`, registry `'Y'` hoặc `'ERROR:...'`, `ALLTB_CODE2VARCHAR001_SS`, `ALLTB_DEF_ALLTABLES001`.
      - **Dựng lại placeholder của view con** (`rebuild_placeholder`, khác PL/SQL có chủ đích): PL/SQL `DROP` placeholder rồi mới `CREATE`. Nếu `CREATE` lỗi (ORA-01723 cột độ dài 0, ORA-00902 kiểu `UNDEFINED` của view con INVALID) thì placeholder mất hẳn, và mọi view cha sau đó lỗi ORA-00942. Bản Python dựng bảng mới dưới tên tạm `<TBENGEN>_N`, chỉ khi tạo xong mới xoá bảng cũ và đổi tên. Kiểu cột được làm sạch (độ dài 0 → 1, `UNDEFINED` → `VARCHAR2(4000)`). View con INVALID được `ALTER VIEW … COMPILE` trước; nếu vẫn `UNDEFINED` thì giữ placeholder cũ.
      - Placeholder của chính view vừa tạo cũng theo cách đó (CTAS `WHERE 1=0` vào `_TMP`, rồi đổi tên, có thử lại).
   3. **Convert** cho từng view tạo thành công (mục 3.2).
   4. Ghi `ENGINE_GEN_REQUEST.STATUS = DONE` hoặc `FAILED`, kèm `RESULT` (JSON).
4. Khoá: lease `CALCMAP_GEN` và `VIEW_CREATE` trong `ENGINE_RUN_LOCK`. Đây là cùng các dòng khoá bộ sinh PL/SQL dùng, nên hai bộ sinh không chạy chồng lên nhau.

### 3.2 Convert sang StarRocks (`cli.py convert-view`)

Được gọi ở ba chỗ: sau khi sinh view (gen-worker / fullrun), khi người dùng bật view (Java `processConvertViewsToSS`), và khi biến động đổi giá trị (Java `SyncParTbStaticAllCodeOraToSS`, gộp cả lô vào một tiến trình).

1. **Cổng kiểm tra:** view phải có trong calcmap, có đúng 1 purpose, có registry với `VIEW_STATUS = 'Y'`, và không có artifact viết tay.
2. **Cấp tên TBENGEN** trong `PARGENTB_TABLE_LISTDYN001` (port của `PR_ENGINE_MAPTABLEDYN001_PARAM`).
3. **Dịch SQL** (`compiler.py`): ưu tiên template `@@VAR@@`, gán giá trị biến hiện tại đã đối chiếu giữa Oracle và lake. Tham chiếu tới view con được đổi thành `vnptraw_daily.TBENGEN_*`.
4. **Kiểm định:**
   - **G1**: Oracle parse SQL nguồn và lấy hợp đồng cột (tên, nhóm kiểu).
   - **G2**: StarRocks `SELECT * FROM (...) LIMIT 0` phải đúng tên và nhóm kiểu từng cột.
   - Kết quả là `VERIFIED`; nếu không thì `FAILED`, `UNSUPPORTED` hoặc `COMPILED` kèm mã lý do.
5. **Ghi trong một transaction** dưới lease `CONVERT_SS`: `SR_ARTIFACT` (phiên bản mới; `CUTOVER_FLAG = 'Y'` chỉ khi VERIFIED; artifact cũ bị gỡ active) và dòng `TBL_CONVERTED_SS001`.
6. Job cây lineage cho UI (`JOBGENTREE_<view>`) chỉ tạo khi convert từng view lẻ; lượt chạy hàng loạt không tạo.

### 3.3 Nạp dữ liệu vào StarRocks

- **Executor Java** (`StateInsertData`, view thuộc `TBL_DS_PURPOSE_CODE`):
  1. Gọi `convert-view --only-stale` cho các view trong lô: compile lại view nào có artifact cũ hơn lần sinh thành công gần nhất. Nếu không có view nào như vậy thì mất khoảng 0,8 giây.
  2. Đọc `VW_TBL_CONVERTED_SS001`.
  3. Với mỗi view theo thứ tự phụ thuộc: chạy `CTAS <bảng>__STG`, rồi `ALTER TABLE <bảng> SWAP WITH <bảng>__STG`. Bảng đích không bao giờ trống giữa chừng.
  4. Ghi log. View cha bị bỏ qua nếu view con lỗi.
- **Executor Python** (`executor.py`): cùng các bước và cùng các bảng log như trên, dùng cho những view nằm ngoài `TBL_DS_PURPOSE_CODE` (lượt chạy toàn bộ).
- **Chốt chặn** `VW_TBL_CONVERTED_SS001` (deploy 19/11): chỉ đưa SQL ra khi đủ cả ba điều kiện sau. Thiếu một điều kiện thì SQL bị ẩn và executor báo lỗi, chứ không chạy SQL sai.
  - artifact `IS_ACTIVE = 'Y'`, `STATUS = 'VERIFIED'`, `CUTOVER_FLAG = 'Y'`;
  - SQL dài ≤ 32.000;
  - artifact được tạo sau lần sinh view **thành công** gần nhất. Lần sinh thất bại giữ nguyên view Oracle cũ, nên artifact cũ vẫn dùng được.

### 3.4 Chạy lại toàn bộ (bảo trì) — `fullrun.py`

| Pha | Nội dung |
|---|---|
| A | Cấp tên TBENGEN cho mọi purpose (một luồng) |
| B | Sinh view theo tầng phụ thuộc (tầng 1 → 43), các purpose cùng tầng chạy song song. Giữ lease sinh view suốt pha. Mỗi placeholder TBENGEN chỉ dựng lại một lần |
| C | Theo từng tầng: convert rồi nạp SR, song song. Phần ghi convert chạy tuần tự dưới `CONVERT_SS`. Làm mới catalog cột SR sau mỗi tầng |
| D | Chạy lại, một luồng và không có DDL đồng thời, các view chưa đạt VERIFIED hoặc chưa nạp được |

Trạng thái lưu trong `state.json` và `events.jsonl`, nên có thể chạy tiếp từ chỗ dừng.

Sau mỗi tầng của pha B, **chốt kiểm placeholder** (`placeholder_guard.py`) so danh sách bảng TBENGEN với bản backup trước lượt chạy (36.460 placeholder). Bảng nào mất thì được dựng lại: ưu tiên đổi tên bảng tạm còn sót, sau đó từ cột của view gốc nếu view VALID, cuối cùng từ cấu trúc trong backup. Bảng tạm `_N` / `_TMP` sót lại thì bị xoá.

Công cụ đi kèm:

| Lệnh | Việc |
|---|---|
| `python -I placeholder_guard.py [--execute]` | Kiểm tra / khôi phục placeholder TBENGEN (mặc định chỉ in kế hoạch) |
| `python -I fullrun_reset.py <state> --skipped --gen-errors --crash [--execute]` | Dựng lại `state.json` từ `events.jsonl`, rồi đưa các purpose đã chọn (và view của chúng) về "chưa chạy" để lượt sau làm lại |
| `python -I fullrun_verify.py <state> --since "<giờ>"` | Đối chiếu kết quả với Oracle/SR |
| `python -I fullrun_errors.py <state> <backup>` | Phân loại lỗi sinh view: lỗi có sẵn từ trước hay do lượt chạy gây ra |
| `python -I fullrun_revert_failed.py <state> [--execute]` | View sinh lại **thất bại** mà trước lượt chạy đang `'Y'` và view Oracle cũ vẫn VALID: trả lại bản sinh tốt gần nhất (registry, `ALLTB_CODE2CLOB`, `ALLTB_CODE2VARCHAR001`, `_ORG`, log của purpose) từ backup. Lưu dòng hiện tại trước khi ghi |
| `python -I fullrun_rootcause.py <state>` | Với mỗi view chưa đạt: lần theo view con tới **view gốc** gây lỗi và phân loại nguyên nhân (biến động, cột bị bỏ, lỗi SQL, lệch kiểu SR...) |

Vì sao cần `fullrun_revert_failed`: khi `CREATE VIEW` lỗi, bộ sinh (PL/SQL lẫn Python) đã kịp ghi text mới và đặt registry `'ERROR:...'`, còn view Oracle giữ nguyên bản cũ. Với người dùng bấm "Gen" thì đó là phản hồi đúng (họ vừa sửa calcmap). Trong lượt bảo trì không ai sửa calcmap: lỗi đến từ metadata đã trôi kể từ lần sinh trước (biến bị xoá, bảng gốc đổi cấu trúc), nên view không được phép mất trạng thái `'Y'`.

## 4. Bảng và khoá

| Đối tượng | Ai ghi | Ai đọc |
|---|---|---|
| `PARATB_ENGINE_CALCMAP001` | UI | viewgen, convert (đồ thị phụ thuộc) |
| `PARGEN_AUTO_VIEW_REGISTRY001` | viewcreate (`O` → `Y`/`ERROR`), executor (`FLAG_CHANGE_COL`) | convert (cổng), chốt chặn 09, UI |
| `ALLTB_CODE2CLOB` / `ALLTB_CODE2VARCHAR001` / `_ORG` / `_SS` | viewgen / viewcreate | viewcreate (CREATE VIEW), compiler (template `@@VAR@@`), UI |
| `PARGENTB_TABLE_LISTDYN001` | convert (cấp TBENGEN) | compiler (đổi tên view con), viewcreate (placeholder) |
| `SR_ARTIFACT`, `SR_VERIFY_RESULT` | convert | `VW_TBL_CONVERTED_SS001`, `--only-stale`, kiểm toán |
| `TBL_CONVERTED_SS001` | convert (tên bảng, MYLEVEL, SQL hiển thị), executor (`IS_TABLE`) | `VW_TBL_CONVERTED_SS001`, UI |
| `TBL_INSERT_COUNT_LOG(_HIST)`, SR `TBL_SUCCESS_SQL_LOG` | executor | UI |
| `ENGINE_SWITCH`, `ENGINE_GEN_REQUEST` | DBA / UI (qua thủ tục) | gen-worker |
| `ENGINE_RUN_LOCK` (`CALCMAP_GEN`, `VIEW_CREATE`, `CONVERT_SS`) | cả PL/SQL lẫn Python | cả hai: lease theo SID, hết hạn sau 120 phút; Python giải phóng lease của session đã chết |

## 5. Vận hành

```
cd C:\app_datagov\service\Ora2SrCompiler
python -I cli.py gen-diff --out kq.json                 # kiểm tra định kỳ: bộ sinh Python vs output đang lưu (chỉ đọc)
python -I cli.py gen-view <PURPOSE>                      # dry-run một purpose (sinh + Oracle parse, không ghi)
python -I cli.py gen-view <PURPOSE> --execute            # sinh + tạo view + convert một purpose
python -I cli.py convert-view <VIEW> --execute --cutover # convert một view
python -I cli.py convert-view --pending executor --execute --cutover   # quét các view có artifact cũ
python -I cli.py gen-worker                              # worker hàng đợi UI (chạy thường trực)
python -I fullrun.py --state <thư mục>                   # chạy lại toàn bộ (bảo trì)
```

Python dùng venv `C:\app_datagov\service\PubSubLineage\venv313\Scripts\python.exe`.

## 6. Các thay đổi đã áp dụng trên production ngày 19/11

| Giờ | Thay đổi | Rollback |
|---|---|---|
| 08:07 / 08:43 | PL/SQL v2 01–08 (người khác deploy) | `plsql/backup_db_20261119_080707`, `_084313` |
| 10:39 | Chạy thử `convert-view --execute` trên 1 view | Trạng thái trước/sau trong `plsql/backup_db_20261119_convert_exec` |
| 13:4x | Backup toàn bộ trước khi chạy hàng loạt (22 bảng, 31,7 MB) | `C:\app_datagov\backup\fullrun_20261119` (`fullrun_backup.py`) |
| 13:42 | 09 (chốt chặn artifact cũ) + 10 (hàng đợi, công tắc = `PLSQL`) | `plsql/backup_db_20261119_134237` |
| 13:45 | Chạy thử đầu-cuối 1 purpose (`9610_T1_NH_THANG_COE_V1`): view Oracle sinh lại giống hệt từng byte, VERIFIED, nạp SR thành công | |
| 14:02 | 11 (sửa alias NULL FIELD_SEQ trong `PR_ENGINE_CALCMAP_VIEW001_NEW`) | `plsql/backup_db_20261119_140235` |
| 14:05 – 14:12 | `fullrun.py --phases BC,D` (lượt 6), dừng chủ động ở tầng 3 khi phát hiện 23 placeholder bị mất do cách dựng DROP-rồi-CREATE | Bảng Oracle: từ backup 13:4x; bảng SR TBENGEN là dữ liệu dẫn xuất, nạp lại được |
| 14:17 | Khôi phục 23 placeholder bị mất (cấu trúc từ backup, vì view gốc đều INVALID từ trước lượt chạy) và xoá 1 bảng `_TMP` sót lại | Các bảng này rỗng; chạy lại `placeholder_guard.py` |
| 14:18 | Sửa `viewcreate.py` (dựng placeholder an toàn), gắn chốt kiểm placeholder vào `fullrun.py`; reset 388 purpose (341 lỗi sinh view, 47 bị bỏ qua vì phiên mồ côi) | `state.json.20261119_141836.bak` |
| 14:19 – 15:01 | `fullrun.py --phases BC,D` (lượt 7): sinh lại, convert, nạp toàn bộ 43 tầng + pha D | như trên |
| 14:55 – 15:00 | Sửa compiler (`catalog.py`, biến động): (1) giữ **kiểu** của dạng đóng băng: biến mà `PARTB_STATIC_ALLCODES` là số nhưng biểu thức `_PRO` trả chuỗi chữ số được gắn `TO_NUMBER(...)` (6 biến, ví dụ `@@COE_CD7_NGAY@@`, `@@COE_SPUT_PTM_V_NGAY@@`); (2) định dạng MySQL có chữ số (`'%Y%m01'`) dịch sang Oracle phải đặt chữ số trong ngoặc kép (`'YYYYMM"01"'`), nhờ đó `@@COE_CD7_KYHOADON@@` được gắn | file trước sửa: git |
| 15:02 | `fullrun_revert_failed.py`: trả lại bản sinh tốt gần nhất cho 198 view sinh lại thất bại | `fullrun_20261119_state\revert_20261119_150218\current_rows.jsonl.gz` |
| 15:05 → | `fullrun.py --phases C,D` (lượt 8, thư mục `fullrun_20261119_final`): convert + nạp lại toàn bộ 7.251 view bằng compiler đã sửa | bảng SR TBENGEN: dữ liệu dẫn xuất |

## 7. Việc còn lại cần người có quyền thực hiện

1. **Kill 3 phiên mồ côi** (SID 12, 372, 1719). Đây là các lần parse G1 bị treo từ tối 18/11, tiến trình Python đã mất nhưng phiên vẫn ACTIVE. Chúng giữ library-cache lock trên 143 đối tượng, nên các purpose đụng tới những đối tượng đó bị đánh dấu `SKIPPED_ORPHAN_LOCK` trong lượt chạy:
   ```sql
   SELECT SID, SERIAL# FROM V$SESSION WHERE SID IN (12, 372, 1719) AND PROGRAM LIKE '%python%';
   ALTER SYSTEM KILL SESSION '<sid>,<serial#>' IMMEDIATE;   -- cho từng dòng
   ```
   Sau đó chạy lại các purpose bị bỏ qua (danh sách ở báo cáo kết quả).
2. **Thay jar và restart ứng dụng Java** (CONVERT_PYTHON_20261119.md §7). Trước bước này, ứng dụng vẫn gọi chuỗi convert PL/SQL khi người dùng bật view. Chuỗi đó vẫn an toàn nhờ chốt chặn 09, nhưng không tự compile lại artifact.
3. **Bật bộ sinh Python cho UI**:
   1. Chạy `gen-worker` thường trực (Task Scheduler, "At startup", tài khoản dịch vụ, restart khi lỗi).
   2. `UPDATE ENGINE_SWITCH SET SWITCH_VALUE = 'PYTHON' WHERE SWITCH_NAME = 'VIEW_GENERATOR'; COMMIT;`
   3. Quay về PL/SQL: đặt lại `'PLSQL'`.
4. **Khoá menu 001** (`PR_MENURULE_GENENGINECALC001` → bộ sinh cũ `PR_ENGINE_CALCMAP_VIEW001`): bộ sinh này ghi đè SQL theo định dạng cũ và không ghi template ORG.
5. **Làm mới cây lineage cho UI** (`TBL_GETALL_TREE`). Lượt chạy hàng loạt không tạo job cây, vì mỗi job mất khoảng 70 giây. Nên chạy dần `PR_INSERT_LISTTREE_VIEW_ONE` cho các view gốc cuối cùng, ngoài giờ cao điểm.
