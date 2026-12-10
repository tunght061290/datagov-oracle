# Cài đặt DataGov (bản Oracle) trên máy mới

Repo này **không chứa mật khẩu, khóa hay file jar đã build**. Các file cấu hình chỉ có bản mẫu `*.example`,
trong đó ô mật khẩu/user để trống: khi cài thì copy ra file thật và điền lại.

## 1. Phần mềm cần có

| Thành phần | Phiên bản | Đường dẫn mặc định trong `ops\services.psd1` |
|---|---|---|
| JDK | 25 (Temurin; mã nguồn biên dịch mức 17) | `C:\tools\jdk-25.0.5+8` |
| Maven | 3.9+ (chỉ để build jar) | `C:\tools\apache-maven-3.9.16` |
| Node.js | 24 LTS (tối thiểu 22) | `C:\tools\node-v24.22.3-win-x64` |
| Python | 3.13 | `C:\tools\python-3.13.17` |
| Redis | 5.x cho Windows, cổng 6379 | `C:\Redis` |

Cơ sở dữ liệu (cài riêng, không nằm trong repo):

- **Oracle**: PDB `DATAGOV`, schema `C##DATADMIN` chứa toàn bộ bảng, view, PL/SQL của DataGov.
- **StarRocks** (FE cổng 9030, DB `vnptraw_daily`), và SingleStore nếu còn dùng luồng cũ.

## 2. Lấy mã nguồn

Khuyến nghị clone vào đúng `C:\app_datagov`, vì các script vận hành dùng đường dẫn tuyệt đối này
(xem mục 7 nếu muốn đặt ở chỗ khác):

```
git clone https://github.com/tunght061290/datagov-oracle.git C:\app_datagov
```

## 3. Dựng cơ sở dữ liệu Oracle

Cách chắc chắn nhất là chuyển nguyên schema từ máy đang chạy bằng Data Pump:

```
expdp C##DATADMIN@<may-cu>/DATAGOV schemas=C##DATADMIN directory=DATA_PUMP_DIR dumpfile=datagov.dmp logfile=exp.log
impdp C##DATADMIN@<may-moi>/DATAGOV schemas=C##DATADMIN directory=DATA_PUMP_DIR dumpfile=datagov.dmp logfile=imp.log
```

Thư mục `SQL\` chứa script nền (`SQL\baseline`) và các bản nâng cấp theo đợt (`SQL\governance_*`,
`SQL\perf_*`, `SQL\cleanup_*`). Dùng chúng khi dựng DB trắng hoặc khi cần nâng cấp schema; chạy theo
thứ tự tên file trong từng thư mục. Các gói PL/SQL của bộ biên dịch Oracle → StarRocks nằm ở
`service\Ora2SrCompiler\plsql\`.

## 4. Điền cấu hình (các ô để trống)

| Copy từ | Thành | Cần điền |
|---|---|---|
| `java\ParamJdbc.properties.example` | `java\ParamJdbc.properties` | Oracle (`serverName`, `Pwd`), StarRocks (`jdbcUrl_SS*`, `userName_SS*`, `password_SS*`), Redis BI, `SyncRoleApiToken` |
| `service\Ora2SrCompiler\ora2sr.ini.example` | `service\Ora2SrCompiler\ora2sr.ini` | `dsn` Oracle (mật khẩu sau dấu `/`), `[starrocks]`, `[singlestore]` |
| `service\PubSubLineage\.env.example` | `service\PubSubLineage\.env` | `DB_PASSWORD`, `DB_URI` |

**Mật khẩu trong `ParamJdbc.properties` phải là chuỗi đã mã hóa**, áp dụng cho `Pwd`, `userName_SS*`
và `password_SS*`. Sau khi build jar ở bước 5, tạo chuỗi mã hóa bằng lệnh:

```
java -cp java\datagov-2.0.0-jar-with-dependencies.jar vnpt.coe.bigdata.job.GenAppPassword param-jdbc <mat-khau>
```

Lệnh này in ra chuỗi mã hóa, dán vào ô tương ứng. Còn `ora2sr.ini` và `.env` thì điền mật khẩu
dạng thường. Mọi khóa trong `ora2sr.ini` cũng có thể đặt bằng biến môi trường `ORA2SR_<SECTION>_<KEY>`,
ví dụ `ORA2SR_STARROCKS_PASSWORD`.

Biến môi trường nên đặt cho tiến trình web (Node):

- `DG_SESSION_SECRET`: chuỗi ngẫu nhiên dài để ký session.
- `DG_AUTH_SECRET`: khóa dự phòng, hiện chưa có mã nào dùng.

Khóa nội bộ Studio `service\Ora2SrCompiler\.studio_internal_key` được tạo tự động ở lần chạy đầu.

## 5. Build và cài thư viện

```
:: Java -> java\datagov-2.0.0-jar-with-dependencies.jar
cd C:\app_datagov\datagov
C:\tools\apache-maven-3.9.16\bin\mvn -q -DskipTests package
copy target\datagov-2.0.0-jar-with-dependencies.jar ..\java\

:: Node
cd C:\app_datagov
npm ci

:: Python venv (venv không copy được từ máy khác, phải tạo mới)
C:\tools\python-3.13.17\python.exe -m venv service\PubSubLineage\venv31317
service\PubSubLineage\venv31317\Scripts\pip install -r service\requirements.txt
```

Java đọc `ParamJdbc.properties` trong thư mục làm việc `java\`, nên không cần build lại jar khi đổi cấu hình.

## 6. Thư mục dữ liệu và chạy dịch vụ

Tạo các thư mục mà cấu hình mặc định dùng: `C:\UPLOAD`, `C:\gov_document`, `C:\TEMP`, `E:\TEMP`
(log đầy đủ của Java và PubSubLineage). Có thể đổi các đường dẫn này trong `MainParams.js`,
`ParamJdbc.properties` và `.env`.

Chạy toàn bộ 7 dịch vụ (Redis, Java, AuthorCache, GlobalStore, Lineage, Studio, Web) bằng một lệnh:

```
C:\app_datagov\datagov.cmd start
C:\app_datagov\datagov.cmd status
```

Web chạy ở cổng **8080**, Studio ở cổng **8095** (chỉ nghe nội bộ). Chi tiết vận hành xem `ops\README.md`.

## 7. Cài vào đường dẫn khác `C:\app_datagov` / `C:\tools`

Sửa các chỗ sau:

- `ops\services.psd1`: `Root`, `Python`, `Exe` và `WorkDir` của từng dịch vụ.
- `java\ParamJdbc.properties`: `ora2sr.python`, `ora2sr.cli`.
- `service\Ora2SrCompiler\ora2sr.ini`: `[catalog] cache_dir`.
- Tìm các đường dẫn ghi cứng còn lại bằng `git grep -n -i "C:\\\\app_datagov"`.

## 8. Tài khoản người dùng

Mật khẩu người dùng ứng dụng được lưu dạng bcrypt trong DB. Để đặt lại mật khẩu cho một tài khoản:

```
java -cp java\datagov-2.0.0-jar-with-dependencies.jar vnpt.coe.bigdata.job.GenAppPassword gov-user <mat-khau>
```

Sau đó cập nhật chuỗi in ra vào bảng người dùng.
