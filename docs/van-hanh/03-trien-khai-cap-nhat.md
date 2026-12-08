# 03 · Triển khai và cập nhật

## 1. Nguyên tắc chung

1. **Thử trên staging trước** với mọi thay đổi giao diện, Node, Java (mục 7). Staging dùng chung Oracle / StarRocks thật,
   nên chỉ kiểm thử thao tác đọc.
2. **Sao lưu trước khi sửa**: jar được supervisor tự cất; file khác chép vào `backup\<đợt>\` hoặc dựa vào git. Không để file
   `*_bk`, `*.bak` trong thư mục mã nguồn.
3. **Mỗi đợt thay đổi CSDL một thư mục** `SQL\<đợt>\` gồm bản DDL trước khi sửa, script deploy và script rollback.
4. **Ghi lại** thay đổi vào [ops/README.md](../../ops/README.md) và cập nhật tài liệu liên quan trong `docs\`.
5. Sau triển khai: kiểm tra sức khỏe theo [Sổ tay §3](02-so-tay-van-hanh.md#3-kiểm-tra-sức-khỏe-nhanh--2-phút) và mở thử màn hình bị ảnh hưởng.

## 2. Java (`datagov\` → `java\*.jar`)

Build:
```
cd C:\app_datagov\datagov
C:\tools\apache-maven-3.9.16\bin\mvn.cmd -B package
→ target\datagov-2.0.0-jar-with-dependencies.jar
```
Descriptor `src\assembly\jar-with-dependencies.xml` gộp `META-INF/services`: thiếu nó thì POI không mở được .xlsx và chỉ một
JDBC driver được đăng ký — không đổi sang assembly mặc định.

Triển khai:
```
copy target\datagov-2.0.0-jar-with-dependencies.jar C:\app_datagov\java\datagov-2.0.0-jar-with-dependencies.new.jar
datagov restart java
```
Supervisor cất jar đang chạy vào `backup\jars\datagov-2.0.0-jar-with-dependencies.<thời điểm>.jar` rồi thay bằng jar mới
(dòng `java: deployed ... previous jar saved as ...` trong `logs\supervisor.log`). Java sẵn sàng sau ~11 s.

Rollback: chép bản trong `backup\jars\` về `java\datagov-2.0.0-jar-with-dependencies.new.jar` rồi `datagov restart java`.

Lưu ý:
- **Không vá (`jar uf`) jar đang chạy**: JVM giữ file mở và có thể sập. Vá một bản sao `.new.jar`.
- **Không để `.new.jar` nằm chờ** khi watchdog không thay được nó (ví dụ khác quyền): ngày 26/11 watchdog đã tạo 43 bản sao lưu
  94 MB trong 8 phút. Đặt `.new.jar` ngay trước khi restart.
- Java khởi động lại **không** xóa Redis: phiên đăng nhập, cache giữ nguyên.
- Thao tác mới của sự kiện `DgGov` phải được thêm vào danh sách cho phép trong `index.js` (mục 3), nếu không giao diện treo im lặng.

## 3. Node (`index.js`, `AuthorCache.js`, `globalStore_NoLDAP.js`, `util\`)

```
(sửa file)
datagov restart web                    hoặc: datagov restart authorcache / globalstore
```
- `index.js` dùng xuống dòng **CRLF**: giữ nguyên khi sửa (Git Bash `sed -i` đổi thành LF).
- Sự kiện `DgGov`: thao tác (`OPS`) và tên tham số được chuyển tiếp phải nằm trong danh sách cho phép ở `index.js`.
- Thêm gói npm: `npm install <gói>@<phiên bản> --save`, sau đó `npm ls --depth=0` và `npm audit` (phải bằng 0).
  `package.json` khai báo đủ 15 dependency trực tiếp; `node_modules\` được commit theo quy ước của nhóm.
  Cài lại sạch: `npm ci` (dùng `package-lock.json`).

## 4. Giao diện (`public\`)

- Sửa file JS / CSS rồi **tăng tham số `?v=`** của file đó trong `public\html\MainLogin.html` (và trong trang nhúng
  `sql_studio.html`, `sql_workspace.html`, `studio_monitor.html` nếu sửa file của chúng) để trình duyệt tải bản mới.
- HTML được đọc trực tiếp từ đĩa: **không cần khởi động lại** dịch vụ; người dùng nhận bản mới ở lần tải trang / đăng nhập sau.
- Trang mới của workspace đăng ký qua `window.dgWsExt.register(tên, hàm)` (xem `dg-ws-govern.js`, `dg-ws-admin.js`);
  các script mở rộng phải nạp **trước** `dg-workspace.js`.
- Sửa nội dung hướng dẫn trong ứng dụng ở `public\js\main\dg-ws-help-content.js`, rồi sinh lại Markdown:
  `node ops\docs\gen_huong_dan.js` (ra `document\huong-dan\`). Cập nhật trang tương ứng trong `docs\huong-dan-su-dung\`.

## 5. Nền tảng Python (`service\Ora2SrCompiler`)

```
cd C:\app_datagov\service\Ora2SrCompiler
..\PubSubLineage\venv31317\Scripts\python.exe tests\test_rules.py        (và các file tests\test_*.py khác)
datagov restart studio                                                     (~5 s; không cần restart java / web)
```
- API mới của gói `dg\`: khai báo bằng `@route("GET"|"POST", "/đường-dẫn", tier=...)`; mỗi route tự kiểm tra mức dùng / ADMIN /
  steward. API ngoài `dg\` phải được đăng ký trong `studio_auth.GET_ROUTES` / `POST_ROUTES`, nếu không sẽ trả 404.
- Gói Python: danh sách ở `service\requirements.txt`. Dựng lại venv:
  ```
  C:\tools\python-3.13.17\python.exe -m venv service\PubSubLineage\venv31317
  service\PubSubLineage\venv31317\Scripts\pip install -r service\requirements.txt
  ```
- Trên Windows, file ghi bằng Python ở chế độ text giữ CRLF; `MainLogin.html` dùng LF.

## 6. CSDL Oracle (DDL, PL/SQL, view)

Mỗi đợt là một thư mục, ví dụ:

| Thư mục | Nội dung | Cách chạy |
|---|---|---|
| `SQL\governance_20261120\` | Phê duyệt, hồ sơ tài sản, chính sách, workspace v3 (01–07), rollback 94–99 | `run_sql.py` |
| `SQL\governance_20261125\` | Nền tảng v4: SQL Workspace, DLCN, thu thập metadata, vai trò × menu; rollback 96–99 | theo README của đợt |
| `SQL\governance_20261126\` | Luồng biến đổi v5.1 | |
| `SQL\perf_20261120\`, `SQL\perf_20261126\` | Tối ưu thủ tục, index hàm | `deploy_perf.py bench|deploy|rollback`, `deploy_idx.py bench|deploy|rollback` |

Lưu ý khi chạy DDL:
- Đặt `call_timeout` cho kết nối Python: `CREATE OR REPLACE VIEW` có thể chờ "library cache lock" vô hạn.
- Phiên Oracle "mồ côi" của tiến trình Python đã bị dừng (PROGRAM chứa `python`, PROCESS không còn trên máy) giữ khóa
  library cache hàng giờ và chặn DDL. Kiểm tra trong `V$SESSION`; dừng phiên cần quyền DBA (`orakill`, elevated).
- Tên bind Oracle như `:rows` là từ khóa dành riêng (ORA-01745): đặt tiền tố cho tên bind.
- Bind theo vị trí (`:1`, `:2`) được gán theo **thứ tự xuất hiện trong câu lệnh**, không theo con số — dùng bind có tên.

## 7. Môi trường staging

Staging chạy song song production trên cùng máy, tách riêng: thư mục `C:\app_datagov_stage`, Redis cổng 6380 (bản sao
`C:\Redis\dump.rdb`), web cổng **8081**, Java **không chạy bộ lập lịch** (`-Ddatagov.noSchedulers=true`). Mọi tiến trình mang
dấu `dg-staging`, supervisor production bỏ qua chúng và ngược lại.

```
powershell -File ops\datagov.ps1 -Config ops\staging\staging.psd1 start     (status | stop)
node ops\staging\seed-test-user.js            tài khoản DG_STAGE_ADMIN chỉ trong Redis staging (nạp lại cache sẽ xóa — chạy lại)
```

Chép file cần thử từ `C:\app_datagov` sang `C:\app_datagov_stage` trước khi bật. Staging không có dịch vụ `studio` riêng.

### Bộ kiểm thử (`ops\e2e\`, Node + Playwright)

| Lệnh | Kiểm tra |
|---|---|
| `node ops\e2e\smoke.js --menus 8 --tabs --palette --interact --name x` + `node ops\e2e\summary.js x` | Đăng nhập, mở 8 bảng, 6 tab, Ctrl+K, phân trang / lọc; ảnh ở `ops\e2e\out\` |
| `node ops\e2e\smoke.js --url http://127.0.0.1:8080 --noLogin --name prod` | Production: chỉ kiểm trang đăng nhập |
| `node ops\e2e\v4_ui.js` | 20 trang của giao diện v4, ảnh ở `ops\e2e\out\v4` |
| `node ops\e2e\workspace_check.js`, `workspace_ui.js` | Chỉ mục, dữ liệu + che, đề xuất dòng, thuật ngữ, xin quyền, người dùng, biến `@@` |
| `node ops\e2e\governance_check.js`, `policy_check.js`, `asset_check.js` | Giao thức phê duyệt, chính sách, hồ sơ tài sản |
| `node ops\e2e\stewardship_check.js`, `help_ui.js`, `bulkcols_ux.js` | Quy tắc chất lượng, bảo mật, từ điển cột; ngăn hướng dẫn; sửa cột hàng loạt |
| `node ops\e2e\perf_ui.js [trang…] [--runs N]`, `perf_redis.js` | Thời gian mở menu, thời gian Java từng thao tác |
| `node ops\e2e\loadtest.js --levels 1,10,25,50` | Tải đồng thời (chỉ trên staging) |
| `ops\e2e\java\UpgradeCheck.java` | Thư viện Java: Oracle, CLOB, StarRocks, POI, lettuce (từ chối chạy với Redis 6379) |

Dữ liệu thử không nằm sẵn trong schema; tạo trước và xóa sau mỗi đợt:
```
service\PubSubLineage\venv31317\Scripts\python.exe ops\e2e\test_fixtures.py create    (DGT_MAKER / CHECKER / ADMIN, bảng DGT_GOV_TEST…)
… chạy các bộ kiểm thử …
service\PubSubLineage\venv31317\Scripts\python.exe ops\e2e\test_fixtures.py drop
```
Không gọi `DatasetUploadService.parseExcelToMetadata` trong kiểm thử (nó ghi vào `TBL_IMPORT_DATASET`).

## 8. Danh sách kiểm tra trước khi đưa lên production

- [ ] Đã thử trên staging (giao diện / Node / Java) hoặc chạy `tests\` (Python).
- [ ] Có bản sao lưu / script rollback; đã ghi đường dẫn rollback.
- [ ] Tăng `?v=` cho file JS / CSS đã sửa.
- [ ] Op / tham số `DgGov` mới đã thêm vào danh sách cho phép trong `index.js`.
- [ ] API studio mới đã khai báo route và mức quyền.
- [ ] Không ghi khối lượng lớn lên StarRocks trong giờ làm việc; tuân thủ [quy tắc ghi StarRocks](06-xu-ly-su-co.md#32-27112026--starrocks-fe-ngừng-do-đầy-đĩa-audit).
- [ ] Sau triển khai: `datagov status`, mở màn hình bị ảnh hưởng, xem `logs\<dịch vụ>.err.log`.
- [ ] Cập nhật `ops\README.md`, `docs\` và nội dung hướng dẫn trong ứng dụng nếu giao diện đổi.

## 9. Git

- Repo dùng chung trên Bitbucket (`coedata/app_datagov`); nhánh nâng cấp hiện tại `datagov-upgrade-20261120`.
- Trong shell không chạy quyền admin cần `git -c safe.directory=C:/app_datagov ...`; một số thư mục trong `.git` chỉ ghi được từ
  cửa sổ elevated — các đợt trước dùng script `ops\commit_*.ps1` chạy elevated.
- Không commit thông tin đăng nhập dạng rõ (user / password trong `ParamJdbc.properties` luôn để ở dạng đã mã hóa bằng
  `gen-password.cmd param-jdbc`), `.env`, `ora2sr.ini`, `.studio_internal_key`, venv, `__pycache__`, jar / `.class`, `logs\`,
  `backup\` (xem `.gitignore`).
