# Project Documentation - DATAGOV

## 1. Project Overview
Dự án DATAGOV là một hệ thống quản lý dữ liệu tích hợp, kết hợp sức mạnh của Node.js cho phía máy chủ và Java cho các tác vụ xử lý dữ liệu nặng (như xử lý Excel, tương tác cơ sở dữ liệu quy mô lớn). Hệ thống sử dụng Redis làm cầu nối giao tiếp (Message Broker) giữa các thành phần khác nhau.

## 2. Architecture Diagram (Tổng quát)
Dưới đây là sơ đồ kiến trúc tổng thể của hệ thống:

```mermaid
graph TD
    Client[Web Browser] <-->|Socket.io| NodeServer[Node.js Server]
    NodeServer <-->|Pub/Sub| Redis[Redis Server]
    JavaBackend[Java Backend - clsPubSubExcel] <-->|Pub/Sub| Redis
    JavaBackend <-->|JDBC| DB[(Database - SingleStore/Oracle)]
    NodeServer <-->|FS| Storage[Local Storage / Uploads]
```

## 3. Cơ chế xây dựng màn hình động (Dynamic Screen Building)
Các màn hình trong hệ thống không được code cứng (hard-coded) mà được xây dựng động dựa trên metadata cấu hình trong Database.

### 3.1. Các bảng/View cấu hình chính
Dữ liệu cấu hình màn hình được lấy từ các View sau:
- **Menu**: `VWSEC_ONLYROLE_MENU` - Định nghĩa cấu trúc menu và thứ tự hiển thị của người dùng.
- **Tables**: `VWSEC_ONLYROLE_MENUTABLES` - Liên kết menu với các bảng dữ liệu tương ứng.
- **Fields**: `VWSEC_ONLYROLE_MENUFIELDS` - Chi tiết các cột trong bảng, kiểu dữ liệu, định dạng hiển thị.
- **Tabs**: `VWSEC_ONLYROLE_MENUTABS001` - Cấu hình các tab trên từng màn hình.
- **Rules**: `VWSEC_ONLYROLE_MENUTABLERULES` - Các quy tắc xử lý dữ liệu trên bảng.

### 3.2. Sử dụng Tabulator.js
Phía Client sử dụng `tabulator.js` để render các bảng dữ liệu:
- Đọc cấu hình từ metadata (đã được cache ở Redis/Browser).
- Tự động tạo các cột, các bộ lọc (filters), và các nút chức năng (Add, Delete, Upload, Download).

## 4. Quản lý quyền người dùng (User Permissions)
Quyền hạn của người dùng được quản lý chặt chẽ và phân tầng theo Role.

- **Nguồn dữ liệu**:
    - `SECTB_USER_DEF`: Bảng định nghĩa thông tin người dùng và mật khẩu (đã hash).
    - `VWSEC_ONLYROLE_USER`: View liên kết người dùng với các vai trò (Roles).
    - `VWSEC_ONLYROLE_PRIVILEGES`: Danh sách các quyền chi tiết của từng Role.
- **Cơ chế kiểm tra**: Khi người dùng thao tác, hệ thống sẽ đối chiếu với metadata quyền hạn được cache trong Redis để cho phép hoặc từ chối hành động.

## 5. Startup Sequence & Redis Caching
Hệ thống tận dụng Redis để tăng tốc độ truy cập thông qua việc quét và cache dữ liệu ngay khi khởi động.

### 5.1. Quy trình khởi chạy (RunServer_DATAGOV.bat)
1. **Khởi động Redis**: Đảm bảo Message Broker sẵn sàng.
2. **Khởi động Python & Java**: Chuẩn bị các service xử lý nền.
3. **Khởi động AuthorCache.js**: 
    - Quét toàn bộ các View quyền hạn (`VWSEC_ONLYROLE_*`).
    - Cache vào Redis dưới dạng các Key: `GlobalUser~<UserId>`, `GlobalRole~<RoleCode>`.
4. **Khởi động globalStore_NoLDAP.js**:
    - Đọc và cache các file HTML tĩnh (Login, Table, Dashboard) vào Redis.
    - Fetch danh sách người dùng từ `SECTB_USER_DEF` và cache vào Key `UserList`.
5. **Khởi động index.js**: Web server chính bắt đầu phục vụ.

### 5.2. Lợi ích của Caching
- **Hiệu năng**: Không cần truy vấn Database cho mỗi yêu cầu load menu hoặc kiểm tra quyền.
- **Tính thời gian thực**: Khi quyền hạn thay đổi trong DB, hệ thống có thể trigger `ReloadRoles` để cập nhật lại cache Redis mà không cần restart server.

## 6. Luồng thực thi chi tiết
1. **Login**: Client gửi thông tin -> Node Server kiểm tra trong Redis `UserList` -> Nếu khớp, trả về Token và MetaData màn hình cho Client.
2. **Load Screen**: Client yêu cầu MetaData -> Node trả về JSON cấu hình từ Redis -> `Tabulator.js` dựng màn hình.
3. **Data Action**: Client gửi yêu cầu (CRUD/Excel) -> Java Backend xử lý -> Trả kết quả qua Redis -> Node Server gửi tới Client.

---

## 7. Java Backend - Chi tiết kỹ thuật

### 7.1. Tổng quan

Java Backend là thành phần xử lý nặng của hệ thống, đảm nhận các tác vụ như đọc/ghi Excel, truy vấn JDBC, đồng bộ dữ liệu và lập lịch. Nó giao tiếp với Node.js Server thông qua **Redis Pub/Sub** và lắng nghe các kênh lệnh.

Kể từ phiên bản **2.0.0**, Java Backend được quản lý và đóng gói bằng **Apache Maven** (thay thế cách biên dịch thủ công bằng `javac` và quản lý `.class` files rải rác).

---

### 7.2. Cấu trúc dự án Maven

Dự án Maven nằm trong thư mục `datagov/`:

```
datagov/
├── pom.xml                         # Cấu hình Maven (dependencies, build)
├── ParamJdbc.properties            # Config kết nối DB (dùng khi chạy production)
├── src/
│   ├── main/
│   │   ├── java/
│   │   │   └── vnpt/coe/bigdata/
│   │   │       ├── Application.java        # Entry point (main class)
│   │   │       ├── connect/                # Quản lý kết nối Redis (Pub/Sub)
│   │   │       ├── database/               # Quản lý Connection Pool (HikariCP)
│   │   │       ├── executor/               # Xử lý logic nghiệp vụ (CRUD, Excel, Sync...)
│   │   │       ├── job/                    # Scheduler Engine (lập lịch tác vụ)
│   │   │       ├── model/                  # Data models & Factory pattern
│   │   │       ├── secure/                 # Mã hóa/giải mã (AES, BCrypt)
│   │   │       ├── service/                # Các service chính & hàm nghiệp vụ
│   │   │       └── util/                   # Tiện ích dùng chung
│   │   └── resources/
│   │       ├── log4j2.xml                  # Cấu hình Log4j2 (dùng khi chạy local)
│   │       └── ParamJdbc.properties        # Config kết nối DB (dùng khi chạy local)
│   └── test/                               # Unit tests
└── target/
    └── datagov-2.0.0-jar-with-dependencies.jar  # Fat JAR sau khi build
```

---

### 7.3. Thư viện (Dependencies) - `pom.xml`

| Thư viện | Phiên bản | Mục đích |
|---|---|---|
| `commons-lang3` | 3.18.0 | Tiện ích xử lý String, Array, ... |
| `log4j-core` + `log4j-api` | 2.25.3 | Logging framework |
| `log4j-slf4j2-impl` | 2.25.3 | Bridge SLF4J -> Log4j2 |
| `HikariCP` | 6.2.1 | Connection Pool hiệu năng cao |
| `json` (org.json) | 20250517 | Parse/build JSON |
| `ojdbc11` | 23.7.0.25.01 | JDBC Driver kết nối Oracle DB |
| `poi` + `poi-ooxml` | 4.1.2 | Đọc/ghi file Excel (.xls, .xlsx) |
| `lettuce` | 2.3.3 | Redis client (Pub/Sub) |
| `fastexcel` + `fastexcel-reader` | 0.19.0 | Đọc/ghi Excel hiệu năng cao |
| `jbcrypt` | 0.4 | Mã hóa mật khẩu BCrypt |
| `javax.mail-api` | 1.6.2 | Gửi email thông báo |
| `singlestore-jdbc-client` | 1.2.11 | JDBC Driver kết nối SingleStore DB |

> **Groupld dự án**: `vnpt.coe.bigdata` | **ArtifactId**: `datagov` | **Version**: `2.0.0`

---

### 7.4. Quy trình Build & Triển khai

#### Build (tạo Fat JAR)
```bash
# Chạy trong thư mục datagov/
mvn clean compile assembly:single
```
Lệnh này sẽ:
1. Xóa thư mục `target/` cũ (`clean`)
2. Biên dịch toàn bộ source code (`compile`)
3. Đóng gói thành 1 file JAR duy nhất kèm tất cả dependencies (`assembly:single`)
4. Output: `target/datagov-2.0.0-jar-with-dependencies.jar`

#### Triển khai lên server
```bash
# Copy file JAR vừa build vào thư mục java/ trên server
copy target\datagov-2.0.0-jar-with-dependencies.jar ..\java\
```

#### Chạy Java Backend
```bash
# Cú pháp chuẩn (production với GC tuning)
java -Xms8192m -Xmx28672m -XX:+UseZGC -Xlog:gc*:file=gc.log:time,uptime,level,tags \
     -cp datagov-2.0.0-jar-with-dependencies.jar vnpt.coe.bigdata.Application
```

**Tham số JVM** (trong `runGui.bat`):
| Tham số | Giá trị | Ý nghĩa |
|---|---|---|
| `-Xms` | 8192m | Heap khởi tạo (8 GB) |
| `-Xmx` | 28672m | Heap tối đa (28 GB) |
| `-XX:+UseZGC` | - | Dùng ZGC - GC thế hệ mới, độ trễ thấp |
| `-Xlog:gc*:file=gc.log` | gc.log | Ghi log GC ra file để phân tích |

---

### 7.5. Cấu hình kết nối Database (`ParamJdbc.properties`)

File cấu hình ưu tiên được tìm theo thứ tự:
1. File `ParamJdbc.properties` **cùng thư mục với file JAR** (dùng ở production)
2. File `src/main/resources/ParamJdbc.properties` **trong classpath** (dùng ở local/dev)

---

### 7.6. So sánh cách quản lý cũ và mới

| Tiêu chí | Cũ (`javac` + `.class`) | Mới (Maven) |
|---|---|---|
| **Quản lý thư viện** | Thủ công - copy JAR vào `C:\JavaClassPath\` | Tự động qua `pom.xml` |
| **Biên dịch** | `javac -cp .;C:\JavaClassPath\* *.java` | `mvn clean compile assembly:single` |
| **Đóng gói** | Chạy rải rác nhiều `.class` + classpath dài | 1 Fat JAR duy nhất |
| **Cập nhật thư viện** | Copy file JAR thủ công | Sửa version trong `pom.xml` |
| **Source tổ chức** | Flat (tất cả `.java` cùng 1 thư mục) | Phân package chuẩn Maven |
| **Entry point** | `clsPubSubExcel` (class cũ) | `vnpt.coe.bigdata.Application` |
| **Reproducibility** | Phụ thuộc môi trường máy build | Đảm bảo qua Maven dependencies |
