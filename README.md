# DataGov — nền tảng quản trị dữ liệu

Danh mục dữ liệu, thuật ngữ, chất lượng, bảo mật, phê duyệt thay đổi (maker–checker) và biến đổi dữ liệu
Oracle → StarRocks, trên cùng một giao diện web.

Cài đặt trên máy mới: xem [INSTALL.md](INSTALL.md).

## Chạy và vận hành

Mọi thao tác đi qua **một** lệnh (chi tiết: [ops/README.md](ops/README.md)):

```
datagov status | start | stop | restart [dịch vụ...] | logs <dịch vụ> [-Follow]
```

7 dịch vụ (cấu hình duy nhất ở [ops/services.psd1](ops/services.psd1)):

| Dịch vụ | Chạy gì | Thư mục làm việc |
|---|---|---|
| redis | Redis 5 (cache, pub/sub, phiên) | `C:\Redis` |
| java | `java\datagov-2.0.0-jar-with-dependencies.jar` (Java 25) | `java\` |
| authorcache, globalstore | `AuthorCache.js`, `globalStore_NoLDAP.js` (Node 24) | gốc dự án |
| lineage | `service\PubSubLineage\pubsublineage.py` | `service\PubSubLineage\` |
| studio | `Ora2SrCompiler` studio-server, cổng 8095 (màn hình *Biến đổi dữ liệu*) | `service\` |
| web | `index.js`, cổng 8080 | gốc dự án |

Có watchdog tự khởi động lại dịch vụ chết; log nằm ở `logs\`.

## Cấu trúc thư mục

```
app_datagov\
├─ datagov.cmd                 điểm vào vận hành duy nhất (→ ops\datagov.ps1)
├─ RunServer_DATAGOV.bat       = datagov start   (giữ cho thói quen cũ)
├─ KillServer_DATAGOV.bat      = datagov stop
│
├─ index.js                    web gateway Node: HTTP 8080, Socket.IO, proxy /api/studio, API quản trị (DgGov)
├─ AuthorCache.js              cache quyền/menu theo vai trò (Redis)
├─ globalStore_NoLDAP.js       đăng nhập, phiên, kiểm tra người dùng
├─ MainParams.js, logger.js    cấu hình và log dùng chung của Node
├─ util\                       module Node (redisClient, htmlFileCache, studioProxy, uploadHandler, ...)
├─ package.json, package-lock.json, node_modules\   (node_modules được commit theo quy ước của nhóm)
│
├─ public\                     front-end (chỉ các thư mục css, js, img, html, vendor được phục vụ)
│  ├─ html\                    MainLogin.html (trang khởi động), MainTable.html, sql_studio.html, studio_monitor.html, ...
│  ├─ js\main\                 dg-workspace.js (giao diện chính), dg-ws-govern.js / dg-ws-admin.js (trang v4), dg-governance.js, mainchat.js, ...
│  ├─ js\studio\               sql_studio.js (Biến đổi dữ liệu), sql_workspace.js (SQL Workspace), studio_monitor.js
│  ├─ css\                     datagov-theme.css, dg-workspace.css, sql_studio.css, ... + thư viện
│  └─ vendor\                  Monaco, Tabulator, ...
│
├─ datagov\                    mã nguồn Java (Maven): cd datagov && mvn -B package
├─ java\                       runtime Java: jar đang chạy + ParamJdbc.properties (deploy: *.new.jar → datagov restart java)
│
├─ service\
│  ├─ Ora2SrCompiler\          compiler Oracle → StarRocks, sinh view, studio-server, chạy hằng ngày, tests\, plsql\n│  │  └─ dg\                  API nền tảng /api/studio/dg/*: SQL Workspace, che dữ liệu, phân quyền, lineage, thu thập metadata, chất lượng theo lịch
│  ├─ PubSubLineage\           dịch vụ lineage SQL (.env.example; venv31317 không commit)
│  └─ requirements.txt         gói Python của venv production
│
├─ SQL\
│  ├─ baseline\                script gốc của hệ thống (bảng, thủ tục, package bảo mật)
│  ├─ governance_20261120\     quản trị dữ liệu: 01–07 deploy, 94–99 rollback, run_sql.py
│  └─ perf_20261120\           tối ưu PR_CRUD_HANDLER001 / PR_QUERY_FRJSON009 (deploy_perf.py)
│
├─ ops\                        datagov.ps1, services.psd1, staging\, e2e\ (test), backup\ (RMAN), tools\ (gen-password)
├─ document\                   tài liệu thiết kế, metamodel, đánh giá
│
├─ logs\                       (không commit) log dịch vụ, supervisor, GC
└─ backup\                     (không commit) jar cũ do deploy tự lưu (giữ 3 bản), bản sao trước khi sửa
```

## Quy ước

- **Không commit**: thông tin đăng nhập (`ParamJdbc.properties` đã mã hóa, `.env`, `ora2sr.ini`, `.studio_internal_key`),
  venv Python, `__pycache__`, jar/`.class`, log, `backup\`. Xem `.gitignore`.
- File sao lưu (`*_bk`, `*.bak`, `*_org`) không để trong thư mục mã nguồn: dùng git hoặc `backup\`.
- Sửa `index.js`: op/tham số mới của sự kiện `DgGov` phải được thêm vào danh sách cho phép, nếu không giao diện sẽ treo im lặng.
- Front-end: tăng `?v=` của file JS/CSS trong `MainLogin.html` khi sửa, để trình duyệt tải bản mới.
- Kiểm thử: `ops\e2e\` (Node + Playwright, staging cổng 8081) và `service\Ora2SrCompiler\tests\`.

File đã bỏ khi dọn thư mục ngày 25/11/2026 nằm ở `E:\DATAGOV_ARCHIVE\app_datagov_cleanup_20261125\`
(`manifest.csv` ghi lý do, `restore.ps1` để khôi phục).
