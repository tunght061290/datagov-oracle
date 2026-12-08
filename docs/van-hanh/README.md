# Tài liệu vận hành DataGov

Dành cho nhóm vận hành, kỹ sư dữ liệu (DE) và quản trị hệ thống. Phiên bản 1.0 · 01/12/2026.

| # | Tài liệu | Trả lời câu hỏi |
|---|---|---|
| 01 | [Kiến trúc hệ thống](01-kien-truc-he-thong.md) | Hệ thống gồm những gì, chạy ở đâu, cổng nào, dữ liệu đi qua đâu, bảng nào lưu gì |
| 02 | [Sổ tay vận hành hằng ngày](02-so-tay-van-hanh.md) | Bật / tắt / khởi động lại, kiểm tra sức khỏe, đọc log, lịch chạy, việc cần làm mỗi ngày / tuần / tháng |
| 03 | [Triển khai và cập nhật](03-trien-khai-cap-nhat.md) | Đưa bản mới của Java, Node, Python, giao diện, PL/SQL lên production; staging; kiểm thử; rollback |
| 04 | [Cấu hình và tham số](04-cau-hinh-tham-so.md) | File cấu hình, biến môi trường, `DG_SETTING`, `DG_SCHEDULE`, ánh xạ vai trò → mức quyền |
| 05 | [Phân quyền và bảo mật](05-phan-quyen-bao-mat.md) | Xác thực, vai trò, mức dùng, phê duyệt maker – checker, che dữ liệu cá nhân, kiểm toán |
| 06 | [Xử lý sự cố](06-xu-ly-su-co.md) | Triệu chứng → nguyên nhân → cách xử lý; bài học sự cố; các vấn đề đang mở |
| 07 | [Sao lưu và phục hồi](07-sao-luu-phuc-hoi.md) | Backup Oracle (RMAN), jar, file đã lưu trữ; phục hồi từng thành phần |

Quy ước trong tài liệu:

- Lệnh chạy trong cửa sổ PowerShell hoặc cmd tại `C:\app_datagov`. `datagov` = `C:\app_datagov\datagov.cmd`.
- **(elevated)** = phải mở cửa sổ *Run as administrator*.
- Mọi đường dẫn là trên máy chủ ứng dụng DataGov (Windows Server 2019, cùng máy với Oracle `VNPTDATA`).
- Tài liệu kỹ thuật gốc (chi tiết từng đợt nâng cấp) vẫn ở [ops/README.md](../../ops/README.md) và `document\`.
