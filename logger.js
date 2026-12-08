var fs = require('fs');
var path = require('path');

// Tạo thư mục log nếu chưa tồn tại
var logDir = process.env.DG_NODE_LOG_DIR || 'E:/TEMP/LOG_NODEJS'; // 20261120: env override for staging
if (!fs.existsSync(logDir)) {
    fs.mkdirSync(logDir, { recursive: true });
}

// Hàm lấy ngày hiện tại định dạng yyyy-mm-dd
function getCurrentDate() {
    var d = new Date();
    return d.getFullYear() + '-' + 
           ('0' + (d.getMonth() + 1)).slice(-2) + '-' + 
           ('0' + d.getDate()).slice(-2);
}

// Hàm ghi log
function log(message) {
    var date = getCurrentDate();
    var logFile = path.join(logDir, date + '.log');    
    var logMessage = '[' + getDateLog() + '] ' + message + '\n';

    fs.appendFile(logFile, logMessage, function(err) {
        if (err) {
            console.error('Lỗi ghi log:', err);
        }
    });
}
function getDateLog() {
    const now = new Date();
    const formatted = now.toLocaleString('vi-VN', {
        timeZone: 'Asia/Ho_Chi_Minh',
        hour12: false,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
    });
    return formatted;
}

// Export hàm log
module.exports = {
    log: log
};