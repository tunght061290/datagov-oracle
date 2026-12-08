/* DataGov — hướng dẫn sử dụng từng màn hình (2026-11-26). MỘT nguồn nội dung cho:
 *   - ngăn "Hướng dẫn" trong ứng dụng (dg-ws-help.js: nút cạnh tiêu đề trang, nút "?" trên thanh đầu, phím F1) + tour từng bước
 *   - tài liệu Markdown document/huong-dan/*.md (node ops/docs/gen_huong_dan.js sinh lại từ file này)
 * Sửa giao diện màn hình nào thì sửa mục tương ứng ở đây, rồi chạy lại gen_huong_dan.js.
 * Mỗi mục: title, menu (đường dẫn trên thanh bên), purpose, who[], layout[], flows[{t, s[]}], tips[], related[], tour[{sel, t, b}]
 * tour.sel: CSS selector (có thể nhiều, cách nhau dấu phẩy); bước nào không thấy phần tử trên màn hình sẽ tự bỏ qua. */
(function (root) {
  "use strict";
  var PAGES = {
    // ------------------------------------------------------------------ chung
    general: {
      title: "Làm quen với DataGov",
      menu: "Mọi màn hình",
      purpose: "DataGov là nơi quản trị dữ liệu tập trung: tra cứu danh mục tài sản dữ liệu và thuật ngữ nghiệp vụ, theo dõi dòng chảy dữ liệu (lineage), kiểm tra chất lượng, bảo vệ dữ liệu cá nhân, truy vấn và xây dựng model SQL trên kho. Mọi thay đổi dữ liệu quản trị đi theo nguyên tắc **đề xuất → duyệt**: người đề xuất không tự duyệt được, mỗi quyết định đều được lưu lịch sử.",
      who: ["Mọi tài khoản đã đăng nhập. Menu nhìn thấy được tùy theo vai trò (ADMIN cấu hình ở Quản trị hệ thống → Vai trò & phân quyền)."],
      layout: [
        "**Thanh bên trái**: các nhóm menu Trang chủ · Phê duyệt, Quản trị dữ liệu, Khai thác & Vận hành; Quản trị hệ thống (chỉ ADMIN) ở cuối. Nút ☰ góc trên thu gọn / mở rộng thanh bên (Ctrl + \\).",
        "**Ô tìm kiếm trên cùng**: tìm bảng, cột, thuật ngữ, model SQL, biến @@… ở bất kỳ màn hình nào. Gõ tiền tố để lọc nhanh: `col:` cột, `model:` model SQL, `kpi:` chỉ tiêu, `pii:` dữ liệu cá nhân, `var:` biến @@, `owner:` chủ sở hữu.",
        "**Nút ?**: mở hướng dẫn của màn hình đang xem. **Mặt trăng / mặt trời**: đổi giao diện tối / sáng. **Chuông**: thông báo (đề xuất được duyệt, bị từ chối, cần bạn duyệt…).",
        "**Mỗi trang** có dòng điều hướng (breadcrumb) ở đầu và nút **Hướng dẫn** cạnh tiêu đề."
      ],
      flows: [
        { t: "Đề xuất và duyệt một thay đổi", s: [
          "Ở màn hình nghiệp vụ (hồ sơ tài sản, thuật ngữ, dữ liệu bảng tham số, mô tả cột, quy tắc chất lượng, người dùng…), sửa nội dung rồi bấm **Gửi đề xuất** / **Xem lại & gửi duyệt**.",
          "Ghi lý do cho người duyệt (nên ghi rõ căn cứ). Dữ liệu thật **chưa đổi** cho tới khi được duyệt.",
          "Người có quyền duyệt nhận thông báo, vào **Phê duyệt → Chờ tôi duyệt**, xem so sánh Hiện tại → Đề xuất và bấm **Duyệt và áp dụng** hoặc **Từ chối** (bắt buộc ghi chú).",
          "Bạn nhận thông báo kết quả ở chuông; trạng thái đề xuất xem ở **Phê duyệt → Tôi đã gửi**."
        ] },
        { t: "Tìm nhanh bất cứ thứ gì", s: [
          "Nhấn phím **/** (hoặc bấm vào ô tìm kiếm trên cùng).",
          "Gõ vài chữ, không cần dấu (\"mo ta campaign\" vẫn ra \"Mô tả Campaign\"). Mũi tên lên / xuống để chọn, **Enter** để mở, **Tab** để đổi nhóm kết quả.",
          "Enter khi chưa chọn kết quả nào sẽ mở trang Danh mục dữ liệu với đúng từ khóa đó."
        ] }
      ],
      tips: [
        "Phím tắt: **/** tìm kiếm · **F1** hướng dẫn màn hình hiện tại · **Esc** đóng hộp thoại / ngăn trượt · **Ctrl + \\** thu gọn thanh bên.",
        "Trong SQL Workspace và Biến đổi dữ liệu: **Ctrl + Enter** chạy, **Ctrl + S** lưu, gõ **@@** để chèn biến dùng chung.",
        "Thay đổi chưa gửi được giữ khi bạn còn ở trang; rời trang, đổi tab hoặc mở màn hình khác thì hệ thống hỏi trước khi bỏ."
      ],
      related: ["home", "inbox", "explore"],
      tour: [
        { sel: "#dgWs .ws-nav", t: "Thanh menu", b: "Các phân hệ của DataGov. Rê chuột lên một mục để xem mô tả; menu hiển thị theo vai trò của bạn." },
        { sel: "#dgWsTop input", t: "Tìm kiếm mọi thứ", b: "Bảng, cột, thuật ngữ, model SQL, biến @@. Nhấn phím / ở bất kỳ đâu để mở nhanh; gõ col:, kpi:, pii:… để lọc." },
        { sel: "#dgWsBell", t: "Thông báo", b: "Đề xuất của bạn được duyệt / bị từ chối, việc cần bạn duyệt, cảnh báo chất lượng." },
        { sel: "#dgWs .ws-help-btn, #dgHeaderGuideBtn", t: "Hướng dẫn", b: "Mở hướng dẫn của đúng màn hình đang xem (hoặc nhấn F1)." }
      ]
    },

    // ------------------------------------------------------------------ Trang chủ
    home: {
      title: "Trang chủ",
      menu: "Trang chủ",
      purpose: "Điểm bắt đầu mỗi ngày: việc đang chờ bạn, các thay đổi gần đây, sức khỏe quản trị dữ liệu và lối tắt tới các phân hệ.",
      who: ["Mọi người dùng. Nội dung \"Việc của tôi\" khác nhau theo vai trò (người duyệt thấy đề xuất chờ duyệt)."],
      layout: [
        "**Khung chào**: lối tắt Danh mục dữ liệu, SQL Workspace, Biến đổi dữ liệu, Lineage & tác động, Chất lượng dữ liệu; hàng **Lọc nhanh quản trị** (Thiếu chủ sở hữu, Chưa có mô tả, Cần xác nhận DLCN, Thuật ngữ gắn KPI, Quá hạn rà soát) mở thẳng danh mục đã lọc.",
        "**4 thẻ số**: Chờ tôi duyệt, Tài sản dữ liệu (điểm hồ sơ trung bình), Thuật ngữ nghiệp vụ, Cần xác nhận DLCN — bấm để đi tới màn hình tương ứng.",
        "**Việc của tôi**: đề xuất chờ bạn duyệt và đề xuất bạn đã gửi. **Hoạt động gần đây**: thay đổi vừa được duyệt / từ chối / lưu khẩn cấp.",
        "**Sức khỏe quản trị dữ liệu**: tỷ lệ tài sản có người phụ trách, có mô tả, đã phân loại DLCN, đã công bố hồ sơ, thuật ngữ đã công bố. **Xem gần đây**: tài sản bạn mở hoặc theo dõi (☆)."
      ],
      flows: [
        { t: "Bắt đầu ngày làm việc", s: [
          "Xem thẻ **Chờ tôi duyệt** và khung **Việc của tôi**; bấm một dòng để mở đề xuất.",
          "Dùng **Lọc nhanh quản trị** (ví dụ \"Chưa có mô tả\") để đi thẳng tới danh sách tài sản cần bổ sung.",
          "Mở lại tài sản hay dùng ở khung **Xem gần đây**."
        ] }
      ],
      tips: ["Bấm vào một thanh trong \"Sức khỏe quản trị dữ liệu\" để mở danh mục đã lọc đúng nhóm tài sản còn thiếu."],
      related: ["inbox", "explore", "general"],
      tour: [
        { sel: "#dgWs .ws-hero, #dgWs .ws-p-home .ws-head", t: "Lối tắt", b: "Đi nhanh tới các phân hệ và các bộ lọc quản trị thường dùng." },
        { sel: "#dgWs .ws-tiles", t: "Số liệu chính", b: "Việc chờ duyệt, số tài sản và thuật ngữ, cột dữ liệu cá nhân cần xác nhận. Bấm từng thẻ để mở." },
        { sel: "#dgWs .ws-p-home .ws-card", t: "Việc của tôi", b: "Đề xuất cần bạn duyệt và đề xuất bạn đã gửi, cập nhật theo thời gian thực." }
      ]
    },

    // ------------------------------------------------------------------ Phê duyệt
    inbox: {
      title: "Phê duyệt",
      menu: "Phê duyệt",
      purpose: "Hộp thư đề xuất thay đổi: duyệt hoặc từ chối đề xuất của người khác, theo dõi đề xuất của chính bạn và tra cứu lịch sử quyết định.",
      who: [
        "**Người duyệt** (ADMIN, VNPT_ADMIN, VNPT_STEWARD hoặc vai trò được cấu hình cho từng bảng ở Chính sách duyệt): thấy tab Chờ tôi duyệt.",
        "**Mọi người dùng**: thấy đề xuất của mình (Tôi đã gửi) và Lịch sử.",
        "Người đề xuất **không** tự duyệt được đề xuất của mình."
      ],
      layout: [
        "**3 tab**: Chờ tôi duyệt (số đỏ trên menu = số đề xuất đang chờ bạn), Tôi đã gửi, Lịch sử.",
        "**Thẻ lọc** theo loại (Dữ liệu, Hồ sơ tài sản, Thuật ngữ…) và ô tìm theo tiêu đề, mã #đề xuất, người đề xuất.",
        "**Bên trái**: danh sách đề xuất; **bên phải**: chi tiết — người đề xuất, thời điểm, bảng, loại, số dòng, người được duyệt, lý do, bảng so sánh **Hiện tại → Đề xuất** cho từng trường."
      ],
      flows: [
        { t: "Duyệt một đề xuất", s: [
          "Mở tab **Chờ tôi duyệt**, chọn đề xuất ở danh sách trái.",
          "Đọc lý do và bảng **Thay đổi đề xuất** (trường nào đổi từ giá trị nào sang giá trị nào; dòng thêm / xóa được đánh dấu).",
          "Bấm **Duyệt và áp dụng**: hệ thống ghi thay đổi vào dữ liệu thật, lưu lịch sử và báo cho người đề xuất.",
          "Hoặc ghi **Ghi chú** (bắt buộc) rồi bấm **Từ chối**; người đề xuất nhận được lý do."
        ] },
        { t: "Theo dõi đề xuất của bạn", s: [
          "Mở tab **Tôi đã gửi**: trạng thái Chờ duyệt / Đã duyệt / Từ chối / Lỗi áp dụng.",
          "Đề xuất còn chờ duyệt có thể bổ sung ghi chú hoặc hủy."
        ] }
      ],
      tips: [
        "Bấm vào thông báo ở chuông để mở thẳng đề xuất liên quan.",
        "Nếu \"Lỗi áp dụng\": dữ liệu đã bị người khác đổi sau khi đề xuất được tạo hoặc vi phạm ràng buộc của bảng — gửi đề xuất mới trên dữ liệu hiện tại."
      ],
      related: ["admin.policy", "asset", "glossary"],
      tour: [
        { sel: "#dgWs .ws-tabs", t: "Các hộp thư", b: "Chờ tôi duyệt, Tôi đã gửi, Lịch sử." },
        { sel: "#dgWs .ws-p-inbox .ws-filters, #dgWs .ws-p-inbox input[type=search], #dgWs .ws-p-inbox .ws-input", t: "Lọc & tìm", b: "Lọc theo loại đề xuất hoặc tìm theo tiêu đề, mã #, người đề xuất." },
        { sel: "#dgWs .ws-inbox", t: "Danh sách & chi tiết", b: "Chọn một đề xuất bên trái để xem so sánh Hiện tại → Đề xuất và quyết định bên phải." }
      ]
    },

    // ------------------------------------------------------------------ Danh mục dữ liệu
    explore: {
      title: "Danh mục dữ liệu — Tài sản dữ liệu",
      menu: "Quản trị dữ liệu › Danh mục dữ liệu",
      purpose: "Khám phá mọi bảng & view trên kho dữ liệu phân tích và các bảng tham số nghiệp vụ: lọc theo hệ thống, miền, tier, loại, trạng thái hồ sơ; mở trang 360° của từng tài sản.",
      who: ["Mọi người dùng có menu Danh mục dữ liệu. **Gắn tier / thẻ hàng loạt** dành cho steward và ADMIN (là đề xuất, cần duyệt)."],
      layout: [
        "**Thanh tab danh mục**: Tài sản dữ liệu · Thuật ngữ · Chỉnh sửa hàng loạt cột · Thu thập metadata.",
        "**Ô tìm kiếm** (không cần dấu) và **sắp xếp** (Phù hợp nhất, Tên A → Z, Hồ sơ đầy đủ nhất, Hồ sơ thiếu nhiều nhất; bảng tham số: Nhiều dòng nhất, Có đề xuất chờ). Nút **Xuất danh mục** tải danh sách đang lọc ra Excel.",
        "**Nhóm kết quả**: Bảng & view trên kho · Bảng tham số nghiệp vụ · Tất cả (kèm số lượng).",
        "**Bộ lọc bên trái**: Hệ thống nguồn, Miền dữ liệu, Tier, Loại (bảng / view), Trạng thái hồ sơ, Cần chú ý (thiếu chủ sở hữu, thiếu mô tả, có DLCN…). Tích nhiều ô để kết hợp; số bên cạnh là số tài sản khớp.",
        "**Thẻ kết quả**: tên, mô tả, nhãn trạng thái (Nháp / Đã công bố), hệ thống, cảnh báo (Chưa có chủ sở hữu…) và **điểm hồ sơ** (0–100) ở góc phải."
      ],
      flows: [
        { t: "Tìm một bảng và xem hồ sơ", s: [
          "Gõ tên bảng hoặc nội dung mô tả vào ô tìm kiếm — kết quả cập nhật ngay khi gõ.",
          "Thu hẹp bằng bộ lọc bên trái (ví dụ Hệ thống nguồn = ONEBSS).",
          "Bấm vào thẻ kết quả để mở trang tài sản (mô tả, cột, chất lượng, quan hệ, lịch sử)."
        ] },
        { t: "Tìm tài sản cần bổ sung hồ sơ", s: [
          "Ở nhóm **Cần chú ý**, tích \"Chưa có chủ sở hữu\" hoặc \"Chưa có mô tả\".",
          "Chọn sắp xếp **Hồ sơ thiếu nhiều nhất** để xử lý tài sản thiếu nhiều nhất trước.",
          "Mở từng tài sản và bấm **Đề xuất cập nhật hồ sơ**."
        ] },
        { t: "Gắn tier / thẻ cho nhiều tài sản", s: [
          "Lọc ra nhóm tài sản cần gắn, bấm **Gắn tier / thẻ hàng loạt**.",
          "Chọn tài sản, chọn tier hoặc thẻ cần thêm / bỏ, ghi lý do rồi gửi đề xuất."
        ] }
      ],
      tips: ["Kết quả tìm kiếm khớp cả tên kỹ thuật, tên hiển thị, mô tả, nhóm và chủ sở hữu.", "Xuất danh mục giữ nguyên bộ lọc đang chọn."],
      related: ["asset", "glossary", "bulkcols", "harvest"],
      tour: [
        { sel: "#dgWs .ws-cat-subnav", t: "Bốn màn hình của Danh mục", b: "Tài sản dữ liệu, Thuật ngữ, Chỉnh sửa hàng loạt cột, Thu thập metadata." },
        { sel: "#dgWs .ws-sbox-page", t: "Tìm tài sản", b: "Gõ tên bảng, view, mô tả… không cần dấu; kết quả cập nhật ngay." },
        { sel: "#dgWs .ws-facet", t: "Bộ lọc", b: "Kết hợp nhiều điều kiện: hệ thống, miền, tier, loại, trạng thái hồ sơ, cần chú ý." },
        { sel: "#dgWs .ws-hit", t: "Thẻ tài sản", b: "Bấm để mở trang tài sản. Số ở góc phải là điểm hồ sơ (càng cao càng đầy đủ)." }
      ]
    },

    // ------------------------------------------------------------------ Trang tài sản
    asset: {
      title: "Trang tài sản dữ liệu (360°)",
      menu: "Danh mục dữ liệu › (bấm vào một tài sản)",
      purpose: "Mọi thông tin về một bảng / view: mô tả nghiệp vụ, từ điển cột, chất lượng, quan hệ, nơi sử dụng, lịch sử thay đổi và hồ sơ quản trị (chủ sở hữu, người quản lý, phân loại, DLCN). Với **bảng tham số nghiệp vụ** còn có tab **Dữ liệu** để xem và đề xuất sửa dữ liệu.",
      who: [
        "Mọi người dùng xem được tài sản trong phạm vi vai trò.",
        "**Đề xuất cập nhật hồ sơ / Sửa hàng loạt cột**: chủ sở hữu, người quản lý của tài sản, steward hoặc ADMIN.",
        "**Sửa dữ liệu** bảng tham số: vai trò có bảng đó trong menu; cột nhạy cảm được che, cột ẩn theo vai trò không hiển thị."
      ],
      layout: [
        "**Đầu trang**: tên, mã kỹ thuật (bấm biểu tượng để sao chép), nhãn trạng thái / loại / hệ thống; nút **Đề xuất cập nhật hồ sơ**, **Theo dõi** (☆ — tài sản hiện ở \"Xem gần đây\" trên Trang chủ), **Truy vấn SQL** (mở SQL Workspace với câu SELECT sẵn) hoặc **Sửa dữ liệu** với bảng tham số.",
        "**Các tab**: Tổng quan · (Dữ liệu) · Cột · Chất lượng · Quan hệ · Sử dụng · Lịch sử.",
        "**Tổng quan**: mô tả, **Gợi ý mô tả** (từ tên hệ thống và mô tả cột — bấm **Dùng gợi ý** để đưa vào đề xuất), thuật ngữ có thể liên quan, các con số (cột, cột DLCN, xây từ, được dùng bởi, điểm hồ sơ).",
        "**Cột bên phải**: **Hồ sơ dữ liệu** (điểm, chủ sở hữu, người quản lý, phụ trách kỹ thuật, miền, phân loại, DLCN, mức truy cập), **Còn thiếu** (các mục cần bổ sung để đạt điểm tối đa) và **Chỉ số kỹ thuật**."
      ],
      flows: [
        { t: "Bổ sung hồ sơ tài sản", s: [
          "Bấm **Đề xuất cập nhật hồ sơ** (hoặc **Dùng gợi ý** ở khung Gợi ý mô tả).",
          "Điền mô tả, chủ sở hữu, người quản lý dữ liệu, miền, phân loại theo Luật Dữ liệu, xác nhận DLCN, mức truy cập.",
          "Ghi lý do và gửi đề xuất — ADMIN / steward duyệt. Duyệt hồ sơ \"Đã công bố\" là chứng nhận trong 12 tháng."
        ] },
        { t: "Sửa mô tả, thuật ngữ, nhãn của nhiều cột", s: [
          "Mở tab **Cột**, bấm **Sửa hàng loạt** — trình sửa mở rộng toàn trang.",
          "Sửa trực tiếp từng ô hoặc tích chọn nhiều cột rồi dùng ô **Gán nhãn DLCN / Gán phân loại / Gán thuật ngữ**.",
          "**Bỏ thay đổi** đưa các ô về giá trị ban đầu và vẫn ở lại trình sửa; **Đóng** (trên tiêu đề) quay về danh sách cột. Gửi bằng **Gửi đề xuất**."
        ] },
        { t: "Sửa dữ liệu bảng tham số", s: [
          "Mở tab **Dữ liệu**, bấm **Sửa dữ liệu** để bật chế độ soạn đề xuất.",
          "Sửa ô (ô đã sửa tô vàng), **Thêm dòng** (tô xanh), chọn dòng rồi **Xóa dòng đã chọn** (gạch ngang). Lọc ở dòng đầu mỗi cột, bấm tên cột để sắp xếp.",
          "Bấm **Xem lại & gửi duyệt**, kiểm tra bảng so sánh, ghi lý do rồi gửi. **Hủy thay đổi** bỏ toàn bộ bản nháp."
        ] }
      ],
      tips: [
        "Điểm hồ sơ tăng khi bổ sung đủ các mục ở khung \"Còn thiếu\".",
        "Tab Quan hệ cho biết bảng được xây từ những bảng nào và được dùng bởi view / model nào; xem dạng đồ thị ở Lineage & tác động."
      ],
      related: ["explore", "bulkcols", "lineage", "inbox"],
      tour: [
        { sel: "#dgWs .ws-tabs", t: "Các tab của tài sản", b: "Tổng quan, Dữ liệu (bảng tham số), Cột, Chất lượng, Quan hệ, Sử dụng, Lịch sử." },
        { sel: "#dgWs .ws-sugbox", t: "Gợi ý mô tả", b: "Mô tả nháp ghép từ tên hệ thống và mô tả cột. Bấm Dùng gợi ý để đưa vào đề xuất rồi sửa lại." },
        { sel: "#dgWs .ws-prof", t: "Hồ sơ dữ liệu", b: "Chủ sở hữu, người quản lý, phân loại, DLCN và các mục còn thiếu. Điểm hồ sơ ở góc phải." }
      ]
    },

    // ------------------------------------------------------------------ Thuật ngữ
    glossary: {
      title: "Thuật ngữ nghiệp vụ",
      menu: "Quản trị dữ liệu › Danh mục dữ liệu › Thuật ngữ",
      purpose: "Từ điển thuật ngữ nghiệp vụ và chỉ tiêu KPI dùng chung: định nghĩa, loại, người quản lý, đơn vị quản lý dữ liệu, lĩnh vực, thuật ngữ liên quan; vòng đời Kế hoạch → Nháp → Chờ phê duyệt → Đã công bố.",
      who: ["Mọi người dùng xem được. Tạo / sửa / công bố là đề xuất; người quản lý thuật ngữ (steward) hoặc ADMIN duyệt."],
      layout: [
        "**3 cách xem**: Danh sách · Cây · Đồ thị.",
        "Nút **Domain** (quản lý lĩnh vực), **Excel/CSV** (nhập/xuất), **Tạo thuật ngữ**.",
        "**Tìm & lọc trên 1 hàng**: tìm theo tên, mã BG, mã KPI, định nghĩa (không cần dấu); lọc theo **Chuyên đề**, **Quản lý nghiệp vụ** và danh sách tích chọn **Trạng thái** (Kế hoạch · Nháp · Chờ phê duyệt · Chờ công bố · Đã công bố).",
        "**Bên phải**: chi tiết thuật ngữ đang chọn — định nghĩa, thông tin quản lý, thuật ngữ liên quan, nút **Đề xuất sửa** và **Đề xuất công bố**."
      ],
      flows: [
        { t: "Tạo thuật ngữ mới", s: [
          "Bấm **Tạo thuật ngữ**, điền tên, định nghĩa, loại, lĩnh vực, người quản lý, mã KPI (nếu có).",
          "Gửi đề xuất; thuật ngữ ở trạng thái Chờ phê duyệt cho tới khi được duyệt."
        ] },
        { t: "Nhập nhiều thuật ngữ từ Excel", s: [
          "Bấm **Nhập Excel/CSV**, tải file mẫu, điền theo đúng cột.",
          "Chọn file: hệ thống kiểm tra từng dòng, báo dòng lỗi; các dòng hợp lệ được gửi thành một đề xuất."
        ] },
        { t: "Công bố thuật ngữ", s: [
          "Chọn thuật ngữ đã hoàn thiện, bấm **Đề xuất công bố**.",
          "Sau khi duyệt, thuật ngữ chuyển sang Đã công bố và được gợi ý ở trang tài sản và trình sửa cột."
        ] }
      ],
      tips: ["Đồ thị quan hệ giúp thấy thuật ngữ cha / con và các thuật ngữ liên quan.", "Gắn thuật ngữ cho cột ở Chỉnh sửa hàng loạt cột để thuật ngữ xuất hiện trong lineage và tìm kiếm."],
      related: ["bulkcols", "asset", "inbox"],
      tour: [
        { sel: "#dgWs .ws-p-glossary .ws-cat-bar, #dgWs .ws-p-glossary .ws-glo-head-acts", t: "Cách xem & tác vụ", b: "Danh sách, cây phân cấp, đồ thị; quản lý domain, nhập/xuất Excel, tạo thuật ngữ." },
        { sel: "#dgWs .ws-p-glossary .ws-glo-bar", t: "Tìm & lọc", b: "Theo tên, mã BG, mã KPI, định nghĩa; chuyên đề; quản lý nghiệp vụ; danh sách tích chọn trạng thái." },
        { sel: "#dgWs .ws-glo-i", t: "Danh sách thuật ngữ", b: "Bấm một thuật ngữ để xem chi tiết và đề xuất sửa / công bố ở bên phải." }
      ]
    },

    // ------------------------------------------------------------------ Chỉnh sửa hàng loạt cột
    bulkcols: {
      title: "Chỉnh sửa hàng loạt cột",
      menu: "Quản trị dữ liệu › Danh mục dữ liệu › Chỉnh sửa hàng loạt cột",
      purpose: "Biên tập từ điển cột của từng tài sản trên một màn hình: mô tả nghiệp vụ, thuật ngữ, nhãn dữ liệu cá nhân (DLCN) và phân loại — sửa từng ô, gán hàng loạt cho nhiều cột, hoặc nhập / xuất Excel. Mọi thay đổi gửi thành một đề xuất.",
      who: ["Chủ sở hữu, người quản lý của tài sản, steward hoặc ADMIN. Người khác xem được nhưng không gửi được đề xuất."],
      layout: [
        "**4 thẻ số**: tài sản dữ liệu kho, tài sản đã có mô tả, tài sản có DLCN, thuật ngữ để gắn cột.",
        "**Bên trái**: danh sách tài sản (tìm theo tên, nhãn DLCN đỏ = máy quét nghi có dữ liệu cá nhân). Tài sản đang sửa được tô nền.",
        "**Bên phải**: trình sửa cột của tài sản đang chọn (tiêu đề là tên tài sản · số cột): ô **Lọc cột…**, thanh **gán hàng loạt** (Gán nhãn DLCN, Gán phân loại, Gán thuật ngữ, Áp dụng gợi ý máy quét, Xuất Excel cột, Nhập Excel/CSV cột), bảng cột (Cột, Mô tả, Thuật ngữ, Dữ liệu cá nhân, Phân loại).",
        "**Thanh dưới** chỉ hiện khi có cột đã sửa: số cột đã sửa, **Bỏ thay đổi**, **Gửi đề xuất**. Ô đã sửa được tô vàng."
      ],
      flows: [
        { t: "Sửa mô tả từng cột", s: [
          "Chọn tài sản ở danh sách trái.",
          "Gõ vào ô **Mô tả** của cột; ô đổi màu vàng và thanh dưới hiện \"N cột đã sửa\".",
          "Bấm **Gửi đề xuất**, ghi lý do (có thể để trống) rồi gửi."
        ] },
        { t: "Gán nhãn / thuật ngữ cho nhiều cột cùng lúc", s: [
          "Tích ô đầu dòng các cột cần gán (ô ở tiêu đề = chọn tất cả cột trên trang).",
          "Chọn giá trị ở **Gán nhãn DLCN**, **Gán phân loại** hoặc **Gán thuật ngữ** — giá trị được điền cho mọi cột đã tích.",
          "Kiểm tra lại rồi **Gửi đề xuất**."
        ] },
        { t: "Dùng kết quả máy quét DLCN", s: [
          "Với tài sản có cột bị máy quét đánh dấu (dòng chữ hồng \"Máy quét: …\" dưới ô DLCN), bấm **Áp dụng gợi ý máy quét**.",
          "Nhãn được điền theo gợi ý (chưa gửi) — rà soát, sửa nếu cần rồi gửi đề xuất."
        ] },
        { t: "Làm việc bằng Excel", s: [
          "Bấm **Xuất Excel cột** để tải từ điển hiện tại (có cả các ô bạn đang sửa).",
          "Sửa trong Excel, giữ nguyên cột COLUMN_NAME. Cột DATA_TAG nhận BASIC / SENSITIVE / NONE hoặc \"DLCN cơ bản\", \"DLCN nhạy cảm\", \"Không phải DLCN\"; LABEL nhận PUBLIC / INTERNAL / CONFIDENTIAL / RESTRICTED hoặc tên tiếng Việt.",
          "Bấm **Nhập Excel/CSV cột**: các ô khác giá trị hiện tại được điền vào bảng; cột không thuộc tài sản bị bỏ qua và được báo lại. Rà soát rồi gửi đề xuất."
        ] },
        { t: "Bỏ thay đổi hoặc chuyển tài sản", s: [
          "**Bỏ thay đổi** (thanh dưới): hỏi xác nhận rồi đưa các ô về giá trị ban đầu — bạn vẫn ở lại trình sửa để làm tiếp.",
          "Chọn tài sản khác khi còn thay đổi chưa gửi: hệ thống hỏi trước; **Hủy** để giữ nguyên phần đang sửa.",
          "Rời trang / đổi menu khi còn thay đổi chưa gửi cũng được hỏi trước."
        ] }
      ],
      tips: [
        "Một đề xuất tối đa 500 cột. Bảng nhiều cột: dùng ô Lọc cột và phân trang (25–200 cột/trang).",
        "Sau khi gửi, giá trị trên màn hình vẫn là giá trị đang lưu cho tới khi đề xuất được duyệt."
      ],
      related: ["asset", "glossary", "security", "inbox"],
      tour: [
        { sel: "#dgWs .ws-bulk-list", t: "Chọn tài sản", b: "Tìm và chọn tài sản cần sửa cột. Nhãn DLCN đỏ: máy quét nghi có dữ liệu cá nhân." },
        { sel: "#dgWs .ws-coltools", t: "Gán hàng loạt & Excel", b: "Tích chọn cột rồi gán nhãn DLCN, phân loại, thuật ngữ; xuất / nhập Excel; áp dụng gợi ý máy quét." },
        { sel: "#dgWs .ws-coled", t: "Bảng cột", b: "Sửa trực tiếp từng ô. Ô đã sửa tô vàng; thanh dưới hiện khi có thay đổi để Gửi đề xuất hoặc Bỏ thay đổi." }
      ]
    },

    // ------------------------------------------------------------------ Thu thập metadata
    harvest: {
      title: "Thu thập metadata tự động",
      menu: "Quản trị dữ liệu › Danh mục dữ liệu › Thu thập metadata",
      purpose: "Mỗi ngày hệ thống quét kho dữ liệu và so với lần trước: phát hiện bảng mới, bảng đổi cấu trúc cột (thêm / bớt / đổi kiểu), bảng đã xóa và bảng chưa có trong danh mục, để steward đưa vào quản trị.",
      who: ["Mọi người có menu Danh mục xem được. **Chạy ngay, Đổi lịch, Đăng ký vào danh mục**: steward hoặc ADMIN."],
      layout: [
        "**Lịch thu thập**: giờ chạy hằng ngày (mặc định 05:30), kết quả lần gần nhất; nút **Đổi lịch**, **Chạy ngay**.",
        "**4 thẻ số**: Bảng mới (7 ngày), Đổi cấu trúc (7 ngày), Đã xóa khỏi kho, Chưa có trong danh mục.",
        "**Tab** tương ứng 4 nhóm, ô **Lọc theo tên bảng**, ô **Gồm bảng kỹ thuật** (TBENGEN_, _TMP, _BK…; mặc định ẩn)."
      ],
      flows: [
        { t: "Xử lý bảng mới / chưa có trong danh mục", s: [
          "Mở tab **Bảng mới** hoặc **Chưa có trong danh mục**.",
          "Bấm tên bảng để xem cột; chọn các bảng cần quản trị và bấm **Đăng ký vào danh mục**.",
          "Bảng xuất hiện trong Danh mục dữ liệu; tiếp tục **Đề xuất cập nhật hồ sơ** cho từng bảng."
        ] },
        { t: "Rà soát bảng đổi cấu trúc", s: [
          "Mở tab **Đổi cấu trúc**: mỗi dòng liệt kê cột thêm / bớt / đổi kiểu.",
          "Cập nhật mô tả cột mới ở Chỉnh sửa hàng loạt cột; kiểm tra model / báo cáo bị ảnh hưởng ở Lineage & tác động."
        ] }
      ],
      tips: ["Chạy ngay mất vài phút với hơn 8.000 bảng; trong lúc chạy trang tự cập nhật trạng thái."],
      related: ["explore", "bulkcols", "lineage"],
      tour: [
        { sel: "#dgWs .x-harvest .ws-card, #dgWs .x-harvest", t: "Lịch & kết quả", b: "Giờ quét hằng ngày, lần quét gần nhất; Đổi lịch hoặc Chạy ngay." },
        { sel: "#dgWs .x-harvest .ws-tiles, #dgWs .ws-tiles", t: "Thay đổi phát hiện", b: "Bảng mới, đổi cấu trúc, đã xóa, chưa có trong danh mục." },
        { sel: "#dgWs .x-harvest .ws-tabs, #dgWs .ws-tabs", t: "Danh sách theo nhóm", b: "Chọn nhóm, lọc theo tên, đăng ký bảng vào danh mục." }
      ]
    },

    // ------------------------------------------------------------------ Lineage
    lineage: {
      title: "Lineage & tác động",
      menu: "Quản trị dữ liệu › Lineage & tác động",
      purpose: "Dữ liệu đi từ đâu tới đâu, và những gì bị ảnh hưởng khi một bảng thay đổi: đồ thị nguồn phía trên → tài sản đang xem → nơi dùng phía dưới, theo bảng hoặc theo từng cột.",
      who: ["Mọi người dùng có menu Lineage & tác động."],
      layout: [
        "**Thanh công cụ**: tìm bảng / view / model, lọc loại (bảng trên kho, view tham số, model, báo cáo…), **Theo bảng / Theo cột**, số **tầng phía trên** và **phía dưới**.",
        "**Danh sách bên trái**: mọi tài sản có quan hệ, xếp theo mức được dùng (↑ số nguồn, ↓ số nơi dùng).",
        "**Đồ thị bên phải**: trái → phải; chú giải Nguồn (phía trên) · Đang xem · Nơi dùng (phía dưới); nút **Phân tích tác động**; phóng to / thu nhỏ / vừa màn hình ở góc dưới."
      ],
      flows: [
        { t: "Xem nguồn gốc và nơi dùng của một bảng", s: [
          "Tìm hoặc chọn tài sản ở danh sách trái — đồ thị vẽ tài sản ở giữa.",
          "Rê chuột lên một nút để làm sáng cả chuỗi liên quan; kéo để di chuyển, lăn chuột để phóng to.",
          "Tăng **Tầng phía trên / phía dưới** để xem xa hơn; tầng đông được gộp thành nút \"+N\", bấm để mở.",
          "Bấm vào một nút để chuyển sang xem tài sản đó."
        ] },
        { t: "Phân tích tác động trước khi sửa bảng", s: [
          "Chọn bảng sắp thay đổi, bấm **Phân tích tác động**.",
          "Danh sách liệt kê mọi view / model / báo cáo phía dưới theo tầng, kèm lịch chạy và trạng thái lần chạy gần nhất — gửi cho các bên liên quan trước khi sửa."
        ] },
        { t: "Lineage theo cột", s: [
          "Chọn một view hoặc model, bấm **Theo cột**.",
          "Mỗi cột đầu ra nối tới cột nguồn tạo ra nó (theo câu SQL của model / view)."
        ] }
      ],
      tips: ["Đồ thị được vẽ từ SQL thật của view / model và metadata nạp dữ liệu, tự cập nhật vài phút một lần."],
      related: ["asset", "studio", "harvest"],
      tour: [
        { sel: "#dgWs .x-ln-tools", t: "Công cụ", b: "Tìm, lọc loại, chọn Theo bảng / Theo cột và số tầng phía trên / phía dưới." },
        { sel: "#dgWs .x-ln-list, #dgWs .x-ln-item", t: "Danh sách tài sản", b: "↑ số nguồn, ↓ số nơi dùng. Bấm để vẽ đồ thị." },
        { sel: "#dgWs .dgg, #dgWs .x-ln-graph", t: "Đồ thị", b: "Rê chuột để làm sáng chuỗi; kéo / lăn chuột để di chuyển, phóng to; Phân tích tác động ở góc trên." }
      ]
    },

    // ------------------------------------------------------------------ Chất lượng
    quality: {
      title: "Chất lượng dữ liệu",
      menu: "Quản trị dữ liệu › Chất lượng dữ liệu",
      purpose: "Quy tắc kiểm tra theo 7 tiêu chí DAMA (đầy đủ, duy nhất, hợp lệ, nhất quán, toàn vẹn, kịp thời, chính xác), chạy trực tiếp trên kho dữ liệu; điểm chất lượng, bản ghi lỗi, lịch chạy tự động, cảnh báo và chặn xuất bản dữ liệu kém chất lượng.",
      who: [
        "Mọi người có menu Chất lượng xem được kết quả.",
        "**Tạo / sửa / xóa quy tắc**: đề xuất, cần duyệt. **Chạy ngay, Đặt lịch, Chặn xuất bản**: steward hoặc ADMIN."
      ],
      layout: [
        "**Kiểm tra tự động & cảnh báo**: trạng thái lịch chạy, ai nhận cảnh báo; nút **Đặt lịch**, **Chạy tất cả ngay**; ô **Chặn xuất bản khi chất lượng không đạt**.",
        "**4 thẻ số**: điểm chất lượng trung bình, quy tắc đang áp dụng, tài sản có quy tắc, lần kiểm tra gần nhất.",
        "**Tab Tổng quan**: điểm theo tiêu chí DAMA, kiểm tra lỗi nhiều nhất, lần chạy gần nhất, tài sản có nhiều quy tắc nhất. **Tab Quy tắc**: danh sách quy tắc (lọc, chạy thử, sửa, xóa). **Tab Kết quả kiểm tra**: kết quả từng lần."
      ],
      flows: [
        { t: "Tạo quy tắc kiểm tra", s: [
          "Bấm **Tạo quy tắc**, chọn bảng, cột, tiêu chí DAMA và loại kiểm tra (không rỗng, duy nhất, trong miền giá trị, khớp mẫu, tham chiếu bảng khác…), mức nghiêm trọng.",
          "Bấm **Chạy thử** để xem số bản ghi lỗi và vài bản ghi mẫu trước khi gửi.",
          "Gửi đề xuất; quy tắc áp dụng sau khi được duyệt. Câu SQL kiểm tra do hệ thống sinh từ biểu mẫu."
        ] },
        { t: "Bật kiểm tra tự động", s: [
          "Bấm **Đặt lịch**, chọn giờ chạy hằng ngày và người nhận cảnh báo.",
          "Quy tắc không đạt sẽ gửi thông báo trong ứng dụng (và email / Teams nếu đã cấu hình)."
        ] },
        { t: "Chặn xuất bản dữ liệu kém chất lượng", s: [
          "Tích **Chặn xuất bản khi chất lượng không đạt**.",
          "Trước khi thay dữ liệu của một model, hệ thống chạy các quy tắc mức Nghiêm trọng trên bảng tạm; vi phạm thì giữ nguyên dữ liệu cũ và báo lỗi ở Giám sát & lịch chạy."
        ] }
      ],
      tips: ["Bấm một dòng ở \"Kiểm tra lỗi nhiều nhất\" để xem bản ghi lỗi mẫu.", "Quy tắc của một bảng cũng hiển thị ở tab Chất lượng của trang tài sản."],
      related: ["asset", "monitor", "inbox"],
      tour: [
        { sel: "#dgWs .x-dqsched", t: "Kiểm tra tự động", b: "Đặt lịch chạy hằng ngày, chạy ngay và bật chặn xuất bản khi chất lượng không đạt." },
        { sel: "#dgWs .ws-tiles", t: "Số liệu chất lượng", b: "Điểm trung bình, số quy tắc, tài sản có quy tắc, lần kiểm tra gần nhất." },
        { sel: "#dgWs .ws-tabs", t: "Tổng quan · Quy tắc · Kết quả", b: "Điểm theo tiêu chí DAMA, quản lý quy tắc và xem kết quả từng lần chạy." }
      ]
    },

    // ------------------------------------------------------------------ Bảo mật
    security: {
      title: "Bảo mật & dữ liệu cá nhân",
      menu: "Quản trị dữ liệu › Bảo mật & DLCN",
      purpose: "Cột nào là dữ liệu cá nhân (DLCN), được che ra sao, ai được xem rõ — theo Nghị định 13/2023/NĐ-CP. Che áp dụng ngay cho SQL Workspace và màn chạy thử của Biến đổi dữ liệu; mọi lần chạy được ghi nhật ký.",
      who: [
        "Mọi người có menu Bảo mật & DLCN xem được.",
        "**Xác nhận / loại trừ DLCN**: steward hoặc ADMIN. **Sửa chính sách che, lọc dòng (RLS)**: đề xuất, ADMIN duyệt."
      ],
      layout: [
        "**5 tab**: Tổng quan · Trường nhạy cảm · Chính sách che · Báo cáo tuân thủ · Lọc dòng (RLS) & bản che.",
        "**Phạm vi**: Trên kho (áp dụng che) hoặc Hệ thống nguồn (đã quét); nút **Làm mới số liệu**.",
        "**Tổng quan**: số cột / bảng có DLCN, chờ steward xác nhận, đã xác nhận, chính sách che đang bật; sơ đồ 4 bước Nhận diện → Steward xác nhận → Chính sách che → Áp dụng ngay; bảng theo loại DLCN kèm chính sách áp dụng."
      ],
      flows: [
        { t: "Xác nhận cột dữ liệu cá nhân (steward)", s: [
          "Mở tab **Trường nhạy cảm**, lọc **Chờ xác nhận**, theo loại DLCN, mức rủi ro hoặc tìm bảng / cột.",
          "Tích các cột, bấm **Xác nhận là DLCN** (chọn loại: cơ bản / nhạy cảm, kiểu dữ liệu) hoặc **Loại trừ** (không phải DLCN).",
          "Cột chưa xác nhận vẫn được che (an toàn trước); cột bị loại trừ thôi che và ADMIN được thông báo."
        ] },
        { t: "Xem và điều chỉnh chính sách che", s: [
          "Mở tab **Chính sách che**: mỗi loại DLCN có một cách che (giữ 3 số cuối điện thoại, chỉ giữ năm sinh, che toàn bộ địa chỉ…) và danh sách vai trò được miễn.",
          "Sửa cách che hoặc vai trò được miễn rồi gửi đề xuất; ADMIN duyệt xong, chính sách mới áp dụng ngay cho SQL Workspace và màn chạy thử."
        ] },
        { t: "Lập báo cáo tuân thủ", s: [
          "Mở tab **Báo cáo tuân thủ**: tổng hợp DLCN theo loại, theo hệ thống, bảng chưa có chủ sở hữu, biện pháp bảo vệ.",
          "Bấm **Xuất báo cáo** để gửi bộ phận pháp chế / an toàn thông tin."
        ] }
      ],
      tips: [
        "Che áp dụng theo nguồn gốc của cột: đổi tên cột hay lồng câu truy vấn vẫn bị che.",
        "Vai trò có quyền \"Xem dữ liệu cá nhân không bị che\" (Vai trò & phân quyền) mới thấy dữ liệu rõ."
      ],
      related: ["bulkcols", "sqlws", "admin.roles"],
      tour: [
        { sel: "#dgWs .ws-tabs", t: "5 tab bảo mật", b: "Tổng quan, Trường nhạy cảm, Chính sách che, Báo cáo tuân thủ, Lọc dòng (RLS)." },
        { sel: "#dgWs .ws-tiles", t: "Số liệu DLCN", b: "Cột / bảng có DLCN, chờ xác nhận, đã xác nhận, chính sách che đang bật." }
      ]
    },

    // ------------------------------------------------------------------ SQL Workspace
    sqlws: {
      title: "SQL Workspace",
      menu: "Khai thác & Vận hành › SQL Workspace",
      purpose: "Viết và chạy câu truy vấn nhanh trên kho dữ liệu (StarRocks) hoặc Oracle — chỉ đọc, kết quả tự che dữ liệu cá nhân; lưu câu hay dùng, xuất CSV / Excel, chuyển câu truy vấn thành model biến đổi.",
      who: ["Vai trò có menu SQL Workspace. Mức dùng của vai trò (Chỉ xem / Phân tích / Kỹ sư / Quản trị — Vai trò & phân quyền) quyết định được chạy những gì và tối đa bao nhiêu dòng."],
      layout: [
        "**Bên trái**: **Câu truy vấn của tôi** (câu đã lưu, tìm theo tên) và **Kho dữ liệu** — cây bảng nhóm theo hệ thống; lọc theo tên bảng hoặc tên cột. Bấm tên để chèn vào câu SQL, ▶ để xem nhanh 100 dòng, 🔒 = cột được che.",
        "**Thanh công cụ**: **Chạy** (Ctrl + Enter), chọn máy **StarRocks / Oracle**, **Tối đa N dòng**, **Định dạng**, **Lưu** (Ctrl + S), **Xuất CSV**, **Xuất Excel**, **Chuyển thành model →**.",
        "**Trình soạn** nhiều tab (+ để mở tab mới); gợi ý tên bảng / cột / biến @@ khi gõ.",
        "**Bên dưới**: **Kết quả** (lọc trong kết quả, số dòng, thời gian chạy) và **Lịch sử chạy**."
      ],
      flows: [
        { t: "Chạy một truy vấn", s: [
          "Lọc tìm bảng ở cây Kho dữ liệu, bấm tên bảng để chèn vào trình soạn (hoặc ▶ để xem nhanh).",
          "Viết câu SELECT; dùng biến dùng chung bằng @@TÊN@@ (gõ @@ để chọn).",
          "Nhấn **Ctrl + Enter** (hoặc **Chạy**)."
        ] },
        { t: "Lưu và chia sẻ kết quả", s: [
          "**Lưu** (Ctrl + S) để giữ câu ở mục Câu truy vấn của tôi.",
          "**Xuất CSV / Excel** để tải kết quả (cột DLCN vẫn bị che theo vai trò)."
        ] },
        { t: "Biến câu truy vấn thành model chạy hằng ngày", s: [
          "Bấm **Chuyển thành model →**: câu SQL mở trong Biến đổi dữ liệu.",
          "Đặt tên DM_ / RPT_, chạy thử, lưu, rồi nạp dữ liệu và đặt lịch."
        ] }
      ],
      tips: [
        "Chỉ chạy được câu đọc (SELECT / WITH); câu ghi bị từ chối.",
        "Mọi lần chạy được ghi vào Nhật ký kiểm toán (người chạy, câu SQL, thời gian)."
      ],
      related: ["studio", "vars", "security"],
      tour: []
    },

    // ------------------------------------------------------------------ Biến đổi dữ liệu — danh sách
    studio: {
      title: "Biến đổi dữ liệu — danh sách model",
      menu: "Khai thác & Vận hành › Biến đổi dữ liệu",
      purpose: "Quản lý tập trung các model biến đổi dữ liệu hằng ngày: bảng DM_ (xử lý trung gian) và RPT_ (báo cáo cuối) chạy trực tiếp trên kho phân tích StarRocks. Viết SQL kiểu Oracle, hệ thống tự biên dịch sang StarRocks, chạy thử, nạp và đặt lịch.",
      who: ["Vai trò có menu Biến đổi dữ liệu. Mức dùng của vai trò (Chỉ xem / Phân tích / Kỹ sư / Quản trị) quyết định được chạy thử, lưu, nạp dữ liệu, lập lịch và sửa model của người khác hay không."],
      layout: [
        "**Thanh luồng chạy**: lọc nhanh **Tất cả / Di động · DD / Băng rộng T-1 / Băng rộng · BR / Tự tạo**, kèm số model đẩy báo cáo cuối và model lưu lịch sử.",
        "**Bộ lọc**: tìm theo tên, mã cũ, bảng đích, người tạo; nhóm luồng chạy; loại model (Báo cáo cuối, Lưu lịch sử chi tiết, Bảng xử lý trung gian, Chạy lặp 65 tỉnh, Nạp bù theo khóa); chuyên đề; trạng thái; ô **Của tôi**.",
        "**Bảng model**: tên model, luồng & tầng chạy, loại & đích xuất bản/lịch sử, chuyên đề (đổi trực tiếp), trạng thái & lần chạy gần nhất, số phụ thuộc (↑ nguồn, ↓ nơi dùng), liên kết **Lineage** / **Dữ liệu**.",
        "Nút **Giám sát & luồng hằng ngày** và **Model mới**."
      ],
      flows: [
        { t: "Tạo model mới", s: [
          "Bấm **Model mới** — trình soạn mở với tiền tố mặc định `DM_` (có thể đổi sang `RPT_` cho báo cáo cuối).",
          "Viết SQL, chạy thử, gán nhóm luồng / đích xuất bản (nếu cần), rồi lưu (xem hướng dẫn của trình soạn model)."
        ] },
        { t: "Tìm và kiểm tra model đang lỗi", s: [
          "Chọn luồng chạy (DD / BR_T1 / BR / Tự tạo) hoặc chọn trạng thái **Chạy gần nhất lỗi**.",
          "Bấm tên model để mở trình soạn sửa SQL, hoặc bấm **Lineage** / **Dữ liệu** để tra cứu nguồn và kết quả."
        ] }
      ],
      tips: ["Model trùng nguồn với model có sẵn (≥ 85%) được gợi ý tái sử dụng để tránh tính trùng."],
      related: ["studio.editor", "monitor", "vars", "sqlws"],
      tour: [
        { sel: "#dgWs .x-filters", t: "Nhóm luồng & bộ lọc", b: "Lọc nhanh theo luồng chạy hằng ngày (DD, BR_T1, BR, Tự tạo), loại model, chuyên đề và trạng thái." },
        { sel: "#dgWs .ws-head", t: "Tạo model & giám sát", b: "Bấm Model mới để soạn model, hoặc mở Giám sát & luồng hằng ngày." }
      ]
    },

    // ------------------------------------------------------------------ Biến đổi dữ liệu — trình soạn
    "studio.editor": {
      title: "Biến đổi dữ liệu — trình soạn model",
      menu: "Khai thác & Vận hành › Biến đổi dữ liệu › (mở một model)",
      purpose: "Soạn một model SQL: viết SQL kiểu Oracle, xem bản StarRocks biên dịch tự động, chạy thử tối đa 200 dòng (chỉ đọc), xem phả hệ nguồn, lưu phiên bản, cấu hình luồng hằng ngày / đích báo cáo / lịch sử, nạp dữ liệu vào kho và đặt lịch chạy.",
      who: ["Như danh sách model: tùy mức dùng của vai trò (Chỉ xem / Phân tích / Kỹ sư / Quản trị)."],
      layout: [
        "**Thanh trên**: ← Danh sách, ☰, **Mở**, **Mới**, tên model (`DM_` / `RPT_`), trạng thái; **Chạy thử**, **Lưu**, **Nạp dữ liệu**, **Giám sát**, ⋯ (**Lập lịch chạy hằng ngày**, **Chốt giá trị biến động**, **Hướng dẫn & phím tắt**).",
        "**Bên trái**: **Phả hệ** (bảng nguồn & model con, gợi ý tái sử dụng), **Bảng** (cây bảng kho), **Biến** (biến @@, nút **Thêm**).",
        "**Trình soạn**: **Soạn SQL** (Oracle), **SQL biên dịch** (StarRocks, chỉ đọc), **Song song** (hai bản cạnh nhau); công cụ **Định dạng**, **Phả hệ** (đồ thị), **Thử biến**, **Thuộc tính** (mô tả, chuyên đề, nhóm luồng DD/BR_T1/BR/Tự tạo, đích báo cáo tổng hợp, lưu lịch sử HIST, kiểu nạp Atomic SWAP / Incremental).",
        "**Bên dưới**: **Kết quả** chạy thử, **Cột đầu ra**, **Lịch sử chạy**; thanh trạng thái (bản, số bảng nguồn, dòng / cột con trỏ)."
      ],
      flows: [
        { t: "Viết và chạy thử", s: [
          "Viết SQL ở **Soạn SQL** (cú pháp Oracle; dùng @@BIẾN@@ cho tham số).",
          "Nhấn **Ctrl + Enter** / **Chạy thử**: tối đa 200 dòng, chỉ đọc, DLCN bị che.",
          "Xem **SQL biên dịch** nếu cần kiểm tra bản StarRocks; lỗi biên dịch hiện ở thanh trạng thái."
        ] },
        { t: "Lưu, nạp dữ liệu và đặt lịch", s: [
          "**Lưu** (Ctrl + S): kiểm tra cú pháp và tạo phiên bản mới.",
          "**Nạp dữ liệu**: tạo / thay bảng đích trên kho (nếu bật chặn xuất bản, quy tắc chất lượng chạy trước khi thay).",
          "**Thuộc tính** để gán vào luồng hằng ngày (DD / BR_T1 / BR), đích đẩy báo cáo hoặc lưu lịch sử; hoặc dùng ⋯ → **Lập lịch chạy hằng ngày** để đặt lịch riêng."
        ] }
      ],
      tips: ["Ctrl + K mở nhanh danh sách model đã lưu.", "Gợi ý tái sử dụng (≥ 85% trùng nguồn) giúp tránh viết trùng model đã có."],
      related: ["studio", "monitor", "vars", "lineage"],
      tour: []
    },

    // ------------------------------------------------------------------ Tham số dùng chung
    vars: {
      title: "Tham số dùng chung (biến @@)",
      menu: "Khai thác & Vận hành › Tham số dùng chung",
      purpose: "Khai báo một lần, dùng ở mọi câu SQL bằng @@TÊN@@ (Biến đổi dữ liệu, SQL Workspace). Giá trị tự tính được cập nhật mỗi lần chạy; sửa một nơi, mọi model dùng nó nhận giá trị mới.",
      who: ["Mọi vai trò có menu xem được. **Thêm / sửa** tham số là đề xuất, cần duyệt."],
      layout: [
        "Nút **Xuất danh sách**, **Thêm tham số**.",
        "**Tìm** theo tên, giá trị, mô tả; lọc **Tất cả / Đang được dùng / Chưa câu SQL nào dùng / Cần xử lý (lỗi / thiếu giá trị trên kho)**; tổng số tham số và số câu SQL đang dùng.",
        "**Bảng**: Tham số, Ý nghĩa, Giá trị hiện tại, Cách tính (**Tự tính (công thức)** hoặc **Giá trị cố định**, kèm công thức), Dùng ở (số câu SQL), **Sửa**. Tham số có lỗi tính hiện thông báo lỗi màu đỏ."
      ],
      flows: [
        { t: "Thêm tham số", s: [
          "Bấm **Thêm tham số**, đặt tên (chữ hoa, gạch dưới), ý nghĩa.",
          "Chọn **Giá trị cố định** và nhập giá trị, hoặc **Tự tính** và nhập công thức (ví dụ `TO_CHAR(SYSDATE - 1, 'YYYYMMDD')`); xem trước giá trị tính được.",
          "Gửi đề xuất; dùng trong SQL bằng @@TÊN@@ sau khi được duyệt."
        ] },
        { t: "Sửa một tham số đang dùng", s: [
          "Xem cột **Dùng ở** để biết bao nhiêu câu SQL bị ảnh hưởng.",
          "Bấm **Sửa**, đổi giá trị / công thức, ghi lý do và gửi đề xuất."
        ] }
      ],
      tips: ["Tham số có thể tham chiếu tham số khác (@@A@@ trong công thức của @@B@@)."],
      related: ["studio.editor", "sqlws"],
      tour: [
        { sel: "#dgWs .ws-p-vars .ws-head, #dgWs .ws-head", t: "Thêm & xuất", b: "Thêm tham số mới (đề xuất) hoặc xuất danh sách." },
        { sel: "#dgWs .x-vt", t: "Danh sách tham số", b: "Giá trị hiện tại, cách tính, số câu SQL đang dùng; bấm Sửa để đề xuất thay đổi." }
      ]
    },

    // ------------------------------------------------------------------ Giám sát
    monitor: {
      title: "Giám sát & lịch chạy",
      menu: "Khai thác & Vận hành › Giám sát & lịch chạy",
      purpose: "Theo dõi các luồng biến đổi hằng ngày, đồng bộ bảng nguồn về StarRocks và các lượt nạp dữ liệu: tiến trình đang chạy, tỷ lệ thành công, lỗi theo nhóm nguyên nhân, model chạy chậm và mọi lịch chạy của hệ thống.",
      who: ["Vai trò có menu Giám sát & lịch chạy. Kích hoạt luồng / đồng bộ nguồn / chạy lại: Kỹ sư trở lên."],
      layout: [
        "**Khoảng thời gian**: 1 giờ · 6 giờ · 24 giờ · 7 ngày; **Tự cập nhật** (15 giây) và nút làm mới.",
        "**Tab**: **Tổng quan** · **Luồng hằng ngày & Nguồn** · **Lượt chạy** · **Lịch chạy** · **Sức khỏe model**.",
        "**Tổng quan**: Lượt chạy, Tỷ lệ thành công, Lỗi chưa xử lý, Đang chạy, Dòng đã nạp, Thời gian p95; biểu đồ lượt chạy theo thời gian; Chạy chậm nhất; Lỗi theo nhóm nguyên nhân.",
        "**Luồng hằng ngày & Nguồn**: các luồng DD / BR_T1 / BR (Đồng bộ nguồn → Chốt biến @@ → Chạy DAG → Đẩy báo cáo → Lưu lịch sử), nhật ký pha chạy, và bảng cấu hình đồng bộ nguồn SingleStore / Iceberg → StarRocks."
      ],
      flows: [
        { t: "Theo dõi hoặc chạy luồng hằng ngày & đồng bộ nguồn", s: [
          "Mở tab **Luồng hằng ngày & Nguồn** để xem trạng thái từng luồng (DD, BR_T1, BR) và từng pha gần nhất.",
          "Lọc bảng nguồn theo chế độ (SS Full / Iceberg / SS Window) hoặc trạng thái (Thành công / Lỗi / Chờ chạy); bấm **Đồng bộ nguồn** để đồng bộ ngay."
        ] },
        { t: "Xử lý một lượt chạy lỗi", s: [
          "Ở **Tổng quan** bấm nhóm lỗi, hoặc mở tab **Lượt chạy** và lọc Lỗi.",
          "Mở lượt chạy để xem thông báo lỗi, câu SQL và log.",
          "Sửa model ở Biến đổi dữ liệu rồi chạy lại."
        ] },
        { t: "Xem mọi lịch chạy", s: [
          "Mở tab **Lịch chạy**: lịch của luồng hằng ngày, model biến đổi, thu thập metadata và kiểm tra chất lượng.",
          "Mở model ở Biến đổi dữ liệu để đổi hoặc tắt lịch riêng."
        ] }
      ],
      tips: ["Khi chặn xuất bản bật ở Chất lượng dữ liệu, lượt bị chặn do vi phạm quy tắc hiện ở nhóm lỗi \"Chất lượng\"."],
      related: ["studio", "quality"],
      tour: []
    },

    // ------------------------------------------------------------------ Quản trị hệ thống
    "admin.users": {
      title: "Quản trị hệ thống — Người dùng",
      menu: "Quản trị hệ thống › Người dùng",
      purpose: "Danh sách tài khoản: vai trò, trạng thái, đơn vị, phạm vi dữ liệu, lần hoạt động gần nhất. Thêm, khóa, đổi vai trò người dùng.",
      who: ["Chỉ ADMIN. Mọi thay đổi là đề xuất; **một ADMIN khác** duyệt rồi mới áp dụng."],
      layout: [
        "**Tìm** theo tài khoản, tên, email; lọc **Tất cả vai trò**, **Tất cả trạng thái**; tổng số tài khoản.",
        "**Bảng**: Tài khoản, Họ tên, Vai trò, Trạng thái (Hoạt động / Đã khóa), Đơn vị, Phạm vi, Hoạt động; nút **Đổi vai trò**, **Khóa** / **Mở khóa** từng dòng.",
        "Nút **Thêm người dùng** ở góc trên."
      ],
      flows: [
        { t: "Thêm người dùng", s: [
          "Bấm **Thêm người dùng**, nhập tài khoản, họ tên, email, đơn vị, vai trò.",
          "Gửi đề xuất; tài khoản dùng được sau khi một ADMIN khác duyệt."
        ] },
        { t: "Đổi vai trò / khóa tài khoản", s: [
          "Tìm người dùng, bấm **Đổi vai trò** (chọn vai trò mới) hoặc **Khóa**.",
          "Ghi lý do, gửi đề xuất."
        ] }
      ],
      tips: ["Người dùng đổi mật khẩu của mình ở menu tài khoản (góc trên bên phải)."],
      related: ["admin.roles", "admin.audit"],
      tour: [
        { sel: "#dgWs .x-admin .x-admin-i, #dgWs .x-admin", t: "Các mục quản trị", b: "Người dùng, Vai trò & phân quyền, Cơ cấu tổ chức, Chính sách duyệt & thông báo, Nhật ký kiểm toán." },
        { sel: "#dgWs .x-admin-main .ws-filters, #dgWs .x-admin-main .ws-input", t: "Tìm & lọc", b: "Theo tài khoản, tên, email, vai trò, trạng thái." }
      ]
    },
    "admin.roles": {
      title: "Quản trị hệ thống — Vai trò & phân quyền",
      menu: "Quản trị hệ thống › Vai trò & phân quyền",
      purpose: "Mỗi người dùng có một vai trò. Vai trò quyết định menu nào hiện ra, tính năng nào dùng được và bảng tham số nào được xem / đề xuất sửa.",
      who: ["Chỉ ADMIN; thay đổi là đề xuất, một ADMIN khác duyệt."],
      layout: [
        "**Bên trái**: danh sách vai trò (số người dùng, số menu, steward), nút **Tạo**.",
        "**Bên phải**: vai trò đang chọn với 3 tab **Menu & tính năng** · **Người dùng** · **Bảng tham số được dùng**; nút **Sao chép quyền từ vai trò khác…**.",
        "**Menu được thấy**: bật / tắt từng menu (Trang chủ, Phê duyệt luôn có).",
        "**Tính năng**: Mức dùng SQL Workspace & Biến đổi dữ liệu (Chỉ xem / Phân tích / Kỹ sư / Quản trị), Quản lý dữ liệu (steward), Xem dữ liệu cá nhân không bị che, Duyệt đề xuất thay đổi (cấu hình ở Chính sách duyệt)."
      ],
      flows: [
        { t: "Tạo vai trò mới", s: [
          "Bấm **Tạo**, đặt mã và tên vai trò.",
          "Dùng **Sao chép quyền từ vai trò khác** để bắt đầu từ một vai trò gần giống, rồi bật / tắt menu và tính năng.",
          "Ở tab **Bảng tham số được dùng**, chọn mức Không / Xem / Đề xuất sửa cho từng bảng.",
          "Gửi đề xuất."
        ] },
        { t: "Thu hẹp quyền của một vai trò", s: [
          "Chọn vai trò, tắt menu không cần; menu bị tắt ẩn khỏi thanh bên và bị chặn ở máy chủ.",
          "Hạ mức SQL Workspace & Biến đổi dữ liệu nếu cần; gửi đề xuất."
        ] }
      ],
      tips: ["Tab Người dùng cho biết ai đang mang vai trò này — kiểm tra trước khi thu hẹp quyền."],
      related: ["admin.users", "admin.policy", "security"],
      tour: [
        { sel: "#dgWs .x-mods, #dgWs .x-role-card", t: "Menu & tính năng", b: "Bật / tắt menu và chọn mức dùng cho vai trò đang chọn." }
      ]
    },
    "admin.org": {
      title: "Quản trị hệ thống — Cơ cấu tổ chức",
      menu: "Quản trị hệ thống › Cơ cấu tổ chức",
      purpose: "Cây đơn vị và nhân sự (lấy từ dữ liệu nhân sự), dùng để gán chủ sở hữu dữ liệu, người quản lý và phạm vi dữ liệu theo đơn vị.",
      who: ["Chỉ ADMIN."],
      layout: ["**Cây tổ chức** (số đơn vị, nguồn đồng bộ từ hệ thống nhân sự HRM — chỉ xem, cơ cấu được sửa ở HRM); ô **Tìm đơn vị theo tên hoặc mã…**; nút **Thu gọn**.", "Mỗi đơn vị liệt kê nhân sự; nhân sự chưa khớp đơn vị nào được báo riêng."],
      flows: [
        { t: "Tra cứu ai phụ trách dữ liệu của một đơn vị", s: [
          "Gõ tên hoặc mã đơn vị vào ô tìm, mở đơn vị để xem nhân sự.",
          "Dùng tên người phụ trách khi đề xuất chủ sở hữu / người quản lý ở hồ sơ tài sản; ở Danh mục dữ liệu gõ owner:<tài khoản> để xem tài sản họ phụ trách."
        ] }
      ],
      tips: ["Cơ cấu tổ chức chỉ đọc: cập nhật từ dữ liệu nhân sự nguồn."],
      related: ["admin.users", "explore"],
      tour: []
    },
    "admin.policy": {
      title: "Quản trị hệ thống — Chính sách duyệt & thông báo",
      menu: "Quản trị hệ thống › Chính sách duyệt & thông báo",
      purpose: "Bảng nào cần duyệt và ai được duyệt, kiểm soát quyền ghi theo bảng, chế độ khẩn cấp, thông báo email / Teams và gợi ý mô tả bằng AI.",
      who: ["Chỉ ADMIN."],
      layout: [
        "**Phê duyệt mặc định**: bật thì mọi lần lưu trên các bảng có menu thành đề xuất chờ duyệt; danh sách bảng được miễn / có thiết lập riêng.",
        "**Kiểm soát quyền theo bảng**: Chỉ ghi nhật ký hoặc **Chặn ghi ngoài quyền**; nút **Áp dụng**.",
        "**Chế độ khẩn cấp**: lý do (bắt buộc), thời hạn, nút **Bật chế độ khẩn cấp**.",
        "**Thông báo qua email và Teams**: bật gửi email, webhook Teams, **Kiểm tra máy chủ email**, **Gửi thư thử cho tôi**.",
        "**Gợi ý mô tả bằng AI**: trạng thái khóa API; gợi ý theo luật luôn chạy."
      ],
      flows: [
        { t: "Cấu hình người duyệt cho một bảng", s: [
          "Ở danh sách thiết lập riêng, chọn bảng, chọn vai trò được duyệt và có cho phép tự duyệt hay không.",
          "Lưu; áp dụng ngay cho các đề xuất mới."
        ] },
        { t: "Sửa gấp không chờ duyệt (khẩn cấp)", s: [
          "Ghi **lý do khẩn cấp**, chọn thời hạn (ví dụ 30 phút), bấm **Bật chế độ khẩn cấp**.",
          "Trong thời hạn đó các lần lưu của bạn áp dụng ngay nhưng vẫn được ghi lại kèm lý do và so sánh trước / sau.",
          "Chế độ tự tắt khi hết hạn; mọi lần lưu khẩn cấp hiện ở Nhật ký kiểm toán."
        ] },
        { t: "Bật thông báo Teams", s: [
          "Tạo Incoming Webhook trong kênh Teams, dán địa chỉ vào ô webhook, bấm **Lưu webhook**.",
          "Bấm **Gửi thư thử cho tôi** / kiểm tra để xác nhận kênh hoạt động."
        ] }
      ],
      tips: ["Trước khi chuyển sang \"Chặn ghi ngoài quyền\", nên để chế độ ghi nhật ký 1 tuần và xem bảng truy cập ngoài quyền bên dưới."],
      related: ["inbox", "admin.audit", "admin.roles"],
      tour: []
    },
    "admin.audit": {
      title: "Quản trị hệ thống — Nhật ký kiểm toán",
      menu: "Quản trị hệ thống › Nhật ký kiểm toán",
      purpose: "Một dòng thời gian duy nhất: ai đã đề xuất, duyệt, từ chối, lưu khẩn cấp, truy cập ngoài quyền, truy vấn SQL và chạy quy tắc chất lượng — lọc và xuất được.",
      who: ["Chỉ ADMIN."],
      layout: [
        "**Bộ lọc**: khoảng thời gian (24 giờ, 7 ngày, 30 ngày, 90 ngày, 12 tháng), loại hành động, người thực hiện, ô **Lọc theo nội dung, bảng, câu SQL…**.",
        "**Bảng**: Thời điểm, Người thực hiện, Hành động, Đối tượng, Nội dung, Trạng thái, Mã đề xuất (bấm để mở đề xuất), **Chi tiết**.",
        "Nút **Xuất nhật ký** tải các dòng đang lọc."
      ],
      flows: [
        { t: "Tra cứu một thay đổi", s: [
          "Chọn khoảng thời gian, gõ tên bảng hoặc mã đề xuất vào ô lọc.",
          "Bấm **Chi tiết** để xem nội dung đầy đủ; bấm mã đề xuất để mở trang Phê duyệt."
        ] },
        { t: "Kiểm tra truy vấn SQL của một người", s: [
          "Chọn người thực hiện và loại \"Truy vấn SQL\".",
          "Xuất nhật ký nếu cần nộp báo cáo."
        ] }
      ],
      tips: ["Nhật ký được giữ lâu dài; dùng khoảng 12 tháng khi rà soát định kỳ."],
      related: ["admin.policy", "inbox"],
      tour: []
    }
  };

  var ORDER = ["general", "home", "inbox", "explore", "asset", "glossary", "bulkcols", "harvest", "lineage", "quality", "security",
    "sqlws", "studio", "studio.editor", "vars", "monitor", "admin.users", "admin.roles", "admin.org", "admin.policy", "admin.audit"];
  var HELP = { pages: PAGES, order: ORDER, version: "2026-11-26" };
  if (typeof module !== "undefined" && module.exports) module.exports = HELP;
  else root.DG_HELP = HELP;
})(typeof window !== "undefined" ? window : this);
