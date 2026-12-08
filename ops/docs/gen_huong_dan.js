// Sinh tài liệu hướng dẫn sử dụng (Markdown) từ nội dung trong ứng dụng: public/js/main/dg-ws-help-content.js
//   node ops\docs\gen_huong_dan.js        -> document\huong-dan\NN-<màn hình>.md + README.md (mục lục)
// Sửa nội dung ở dg-ws-help-content.js (một nguồn cho ngăn "Hướng dẫn" trong app và tài liệu này), rồi chạy lại.
"use strict";
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..", "..");
const H = require(path.join(ROOT, "public", "js", "main", "dg-ws-help-content.js"));
const OUT = path.join(ROOT, "document", "huong-dan");
fs.mkdirSync(OUT, { recursive: true });
for (const f of fs.readdirSync(OUT)) if (/^\d\d-.*\.md$/.test(f)) fs.unlinkSync(path.join(OUT, f));   // pages renamed / removed

const slug = (k) => k.replace(/\./g, "-");
const files = H.order.map((k, i) => String(i).padStart(2, "0") + "-" + slug(k) + ".md");
const titleOf = (k) => (H.pages[k] ? H.pages[k].title : k);
const linkOf = (k) => { const i = H.order.indexOf(k); return i < 0 ? titleOf(k) : "[" + titleOf(k) + "](" + files[i] + ")"; };

H.order.forEach((k, i) => {
  const p = H.pages[k];
  const L = [];
  L.push("---", "screen: " + k, "title: " + p.title, "menu: " + p.menu, "source: public/js/main/dg-ws-help-content.js", "---", "");
  L.push("# " + p.title, "");
  L.push("**Vị trí:** " + p.menu + "  ", "**Mở hướng dẫn trong ứng dụng:** nút **Hướng dẫn** cạnh tiêu đề trang, nút **?** trên thanh đầu hoặc phím **F1**.", "");
  L.push("**Mục đích:** " + p.purpose, "");
  if (p.who && p.who.length) L.push("## Ai dùng được", "", ...p.who.map((x) => "- " + x), "");
  if (p.layout && p.layout.length) L.push("## Bố cục màn hình", "", ...p.layout.map((x) => "- " + x), "");
  (p.flows || []).forEach((f, j) => L.push("## Luồng " + (j + 1) + " — " + f.t, "", ...f.s.map((x, n) => (n + 1) + ". " + x), ""));
  if (p.tips && p.tips.length) L.push("## Mẹo", "", ...p.tips.map((x) => "- " + x), "");
  if (p.tour && p.tour.length) L.push("## Tour trong ứng dụng", "", "Bấm **Xem hướng dẫn từng bước** trong ngăn Hướng dẫn để được chỉ lần lượt:", "", ...p.tour.map((s, n) => (n + 1) + ". **" + s.t + "** — " + s.b), "");
  if (p.related && p.related.length) L.push("## Xem thêm", "", ...p.related.map((r) => "- " + linkOf(r)), "");
  fs.writeFileSync(path.join(OUT, files[i]), L.join("\n"), "utf8");
});

const groups = [
  ["Bắt đầu", ["general", "home", "inbox"]],
  ["Quản trị dữ liệu", ["explore", "asset", "glossary", "bulkcols", "harvest", "lineage", "quality", "security"]],
  ["Khai thác & Vận hành", ["sqlws", "studio", "studio.editor", "vars", "monitor"]],
  ["Quản trị hệ thống (ADMIN)", ["admin.users", "admin.roles", "admin.org", "admin.policy", "admin.audit"]],
];
const R = ["# Hướng dẫn sử dụng DataGov", "",
  "Phiên bản nội dung: " + H.version + ". Mỗi màn hình có một trang: mục đích, ai dùng được, bố cục, các luồng thao tác từng bước, mẹo.", "",
  "Trong ứng dụng, cùng nội dung này mở bằng nút **Hướng dẫn** cạnh tiêu đề mỗi trang, nút **?** trên thanh đầu hoặc phím **F1**; ngăn hướng dẫn có **tour từng bước** tô sáng đúng vùng trên màn hình và **Bản in / PDF** cho toàn bộ tài liệu.", "",
  "> Tài liệu này được sinh tự động: sửa nội dung ở `public/js/main/dg-ws-help-content.js`, rồi chạy `node ops\\docs\\gen_huong_dan.js`.", ""];
for (const [g, keys] of groups) {
  R.push("## " + g, "", "| Màn hình | Vị trí trên menu | Dùng để |", "|---|---|---|");
  for (const k of keys) {
    const p = H.pages[k];
    if (!p) continue;
    R.push("| " + linkOf(k) + " | " + p.menu + " | " + p.purpose.replace(/\*\*|`/g, "").replace(/\|/g, "/").split(/(?<=\.)\s/)[0] + " |");
  }
  R.push("");
}
fs.writeFileSync(path.join(OUT, "README.md"), R.join("\n"), "utf8");
console.log("wrote " + files.length + " pages + README.md to " + OUT);
