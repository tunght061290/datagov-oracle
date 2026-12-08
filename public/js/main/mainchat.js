
var gUrl = window.location.host;

var gToken = { token: $("#divNothing").html() };
//gToken.token =gToken.token.replace("\n","");

// lync add fix socket
// var socket = io();
var socket = io(gUrl, {
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: 1000,
  reconnectionDelayMax: 5000,
  transports: ["websocket"],
});
// end lync
/*
var socket = io.connect("http://"+gUrl, {
  query: $("#divNothing").html()
});
*/
var gUserList = {};

var userName = "";
var gBytesAmount = 0;
var gOrgBytesAmount = 0;

// lync add check log
socket.on("connect_error", (err) => {
  console.error("Lỗi kết nối:", err);
  //alert('socket error connected');
});
socket.on("disconnect", (reason) => {
  console.log("Ngắt kết nối:", reason);
  // alert('socket not connected');
});
// end lync

//TruongTX~Visualize~20251001~BEGIN
function fnProcessBtnVisual() {
  //var vRole = gAllObj["Users"][gAllObj["VarLists"]["UserName"]].role;
  $("#btnTableVisual").hide();
  $("#btnTableShowERD").hide();
  if (
    //vRole === "ADMIN" &&
    //gAllObj["CurrentMeta"]["MyTable"] === "TBL_SQL_LINEAGE001"

    gAllObj["CurrentMeta"]["MyMenu"] === "GenTbldyn"	
    ||
	gAllObj["CurrentMeta"]["MyMenu"] === "ColumnLineageGroup"
  ) {
    $("#btnTableVisual").show();
  } 
    if (
      //vRole === "ADMIN" &&
      //gAllObj["CurrentMeta"]["MyTable"] === "VW_TABLE_ERD"
      gAllObj["CurrentMeta"]["MyMenu"] === "RuleEngineCalc"
      //TuanBA~VNPT~ERD~20250910~BEGIN
      ||gAllObj["CurrentMeta"]["MyMenu"] === "DatagovTechMetaDict"
      //TuanBA~VNPT~ERD~20250910~END
    ) {
      $("#btnTableShowERD").show();
    } 
}
//TruongTX~Visualize~20251001~END

// lync
function fnGetRoleLogin() {
  //var vRole = gAllObj["UserPrivileges"]["GetRolePrivileges"]["AllCodes"][1];
  var vRole = gAllObj["Users"][gAllObj["VarLists"]["UserName"]].role;
  //var btn = document.getElementById("btnTableReload");
  fnSysLog("MyTable ======== " + gAllObj["CurrentMeta"]["MyTable"]);
  if (
    vRole === "ADMIN" &&
    gAllObj["CurrentMeta"]["MyTable"] === "SECTB_USER_DEF"
  ) {
    $("#btnTableReload").show();
  } else {
    $("#btnTableReload").hide();
  }
  //TuanBA~AddRecacheRedis~20250814~BEGIN
  
  //TuanBA~VNPT~ReloadRoles~20251003~BEGIN
  //if (vRole === "ADMIN" && gAllObj["CurrentMeta"]["MyTable"] === "ALLTB_DEF_ALLTABLES002") {
  var RecacheRedisList =  ["ALLTB_DEF_ALLTABLES001","ALLTB_DEF_ALLTABLES002","ALLTB_DEF_TABLEMAP",
                          "SECTB_USER_DEF","SECTB_ROLE_DEF","SECTB_ROLE_PRIVILEGES","PARTB_STATIC_ALLCODES","PARTB_MENU_DEF"];
  if ((vRole === "ADMIN" && RecacheRedisList.indexOf(gAllObj["CurrentMeta"]["MyTable"]) != -1) 
	  || gAllObj["CurrentMeta"]["MyTable"] === "DATA_BUSINESS_TAXONOMY"){
  //TuanBA~VNPT~ReloadRoles~20251003~END
    $('#btnRecacheRedis').show();
  } else {
    $('#btnRecacheRedis').hide();
  }
 
  //TuanBA~AddRecacheRedis~20250814~BEGIN
  // lync
  //var btn2 = document.getElementById("divSaveToTable");
  // fnSysLog("MyTable ======== " + gAllObj["CurrentMeta"]["MyTable"]);
  if (
    vRole === "VNPT_ADMIN" &&
    gAllObj["CurrentMeta"]["MyTable"] === "VWPAR_AUTO_VIEW_INSERT001"
  ) {
    $("#divSaveToTable").show();
  } else {
    $("#divSaveToTable").hide();
  }
  
  //Sonvh~MergeRunApply~20260629~BEGIN (nút đã gộp, không cần ẩn/hiện riêng)
  
  // NGUYENLT~PII 20251013 START
  if (gAllObj["CurrentMeta"]["MyTable"] === "DATA_DOMAIN_TAXONOMY"
      || gAllObj["CurrentMeta"]["MyTable"] === "DATA_BUSINESS_TAXONOMY"
      || gAllObj["CurrentMeta"]["MyTable"] === "DATA_REGION_TAXONOMY") {
    $('#btnVisualizeTree').show();

  } else {
    $('#btnVisualizeTree').hide();
  }
  //Thienlv~add ETL monitor tab role gate~20260429~start
  if (vRole === "ADMIN" || vRole === "VNPT_ADMIN") {
    $("#tabETL").show();
  } else {
    $("#tabETL").hide();
  }
  //Thienlv~add ETL monitor tab role gate~20260429~end
  //Thienlv~add App khac tab role gate~20260429~start
  if (vRole === "ADMIN" || vRole === "VNPT_ADMIN") {
    $("#tabAppOther").show();
  } else {
    $("#tabAppOther").hide();
  }
  //Thienlv~add App khac tab role gate~20260429~end

  // NGUYENLT~20260414~DocumentManagement START
  if (!gAllObj["Users"] || !gAllObj["Users"][gAllObj["VarLists"]["UserName"]]) {
    $("#divGuideButton").hide();
    return;
  }
  // Check if a guide exists for the current screen in the cached metadata
  fnSysLog("gAllObj[CurrentMeta][MyMenu]"+gAllObj["CurrentMeta"]["MyMenu"]);
  if (gAllObj['UserPrivileges']['GetUserMenu']['MenuObj'][gAllObj["CurrentMeta"]["MyMenu"]]['Document'] != null) {
    $("#divGuideButton").show();
  } else {
    $("#divGuideButton").hide();
  }
  if (gAllObj["CurrentMeta"]["MyTable"] === "PARTB_MENU_DEF") {
    $("#btnUploadDoc").show().removeClass("disabled");
    document.getElementById("btnUploadDoc").disabled = false;
  } else {
    $("#btnUploadDoc").hide();
  }

  // NGUYENLT~20260623~Upload Dataset
  if (gAllObj["CurrentMeta"]["MyTable"] === "TBL_IMPORT_DATASET") {
    $("#btnUploadDataset").show().removeClass("disabled");
    document.getElementById("btnUploadDataset").disabled = false;
  } else {
    $("#btnUploadDataset").hide();
  }
  // NGUYENLT~20260414~DocumentManagement END
  // NGUYENLT~PII END
}

//TuanBA~AddRecacheRedis~20250814~BEGIN
function fnRecacheRedis() {  
  //TuanBA~VNPT~ReloadRoles~20251003~BEGIN
  //socket.emit("recacheRedis", "recacheRedis"); 
  toastr.info("Bắt đầu Recache Redis!");
  socket.emit("RecacheRedis", gAllObj["VarLists"]["UserName"] + "~" + socket.id); 
  //TuanBA~VNPT~ReloadRoles~20251003~END
}
//TuanBA~AddRecacheRedis~20250814~END

fnLoginSubmit = function () {
  window.onload = function () {
    document.getElementById("mytabs-2").classList.add("active");
  };

  fnSysLog("window.location=" + window.location);
  fnSysLog("gUrl=" + gUrl);
  $("#divNothing").html("");
  //fnSysLog("gToken.token="+$("#divNothing").html());
  var l_username = $("#inpUser").val().toLocaleUpperCase();
  var l_password = $("#inpPassword").val();
  var l_JsonObj = { UserId: l_username, Password: l_password };
  gAllObj["Login"] = l_JsonObj;

  l_checkLogin = 0; //fnSecUserApplyPrivileges();
  fnSysLog("l_checkLogin=" + l_checkLogin);
  if (l_checkLogin == 0) {
    socket.emit("login", l_JsonObj);
  }
};

//TuanBA~VNPT~SSO~20250723~BEGIN
fnLoginSSOSubmit = function () {
	// socket.emit("loginSSO")
	// await fetch('/loginSSO', 
	// 	{ 
	// 		method: 'GET',
	// 		mode: 'no-cors',
	// 		credentials: 'include',
	// 		headers: { 'Content-Type': 'application/json' }
	// 	}
	// );
	window.onload = function () {
		document.getElementById('mytabs-2').classList.add('active');
	};
	$("#divNothing").html("");
	window.location.href = "loginSSO"
} 
//TuanBA~VNPT~SSO~20250723~END

function fnTableUpdate(pActionArr) {
  gAllValues["CurrentStatusValue"] = $("#txtFriend").val();
  l_MenuClass = gAllObj["CurrentMeta"]["MyMenu"];
  fnSysLog("l_MenuClass..." + l_MenuClass);
  l_ObjMenuMain = JSON.parse(
    JSON.stringify(gAllObj["UserPrivileges"]["GetUserMenu"]["MenuObj"])
  );
  l_Status = "N";
  if (l_ObjMenuMain.hasOwnProperty(l_MenuClass)) {
    if (l_ObjMenuMain[l_MenuClass].hasOwnProperty("MyStatus")) {
      l_Status = l_ObjMenuMain[l_MenuClass]["MyStatus"];
    }
  }
  fnSysLog("l_Status..." + l_Status);
  l_JsonAction = pActionArr;
  //fnSysLog("1------------------------" + JSON.stringify(l_JsonAction));
  gAllArr["TableUpdate"] = l_JsonAction;
  l_JsonUser = {
    User: gAllObj["VarLists"]["UserName"],
    SocketChannel: "Data",
    MyAction: "UPDATE",
    TableName: gAllObj["CurrentMeta"]["MyTable"],
    SpecialMission: "No",
    SpecialMessage: {},
    SpecialMenuItem: gAllObj["CurrentMeta"]["MyMenu"],
    SpecialMenuStatus: $("#txtFriend").val(),
    SpecialMenuType: l_Status,
    SocketId: socket.id,
    KeyLockView: key_lock,
  };

  TransferToTable = false;
  if (
    gAllObj["CurrentMeta"]["MyView"] == "VWPAR_AUTO_VIEW_INSERT001" &&
    gAllObj["FlagToTable"] == "isTable"
  ) {
    TransferToTable = true;
  }

  l_JsonFinal = {
    UserHeader: l_JsonUser,
    Data: {
      UserData: l_JsonUser,
      ActionArray: l_JsonAction,
      TransferToTable: TransferToTable,
    },
  };

  // l_JsonFinal=
  //     {
  //       "UserHeader":l_JsonUser,
  //       "Data":
  //       {
  //         "UserData":l_JsonUser,
  //         "ActionArray":l_JsonAction
  //       }
  //     };
  fnSysLog("2------------------------" + JSON.stringify(l_JsonFinal));
  $("#uploadProgressPopup").modal("show");
  $(".snippet").hide();
  $("#progress_line").css("width", "40%");
  socket.emit("DataIn", l_JsonFinal);

 // auditExecute(l_JsonFinal.Data);
}

//HaiTT~Maker/Checker~20260417~BEGIN
function fnTableApprove(pActionArr, action_type) {  
  gAllValues["CurrentStatusValue"] = $("#txtFriend").val();
  l_MenuClass = gAllObj["CurrentMeta"]["MyMenu"];
  fnSysLog("l_MenuClass..." + l_MenuClass);
  l_ObjMenuMain = JSON.parse(
    JSON.stringify(gAllObj["UserPrivileges"]["GetUserMenu"]["MenuObj"])
  );
  l_Status = "N";
  if (l_ObjMenuMain.hasOwnProperty(l_MenuClass)) {
    if (l_ObjMenuMain[l_MenuClass].hasOwnProperty("MyStatus")) {
      l_Status = l_ObjMenuMain[l_MenuClass]["MyStatus"];
    }
  }
  fnSysLog("l_Status..." + l_Status);
  l_JsonAction = pActionArr;
  gAllArr["TableUpdate"] = l_JsonAction;
  l_JsonUser = {
    User: gAllObj["VarLists"]["UserName"],
    SocketChannel: "Data",
    MyAction: action_type,
    TableName: gAllObj["CurrentMeta"]["MyTable"],
    SpecialMission: "No",
    SpecialMessage: {},
    SpecialMenuItem: gAllObj["CurrentMeta"]["MyMenu"],
    SpecialMenuStatus: $("#txtFriend").val(),
    SpecialMenuType: l_Status,
    SocketId: socket.id,
    KeyLockView: key_lock,
  };

  TransferToTable = false;
  if (
    gAllObj["CurrentMeta"]["MyView"] == "VWPAR_AUTO_VIEW_INSERT001" &&
    gAllObj["FlagToTable"] == "isTable"
  ) {
    TransferToTable = true;
  }

  l_JsonFinal = {
    UserHeader: l_JsonUser,
    Data: {
      UserData: l_JsonUser,
      ActionArray: l_JsonAction,
      TransferToTable: TransferToTable,
    },
  };

  $("#uploadProgressPopup").modal("show");
  $(".snippet").hide();
  $("#progress_line").css("width", "40%");
  socket.emit("DataIn", l_JsonFinal);

 // auditExecute(l_JsonFinal.Data);
}
//HaiTT~Maker/Checker~20260417~END    

fnCellSQLDblClick1 = function (e, cell) {
  gAllValues["SQLCellEditor"] = cell.getValue();
  $("#divDialogSQLCellEditor").show();
  fnSysLog("Start Cell SQL Editor..." + cell.getValue());
  gDialog = $("#divDialogSQLCellEditor").dialog({
    autoOpen: true,
    height: 400,
    width: 800,
    modal: false,
    buttons: {
      "Cập nhật công thức": function () {
        l_oldvalue = gAllValues["SQLCellEditor"];
        l_newvalue = gAllValues["TextReportEditor"].getValue();
        fnSysLog("Saving SQL...l_newvalue=" + l_newvalue);
        fnSysLog("Saving SQL...l_oldvalue=" + l_oldvalue);
        gAllValues["SQLCellEditor"] = l_newvalue;
        cell.setValue(l_newvalue);
        gDialog.dialog("close");
      },
      Hủy: function () {
        gDialog.dialog("close");
      },
    },
  });
  l_Options = {
    container: document.getElementById("divEditorContainer"),
    tables: {
      users: ["name", "score", "birthDate"],
      countries: ["name", "population", "size"],
    },
  };

  fnLoadCellEditorSQL(
    "txtSQLCellCode",
    "text/x-plsql",
    l_Options,
    gAllValues["SQLCellEditor"]
  );
};

fnCellSQLDblClick = function (e, cell) {
  let isMaximized = false;
  gAllValues["SQLCellEditor"] = cell.getValue();
  $("#divDialogSQLCellEditor").show();
  fnSysLog("Start Cell SQL Editor..." + cell.getValue());
  gDialog = $("#divDialogSQLCellEditor").dialog({
    autoOpen: true,
    height: 450,
    width: 800,
    modal: false,
    open: function () {
      $(this).parent().find(".ui-dialog-titlebar-close").html("X");
    },
    buttons: {
      //trungnt4 : thêm tính năng zoom, fix loi tự động update lai cell khi click dup
      "Phóng to / Thu nhỏ": function () {
        const dialogEl = $(this).closest(".ui-dialog");
        if (!isMaximized) {
          dialogEl.addClass("ui-dialog-maximized");
          $(".CodeMirror")
            .removeClass("contentMirror400")
            .addClass("contentMirror600");
          $("#divDialogSQLCellEditor").addClass("divDialogSQLCellEditor650");
          isMaximized = true;
        } else {
          dialogEl.removeClass("ui-dialog-maximized");
          $(".CodeMirror")
            .removeClass("contentMirror600")
            .addClass("contentMirror400");
          $("#divDialogSQLCellEditor").removeClass("divDialogSQLCellEditor650");
          isMaximized = false;
        }
      },
	  //TuanBA~VNPT~AddFormatSQLEditor~20251006~BEGIN
	  "Format Code": function () {
        formatSQLEditor();
		//TuanBA~VNPT~HighlightFilteringText~20251009~BEGIN
		if(cell.getColumn().getHeaderFilterValue()){
			const filterText = cell.getColumn().getHeaderFilterValue().trim();
			const filterCursor = gAllValues["TextReportEditor"].getSearchCursor(filterText,0,true);
			while (filterCursor.findNext()) {
				gAllValues["TextReportEditor"].getDoc().markText({
				  line:  filterCursor.from().line,
				  ch:  filterCursor.from().ch
				}, {
				  line: filterCursor.to().line,
				  ch: filterCursor.to().ch
				}, {
				  css: "background: yellow",
				  clearOnEnter:true
				});
				}
		}
		//TuanBA~VNPT~HighlightFilteringText~20251009~END
      },
	  //TuanBA~VNPT~AddFormatSQLEditor~20251006~END
      "Cập nhật công thức": function () {
        l_oldvalue = gAllValues["SQLCellEditor"];
        l_newvalue = gAllValues["TextReportEditor"].getValue();
        fnSysLog("Saving SQL...l_newvalue=" + l_newvalue);
        fnSysLog("Saving SQL...l_oldvalue=" + l_oldvalue);
        gAllValues["SQLCellEditor"] = l_newvalue;
        cell.setValue(l_newvalue);
        gDialog.dialog("close");
      },
      Hủy: function () {
        fnResetFormSqlEditor($(this).closest(".ui-dialog"), cell);
        isMaximized = false;
        gDialog.dialog("close");
      },
    },

    close: function () {
      fnResetFormSqlEditor($(this).closest(".ui-dialog"), cell);
      isMaximized = false;
    },
  });
  l_Options = {
    container: document.getElementById("divEditorContainer"),
    tables: {
      users: ["name", "score", "birthDate"],
      countries: ["name", "population", "size"],
    },
  };

  fnLoadCellEditorSQL(
    "txtSQLCellCode",
    "text/x-plsql",
    l_Options,
    gAllValues["SQLCellEditor"]
  );
	//TuanBA~VNPT~HighlightFilteringText~20251009~BEGIN
	if(cell.getColumn().getHeaderFilterValue()){
		const filterText = cell.getColumn().getHeaderFilterValue().trim();
		const filterCursor = gAllValues["TextReportEditor"].getSearchCursor(filterText,0,true);
		while (filterCursor.findNext()) {
			gAllValues["TextReportEditor"].getDoc().markText({
			  line:  filterCursor.from().line,
			  ch:  filterCursor.from().ch
			}, {
			  line: filterCursor.to().line,
			  ch: filterCursor.to().ch
			}, {
			  css: "background: yellow",
			  clearOnEnter:true
			});
			}
	}
	//TuanBA~VNPT~HighlightFilteringText~20251009~END
};

fnResetFormSqlEditor = function (dialogEl, cell) {
  cell.setValue(gAllValues["SQLCellEditor"]);
  dialogEl.removeClass("ui-dialog-maximized");
  $(".CodeMirror").removeClass("contentMirror600").addClass("contentMirror400");
  $("#divDialogSQLCellEditor").removeClass("divDialogSQLCellEditor650");
};

fnLoadCellEditorSQL = function (pArea, pMime, pOptions, pContent) {
  var mime = pMime;
  $("#divCellEditorContainer").find(".CodeMirror").remove();
  gAllValues["TextReportEditor"] = CodeMirror.fromTextArea(
    document.getElementById(pArea),
    {
      mode: mime,
      indentWithTabs: true,
      smartIndent: true,
      lineNumbers: true,
      matchBrackets: true,
      autofocus: true,
      extraKeys: { "Ctrl-Space": "autocomplete" },
      hintOptions: pOptions,
    }
  );
  gAllValues["TextReportEditor"].setValue(pContent);
};
fnLoadEditorSQL = function (pArea, pMime, pOptions, pContent) {
  var mime = pMime;
  $("#divEditorContainer").find(".CodeMirror").remove();
  gAllValues["TextReportEditor"] = CodeMirror.fromTextArea(
    document.getElementById(pArea),
    {
      mode: mime,
      indentWithTabs: true,
      smartIndent: true,
      lineNumbers: true,
      matchBrackets: true,
      autofocus: true,
      extraKeys: { "Ctrl-Space": "autocomplete" },
      hintOptions: pOptions,
    }
  );
  gAllValues["TextReportEditor"].setValue(pContent);
};

fnSliderCreateEvent = function () {
  handle = $(this).find(".sliderchild");
  handle.text($(this).slider("value"));
};
fnSliderSlideEvent = function (event, ui) {
  handle = $(this).find(".sliderchild");
  handle.text(ui.value);
};

var INSERT = "INSERT";
var UPDATE = "UPDATE";
var DELETE = "DELETE";
var EXPORT = "EXPORT";
var TBL_AUDIT_LOG = "TBL_AUDIT_LOG";
//TuanBA~VNPT~RemoveDoubleSocket~20250723~BEGIN
//var socket = io();
//TuanBA~VNPT~RemoveDoubleSocket~20250723~BEGIN

var insertAuditLogObj = function insertAuditLogObj(
  username,
  tablename,
  listObj
) {
  var data = {};
  for (var index = 0; index < listObj.length; index++) {
    var element = listObj[index];
    data["".concat(index)] = {
      Data: element,
    };
  }

  const result = {
    UserHeader: {
      User: username,
      SocketChannel: "Data",
      MyAction: "UPDATE",
      TableName: tablename,
      SpecialMission: "No",
      SpecialMessage: {},
      SpecialMenuItem: null,
      SpecialMenuStatus: "",
      SpecialMenuType: null,
      SocketId: socket.id,
    },
    Data: {
      UserData: {
        User: username,
        SocketChannel: "Data",
        MyAction: "UPDATE",
        TableName: tablename,
        SpecialMission: "No",
        SpecialMessage: {},
        SpecialMenuItem: null,
        SpecialMenuStatus: "",
        SpecialMenuType: null,
      },
      ActionArray: [
        {
          INSERT: data,
          DELETE: {},
          UPDATE: {},
        },
      ],
    },
  };

  return result;
};

var fetchDataByRowId = function fetchDataByRowId(username, table, rowid) {
  const dataList = l_DataKeys;
  var fetchingData = [];

  for (let index = 0; index < rowid.length; index++) {
    const element = rowid[index];
    const d = dataList["".concat(element)];
    if (isSafety(d)) {
      fetchingData.push(d);
    }
  }

  return fetchingData;
};
var isSafety = function isSafety(obj) {
  return obj !== null && obj !== undefined;
};
var isObjEmpty = function isObjEmpty(obj) {
  if (!isSafety(obj)) {
    return true;
  }
  return Object.keys(obj).length === 0;
};

var auditExecute = function auditExecute(inputParam) {
  var userData = inputParam.UserData;
  if (!isSafety(userData)) {
    throw new Error("userData null or undefined.");
  }

  var actionArray = inputParam.ActionArray;

  if (userData.TableName === "VWPAR_COND_MAINMAP000") {
    return;
  }
  if (actionArray.length === 0) {
    return;
  }
  var action = actionArray[0];
  var props = Object.keys(action);
  if (props.length === 0) {
    return;
  }
  var actionPayload = props
    .map(function (prop) {
      return {
        prop: prop,
        payload: action["".concat(prop)],
      };
    })
    .filter(function (propAction) {
      return !isObjEmpty(propAction.payload);
    })[0];
  //fnSysLog("aaaa= "+JSON.stringify(actionPayload));
  if (actionPayload == null && actionPayload == undefined) {
    return;
  }
  var actionName = actionPayload.prop;
  var payload = actionPayload.payload;
  doAudit(actionName, userData.User, userData.TableName, payload);
};

var doAudit = function doAudit(actionName, actionUser, actionTable, payload) {
  var auditItemBase = {
    // '2': null,
    3: actionName,
    4: actionUser,
    5: actionTable,
  };
  var auditItem = [];
  switch (actionName) {
    case INSERT:
      auditItem = auditInsertCase(payload);
      break;
    case UPDATE:
      auditItem = auditUpdateCase(payload, actionUser, actionTable);
      break;
    case DELETE:
      auditItem = auditDeleteCase(payload, actionUser, actionTable);
      break;
    case EXPORT:
      auditItem = [auditExportCase()];
      break;
    case IMPORT:
      auditItem = [auditImportCase()];
    default:
      throw new Error("Do not support this Action.");
  }
  if (auditItem.length === 0) {
    return;
  }

  emitting(
    actionUser,
    auditItem.map(function (item) {
      return _objectSpread(
        _objectSpread({}, auditItemBase),
        {},
        {
          6: item["6"],
          7: item["7"],
          8: item["8"],
          9: item["9"],
        }
      );
    })
  );
};

var emitting = function emitting(username, auditItem) {
  const data = insertAuditLogObj(username, TBL_AUDIT_LOG, auditItem);
  socket.emit("DataIn", data);
};

var fieldDetecter = function fieldDetecter(index) {
  var field = l_tableHeader[Number(index)];
  return field !== null && field !== undefined ? field.FieldName : null;
};

var auditInsertCase = function auditInsertCase(insertItem) {
  var keys = Object.keys(insertItem);

  return keys
    .map(function (key) {
      var data = insertItem["".concat(key)];
      if (!isSafety(data)) {
        return;
      }
      return data.Data;
    })
    .map(function (item) {
      var keys = Object.keys(item);
      return keys.map(function (key) {
        return {
          6: null,
          7: fieldDetecter(key),
          8: null,
          9: item["".concat(key)],
        };
      });
    })
    .flat();
};
var auditUpdateCase = function auditUpdateCase(updateItem, username, table) {
  var keys = Object.keys(updateItem);
  var modifiedObj = keys.map(function (key) {
    var data = updateItem["".concat(key)];
    if (!isSafety(data)) {
      return;
    }
    return {
      key: data.Key,
      data: data.Data,
    };
  });
  var fetchingData = fetchDataByRowId(
    username,
    table,
    modifiedObj.map(function (mo) {
      return mo.key;
    })
  );

  return modifiedObj
    .map(function (mo) {
      var oldData = fetchingData.filter(function (d) {
        return d["0"] === mo.key;
      })[0];
      var dataOfMo = mo.data;
      var keys = Object.keys(dataOfMo);
      return keys.map(function (key) {
        return {
          6: mo.key,
          7: fieldDetecter(key),
          8: oldData["".concat(key)],
          9: mo.data["".concat(key)],
        };
      });
    })
    .flat();
};
var auditDeleteCase = function auditDeleteCase(deleteItem, username, table) {
  var keys = Object.keys(deleteItem);

  fnSysLog("auditDeleteCase: deleteItem=" + JSON.stringify(deleteItem));
  var delObj = keys.map(function (key) {
    var data = deleteItem["".concat(key)];

    if (!isSafety(data)) {
      return;
    }

    return {
      key: data.Data,
    };
  });
  fnSysLog("auditDeleteCase delObj=" + JSON.stringify(delObj));
  var fetchingData = fetchDataByRowId(
    username,
    table,
    delObj.map(function (deo) {
      return deo.key;
    })
  );
  return delObj
    .map(function (deo) {
      var oldData = fetchingData.filter(function (d) {
        return d["0"] === deo.key;
      })[0];
      fnSysLog("auditDeleteCase oldData=" + JSON.stringify(oldData));
      var keys = Object.keys(oldData);
      return keys.map(function (key) {
        return {
          6: oldData[0],
          7: fieldDetecter(key),
          8: oldData["".concat(key)],
          9: null,
        };
      });
    })
    .flat();
};

var auditExportCase = function dowloadExportCase() {
  return {
    6: null,
    7: null,
    8: null,
    9: null,
  };
};

var auditImportCase = function importCase() {
  return {
    6: null,
    7: null,
    8: null,
    9: null,
  };
};

function _typeof(obj) {
  "@babel/helpers - typeof";
  return (
    (_typeof =
      "function" == typeof Symbol && "symbol" == typeof Symbol.iterator
        ? function (obj) {
            return typeof obj;
          }
        : function (obj) {
            return obj &&
              "function" == typeof Symbol &&
              obj.constructor === Symbol &&
              obj !== Symbol.prototype
              ? "symbol"
              : typeof obj;
          }),
    _typeof(obj)
  );
}

function ownKeys(object, enumerableOnly) {
  var keys = Object.keys(object);
  if (Object.getOwnPropertySymbols) {
    var symbols = Object.getOwnPropertySymbols(object);
    enumerableOnly &&
      (symbols = symbols.filter(function (sym) {
        return Object.getOwnPropertyDescriptor(object, sym).enumerable;
      })),
      keys.push.apply(keys, symbols);
  }
  return keys;
}

function _objectSpread(target) {
  for (var i = 1; i < arguments.length; i++) {
    var source = null != arguments[i] ? arguments[i] : {};
    i % 2
      ? ownKeys(Object(source), !0).forEach(function (key) {
          _defineProperty(target, key, source[key]);
        })
      : Object.getOwnPropertyDescriptors
      ? Object.defineProperties(
          target,
          Object.getOwnPropertyDescriptors(source)
        )
      : ownKeys(Object(source)).forEach(function (key) {
          Object.defineProperty(
            target,
            key,
            Object.getOwnPropertyDescriptor(source, key)
          );
        });
  }
  return target;
}

function _defineProperty(obj, key, value) {
  key = _toPropertyKey(key);
  if (key in obj) {
    Object.defineProperty(obj, key, {
      value: value,
      enumerable: true,
      configurable: true,
      writable: true,
    });
  } else {
    obj[key] = value;
  }
  return obj;
}

function _toPropertyKey(arg) {
  var key = _toPrimitive(arg, "string");
  return _typeof(key) === "symbol" ? key : String(key);
}

function _toPrimitive(input, hint) {
  if (_typeof(input) !== "object" || input === null) return input;
  var prim = input[Symbol.toPrimitive];
  if (prim !== undefined) {
    var res = prim.call(input, hint || "default");
    if (_typeof(res) !== "object") return res;
    throw new TypeError("@@toPrimitive must return a primitive value.");
  }
  return (hint === "string" ? String : Number)(input);
}

fnReportClick = function (pId) {
  l_id = pId;
  l_reportName = $("#txtReportCode").val();

  fnSysLog("l_id=" + l_id);
  if (l_id == "btnReport2CSV") {
    gTableDetail.download("csv", l_report + ".csv", { delimiter: "," });
  }
  if (l_id == "btnReport2PDF") {
    l_report = gAllObj["ReportMeta"]["Current"]["ReportCode"];

    var doc = new jsPDF();

    source = $("#content")[0];

    specialElementHandlers = {
      "#editor": function (element, renderer) {
        return true;
      },
    };

    doc.fromHTML(source, 15, 15, {
      width: 170,
      elementHandlers: specialElementHandlers,
    });
    doc.save("sample-file.pdf");
    gTableDetail.download("pdf", l_report + ".pdf", {
      orientation: "portrait", //set page orientation to portrait
      title: l_reportName,
    });
  }
  if (l_id == "btnReport2XLSX") {
    gTableDetail.download("xlsx", l_report + ".xlsx", {
      sheetName: "MyReport",
    });
  }
  if (l_id == "btnChartOptions") {
    fnSysLog("Start Chart...");

    $("#divChartSliderDialog").show();

    $("#sliLevel").slider({
      range: "max",
      min: 1,
      max: 20,
      value: gAllObj["ChartOptions"]["Level"],
      create: fnSliderCreateEvent,
      slide: fnSliderSlideEvent,
    });
    $("#sliLinkLength").slider({
      range: "max",
      min: 50,
      max: 300,
      value: gAllObj["ChartOptions"]["LinkLength"],
      create: fnSliderCreateEvent,
      slide: fnSliderSlideEvent,
    });
    $("#sliLinkStrength").slider({
      range: "max",
      min: -200,
      max: 200,
      value: gAllObj["ChartOptions"]["LinkStrength"],
      create: fnSliderCreateEvent,
      slide: fnSliderSlideEvent,
    });
    $("#sliRadiusDiff").slider({
      range: "max",
      min: 10,
      max: 200,
      value: gAllObj["ChartOptions"]["RadiusDiff"],
      create: fnSliderCreateEvent,
      slide: fnSliderSlideEvent,
    });
    $("#sliRadiusMain").slider({
      range: "max",
      min: 2,
      max: 30,
      value: gAllObj["ChartOptions"]["RadiusMain"],
      create: fnSliderCreateEvent,
      slide: fnSliderSlideEvent,
    });
    $("#sliRadiusMin").slider({
      range: "max",
      min: 2,
      max: 30,
      value: gAllObj["ChartOptions"]["RadiusMin"],
      create: fnSliderCreateEvent,
      slide: fnSliderSlideEvent,
    });
    $("#sliRadiusMax").slider({
      range: "max",
      min: 2,
      max: 30,
      value: gAllObj["ChartOptions"]["RadiusMax"],
      create: fnSliderCreateEvent,
      slide: fnSliderSlideEvent,
    });

    gDialog = $("#divChartSliderDialog").dialog({
      autoOpen: true,
      height: 600,
      width: 700,
      modal: true,
      buttons: {
        "Save options": function () {
          fnSysLog("Saving chart options...");
          gAllObj["ChartOptions"]["Level"] = $("#sliLevel").slider("value");
          gAllObj["ChartOptions"]["RadiusDiff"] =
            $("#sliRadiusDiff").slider("value");
          gAllObj["ChartOptions"]["RadiusMain"] =
            $("#sliRadiusMain").slider("value");
          gAllObj["ChartOptions"]["RadiusMin"] =
            $("#sliRadiusMin").slider("value");
          gAllObj["ChartOptions"]["RadiusMax"] =
            $("#sliRadiusMax").slider("value");
          gAllObj["ChartOptions"]["LinkStrength"] =
            $("#sliLinkStrength").slider("value");
          gAllObj["ChartOptions"]["LinkLength"] =
            $("#sliLinkLength").slider("value");
          fnMeta2TreeChart002();
          fnDisplayRelationChart001("divChartProduct");
        },
        Cancel: function () {
          gDialog.dialog("close");
          $("#divChartSliderDialog").hide();
        },
      },
    });

    return;
  }
  //tunght add export exel at tab BANG
  if (l_id == "btnReport3XLSX") {
    l_User = gAllObj["VarLists"]["UserName"];

    if (gAllObj["ReportMeta"]["Current"]) {
      tableName = gAllObj["ReportMeta"]["Current"]["ReportCode"];

      if (gTable.getData(true).length) {
        var m = new Date();
        var dateString =
          m.getUTCFullYear() +
          ("0" + (m.getUTCMonth() + 1)).slice(-2) +
          ("0" + m.getUTCDate()).slice(-2) +
          "_" +
          ("0" + m.getHours()).slice(-2) +
          ("0" + m.getUTCMinutes()).slice(-2) +
          ("0" + m.getUTCSeconds()).slice(-2);
        const filename = l_User + "_" + tableName + "_" + dateString;
        gTable.download("xlsx", filename + ".xlsx", { sheetName: "MyReport" });
        //fnTableDownLoad(l_arr_row, l_descriptionRow, false, gAllObj['ReportMeta']['Current']['ReportCode']);
      } else {
        $("#modalWarningNoData").modal("show");
      }
    } else {
      tableName = {};
      $("#modalWarningNoData").modal("show");
    }
  }

  if (l_id == "btnReportSource") {
    fnSysLog("Start Sourcing...");
    $("#divDualList").show();
    var dsl = $("#divDualList").DualSelectList({
      // Change Item from pure String to an Json Object.
      // the "value" field will be displayed on the list.
      candidateItems: [
        { id: 0, value: "Item 01" },
        { id: 1, value: "Item 02" },
        { id: 2, value: "Item 03" },
        { id: 3, value: "Item 04" },
        { id: 4, value: "Item 05" },
      ],
      selectionItems: [
        { id: 5, value: "Item 06" },
        { id: 6, value: "Item 07" },
        { id: 7, value: "Item 08" },
      ],
      colors: {
        itemText: "#333333",
        itemBackground: "rgb(237, 237, 237)",
        itemHoverBackground: "rgb(137, 137, 137)",
      },
    });

    gDialog = $("#divSrcDialog").dialog({
      autoOpen: true,
      height: 400,
      width: 500,
      modal: true,
      buttons: {
        "Save sources": function () {
          fnSysLog("Saving sources...");
        },
        Cancel: function () {
          dialog.dialog("close");
        },
      },
    });

    return;
  }
  if (l_id == "btnReportSearch") {
    ///tunght add to check report code is null-- start
    l_val = $("#txtReportCode").val();

    if (l_val !== "") {
      l_JsonAction = gAllArr["TableAction"];
      l_JsonUser = {
        User: gAllObj["VarLists"]["UserName"],
        SocketChannel: "Data",
        MyAction: "REPORT",
        TableName: l_reportName,
        SpecialMission: "GetReport",
        SpecialMessage: {},
        SocketId: socket.id,
      };

      l_JsonFinal = {
        UserHeader: l_JsonUser,
        Data: {
          UserData: l_JsonUser,
          ActionArray: [l_JsonAction],
        },
      };
      //fnSysLog("l_JsonFinal="+JSON.stringify(l_JsonFinal));
      fnSysLog("Start Reporting..." + JSON.stringify(l_JsonFinal));
      socket.emit("DataIn", l_JsonFinal);
      return;
    } else {
      $("#modalWarningWhenFilter").modal("show");
    }
  }
  if (l_id == "btReportFilter") {
    fnReportTableFilter();
    return;
  }
};
fnProcessDataService = function () {
  l_JsonAction = gAllArr["TableAction"];
  l_JsonAction["Select"] =
    "SELECT cast(a.rowid as varchar2(100)) myrowid,a.* FROM " +
    SECTB_USER_DEF +
    " A ";
  l_JsonAction["Where"] = l_where;
  gAllArr["TableAction"] = l_JsonAction;

  l_JsonUser = {
    User: gAllObj["VarLists"]["UserName"],
    SocketChannel: "Data",
    MyAction: "SELECT",
    TableName: SECTB_USER_DEF,
    SpecialMission: "No",
    SpecialMessage: {},
    SocketId: socket.id,
  };
  l_JsonFinal = {
    UserHeader: l_JsonUser,
    Data: {
      UserData: l_JsonUser,
      ActionArray: [l_JsonAction],
    },
  };
  //fnSysLog("l_JsonFinal="+JSON.stringify(l_JsonFinal));
  socket.emit("DataIn12", l_JsonFinal);
};

fnTableSearch = function () {
  checkSession();
  
	//TuanBA~VNPT~PreventSearchingIfAdditionalDataIsNotLoaded~20260303~BEGIN
	if(gAllObj['CurrentMeta']['MyMenu']){
		const safeGet = (fn) => { try { return fn(); } catch { return undefined; } };
	
		const screensToCheck = [
			safeGet(() => datagovDQScreen),
			safeGet(() => metadataScreen),
			safeGet(() => datagovScreen),
			safeGet(() => dataPermitRoleScreen),
			safeGet(() => dataPermitTableScreen),
			safeGet(() => dataPermitProtectLinkScreen),
			gAllObj?.["ColumnTriggerMenu"],
			safeGet(() => keywordGroupScreen),
			safeGet(() => agentParentCodeScreen),
      fnCheckCurrentMenuHasDynamicLov()
		].filter(Boolean); // removes undefined/null entries
	
		const targetMenu = gAllObj?.["CurrentMeta"]?.["MyMenu"];
	
		const found = screensToCheck.some(arr => Array.isArray(arr) && arr.includes(targetMenu));
		
		if(found) {
			if(!gAllObj["AdditionalDataDone"]){
				return;
			}
		};
	}
	//TuanBA~VNPT~PreventSearchingIfAdditionalDataIsNotLoaded~20260303~END
  
  //TuanBA~VNPT~AddDatabaseSearchType~20251006~BEGIN
  if(gAllObj["DBSearchType"] == "searchEqual"){
    fnTableSearchEqual();
    return;
  };
  //TuanBA~VNPT~AddDatabaseSearchType~20251006~END
  l_Arr = gTable.getHeaderFilters();
  //fnSysLog("l_Arr="+JSON.stringify(l_Arr));
  l_where = " ";
  l_sep = " ";
  l_ArrFieldList = gAllArr["DefTableFields"]["MainTable"];
  fnSysLog("l_ArrFieldList..." + JSON.stringify(l_ArrFieldList));
  fnSysLog("l_Arr..." + JSON.stringify(l_Arr));
  //TuanBA~VNPT~AddMultiSelect~20251112~BEGIN
  l_whereCount = 0;
  //TuanBA~VNPT~AddMultiSelect~20251112~END
  if (l_Arr.length != 0) {
	  //TuanBA~VNPT~AddMultiSelect~20251112~BEGIN
	  l_whereCount = l_Arr.length;
	  //TuanBA~VNPT~AddMultiSelect~20251112~END
    l_where = " ";
    for (i = 0; i < l_Arr.length; i++) {
      l_field = l_Arr[i].field;
      l_fldnum = parseInt(l_field) - 1;
      
	  //TuanBA~VNPT~ChangeAllFilterTypeToLike~20251013~BEGIN
      //l_type = l_Arr[i].type;
      l_type = 'like';
      //TuanBA~VNPT~ChangeAllFilterTypeToLike~20251013~END
	  
	  //TuanBA~VNPT~AddMultiSelect~20251112~BEGIN
      //l_value = l_Arr[i].value.trim();
	  if(Array.isArray(l_Arr[i].value)){
			if(l_Arr[i].value.length == 0){
				l_whereCount = l_whereCount - 1;
				continue;
			}
			l_value = l_Arr[i].value.join("%");
	  }else{
		l_value = l_Arr[i].value.trim();
	  }
	  //TuanBA~VNPT~AddMultiSelect~20251112~END
	  
		//TuanBA~VNPT~FixSearchWithSingleQuote~20251021~BEGIN
		//l_value = "%" + l_value + "%";    
		l_value = "%" + l_value.replace(/'/g, "''") + "%";
		//TuanBA~VNPT~FixSearchWithSingleQuote~20251021~END
		
	  //TuanBA~VNPT~FilterDateAndTimestamp~20251013~BEGIN
	  //l_where +=
      //  l_sep +
      //  l_ArrFieldList[l_fldnum] +
      //  " " +
      //  l_type +
      //  " " +
      //  "'" +
      //  l_value +
      //  "'";
	  
      //Timestamp Type
      if(gAllObj['UserPrivileges']['GetUserField']['TableFull'][gAllObj["CurrentMeta"]["MyView"]][l_field][7].indexOf("TIME") !== -1){
        l_where += l_sep + "TO_CHAR(" + l_ArrFieldList[l_fldnum] + ", 'DD/MM/YYYY HH24:MI:SS')" + " " + l_type + " " + "'" + l_value + "'";
      }
      //Date Type
      else if(gAllObj['UserPrivileges']['GetUserField']['TableFull'][gAllObj["CurrentMeta"]["MyView"]][l_field][7].indexOf("DATE") !== -1){
        l_where += l_sep + "TO_CHAR(" + l_ArrFieldList[l_fldnum] + ", 'DD/MM/YYYY')" + " " + l_type + " " + "'" + l_value + "'";
      }
      else{
        l_where += l_sep + l_ArrFieldList[l_fldnum] + " " + l_type + " " + "'" + l_value + "'";
      }
      //TuanBA~VNPT~FilterDateAndTimestamp~20251013~~END
	  
      l_sep = " AND ";
    }
    fnSysLog("l_Arr..." + l_where);
  }
  l_tableName = gAllObj["CurrentMeta"]["MyView"];
  fnSysLog("User=" + gAllObj["VarLists"]["UserName"]);
  
  //TuanBA~VNPT~AddMultiSelect~20251112~BEGIN
  //if (l_Arr.length != 0) {
  if (l_whereCount != 0) {
  //TuanBA~VNPT~AddMultiSelect~20251112~END  
    l_where = "WHERE (" + l_where + ")";
  }
  l_JsonAction = gAllArr["TableAction"];

  if(l_tableName == "VWPAR_AUTO_VIEW_INSERT001"){
    l_JsonAction["Select"] = "SELECT cast(a.rowid as varchar2(100)) myrowid, a.MYTIME, "
                              + "a.INSERT_TIME, a.PURPOSE_CODE, a.VIEW_CODE, a.VIEW_STATUS_ORACLE,"
                              + "a.TABLE_NAME, a.LOG_INSERT_TABLE, a.TABLE_STATUS_SINGLESTORE, a.TABLE_COUNT, a.DURATION,"
                              + "'' AS FINAL_SQL_SINGLESTORE, "
                              + "'' AS FINAL_SQL_ORACLE, "
                              + "a.FLAG_CHANGE_COL, a.IS_TABLE, a.LEVEL_FINAL FROM "
                              + l_tableName + " A ";
  } else {
    l_JsonAction["Select"] =
      "SELECT cast(a.rowid as varchar2(100)) myrowid,a.* FROM " +
      l_tableName +
      " A ";
  }

  if(l_tableName == "DS_PII_SCAN_RESULTS"){    
      l_JsonAction["Paging"] = " ";
  }

  l_JsonAction["Where"] = l_where;
  gAllArr["TableAction"] = l_JsonAction;
  l_JsonUser = {
    User: gAllObj["VarLists"]["UserName"],
    SocketChannel: "Data",
    MyAction: "SELECT",
    TableName: l_tableName,
    SpecialMission: "No",
    SpecialMessage: {},
    SocketId: socket.id,
  };

  l_JsonFinal = {
    UserHeader: l_JsonUser,
    Data: {
      UserData: l_JsonUser,
      ActionArray: [l_JsonAction],
    },
  };

  console.log(l_JsonFinal )
  //fnSysLog("l_JsonFinal="+JSON.stringify(l_JsonFinal));
  console.log("Step 1 || Mainchat || search");
  fnSysLog("Start Searching 1..." + JSON.stringify(l_JsonFinal));
  let btnSearch = document.getElementById("btnTableSearch");
  btnSearch.disabled = true;
  btnSearch.style.removeProperty("cursor");
  if(!$("#uploadProgressPopup").hasClass("show")){
	$("#uploadProgressPopup").modal("show");
  }
  $(".snippet").hide();
  $("#progress_line").css("width", "40%");
  socket.emit("DataIn", l_JsonFinal);
 // console.log("Step 2 || Mainchat || search");
};

//TuanBA~VNPT~AddDatabaseSearchType~20251006~BEGIN
fnTableSearchEqual = function () {
  l_Arr = gTable.getHeaderFilters();
  //fnSysLog("l_Arr="+JSON.stringify(l_Arr));
  l_where = " ";
  l_sep = " ";
  l_ArrFieldList = gAllArr["DefTableFields"]["MainTable"];
  fnSysLog("l_ArrFieldList..." + JSON.stringify(l_ArrFieldList));
  fnSysLog("l_Arr..." + JSON.stringify(l_Arr));
  //TuanBA~VNPT~AddMultiSelect~20251112~BEGIN
  l_whereCount = 0;
  //TuanBA~VNPT~AddMultiSelect~20251112~END
  if (l_Arr.length != 0) {
	  //TuanBA~VNPT~AddMultiSelect~20251112~BEGIN
	  l_whereCount = l_Arr.length;
	  //TuanBA~VNPT~AddMultiSelect~20251112~END
    l_where = " ";
    for (i = 0; i < l_Arr.length; i++) {
      l_field = l_Arr[i].field;
      l_fldnum = parseInt(l_field) - 1;
      l_type = "=";

	  //TuanBA~VNPT~AddMultiSelect~20251112~BEGIN
      //l_value = l_Arr[i].value.trim();
	  if(Array.isArray(l_Arr[i].value)){
		if(l_Arr[i].value.length == 0){
				l_whereCount = l_whereCount - 1;
				continue;
			}
		l_value = l_Arr[i].value;
	  }else{
		l_value = l_Arr[i].value.trim();
	  }
	  //TuanBA~VNPT~AddMultiSelect~20251112~END
	  
		//TuanBA~VNPT~FixSearchWithSingleQuote~20251021~BEGIN
		l_value = l_value.replace(/'/g, "''");
		//TuanBA~VNPT~FixSearchWithSingleQuote~20251021~END
		
      l_where +=
        l_sep +
        l_ArrFieldList[l_fldnum] +
        " " +
        l_type +
        " " +
        "'" +
        l_value +
        "'";
      l_sep = " AND ";
    }
    fnSysLog("l_Arr..." + l_where);
  }
  l_tableName = gAllObj["CurrentMeta"]["MyView"];
  fnSysLog("User=" + gAllObj["VarLists"]["UserName"]);

  //TuanBA~VNPT~AddMultiSelect~20251112~BEGIN
  //if (l_Arr.length != 0) {
  if (l_whereCount != 0) {
  //TuanBA~VNPT~AddMultiSelect~20251112~END  
    l_where = "WHERE (" + l_where + ")";
  }
  l_JsonAction = gAllArr["TableAction"];

  if(l_tableName == "VWPAR_AUTO_VIEW_INSERT001"){
    l_JsonAction["Select"] = "SELECT cast(a.rowid as varchar2(100)) myrowid, a.MYTIME, "
                              + "a.INSERT_TIME, a.PURPOSE_CODE, a.VIEW_CODE, a.VIEW_STATUS_ORACLE,"
                              + "a.TABLE_NAME, a.LOG_INSERT_TABLE, a.TABLE_STATUS_SINGLESTORE, a.TABLE_COUNT, a.DURATION,"
                              + "'' AS FINAL_SQL_SINGLESTORE, "
                              + "'' AS FINAL_SQL_ORACLE, "
                              + "a.FLAG_CHANGE_COL, a.IS_TABLE, a.LEVEL_FINAL FROM "
                              + l_tableName + " A ";
  } else {
    l_JsonAction["Select"] =
      "SELECT cast(a.rowid as varchar2(100)) myrowid,a.* FROM " +
      l_tableName +
      " A ";
  }
  l_JsonAction["Where"] = l_where;
  gAllArr["TableAction"] = l_JsonAction;
  l_JsonUser = {
    User: gAllObj["VarLists"]["UserName"],
    SocketChannel: "Data",
    MyAction: "SELECT",
    TableName: l_tableName,
    SpecialMission: "No",
    SpecialMessage: {},
    SocketId: socket.id,
  };

  l_JsonFinal = {
    UserHeader: l_JsonUser,
    Data: {
      UserData: l_JsonUser,
      ActionArray: [l_JsonAction],
    },
  };
  //fnSysLog("l_JsonFinal="+JSON.stringify(l_JsonFinal));
  console.log("Step 1 || Mainchat || search");
  fnSysLog("Start Searching 2..." + JSON.stringify(l_JsonFinal));
  let btnSearch = document.getElementById("btnTableSearch");
  btnSearch.disabled = true;
  btnSearch.style.removeProperty("cursor");
  if(!$("#uploadProgressPopup").hasClass("show")){
	  $("#uploadProgressPopup").modal("show");
  }
  $(".snippet").hide();
  $("#progress_line").css("width", "40%");
  socket.emit("DataIn", l_JsonFinal);
  console.log("Step 2 || Mainchat || search");
};
//TuanBA~VNPT~AddDatabaseSearchType~20251006~END

function fnSendSQLQuery(fieldQuery, valueCond) {
  if(!$("#uploadProgressPopup").hasClass("show")){
	$("#uploadProgressPopup").modal("show");
  }
  $(".snippet").hide();
  $("#progress_line").css("width", "40%");
  const queryText = `SELECT ${fieldQuery} FROM VWPAR_AUTO_VIEW_INSERT001`
  let l_JsonAction = {
    GroupBy: " ",
    Having: " ",
    OrderBy: " ",
    Paging: "",
    Select: queryText,
    Where: ` WHERE COALESCE(PURPOSE_CODE, VIEW_CODE) = '${valueCond}'`
  }

  let l_JsonUser = {
    User: gAllObj["VarLists"]["UserName"],
    SocketChannel: "DataQuery",
    MyAction: "SELECT",
    TableName: "VWPAR_AUTO_VIEW_INSERT001",
    SpecialMission: "No",
    SpecialMessage: {},
    SocketId: socket.id,
  }

  l_JsonFinal = {
    UserHeader: l_JsonUser,
    Data: {
      UserData: l_JsonUser,
      ActionArray: [l_JsonAction],
    },
  };

  socket.emit("DataIn", l_JsonFinal);
}

function fnHandleDataQuery(data){
  $.LoadingOverlay("hide");
  $("#progress_line").css("width", "98%");
  setTimeout(() => {
    $("#uploadProgressPopup").modal("hide");
  }, 100);

  const queryData = data.Data[0];

  // Lấy field list và data
  const fieldList = queryData.FieldList || [];
  const firstRow = queryData.Data[0];

  // Xây dựng object hiển thị { fieldName: value }
  const displayData = {};
  fieldList.forEach((field, index) => {
    displayData[field.FieldName] = firstRow[index] || "";
  });

  showDetailedQueryResultDialog(displayData);
}

// Helper: Format SQL using sql-formatter library
function formatSqlQuery(sql) {
  try {
    // Check if sql-formatter is loaded
    if (typeof sqlFormatter !== 'undefined' && sqlFormatter.format) {
      return sqlFormatter.format(sql, {
        language: 'sql',
        indent: '  ',           // 2 spaces
        lineWidth: 80,
        uppercase: true,        // Chuyển keyword thành chữ hoa
        keywordCase: 'upper',
        logicalOperatorNewline: 'before'
      });
    }
  } catch (e) {
    console.warn('SQL formatter error:', e);
  }

  // Fallback nếu formatter không hoạt động
  return sql;
}

function normalizeString(str) {
  if (!str) return "";

  return String(str)
    .trim()
    .replace(/\s+/g, ' ')           // Nhiều space → 1 space
    .replace(/\n+/g, '\n')          // Nhiều newline → 1 newline
    .replace(/\r\n/g, '\n')       // CRLF → LF
}

function showDetailedQueryResultDialog(displayData) {
  let isMaximized = false;
  let queryEditorInstance = null;
  let gAllValuesSQLCellEditor = {};

  // Store original data
  for (const [fieldName, value] of Object.entries(displayData)) {
    gAllValuesSQLCellEditor[fieldName] = normalizeString(value);
  }

  // Create dialog element if not exists
  let dialog = document.getElementById('queryResultDialog');
  if (!dialog) {
    dialog = document.createElement('div');
    dialog.id = 'queryResultDialog';
    dialog.style.padding = '0';
    dialog.style.overflow = 'hidden';
    dialog.innerHTML = `
      <textarea id="txtSQLQueryCode" style="width: 100%; height: 100%;"></textarea>
    `;
    document.body.appendChild(dialog);
  }

  // Get first field name and value (for SQL display)
  const fieldNames = Object.keys(displayData);
  const firstFieldName = fieldNames[0];
  const firstFieldValue = normalizeString(displayData[firstFieldName]);

  // Initialize CodeMirror before creating dialog
  const textArea = document.getElementById('txtSQLQueryCode');

  // Remove existing CodeMirror instances
  const existingCM = document.querySelector('#queryResultDialog .CodeMirror');
  if (existingCM) {
    existingCM.remove();
  }

  // Create CodeMirror instance
  queryEditorInstance = CodeMirror.fromTextArea(textArea, {
    mode: 'text/x-sql',
    indentWithTabs: true,
    smartIndent: true,
    lineNumbers: true,
    matchBrackets: true,
    autofocus: true,
    readOnly: true,
    extraKeys: { 'Ctrl-Space': 'autocomplete' },
  });
  const formattedValue = formatSqlQuery(firstFieldValue);
  queryEditorInstance.setValue(formattedValue);

  // Create jQuery dialog
  const queryResultDialog = $("#queryResultDialog").dialog({
    autoOpen: true,
    height: 450,
    width: 800,
    modal: false,
    open: function () {
      $(this).parent().find(".ui-dialog-titlebar-close").html("X");
      this.style.setProperty("padding", "0", "important");
      this.style.setProperty("overflow", "hidden", "important");
      const cmEl = this.querySelector(".CodeMirror");
      if (cmEl) {
        cmEl.style.setProperty("overflow", "hidden", "important");
        $(cmEl).css("height", "100%");
      }
      queryEditorInstance.refresh();
    },
    buttons: {
      "Phóng to / Thu nhỏ": function () {
        const dialogEl = $(this).closest(".ui-dialog");
        const contentEl = dialogEl.find(".ui-dialog-content")[0];
        if (!isMaximized) {
          dialogEl.addClass("ui-dialog-maximized");

          // Let CodeMirror fill the entire available content area
          $(".CodeMirror").removeClass("contentMirror400 contentMirror600").css("height", "100%");

          // Calculate exact height for the content area to push buttons to the bottom if needed
          const titleH = dialogEl.find('.ui-dialog-titlebar').outerHeight() || 0;
          const btnH = dialogEl.find('.ui-dialog-buttonpane').outerHeight() || 0;
          contentEl.style.setProperty("height", `calc(100vh - ${titleH + btnH}px)`, "important");

          isMaximized = true;
        } else {
          dialogEl.removeClass("ui-dialog-maximized");
          $(".CodeMirror").removeClass("contentMirror400 contentMirror600").css("height", "100%");

          // Let jQuery UI re-apply its layout dimensions for 450px
          $("#queryResultDialog").dialog("option", "height", 450);

          isMaximized = false;
        }
        queryEditorInstance.refresh();
      },
      "Copy All": function () {
        const copyText = queryEditorInstance.getValue();
        const textArea = document.createElement('textarea');
        textArea.value = copyText;
        textArea.style.position = 'fixed';
        textArea.style.left = '-999999px';
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();
        try {
          document.execCommand('copy');
          toastr.success('Đã copy kết quả!');
        } catch (err) {
          console.error('Copy failed', err);
        }
        document.body.removeChild(textArea);
      },
      "Đóng": function () {
        isMaximized = false;
        queryResultDialog.dialog("close");
      }
    },
    close: function () {
      isMaximized = false;
      dialogEl = $(this).closest(".ui-dialog");
      dialogEl.removeClass("ui-dialog-maximized");
      const contentEl = dialogEl.find(".ui-dialog-content")[0];
      $("#queryResultDialog").dialog("option", "height", 450);
      $(".CodeMirror").removeClass("contentMirror600 contentMirror400").css("height", "100%");
      $("#queryResultDialog").removeClass("divDialogSQLCellEditor650");
    }
  });
}

// Helper: escape HTML entities
function escapeHtml(text) {
  const map = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;'
  };
  return String(text).replace(/[&<>"']/g, m => map[m]);
}

//Thienlv~DRDVisualize~20251001~BEGIN
fnTableViz = function () {
  if (gTable.getSelectedRows().length == 0) {
    toastr.info("Bạn chưa chọn bản ghi nào !");
    return;
  }
  //checkSession();
  l_Arr = gTable.getHeaderFilters();
  //fnSysLog("l_Arr="+JSON.stringify(l_Arr));
  //l_where = " WHERE FINAL_VIEW_NAME like '%"
  //+ gTable.getSelectedData()[0][gAllArr["DefTableFields"]['MainTable'].indexOf('FINAL_VIEW_NAME')+1] + "%' ";

  l_where = " WHERE FINAL_VIEW_NAME IN (";
  l_sep = " ";
  for (i = 0; i < gTable.getSelectedData().length; i++) {
    l_where += l_sep + "'"
      + gTable.getSelectedData()[i][gAllArr["DefTableFields"]['MainTable'].indexOf('DESTINATION_VIEW') + 1] + "'";
    l_sep = ",";
  };
  l_where += ")";


  l_tableName = 'VW_TABLE_ERD';

  // l_ArrFieldList = gAllArr["DefTableFields"]["MainTable"];
  l_ArrFieldList = gAllArr["DefTableFields"]["MainTable"];
  fnSysLog("l_ArrFieldList..." + JSON.stringify(l_ArrFieldList));
  fnSysLog("l_Arr..." + JSON.stringify(l_Arr));


  fnSysLog("User=" + gAllObj["VarLists"]["UserName"]);

  l_JsonAction = gAllArr["TableAction"];

  l_JsonAction["Select"] =
    "SELECT a.* FROM " +
    l_tableName +
    " A ";
  l_JsonAction["Where"] = l_where;
  gAllArr["TableAction"] = l_JsonAction;
  l_JsonUser = {
    User: gAllObj["VarLists"]["UserName"],
    SocketChannel: "Data",
    MyAction: "SELECT",
    TableName: l_tableName,
    SpecialMission: "Visualize_ERD",
    SpecialMessage: {},
    SocketId: socket.id,
  };

  l_JsonFinal = {
    UserHeader: l_JsonUser,
    Data: {
      UserData: l_JsonUser,
      ActionArray: [l_JsonAction],
    },
  };
  //fnSysLog("l_JsonFinal="+JSON.stringify(l_JsonFinal));
  console.log("Step 1 || Mainchat || search");
  fnSysLog("Start Searching 3..." + JSON.stringify(l_JsonFinal));
  let btnSearch = document.getElementById("btnTableSearch");
  btnSearch.disabled = true;
  btnSearch.style.removeProperty("cursor");
  $("#uploadProgressPopup").modal("show");
  $(".snippet").hide();
  $("#progress_line").css("width", "40%");
  socket.emit("DataIn", l_JsonFinal);
  console.log("Step 2 || Mainchat || search");
};
//Thienlv~DRDVisualize~20251001~END

//xpUpdate 13/11/24
function executeQuery() {

  let code;
  const restrictedKeywords = [
    "INSERT",
    "UPDATE",
    "DELETE",
    "MERGE",
    "CALL",
    "EXPLAIN PLAN",
    "LOCK TABLE",
    "CREATE",
    "ALTER",
    "DROP",
    "TRUNCATE",
    "COMMENT",
    "RENAME",
  ];
  let selectedText = '';
  let sqlTextE1 = '';
  if (codeMirrorInstance) {
    code = codeMirrorInstance.getValue().trim();

     selectedText = codeMirrorInstance.getSelection().trim();
   // console.log("selectedText:",selectedText);
    if (code.trim() === "") {
      // alert('Editor không được để trống!');
      const dialog = document.getElementById('sqlCheckDialog');
      dialog.showModal();
      return;
    }

    //update0204
 
    if(selectedText !== ''){
       sqlTextE1 = selectedText;
       //console.log("code1:",sqlTextE1);
    }else{
       sqlTextE1 = codeMirrorInstance.getValue().trim();
      // console.log("code2:",sqlTextE1);
    }
    //console.log("sqlTextE1:",sqlTextE1)
    let sqlTextE = sqlTextE1
      .split("\n")
      .filter((line) => line.trim() !== "")
      .join("\n");
    //Sonvh ~ 20260614 ~ Strip AS_USER directive truoc khi kiem tra SELECT de tranh false-block
    const directive = extractAsUserDirective(sqlTextE);
    const sqlForCheck = directive.cleanSql.trim();
    const demoUser = directive.asUser;

      //XPUPDATE020926
      if (!/^(SELECT)/i.test(sqlForCheck) && !/^(WITH)/i.test(sqlForCheck.replace(/\n/g, " ")) ) {
      // alert("Bạn chỉ được dùng lệnh SELECT!");
      const dialog = document.getElementById('sqlTextDialog');
      dialog.showModal();
      return;
    }
    const cleanedText = sqlTextE1.replace(/;/g, "");
    sqlTextE1 = extractAsUserDirective(cleanedText.trim()).cleanSql;

    let words = sqlForCheck.split(" ");
    for (let word of words) {
      if (restrictedKeywords.includes(word.toUpperCase())) {
        // alert("Bạn chỉ được quyền SELECT!");
        const dialog = document.getElementById('sqlPrivilegeDialog');
        dialog.showModal();
        return false;
      }
    }

    //Sonvh ~ 20260614 ~ Route qua CreateView SELECT flow de dam bao SET_USER Oracle duoc goi (ho tro view ao va AS_USER)
    const currentUser = (gAllObj["VarLists"]["UserName"] || "").trim().toLowerCase();
    const effectiveDemoUser = (currentUser === "hoangson") ? demoUser : "";
    //Sonvh ~ 20260708 ~ Uppercase tên bảng sau FROM/JOIN trước khi gửi backend
    const sqlToSend = uppercaseTableNames(sqlTextE1);
    const payload = buildPayload({
      ddlAction: "SELECT",
      viewName: "",
      viewNameVi: "",
      sqlStatement: sqlToSend,
      selectStatement: sqlToSend,
      demoUser: effectiveDemoUser,
      paging: " "
    });
    sendApplyView(payload);
    return;
  }

  var l_JsonAction = gAllArr["TableActionSS"];
  l_JsonAction["Select"] = sqlTextE1;
  gAllArr["TableActionSS"] = l_JsonAction;

  let queryEngine = $("#queryEngineSelect").val() || "singlestore";

  l_JsonUser = {
    User: gAllObj["VarLists"]["UserName"],
    SocketChannel: "Data",
    MyAction: "SELECT",
    TableName: "TEMP",
    SpecialMission: "No",
    SpecialMessage: {},
    TabulatorIDE: "",
    QueryEngine: queryEngine,
    SocketId: socket.id,
  };

  l_JsonFinal = {
    UserHeader: l_JsonUser,
    Data: {
      UserData: l_JsonUser,
      ActionArray: [gAllArr["TableActionSS"]],
    },
  };
  $.LoadingOverlay("show", {
    image: "",
    fontawesome: "fa fa-spinner fa-spin",
    fontawesomeColor: "#007bff",
    size: 10,
  });
 // console.log("333333333333: " , l_JsonFinal);
  socket.emit("DataIn", l_JsonFinal);
}

//xpUpdate
function fnExportFilter() {
  let currentMilliseconds = new Date().getTime();
  gTableIDE.download("xlsx", l_User + "_" + currentMilliseconds + ".xlsx");
}

function fnExportAll() {
  code = codeMirrorInstance.getValue();
  l_JsonAction = gAllArr["TableActionAll"];
  l_JsonAction["Select"] = code;
  gAllArr["TableActionAll"] = l_JsonAction;

  let queryEngine = $("#queryEngineSelect").val() || "singlestore";

  l_JsonUser = {
    User: gAllObj["VarLists"]["UserName"],
    SocketChannel: "Data",
    MyAction: "SELECT",
    TableName: "TEMP",
    SpecialMission: "No",
    SpecialMessage: {},
    TabulatorIDEAll: "",
    QueryEngine: queryEngine,
    SocketId: socket.id,
  };

  l_JsonFinal = {
    UserHeader: l_JsonUser,
    Data: {
      UserData: l_JsonUser,
      ActionArray: [gAllArr["TableActionAll"]],
    },
  };
  socket.emit("DataIn", l_JsonFinal);
}

function isCodeMirrorInitialized() {
  return codeMirrorInstance !== undefined;
}

function openDialog() {
  const dialogModal = $("#dialogModal");
  if (!dialogModal.hasClass("show")) {
    dialogModal.modal("show");
  }
  initializeCodeMirror();
  resetCodeInput();
}

function closeDialog() {
  hideEditorErrorMessage();
  $("#dialogModal").modal("hide");
  isMirror = true;
  //TuanBA~VNPT~20260106~FixEditorErrorWhenClosing~BEGIN
  //if (gTableIDE !== null || gTableIDE !== undefined) {
  if(gTableIDE && gTableIDE !== null){
  //TuanBA~VNPT~20260106~FixEditorErrorWhenClosing~END
    gTableIDE.setData([]);
  }
}

let isMirror = false;
let codeMirrorInstance = null;

function initializeCodeMirror() {
  //alert('initializeCodeMirror: ' + isMirror);

  if (!isMirror) {
    let sqlTextarea = document.getElementById("sqlEditor");
	
	//TuanBA~AddEditorAutocomplete~20260129~BEGIN
	
    //codeMirrorInstance = CodeMirror.fromTextArea(sqlTextarea, {
    //  mode: "text/x-sql",
    //  theme: "monokai",
    //  lineNumbers: true,
    //  extraKeys: { "Ctrl-Space": "autocomplete" },
    //});
	
	CodeMirror.registerHelper("hint", "sql", function(editor) {
    const cursor = editor.getCursor();
    const line = editor.getLine(cursor.line);
    const fullText = editor.getValue();
    
    // Get current position
    const pos = cursor.ch;
    
    // Find the start of the current word
    let start = pos;
    let end = pos;
    
    // Move start backward to find word boundary
    while (start > 0 && /\w/.test(line.charAt(start - 1))) {
      start--;
    }
    
    // Move end forward to find word boundary
    while (end < line.length && /\w/.test(line.charAt(end))) {
      end++;
    }
    
    const word = line.slice(start, end);
    
    const schema = gAllObj["DatabaseExplorerSchema"];
    const suggestions = [];
    
    // Extract table aliases from the entire query
    const aliases = extractTableAliases(fullText);
    
    // Check if there's a dot before current position
    let dotIndex = -1;
    for (let i = pos - 1; i >= 0; i--) {
      if (line.charAt(i) === '.') {
        dotIndex = i;
        break;
      }
      if (!/\w/.test(line.charAt(i))) {
        break;
      }
    }
    
    if (dotIndex !== -1) {
      
      // Get the identifier before the dot
      let identStart = dotIndex - 1;
      while (identStart >= 0 && /\w/.test(line.charAt(identStart))) {
        identStart--;
      }
      identStart++;
      
      const identifier = line.slice(identStart, dotIndex).toUpperCase();
      
      // Check if it's an alias
      let tableName = identifier;
      if (aliases[identifier]) {
        tableName = aliases[identifier];
      }
      
      // Find the matching table
      const table = schema.find(t => t.name.toUpperCase() === tableName);
      
      if (table) {
        // Suggest only columns from this table
        table.children.forEach(column => {
          suggestions.push({
            text: column.name,
            displayText: column.name,
            className: "autocomplete-column"
          });
        });
      }
    } else {
      // No dot found, suggest table names and aliases
      schema.forEach(table => {
        suggestions.push({
          text: table.name,
          displayText: table.name,
          className: "autocomplete-table"
        });
      });
      
      // Suggest aliases
      Object.keys(aliases).forEach(alias => {
        suggestions.push({
          text: alias,
          displayText: `${alias} (alias for ${aliases[alias]})`,
          className: "autocomplete-alias"
        });
      });
    }
    
    // Filter suggestions based on current word
    const filtered = word 
      ? suggestions.filter(item => 
          item.text.toUpperCase().startsWith(word.toUpperCase())
        )
      : suggestions;
    
    return {
		  list: filtered,
		  from: CodeMirror.Pos(cursor.line, start),
		  to: CodeMirror.Pos(cursor.line, end)
		};
	  });

	  // Helper function to extract table aliases
	  function extractTableAliases(text) {
		const aliases = {};
		
		// Match: FROM table_name alias or FROM table_name AS alias
		const fromPattern = /FROM\s+([A-Z_][A-Z0-9_]*)\s+(?:AS\s+)?([A-Z_][A-Z0-9_]*)/gi;
		let match;
		
		while ((match = fromPattern.exec(text)) !== null) {
		  const tableName = match[1].toUpperCase();
		  const alias = match[2].toUpperCase();
		  if (!isSQLKeyword(alias)) {
			aliases[alias] = tableName;
		  }
		}
    
    // Match: JOIN table_name alias or JOIN table_name AS alias
    const joinPattern = /JOIN\s+([A-Z_][A-Z0-9_]*)\s+(?:AS\s+)?([A-Z_][A-Z0-9_]*)/gi;
    
    while ((match = joinPattern.exec(text)) !== null) {
      const tableName = match[1].toUpperCase();
      const alias = match[2].toUpperCase();
      if (!isSQLKeyword(alias)) {
        aliases[alias] = tableName;
      }
    }
    
    return aliases;
  }

	  // Helper function to check if a word is a SQL keyword
	  function isSQLKeyword(word) {
		const keywords = ['WHERE', 'AND', 'OR', 'ON', 'INNER', 'LEFT', 'RIGHT', 
						'OUTER', 'JOIN', 'SELECT', 'FROM', 'ORDER', 'BY', 'GROUP',
						'HAVING', 'LIMIT', 'OFFSET', 'UNION', 'ALL'];
		return keywords.includes(word.toUpperCase());
	  }

    // Initialize CodeMirror with autocomplete
    codeMirrorInstance = CodeMirror.fromTextArea(sqlTextarea, {
      mode: "text/x-sql",
      theme: "monokai",
      lineNumbers: true,
      extraKeys: { 
        "Ctrl-Space": "autocomplete",
        "Tab": "autocomplete" // Optional: trigger on Tab as well
      },
      hintOptions: {
        completeSingle: true // Don't auto-complete if only one match
      }
    });
    //TuanBA~AddEditorAutocomplete~20260129~END
  }
  
  //TuanBA~AddSynchronizedResizing~20260205~BEGIN
  // Initialize synchronized resize after CodeMirror is created
  setTimeout(function() {
    if (window.initializeSyncedResize) {
      window.initializeSyncedResize();
    }
  }, 100);
  //TuanBA~AddSynchronizedResizing~20260205~END
  
  setTimeout(function () {
    codeMirrorInstance.setCursor(0, 0);
    codeMirrorInstance.focus();
  }, 10);
}


function formatSQL() {
  //let sql = document.getElementById("sqlEditor").value;
  sql = codeMirrorInstance.getValue().trim();
  //console.log("sql: ",sql);
  const mainKeywords = [
    "SELECT", "FROM", "WHERE", "GROUP BY", "ORDER BY", "INNER JOIN", "LEFT JOIN", "RIGHT JOIN", "FULL JOIN","JOIN", "HAVING", "UNION"
  ];

  const subKeywords = [
    "AND", "OR", "IN", "ON",  "BETWEEN", "EXISTS"
  ];

  //xuống dòng keyword
  // mainKeywords.forEach(kw => {
  //   const regex = new RegExp("\\b" + kw + "\\b", "gi");
  //   sql = sql.replace(regex, "\n" + kw);
  // });

  // //keyword  viết hoa, cách 1 space
  // subKeywords.forEach(kw => {
  //   const regex = new RegExp("\\b" + kw + "\\b", "gi");
  //   sql = sql.replace(regex, " " + kw);
  // });

  // // Xóa dòng trống 
  // sql = sql.replace(/\n{2,}/g, "\n").trim();



// let selectCount = 0;
// sql = sql.replace(/\bSELECT\b/gi, match => {
//   selectCount++;
//   if (selectCount === 1) {
//     return "\nSELECT";   // SELECT đầu tiên xuống dòng bình thường
//   } else {
//     return "\n  SELECT"; // SELECT lồng: xuống dòng + cách 1 tab (2 space)
//   }
// });

// mainKeywords.forEach(kw => {
//   const regex = new RegExp("\\b" + kw + "\\b", "gi");
//   sql = sql.replace(regex, "\n" + kw);
// });

// subKeywords.forEach(kw => {
//   const regex = new RegExp("\\b" + kw + "\\b", "gi");
//   sql = sql.replace(regex, " " + kw);
// });

// //dòng thừa
// sql = sql.replace(/\n{2,}/g, "\n").trim();

sql = sql.replace(/\b([a-z]+)\b/gi, m => m.toUpperCase());
  let tokens = sql.split(/(\s+|\(|\))/);

  let indent = 0;
  let formatted = "";
  let newLine = true;
  let selectCount = 0;

  tokens.forEach((tok, idx) => {
    if (!tok.trim()) return;

    if (tok === "(") {
      const nextTok = tokens.slice(idx+1).find(t => t.trim() !== "");
      if (nextTok && nextTok.toUpperCase() === "SELECT") {
        formatted += " (\n";
        indent++;
        newLine = true;
      } else {
        formatted += " (";
        newLine = false;
      }
    } else if (tok === ")") {
      indent = Math.max(0, indent - 1);
      formatted += ")";
      newLine = false;
    } else if (tok === "SELECT") {
      selectCount++;
      let indentLevel = (selectCount > 1) ? indent + (selectCount - 1) : indent;
      formatted += (newLine ? "" : "\n") + "  ".repeat(indentLevel) + "SELECT";
      newLine = false;
    } else if (mainKeywords.includes(tok)) {
      formatted += "\n" + "  ".repeat(indent) + tok;
      newLine = false;
    } else if (subKeywords.includes(tok)) {
      // xuống dòng cho subKeywords
      formatted += "\n" + "  ".repeat(indent + 1) + tok;
      newLine = false;
    } else {
      formatted += (newLine ? "  ".repeat(indent) : " ") + tok;
      newLine = false;
    }
  });

  codeMirrorInstance.setValue(formatted.trim());
  //document.getElementById("sqlEditor").textContent = sql;
}

//TuanBA~VNPT~AddFormatSQLEditor~20251006~BEGIN
function formatSQLEditor() {
  sql = gAllValues["TextReportEditor"].getValue().trim();
  const mainKeywords = [
    "SELECT", "FROM", "WHERE", "GROUP BY", "ORDER BY", "INNER JOIN", "LEFT JOIN", "RIGHT JOIN", "FULL JOIN","JOIN", "HAVING", "UNION"
  ];

  const subKeywords = [
    "AND", "OR", "IN", "ON",  "BETWEEN", "EXISTS"
  ];

sql = sql.replace(/\b([a-z]+)\b/gi, m => m);
  let tokens = sql.split(/(\s+|\(|\))/);

  let indent = 0;
  let formatted = "";
  let newLine = true;
  let selectCount = 0;

  tokens.forEach((tok, idx) => {
    if (!tok.trim()) return;

    if (tok === "(") {
      const nextTok = tokens.slice(idx+1).find(t => t.trim() !== "");
      if (nextTok && nextTok.toUpperCase() === "SELECT") {
        formatted += " (\n";
        indent++;
        newLine = true;
      } else {
        formatted += " (";
        newLine = false;
      }
    } else if (tok === ")") {
      indent = Math.max(0, indent - 1);
      formatted += ")";
      newLine = false;
    } else if (tok === "SELECT") {
      selectCount++;
      let indentLevel = (selectCount > 1) ? indent + (selectCount - 1) : indent;
      formatted += (newLine ? "" : "\n") + "  ".repeat(indentLevel) + "SELECT";
      newLine = false;
    } else if (mainKeywords.includes(tok)) {
      formatted += "\n" + "  ".repeat(indent) + tok;
      newLine = false;
    } else if (subKeywords.includes(tok)) {
      // xuống dòng cho subKeywords
      formatted += "\n" + "  ".repeat(indent + 1) + tok;
      newLine = false;
    } else {
      formatted += (newLine ? "  ".repeat(indent) : " ") + tok;
      newLine = false;
    }
  });

  gAllValues["TextReportEditor"].setValue(formatted.trim());
}
//TuanBA~VNPT~AddFormatSQLEditor~20251006~END

function fnSocketOnUser(data) {
  gAllObj["VarLists"]["UserList"] = data;
  fnUserList2Array();

  $("#txtFriend").autocomplete({
    source: gAllObj["VarLists"]["UserArray"] /*,
        focus: function( event, ui ) {
          event.preventDefault();
          $('#txt').val(ui.item.label);
        },
        select: function( event, ui ) {
         event.preventDefault();
         $('#txt').val(ui.item.label);
        }*/,
  });
}

function fnUserList2Array() {
  gAllObj["VarLists"]["UserArray"] = [];
  for (var key in gAllObj["VarLists"]["UserList"]) {
    gAllObj["VarLists"]["UserArray"].push(key);
  }
}

function fnSocketOnChat(data) {
  //fnSysLog("Chat:"+JSON.stringify(data));
}

function fnSocketOnMetaData(data) {
  //fnSysLog("MetaData:"+JSON.stringify(data).length);
  l_action = data.Action;
  if (l_action == "SetMode") {
    l_mode = data.Mode;
    gAllObj["Flags"]["ClientMode"] =
      gAllObj["ConstLists"]["ClientMode"][l_mode];
    if (l_mode == "login") {
      l_msg = data.Message;
      fnForceLogout(l_msg);
    }
  }
  if (l_action == "SetUser") {
    l_User = data.UserId;
    gAllObj["VarLists"]["UserName"] = l_User;
    gAllObj["Users"] = {};
    gAllObj["Users"][l_User] = data.UserData;

    if (typeof fnTryAutoLoadDbExplorer === 'function') {
      fnTryAutoLoadDbExplorer();
    }
  }
  //TuanBA~VNPT~RejectNormalLoginIfNotAdmin~20251114~BEGIN
  if (l_action == "RejectNormalLogin") {
	$("#loginFailed").text("** Vui lòng đăng nhập qua SSO!");
    $("#inpUser").addClass("txtError");
    $("#loginFailed").addClass("loginAlert");
  }
  //TuanBA~VNPT~RejectNormalLoginIfNotAdmin~20251114~END
}

/* function fnGetSpecialData(pUser,pTable,pCode,pCondition,pOrderby)
{        
    l_tablename=pTable;
	l_CurrentTable = JSON.parse(JSON.stringify(gAllObj["CurrentMeta"]["MyTable"]));
	l_tbl_tree ="PARGENTB_CALC_TREEDYN001";
    l_Orderby=" ";
    if (pOrderby!="")
    {
      l_Orderby=pOrderby;
    }
    l_JsonUser=
    {
              "User":pUser,
              "TableName":l_tablename,
              "SocketChannel":"Data",
              "MyAction":"SELECT",
              "SpecialMission":pCode,
              "SocketId": socket.id,
              "SpecialMessage":
              {
              }
        };
    if (l_CurrentTable == "PARATB_ENGINE_CALCMAP001") {
			
		l_JsonAction=
			{
                "Select":"SELECT distinct cast('  ' as varchar2(100)) myrowid, '' PURPOSE_CODE, a.PARENT_TABLE CRITERIA_PARENT, '' CRITERIA_SEQ, '' MY_CODE, CONNECT_BY_ROOT(a.TABLE_CODE) AS MYROOT, TABLE_CODE as  FINAL_CODE, ''CRITERIA_DESC, LEVEL AS TREE_LEVEL, SYS_CONNECT_BY_PATH(a.TABLE_CODE, '/') ASTREE_PATH_ID, ''EXECUTE_LEVEL, ''PARENT_MYCODE, ''FINAL_PARENT_CODE, ''FINAL_PARENT_DESC, TABLE_CODE as FINAL_ROOT_CODE, ''FINAL_ROOT_DESC, ''COUNT_ROOT_LEVEL, ''MAX_ROOT_LEVEL, ''MAX_LEVEL, '' DIVISION_CODE, '' TABLE_NAME, '' TABLE_DESC, '' FIELD_NAME, '' FIELD_DESC, '' DETAIL_CODE, '' DETAIL_DESC, 0 COUNT_ALL, 0 COUNT_FIELD FROM "+l_tbl_tree+" A START WITH a.PARENT_TABLE = '" + l_TableName.trim() + "' CONNECT BY NOCYCLE PRIOR a.TABLE_CODE = a.PARENT_TABLE",
                "Where":pCondition,
                "GroupBy":" ",
                "Having":" ",
                "OrderBy":l_Orderby,
                "Paging":" "
            }; 		
				
	 }	
	else {
      
	
    l_JsonAction=
            {
                "Select":"SELECT cast('  ' as varchar2(100)) myrowid,a.* FROM "+l_tablename+" A ",
                "Where":pCondition,
                "GroupBy":" ",
                "Having":" ",
                "OrderBy":l_Orderby,
                "Paging":" "
            };  
    }			
    l_JsonFinal=        
          {
            "UserHeader":l_JsonUser,
            "Data":
            {
              "UserData":l_JsonUser,
              "ActionArray":
              [
                    l_JsonAction
              ]
            }    
          };        
    fnSysLog("l_JsonFinal:"+JSON.stringify(l_JsonFinal));              
    socket.emit("DataIn", l_JsonFinal);    
} */


function fnGetSpecialData(pUser,pTable,pCode,pCondition,pOrderby)
{        
    l_tablename=pTable;
    l_Orderby=" ";
    if (pOrderby!="")
    {
      l_Orderby=pOrderby;
    }
    l_JsonUser=
    {
              "User":pUser,
              "TableName":l_tablename,
              "SocketChannel":"Data",
              "MyAction":"SELECT",
              "SpecialMission":pCode,
			  "SocketId": socket.id,
              "SpecialMessage":
              {
              }
        };
    l_JsonAction=
            {
                "Select":"SELECT cast('  ' as varchar2(100)) myrowid,a.* FROM "+l_tablename+" A ",
                "Where":pCondition,
                "GroupBy":" ",
                "Having":" ",
                "OrderBy":l_Orderby,
                "Paging":" "
            };        
    l_JsonFinal=        
          {
            "UserHeader":l_JsonUser,
            "Data":
            {
              "UserData":l_JsonUser,
              "ActionArray":
              [
                    l_JsonAction
              ]
            }    
          };        
    fnSysLog("l_JsonFinal:"+JSON.stringify(l_JsonFinal));              
    socket.emit("DataIn", l_JsonFinal);    
}

 
function fnGetUserRights(pUser, pTable, pCode) {
  l_tablename = pTable;
  l_JsonUser = {
    User: pUser,
    TableName: l_tablename,
    SocketChannel: "Data",
    MyAction: "SELECT",
    SpecialMission: pCode,
    SocketId: socket.id,
    SpecialMessage: {},
  };
  l_JsonAction = {
    Select:
      "SELECT cast('  ' as varchar2(100)) myrowid,a.* FROM " +
      l_tablename +
      " A ",
    Where: " WHERE USER_CODE = '" + pUser + "' ",
    GroupBy: " ",
    Having: " ",
    OrderBy: " ORDER BY a.USER_CODE",
    Paging: " ",
  };
  if (gAllObj["SpecialData"]["ORDERKEY"].hasOwnProperty(l_tablename)) {
    l_JsonAction["OrderBy"] =
      "ORDER BY " + gAllObj["SpecialData"]["ORDERKEY"][l_tablename];
  }
  l_JsonFinal = {
    UserHeader: l_JsonUser,
    Data: {
      UserData: l_JsonUser,
      ActionArray: [l_JsonAction],
    },
  };
  fnSysLog("l_JsonFinal:" + JSON.stringify(l_JsonFinal));
  socket.emit("DataIn", l_JsonFinal);
}
function fnGetAllRights(pUser, pArr, pCode) {
  l_ActionArray = [];
  l_CodeArray = [];

  for (i = 0; i < pArr.length; i++) {
    l_myRow = pArr[i];
    l_Tablename = " ";
    l_Where = " ";
    l_Order = " ";
    l_GroupBy = " ";
    l_Having = " ";
    l_Paging = " ";
    l_Code = " ";
    if (l_myRow.hasOwnProperty("TableName")) {
      l_Tablename = l_myRow["TableName"];
      l_Code = l_Tablename;
      if (l_myRow.hasOwnProperty("Where")) {
        l_Where = l_myRow["Where"];
      }
      if (l_myRow.hasOwnProperty("Order")) {
        l_Order = l_myRow["Order"];
      }
      if (l_myRow.hasOwnProperty("GroupBy")) {
        l_GroupBy = l_myRow["GroupBy"];
      }
      if (l_myRow.hasOwnProperty("Having")) {
        l_Having = l_myRow["Having"];
      }
      if (l_myRow.hasOwnProperty("Paging")) {
        l_Paging = l_myRow["Paging"];
      }
      if (l_myRow.hasOwnProperty("Code")) {
        l_Code = l_myRow["Code"];
      }
      l_JsonAction = {
        Select:
          "SELECT cast('  ' as varchar2(100)) myrowid,a.* FROM " +
          l_Tablename +
          " A ",
        Where: l_Where,
        GroupBy: l_GroupBy,
        Having: l_Having,
        OrderBy: l_Order,
        Paging: l_Paging,
      };
      l_CodeArray.push(l_Code);
      l_ActionArray.push(l_JsonAction);
    }
  }

  l_JsonUser = {
    User: pUser,
    TableName: pCode,
    SocketChannel: "Data",
    MyAction: "SELECT",
    SpecialMission: pCode,
    SocketId: socket.id,
    SpecialMessage: {
      CodeArray: l_CodeArray,
    },
  };

  l_JsonFinal = {
    UserHeader: l_JsonUser,
    Data: {
      UserData: l_JsonUser,
      ActionArray: l_ActionArray,
    },
  };
  fnSysLog("l_JsonFinal:" + JSON.stringify(l_JsonFinal));
  socket.emit("DataIn", l_JsonFinal);
}
function fnGetAllTabs(pUser, pObj, pCode) {
  l_ActionArray = [];
  l_CodeArray = [];

  for (var l_key in pObj) {
    l_myRow = pObj[l_key];
    l_Tablename = " ";
    l_Where = " ";
    l_Order = " ";
    l_GroupBy = " ";
    l_Having = " ";
    l_Paging = " ";
    l_Code = " ";
    if (l_myRow.hasOwnProperty("TableName")) {
      l_Tablename = l_myRow["TableName"];
      l_Code = l_Tablename;
      if (l_myRow.hasOwnProperty("MyWhere")) {
        l_TmpWhere = " ";
        if (l_myRow["MyWhere"] != "") {
          l_TmpWhere = "WHERE " + l_myRow["MyWhere"];
        }
        l_Where = l_TmpWhere;
      }
      if (l_myRow.hasOwnProperty("Order")) {
        l_Order = l_myRow["Order"];
      }
      if (l_myRow.hasOwnProperty("GroupBy")) {
        l_GroupBy = l_myRow["GroupBy"];
      }
      if (l_myRow.hasOwnProperty("Having")) {
        l_Having = l_myRow["Having"];
      }
      if (l_myRow.hasOwnProperty("Paging")) {
        l_Paging = l_myRow["Paging"];
      }
      if (l_myRow.hasOwnProperty("Code")) {
        l_Code = l_myRow["Code"];
      }
      l_JsonAction = {
        Select:
          "SELECT cast('  ' as varchar2(100)) myrowid,a.* FROM " +
          l_Tablename +
          " A ",
        Where: l_Where,
        GroupBy: l_GroupBy,
        Having: l_Having,
        OrderBy: l_Order,
        Paging: l_Paging,
      };
      l_CodeArray.push(l_Code);
      l_ActionArray.push(l_JsonAction);
    }
  }

  l_JsonUser = {
    User: pUser,
    TableName: pCode,
    SocketChannel: "Data",
    MyAction: "SELECT",
    SpecialMission: pCode,
    SocketId: socket.id,
    SpecialMessage: {
      CodeArray: l_CodeArray,
      SpecialKey: "",
    },
  };

  l_JsonFinal = {
    UserHeader: l_JsonUser,
    Data: {
      UserData: l_JsonUser,
      ActionArray: l_ActionArray,
    },
  };
  fnSysLog("l_JsonFinal:" + JSON.stringify(l_JsonFinal));
  socket.emit("DataIn", l_JsonFinal);
}
function fnBuildUserPrivileges(pList) {
  fnSysLog(
    "SpecialData[" +
      pList +
      "]:" +
      JSON.stringify(gAllObj["SpecialData"][pList])
  );
  l_DataArr = gAllObj["SpecialData"][pList]["Data"][0]["Data"];
  l_FieldArr = gAllObj["SpecialData"][pList]["Data"][0]["FieldList"];
  //fnSysLog("l_DataArr:"+JSON.stringify(l_DataArr));

  if (pList == "GetMenuStatus") {
    fnSysLog("GetMenuStatus:" + JSON.stringify(l_DataArr));
    l_ReportObj = {};
    l_ReportArr = [];
    l_TableObj = {};
    l_TableArr = [];
    l_MenuCodePrev = "";
    l_TableCodePrev = "";
    for (i = 0; i < l_DataArr.length; i++) {
      l_MenuCode = l_DataArr[i]["5"];
      l_TableCode = l_DataArr[i]["6"];
      l_Color = l_DataArr[i]["10"];
      l_StatusCode = l_DataArr[i]["11"];
      l_StatusDesc = l_DataArr[i]["12"];
      if (!l_ReportObj.hasOwnProperty(l_MenuCode)) {
        l_ReportObj[l_MenuCode] = [];
      }
      if (!l_TableObj.hasOwnProperty(l_TableCode)) {
        l_TableObj[l_TableCode] = [];
      }
      l_ReportObj[l_MenuCode].push({
        TableCode: l_TableCode,
        Color: l_Color,
        StatusCode: l_StatusCode,
        StatusDesc: l_StatusDesc,
      });
      l_TableObj[l_TableCode].push({
        MenuCode: l_MenuCode,
        Color: l_Color,
        StatusCode: l_StatusCode,
        StatusDesc: l_StatusDesc,
      });

      l_MenuCodePrev = l_MenuCode;
      l_TableCodePrev = l_TableCode;
    }
    gAllObj["UserPrivileges"][pList] = {};
    gAllObj["UserPrivileges"][pList]["MenuStatusItem"] = JSON.parse(
      JSON.stringify(l_ReportObj)
    );
    gAllObj["UserPrivileges"][pList]["MenuStatusTable"] = JSON.parse(
      JSON.stringify(l_TableObj)
    );
    return;
  }
  if (pList == "GetWorkflowMeta") {
    fnSysLog("GetWorkflowMeta:" + JSON.stringify(l_DataArr));
    l_ReportObj = {};
    l_ReportArr = [];
    l_TableObj = {};
    l_TableArr = [];
    l_MenuCodePrev = "";
    l_TableCodePrev = "";
    for (i = 0; i < l_DataArr.length; i++) {
      l_ColumnCode = l_DataArr[i]["6"];
      l_ColumnDesc = l_DataArr[i]["7"];

      if (!l_ReportObj.hasOwnProperty(l_ColumnCode)) {
        l_ReportObj[l_ColumnCode] = { ColumnDesc: l_ColumnDesc };
      }
      l_ReportArr.push({ ColumnCode: l_ColumnCode, ColumnDesc: l_ColumnDesc });
    }
    fnSysLog("l_ReportObj:" + JSON.stringify(l_ReportObj));
    fnSysLog("l_ReportArr:" + JSON.stringify(l_ReportArr));
    gAllObj["UserPrivileges"][pList] = {};
    gAllObj["UserPrivileges"][pList]["WorkflowObj"] = JSON.parse(
      JSON.stringify(l_ReportObj)
    );
    gAllObj["UserPrivileges"][pList]["WorkflowArray"] = JSON.parse(
      JSON.stringify(l_ReportArr)
    );
    return;
  }

  if (pList == "GetReport") {
    l_ReportObj = {};
    l_ReportArr = [];
    for (i = 0; i < l_DataArr.length; i++) {
      l_ReportObj[l_DataArr[i]["5"]] = l_DataArr[i]["6"];
      l_ReportArr.push({
        value: l_DataArr[i]["5"],
        label: l_DataArr[i]["5"] + " - " + l_DataArr[i]["6"],
        desc: l_DataArr[i]["5"] + " - " + l_DataArr[i]["6"],
      });
    }
    gAllObj["UserPrivileges"][pList] = {};
    gAllObj["UserPrivileges"][pList]["ReportList"] = JSON.parse(
      JSON.stringify(l_ReportArr)
    );
    gAllObj["UserPrivileges"][pList]["ReportKey"] = JSON.parse(
      JSON.stringify(l_ReportObj)
    );
    return;
  }
  if (pList == "GetTableRules") {
    l_TableObj = {};
    //fnSysLog("GetTableRules:l_DataArr="+JSON.stringify(l_DataArr));
    for (i = 0; i < l_DataArr.length; i++) {
      l_TableObj[l_DataArr[i]["2"]] = {
        KeyField: l_DataArr[i]["3"],
        ProcSQL: l_DataArr[i]["4"],
        ExecSeq: l_DataArr[i]["5"],
        ColorColumn: l_DataArr[i]["6"],
      };
    }
    gAllObj["UserPrivileges"][pList] = {};
    gAllObj["UserPrivileges"][pList]["TableRules"] = JSON.parse(
      JSON.stringify(l_TableObj)
    );
    //fnSysLog("GetTableRules:"+JSON.stringify(l_TableObj));
    return;
  }

  if (pList == "GetUserTable") {
    l_TableObj = {};
    for (i = 0; i < l_DataArr.length; i++) {
      l_TableObj[l_DataArr[i]["5"]] = l_DataArr[i]["7"];
    }
    gAllObj["UserPrivileges"][pList] = {};
    gAllObj["UserPrivileges"][pList]["TableList"] = JSON.parse(
      JSON.stringify(l_TableObj)
    );

    return;
  }
  if (pList == "GetTableTabs") {
    l_TableObj = {};
    //fnSysLog("GetTableTabs:l_DataArr="+JSON.stringify(l_DataArr));
    for (i = 0; i < l_DataArr.length; i++) {
      if (!l_TableObj.hasOwnProperty(l_DataArr[i]["5"])) {
        l_TableObj[l_DataArr[i]["5"]] = {};
      }
      l_myJson = {
        TabCode: l_DataArr[i]["19"],
        TabDesc: l_DataArr[i]["20"],
        TableName: l_DataArr[i]["21"],
        FlagEdit: l_DataArr[i]["22"],
        MyWhere: l_DataArr[i]["23"],
      };
      l_TableObj[l_DataArr[i]["5"]][l_DataArr[i]["18"]] = l_myJson;
    }
    gAllObj["UserPrivileges"][pList] = {};
    gAllObj["UserPrivileges"][pList]["TableList"] = JSON.parse(
      JSON.stringify(l_TableObj)
    );
    //fnSysLog("GetTableTabs:"+JSON.stringify(l_TableObj));
    return;
  }

  if (pList == "GetUserField") {
    l_TableObj = {};
    l_TableArr = {};
    l_FieldObj = {};
    l_FullObj = {};
    l_IndexObj = {};
    l_TableDefArr = {};
    l_Sorter = "string";
    l_hozAlign = "left";
    l_validator = "";
    l_headerFilter = "input";
    l_formatter = "";
    l_editor = "";
    l_editorParams = "";
    l_ObjStatus = {};
    if (gAllObj["UserPrivileges"].hasOwnProperty("GetMenuStatus")) {
      l_ObjStatus = JSON.parse(
        JSON.stringify(
          gAllObj["UserPrivileges"]["GetMenuStatus"]["MenuStatusTable"]
        )
      );
    }

    for (k = 1; k < l_FieldArr.length; k++) {
      l_FieldObj[l_FieldArr[k]["FieldName"]] = k;
    }
    gAllObj["UserPrivileges"][pList] = {};
    gAllObj["UserPrivileges"][pList]["FieldIndex"] = JSON.parse(
      JSON.stringify(l_FieldObj)
    );
    for (i = 0; i < l_DataArr.length; i++) {
      l_FieldTableCode = l_DataArr[i][l_FieldObj["TABLE_CODE"]];
      if (!l_TableObj.hasOwnProperty(l_FieldTableCode)) {
        l_TableArr[l_FieldTableCode] = [];
        l_TableObj[l_FieldTableCode] = {};
        l_FullObj[l_FieldTableCode] = {};
        l_IndexObj[l_FieldTableCode] = {};
        l_TableDefArr[l_FieldTableCode] = [];
        l_TempJsonObj = {
          formatter: "rowSelection",
          titleFormatter: "rowSelection",
          hozAlign: "center",
          headerSort: false,
          cellClick: fnCheckCellClick,
          cellContext: fnCheckCellDblClick,
        };
        l_TableDefArr[l_FieldTableCode].push(l_TempJsonObj);
      }
      //fnSysLog("l_FieldTableCode:"+l_FieldTableCode);
      //fnSysLog("FIELD_CODE:"+l_DataArr[i][l_FieldObj["FIELD_CODE"]]);
      l_TableArr[l_FieldTableCode].push(l_DataArr[i][l_FieldObj["FIELD_CODE"]]);
      l_TableObj[l_FieldTableCode][l_DataArr[i][l_FieldObj["SEQ"]]] =
        l_DataArr[i][l_FieldObj["FIELD_CODE"]];
      l_IndexObj[l_FieldTableCode][l_DataArr[i][l_FieldObj["FIELD_CODE"]]] =
        l_DataArr[i][l_FieldObj["SEQ"]];
      l_FullObj[l_FieldTableCode][l_DataArr[i][l_FieldObj["SEQ"]]] =
        l_DataArr[i];
      l_TempJsonObj = {};
      l_Sorter = "string";
      l_hozAlign = "left";
      l_validator = "";
      l_headerFilter = "input";
      l_formatter = "";
      l_editor = "input";
      l_editorParams = {};
      l_editorLovObj = {};
      l_editorLovObjTbl = {};
      l_editorLovObjFld = {};
      l_editorLovTbl = l_DataArr[i][l_FieldObj["LOV_TABLE"]];
      l_editorLovFld = l_DataArr[i][l_FieldObj["LOV_FIELD"]];
      l_editorTempJson = {};

      if (l_DataArr[i][l_FieldObj["DATA_TYPE"]].indexOf("NUM") >= 0) {
        l_Sorter = "number";
        l_hozAlign = "right";

        if (
          l_DataArr[i][l_FieldObj["MYDECIMAL"]] != "0" &&
          l_DataArr[i][l_FieldObj["MYDECIMAL"]] != "" &&
          l_DataArr[i][l_FieldObj["MYDECIMAL"]] != null
        ) {
          l_formatter = "money";
        }
      }
      if (l_DataArr[i][l_FieldObj["DATA_TYPE"]].indexOf("DATE") >= 0) {
        l_Sorter = "date";
        l_hozAlign = "center";
      }
      if (l_editorLovTbl != "") {
        l_editorLovObj = {};
        if (gAllObj["UserPrivileges"].hasOwnProperty("GetUserCode")) {
          l_editorLovObj = JSON.parse(
            JSON.stringify(
              gAllObj["UserPrivileges"]["GetUserCode"]["TableIndex"]
            )
          );
        }

        fnSysLog("l_editorLovObj:" + JSON.stringify(l_editorLovObj));
        fnSysLog("l_editorLovTbl:" + l_editorLovTbl);
        fnSysLog("l_editorLovFld:" + l_editorLovFld);
        if (l_editorLovObj.hasOwnProperty(l_editorLovTbl)) {
          l_editorLovObjTbl = l_editorLovObj[l_editorLovTbl];
          if (l_editorLovObjTbl.hasOwnProperty(l_editorLovFld)) {
            l_editorLovObjFld = l_editorLovObjTbl[l_editorLovFld];
            fnSysLog("l_editorLovObjFld:" + JSON.stringify(l_editorLovObjFld));
            l_editorParams = {};
            for (var l_key in l_editorLovObjFld) {
              fnSysLog("l_key:" + l_key);
              if (l_editorLovObjFld.hasOwnProperty(l_key)) {
                l_editor = "select";
                l_editorParams[l_key] = l_editorLovObjFld[l_key]["LOV_DESC"];
              }
            }
          }
        }
      }
      if (
        l_ObjStatus.hasOwnProperty(l_FieldTableCode) &&
        l_DataArr[i][l_FieldObj["SEQ"]] == "1"
      ) {
        l_StatusArr = l_ObjStatus[l_FieldTableCode];
        l_editor = "select";
        for (k = 0; k < l_StatusArr.length; k++) {
          l_editorParams[l_StatusArr[k]["StatusCode"]] =
            l_StatusArr[k]["StatusDesc"];
        }
      }
      //fnSysLog("l_editorParams:"+JSON.stringify(l_editorParams));
      l_TempJsonObj = {
        field: l_DataArr[i][l_FieldObj["SEQ"]],
        sorter: l_Sorter,
        title: l_DataArr[i][l_FieldObj["FIELD_DESC"]],
        hozAlign: l_hozAlign,
        headerFilter: l_headerFilter,
        validator: l_validator,
        editor: l_editor,
        cellContext: fnCheckCellDblClick,
      };
      if (l_formatter != "") {
        l_TempJsonObj["formatter"] = l_formatter;
      }
      if (l_editor == "select") {
        l_TempJsonObj["editor"] = l_editor;
        l_TempJsonObj["validator"] = "required";
        /*l_TempJsonObj["formatter"]=fnFormatDataSource;*/
        l_TempJsonObj["editorParams"] = { values: l_editorParams };
      }
      l_TableDefArr[l_FieldTableCode].push(l_TempJsonObj);
    }

    //fnSysLog("l_TableDefArr:"+JSON.stringify(l_TableDefArr));
    gAllObj["UserPrivileges"][pList]["TableField"] = JSON.parse(
      JSON.stringify(l_TableObj)
    );
    gAllObj["UserPrivileges"][pList]["TableFull"] = JSON.parse(
      JSON.stringify(l_FullObj)
    );
    gAllObj["UserPrivileges"][pList]["TableIndex"] = JSON.parse(
      JSON.stringify(l_IndexObj)
    );
    gAllObj["UserPrivileges"][pList]["TableDefArray"] = JSON.parse(
      JSON.stringify(l_TableDefArr)
    );
    gAllObj["UserPrivileges"][pList]["TableFieldArray"] = JSON.parse(
      JSON.stringify(l_TableArr)
    );
    return;
  }
  if (pList == "GetUserCode") {
    l_TableObj = {};
    l_FieldObj = {};
    l_FullObj = {};
    l_IndexObj = {};
    for (k = 1; k < l_FieldArr.length; k++) {
      l_FieldObj[l_FieldArr[k]["FieldName"]] = k;
    }
    gAllObj["UserPrivileges"][pList] = {};
    gAllObj["UserPrivileges"][pList]["FieldIndex"] = JSON.parse(
      JSON.stringify(l_FieldObj)
    );
    for (i = 0; i < l_DataArr.length; i++) {
      l_DataSource = l_DataArr[i][l_FieldObj["DATA_SOURCE"]];
      l_PurposeCode = l_DataArr[i][l_FieldObj["PURPOSE_CODE"]];
      if (!l_TableObj.hasOwnProperty(l_DataSource)) {
        l_TableObj[l_DataSource] = {};
        l_FullObj[l_DataSource] = {};
        l_IndexObj[l_DataSource] = {};
      }
      if (!l_TableObj[l_DataSource].hasOwnProperty(l_PurposeCode)) {
        l_TableObj[l_DataSource][l_PurposeCode] = {};
        l_FullObj[l_DataSource][l_PurposeCode] = {};
        l_IndexObj[l_DataSource][l_PurposeCode] = {};
      }
      l_TableObj[l_DataSource][l_PurposeCode][
        l_DataArr[i][l_FieldObj["LOV_SEQ"]]
      ] = l_DataArr[i][l_FieldObj["LOV_CODE"]];
      l_IndexObj[l_DataSource][l_PurposeCode][
        l_DataArr[i][l_FieldObj["LOV_CODE"]]
      ] = {
        LOV_SEQ: l_DataArr[i][l_FieldObj["LOV_SEQ"]],
        LOV_DESC: l_DataArr[i][l_FieldObj["LOV_DESC"]],
        MYCOLOR: l_DataArr[i][l_FieldObj["MYCOLOR"]],
        MYBACKGROUND: l_DataArr[i][l_FieldObj["MYBACKGROUND"]],
        MYTOOLTIP: l_DataArr[i][l_FieldObj["MYTOOLTIP"]],
      };
      l_FullObj[l_DataSource][l_PurposeCode][
        l_DataArr[i][l_FieldObj["LOV_SEQ"]]
      ] = l_DataArr[i];
    }

    gAllObj["UserPrivileges"][pList]["TableField"] = JSON.parse(
      JSON.stringify(l_TableObj)
    );
    gAllObj["UserPrivileges"][pList]["TableFull"] = JSON.parse(
      JSON.stringify(l_FullObj)
    );
    gAllObj["UserPrivileges"][pList]["TableIndex"] = JSON.parse(
      JSON.stringify(l_IndexObj)
    );
    return;
  }
  if (pList == "GetUserMenu") {
    l_MenuArr = [];
    l_Menu = {};
    l_SubMenu = {};
    l_Nodes = [];
    l_MenuTables = {};
    l_FieldObj = {};
    for (k = 1; k < l_FieldArr.length; k++) {
      l_FieldObj[l_FieldArr[k]["FieldName"]] = k;
    }
    gAllObj["UserPrivileges"][pList] = {};
    gAllObj["UserPrivileges"][pList]["FieldIndex"] = JSON.parse(
      JSON.stringify(l_FieldObj)
    );
    gAllObj["UserPrivileges"][pList]["OrgArr"] = JSON.parse(
      JSON.stringify(l_DataArr)
    );
    for (i = 0; i < l_DataArr.length; i++) {
      if (l_DataArr[i]["10"] != null) {
        l_MenuTables[l_DataArr[i]["5"]] = {
          MyTable: l_DataArr[i]["10"],
          MyView: l_DataArr[i]["11"],
        };
      }
      if (l_DataArr[i]["6"] == null) {
        if (i > 0 || l_DataArr.length <= 2) {
          l_Menu["nodes"] = JSON.parse(JSON.stringify(l_Nodes));
          l_MenuArr.push(JSON.parse(JSON.stringify(l_Menu)));
        }
        l_Menu = {
          text: l_DataArr[i]["9"],
          icon: "fa " + l_DataArr[i]["13"],
          class: l_DataArr[i]["5"] + " clsMenuParent001",
        };
        l_Nodes = [];
      } else {
        l_SubMenu = {
          text: l_DataArr[i]["9"],
          icon: "fa " + l_DataArr[i]["13"],
          class: l_DataArr[i]["5"],
        };
        l_Nodes.push(JSON.parse(JSON.stringify(l_SubMenu)));
      }
    }
    if (i > 0) {
      l_Menu["nodes"] = JSON.parse(JSON.stringify(l_Nodes));
      l_MenuArr.push(JSON.parse(JSON.stringify(l_Menu)));
    }

    gAllObj["UserPrivileges"][pList]["MenuOrg"] = JSON.parse(
      JSON.stringify(l_DataArr)
    );
    gAllObj["UserPrivileges"][pList]["MenuArr"] = JSON.parse(
      JSON.stringify(l_MenuArr)
    );

    gAllObj["UserPrivileges"][pList]["MenuTable"] = JSON.parse(
      JSON.stringify(l_MenuTables)
    );

    gAllArr["SideMenuJsonText"] = gAllObj["UserPrivileges"][pList]["MenuArr"];
    $("#divTreeMenu").bstreeview({
      data: JSON.stringify(gAllArr["SideMenuJsonText"]),
      indent: 2,
      // lync add fix open new tab
      openNodeLinkOnNewTab: true,
      // end lync
    });
    changeTagDivToA();
    for (i = 0; i < l_DataArr.length; i++) {
      if (l_DataArr[i]["6"] != null) {
        $(".bstreeview").on("click", "." + l_DataArr[i]["5"], function () {
          var classList = $(this).attr("class").split(/\s+/);
          $.each(classList, function (index, item) {
            if (item != "list-group-item" && item != "clsMenuParent001") {
              fnMenuClick(item);
            }
          });
        });
      }
    }
    return;
  }
}

//=== HaiTT: DynamicLOV~AutoScanExternalTables~20260721:BEGIN ===
function fnBuildDynamicLovQueries() {
    var STATIC_CODE_TABLE = "PARTB_STATIC_ALLCODES"; // bảng tĩnh đã có sẵn
    var lovMap = {};  // { "DICT_SYSTEM001": "SYSTEM_CODE", "TBL_XYZ": "CODE_COL", ... }

    // Scan toàn bộ GetUserField TableFull để lấy LOV_TABLE/LOV_FIELD ngoài static
    var allTableFull = gAllObj["UserPrivileges"]["GetUserField"]["TableFull"];
    var lovFieldIdx  = gAllObj["UserPrivileges"]["GetUserField"]["FieldIndex"];

    for (var tbl in allTableFull) {
        for (var seq in allTableFull[tbl]) {
            var row      = allTableFull[tbl][seq];
            var lovTable = row[lovFieldIdx["LOV_TABLE"]];
            var lovField = row[lovFieldIdx["LOV_FIELD"]];
            var lovLabel = row[lovFieldIdx["LOV_LABEL"]]; // cột label (nếu có) hoặc dùng LOV_FIELD_LABEL            

            if (lovTable && lovTable.trim() !== ""
                && lovTable !== STATIC_CODE_TABLE
                && !lovMap.hasOwnProperty(lovTable)) {                  
                lovMap[lovTable] = {
                    keyCol:   lovField,   // cột KEY   (col[0] khi select)
                    labelCol: lovLabel || lovField  // cột LABEL (col[1] khi select)
                };
            }
        }
    }
    return lovMap;
}
//===HaiTT: DynamicLOV~AutoScanExternalTables~20260721: END ===

function fnBuildUserPrivileges002(pList) {
  //fnSysLog(
  //  "SpecialData[" +
  //    pList +
  //    "]:" +
  //    JSON.stringify(gAllObj["SpecialData"][pList])
  //);
  l_DataArr = gAllObj["SpecialData"][pList]["Data"][0]["Data"];
  l_FieldArr = gAllObj["SpecialData"][pList]["Data"][0]["FieldList"];
  //fnSysLog("l_DataArr:" + JSON.stringify(l_DataArr));
  //fnSysLog("l_FieldArr:" + JSON.stringify(l_FieldArr));
  l_FieldObj = {};
  for (k = 1; k < l_FieldArr.length; k++) {
    l_FieldObj[l_FieldArr[k]["FieldName"]] = k + "";
  }

  if (pList == "GetMenuMatrix") {
    //fnSysLog("GetMenuMatrix:"+JSON.stringify(l_DataArr));
    l_ReportObj = {};
    l_ReportArr = [];
    l_TableObj = {};
    l_TableArr = [];
    l_PurposeObj = {};
    l_MenuCodePrev = "";
    l_TableCodePrev = "";
    for (i = 0; i < l_DataArr.length; i++) {
      l_MenuCode = l_DataArr[i][l_FieldObj["MENU_CODE"]];
      l_TableCode = l_DataArr[i][l_FieldObj["TABLE_IN"]];
      l_ViewCode = l_DataArr[i][l_FieldObj["MXW_VIEW"]];
      l_PurposeCode = l_DataArr[i][l_FieldObj["PURPOSE_CODE"]];
      l_PurposeDesc = l_DataArr[i][l_FieldObj["PURPOSE_DESC"]];
      if (!l_ReportObj.hasOwnProperty(l_MenuCode)) {
        l_ReportObj[l_MenuCode] = [];
      }
      if (!l_PurposeObj.hasOwnProperty(l_PurposeCode)) {
        l_PurposeObj[l_PurposeCode] = {};
      }
      if (!l_TableObj.hasOwnProperty(l_TableCode)) {
        l_TableObj[l_TableCode] = {};
      }
      l_ReportObj[l_MenuCode].push({
        TableCode: l_TableCode,
        PurposeCode: l_PurposeCode,
        PurposeDesc: l_PurposeDesc,
        ViewCode: l_ViewCode,
      });
      l_TableObj[l_TableCode] = {
        MenuCode: l_MenuCode,
        PurposeCode: l_PurposeCode,
        PurposeDesc: l_PurposeDesc,
        ViewCode: l_ViewCode,
      };
      l_PurposeObj[l_PurposeCode] = {
        TableCode: l_TableCode,
        MenuCode: l_MenuCode,
        PurposeDesc: l_PurposeDesc,
        ViewCode: l_ViewCode,
      };

      l_MenuCodePrev = l_MenuCode;
      l_TableCodePrev = l_TableCode;
    }
    gAllObj["UserPrivileges"][pList] = {};
    gAllObj["UserPrivileges"][pList]["MatrixMenuItem"] = JSON.parse(
      JSON.stringify(l_ReportObj)
    );
    gAllObj["UserPrivileges"][pList]["MatrixTable"] = JSON.parse(
      JSON.stringify(l_TableObj)
    );
    gAllObj["UserPrivileges"][pList]["MatrixPurpose"] = JSON.parse(
      JSON.stringify(l_PurposeObj)
    );
    //fnSysLog("GetMenuMatrix:AFTER="+JSON.stringify(gAllObj["UserPrivileges"][pList]));
    return;
  }

  //TuanBA3~20221216~GetRolePrivileges~BEGIN
  if (pList == "GetRolePrivileges") {
    l_RolePrivilegesObj = {};
    for (i = 0; i < l_DataArr.length; i++) {
      l_RolePrivilegesObj[l_DataArr[i]["5"]] = l_DataArr[i];
    }
    gAllObj["UserPrivileges"][pList] = {};
    gAllObj["UserPrivileges"][pList] = l_RolePrivilegesObj;
    //fnSysLog(
    //  "GetRolePrivileges:" + JSON.stringify(gAllObj["UserPrivileges"][pList])
    //);
    return;
  }
  //TuanBA3~20221216~GetRolePrivileges~END
  
  //TuanBA~VNPT~AddColumnTrigger~20251211~BEGIN
  if (pList == "GetColumnTrigger") {
    const result = {};
    
    l_DataArr.forEach(row => {
      const menuCode = row[l_FieldObj.MENU_CODE];
      const tableCode = row[l_FieldObj.TABLE_CODE];
      const columnCode = row[l_FieldObj.COLUMN_CODE];
      const columnValue = row[l_FieldObj.COLUMN_VALUE];
      const triggerColumnCode = row[l_FieldObj.TRIGGER_COLUMN_CODE];
      const triggerColumnRequired = row[l_FieldObj.TRIGGER_COLUMN_REQUIRED];
      const triggerColumnAutofillValue = row[l_FieldObj.TRIGGER_COLUMN_AUTOFILL_VALUE];
	  //TuanBA~VNPT~AddClearValue~20251211~BEGIN
	  const triggerColumnClear = row[l_FieldObj.TRIGGER_COLUMN_CLEAR];
	  //TuanBA~VNPT~AddClearValue~20251211~END
      
      // Split trigger columns if exists
      const triggerColumns = triggerColumnCode ? triggerColumnCode.split(',') : [];
      
      // Initialize structure
      if (!result[menuCode]) {
        result[menuCode] = {};
      }
      if (!result[menuCode][tableCode]) {
        result[menuCode][tableCode] = {};
      }
      if (!result[menuCode][tableCode][columnCode]) {
        result[menuCode][tableCode][columnCode] = {};
      }
      if (!result[menuCode][tableCode][columnCode][columnValue]) {
        result[menuCode][tableCode][columnCode][columnValue] = {
          TriggerColumnCode: [],
          TriggerColumnCodeRequired: [],
          TriggerAutofill: {}
        };
      }
      
      const target = result[menuCode][tableCode][columnCode][columnValue];
      
      // Add trigger columns
      triggerColumns.forEach(col => {
        const trimmedCol = col.trim();
        
        if (triggerColumnRequired === "Y") {
          // Add to required if applicable
          if (trimmedCol && !target.TriggerColumnCodeRequired.includes(trimmedCol)) {
            target.TriggerColumnCodeRequired.push(trimmedCol);
          }
        } else {
          // Add to non-required trigger columns
          if (trimmedCol && !target.TriggerColumnCode.includes(trimmedCol)) {
            target.TriggerColumnCode.push(trimmedCol);
          }
        }
        
        // Add autofill value if exists
        if (triggerColumnAutofillValue !== null && trimmedCol) {
          target.TriggerAutofill[trimmedCol] = triggerColumnAutofillValue;
        }
		
		//TuanBA~VNPT~AddClearValue~20251211~BEGIN
		if (triggerColumnClear === "Y" && trimmedCol) {
			console.log(trimmedCol);
            target.TriggerAutofill[trimmedCol] = "";
        }
		//TuanBA~VNPT~AddClearValue~20251211~END
      });
    });
    gAllObj["UserPrivileges"][pList] = {};
    gAllObj["UserPrivileges"][pList] = result;
    gAllObj["ColumnTriggerMenu"] = Object.keys(result);
    return;
  }
  //TuanBA~VNPT~AddColumnTrigger~20251211~END

  if (pList == "GetMenuStatus") {
    //fnSysLog("GetMenuStatus:" + JSON.stringify(l_DataArr));
    l_ReportObj = {};
    l_ReportArr = [];
    l_TableObj = {};
    l_TableArr = [];
    l_MenuCodePrev = "";
    l_TableCodePrev = "";
    for (i = 0; i < l_DataArr.length; i++) {
      l_MenuCode = l_DataArr[i][l_FieldObj["MENUCODE"]];
      l_TableCode = l_DataArr[i][l_FieldObj["TABLE_NAME"]];
      l_Color = l_DataArr[i][l_FieldObj["MYCOLOR"]];
      l_StatusCode = l_DataArr[i][l_FieldObj["MYSTATUS"]];
      l_StatusDesc = l_DataArr[i][l_FieldObj["LOV_DESC"]];
      if (!l_ReportObj.hasOwnProperty(l_MenuCode)) {
        l_ReportObj[l_MenuCode] = [];
      }
      if (!l_TableObj.hasOwnProperty(l_TableCode)) {
        l_TableObj[l_TableCode] = [];
      }
      l_ReportObj[l_MenuCode].push({
        TableCode: l_TableCode,
        Color: l_Color,
        StatusCode: l_StatusCode,
        StatusDesc: l_StatusDesc,
      });
      l_TableObj[l_TableCode].push({
        MenuCode: l_MenuCode,
        Color: l_Color,
        StatusCode: l_StatusCode,
        StatusDesc: l_StatusDesc,
      });

      l_MenuCodePrev = l_MenuCode;
      l_TableCodePrev = l_TableCode;
    }
    gAllObj["UserPrivileges"][pList] = {};
    gAllObj["UserPrivileges"][pList]["MenuStatusItem"] = JSON.parse(
      JSON.stringify(l_ReportObj)
    );
    gAllObj["UserPrivileges"][pList]["MenuStatusTable"] = JSON.parse(
      JSON.stringify(l_TableObj)
    );
    return;
  }
  if (pList == "GetWorkflowMeta") {
    //fnSysLog("GetWorkflowMeta:" + JSON.stringify(l_DataArr));
    l_ReportObj = {};
    l_ReportArr = [];
    l_TableObj = {};
    l_TableArr = [];
    l_MenuCodePrev = "";
    l_TableCodePrev = "";
    for (i = 0; i < l_DataArr.length; i++) {
      l_ColumnCode = l_DataArr[i][l_FieldObj["FIELD_CODE"]];
      l_ColumnDesc = l_DataArr[i][l_FieldObj["FIELD_DESC"]];

      if (!l_ReportObj.hasOwnProperty(l_ColumnCode)) {
        l_ReportObj[l_ColumnCode] = { ColumnDesc: l_ColumnDesc };
      }
      l_ReportArr.push({ ColumnCode: l_ColumnCode, ColumnDesc: l_ColumnDesc });
    }
    //fnSysLog("l_ReportObj:"+JSON.stringify(l_ReportObj));
    //fnSysLog("l_ReportArr:"+JSON.stringify(l_ReportArr));
    gAllObj["UserPrivileges"][pList] = {};
    gAllObj["UserPrivileges"][pList]["WorkflowObj"] = JSON.parse(
      JSON.stringify(l_ReportObj)
    );
    gAllObj["UserPrivileges"][pList]["WorkflowArray"] = JSON.parse(
      JSON.stringify(l_ReportArr)
    );
    return;
  }

  if (pList == "GetReport") {
    l_ReportObj = {};
    l_ReportArr = [];
    for (i = 0; i < l_DataArr.length; i++) {
      l_ReportObj[l_DataArr[i][l_FieldObj["REPORT_CODE"]]] =
        l_DataArr[i][l_FieldObj["REPORT_DESC"]];
      l_ReportArr.push({
        value: l_DataArr[i][l_FieldObj["REPORT_CODE"]],
        label:
          l_DataArr[i][l_FieldObj["REPORT_CODE"]] +
          " - " +
          l_DataArr[i][l_FieldObj["REPORT_DESC"]],
        desc:
          l_DataArr[i][l_FieldObj["REPORT_CODE"]] +
          " - " +
          l_DataArr[i][l_FieldObj["REPORT_DESC"]],
      });
    }
    gAllObj["UserPrivileges"][pList] = {};
    gAllObj["UserPrivileges"][pList]["ReportList"] = JSON.parse(
      JSON.stringify(l_ReportArr)
    );
    gAllObj["UserPrivileges"][pList]["ReportKey"] = JSON.parse(
      JSON.stringify(l_ReportObj)
    );
    return;
  }
  if (pList == "GetTableRules") {
    l_TableObj = {};
    //fnSysLog("GetTableRules:l_DataArr=" + JSON.stringify(l_DataArr));
    for (i = 0; i < l_DataArr.length; i++) {
      l_TableObj[l_DataArr[i][l_FieldObj["TABLE_CODE"]]] = {
        KeyField: l_DataArr[i][l_FieldObj["KEY_FIELD"]],
        ProcSQL: l_DataArr[i][l_FieldObj["PROC_SQL"]],
        ExecSeq: l_DataArr[i][l_FieldObj["EXEC_SEQ"]],
        ColorColumn: l_DataArr[i][l_FieldObj["COLORCOLUMN"]],
      };
    }
    gAllObj["UserPrivileges"][pList] = {};
    gAllObj["UserPrivileges"][pList]["TableRules"] = JSON.parse(
      JSON.stringify(l_TableObj)
    );
    //fnSysLog("GetTableRules:" + JSON.stringify(l_TableObj));
    return;
  }

  if (pList == "GetUserTable") {
    l_TableObj = {};
    for (i = 0; i < l_DataArr.length; i++) {
      l_TableObj[l_DataArr[i][l_FieldObj["TABLE_CODE"]]] =
        l_DataArr[i][l_FieldObj["TABLE_DESC_VN"]];
    }
    gAllObj["UserPrivileges"][pList] = {};
    gAllObj["UserPrivileges"][pList]["TableList"] = JSON.parse(
      JSON.stringify(l_TableObj)
    );

    return;
  }
  if (pList == "GetTableTabs") {
    l_TableObj = {};
    //fnSysLog("GetTableTabs:l_DataArr=" + JSON.stringify(l_DataArr));
    for (i = 0; i < l_DataArr.length; i++) {
      if (!l_TableObj.hasOwnProperty(l_DataArr[i][l_FieldObj["MENU_CODE"]])) {
        l_TableObj[l_DataArr[i][l_FieldObj["MENU_CODE"]]] = {};
      }
      l_myJson = {
        TabCode: l_DataArr[i][l_FieldObj["TABCODE"]],
        TabDesc: l_DataArr[i][l_FieldObj["TABDESC"]],
        TableName: l_DataArr[i][l_FieldObj["TABLE_NAME"]],
        FlagEdit: l_DataArr[i][l_FieldObj["FLAG_EDIT"]],
        MyWhere: l_DataArr[i][l_FieldObj["SPECIAL_CONDITION"]],
      };
      l_TableObj[l_DataArr[i]["4"]][l_DataArr[i]["17"]] = l_myJson;
    }
    gAllObj["UserPrivileges"][pList] = {};
    gAllObj["UserPrivileges"][pList]["TableList"] = JSON.parse(
      JSON.stringify(l_TableObj)
    );
    //fnSysLog("GetTableTabs:"+JSON.stringify(l_TableObj));
    return;
  }

  if (pList == "GetUserField") {
    l_TableObj = {};
    l_TableArr = {};
    l_FieldObj = {};
    l_FullObj = {};
    l_IndexObj = {};
    l_TableDefArr = {};
    l_Sorter = "string";
    l_hozAlign = "left";
    l_validator = "";
    l_headerFilter = "input";
	
	// NGUYENLT~PII autocomplete 
    // l_formatterParams = {};
    l_headerFilterParams = {};
    // NGUYENLT~PII autocomplete
    l_formatter = "";
    l_editor = "";
    l_editorParams = "";
    l_ObjStatus = {};
    if (gAllObj["UserPrivileges"].hasOwnProperty("GetMenuStatus")) {
      l_ObjStatus = JSON.parse(
        JSON.stringify(
          gAllObj["UserPrivileges"]["GetMenuStatus"]["MenuStatusTable"]
        )
      );
    }
    //fnSysLog("GetUserField:" + 1);
    for (k = 1; k < l_FieldArr.length; k++) {
      l_FieldObj[l_FieldArr[k]["FieldName"]] = k;
    }
    //fnSysLog("GetUserField:" + 2);
    gAllObj["UserPrivileges"][pList] = {};
    gAllObj["UserPrivileges"][pList]["FieldIndex"] = JSON.parse(
      JSON.stringify(l_FieldObj)
    );
    //fnSysLog("GetUserField:l_FieldObj=" + JSON.stringify(l_FieldObj));
    for (i = 0; i < l_DataArr.length; i++) {
      //fnSysLog("GetUserField:i=" + i);
      l_FieldTableCode = l_DataArr[i][l_FieldObj["TABLE_CODE"]];
      //fnSysLog(
      //  "l_FieldTableCode check:" + l_DataArr[i][l_FieldObj["TABLE_CODE"]]
      //);
      //check tunght
      // if (l_DataArr[i][l_FieldObj["TABLE_CODE"]] === "DQ_BUSINESS_RULE")
      // {
      // fnSysLog("lov table check:"+l_DataArr[i][l_FieldObj["LOV_TABLE"]]);

      // }

      if (!l_TableObj.hasOwnProperty(l_FieldTableCode)) {
        l_TableArr[l_FieldTableCode] = [];
        l_TableObj[l_FieldTableCode] = {};
        l_FullObj[l_FieldTableCode] = {};
        l_IndexObj[l_FieldTableCode] = {};
        l_TableDefArr[l_FieldTableCode] = [];
        l_TempJsonObj = {
          formatter: "rowSelection",
          titleFormatter: "rowSelection",
          hozAlign: "center",
          headerSort: false,
          cellClick: fnCheckCellClick,
          cellContext: fnCheckCellDblClick,
        };
        l_TableDefArr[l_FieldTableCode].push(l_TempJsonObj);
      }
      //fnSysLog("l_FieldTableCode:" + l_FieldTableCode);
      //fnSysLog("FIELD_CODE:" + l_DataArr[i][l_FieldObj["FIELD_CODE"]]);
      l_TableArr[l_FieldTableCode].push(l_DataArr[i][l_FieldObj["FIELD_CODE"]]);
      l_TableObj[l_FieldTableCode][l_DataArr[i][l_FieldObj["SEQ"]]] =
        l_DataArr[i][l_FieldObj["FIELD_CODE"]];
      l_IndexObj[l_FieldTableCode][l_DataArr[i][l_FieldObj["FIELD_CODE"]]] =
        l_DataArr[i][l_FieldObj["SEQ"]];
      l_FullObj[l_FieldTableCode][l_DataArr[i][l_FieldObj["SEQ"]]] =
        l_DataArr[i];
      l_TempJsonObj = {};
      l_Sorter = "string";
      l_hozAlign = "left";
      l_validator = "";
      l_headerFilter = "input";
	  // NGUYENLT~PII autocomplete 
      // l_formatterParams = {};
      l_headerFilterParams = {};
      // NGUYENLT~PII autocomplete 
      l_formatter = "";
      l_editor = "input";
      l_editorParams = {};
      l_editorLovObj = {};
      l_editorLovObjTbl = {};
      l_editorLovObjFld = {};
      l_editorLovTbl = l_DataArr[i][l_FieldObj["LOV_TABLE"]];
      l_editorLovFld = l_DataArr[i][l_FieldObj["LOV_FIELD"]];
      l_editorTempJson = {};
      //fnSysLog("GetUserField:l_editorLovTbl=" + JSON.stringify(l_editorLovTbl));
      if (l_DataArr[i][l_FieldObj["DATA_TYPE"]].indexOf("NUM") >= 0) {
        l_Sorter = "number";
        l_hozAlign = "right";

        if (
          l_DataArr[i][l_FieldObj["MYDECIMAL"]] != "0" &&
          l_DataArr[i][l_FieldObj["MYDECIMAL"]] != "" &&
          l_DataArr[i][l_FieldObj["MYDECIMAL"]] != null
        ) {
          l_formatter = "money";
        }
      }
      if (l_DataArr[i][l_FieldObj["DATA_TYPE"]].indexOf("DATE") >= 0) {
        l_Sorter = "date";
        l_hozAlign = "center";
      }
      // NGUYENLT~PII autocomplete start
		if (l_editorLovTbl != "" && l_editorLovTbl != null) {
		  //fnSysLog(l_editorLovTbl);
		  l_editorLovObj = JSON.parse(JSON.stringify(gAllObj["UserPrivileges"]["GetUserCode"]["TableIndex"]));
		  if (l_editorLovObj.hasOwnProperty(l_editorLovTbl)) {
			l_editorLovObjTbl = l_editorLovObj[l_editorLovTbl];
			if (l_editorLovObjTbl.hasOwnProperty(l_editorLovFld)) {
			  l_editorLovObjFld = l_editorLovObjTbl[l_editorLovFld];
			  l_editorParams = {};
			  //TuanBA~VNPT~ChangeToPartialFilter~20251015~BEGIN
			  //l_headerFilterParams = {values:{}, allowEmpty:true,listOnEmpty:true, freetext:true,clearable: true};
			  l_headerFilterParams = {values:{}, allowEmpty:true,listOnEmpty:true, freetext:true,clearable: false};
			  //TuanBA~VNPT~ChangeToPartialFilter~20251015~END
			  for (var l_key in l_editorLovObjFld) {
				if (l_editorLovObjFld.hasOwnProperty(l_key)) {
				  l_editor = "select";
				  l_editorParams[l_key] = l_editorLovObjFld[l_key]["LOV_DESC"];
				  l_headerFilter = "autocomplete";
				  l_formatter = "lookup";
				// l_formatterParams[l_key] = l_editorLovObjFld[l_key]["LOV_DESC"];
				  l_headerFilterParams["values"][l_key] = l_editorLovObjFld[l_key]["LOV_DESC"];
				}
			  }
			}
		  }
		}
        
      // NGUYENLT~PII autocomplete END
      if (
        l_ObjStatus.hasOwnProperty(l_FieldTableCode) &&
        l_DataArr[i][l_FieldObj["SEQ"]] == "1"
      ) {
        l_StatusArr = l_ObjStatus[l_FieldTableCode];
        l_editor = "select";
         // NGUYENLT~PII autocomplete START
          l_headerFilter = "autocomplete";
          l_formatter = "lookup";
		  //TuanBA~VNPT~ChangeToPartialFilter~20251015~BEGIN
          //l_headerFilterParams = {values:{}, allowEmpty:true,listOnEmpty:true,freetext:true,clearable: true};
          l_headerFilterParams = {values:{}, allowEmpty:true,listOnEmpty:true,freetext:true,clearable: false};
		  //TuanBA~VNPT~ChangeToPartialFilter~20251015~END
          // NGUYENLT~PII autocomplete END
          for (k=0;k<l_StatusArr.length;k++)
          {
            l_editorParams[l_StatusArr[k]["StatusCode"]]=l_StatusArr[k]["StatusDesc"];
            // NGUYENLT~PII autocomplete START
            // l_formatterParams[l_StatusArr[k]["StatusCode"]] = l_StatusArr[k]["StatusDesc"];
              l_headerFilterParams["values"][l_StatusArr[k]["StatusCode"]] = l_StatusArr[k]["StatusDesc"];
            // NGUYENLT~PII autocomplete END
          }
      }
      //fnSysLog("l_editorParams:"+JSON.stringify(l_editorParams));
      l_TempJsonObj = {
        field: l_DataArr[i][l_FieldObj["SEQ"]],
        sorter: l_Sorter,
        title: l_DataArr[i][l_FieldObj["FIELD_DESC"]],
        hozAlign: l_hozAlign,
        headerFilter: l_headerFilter,
		// NGUYENLT~PII autocomplete START
        headerFilterParams:l_headerFilterParams,
        // NGUYENLT~PII autocomplete END
        validator: l_validator,
        editor: l_editor,
        cellContext: fnCheckCellDblClick,
      };
      if (l_formatter != "") {
        l_TempJsonObj["formatter"] = l_formatter;
      }
      if (l_editor == "select") {
        l_TempJsonObj["editor"] = l_editor;
        l_TempJsonObj["validator"] = "required";
        /*l_TempJsonObj["formatter"]=fnFormatDataSource;*/
        l_TempJsonObj["editorParams"] = { values: l_editorParams };
      }
      l_TableDefArr[l_FieldTableCode].push(l_TempJsonObj);
    }

    //fnSysLog("GetUserField:"+3);
    //fnSysLog("l_TableDefArr:"+JSON.stringify(l_TableDefArr));
    gAllObj["UserPrivileges"][pList]["TableField"] = JSON.parse(
      JSON.stringify(l_TableObj)
    );
    gAllObj["UserPrivileges"][pList]["TableFull"] = JSON.parse(
      JSON.stringify(l_FullObj)
    );
    gAllObj["UserPrivileges"][pList]["TableIndex"] = JSON.parse(
      JSON.stringify(l_IndexObj)
    );
    gAllObj["UserPrivileges"][pList]["TableDefArray"] = JSON.parse(
      JSON.stringify(l_TableDefArr)
    );
    gAllObj["UserPrivileges"][pList]["TableFieldArray"] = JSON.parse(
      JSON.stringify(l_TableArr)
    );
    //fnSysLog("GetUserField:"+4);
    return;
  }
  if (pList == "GetUserCode") {
    l_TableObj = {};
    l_FieldObj = {};
    l_FullObj = {};
    l_IndexObj = {};
    for (k = 1; k < l_FieldArr.length; k++) {
      l_FieldObj[l_FieldArr[k]["FieldName"]] = k;
    }
    gAllObj["UserPrivileges"][pList] = {};
    gAllObj["UserPrivileges"][pList]["FieldIndex"] = JSON.parse(
      JSON.stringify(l_FieldObj)
    );
    for (i = 0; i < l_DataArr.length; i++) {
      l_DataSource = l_DataArr[i][l_FieldObj["DATA_SOURCE"]];
      l_PurposeCode = l_DataArr[i][l_FieldObj["PURPOSE_CODE"]];
      if (!l_TableObj.hasOwnProperty(l_DataSource)) {
        l_TableObj[l_DataSource] = {};
        l_FullObj[l_DataSource] = {};
        l_IndexObj[l_DataSource] = {};
      }
      if (!l_TableObj[l_DataSource].hasOwnProperty(l_PurposeCode)) {
        l_TableObj[l_DataSource][l_PurposeCode] = {};
        l_FullObj[l_DataSource][l_PurposeCode] = {};
        l_IndexObj[l_DataSource][l_PurposeCode] = {};
      }
      l_TableObj[l_DataSource][l_PurposeCode][
        l_DataArr[i][l_FieldObj["LOV_SEQ"]]
      ] = l_DataArr[i][l_FieldObj["LOV_CODE"]];
      l_IndexObj[l_DataSource][l_PurposeCode][
        l_DataArr[i][l_FieldObj["LOV_CODE"]]
      ] = {
        LOV_SEQ: l_DataArr[i][l_FieldObj["LOV_SEQ"]],
        LOV_DESC: l_DataArr[i][l_FieldObj["LOV_DESC"]],
        MYCOLOR: l_DataArr[i][l_FieldObj["MYCOLOR"]],
        MYBACKGROUND: l_DataArr[i][l_FieldObj["MYBACKGROUND"]],
        MYTOOLTIP: l_DataArr[i][l_FieldObj["MYTOOLTIP"]],
      };
      l_FullObj[l_DataSource][l_PurposeCode][
        l_DataArr[i][l_FieldObj["LOV_SEQ"]]
      ] = l_DataArr[i];
    }

    gAllObj["UserPrivileges"][pList]["TableField"] = JSON.parse(
      JSON.stringify(l_TableObj)
    );
    gAllObj["UserPrivileges"][pList]["TableFull"] = JSON.parse(
      JSON.stringify(l_FullObj)
    );
    gAllObj["UserPrivileges"][pList]["TableIndex"] = JSON.parse(
      JSON.stringify(l_IndexObj)
    );
    return;
  }
  if (pList == "GetUserMenu") {
    l_MenuArr = [];
    l_Menu = {};
    l_SubMenu = {};
    l_Nodes = [];
    l_MenuTables = {};
    l_MenuMain = {};
	//TuanBA~VNPT~AddMenuLevel2~20251008~BEGIN
    l_MenuLevel2={};
	l_MenuLevel2Flag=0;
    //TuanBA~VNPT~AddMenuLevel2~20251008~END

    gAllObj["UserPrivileges"][pList] = {};
    gAllObj["UserPrivileges"][pList]["FieldIndex"] = JSON.parse(
      JSON.stringify(l_FieldObj)
    );
    gAllObj["UserPrivileges"][pList]["OrgArr"] = JSON.parse(
      JSON.stringify(l_DataArr)
    );
    for (i = 0; i < l_DataArr.length; i++) {
      l_MenuMain[l_DataArr[i][l_FieldObj["MENU_CODE"]]] = {
        MyDesc: l_DataArr[i][l_FieldObj["MENU_DESC_VN"]],
        MyStatus: l_DataArr[i][l_FieldObj["MENU_STATUS"]],
        MyTable: l_DataArr[i][l_FieldObj["MENU_TABLE_NAME"]],
        MyView: l_DataArr[i][l_FieldObj["MENU_VIEW_NAME"]],
        Document: l_DataArr[i][l_FieldObj["MENU_DOCUMENT"]],
      };
      if (l_DataArr[i][l_FieldObj["MENU_TABLE_NAME"]] != null) {
        l_MenuTables[l_DataArr[i][l_FieldObj["MENU_CODE"]]] = {
          MyTable: l_DataArr[i][l_FieldObj["MENU_TABLE_NAME"]],
          MyView: l_DataArr[i][l_FieldObj["MENU_VIEW_NAME"]],
        };
      }
      if (l_DataArr[i][l_FieldObj["PARENT_ID"]] == null) {
        if (i > 0) {          
		  //TuanBA~VNPT~AddMenuLevel2~20251008~BEGIN
		  //l_Menu["nodes"] = JSON.parse(JSON.stringify(l_Nodes));
		  if(l_MenuLevel2Flag == 0){
		  	l_Menu["nodes"]=JSON.parse(JSON.stringify(l_Nodes));	
		  }else{ 				
		  	l_MenuLevel2["nodes"] = JSON.parse(JSON.stringify(l_Nodes));
		  	l_Menu["nodes"].push(JSON.parse(JSON.stringify(l_MenuLevel2)));
		  	l_MenuLevel2Flag = 0;
		  }
		  l_MenuLevel2Flag=0;			
		  //TuanBA~VNPT~AddMenuLevel2~20251008~END
          l_MenuArr.push(JSON.parse(JSON.stringify(l_Menu)));
        }
        l_Menu = {
          text: l_DataArr[i][l_FieldObj["MENU_DESC_VN"]],
          icon: "fa " + l_DataArr[i][l_FieldObj["MENU_ICON"]],
          class: l_DataArr[i][l_FieldObj["MENU_CODE"]] + " clsMenuParent001",
        };
        l_Nodes = [];
      }
	  //TuanBA~VNPT~AddMenuLevel2~20251008~BEGIN
	  else if(l_DataArr[i][l_FieldObj["MENU_ACTION_TYPE"]]=="MENU"){
	  	if(l_MenuLevel2Flag == 1)
	  	{
	  		l_MenuLevel2["nodes"] = JSON.parse(JSON.stringify(l_Nodes));
	  		l_Menu["nodes"].push(JSON.parse(JSON.stringify(l_MenuLevel2)));
	  		l_MenuLevel2={          
	  			  text: l_DataArr[i][l_FieldObj["MENU_DESC_VN"]],
	  			  icon: "fa "+l_DataArr[i][l_FieldObj["MENU_ICON"]],
	  			  class:l_DataArr[i][l_FieldObj["MENU_CODE"]]+" clsMenuParent001",
	  			 }; 
	  		l_Nodes=[];				
	  	}
	  	else{
	  		l_MenuLevel2Flag = 1;
	  		l_MenuLevel2={          
	  			  text: l_DataArr[i][l_FieldObj["MENU_DESC_VN"]],
	  			  icon: "fa "+l_DataArr[i][l_FieldObj["MENU_ICON"]],
	  			  class:l_DataArr[i][l_FieldObj["MENU_CODE"]]+" clsMenuParent001",
	  			 }; 
	  		if(!l_Menu["nodes"]){
	  			l_Menu["nodes"]=[];
	  		};
	  	}
	  }
	  //TuanBA~VNPT~AddMenuLevel2~20251008~END
	  else {
        l_SubMenu = {
          text: l_DataArr[i][l_FieldObj["MENU_DESC_VN"]],
          icon: "fa " + l_DataArr[i][l_FieldObj["MENU_ICON"]],
          class: l_DataArr[i][l_FieldObj["MENU_CODE"]],
        };
        l_Nodes.push(JSON.parse(JSON.stringify(l_SubMenu)));
      }
    }
    if (i > 0) {
		//TuanBA~VNPT~AddMenuLevel2~20251008~BEGIN
		//l_Menu["nodes"] = JSON.parse(JSON.stringify(l_Nodes));
		if(l_MenuLevel2Flag == 0){
			l_Menu["nodes"]=JSON.parse(JSON.stringify(l_Nodes));	
		}else{  	
			l_MenuLevel2["nodes"]=JSON.parse(JSON.stringify(l_Nodes));			
			l_Menu["nodes"].push(JSON.parse(JSON.stringify(l_MenuLevel2)));
		}				
		//TuanBA~VNPT~AddMenuLevel2~20251008~END
		l_MenuArr.push(JSON.parse(JSON.stringify(l_Menu)));
    }

    gAllObj["UserPrivileges"][pList]["MenuOrg"] = JSON.parse(
      JSON.stringify(l_DataArr)
    );
    gAllObj["UserPrivileges"][pList]["MenuArr"] = JSON.parse(
      JSON.stringify(l_MenuArr)
    );
    gAllObj["UserPrivileges"][pList]["MenuObj"] = JSON.parse(
      JSON.stringify(l_MenuMain)
    );

    gAllObj["UserPrivileges"][pList]["MenuTable"] = JSON.parse(
      JSON.stringify(l_MenuTables)
    );

    gAllArr["SideMenuJsonText"] = gAllObj["UserPrivileges"][pList]["MenuArr"];
    $("#divTreeMenu").bstreeview({
      data: JSON.stringify(gAllArr["SideMenuJsonText"]),
      indent: 2,

      // lync add fix open new tab
      expandIcon: "fa fa-angle-down",
      collapseIcon: "fa fa-angle-right",
      parentsMarginLeft: "1.25rem",
      openNodeLinkOnNewTab: false,
      // end lync
    });
    changeTagDivToA();
    for (i = 0; i < l_DataArr.length; i++) {
	  //TuanBA~VNPT~AddMenuLevel2~20251008~BEGIN
      //if (l_DataArr[i][l_FieldObj["PARENT_ID"]] != null) {
	  if (l_DataArr[i][l_FieldObj["PARENT_ID"]]!=null && l_DataArr[i][l_FieldObj["MENU_ACTION_TYPE"]]!="MENU"){
	  //TuanBA~VNPT~AddMenuLevel2~20251008~END
        $(".bstreeview").on(
          "click",
          "." + l_DataArr[i][l_FieldObj["MENU_CODE"]],
          function () {
            var classList = $(this).attr("class").split(/\s+/);
            $.each(classList, function (index, item) {
              if (item != "list-group-item" && item != "clsMenuParent001") {
                fnMenuClick(item);
              }
            });
          }
        );
      }
    }
	
	//NGUYENLT~Change Password 20251017~BEGIN
	//TuanBA~MoveChangePasswordButtonToTop~20260113~ => Commented
    //$('#divTreeMenu').append('<div class="list-group-item clsMenuParent001 collapsed" id="openPasswordModal" onclick=openChangePasswordForm() style="padding-left:2rem;"><svg class="svg-inline--fa fa-w-14 state-icon" style="width:16px; height:16px;" aria-hidden="true" focusable="false" data-prefix="fa" data-icon="book" role="img" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"> <title>password</title> <path d="M1.005 16c0-8.282 6.714-14.995 14.995-14.995s14.995 6.714 14.995 14.995c0 8.282-6.714 14.995-14.995 14.995v0c-0.002 0-0.004 0-0.006 0-8.278 0-14.989-6.711-14.989-14.989 0-0.002 0-0.004 0-0.006v0zM1.959 16c0 7.754 6.286 14.041 14.041 14.041s14.041-6.286 14.041-14.041c0-7.754-6.286-14.041-14.041-14.041v0c-0.002 0-0.005 0-0.008 0-7.75 0-14.032 6.283-14.032 14.032 0 0.003 0 0.006 0 0.009v-0zM27.724 16c0 6.462-5.238 11.7-11.7 11.7s-11.7-5.238-11.7-11.7c0-6.462 5.238-11.7 11.7-11.7v0c6.461 0.002 11.698 5.239 11.7 11.7v0zM24.906 16c0-4.919-3.987-8.906-8.906-8.906s-8.906 3.987-8.906 8.906c0 4.919 3.987 8.906 8.906 8.906v0c4.919-0 8.906-3.987 8.906-8.906v0zM14.138 13.517v-3.391c0 0 0-0 0-0 0-0.382 0.31-0.692 0.692-0.692h2.388c0.382 0 0.692 0.31 0.692 0.692v6.208c-0.007 0.091-0.042 0.174-0.096 0.239l-0.597 0.597c-0.066 0.059-0.108 0.144-0.108 0.239s0.042 0.18 0.108 0.238l0.597 0.597c0.059 0.056 0.095 0.135 0.095 0.223v3.39c0 0.382-0.31 0.692-0.692 0.692h-2.388c-0.382 0-0.692-0.31-0.692-0.692v-6.208c0.007-0.091 0.042-0.174 0.096-0.239l0.597-0.597c0.066-0.059 0.108-0.144 0.108-0.239s-0.042-0.18-0.108-0.238l-0.597-0.597c-0.059-0.056-0.095-0.134-0.095-0.222z"></path> </svg> Đổi mật khẩu</div>');
    //NGUYENLT~Change Password 20251017~END
	
	//TuanBA3~20260113~AddSearchMenuFunction~BEGIN
	originalMenuData = gAllArr["SideMenuJsonText"];
    //console.log('Initializing tree');
	
	//TuanBA3~20260114~FixOpenInNewTabAfterFilteringMenu~BEGIN
	// Initialize original IDs on page load
	assignOriginalIds(originalMenuData);
	//TuanBA3~20260114~FixOpenInNewTabAfterFilteringMenu~END
	
	var searchTimeout;
    $('#menuSearch').val('');
    $('#noResults').hide();
    $('#divTreeMenu').show();
    $('#searchInfo').text('');
    
    $('#menuSearch').off('input').on('input', function() {
        var searchText = $(this).val();
        //console.log('Search input:', searchText);
        
        clearTimeout(searchTimeout);
        
        searchTimeout = setTimeout(function() {
            var filteredMenuData = searchMenuTree(searchText, originalMenuData);
            //console.log('Filtered data length:', filteredMenuData.length);
            
            if (filteredMenuData.length === 0) {
                $('#divTreeMenu').hide();
                $('#noResults').show();
                $('#searchInfo').text('');
            } else {
                $('#noResults').hide();
                $('#divTreeMenu').show();
                
                renderTree(filteredMenuData, searchText);
                
                if (searchText.trim() !== '') {
                    var itemCount = countMatches(filteredMenuData, searchText);
                    $('#searchInfo').text('Tìm thấy ' + itemCount + ' kết quả');
                    
                    setTimeout(function() {
                        $('#divTreeMenu').find('.state-icon.fa-angle-right').each(function() {
                            $(this).click();
                        });
                    }, 100);
                } else {
                    $('#searchInfo').text('');
                }
            }
        }, 300);
    });
    
    $('#clearSearch').on('click', function() {
        $('#menuSearch').val('');
        //console.log('Clearing search');
        renderTree(originalMenuData,"");
        $('#searchInfo').text('');
        $('#noResults').hide();
        $('#divTreeMenu').show();
    });
    //TuanBA3~20260113~AddSearchMenuFunction~END
    return;
  }
}
function fnGetBkColor(pCol, pVal) {
  l_return = "";
  l_ColumnName = pCol;
  l_dataSource = pVal;
  //fnSysLog("Get Cell:"+l_ColumnName+"="+l_dataSource);
  l_ObjUserDef = JSON.parse(JSON.stringify(gAllObj["UserPrivileges"]));

  l_ObjTableDef = JSON.parse(
    JSON.stringify(l_ObjUserDef["GetUserField"]["TableDefArray"])
  );
  l_ObjTableIndex = JSON.parse(
    JSON.stringify(l_ObjUserDef["GetUserField"]["TableField"])
  );

  l_ObjCodeIndex = {};
  if (l_ObjUserDef.hasOwnProperty("GetUserCode")) {
    l_ObjCodeIndex = JSON.parse(
      JSON.stringify(l_ObjUserDef["GetUserCode"]["TableIndex"])
    );
  }

  l_CurrentTable = JSON.parse(
    JSON.stringify(gAllObj["CurrentMeta"]["MyTable"])
  );
  l_CurrentField = "";
  l_CurrentFieldArr = {};
  l_NumCheck001 = 0;
  if (l_ObjTableIndex.hasOwnProperty(l_CurrentTable)) {
    l_NumCheck001 += 1;
    l_CurrentFieldArr = l_ObjTableIndex[l_CurrentTable];
    if (l_CurrentFieldArr.hasOwnProperty(l_ColumnName)) {
      l_CurrentField = l_CurrentFieldArr[l_ColumnName];
      if (l_ObjCodeIndex.hasOwnProperty(l_CurrentTable)) {
        l_NumCheck001 += 1;
        l_ObjCodeTable = l_ObjCodeIndex[l_CurrentTable];
        if (l_ObjCodeTable.hasOwnProperty(l_CurrentField)) {
          l_NumCheck001 += 1;
          l_ObjCodeField = l_ObjCodeTable[l_CurrentField];
        }
      }
    }
  }
  if (l_NumCheck001 < 4) {
    return l_return;
  }
  //fnSysLog("l_ObjCodeField:"+JSON.stringify(l_ObjCodeField));
  if (l_ObjTableDef.hasOwnProperty(l_CurrentTable)) {
    l_ArrCurrentTableFld = l_ObjTableDef[l_CurrentTable];
    if (l_ArrCurrentTableFld.hasOwnProperty(l_CurrentField)) {
      l_ObjCurrentFld = l_ArrCurrentTableFld[l_CurrentField];
      if (l_ObjCurrentFld.hasOwnProperty("editorParams")) {
        l_ObjCurrentLov = l_ObjCurrentFld["editorParams"];
        if (l_ObjCurrentLov.hasOwnProperty("values")) {
          l_ObjCurrentValues = l_ObjCurrentLov["values"];
          if (l_ObjCurrentValues.hasOwnProperty(l_dataSource)) {
            l_ObjCurrentValueFinal = l_ObjCurrentValues[l_dataSource];
            if (l_ObjCurrentValueFinal.hasOwnProperty("MYBACKGROUND")) {
              if (
                l_ObjCurrentValueFinal["MYBACKGROUND"] != null ||
                l_ObjCurrentValueFinal["MYBACKGROUND"] != ""
              ) {
                //l_CellEle.style.backgroundColor = l_ObjCurrentValueFinal["MYBACKGROUND"];
                l_return = l_ObjCurrentValueFinal["MYBACKGROUND"];
              }
            }
          }
        }
      }
    }
  }

  return l_return;
}
function fnFormatDataSource(cell) {
  var l_dataSource = cell.getValue();

  var l_CellEle = cell.getElement();

  var l_ColumnName = $(l_CellEle).attr("tabulator-field");

  // l_CellEle.style.backgroundColor = "red";
  // return l_dataSource;
  l_bkCOLOR = "";
  l_bkCOLOR = fnGetBkColor(l_ColumnName, l_dataSource);
  if (l_bkCOLOR != "") {
    l_CellEle.style.backgroundColor = l_bkCOLOR;
  }
  return l_dataSource;
}
function fnPrepareReport(pData) {
  if (!pData.hasOwnProperty("Data")) {
    return;
  }
  l_DataArr = pData["Data"];
  if (l_DataArr.length <= 0) {
    return;
  }
  l_MainObj = l_DataArr[0];

  //fnSysLog('l_MainObj:'+JSON.stringify(l_MainObj));

  if (!pData.hasOwnProperty("UserHeader")) {
    return;
  }

  l_UserHeader = pData["UserHeader"];
  l_report = l_UserHeader["TableName"];
  l_user = l_UserHeader["User"];

  //TuanBA3~20230413~FixCannotLogin~BEGIN
  l_RuleObj = {};
  if (gAllObj["UserPrivileges"].hasOwnProperty("GetTableRules")) {
    l_RuleObj = gAllObj["UserPrivileges"]["GetTableRules"]["TableRules"];
  }
  //TuanBA3~20230413~FixCannotLogin~END

  gAllObj["ReportData"]["Current"] = {
    ReportCode: l_report,
    OrgData: JSON.parse(JSON.stringify(l_MainObj)),
  };
  gAllObj["ReportData"][l_report] = {};

  gAllObj["ReportMeta"]["Current"] = { ReportCode: l_report };
  gAllObj["ReportMeta"][l_report] = {};
  gAllObj["ReportMeta"][l_report]["Org"] = {};
  gAllObj["ReportMeta"][l_report]["KeyVal"] = {};

  fnReportKeyVal001("CRITERIA_LIST", l_MainObj);
  fnReportKeyVal001("BUCKET_LIST", l_MainObj);
  fnReportKeyVal001("DATA_LIST", l_MainObj);
  fnReportKeyVal001("COLGROUP_LIST", l_MainObj);
  fnReportKeyVal001("REPORTONLY_LIST", l_MainObj);

  fnReportBuildMeta001("COLGROUP_LIST", l_MainObj);
  l_ColList = gAllObj["ReportMeta"][l_report]["KeyVal"]["REPORTONLY_LIST"];

  //fnSysLog('gAllObj["ReportMeta"][l_report]["KeyVal"]:'+JSON.stringify(gAllObj["ReportMeta"][l_report]["KeyVal"]));

  gAllObj["CurrentColorCols"] = {};
  l_report_view = "";
  if (l_MainObj.hasOwnProperty("TABLE_NAME")) {
    l_report_view = l_MainObj["TABLE_NAME"];
  }
  //fnSysLog('l_report_view:'+l_report_view);
  l_colorcolumn = "";
  if (l_RuleObj.hasOwnProperty(l_report_view)) {
    l_viewrule = l_RuleObj[l_report_view];
    if (l_viewrule.hasOwnProperty("ColorColumn")) {
      l_colorcolumn = l_viewrule["ColorColumn"];
    }

    if (l_ColList.hasOwnProperty(l_colorcolumn)) {
      l_Index = l_ColList[l_colorcolumn];
      l_strIndex = l_Index + "";
      if (l_Index != null) {
        gAllObj["CurrentColorCols"][l_strIndex] = l_strIndex;
      }
    }
  }
  //fnSysLog('l_colorcolumn:'+l_colorcolumn);
  //fnSysLog('CurrentColorCols:'+JSON.stringify(gAllObj["CurrentColorCols"]));
  fnReportBuildData001();
  //fnSysLog('ReportData:'+JSON.stringify(gAllObj["ReportData"]));
  //fnSysLog('ReportMeta:'+JSON.stringify(gAllObj["ReportMeta"]));

  // if (!gAllObj["ReportData"]['Current']['OrgData']['REPORTONLY_LIST']['Data'].length && pData.UserHeader["SpecialMission"] !== "GetReportColumns") {
  //   $("#modalWarningSearchNoData").modal("show");
  // }

  fnReportTableDisplay(l_report);
}

function fnReportColname2Val(pColname, pObj, pKey) {
  l_report = gAllObj["ReportMeta"]["Current"]["ReportCode"];
  l_result = "";
  if (!gAllObj["ReportMeta"][l_report]["KeyVal"].hasOwnProperty(pKey)) {
    return l_result;
  }
  l_ColList = gAllObj["ReportMeta"][l_report]["KeyVal"][pKey];
  if (!l_ColList.hasOwnProperty(pColname)) {
    return l_result;
  }
  l_Index = l_ColList[pColname];
  if (pObj.hasOwnProperty(l_Index)) {
    l_result = pObj[l_Index];
  }
  return l_result;
}
function fnReportBuildData001() {
  l_result = {};

  l_report = gAllObj["ReportMeta"]["Current"]["ReportCode"];
  l_objCurrent = gAllObj["ReportData"]["Current"]["OrgData"];

  if (l_objCurrent.hasOwnProperty("REPORTONLY_LIST")) {
    l_data =
      gAllObj["ReportData"]["Current"]["OrgData"]["REPORTONLY_LIST"]["Data"];
    gAllObj["ReportData"][l_report]["ReportTree"] = JSON.parse(
      JSON.stringify(l_data)
    );
    return;
  }
  l_data = gAllObj["ReportData"]["Current"]["OrgData"]["DATA_LIST"]["Data"];
  l_ValKey = gAllObj["ReportMeta"][l_report]["KeyVal"]["DATA_LIST"];
  l_ColumnArray = gAllObj["ReportMeta"][l_report]["ColumnObjectArray"];

  l_DataArr = [];
  l_ChartArr = [];
  l_ChartObjArr = {};
  l_DataObj = {};
  l_IndexObj = [];
  l_DadChild = {};
  l_ChildDad = {};
  l_DescObj = {};
  l_RowObj = {};
  l_ChartObj = {};

  l_ChartKeyArr = [];
  l_ChartDescArr = [];
  l_ChartParentArr = [];
  l_ChartValArr = [];
  l_TreeDataArr = { rootnode: "0", treenodes: {} };
  l_DataObj = { rootnode: "0", treenodes: {} };

  l_NodeArr = [];
  l_LinkArr = [];
  l_IndexObj = {};
  l_NodeDataObj = {};

  l_MyID = 0;
  if (l_data.length > 0) {
    l_MyID = l_data[0]["1"];
  }
  //fnSysLog("l_data.length="+l_data.length);
  for (i = 0; i < l_data.length; i++) {
    if (l_MyID != l_data[i]["1"]) {
      l_DataArr.push(JSON.parse(JSON.stringify(l_RowObj)));

      l_MyID = l_data[i]["1"];

      l_ChartKeyArr.push(l_Val_MyID);
      l_ChartDescArr.push(l_Val_Desc);
      l_ChartParentArr.push(l_Val_Parent);
      l_ChartValArr.push(l_Val_Value);

      if (!l_TreeDataArr["treenodes"].hasOwnProperty(l_Val_MyID)) {
        l_TreeDataArr["treenodes"][l_Val_MyID] = {};
        l_TreeDataArr["treenodes"][l_Val_MyID]["children"] = [];
      }
      l_TreeDataArr["treenodes"][l_Val_MyID]["id"] = l_Val_MyID;
      l_TreeDataArr["treenodes"][l_Val_MyID]["title"] = l_Val_LevelIndex;
      l_TreeDataArr["treenodes"][l_Val_MyID]["name"] = l_Val_Desc;
      if (l_Val_Parent != null) {
        if (!l_TreeDataArr["treenodes"].hasOwnProperty(l_Val_Parent)) {
          l_TreeDataArr["treenodes"][l_Val_Parent] = {};
          l_TreeDataArr["treenodes"][l_Val_Parent]["children"] = [];
        }
        l_TreeDataArr["treenodes"][l_Val_Parent]["children"].push(
          JSON.parse(JSON.stringify(l_TreeDataArr["treenodes"][l_Val_MyID]))
        );
      }
      if (l_Val_TreeLevel == "1") {
        l_TreeDataArr["rootnode"] = l_Val_MyID;
      }

      if (!l_DataObj["treenodes"].hasOwnProperty(l_Val_MyID)) {
        l_DataObj["treenodes"][l_Val_MyID] = {};
        l_DataObj["treenodes"][l_Val_MyID]["children"] = [];
      }
      l_DataObj["treenodes"][l_Val_MyID]["data"] = JSON.parse(
        JSON.stringify(l_RowObj)
      );
      l_DataObj["treenodes"][l_Val_MyID]["id"] = l_Val_MyID;
      if (l_Val_Parent != null) {
        if (!l_DataObj["treenodes"].hasOwnProperty(l_Val_Parent)) {
          l_DataObj["treenodes"][l_Val_Parent] = {};
          l_DataObj["treenodes"][l_Val_Parent]["children"] = [];
        }
        l_DataObj["treenodes"][l_Val_Parent]["children"].push(
          JSON.parse(JSON.stringify(l_DataObj["treenodes"][l_Val_MyID]))
        );
      }
      if (l_Val_TreeLevel == "1") {
        l_DataObj["rootnode"] = l_Val_MyID;
      }

      l_RowObj = {};
      l_NodeDataObj = {
        MYID: l_Val_MyID,
        CRITERIA_CODE: l_Val_Desc,
        CRITERIA_NUMBER: l_Acy_Value,
        CRITERIA_LEVEL_INDEX: l_Val_LevelIndex,
        PARENT_ID: l_Val_Parent,
        TREE_LEVEL: l_Val_TreeLevel,
        id: l_NodeArr.length,
      };
      l_IndexObj[l_Val_MyID] = l_NodeArr.length;
      l_NodeArr.push(JSON.parse(JSON.stringify(l_NodeDataObj)));
    }

    l_fieldName = "MYID";
    l_Val_MyID = fnReportColname2Val(l_fieldName, l_data[i], "DATA_LIST");
    l_fieldName = "CRITERIA_CODE";
    l_Val_Desc = fnReportColname2Val(l_fieldName, l_data[i], "DATA_LIST");
    l_fieldName = "CRITERIA_NUMBER";
    l_Val_Value = fnReportColname2Val(l_fieldName, l_data[i], "DATA_LIST");
    l_fieldName = "ACY_AMOUNT";
    l_Acy_Value = fnReportColname2Val(l_fieldName, l_data[i], "DATA_LIST");
    l_fieldName = "CRITERIA_LEVEL_INDEX";
    l_Val_LevelIndex = fnReportColname2Val(l_fieldName, l_data[i], "DATA_LIST");
    l_fieldName = "PARENT_ID";
    l_Val_Parent = fnReportColname2Val(l_fieldName, l_data[i], "DATA_LIST");
    l_fieldName = "TIME_BUCKET";
    l_Val_Bucket = fnReportColname2Val(l_fieldName, l_data[i], "DATA_LIST");
    l_fieldName = "TREE_LEVEL";
    l_Val_TreeLevel = fnReportColname2Val(l_fieldName, l_data[i], "DATA_LIST");
    l_fieldName = "TREE_PATH_ID";
    l_Val_TreePath = fnReportColname2Val(l_fieldName, l_data[i], "DATA_LIST");

    if (l_Val_LevelIndex == null) {
      l_Val_LevelIndex = " ";
    }

    for (j = 0; j < l_ColumnArray.length; j++) {
      if (
        l_ColumnArray[j]["BUCKET_CODE"] == null &&
        l_ColumnArray[j]["COLUMN_CODE"] != null
      ) {
        l_fieldName = l_ColumnArray[j]["COLUMN_CODE"];
        l_fieldValue = fnReportColname2Val(l_fieldName, l_data[i], "DATA_LIST");
        l_RowObj[l_ColumnArray[j]["COLUMN_ID"]] = l_fieldValue;
        if (l_fieldName == "CRITERIA_NUMBER") {
          l_RowObj[l_ColumnArray[j]["COLUMN_ID"]] = l_Acy_Value;
        }
      } else if (l_ColumnArray[j]["BUCKET_CODE"] != null) {
        if (l_ColumnArray[j]["BUCKET_CODE"] == l_Val_Bucket) {
          l_RowObj[l_ColumnArray[j]["COLUMN_ID"]] = l_Acy_Value;
          l_RowObj[l_ColumnArray[j]["COLUMN_ID"] + "01"] = l_Acy_Value;
        }
      }
    }
  }

  {
    l_DataArr.push(JSON.parse(JSON.stringify(l_RowObj)));
    l_ChartKeyArr.push(l_Val_MyID);
    l_ChartDescArr.push(l_Val_Desc);
    l_ChartParentArr.push(l_Val_Parent);
    l_ChartValArr.push(l_Val_Value);

    if (!l_TreeDataArr["treenodes"].hasOwnProperty(l_Val_MyID)) {
      l_TreeDataArr["treenodes"][l_Val_MyID] = {};
      l_TreeDataArr["treenodes"][l_Val_MyID]["children"] = [];
    }

    l_TreeDataArr["treenodes"][l_Val_MyID]["id"] = l_Val_MyID;
    l_TreeDataArr["treenodes"][l_Val_MyID]["title"] = l_Val_LevelIndex;
    l_TreeDataArr["treenodes"][l_Val_MyID]["name"] = l_Val_Desc;
    if (l_Val_Parent != null) {
      if (!l_TreeDataArr["treenodes"].hasOwnProperty(l_Val_Parent)) {
        l_TreeDataArr["treenodes"][l_Val_Parent] = {};
        l_TreeDataArr["treenodes"][l_Val_Parent]["children"] = [];
      }
      l_TreeDataArr["treenodes"][l_Val_Parent]["children"].push(
        JSON.parse(JSON.stringify(l_TreeDataArr["treenodes"][l_Val_MyID]))
      );
    }
    if (l_Val_TreeLevel == "1") {
      l_TreeDataArr["rootnode"] = l_Val_MyID;
    }

    if (!l_DataObj["treenodes"].hasOwnProperty(l_Val_MyID)) {
      l_DataObj["treenodes"][l_Val_MyID] = {};
      l_DataObj["treenodes"][l_Val_MyID]["children"] = [];
    }
    l_DataObj["treenodes"][l_Val_MyID]["data"] = JSON.parse(
      JSON.stringify(l_RowObj)
    );
    l_DataObj["treenodes"][l_Val_MyID]["id"] = l_Val_MyID;
    if (l_Val_Parent != null) {
      if (!l_DataObj["treenodes"].hasOwnProperty(l_Val_Parent)) {
        l_DataObj["treenodes"][l_Val_Parent] = {};
        l_DataObj["treenodes"][l_Val_Parent]["children"] = [];
      }
      l_DataObj["treenodes"][l_Val_Parent]["children"].push(
        JSON.parse(JSON.stringify(l_DataObj["treenodes"][l_Val_MyID]))
      );
    }
    if (l_Val_TreeLevel == "1") {
      l_DataObj["rootnode"] = l_Val_MyID;
    }

    l_NodeDataObj = {
      MYID: l_Val_MyID,
      CRITERIA_CODE: l_Val_Desc,
      CRITERIA_NUMBER: l_Acy_Value,
      CRITERIA_LEVEL_INDEX: l_Val_LevelIndex,
      PARENT_ID: l_Val_Parent,
      TREE_LEVEL: l_Val_TreeLevel,
      id: l_NodeArr.length,
    };
    l_IndexObj[l_Val_MyID] = l_NodeArr.length;
    l_NodeArr.push(JSON.parse(JSON.stringify(l_NodeDataObj)));
  }

  for (i = 0; i < l_NodeArr.length; i++) {
    l_NodeObj = l_NodeArr[i];
    if (l_IndexObj.hasOwnProperty(l_NodeObj["PARENT_ID"])) {
      l_ParentIdx = l_IndexObj[l_NodeObj["PARENT_ID"]];
      if (i != l_ParentIdx) {
        l_LinkArr.push({ source: i, target: l_ParentIdx, value: i });
      }
    }
  }

  l_ChartObjArr = {
    KeyArr: l_ChartKeyArr,
    DescArr: l_ChartDescArr,
    ParentArr: l_ChartParentArr,
    ValArr: l_ChartValArr,
  };

  l_ChartTree = {};
  if (l_TreeDataArr["rootnode"] != "0") {
    l_ChartTree = fnBuildTree(
      l_TreeDataArr["rootnode"],
      l_TreeDataArr["treenodes"]
    );
    l_ReportTree = fnBuildTreeReport(
      l_DataObj["rootnode"],
      l_DataObj["treenodes"]
    );
  }

  gAllObj["ReportData"][l_report]["ReportTree"] = JSON.parse(
    JSON.stringify(l_ReportTree)
  );
  gAllObj["ReportData"][l_report]["ChartTree"] = JSON.parse(
    JSON.stringify(l_ChartTree)
  );
  gAllObj["ReportData"][l_report]["DataArray"] = JSON.parse(
    JSON.stringify(l_DataArr)
  );
  gAllObj["ReportData"][l_report]["ChartArray"] = JSON.parse(
    JSON.stringify(l_ChartObjArr)
  );
  gAllObj["ReportData"][l_report]["TreeNodeArr"] = JSON.parse(
    JSON.stringify(l_NodeArr)
  );
  gAllObj["ReportData"][l_report]["TreeLinkArr"] = JSON.parse(
    JSON.stringify(l_LinkArr)
  );

  //fnSysLog("l_DataArr="+JSON.stringify(l_DataArr));
  //fnSysLog("l_DataObj="+JSON.stringify(l_DataObj));
  //fnSysLog("l_ReportTree="+JSON.stringify(l_ReportTree));
  //fnSysLog("l_TreeDataArr="+JSON.stringify(l_TreeDataArr));
}

function fnBuildTree(pId, pJsonTree) {
  var l_NodeArr = pJsonTree[pId];
  var l_ReJson = {};
  l_ReJson["text"] = { name: l_NodeArr["name"], title: l_NodeArr["title"] };
  l_ReJson["HTMLclass"] = "first-draw";
  if (l_NodeArr.hasOwnProperty("children")) {
    var l_childArr = l_NodeArr["children"];
    //fnSysLog("ChartTree["+pId+"].childCount="+l_childArr.length);
    if (l_childArr.length > 0) {
      l_ReJson["children"] = [];
    }

    var i = 0;
    for (i = 0; i < l_childArr.length; i++) {
      var l_childID = l_childArr[i]["id"];
      var l_childObj = fnBuildTree(l_childID, pJsonTree);
      l_ReJson["children"].push(JSON.parse(JSON.stringify(l_childObj)));
    }
  }
  //fnSysLog("ChartTree["+pId+"]="+JSON.stringify(l_ReJson));
  return l_ReJson;
}

function fnBuildTreeReport(pId, pJsonTree) {
  var l_NodeArr = pJsonTree[pId];
  var l_ReJson = {};
  l_ReJson = JSON.parse(JSON.stringify(l_NodeArr["data"]));
  if (l_NodeArr.hasOwnProperty("children")) {
    var l_childArr = l_NodeArr["children"];
    //fnSysLog("ChartTree["+pId+"].childCount="+l_childArr.length);
    if (l_childArr.length > 0) {
      l_ReJson["_children"] = [];
    }

    var i = 0;
    for (i = 0; i < l_childArr.length; i++) {
      var l_childID = l_childArr[i]["id"];
      var l_childObj = fnBuildTreeReport(l_childID, pJsonTree);
      l_ReJson["_children"].push(JSON.parse(JSON.stringify(l_childObj)));
    }
  }
  //fnSysLog("ChartTree["+pId+"]="+JSON.stringify(l_ReJson));
  return l_ReJson;
}
function fnDisplayDialog() {
  gDialog = $("#divUploadDialog").dialog({
    autoOpen: true,
    modal: true,
    height: 350,
    width: 350,
    /*
    buttons: {
      Cancel: function() {
        gDialog.dialog( "close" );
      }
    }
    */
  });
}

function fnCommonAssignJson(pSrc, pDest) {
  var l_Dest = pDest;
  for (var l_key in pSrc) {
    if (pSrc.hasOwnProperty(l_key) && l_key != "formatter") {
      l_Dest[l_key] = pSrc[l_key];
    }
  }
  return l_Dest;
}
function fnReportBuildMeta001(pKey, pObj) {
  l_result = {};
  if (!pObj.hasOwnProperty(pKey)) {
    return;
  }

  l_report = gAllObj["ReportMeta"]["Current"]["ReportCode"];
  l_data = pObj[pKey]["Data"];
  l_ValKey = gAllObj["ReportMeta"][l_report]["KeyVal"][pKey];
  l_IdxKeyArr = gAllObj["ReportMeta"][l_report]["Org"][pKey];
  l_objCurrent = gAllObj["ReportData"]["Current"]["OrgData"];

  if (pKey == "COLGROUP_LIST") {
    l_ColumnArr = [];
    l_ColumnObj = {};
    l_IndexObj = [];
    l_DadChild = {};
    l_ChildDad = {};
    l_DescObj = {};
    l_ColumnObjArr = [];

    //fnSysLog("l_data.length="+l_data.length);
    for (i = 0; i < l_data.length; i++) {
      l_fieldMYID = fnReportColname2Val("COLUMN_ID", l_data[i], pKey);
      l_fieldPARENTID = fnReportColname2Val("PARENT_ID", l_data[i], pKey);
      l_fieldCOLDESC = fnReportColname2Val("COLUMN_DESC", l_data[i], pKey);
      l_fieldCOL_OTHER_DESC = fnReportColname2Val(
        "COLUMN_OTHER_DESC",
        l_data[i],
        pKey
      );
      l_ChildDad[l_fieldMYID] = {
        MyParent: l_fieldPARENTID,
        MyDesc: l_DescObj,
      };
      l_MyObj = {};
      for (var j in l_data[i]) {
        if (l_data[i].hasOwnProperty(j) && l_IdxKeyArr.hasOwnProperty(j)) {
          l_Idx2Key = l_IdxKeyArr[j].FieldName;
          l_MyObj[l_Idx2Key] = l_data[i][j];
        }
      }
      l_ColumnObjArr.push(l_MyObj);

      //fnSysLog("l_data["+i+"].l_fieldMYID="+l_fieldMYID);
      //fnSysLog("l_data["+i+"].l_fieldPARENTID="+l_fieldPARENTID);
      //fnSysLog("l_data["+i+"].l_fieldCOLDESC="+l_fieldCOLDESC);
      //fnSysLog("l_data["+i+"].l_fieldCOL_OTHER_DESC="+l_fieldCOL_OTHER_DESC);

      l_IndexObj[l_fieldMYID] = i;
      // HIEULD~20231602~CUSTOM TABLE REPORT~BEGIN
      if (!l_ColumnObj.hasOwnProperty(l_fieldMYID)) {
        l_ColumnObj[l_fieldMYID] = {
          field: l_fieldMYID,
          title: l_fieldCOLDESC,
          hozAlign: "right",
        };
        if (gReportFlagFilter == 1) {
          l_ColumnObj[l_fieldMYID]["headerFilter"] = "input";
        }
        if (l_fieldPARENTID == null) {
          // if (l_fieldMYID == "CRITERIA_INDEX") {
          //   l_ColumnObj[l_fieldMYID]["width"] = "8px";

          // }
          // else {
          //   l_ColumnObj[l_fieldMYID]["width"] = "25px";
          // }
          // HIEULD~20231602~CUSTOM TABLE REPORT~END
          l_ColumnObj[l_fieldMYID]["hozAlign"] = "left";
          l_ColumnObj[l_fieldMYID]["formatter"] = "textarea";
          if (l_fieldMYID == "CRITERIA_VALUE") {
            l_ColumnObj[l_fieldMYID]["formatter"] = "money";
          }
        } else {
          l_ColumnObj[l_fieldMYID]["formatter"] = "money";
        }
      } else {
        l_ColumnObj[l_fieldMYID]["title"] = l_fieldCOLDESC;
      }

      if (l_fieldCOL_OTHER_DESC != null) {
        l_ColumnObj[l_fieldMYID]["columns"] = [
          {
            field: l_fieldMYID + "01",
            title: l_fieldCOL_OTHER_DESC,
            hozAlign: "right",
            width: "14px",
            formatter: "money",
          },
        ];
      }

      if (l_fieldPARENTID != null) {
        if (l_DadChild.hasOwnProperty(l_fieldPARENTID)) {
          l_DadChild[l_fieldPARENTID][l_fieldMYID] = l_fieldCOLDESC;
        } else {
          l_DadChild[l_fieldPARENTID] = {};
        }
        if (!l_ColumnObj.hasOwnProperty(l_fieldPARENTID)) {
          l_ColumnObj[l_fieldPARENTID] = {
            field: l_fieldPARENTID,
            title: l_fieldCOLDESC,
            hozAlign: "right",
          };
          l_ColumnObj[l_fieldPARENTID]["columns"] = [];
        }
        l_ColumnObj[l_fieldPARENTID]["columns"].push(
          JSON.parse(JSON.stringify(l_ColumnObj[l_fieldMYID]))
        );
      }
    }
    for (i = 0; i < l_data.length; i++) {
      l_fieldMYID = fnReportColname2Val("COLUMN_ID", l_data[i], pKey);
      l_fieldPARENTID = fnReportColname2Val("PARENT_ID", l_data[i], pKey);
      l_fieldCOLDESC = fnReportColname2Val("COLUMN_DESC", l_data[i], pKey);
      l_fieldCOL_OTHER_DESC = fnReportColname2Val(
        "COLUMN_OTHER_DESC",
        l_data[i],
        pKey
      );

      if (l_objCurrent.hasOwnProperty("REPORTONLY_LIST")) {
        l_tempCols = {
          formatter: function (cell) {
            var l_org_value = cell.getValue();
            var l_value = l_org_value.toLowerCase();
            var l_gBGColor = gAllObj["BackgroundColor"];

            if (l_gBGColor.hasOwnProperty(l_value)) {
              //fnSysLog("formatter~l_value=" + l_value);
              cell
                .getElement()
                .css({ "background-color": l_gBGColor[l_value] });
            }

            return l_org_value;
          },
        };
        l_tempOrgCols = l_ColumnObj[l_fieldMYID];
        //fnSysLog("Before~l_tempCols=" + JSON.stringify(l_tempCols));
        l_tempCols = fnCommonAssignJson(l_tempOrgCols, l_tempCols);
        //fnSysLog("After~l_tempCols=" + JSON.stringify(l_tempCols));
        l_ColumnObj[l_fieldMYID] = l_tempCols;
      }

      if (l_fieldPARENTID == null) {
        l_ColumnArr.push(l_ColumnObj[l_fieldMYID]);
      }
    }
    gAllObj["ReportMeta"][l_report]["ColumnArray"] = JSON.parse(
      JSON.stringify(l_ColumnArr)
    );

    gAllObj["ReportMeta"][l_report]["ColumnObjectArray"] = JSON.parse(
      JSON.stringify(l_ColumnObjArr)
    );
    //fnSysLog("l_ColumnArr="+JSON.stringify(l_ColumnArr));
    //fnSysLog("l_ColumnObjArr="+JSON.stringify(l_ColumnObjArr));

    return;
  }
}
function fnReportKeyVal001(pKey, pObj) {
  l_result = {};
  l_descArr = {};
  l_report = gAllObj["ReportMeta"]["Current"]["ReportCode"];
  if (!pObj.hasOwnProperty(pKey)) {
    return;
  }
  l_data = pObj[pKey]["FieldList"];
  gAllObj["ReportMeta"][l_report]["Org"][pKey] = JSON.parse(
    JSON.stringify(l_data)
  );
  for (i = 0; i < l_data.length; i++) {
    l_result[l_data[i]["FieldName"]] = i;
  }
  gAllObj["ReportMeta"][l_report]["KeyVal"][pKey] = JSON.parse(
    JSON.stringify(l_result)
  );
}
function fnDisplaySunChart001() {
  $("#divChartProduct").html("");
  $("#divChartProduct").show();
  l_SunburstJson = JSON.parse(
    JSON.stringify(gAllArr["DataTables"]["Products001"])
  );

  l_report = gAllObj["ReportMeta"]["Current"]["ReportCode"];
  l_data = JSON.parse(
    JSON.stringify(gAllObj["ReportData"][l_report]["ChartArray"])
  );

  l_SunburstJson[0]["ids"] = l_data["KeyArr"];
  l_SunburstJson[0]["labels"] = l_data["DescArr"];
  l_SunburstJson[0]["parents"] = l_data["ParentArr"];
  l_SunburstJson[0]["values"] = l_data["ValArr"];

  fnSysLog("l_SunburstJson:" + JSON.stringify(l_SunburstJson));
  fnSysLog("l_data:" + JSON.stringify(l_data));

  Plotly.newPlot(
    "divChartProduct",
    l_SunburstJson,
    gAllArr["DefTables"]["Products001"]
  );
}
function fnDisplayRelationChart001(pID) {
  l_Id = "#" + pID;
  //fnDisplayDialog();
  $(l_Id).html("");
  $(l_Id).show();
  fnDrawForcePieChart001(gAllObj["SampleCharts"]["ProgressForceChart001"], pID);
}
function fnInitDialogChart001() {
  fnSysLog("fnInitDialogChart001:Start");
  l_Data = gAllObj["SampleCharts"]["RadialChart001"];
  gAllObj["GlobalCharts"]["DialogSunChart"] = new ApexCharts(
    document.querySelector("#divFileProgress"),
    l_Data
  );
  gAllObj["GlobalCharts"]["DialogSunChart"].render();
}
function fnDisplayDialogSunChart001() {
  //$("#divFileProgress").show();
  //fnSysLog("fnDisplayDialogSunChart001:start");
  l_SunburstJson = JSON.parse(
    JSON.stringify(gAllArr["DataTables"]["Progress001"])
  );

  if (gAllObj["UploadCount"]["upload"]["sum"] != 0) {
    gAllObj["UploadProgress2"]["data"]["datasets"][0]["data"][0] =
      (100 * gAllObj["UploadCount"]["upload"]["done"]) /
      gAllObj["UploadCount"]["upload"]["sum"];
  } else {
    gAllObj["UploadProgress2"]["data"]["datasets"][0]["data"][0] = 0;
  }

  if (gAllObj["UploadCount"]["check"]["sum"] != 0) {
    gAllObj["UploadProgress2"]["data"]["datasets"][1]["data"][0] =
      (100 * gAllObj["UploadCount"]["check"]["done"]) /
      gAllObj["UploadCount"]["check"]["sum"];
  } else {
    gAllObj["UploadProgress2"]["data"]["datasets"][1]["data"][0] = 0;
  }

  if (gAllObj["UploadCount"]["insert"]["sum"] != 0) {
    gAllObj["UploadProgress2"]["data"]["datasets"][2]["data"][0] =
      (100 * gAllObj["UploadCount"]["insert"]["done"]) /
      gAllObj["UploadCount"]["insert"]["sum"];
    gAllObj["UploadProgress2"]["data"]["datasets"][3]["data"][0] =
      (100 * gAllObj["UploadCount"]["insert"]["fail"]) /
      gAllObj["UploadCount"]["insert"]["sum"];
  } else {
    gAllObj["UploadProgress2"]["data"]["datasets"][2]["data"][0] = 0;
  }
  l_SunBusrtData = JSON.parse(JSON.stringify(gAllObj["UploadProgress2"]));
  //fnSysLog("l_SunBusrtData:"+JSON.stringify(l_SunBusrtData));
  l_data = {
    FileDone: l_SunBusrtData["data"]["datasets"][0]["data"][0],
    CheckDone: l_SunBusrtData["data"]["datasets"][1]["data"][0],
    DataDone: l_SunBusrtData["data"]["datasets"][2]["data"][0],
    DataFail: l_SunBusrtData["data"]["datasets"][3]["data"][0],
  };

  l_layout = JSON.parse(JSON.stringify(gAllArr["DefTables"]["Progress001"]));

  l_FinalData = [l_data["DataDone"], l_data["CheckDone"], l_data["FileDone"]];

  //fnSysLog("l_FinalData:"+JSON.stringify(l_FinalData));
  //fnSysLog("l_data:"+JSON.stringify(l_data));
  // if (!gAllObj["GlobalCharts"].hasOwnProperty("DialogSunChart")) {
  //   fnInitDialogChart001();
  // }
  //Plotly.newPlot('divFileProgress', l_SunburstJson, l_layout);
  // gAllObj["GlobalCharts"]["DialogSunChart"].updateSeries(l_FinalData);
}
function fnData2Meta(pData) {
  l_FieldArr = pData["Data"][0]["FieldList"];
  l_DataArr = pData["Data"][0]["Data"];
  l_FieldIdxJson = {};
  for (i = 0; i < l_FieldArr.length; i++) {
    l_FieldIdxJson[l_FieldArr[i].FieldName] = i;
  }
  fnSysLog("l_FieldIdxJson:" + JSON.stringify(l_FieldIdxJson));
  gAllObj["CurrentData2Meta"]["Meta"] = {};
  gAllObj["CurrentData2Meta"]["Data"] = {};
  gAllObj["CurrentData2Meta"]["Data"]["Origin"] = l_DataArr;
  gAllObj["CurrentData2Meta"]["Meta"]["FieldList"] = l_FieldArr;
  gAllObj["CurrentData2Meta"]["Meta"]["FieldIndex"] = l_FieldIdxJson;
}
function fnMeta2TreeChart002() {
  l_FieldIdxJson = gAllObj["CurrentData2Meta"]["Meta"]["FieldIndex"];
  l_DataArr = gAllObj["CurrentData2Meta"]["Data"]["Origin"];
  l_NodesObj = {};
  l_TableObj = {};
  l_FieldObj = {};
  l_RoleObj = {};
  l_NodesArray = [];

  l_LinksArray = [];
  l_LinksObj = {};
  l_PIIObj = {};

  l_NodesObj002 = {};
  l_TableObj002 = {};
  l_FieldObj002 = {};
  l_RoleObj002 = {};
  l_NodesArray002 = [];

  l_LinksArray002 = [];
  l_LinksObj002 = {};
  l_PIIObj002 = {};

  l_TreeType = gAllObj["KeyVal"]["TreeType"];
  fnSysLog("l_TreeType:" + l_TreeType);
  l_SelectedValue = JSON.parse(
    JSON.stringify(gAllObj["CurrentMeta"]["MySelectedValue"])
  );
  fnSysLog("l_SelectedValue:" + l_SelectedValue);
  l_MaxTreeLimit = gAllObj["ChartOptions"]["Level"];
  for (i = 0; i < l_DataArr.length; i++) {
    l_RadiusMul = gAllObj["ChartOptions"]["RadiusDiff"] / 10;
    l_NodeIdx = 0;
    l_rowJson = l_DataArr[i];
    l_FieldIdxJson["PCT_OK"];
    if (l_FieldIdxJson.hasOwnProperty("RADIUS_SIZE")) {
      l_defRadius = gAllObj["ChartOptions"]["RadiusMain"];
    } else {
      l_defRadius = gAllObj["ChartOptions"]["RadiusMain"];
    }

    l_treeLevel = parseInt(l_rowJson[l_FieldIdxJson["TREE_LEVEL"]]);
    if (l_treeLevel <= l_MaxTreeLimit) {
      l_PctDone = parseInt(l_rowJson[l_FieldIdxJson["PCT_OK"]]);
      l_PctRemain = 100 - l_PctDone;
      l_fontSize = "16px";
      l_descNumber = l_rowJson[l_FieldIdxJson["COUNT_FIELD"]];
      if (l_descNumber == "0" || l_descNumber == "") {
        l_descNumber = "";
      }
      l_descNumber = format("#,##0.##", l_descNumber);
      l_Group = parseInt(l_rowJson[l_FieldIdxJson["TREE_LEVEL"]]) + 1;
      l_fontSize =
        Math.max(
          gAllObj["ChartOptions"]["RadiusMin"],
          gAllObj["ChartOptions"]["RadiusMax"] -
            parseInt(l_rowJson[l_FieldIdxJson["TREE_LEVEL"]]) * 1
        ) + "px";
      l_fontStyle = "N";
      if (l_treeLevel <= l_MaxTreeLimit - 1) {
        l_fontStyle = "B";
      }

      if (!l_RoleObj.hasOwnProperty(l_rowJson[l_FieldIdxJson["FINAL_CODE"]])) {
        l_ItemJson = {
          id: l_rowJson[l_FieldIdxJson["FINAL_CODE"]],
          count_field: l_rowJson[l_FieldIdxJson["COUNT_FIELD"]],
          count_ok: l_rowJson[l_FieldIdxJson["COUNT_OK"]],
          fontSize: l_fontSize,
          fontStyle: l_fontStyle,
          desc: l_rowJson[l_FieldIdxJson["CRITERIA_DESC"]],
          descNumber: l_descNumber,
          itemtype: "ROLE",
          radius: Math.max(
            gAllObj["ChartOptions"]["Level"] +
              l_defRadius -
              l_RadiusMul * parseInt(l_rowJson[l_FieldIdxJson["TREE_LEVEL"]]),
            2
          ),
          group: l_Group,
          pieChart: [
            { color: l_Group, percent: l_PctRemain },
            { color: 24, percent: l_PctDone },
          ],
        };
        l_NodesArray.push(l_ItemJson);
        l_NodeIdx = l_NodesArray.length - 1;
        l_RoleObj[l_rowJson[l_FieldIdxJson["FINAL_CODE"]]] = l_NodeIdx;
        l_NodesObj[l_rowJson[l_FieldIdxJson["FINAL_CODE"]]] = l_NodeIdx;
        l_myParentCode = l_rowJson[l_FieldIdxJson["FINAL_PARENT_CODE"]];
        if (
          l_myParentCode == "." &&
          !l_RoleObj.hasOwnProperty(l_SelectedValue)
        ) {
          l_myParentCode = l_SelectedValue;
          l_ItemJson = {
            id: l_myParentCode,
            count_field: l_rowJson[l_FieldIdxJson["COUNT_FIELD"]],
            count_ok: l_rowJson[l_FieldIdxJson["COUNT_OK"]],
            fontSize: "18px",
            fontStyle: "B",
            desc: l_myParentCode,
            descNumber: "",
            itemtype: "ROLE",
            radius: gAllObj["ChartOptions"]["RadiusMax"],
            group: 1,
            pieChart: [{ color: 1, percent: 100 }],
          };
          l_NodesArray.push(l_ItemJson);
          l_NodeIdx = l_NodesArray.length - 1;
          l_RoleObj[l_myParentCode] = l_NodeIdx;
          l_NodesObj[l_myParentCode] = l_NodeIdx;
        }
        if (l_myParentCode == ".") {
          l_myParentCode = l_SelectedValue;
        }
        if (l_rowJson[l_FieldIdxJson["FINAL_CODE"]] != l_myParentCode) {
          l_LinkJson = {
            source: l_rowJson[l_FieldIdxJson["FINAL_CODE"]],
            target: l_myParentCode,
            value: 5,
            linktype: "ROLE_TABLE",
          };
          l_LinksArray.push(l_LinkJson);
          l_LinksObj = fnLinkAdd(l_LinksObj, l_LinkJson);
        }

        if (!l_RoleObj.hasOwnProperty(l_myParentCode)) {
          l_ItemJson = {
            id: l_myParentCode,
            count_field: l_rowJson[l_FieldIdxJson["COUNT_FIELD"]],
            count_ok: l_rowJson[l_FieldIdxJson["COUNT_OK"]],
            fontSize: l_fontSize,
            fontStyle: l_fontStyle,
            desc: l_rowJson[l_FieldIdxJson["FINAL_PARENT_DESC"]],
            descNumber: l_descNumber,
            itemtype: "ROLE",
            radius: Math.max(
              parseInt(l_rowJson[l_FieldIdxJson["MAX_LEVEL"]]) +
                l_defRadius -
                l_RadiusMul *
                  parseInt(l_rowJson[l_FieldIdxJson["TREE_LEVEL"]]) +
                1,
              2
            ),
            group: l_Group,
            pieChart: [
              { color: l_Group, percent: l_PctRemain },
              { color: 24, percent: l_PctDone },
            ],
          };
          l_NodesArray.push(l_ItemJson);
          l_NodeIdx = l_NodesArray.length - 1;
          l_RoleObj[l_myParentCode] = l_NodeIdx;
          l_NodesObj[l_myParentCode] = l_NodeIdx;
        }
      }
      if (
        l_rowJson[l_FieldIdxJson["DETAIL_CODE"]] !=
          l_rowJson[l_FieldIdxJson["FINAL_CODE"]] &&
        !l_TableObj002.hasOwnProperty(
          l_rowJson[l_FieldIdxJson["DETAIL_CODE"]]
        ) &&
        l_RoleObj.hasOwnProperty(l_rowJson[l_FieldIdxJson["FINAL_CODE"]])
      ) {
        l_LeafColor = 3;
        if (
          l_FieldIdxJson.hasOwnProperty("FINAL_ITEM_STATUS") &&
          l_rowJson[l_FieldIdxJson["FINAL_ITEM_STATUS"]] == "Y"
        ) {
          l_LeafColor = 24;
        }
        l_ItemJson = {
          id: l_rowJson[l_FieldIdxJson["DETAIL_CODE"]],
          count_field: l_rowJson[l_FieldIdxJson["COUNT_FIELD"]],
          count_ok: l_rowJson[l_FieldIdxJson["COUNT_OK"]],
          fontSize: "7px",
          fontStyle: "I",
          desc: l_rowJson[l_FieldIdxJson["FIELD_DESC"]],
          descNumber: "",
          itemtype: "FIELD",
          radius: 3,
          group: l_LeafColor,
          pieChart: [{ color: l_LeafColor, percent: 100 }],
        };
        l_NodesArray002.push(l_ItemJson);
        l_NodeIdx = l_NodesArray002.length - 1;
        l_TableObj002[l_rowJson[l_FieldIdxJson["DETAIL_CODE"]]] = l_NodeIdx;
        l_NodesObj002[l_rowJson[l_FieldIdxJson["DETAIL_CODE"]]] = l_NodeIdx;
        if (
          l_rowJson[l_FieldIdxJson["DETAIL_CODE"]] !=
          l_rowJson[l_FieldIdxJson["FINAL_CODE"]]
        ) {
          l_LinkJson = {
            source: l_rowJson[l_FieldIdxJson["DETAIL_CODE"]],
            target: l_rowJson[l_FieldIdxJson["FINAL_CODE"]],
            value: 1,
            linktype: "TABLE_FIELD",
          };
          l_LinksArray002.push(l_LinkJson);
          l_LinksObj002 = fnLinkAdd(l_LinksObj002, l_LinkJson);
        }
      }
    }
  }
  gAllObj["CurrentData2Meta"]["Nodes"] = {
    Obj: {
      links: {
        Main: l_LinksObj,
        Current: l_LinksObj,
        Tree: l_LinksObj002,
      },
      nodes: {
        Main: l_NodesObj,
        Current: l_NodesObj,
        Tree: l_NodesObj002,
      },
    },
    Array: {
      links: {
        Main: l_LinksArray,
        Current: l_LinksArray,
        Tree: l_LinksArray002,
      },
      nodes: {
        Main: l_NodesArray,
        Current: l_NodesArray,
        Tree: l_NodesArray002,
      },
    },
  };
  l_FinalJson = { nodes: l_NodesArray, links: l_LinksArray };
  fnSysLog(
    "l_FinalJson:" + JSON.stringify(gAllObj["CurrentData2Meta"]["Nodes"])
  );
  gAllObj["SampleCharts"]["ProgressForceChart001"] = l_FinalJson;
}
function fnLinkAdd(pMain, pAdd) {
  l_Main = JSON.parse(JSON.stringify(pMain));
  l_Add = JSON.parse(JSON.stringify(pAdd));
  if (!l_Main.hasOwnProperty("LinkTo")) {
    l_Main = { LinkTo: {}, LinkFrom: {} };
  }
  if (!l_Main["LinkTo"].hasOwnProperty(l_Add.source)) {
    l_Main["LinkTo"][l_Add.source] = {};
  }
  l_Main["LinkTo"][l_Add.source][l_Add.target] = l_Add;
  if (!l_Main["LinkFrom"].hasOwnProperty(l_Add.target)) {
    l_Main["LinkFrom"][l_Add.target] = {};
  }
  l_Main["LinkFrom"][l_Add.target][l_Add.source] = l_Add;
  return l_Main;
}
function fnMeta2TreeChart() {
  l_FieldIdxJson = gAllObj["CurrentData2Meta"]["Meta"]["FieldIndex"];
  l_DataArr = gAllObj["CurrentData2Meta"]["Data"]["Origin"];
  l_NodesObj = {};
  l_TableObj = {};
  l_FieldObj = {};
  l_RoleObj = {};
  l_NodesArray = [];
  l_LinksArray = [];
  l_LinksObj = {};
  l_PIIObj = {};
  l_TreeType = gAllObj["KeyVal"]["TreeType"];
  fnSysLog("l_TreeType:" + l_TreeType);
  for (i = 0; i < l_DataArr.length; i++) {
    l_NodeIdx = 0;
    l_rowJson = l_DataArr[i];
    l_RoleCode = l_rowJson[l_FieldIdxJson["ROLECODE"]];
    l_TableName = l_rowJson[l_FieldIdxJson["FINAL_TABLE_DESC"]];
    l_ColumnName = l_rowJson[l_FieldIdxJson["FINAL_FIELD_DESC"]];
    l_FieldGroup = l_rowJson[l_FieldIdxJson["PROTECT_FIELDTYPE"]];
    l_FieldProtect = l_rowJson[l_FieldIdxJson["PROTECTTYPE"]];

    l_id = l_RoleCode + "." + l_TableName + "." + l_ColumnName;
    if (!l_RoleObj.hasOwnProperty(l_RoleCode)) {
      l_ItemJson = {
        id: l_RoleCode,
        fontSize: "12px",
        fontStyle: "B",
        desc: l_RoleCode,
        itemtype: "ROLE",
        radius: gAllObj["ChartOptions"]["RadiusMain"],
        group: 1,
        pieChart: [{ color: 1, percent: 100 }],
        x: gAllObj["ChartOptions"]["width"] / 2,
        y: gAllObj["ChartOptions"]["height"] / 2,
      };
      l_NodesArray.push(l_ItemJson);
      l_NodeIdx = l_NodesArray.length - 1;
      l_RoleObj[l_RoleCode] = l_NodeIdx;
      l_NodesObj[l_RoleCode] = l_NodeIdx;
    }
    if (!l_TableObj.hasOwnProperty(l_TableName)) {
      l_ItemJson = {
        id: l_TableName,
        fontSize: "10px",
        fontStyle: "B",
        desc: l_TableName,
        itemtype: "TABLE",
        radius: 3,
        group: 2,
        pieChart: [{ color: 1, percent: 100 }],
        x: gAllObj["ChartOptions"]["width"] / 2,
        y: gAllObj["ChartOptions"]["height"] / 2,
      };
      l_NodesArray.push(l_ItemJson);
      l_NodeIdx = l_NodesArray.length - 1;
      l_TableObj[l_TableName] = l_NodeIdx;
      l_LinkJson = {
        source: l_TableName,
        target: l_RoleCode,
        value: 5,
        linktype: "ROLE_TABLE",
      };
      l_LinksObj = fnLinkAdd(l_LinksObj, l_LinkJson);
      l_LinksArray.push(l_LinkJson);
      l_NodesObj[l_TableName] = l_NodeIdx;
    }
    l_fieldColor = 3;
    if (l_FieldProtect == "MAP") {
      l_fieldColor = 6;
      if (l_FieldGroup != "") {
        if (!l_PIIObj.hasOwnProperty(l_FieldGroup)) {
          l_PIIObj[l_FieldGroup] = {};
        }
        l_PIIObj[l_FieldGroup][l_id] = l_id;
      }
    } else if (l_FieldProtect == "MASK") {
      l_fieldColor = 0;
    }

    if (l_TreeType != "Table") {
      if (
        l_FieldProtect == "MASK" ||
        l_FieldProtect == "MAP" ||
        l_TreeType != "PII"
      ) {
        l_ItemJson = {
          id: l_id,
          fontSize: "8px",
          fontStyle: "I",
          desc: l_ColumnName,
          itemtype: "FIELD",
          radius: 3,
          group: l_fieldColor,
          pieChart: [{ color: l_fieldColor, percent: 100 }],
          x: gAllObj["ChartOptions"]["width"] / 2,
          y: gAllObj["ChartOptions"]["height"] / 2,
        };
        if (l_FieldProtect == "MASK" || l_FieldProtect == "MAP") {
          l_ItemJson["radius"] = 4;
          l_ItemJson["fontSize"] = "8px";
          l_ItemJson["fontStyle"] = "B";
        }
        l_NodesArray.push(l_ItemJson);
        l_NodeIdx = l_NodesArray.length - 1;
        l_FieldObj[l_id] = l_NodeIdx;
        l_LinkJson = {
          source: l_id,
          target: l_TableName,
          value: 1,
          linktype: "TABLE_FIELD",
        };
        l_LinksObj = fnLinkAdd(l_LinksObj, l_LinkJson);
        l_LinksArray.push(l_LinkJson);
        l_NodesObj[l_id] = l_NodeIdx;
      }
    }
  }
  gAllObj["CurrentData2Meta"]["Nodes"] = {
    Obj: {
      links: {
        Main: l_LinksObj,
        Current: l_LinksObj,
      },
      nodes: {
        Main: l_NodesObj,
        Current: l_NodesObj,
      },
    },
    Array: {
      links: {
        Main: l_LinksArray,
        Current: l_LinksArray,
      },
      nodes: {
        Main: l_NodesArray,
        Current: l_NodesArray,
      },
    },
  };

  l_FinalJson = { nodes: l_NodesArray, links: l_LinksArray };
  fnSysLog("l_FinalJson:" + JSON.stringify(l_FinalJson));
  gAllObj["SampleCharts"]["ProgressForceChart001"] = l_FinalJson;
}
function fnUpdateNodesTimer() {
  fnUpdateNodes();
  l_Nodes = JSON.parse(JSON.stringify(gAllObj["CurrentData2Meta"]["Nodes"]));
  l_CurrNodesArray = l_Nodes["Array"]["nodes"]["Current"];
  gAllObj["SampleCharts"]["ProgressForceChart001"]["nodes"] = l_CurrNodesArray;
  fnRedrawNode();
}
function fnUpdateNodes() {
  l_Nodes = JSON.parse(JSON.stringify(gAllObj["CurrentData2Meta"]["Nodes"]));
  l_MainNodesObj = l_Nodes["Obj"]["nodes"]["Main"];
  l_MainLinksObj = l_Nodes["Obj"]["links"]["Main"];
  l_CurrNodesObj = l_Nodes["Obj"]["nodes"]["Current"];
  l_CurrLinksObj = l_Nodes["Obj"]["links"]["Current"];
  l_TreeNodesObj = l_Nodes["Obj"]["nodes"]["Tree"];
  l_TreeLinksObj = l_Nodes["Obj"]["links"]["Tree"];

  l_MainNodesArray = l_Nodes["Array"]["nodes"]["Main"];
  l_MainLinksArray = l_Nodes["Array"]["links"]["Main"];
  l_CurrNodesArray = l_Nodes["Array"]["nodes"]["Current"];
  l_CurrLinksArray = l_Nodes["Array"]["links"]["Current"];
  l_TreeNodesArray = l_Nodes["Array"]["nodes"]["Tree"];
  l_TreeLinksArray = l_Nodes["Array"]["links"]["Tree"];

  fnSysLog("fnUpdateNodes:Start");
  for (i = 0; i < l_CurrNodesArray.length; i++) {
    l_RowObj = JSON.parse(JSON.stringify(l_CurrNodesArray[i]));

    if (
      l_RowObj.hasOwnProperty("count_field") &&
      l_RowObj.hasOwnProperty("count_ok") &&
      parseInt(l_RowObj["count_field"]) > 0 &&
      l_RowObj["count_ok"] != ""
    ) {
      l_count_field = parseInt(l_RowObj["count_field"]);
      l_count_ok = parseInt(l_RowObj["count_ok"]);
      l_count_ok += 1;
      l_count_ok = Math.min(l_count_ok, l_count_field);
      l_pct = 0;
      if (l_count_field > 0) {
        l_pct = (100 * l_count_ok) / l_count_field;
      }
      fnSysLog("fnUpdateNodes:id=" + l_RowObj["id"]);
      fnSysLog("fnUpdateNodes:count_field=" + l_RowObj["count_field"]);
      fnSysLog("fnUpdateNodes:count_ok=" + l_RowObj["count_ok"]);
      fnSysLog("fnUpdateNodes:l_pct=" + l_pct);
      l_RowObj["count_field"] = l_count_field;
      l_RowObj["count_ok"] = l_count_ok;
      if (l_RowObj.hasOwnProperty("pieChart")) {
        l_pieArray = l_RowObj["pieChart"];
        if (l_pieArray.length > 1) {
          l_pieArray[0]["percent"] = 100 - l_pct;
          l_pieArray[1]["percent"] = l_pct;
          l_RowObj["pieChart"] = JSON.parse(JSON.stringify(l_pieArray));
        }
      }
      l_CurrNodesArray[i] = JSON.parse(JSON.stringify(l_RowObj));
    }
  }
  gAllObj["CurrentData2Meta"]["Nodes"]["Array"]["nodes"]["Current"] =
    JSON.parse(JSON.stringify(l_CurrNodesArray));
  gAllObj["CurrentData2Meta"]["Nodes"]["Array"]["links"]["Current"] =
    JSON.parse(JSON.stringify(l_CurrLinksArray));
  /*
  fnSysLog("fnUpdateNodes:l_NodesArray="+JSON.stringify(l_CurrNodesArray));
  fnSysLog("fnUpdateNodes:l_NodesArray="+JSON.stringify(l_CurrLinksArray));
  */
}
function fnAddNodeLeaves(pRootCode, pNodeCode) {
  fnSysLog("fnAddNodeLeaves:root=" + pRootCode + "~node=" + pNodeCode);
  if (!gAllObj["CurrentData2Meta"].hasOwnProperty("Nodes")) {
    fnSysLog("fnAddNodeLeaves:no Nodes");
    return;
  }
  l_Nodes = JSON.parse(JSON.stringify(gAllObj["CurrentData2Meta"]["Nodes"]));
  l_MainNodesObj = l_Nodes["Obj"]["nodes"]["Main"];
  l_MainLinksObj = l_Nodes["Obj"]["links"]["Main"];
  l_CurrNodesObj = l_Nodes["Obj"]["nodes"]["Current"];
  l_CurrLinksObj = l_Nodes["Obj"]["links"]["Current"];
  l_TreeNodesObj = l_Nodes["Obj"]["nodes"]["Tree"];
  l_TreeLinksObj = l_Nodes["Obj"]["links"]["Tree"];

  l_MainNodesArray = l_Nodes["Array"]["nodes"]["Main"];
  l_MainLinksArray = l_Nodes["Array"]["links"]["Main"];
  l_CurrNodesArray = l_Nodes["Array"]["nodes"]["Current"];
  l_CurrLinksArray = l_Nodes["Array"]["links"]["Current"];
  l_TreeNodesArray = l_Nodes["Array"]["nodes"]["Tree"];
  l_TreeLinksArray = l_Nodes["Array"]["links"]["Tree"];

  if (
    !l_MainNodesObj.hasOwnProperty(pNodeCode) ||
    !l_MainNodesObj.hasOwnProperty(pRootCode)
  ) {
    fnSysLog("fnAddNodeLeaves:no Root");
    return;
  }
  /*
  if ((l_CurrNodesArray.length!=l_MainNodesArray.length)&&(l_CurrNodesArray.length>0)&&(l_CurrNodesArray[0].id==pNodeCode))
  {
      fnSysLog("fnAddNodeLeaves:return Root");
      return;
  }
  */
  l_FieldIdxJson = gAllObj["CurrentData2Meta"]["Meta"]["FieldIndex"];
  l_NodesArray = l_CurrNodesArray;
  l_LinksArray = l_CurrLinksArray;

  l_RootIdx = l_MainNodesObj[pRootCode];
  l_RootObj = l_MainNodesArray[l_RootIdx];
  l_NodeIdx = l_MainNodesObj[pNodeCode];
  l_NodeObj = l_MainNodesArray[l_NodeIdx];
  l_Level = l_NodeObj[l_FieldIdxJson["TREE_LEVEL"]];
  fnSysLog("fnAddNodeLeaves:l_TreeNodesObj=" + JSON.stringify(l_TreeNodesObj));
  fnSysLog("fnAddNodeLeaves:l_TreeLinksObj=" + JSON.stringify(l_TreeLinksObj));
  if (l_TreeLinksObj["LinkFrom"].hasOwnProperty(pNodeCode)) {
    var l_ChildNodesList = {};
    l_ChildNodesList = l_TreeLinksObj["LinkFrom"][pNodeCode];
    fnSysLog(
      "fnAddNodeLeaves:l_ChildNodesList=" + JSON.stringify(l_ChildNodesList)
    );
    var l_key = "";
    /*
    l_NodesArray=JSON.parse(JSON.stringify(gAllObj["CurrentData2Meta"]["Nodes"]["Array"]["nodes"]["Current"]));
    l_LinksArray=JSON.parse(JSON.stringify(gAllObj["CurrentData2Meta"]["Nodes"]["Array"]["links"]["Current"]));
    */
    for (l_key in l_ChildNodesList) {
      if (l_ChildNodesList.hasOwnProperty(l_key)) {
        l_NodeIdx = l_TreeNodesObj[l_key];
        l_NodeObj = l_TreeNodesArray[l_NodeIdx];
        l_LinkObj = l_ChildNodesList[l_key];

        l_NodesArray.push(l_NodeObj);
        l_LinksArray.push(l_LinkObj);
      }
    }
    gAllObj["CurrentData2Meta"]["Nodes"]["Array"]["nodes"]["Current"] =
      JSON.parse(JSON.stringify(l_NodesArray));
    gAllObj["CurrentData2Meta"]["Nodes"]["Array"]["links"]["Current"] =
      JSON.parse(JSON.stringify(l_LinksArray));
    fnSysLog("fnAddNodeLeaves:l_NodesArray=" + JSON.stringify(l_NodesArray));
    fnSysLog("fnAddNodeLeaves:l_NodesArray=" + JSON.stringify(l_LinksArray));
  } else {
    if (l_NodesArray.length <= 0) {
      return;
    }
    l_myMainNode = l_NodesArray[0];
    l_Diff = gAllObj["ChartOptions"]["RadiusMax"] - l_myMainNode["radius"];
    for (k = 0; k < l_NodesArray.length; k++) {
      l_NodesArray[k]["radius"] += l_Diff;
    }
    gAllObj["CurrentData2Meta"]["Nodes"]["Array"]["nodes"]["Current"] =
      JSON.parse(JSON.stringify(l_NodesArray));
    gAllObj["CurrentData2Meta"]["Nodes"]["Array"]["links"]["Current"] =
      JSON.parse(JSON.stringify(l_LinksArray));
  }
}

function fnNodes2Root(pRootCode, pNodeCode) {
  fnSysLog("fnNodes2Root:root=" + pRootCode + "~node=" + pNodeCode);
  if (!gAllObj["CurrentData2Meta"].hasOwnProperty("Nodes")) {
    return;
  }
  l_Nodes = JSON.parse(JSON.stringify(gAllObj["CurrentData2Meta"]["Nodes"]));
  l_MainNodesObj = l_Nodes["Obj"]["nodes"]["Main"];
  l_MainLinksObj = l_Nodes["Obj"]["links"]["Main"];
  l_CurrNodesObj = l_Nodes["Obj"]["nodes"]["Current"];
  l_CurrLinksObj = l_Nodes["Obj"]["links"]["Current"];

  l_MainNodesArray = l_Nodes["Array"]["nodes"]["Main"];
  l_MainLinksArray = l_Nodes["Array"]["links"]["Main"];
  l_CurrNodesArray = l_Nodes["Array"]["nodes"]["Current"];
  l_CurrLinksArray = l_Nodes["Array"]["links"]["Current"];
  if (
    !l_MainNodesObj.hasOwnProperty(pNodeCode) ||
    !l_MainNodesObj.hasOwnProperty(pRootCode)
  ) {
    return;
  }
  if (
    l_CurrNodesArray.length != l_MainNodesArray.length &&
    l_CurrNodesArray.length > 0 &&
    l_CurrNodesArray[0].id == pNodeCode
  ) {
    gAllObj["CurrentData2Meta"]["Nodes"]["Array"]["nodes"]["Current"] =
      JSON.parse(JSON.stringify(l_MainNodesArray));
    gAllObj["CurrentData2Meta"]["Nodes"]["Array"]["links"]["Current"] =
      JSON.parse(JSON.stringify(l_MainLinksArray));
    return;
  }
  l_NodesArray = l_CurrNodesArray;
  l_LinksArray = l_CurrLinksArray;

  l_RootIdx = l_MainNodesObj[pRootCode];
  l_RootObj = l_MainNodesArray[l_RootIdx];
  l_NodeIdx = l_MainNodesObj[pNodeCode];
  l_NodeObj = l_MainNodesArray[l_NodeIdx];
  if (pNodeCode == pRootCode) {
    l_NodesArray = [];
    l_NodesArray.push(l_RootObj);
    l_LinksArray = [];
    gAllObj["CurrentData2Meta"]["Nodes"]["Array"]["nodes"]["Current"] =
      JSON.parse(JSON.stringify(l_NodesArray));
    gAllObj["CurrentData2Meta"]["Nodes"]["Array"]["links"]["Current"] =
      JSON.parse(JSON.stringify(l_LinksArray));
  }
  if (l_MainLinksObj["LinkFrom"].hasOwnProperty(pNodeCode)) {
    var l_ChildNodesList = {};
    l_ChildNodesList = l_MainLinksObj["LinkFrom"][pNodeCode];

    var l_key = "";
    for (l_key in l_ChildNodesList) {
      //fnSysLog("fnNodes2Root:l_ChildNodesList="+JSON.stringify(l_ChildNodesList));
      //fnSysLog("fnNodes2Root:l_key="+l_key);
      if (l_ChildNodesList.hasOwnProperty(l_key)) {
        //fnSysLog("fnNodes2Root:l_key(OK)="+l_key);
        l_NodeIdx = l_MainNodesObj[l_key];
        l_NodeObj = l_MainNodesArray[l_NodeIdx];
        l_LinkObj = l_ChildNodesList[l_key];
        l_NodesArray = JSON.parse(
          JSON.stringify(
            gAllObj["CurrentData2Meta"]["Nodes"]["Array"]["nodes"]["Current"]
          )
        );
        l_LinksArray = JSON.parse(
          JSON.stringify(
            gAllObj["CurrentData2Meta"]["Nodes"]["Array"]["links"]["Current"]
          )
        );
        l_NodesArray.push(l_NodeObj);
        l_LinksArray.push(l_LinkObj);

        gAllObj["CurrentData2Meta"]["Nodes"]["Array"]["nodes"]["Current"] =
          JSON.parse(JSON.stringify(l_NodesArray));
        gAllObj["CurrentData2Meta"]["Nodes"]["Array"]["links"]["Current"] =
          JSON.parse(JSON.stringify(l_LinksArray));
        fnNodes2Root(pRootCode, l_key);
      }
    }
  }
}
function fnSocketOnData(data) {
  $.LoadingOverlay("hide");
  $("#progress_line").css("width", "98%");
  setTimeout(() => {
    $("#uploadProgressPopup").modal("hide");
  }, 100);
  //fnSysLog("++++++++++++++++++++++++++: TUNGHTTEST");
  //fnSysLog("++++++++++++++++++++++++++: new"+JSON.stringify(data));
  l_header = data.UserHeader;
  //fnSysLog("data.UserHeader:"+JSON.stringify(l_header));

  //Sonvh ~ 20260809 ~ Ket qua Import tham so (Editor)
  if (
    typeof gParamFileImportInFlight !== "undefined" &&
    gParamFileImportInFlight &&
    data.UserHeader &&
    data.UserHeader.MyAction == "UPDATE" &&
    data.UserHeader.TableName == "PARATB_ENGINE_CALCMAP001"
  ) {
    gParamFileImportInFlight = false;
    fnHandleParamFileImportResponse(data);
  }

  //Sonvh ~ 20260810 ~ Ket qua check PURPOSE_CODE ton tai (Editor)
  if (
    typeof gParamFileCheckExistInFlight !== "undefined" &&
    gParamFileCheckExistInFlight &&
    data.UserHeader &&
    data.UserHeader.MyAction == "SELECT" &&
    data.UserHeader.SpecialMission == "CheckParamFileExists"
  ) {
    gParamFileCheckExistInFlight = false;
    fnHandleCheckParamFileExistsResponse(data);
  }

  if (data.UserHeader.MyAction == "REPORT") {
    //fnSysLog("Report:"+JSON.stringify(data));
    fnPrepareReport(data);
  }
  //TUNGHT ADDED TO CREATE UNIQUE CONTRAIN, TURN ON POP UP 8AUG2023 START
  else if ((data.UserHeader.MyAction == "UPDATE") && (gAllObj["CurrentMeta"]["MyTable"] == "PARATB_ENGINE_CALCMAP001")) {
    l_DataArr = data["Data"];
    if (l_DataArr.length <= 0) {
      return;
    }
    l_MainObj = l_DataArr[0];
    
 
	
	
    //fnSysLog('l_MainObj:'+JSON.stringify(l_MainObj));
    if (l_MainObj && l_MainObj.hasOwnProperty("SpecialMessage")) {
      if (l_MainObj["SpecialMessage"]["Error"]) {
        l_report_view = l_MainObj["SpecialMessage"]["Error"];
      } else {
        l_report_view = {};
      }
      //fnSysLog('l_report_view:'+JSON.stringify(l_report_view));
      l_report_final = JSON.stringify(l_report_view);

      //HTT Add validate at PARATB_ENGINE_CALCMAP001 start
      if (l_report_final.includes("ORA-20001")) {
        $("#commonAlertContent").text("Thêm bản ghi mới không thành công, giá trị trường Destination view đã tồn tại!");
        $("#commonModal").modal("show");
      }

      if (l_report_final.includes("ORA-20002")) {
        $("#commonAlertContent").text("Thêm bản ghi mới không thành công, bảng khai báo trong Table From phải được khai báo trong Menu Mô Tả Bảng!");
        $("#commonModal").modal("show");
      }

      if (l_report_final.includes("ORA-20003")) {
        $("#commonAlertContent").text("Thêm bản ghi mới không thành công, bảng khai báo trong Table To phải được khai báo trong Menu Mô Tả Bảng!");
        $("#commonModal").modal("show");
      }
	  
	  if (l_report_final.includes("ORA-20004") && gAllObj["CurrentMeta"]["MyTable"] != "DUAL") {
        $("#commonAlertContent").text("Thêm bản ghi mới không thành công, bảng khai báo trong Table From không tồn tại!");
        $("#commonModal").modal("show");
      }
	  
	  if (l_report_final.includes("ORA-20005")) {
        $("#commonAlertContent").text("Thêm bản ghi mới không thành công, bảng khai báo trong Table To không tồn tại!");
        $("#commonModal").modal("show");
      }
	  /* if (l_report_final.includes("ORA-20004")) {
        $("#commonAlertContent").text("Thêm bản ghi mới không thành công, giá trị trường Field formula không được nhập exists hoac in (select) !");
        $("#commonModal").modal("show");
      } */

      //HTT Add validate at PARATB_ENGINE_CALCMAP001 end

	  else {
        $("#btnTableSearch").click();
      }
    }
	$("#btnTableSearch").click();
  }

  //TUNGHT ADDED TO CREATE UNIQUE CONTRAIN, TURN ON POP UP 8AUG2023 END
  
  
  else if (data.UserHeader.MyAction == "SELECT"
	|| data.UserHeader.MyAction == "CREATE VIEW"//Sonvh~Bổ sung thêm CreateView~20251226 
	|| data.UserHeader.MyAction == "DROP VIEW"//Sonvh~Bổ sung thêm DropView~20260415
  ) {
    console.log(data)
    let btnSearch = document.getElementById("btnTableSearch");
    if (btnSearch) {
        btnSearch.disabled = false;
    }
    if (data.UserHeader["SpecialMission"] == "No") {
      fnSysLog("Search case...");
      //fnSysLog("Done Searching...");
      //l_tableHeader = data.Data[0].FieldList;
      l_tableData = data.Data[0].Data;
      //fnSysLog("xp --------------- l_tableData 20/11. " + JSON.stringify(l_tableData));

      gAllArr["DataTables"]["MainTable"] = l_tableData;

      // if (!l_tableData.length) {
      //   $("#modalWarningSearchNoData").modal("show");
      // }

      fnData2Key();

      if ("TabulatorIDE" in data.UserHeader) {
        fnShowTabulator(data);
		//TuanBA~VNPT~RemoveDuplicatedSetData~20251017~BEGIN
        //gTableIDE.setData(l_tableData);
        //if (
        //  l_tableData !== null &&
        //  l_tableData !== undefined &&
        //  !isArrayWithEmptyObject(l_tableData)
        //) {
        //  gTableIDE.setData(l_tableData);
        //}
		//TuanBA~VNPT~RemoveDuplicatedSetData~20251017~END
      } else if ("TabulatorIDEAll" in data.UserHeader) {
        // gTableIDEAll.setData(l_tableData);
        let currentMilliseconds = new Date().getTime();
        // gTableIDEAll.download("xlsx", l_User+"_" + currentMilliseconds + ".xlsx");
        // gTableIDE = "";
      } else {
       // fnSysLog("xp --------------- l_tableData 20/11. " + JSON.stringify(l_tableData));
        gTable.setData(l_tableData);
      }
      //fnSysLog("Done Setting Data...");
    } else {
      //fnSysLog("Other cases...");

      gAllObj["SpecialData"][data.UserHeader["SpecialMission"]] = data;
      fnSysLog("SpecialMission:"+data.UserHeader["SpecialMission"]);
      //Thienlv~DRDVisualize~20251001~BEGIN
      if (data.UserHeader["SpecialMission"] == "Visualize_ERD") {
        console.log("DATA DAY: " + JSON.stringify(data['Data'][0]))
        const metaJSON = JSON.stringify(data['Data'][0]);
        // openJsPlumbTestPopup()
        //openERDPopup(metaJSON);
        openERDModal(metaJSON);
      }
      //Thienlv~DRDVisualize~20251001~END
	  //TuanBA~VNPT~AddContextMenuForEditor~20260130~BEGIN
      if (data.UserHeader["SpecialMission"] == "Editor_ERD") {
        if(data['Data'][0]['Data'].length > 0){
          const metaObj = data['Data'][0];
          // Find unique table names that already exist in metaObj.Data
          const existingTables = new Set();
          metaObj.Data.forEach(row => {
            if (row["0"]) {
              existingTables.add(row["0"]);
            }
            if (row["1"]) {
              existingTables.add(row["1"]);
            }
          });

          // Find existing table-field combinations in metaObj.Data
          const existingTableFieldPairs = new Set();
          metaObj.Data.forEach(row => {
            if (row["0"] && row["2"]) {
              existingTableFieldPairs.add(`${row["0"]}::${row["2"]}`);
            }
            if (row["1"] && row["3"]) {
              existingTableFieldPairs.add(`${row["1"]}::${row["3"]}`);
            }
          });

          // Process the schema and add new data entries only for existing tables
          const schema = gAllObj["DatabaseExplorerSchema"];

          schema.forEach(table => {
            // Skip empty strings or invalid entries
            if (!table || typeof table !== 'object' || !table.name || !table.children) {
              return;
            }
            
            const tableName = table.name;
            
            // Only process if this table is already in metaObj
            if (existingTables.has(tableName)) {
              
              // Add each field from the table
              table.children.forEach(field => {
                if (field && field.name) {
                  const pairKey = `${tableName}::${field.name}`;
                  
                  // Only add if this table-field combination doesn't already exist
                  if (!existingTableFieldPairs.has(pairKey)) {
                    metaObj.Data.push({
                      "0": tableName,
                      "1": "",  // Empty as we don't have TABLE_TO information
                      "2": field.name,
                      "3": ""   // Empty as we don't have FIELD_TO_REG information
                    });
                  }
                }
              });
            }
          });
          console.log(metaObj);
          const metaJSON = JSON.stringify(metaObj);  
          const notification = document.getElementById("copy-notification");
          if(notification){   
            notification.classList.remove('show');
            notification.remove();
          }
          fnShowTableDetailsModal(metaJSON);
        }else{
          fnShowNotification("Không có dữ liệu!", "danger");
        }
      }
      //TuanBA~VNPT~AddContextMenuForEditor~20260130~END

      if (data.UserHeader["SpecialMission"] == "GetAllRoles") {
        //fnSysLog(data.UserHeader["SpecialMission"]+"="+JSON.stringify(data));
      }
      if (data.UserHeader["SpecialMission"] == "GetRelationTree") {
         fnSysLog(data.UserHeader["SpecialMission"]+"="+JSON.stringify(data));
        fnData2Meta(data);
        fnMeta2TreeChart002();
        fnDisplayRelationChart001("divChartProduct");
        //setInterval(fnUpdateNodesTimer, 3000);
        return;
      }
      if (data.UserHeader["SpecialMission"] == "GetRelationChart") {
        fnSysLog(data.UserHeader["SpecialMission"]+"="+JSON.stringify(data));
        fnData2Meta(data);
        fnMeta2TreeChart();
        fnDisplayRelationChart001("divChartProduct");
        return;
      }
      l_AllUserMenuTabs = gAllObj["AllUserMenuTabs"];
      if (data.UserHeader["SpecialMission"] == "GetAllTableTabs") {
        //fnSysLog(data.UserHeader["SpecialMission"]+"="+JSON.stringify(data));
        l_ObjTableDef = JSON.parse(
          JSON.stringify(
            gAllObj["UserPrivileges"]["GetUserField"]["TableDefArray"]
          )
        );
        l_CurrentMenu = gAllObj["CurrentMeta"]["MyMenu"];
        l_CurrentMenuTabs =
          gAllObj["UserPrivileges"]["GetTableTabs"]["TableList"];
        l_MyMenuTabs = l_CurrentMenuTabs[l_CurrentMenu];
        l_cnt = 0;
        l_ArrTabsDesc = data["UserHeader"]["SpecialMessage"]["CodeArray"];
        l_ArrTabsData = data["Data"];
        l_JsonTableIndex = {};
        for (i = 0; i < l_ArrTabsDesc.length; i++) {
          l_JsonTableIndex[l_ArrTabsDesc[i]] = i;
        }
        for (var l_idx in l_MyMenuTabs) {
          l_cnt += 1;
          l_strCnt = "" + l_cnt;
          if (l_MyMenuTabs.hasOwnProperty(l_strCnt)) {
            l_MyTab = l_MyMenuTabs[l_strCnt];
            l_TableDesc = l_MyTab["TabDesc"];
            l_TableName = l_MyTab["TableName"];
            l_TableEdit = l_MyTab["FlagEdit"];

            l_TableIndex = l_JsonTableIndex[l_TableName];
            fnSysLog("l_TableName:" + l_TableName);
            fnSysLog("l_TableIndex:" + l_TableIndex);
            l_ObjTableDesc = l_ObjTableDef[l_TableName];
            l_TableDataArr = l_ArrTabsData[l_TableIndex]["Data"];
            l_TableDataRow = {};
            if (l_TableDataArr.length >= 1) {
              l_TableDataRow = l_TableDataArr[0];
            }

            fnSysLog("l_ObjTableDesc:" + JSON.stringify(l_ObjTableDesc));
            fnSysLog("l_TableDataRow:" + JSON.stringify(l_TableDataRow));
            fnTable2AllForm(
              l_ObjTableDesc,
              l_TableDataRow,
              "divTabsForm" + l_strCnt,
              l_TableEdit
            );
          }
        }

        return;
      }

      if (data.UserHeader["SpecialMission"] == "GetUserMenu") {
        fnSysLog("GetUserMenu cases...");
        return;
        fnBuildUserPrivileges(data.UserHeader["SpecialMission"]);
        fnGetUserRights(
          gAllObj["VarLists"]["UserName"],
          "VWSEC_USERROLE_MENUTABLES",
          "GetUserTable"
        );
        fnGetUserRights(
          gAllObj["VarLists"]["UserName"],
          "VWSEC_USERROLE_MENUFIELDS",
          "GetUserField"
        );
        fnGetUserRights(
          gAllObj["VarLists"]["UserName"],
          "VWSEC_USERROLE_MENUCODES",
          "GetUserCode"
        );
        fnGetUserRights(
          gAllObj["VarLists"]["UserName"],
          "VWSEC_USERROLE_REPORTS",
          "GetReport"
        );
        fnGetUserRights(
          gAllObj["VarLists"]["UserName"],
          "VWSEC_USERROLE_MENUTABLERULES",
          "GetTableRules"
        );
        fnGetUserRights(
          gAllObj["VarLists"]["UserName"],
          "VWSEC_USERROLE_MENUTABS001",
          "GetTableTabs"
        );
        fnGetUserRights(
          gAllObj["VarLists"]["UserName"],
          "VWSEC_ONLYROLE_PRIVILEGES",
          "GetRolePrivileges"
        );
      }
      if (data.UserHeader["SpecialMission"] == "GetAllUsers") {
        fnSysLog("GetAllUsers cases..." + JSON.stringify(data));

        try {
          l_CodeArray = JSON.parse(
            JSON.stringify(data.UserHeader["SpecialMessage"]["CodeArray"])
          );
          l_DataArray = JSON.parse(JSON.stringify(data.Data));
          fnSysLog("l_CodeArray.length =" + l_CodeArray.length);
          fnSysLog("l_DataArray.length =" + l_DataArray.length);
          for (l_idx = 0; l_idx < l_CodeArray.length; l_idx++) {
            l_CurrentCode = l_CodeArray[l_idx];
            fnSysLog("l_CodeArray[" + l_idx + "] =" + l_CurrentCode);
            //if (l_DataArray.length>=l_idx)
            {
              l_CurrentData = {};
              l_CurrentData["UserHeader"] = data.UserHeader;
              l_CurrentData["UserHeader"]["SpecialMission"] = l_CurrentCode;
              l_CurrentData["Data"] = [];
              l_CurrentData["Data"].push(l_DataArray[l_idx]);
              gAllObj["SpecialData"][l_CurrentCode] = l_CurrentData;
              console.log("Come here")
              fnBuildUserPrivileges(l_CurrentCode);
            }
          }
          fnMenuClick("ReportDisplay");
        } catch (e) {
          fnSysLog("GetAllUsers error..." + e);
        }
        //gAllObj["SpecialData"][data.UserHeader["SpecialMission"]]  =data;
      }

      if (
        l_AllUserMenuTabs.hasOwnProperty(data.UserHeader["SpecialMission"]) &&
        !gAllObj["AllUserMenuTabsDone"].hasOwnProperty(
          data.UserHeader["SpecialMission"]
        )
      ) {
        gAllObj["AllUserMenuTabsDone"][data.UserHeader["SpecialMission"]] =
          data.UserHeader["SpecialMission"];
        gAllObj["AllUserMenuDone"].push(data.UserHeader["SpecialMission"]);

        fnSysLog(
          "AllUserMenuDone count..." + gAllObj["AllUserMenuDone"].length
        );
        return;
        if (gAllObj["AllUserMenuDone"].length >= 6) {
          for (var l_key in l_AllUserMenuTabs) {
            fnBuildUserPrivileges(l_AllUserMenuTabs[l_key]);
            fnSysLog("fnBuildUserPrivileges =" + l_key);
          }
          fnMenuClick("ReportDisplay");
        }

        return;
      }
	  //TuanBA~VNPT~MetadataFunctionGetStaffList~20251016~BEGIN
      //if (data.UserHeader["SpecialMission"] == "MetadataGetStaffList") {
      //  gAllObj["MetadataStaffList"] = convertToKeyValue(data["Data"][0]["Data"]);	
      //}
      //TuanBA~VNPT~MetadataFunctionGetStaffList~20251016~END
	  //TuanBA~VNPT~GetAdditionalData~20251101~BEGIN
      if (data.UserHeader["SpecialMission"] == "GetAdditionalData") {
        let specialMessageList = data.UserHeader["SpecialMessage"]
		console.log("GetAdditionalData raw:", data);
		console.log("GetAdditionalData missions:", specialMessageList);
		console.log("GetAdditionalData results count:", data["Data"] ? data["Data"].length : "UNDEF");
		for(var x=0;x<specialMessageList.length;x++){
			//TuanBA~VNPT~MetadataFunctionGetStaffList~20251101~BEGIN
			if(specialMessageList[x] == "MetadataStaffList" && data["Data"][x] && data["Data"][x]["Data"]){
				gAllObj["MetadataStaffList"] = sortObjectValue(convertToKeyValue(data["Data"][x]["Data"], "0", "1", false, false, true));
			}
			//TuanBA~VNPT~MetadataFunctionGetStaffList~20251101~END
			//TuanBA~VNPT~MetadataFunctionGetKPIList~20251125~BEGIN
			if(specialMessageList[x] == "MetadataKPIList" && data["Data"][x] && data["Data"][x]["Data"]){
				gAllObj["MetadataKPIList"] = sortObjectValue(convertToKeyValue(data["Data"][x]["Data"], "0", "0", false, false, false));
				gAllObj["MetadataKPIListHeader"] = sortObjectValue(convertToKeyValue(data["Data"][x]["Data"], "0", "1", false, false, true));
			}
			//TuanBA~VNPT~MetadataFunctionGetKPIList~20251125~END
			
			//TuanBA3~VNPT~GetAdditionalInfoForDatagovScreen~20251101~BEGIN
			//getStaffList
			if(specialMessageList[x] == "DatagovStaffList" && data["Data"][x] && data["Data"][x]["Data"]){
				//gAllObj["DatagovStaffList"] = sortObjectValue(convertToKeyValue(data["Data"][x]["Data"], "2", "1", false, false, false));
				gAllObj["DatagovStaffBusinessStewardList"] = sortObjectValue(convertToKeyValue(data["Data"][x]["Data"], "2", "1", "4", "BUSINESS_STEWARD", false));
				//gAllObj["DatagovStaffDataOwnerList"] = sortObjectValue(convertToKeyValue(data["Data"][x]["Data"], "2", "1", "4", "DATA_OWNER", false));
			}
			
			//getDepartmentList
			if(specialMessageList[x] == "DatagovDepartmentList" && data["Data"][x] && data["Data"][x]["Data"]){
				gAllObj["DatagovDepartmentList"] = sortObjectValue(convertToKeyValue(data["Data"][x]["Data"], "0", "1", false, false, false));
			}
			
			//getHierarchyList
			if(specialMessageList[x] == "DatagovHierarchyList" && data["Data"][x] && data["Data"][x]["Data"]){
				gAllObj["DatagovHierarchyBusinessList"] 	= sortObjectValue(convertToKeyValue(data["Data"][x]["Data"], "1", "2", "0", "BUSINESS", true));
				gAllObj["DatagovHierarchyBusinessListFlat"] = sortObjectValue(convertToKeyValue(data["Data"][x]["Data"], "3", "2", "0", "BUSINESS", false));
				gAllObj["DatagovHierarchyBusinessListTree"] = flatJsonToNestedArrayByLevel(gAllObj["DatagovHierarchyBusinessListFlat"]);
				
				gAllObj["DatagovHierarchySectorList"]   	= sortObjectValue(convertToKeyValue(data["Data"][x]["Data"], "1", "2", "0", "SECTOR",   true));
				gAllObj["DatagovHierarchySectorListFlat"]  	= sortObjectValue(convertToKeyValue(data["Data"][x]["Data"], "3", "2", "0", "SECTOR",   false));
				gAllObj["DatagovHierarchySectorListTree"] = flatJsonToNestedArrayByLevel(gAllObj["DatagovHierarchySectorListFlat"]);
				
				gAllObj["DatagovHierarchyRegionList"]   	= sortObjectValue(convertToKeyValue(data["Data"][x]["Data"], "1", "2", "0", "REGION",   true));
				gAllObj["DatagovHierarchyRegionListFlat"]   = sortObjectValue(convertToKeyValue(data["Data"][x]["Data"], "3", "2", "0", "REGION",   false));
				gAllObj["DatagovHierarchyRegionListTree"] = flatJsonToNestedArrayByLevel(gAllObj["DatagovHierarchyRegionListFlat"]);
			}
			
			//getMenuList
			if (specialMessageList[x] == "DatagovMenuList" && data["Data"][x] && data["Data"][x]["Data"]) {
				gAllObj["DatagovMenuList"] = sortObjectValue(convertToKeyValue(data["Data"][x]["Data"], "0", "1", false, false, true));
			}
			
			//getBusinessGlossaryList
			if(specialMessageList[x] == "DatagovBusinessGlossaryList" && data["Data"][x] && data["Data"][x]["Data"]){
				gAllObj["DatagovBusinessGlossaryList"] = sortObjectValue(convertToKeyValue(data["Data"][x]["Data"], "0", "1", false, false, true));
			}
			//TuanBA3~VNPT~GetAdditionalInfoForDatagovScreen~20251101~END
			
			//TuanBA~AddDataQualityScreenFunction~20260224~BEGIN
			if(specialMessageList[x] == "DatagovQualityRuleAllColumnList"){
				const colListData = transformFlatJson(data["Data"][x]);
				gAllObj["DatagovQualityRuleSystemListNew"] = colListData;
				
				// ─── Lookup helpers ────────────────────────────────────────────────────────
				const systems    = Object.keys(colListData);
				const tablesFor  = (system)           => system ? Object.keys(colListData[system]) : [];
				const columnsFor = (system, tbl)      => (system && tbl && colListData[system]?.[tbl]) ? Object.keys(colListData[system][tbl].columns) : [];
				const tableDesc  = (system, tbl)      => (system && tbl && colListData[system]?.[tbl]) ? colListData[system][tbl].desc : "";
				const columnDesc = (system, tbl, col) => (system && tbl && col && colListData[system]?.[tbl]?.columns?.[col]) ? colListData[system][tbl].columns[col] : "";
				
				gAllObj["DatagovQualityRuleSystemList"] = systems.sort((a, b) => a.localeCompare(b));
				gAllObj["DatagovQualityRuleTableList"] = tablesFor;
				gAllObj["DatagovQualityRuleColumnList"] = columnsFor;
				gAllObj["DatagovQualityRuleTableDesc"] = tableDesc;
				gAllObj["DatagovQualityRuleColumnDesc"] = columnDesc;
			}
			//TuanBA~AddDataQualityScreenFunction~20260224~END
			
			//TuanBA3~VNPT~GetAdditionalInfoForDataQuality~20260212~BEGIN
			//if(specialMessageList[x] == "DatagovQualityRuleSystemList"){
			//	gAllObj["DatagovQualityRuleSystemList"] = sortObjectValue(convertToKeyValue(data["Data"][x]["Data"], "0", "0", false, false, false));
			//}
			
			//if(specialMessageList[x] == "DatagovQualityRuleTableList"){
			//	gAllObj["DatagovQualityRuleTableList"] = sortObjectValue(convertToKeyValue(data["Data"][x]["Data"], "0", "0", false, false, false));
			//	gAllObj["DatagovQualityRuleTableDescList"] = sortObjectValue(convertToKeyValue(data["Data"][x]["Data"], "1", "1", false, false, false));
			//	gAllObj["DatagovQualityRuleTableMapList"] = sortObjectValue(convertToKeyValue(data["Data"][x]["Data"], "0", "1", false, false, false));
			//	
			//	//Autofill Table Description
			//	const l_DataArr = data["Data"][x]["Data"];
			//	const l_FieldArr = data["Data"][x] ["FieldList"];
			//	const result = {};
			//	let l_FieldObj = {};
			//	
			//	for (k = 0; k < l_FieldArr.length; k++) {
			//		l_FieldObj[l_FieldArr[k]["FieldName"]] = k + "";
			//	}
			//	 
			//	const menuCode = "DQrules";
			//	const tableCode = "TBL_BUSINESS_RULE";  
			//	const columnCode = "TABLE_NAME";
			//	l_DataArr.forEach(row => {
			//	  const columnValue = row[l_FieldObj.SOURCE_TABLE];
			//	  const triggerColumnCode = "TABLE_DESCRIPTION";
			//	  const triggerColumnAutofillValue1 = row[l_FieldObj.DESC_NAME];
			//	  
			//	  // Split trigger columns if exists
			//	  const triggerColumns = triggerColumnCode ? triggerColumnCode.split(',') : [];
			//	  
			//	  // Initialize structure
			//	  if (!result[columnValue]) {
			//		result[columnValue] = {
			//		  TriggerColumnCode: [],
			//		  TriggerColumnCodeRequired: [],
			//		  TriggerAutofill: {}
			//		};
			//	  }
			//	  
			//	  const target = result[columnValue];
			//	  
			//	  // Add trigger columns
			//	  triggerColumns.forEach(col => {
			//		const trimmedCol = col.trim();
			//		
			//		  // Add to non-required trigger columns
			//		  if (trimmedCol && !target.TriggerColumnCode.includes(trimmedCol)) {
			//			target.TriggerColumnCode.push(trimmedCol);
			//		  }
			//		
			//		// Add autofill value if exists
			//		if (triggerColumnAutofillValue1 !== null && trimmedCol == 'TABLE_DESCRIPTION') {
			//		  target.TriggerAutofill[trimmedCol] = triggerColumnAutofillValue1;
			//		}
			//	  });
			//	});
			//
			//	gAllObj['UserPrivileges']['GetColumnTrigger'][menuCode][tableCode][columnCode] = result;
			//	
			//}
			
			//if(specialMessageList[x] == "DatagovQualityRuleColumnList"){
			//	gAllObj["DatagovQualityRuleColumnList"] = sortObjectValue(convertToKeyValue(data["Data"][x]["Data"], "0", "0", false, false, false));
			//	gAllObj["DatagovQualityRuleColumnDescList"] = sortObjectValue(convertToKeyValue(data["Data"][x]["Data"], "1", "1", false, false, false));
			//	gAllObj["DatagovQualityRuleColumnMapList"] = sortObjectValue(convertToKeyValue(data["Data"][x]["Data"], "0", "1", false, false, false));
			//	
			//	//Autofill Column Description
			//	const l_DataArr = data["Data"][x]["Data"];
			//	const l_FieldArr = data["Data"][x] ["FieldList"];
			//	const result = {};
			//	let l_FieldObj = {};
			//	
			//	for (k = 0; k < l_FieldArr.length; k++) {
			//		l_FieldObj[l_FieldArr[k]["FieldName"]] = k + "";
			//	}
			//	 
			//	const menuCode = "DQrules";
			//	const tableCode = "TBL_BUSINESS_RULE";  
			//	const columnCode = "COLUMN_NAME";
			//	l_DataArr.forEach(row => {
			//	  const columnValue = row[l_FieldObj.COLUMN_NAME];
			//	  const triggerColumnCode = "COLUMN_DESCRIPTION";
			//	  const triggerColumnAutofillValue1 = row[l_FieldObj.COLUMN_DESC];
			//	  
			//	  // Split trigger columns if exists
			//	  const triggerColumns = triggerColumnCode ? triggerColumnCode.split(',') : [];
			//	  
			//	  // Initialize structure
			//	  if (!result[columnValue]) {
			//		result[columnValue] = {
			//		  TriggerColumnCode: [],
			//		  TriggerColumnCodeRequired: [],
			//		  TriggerAutofill: {}
			//		};
			//	  }
			//	  
			//	  const target = result[columnValue];
			//	  
			//	  // Add trigger columns
			//	  triggerColumns.forEach(col => {
			//		const trimmedCol = col.trim();
			//		
			//		  // Add to non-required trigger columns
			//		  if (trimmedCol && !target.TriggerColumnCode.includes(trimmedCol)) {
			//			target.TriggerColumnCode.push(trimmedCol);
			//		  }
			//		
			//		// Add autofill value if exists
			//		if (triggerColumnAutofillValue1 !== null && trimmedCol == 'COLUMN_DESCRIPTION') {
			//		  target.TriggerAutofill[trimmedCol] = triggerColumnAutofillValue1;
			//		}
			//	  });
			//	});
			//
			//	gAllObj['UserPrivileges']['GetColumnTrigger'][menuCode][tableCode][columnCode] = result;
			//}
			
			if(specialMessageList[x] == "DatagovQualityRuleDimensionList"){
				gAllObj["DatagovQualityRuleDimensionList"] = sortObjectValue(convertToKeyValue(data["Data"][x]["Data"], "0", "0", false, false, false));
			}
			
			if(specialMessageList[x] == "DatagovQualityRuleDepartmentList"){
				gAllObj["DatagovQualityRuleDepartmentList"] = sortObjectValue(convertToKeyValue(data["Data"][x]["Data"], "0", "0", false, false, false));
			}
			//TuanBA3~VNPT~GetAdditionalInfoForDataQuality~20260212~END
			
			//TuanBA3~VNPT~KeywordGroupFunctionGetCommonCode~20260115~BEGIN		
			if(specialMessageList[x] == "KeywordGroupList"){
				gAllObj["KeywordGroupListFlat"]  = sortObjectValue(convertToKeyValueWithDesc(data["Data"][x]["Data"], "3", "1", "2", false, false, false));
				gAllObj["KeywordGroupListTree"] = flatJsonToNestedArrayByLevel(gAllObj["KeywordGroupListFlat"]);
			}
			//TuanBA3~VNPT~KeywordGroupFunctionGetCommonCode~20260115~END
			
			//TuanBA3~VNPT~GetAdditionalInfoForDataPermitScreen~20260203~BEGIN
			//getRoleList
			if(specialMessageList[x] == "DataPermitRoleList"){
				gAllObj["DataPermitRoleList"] = sortObjectValue(convertToKeyValue(data["Data"][x]["Data"], "0", "1", false, false, false));
			}
			
			//getTableList
			if(specialMessageList[x] == "DataPermitTableList"){
				gAllObj["DataPermitTableList"] = sortObjectValue(convertToKeyValue(data["Data"][x]["Data"], "0", "1", false, false, false));
			}
			
			//getProtectLinkList
			if(specialMessageList[x] == "DataPermitProtectLinkList"){
				gAllObj["DataPermitProtectLinkList"] = sortObjectValue(convertToKeyValue(data["Data"][x]["Data"], "0", "0", false, false, false));
				
				const l_DataArr = data["Data"][x]["Data"];
				const l_FieldArr = data["Data"][x] ["FieldList"];
				const result = {};
				let l_FieldObj = {};
				
				for (k = 0; k < l_FieldArr.length; k++) {
					l_FieldObj[l_FieldArr[k]["FieldName"]] = k + "";
				}
				 
				const menuCode = "DictFieldPerm";
				const tableCode = "DICT_COLUMNS001";  
				const columnCode = "PROTECTLINK";
				l_DataArr.forEach(row => {
				  const columnValue = row[l_FieldObj.PROTECTLINK];
				  const triggerColumnCode = "PROTECTKEY,PROTECTVALUE";
				  const triggerColumnAutofillValue1 = row[l_FieldObj.PROTECTKEY];
				  const triggerColumnAutofillValue2 = row[l_FieldObj.PROTECTVALUE];
				  
				  // Split trigger columns if exists
				  const triggerColumns = triggerColumnCode ? triggerColumnCode.split(',') : [];
				  
				  // Initialize structure
				  if (!result[columnValue]) {
					result[columnValue] = {
					  TriggerColumnCode: [],
					  TriggerColumnCodeRequired: [],
					  TriggerAutofill: {}
					};
				  }
				  
				  const target = result[columnValue];
				  
				  // Add trigger columns
				  triggerColumns.forEach(col => {
					const trimmedCol = col.trim();
					
					  // Add to non-required trigger columns
					  if (trimmedCol && !target.TriggerColumnCode.includes(trimmedCol)) {
						target.TriggerColumnCode.push(trimmedCol);
					  }
					
					// Add autofill value if exists
					if (triggerColumnAutofillValue1 !== null && trimmedCol == 'PROTECTKEY') {
					  target.TriggerAutofill[trimmedCol] = triggerColumnAutofillValue1;
					}
					if (triggerColumnAutofillValue2 !== null && trimmedCol == 'PROTECTVALUE') {
					  target.TriggerAutofill[trimmedCol] = triggerColumnAutofillValue2;
					}
				  });
				});

				gAllObj['UserPrivileges']['GetColumnTrigger'][menuCode][tableCode][columnCode] = result;
			}

			//TuanBA3~VNPT~GetAdditionalInfoForDataPermitScreen~20260203~END

			//Sonvh ~ 20260514 ~ Lưu danh sách agent_parent_code và toàn bộ department con vào gAllObj
			if(specialMessageList[x] == "AgentParentCodeList"){
				gAllObj["AgentParentCodeList"] = sortObjectValue(convertToKeyValue(data["Data"][x]["Data"], "0", "1", false, false, false));
			}
			if(specialMessageList[x] == "AgentDeptCodeAllList"){
				gAllObj["AgentDeptCodeAllList"] = sortObjectValue(convertToKeyValue(data["Data"][x]["Data"], "0", "1", false, false, false));
				gAllObj["AgentDeptCodeRaw"] = data["Data"][x]["Data"];
			}
			//Sonvh ~ 20260514 ~ END

      //===HaiTT: DynamicLOV~ParseResponse~BEGIN ===      
      if (specialMessageList[x].startsWith("DynamicLov~") && data["Data"][x] && data["Data"][x]["Data"]) {

        var lovTblName = specialMessageList[x].replace("DynamicLov~", "");
        var lovMeta    = gAllObj["DynamicLovMap"][lovTblName];
        var rawData    = data["Data"][x]["Data"];
        
        var lovObj = {};
        for (var r = 0; r < rawData.length; r++) {
            var keyVal   = rawData[r]["0"];
            var labelVal = rawData[r]["1"]; // undefined nếu không có labelCol
            if (keyVal != null && keyVal !== "") {
                lovObj[keyVal] = {
                    // Nếu không có labelCol → LOV_DESC = keyVal (hiện key làm label)
                    LOV_DESC: (labelVal != null && labelVal !== "" && labelVal !== keyVal)
                              ? labelVal
                              : keyVal
                };
            }
        }

        if (!gAllObj["UserPrivileges"]["GetUserCode"]["TableIndex"].hasOwnProperty(lovTblName)) {
            gAllObj["UserPrivileges"]["GetUserCode"]["TableIndex"][lovTblName] = {};
        }
        gAllObj["UserPrivileges"]["GetUserCode"]["TableIndex"][lovTblName][lovMeta.keyCol] = lovObj;
      }      
      //===HaiTT: DynamicLOV~ParseResponse~END ===

		}
		//TuanBA~VNPT~ReloadIfAdditionalData~20251112~BEGIN
		gAllObj["AdditionalDataDone"] = 1;
		if(gAllObj['CurrentMeta']['MyMenu']){
			const safeGet = (fn) => { try { return fn(); } catch { return undefined; } };

			const screensToCheck = [
				safeGet(() => datagovDQScreen),
				safeGet(() => metadataScreen),
				safeGet(() => datagovScreen),
				safeGet(() => dataPermitRoleScreen),
				safeGet(() => dataPermitTableScreen),
				safeGet(() => dataPermitProtectLinkScreen),
				gAllObj?.["ColumnTriggerMenu"],
				safeGet(() => keywordGroupScreen),
				safeGet(() => agentParentCodeScreen)
			].filter(Boolean); // removes undefined/null entries

			const targetMenu = gAllObj?.["CurrentMeta"]?.["MyMenu"];

			const found = screensToCheck.some(arr => Array.isArray(arr) && arr.includes(targetMenu));
			
			if(found) fnMenuClick(gAllObj['CurrentMeta']['MyMenu']);
		}
		//TuanBA~VNPT~ReloadIfAdditionalData~20251112~END
      }
      //TuanBA~VNPT~GetAdditionalData~20251101~END
	  
    }
  } else {
    //alert(1);
    //console.log(data.Data);
    /* if (data.Data) {
      if (data.Data[0].MyAction == "UPDATE") {
        toastr.success("Thành công!");
      }
    } */
	
	if (data.Data && data.Data.length > 0) {
	  // NGUYENLT~ADD_ALERT INSERT DATA~START
	  if (data.UserHeader.SpecialMessage.InsertData) {
		const msgs = data.UserHeader.SpecialMessage.InsertData.split("\n");

		msgs.forEach(msg => {
			const clean = msg.trim();
			if (clean === "") return;
			// Nếu là message cảnh báo view lớn
			if (clean.startsWith("View with over 1M rows")) {
				$("#commonAlertContent").text("Bảng chứa hơn 100M bản ghi. Vui lòng kiểm tra lại trước khi insert dữ liệu.");
				$("#commonModal").modal("show");	
			} else {
				toastr.error(clean);
			}
		});
	  } 
	  else if (data.Data[0].SpecialMessage.Error) {
		$("#commonAlertContent").text(data.Data[0].SpecialMessage.Error);
		$("#commonModal").modal("show");	
	  }
	  // NGUYENLT~ADD_ALERT INSERT DATA~END
	  else if (data.Data[0].MyAction === "UPDATE") {
		toastr.success("Thành công!");
	  }
	}
    $("#btnTableSearch").click();
  }
}

// ==================HaiTT~DynamicLOV Trigger~20260721~BEGIN==================
function fnCheckCurrentMenuHasDynamicLov() {
    var currentMenu = gAllObj?.["CurrentMeta"]?.["MyMenu"];
    var currentView = gAllObj?.["CurrentMeta"]?.["MyView"];
    var dynamicMap  = gAllObj?.["DynamicLovMap"];
    if (!dynamicMap || !currentView || !currentMenu) return null;
    var tableFull = gAllObj?.["UserPrivileges"]?.["GetUserField"]?.["TableFull"];
    var fieldIdx  = gAllObj?.["UserPrivileges"]?.["GetUserField"]?.["FieldIndex"];
    if (!tableFull || !fieldIdx || !tableFull[currentView]) return null;
    for (var seq in tableFull[currentView]) {
        var lovTable = tableFull[currentView][seq][fieldIdx["LOV_TABLE"]];
        if (lovTable && dynamicMap.hasOwnProperty(lovTable)) return [currentMenu];
    }
    return null;
}
// ==================HaiTT~DynamicLOV Trigger~20260721~END==================

//===HaiTT~DynamicLOV~DetectMenuNeedsLov~20260722~BEGIN ===
function fnMenuNeedsDynamicLov() {
    var currentView = gAllObj?.["CurrentMeta"]?.["MyView"];
    var tableFull = gAllObj?.["UserPrivileges"]?.["GetUserField"]?.["TableFull"];
    var fieldIdx  = gAllObj?.["UserPrivileges"]?.["GetUserField"]?.["FieldIndex"];
    if (!currentView || !tableFull || !fieldIdx || !tableFull[currentView]) return false;
    for (var seq in tableFull[currentView]) {
        if (tableFull[currentView][seq][fieldIdx["LOV_TABLE"]]) return true;
    }
    return false;
}
//===HaiTT~DynamicLOV~DetectMenuNeedsLov~20260722~END ===

//TuanBA~VNPT~TreeViewPopUp~20251111~BEGIN
function flatJsonToNestedArrayByLevel(flatJson) {
  const result = [];

  for (const key in flatJson) {
    if (Object.prototype.hasOwnProperty.call(flatJson, key)) {
      const parts = key.split('::'); // Split the key by "::" separator
      let currentLevel = result;

      for (let i = 0; i < parts.length; i++) {
        const part = parts[i];
        let found = false;

        // Check if an object with this 'domainId' already exists at the current level
        for (const item of currentLevel) {
          if (item.domainId === part) {
            currentLevel = item._children || (item._children = []);
            found = true;
            break;
          }
        }

        // If not found, create a new object and add it
        if (!found) {
          const newItem = { domainId: part };
          if (i === parts.length - 1) { // If it's the last part, add the value
			//TuanBA3~VNPT~KeywordGroupFunctionGetCommonCode~20260115~BEGIN
			//newItem.domainName = flatJson[key];
			if(flatJson[key].hasOwnProperty("value")){
				newItem.domainName = flatJson[key].value;
				newItem.domainDesc = flatJson[key].description;
			}else{
				newItem.domainName = flatJson[key];
			}
			//TuanBA3~VNPT~KeywordGroupFunctionGetCommonCode~20260115~END
          } else {
            newItem._children = [];
          }
          currentLevel.push(newItem);
          currentLevel = newItem._children || newItem; // Move to the next level
        }
      }
    }
  }
  return result;
}
//TuanBA~VNPT~TreeViewPopUp~20251111~END

//TuanBA~VNPT~AddSortObjectValueFunction~20251106~BEGIN
function sortObjectValue(objName){
	return sortedObject = Object.keys(objName).sort().reduce(
          (obj, key) => {
            obj[key] = objName[key];
            return obj;
          },
          {}
        );}
//TuanBA~VNPT~AddSortObjectValueFunction~20251106~END

//TuanBA~VNPT~MetadataFunctionGetStaffList~20251016~BEGIN
function convertToKeyValue(jsonArray, pKey, pValue, pFilterKey, pFilterValue, pOption) {
  var result = {};
  var flagFilter = false;
  if(pFilterKey){
	  if(pFilterValue){
	   flagFilter = true;
	  }
  }
  jsonArray.forEach(function (item) {
    var keyName = item[pKey];
	var dataValue;
	var flagInsert = true;
	if (pOption == true){
		dataValue = item[pKey] + " - " + item[pValue];
	}else{
		dataValue = item[pValue];
	}
	if(flagFilter){
		if(item[pFilterKey] != pFilterValue){
			flagInsert = false;
		}
	}
	if(flagInsert){
		result[keyName] = dataValue;
	}
  });
  return result;
}
//TuanBA~VNPT~MetadataFunctionGetStaffList~20251016~END

//Sonvh ~ 20260514 ~ Lọc danh sách department_code theo agent_parent_code được chọn
function fnGetDeptsByParent(parentCode) {
	var result = {};
	if(!gAllObj["AgentDeptCodeRaw"] || !parentCode) return result;
	var parentCodeStr = String(parentCode).trim();
	gAllObj["AgentDeptCodeRaw"].forEach(function(row) {
		if(row["2"] != null && String(row["2"]).trim() === parentCodeStr) {
			result[row["0"]] = row["1"];
		}
	});
	return sortObjectValue(result);
}

//Sonvh ~ 20260514 ~ Kiểm tra department_code hiện tại có thuộc agent_parent_code đang chọn không
function fnIsDeptInParent(deptCode, parentCode) {
	if(!gAllObj["AgentDeptCodeRaw"] || !deptCode || !parentCode) return false;
	var deptCodeStr = String(deptCode).trim();
	var parentCodeStr = String(parentCode).trim();
	return gAllObj["AgentDeptCodeRaw"].some(function(row) {
		return row["0"] != null &&
			String(row["0"]).trim() === deptCodeStr &&
			row["2"] != null &&
			String(row["2"]).trim() === parentCodeStr;
	});
}

//TuanBA3~VNPT~KeywordGroupFunctionGetCommonCode~20260115~BEGIN
function convertToKeyValueWithDesc(jsonArray, pKey, pValue, pDesc, pFilterKey, pFilterValue, pOption) {
  var result = {};
  var flagFilter = false;
  if(pFilterKey){
	  if(pFilterValue){
	   flagFilter = true;
	  }
  }
  jsonArray.forEach(function (item) {
    var keyName = item[pKey];
	var dataValue;
	var dataDesc;
	var flagInsert = true;
	if (pOption == true){
		dataValue = item[pKey] + " - " + item[pValue];
	}else{
		dataValue = item[pValue];
	}
	dataDesc = item[pDesc];
	if(flagFilter){
		if(item[pFilterKey] != pFilterValue){
			flagInsert = false;
		}
	}
	if(flagInsert){
		result[keyName]={};
		result[keyName]["value"] = dataValue;
		result[keyName]["description"] = dataDesc;
	}
  });
  return result;
}
//TuanBA3~VNPT~KeywordGroupFunctionGetCommonCode~20260115~END

function isArrayWithEmptyObject(arr) {
  return (
    Array.isArray(arr) && arr.length === 1 && Object.keys(arr[0]).length === 0
  );
}

function fnSocketFrUploadSum(data) {

  $("#progress_line").css("width", "100%");
  $("#uploadProgressPopup").modal("hide");
  $("#commonAlertContent").text("Tài liệu đã được tải lên");
  $("#commonModal").modal("show");
}

function fnUploadDoneMessage(data) {
  $("#uploadProgressPopup").modal("show");
  if (data === 0) {
    $("#progress_line").css("width", "30%");
  }
  setTimeout(function () {
    if (
      $("#progress_line").css("width") === "30%" ||
      $("#progress_line").css("width") === "143px"
    ) {
      $("#uploadProgressPopup").modal("hide");
      $("#commonAlertContent").text("Có sự cố trong quá trình xử lý File");
      $("#commonModal").modal("show");
    }
  }, 2000000);
}

// NGUYENLT~20260414~Decouple Document Upload Logic
function fnSocketFrUploadDoc(data) {
  fnSysLog("SocketFrUploadDoc received:" + data);
  let l_DataObj = JSON.parse(data);
  let fileName = l_DataObj.UserHeader.SpecialMessage.FileName;
  if (fileName) {
    let html = `
      <p>Upload thành công! Hãy copy đường dẫn bên dưới:</p>
      <div class="input-group mb-3">
        <input type="text" class="form-control" value="${fileName}" id="uploadDocPath" readonly style="background-color: #f8f9fa;">
        <div class="input-group-append">
          <button class="btn btn-primary" type="button" onclick="fnCopyUploadPath()">Copy</button>
        </div>
      </div>
    `;
    $("#commonAlertContent").html(html);
    $("#commonModal").modal("show");
  }
}

function fnCopyUploadPath() {
  var copyText = document.getElementById("uploadDocPath");
  if (!copyText) return;
  var textToCopy = copyText.value;
  copyText.select();
  copyText.setSelectionRange(0, 99999);
  // navigator.clipboard chỉ hoạt động trên HTTPS hoặc localhost
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(textToCopy).then(() => {
        toastr.success("Đã copy vào clipboard!", "Thông báo");
    }).catch(function() {
        // Fallback khi clipboard bị từ chối (HTTP)
        try {
            document.execCommand('copy');
            toastr.success("Đã copy vào clipboard!", "Thông báo");
        } catch (e) {
            toastr.error("Không thể copy trên trình duyệt này.");
        }
    });
  } else {
    // Fallback cho HTTP / trình duyệt cũ
    try {
        document.execCommand('copy');
        toastr.success("Đã copy vào clipboard!", "Thông báo");
    } catch (e) {
        toastr.error("Không thể copy trên trình duyệt này.");
    }
  }
}

function fnSocketFrUpload(data) {
  l_DataObj2 = {};
  l_header = {};

  // fnDisplayDialogSunChart001();
  //TUNGHT ADDED 21NOV23 START
  fnSysLog("++++++++++++++++++++++++++upload:" + JSON.stringify(data));
  l_DataObj = JSON.parse(data);
  
  l_header = l_DataObj.UserHeader;
  l_headerACTION = l_DataObj.UserHeader.MyAction;
  fnSysLog("l_data_rep after replace:" + JSON.stringify(l_headerACTION));

  //TUNGHT ADDED TO CREATE UNIQUE CONTRAIN, TURN ON POP UP 24NOV2023 START
  if (
    l_headerACTION == "UPLOAD" &&
    (gAllObj["CurrentMeta"]["MyTable"] == "PARATB_ENGINE_CALCMAP001")
  ) {
    l_DataArr = l_DataObj["Data"];
    if (l_DataArr.length <= 0) {
      return;
    }
    l_MainObj = l_DataArr[0];

    fnSysLog("l_MainObj:" + JSON.stringify(l_MainObj));
    if (l_MainObj.hasOwnProperty("SpecialMessage")) {
      if (l_MainObj["SpecialMessage"]["Error"]) {
        l_report_view = l_MainObj["SpecialMessage"]["Error"];
      } else {
        l_report_view = {};
      }
      fnSysLog("l_report_view:" + JSON.stringify(l_report_view));
      l_report_final = JSON.stringify(l_report_view);
	  
	  //HTT Add validate at PARATB_ENGINE_CALCMAP001 start
      if (l_report_final.includes("ORA-20001")) {
        $("#commonAlertContent").text("Thêm bản ghi mới không thành công, giá trị trường Destination view đã tồn tại!");
        $("#commonModal").modal("show");
        $("#uploadProgressPopup").modal("hide");
        $("#btnTableSearch").click();
        
      }

      if (l_report_final.includes("ORA-20002")) {
        $("#commonAlertContent").text("Thêm bản ghi mới không thành công, bảng khai báo trong Table From phải được khai báo trong Menu Mô Tả Bảng!");
        $("#commonModal").modal("show");
		$("#uploadProgressPopup").modal("hide");
		$("#btnTableSearch").click();
      }

      if (l_report_final.includes("ORA-20003")) {
        $("#commonAlertContent").text("Thêm bản ghi mới không thành công, bảng khai báo trong Table To phải được khai báo trong Menu Mô Tả Bảng!");
        $("#commonModal").modal("show");
		$("#uploadProgressPopup").modal("hide");
		$("#btnTableSearch").click();
      }
	  
	  if (l_report_final.includes("ORA-20004") && gAllObj["CurrentMeta"]["MyTable"] != "DUAL") {
        $("#commonAlertContent").text("Thêm bản ghi mới không thành công, bảng khai báo trong Table From không tồn tại!");
        $("#commonModal").modal("show");
		$("#uploadProgressPopup").modal("hide");
		$("#btnTableSearch").click();
      }
	  
	  if (l_report_final.includes("ORA-20005")) {
        $("#commonAlertContent").text("Thêm bản ghi mới không thành công, bảng khai báo trong Table To không tồn tại!");
        $("#commonModal").modal("show");
		$("#uploadProgressPopup").modal("hide");
		$("#btnTableSearch").click();
      }
	  /* if (l_report_final.includes("ORA-20004")) {
        $("#commonAlertContent").text("Thêm bản ghi mới không thành công, giá trị trường Field formula không được nhập exists hoac in (select) !");
        $("#commonModal").modal("show");
      } */

      //HTT Add validate at PARATB_ENGINE_CALCMAP001 end


	  else {			
		//	console.log("upload - Mainchat ------------------------2");
			$("#progress_line").css("width", "100%");
			$("#uploadProgressPopup").modal("hide");
			$("#commonAlertContent").text("Tài liệu đã được tải lên");
			$("#commonModal").modal("show");
			//
      }
    }
  }

  //TUNGHT ADDED 21NOV23 END
  else {
    //console.log("upload - Mainchat ------------------------3");
    // if ($("#progress_line").css('width') === "30%" || $("#progress_line").css('width') === "143px") {
    //   $("#progress_line").css("width", "60%");
    // }
    // else if ($("#progress_line").css('width') === "60%" || $("#progress_line").css('width') === "286px") {
    //   $("#progress_line").css("width", "100%");
    //   $("#uploadProgressPopup").modal("hide");
    //   $("#commonAlertContent").text("Tài liệu đã được tải lên");
    //   $("#commonModal").modal("show");
    // }
	
	
	//TuanBA~VNPT~ReturnErrorWhenUploading~20251224~BEGIN
	l_DataArr = l_DataObj["Data"];
	if (l_DataArr.length <= 0) {
	  return;
	}
	l_MainObj = l_DataArr[0];

	fnSysLog("l_MainObj:" + JSON.stringify(l_MainObj));
  console.log("error--------------1: " + JSON.stringify(l_MainObj));
	if (l_MainObj.hasOwnProperty("SpecialMessage")) {
	  if (l_MainObj["SpecialMessage"]["Error"]) {
      l_report_view = l_MainObj["SpecialMessage"]["Error"];
      console.log("error-------------0: " + l_report_view);
	  } else {
		  l_report_view = {};
	  }
    if(l_report_view != 0)
    {
      fnSysLog("l_report_view:" + JSON.stringify(l_report_view));
      console.log("error-------------1: " + JSON.stringify(l_report_view.Error));
      l_report_final = JSON.stringify(l_report_view.Error);			  
      console.log("error-------------2: " + l_report_view);	  
      $("#uploadProgressPopup").modal("hide");
      $("#commonAlertContent").text("Upload không thành công! Lỗi:\n\n" + l_report_final);
      $("#commonModal").modal("show");	
    
	    return;
    }
	}
	//TuanBA~VNPT~ReturnErrorWhenUploading~20251224~END
	
    $("#progress_line").css("width", "100%");
    $("#uploadProgressPopup").modal("hide");
    $("#commonAlertContent").text("Tài liệu đã được tải lên");
    $("#commonModal").modal("show");
  }
}
function fnSocketOnPlainText(data) {
  //pure text
  fnSysLog("PlainText:" + data.length);
}

function fnNewUserMeta(data) {
  //pure text
  //fnSysLog("NewUserMeta:" + data);
  //fnSysLog("Before Parse Message");
  l_DataObj = JSON.parse(data);
  //fnSysLog("After Parse Message");

  try {
    for (var l_key in l_DataObj) {
      l_CurrentCode = l_key;
      //fnSysLog("l_DataObj[" + l_key + "]");
      //if (l_DataArray.length>=l_idx)
      {
        l_CurrentData = {};
        l_CurrentData["Data"] = [];
        l_CurrentData["Data"].push(l_DataObj[l_key]);
        gAllObj["SpecialData"][l_CurrentCode] = l_CurrentData;
        //fnSysLog("before fnBuildUserPrivileges002");
        fnBuildUserPrivileges002(l_CurrentCode);
        //fnSysLog("after fnBuildUserPrivileges002");
      }
    }
    fnMenuClick("ReportDisplay");
	//TuanBA3~VNPT~FixNotClickingMenuAfterRefreshing~20251014~BEGIN
	let clickedClass = localStorage.getItem("clickedClass");
      const bacDiv = document.querySelector(`.${clickedClass}`);
      if (bacDiv) {
        bacDiv.click();
        console.log(
          `Auto-clicked div with class ${clickedClass} after session restore`
        );
      }
	//TuanBA3~VNPT~FixNotClickingMenuAfterRefreshing~20251014~END
  } catch (e) {
    fnSysLog("fnNewUserMeta error..." + e);
  }
	//TuanBA3~VNPT~GetAdditionalData~20251101~BEGIN
	var additionSpecialMessage = [];
	var actionArray = [];
	var selectQuery = {};
	
		//TuanBA3~VNPT~MetadataFunctionGetStaffList~20251101~BEGIN
		 //if(gAllObj["UserPrivileges"]["GetUserMenu"]["MenuObj"]["ManageMetadataMenu"]){
		if(gAllObj["UserPrivileges"]["GetUserMenu"]["MenuObj"]["ManageMetadataStaff"]){
		 	//getStaffList
		 	additionSpecialMessage.push("MetadataStaffList");
		 	selectQuery = {
		 			  "Select": "SELECT DISTINCT NHANSU_ID, HO_TEN FROM METADATA_NHANSU ",
		 			  "Where": " ",
		 			  "GroupBy": " ",
		 			  "Having": " ",
		 			  "OrderBy": " ",
		 			  "Paging": " "
		 			};	
		 	actionArray.push(selectQuery);				
		 	//fnMetadataGetStaffList();
		}
		if(gAllObj["UserPrivileges"]["GetUserMenu"]["MenuObj"]["ManageMetadataMenu"]){
		 	//TuanBA~VNPT~MetadataFunctionGetKPIList~20251125~BEGIN
		 	additionSpecialMessage.push("MetadataKPIList");
		 	selectQuery = {
		 			  "Select": "SELECT DISTINCT KPI_ID, TEN_KPI FROM METADATA_KPI ",
		 			  "Where": " ",
		 			  "GroupBy": " ",
		 			  "Having": " ",
		 			  "OrderBy": " ",
		 			  "Paging": " "
		 			};	
		 	actionArray.push(selectQuery);	
		 	//TuanBA~VNPT~MetadataFunctionGetKPIList~20251125~END
		 }	
		//TuanBA3~VNPT~MetadataFunctionGetStaffList~20251101~END
		
		//TuanBA3~VNPT~GetAdditionalInfoForDatagovScreen~20251101~BEGIN
		 if(gAllObj["UserPrivileges"]["GetUserMenu"]["MenuObj"]["ManageMetadata"]){
		 	//getStaffList
		 	additionSpecialMessage.push("DatagovStaffList");
		 	selectQuery = {
		 			  "Select": "SELECT STAFF_ID, FULL_NAME, USER_NAME, DEPARTMENT_CODE, DATAGOV_ROLE FROM TBL_DATAGOV_USER_LIST ",
		 			  "Where": " WHERE ACTIVE_STATUS = 'Y' AND DATAGOV_ROLE IN('DATA_OWNER','BUSINESS_STEWARD') ",
		 			  "GroupBy": " ",
		 			  "Having": " ",
		 			  "OrderBy": " ",
		 			  "Paging": " "
		 			};	
		 	actionArray.push(selectQuery);
		
		 	//getDepartmentList
		 	additionSpecialMessage.push("DatagovDepartmentList");
		 	selectQuery = {
		 			  "Select": "SELECT DEPARTMENT_CODE, DEPARTMENT_FULL_NAME FROM TBL_DEPARTMENT_LIST ",
		 			  "Where": " WHERE ACTIVE_STATUS = 'Y' ",
		 			  "GroupBy": " ",
		 			  "Having": " ",
		 			  "OrderBy": " ",
		 			  "Paging": " "
		 			};	
		 	actionArray.push(selectQuery);
		
		 	//getHierarchyList
		 	additionSpecialMessage.push("DatagovHierarchyList");
		 	selectQuery = {
		 			  "Select": "SELECT HIERARCHY_TYPE, HIERARCHY_CODE, HIERARCHY_NAME, TREE_PATH_ID FROM VW_DATA_BUSINESS_TAXONOMY_TREE ",
		 			  "Where": " WHERE HIERARCHY_TYPE IN('BUSINESS', 'SECTOR', 'REGION') ",
		 			  "GroupBy": " ",
		 			  "Having": " ",
		 			  "OrderBy": " ",
		 			  "Paging": " "
		 			};	
		 	actionArray.push(selectQuery);		

		 	//getBusinessGlossaryList
		 	additionSpecialMessage.push("DatagovBusinessGlossaryList");
		 	selectQuery = {
		 			  "Select": "SELECT GLOSSARY_CODE, GLOSSARY_NAME FROM TBL_BUSINESS_GLOSSARY ",
		 			  "Where": " WHERE MYSTATUS = 'PUBLISH' ",
		 			  "GroupBy": " ",
		 			  "Having": " ",
		 			  "OrderBy": " ",
		 			  "Paging": " "
		 			};	
		 	actionArray.push(selectQuery);

		
		 	//TuanBA3~VNPT~GetAdditionalInfoForDataQuality~20260212~BEGIN
		 	//getSystemList
		 	//additionSpecialMessage.push("DatagovQualityRuleSystemList");
		 	//selectQuery = {
		 	//		  "Select": "SELECT DISTINCT SYSTEM_NAME FROM TBL_SOURCE_UPDATE ",
		 	//		  "Where": " ",
		 	//		  "GroupBy": " ",
		 	//		  "Having": " ",
		 	//		  "OrderBy": " ",
		 	//		  "Paging": " "
		 	//		};	
		 	//actionArray.push(selectQuery);
		
		 	//getTableList
		 	//additionSpecialMessage.push("DatagovQualityRuleTableList");
		 	//selectQuery = {
		 	//		  "Select": "SELECT SOURCE_TABLE, DESC_NAME FROM TBL_SOURCE_UPDATE ",
		 	//		  "Where": " ",
		 	//		  "GroupBy": " ",
		 	//		  "Having": " ",
		 	//		  "OrderBy": " ",
		 	//		  "Paging": " "
		 	//		};	
		 	//actionArray.push(selectQuery);
		
		 	//getColumnList
		 	//additionSpecialMessage.push("DatagovQualityRuleColumnList");
		 	//selectQuery = {
		 	//		  "Select": "SELECT COLUMN_NAME, COLUMN_DESC FROM DICT_COLUMNS001 ",
		 	//		  "Where": " ",
		 	//		  "GroupBy": " ",
		 	//		  "Having": " ",
		 	//		  "OrderBy": " ",
		 	//		  "Paging": " OFFSET 0 ROWS FETCH NEXT 3000 ROWS ONLY "
		 	//		};	
		 	//actionArray.push(selectQuery);
		
		 	//TuanBA~AddDataQualityScreenFunction~20260224~BEGIN
		 }     
			if(gAllObj["UserPrivileges"]["GetUserMenu"]["MenuObj"]["DQrules"]){
		 	//getAllColumnList
		 	additionSpecialMessage.push("DatagovQualityRuleAllColumnList");
		 	selectQuery = {
		 			  "Select": "SELECT SYSTEM_NAME, TABLE_NAME, COLUMN_NAME, DESC_NAME, COLUMN_DESC FROM VW_DQRULE_FLD_LST001 ",
		 			  "Where": " ",
		 			  "GroupBy": " ",
		 			  "Having": " ",
		 			  "OrderBy": " ",
		 			  "Paging": "  OFFSET 0 ROWS FETCH NEXT 10000000 ROWS ONLY "
		 			};	
		 	actionArray.push(selectQuery);
		 	//TuanBA~AddDataQualityScreenFunction~20260224~END
		
		 	//getDQDimensionList
		 	additionSpecialMessage.push("DatagovQualityRuleDimensionList");
		 	selectQuery = {
		 			  "Select": "SELECT DQ_DIMENSION FROM DQ_DIMENSION_INFO ",
		 			  "Where": " ",
		 			  "GroupBy": " ",
		 			  "Having": " ",
		 			  "OrderBy": " ",
		 			  "Paging": " "
		 			};	
		 	actionArray.push(selectQuery);
		
		 	//getDQDimensionList
		 	additionSpecialMessage.push("DatagovQualityRuleDepartmentList");
		 	selectQuery = {
		 			  "Select": "SELECT DIVISION FROM DG_DATA_OWNER_INFO ",
		 			  "Where": " ",
		 			  "GroupBy": " ",
		 			  "Having": " ",
		 			  "OrderBy": " ",
		 			  "Paging": " "
		 			};	
		 	actionArray.push(selectQuery);
		 	//TuanBA3~VNPT~GetAdditionalInfoForDataQuality~20260212~END
		 }	 
		//TuanBA3~VNPT~GetAdditionalInfoForDatagovScreen~20251101~END
		
		//TuanBA3~VNPT~KeywordGroupFunctionGetCommonCode~20260115~BEGIN
		 if(gAllObj["UserPrivileges"]["GetUserMenu"]["MenuObj"]["fnTBL_KEYWORD_GROUP"]){
		 	//getCommonCode
		 	additionSpecialMessage.push("KeywordGroupList");
		 	selectQuery = {
		 			  "Select": "SELECT LOV_CODE, LOV_VALUE, LOV_DESC, TREE_PATH_ID FROM VW_PARTB_STATIC_ALLCODES_TREE ",
		 			  "Where": " ",
		 			  "GroupBy": " ",
		 			  "Having": " ",
		 			  "OrderBy": " ",
		 			  "Paging": " "
		 			};	
		 	actionArray.push(selectQuery);	
		 }	
		//TuanBA3~VNPT~KeywordGroupFunctionGetCommonCode~20260115~END
		
		//TuanBA3~VNPT~GetAdditionalInfoForDataPermitScreen~20260203~BEGIN
		// if(gAllObj["UserPrivileges"]["GetUserMenu"]["MenuObj"]["DataPerm"]){
		const dataPermitMenuObj = gAllObj["UserPrivileges"]["GetUserMenu"]["MenuObj"];
		const hasDataPermitRoleMenu = dataPermitMenuObj["SecRoleUser"] || dataPermitMenuObj["SecRoleUserTbl"];
		const hasDataPermitTableMenu = dataPermitMenuObj["SecRoleUserTblCol"];
		const hasDataPermitProtectLinkMenu = dataPermitMenuObj["DictFieldPerm"];

		if(hasDataPermitRoleMenu){
		 	//getRoleList
		 	additionSpecialMessage.push("DataPermitRoleList");
		 	selectQuery = {
		 			  "Select": "SELECT ROLE_ID, ROLE_CODE FROM SEC_ROLEDEF ",
		 			  "Where": " WHERE IS_ACTIVE = 1 ",
		 			  "GroupBy": " ",
		 			  "Having": " ",
		 			  "OrderBy": " ",
		 			  "Paging": " "
		 			};	 
		 	actionArray.push(selectQuery);
		 }

		if(hasDataPermitTableMenu){
		 	//getTableList
		 	additionSpecialMessage.push("DataPermitTableList");
		 	selectQuery = {
		 			  "Select": "SELECT MIN(PERM_TABLE_ID), TABLE_NAME FROM SEC_PERM_TABLES GROUP BY TABLE_NAME ",
		 			  "Where": " ",
		 			  "GroupBy": " ",
		 			  "Having": " ",
		 			  "OrderBy": " ",
		 			  "Paging": " "
		 			};	
		 	actionArray.push(selectQuery);
		 }

		if(hasDataPermitProtectLinkMenu){
		 	//getProtectLinkList
		 	additionSpecialMessage.push("DataPermitProtectLinkList");
		 	selectQuery = {
		 			  "Select": "SELECT PROTECTLINK, PROTECTKEY, PROTECTVALUE FROM DICT_PROTECT_MODULE ",
		 			  "Where": " WHERE PROTECTTYPE = 'MAP'",
		 			  "GroupBy": " ",
		 			  "Having": " ",
		 			  "OrderBy": " ",
		 			  "Paging": " "
		 			};	
		 	actionArray.push(selectQuery);
		 }

	//Sonvh ~ 20260514 ~ Load agent_parent_code và toàn bộ department con cho màn SecRoleUserManual
	if(gAllObj["UserPrivileges"]["GetUserMenu"]["MenuObj"]["SecRoleUserManual"]){
		additionSpecialMessage.push("AgentParentCodeList");
		selectQuery = {
				  "Select": "SELECT DEPARTMENT_CODE, DEPARTMENT_NAME FROM HRM_DEPARTMENT ",
				  "Where": " WHERE PARENT_CODE = '200' AND LENGTH(DEPARTMENT_CODE) = 3 ",
				  "GroupBy": " ",
				  "Having": " ",
				  "OrderBy": " ",
				  "Paging": " "
				};
		actionArray.push(selectQuery);

		additionSpecialMessage.push("AgentDeptCodeAllList");
		selectQuery = {
				  "Select": "SELECT DEPARTMENT_CODE, DEPARTMENT_NAME, PARENT_CODE FROM HRM_DEPARTMENT ",
				  "Where": " WHERE PARENT_CODE IN (SELECT DEPARTMENT_CODE FROM HRM_DEPARTMENT WHERE PARENT_CODE = '200' AND LENGTH(DEPARTMENT_CODE) = 3) ",
				  "GroupBy": " ",
				  "Having": " ",
				  "OrderBy": " ",
				  "Paging": " "
				};
		actionArray.push(selectQuery);
	}
	//Sonvh ~ 20260514 ~ END

	//Sonvh ~ 20260705 ~ Load danh sach tinh/thanh pho cho man SecRoleProvManual
	if(gAllObj["UserPrivileges"]["GetUserMenu"]["MenuObj"]["SecRoleProvManual"]){
		additionSpecialMessage.push("ProvinceList");
		selectQuery = {
				  "Select": "SELECT COD, PROVINCE_NAME FROM DIC_VTTTP_PROVINCE ",
				  "Where": " ",
				  "GroupBy": " ",
				  "Having": " ",
				  "OrderBy": " ORDER BY PROVINCE_NAME ",
				  "Paging": " "
				};
		actionArray.push(selectQuery);
	}
	//Sonvh ~ 20260705 ~ END

	// 20261201: defer heavy legacy lookups (e.g. VW_DQRULE_FLD_LST001 ~757 KB) while in modern workspace;
	// triggered immediately if running legacy UI or as soon as the user switches into legacy shell (goShell).
	window._dgPendingAdditional = additionSpecialMessage.length > 0 ? [additionSpecialMessage, actionArray] : null;
	window.dgEnsureLegacyData = function () {
		var p = window._dgPendingAdditional;
		if (!p) return;
		window._dgPendingAdditional = null;
		fnGetAdditionalData(p[0], p[1]);
	};
	if (additionSpecialMessage.length > 0 && (!window.dgWorkspace || document.documentElement.classList.contains("dg-legacy-mode"))) {
		window.dgEnsureLegacyData();
	}
	//TuanBA3~VNPT~GetAdditionalData~20251101~END  
}

function fnSocketOnNextHtml(data) {
  fnSysLog("NextHtml:" + data.length);
  gAllObj["VarLists"]["NextHtml"] = data;

  l_UserAllArray = gAllObj["GetAllUserArray"];
  for (i = 0; i < l_UserAllArray.length; i++) {
    l_UserAllArray[i]["Where"] =
      " WHERE USER_CODE='" + gAllObj["VarLists"]["UserName"] + "'";
  }
  //fnGetAllRights(gAllObj["VarLists"]["UserName"],l_UserAllArray,"GetAllUsers");
  fnParNextHtmlApply();

  //fnGetUserRights(gAllObj["VarLists"]["UserName"],"VWSEC_USERROLE_MENU","GetUserMenu");
}
function fnSocketOnLoginCheck(data) {
  fnSysLog("LoginCheck:" + JSON.stringify(data));
  $("#loginFailed").text("Tài khoản hoặc mật khẩu không đúng!");
  l_DataObj = data;
  l_Check = l_DataObj.UserHeader["SpecialMessage"]["CheckReturn"];
  if (l_Check == -1) {
    $("#inpPassword").addClass("txtError");
    $("#loginFailed").addClass("loginAlert");
  }
  if (l_Check == 1) {
    $("#loginFailed").text("Tài khoản không tồn tại!");
    $("#inpUser").addClass("txtError");
    $("#loginFailed").addClass("loginAlert");
  }
  if (l_Check == 2) {
    localStorage.removeItem("sessionId");
    document.documentElement.classList.remove("dg-restoring");
    var loginPage = document.querySelector(".myPageLogin");
    if (loginPage) {
      loginPage.style.display = "block";
    }
    
    if (!l_DataObj.UserHeader["SpecialMessage"]["IsRestore"]) {
      $("#loginFailed").text("Người dùng đang log ở máy khác!!!");
      $("#inpUser").addClass("txtError");
      $("#loginFailed").addClass("loginAlert");
    } else {
      $("#loginFailed").text("");
      $("#inpUser").removeClass("txtError");
      $("#loginFailed").removeClass("loginAlert");
    }
  }
  if (data === "none") {
    $("#loginFailed").text("** Username không có trên hệ thống");
    $("#inpUser").addClass("txtError");
    $("#loginFailed").addClass("loginAlert");
  }
}

//TuanBA~VNPT~SSO~20250723~BEGIN
//function fnSocketOnLoginCASOk(data) {
//	// const urlParams = new URLSearchParams(window.location.search);
//	// const l_username = urlParams.get('username');
//	fnSysLog("LoginCASCheck:" + data);
//
//	const l_username=data;
//	if (l_username) {
//		var l_JsonObj = { UserId: l_username};
//		socket.emit("loginCAS", l_JsonObj);
//	}
//}
//TuanBA~VNPT~SSO~20250723~END

function fnSocketOnUpload(data) {
  l_CurrAmt = gAllObj["UploadCount"]["upload"]["done"];
  l_CurrAmt = l_CurrAmt + data.amount;

  gAllObj["UploadCount"]["upload"]["done"] = l_CurrAmt;

  //fnSysLog("UploadCount:"+JSON.stringify(gAllObj["UploadCount"]));

  l_UploadPct = (l_CurrAmt * 100) / gBytesAmount;
  if (l_UploadPct >= 100) {
    l_UploadPct = 100;
  }
  l_data = gAllObj["UploadProgress2"];
  //fnSysLog("l_data:"+JSON.stringify(l_data));
  l_data["data"]["datasets"][0]["data"][0] = l_UploadPct;
  l_data["data"]["datasets"][0]["data"][1] = 100 - l_UploadPct;
  gAllObj["UploadProgress2"] = l_data;

  fnDisplayDialogSunChart001();

  /*
  var ctx = document.getElementById("cnvFileProgress").getContext("2d");
  try
  {
    gChartUpload.destroy();
  }
  catch (e)
  {

  }
  gChartUpload = new Chart(ctx, l_data);
  */
  //updateStatus(gBytesAmount);
}

async function downloadFile(fileseq) {
  filename = l_fileName[fileseq];
  const url =
    "/downloadPDF?" + new URLSearchParams({ filename: filename }).toString();

  await fetch(url, {
    method: "POST",
    credentials: "same-origin",
  })
    .then((res) => res.blob())
    .then((res) => {
      const aElement = document.createElement("a");
      aElement.setAttribute("download", filename);
      const href = URL.createObjectURL(res);
      aElement.href = href;
      aElement.setAttribute("href", href);
      aElement.setAttribute("target", "_blank");
      aElement.click();
      URL.revokeObjectURL(href);
    });
}

async function downloadImportFile(filename) {
  const url =
    "/downloadPDF?" + new URLSearchParams({ filename: filename }).toString();

  await fetch(url, {
    method: "POST",
    credentials: "same-origin",
  })
    .then((res) => res.blob())
    .then((res) => {
      const aElement = document.createElement("a");
      aElement.setAttribute("download", filename);
      const href = URL.createObjectURL(res);
      aElement.href = href;
      aElement.setAttribute("href", href);
      aElement.setAttribute("target", "_blank");
      aElement.click();
      URL.revokeObjectURL(href);
    });
}

let l_fileName = [];

document.addEventListener("click", function (e) {
  if (l_fileName.length > 0) {
    let x = e.target;

    if (x.hash === "#subTabs-5") {
      $("#listBtnDownload").remove();
      l_Html_UL = "";
      l_Html_UL +=
        ' <div id="listBtnDownload" style="position: relative; top: 35px; width: 150px;"> ' +
        "\n";
      l_Html_UL += '<p style="color: red"> Tài liệu đã đính kèm </p>';
      l_Html_UL += "<ul>";
      $("#listBtnDownload").empty(l_Html_UL);
      for (let i = 0; i < l_fileName.length; i++) {
        //l_Html_UL += '<button data-toggle="tooltip" data-placement="top" title=' + '"' + l_fileName[i] + '"' + ' style=" margin-top:10px" class="btnDownload" onclick=downloadFile(' + '"' + l_fileName[i] + '"' + ')>' + 'Tài liệu ' + [i + 1] + '<i class="ri-file-line" id="inconFile"></i>' + '</button>' + '\n';
        //l_Html_UL += '<li title=' + '"' + l_fileName[i] + '"' + 'class="btnDownload" onclick=downloadFile(' + '"' + l_fileName[i] + '"' + ')>' + '<u style="color: blue; font-weight: bold">' + "Tài liệu " + [i + 1] + '</u>' + '</li>' + '\n';
        l_Html_UL +=
          "<li title=" +
          '"' +
          l_fileName[i] +
          '"' +
          'class="btnDownload" onclick=downloadFile(' +
          '"' +
          i +
          '"' +
          ")>" +
          '<u style="color: blue; font-weight: bold">' +
          "Tài liệu " +
          [i + 1] +
          "</u>" +
          "</li>" +
          "\n";
      }
      l_Html_UL += "</ul>";
      l_Html_UL += " </div> ";
      $("#divListBtn").append(l_Html_UL);
    }
  }

  if (e.target.hash === "#subTabs-5") {
    fnViewHistory();
  }
});

// 20261125: Register login_response once (avoid duplicate listeners on reconnect)
socket.on("login_response", (data) => {
  if (data.success) {
    localStorage.setItem("sessionId", data.sessionId);
  }
});

var _dgRestoreAttempted = false;
var _dgRestoreFallbackTimer = null;
function _dgTryRestoreSession() {
  if (_dgRestoreAttempted) return;
  var sessionId = null;
  try { sessionId = localStorage.getItem("sessionId"); } catch (e) {}
  if (sessionId) {
    _dgRestoreAttempted = true;
    socket.emit("restore_session", { sessionId: sessionId });
    clearTimeout(_dgRestoreFallbackTimer);
    _dgRestoreFallbackTimer = setTimeout(function () {
      if (!document.getElementById("MainTabs001")) {
        document.documentElement.classList.remove("dg-restoring");
        var lp = document.querySelector(".myPageLogin");
        if (lp) lp.style.display = "block";
      }
    }, 9000);
  } else {
    document.documentElement.classList.remove("dg-restoring");
    var lp = document.querySelector(".myPageLogin");
    if (lp) lp.style.display = "block";
  }
}

socket.on("connect", function () {
  fnSysLog("on connect=" + gUrl);
  gToken = { token: $("#divNothing").html() };
  socket.emit("authenticate", { token: gToken.token });

  // NguyenLt~VNPT~SSO~SecureOTT~MODIFIED~BEGIN
  if (!gToken.token) {
    var l_ssoOtt = getCookie("sso_ott");
    if (l_ssoOtt) {
      var l_JsonObj = { SSOToken: l_ssoOtt };
      socket.emit("loginCAS", l_JsonObj);
      document.cookie = "sso_ott=; max-age=0; path=/";
    }
  }
  // NguyenLt~VNPT~SSO~SecureOTT~MODIFIED~END

  // 20261125: Restore session immediately on socket connect instead of waiting for window.onload
  if (!document.getElementById("MainTabs001")) {
    _dgTryRestoreSession();
  }
});
window.onload = () => {
  if (!document.getElementById("MainTabs001")) {
    _dgTryRestoreSession();
  }
};
socket.on("session_restored", (data) => {
  clearTimeout(_dgRestoreFallbackTimer);
  if (data.success) {
    // 20261125: Do not auto-click hidden legacy tree menu when the modern workspace owns the UI
    if (window.dgWorkspace && !document.documentElement.classList.contains("dg-legacy-mode")) {
      return;
    }
    setTimeout(() => {
      changeTagDivToA();
      let clickedClass = localStorage.getItem("clickedClass");
      const bacDiv = document.querySelector(`.${clickedClass}`);
      if (bacDiv) {
        bacDiv.click();
        console.log(
          `Auto-clicked div with class ${clickedClass} after session restore`
        );
      }
    }, 700);
  } else {
    try { localStorage.removeItem("sessionId"); } catch (e) {}
    document.documentElement.classList.remove("dg-restoring");
    var lp = document.querySelector(".myPageLogin");
    if (lp) lp.style.display = "block";
  }
});

//LyNC~DataLineage~20251001~BEGIN
function extractLineSection(message) {
  if (typeof message !== 'string') return null;
  const m = message.match(/Line\s*\d+\s*,\s*(?:Position|Column)\s*\d+\s*:[\s\S]*/i);
  return m ? m[0] : null;
}
socket.on("DataLineage", (res) => {
  $.LoadingOverlay("hide");
  $("#progress_line").css("width", "98%");
  setTimeout(() => {
    $("#uploadProgressPopup").modal("hide");
  }, 100);

  var isError = res?.error;
  if (isError) {
    var errorMessage = res?.errorMessage;
    const dialog = document.getElementById('errorLineageMessage');
    const content = dialog.querySelector('#dialog-lineage-message');
    if (!content) { console.error('Dialog message element not found'); return; }
    content.textContent = extractLineSection(errorMessage);

    dialog.showModal();
    return;
  }

  var input = {
    "FieldList": res.data.FieldList,
    "Data": res.data.Data
  }
  openDataLineage(input);
});
//LyNC~DataLineage~20251001~END

//TuanBA~VNPT~ReloadRoles~20251003~BEGIN
socket.on("RecacheRedisDone", (res) => {
  toastr.success("Recache Redis thành công!");
});
//TuanBA~VNPT~ReloadRoles~20251003~END

//PHUCDQ~AddDatabaseExplorerFunction~20260128~BEGIN
// Socket listener để nhận dữ liệu TableInfo và render sidebar ngay lập tức
//socket.on("AllTableInfo", fnRenderSideBarMenu) // tắt nguồn Oracle, Database Explorer chỉ dùng SingleStore
//PHUCDQ~AddDatabaseExplorerFunction~20260128~END

//Sonvh~AddSchemaSelectSS~20260723~BEGIN
// Socket listener để nhận dữ liệu TableInfo từ SingleStore (theo schema đang chọn) và render lại sidebar
socket.on("AllTableInfoSS", function(data) {
  const selectEl = document.getElementById('db-schema-select');
  const rootName = (selectEl && selectEl.value) ? selectEl.value : 'SINGLESTORE';
  fnRenderSideBarMenu(data, rootName);
});
//Sonvh~AddSchemaSelectSS~20260723~END

//Sonvh~AddQueryEngineOracleExplorer~20260809~BEGIN
// Socket listener để nhận dữ liệu TableInfo Oracle (full, không phân quyền) và render lại sidebar
socket.on("AllTableInfoOracle", function(data) {
  fnRenderSideBarMenu(data, 'ORACLE');
});
//Sonvh~AddQueryEngineOracleExplorer~20260809~END

socket.on("ChatMessage", fnSocketOnChat);

socket.on("MetaData", fnSocketOnMetaData);

socket.on("Data", fnSocketOnData);

socket.on("DataQuery", fnHandleDataQuery)

socket.on("PlainText", fnSocketOnPlainText);

socket.on("NextHtml", fnSocketOnNextHtml);

socket.on("UpdateUserlist", fnSocketOnUser);

socket.on("LoginCheck", fnSocketOnLoginCheck);

socket.on("AllKeyJoinERD", handleKeyJoin)


//TuanBA~VNPT~SSO~20250723~BEGIN
//socket.on("LoginCASOk", fnSocketOnLoginCASOk)
//TuanBA~VNPT~SSO~20250723~END

//socket.on("UploadProgress", fnSocketOnUpload);

socket.on("SocketFrUpload", fnSocketFrUpload);
socket.on("SocketFrUploadDoc", fnSocketFrUploadDoc);

//Sonvh~20260714~FreqRunFinalView: nhận kết quả check TBL_DATASET_INFO
socket.on("CheckFreqDatasetResult", function(data) {
  $("#uploadProgressPopup").modal("hide");
  var result = (data && data.Data) ? data.Data : {};
  if (result.error) {
    $("#commonAlertContent").text("Lỗi kiểm tra: " + result.error);
    $("#commonModal").modal("show");
    return;
  }
  var items = result.Items || [];
  var hasUnregistered = items.some(function(i) { return !i.isRegistered; });
  if (!hasUnregistered) {
    // Tất cả đã đăng ký → lưu thẳng FREQ
    fnTableUpdate(gAllObj["_freqPendingDataArr"]);
  } else {
    // Có item chưa đăng ký → hiện popup nhập tên tiếng Việt
    fnShowFreqRegisterPopup(items);
  }
});

//Sonvh~20260714~FreqRunFinalView: nhận kết quả đăng ký metadata
socket.on("RegisterFreqDatasetResult", function(data) {
  $("#uploadProgressPopup").modal("hide");
  var result = (data && data.Data) ? data.Data : {};
  if (result.error) {
    $("#commonAlertContent").text("Lỗi đăng ký: " + result.error);
    $("#commonModal").modal("show");
    return;
  }
  // Đăng ký thành công → lưu FREQ_RUN_FINAL_VIEW qua luồng CRUD thông thường
  fnTableUpdate(gAllObj["_freqPendingDataArr"]);
});

//Sonvh~20260714~FreqRunFinalView: nhận kết quả cascade delete
socket.on("DeleteFreqDatasetResult", function(data) {
  $("#uploadProgressPopup").modal("hide");
  var result = (data && data.Data) ? data.Data : {};
  if (result.error) {
    $("#commonAlertContent").text("Lỗi xóa dữ liệu liên quan: " + result.error);
    $("#commonModal").modal("show");
    return;
  }
  // Cleanup thành công → thực hiện xóa FREQ_RUN_FINAL_VIEW qua luồng CRUD thông thường
  fnTableUpdate(gAllObj["_freqPendingDataArr"]);
});
//END Sonvh~20260714~FreqRunFinalView

socket.on("SocketFrUploadSum", fnSocketFrUploadSum);

socket.on("UploadDone", fnUploadDoneMessage);

socket.on("NewUserMeta", fnNewUserMeta);

//===HaiTT~DynamicLOV~SocketOnNewDynamicLov~20260722~BEGIN ===
socket.on("NewDynamicLov", function(data) {
  try {
    var l_Result = JSON.parse(data);
    var tblIndex = gAllObj["UserPrivileges"]["GetUserCode"]["TableIndex"];

    if (!gAllObj["DynamicLovMap"]) gAllObj["DynamicLovMap"] = {};

    var l_HasNewTable = false;
    
    for (var lovTbl in l_Result) {        
        if (!gAllObj["DynamicLovMap"].hasOwnProperty(lovTbl)) {
            l_HasNewTable = true;
        }        

        try {
          tblIndex[lovTbl] = l_Result[lovTbl];
        } catch (eInner) {
          console.error("tthai==NewDynamicLov: lỗi khi gán TableIndex: ", eInner);
        }

        var keyCol = Object.keys(l_Result[lovTbl])[0];
        gAllObj["DynamicLovMap"][lovTbl] = { keyCol: keyCol };
    }

    gAllObj["AdditionalDataDone"] = 1;
    fnSysLog("NewDynamicLov received: " + Object.keys(l_Result).length + " tables");
    
    if (gAllObj["FlagHasFormData"] == 1) {
      fnSysLog("NewDynamicLov: bỏ qua reload vì đang có dữ liệu chưa lưu");
      return;
    }
    if (!l_HasNewTable) {
      fnSysLog("NewDynamicLov: chỉ cập nhật dữ liệu nền, không reload màn hình");
      return;   // dữ liệu chỉ là refresh của bảng đã có sẵn -> không cần reload
    }    

    if (gAllObj["CurrentMeta"]["MyMenu"]) {
        if (fnCheckCurrentMenuHasDynamicLov()) {
            fnMenuClick(gAllObj["CurrentMeta"]["MyMenu"]);
        }
    }
  } catch (e) {
    console.error("tthai==NewDynamicLov handler FAILED: ", e);
  }
});
//===HaiTT~DynamicLOV~SocketOnNewDynamicLov~20260722~END ===

// NGUYENLT ChangePassword BEGIN
socket.on("ChangePasswordResponse", fnSocketOnChangePasswordResponse);

// NGUYENLT~ServerSidePermissionValidator~20260804~BEGIN
// Lắng nghe sự kiện bị từ chối quyền từ server
// Xảy ra khi user cố tình bypass UI (bật button bằng DevTools, gửi socket event trực tiếp...)
socket.on("PermissionDenied", function(data) {
  fnSysLog("[SECURITY] PermissionDenied received from server: " + JSON.stringify(data));
  // Ẩn tất cả loading indicators
  $.LoadingOverlay("hide");
  $("#uploadProgressPopup").modal("hide");
  if (typeof gDialog !== "undefined" && gDialog && gDialog.dialog) {
    try { gDialog.dialog("close"); } catch(e) {}
  }
  $("#divUploadDialog").dialog && $("#divUploadDialog").dialog("close");
  $(".snippet").hide();
  
  var action = data.action || "thao tác";
  var table  = data.table  || "";
  var reason = data.reason || "Không có quyền thực hiện thao tác này.";
  toastr.error(
    "Bạn không có quyền thực hiện <b>" + action + "</b>"
    + (table ? " trên bảng <b>" + table + "</b>" : "") + ".<br><small>" + reason + "</small>",
    "Truy cập bị từ chối",
    { timeOut: 6000, extendedTimeOut: 2000, closeButton: true, escapeHtml: false }
  );
});
// NGUYENLT~ServerSidePermissionValidator~20260804~END


function fnSocketOnChangePasswordResponse(data) {
  fnSysLog("ChangePassword:"+JSON.stringify(data));
  l_DataObj=JSON.parse(data);
  if (l_DataObj.status === "Success") {
    toastr.success('Mật khẩu đã được thay đổi thành công.');
    console.log('Password changed successfully for user: ' + data["UserId"]);
    closeChangePasswordForm();
  } else {
    $("#changePasswordMessage").text('Mật khẩu cũ không đúng. Vui lòng thử lại.');
    $("#changePasswordMessage").css("color", "red");
    $("#changePasswordMessage").addClass("loginAlert");
  }
}

// NGUYENLT ChangePassword END

socket.on("errorUploadFile", fnSocketUploadFileErr);
document.addEventListener("click", (event) => {
  const target = event.target; // Phần tử được click
  const className = target.className; // Lấy chuỗi class
  const classList = target.classList; // Lấy danh sách class dưới dạng DOMTokenList
  const lastClass = classList[classList.length - 1] || "";
  //console.log('Clicked element classes:', lastClass);
  //console.log('Clicked element classList:', Array.from(classList)); // Chuyển classList thành mảng để dễ đọc
  if (typeof className === "string" && className.includes("list-group-item")) {
    // Lưu class vào localStorage
	localStorage.setItem("clickedClass", lastClass);

    //console.log('Saved to localStorage:', lastClass);
  }
});
function changeTagDivToA() {
  // Thay thế <div> có href thành <a>
  const divsWithHref = document.querySelectorAll("div[href]");
  divsWithHref.forEach((div) => {
    const newAnchor = document.createElement("a");
    newAnchor.setAttribute("href", div.getAttribute("href"));
    Array.from(div.attributes).forEach((attr) => {
      if (attr.name !== "href") {
        newAnchor.setAttribute(attr.name, attr.value);
      }
    });
    newAnchor.innerHTML = div.innerHTML;
    div.parentNode.replaceChild(newAnchor, div);
  });

  // Đảm bảo click vào <a> cập nhật hash
  document.querySelectorAll('a[href^="#"]').forEach((anchor) => {
    anchor.addEventListener("click", (e) => {
      // Ngăn hành vi mặc định của Bootstrap nếu cần
      // e.preventDefault(); // Chỉ dùng nếu muốn tự quản lý hash

      // lync add fix open new tab
      // const href = anchor.getAttribute("href"); // Lấy href (ví dụ: #divTreeMenu-item-13)
      // window.location.hash = href; // Cập nhật hash trong URL
      // console.log("Updated hash to:", href);
      let className = anchor.className;
      let classList = anchor.classList;
      let lastClass = classList[classList.length - 1] || "";
      if (className.includes("list-group-item")) {
        // Lưu class vào localStorage
		
		//TuanBA~VNPT~MetadataFunctionGetStaffList~20251016~BEGIN
        //if (className.includes("ManageMetadataMenu")&&!gAllObj["MetadataStaffList"]) {
        //  gAllObj["MetadataStaffList"]={};
        //  fnMetadataGetStaffList();
        //}
        //TuanBA~VNPT~MetadataFunctionGetStaffList~20251016~END
		
		//TuanBA~VNPT~ChangeToGetOnlyTable~20251015~BEGIN
        //if (lastClass != "clsMenuParent001") {
		if (!className.includes("clsMenuParent001")) {
		//TuanBA~VNPT~ChangeToGetOnlyTable~20251015~END
          let href = anchor.getAttribute("href"); // Lấy href (ví dụ: #divTreeMenu-item-13)
          if (href != "#divTreeMenu-item-0") {
            window.location.hash = href; // Cập nhật hash trong URL
            console.log("Updated hash to:", href);
          }
        }
        //console.log('Saved to localStorage:', lastClass);
      }
      // end lync
    });
  });

  // Lấy hash từ URL và lấy class của thẻ <a> tương ứng
  const hash = window.location.hash || "#divTreeMenu-item-1"; // Mặc định nếu hash rỗng
  const anchor = document.querySelector(`a[href="${hash}"]`);
  if (anchor) {
    const className = anchor.className;
    const classList = anchor.classList;
    const lastClass = classList[classList.length - 1] || "";
    if (className.includes("list-group-item")) {
      // Lưu class vào localStorage
		if (lastClass != "clsMenuParent001") {
			localStorage.setItem("clickedClass", lastClass);
		}
      //console.log('Saved to localStorage:', lastClass);
    }
  } else {
    console.log('No <a> found with href="' + hash + '"');
  }
}

//TuanBA~VNPT~MetadataFunctionGetStaffList~20251016~BEGIN
//function fnMetadataGetStaffList() {
//  var j_JsonFinal = {
//    "UserHeader": {
//      "User": gAllObj["VarLists"]["UserName"],
//      "SocketChannel": "Data",
//      "MyAction": "SELECT",
//      "TableName": "METADATA_NHANSU",
//      "SpecialMission": "MetadataGetStaffList",
//      "SpecialMessage": {},
//      "SocketId":socket.id,
//    },
//    "Data": {
//      "UserData": {
//        "User": gAllObj["VarLists"]["UserName"],
//        "SocketChannel": "Data",
//        "MyAction": "SELECT",
//        "TableName": "METADATA_NHANSU",
//        "SpecialMission": "MetadataGetStaffList",
//        "SpecialMessage": {},
//        "SocketId":socket.id,
//      },
//      "ActionArray": [
//        {
//          "Select": "SELECT DISTINCT NHANSU_ID, HO_TEN FROM METADATA_NHANSU ",
//          "Where": " ",
//          "GroupBy": " ",
//          "Having": " ",
//          "OrderBy": " ",
//          "Paging": " "
//        }
//      ]
//    }
//  }
//  socket.emit("DataIn", j_JsonFinal);
//}
//TuanBA~VNPT~MetadataFunctionGetStaffList~20251016~END

//TuanBA~VNPT~GetAdditionalData~20251101~BEGIN
function fnGetAdditionalData(pSpecialMessage, pActionArray) {
  var j_JsonFinal = {
    "UserHeader": {
      "User": gAllObj["VarLists"]["UserName"],
      "SocketChannel": "Data",
      "MyAction": "SELECT",
      "TableName": "GetAdditionalData",
      "SpecialMission": "GetAdditionalData",
      "SpecialMessage": pSpecialMessage,
      "SocketId":socket.id,
    },
    "Data": {
      "UserData": {
        "User": gAllObj["VarLists"]["UserName"],
        "SocketChannel": "Data",
        "MyAction": "SELECT",
        "TableName": "GetAdditionalData",
        "SpecialMission": "GetAdditionalData",
        "SpecialMessage": pSpecialMessage,
        "SocketId":socket.id,
      },
      "ActionArray": pActionArray
    }
  }
  console.log("1126-----------" + JSON.stringify(j_JsonFinal));
  socket.emit("DataIn", j_JsonFinal);
}
//TuanBA~VNPT~GetAdditionalData~20251101~END

function fnSocketUploadFileErr(data) {
  if (data.Error == -1) {
    toastr.info("Không thành công - : " + data.Message);
    // $("#uploadProgressPopup").modal("hide");
    setTimeout(() => {
      $("#uploadProgressPopup").modal("hide");
    }, 200);
  }
}

//Thienlv~DRDVisualize~20251001~BEGIN
// //Thienlv~20250813~BEGIN
// function openERDPopup(metaJSONString) {
//   const payload = (typeof metaJSONString === 'string')
//     ? metaJSONString
//     : JSON.stringify(metaJSONString || {});

//   // Tạo khóa tạm duy nhất để cất payload
//   const key = 'ERD_' + Date.now() + '_' + Math.random().toString(36).slice(2);
//   localStorage.setItem(key, payload);

//   // Mở file template đã tách (cùng origin) và truyền key qua hash
//   window.open(
//     '/html/erd_template.html#' + encodeURIComponent(key),
//     'ERD_POPUP',
//     'width=1400,height=900,menubar=no,toolbar=no,location=no,status=no,resizable=yes,scrollbars=yes'
//   );
// }
// //Thienlv~20250813~END
// //Thienlv~20250814~BEGIN
// function openERDPopup(metaJSONString) {
//   const payload = (typeof metaJSONString === 'string')
//     ? metaJSONString
//     : JSON.stringify(metaJSONString || {});

//   // Tạo key và lưu meta vào localStorage
//   const key = 'ERD_' + Date.now() + '_' + Math.random().toString(36).slice(2);
//   localStorage.setItem(key, payload);

//   // Luôn mở popup mới: dùng window name là chuỗi unique (hoặc để rỗng '')
//   const uniqueName = 'ERD_POPUP_' + Date.now() + '_' + Math.random().toString(36).slice(2);
//   const url = '/html/erd_template.html#' + encodeURIComponent(key);
//   const features = 'width=1400,height=900,menubar=no,toolbar=no,location=no,status=no,resizable=yes,scrollbars=yes';

//   // LUÔN mở cửa sổ mới
//   const win = window.open(url, uniqueName, features);
//   try { win && win.focus(); } catch {}
// }
// //Thienlv~20250814~END

//Thienlv~20250816~START
// Dọn dẹp key + reset iframe
function cleanupErdMeta() {
  try {
    const modalEl = document.getElementById('erdModal');
    const key = (modalEl && modalEl.dataset.erdKey) || sessionStorage.getItem('ERD_MODAL_CURRENT_KEY');
    if (key) {
      localStorage.removeItem(key);
      sessionStorage.removeItem('ERD_MODAL_CURRENT_KEY');
      if (modalEl) delete modalEl.dataset.erdKey;
    }
  } catch (e) {}
  const ifr = document.getElementById('erdIframe');
  if (ifr) ifr.src = 'about:blank';
}

// Mở modal: xoá key cũ rồi tạo key mới
window.openERDModal = function openERDModal(metaJSONString) {
  try {
    const modalEl = document.getElementById('erdModal');
    const ifr = document.getElementById('erdIframe');
    if (!modalEl || !ifr) {
      console.error('erdModal/erdIframe missing in DOM');
      return;
    }

    // Xoá key cũ (nếu có)
    const oldKey = modalEl.dataset.erdKey || sessionStorage.getItem('ERD_MODAL_CURRENT_KEY');
    if (oldKey) {
      localStorage.removeItem(oldKey);
      sessionStorage.removeItem('ERD_MODAL_CURRENT_KEY');
      delete modalEl.dataset.erdKey;
    }

    // Tạo payload + key mới
    const payload = (typeof metaJSONString === 'string')
      ? metaJSONString
      : JSON.stringify(metaJSONString || {});
    const key = 'ERD_' + Date.now() + '_' + Math.random().toString(36).slice(2);

    // Lưu và gắn lên modal để lần đóng biết key nào cần xoá
    localStorage.setItem(key, payload);
    sessionStorage.setItem('ERD_MODAL_CURRENT_KEY', key);
    modalEl.dataset.erdKey = key;

    // Nạp template + mở modal
    ifr.src = '/html/erd_template.html#' + encodeURIComponent(key);
    if (window.jQuery) jQuery('#erdModal').modal('show');
    else modalEl.style.display = 'block';
  } catch (e) {
    console.error('openERDModal error:', e);
  }
};

// Bind cleanup 1 lần
(function bindErdCleanupOnce() {
  if (window.__erdModalCleanupBound__) return;
  window.__erdModalCleanupBound__ = true;

  function bind() {
    const modalEl = document.getElementById('erdModal');
    if (!modalEl) return;

    const $modal = window.jQuery && jQuery('#erdModal');
    // Bootstrap 4: hidden.bs.modal
    if ($modal && $modal.length) {
      $modal.on('hidden.bs.modal', cleanupErdMeta);
    }
    // Fallback: nếu bạn có id cho nút close, gắn thêm
    document.getElementById('erdBtnClose')?.addEventListener('click', cleanupErdMeta);
    document.getElementById('erdBtnCloseX')?.addEventListener('click', cleanupErdMeta);

    // Khi rời trang/tab
    window.addEventListener('beforeunload', cleanupErdMeta);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bind);
  } else {
    bind();
  }
})();


// Adapter cho code cũ
if (typeof window.openERDPopup !== 'function') {
  window.openERDPopup = window.openERDModal;
}
//Thienlv~20250816~END
//Thienlv~DRDVisualize~20251001~END

// NGUYENLT~PII Visualize Tree BEGIN
function fnVisualizeTree() {
  var tableData = gTable.getData();
  var domainMap = {};
  tableData.forEach(item => {
    domainMap[item[3]] = item[4];
  });

  var data = tableData
  .filter(item => item[5]) // chỉ lấy những domain có cha
  .map(item => ({
    "0": item[4],               // tên con
    "1": domainMap[item[5]] || null // tên cha
  }));
  var input = {
    "FieldList": [
      {
        "FieldName": "TABLE_FROM",
        "FieldType": "VARCHAR2"
      },
      {
        "FieldName": "TABLE_TO",
        "FieldType": "VARCHAR2"
      }
    ],
    "Data": data
  };
  openDataLineage(input);
};

// NGUYENLT~PII Visualize Tree END

//LyNC~DataLineage~20251001~BEGIN
function toBase64Url(obj) {
  const json = JSON.stringify(obj);
  const b64 = btoa(unescape(encodeURIComponent(json)));
  return encodeURIComponent(b64);
}

// function openDataLineage(metaObj) {
//   const url = `/html/lineage_template.html?meta64=${toBase64Url(metaObj)}`;
//   const popupName = `ERD_POPUP_${Date.now()}_${Math.floor(Math.random() * 1000)}`;

//   window.open(
//     url,
//     popupName,
//     'width=1400,height=900,menubar=no,toolbar=no,location=no,status=no,resizable=yes,scrollbars=yes'
//   );
// }

let __lastErdUrl = "";

function openDataLineage(metaObj) {
  const dlg = document.getElementById('erdDialog');
  const frame = document.getElementById('erdFrame');
  const loading = document.getElementById('erdLoading');

  const url = `/html/lineage_template.html?meta64=${toBase64Url(metaObj)}`;

  //dlg.showModal();
  
  loading.hidden = false;
  frame.src = '/html/lineage_template.html'; // KHÔNG kèm meta64
  if (window.jQuery) jQuery('#erdDialog').modal('show');
    else dlg.style.display = 'block';

  // gửi dữ liệu khi iframe báo READY (xem phần con)
  let pendingMeta = metaObj;

  function sendMeta() {
    if (!pendingMeta) return;
    frame.contentWindow.postMessage({ type: 'META_IN', payload: pendingMeta }, location.origin);
    pendingMeta = null;
  }

  window.addEventListener('message', (evt) => {
    if (evt.origin !== location.origin) return;
    if (evt.data?.type === 'ERD_READY') {
      sendMeta();
    }
  });

  // fallback: nếu vì lý do nào đó không nhận được READY trong 500ms, cứ gửi luôn
  frame.addEventListener('load', () => {
    setTimeout(sendMeta, 500);
    loading.hidden = true;
  });
}
//LyNC~DataLineage~20251001~END

//TuanBA3~20260113~AddSearchMenuFunction~BEGIN
var originalMenuData;
// Deep clone function
function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
}

// Search function
function searchMenuTree(searchText, menuData) {
    if (!searchText || searchText.trim() === "") {
        return deepClone(menuData);
    }

    var search = searchText.toLowerCase().trim();
    
    function filterNode(node) {
        var nodeCopy = {
            text: node.text,
            icon: node.icon,
            class: node.class
			//TuanBA3~20260114~FixOpenInNewTabAfterFilteringMenu~BEGIN
			,_originalId: node._originalId // Preserve original ID
			//TuanBA3~20260114~FixOpenInNewTabAfterFilteringMenu~END
        };
        
        if (node.href) nodeCopy.href = node.href;
        
        var textMatch = node.text.toLowerCase().includes(search);
        
		//Return only matched items
        //if (node.nodes && node.nodes.length > 0) {
        //    var filteredChildren = [];
        //    for (var i = 0; i < node.nodes.length; i++) {
        //        var filtered = filterNode(node.nodes[i]);
        //        if (filtered !== null) {
        //            filteredChildren.push(filtered);
        //        }
        //    }
        //    
        //    if (textMatch || filteredChildren.length > 0) {
        //        nodeCopy.nodes = filteredChildren;
        //        return nodeCopy;
        //    }
        //}
		
		//Also return child items if Parent matched
		if (node.nodes && node.nodes.length > 0) {
			// If parent matches, include ALL children without filtering
			if (textMatch) {
				nodeCopy.nodes = deepClone(node.nodes);
				return nodeCopy;
			}
			
			// If parent doesn't match, filter children
			var filteredChildren = [];
			for (var i = 0; i < node.nodes.length; i++) {
				var filtered = filterNode(node.nodes[i]);
				if (filtered !== null) {
					filteredChildren.push(filtered);
				}
			}
			
			if (filteredChildren.length > 0) {
				nodeCopy.nodes = filteredChildren;
				return nodeCopy;
			}
		}
		else if (textMatch) {
            return nodeCopy;
        }
        
        return null;
    }
    
    var result = [];
    for (var i = 0; i < menuData.length; i++) {
        var filtered = filterNode(menuData[i]);
        if (filtered !== null) {
            result.push(filtered);
        }
    }
    return result;
}

// Count total items in filtered data
function countItems(data) {
    var count = 0;
    for (var i = 0; i < data.length; i++) {
        count++;
        if (data[i].nodes && data[i].nodes.length > 0) {
            count += countItems(data[i].nodes);
        }
    }
    return count;
}
function countMatches(data, searchText) {
    if (!searchText || !searchText.trim()) return countAll(data);
    var search = searchText.toLowerCase().trim();
    var count = 0;
    
    function countInNodes(nodes) {
        for (var i = 0; i < nodes.length; i++) {
            if (nodes[i].text.toLowerCase().indexOf(search) > -1) count++;
            if (nodes[i].nodes && nodes[i].nodes.length > 0) countInNodes(nodes[i].nodes);
        }
    }
    countInNodes(data);
    return count;
}

function countAll(data) {
    var count = 0;
    for (var i = 0; i < data.length; i++) {
        count++;
        if (data[i].nodes && data[i].nodes.length > 0) count += countAll(data[i].nodes);
    }
    return count;
}

// Render tree
function renderTree(data, searchText) {
    var $tree = $('#divTreeMenu');
    $tree.html('');
    
    $tree.bstreeview({
        data: JSON.stringify(data),
        indent:2,
		searchText: searchText || ''
    });
	changeTagDivToA();
}
//TuanBA3~20260113~AddSearchMenuFunction~END

//TuanBA3~20260114~FixOpenInNewTabAfterFilteringMenu~BEGIN
// Assign original IDs to menu data
        function assignOriginalIds(data, prefix) {
            prefix = prefix || '';
            var counter = 0;
            
            function assignIds(nodes, parentPrefix) {
                for (var i = 0; i < nodes.length; i++) {
                    nodes[i]._originalId = counter++;
                    if (nodes[i].nodes && nodes[i].nodes.length > 0) {
                        assignIds(nodes[i].nodes, parentPrefix);
                    }
                }
            }
            
            assignIds(data, prefix);
        }
//TuanBA3~20260114~FixOpenInNewTabAfterFilteringMenu~END


//Sonvh~CreateView~20260225~BEGIN
function normalizeSql(s) {
  return (s || "")
    .replace(/;/g, "")
    .split("\n")
    .filter(line => line.trim() !== "")
    .join("\n")
    .trim();
}

function extractViewNameFromCreate(sql) {
  //Sonvh ~ 20260415 ~ Parse tên view theo cú pháp CREATE VIEW
  const m = sql.match(/^\s*CREATE\s+VIEW\s+(".*?"|\[[^\]]+\]|`[^`]+`|[A-Za-z0-9_$#]+(?:\s*\.\s*[A-Za-z0-9_$#]+)*)/i);
  return m ? m[1].replace(/\s*\.\s*/g, ".") : "";
}

function extractViewNameFromDrop(sql) {
  //Sonvh ~ 20260415 ~ Parse tên view theo cú pháp DROP VIEW
  const m = sql.match(/^\s*DROP\s+VIEW\s+(?:IF\s+EXISTS\s+)?(".*?"|\[[^\]]+\]|`[^`]+`|[A-Za-z0-9_$#]+(?:\s*\.\s*[A-Za-z0-9_$#]+)*)/i);
  return m ? m[1].replace(/\s*\.\s*/g, ".") : "";
}

function extractSelectPart(sql) {
  const m = sql.match(/select[\s\S]*$/i);
  return m ? m[0].trim() : "";
}

function extractAsUserDirective(sql) {
  //Sonvh ~ 20260417 ~ Giữ passthrough AS_USER cho luồng Apply View demo
  const re = /\/\*\s*AS[_ ]USER\s*:\s*([A-Za-z0-9._-]+)\s*\*\//i;
  const m = (sql || "").match(re);
  return {
    asUser: m ? m[1].trim() : "",
    cleanSql: (sql || "").replace(re, "").trim()
  };
}

//Sonvh ~ 20260708 ~ Uppercase tên bảng/view sau FROM và JOIN, bỏ qua subquery và string literal
function uppercaseTableNames(sql) {
  return (sql || "").replace(
    /\b(FROM|(?:(?:INNER|LEFT|RIGHT|FULL|CROSS)\s+(?:OUTER\s+)?)?JOIN)\s+(?!\s*\()([a-zA-Z_][a-zA-Z0-9_.]*)/gi,
    (match, keyword, tableName) => keyword.toUpperCase() + ' ' + uppercaseOnlyTableName(tableName)
  );
}

function uppercaseOnlyTableName(qualifiedName) {
  const parts = (qualifiedName || "").split(".");
  const tableName = parts.pop();
  if (!tableName) return qualifiedName;
  parts.push(tableName.toUpperCase());
  return parts.join(".");
}

function buildPayload({ ddlAction, viewName, viewNameVi, sqlStatement, selectStatement, demoUser, paging }) {
  const l_JsonAction = {};

  // giữ format cũ để không phá backend hiện tại
  l_JsonAction["DDL Action"] = ddlAction;              // NEW
  l_JsonAction["View Name"] = viewName || "";          // NEW
  l_JsonAction["View Name VI"] = viewNameVi || "";     // NEW

  // cái backend DB layer hay dùng
  l_JsonAction["Create View"] = sqlStatement;          // có thể là CREATE... hoặc DROP...
  l_JsonAction["Select"] = selectStatement || "select 1";
  l_JsonAction["Paging"] = paging || " ";

  let queryEngine = $("#queryEngineSelect").val() || "singlestore";

  const l_JsonUserHeader = {
    User: gAllObj["VarLists"]["UserName"],
    SocketChannel: "Data",
    MyAction: ddlAction,        // "CREATE VIEW" | "DROP VIEW"
    TableName: "TEMP",
    SpecialMission: "No",
    SpecialMessage: {},
    TabulatorIDE: "",
    QueryEngine: queryEngine,
    SocketId: socket.id,
  };

  const l_JsonUserData = {
    ...l_JsonUserHeader,
    User: demoUser || l_JsonUserHeader.User
  };

  return {
    UserHeader: l_JsonUserHeader,
    Data: {
      UserData: l_JsonUserData,
      ActionArray: [l_JsonAction],
    },
  };
}

function sendApplyView(payload) {
  $.LoadingOverlay("show", {
    image: "",
    fontawesome: "fa fa-spinner fa-spin",
    fontawesomeColor: "#007bff",
    size: 10,
  });

  socket.emit("CreateView", payload);
  fnSysLog("ApplyView payload:", JSON.stringify(payload, null, 2));
}

//Sonvh~MergeRunApply~20260629~BEGIN
const VIEW_DDL_ROLES = ["ADMIN", "ADMIN_BI", "VNPT_ADMIN", "VNPT_PARAM", "VNPT_DE", "VNPT_TINH_BI"];

function fnExecuteSQL() {
  if (!codeMirrorInstance) return;

  const code = (codeMirrorInstance.getValue() || "").trim();
  const selectedText = (codeMirrorInstance.getSelection() || "").trim();

  if (code === "") {
    document.getElementById("sqlCheckDialog").showModal();
    return;
  }

  const raw = selectedText !== "" ? selectedText : code;
  const normalizedRaw = normalizeSql(raw);
  const { cleanSql } = extractAsUserDirective(normalizedRaw);

  const isSelect       = /^(SELECT|WITH)\b/i.test(cleanSql);
  const isCreateView   = /^CREATE\s+VIEW\b/i.test(cleanSql);
  const isDropView     = /^DROP\s+VIEW\b/i.test(cleanSql);

  if (isSelect) {
    executeQuery();
    return;
  }

  if (isCreateView || isDropView) {
    const currentRole = (gAllObj["Users"][gAllObj["VarLists"]["UserName"]] || {}).role || "";
    if (!VIEW_DDL_ROLES.includes(currentRole)) {
      document.getElementById("sqlViewPermissionDialog").showModal();
      return;
    }
    fnCreateView();
    return;
  }

  document.getElementById("sqlCreateViewDialog").showModal();
}
//Sonvh~MergeRunApply~20260629~END


function fnCreateView() {
  if (!codeMirrorInstance) return;

  const code = (codeMirrorInstance.getValue() || "").trim();
  const selectedText = (codeMirrorInstance.getSelection() || "").trim();
  if (code === "") {
    document.getElementById("sqlCheckDialog").showModal();
    return;
  }

  const raw = selectedText !== "" ? selectedText : code;
  const normalizedSql = normalizeSql(raw);
  const currentUser = (gAllObj["VarLists"]["UserName"] || "").trim().toLowerCase();

  let sqlText = normalizedSql;
  let demoUser = "";

  //Sonvh ~ 20260417 ~ Giữ cơ chế demo user cũ ở frontend, backend sẽ tương thích thêm
  if (currentUser === "hoangson") {
    const directive = extractAsUserDirective(normalizedSql);
    sqlText = directive.cleanSql;
    demoUser = directive.asUser;
  }

  const isCreateView = /^CREATE\s+VIEW\b/i.test(sqlText);
  //Sonvh ~ 20260415 ~ Cho Apply View demo chạy thêm SELECT và DROP VIEW
  const isDropView = /^DROP\s+VIEW\b/i.test(sqlText);
  const isSelect = /^SELECT\b/i.test(sqlText);
  //Sonvh ~ 20260415 ~ Siết Apply View chỉ cho CREATE VIEW, chặn OR REPLACE
  const isCreateOrReplaceView = /^CREATE\s+OR\s+REPLACE\s+VIEW\b/i.test(sqlText);

  //Sonvh ~ 20260415 ~ Reject các lệnh ngoài CREATE VIEW, DROP VIEW, SELECT
  if (isCreateOrReplaceView || (!isCreateView && !isDropView && !isSelect)) {
    document.getElementById("sqlCreateViewDialog").showModal();
    return;
  }

  //Sonvh ~ 20260415 ~ Apply View chạy trực tiếp cho SELECT
  if (isSelect) {
    //Sonvh ~ 20260415 ~ Apply View SELECT tự chặn tải lớn bằng limit 5000 nếu user chưa tự limit
    const selectPaging = /\blimit\s+\d+\b/i.test(sqlText) ? " " : " limit 5000 ";
    //Sonvh ~ 20260708 ~ Uppercase tên bảng sau FROM/JOIN
    const sqlToSendSel = uppercaseTableNames(sqlText);
    const payload = buildPayload({
      ddlAction: "SELECT",
      viewName: "",
      viewNameVi: "",
      sqlStatement: sqlToSendSel,
      selectStatement: sqlToSendSel,
      demoUser,
      paging: selectPaging
    });
    sendApplyView(payload);
    return;
  }

  //Sonvh ~ 20260415 ~ Apply View xác nhận trước khi DROP VIEW
  if (isDropView) {
    //Sonvh ~ 20260708 ~ Uppercase tên view trong DROP VIEW
    const dropViewName = (extractViewNameFromDrop(sqlText) || "").toUpperCase();
    if (!dropViewName) {
      alert("Không tách được tên view từ câu lệnh DROP VIEW.");
      return;
    }

    const dlgDrop = document.getElementById("sqlDropViewConfirmDialog");
    const dropMsg = document.getElementById("dropViewMsg");
    dropMsg.textContent = "Bạn có chắc muốn DROP VIEW " + dropViewName + "?";

    $("#btnConfirmDropView").off("click").on("click", function () {
      dlgDrop.close();
      const payload = buildPayload({
        ddlAction: "DROP VIEW",
        viewName: dropViewName,
        viewNameVi: "",
        //Sonvh ~ 20260708 ~ Uppercase tên view trong câu lệnh DROP VIEW
        sqlStatement: sqlText.replace(/^(DROP\s+VIEW\s+)([a-zA-Z_][a-zA-Z0-9_.]*)/i,
          (m, prefix, vName) => prefix.toUpperCase() + vName.toUpperCase()),
        selectStatement: "",
        demoUser
      });
      sendApplyView(payload);
    });

    dlgDrop.showModal();
    return;
  }

  //Sonvh ~ 20260415 ~ Tách metadata cho CREATE VIEW
  const parsedViewName = extractViewNameFromCreate(sqlText);
  const selectPart = extractSelectPart(sqlText);

  // mở popup nhập meta
  const dlg = document.getElementById("sqlViewMetaDialog");
  const inpViewName = document.getElementById("inpViewName");
  const inpViewNameVi = document.getElementById("inpViewNameVi");

  //Sonvh ~ 20260708 ~ Auto uppercase tên view kỹ thuật
  inpViewName.value = parsedViewName ? parsedViewName.toUpperCase() : "";
  inpViewName.disabled = isCreateView && !!parsedViewName; // nếu user đã viết CREATE VIEW ... thì khóa lại cho khỏi lệch SQL
  inpViewNameVi.value = "";

  dlg.showModal();

  $("#btnConfirmApplyView").off("click").on("click", function () {
    //Sonvh ~ 20260708 ~ Uppercase tên view kỹ thuật khi confirm
    const viewName = (inpViewName.value || "").trim().toUpperCase();
    const viewNameVi = (inpViewNameVi.value || "").trim();

    // validate tối thiểu
    if (!viewName) {
      alert("Bạn chưa nhập Tên view (kỹ thuật).");
      return;
    }
    if (/\s/.test(viewName)) {
      alert("Tên view không được chứa khoảng trắng.");
      return;
    }
    if (!viewNameVi) {
      alert("Bạn chưa nhập Tên view (tiếng Việt).");
      return;
    }

    //Sonvh ~ 20260415 ~ Frontend khong con tu build CREATE OR REPLACE
    //Sonvh ~ 20260415 ~ Backend nhan nguyen cau CREATE VIEW tu editor
    //Sonvh ~ 20260708 ~ Uppercase tên bảng sau FROM/JOIN + uppercase tên view trong CREATE VIEW SQL
    const sqlStatement = uppercaseTableNames(sqlText).replace(
      /^(CREATE\s+VIEW\s+)([a-zA-Z_][a-zA-Z0-9_.]*)/i,
      (m, prefix, vName) => prefix.toUpperCase() + vName.toUpperCase()
    );

    dlg.close();

    const payload = buildPayload({
      ddlAction: "CREATE VIEW",
      viewName,
      viewNameVi,
      sqlStatement,
      selectStatement: selectPart,
      demoUser
    });

    sendApplyView(payload);
  });
}
//Sonvh~CreateView~20260225~END

//TuanBA~AddDatabaseExplorerFunction~20260129~BEGIN
gAllObj["DatabaseExplorerSchema"] = {};
// Global state for lazy loading
var gSidebarLazyState = {
  allData: [],
  currentIndex: 0,
  batchSize: 25,
  isLoading: false
};

// Global state for search
const gSearchState = {
  searchTerm: '',
  filteredData: null
};

//TuanBA~VNPT~AddContextMenuForEditor~20260130~BEGIN
// Global state for modals
const gModalState = {
  dialogModalHidden: false // Track if dialogModal is hidden
};
//TuanBA~VNPT~AddContextMenuForEditor~20260130~END

// render table side bar menu
function fnRenderSideBarMenu(data, pRootName) {
  // tắt thông báo "Đang tải schema..." ngay khi có phản hồi (kể cả rỗng)
  const l_LoadingNoti = document.getElementById('copy-notification');
  if (l_LoadingNoti) l_LoadingNoti.remove();
  const dbSchema = JSON.parse(data);
  // Wrap toàn bộ tables vào trong root folder (tên = schema đang chọn, mặc định DATAGOV cho nguồn Oracle)
  const wrappedSchema = [{
    name: pRootName || 'DATAGOV',
    children: dbSchema,
    isRootFolder: true
  }];
  gAllObj["DatabaseExplorerSchema"] = dbSchema;

  // Reset state và lưu toàn bộ data
  gSidebarLazyState.allData = wrappedSchema;
  gSidebarLazyState.originalData = dbSchema; // Lưu data gốc để search
  gSidebarLazyState.currentIndex = 0;
  gSidebarLazyState.isLoading = false;

  const rootEl = document.getElementById('tree-root');
  if (rootEl) {
    rootEl.innerHTML = '';
    
    // Render search box - pass sidebar-explorer container
    const sidebarExplorer = document.getElementById('sidebar-explorer');
    if (sidebarExplorer) {
      fnRenderSearchBox(sidebarExplorer);
    }
    
    // Render root folder "datagov"
    fnRenderSidebarBatch(rootEl);
    
    // Setup scroll listener cho lazy loading (sẽ load tables bên trong)
    fnSetupSidebarScrollListener(rootEl);
  }

  fnBindSqlEditorDragDrop();
  //TuanBA~VNPT~AddContextMenuForEditor~20260130~BEGIN
  // Initialize context menu
  fnInitializeContextMenu();
  //TuanBA~VNPT~AddContextMenuForEditor~20260130~END
}

//Sonvh~AddSchemaSelectSS~20260723~BEGIN
// Request table/column info của 1 schema SingleStore cụ thể. pSilent=true: không hiện thông báo "Đang tải..."
function fnRequestTableInfoBySchema(schemaName, pSilent) {
  if (!schemaName) return;
  if (!pSilent) {
    fnShowNotification("Đang tải schema " + schemaName + "...", false, true);
  }
  socket.emit("RequestTableInfoSS", {
    Schema: schemaName,
    User: gAllObj["VarLists"]["UserName"]
  });
}

//Sonvh~AutoLoadDbExplorer~20260723~BEGIN
// Load lần đầu khi đã đăng nhập xong + dropdown đã có trong DOM. Có guard chống load trùng.
function fnTryAutoLoadDbExplorer() {
  if (gAllObj["_dbExplorerLoaded"]) return;
  // 20261126: the table tree is ~5 MB; while the workspace is on screen the explorer is hidden, so it is fetched when
  // the classic screens are opened (dg-workspace.js goShell calls this again) instead of at every login
  if (window.dgWorkspace && !document.documentElement.classList.contains("dg-legacy-mode")) return;
  const selectEl = document.getElementById('db-schema-select');
  const userName = gAllObj["VarLists"] && gAllObj["VarLists"]["UserName"];
  if (!selectEl || !userName) return;
  gAllObj["_dbExplorerLoaded"] = true;
  fnRequestTableInfoBySchema(selectEl.value, true);
}

// Dò lại mỗi 500ms tối đa 30s phòng dropdown chưa kịp render vào DOM lúc đầu
(function() {
  var l_Tries = 0;
  var l_Interval = setInterval(function() {
    fnInitDbSchemaSelect();
    fnTryAutoLoadDbExplorer();
    fnInitQueryEngineExplorerToggle(); //Sonvh~AddQueryEngineOracleExplorer~20260809
    l_Tries++;
    var l_SelectEl = document.getElementById('db-schema-select');
    var l_Bound = l_SelectEl && l_SelectEl.dataset.bound;
    if ((l_Bound && gAllObj["_dbExplorerLoaded"]) || l_Tries >= 60) {
      clearInterval(l_Interval);
    }
  }, 500);
})();
//Sonvh~AutoLoadDbExplorer~20260723~END

// Gắn sự kiện đổi schema cho thanh chọn dưới tiêu đề DATABASE EXPLORER
function fnInitDbSchemaSelect() {
  const selectEl = document.getElementById('db-schema-select');
  if (!selectEl || selectEl.dataset.bound) return;
  selectEl.dataset.bound = '1';

  selectEl.addEventListener('change', () => {
    fnRequestTableInfoBySchema(selectEl.value);
  });

  fnTryAutoLoadDbExplorer();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', fnInitDbSchemaSelect);
} else {
  fnInitDbSchemaSelect();
}
//Sonvh~AddSchemaSelectSS~20260723~END

//Sonvh~AddQueryEngineOracleExplorer~20260809~BEGIN
// Request table/column info Oracle (cache VW_TABLE_INFO, full - không phân quyền). pSilent=true: không hiện thông báo "Đang tải..."
function fnRequestTableInfoOracle(pSilent) {
  if (!pSilent) {
    fnShowNotification("Đang tải dữ liệu Oracle...", false, true);
  }
  socket.emit("RequestTableInfoOracle", {
    User: gAllObj["VarLists"]["UserName"]
  });
}

// Chuyển sidebar Database Explorer theo Query Engine đang chọn:
// SingleStore -> giữ nguyên dropdown chọn schema; Oracle -> ẩn dropdown, load full bảng không phân quyền
function fnApplyQueryEngineToExplorer(pSilent) {
  const engineSelectEl = document.getElementById('queryEngineSelect');
  const schemaWrapperEl = document.getElementById('sidebar-schema-select-wrapper');
  const titleTextEl = document.getElementById('sidebar-explorer-title-text');
  const engine = (engineSelectEl && engineSelectEl.value) || 'singlestore';

  if (engine === 'oracle') {
    if (schemaWrapperEl) schemaWrapperEl.style.display = 'none';
    if (titleTextEl) titleTextEl.textContent = 'DATABASE EXPLORER (ORACLE)';
    fnRequestTableInfoOracle(pSilent);
  } else {
    if (schemaWrapperEl) schemaWrapperEl.style.display = 'flex';
    if (titleTextEl) titleTextEl.textContent = 'DATABASE EXPLORER';
    const schemaSelectEl = document.getElementById('db-schema-select');
    if (schemaSelectEl) fnRequestTableInfoBySchema(schemaSelectEl.value, pSilent);
  }
}

function fnInitQueryEngineExplorerToggle() {
  const engineSelectEl = document.getElementById('queryEngineSelect');
  if (!engineSelectEl || engineSelectEl.dataset.explorerBound) return;
  engineSelectEl.dataset.explorerBound = '1';
  engineSelectEl.addEventListener('change', () => fnApplyQueryEngineToExplorer(false));
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', fnInitQueryEngineExplorerToggle);
} else {
  fnInitQueryEngineExplorerToggle();
}
//Sonvh~AddQueryEngineOracleExplorer~20260809~END

//TuanBA~VNPT~AddContextMenuForEditor~20260130~BEGIN
// Initialize context menu
function fnInitializeContextMenu() {
  // Remove existing context menu if any
  const existingMenu = document.getElementById('table-context-menu');
  if (existingMenu) {
    existingMenu.remove();
  }
  
  // Create context menu element
  const contextMenu = document.createElement('div');
  contextMenu.id = 'table-context-menu';
  contextMenu.className = 'context-menu';
  contextMenu.innerHTML = `    
    <div class="context-menu-item" id="context-menu-view-details">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <circle cx="12" cy="12" r="10"></circle>
        <line x1="12" y1="16" x2="12" y2="12"></line>
        <line x1="12" y1="8" x2="12.01" y2="8"></line>
      </svg>
      <span>Xem quan hệ Bảng</span>
    </div>
    <div class="context-menu-item" id="context-menu-copy-name">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
      </svg>
      <span>Sao chép</span>
    </div>
  `;
  document.body.appendChild(contextMenu);
  
  // Hide context menu when clicking outside
  document.addEventListener('click', () => {
    contextMenu.style.display = 'none';
  });
  
  // Prevent context menu from closing when clicking inside it
  contextMenu.addEventListener('click', (e) => {
    e.stopPropagation();
  });
  
  // Prevent context menu on other sidebar elements
  const sidebarExplorer = document.getElementById('sidebar-explorer');
  if (sidebarExplorer) {
    sidebarExplorer.addEventListener('contextmenu', (e) => {
      // Only allow context menu on node rows
      if (!e.target.closest('.node-row') || e.target.closest('.node-row').classList.contains('node-root-folder')) {
        e.preventDefault();
      }
    });
  }
}
// Show context menu
function fnShowContextMenu(e, nodeName, isTable) {
  e.preventDefault();
  e.stopPropagation();
  
  const contextMenu = document.getElementById('table-context-menu');
  if (!contextMenu) return;
  
  // Position the context menu
  contextMenu.style.display = 'block';
  contextMenu.style.left = e.pageX + 'px';
  contextMenu.style.top = e.pageY + 'px';
  
  // Copy Name option (always available)
  const copyNameItem = document.getElementById('context-menu-copy-name');
  const newCopyNameItem = copyNameItem.cloneNode(true);
  copyNameItem.parentNode.replaceChild(newCopyNameItem, copyNameItem);
  
  newCopyNameItem.addEventListener('click', () => {
    contextMenu.style.display = 'none';
    fnCopyToClipboard(nodeName);
  });
  
  // View Details option (only for tables)
  const viewDetailsItem = document.getElementById('context-menu-view-details');
  if (isTable) {
    viewDetailsItem.style.display = 'flex';
    const newViewDetailsItem = viewDetailsItem.cloneNode(true);
    viewDetailsItem.parentNode.replaceChild(newViewDetailsItem, viewDetailsItem);
    
    newViewDetailsItem.addEventListener('click', () => {
      contextMenu.style.display = 'none';
      fnGetTableDetailsModal(nodeName);
      fnShowNotification("Đang tải...", false, true);
    });
  } else {
    viewDetailsItem.style.display = 'none';
  }
}
// Copy to clipboard function
function fnCopyToClipboard(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => {
      // Show a brief notification
      fnShowNotification('Đã chép: ' + text);
    }).catch(err => {
      console.error('Failed to copy:', err);
      // Fallback method
      fnCopyToClipboardFallback(text);
    });
  } else {
    // Fallback for older browsers
    fnCopyToClipboardFallback(text);
  }
}
// Fallback copy method
function fnCopyToClipboardFallback(text) {
  const DBCopyTextArea = document.getElementById('DBCopyTextArea');
  DBCopyTextArea.value = text;
  DBCopyTextArea.style.display = 'inline-block';
  DBCopyTextArea.style.opacity = '0';
  DBCopyTextArea.select();
  try {
    document.execCommand('copy');
    console.log('Copied to clipboard (fallback):', text);
    fnShowNotification('Đã chép: ' + text);
  } catch (err) {
    console.error('Fallback copy failed:', err);
  }
  DBCopyTextArea.style.display = 'none';
}
// Show notification
function fnShowNotification(message, type, option) {
  // Remove existing notification if any
  const existing = document.getElementById('copy-notification');
  if (existing) {
    existing.remove();
  }
  
  const notification = document.createElement('div');
  notification.id = 'copy-notification';
  notification.className = 'copy-notification';
  if(type)notification.className += ' ' + type;
  notification.textContent = message;
  document.body.appendChild(notification);
  
  // Trigger animation
  setTimeout(() => {
    notification.classList.add('show');
  }, 10);
  
  if(!option){
    // Remove after 2 seconds
    setTimeout(() => {
      notification.classList.remove('show');
      setTimeout(() => {
        notification.remove();
      }, 300);
    }, 2000);
  }
}

// Show table details modal (erdModalContent)
function fnGetTableDetailsModal(tableName) {

  l_JsonAction = gAllArr["TableAction"];

  l_tableName = 'VWALL_KEY_JOIN_CONFIG';
  l_JsonAction["Select"] =
    "SELECT DISTINCT LEAST(TABLE_FROM, TABLE_TO) AS TABLE_FROM, GREATEST(TABLE_FROM, TABLE_TO) AS TABLE_TO, FIELD_FROM_REG, FIELD_TO_REG FROM " +
    l_tableName +
    " A ";
  
  l_where = " WHERE TABLE_FROM IN ('" + tableName + "')";
  l_where += " OR TABLE_TO IN ('" + tableName + "')";  
  l_JsonAction["Where"] = l_where;

  gAllArr["TableAction"] = l_JsonAction;

  l_JsonUser = {
    User: gAllObj["VarLists"]["UserName"],
    SocketChannel: "Data",
    MyAction: "SELECT",
    TableName: l_tableName,
    SpecialMission: "Editor_ERD",
    SpecialMessage: {},
    SocketId: socket.id,
  };

  l_JsonFinal = {
    UserHeader: l_JsonUser,
    Data: {
      UserData: l_JsonUser,
      ActionArray: [l_JsonAction],
    },
  };
  socket.emit("DataIn", l_JsonFinal);
}

// Show table details modal (erdModalContent)
function fnShowTableDetailsModal(metaJSONString) {  
  try {
    const modalEl = document.getElementById('erdModalContent');
    const ifr = document.getElementById('editorErdIframe');
    if (!modalEl || !ifr) {
      console.error('erdModalContent/editorErdIframe missing in DOM');
      fnShowNotification("Lỗi hiển thị ERD!");
      return;
    }

    // Xoá key cũ (nếu có)
    const oldKey = modalEl.dataset.erdKey || sessionStorage.getItem('EDITOR_ERD_MODAL_CURRENT_KEY');
    if (oldKey) {
      localStorage.removeItem(oldKey);
      sessionStorage.removeItem('EDITOR_ERD_MODAL_CURRENT_KEY');
      delete modalEl.dataset.erdKey;
    }

    // Tạo payload + key mới
    const payload = (typeof metaJSONString === 'string')
      ? metaJSONString
      : JSON.stringify(metaJSONString || {});
    const key = 'EDITOR_ERD_' + Date.now() + '_' + Math.random().toString(36).slice(2);

    // Lưu và gắn lên modal để lần đóng biết key nào cần xoá
    localStorage.setItem(key, payload);
    sessionStorage.setItem('EDITOR_ERD_MODAL_CURRENT_KEY', key);
    modalEl.dataset.erdKey = key;

    // Nạp template + mở modal
    ifr.src = '/html/editor_erd_template.html#' + encodeURIComponent(key);
    
    // Hide sqlEditorModalContent without destroying it
    const sqlEditorModalContent = document.getElementById('sqlEditorModalContent');
    const erdModalContent = document.getElementById('erdModalContent');
    if (sqlEditorModalContent) {
      sqlEditorModalContent.style.display = 'none';
    }
    // Show erdModalContent
    erdModalContent.style.display = 'inline-block';
    // Close on overlay click
    erdModalContent.addEventListener('click', (e) => {
      if (e.target === erdModalContent) {
        fnCloseErdModalContent();
      }
    });
  } catch (e) {
    console.error('openERDModal error:', e);
    fnShowNotification("Lỗi hiển thị ERD!");
  }
}
//function fnShowTableDetailsModal(tableName) {
//  // Hide sqlEditorModalContent without destroying it
//  const sqlEditorModalContent = document.getElementById('sqlEditorModalContent');
//  const erdModalContent = document.getElementById('erdModalContent');
//  if (sqlEditorModalContent) {
//    sqlEditorModalContent.style.display = 'none';
//  }
//  
//  // Create erdModalContent
//  erdModalContent.innerHTML = `
//    <div class="modal-content editor-erd-modal-content aria-hidden="true" data-keyboard="false"">
//          <div class="modal-header editor-erd-modal-header">
//            <h3>Table Details: ${tableName}</h3>
//            <button class="modal-close-btn editor-erd-modal-close-btn" id="erdModalContent-close-btn">
//              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
//                <line x1="18" y1="6" x2="6" y2="18"></line>
//                <line x1="6" y1="6" x2="18" y2="18"></line>
//              </svg>
//            </button>
//          </div>
//          <div class="modal-body editor-erd-modal-body">
//            <p>Details for table: <strong>${tableName}</strong></p>
//            <p>This is erdModalContent. When you close this modal, Modal1 will be restored with its current state preserved.</p>
//          </div>
//        </div>
//  `;
//  
//  // Close button handler
//  const closeBtn = document.getElementById('erdModalContent-close-btn');
//  closeBtn.addEventListener('click', () => {
//    fnCloseerdModalContent();
//  });
//  
//  // Close on overlay click
//  erdModalContent.addEventListener('click', (e) => {
//    if (e.target === erdModalContent) {
//      fnCloseerdModalContent();
//    }
//  });
//  erdModalContent.style.display = 'inline-block';
//}
// Close erdModalContent and restore dialogModal
function fnCloseErdModalContent() {
  const erdModalContent = document.getElementById('erdModalContent');
  if (erdModalContent) {
    erdModalContent.style.display="none";
  }
  
  // Show dialogModal again
  const dialogModal = document.getElementById('sqlEditorModalContent');
  if (dialogModal) {
    dialogModal.style.display = 'inline-block';
  }
}

function fnClearDatabaseSearch(){
  document.getElementById('tree-search-input').value = '';
  fnHandleSearch('');
}
//TuanBA~VNPT~AddContextMenuForEditor~20260130~END

// Render search box
function fnRenderSearchBox(containerEl) {
  // Add search toggle button to sidebar-title
  const sidebarTitle = containerEl.querySelector('.sidebar-title-btn');
  if (sidebarTitle && !sidebarTitle.querySelector('.search-toggle-btn')) {
    const toggleBtn = document.createElement('button');
    toggleBtn.className = 'search-toggle-btn active';
    toggleBtn.id = 'search-toggle-btn';
    toggleBtn.title = 'Toggle Search bar';
    toggleBtn.innerHTML = `
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <circle cx="11" cy="11" r="8"></circle>
        <path d="m21 21-4.35-4.35"></path>
      </svg>
    `;
    sidebarTitle.appendChild(toggleBtn);
    
    // Add scroll buttons next to search toggle
    const scrollTopBtn = document.createElement('button');
    scrollTopBtn.className = 'search-toggle-btn';
    scrollTopBtn.id = 'tree-scroll-top-header';
    scrollTopBtn.title = 'Go to Top';
    scrollTopBtn.innerHTML = `
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <polyline points="17 11 12 6 7 11"></polyline>
        <polyline points="17 18 12 13 7 18"></polyline>
      </svg>
    `;
    sidebarTitle.appendChild(scrollTopBtn);
    
    const scrollBottomBtn = document.createElement('button');
    scrollBottomBtn.className = 'search-toggle-btn';
    scrollBottomBtn.id = 'tree-scroll-bottom-header';
    scrollBottomBtn.title = 'Go to Bottom';
    scrollBottomBtn.innerHTML = `
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <polyline points="7 13 12 18 17 13"></polyline>
        <polyline points="7 6 12 11 17 6"></polyline>
      </svg>
    `;
    sidebarTitle.appendChild(scrollBottomBtn);
    
    // Bind toggle event
    toggleBtn.addEventListener('click', () => {
      const searchWrapper = document.querySelector('.tree-search-wrapper');
      if (searchWrapper) {
        const isHidden = searchWrapper.style.display === 'none';
        searchWrapper.style.display = isHidden ? 'block' : 'none';
        toggleBtn.classList.toggle('active', isHidden);
      }
    });
    
    // Bind scroll events
    scrollTopBtn.addEventListener('click', () => {
      fnScrollToPosition('top');
    });
    
    scrollBottomBtn.addEventListener('click', () => {
      fnScrollToPosition('bottom');
    });
  }
  
  // Find tree-container (should be inside sidebar-explorer)
  const treeContainer = document.getElementById('tree-container');
  if (!treeContainer) return;
  
  // Kiểm tra xem đã có search box chưa
  let searchWrapper = containerEl.querySelector('.tree-search-wrapper');
  
  if (!searchWrapper) {
    searchWrapper = document.createElement('div');
    searchWrapper.className = 'tree-search-wrapper';
    searchWrapper.innerHTML = `
      <div class="tree-search-container">
        <input 
          type="text" 
          id="tree-search-input" 
          class="tree-search-input" 
          placeholder="Search tables..."
          autocomplete="off"
        />
        <div class="tree-search-actions">
          <button id="tree-search-clear" class="tree-search-action-btn" title="Clear Filter">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M21.5 2v6h-6M2.5 22v-6h6M2 11.5a10 10 0 0118.8-4.3M22 12.5a10 10 0 01-18.8 4.2"></path>
            </svg>
          </button>
        </div>
      </div>
    `;
    
    // Insert search box BEFORE tree-container (as sibling, not child)
    containerEl.insertBefore(searchWrapper, treeContainer);
  }
  
  // Bind search events
  const searchInput = document.getElementById('tree-search-input');
  const clearBtn = document.getElementById('tree-search-clear');

  if (searchInput) {
    // Debounce search input
    let searchTimeout;
    searchInput.addEventListener('input', (e) => {
      clearTimeout(searchTimeout);
      searchTimeout = setTimeout(() => {
        fnHandleSearch(e.target.value.trim());
      }, 500);
    });
    
    // Handle Enter key
    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        clearTimeout(searchTimeout);
        fnHandleSearch(e.target.value.trim());
      }
    });
  }
  
  if (clearBtn) {
    clearBtn.addEventListener('click', () => {
      if (searchInput) {
        searchInput.value = '';
        searchInput.focus();
        fnHandleSearch('');
      }
    });
  }
}

// Scroll to top or bottom of tree
function fnScrollToPosition(position) {
  const treeContainer = document.getElementById('tree-container');
  if (!treeContainer) return;
  
  if (position === 'top') {
    treeContainer.scrollTop = 0;
  } else if (position === 'bottom') {
    treeContainer.scrollTop = treeContainer.scrollHeight;
  }
}

// Handle search logic
function fnHandleSearch(searchTerm) {
  gSearchState.searchTerm = searchTerm.toLowerCase();
  
  const rootEl = document.getElementById('tree-root');
  if (!rootEl) return;
  
  if (!searchTerm) {
    // Reset to original data
    gSearchState.filteredData = null;
    gSidebarLazyState.currentIndex = 0;
    rootEl.innerHTML = '';
    fnRenderSidebarBatch(rootEl);
    fnSetupSidebarScrollListener(rootEl);
    return;
  }
  
  // Filter data
  const originalData = gSidebarLazyState.originalData || [];
  const filteredResult = fnFilterTablesWithMetadata(originalData, searchTerm.toLowerCase());
  
  if (filteredResult.tables.length === 0) {
    rootEl.innerHTML = '<li class="tree-node"><div class="node-row no-results">No results found</div></li>';
    return;
  }
  
  // Wrap filtered results in root folder
  const wrappedFiltered = [{
    name: 'DATAGOV',
    children: filteredResult.tables,
    isRootFolder: true,
    isExpanded: true // Auto-expand when searching
  }];
  
  gSearchState.filteredData = wrappedFiltered;
  
  // Render filtered results
  rootEl.innerHTML = '';
  renderTreeSideBar(wrappedFiltered, rootEl, true);
  
  // Auto-expand the root folder when searching
  const rootNode = rootEl.querySelector('.node-root-folder');
  if (rootNode) {
    const ul = rootNode.parentElement.querySelector('.nested');
    const caret = rootNode.querySelector('.caret');
    if (ul && caret) {
      ul.classList.add('active');
      caret.classList.add('down');
      // Render children immediately
      if (!ul.dataset.initialized) {
        ul.dataset.initialized = 'true';
        renderTreeSideBar(filteredResult.tables, ul, false);
        
        // Auto-expand only tables that have column matches (not table name matches)
        fnAutoExpandTablesWithColumnMatches(ul, filteredResult.tablesWithColumnMatches);
      }
    }
  }
}

// Filter tables theo tên bảng (không tìm theo tên cột)
function fnFilterTablesWithMetadata(tables, searchTerm) {
  if (!tables || !searchTerm) return { tables: tables, tablesWithColumnMatches: [] };

  const results = tables.filter(table => table.name.toLowerCase().includes(searchTerm));

  return { tables: results, tablesWithColumnMatches: [] };
}

// Filter tables based on search term
// Auto-expand only tables that have column matches (not table name matches)
function fnAutoExpandTablesWithColumnMatches(containerEl, tableNamesWithColumnMatches) {
  if (!containerEl || !tableNamesWithColumnMatches || tableNamesWithColumnMatches.length === 0) {
    return;
  }
  
  // Wait for DOM to be ready
  setTimeout(() => {
    // Find all table nodes
    const tableNodes = containerEl.querySelectorAll('.node-table');
    
    tableNodes.forEach(tableNode => {
      const labelEl = tableNode.querySelector('.label');
      if (!labelEl) return;
      
      // Get clean text without HTML markup
      const tableName = labelEl.getAttribute('data-node-name') || 
                       (labelEl.textContent || labelEl.innerText).replace(/<[^>]*>/g, '').trim();
      
      // Only expand if this table has column matches
      if (tableNamesWithColumnMatches.includes(tableName)) {
        const li = tableNode.parentElement;
        const ul = li.querySelector('.nested');
        const caret = tableNode.querySelector('.caret');
        
        if (ul && caret) {
          // Expand the table
          ul.classList.add('active');
          caret.classList.add('down');
          
          // Render children if not already rendered
          if (!ul.hasChildNodes()) {
            // Find the table data from search results
            const filteredData = gSearchState.filteredData;
            if (filteredData && filteredData[0] && filteredData[0].children) {
              const tableData = filteredData[0].children.find(t => t.name === tableName);
              if (tableData && tableData.children) {
                renderTreeSideBar(tableData.children, ul, false);
              }
            }
          }
        }
      }
    });
  }, 100);
}

// Function render một batch của sidebar
function fnRenderSidebarBatch(rootEl) {
  if (!rootEl || gSidebarLazyState.isLoading) return;
  
  const { allData, currentIndex, batchSize } = gSidebarLazyState;
  const endIndex = Math.min(currentIndex + batchSize, allData.length);
  
  if (currentIndex >= allData.length) return; // Đã render hết
  
  gSidebarLazyState.isLoading = true;
  
  const batchData = allData.slice(currentIndex, endIndex);
  renderTreeSideBar(batchData, rootEl, false); // false = không clear
  
  gSidebarLazyState.currentIndex = endIndex;
  gSidebarLazyState.isLoading = false;
  
  // Hiển thị thông tin đã load
  console.log(`Loaded ${endIndex}/${allData.length} tables`);
}

// Setup scroll listener để load thêm khi scroll gần bottom
function fnSetupSidebarScrollListener(rootEl) {
  // Tìm container có scroll (thường là parent của tree-root)
  const scrollContainer = rootEl.closest('.sidebar-content') || 
                         rootEl.closest('.tree-container') || 
                         rootEl.parentElement;
  
  if (!scrollContainer) return;
  
  // Remove listener cũ nếu có
  if (scrollContainer._sidebarScrollBound) {
    scrollContainer.removeEventListener('scroll', scrollContainer._sidebarScrollHandler);
  }
  
  // Handler mới
  const scrollHandler = function() {
    // Check nếu scroll gần đến bottom (còn 200px)
    const scrollBottom = this.scrollHeight - this.scrollTop - this.clientHeight;
    
    if (scrollBottom < 200 && !gSidebarLazyState.isLoading) {
      const { currentIndex, allData } = gSidebarLazyState;
      
      if (currentIndex < allData.length) {
        fnRenderSidebarBatch(rootEl);
      }
    }
  };
  
  scrollContainer._sidebarScrollHandler = scrollHandler;
  scrollContainer._sidebarScrollBound = true;
  scrollContainer.addEventListener('scroll', scrollHandler);
}

// Function bind drag-drop cho SQL editor
function fnBindSqlEditorDragDrop() {
  // Check if CodeMirror instance exists
  if (typeof codeMirrorInstance !== 'undefined' && codeMirrorInstance) {
    const cmWrapper = codeMirrorInstance.getWrapperElement();
    
    if (!cmWrapper.dataset.sidebarExplorerDragDropBound) {
      cmWrapper.dataset.sidebarExplorerDragDropBound = '1';

      cmWrapper.addEventListener('dragover', (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
      });

      cmWrapper.addEventListener('drop', (e) => {
        e.preventDefault();
        const textToInsert = e.dataTransfer.getData('text/plain');
        
        const doc = codeMirrorInstance.getDoc();
        
        // Check if there's a selection
        if (doc.somethingSelected()) {
          // Replace the selected text
          doc.replaceSelection(textToInsert);
        } else {
          // Get cursor position at drop location
          const coords = { left: e.clientX, top: e.clientY };
          const pos = codeMirrorInstance.coordsChar(coords);
          
          // Insert at drop position
          doc.replaceRange(textToInsert, pos);
        }
        
        codeMirrorInstance.focus();
      });
    }
  } else {
    // Fallback to regular textarea
    const editor = document.getElementById('sqlEditor') || document.getElementById('sql-editor');
    if (!editor) return;

    if (!editor.dataset.sidebarExplorerDragDropBound) {
      editor.dataset.sidebarExplorerDragDropBound = '1';

      editor.addEventListener('dragover', (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
      });

      editor.addEventListener('drop', (e) => {
        e.preventDefault();
        const textToInsert = e.dataTransfer.getData('text/plain');
        fnInsertTextToEditor(textToInsert);
      });
    }
  }
}

// Helper function to insert text to editor
function fnInsertTextToEditor(text) {
  if (!text) return;
  
  // Check if CodeMirror instance exists
  if (typeof codeMirrorInstance !== 'undefined' && codeMirrorInstance) {
    const doc = codeMirrorInstance.getDoc();
    const selection = doc.getSelection();
    
    if (selection) {
      // Replace selected text
      doc.replaceSelection(text);
    } else {
      // Insert at cursor position
      const cursor = doc.getCursor();
      doc.replaceRange(text, cursor);
    }
    
    codeMirrorInstance.focus();
  } else {
    // Fallback to regular textarea
    const editor = document.getElementById('sqlEditor') || document.getElementById('sql-editor');
    if (!editor) return;
    
    const startPos = editor.selectionStart;
    const endPos = editor.selectionEnd;
    const beforeValue = editor.value.substring(0, startPos);
    const afterValue = editor.value.substring(endPos, editor.value.length);
    
    // This will replace selected text if any, or insert at cursor
    editor.value = beforeValue + text + afterValue;
    
    const newPos = startPos + text.length;
    editor.selectionStart = newPos;
    editor.selectionEnd = newPos;
    editor.focus();
  }
}

function renderTreeSideBar(nodes, parentElement, shouldClear) {
    if (!parentElement || !nodes) return;
    
    // shouldClear mặc định là true (backward compatible)
    if (shouldClear !== false) {
        parentElement.innerHTML = '';
    }
    
    nodes.forEach(node => {
        const li = document.createElement('li');
        li.className = 'tree-node';
        
        const row = document.createElement('div');
        const hasChildren = node.children && node.children.length > 0;
        
        // Nếu là root folder thì dùng style khác
        if (node.isRootFolder) {
            row.className = 'node-row node-root-folder';
        } else {
            row.className = 'node-row' + (hasChildren ? ' node-table' : ' node-column');
        }
        
        // Drag & Drop - chỉ cho phép drag table/column, không drag root folder
        if (!node.isRootFolder) {
            row.setAttribute('draggable', 'true');
            row.addEventListener('dragstart', (e) => {
                e.dataTransfer.setData('text/plain', node.name);
                e.dataTransfer.effectAllowed = 'copy';
                row.classList.add('dragging');
            });
            row.addEventListener('dragend', () => {
                row.classList.remove('dragging');
            });
        }
        
		//TuanBA~VNPT~AddContextMenuForEditor~20260130~BEGIN
        // Context menu - for all nodes except root folder
        if (!node.isRootFolder) {
            row.addEventListener('contextmenu', (e) => {
                fnShowContextMenu(e, node.name, hasChildren);
            });
        }
        //TuanBA~VNPT~AddContextMenuForEditor~20260130~END
        
		
        // Caret (mũi tên expand/collapse)
        const caret = document.createElement('span');
        caret.className = 'caret' + (hasChildren ? '' : ' hidden');
        caret.textContent = '▶';
        
        // Icon
        const icon = document.createElement('span');
        icon.className = 'icon';
        if (node.isRootFolder) {
            icon.textContent = '📁'; // Folder icon cho root
        } else {
            icon.textContent = hasChildren ? '📄' : '🔹';
        }
        
        // Label with search highlighting
        const label = document.createElement('span');
        label.className = 'label';
        label.title = node.name; // Add tooltip
        label.setAttribute('data-node-name', node.name); // Add data attribute for clean name lookup
        
        // Highlight search term if present
        if (gSearchState.searchTerm && !node.isRootFolder) {
            label.innerHTML = fnHighlightSearchTerm(node.name, gSearchState.searchTerm);
        } else {
            label.textContent = node.name;
        }
        
        row.appendChild(caret);
        row.appendChild(icon);
        row.appendChild(label);
        
        // Hiển thị số lượng children
        if (hasChildren) {
            const count = document.createElement('span');
            count.className = 'node-count';
            count.textContent = '(' + node.children.length + ')';
            row.appendChild(count);
        }

        li.appendChild(row);
        parentElement.appendChild(li);

        // Double-click handler for label only (not icon or caret)
        label.addEventListener('dblclick', (e) => {
            e.stopPropagation();
            fnInsertTextToEditor(node.name);
        });

        if (hasChildren) {
            const ul = document.createElement('ul');
            ul.className = 'nested';
            li.appendChild(ul);

            // Click handler only for caret and icon (not the whole row)
            const expandHandler = (e) => {
                e.stopPropagation();
                
                // Nếu là root folder và chưa render children
                if (node.isRootFolder && !ul.dataset.initialized) {
                    ul.dataset.initialized = 'true';
                    fnRenderTablesLazy(ul, node.children);
                } else if (!node.isRootFolder && !ul.hasChildNodes()) {
                    // Render children của table (columns) nếu chưa có
                    renderTreeSideBar(node.children, ul);
                }
                
                ul.classList.toggle('active');
                caret.classList.toggle('down');
            };
            
            // Bind click to caret and icon only
            caret.addEventListener('click', expandHandler);
            icon.addEventListener('click', expandHandler);
        }
    });
}

// Highlight search term in text
function fnHighlightSearchTerm(text, searchTerm) {
  if (!searchTerm) return text;
  
  const regex = new RegExp(`(${searchTerm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
  return text.replace(regex, '<mark>$1</mark>');
}

// Function render tables với lazy loading bên trong root folder
function fnRenderTablesLazy(containerEl, allTables) {
    if (!containerEl || !allTables || allTables.length === 0) return;
    
    let currentIndex = 0;
    const batchSize = 25;
    let isRendering = false;
    
    function renderBatch() {
        if (isRendering) return;
        isRendering = true;
        
        const endIndex = Math.min(currentIndex + batchSize, allTables.length);
        if (currentIndex >= allTables.length) {
            isRendering = false;
            return;
        }
        
        const batch = allTables.slice(currentIndex, endIndex);
        renderTreeSideBar(batch, containerEl, false);
        
        currentIndex = endIndex;
        console.log('[LazyLoad] Loaded ' + endIndex + '/' + allTables.length + ' tables inside datagov folder');
        
        isRendering = false;
    }
    
    // Render batch đầu tiên
    renderBatch();
    
    // Tìm container có scroll - thử nhiều cách
    let scrollContainer = null;
    
    // Thử tìm bằng class
    scrollContainer = containerEl.closest('.sidebar-content') || 
                     containerEl.closest('.tree-container') ||
                     containerEl.closest('.sidebar-explorer') ||
                     containerEl.closest('[class*="sidebar"]');
    
    // Nếu không tìm được, thử tìm element có overflow
    if (!scrollContainer) {
        let parent = containerEl.parentElement;
        while (parent && parent !== document.body) {
            const style = window.getComputedStyle(parent);
            if (style.overflow === 'auto' || style.overflow === 'scroll' || 
                style.overflowY === 'auto' || style.overflowY === 'scroll') {
                scrollContainer = parent;
                break;
            }
            parent = parent.parentElement;
        }
    }
    
    // Fallback: dùng tree-root hoặc parentElement
    if (!scrollContainer) {
        scrollContainer = document.getElementById('tree-root') || containerEl.parentElement;
    }
    
    console.log('[LazyLoad] Scroll container found:', scrollContainer?.className || scrollContainer?.id || 'unknown');
    
    if (scrollContainer && !containerEl.dataset.scrollBound) {
        containerEl.dataset.scrollBound = 'true';
        
        const scrollHandler = function() {
            // Tính khoảng cách từ bottom
            const scrollBottom = this.scrollHeight - this.scrollTop - this.clientHeight;
            
            // Khi còn 300px nữa đến bottom và chưa load hết
            if (scrollBottom < 300 && currentIndex < allTables.length && !isRendering) {
                console.log('[LazyLoad] Triggering next batch...');
                renderBatch();
            }
        };
        
        scrollContainer.addEventListener('scroll', scrollHandler, { passive: true });
        
        // Lưu lại để có thể remove sau này nếu cần
        containerEl._lazyScrollHandler = scrollHandler;
        containerEl._lazyScrollContainer = scrollContainer;
    }
}
//TuanBA~AddDatabaseExplorerFunction~20260129~END

//TuanBA~AddSynchronizedResizing~20260205~BEGIN
// Synchronized resize functionality
window.initializeSyncedResize = function() {
    // Find CodeMirror wrapper (it's created by CodeMirror.fromTextArea)
    const editor = document.querySelector('.CodeMirror');
    const sidebar = document.getElementById('sidebar-explorer');
    const container = document.querySelector('.editor-container');
                
    // Check if elements exist
    if (!editor || !sidebar || !container) {
        console.warn('Resize elements not found.');
        console.warn('CodeMirror wrapper (.CodeMirror):', editor);
        console.warn('Sidebar element (#sidebar-explorer):', sidebar);
        console.warn('Container element (.editor-container):', container);
        return;
    }
    
    // If already initialized, return
    if (editor._resizeInitialized) {
        return;
    }
                
    let editorResizing = false;
    let sidebarResizing = false;
    let rafId = null;
    
    let lastEditorWidth = 0;
    let lastEditorHeight = 0;
    let lastSidebarWidth = 0;
    let lastSidebarHeight = 0;
    
    // Initialize widths based on container
    function setInitialWidths() {
        const containerWidth = container.offsetWidth;
        const gap = 10; // gap between elements
                        
        // Calculate initial widths (65% for editor, 35% for sidebar, minus gap)
        const editorWidth = Math.floor((containerWidth - gap) * 0.70);
        const sidebarWidth = Math.floor((containerWidth - gap) * 0.30);
                        
        editor.style.width = editorWidth + 'px';
        sidebar.style.width = sidebarWidth + 'px';
        
        lastEditorWidth = editorWidth;
        lastEditorHeight = editor.offsetHeight;
        lastSidebarWidth = sidebarWidth;
        lastSidebarHeight = sidebar.offsetHeight;
    }
    
    // Set initial widths
    setInitialWidths();
    
    // Create ResizeObserver for CodeMirror
    const editorObserver = new ResizeObserver(entries => {
        if (sidebarResizing) return;
        
        // Cancel any pending animation frame
        if (rafId) {
            cancelAnimationFrame(rafId);
        }
        
        rafId = requestAnimationFrame(() => {
            editorResizing = true;
            
            for (let entry of entries) {
                const newWidth = entry.contentRect.width;
                const newHeight = entry.contentRect.height;
                                        
                // Sync height
                if (Math.abs(newHeight - lastEditorHeight) > 2) {
                    sidebar.style.height = newHeight*1.05 + 'px';
                    lastSidebarHeight = newHeight;
                    lastEditorHeight = newHeight;
                }
                
                // Sync width (inverse relationship)
                if (Math.abs(newWidth - lastEditorWidth) > 2) {
                    const widthDiff = newWidth - lastEditorWidth;
                    const newSidebarWidth = lastSidebarWidth - widthDiff;
                                                
                    // Check if both components stay within valid range
                    if (newSidebarWidth >= 200 && newWidth >= 200) {
                        // Temporarily disable observing to prevent cascade
                        sidebarResizing = true;
                        
                        sidebar.style.width = newSidebarWidth + 'px';
                        lastSidebarWidth = newSidebarWidth;
                        lastEditorWidth = newWidth;
                        
                        // Re-enable after a short delay
                        setTimeout(() => {
                            sidebarResizing = false;
                        }, 50);
                    } else {
                        console.log('Width sync blocked - would violate minimum width constraints');
                        // Revert editor width if it would make sidebar too small
                        if (newSidebarWidth < 200 || newWidth < 200) {
                            // Temporarily disable observing
                            editorResizing = true;
                            editor.style.width = lastEditorWidth + 'px';
                            console.log('Editor width reverted to:', lastEditorWidth);
                        }
                    }
                }
            }
            
            requestAnimationFrame(() => {
                editorResizing = false;
            });
        });
    });
    
    // Create ResizeObserver for Sidebar
    const sidebarObserver = new ResizeObserver(entries => {
        if (editorResizing) return;
        
        // Cancel any pending animation frame
        if (rafId) {
            cancelAnimationFrame(rafId);
        }
        
        rafId = requestAnimationFrame(() => {
            sidebarResizing = true;
            
            for (let entry of entries) {
                const newWidth = entry.contentRect.width;
                const newHeight = entry.contentRect.height;
                
                // Sync height
                if (Math.abs(newHeight - lastSidebarHeight) > 2) {
                    editor.style.height = newHeight + 'px';
                    lastEditorHeight = newHeight;
                    lastSidebarHeight = newHeight;
                }
                
                // Sync width (inverse relationship)
                if (Math.abs(newWidth - lastSidebarWidth) > 2) {
                    const widthDiff = newWidth - lastSidebarWidth;
                    const newEditorWidth = lastEditorWidth - widthDiff;
                    
                    if (newEditorWidth >= 200) { // Minimum width
                        editor.style.width = newEditorWidth + 'px';
                        lastEditorWidth = newEditorWidth;
                        lastSidebarWidth = newWidth;
                    }
                }
            }
            
            requestAnimationFrame(() => {
                sidebarResizing = false;
            });
        });
    });
    
    // Suppress ResizeObserver errors
    const resizeObserverErrorHandler = (e) => {
        if (e.message === 'ResizeObserver loop completed with undelivered notifications.' ||
            e.message === 'ResizeObserver loop limit exceeded') {
            e.stopImmediatePropagation();
        }
    };
    window.addEventListener('error', resizeObserverErrorHandler);
    
    // Start observing
    editorObserver.observe(editor);
    sidebarObserver.observe(sidebar);
    
    // Mark as initialized
    editor._resizeInitialized = true;
    
};

// Try to initialize on page load (for standalone demo)
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function() {
        setTimeout(window.initializeSyncedResize, 100);
    });
} else {
    setTimeout(window.initializeSyncedResize, 100);
}
//TuanBA~AddSynchronizedResizing~20260205~END


//TuanBA~AddDataQualityScreenFunction~20260224~BEGIN
// ─── Transform: flat JSON → nested colListData ───────────────────────────────────
// Maps: SYSTEM_NAME(0) → TABLE_NAME(1) → { desc: DESC_NAME(3), columns: { COLUMN_NAME(2): COLUMN_DESC(4) } }
function transformFlatJson(raw) {
  const result = {};
  for (const row of raw.Data) {
	const system    = row["0"];
	const table     = row["1"];
	const column    = row["2"];
	const tableDesc = row["3"] || "";
	const colDesc   = row["4"] || "";

	if (!result[system])        result[system] = {};
	if (!result[system][table]) result[system][table] = { desc: "", columns: {} };

	// Fill table desc from first non-null occurrence
	if (!result[system][table].desc && tableDesc)
	  result[system][table].desc = tableDesc;

	// Deduplicate columns — first occurrence wins
	if (!(column in result[system][table].columns))
	  result[system][table].columns[column] = colDesc;
  }
  return result;
}
//TuanBA~AddDataQualityScreenFunction~20260224~END

// ==========================================
// Table Relation Demo Logic
// ==========================================
let jRelationPlumb; // jsPlumb instance
let activeTables = new Set(); // Track tables currently on canvas
let keyToTable = {}; // Map table keys to their table ID
let currentActiveNodeId = null; // Track currently clicked node
function getErdRelationships() {
    const data = gAllObj["allKeyJoin"];
    return data && data.relationships ? data.relationships : [];
}

function getKeyToTableMap() {
    const data = gAllObj["allKeyJoin"];
    return data && data.keyToTable ? data.keyToTable : {};
}

function initTableRelation() {
    if (!document.getElementById('table-list-erd')) return;

    keyToTable = getKeyToTableMap();

    initSidebar();
    initSidebarResizer();
    initDragAndDrop();
    initCanvasZoom()

    if (typeof jsPlumb !== 'undefined') {
        jsPlumb.ready(function() {
            jRelationPlumb = jsPlumb.getInstance({
                Container: "canvas-erd",
                Connector: ["Bezier", { curviness: 60 }],
                Endpoint: ["Rectangle", { width: 10, height: 10 }],
                EndpointStyle: { fill: "#2b6cb0", stroke: "#2b6cb0", strokeWidth: 1 },
                PaintStyle: { stroke: "#2b6cb0", strokeWidth: 2 },
                HoverPaintStyle: { stroke: "#1a4a7a", strokeWidth: 2.5 },
                Overlays: []
            });
        });
    }
}

window.openRelationShip = function() {
    setTimeout(() => {
        if (!document.getElementById('canvas-erd').hasAttribute('data-initialized')) {
            initTableRelation();
            document.getElementById('canvas-erd').setAttribute('data-initialized', 'true');
        } else if (jRelationPlumb) {
            jRelationPlumb.repaintEverything();
        }
    }, 100);
};

let gErdSidebarLazyState = {
    originalData: [],
    allData: [],
    currentIndex: 0,
    batchSize: 50,
    isLoading: false
};

function initSidebar() {
    const listDiv = document.getElementById('table-list-erd');
    if (!listDiv) return;

    listDiv.innerHTML = '';

    if (listDiv._erdScrollBound) {
        listDiv.removeEventListener('scroll', listDiv._erdScrollHandler);
        listDiv._erdScrollBound = false;
    }

    const schema = gAllObj["DatabaseExplorerSchema"] || [];
    gErdSidebarLazyState.originalData = schema;
    gErdSidebarLazyState.allData = schema;
    gErdSidebarLazyState.currentIndex = 0;
    gErdSidebarLazyState.isLoading = false;

    const searchInput = document.getElementById('erdSidebarSearch');
    if (searchInput) searchInput.value = '';

    fnRenderErdSidebarBatch(listDiv);

    const scrollHandler = function() {
        const scrollBottom = this.scrollHeight - this.scrollTop - this.clientHeight;
        if (scrollBottom < 100 && !gErdSidebarLazyState.isLoading) {
            if (gErdSidebarLazyState.currentIndex < gErdSidebarLazyState.allData.length) {
                fnRenderErdSidebarBatch(listDiv);
            }
        }
    };
    listDiv._erdScrollHandler = scrollHandler;
    listDiv._erdScrollBound = true;
    listDiv.addEventListener('scroll', scrollHandler);
}

function fnRenderErdSidebarBatch(listDiv) {
    if (gErdSidebarLazyState.isLoading) return;

    const { allData, currentIndex, batchSize } = gErdSidebarLazyState;
    if (currentIndex >= allData.length) return;

    gErdSidebarLazyState.isLoading = true;
    const endIndex = Math.min(currentIndex + batchSize, allData.length);
    const batchData = allData.slice(currentIndex, endIndex);

    batchData.forEach(t => {
        const colCount = t.children ? t.children.length : 0;
        const fieldsHtml = (t.children || []).map(c => `<div style="padding: 4px 10px; font-size: 12px; color: #555; border-bottom: 1px solid #eee;">${c.name}</div>`).join('');

        const div = document.createElement('div');
        div.className = 'sidebar-table-item-container';
        div.style.marginBottom = '10px';
        div.style.border = '1px solid #b6d4fe';
        div.style.borderRadius = '6px';
        div.style.background = '#fff';

        div.innerHTML = `
            <div class="sidebar-table-item" draggable="true" data-id="${t.name}" style="margin-bottom: 0; border: none; border-radius: 6px; display: flex; justify-content: space-between; align-items: center; background: #e3edfd; padding: 10px; cursor: grab; font-weight: 600; color: #0b5fa5;">
                <span style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1;" title="${t.name}">${t.name}</span>
                <span style="font-size: 11px; color: #666; margin-left: 5px;">(${colCount})</span>
                <i class="fas fa-chevron-down" style="cursor: pointer; margin-left: 8px; padding: 5px;" onclick="toggleSidebarTableAccordion(this)"></i>
            </div>
            <div class="sidebar-table-fields" style="display: none; background: #fafafa; border-top: 1px solid #b6d4fe; max-height: 200px; overflow-y: auto;">
                ${fieldsHtml}
            </div>
        `;

        const dragHandle = div.querySelector('.sidebar-table-item');
        dragHandle.addEventListener('dragstart', (e) => {
            e.dataTransfer.setData('text/plain', t.name);
        });

        listDiv.appendChild(div);
    });

    gErdSidebarLazyState.currentIndex = endIndex;
    gErdSidebarLazyState.isLoading = false;
}

window.toggleSidebarTableAccordion = function(icon) {
    const fieldsDiv = icon.closest('.sidebar-table-item-container').querySelector('.sidebar-table-fields');
    const dragHandle = icon.closest('.sidebar-table-item');
    if (fieldsDiv.style.display === 'none') {
        fieldsDiv.style.display = 'block';
        icon.classList.remove('fa-chevron-down');
        icon.classList.add('fa-chevron-up');
        dragHandle.style.borderRadius = '6px 6px 0 0';
    } else {
        fieldsDiv.style.display = 'none';
        icon.classList.remove('fa-chevron-up');
        icon.classList.add('fa-chevron-down');
        dragHandle.style.borderRadius = '6px';
    }
};

window.onErdSidebarSearch = function() {
    const searchInput = document.getElementById('erdSidebarSearch');
    const query = searchInput ? searchInput.value.trim().toLowerCase() : '';

    if (query === '') {
        gErdSidebarLazyState.allData = gErdSidebarLazyState.originalData;
    } else {
        gErdSidebarLazyState.allData = gErdSidebarLazyState.originalData.filter(t => t.name.toLowerCase().includes(query));
    }

    gErdSidebarLazyState.currentIndex = 0;

    const listDiv = document.getElementById('table-list-erd');
    if (listDiv) {
        listDiv.innerHTML = '';
        fnRenderErdSidebarBatch(listDiv);
    }
};

function initDragAndDrop() {
    const canvasContainer = document.getElementById('canvas-container-erd');
    if (!canvasContainer) return;

    canvasContainer.addEventListener('dragover', (e) => {
        e.preventDefault();
    });

    canvasContainer.addEventListener('drop', (e) => {
        e.preventDefault();
        const tableId = e.dataTransfer.getData('text/plain');
        if (!tableId) return;

        const canvasContainerRect = canvasContainer.getBoundingClientRect();
        const dropX = e.clientX - canvasContainerRect.left + canvasContainer.scrollLeft;
        const dropY = e.clientY - canvasContainerRect.top + canvasContainer.scrollTop;

        addTableToWorkspace(tableId, dropX, dropY);
    });
}

function addTableToWorkspace(targetTableId, dropX, dropY) {
    let tablesToAdd = new Set();
    tablesToAdd.add(targetTableId);

    const rels = getErdRelationships();

    rels.forEach(rel => {
        const sourceTable = keyToTable[rel.source];
        const targetTable = keyToTable[rel.target];

        if (sourceTable === targetTableId && targetTable) tablesToAdd.add(targetTable);
        if (targetTable === targetTableId && sourceTable) tablesToAdd.add(sourceTable);
    });

    let newlyAdded = false;
    const addedTablesList = Array.from(tablesToAdd).filter(tId => !activeTables.has(tId));

    // Nếu có nhiều hơn 1 bảng mới, ta sẽ sắp xếp chúng theo vòng tròn
    const totalNew = addedTablesList.length;
    const radius = 650; // Khoảng cách từ tâm đến các bảng vệ tinh

    addedTablesList.forEach((tId, index) => {
        activeTables.add(tId);
        newlyAdded = true;

        let pos;
        if (tId === targetTableId) {
            pos = { x: dropX, y: dropY };
        } else {
            // Tính toán vị trí theo vòng tròn xung quanh bảng chính
            // Nếu chỉ có 1 bảng liên quan thì đặt nó bên phải (angle = 0)
            // Nếu nhiều hơn thì chia đều góc
            const angle = (index / (totalNew > 1 ? totalNew - 1 : 1)) * Math.PI * 1.5 - (Math.PI * 0.75);
            // Điều chỉnh góc một chút để không bị quá dốc

            pos = {
                x: dropX + radius * Math.cos(angle),
                y: dropY + radius * Math.sin(angle)
            };

            // Đảm bảo không văng ra khỏi biên trái/trên (vùng an toàn)
            if (pos.x < 50) pos.x = 50;
            if (pos.y < 50) pos.y = 50;
        }

        renderSingleTable(tId, pos);
    });

    if (newlyAdded) {
        setupHighlighting();
        activateRelationshipsByTable(targetTableId);
    }
}

function renderSingleTable(tableId, customPos) {
    const schema = gAllObj["DatabaseExplorerSchema"] || [];
    const dbTable = schema.find(t => t.name === tableId);
    if (!dbTable) return;

    const joinKeyNames = new Set();

    // Utilize the pre-processed keyToTable map to find all join keys for this table
    for (const [nodeId, tId] of Object.entries(keyToTable)) {
        if (tId === tableId) {
            // Extract column name from "tableName_columnName"
            const colName = nodeId.substring(tableId.length + 1);
            if (colName) {
                joinKeyNames.add(colName);
            }
        }
    }

    const allColumns = dbTable.children || [];
    const joinKeys = [];
    const otherFields = [];
    const seenCols = new Set();

    allColumns.forEach(c => {
        if (!seenCols.has(c.name)) {
            seenCols.add(c.name);
            if (joinKeyNames.has(c.name)) {
                joinKeys.push({ id: tableId + "_" + c.name, name: c.name });
            } else {
                otherFields.push(c.name);
            }
        }
    });

    joinKeyNames.forEach(name => {
        if (name && !seenCols.has(name)) {
            joinKeys.push({ id: tableId + "_" + name, name: name });
            seenCols.add(name);
        }
    });

    const left = customPos ? customPos.x : 50;
    const top = customPos ? customPos.y : 50;

    const div = document.createElement('div');
    div.className = 'table-node';
    div.id = tableId;
    div.style.left = left + 'px';
    div.style.top = top + 'px';

    let joinKeysHtml = joinKeys.map(key => `
        <li class="field-item" id="${key.id}">
            <i class="fas fa-key field-icon"></i>
            <span class="field-name">${key.name}</span>
        </li>
    `).join('');

    let otherFieldsHtml = otherFields.map(f => `
        <div class="other-field-item">${f}</div>
    `).join('');

    div.innerHTML = `
        <div class="table-header" ondblclick="activateRelationshipsByTable('${tableId}')">
            <span>${tableId}</span>
            <!-- <span class="close-btn" onclick="removeTable('${tableId}')">&times;</span> --!>
        </div>
        <ul class="field-list">
            ${joinKeysHtml}
        </ul>
        <div class="accordion-toggle" onclick="toggleAccordion('acc_${tableId}', this)">
            <span class="toggle-text">Hiện các trường khác</span>
            <i class="fas fa-chevron-down toggle-icon"></i>
        </div>
        <div class="accordion-content" id="acc_${tableId}">
            ${otherFieldsHtml}
        </div>
    `;

    document.getElementById("canvas-erd").appendChild(div);

    if (jRelationPlumb) {
      jRelationPlumb.manage(div);
      jRelationPlumb.draggable(div, { containment: "parent" });
      jRelationPlumb.revalidate(div);
    }
}

function removeTable(tableId) {
    activeTables.delete(tableId);
    const el = document.getElementById(tableId);
    if (el) {
      if (jRelationPlumb) {
            // Xóa tất cả connections trước
            jRelationPlumb.deleteEveryConnection();
            // Xóa endpoint của các field-item con
            el.querySelectorAll('.field-item').forEach(fi => {
                try { jRelationPlumb.removeAllEndpoints(fi); } catch(e) {}
            });
            // Xóa endpoint của chính table node
            try { jRelationPlumb.removeAllEndpoints(el); } catch(e) {}
        }
        // Dùng DOM remove thay vì jsPlumb.remove để tránh giữ cache vị trí cũ
        jRelationPlumb.remove(el);
        jRelationPlumb.reset()
    }

    if (currentActiveNodeId) {
        const nodeTable = keyToTable[currentActiveNodeId];
        if (nodeTable === tableId || !document.getElementById(currentActiveNodeId)) {
            currentActiveNodeId = null;
        }
    }

    // Vẽ lại toàn bộ relationships giữa các bảng còn lại trên canvas
    redrawAllActiveRelationships();
}

function clearAllErdCanvas() {
    // if (!confirm("Bạn có chắc chắn muốn xóa tất cả các bảng trên canvas?")) return;

    if (jRelationPlumb) {
        jRelationPlumb.deleteEveryConnection();
        // Xóa triệt để endpoints cho tất cả các bảng đang hiển thị
        activeTables.forEach(tableId => {
            const el = document.getElementById(tableId);
            if (el) {
                el.querySelectorAll('.field-item').forEach(fi => {
                    try { jRelationPlumb.removeAllEndpoints(fi); } catch(e) {}
                });
                try { jRelationPlumb.removeAllEndpoints(el); } catch(e) {}
            }
        });
    }

    // Xóa tất cả elements khỏi canvas
    const canvas = document.getElementById('canvas-erd');
    if (canvas) {
        canvas.innerHTML = '';
    }

    // Reset state
    activeTables.clear();
    currentActiveNodeId = null;

    // Reset zoom về 1 nếu cần (tùy chọn)
    erdZoomLevel = 1;
    if (canvas) {
        canvas.style.transform = `scale(${erdZoomLevel})`;
    }
    if (jRelationPlumb) {
        jRelationPlumb.setZoom(erdZoomLevel);
    }

    jRelationPlumb.reset()
}

// Vẽ lại tất cả connections giữa các bảng đang có trên canvas (1 line / cặp bảng)
function redrawAllActiveRelationships() {
    if (!jRelationPlumb) return;

    document.querySelectorAll('.field-item').forEach(i => i.classList.remove('active'));

    const rels = getErdRelationships();
    const drawnPairs = new Set(); // Track table pairs that already have a line

    rels.forEach(rel => {
        const srcTable = keyToTable[rel.source];
        const tgtTable = keyToTable[rel.target];

        // Chỉ xét nếu cả 2 bảng đều đang active trên canvas
        if (!srcTable || !tgtTable || !activeTables.has(srcTable) || !activeTables.has(tgtTable)) return;

        // Chỉ vẽ 1 line cho mỗi cặp bảng
        const pairKey = srcTable < tgtTable ? srcTable + "||" + tgtTable : tgtTable + "||" + srcTable;
        if (drawnPairs.has(pairKey)) return;

        const srcEl = document.getElementById(rel.source);
        const tgtEl = document.getElementById(rel.target);
        if (srcEl && tgtEl) {
            drawnPairs.add(pairKey);
            srcEl.classList.add('active');
            tgtEl.classList.add('active');
            jRelationPlumb.connect({
                source: srcEl,
                target: tgtEl,
                anchors: ["Right", "Left"]
            });
        }
    });
}

function getConnectedNodes(startNodeId) {
    const visitedNodes = new Set();
    const edges = [];

    visitedNodes.add(startNodeId);

    const rels = getErdRelationships();

    rels.forEach(rel => {
        if (rel.source === startNodeId) {
            edges.push(rel);
            visitedNodes.add(rel.target);
        } else if (rel.target === startNodeId) {
            edges.push(rel);
            visitedNodes.add(rel.source);
        }
    });

    return { nodes: Array.from(visitedNodes), edges: edges };
}

// Activate ALL relationships for ALL field nodes belonging to a given table
function activateRelationshipsByTable(tableId) {
    const rels = getErdRelationships();

    document.querySelectorAll('.field-item').forEach(i => i.classList.remove('active'));

    const selectedEdges = [];
    const allNodes = new Set();
    const connectedTables = new Set(); // Ensure only 1 line per other table

    rels.forEach(rel => {
        const srcTable = keyToTable[rel.source];
        const tgtTable = keyToTable[rel.target];

        let otherTable = null;
        if (srcTable === tableId) otherTable = tgtTable;
        else if (tgtTable === tableId) otherTable = srcTable;

        // Only draw one line per unique connected table
        if (otherTable && !connectedTables.has(otherTable)) {
            const srcEl = document.getElementById(rel.source);
            const tgtEl = document.getElementById(rel.target);
            if (srcEl && tgtEl) {
                connectedTables.add(otherTable);
                selectedEdges.push(rel);
                allNodes.add(rel.source);
                allNodes.add(rel.target);
            }
        }
    });

    allNodes.forEach(n => {
        const el = document.getElementById(n);
        if (el) el.classList.add('active');
    });

    if (jRelationPlumb) {
        jRelationPlumb.deleteEveryConnection();
        selectedEdges.forEach(edge => {
            const srcEl = document.getElementById(edge.source);
            const tgtEl = document.getElementById(edge.target);
            if (srcEl && tgtEl) {
                jRelationPlumb.connect({
                    source: srcEl,
                    target: tgtEl,
                    anchors: ["Right", "Left"]
                });
            }
        });
    }
}

function activateRelationshipsByNode(nodeId) {
    currentActiveNodeId = nodeId;
    const el = document.getElementById(nodeId);

    document.querySelectorAll('.field-item').forEach(i => i.classList.remove('active'));

    const { nodes, edges } = getConnectedNodes(nodeId);

    const presentNodes = nodes.filter(n => document.getElementById(n));

    presentNodes.forEach(n => {
        document.getElementById(n).classList.add('active');
    });

    if (jRelationPlumb) {
        jRelationPlumb.deleteEveryConnection();
        edges.forEach(edge => {
            const srcEl = document.getElementById(edge.source);
            const tgtEl = document.getElementById(edge.target);
            if (srcEl && tgtEl) {
                jRelationPlumb.connect({
                    source: srcEl,
                    target: tgtEl,
                    anchors: ["Right", "Left"]
                });
            }
        });
    }
}

function setupHighlighting() {
    const allItems = document.querySelectorAll('.field-item');
    allItems.forEach(item => {
        const clone = item.cloneNode(true);
        item.parentNode.replaceChild(clone, item);
        clone.addEventListener('click', function(e) {
            activateRelationshipsByNode(this.id);
        });
    });
}

window.toggleAccordion = function(contentId, toggleElement) {
    const content = document.getElementById(contentId);
    const textSpan = toggleElement.querySelector('.toggle-text');
    const icon = toggleElement.querySelector('.toggle-icon');

    if (content.classList.contains('expanded')) {
        content.classList.remove('expanded');
        textSpan.textContent = "Hiện các trường khác";
        icon.classList.remove('fa-chevron-up');
        icon.classList.add('fa-chevron-down');
    } else {
        content.classList.add('expanded');
        textSpan.textContent = "Ẩn các trường khác";
        icon.classList.remove('fa-chevron-down');
        icon.classList.add('fa-chevron-up');
    }

    if (jRelationPlumb) {
        setTimeout(() => {
            jRelationPlumb.repaintEverything();
        }, 50);
    }
}

function initSidebarResizer() {
    const resizer = document.getElementById('sidebar-resizer');
    const sidebar = document.getElementById('sidebar-erd');
    let isResizing = false;

    if (!resizer || !sidebar) return;

    resizer.addEventListener('mousedown', function(e) {
        isResizing = true;
        document.body.style.cursor = 'col-resize';
        e.preventDefault(); // Prevent text selection
    });

    document.addEventListener('mousemove', function(e) {
        if (!isResizing) return;

        let newWidth = e.clientX - sidebar.getBoundingClientRect().left;
        if (newWidth < 200) newWidth = 200; // Min width
        if (newWidth > 800) newWidth = 800; // Max width

        sidebar.style.width = newWidth + 'px';

        if (jRelationPlumb) {
            jRelationPlumb.repaintEverything();
        }
    });

    document.addEventListener('mouseup', function(e) {
        if (isResizing) {
            isResizing = false;
            document.body.style.cursor = '';
            if (jRelationPlumb) {
                setTimeout(() => jRelationPlumb.repaintEverything(), 50);
            }
        }
    });
}

let erdZoomLevel = 1;
const ERD_ZOOM_MIN = 0.3;
const ERD_ZOOM_MAX = 2;
const ERD_ZOOM_STEP = 0.1;

function initCanvasZoom() {
    const container = document.getElementById('canvas-container-erd');
    const canvas = document.getElementById('canvas-erd');
    if (!container || !canvas) return;

    container.addEventListener('wheel', function(e) {
        if (!e.ctrlKey) return;
        e.preventDefault();

        const oldZoom = erdZoomLevel;

        if (e.deltaY < 0) {
            erdZoomLevel = Math.min(ERD_ZOOM_MAX, erdZoomLevel + ERD_ZOOM_STEP);
        } else {
            erdZoomLevel = Math.max(ERD_ZOOM_MIN, erdZoomLevel - ERD_ZOOM_STEP);
        }

        // Làm tròn để tránh lỗi floating point
        erdZoomLevel = Math.round(erdZoomLevel * 10) / 10;

        canvas.style.transform = `scale(${erdZoomLevel})`;
        canvas.style.transformOrigin = '0 0';

        if (jRelationPlumb) {
            jRelationPlumb.setZoom(erdZoomLevel);
            jRelationPlumb.repaintEverything();
        }
    }, { passive: false });
}


function handleKeyJoin(data){
  const parsedData = JSON.parse(data)
  console.log(parsedData)
  gAllObj["allKeyJoin"] = parsedData;
}

//Thienlv~ETL inline iframe lazy load~20260429~start
$(document).on("tabsactivate", function(event, ui) {
  var panelId = ui.newPanel.attr("id");
  if (panelId === "mytabs-5" || panelId === "mytabs-6") {
    var iframe = ui.newPanel.find("iframe[data-src]").get(0);
    if (iframe) {
      iframe.src = iframe.getAttribute("data-src");
      iframe.removeAttribute("data-src");
    }
  }
});
//Thienlv~ETL inline iframe lazy load~20260429~end

// SQL Studio: open in a new tab with a session token issued over this (authenticated) socket.
// The page is opened synchronously (popup blockers) and pointed at the Studio once the token arrives;
// the token travels in the URL fragment, which is never sent to the server.
function fnOpenSqlStudio(seedSql) {
  try {
    if (seedSql && String(seedSql).trim()) sessionStorage.setItem("dg_studio_seed_sql", String(seedSql));
    else sessionStorage.removeItem("dg_studio_seed_sql");
  } catch (e) {}
  var w = window.open("about:blank", "_blank");
  if (!w) {
    alert("Trình duyệt đã chặn cửa sổ mới. Hãy cho phép pop-up cho DataGov rồi thử lại.");
    return;
  }
  var done = false;
  var timer = setTimeout(function () {
    if (done) return;
    done = true;
    try { w.close(); } catch (e) {}
    alert("Không mở được màn hình Biến đổi dữ liệu: máy chủ không phản hồi.");
  }, 10000);
  socket.emit("RequestStudioTicket", {}, function (resp) {
    if (done) return;
    done = true;
    clearTimeout(timer);
    if (!resp || !resp.ok || !resp.token) {
      try { w.close(); } catch (e) {}
      alert((resp && resp.error) || "Bạn cần đăng nhập DataGov trước khi mở Biến đổi dữ liệu.");
      return;
    }
    w.location.href = "/html/sql_studio.html#t=" + encodeURIComponent(resp.token);
  });
}

// "Mở trong SQL Studio" of the SQL Editor modal: the text lives in CodeMirror (the textarea is not kept in sync).
function fnOpenSqlStudioFromEditor() {
  var v = "";
  try {
    if (codeMirrorInstance && typeof codeMirrorInstance.getValue === "function") v = codeMirrorInstance.getValue();
  } catch (e) {}
  if (!v) {
    var ta = document.getElementById("sqlEditor");
    v = ta && ta.value ? ta.value : "";
  }
  fnOpenSqlStudio(v);
}
