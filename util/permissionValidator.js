// NGUYENLT~ServerSidePermissionValidator~20260804~BEGIN
// Map action string -> column index trong privilege row (từ VWSEC_ONLYROLE_PRIVILEGES)
// Confirmed từ common.js fnGroupButtonHandle (HieuLD~20221215)
var ACTION_PRIVILEGE_IDX = {
  "INSERT": "9",
  "UPDATE": "14",
  "DELETE": "11",
  "UPLOAD": "12",
  "SELECT": "7"
};

/**
 * @param {Array} fieldList - mảng FieldList từ Java backend
 * @param {string} fieldName - tên field cần tìm (case-insensitive)
 * @returns {string|null} index dạng string, hoặc null nếu không tìm thấy
 */
function fnGetFieldIdx(fieldList, fieldName) {
  if (!fieldList || !fieldName) return null;
  var upperTarget = fieldName.toUpperCase();
  for (var i = 1; i < fieldList.length; i++) {
    if (fieldList[i] && (fieldList[i]["FieldName"] || "").toUpperCase() === upperTarget) {
      return i + "";
    }
  }
  return null;
}

/**
 * Log toàn bộ tên field trong FieldList để debug cấu trúc view
 */
function fnLogFieldList(label, fieldList) {
  if (!fieldList) { console.log("[PermValidator] " + label + ": FieldList is null/undefined"); return; }
  var names = [];
  for (var i = 0; i < fieldList.length; i++) {
    names.push(i + ":" + (fieldList[i] && fieldList[i]["FieldName"] || "?"));
  }
  console.log("[PermValidator] " + label + " FieldList: " + names.join(", "));
}

/**
 * Tìm MENU_CODE của một TABLE_NAME bằng cách dò trong cache GetUserMenu.
 * Trong GetUserMenu:
 * - MENU_TABLE_NAME hoặc MENU_VIEW_NAME chứa tên bảng
 * - MENU_CODE chứa mã menu tương ứng để tra cứu quyền
 */
function fnFindMenuCodeForTable(roleData, tableName) {
  if (!roleData || !roleData.GetUserMenu || !roleData.GetUserMenu.Data) {
    return null;
  }

  var data      = roleData.GetUserMenu.Data;
  var fieldList = roleData.GetUserMenu.FieldList;

  // Tìm column indices từ FieldList
  var tableNameIdx = fnGetFieldIdx(fieldList, "MENU_TABLE_NAME") || "9";
  var viewNameIdx  = fnGetFieldIdx(fieldList, "MENU_VIEW_NAME") || "10";
  var menuCodeIdx  = fnGetFieldIdx(fieldList, "MENU_CODE") || "4";

  var upperTable = tableName.toUpperCase();

  for (var i = 0; i < data.length; i++) {
    var row = data[i];
    var rowTable = (row[tableNameIdx] || "").toUpperCase();
    var rowView  = (row[viewNameIdx] || "").toUpperCase();

    if (rowTable === upperTable || rowView === upperTable) {
      if (row[menuCodeIdx]) {
        return row[menuCodeIdx];
      }
    }
  }
  
  // NGUYENLT~Nếu không thấy trong GetUserMenu, thử tìm trong GetMenuMatrix (cho các bảng chức năng đặc biệt)
  if (roleData.GetMenuMatrix && roleData.GetMenuMatrix.Data) {
    var mData = roleData.GetMenuMatrix.Data;
    var mFieldList = roleData.GetMenuMatrix.FieldList;
    var mMenuCodeIdx = fnGetFieldIdx(mFieldList, "MENU_CODE") || "2";
    var mTableInIdx  = fnGetFieldIdx(mFieldList, "TABLE_IN") || "8";
    var mTableOutIdx = fnGetFieldIdx(mFieldList, "TABLE_OUT") || "9";
    var mTableTriggerIdx = fnGetFieldIdx(mFieldList, "SQL_TRIGGER") || "17";
    
    for (var j = 0; j < mData.length; j++) {
      var mRow = mData[j];
      var tIn = (mRow[mTableInIdx] || "").toUpperCase();
      var tOut = (mRow[mTableOutIdx] || "").toUpperCase();
      var tTrig = (mRow[mTableTriggerIdx] || "").toUpperCase();
      if (tIn === upperTable || tOut === upperTable || tTrig === upperTable) {
        if (mRow[mMenuCodeIdx]) return mRow[mMenuCodeIdx];
      }
    }
  }

  console.log("[PermValidator] WARN: Cannot determine MENU_CODE for table=" + tableName);
  return null;
}

/**
 * Tìm privilege row theo MENU_CODE trong cache GetRolePrivileges.
 * Frontend parsing: l_RolePrivilegesObj[row["5"]] = row (toàn bộ row)
 *   => MENU_CODE (key) ở index "5" trong VWSEC_ONLYROLE_PRIVILEGES
 */
function fnFindPrivilegeRow(roleData, menuCode) {
  if (!roleData || !roleData.GetRolePrivileges || !roleData.GetRolePrivileges.Data) {
    return null;
  }

  var data      = roleData.GetRolePrivileges.Data;
  var fieldList = roleData.GetRolePrivileges.FieldList;

  // MENU_CODE ở index "5" - confirmed từ frontend mainchat.js:
  //   l_RolePrivilegesObj[l_DataArr[i]["5"]] = l_DataArr[i]
  var menuCodeIdx = fnGetFieldIdx(fieldList, "MENU_CODE")
                 || fnGetFieldIdx(fieldList, "PURPOSE_CODE")
                 || fnGetFieldIdx(fieldList, "MENUCODE")
                 || fnGetFieldIdx(fieldList, "PURPOSECODE")
                 || "5"; // confirmed fallback từ frontend

  for (var i = 0; i < data.length; i++) {
    if (data[i][menuCodeIdx] === menuCode) {
      return data[i];
    }
  }
  return null;
}

/**
 * Hàm chính: Kiểm tra quyền của user đối với một action trên một bảng.
 *
 * Nguyên tắc fail-open: nếu không xác định được MENU_CODE (do cấu trúc view DB
 * chưa được map đúng), hệ thống sẽ LOG CẢNH BÁO và CHO PHÉP action để tránh
 * chặn nhầm người dùng có quyền. Cần theo dõi log để điều chỉnh khi cần.
 */
function fnCheckActionPermission(userId, tableName, action, specialMission, ClientStore, cb) {
  // Nếu cb không được pass vào vị trí cb, tức là gọi theo signature cũ (5 tham số)
  if (typeof ClientStore === 'function') {
    cb = ClientStore;
    ClientStore = specialMission;
    specialMission = "No";
  }

  // Chỉ validate các write action có trong bảng mapping
  if (!ACTION_PRIVILEGE_IDX.hasOwnProperty(action) && action !== "SELECT") {
    return cb({ allowed: true });
  }

  if (!userId || !tableName) {
    return cb({ allowed: false, reason: "userId hoặc tableName bị thiếu" });
  }

  // Bỏ qua kiểm tra quyền đối với các pseudo-tables hệ thống
  var BYPASS_TABLES = [
    "GETUSERMENU", "GETUSERCODE", "GETUSERTABLE", "GETUSERFIELD", 
    "GETROLEPRIVILEGES", "GETMENUMATRIX", "GETREPORT", "GETADDITIONALDATA",
    "VISUALIZE_ERD", "EDITOR_ERD", "GETALLROLES", "GETRELATIONTREE", 
    "GETRELATIONCHART", "GETTABLERULES", "GETDYNAMICLOV"
  ];
  if (BYPASS_TABLES.indexOf(tableName.toUpperCase()) !== -1) {
    if (action === "SELECT" && specialMission === "No") {
      return cb({ allowed: false, reason: "Không được phép truy vấn dữ liệu thô từ bảng hệ thống (" + tableName + ")" });
    }
    return cb({ allowed: true });
  }

  // Bước 1: Lấy Role của user từ Redis GlobalUser~<userId>
  ClientStore.get("GlobalUser~" + userId, function(err1, userReply) {
    if (err1 || !userReply) {
      // Fail-open: không tìm thấy user data → cho phép (tránh block nhầm)
      console.log("[PermValidator] WARN: Cannot find GlobalUser~" + userId + ", failing open. err=" + err1);
      return cb({ allowed: true });
    }

    var userMeta;
    try { userMeta = JSON.parse(userReply); } catch (e) {
      console.log("[PermValidator] WARN: Parse error for GlobalUser~" + userId + ", failing open.");
      return cb({ allowed: true });
    }

    var role = userMeta.Role;
    if (!role) {
      console.log("[PermValidator] WARN: No Role for user=" + userId + ", failing open.");
      return cb({ allowed: true });
    }

    // Bước 2: Lấy toàn bộ cache quyền theo role từ Redis GlobalRole~<role>
    ClientStore.get("GlobalRole~" + role, function(err2, roleReply) {
      if (err2 || !roleReply) {
        console.log("[PermValidator] WARN: Cannot find GlobalRole~" + role + ", failing open. err=" + err2);
        return cb({ allowed: true });
      }

      var roleData;
      try { roleData = JSON.parse(roleReply); } catch (e) {
        console.log("[PermValidator] WARN: Parse error for GlobalRole~" + role + ", failing open.");
        return cb({ allowed: true });
      }

      // Bước 3: Tìm MENU_CODE tương ứng với TABLE_NAME trong GetUserTable
      var menuCode = fnFindMenuCodeForTable(roleData, tableName);
      if (!menuCode) {
        // Fail-closed: Nếu bảng không có trong bất kỳ menu nào được cấp quyền, chặn tuyệt đối
        console.log("[PermValidator] BLOCKED: Cannot find MENU_CODE for table=" + tableName
          + " role=" + role + " action=" + action + " → fail-closed (deny).");
        return cb({ 
          allowed: false,
          reason: "Bảng [" + tableName + "] không thuộc menu nào được cấp quyền cho Role [" + role + "]"
        });
      }

      // Bước 4: Lấy privilege row theo MENU_CODE từ GetRolePrivileges
      var privRow = fnFindPrivilegeRow(roleData, menuCode);
      if (!privRow) {
        // Fail-closed: Không có cấu hình quyền cho menu này, chặn tuyệt đối
        console.log("[PermValidator] BLOCKED: No privilege row for menuCode=" + menuCode
          + " role=" + role + " → fail-closed (deny).");
        return cb({ 
          allowed: false,
          reason: "Không tìm thấy cấu hình quyền cho Menu [" + menuCode + "]"
        });
      }

      // Bước 5: Kiểm tra action có được cấp quyền không
      var privIdx = ACTION_PRIVILEGE_IDX[action];
      if (privRow[privIdx] !== "1") {
        // Tìm thấy privilege và RÕ RÀNG không có quyền → từ chối
        console.log("[PermValidator] BLOCKED: user=" + userId + " role=" + role
          + " action=" + action + " table=" + tableName + " menuCode=" + menuCode
          + " privIdx=" + privIdx + " value=" + privRow[privIdx]);
        return cb({
          allowed: false,
          reason: "Role [" + role + "] không có quyền [" + action + "] trên bảng [" + tableName + "]"
        });
      }

      // Cho phép
      cb({ allowed: true });
    });
  });
}

/**
 * Lọc dữ liệu các trường bị ẩn (IS_HIDDEN = 'Y') từ dataObj để tránh lộ lọt dữ liệu
 */
function fnFilterHiddenFields(dataObj, ClientStore, cb) {
  // Kiểm tra cấu trúc dataObj
  if (!dataObj || !dataObj.UserHeader || !dataObj.Data || !dataObj.Data[0] || !dataObj.Data[0].Data || !dataObj.Data[0].FieldList) {
    return cb(dataObj);
  }

  var userId = dataObj.UserHeader.User;
  var tableName = dataObj.UserHeader.TableName; // Tên view/table đang query
  
  if (!userId || !tableName) {
    return cb(dataObj);
  }

  ClientStore.get("GlobalUser~" + userId, function(err1, userReply) {
    if (err1 || !userReply) return cb(dataObj);

    var userMeta;
    try { userMeta = JSON.parse(userReply); } catch (e) { return cb(dataObj); }

    var role = userMeta.Role;
    if (!role) return cb(dataObj);

    ClientStore.get("GlobalRole~" + role, function(err2, roleReply) {
      if (err2 || !roleReply) return cb(dataObj);

      var roleData;
      try { roleData = JSON.parse(roleReply); } catch (e) { return cb(dataObj); }

      // Kiểm tra cấu trúc GetUserField
      if (!roleData.GetUserField || !roleData.GetUserField.Data || !roleData.GetUserField.FieldList) {
        return cb(dataObj);
      }

      var ufData = roleData.GetUserField.Data;
      var ufFieldList = roleData.GetUserField.FieldList;
      
      var tableCodeIdx = fnGetFieldIdx(ufFieldList, "TABLE_CODE") || "1";
      var fieldCodeIdx = fnGetFieldIdx(ufFieldList, "FIELD_CODE") || "5";
      var isHiddenIdx  = fnGetFieldIdx(ufFieldList, "IS_HIDDEN") || "17";

      var hiddenColNames = [];
      var upperTableName = tableName.toUpperCase();

      // Scan raw Data để tìm các column của bảng bị đánh dấu IS_HIDDEN = 'Y'
      for (var i = 0; i < ufData.length; i++) {
        var row = ufData[i];
        if (row && (row[tableCodeIdx] || "").toUpperCase() === upperTableName) {
          if (row[isHiddenIdx] === "Y") {
            if (row[fieldCodeIdx]) {
              hiddenColNames.push(row[fieldCodeIdx].toUpperCase());
            }
          }
        }
      }

      if (hiddenColNames.length === 0) {
        return cb(dataObj); // Không có trường ẩn
      }

      // Xác định index của các cột ẩn trong FieldList trả về
      var fieldList = dataObj.Data[0].FieldList;
      var hiddenIndices = [];
      for (var j = 0; j < fieldList.length; j++) {
        var fName = (fieldList[j].FieldName || "").toUpperCase();
        if (hiddenColNames.indexOf(fName) > -1) {
          hiddenIndices.push(j);
        }
      }

      if (hiddenIndices.length === 0) {
        return cb(dataObj); // Không có cột ẩn nào có trong data trả về
      }

      // Lặp qua dữ liệu và nullify các trường ẩn
      var dataRows = dataObj.Data[0].Data;
      for (var r = 0; r < dataRows.length; r++) {
        var row = dataRows[r];
        for (var h = 0; h < hiddenIndices.length; h++) {
          var idxStr = hiddenIndices[h] + "";
          if (row.hasOwnProperty(idxStr)) {
            row[idxStr] = null; // Che giấu dữ liệu
          }
        }
      }

      // Trả về dataObj đã bị mask
      cb(dataObj);
    });
  });
}

module.exports = { fnCheckActionPermission, fnFilterHiddenFields };
// NGUYENLT~ServerSidePermissionValidator~20260804~END
