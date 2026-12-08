# 05 · Phân quyền và bảo mật

## 1. Xác thực

| Cách | Luồng | Ghi chú |
|---|---|---|
| Tài khoản DataGov | Trang đăng nhập → `globalstore` kiểm tra `SECTB_USER_DEF` (mật khẩu bcrypt) | Tên đăng nhập được chuyển thành chữ hoa; chỉ tài khoản `USER_STATUS = 'Enable'` đăng nhập được |
| VNPT SSO (CAS) | Nút **Đăng nhập qua VNPT SSO (CAS)** → `https://id.vnpt.com.vn/cas` → quay về `/loginSSO` | Tài khoản SSO phải đã có trong `SECTB_USER_DEF` (vai trò, trạng thái lấy từ đó) |

Quy tắc phiên:
- **Một phiên cho mỗi tài khoản.** Đăng nhập ở máy khác khi máy cũ còn hoạt động trong 5 phút gần nhất → bị từ chối
  ("Người dùng đang login ở máy khác và đang hoạt động"); máy cũ đã rảnh → máy cũ bị đăng xuất.
- **Tự đăng xuất** sau 60 phút không thao tác.
- Đăng xuất thu hồi vé phiên Studio của người dùng.

Mật khẩu: người dùng đổi ở menu tài khoản (góc trên bên phải). Quản trị đặt lại bằng `ops\tools\gen-password.cmd gov-user <mật khẩu>`
(sinh chuỗi bcrypt) rồi cập nhật qua đề xuất trên bảng người dùng.

## 2. Chuỗi tin cậy giữa các thành phần

```
Trình duyệt ──Socket.IO (phiên đã đăng nhập)──► index.js ──Redis──► Java          người dùng lấy từ phiên, không từ dữ liệu trình duyệt gửi
Trình duyệt ──/api/studio/* + X-Studio-Token──► index.js (studioProxy) ──X-Studio-User/Role + khóa nội bộ──► studio (127.0.0.1:8095)
Java (StarRocksStudioBridge) ──vai trò SERVICE + khóa nội bộ──► studio
```

- `index.js` chỉ chuyển tiếp các thao tác `DgGov` và tên tham số trong danh sách cho phép, cắt chuỗi dài, giới hạn kích thước
  danh sách (200 dòng / 500 cột / 200 tài sản). Java tự xác định vai trò từ `SECTB_USER_DEF` và kiểm tra quyền duyệt.
- Vé phiên Studio (`studio_tkt:<token>` trong Redis) chỉ cấp cho socket đã đăng nhập; studio chỉ tin header danh tính khi
  có khóa nội bộ (`.studio_internal_key`) và chỉ nghe trên `127.0.0.1`.
- Redis chỉ nghe `127.0.0.1`, `protected-mode yes`.

## 3. Mô hình phân quyền

Mỗi người dùng có **một vai trò** (`SECTB_USER_DEF`). Vai trò quyết định năm thứ:

| Lớp | Lưu ở | Giá trị | Có hiệu lực ở |
|---|---|---|---|
| **Menu được thấy** | `DG_ROLE_ACCESS` (dòng `MODULE`) | Bật / tắt 8 menu; Trang chủ và Phê duyệt luôn có | Thanh bên **và** máy chủ (API `/dg/*` của menu bị tắt bị chặn) |
| **Mức dùng** SQL Workspace & Biến đổi dữ liệu | `DG_ROLE_ACCESS` (`FEATURE`/`TIER`) hoặc mặc định theo vai trò | Chỉ xem · Phân tích · Kỹ sư · Quản trị | studio (`studio_auth`) — xem [Cấu hình §5](04-cau-hinh-tham-so.md#5-vai-trò--mức-dùng-sql-workspace-biến-đổi-dữ-liệu-api-nền-tảng) |
| **Quản lý dữ liệu (steward)** | `DG_ROLE_ACCESS` (`FEATURE`/`STEWARD`); mặc định `VNPT_STEWARD`, `STEWARD_ADMIN`, mọi ADMIN | Có / không | Xác nhận DLCN, đặt lịch chất lượng, đăng ký bảng vào danh mục, gắn tier / thẻ hàng loạt |
| **Xem DLCN không bị che** | `BYPASS_ROLES` của từng chính sách `DG_MASK_POLICY` | Danh sách vai trò (mặc định ADMIN) | SQL Workspace, chạy thử model |
| **Dữ liệu bảng tham số** | `SECTB_ROLE_PRIVILEGES` | Không · Xem · Đề xuất sửa | Tab *Dữ liệu* của trang tài sản; kiểm tra ghi theo `AUTHZ_MODE` |

Tất cả được cấu hình ở *Quản trị hệ thống → Vai trò & phân quyền*; **mọi thay đổi là đề xuất, một ADMIN khác duyệt**.

Hiện trạng 01/12/2026: 22 vai trò, 152 tài khoản (137 `Enable`). Phân bố: `VNPT_PARAM` 69, `VNPT_USE_EDITOR` 32, `ADMIN` 16,
`VNPT_STEWARD` 14, `VNPT_EXTRACTOR` 8, `VNPT_ADMIN` 4, `VNPT_DA` 2, `ADMIN_BI` 2, `VNPT_VIEWER_BGD` 1, `VNPT_READ` 1, `SYSTEMOWNER` 1.
`DG_ROLE_ACCESS` chưa có dòng nào: mọi vai trò đang dùng **mặc định theo mức**.

### 3.1 Xin quyền bảng
Người dùng mở một bảng chưa có quyền sẽ thấy **Gửi yêu cầu quyền**. Chỉ ADMIN duyệt; duyệt = ghi thật quyền vào
`SECTB_ROLE_PRIVILEGES` cho **vai trò** của người xin (mức Xem hoặc Xem + đề xuất sửa), có hiệu lực trong ≤ 60 s.

## 4. Phê duyệt thay đổi (maker – checker)

- **Cổng duyệt**: `DEFAULT_GATE = Y` → mọi bảng có menu dạng TABLE cần duyệt khi lưu (109 bảng). Dòng `DG_APPROVAL_GATE` của một
  bảng thắng mặc định: `ENABLED = N` là miễn duyệt; có thể đặt vai trò duyệt riêng và cho phép tự duyệt.
- **Người duyệt mặc định**: `ADMIN, VNPT_ADMIN, VNPT_STEWARD`. Bảng phân quyền (`SECTB_*`, `SEC_*`, `PARTB_MENU*`,
  `FREQ_RUN_FINAL_VIEW`), chính sách che, vai trò × menu: **chỉ ADMIN** duyệt.
- **Người đề xuất không tự duyệt** đề xuất của mình (trừ khi bảng được cấu hình cho phép).
- Đề xuất lưu `PRE_PAYLOAD_JSON` / `DIFF_JSON`; khi duyệt, Java phát lại thay đổi. Nếu dữ liệu đã bị người khác đổi hoặc vi phạm
  ràng buộc → trạng thái *Lỗi áp dụng*, người đề xuất gửi lại trên dữ liệu mới.
- Ô dữ liệu đang bị che không sửa được; máy chủ từ chối mọi giá trị "••••••".
- **Chế độ khẩn cấp** (chỉ ADMIN): bắt buộc lý do, tối đa 60 phút; các lần lưu áp dụng ngay nhưng vẫn ghi trạng thái EMERGENCY
  kèm so sánh trước / sau, hiện trong Nhật ký kiểm toán.
- **Kiểm tra quyền ghi** `AUTHZ_MODE`: `LOG` ghi truy cập bảng ngoài menu của vai trò vào `DG_AUTHZ_LOG`; `ENFORCE` chặn ghi
  (đang bật từ 25/11/2026, sau 5 ngày ở chế độ LOG không có lượt ghi vượt quyền của người dùng thật).

## 5. Dữ liệu cá nhân (DLCN) — Nghị định 13/2023/NĐ-CP

**Nhận diện** một cột là DLCN, theo thứ tự ưu tiên:
1. Quyết định của steward (`DG_COLUMN_PII`) — luôn thắng;
2. Nhãn `DATA_TAG` trong từ điển cột (`DICT_COLUMNS001`);
3. Kết quả máy quét `DS_PII_SCAN_RESULTS` mức rủi ro cao / trung bình;
4. Tên cột gợi ý (SDT, CCCD, HO_TEN, DIA_CHI, NGAY_SINH, EMAIL…).

**Che** áp dụng ở SQL Workspace và màn chạy thử của Biến đổi dữ liệu, theo **nguồn gốc cột** (phân tích lineage của câu SQL):
đổi tên cột, lồng truy vấn vẫn bị che; `COUNT(*)` không che. Không tính được kế hoạch che thì màn chạy thử tạm ẩn dòng (an toàn
trước). Tab *Dữ liệu* của bảng tham số che cột nhạy cảm và ẩn cột không thuộc quyền vai trò.

**Quy trình steward**: *Bảo mật & DLCN → Trường nhạy cảm*: xác nhận là DLCN (loại cơ bản / nhạy cảm) hoặc loại trừ. Cột chưa xác
nhận vẫn bị che; đánh dấu "không phải DLCN" gửi thông báo cho ADMIN; mọi quyết định ghi `DG_COLUMN_PII_LOG`.

Phạm vi máy quét hiện tại: mới quét một phần hệ thống nguồn (khoảng 132 / 8.143 bảng trên kho) — cột còn lại được nhận diện chủ
yếu bằng tên cột. Báo cáo tuân thủ ở tab *Báo cáo tuân thủ* (xuất được).

## 6. Kiểm toán

| Nguồn | Ghi gì | Xem ở |
|---|---|---|
| `DICT_CHANGE_REQUEST` | Mọi đề xuất, quyết định, lý do, diff, kết quả áp dụng, lưu khẩn cấp | *Phê duyệt → Lịch sử*, *Nhật ký kiểm toán* |
| `DG_AUTHZ_LOG` | Truy cập bảng ngoài quyền | *Chính sách duyệt*, *Nhật ký kiểm toán* |
| `DG_SQLWS_HISTORY` | Mỗi lần chạy SQL Workspace: người, vai trò, câu SQL, bảng dùng, cột bị che, thời gian, lỗi | *SQL Workspace → Lịch sử chạy*, *Nhật ký kiểm toán* |
| `service\Ora2SrCompiler\logs\studio_audit.jsonl` | Chạy thử, lưu, nạp, lập lịch trong studio | File log |
| `DG_COLUMN_PII_LOG` | Quyết định DLCN của steward | *Bảo mật & DLCN* |
| `DG_DQ_RUN` | Lượt chạy quy tắc chất lượng | *Chất lượng → Kết quả kiểm tra* |

*Quản trị hệ thống → Nhật ký kiểm toán* (ADMIN) gộp các nguồn trên thành một dòng thời gian, lọc theo thời gian / hành động /
người / nội dung và xuất CSV.

## 7. Biện pháp bảo vệ kỹ thuật đã áp dụng

- SQL Workspace: một câu, chỉ SELECT / WITH (kiểm tra bằng bộ phân tích cú pháp), cấm hàm đọc file / hệ thống ngoài, chạy bằng tài
  khoản StarRocks chỉ đọc `studio_ro`; xuất CSV chặn công thức Excel (ô bắt đầu bằng `=`, `+`, `-`, `@`).
- Quy tắc chất lượng: SQL phát hiện vi phạm do Java sinh từ tên bảng / cột đã kiểm tra trên `information_schema` của StarRocks,
  không nhận SQL từ trình duyệt (trừ loại "SQL tự viết" chỉ ADMIN).
- Biến đổi dữ liệu: chỉ mức Kỹ sư trở lên được nạp dữ liệu / lập lịch; DB đích ngoài production / sandbox bị từ chối (`[safety]`).
- Thư viện: `npm audit` = 0; jQuery 3.7.1, jQuery UI 1.14.2, Bootstrap JS 4.6.2; Java 25 / Node 24 LTS.
- Gợi ý mô tả theo luật chạy trên máy chủ, không gửi dữ liệu ra ngoài; AI tắt mặc định và (nếu bật) chỉ nhận metadata.

## 8. Khuyến nghị

1. Sửa lỗ hổng tải tài liệu (`/downloadDocument`) đang để ngỏ — xem [Xử lý sự cố §4](06-xu-ly-su-co.md#4-các-vấn-đề-đang-mở).
2. Rà vai trò mức Quản trị (hiện 21 tài khoản ADMIN / VNPT_ADMIN / SYSTEMOWNER) và chuyển người không cần sang vai trò thấp hơn.
3. Cấu hình kênh thông báo (SMTP hoặc Teams) để người duyệt nhận việc kịp thời.
4. Mở rộng máy quét DLCN cho các bảng trên kho chưa được quét; steward xác nhận dần các cột đang chờ (khoảng 2.567 cột theo
   số liệu ngày 26/11/2026; số hiện tại xem ở *Bảo mật & DLCN → Tổng quan*).
5. Khi có engine BI / người dùng ngoài nhóm, tách tài khoản StarRocks theo mục đích và không dùng chung tài khoản ghi.
