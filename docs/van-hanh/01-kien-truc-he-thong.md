# 01 · Kiến trúc hệ thống

## 1. Tổng quan

DataGov gồm **7 dịch vụ** chạy trên một máy chủ Windows (cùng máy với CSDL Oracle), một **kho dữ liệu phân tích StarRocks**
ở cụm riêng, và một số hệ thống bên ngoài (VNPT SSO, SingleStore, máy chủ e-mail, Microsoft Teams).

```
                         Trình duyệt (người dùng)
                                   │  HTTP + Socket.IO, cổng 8080
                                   ▼
 ┌──────────────────────────── Máy chủ ứng dụng DataGov (Windows Server 2019) ─────────────────────────────┐
 │                                                                                                          │
 │  web  (Node 24, index.js :8080) ── trang, tệp tĩnh, đăng nhập, Socket.IO, tải lên/tải về                 │
 │   │        │                    └─ proxy /api/studio/*  (token → người dùng + vai trò, khóa nội bộ)       │
 │   │        ▼                                                    ▼                                         │
 │   │   redis (Redis 5, 127.0.0.1:6379) ◄─── pub/sub ───►  studio (Python 3.13, 127.0.0.1:8095)             │
 │   │     cache người dùng/quyền/menu,         │            compiler Oracle → StarRocks, model biến đổi,    │
 │   │     phiên, vé phiên Studio               │            SQL Workspace, che dữ liệu, lineage, chất lượng,│
 │   │        ▲      ▲        ▲                 │            thu thập metadata, lịch chạy, giám sát          │
 │   │        │      │        │                 │                                                            │
 │   │   java (Java 25)   authorcache    globalstore      lineage (Python)                                   │
 │   │   CRUD, phê duyệt,  (Node) quyền/   (Node) kiểm      phân tích lineage SQL                            │
 │   │   workspace, thông  menu theo vai   tra đăng nhập                                                     │
 │   │   báo, bộ lập lịch  trò                                                                               │
 │   │        │                                                                                              │
 │   │        ▼                                                                                              │
 │   │   Oracle  CDB VNPTDATA / PDB DATAGOV (127.0.0.1:1521), schema C##DATADMIN                             │
 │   │   metadata, quản trị, phân quyền, thủ tục PL/SQL                                                       │
 └───┼──────────────────────────────────────────────────────────────────────────────────────────────────────┘
     │                    │ studio, java (JDBC / MySQL protocol)
     ▼                    ▼
  VNPT SSO (CAS)     StarRocks — FE VIP 10.165.13.128:9030 (SQL) / :8030 (HTTP), DB vnptraw_daily
  id.vnpt.com.vn     ├─ catalog Iceberg (iceberg.vnptraw_daily) trên MinIO 10.165.13.127:9000
                     └─ SingleStore 10.144.101.139:3306 (nguồn của luồng hằng ngày, đang lấy mẫu)
```

Đặc điểm chính:

- **Một cổng duy nhất cho người dùng**: 8080. Redis và studio chỉ nghe trên `127.0.0.1`, không mở ra mạng.
- **Node không tự truy cập CSDL nghiệp vụ**: yêu cầu đi qua Redis (pub/sub) tới Java, hoặc qua proxy có xác thực tới studio.
- **Dữ liệu phân tích nằm trên StarRocks**; Oracle giữ metadata, quy tắc, phân quyền, lịch sử phê duyệt, cấu hình.
- Mọi dịch vụ được một **supervisor** (`ops\datagov.ps1`) bật theo tầng và một **watchdog** tự khởi động lại khi chết.

## 2. Các dịch vụ

Cấu hình duy nhất: [ops/services.psd1](../../ops/services.psd1).

| Tầng | Dịch vụ | Chạy gì | Thư mục làm việc | "Sẵn sàng" khi |
|---|---|---|---|---|
| 1 | `redis` | `C:\Redis\redis-server.exe redis.windows.conf` (Redis 5, 127.0.0.1:6379) | `C:\Redis` | trả lời PING |
| 2 | `java` | `java\datagov-2.0.0-jar-with-dependencies.jar` (Temurin 25, ZGC, heap 2–12 GB, mềm 6 GB) | `java\` | đã subscribe kênh `SubToDB` |
| 2 | `authorcache` | `AuthorCache.js` (Node 24) | gốc dự án | đã subscribe `SubCliLoad` |
| 2 | `globalstore` | `globalStore_NoLDAP.js` (Node 24) | gốc dự án | đã subscribe `SubCheckUser` |
| 2 | `lineage` | `service\PubSubLineage\pubsublineage.py` (Python 3.13.17) | `service\PubSubLineage` | đã subscribe `pubsub_lineage_channel_in` |
| 2 | `studio` | `python -m Ora2SrCompiler.cli studio-server --port 8095` | `service\` | `/api/studio/health` trả lời |
| 3 | `web` | `index.js` (Node 24, cổng 8080) | gốc dự án | trang đăng nhập trả 200 |

- `java`, `lineage`, `studio` chờ Oracle mở cổng `127.0.0.1:1521` trước khi chạy (quan trọng sau khi khởi động lại máy).
- `web` khởi động sau cùng vì lúc khởi động nó phát lệnh nạp lại cache, cần Java và các dịch vụ Node đã nghe.
- Runtime portable: Java `C:\tools\jdk-25.0.5+8`, Node `C:\tools\node-v24.22.3-win-x64`,
  Python `C:\tools\python-3.13.17` (venv `service\PubSubLineage\venv31317`), Maven `C:\tools\apache-maven-3.9.16`.

### 2.1 Vai trò từng thành phần

**web — gateway Node (`index.js`)**
- Phục vụ giao diện (`public\css|js|img|html|vendor|fonts`), nén gzip, cache tĩnh.
- Đăng nhập bằng tài khoản nội bộ (sự kiện socket `login`) hoặc VNPT SSO (CAS, đường dẫn `/loginSSO`); quản lý phiên.
- Chuyển yêu cầu của giao diện tới Java qua Redis: dữ liệu bảng (`DataIn`), quản trị dữ liệu (`DgGov` — chỉ các thao tác
  và tham số có trong danh sách cho phép), đổi mật khẩu, nạp lại cache.
- Cấp **vé phiên Studio** (`RequestStudioTicket`) cho socket đã đăng nhập, và proxy `/api/studio/*` tới studio: đổi vé thành
  người dùng + vai trò, xóa mọi header danh tính do trình duyệt gửi, gắn khóa nội bộ.
- Tải lên (`/upload`, `/uploadDoc`, `/uploadDataset`) và tải về tài liệu (`/downloadDocument`).

**java — dịch vụ nghiệp vụ** (`datagov\` → `java\*.jar`)
- Thực thi CRUD trên Oracle qua thủ tục `PR_CRUD_HANDLER001`, trả dữ liệu lưới, xuất Excel.
- `GovernanceService`: phê duyệt maker – checker (lưu trên bảng có cổng duyệt thành đề xuất `DICT_CHANGE_REQUEST`, áp dụng
  khi được duyệt, người đề xuất không tự duyệt), chế độ khẩn cấp, kiểm tra quyền ghi (`AUTHZ_MODE`).
- `WorkspaceService`, `Insights`, `Stewardship`: chỉ mục danh mục, hồ sơ tài sản, thuật ngữ, dữ liệu bảng tham số, quy tắc
  chất lượng (sinh SQL kiểm tra từ biểu mẫu), người dùng, tổ chức, nhật ký kiểm toán.
- `Notifier`: thông báo trong ứng dụng (`DG_NOTIFICATION`), e-mail (SMTP) và Microsoft Teams (webhook) khi được bật.
- `CacheChangeWatcher`: mỗi 15 s kiểm tra 14 bảng nhỏ (người dùng, vai trò, quyền, menu, LOV…), có thay đổi thì phát
  `DgCacheChanged` để web nạp lại cache (không cần "Recache Redis" bằng tay).
- Bộ lập lịch cũ: `SchedulerEngine` (thông báo định kỳ `TB_NOTIFICATION`) và `SyncTableSchedulerEngine` (đồng bộ bảng theo
  `SYNC_TBL_GOV_AND_LAKE.SYNC_FREQUENCY`).
- Log ứng dụng đầy đủ: `E:\TEMP\app_data_gov.log`; `logs\java.out.log` chỉ nhận WARN trở lên.

**authorcache, globalstore — dịch vụ Node phụ**
- `AuthorCache.js` dựng cache quyền / menu theo vai trò trong Redis (`GlobalRole~<vai trò>`).
- `globalStore_NoLDAP.js` kiểm tra tài khoản và mật khẩu (bcrypt) khi đăng nhập, dựng cache `GlobalUser~<tài khoản>`.

**lineage — dịch vụ lineage SQL** (`service\PubSubLineage`): nhận câu SQL qua kênh Redis, trả về quan hệ bảng / cột cho
các màn hình cũ. Cấu hình trong `.env` (kết nối Oracle, Redis, thư mục log `E:\TEMP\LOG_PubSubLineage\`).

**studio — nền tảng Python** (`service\Ora2SrCompiler`)
- Compiler Oracle SQL → StarRocks SQL, quản lý model biến đổi (`DG_SQL_MODEL`, 2.776 model), chạy thử, nạp dữ liệu
  (CTAS bảng tạm → kiểm tra chất lượng nếu bật → SWAP nguyên tử), DAG phụ thuộc, lập lịch cron, giám sát lượt chạy.
- Gói `dg\` (API `/api/studio/dg/*`): SQL Workspace, che dữ liệu, bảo mật & DLCN, vai trò × menu, lineage toàn cục, thu
  thập metadata, chất lượng theo lịch, tham số `@@`, đồng bộ bảng nguồn, đối chiếu với SingleStore, tìm kiếm.
- Bộ lập lịch nội bộ chạy các dòng `DG_SCHEDULE` và lịch của từng model (tắt được bằng biến môi trường `ORA2SR_DG_SCHEDULER=0`).
- Log: `logs\studio.out.log`, `logs\studio.err.log`; nhật ký kiểm toán của studio (mọi lần chạy thử, lưu, nạp, truy vấn)
  ghi vào `service\Ora2SrCompiler\logs\studio_audit.jsonl` (đổi được bằng `[studio] audit_log` trong `ora2sr.ini`).

## 3. Hệ thống bên ngoài và cổng mạng

| Từ | Tới | Cổng | Mục đích |
|---|---|---|---|
| Người dùng | Máy chủ DataGov | 8080 (HTTP) | Giao diện web + Socket.IO |
| Trình duyệt | `https://id.vnpt.com.vn/cas` | 443 | Đăng nhập VNPT SSO; địa chỉ quay về cấu hình ở `MainParams.js` (`ServerName` + cổng web) |
| java, studio, lineage | Oracle `127.0.0.1` (PDB `DATAGOV`) | 1521 | Metadata, quản trị, PL/SQL |
| studio | StarRocks FE VIP `10.165.13.128` | 9030 (SQL), 8030 (HTTP) | Truy vấn, nạp model, thu thập metadata, chất lượng |
| studio | SingleStore `10.144.101.139` | 3306 | Đồng bộ bảng nguồn (hiện chỉ lấy mẫu) |
| java | Máy chủ SMTP (tùy chọn) | theo cấu hình | Gửi e-mail thông báo |
| java | Microsoft Teams webhook (tùy chọn) | 443 | Gửi thông báo vào kênh |
| (chỉ nội bộ máy) | Redis `127.0.0.1:6379`, studio `127.0.0.1:8095` | — | Không mở ra mạng |

Ghi nhận hạ tầng (đo ngày 26/11/2026): các compute node StarRocks (10.165.13.120–123) không kết nối được tới SingleStore, cổng
Stream Load 8040 của CN không mở với máy này; chỉ FE VIP (9030/8030) và MinIO (9000) đến được. Đây là giới hạn tốc độ của
đường chép dữ liệu SingleStore → StarRocks.

## 4. Luồng xử lý chính

### 4.1 Đăng nhập
1. Trình duyệt mở `http://<máy chủ>:8080/` → `MainLogin.html`.
2. Tài khoản nội bộ: socket `login` → Redis `SubCheckUser` → `globalstore` kiểm tra `SECTB_USER_DEF` (mật khẩu bcrypt,
   `USER_STATUS = 'Enable'`) → trả quyền, menu, phiên. Tên đăng nhập được chuyển thành chữ hoa.
3. SSO: nút **Đăng nhập qua VNPT SSO (CAS)** → `/loginSSO` → CAS xác thực → quay về DataGov, tài khoản phải tồn tại trong `SECTB_USER_DEF`.
4. Mỗi tài khoản chỉ có **một phiên**: đăng nhập ở máy mới khi máy cũ còn hoạt động trong 5 phút gần nhất bị từ chối; nếu máy cũ
   đã rảnh thì máy cũ bị đăng xuất. Không thao tác 60 phút thì tự đăng xuất.

### 4.2 Một thay đổi dữ liệu quản trị (maker – checker)
1. Giao diện gửi sự kiện socket `DgGov` (ví dụ `proposeRows`, `proposeAsset`, `proposeColumns`).
2. `index.js` chỉ chuyển tiếp thao tác và tham số có trong danh sách cho phép, gắn người dùng lấy từ phiên đã xác thực.
3. Java kiểm tra quyền, tạo đề xuất `DICT_CHANGE_REQUEST` (kèm diff), gửi thông báo cho người duyệt.
4. Người duyệt bấm **Duyệt và áp dụng** → Java phát lại thay đổi vào bảng thật trong một giao dịch, ghi lịch sử, báo người đề xuất.

### 4.3 Truy vấn và biến đổi dữ liệu (studio)
1. Giao diện xin vé phiên qua socket `RequestStudioTicket` (Redis `studio_tkt:<token>`).
2. Gọi `/api/studio/...` kèm header `X-Studio-Token`; Node đổi thành `X-Studio-User`, `X-Studio-Role` và khóa nội bộ.
3. studio xác định **mức dùng** (Chỉ xem / Phân tích / Kỹ sư / Quản trị) từ vai trò, kiểm tra quyền từng API.
4. SQL Workspace: một câu đọc (SELECT / WITH) chạy bằng tài khoản StarRocks chỉ đọc `studio_ro`; kết quả được che DLCN theo
   nguồn gốc cột; mỗi lần chạy ghi `DG_SQLWS_HISTORY` và nhật ký kiểm toán.
5. Nạp model: biên dịch SQL Oracle → StarRocks, tạo bảng tạm, (nếu bật `DQ_GATE`) chạy quy tắc mức Nghiêm trọng trên bảng tạm,
   SWAP nguyên tử vào bảng đích, đẩy bảng báo cáo / lưu lịch sử nếu được cấu hình, ghi lượt chạy.

### 4.4 Luồng biến đổi hằng ngày (v5.1)
Đồng bộ bảng nguồn → Chốt biến `@@` → Chạy DAG model (DD + BR_T1 + BR, model dùng chung chạy một lần) → Đẩy báo cáo
(SWAP từng bảng đích) → Lưu lịch sử (INSERT OVERWRITE đúng phân vùng). **Hiện trạng**: theo quyết định ngày 27/11/2026, không có
lịch chạy hằng ngày; `SOURCE_SYNC_MODE = SAMPLE` (mỗi bảng nguồn 2.000 dòng mẫu); luồng chỉ chạy tay ở
*Giám sát & lịch chạy → Luồng hằng ngày & Nguồn*. Chi tiết: [ops/README.md](../../ops/README.md), mục "Luồng biến đổi hằng ngày v5.1".

## 5. Dữ liệu và bảng chính trên Oracle (schema C##DATADMIN)

| Nhóm | Bảng / view | Nội dung |
|---|---|---|
| Người dùng & quyền | `SECTB_USER_DEF`, `SECTB_ROLE_DEF`, `SECTB_ROLE_PRIVILEGES`, `PARTB_MENU_DEF` | Tài khoản (một vai trò / người), 22 vai trò, quyền theo bảng, 133 menu |
| | `DG_ROLE_ACCESS` | Menu và tính năng của từng vai trò trên giao diện mới (không có dòng = mặc định theo mức) |
| Phê duyệt | `DICT_CHANGE_REQUEST` | Đề xuất thay đổi: payload, diff, trạng thái, người duyệt, kết quả áp dụng |
| | `DG_APPROVAL_GATE`, `DG_SETTING` | Cổng duyệt theo bảng (21 dòng thiết lập riêng), chính sách chung |
| | `DG_AUTHZ_LOG` | Truy cập bảng ngoài quyền của vai trò |
| Danh mục | `DG_ASSET` (949 hồ sơ), `DICT_COLUMNS001` (từ điển cột), `TBL_BUSINESS_GLOSSARY` (4.265 thuật ngữ) | Hồ sơ tài sản, cột, thuật ngữ |
| | `DG_HARVEST_RUN`, `DG_HARVEST_TABLE`, `DG_HARVEST_COLUMN` | Kết quả thu thập metadata kho |
| Chất lượng | `DS_DQ_TECHNICAL_RULE` (271 quy tắc), `DS_DQ_SUMMARY`, `DG_DQ_RUN` | Quy tắc, kết quả, lượt chạy |
| Bảo mật | `DG_MASK_POLICY` (8 chính sách), `DG_COLUMN_PII`, `DG_COLUMN_PII_LOG`, `DS_PII_SCAN_RESULTS` | Che dữ liệu, quyết định DLCN của steward, kết quả máy quét |
| Biến đổi | `DG_SQL_MODEL`, `DG_PIPELINE_RUN`, `DG_SOURCE_SYNC` (268 bảng nguồn), `DG_PARITY_RESULT`, `TBL_INSERT_COUNT_LOG_HIST` | Model, lượt chạy luồng, cấu hình đồng bộ nguồn, đối chiếu, lịch sử nạp |
| Tham số | `PARTB_STATIC_ALLCODES` (nhóm `DYNAMIC_SYSTEMVAR`), `PARTB_STATIC_ALLCODES_PRO` | Biến `@@` (bản Oracle và bản StarRocks) |
| SQL Workspace | `DG_SQLWS_QUERY`, `DG_SQLWS_HISTORY` | Câu đã lưu, lịch sử chạy |
| Lịch & thông báo | `DG_SCHEDULE`, `DG_NOTIFICATION`, `DG_NOTIFY_SEEN` | Lịch thu thập / chất lượng, thông báo |

Script tạo / sửa các bảng trên nằm trong `SQL\` theo từng đợt (mỗi đợt có file deploy và rollback):
`SQL\governance_20261120\`, `SQL\governance_20261125\`, `SQL\governance_20261126\`, `SQL\perf_20261120\`, `SQL\perf_20261126\`.

## 6. Cấu trúc thư mục mã nguồn

```
C:\app_datagov\
├─ datagov.cmd               điểm vào vận hành duy nhất (→ ops\datagov.ps1)
├─ index.js                  web gateway (Node)
├─ AuthorCache.js            cache quyền / menu
├─ globalStore_NoLDAP.js     đăng nhập, kiểm tra người dùng
├─ MainParams.js             cổng web, CAS, thư mục tải lên
├─ util\                     module Node (redisClient, studioProxy, uploadHandler…)
├─ public\                   giao diện: html\, js\main\ (dg-workspace.js…), js\studio\, css\, vendor\
├─ datagov\                  mã nguồn Java (Maven)
├─ java\                     jar đang chạy + ParamJdbc.properties
├─ service\Ora2SrCompiler\   nền tảng Python (studio, compiler, dg\, tests\, plsql\)
├─ service\PubSubLineage\    dịch vụ lineage + venv31317
├─ SQL\                      script CSDL theo đợt (deploy + rollback)
├─ ops\                      supervisor, cấu hình dịch vụ, staging, e2e (kiểm thử), backup, tools, maint
├─ document\                 tài liệu thiết kế, hướng dẫn tự sinh
├─ docs\                     bộ tài liệu này
├─ logs\                     log dịch vụ (không commit)
└─ backup\                   jar cũ, bản sao trước khi sửa (không commit)
```
