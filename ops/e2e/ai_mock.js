// Local stand-in for the Messages API, for the staging test of AI description drafts (never used in production).
//   node ops\e2e\ai_mock.js <port> <record.json>
// Answers POST /v1/messages with a fixed assistant message and records the last request (body + anthropic-beta header)
// so workspace_check.js can verify what would leave the server: model, fallbacks, effort and metadata only.
"use strict";
const http = require("http");
const fs = require("fs");
const port = +(process.argv[2] || 18099);
const record = process.argv[3] || "ai_mock_last.json";
http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    if (req.method !== "POST" || !req.url.startsWith("/v1/messages")) { res.writeHead(404); res.end("{}"); return; }
    let parsed = {};
    try { parsed = JSON.parse(body); } catch (e) { /* recorded as-is */ }
    fs.writeFileSync(record, JSON.stringify({ at: new Date().toISOString(), url: req.url, beta: req.headers["anthropic-beta"] || "", last: parsed }, null, 1));
    res.writeHead(200, { "content-type": "application/json", "request-id": "req_mock" });
    res.end(JSON.stringify({
      id: "msg_mock", type: "message", role: "assistant", model: parsed.model || "claude-opus-5-5",
      content: [{ type: "text", text: "Bảng lưu hợp đồng thuê bao (mô tả thử từ mô hình giả lập)." }],
      stop_reason: "end_turn", stop_sequence: null, usage: { input_tokens: 120, output_tokens: 30 }
    }));
  });
}).listen(port, "127.0.0.1", () => console.log("ai mock on " + port + ", recording to " + record));
