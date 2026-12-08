const IDLE_TIMEOUT = 60 * 60 * 1000; // 60 phút
let lastActivity = Date.now();
let lastPingSent = 0;
let inactivityTimeout;
let hasAlerted = false;

function updateLastActivity() {
  lastActivity = Date.now();
  try {
    localStorage.setItem('lastActivity', lastActivity);
    localStorage.setItem('isLoggedOut', 'false'); // Đặt lại trạng thái đăng xuất
  } catch (e) {
    console.warn('localStorage không khả dụng:', e);
  }
  
  if (typeof socket !== 'undefined' && lastActivity - lastPingSent > 60000) {
      lastPingSent = lastActivity;
      socket.emit("ping_activity");
  }

  // Đặt lại bộ đếm
  clearTimeout(inactivityTimeout);
  inactivityTimeout = setTimeout(checkIdle, IDLE_TIMEOUT);
}

function checkIdle() {
  const isLoggedOut = localStorage.getItem('isLoggedOut') === 'true';
  if (isLoggedOut || hasAlerted) return; // Không xử lý nếu đã đăng xuất hoặc đã hiển thị alert

  const currentTime = Date.now();
  const lastActivityTime = parseInt(localStorage.getItem('lastActivity') || currentTime);
  const timeElapsed = currentTime - lastActivityTime;

  if (timeElapsed >= IDLE_TIMEOUT) {
    hasAlerted = true;
    try {
      localStorage.setItem('isLoggedOut', 'true'); // Đánh dấu trạng thái đăng xuất
      localStorage.removeItem('lastActivity');
    } catch (e) {
      console.warn('localStorage không khả dụng:', e);
    }
    // alert('Phiên của bạn đã hết hạn do không hoạt động. Vui lòng đăng nhập lại.');
    // fnLogoutSubmit();
    try {
      const dialog = document.getElementById('sessionDialog');
      dialog.showModal();
      if (typeof socket !== 'undefined' && typeof gAllObj !== 'undefined' && gAllObj["VarLists"] && gAllObj["VarLists"]["UserName"]) {
          socket.emit("user_logout", { UserId: gAllObj["VarLists"]["UserName"] });
      }
      localStorage.clear();
    } catch (err) {
      console.log(err)
      return;
    }

  } else {
    // Đặt lại timeout cho thời gian còn lại
    inactivityTimeout = setTimeout(checkIdle, IDLE_TIMEOUT - timeElapsed);
  }
}

function setupEventListeners() {
  ['mousemove', 'keydown', 'scroll', 'click', 'touchstart'].forEach(event => {
    window.addEventListener(event, updateLastActivity);
  });
}

window.addEventListener('storage', (event) => {
  if (event.key === 'lastActivity') {
    lastActivity = parseInt(event.newValue) || Date.now();
    clearTimeout(inactivityTimeout);
    inactivityTimeout = setTimeout(checkIdle, IDLE_TIMEOUT);
  } else if (event.key === 'isLoggedOut' && event.newValue === 'true' && !hasAlerted) {
    hasAlerted = true; // Đánh dấu đã hiển thị alert
    // alert('Phiên của bạn đã hết hạn do không hoạt động. Vui lòng đăng nhập lại.');
    // fnLogoutSubmit();
    try {
      const dialog = document.getElementById('sessionDialog');
      dialog.showModal();
      if (typeof socket !== 'undefined' && typeof gAllObj !== 'undefined' && gAllObj["VarLists"] && gAllObj["VarLists"]["UserName"]) {
          socket.emit("user_logout", { UserId: gAllObj["VarLists"]["UserName"] });
      }
      localStorage.clear();
    } catch (err) {
      console.log(err)
      return;
    }
  }
});

document.addEventListener('DOMContentLoaded', () => {
  // Kiểm tra trạng thái ban đầu
  if (localStorage.getItem('isLoggedOut') === 'true') {
    hasAlerted = true;
    // alert('Phiên của bạn đã hết hạn do không hoạt động. Vui lòng đăng nhập lại.');
    // fnLogoutSubmit();
    try {
      const dialog = document.getElementById('sessionDialog');
      dialog.showModal();
      if (typeof socket !== 'undefined' && typeof gAllObj !== 'undefined' && gAllObj["VarLists"] && gAllObj["VarLists"]["UserName"]) {
          socket.emit("user_logout", { UserId: gAllObj["VarLists"]["UserName"] });
      }
      localStorage.clear();
    } catch (err) {
      console.log(err)
      return;
    }
    return;
  }
  setupEventListeners();
  updateLastActivity();
});


var lockListTable = [];

//trungnt4 : thêm event check lock ban ghi dang thao tac  30/05/2025
// lấy tất cả các bản ghi đang thao tác trên menu trạng thái insert dữ liệu
setTimeout(() => {
  socket.emit("get_all_locks");
}, 500);


socket.on("all_locks", (lockList) => {
  updateLockRowTable(lockList);
});



function lockRecord(recordId) {
  socket.emit("lock_record", recordId);
}

// socket.on("lock_success", ({ recordId }) => {
//   console.log(`Locked record ${recordId}`);
//   socket.emit("get_all_locks");

// });

socket.on("lock_failed", ({ recordId, lockedBy }) => {
  socket.emit("get_all_locks");

  // alert(`Record ${recordId} is being edited by another user.`);
});

socket.on("record_locked", ({ recordId }) => {
  socket.emit("get_all_locks");

  // alert('Đang khóa record: '+recordId);
  // Disable edit button for recordId
});

socket.on("record_unlocked", ({ recordId }) => {
  // Enable edit button for recordId
  socket.emit("get_all_locks");


});

function unlockRecord(recordId) {
  socket.emit("unlock_record", recordId);
}

function updateLockRowTable(lockList) {
  if (gAllObj["CurrentMeta"]["MyTable"] === 'VWPAR_AUTO_VIEW_INSERT001') {
    // Lấy tất cả row hiện tại
    const allRows = gTable.getRows();

    // Duyệt qua tất cả rows và kiểm tra xem có trong lockList không
    allRows.forEach(row => {
      const rowData = row.getData();
      const recordId = rowData[3]; // bạn đang lấy theo cột index 3

      // Kiểm tra recordId có trong lockList không
      const lockEntry = lockList.find(lock => lock.recordId === recordId);

      if (lockEntry) {
        // Bị khóa
        row.getElement().classList.add("disabled-row");
        rowData.disabled = true;
      } else {
        // Không bị khóa
        row.getElement().classList.remove("disabled-row");
        rowData.disabled = false;
      }

      // Cập nhật lại row
      row.update(rowData);
    });


  }
}
