# Phân quyền SQL Studio (19/11/2026)

Áp dụng cho trang `/html/sql_studio.html` và API `/api/studio/*` (Node proxy → `studio_server.py` cổng 8095).

## 1. Cách xác thực

```
Màn hình DataGov (đã đăng nhập, có socket)
   │ bấm "⚡ SQL Studio" → socket.emit("RequestStudioTicket")
   ▼
Node index.js: user lấy từ Socket2User (socket đã qua kiểm tra mật khẩu / SSO), sinh token ngẫu nhiên
   → Redis  studio_tkt:<token> = user   (hết hạn 12 giờ kể từ lần dùng cuối)
   ▼
Tab Studio mở /html/sql_studio.html#t=<token>   (fragment không gửi lên server, bị xoá khỏi thanh địa chỉ)
   │ mọi request gửi header X-Studio-Token
   ▼
Node util/studioProxy.js: token → user → role (Redis GlobalUser~<user>.Role, đọc lại mỗi request)
   xoá mọi header X-Studio-* trình duyệt gửi, gắn X-Studio-User / X-Studio-Role / X-Studio-Internal-Key
   ▼
studio_server.py (chỉ nghe 127.0.0.1): từ chối mọi request thiếu khoá nội bộ; role → cấp → quyền
```

- Khoá nội bộ: file `service/Ora2SrCompiler/.studio_internal_key` (studio_server tự tạo lần đầu chạy, đã git-ignore). Node và Java bridge đọc cùng file. Có thể đặt qua biến môi trường `ORA2SR_STUDIO_INTERNAL_KEY` (Python, Java) / `STUDIO_INTERNAL_KEY` (Node).
- Java `StarRocksStudioBridge` gọi trực tiếp cổng 8095 với role `SERVICE`.
- Mọi thao tác ghi và mọi lần bị từ chối được ghi vào `service/Ora2SrCompiler/logs/studio_audit.jsonl`.

## 2. Cấp quyền

| Thao tác | Chỉ xem | DA | DE | ADMIN | SERVICE (Java) |
|---|:-:|:-:|:-:|:-:|:-:|
| Xem model, cây DAG, lineage, biến, lịch sử job; kiểm tra cú pháp (LIMIT 0) | ✓ | ✓ | ✓ | ✓ | ✓ |
| Chạy thử dữ liệu thật (Preview ≤ 1.000 dòng, tối đa 2 truy vấn/người, 6 toàn hệ thống) | | ✓ | ✓ | ✓ | ✓ |
| Kiểm tra / chạy thử trên DB sandbox (`[studio] sandbox_dbs`) | | ✓ | ✓ | ✓ | ✓ |
| Đọc Excel, kiểm tra (dry-run) tham số CalcMap, sinh SQL từ CalcMap | | ✓ | ✓ | ✓ | ✓ |
| Ghi bảng tham số CalcMap (`PARATB_ENGINE_CALCMAP001`) | | ✓ | ✓ | ✓ | ✓ |
| Lưu model **của chính mình** chưa vào production (*) | | ✓ | ✓ | ✓ | ✓ |
| Lưu mọi model, chuyển view CalcMap sang SQL Studio | | | ✓ | ✓ | ✓ |
| Nạp dữ liệu (Nạp lên SR), chạy DAG cho view/purpose chỉ định | | | ✓ | ✓ | ✓ |
| Lập lịch cron, freeze biến động, transform-sql, làm mới cache | | | ✓ | ✓ | ✓ |
| Chạy DAG toàn kho (không lọc view/purpose) | | | | ✓ | ✓ |
| Ghi đè biến `@@VAR@@` khi nạp bảng production | | | | ✓ | ✓ |
| Tự truyền SQL / bảng đích / danh sách tỉnh khi chạy job, chạy đồng bộ | | | | | ✓ |

(*) Model **production** với DA (chỉ DE/ADMIN được sửa): view thuộc CalcMap hoặc registry sinh view, đã có `SR_ARTIFACT`, của người khác (`DG_SQL_MODEL.CREATED_USER`), đang bật lịch, nằm trong `TBL_DS_PURPOSE_CODE`, hoặc đang được view khác dùng. DA mở được để xem và "lưu thành" tên mới.

Chốt chặn chung (mọi cấp): chỉ một câu `SELECT` / `WITH … SELECT`; cấm `FILES()`, `S3()`, `HDFS()`… (đọc file trên máy StarRocks); job chỉ nạp vào bảng `TBENGEN_*` và chỉ từ artifact `VERIFIED + cutover` mới hơn lần sinh view thành công gần nhất; khoá nạp bù phải là tên cột; mỗi bảng chỉ một job Studio tại một thời điểm; mỗi lúc một Daily DAG.

## 3. Ánh xạ role → cấp

Mặc định (`studio_auth.py`), theo `SECTB_ROLE_DEF`:

| Cấp | Role |
|---|---|
| ADMIN | `ADMIN`, `VNPT_ADMIN`, `SYSTEMOWNER` |
| DE | `VNPT_DE` (tạo 19/11/2026, quyền menu = `VNPT_PARAM` ∪ `VNPT_EXTRACTOR`), `DE`, `VNPT_EXTRACTOR`, `VNPT_IT_JOB`, `VNPT_PARAM_ADMIN` |
| DA | `VNPT_DA`, `DA`, `VNPT_DA_PARAM`, `VNPT_PARAM`, `VNPT_LEAD`, `VNPT_USE_EDITOR`, `VNPT_STEWARD`, `STEWARD_ADMIN`, `VNPT_CREATE_VIEW`, `VNPT_IT`, `ADMIN_BI` |
| Chỉ xem | `VNPT_VIEWER`, `VNPT_VIEWER_BGD`, `VNPT_READ`, `RBVIEWER`, `RBADMIN` và mọi role khác |

Đổi trong `ora2sr.ini` (mỗi dòng thay toàn bộ danh sách của cấp đó), rồi khởi động lại studio server:

```ini
[studio_roles]
de = VNPT_DE, VNPT_EXTRACTOR, VNPT_IT_JOB, VNPT_PARAM_ADMIN
da = VNPT_DA, VNPT_PARAM, VNPT_USE_EDITOR
; NONE = role không liệt kê thì không mở được Studio
default_tier = VIEWER

[studio]
sandbox_dbs = sr_load_sandbox
```

Role `VNPT_DE` đã có trong `SECTB_ROLE_DEF` (80 quyền menu trong `SECTB_ROLE_PRIVILEGES`): gán cho thành viên nhóm DE qua màn hình quản trị người dùng. Gỡ: `DELETE FROM SECTB_ROLE_PRIVILEGES WHERE ROLE_CODE='VNPT_DE'; DELETE FROM SECTB_ROLE_DEF WHERE ROLE_CODE='VNPT_DE';`

Preview / kiểm tra cú pháp / đọc catalog dùng tài khoản StarRocks `studio_ro` (role `studio_readonly`: chỉ SELECT trên `vnptraw_daily` và `sr_load_sandbox`), cấu hình ở mục `[starrocks_ro]` của `ora2sr.ini`. Nạp dữ liệu vẫn dùng tài khoản chính.

## 4. Triển khai

1. Khởi động lại `run_studio_server.bat` (tạo file khoá nội bộ ở lần chạy đầu).
2. Khởi động lại Node (`index.js`) — cần cho proxy mới, sự kiện `RequestStudioTicket` và bản vá đăng nhập.
3. Người dùng tải lại màn hình DataGov (F5) để có `mainchat.js` mới; nút cũ `?user=` không còn tác dụng.
4. Java: `StarRocksStudioBridge` và `StateInsertData` đã sửa trong mã nguồn; cần build và thay jar thì mới có hiệu lực.
5. Kiểm tra: `venv313\Scripts\python.exe -I service\Ora2SrCompiler\tests\test_studio_auth.py` (không truy cập DB).
