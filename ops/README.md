# Vận hành DataGov

Mọi thao tác vận hành đi qua **một lệnh duy nhất**: `C:\app_datagov\datagov.cmd`.
Danh sách dịch vụ, thứ tự khởi động và tham số chạy (JVM, cổng, ...) nằm trong **một file**: `ops\services.psd1`.

```
datagov status                       trạng thái 7 dịch vụ (READY / running / stopped), PID, RAM, log
datagov start                        khởi động tất cả theo tầng + watchdog
datagov stop                         dừng tất cả (Redis được SHUTDOWN SAVE, không mất session/cache)
datagov restart                      dừng + khởi động lại tất cả (~25 s)
datagov restart java                 chỉ một (hoặc vài) dịch vụ: redis java authorcache globalstore lineage studio web
datagov stop studio                  dừng hẳn một dịch vụ (watchdog sẽ KHÔNG bật lại cho tới khi "datagov start studio")
datagov logs web -Tail 200           xem log; "datagov logs web -Follow" để theo dõi trực tiếp
datagov logs supervisor              nhật ký khởi động/dừng/tự phục hồi
```

`RunServer_DATAGOV.bat` / `KillServer_DATAGOV.bat` còn giữ cho thói quen cũ (chúng gọi `datagov start` / `datagov stop`).
Các file `run_*.bat`, `java\runGui.bat`, `java\kill_java_all.bat` đã bỏ ngày 25/11/2026 (xem "Dọn thư mục" bên dưới).

Sinh mật khẩu (thay `genPassword.bat` cũ, dùng chính jar production):
`ops\tools\gen-password.cmd gov-user <mật khẩu>` (mật khẩu đăng nhập DataGov, bcrypt) hoặc
`ops\tools\gen-password.cmd param-jdbc <chuỗi>` (mã hóa user/password trong `java\ParamJdbc.properties`).

## Khởi động theo tầng (không còn sleep cố định)

| Tầng | Dịch vụ | "READY" nghĩa là |
|---|---|---|
| 1 | redis | trả lời PING |
| 2 | java, authorcache, globalstore, lineage, studio (song song) | đã subscribe kênh Redis của mình / Studio trả lời HTTP |
| 3 | web (index.js, cổng 8080) | trang đăng nhập trả 200 |

Java, lineage, studio chờ Oracle (`127.0.0.1:1521`) mở cổng trước khi chạy (quan trọng sau khi reboot).
Dịch vụ đang chạy (kể cả do ai đó bật bằng tay) được nhận diện theo command line, nên không bao giờ bị chạy trùng.

## Watchdog (tự phục hồi)

`datagov start` bật kèm watchdog: cứ 10 s kiểm tra, dịch vụ nào chết thì bật lại và ghi vào `logs\supervisor.log`.
Một dịch vụ chết 5 lần trong 10 phút thì watchdog dừng thử (tránh vòng lặp), ghi `logs\<tên>.disabled`; sửa lỗi xong
chạy `datagov start <tên>`.

Tiến trình được tạo qua WMI, chạy ẩn, không gắn với cửa sổ nào: đóng nhầm cửa sổ console không còn làm sập dịch vụ.

Tự khởi động khi reboot (chạy một lần, cửa sổ **Run as administrator**): `datagov install-autostart`
(gỡ: `datagov uninstall-autostart`).

## Log

Tất cả ở `C:\app_datagov\logs\` (không commit): `<dịch vụ>.out.log`, `<dịch vụ>.err.log`, `supervisor.log`, `gc.log*`.
Log > 20 MB được xoay vòng (giữ 3 bản) mỗi lần dịch vụ khởi động. Log riêng của ứng dụng vẫn ở chỗ cũ:
Java `E:\TEMP\app_data_gov.log`, Node `E:\TEMP\LOG_NODEJS`, Redis `C:\Redis\logs\redis.log`.

## Triển khai (deploy)

**Java**: build jar, chép vào `java\` với tên `datagov-2.0.0-jar-with-dependencies.new.jar`, rồi `datagov restart java`.
Supervisor tự cất jar đang chạy vào `backup\jars\<tên>.<thời điểm>.jar` rồi thay bằng jar mới.
Rollback: chép bản trong `backup\jars\` về `java\...new.jar` rồi `datagov restart java`.
Không vá (`jar uf`) jar đang chạy: JVM giữ file mở và có thể sập. Hãy vá một bản sao `.new.jar`.

**Node** (index.js, AuthorCache.js, globalStore_NoLDAP.js, util\): sửa file, rồi `datagov restart web`
(hoặc `authorcache` / `globalstore`). Riêng HTML trong `public\html\`: **không cần làm gì**, lần đăng nhập sau tự nhận
bản mới (không còn cache HTML trong Redis, không cần "Refresh HTML").

**npm**: `package.json` đã khai báo đủ dependency (đúng phiên bản đang chạy). Trước 20/11 nó chỉ khai báo 2 gói, nên
`npm install <gói>` xóa sạch 134 gói còn lại. Thêm gói mới: `npm install <gói>@<phiên bản> --save`, rồi kiểm tra `npm ls --depth=0`.

**PL/SQL**: mỗi đợt thay đổi một thư mục `SQL\<đợt>\` gồm `backup\` (DDL trước khi sửa), file mới và script
deploy/rollback. Ví dụ: `SQL\perf_20261120\deploy_perf.py bench|deploy|rollback`.

## Cache tự đồng bộ (không còn "Recache Redis")

- Java (`CacheChangeWatcher`) kiểm tra mỗi 15 s, tốn khoảng 3 ms: `COUNT(*) + MAX(ORA_ROWSCN)` của 14 bảng nhỏ (user, role,
  quyền, menu, LOV...). Có thay đổi đã commit là phát `DgCacheChanged`, index.js nạp lại cache (gộp nhiều thay đổi
  trong 2 s thành 1 lần nạp). Sửa qua giao diện: Java kiểm tra ngay sau lệnh ghi (dưới 1 s). Sửa trực tiếp bằng
  Toad/DBeaver: dưới 15 s. Không dùng trigger hay DDL.
  Cấu hình: `cache.watch.tables`, `cache.watch.intervalSec` trong `ParamJdbc.properties` (0 = tắt).
- Redis restart / mất dữ liệu: index.js tự phát hiện (`UserList` mất) và tự nạp lại.
- Java restart: không còn `FLUSHALL`, nên session đăng nhập, cache và HTML được giữ nguyên.
- Nút "Recache Redis" vẫn còn cho trường hợp khẩn cấp.

## Runtime và build (từ 20/11/2026)

- Java: **Temurin 25** `C:\tools\jdk-25.0.5+8`, Node: **24 LTS** `C:\tools\node-v24.22.3-win-x64` (bản portable; Java 17 /
  Node 22 của hệ thống vẫn còn, rollback = sửa `Exe` trong `services.psd1`).
- Build Java: `cd datagov && C:\tools\apache-maven-3.9.16\bin\mvn.cmd -B package` → `target\datagov-2.0.0-jar-with-dependencies.jar`.
  Descriptor `src\assembly\jar-with-dependencies.xml` **gộp META-INF/services**: thiếu nó thì POI không mở được .xlsx và
  chỉ một JDBC driver được đăng ký.
- npm: `npm ci` dùng `package-lock.json`; `overrides` trong `package.json` ép bản vá cho dependency gián tiếp; `npm audit` phải bằng 0.

## Staging và kiểm thử (bắt buộc trước khi đưa lên production)

```
powershell -File ops\datagov.ps1 -Config ops\staging\staging.psd1 start     # Redis 6380, web 8081, Java không chạy scheduler
node ops\staging\seed-test-user.js                                          # tài khoản DG_STAGE_ADMIN chỉ trong Redis staging
node ops\e2e\smoke.js --menus 8 --tabs --palette --interact --name x        # đăng nhập, mở 8 bảng, 6 tab, Ctrl+K, phân trang/lọc
node ops\e2e\summary.js x                                                   # tóm tắt; ảnh chụp ở ops\e2e\out\
node ops\e2e\loadtest.js --levels 1,10,25,50                                # tải đồng thời (chỉ trên staging)
node ops\e2e\smoke.js --url http://127.0.0.1:8080 --noLogin --name prod     # production: chỉ kiểm tra trang đăng nhập
```
Kiểm thử thư viện Java: `ops\e2e\java\UpgradeCheck.java` (Oracle, CLOB, StarRocks, POI, fastexcel, lettuce).
Staging dùng chung Oracle/StarRocks thật: chỉ kiểm thử thao tác đọc. Dữ liệu Redis staging là bản sao `C:\Redis\dump.rdb`.

### Quản trị dữ liệu (phê duyệt, hồ sơ tài sản, chính sách)
Thiết kế: `document/DATAGOV_METAMODEL_STANDARD_20261120.md`. DDL ở `SQL\governance_20261120\`:
`01_governance_ddl.sql` (phê duyệt), `02_asset_profile.sql` (hồ sơ tài sản + scorecard), `03_hardening.sql` (che dữ liệu cá
nhân, cấm lưu mật khẩu, DG_SETTING, DG_AUTHZ_LOG, đóng băng bảng trống), `04_enable_policy.sql` (bật chính sách),
`05_workspace.sql` (DG_NOTIFICATION, thẻ hồ sơ cho bảng quản lý, gate thuật ngữ), `06_fix_cursor_leak.sql` (PR_QUERY2FLDLST /
PR_QUERY2FLDARR đóng con trỏ DBMS_SQL: trước đây mỗi truy vấn lưới để lại 1 con trỏ mở → ORA-01000 sau ~300 truy vấn trên
một kết nối), `07_workspace_v3.sql` (DG_ASSET.TAGS + scorecard, DG_DQ_RUN, cổng duyệt cho quy tắc chất lượng (steward));
rollback `94_` … `99_`.

Bản v3.1 (21/11/2026 tối): thanh bên nhóm theo mục (Dữ liệu · Quản trị dữ liệu · Hệ thống), thu gọn còn biểu tượng (nút cuối
thanh, nút ☰ ở đầu trang hoặc Ctrl+\, nhớ theo trình duyệt); trang không còn thanh cuộn của cửa sổ phía sau. Chất lượng: tạo
quy tắc từ form (11 loại; SQL phát hiện vi phạm do Java sinh từ tên bảng/cột đã kiểm tra trên StarRocks, không nhận SQL từ
trình duyệt, trừ loại "SQL tự viết" chỉ ADMIN), "Chạy thử" (không ghi), đề xuất tạo/sửa/tắt/xóa (steward duyệt), "Chạy"
(tối đa 2 lần chạy đồng thời, 180 s/câu; ghi DG_DQ_RUN + DS_DQ_SUMMARY; bản ghi lỗi mẫu che DLCN với người không phải ADMIN).
Bảo mật: chỉ xem (nhóm DLCN, che dữ liệu, chính sách RLS và bảng áp dụng; sửa chính sách trên giao diện chưa làm theo yêu cầu). Người dùng & tổ chức: thêm tab Cơ cấu tổ chức
(một gốc "Tập đoàn VNPT" từ COMPLETE_NAME của vnptraw_daily.HRM_PUBLIC_HR_DEPARTMENT, đơn vị chỉ có trong HRM_DEPARTMENT
gắn vào nhánh theo tên cấp trên, nhân sự HRM_STAFF đếm một lần; chỉ xem; bản lake hiện là mẫu 2.000 dòng/bảng). Nhật ký kiểm toán (ADMIN):
đề xuất, quyết định, lưu khẩn cấp, truy cập ngoài quyền, truy vấn SQL Studio, chạy quy tắc; lọc, xuất CSV. Danh mục: bộ lọc
Tier/Thẻ, "Gắn tier / thẻ hàng loạt" (steward, một đề xuất cho tối đa 200 tài sản). Trang tài sản lake, tab Cột: "Sửa
hàng loạt" mô tả / thuật ngữ / nhãn DLCN / phân loại (DICT_COLUMNS001, một đề xuất; chủ sở hữu, người quản lý hoặc steward).
Node (index.js) chỉ chuyển các op/tham số có trong danh sách cho phép của sự kiện "DgGov": op mới phải thêm ở đó.
v3.2 (22/11): GovernanceService.submit kiểm tra cấu trúc lưu của lưới trước khi tạo đề xuất (PR_CRUD_HANDLER001 trả lời
giống nhau cho dòng ghi được và dòng đọc không được, nên lưu sai cấu trúc từng "Đã áp dụng" mà không ghi gì); data001.js tạo sẵn
menu rỗng (vai trò không có menu không còn lỗi MenuObj). Kích hoạt (đã chạy; script đã lưu trữ 25/11): `deploy_v32_20261122.ps1` (quyền admin) — dịch vụ
và watchdog phải cùng quyền: watchdog quyền thường không đọc được dòng lệnh của tiến trình chạy quyền admin và sẽ cố khởi động
bản thứ hai (đang chặn bằng logs\java.disabled, logs\web.disabled cho tới khi chạy script).

Bản v3 (21/11/2026 chiều) theo tác vụ: Danh mục (tài sản dữ liệu / danh mục tham số / thuật ngữ) · Chất lượng (điểm theo tiêu
chí DAMA, quy tắc DS_DQ_TECHNICAL_RULE, kết quả DS_DQ_SUMMARY) · Bảo mật (DLCN trong danh mục so với bảng chỉ được quét, che dữ
liệu PAR_TABLE_MAPMASK, quyền SQL Studio theo vùng SEC_PERM_*, RLS) · Biến & quy tắc (biến @@ ở PARTB_STATIC_ALLCODES nhóm
DYNAMIC_SYSTEMVAR + bản StarRocks ở PARTB_STATIC_ALLCODES_PRO, số mẫu SQL dùng mỗi biến, thêm/sửa biến = đề xuất; luật
PARTB_RULE_TABLE_MAP) · Người dùng (ADMIN: tài khoản SSO, khóa, đổi vai trò, cấp/thu hồi bảng cho vai trò; ADMIN khác duyệt)
· Phê duyệt · Cài đặt (ADMIN). Các mục "Dữ liệu", "Sơ đồ", "Quản trị" của thanh bên cũ bị ẩn (CSS). Duyệt "Xin quyền" = ghi thật
SECTB_ROLE_PRIVILEGES cho vai trò người xin (mức Xem / Xem + đề xuất sửa). Ô dữ liệu đang che không sửa được, máy chủ từ chối
mọi giá trị "••••••". Email: JavaMail đầy đủ (com.sun.mail) + SMTP_* trong ParamJdbc.properties; nút "Kiểm tra máy chủ email"
(21/11: Gmail từ chối tài khoản cũ, cần mật khẩu ứng dụng mới). AI: ANTHROPIC_API_KEY + bật ở Cài đặt (mặc định tắt).

Giao diện (dg-workspace.js v2, 21/11/2026): Trang chủ (việc của tôi, hoạt động, sức khỏe metadata) · Khám phá (chỉ mục tải
một lần, tìm tức thì không dấu, bộ lọc có số đếm sống) · trang tài sản (bảng quản lý: Tổng quan / Dữ liệu / Cột / Quan hệ /
Lịch sử; bảng lake & view: hồ sơ, cột, lineage, gợi ý) · Thuật ngữ (đề xuất thêm/sửa/công bố) · Phê duyệt · Quản trị (ADMIN).
Tab "Dữ liệu" thay lưới cũ: phân trang/lọc/sắp xếp trên server, cột nhạy cảm che, sửa ngay trong bảng → một đề xuất.
Lưới cũ vẫn mở được qua menu ⋯ "Mở lưới nâng cao" (nhập Excel, editor đặc thù). Bảng chưa có quyền → "Gửi yêu cầu quyền"
(chỉ ADMIN duyệt; duyệt là ghi nhận quyết định, việc cấp quyền thực hiện bằng đề xuất trên bảng phân quyền).
Thông báo: chuông trên đầu trang (DG_NOTIFICATION); email khi `NOTIFY_EMAIL=Y` và có SMTP_USER, Teams khi có `TEAMS_WEBHOOK`
(đặt ở Quản trị → Chính sách). Gợi ý mô tả/phân loại là luật (sổ đăng ký cũ, mô tả cột, máy quét PII): không gửi dữ liệu ra ngoài.

Chính sách đang chạy (DG_SETTING, đổi trong "Quản trị" → "Chính sách" bởi ADMIN, hiệu lực ≤ 15 s):
- `DEFAULT_GATE=Y`: mọi bảng có menu dạng TABLE cần duyệt khi lưu; miễn duyệt từng bảng ở "Bảng đang mở" (dòng ENABLED=N).
  Bảng phân quyền (SECTB_*, SEC_*, PARTB_MENU*, FREQ_RUN_FINAL_VIEW) chỉ ADMIN duyệt.
- Lưới bảng cần duyệt mở ở chế độ xem; "Đề xuất thay đổi" → nháp → "Gửi duyệt" (xem lại trước/sau, bắt buộc lý do).
- Chế độ khẩn cấp: ADMIN, tối đa `EMERGENCY_MAX_MINUTES`, lưu thẳng nhưng mỗi lần lưu ghi trạng thái EMERGENCY kèm diff.
- `AUTHZ_MODE=LOG`: ghi truy cập bảng ngoài menu của vai trò vào DG_AUTHZ_LOG; xem 1 tuần rồi mới chuyển ENFORCE.
- Bảng > 10 000 dòng: thanh "dòng trước/tiếp" (OFFSET … FETCH trên server, tổng số dòng thật).

Kiểm thử (staging; dữ liệu thử KHÔNG nằm trong schema, tạo rồi xóa sau mỗi đợt):
```
service\PubSubLineage\venv31317\Scripts\python.exe ops\e2e\test_fixtures.py create   # DGT_MAKER/CHECKER/ADMIN + DGT_GOV_TEST
node ops\staging\seed-test-user.js   # mật khẩu staging; người dùng không phải ADMIN đăng nhập bằng phiên giả lập như sau SSO
node ops\e2e\governance_check.js     # giao thức: giữ lại / duyệt / từ chối / tự duyệt bị chặn / giả mạo replay / xóa / upload
node ops\e2e\policy_check.js         # chính sách mặc định, miễn duyệt, khẩn cấp, kiểm quyền LOG/ENFORCE, bước kèm theo
node ops\e2e\asset_check.js          # hồ sơ tài sản: kiểm tra dữ liệu vào, đề xuất -> duyệt, công bố = chứng nhận, tạo thẻ mới
node ops\e2e\governance_ui.js        # trình duyệt: chế độ xem -> nháp -> xem lại + lý do -> duyệt; tab Chính sách, khẩn cấp
node ops\e2e\asset_ui.js             # trình duyệt: trang tài sản -> form hồ sơ -> người duyệt áp dụng trong Phê duyệt
node ops\e2e\workspace_check.js      # 99 kiểm tra: chỉ mục, dữ liệu + che, đề xuất dòng, thuật ngữ, xin quyền = cấp quyền thật (vai trò thử
                                     # DGT_ROLE), người dùng (DGT_ADMIN đề xuất, DGT_ADMIN2 duyệt), biến @@, chất lượng, bảo mật, AI
                                     # (đặt DG_AI_MOCK + node ops\e2e\ai_mock.js và Java -Ddatagov.ai.baseUrl/-Ddatagov.ai.key để thử AI)
node ops\e2e\workspace_ui.js         # trình duyệt: tìm/bộ lọc, tab Dữ liệu sửa -> duyệt, chuông, xin quyền, thuật ngữ, lake, Quản trị
node ops\e2e\grid_window_ui.js       # trình duyệt: bảng 1,16 triệu dòng, chuyển khối, tổng số thật
node ops\e2e\stewardship_check.js   # 71 kiểm tra v3.2: quy tắc DQ (SQL sinh, chặn chèn, thử, đề xuất -> chạy -> tắt -> xóa),
                                     # bảo mật chỉ xem, từ điển cột, tier/thẻ, nhật ký, cây tổ chức một gốc
node ops\e2e\stewardship_ui.js      # trình duyệt v3: thanh bên, quyền theo vai trò, form quy tắc, chạy, chọn hàng loạt, sửa cột
node ops\e2e\shots_v3.js            # ảnh chụp các trang v3 vào ops\e2e\out3 (xem bằng mắt, không kiểm tra)
service\PubSubLineage\venv31317\Scripts\python.exe ops\e2e\test_fixtures.py drop
```

### Python
Dịch vụ lineage/studio chạy `service\PubSubLineage\venv31317` (Python 3.13.17 portable ở `C:\tools\python-3.13.17`,
gói nâng trong cùng major). Kiểm thử: `cd service\Ora2SrCompiler && ..\PubSubLineage\venv31317\Scripts\python.exe tests\test_rules.py`
(và 5 file test_*.py còn lại, tổng 221 ca). Danh sách gói: `service\requirements.txt` (pip freeze của venv31317) — dựng lại
venv: `C:\tools\python-3.13.17\python.exe -m venv venv31317` rồi `venv31317\Scripts\pip install -r service\requirements.txt`.

## Nền tảng v4 (25/11/2026): SQL Workspace, che dữ liệu, phân quyền, lineage, thu thập metadata, chất lượng theo lịch

**Giao diện** (workspace): `public/js/main/dg-ws-govern.js` (Lineage & tác động, Bảo mật & DLCN, Danh mục > Thu thập metadata,
Chất lượng + lịch), `dg-ws-admin.js` (Quản trị hệ thống: người dùng · vai trò & phân quyền · tổ chức · chính sách · nhật ký; Tham số
dùng chung; danh sách model của Biến đổi dữ liệu), `public/css/dg-ws-ext.css`; SQL Workspace là trang nhúng
`public/html/sql_workspace.html` + `js/studio/sql_workspace.js`. Trang mới đăng ký qua `window.dgWsExt.register(tên, hàm)`;
`window.dgWsKit` là bộ hàm dùng chung (el, modal, call = Java, api = `/api/studio/*` có token).

**API** (Python, cùng tiến trình `studio`, `service/Ora2SrCompiler/dg/`, dưới `/api/studio/dg/*` qua proxy có xác thực của Node):
`sqlws` (chạy chỉ đọc, lưu câu, lịch sử, CSV ≤ 50.000 dòng), `masking` (che theo chính sách), `security` (trường nhạy cảm,
quyết định của steward, chính sách, báo cáo NĐ 13/2023), `access` (ma trận vai trò × menu), `lineage` (đồ thị + tác động),
`harvest` (thu thập metadata kho), `dq` (chạy quy tắc, lịch, chặn xuất bản), `params` (giá trị hiện tại của biến @@),
`transform` (danh sách model, chuyên đề), `scheduler` (cron của HARVEST / DQ, danh sách mọi lịch). Đổi code Python:
`datagov restart studio` (~5 s). Không cần khởi động lại java / web.

**Ghi dữ liệu**: chính sách che (`DG_MASK_POLICY`, cổng duyệt ADMIN), phân quyền (`SECTB_ROLE_PRIVILEGES`, `SECTB_ROLE_DEF`) đi qua đề
xuất Java `proposeRows` như cũ (một ADMIN khác duyệt). Quyết định cột DLCN (`DG_COLUMN_PII`, nhật ký `DG_COLUMN_PII_LOG`) do steward/ADMIN
ghi trực tiếp; đánh dấu "không phải DLCN" gửi thông báo cho ADMIN.

**Che dữ liệu**: SQL Workspace và nút Chạy thử của Biến đổi dữ liệu che cột DLCN theo nguồn gốc cột (sqlglot lineage; `COUNT(*)` không
che). Nhận diện: quyết định của steward > DICT_COLUMNS001.DATA_TAG > máy quét (rủi ro cao/trung bình) > tên cột (SDT, CCCD, HO_TEN,
DIA_CHI, NGAY_SINH, EMAIL…). Vai trò trong `BYPASS_ROLES` của chính sách thấy dữ liệu rõ (mặc định ADMIN). Nếu không tính được kế
hoạch che, màn chạy thử tạm ẩn dòng (an toàn trước).

**Lịch** (`DG_SCHEDULE`, chạy trong tiến trình studio; tắt bằng biến môi trường `ORA2SR_DG_SCHEDULER=0`): `HARVEST_LAKE` 05:30 hằng
ngày (bật), `DQ_ALL_DAILY` 07:00 (tắt — bật ở Chất lượng dữ liệu > Đặt lịch). Kết quả thu thập: `DG_HARVEST_RUN/TABLE/COLUMN`;
lần đầu (25/11 21:37) ghi mốc 8.143 bảng/view, 184.152 cột. Bảng phát hiện được đăng ký vào danh mục bằng cờ `REGISTER_FLAG`
(view `VW_DG_ASSET_SCORECARD` nhận thêm các bảng này) + đề xuất hồ sơ `proposeAsset`.

**Chặn xuất bản theo chất lượng**: `DG_SETTING DQ_GATE = Y` (bật/tắt ở trang Chất lượng, chỉ ADMIN). Trước khi SWAP bảng của một
model, `daily_runner._dq_gate` chạy các quy tắc mức CRITICAL của bảng đích trên bảng tạm; vi phạm → không xuất bản, giữ dữ liệu
cũ, lượt chạy FAIL với lý do. Chỉ áp cho model chạy bằng Python (Biến đổi dữ liệu); view CalcMap do executor Java nạp chưa có cổng này.

**Kiểm tra quyền ghi**: `AUTHZ_MODE = ENFORCE` từ 25/11/2026 ~21:58 (trước đó LOG từ 20/11: 0 lượt GHI vượt quyền của người dùng
thật). Quay lại: Quản trị hệ thống > Chính sách duyệt > Kiểm tra quyền = LOG.

**SQL**: `SQL/governance_20261125/01_platform_v4.sql`, `02_column_pii.sql`, `03_harvest_register.sql`; rollback 99_, 98_, 97_ (chạy
ngược thứ tự). **Test**: `ops/e2e/v4_ui.js` (20 trang, ảnh ở `ops/e2e/out/v4`, staging + `test_fixtures.py create`).
Bản sao file giao diện trước v4: `backup/fe_20261125_v4`.

### v4.1 (26/11/2026): Lineage, Phả hệ, phân quyền theo module, cây bảng SQL Workspace

- **Lineage**: danh sách mọi bảng / view / model bên trái (`/dg/lineage/list`, xếp theo mức được dùng), đồ thị bên phải do
  `public/js/main/dg-graph.js` vẽ (dùng chung với **Phả hệ** của Biến đổi dữ liệu): trái → phải, rê chuột làm sáng cả chuỗi,
  kéo / lăn để di chuyển / phóng to, tầng đông gộp "+N"; chế độ **Theo cột** (`/dg/lineage/columns`: SQL của model hoặc view
  Oracle → nguồn gốc từng cột).
- **Vai trò & phân quyền** (giống Data Platform): vai trò → menu được thấy + tính năng (mức SQL Workspace / Biến đổi dữ liệu,
  steward, xem DLCN không che) + người dùng + bảng tham số (Không / Xem / Đề xuất sửa). Bảng `DG_ROLE_ACCESS`
  (`SQL/governance_20261125/04_role_access.sql`, cổng duyệt ADMIN); không có dòng = mặc định theo mức. Có hiệu lực thật:
  menu bị tắt ẩn khỏi thanh bên và bị chặn ở API `/dg/*`; mức (TIER) đi vào `studio_auth.TIER_OVERRIDE`; steward đi vào
  `Ctx.steward`. Bộ cờ Thêm/Sửa/Xóa của luồng cũ không còn hiện ra.
- **SQL Workspace**: cây bảng nhóm theo hệ thống (tiền tố tên bảng), lọc theo tên bảng và tên cột, cột có nhãn kiểu.

### Hiệu năng 26/11/2026 (đo trên staging, ADMIN, `node ops\e2e\perf_ui.js`)

Đo lại: `node ops\e2e\perf_ui.js [trang ...] [--runs N] [--trace --boot-only]` (thời gian mở từng menu + từng lời gọi,
`--trace` = khung socket, tác vụ dài, CPU profile lúc khởi động) và `node ops\e2e\perf_redis.js` (thời gian Java của từng
lời gọi DgGov + kích thước trả về; đặt `DG_REDIS_PORT=6379` để nghe production, chỉ đọc).

| Mở menu lần đầu | trước | sau | nguyên nhân / cách sửa |
|---|---|---|---|
| Tham số dùng chung | 4,1 s | 0,19 s | đếm @@biến@@ (quét 19 MB) chạy đồng bộ mỗi 30 phút → làm nóng lúc Java khởi động, hết hạn thì trả số cũ + làm mới nền |
| Bảo mật & DLCN | 3,3 s | 0,1 s | `core.TTL(stale=)`: bản cũ trả ngay, nạp lại nền; một khóa duy nhất cho danh sách cột DLCN (khóa cũ theo `id(cat)` để lại một bản sao mỗi lần nạp catalog) |
| Lineage | 1,7 s | 0,17 s | catalog (~2 s) và đồ thị (~1,7 s) của studio có khóa riêng, hết hạn thì trả bản cũ + nạp nền (trước: người dùng chờ mỗi 5–10 phút, nạp catalog chặn cả đồ thị) |
| Chất lượng dữ liệu | 0,95 s | 0,08 s | bỏ `COUNT` trên `VW_DG_ASSET_SCORECARD` (0,74 s/lần), đếm trên scorecard đã cache |
| Trang tài sản (bảng) | 1,0 s | 0,2 s | index `UPPER(TABLE_CODE)` + 3 lời gọi chạy song song thay vì nối tiếp, hồ sơ tài sản chỉ hỏi 1 lần |
| Thu thập metadata | 0,32 s | 0,05 s | bộ đếm "chưa đăng ký" cache 60 s (bản cũ + nạp nền), xóa khi chạy thu thập xong |

- **Index Oracle** (`SQL\perf_20261126\deploy_idx.py bench|deploy|rollback`): `DG_IX_ALLTABLES_UTC` = `ALLTB_DEF_ALLTABLES001(UPPER(TABLE_CODE))`
  (1,16 triệu dòng; lấy cột của bảng 329 → 0 ms với ADMIN, 598 → 28 ms qua `VWSEC_ONLYROLE_MENUFIELDS`: trang tài sản, tab Dữ
  liệu, xem trước) và `DG_IX_DICTCOL_UTT` = `DICT_COLUMNS001(UPPER(TARGET_TABLE))` (sửa cột, gợi ý). `DS_PII_SCAN_RESULTS.FQN`
  quá dài để đánh index (ORA-01450), để nguyên (47 ms).
- **Khởi động trang**: cây bảng Database Explorer (~5 MB qua socket) không còn nạp lúc đăng nhập khi đang ở workspace, chỉ nạp khi
  mở giao diện cũ (`goShell`). Còn lại lúc khởi động là `NewUserMeta` (1,8 MB quyền của vai trò) và code giao diện cũ
  (FontAwesome SVG, `fnBuildUserPrivileges002`): luồng chính trình duyệt bận ~1 s, chưa sửa.
- **Java**: lời gọi DgGov ≥ 300 ms được ghi log `governance slow op <op> <ms>` (log file của Java: `E:\TEMP\app_data_gov.log`;
  `logs\java.out.log` chỉ nhận WARN trở lên); `GovernanceService.warmUp()` làm nóng scorecard,
  bảng menu, thuật ngữ, thống kê @@biến@@ ngay khi khởi động (~4 s, chạy nền).
- **Python**: `core.TTL(seconds, stale=...)` = trả bản cũ trong `stale` giây khi đang nạp lại nền, một người nạp khi chưa có, `clear()`
  thắng lần nạp đang chạy. Không dùng `stale` cho quyền / che dữ liệu (`access`, `masking`).

## Luồng biến đổi hằng ngày v5.1 (26/11/2026): thay PR_INSERT_DATA_VIEW_PV / PR_SYNC_REPORT / PR_SYNC_HIS của SingleStore

**Từ 27/11/2026 (theo yêu cầu): không có job lấy dữ liệu hằng ngày, chỉ lấy dữ liệu mẫu.** `DG_SETTING SOURCE_SYNC_MODE = SAMPLE`: mỗi bảng nguồn lấy `SOURCE_SYNC_SAMPLE_ROWS` dòng (mặc định 2.000; bảng có cột kỳ lấy ở kỳ mới nhất), bảng đã có dữ liệu thì giữ nguyên. Các job SOURCE_SYNC_DAILY, DAILY_PIPELINE_DD/BR_T1/BR/ALL đã xóa (bản lưu: E:\DATAGOV_ARCHIVE\v51_backup_20261126\dg_schedule_daily_jobs_deleted_20261127.json). Đồng bộ mẫu và luồng biến đổi chạy tay ở Giám sát → Luồng hằng ngày. Để chép đầy đủ: xóa giá trị SOURCE_SYNC_MODE (khi đó dùng cơ chế từng bảng bên dưới).

Chuỗi xử lý (chạy tay):

1. **Đồng bộ bảng nguồn** (`dg/source_sync.py`, cấu hình từng bảng trong `DG_SOURCE_SYNC`):
   - `FULL`: chép toàn bộ bảng. Chỉ lấy từ Iceberg khi Iceberg giữ đúng những gì SingleStore giữ (cùng số dòng, cùng `NGAY_CN` mới nhất, đủ cột). Trường hợp còn lại lấy từ SingleStore. Bảng không đổi thì bỏ qua (trạng thái `UNCHANGED`).
   - `PARTITION`: chỉ lấy những kỳ (`DATE_COLUMN`: DAY_KEY, MO_KEY, KY_CUOC...) mà model đọc (`dg/source_needs.py` phân tích SQL của 2.776 model và tính các biểu thức ngày cho hôm nay), cộng thêm `WINDOW_DAYS` kỳ mới nhất. Mỗi kỳ được so số dòng SingleStore / StarRocks / Iceberg để quyết định bỏ qua, chép nội bộ cụm hay chép từ SingleStore.
   - Mọi lần nạp đều đối soát số dòng trước khi thay dữ liệu thật. Bảng lỗi, hoặc vượt hạn mức (40 triệu dòng SingleStore một lượt, đổi được qua `SS_BUDGET_ROWS`), vẫn giữ dữ liệu cũ, mang trạng thái `ERROR`/`DEFERRED`/`PARTIAL` và không bao giờ bị nạp dở.
   - Đường chép từ SingleStore: `dg/ss_loader.py` (mysql.exe + một chuỗi đóng gói cho mỗi INSERT, chia mảnh, mảnh nào bị ngắt thì chạy lại). Các compute node StarRocks không kết nối được tới SingleStore, cổng Stream Load 8040 cũng đóng với máy này, và tài khoản SingleStore bị giới hạn 20% CPU (resource pool `npmran`). Đó là trần tốc độ hiện tại: khoảng 15–77 nghìn dòng/s.
   - Khung giờ yên lặng: `DG_SETTING SOURCE_SYNC_QUIET_HOURS` (mặc định 00:25-03:15, trùng lúc SingleStore chạy luồng của nó).
2. **Chốt biến @@**: nhóm từ khóa thắng `PARTB_STATIC_ALLCODES_PRO`, giống view `VW_PARTB_STATIC_ALLCODES` của SingleStore. Nguồn nhóm từ khóa đặt qua `DG_SETTING KEYWORD_GROUP_SOURCE`: `SS` là mặc định (khớp số liệu hiện hành), `ORACLE` là `VW_TBL_KEYWORD_GROUP`.
3. **Một DAG cho DD + BR_T1 + BR**: model dùng chung chỉ chạy một lần. Model đọc bảng nguồn chưa đủ dữ liệu thì bị bỏ qua (`SOURCE_INCOMPLETE`), kéo theo các model phụ thuộc.
4. **Đẩy báo cáo** (= PR_CLEAR_REPORT + PR_SYNC_REPORT): mỗi bảng đích được SWAP một lần. `VIEW_NAME` lấy theo `LEGACY_VIEW_CODE` (VW_*), số dòng phải khớp bảng model.
5. **Lưu lịch sử** (= PR_SYNC_HIS): gom delta của mọi model, rồi `INSERT OVERWRITE` (dynamic_overwrite) đúng các partition MO_KEY/THANG bị ảnh hưởng.

Lượt chạy theo lịch tự bỏ qua khi đang có lượt nạp lớn (`DG_PIPELINE_RUN` phase `SOURCE_SYNC`/`HIST_BACKFILL` đang `RUNNING`). Chạy tay: Giám sát → Luồng hằng ngày → "Chạy ngay". Đối chiếu với SingleStore trong giai đoạn chạy song song (`dg/parity.py`, bảng `DG_PARITY_RESULT`): Giám sát → thẻ "Đối chiếu với SingleStore". Chép lại lịch sử từ SingleStore: `source_sync.backfill_history_from_ss()`.

Không tạo lại các job lấy dữ liệu hằng ngày. SQL: `SQL\governance_20261126\02_transform_v51.sql`. Drop TBENGEN trên Oracle: `ops\maint\finish_tbengen_drop_20261126.ps1` (chạy với quyền elevated).

**Sự cố 27/11/2026 (do lượt nạp ban đầu của luồng này gây ra, máy ghi 10.165.11.204):** loader đặt dữ liệu ngay trong câu INSERT (24 MB/câu, tới 8 luồng × 3 bảng). FE ghi toàn văn mọi câu lệnh vào `fe.audit.log`, sinh khoảng 39 GB audit/ngày. Đĩa các FE follower đầy, FE .124 chết lúc ~08:53, mọi DDL/INSERT của cả cụm bị treo (SELECT vẫn chạy). Từ đó áp các quy tắc sau:
- Mỗi câu lệnh tối đa 2 MB, tối đa 2 luồng.
- Mỗi lượt có hạn mức câu lệnh SQL (`DG_SETTING SOURCE_SYNC_SQL_MAX_MB`, mặc định 512).
- Kiểm tra `SHOW FRONTENDS` trước lượt, trước mỗi bảng và cứ 30 giây trong lúc chép. Có FE chết hoặc journal lệch hơn 5.000 thì dừng ngay, không thử lại, bảng thật giữ nguyên (trạng thái `DEFERRED`).
- **Không nâng các giới hạn này để chép đầy đủ.** Muốn chép đầy đủ phải dùng Stream Load (cần mở 10.165.11.204 → CN :8040) hoặc để cụm tự kéo dữ liệu (Iceberg), và phải báo trước cho nhóm vận hành StarRocks.

## Backup Oracle

`ops\backup\oracle-backup.ps1`: RMAN nén toàn bộ DB + archivelog của khung giờ backup + controlfile/spfile, sau đó
`RESTORE DATABASE VALIDATE`, rồi xóa bản cũ hơn 15 ngày. Kết quả ở `E:\DATAGOV_BACKUP\rman`, tóm tắt ở `logs\oracle-backup.log`.
Lịch hằng tuần (Chủ nhật 01:00): chạy **một lần** `ops\backup\install-backup-task.ps1` trong cửa sổ Run as administrator.
Backup nằm cùng máy: hãy chép `E:\DATAGOV_BACKUP` sang máy/NAS khác để phòng mất máy.

## Cấu trúc thư mục

```
C:\app_datagov\
├─ datagov.cmd          điểm vào vận hành duy nhất
├─ ops\                 datagov.ps1 (supervisor), services.psd1 (cấu hình dịch vụ), README.md (file này)
├─ logs\                log mọi dịch vụ + supervisor + GC            (không commit)
├─ backup\              jars\ (tự động khi deploy), bản sao file cũ  (không commit)
├─ index.js, AuthorCache.js, globalStore_NoLDAP.js, util\, public\, node_modules\, package.json   ← web gateway (Node)
├─ datagov\             source Java (Maven) → build ra java\*.jar
├─ java\                runtime Java: jar đang chạy (+ *.new.jar chờ deploy)
├─ service\             Python: Ora2SrCompiler (Biến đổi dữ liệu, compiler), PubSubLineage (venv31317), requirements.txt
├─ SQL\                 baseline\ (script gốc của nhóm) + script DB theo đợt (deploy + rollback)
└─ document\            tài liệu
```

Chi tiết từng thư mục: `README.md` ở gốc dự án.

### Dọn thư mục 25/11/2026

309 mục (~22.000 file, 1,7 GB) không còn được dùng đã được **chuyển** (không xóa) sang
`E:\DATAGOV_ARCHIVE\app_datagov_cleanup_20261125\` (giữ nguyên đường dẫn tương đối): `manifest.csv` ghi lý do từng mục,
`restore.ps1` để khôi phục (tất cả, hoặc `-Only <đường dẫn>`). Gồm: biến thể LDAP cũ (`globalStore.js`, `node_LDAP\`, `CheckLDAP\`),
file test/log ở gốc, ~100 file `.class` rời + `java\src` (bản trước Maven), venv Python 3.10 và venv313, wheel cp310,
`golden\` (đầu ra `cli compile-batch`, sinh lại khi chạy), script deploy một lần đã chạy, các thư mục `public\` không được
phục vụ (`dist`, `switch`, `webfonts`, ...), file sao lưu/test trong `public\html|js|css` và thư viện JS/CSS trùng không trang
nào nạp (đã kiểm: 111 URL tài nguyên của các trang đang chạy đều trả 200), jar cũ (giữ 3 bản gần nhất khác nhau).

Bước tiếp theo (cần thống nhất với cả nhóm vì repo dùng chung trên Bitbucket): đưa web gateway Node vào `web\`
(cùng `node_modules`, `public`, `util`). Chỉ cần sửa `WorkDir` của 3 dịch vụ Node trong `services.psd1`.

## Thay đổi ngày 20/11/2026 (đo trên production)

| Hạng mục | Trước | Sau |
|---|---|---|
| SELECT qua PR_CRUD_HANDLER001 (bảng nhỏ / bảng 4 nghìn dòng, 1,2 MB) | 370–509 ms / 1.509 ms | 115 ms / 309 ms |
| Nạp lại quyền (GetAllRoles) | 8,1 s | 2,5 s |
| Khởi động toàn hệ thống | sleep cố định, 6 cửa sổ console | 22,8 s, chạy ẩn, có watchdog |
| JS trang đăng nhập qua mạng | 10,8 MB (có file nạp 2 lần) | 2,95 MB (gzip, bỏ trùng) |
| Redis | mở ra LAN, không mật khẩu | chỉ 127.0.0.1 |
| JVM | -Xms8g -Xmx28g | -Xms2g -Xmx12g, SoftMax 6g |
| Runtime | Java 17, Node 22 | Java 25 LTS, Node 24 LTS |
| Lỗ hổng npm | 20 (1 critical, 14 high) | 0 |
| FE | jQuery 1.12.4, jQuery UI 1.12.1 (CVE XSS) | jQuery 3.7.1, jQuery UI 1.14.2, Bootstrap JS 4.6.2, theme mới, Ctrl+K |
| Chịu tải (staging, 50 đồng thời) | chưa đo | 0 lỗi / 0 timeout, ~17 truy vấn/giây, p95 4,3 s với phản hồi 450 KB |
| Backup Oracle | không có | RMAN nén + kiểm tra toàn vẹn |

Rà soát tech-stack đầy đủ: `document\TECH_STACK_REVIEW_20261120.md`.
