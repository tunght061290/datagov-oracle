  //const yj = require('yieldable-json');
var gformData = {};
var fs = require("fs");
var express = require("express");
var app = require("express")();
var http = require("http").Server(app);
var io = require("socket.io")(http, {
  pingInterval: 25000, // mỗi 25s gửi một ping
  pingTimeout: 60000, // nếu không có pong sau 60s thì ngắt
  // 20261120: compress socket frames >= 2 KB (table data, the MainTable.html pushed at login): JSON shrinks ~5-10x.
  perMessageDeflate: { threshold: 2048 },
});
var path = require("path");
// 20261120: gzip for static files and pages (the login page pulls ~10 MB of JS); /api/ (Studio proxy) is streamed as is.
const compression = require("compression");
const htmlFileCache = require("./util/htmlFileCache");
//TuanBA~VNPT~SSO~SecureOTT~BEGIN
const crypto = require("crypto");
//TuanBA~VNPT~SSO~SecureOTT~END
const https = require("http");
const querystring = require("querystring");
var bodyParser = require("body-parser");

var redis = require("./util/redisClient"); // 20261120: ioredis wrapper (was node-redis v3)

// trungnt thêm ngày 27/6

var os = require("os");
os.tmpDir = os.tmpdir;
const logger = require("./logger");
const multer = require("multer");
const { handleUpload } = require("./util/uploadHandler");
// NGUYENLT~ServerSidePermissionValidator~20260804~BEGIN
const permissionValidator = require("./util/permissionValidator");
// NGUYENLT~ServerSidePermissionValidator~20260804~END
const xlsx = require("xlsx");

//end trungnt


//var sub = redis.createClient();
//var pub = redis.createClient();
//var ClientStore = redis.createClient();
// 20261120: host/port from util/redisClient.js (DG_REDIS_PORT for staging); errors are logged there.
var sub = redis.createClient({ name: "web-sub" });
var pub = redis.createClient({ name: "web-pub" });
var ClientStore = redis.createClient({ name: "web-store" });

var formidable = require("formidable");

//TuanBA~VNPT~SSO~20250723~BEGIN
const httpCasClient = require('http-cas-client');
const session = require('express-session');
const RedisStore = require('connect-redis')(session);
//TuanBA~VNPT~SSO~20250723~END

var Busboy = require("busboy");

sub.subscribe("WebApp");
sub.subscribe("SocketIo");
sub.subscribe("SubFrJava");
sub.subscribe("SubLoginCheck");
//TuanBA~VNPT~RejectNormalLoginIfNotAdmin~20251114~BEGIN
sub.subscribe("SubLoginCheckCAS");
//TuanBA~VNPT~RejectNormalLoginIfNotAdmin~20251114~END
sub.subscribe("SubFrUploadSum");
sub.subscribe("SubFrUpload");
// HIEULD~20230702~SUB LDAP DATA~BEGIN
sub.subscribe("SubLoginLdapCheck");
// HIEULD~20230702~SUB LDAP DATA~END
//const logger = require('./logger');

//LyNC~DataLineage~20251001~BEGIN
sub.subscribe('pubsub_lineage_channel_out');
//LyNC~DataLineage~20251001~END

//TuanBA~VNPT~ReloadRoles~20251003~BEGIN
sub.subscribe('RecacheRedisDone');
//TuanBA~VNPT~ReloadRoles~20251003~END

//===HaiTT~DynamicLOV~Subscribe~20270722~BEGIN ===
sub.subscribe('SubReloadDynamicLov');
//===HaiTT~DynamicLOV~Subscribe~20270722~END ===

// NGUYENLT~ ChangePassword ~20230815~BEGIN
sub.subscribe('SubChangePasswordResponse');
// NGUYENLT~ ChangePassword ~20230815~END

// 20261120: Java CacheChangeWatcher publishes this when users/roles/menus/permissions/static codes change
// (UI edits within ~1 s, SQL run directly on Oracle within 15 s) -> no more manual "Recache Redis".
sub.subscribe('DgCacheChanged');

const lockHandler = require("./util/socket-handler-lock-record.js");
const sqlFlatten = require("./util/sqlFlatten.js");

function fnSysLog(message) {
  var error001 = new Error();
  var frame = error001.stack.split("\n")[2];
  var lineNumber = frame.split(":").reverse()[1];
  var functionName = frame.split(" ")[5];
  console.log(
    Date.now() + "~" + functionName + ":" + lineNumber + " " + message
  );
}

var gAllArr = {};
var gAllObj = {};
gAllObj["User2Socket"] = {};
gAllObj["Socket2User"] = {};
gAllObj["CurrentEvent"] = {};
gAllObj["Socket2Session"] = {};
gAllObj["User2Session"] = {};
gAllObj["User2LastActivity"] = {};
gAllObj["PendingLogin"] = {};

var gReqArr = {};
var gResArr = {};
var gParams = require("./MainParams.js");
var gPort = process.env.DG_WEB_PORT || gParams.Port; // 20261120: DG_WEB_PORT for a staging copy
var gFileLogin = gParams.HtmlLogin;
var gFileTable = gParams.HtmlTable;
var gFileDashboard = gParams.HtmlDashboard;
var gFileMessage = gParams.HtmlMessage;
var gUploadDir = gParams.UploadDir;
//TuanBA~VNPT~SSO~20250723~BEGIN
var gCasServer = gParams.CasServer;
var gServerName = gParams.ServerName;
//TuanBA~VNPT~SSO~20250723~END

app.use(compression({
  threshold: 1024,
  filter: function (req, res) {
    if (req.path.indexOf("/api/") === 0) return false; // Studio proxy: keep streaming untouched
    return compression.filter(req, res);
  },
}));
// 20261201: cache ?v=-versioned assets (7d) and 3rd-party libs outside /main/ (1d) so F5/reload skips ~75 ETag
// round-trips; unversioned app files in /js/main/ and /css/main/ keep ETag revalidation (max-age=0).
const STATIC_LONG = { maxAge: "1d" };
const STATIC_SMART = {
  setHeaders: function (res, filePath) {
    var url = res.req && res.req.originalUrl ? res.req.originalUrl : "";
    if (/[?&]v=/.test(url)) {
      res.setHeader("Cache-Control", "public, max-age=604800");
      return;
    }
    var norm = String(filePath || "").replace(/\\/g, "/");
    var isAppCustom =
      norm.indexOf("/public/js/main/") !== -1 ||
      norm.indexOf("/public/css/main/") !== -1 ||
      /\/public\/css\/(datagov-|dg-|style\.css|styleLP\.css)/.test(norm);
    if (!isAppCustom) {
      res.setHeader("Cache-Control", "public, max-age=86400");
    }
  },
};
app.use("/css", express.static(__dirname + "/public/css", STATIC_SMART));
app.use("/css/main", express.static(__dirname + "/public/css/main", STATIC_SMART));
app.use("/js", express.static(__dirname + "/public/js", STATIC_SMART));
app.use("/js/main", express.static(__dirname + "/public/js/main", STATIC_SMART));
app.use("/img", express.static(__dirname + "/public/img", STATIC_LONG));
app.use("/fonts", express.static(__dirname + "/public/fonts", STATIC_LONG));
app.use("/html", express.static(__dirname + "/public/html"));
app.use("/vendor", express.static(__dirname + "/public/vendor", STATIC_LONG));

// DataGov NextGen SQL Studio & Daily Runner proxy -> studio_server.py (127.0.0.1:8095)
// Placed BEFORE bodyParser.json() so raw request streams (including large SQL / Excel base64) forward cleanly.
// Every call must carry X-Studio-Token (issued over the authenticated socket, see "RequestStudioTicket");
// the proxy forwards the trusted user + role and the internal key (util/studioProxy.js).
const STUDIO_BACKEND_HOST = process.env.STUDIO_BACKEND_HOST || "127.0.0.1";
const STUDIO_BACKEND_PORT = parseInt(process.env.STUDIO_BACKEND_PORT || "8095", 10);
const studioProxy = require("./util/studioProxy").createStudioProxy({
  host: STUDIO_BACKEND_HOST,
  port: STUDIO_BACKEND_PORT,
  ClientStore: ClientStore,
  keyFile: process.env.STUDIO_INTERNAL_KEY_FILE || path.join(__dirname, "service", "Ora2SrCompiler", ".studio_internal_key"),
  log: function (m) { fnSysLog(m); },
});
app.use("/api/studio", studioProxy.handler);

app.use(bodyParser.json({ limit: "25mb" }));

//TuanBA~VNPT~SSO~20250723~BEGIN
app.use(session({
	store: new RedisStore({ client: ClientStore }),
	secret: process.env.DG_SESSION_SECRET || 'your-secret-key',
	resave: false,
	saveUninitialized: false,
	cookie: { secure: true } // Nếu dùng HTTPS, đặt thành true
  }));
//TuanBA~VNPT~SSO~20250723~END

function fnSafeOnlineUserMap() {
  var safe = {};
  var map = gAllObj["User2Socket"] || {};
  Object.keys(map).forEach(function (u) { safe[u] = 1; });
  return safe;
}

function fnSafeUnlink(filePath) {
  if (!filePath) return;
  try { if (fs.existsSync(filePath)) fs.unlinkSync(filePath); } catch (e) { fnSysLog("unlink err=" + e.message); }
}

function fnOnFile(fieldname, file, filename, encoding, mimetype) {
  var safeName = path.basename(String(filename || "upload.bin")).replace(/[\r\n\0]/g, "_");
  fnSysLog("filename: " + safeName);
  const saveTo = path.join(gUploadDir, safeName);
  fnSysLog("Uploading: " + saveTo);
  try {
    fnSafeUnlink(saveTo);
    file.pipe(fs.createWriteStream(saveTo));
  } catch (e) {
    fnSysLog("Upload~error=" + e);
    return;
  }

  file.on("data", function (data) {
    try {
      const size = data.length;
      fnSysLog("File [" + safeName + "] got " + size + " bytes");
    } catch (e) {
      fnSysLog("UploadProgress err=" + e);
      return;
    }
  });
  file.on("end", function () {
    try {
      fnSysLog("File [" + safeName + "] Finished");
      var socketId = gformData["SocketId"];
      var trustedUser = fnGetTrustedUser(socketId);
      if (!trustedUser) {
        fnSafeUnlink(saveTo);
        fnSysLog("[SECURITY] /upload2 rejected untrusted socket=" + socketId);
        return;
      }

      if (!gformData.hasOwnProperty("uploadtype")) {
        fnUploadFile(trustedUser, saveTo, socketId);
      } else if (
        gformData.hasOwnProperty("uploadtype") &&
        gformData.uploadtype != "RBMultiple"
      ) {
        fnUploadFile(trustedUser, saveTo, socketId);
      } else {
        fnUpdateMultipleFile(trustedUser, saveTo, safeName, socketId);

        fnSysLog(
          "Logging file  =" +
            safeName +
            "~user=" +
            trustedUser +
            "~saveTo=" +
            saveTo
        );
      }
    } catch (e) {
      fnSysLog("Upload.End~error=" + e);
      return;
    }
  });
}

function fnOnFinish() {
  fnSysLog("Upload complete");
}

function fnWebPostHandler(req, res) {
  var hdrSid = (req.headers["x-socket-id"] || (req.query && req.query.SocketId) || "").toString().trim();
  if (hdrSid && !fnGetTrustedUser(hdrSid)) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  const busboy = new Busboy({ headers: req.headers, limits: { fileSize: 50 * 1024 * 1024, files: 5 } });
  busboy.on("field", function (fieldname, val) {
    gformData[fieldname] = val;
  });
  busboy.on("file", fnOnFile);
  busboy.on("finish", function () {
    fnOnFinish();
    res.json({ message: "upload successful" });
  });

  try {
    req.pipe(busboy);
  } catch (error) {
    fnSysLog("error**", error.stack);
    return res.status(500).json({ error: "Upload error" });
  }
}

function fnWebGetHandler(req, res) {
  return res.sendFile(__dirname + "/public/html/" + gFileLogin);
}

var onlineUsers = {};
var gSocketId2Name = {};

var onlineCount = 0;

function fnTestGetAllRoles(pUser) {
  pCode = "GetAllRoles";
  l_JsonUser = {
    User: pUser,
    TableName: pCode,
    SocketChannel: "Data",
    MyAction: "SELECT",
    SpecialMission: pCode,
    SpecialMessage: {},
  };

  l_JsonFinal = {
    UserHeader: l_JsonUser,
    Data: {
      UserData: l_JsonUser,
      ActionArray: [],
    },
  };
  pub.publish("SubCliLoad", JSON.stringify(l_JsonFinal));
}
function fnGetAllRoles(pUser) {
  pCode = "GetAllRoles";
  l_JsonUser = {
    User: pUser,
    TableName: pCode,
    SocketChannel: "Data",
    MyAction: "SELECT",
    SpecialMission: pCode,
    SpecialMessage: {},
  };

  l_JsonFinal = {
    UserHeader: l_JsonUser,
    Data: {
      UserData: l_JsonUser,
      ActionArray: [],
    },
  };
  pub.publish("SubCliLoad", JSON.stringify(l_JsonFinal));
}

//PHUCDQ~AddDatabaseExplorerFunction~20260128~BEGIN
// get all table info 
function fnGetAllTableInfo(pUser){
  l_tablename = "VW_TABLE_INFO";
  l_JsonUser = {
    User : pUser,
    TableName: l_tablename,
    SocketChannel: "Data",
    MyAction: "SELECT",
    SpecialMission: "GetAllTableInfo",
    SpecialMessage: {}
  }

  l_JsonAction = {
    Select: 
      "SELECT cast('  ' as varchar2(100)) myrowid,a.* FROM " + l_tablename + " A ",
    Where: " ",
    GroupBy: " ",
    Having: " ",
    OrderBy: "ORDER BY a.TABLE_CODE",
    Paging: " "
  }

  l_JsonFinal = {
    UserHeader: l_JsonUser,
    Data: {
      UserData: l_JsonUser,
      ActionArray: [l_JsonAction]
    }
  }

  pub.publish("SubToDB", JSON.stringify(l_JsonFinal));
}
//PHUCDQ~AddDatabaseExplorerFunction~20260128~END

//Sonvh~AddSchemaSelectSS~20260723~BEGIN
var SS_ALLOWED_SCHEMAS = ["vnptraw_daily", "coe_dev"];

// Yêu cầu Java lấy danh sách bảng/cột của 1 schema SingleStore cụ thể (vnptraw_daily / coe_dev)
function fnGetAllTableInfoSS(pUser, pSchema, pSocketId) {
  if (SS_ALLOWED_SCHEMAS.indexOf(pSchema) === -1) return;

  var l_JsonUser = {
    User: pUser,
    TableName: "INFORMATION_SCHEMA.COLUMNS",
    SocketChannel: "Data",
    MyAction: "SELECT",
    SpecialMission: "GetAllTableInfoSS",
    SpecialMessage: { Schema: pSchema },
    SocketId: pSocketId
  };

  var l_JsonFinal = {
    UserHeader: l_JsonUser,
    Data: {
      UserData: l_JsonUser,
      ActionArray: []
    }
  };

  pub.publish("SubToDB", JSON.stringify(l_JsonFinal));
}

// Convert raw rows [myrowid, TABLE_NAME, COLUMN_NAME] trả về từ SingleStore thành cây { name, children }
// (bản sao của fnConvertTableInfoToSchema trong globalStore_NoLDAP.js - 2 file chạy 2 process riêng, không share state)
function fnConvertTableInfoToSchemaSS(dataArray) {
  if (!dataArray || !Array.isArray(dataArray)) return [];

  var tableMap = new Map();
  for (var i = 0, len = dataArray.length; i < len; i++) {
    var row = dataArray[i];
    var tableName = row[1];
    var columnName = row[2];
    if (!tableName || !columnName) continue;

    if (!tableMap.has(tableName)) {
      tableMap.set(tableName, { name: tableName, children: [] });
    }
    tableMap.get(tableName).children.push({ name: columnName });
  }
  return Array.from(tableMap.values());
}
//Sonvh~AddSchemaSelectSS~20260723~END

//Sonvh~FilterTableByScope~20260706~BEGIN
function fnGetPermTables() {
  var l_JsonUser = {
    User: "%", TableName: "C##DATADMIN.SEC_PERM_TABLES",
    SocketChannel: "Data", MyAction: "SELECT",
    SpecialMission: "GetPermTables", SpecialMessage: {}
  };
  var l_JsonAction = {
    Select: "SELECT cast('  ' as varchar2(100)) myrowid, SCOPE_CODE, TABLE_NAME FROM C##DATADMIN.SEC_PERM_TABLES",
    Where: " ", GroupBy: " ", Having: " ", OrderBy: " ", Paging: " "
  };
  pub.publish("SubToDB", JSON.stringify({ UserHeader: l_JsonUser, Data: { UserData: l_JsonUser, ActionArray: [l_JsonAction] } }));
}

function fnGetUserScopes() {
  var l_JsonUser = {
    User: "%", TableName: "C##DATADMIN.SEC_USER_ROLES",
    SocketChannel: "Data", MyAction: "SELECT",
    SpecialMission: "GetUserScopes", SpecialMessage: {}
  };
  var l_JsonAction = {
    Select: "SELECT cast('  ' as varchar2(100)) myrowid, LOWER(ur.USER_NAME), rd.ROLE_CODE FROM C##DATADMIN.SEC_USER_ROLES ur JOIN C##DATADMIN.SEC_ROLEDEF rd ON ur.ROLE_ID = rd.ROLE_ID",
    Where: " ", GroupBy: " ", Having: " ", OrderBy: " ", Paging: " "
  };
  pub.publish("SubToDB", JSON.stringify({ UserHeader: l_JsonUser, Data: { UserData: l_JsonUser, ActionArray: [l_JsonAction] } }));
}
//Sonvh~FilterTableByScope~20260706~END

// Get all keyjoin
function fnGetAllKeyJoin(pUser){
  l_tablename = "VWALL_KEY_JOIN_CONFIG";
  l_JsonUser = {
    User : pUser,
    TableName: l_tablename,
    SocketChannel: "Data",
    MyAction: "SELECT",
    SpecialMission: "GetAllKeyJoin",
    SpecialMessage: {}
  }

  l_JsonAction = {
    Select: 
      "SELECT a.TABLE_FROM, a.TABLE_TO, a.FIELD_FROM_REG, a.FIELD_TO_REG FROM " + l_tablename + " A ",
    Where: " ",
    GroupBy: " ",
    Having: " ",
    OrderBy: " ",
    Paging: " "
  }

  l_JsonFinal = {
    UserHeader: l_JsonUser,
    Data: {
      UserData: l_JsonUser,
      ActionArray: [l_JsonAction]
    }
  }

  pub.publish("SubToDB", JSON.stringify(l_JsonFinal));
}

function fnGetUserMenu(pUser) {
  l_tablename = "VWSEC_USERROLE_MENU";
  l_JsonUser = {
    User: pUser,
    TableName: l_tablename,
    SocketChannel: "Data",
    MyAction: "SELECT",
    SpecialMission: "GetUserMenu",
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
    OrderBy: " ORDER BY a.MENU_SEQ",
    Paging: " ",
  };
  l_JsonFinal = {
    UserHeader: l_JsonUser,
    Data: {
      UserData: l_JsonUser,
      ActionArray: [l_JsonAction],
    },
  };
  pub.publish("SubToDB", JSON.stringify(l_JsonFinal));
}

function fnUploadFile(pUser, pFileName, pSocketId) {
  l_JsonUser = {
    User: pUser,
    SocketChannel: "Data",
    MyAction: "UPLOAD",
    SpecialMission: "UploadExcel",
    SpecialMessage: {
      GetData: "N",
      FileName: pFileName,
      TableName: gformData.table,
      Error: {},
    },
    SocketId: pSocketId,
  };

  l_JsonFinal = {
    UserHeader: l_JsonUser,
    Data: {
      UserData: l_JsonUser,
      ActionArray: [{}],
    },
  };
  pub.publish("SubToDB", JSON.stringify(l_JsonFinal));
  //fnGetUserTable(pUser);
  //pub.publish("SubToDB", JSON.stringify(l_JsonFinal));
}

function fnCheckUserLogin(pUser, pPwd, pSocketId) {
  l_JsonUser = {
    User: pUser,
    SocketChannel: "Data",
    MyAction: "SELECT",
    SpecialMission: "CheckUser",
    SpecialMessage: {
      OrgPwd: pPwd,
      EncPwd: pPwd,
      GetData: "N",
    },
    SocketId: pSocketId,
  };

  l_JsonFinal = {
    UserHeader: l_JsonUser,
    Data: {
      UserData: l_JsonUser,
      ActionArray: [{}],
    },
  };
  pub.publish("SubCheckUser", JSON.stringify(l_JsonFinal));
}

//TuanBA~VNPT~SSO~20250723~BEGIN
function fnCheckUserLoginCAS(pUser, pSocketId) {
  l_JsonUser = {
    User: pUser,
    SocketChannel: "Data",
    MyAction: "SELECT",
    SpecialMission: "CheckUser",
    SpecialMessage: {
      GetData: "N",
    },
    SocketId: pSocketId,
  };

  l_JsonFinal = {
    UserHeader: l_JsonUser,
    Data: {
      UserData: l_JsonUser,
      ActionArray: [{}],
    },
  };
  pub.publish("SubCheckUserCAS", JSON.stringify(l_JsonFinal));
}
//TuanBA~VNPT~SSO~20250723~END

function fnGetUserEditor(pUser) {
  l_JsonAction = {
    Select:
      "SELECT cast(a.rowid as varchar2(100)) myrowid,a.* FROM vw_EDITORSQL A ",
    Where: " WHERE USER_CODE like '" + pUser + "' ",
    GroupBy: " ",
    Having: " ",
    OrderBy: " ORDER BY a.USER_CODE",
    Paging: " ",
  };
  l_JsonUser = {
    User: pUser,
    SocketChannel: "Data",
    MyAction: "SELECT",
    SpecialMission: "UserEditor",
    SpecialMessage: "",
  };

  l_JsonFinal = {
    UserHeader: l_JsonUser,
    Data: {
      UserData: l_JsonUser,
      ActionArray: [l_JsonAction],
    },
  };
  //fnSysLog("23/11 ----------------- pub : "+JSON.stringify(l_DataObj));
  pub.publish("SubEditorUser", JSON.stringify(l_JsonFinal));
}

function fnUpdateMultipleFile(pUser, pFilePath, pFile, pSocketId) {
  l_JsonFinal = {
    UserHeader: {
      User: pUser,
      SocketChannel: "Data",
      MyAction: "UPDATE",
      TableName: "LOGTB_UPLOAD_MULTIPLE001",
      SpecialMission: "No",
      SocketId: pSocketId,
      SpecialMessage: {},
    },
    Data: {
      UserData: {
        User: pUser,
        SocketChannel: "Data",
        MyAction: "UPDATE",
        TableName: "LOGTB_UPLOAD_MULTIPLE001",
        SpecialMission: "No",
        SpecialMessage: {},
      },
      ActionArray: [
        {
          INSERT: {
            0: {
              Data: {
                0: "",
                1: "",
                2: "",
                3: "Document",
                4: pUser,
                5: pFile,
                6: pFile,
                7: pFilePath,
                8: null,
              },
            },
          },
          DELETE: {},
          UPDATE: {},
        },
      ],
    },
  };

  pub.publish("SubToDB", JSON.stringify(l_JsonFinal));
}

function fnUserSocketDel(pUser, pSocket) {
  delete gAllObj["Socket2User"][pSocket];
  delete gAllObj["User2Socket"][pUser];
  ClientStore.set("Socket2User", JSON.stringify(gAllObj["Socket2User"]));
  ClientStore.set("User2Socket", JSON.stringify(gAllObj["User2Socket"]));
}

function fnUserSocketAdd(pUser, pSocket) {
  if (gAllObj["Socket2User"].hasOwnProperty(pSocket)) {
    var oldUser = gAllObj["Socket2User"][pSocket];
    if (oldUser !== pUser) {
      delete gAllObj["User2Socket"][oldUser];
    }
  }
  gAllObj["Socket2User"][pSocket] = pUser;
  gAllObj["User2Socket"][pUser] = pSocket;
  ClientStore.set("Socket2User", JSON.stringify(gAllObj["Socket2User"]));
  ClientStore.set("User2Socket", JSON.stringify(gAllObj["User2Socket"]));
}

// NGUYENLT~SocketOwnerVerification~20260803~BEGIN
// Hàm helper: lấy user đã xác thực từ server-side Socket2User map.
// Không tin bất kỳ trường User nào do client tự khai trong payload.
function fnGetTrustedUser(socketId) {
  // A socket that emitted "login" is mapped to the claimed user BEFORE the password is checked (fnSocketOnLogin),
  // and a failed check never removed that mapping: such a socket must not be trusted until the check succeeds.
  if (gAllObj["PendingLogin"] && gAllObj["PendingLogin"][socketId]) {
    return null;
  }
  return (gAllObj["Socket2User"] && gAllObj["Socket2User"][socketId])
    ? gAllObj["Socket2User"][socketId]
    : null;
}
// NGUYENLT~SocketOwnerVerification~20260803~END

function fnSocketHandler(socket) {
  fnSysLog("a Socket user connected:" + socket.id);
  //fnSysLog('Without login in: Check Socket2User='+gAllObj["Socket2User"].hasOwnProperty(socket.id));
  lockHandler.handleSocket(io, socket, ClientStore, gAllObj, logger, pub);
  var fnSocketCheckSocket2User = function (pUserId) {
    /**************************BEGIN:04/APR/2023: HoangTH added fixed**************/
    if (
      pUserId == null ||
      pUserId.trim() == "" ||
      pUserId.trim() == undefined
    ) {
      return 1;
    }
    /**************************END:04/APR/2023: HoangTH added fixed**************/
    var l_socketId = gAllObj["CurrentEvent"]["SocketId"];
    var l_obj;
    fnSysLog("Check on Event:" + JSON.stringify(gAllObj["CurrentEvent"]));
    fnSysLog("Check on User2Socket:" + JSON.stringify(gAllObj["User2Socket"]));
    fnSysLog("Check on Socket2User:" + JSON.stringify(gAllObj["Socket2User"]));
    fnSysLog(
      "Check on Socket:" + gAllObj["Socket2User"].hasOwnProperty(l_socketId)
    );
    fnSysLog("Check on User:" + gAllObj["User2Socket"].hasOwnProperty(pUserId));

    if (gAllObj["CurrentEvent"].Event == "login") {
      if (
        !gAllObj["Socket2User"].hasOwnProperty(l_socketId) &&
        gAllObj["User2Socket"].hasOwnProperty(pUserId)
      ) {
        var lastActivity = gAllObj["User2LastActivity"] && gAllObj["User2LastActivity"][pUserId] ? gAllObj["User2LastActivity"][pUserId] : 0;
        var idleTime = Date.now() - lastActivity;
        
        if (lastActivity > 0 && idleTime < 5 * 60 * 1000) {
          fnSysLog("User is active on another machine. Blocking new login.");
          l_obj = {
            Action: "SetMode",
            UserId: pUserId,
            Mode: "login",
            Message: "Người dùng đang login ở máy khác và đang hoạt động!!!",
          };
          return 1;
        }

        fnSysLog(
          "Existing User~Force logout previous Machine =" +
            gAllObj["User2Socket"][pUserId]
        );
        l_obj = {
          Action: "SetMode",
          UserId: pUserId,
          Mode: "login",
          Message: "Người dùng đang login vào máy khác!!!",
        };
        io.to(gAllObj["User2Socket"][pUserId]).emit("MetaData", l_obj);
        var oldSocketId = gAllObj["User2Socket"][pUserId];
        delete gAllObj["Socket2User"][oldSocketId];
        delete gAllObj["User2Socket"][pUserId];
        if (gAllObj["User2Session"] && gAllObj["User2Session"].hasOwnProperty(pUserId)) {
          delete gAllObj["User2Session"][pUserId];
        }
        return 0;
      }
    } else {
      if (
        !gAllObj["Socket2User"].hasOwnProperty(l_socketId) ||
        !gAllObj["User2Socket"].hasOwnProperty(pUserId)
      ) {
        fnSysLog(
          "Not the Latest User~Force logout previous Machine =" + l_socketId
        );

        l_obj = {
          Action: "SetMode",
          UserId: pUserId,
          Mode: "login",
          Message: "Người dùng đang log vào máy khác!!!",
        };
        return 0;
      }
      var currentSocketSession = gAllObj["Socket2Session"] ? gAllObj["Socket2Session"][l_socketId] : null;
      var latestUserSession = gAllObj["User2Session"] ? gAllObj["User2Session"][pUserId] : null;

      if (currentSocketSession && latestUserSession && currentSocketSession !== latestUserSession) {
        fnSysLog(
          "Session mismatch! Socket session: " + currentSocketSession + ", Latest session: " + latestUserSession + ". Force logout old machine socket: " + l_socketId
        );

        l_obj = {
          Action: "SetMode",
          UserId: pUserId,
          Mode: "login",
          Message: "Người dùng đang log vào máy khác!!!",
        };
        io.to(l_socketId).emit("MetaData", l_obj);
        return 1;
      }
    }
    return 0;
  };

  var fnSockeOnDisconnect = function () {
    var l_SocketId = socket.id;
    fnSysLog("a Socket user disconnected:" + l_SocketId);
    if (gAllObj["Socket2User"].hasOwnProperty(l_SocketId)) {
      var l_UserName = gAllObj["Socket2User"][l_SocketId];
      delete gAllObj["Socket2User"][l_SocketId];
      // Also remove reverse maps so re-login is not blocked
      if (gAllObj["User2Socket"].hasOwnProperty(l_UserName)) {
        if (gAllObj["User2Socket"][l_UserName] === l_SocketId) {
          delete gAllObj["User2Socket"][l_UserName];
          if (gAllObj["User2LastActivity"]) delete gAllObj["User2LastActivity"][l_UserName];
          fnSysLog("Cleaned User2Socket for user:" + l_UserName);
        }
      }
      if (gAllObj["User2Session"] && gAllObj["User2Session"].hasOwnProperty(l_UserName)) {
        delete gAllObj["User2Session"][l_UserName];
        fnSysLog("Cleaned User2Session for user:" + l_UserName);
      }
    }
    if (gAllObj["Socket2Session"] && gAllObj["Socket2Session"].hasOwnProperty(l_SocketId)) {
      delete gAllObj["Socket2Session"][l_SocketId];
    }
    delete gAllObj["PendingLogin"][l_SocketId];
  };

  var fnSocketOnLogin = function (obj) {
    if (!obj || typeof obj !== "object") return;
    var l_SocketId = socket.id;
    gAllObj["CurrentEvent"] = {
      SocketId: l_SocketId,
      UserId: obj.UserId,
      Event: "login",
    };
    var l_checkUser = fnSocketCheckSocket2User(obj.UserId);
    if (l_checkUser == 1) {
      var l_DataObj = {
        UserHeader: {
          User: obj.UserId,
          SpecialMessage: {
            CheckReturn: 2
          }
        }
      };
      io.to(l_SocketId).emit("LoginCheck", l_DataObj);
      io.to(l_SocketId).emit("login_response", {
        success: false,
        message: "Người dùng đang log ở máy khác!!!",
      });
      return;
    }
    gAllObj["PendingLogin"][l_SocketId] = obj.UserId; // untrusted until SubLoginCheck succeeds
    fnUserSocketAdd(obj.UserId, l_SocketId);
    fnCheckUserLogin(obj.UserId, obj.Password, l_SocketId);
  };
  
  // NGUYENLT~Change Password~20251017~BEGIN
	var fnSocketOnChangePassword= function(obj){
		if (!obj || typeof obj !== "object") return;
		obj.socketId=socket.id;
		// NGUYENLT~SocketOwnerVerification~20260803~BEGIN
		var l_TrustedUser = fnGetTrustedUser(socket.id);
		if (!l_TrustedUser) {
			fnSysLog("changePassword REJECTED: socket " + socket.id + " is not authenticated.");
			return;
		}
		obj.userId = l_TrustedUser;
		// NGUYENLT~SocketOwnerVerification~20260803~END
		fnSysLog('Event=ChangePassword;UserId'+JSON.stringify(obj.userId));
		pub.publish("SubChangePassword", JSON.stringify(obj));
	}
	// NGUYENLT~Change Password~20251017~END

  var fnSocketOnChatchit = function (obj) {
    var l_SocketId = socket.id;
    var l_Trusted = fnGetTrustedUser(l_SocketId);
    if (!l_Trusted || !obj || typeof obj !== "object") return;
    obj.UserId = l_Trusted;
    fnSysLog("Check obj.ChatID=" + obj.ChatId);
    if (obj.ChatId && gAllObj["User2Socket"] && gAllObj["User2Socket"][obj.ChatId]) {
      io.to(gAllObj["User2Socket"][obj.ChatId]).emit("ChatMessage", obj);
    }
  };

  //TruongTX~Visualize~20251001~BEGIN
  var fnSocketOnDataVisual = function(obj){
    var l_SocketId = socket.id;
    // NGUYENLT~SocketOwnerVerification~20260803~BEGIN
    var l_TrustedUser = fnGetTrustedUser(l_SocketId);
    if (!l_TrustedUser) {
      fnSysLog("DataVisual REJECTED: socket " + l_SocketId + " is not authenticated.");
      return;
    }
    if (obj && obj.UserHeader) obj.UserHeader.User = l_TrustedUser;
    // NGUYENLT~SocketOwnerVerification~20260803~END
    pub.publish("pubsub_lineage_channel_in", JSON.stringify(obj));
  }
  //TruongTX~Visualize~20251001~END

  var fnSocketOnData = function (obj) {
    var l_SocketId = socket.id;
    // NGUYENLT~SocketOwnerVerification~20260803~BEGIN
    var l_UserID = fnGetTrustedUser(l_SocketId);
    if (!l_UserID || !obj || !obj.UserHeader || !obj.Data) {
      fnSysLog("DataIn REJECTED: socket " + l_SocketId + " is not authenticated.");
      return;
    }
    obj.UserHeader.User    = l_UserID;
    if (obj.Data.UserData) obj.Data.UserData.User = l_UserID;
    // NGUYENLT~SocketOwnerVerification~20260803~END
    //trungnt4 : them log query
    var l_Action = obj.UserHeader.MyAction;
	  fnSysLog('Event=DataIn~TEST='+l_Action);
    if (l_Action == "SELECT") {
      obj.UserHeader.RequestId = makeSesionid(25);
      obj.UserHeader.TimeRequest = new Date();
      let _socketId = obj.UserHeader.SocketId || "null";
      var command = obj.Data.ActionArray;
      logger.log(
        "~~~~Search_Request- RequestId: " +
          obj.UserHeader.RequestId +
          ",SocketId: " +
          _socketId +
          " , user: " +
          l_UserID +
          ", query: " +
          JSON.stringify(command)
      );
    }

    gAllObj["CurrentEvent"] = {
      SocketId: l_SocketId,
      UserId: l_UserID,
      Event: "data",
    };
    var l_checkUser = fnSocketCheckSocket2User(l_UserID);
    if (l_checkUser != 0) {
      fnSysLog("User check error!");
      return;
    }
    // lync
    if (!("TransferToTable" in obj.Data)) {
      obj.Data.TransferToTable = "";
    }

    var l_DBJson = obj;

	// lync add lock user in table VWPAR_AUTO_VIEW_INSERT001
	if (obj.UserHeader.TableName == "VWPAR_AUTO_VIEW_INSERT001") {
		  lockHandler.sendAllKeyLock(ClientStore, io);
		}
		logger.log(`~~~~lync check obj to redis: ${obj}`);
	// end lync

    // NGUYENLT~ServerSidePermissionValidator~20260804~BEGIN
    var VALIDATED_ACTIONS = ["INSERT", "UPDATE", "DELETE", "SELECT"];
    if (VALIDATED_ACTIONS.indexOf(l_Action) !== -1) {
      var l_ValidateTable = obj.UserHeader.TableName;
      var l_SpecialMission = obj.UserHeader.SpecialMission || "No";
      permissionValidator.fnCheckActionPermission(
        l_UserID, l_ValidateTable, l_Action, l_SpecialMission, ClientStore,
        function(perm_result) {
          if (!perm_result.allowed) {
            fnSysLog("[SECURITY] DataIn BLOCKED: user=" + l_UserID
              + " action=" + l_Action
              + " table=" + l_ValidateTable
              + " reason=" + perm_result.reason);
            io.to(l_SocketId).emit("PermissionDenied", {
              action: l_Action,
              table: l_ValidateTable,
              reason: perm_result.reason
            });
            return;
          }

          // NGUYENLT~PreventQuerySpoofing~20260805~BEGIN
          if (l_Action === "SELECT" && l_SpecialMission === "No") {
            if (obj.Data && obj.Data.ActionArray && obj.Data.ActionArray.length > 0) {
              var selectQuery = obj.Data.ActionArray[0].Select || "";
              // Kiểm tra xem chuỗi SQL có chứa tên bảng được cấp quyền hay không
              if (selectQuery.toUpperCase().indexOf("FROM " + l_ValidateTable.toUpperCase()) === -1) {
                fnSysLog("[SECURITY] DataIn BLOCKED: Query spoofing detected. user=" + l_UserID + " table=" + l_ValidateTable);
                io.to(l_SocketId).emit("PermissionDenied", {
                  action: l_Action,
                  table: l_ValidateTable,
                  reason: "Câu lệnh truy vấn (Select) không khớp với bảng được cấp quyền."
                });
                return;
              }
            }
          }
          // NGUYENLT~PreventQuerySpoofing~20260805~END

          pub.publish("SubToDB", JSON.stringify(l_DBJson));
        }
      );
      return;
    } else {
      // NGUYENLT~ActionWhitelist~20260806~BEGIN
      fnSysLog("[SECURITY] DataIn BLOCKED: user=" + l_UserID + " action=" + l_Action + " reason=Action not in whitelist.");
      io.to(l_SocketId).emit("PermissionDenied", {
        action: l_Action,
        table: obj.UserHeader.TableName || "UNKNOWN",
        reason: "Thao tác (Action) không hợp lệ."
      });
      return;
      // NGUYENLT~ActionWhitelist~20260806~END
    }
    // NGUYENLT~ServerSidePermissionValidator~20260804~END
  };
  //Sonvh~CreateView~20251225~BEGIN
  var fnCreateViewOnData = function (obj) {
    var l_SocketId = socket.id;
    // NGUYENLT~SocketOwnerVerification~20260803~BEGIN
    var l_UserID = fnGetTrustedUser(l_SocketId);
    if (!l_UserID || !obj || !obj.UserHeader || !obj.Data) {
      fnSysLog("CreateView REJECTED: socket " + l_SocketId + " is not authenticated.");
      return;
    }

    // NGUYENLT~RolePermissionCheck~20260805~BEGIN
    ClientStore.get("GlobalUser~" + l_UserID, function(err, reply) {
      if (err || !reply) return;
      var userMeta;
      try { userMeta = JSON.parse(reply); } catch (e) { return; }
      
      // var allowedRoles = ["ADMIN", "VNPT_TINH_BI"];
      // if (allowedRoles.indexOf(userMeta.Role) === -1) {
      //   fnSysLog("[SECURITY] CreateView BLOCKED: user=" + l_UserID + " does not have permission (Role: " + userMeta.Role + ").");
      //   return;
      // }

      obj.UserHeader.User    = l_UserID;
      obj.Data.UserData.User = l_UserID;
      // NGUYENLT~SocketOwnerVerification~20260803~END
      var l_Action = obj.UserHeader.MyAction;
      fnSysLog('Event=DataIn~TEST='+l_Action);

      if (l_Action == "CREATE VIEW") {
        obj.UserHeader.RequestId = makeSesionid(25);
        obj.UserHeader.TimeRequest = new Date();
        let _socketId = obj.UserHeader.SocketId || "null";
        var command = obj.Data.ActionArray;
        logger.log(
          "~~~~Search_Request- RequestId: " +
            obj.UserHeader.RequestId +
            ",SocketId: " +
            _socketId +
            " , user: " +
            l_UserID +
            ", query: " +
            JSON.stringify(command)
        );
      }

      gAllObj["CurrentEvent"] = {
        SocketId: l_SocketId,
        UserId: l_UserID,
        Event: "data",
      };
      var l_checkUser = fnSocketCheckSocket2User(l_UserID);
      if (l_checkUser != 0) {
        fnSysLog("User check error!");
        return;
      }

      var l_DBJson = obj;
      var l_DBJsonStr = JSON.stringify(l_DBJson);

      console.log("Check1: "+l_DBJsonStr);

    //XPUPDATE020926 (2026-11-19: done on the object; "-- comment" lines become /* */ first, see util/sqlFlatten.js)
    const finalPayload = JSON.stringify(sqlFlatten.flattenPayloadNewlines(l_DBJson));
    pub.publish("SubToDB", finalPayload);
    });
    // NGUYENLT~RolePermissionCheck~20260805~END
  }
  //Sonvh~CreateView~20251225~END

  // fnSocketOnDataLog=	function(obj){
  // 	l_DBJson=obj;
  // 	l_DBJsonStr=JSON.stringify(l_DBJson);
  // 	pub.publish("SubToDB", JSON.stringify(l_DBJson));
  // }

  //TuanBA~VNPT~SSO~20250723~BEGIN
  //NguyenLT~VNPT~SSO~SecureOTT~MODIFIED~BEGIN
  var fnSocketOnLoginCAS = function(obj) {
		var l_SocketId = socket.id;
		fnSysLog('Event=loginCAS~obj=' + JSON.stringify({ SSOToken: obj.SSOToken ? '***' : undefined }));

		var l_SSOToken = obj.SSOToken;
		if (!l_SSOToken || typeof l_SSOToken !== 'string' || l_SSOToken.trim().length === 0) {
			fnSysLog('[SECURITY] loginCAS rejected: missing or invalid SSOToken from socket ' + l_SocketId);
			io.to(l_SocketId).emit('login_response', {
				success: false,
				message: 'Xác thực SSO thất bại. Vui lòng đăng nhập lại.'
			});
			return;
		}
		var l_RedisKey = 'sso_ott:' + l_SSOToken.trim();
		ClientStore.get(l_RedisKey, function(err, l_UserId) {
			if (err || !l_UserId) {
				fnSysLog('[SECURITY] loginCAS rejected: OTT not found or expired. key=' + l_RedisKey + ' socket=' + l_SocketId);
				io.to(l_SocketId).emit('login_response', {
					success: false,
					message: 'Phiên SSO đã hết hạn hoặc không hợp lệ. Vui lòng đăng nhập lại.'
				});
				return;
			}

			// Xóa OTT ngay lập tức (one-time use)
			ClientStore.del(l_RedisKey, function(delErr) {
				if (delErr) fnSysLog('[SECURITY] Warning: failed to delete OTT key=' + l_RedisKey);
			});

			var l_VerifiedUserId = l_UserId.trim();
			fnSysLog('[SECURITY] loginCAS OTT validated. UserId=' + l_VerifiedUserId + ' socket=' + l_SocketId);

			if (l_VerifiedUserId.length === 0) {
				io.to(l_SocketId).emit('login_response', {
					success: false,
					message: 'Xác thực SSO thất bại.'
				});
				return;
			}

			gAllObj['CurrentEvent'] = { SocketId: l_SocketId, UserId: l_VerifiedUserId, Event: 'login' };
			var l_checkUser = fnSocketCheckSocket2User(l_VerifiedUserId);
			if (l_checkUser == 1) {
				var l_DataObj = {
					UserHeader: {
						User: l_VerifiedUserId,
						SpecialMessage: { CheckReturn: 2 }
					}
				};
				io.to(l_SocketId).emit('LoginCheck', l_DataObj);
				io.to(l_SocketId).emit('login_response', {
					success: false,
					message: 'Người dùng đang log ở máy khác!!!'
				});
				return;
			}
			fnUserSocketAdd(l_VerifiedUserId, l_SocketId);
			fnCheckUserLoginCAS(l_VerifiedUserId, l_SocketId);
			fnSysLog('Event=loginCAS~User2Socket=' + JSON.stringify(gAllObj['User2Socket']));
		});
	}
  //NguyenLT~VNPT~SSO~SecureOTT~MODIFIED~END

  socket.on("login", fnSocketOnLogin);
  
  //TuanBA~VNPT~SSO~20250723~BEGIN
  socket.on("loginCAS", fnSocketOnLoginCAS);
  //TuanBA~VNPT~SSO~20250723~END

  socket.on("ping_activity", function() {
    var l_SocketId = socket.id;
    var l_UserId = fnGetTrustedUser(l_SocketId);
    if (l_UserId) {
        if (!gAllObj["User2LastActivity"]) gAllObj["User2LastActivity"] = {};
        gAllObj["User2LastActivity"][l_UserId] = Date.now();
    }
  });

  // NGUYENLT~CleanupUserSession~20260602~BEGIN
  socket.on("user_logout", function(obj) {
    var l_SocketId = socket.id;
    var l_UserId = obj && obj.UserId ? obj.UserId : null;
    fnSysLog("user_logout event from socket:" + l_SocketId + " userId:" + l_UserId);
    if (l_UserId) {
      if (gAllObj["User2Socket"] && gAllObj["User2Socket"][l_UserId] === l_SocketId) {
        studioProxy.revokeUser(l_UserId, function () {});
        delete gAllObj["User2Socket"][l_UserId];
        if (gAllObj["User2Session"]) delete gAllObj["User2Session"][l_UserId];
        fnSysLog("Cleanup on logout done for:" + l_UserId);
      } else {
        fnSysLog("user_logout ignored: socket " + l_SocketId + " does not own user " + l_UserId);
      }
    }
    delete gAllObj["Socket2User"][l_SocketId];
    if (gAllObj["Socket2Session"]) delete gAllObj["Socket2Session"][l_SocketId];
    fnSysLog("Cleanup on logout done for:" + l_UserId);
  });
  // NGUYENLT~CleanupUserSession~20260602~END

  socket.on("disconnect", fnSockeOnDisconnect);

  socket.on("ChatMessage", fnSocketOnChatchit);

  socket.on("DataIn", fnSocketOnData);

  //TruongTX~Visualize~20251001~BEGIN
  socket.on("DataVisual", fnSocketOnDataVisual);
  //TruongTX~Visualize~20251001~END

  //socket.on('DataLog',fnSocketOnDataLog );
	//TuanBA3~AddRecacheRedis~20250814~BEGIN
	socket.on('RecacheRedis', function(message) {
		var l_Trusted = fnGetTrustedUser(socket.id);
		if (!l_Trusted) return;
		ClientStore.get("GlobalUser~" + l_Trusted, function(err, reply) {
			if (err || !reply) return;
			try {
				var meta = JSON.parse(reply);
				if (meta.Role !== "ADMIN" && meta.Role !== "VNPT_ADMIN") {
					fnSysLog("[SECURITY] RecacheRedis BLOCKED for non-admin user=" + l_Trusted);
					return;
				}
				fnReCacheRedis(message);
			} catch (e) {}
		});
	});
	//TuanBA3~AddRecacheRedis~20250814~END

  //===HaiTT~DynamicLOV~OnDemandRequest~20260722~BEGIN ===
  socket.on("RequestDynamicLov", function() {
    if (!fnGetTrustedUser(socket.id)) return;
    fnSysLog("RequestDynamicLov: client " + socket.id + " yêu cầu lại DynamicLov");
    ClientStore.get("GlobalDynamicLov", function(err, reply) {
      if (err) {
        fnSysLog("RequestDynamicLov: lỗi đọc Redis - " + err.message);
        return;
      }
      if (reply) {
        socket.emit("NewDynamicLov", reply);
      } else {
        fnSysLog("RequestDynamicLov: GlobalDynamicLov chưa có trong Redis");
      }
    });
  });
  //===HaiTT~DynamicLOV~OnDemandRequest~20260722~END ===
	
	// NGUYENLT~ ChangePassword ~20230815~BEGIN
	socket.on('changePassword',fnSocketOnChangePassword);
	// NGUYENLT~ ChangePassword ~20230815~END
	
	//Sonvh~CreateView~20251225~BEGIN
    socket.on("CreateView", fnCreateViewOnData);

    // SQL Studio session token: only for a socket that completed login (Socket2User), never for a user named by the client
    socket.on("RequestStudioTicket", function (obj, ack) {
        if (typeof ack !== "function") return;
        var l_User = fnGetTrustedUser(socket.id);
        if (!l_User) {
            return ack({ ok: false, error: "Bạn cần đăng nhập DataGov trước khi mở Biến đổi dữ liệu." });
        }
        studioProxy.issueTicket(l_User, function (err, token) {
            if (err || !token) {
                fnSysLog("RequestStudioTicket~error=" + (err && err.message));
                return ack({ ok: false, error: "Không tạo được phiên làm việc Biến đổi dữ liệu (Redis)." });
            }
            fnSysLog("RequestStudioTicket~user=" + l_User);
            ack({ ok: true, token: token });
        });
    });
    //Sonvh~CreateView~20251225~END

    //Sonvh~20260714~FreqRunFinalView~BEGIN
    socket.on("CheckFreqDataset", function(obj) {
        var l_User = fnGetTrustedUser(socket.id);
        if (!l_User) return;

        // NGUYENLT~RolePermissionCheck~20260805~BEGIN
        ClientStore.get("GlobalUser~" + l_User, function(err, reply) {
            if (err || !reply) return;
            var userMeta;
            try { userMeta = JSON.parse(reply); } catch (e) { return; }
            
            // var allowedRoles = ["ADMIN", "VNPT_TINH_BI"];
            // if (allowedRoles.indexOf(userMeta.Role) === -1) {
            //     fnSysLog("[SECURITY] CheckFreqDataset BLOCKED: user=" + l_User + " does not have permission.");
            //     return; // Âm thầm chặn, không publish
            // }

            obj.UserHeader.User = l_User;
            obj.UserHeader.SocketId = socket.id;
            pub.publish("SubToDB", JSON.stringify(obj));
        });
        // NGUYENLT~RolePermissionCheck~20260805~END
    });

    socket.on("RegisterFreqDataset", function(obj) {
        var l_User = fnGetTrustedUser(socket.id);
        if (!l_User) return;

        ClientStore.get("GlobalUser~" + l_User, function(err, reply) {
            if (err || !reply) return;
            var userMeta;
            try { userMeta = JSON.parse(reply); } catch (e) { return; }
            
            // var allowedRoles = ["ADMIN", "VNPT_TINH_BI"];
            // if (allowedRoles.indexOf(userMeta.Role) === -1) {
            //     fnSysLog("[SECURITY] RegisterFreqDataset BLOCKED: user=" + l_User + " does not have permission.");
            //     return;
            // }

            obj.UserHeader.User = l_User;
            obj.UserHeader.SocketId = socket.id;
            pub.publish("SubToDB", JSON.stringify(obj));
        });
    });

    socket.on("DeleteFreqDataset", function(obj) {
        var l_User = fnGetTrustedUser(socket.id);
        if (!l_User) return;

        ClientStore.get("GlobalUser~" + l_User, function(err, reply) {
            if (err || !reply) return;
            var userMeta;
            try { userMeta = JSON.parse(reply); } catch (e) { return; }
            
            // var allowedRoles = ["ADMIN", "VNPT_TINH_BI"];
            // if (allowedRoles.indexOf(userMeta.Role) === -1) {
            //     fnSysLog("[SECURITY] DeleteFreqDataset BLOCKED: user=" + l_User + " does not have permission.");
            //     return;
            // }

            obj.UserHeader.User = l_User;
            obj.UserHeader.SocketId = socket.id;
            pub.publish("SubToDB", JSON.stringify(obj));
        });
    });
    //Sonvh~20260714~FreqRunFinalView~END

    // 20261120: governance (maker/checker) API -> Java GovernanceService. The user comes from the authenticated
    // socket only; Java resolves the role from SECTB_USER_DEF and enforces who may approve. Answers arrive on
    // the "DgGov" socket event (public/js/main/dg-governance.js).
    socket.on("DgGov", function (req) {
        var l_User = fnGetTrustedUser(socket.id);
        if (!l_User || !req || typeof req !== "object") return;
        var OPS = ["summary", "list", "get", "decide", "note", "cancel", "gate", "setGate",
                   "assets", "asset", "assetOptions", "proposeAsset", "emergency", "policy", "setPolicy", "home",
                   "catalog", "table", "preview", "glossary", "access",
                   "index", "rows", "proposeRows", "requestAccess", "notifications", "notificationsSeen",
                   "assetDetail", "suggest", "term", "suggestAi", "assetUsage", "notifyTest", "people", "role", "security", "quality", "variables",
                   "dqColumns", "dqPreview", "dqTry", "dqRun", "dqRuns", "dqPropose", "proposeColumns", "proposeAssets", "audit", "org"];
        if (OPS.indexOf(req.op) < 0) return;
        var msg = { op: req.op };
        ["rid", "id", "scope", "table", "decision", "comment", "text", "enabled", "checkerRoles", "allowSelf",
         "filter", "q", "fqn", "minutes", "defaultGate", "authzMode", "status", "page", "size", "sort", "dir", "rowid",
         "notifyEmail", "teamsWebhook", "aiSuggest", "level", "channel", "send", "code", "refresh",
         "action", "active", "days", "kind", "actor", "limit", "tier"].forEach(function (k) {
            if (req[k] !== undefined && req[k] !== null) msg[k] = typeof req[k] === "string" ? req[k].slice(0, 4000) : req[k];
        });
        // proposeAsset: field -> value map, validated field by field in Java (whitelist, lengths, allowed values)
        if (req.fields && typeof req.fields === "object" && !Array.isArray(req.fields) && JSON.stringify(req.fields).length <= 20000) {
            msg.fields = req.fields;
        }
        // workspace data tab: column filters, and the edits of one proposal (validated column by column in Java)
        if (req.filters && typeof req.filters === "object" && !Array.isArray(req.filters) && JSON.stringify(req.filters).length <= 4000) {
            msg.filters = req.filters;
        }
        // workspace v3: a data quality rule described by its form (the SQL is generated in Java from checked names)
        if (req.spec && typeof req.spec === "object" && !Array.isArray(req.spec) && JSON.stringify(req.spec).length <= 20000) {
            msg.spec = req.spec;
        }
        // bulk tier / tags (asset names and tag texts are validated in Java)
        ["fqns", "addTags", "removeTags"].forEach(function (k) {
            if (Array.isArray(req[k]) && req[k].length <= 200 && JSON.stringify(req[k]).length <= 40000) msg[k] = req[k];
        });
        if (req.op === "proposeColumns" && Array.isArray(req.rows) && req.rows.length <= 500 && JSON.stringify(req.rows).length <= 400000) {
            msg.rows = req.rows;
        }
        if (req.op === "proposeRows") {
            var size = 0;
            ["updates", "inserts", "deletes"].forEach(function (k) {
                if (Array.isArray(req[k]) && req[k].length <= 200) { msg[k] = req[k]; size += JSON.stringify(req[k]).length; }
            });
            if (size > 400000) return;
        }
        var header = { User: l_User, SocketId: socket.id, SocketChannel: "DgGov", MyAction: "DG", TableName: "DG_GOV",
                       SpecialMission: "DgGov", SpecialMessage: msg };
        pub.publish("SubToDB", JSON.stringify({ UserHeader: header, Data: { UserData: header, ActionArray: [] } }));
    });

    //Sonvh ~ 20260525 ~ Lấy danh sách cột được phép theo role user realtime, frontend dùng để build SELECT
    socket.on("GetPermittedColumns", function(obj) {
        // NGUYENLT~SocketOwnerVerification~20260803~BEGIN
        var l_RawUser = fnGetTrustedUser(socket.id);
        if (!l_RawUser) return;
        var l_User = l_RawUser.replace(/[^A-Za-z0-9_.@]/g, "").toLowerCase();
        // NGUYENLT~SocketOwnerVerification~20260803~END
        var l_TableName = (obj.TableName || "").replace(/[^A-Za-z0-9_]/g, "").toUpperCase();
        if (!l_User || !l_TableName) return;
        var l_Select =
            "SELECT cast('  ' as varchar2(100)) myrowid, a.* " +
            "FROM VW_PERM_COL_ROLE a " +
            "WHERE a.ROLE_CODE IN " +
            "  (SELECT role_id FROM SEC_USER_ROLES WHERE LOWER(user_name) = '" + l_User + "' AND ROWNUM = 1) " +
            "AND UPPER(a.TABLE_NAME) = '" + l_TableName + "'";
        var l_JsonFinal = {
            UserHeader: {
                User: l_RawUser,
                SocketId: socket.id,
                TableName: "VW_PERM_COL_ROLE",
                SocketChannel: "SocketFrPermCols",
                MyAction: "SELECT",
                SpecialMission: "GetPermittedColumns",
                SpecialMessage: {}
            },
            Data: {
                UserData: { User: l_RawUser },
                ActionArray: [{
                    Select: l_Select,
                    Where: " ", GroupBy: " ", Having: " ",
                    OrderBy: " ORDER BY a.TABLE_NAME, a.COLUMN_NAME",
                    Paging: " "
                }]
            }
        };
        pub.publish("SubToDB", JSON.stringify(l_JsonFinal));
    });

    //Sonvh~AddSchemaSelectSS~20260723~BEGIN
    socket.on("RequestTableInfoSS", function(obj) {
        var l_User = fnGetTrustedUser(socket.id);
        if (!l_User) return;
        var l_Schema = ((obj && obj.Schema) || "").trim();
        if (SS_ALLOWED_SCHEMAS.indexOf(l_Schema) === -1) return;

        var l_CacheKey = "AllTableInfoSS_" + l_Schema;
        var l_SocketId = socket.id;
        ClientStore.get(l_CacheKey, function(err, cachedTree) {
            if (cachedTree) {
                // Có cache -> trả ngay, không phải chờ query lại SingleStore
                io.to(l_SocketId).emit("AllTableInfoSS", cachedTree);
                return;
            }
            fnGetAllTableInfoSS(l_User, l_Schema, l_SocketId);
        });
    });
    //Sonvh~AddSchemaSelectSS~20260723~END

    //Sonvh~AddQueryEngineOracleExplorer~20260809~BEGIN
    // Database Explorer khi Query Engine = Oracle: tra thang cache AllTableInfo (VW_TABLE_INFO, nap boi user "%" nen khong loc quyen)
    socket.on("RequestTableInfoOracle", function(obj) {
        var l_User = fnGetTrustedUser(socket.id);
        if (!l_User) return;

        var l_SocketId = socket.id;
        ClientStore.get("AllTableInfo", function(err, cachedTree) {
            io.to(l_SocketId).emit("AllTableInfoOracle", cachedTree || JSON.stringify([]));
        });
    });
    //Sonvh~AddQueryEngineOracleExplorer~20260809~END
}
//TuanBA3~AddRecacheRedis~20250814~BEGIN
function fnReCacheRedis(message){  
	fnGetAllRoles(message);  
  //===HaiTT~DynamicLOV~RecacheRedis~20260722~BEGIN ===
  var l_JsonUser = {
    "User": message, "TableName": "GetDynamicLovMeta",
    "SocketChannel": "Data", "MyAction": "SELECT",
    "SpecialMission": "GetDynamicLovMeta",
    "SpecialMessage": { "CodeArray": ["GetDynamicLovMeta"] }
  };
  pub.publish("SubToDB", JSON.stringify({
    "UserHeader": l_JsonUser,
    "Data": {
      "UserData": l_JsonUser,
      "ActionArray": [{
        "Select": "SELECT DISTINCT LOV_TABLE, LOV_FIELD FROM VWSEC_ONLYROLE_MENUFIELDS WHERE LOV_TABLE IS NOT NULL AND TRIM(LOV_TABLE) != 'PARTB_STATIC_ALLCODES'",
        "Where": " ", "GroupBy": " ", "Having": " ", "OrderBy": " ", "Paging": " "
      }]
    }
  }));
  //===HaiTT~DynamicLOV~RecacheRedis~20260722~END ===
}
//TuanBA3~AddRecacheRedis~20250814~END

// ===== 20261120: automatic cache refresh (replaces manual "Recache Redis") =====
// One debounced reload for a burst of changes (an import touching 500 rows = one reload, not 500).
var gAutoRecache = { timer: null, tables: {}, reason: "" };
function fnScheduleAutoRecache(pTables, pReason) {
  (pTables || []).forEach(function (t) { gAutoRecache.tables[t] = true; });
  gAutoRecache.reason = pReason;
  if (gAutoRecache.timer) return;
  gAutoRecache.timer = setTimeout(function () {
    var l_Tables = Object.keys(gAutoRecache.tables);
    gAutoRecache.timer = null;
    gAutoRecache.tables = {};
    fnSysLog("AutoRecache (" + gAutoRecache.reason + "): " + (l_Tables.join(",") || "all"));
    fnReCacheRedis("%");
    if (!l_Tables.length || l_Tables.some(function (t) { return t.indexOf("SEC_PERM_") === 0; })) {
      fnGetPermTables();
    }
  }, 2000);
}

// Redis came back empty (restart without a dump, flush, eviction): rebuild the caches by itself instead of
// rejecting logins with "Tài khoản không tồn tại" until someone presses Recache. The other Node services and Java
// need a few seconds to resubscribe, so check again until UserList is back (max 5 tries).
function fnEnsureCachesLoaded(pReason, pAttempt) {
  var l_Attempt = pAttempt || 1;
  ClientStore.exists("UserList", function (err, n) {
    if (!err && n === 1) return;
    fnSysLog("Cache empty after " + pReason + " -> rebuild (attempt " + l_Attempt + ")");
    fnReCacheRedis("%");
    fnGetAllTableInfo("%");
    fnGetPermTables();
    fnGetAllKeyJoin("%");
    if (l_Attempt < 5) {
      setTimeout(function () { fnEnsureCachesLoaded(pReason, l_Attempt + 1); }, 30000);
    }
  });
}
var gRedisReadyOnce = false;
ClientStore.on("ready", function () {
  if (!gRedisReadyOnce) { gRedisReadyOnce = true; return; } // first connect: startup code below loads caches
  setTimeout(function () { fnEnsureCachesLoaded("redis-reconnect"); }, 5000);
});

// Record locks are keyed by socket id; after this process restarts no socket can ever release the old ones
// (Java's FLUSHALL used to wipe them as a side effect). Clear them once at startup.
function fnClearStaleRecordLocks() {
  ClientStore.keys("record_lock:*", function (err, keys) {
    if (err || !keys || !keys.length) return;
    ClientStore.del(keys, function () {
      fnSysLog("Cleared " + keys.length + " stale record locks from the previous run");
    });
  });
}
// ===== end 20261120 =====

function fnCallbackMsgParse(err, data) {
  if (!err) {
    l_UserID = data.UserHeader.User;
    l_SocketChannel = data.UserHeader.SocketChannel;
    io.to(gAllObj["User2Socket"][obj.l_UserID]).emit(l_SocketChannel, data);
  } else {
    fnSysLog("Parse Error for Json Message:" + err);
  }
}

function fnGetUserMetaAll(pUser) {
  ClientStore.get("GlobalUser~" + pUser, function (err, reply) {
    //fnSysLog("GlobalUser:Before Parse reply");
    l_DataObj = JSON.parse(reply);
    var l_Role = "";
    //TuanBA3~20230528~CheckNullObjReturnFromRedis~BEGIN
    //if(l_DataObj["Role"]){
    //		l_Role=l_DataObj["Role"];
    //	}
    if (l_DataObj) {
      if (l_DataObj["Role"]) {
        l_Role = l_DataObj["Role"];
      }
    }
    if (!l_Role) {
      l_Role = "VNPT_PARAM";
    }
    //TuanBA3~20230528~CheckNullObjReturnFromRedis~END	
	  
	//PHUCDQ~AddDatabaseExplorerFunction~20260128~BEGIN
    // call get fn to get all table info in client store
    fnGetAllTableInfoInClientStore(pUser)
    fnGetAllKeyJoinERDInClientStore(pUser)
    //PHUCDQ~AddDatabaseExplorerFunction~20260128~END
	  
    //fnSysLog("GlobalUser:After Parse reply");
    ClientStore.get("GlobalRole~" + l_Role, function (err, reply) {
      //fnSysLog("GlobalUser:Before Parse reply");
      io.to(gAllObj["User2Socket"][pUser]).emit("NewUserMeta", reply);
      //fnSysLog("GlobalUser:After Parse reply");

      //===HaiTT~DynamicLOV~EmitNewDynamicLov~20260722~BEGIN ===
      ClientStore.get("GlobalDynamicLov", function (err, replyDynLov) {
        if (replyDynLov) {
          io.to(gAllObj["User2Socket"][pUser]).emit("NewDynamicLov", replyDynLov);
        }
      });
      //===HaiTT~DynamicLOV~EmitNewDynamicLov~20260722~END ===
    });
  });
}

//PHUCDQ~AddDatabaseExplorerFunction~20260128~BEGIN
// Get all table info in ClientStore
function fnGetAllTableInfoInClientStore(pUser){
  //Sonvh~FilterTableByScope~20260706~BEGIN
  var scopeKey = "UserScope_" + (pUser || "").toLowerCase();
  ClientStore.get(scopeKey, function(err, cachedScope) {
    if (cachedScope !== null && cachedScope !== undefined) {
      fnEmitFilteredTableInfo(pUser, cachedScope);
    } else {
      fnQueryAndCacheUserScope(pUser);
    }
  });
  //Sonvh~FilterTableByScope~20260706~END
}

function fnEmitFilteredTableInfo(pUser, userScope) {
  //Sonvh~FilterTableByScope~20260706~BEGIN
  var scope = (userScope || "").toUpperCase();
  if (!scope || scope === "TD") {
    ClientStore.get("AllTableInfo", function(err, reply) {
      fnSysLog("fnEmitFilteredTableInfo (no filter): " + pUser);
      io.to(gAllObj["User2Socket"][pUser]).emit("AllTableInfo", reply);
    });
    return;
  }
  ClientStore.get("AllTableInfo", function(err, allReply) {
    ClientStore.get("PermTables", function(err2, permReply) {
      if (!allReply) return;
      if (!permReply) {
        io.to(gAllObj["User2Socket"][pUser]).emit("AllTableInfo", JSON.stringify([]));
        return;
      }
      var allTables = JSON.parse(allReply);
      var permMap   = JSON.parse(permReply);
      var permList  = permMap[scope] || [];
      if (permList.length === 0) {
        io.to(gAllObj["User2Socket"][pUser]).emit("AllTableInfo", JSON.stringify([]));
        return;
      }
      var permSet  = new Set(permList.map(function(t){ return t.toUpperCase(); }));
      var filtered = allTables.filter(function(t){ return permSet.has((t.name || "").toUpperCase()); });
      fnSysLog("fnEmitFilteredTableInfo (scope=" + scope + ", tables=" + filtered.length + "): " + pUser);
      io.to(gAllObj["User2Socket"][pUser]).emit("AllTableInfo", JSON.stringify(filtered));
    });
  });
  //Sonvh~FilterTableByScope~20260706~END
}

function fnQueryAndCacheUserScope(pUser) {
  //Sonvh~FilterTableByScope~20260706~BEGIN
  var safeUser = (pUser || "").toLowerCase().replace(/[^a-z0-9_.@-]/g, "");
  fnSysLog("fnQueryAndCacheUserScope: querying scope for " + safeUser);
  var l_JsonUser = {
    User: safeUser, TableName: "C##DATADMIN.SEC_USER_ROLES",
    SocketChannel: "Data", MyAction: "SELECT",
    SpecialMission: "GetUserScope", SpecialMessage: {}
  };
  var l_JsonAction = {
    Select: "SELECT cast('x' as varchar2(1)) myrowid, CASE WHEN COUNT(CASE WHEN SUBSTR(rd.ROLE_CODE,1,INSTR(rd.ROLE_CODE||'_','_')-1)='TD' THEN 1 END)>0 THEN 'TD' ELSE COALESCE(MIN(SUBSTR(rd.ROLE_CODE,1,INSTR(rd.ROLE_CODE||'_','_')-1)),'TD') END scope_code FROM C##DATADMIN.SEC_USER_ROLES ur JOIN C##DATADMIN.SEC_ROLEDEF rd ON ur.ROLE_ID=rd.ROLE_ID WHERE LOWER(ur.USER_NAME)='" + safeUser + "'",
    Where: " ", GroupBy: " ", Having: " ", OrderBy: " ", Paging: " "
  };
  pub.publish("SubToDB", JSON.stringify({ UserHeader: l_JsonUser, Data: { UserData: l_JsonUser, ActionArray: [l_JsonAction] } }));
  //Sonvh~FilterTableByScope~20260706~END
}
//PHUCDQ~AddDatabaseExplorerFunction~20260128~END

function fnGetAllKeyJoinERDInClientStore(pUser){
  ClientStore.get("AllKeyJoinERD", function (err, reply) {
    l_DataObj = JSON.parse(reply);
    // add log and user to emit
    fnSysLog("GetAllKeyJoinERDInClientStore: After Parse reply");
    io.to(gAllObj["User2Socket"][pUser]).emit("AllKeyJoinERD", reply);
  })
}

function fnRedisSubHandler(channel, message) {
  var socketId = null;

  if (channel === "DgCacheChanged") {
    var l_Changed = [];
    try { l_Changed = JSON.parse(message).Tables || []; } catch (e) { /* reload everything */ }
    fnScheduleAutoRecache(l_Changed, "db-change");
    return;
  }

  fnSysLog(
    "Message= " + message.length + " on channel " + channel + " arrived!"
  );
  if (channel == "SubFrUpload") {
    //fnSysLog("Message (SubFrUpload)= " + message);
    //xpupdate 080525 fix lỗi json trả về Data null thêm
    // 	  message = message.replace(dataRegex, '"Data":{} }');
    //   }

    const dataRegex = /"Data":\s*}/;
    //fnSysLog("-------------------message: " + JSON.stringify(message));

    // Fix lỗi "Data":} => "Data":{} }
    if (dataRegex.test(message)) {
      message = message.replace(dataRegex, '"Data":{} }');
    }

    // Fix lỗi dấu , thừa trước dấu ]
    message = message.replace(/,(\s*])/, "$1");

    l_DataObj = JSON.parse(message);
    l_UserID = l_DataObj.UserHeader["User"];
    l_UserID = l_UserID.trim();
    socketId = l_DataObj.UserHeader["SocketId"];

    //TuanBA3~20230421~FixSendMessageToWrongUser~END
    l_SocketChannel = "SocketFrUpload";
    io.to(socketId).emit(l_SocketChannel, message);

    return;
  }
  if (channel == "SubFrUploadSum") {
    //fnSysLog("Message (SubFrUploadSum)= " + message);
    //TuanBA3~20230421~FixSendMessageToWrongUser~BEGIN
    l_DataObj = JSON.parse(message);
    l_UserID = l_DataObj.UserHeader["User"];
    l_UserID = l_UserID.trim();
    //TuanBA3~20230421~FixSendMessageToWrongUser~END
    l_SocketChannel = "SocketFrUploadSum";
    io.to(gAllObj["User2Socket"][l_UserID]).emit(l_SocketChannel, message);
    return;
  }
  if (channel == "SubFrJava") {
    //	fnSysLog("Before Parse Message");
    // 	   //xpupdate fix lỗi json trả về Data null thêm
    // 	   message = message.replace(dataRegex_sub, '"Data":{} }');
    //    }
    const dataRegex1 = /"Data":\s*}/;
    // Fix lỗi "Data":} => "Data":{} }
    if (dataRegex1.test(message)) {
      message = message.replace(dataRegex1, '"Data":{} }');
    }
    // Fix lỗi dấu , thừa trước dấu ]
    message = message.replace(/,(\s*])/, "$1");

    l_DataObj = JSON.parse(message);
    socketId = l_DataObj.UserHeader["SocketId"];

    //fnSysLog("After Parse Message");
    //fnSysLog("GET SpecialMessage="+JSON.stringify(l_DataObj.SpecialMessage.Error));

    //TuanBA3~20230418~FixNoResponseAfterUploading~BEGIN
    //l_UserID=l_DataObj.UserHeader["User"];
    if (l_DataObj.UserHeader["User"] !== "ALL") {
      l_UserID = l_DataObj.UserHeader["User"];
    }
    //TuanBA3~20230418~FixNoResponseAfterUploading~END
    l_UserID = l_UserID.trim();
    l_SocketChannel = l_DataObj.UserHeader["SocketChannel"];
    //fnSysLog("------------------------- " + l_SocketChannel);
    if (l_DataObj.UserHeader.hasOwnProperty("SpecialMission")) {
      if (l_DataObj.UserHeader["SpecialMission"] == "GetAllRoles" ||
      l_DataObj.UserHeader["SpecialMission"] == "GetDynamicLovMeta" ||
      l_DataObj.UserHeader["SpecialMission"] == "GetDynamicLov" ||
      l_DataObj.UserHeader["SpecialMission"] == "GetDynamicLovRebuild") {           
        pub.publish("SubSrvLoad", message);    
        return;    
      }
      //Sonvh~FilterTableByScope~20260706~BEGIN
      else if (l_DataObj.UserHeader["SpecialMission"] == "GetUserScopeDone") {
        var doneUser = l_DataObj.UserHeader["User"];
        if (doneUser) fnGetAllTableInfoInClientStore(doneUser);
        return;
      }
      //Sonvh~FilterTableByScope~20260706~END
      //Sonvh~AddSchemaSelectSS~20260723~BEGIN
      else if (l_DataObj.UserHeader["SpecialMission"] == "GetAllTableInfoSS") {
        var l_PureDataSS = l_DataObj.Data && l_DataObj.Data[0] && l_DataObj.Data[0].Data;
        var l_TreeSS = fnConvertTableInfoToSchemaSS(l_PureDataSS || []);
        var l_TreeSSStr = JSON.stringify(l_TreeSS);
        var l_SchemaSS = l_DataObj.UserHeader["SpecialMessage"] && l_DataObj.UserHeader["SpecialMessage"]["Schema"];
        if (l_SchemaSS) {
          ClientStore.set("AllTableInfoSS_" + l_SchemaSS, l_TreeSSStr);
        }
        io.to(socketId).emit("AllTableInfoSS", l_TreeSSStr);
        return;
      }
      //Sonvh~AddSchemaSelectSS~20260723~END
    }
    //fnSysLog("l_DataObj.UserHeader="+JSON.stringify(l_DataObj.UserHeader));
    if (l_UserID == "") {
      io.emit(l_SocketChannel, l_DataObj);
    }
    //TuanBA3~20230418~FixNoResponseAfterUploading~BEGIN
    //else
	//PHUCDQ~AddDatabaseExplorerFunction~20260128~BEGIN
    //else if (l_DataObj.UserHeader["SpecialMission"] !== "GetAllRoles") {		
    else if (l_DataObj.UserHeader["SpecialMission"] !== "GetAllRoles" &&
             l_DataObj.UserHeader["SpecialMission"] !== "GetAllTableInfo" &&
             l_DataObj.UserHeader["SpecialMission"] !== "GetAllKeyJoin" &&
             l_DataObj.UserHeader["SpecialMission"] !== "GetUserScopeDone" &&
            l_DataObj.UserHeader["SpecialMission"] !== "GetDynamicLovMeta" &&
            l_DataObj.UserHeader["SpecialMission"] !== "GetDynamicLov" &&
            l_DataObj.UserHeader["SpecialMission"] !== "GetDynamicLovRebuild") {
    //PHUCDQ~AddDatabaseExplorerFunction~20260128~END
      //TuanBA3~20230418~FixNoResponseAfterUploading~BEGIN
      var l_Action = l_DataObj.UserHeader.MyAction;
      if (l_Action == "SELECT") {
        var table = l_DataObj.UserHeader.TableName;
        var RequestId = l_DataObj.UserHeader.RequestId;
        var TimeRequest = new Date(l_DataObj.UserHeader.TimeRequest);
        var TimeResponse = new Date();
        //let _socketId = l_DataObj.UserHeader.SocketId || "null";
        // Tính chênh lệch tính bằng mili-giây
        var diffInMilliseconds = Math.abs(TimeResponse - TimeRequest);

        // Chuyển đổi sang giây
        var diffInSeconds = Math.floor(diffInMilliseconds / 1000);
        logger.log(
          "~~~~Result_Search- RequestId:" +
            RequestId +
            ", SocketId: " +
            socketId +
            " , User:" +
            l_UserID +
            ", Table:" +
            table +
            ", TotalTime: " +
            diffInSeconds +
            " giây"
        );
      }
      if (
        l_Action == "UPDATE" &&
        l_DataObj.UserHeader.TableName == "VWPAR_AUTO_VIEW_INSERT001"
      ) {
        var key_lock = l_DataObj.UserHeader.KeyLockView;
        lockHandler.unlockRecord(ClientStore, key_lock); 
      }
      var l_rowCnt = (l_DataObj && l_DataObj.Data && Array.isArray(l_DataObj.Data.DataArray)) ? l_DataObj.Data.DataArray.length : 0;
      logger.log("index || fnRedisSubHandler || ch=" + l_SocketChannel + " action=" + l_Action + " tbl=" + (l_DataObj && l_DataObj.UserHeader && l_DataObj.UserHeader.TableName) + " user=" + l_UserID + " rows=" + l_rowCnt);
      
      // NGUYENLT~FilterHiddenFields~20260805~BEGIN
      if (l_Action === "SELECT" && l_DataObj && l_DataObj.Data) {
        permissionValidator.fnFilterHiddenFields(l_DataObj, ClientStore, function(filteredDataObj) {
          io.to(socketId).emit(l_SocketChannel, filteredDataObj);
        });
      } else {
        io.to(socketId).emit(l_SocketChannel, l_DataObj);
      }
      // NGUYENLT~FilterHiddenFields~20260805~END

      //===HaiTT~DynamicLOV~RebuildAfterSave~20260722~BEGIN ===
      if (l_Action === "UPDATE" || l_Action === "INSERT") {
        ClientStore.get("GlobalDynamicLov", function(err, replyLov) {

          if (!replyLov) return;
          var dynLov     = JSON.parse(replyLov);
          var savedTable = l_DataObj.UserHeader.TableName;
          if (!dynLov.hasOwnProperty(savedTable)) return;

          var keyCol     = Object.keys(dynLov[savedTable])[0];
          var labelCol   = dynLov[savedTable]["_labelCol"] || null;
          var selectCols = (labelCol && labelCol !== keyCol)
                          ? keyCol + ", " + labelCol : keyCol;
          var l_RebUser = {
            "User": l_UserID, "TableName": "GetDynamicLov",
            "SocketChannel": "Data", "MyAction": "SELECT",
            "SpecialMission": "GetDynamicLovRebuild",
            "SpecialMessage": { "CodeArray": ["DynamicLov~" + savedTable] },
            "RebuildTable": savedTable, "KeyCol": keyCol, "LabelCol": labelCol
          };
          pub.publish("SubToDB", JSON.stringify({
            "UserHeader": l_RebUser,
            "Data": {
              "UserData": l_RebUser,
              "ActionArray": [{
                "Select": "SELECT DISTINCT " + selectCols + " FROM " + savedTable,
                "Where": " ", "GroupBy": " ", "Having": " ",
                "OrderBy": " ORDER BY " + (labelCol || keyCol), "Paging": " "
              }]
            }
          }));
          fnSysLog("DynamicLOV rebuild triggered: " + savedTable +"," + selectCols +"," + labelCol +"," + keyCol);
        });
      }
      //===HaiTT~DynamicLOV~RebuildAfterSave~20260722~END ===


      if (l_DataObj.UserHeader.TableName == "VWPAR_AUTO_VIEW_INSERT001") {
        lockHandler.sendAllKeyLock(ClientStore, io);
      }
    }
  }
  if (channel == "SubLoginCheck") {
    //fnSysLog("SubLoginCheck:message="+message);
    //	fnSysLog("Before Parse Message");
    l_DataObj = JSON.parse(message);
    socketId = l_DataObj.UserHeader["SocketId"];

    //fnSysLog("After Parse Message");

    l_UserID = l_DataObj.UserHeader["User"];
    l_UserID = l_UserID.trim();
    l_CheckReturn = l_DataObj.UserHeader["SpecialMessage"]["CheckReturn"];
    if (l_CheckReturn == 0 && gAllObj["User2Socket"].hasOwnProperty(l_UserID)) {
      io.emit("UpdateUserlist", fnSafeOnlineUserMap());
      l_obj = { Action: "SetMode", UserId: l_UserID, Mode: "table" };
      io.to(gAllObj["User2Socket"][l_UserID]).emit("MetaData", l_obj);
	  
	  //TuanBA~VNPT~RejectNormalLoginIfNotAdmin~20251114~BEGIN
	  // 20261127: Allow normal username/password login for all active DataGov roles unless DG_FORCE_SSO_NON_ADMIN=1
	  if (process.env.DG_FORCE_SSO_NON_ADMIN === "1" &&
	      l_DataObj.UserHeader["SpecialMessage"]["ObjReturn"]["role"] != "ADMIN" &&
	      l_DataObj.UserHeader["SpecialMessage"]["ObjReturn"]["role"] != "VNPT_ADMIN" &&
	      l_DataObj.UserHeader["SpecialMessage"]["ObjReturn"]["role"] != "VNPT_TINH_BI") {
		delete gAllObj["PendingLogin"][socketId];
		if (gAllObj["User2Socket"][l_UserID] === socketId) delete gAllObj["User2Socket"][l_UserID];
		if (gAllObj["Socket2User"][socketId] === l_UserID) delete gAllObj["Socket2User"][socketId];
		l_obj = { Action: "RejectNormalLogin", UserId: l_UserID};
		io.to(socketId).emit("MetaData", l_obj);
		return;
	  }
	  //TuanBA~VNPT~RejectNormalLoginIfNotAdmin~20251114~END
      delete gAllObj["PendingLogin"][socketId]; // password verified: the socket may now act as l_UserID
	  
      l_obj = {
        Action: "SetUser",
        UserId: l_UserID,
        UserData: l_DataObj.UserHeader["SpecialMessage"]["ObjReturn"],
      };
      io.to(gAllObj["User2Socket"][l_UserID]).emit("MetaData", l_obj);
      htmlFileCache.get("htmlTable", function (err, reply) {
        io.to(gAllObj["User2Socket"][l_UserID]).emit("NextHtml", reply);
        var sessionId = makeSesionid(20);
        if (!gAllObj["Socket2Session"]) gAllObj["Socket2Session"] = {};
        if (!gAllObj["User2Session"]) gAllObj["User2Session"] = {};
        gAllObj["Socket2Session"][socketId] = sessionId;
        gAllObj["User2Session"][l_UserID] = sessionId;
        // lưu session 12h
        ClientStore.set("session:" + sessionId, l_UserID, "EX", 3600 * 12);
        ClientStore.set(
          "session_UserData:" + sessionId,
          JSON.stringify(l_DataObj.UserHeader["SpecialMessage"]["ObjReturn"]),
          "EX",
          3600 * 12
        );
        io.to(socketId).emit("login_response", {
          success: true,
          message: "Login successful",
          sessionId: sessionId,
          username: l_UserID,
          UserData: l_DataObj.UserHeader["SpecialMessage"]["ObjReturn"],
        });

        //end trungnt fix login f5
        fnGetUserMetaAll(l_UserID);
      });
      return;
    } else {
      delete gAllObj["PendingLogin"][socketId];
      if (gAllObj["User2Socket"][l_UserID] === socketId) delete gAllObj["User2Socket"][l_UserID];
      if (gAllObj["Socket2User"][socketId] === l_UserID) delete gAllObj["Socket2User"][socketId];
      io.to(socketId).emit("login_response", {
        success: false,
        message: "Invalid credentials",
      });
    }
    if (gAllObj["User2Socket"].hasOwnProperty(l_UserID)) {
      //fnGetUserMenu(l_UserID);
      io.to(gAllObj["User2Socket"][l_UserID]).emit("LoginCheck", l_DataObj);
    } else {
      io.to(socketId).emit("LoginCheck", l_DataObj);
    }
  }
  //TuanBA~VNPT~RejectNormalLoginIfNotAdmin~20251114~BEGIN
  if (channel == "SubLoginCheckCAS") {
    //fnSysLog("SubLoginCheck:message="+message);
    //	fnSysLog("Before Parse Message");
    l_DataObj = JSON.parse(message);
    socketId = l_DataObj.UserHeader["SocketId"];

    //fnSysLog("After Parse Message");

    l_UserID = l_DataObj.UserHeader["User"];
    l_UserID = l_UserID.trim();
    l_CheckReturn = l_DataObj.UserHeader["SpecialMessage"]["CheckReturn"];
    if (l_CheckReturn == 0 && gAllObj["User2Socket"].hasOwnProperty(l_UserID)) {
      io.emit("UpdateUserlist", fnSafeOnlineUserMap());
      l_obj = { Action: "SetMode", UserId: l_UserID, Mode: "table" };
      io.to(gAllObj["User2Socket"][l_UserID]).emit("MetaData", l_obj);
      l_obj = {
        Action: "SetUser",
        UserId: l_UserID,
        UserData: l_DataObj.UserHeader["SpecialMessage"]["ObjReturn"],
      };
      io.to(gAllObj["User2Socket"][l_UserID]).emit("MetaData", l_obj);
      htmlFileCache.get("htmlTable", function (err, reply) {
        io.to(gAllObj["User2Socket"][l_UserID]).emit("NextHtml", reply);
        var sessionId = makeSesionid(20);
        if (!gAllObj["Socket2Session"]) gAllObj["Socket2Session"] = {};
        if (!gAllObj["User2Session"]) gAllObj["User2Session"] = {};
        gAllObj["Socket2Session"][socketId] = sessionId;
        gAllObj["User2Session"][l_UserID] = sessionId;
        // lưu session 12h
        ClientStore.set("session:" + sessionId, l_UserID, "EX", 3600 * 12);
        ClientStore.set(
          "session_UserData:" + sessionId,
          JSON.stringify(l_DataObj.UserHeader["SpecialMessage"]["ObjReturn"]),
          "EX",
          3600 * 12
        );
        io.to(socketId).emit("login_response", {
          success: true,
          message: "Login successful",
          sessionId: sessionId,
          username: l_UserID,
          UserData: l_DataObj.UserHeader["SpecialMessage"]["ObjReturn"],
        });

        //end trungnt fix login f5
        fnGetUserMetaAll(l_UserID);
      });
      return;
    } else {
      delete gAllObj["PendingLogin"][socketId];
      if (gAllObj["User2Socket"][l_UserID] === socketId) delete gAllObj["User2Socket"][l_UserID];
      if (gAllObj["Socket2User"][socketId] === l_UserID) delete gAllObj["Socket2User"][socketId];
      io.to(socketId).emit("login_response", {
        success: false,
        message: "Invalid credentials",
      });
    }
    if (gAllObj["User2Socket"].hasOwnProperty(l_UserID)) {
      //fnGetUserMenu(l_UserID);
      io.to(gAllObj["User2Socket"][l_UserID]).emit("LoginCheck", l_DataObj);
    }
  }
  //TuanBA~VNPT~RejectNormalLoginIfNotAdmin~20251114~END
  // HIEULD~20230602~Response LDAP~BEGIN
  if (channel == "SubLoginLdapCheck") {
    io.emit("LdapLoginCode", message);
  }
  // HIEULD~20230602~Response LDAP~END
  
  // NGUYENLT~ChangePassword~20230815~BEGIN
  if (channel == "SubChangePasswordResponse") {
	l_DataObj=JSON.parse(message);
	socketId = l_DataObj.socketId;
	io.to(socketId).emit("ChangePasswordResponse", message);
  }
  // NGUYENLT~ChangePassword~20230815~END  

  //LyNC~DataLineage~20251001~BEGIN
	if (channel === "pubsub_lineage_channel_out") {
		const l_DataObj = JSON.parse(message);
    const socketId = l_DataObj?.UserHeader?.SocketId;
    const errorMessage = l_DataObj?.error

    if (errorMessage != null && String(errorMessage).trim() !== '') {
      const payload = {
        error: true,
        errorMessage: String(errorMessage)
      };
      io.to(socketId).emit("DataLineage", payload);
      return;
    }

		const user = l_DataObj?.UserHeader?.User;
		const user2Socket = gAllObj?.["User2Socket"] || {};
		if (!Object.prototype.hasOwnProperty.call(user2Socket, user)) return;

		let dataJson = l_DataObj.LineageView;

		const cleanedData = dataJson.Data.map(obj =>
			Object.fromEntries(
				Object.entries(obj).map(([k, v]) => [
					k,
					typeof v === 'string' ? v.replace(/^<DEFAULT>\./, '') : v
				])
			)
		);

		const data_viz = {
			"FieldList": dataJson.FieldList,
			"Data": cleanedData
		};

		const res = {
			metadata: l_DataObj?.Data?.metadata ?? null,
			data: data_viz
		};

		io.to(socketId).emit("DataLineage", res);

		return;
	}
	//LyNC~DataLineage~20251001~END
	
	//TuanBA~VNPT~ReloadRoles~20251003~BEGIN
	if (channel === "RecacheRedisDone"){
		const l_DataObj = JSON.parse(message);    
			const user = l_DataObj.UserId;
			const socketId = l_DataObj.SocketId;
		fnSysLog("RecacheRedisDone~" + user);
		fnSysLog("RecacheRedisDone~" + socketId);
		io.to(socketId).emit("RecacheRedisDone", "OK");
	};
	//TuanBA~VNPT~ReloadRoles~20251003~END

  //===HaiTT~DynamicLOV~SubReloadDynamicLov~20260722~BEGIN ===
  if (channel === "SubReloadDynamicLov") {
    io.emit("NewDynamicLov", message);
    fnSysLog("SubReloadDynamicLov broadcast to all clients");
  }
  //===HaiTT~DynamicLOV~SubReloadDynamicLov~20260722~END ===
}

function fnWebPostHandlerAttachFile(req, res) {
  var hdrSid = (req.headers["x-socket-id"] || (req.query && req.query.SocketId) || "").toString().trim();
  if (hdrSid && !fnGetTrustedUser(hdrSid)) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  const busboy = new Busboy({ headers: req.headers, limits: { fileSize: 50 * 1024 * 1024, files: 5 } });

  busboy.on("field", function (fieldname, val) {
    gformData[fieldname] = val;
  });
  busboy.on("file", fnOnFileAttach);

  busboy.on("finish", function () {
    fnSysLog("Upload complete");
    res.json({ message: "upload successful" });
  });
  try {
    req.pipe(busboy);
  } catch (error) {
    fnSysLog("error**", error.stack);
    return res.status(500).json({ error: "Upload error" });
  }
}

function fnOnFileAttach(
  fieldname,
  file,
  filename,
  socketId,
  encoding,
  mimetype,
  user
) {
  var safeName = path.basename(String(filename || "attach.pdf")).replace(/[\r\n\0]/g, "_");
  fnSysLog("fieldname: " + fieldname + " file: " + safeName);
  const saveTo = path.join(gUploadDir, safeName);
  fnSysLog("Uploading: " + saveTo);
  try {
    fnSafeUnlink(saveTo);
    file.pipe(fs.createWriteStream(saveTo));
  } catch (e) {
    fnSysLog("Upload~error=" + e);
    return;
  }
  file.on("end", function () {
    try {
      fnSysLog("File [" + safeName + "] Finished");
      var sid = gformData["SocketId"] || socketId;
      var trustedUser = fnGetTrustedUser(sid);
      if (!trustedUser) {
        fnSafeUnlink(saveTo);
        fnSysLog("[SECURITY] /attachFilePDF rejected untrusted socket=" + sid);
        return;
      }
      fnUpdateMultipleFile(trustedUser, saveTo, safeName, sid);
      fnSysLog("Logging file =" + safeName + "~user=" + trustedUser + "~saveTo=" + saveTo);
    } catch (e) {
      fnSysLog("Upload.End~error=" + e);
      return;
    }
  });
}

function fnDownloadFile(req, res) {
  // NGUYENLT~SecureDownloadDocument~20260805~BEGIN
  var filename = req.query.filename || req.body.filename;
  if (!filename) {
    return res.status(400).json({ error: "Thiếu tham số filename." });
  }

  // Sanitize path để ngăn chặn Path Traversal
  var safeFilename = path.basename(filename);

  // Lấy SocketId từ request
  var l_SocketId = req.query.SocketId || req.body.SocketId;
  if (!l_SocketId) {
    return res.status(401).json({ error: "Phiên làm việc không hợp lệ (thiếu SocketId)." });
  }

  // Xác thực user qua Socket2User map
  var l_UserId = fnGetTrustedUser(l_SocketId); // not a socket whose password check failed / is pending
  if (!l_UserId) {
    fnSysLog("[SECURITY] /downloadDocument REJECTED: SocketId=" + l_SocketId + " not in Socket2User map.");
    return res.status(401).json({ error: "Phiên làm việc chưa được xác thực." });
  }

  // Kiểm tra quyền: Chỉ cho phép ADMIN
  ClientStore.get("GlobalUser~" + l_UserId, function(err, reply) {
    if (err || !reply) {
      return res.status(401).json({ error: "Không tìm thấy thông tin user." });
    }
    
    var userMeta;
    try { 
      userMeta = JSON.parse(reply); 
    } catch (e) { 
      return res.status(500).json({ error: "Lỗi hệ thống khi đọc dữ liệu." }); 
    }

    // if (userMeta.Role !== "ADMIN") {
    //   fnSysLog("[SECURITY] /downloadDocument BLOCKED: user=" + l_UserId + " is not ADMIN.");
    //   return res.status(403).json({ error: "Bạn không có quyền tải file tài liệu này (yêu cầu quyền ADMIN)." });
    // }

    // Nếu hợp lệ, cho phép tải xuống
    res.download("C:/gov_document/" + safeFilename);
  });
  // NGUYENLT~SecureDownloadDocument~20260805~END
}
function makeSesionid(length) {
  var bytes = Math.max(16, Math.ceil((Number(length) || 32) / 2));
  return crypto.randomBytes(bytes).toString("hex").slice(0, Math.max(32, Number(length) || 32));
}

//TuanBA~VNPT~SSO~20250723~BEGIN
const casClient = httpCasClient({
	cas: 2,
	casServerUrlPrefix: gCasServer,
	serverName: gServerName + ":" + gPort
});

async function casLogin (req, res) {
	try {
		if (!await casClient(req, res)) {
			return res.end();
		}
		const { principal, ticket } = req;
		if (!principal || !principal.user) {
			return res.status(401).send('Xác thực SSO không trả về thông tin tài khoản.');
		}
		fnSysLog('Login SSO OK user=' + principal.user);
		var l_username = String(principal.user).toLocaleUpperCase();
		req.session.username = l_username;

		var l_ott = crypto.randomBytes(32).toString('hex');
		var l_ottKey = 'sso_ott:' + l_ott;
		ClientStore.set(l_ottKey, l_username, 'EX', 120, function(err) {
			if (err) {
				fnSysLog('ERROR: Failed to store SSO OTT in Redis: ' + err);
				res.status(500).send('Lỗi xác thực SSO. Vui lòng thử lại.');
				return;
			}
			fnSysLog('SSO OTT created for user=' + l_username);
			res.cookie('sso_ott', l_ott, { maxAge: 120000, httpOnly: false });
			res.clearCookie('usernameCAS');
			res.redirect('/');
		});
	} catch (err) {
		fnSysLog('ERROR: casLogin exception: ' + (err && err.message));
		if (!res.headersSent) res.status(502).send('Không kết nối được cổng xác thực VNPT SSO. Vui lòng thử lại.');
	}
}

app.get('/getSessionData', function(req, res) {
  if (!req.session || !req.session.username) {    
      return res.status(401).send("Unauthorized");
  }
  res.send('Username: ' + req.session.username);
});

function fnLogout (req, res) {
  // No fnUserSocketDel(req.query.username, ...) here: an unauthenticated GET /logout?username=X dropped the live
  // session of any user X (a link or <img> was enough). The client's own socket is cleaned by the owner-checked
  // "user_logout" event and by the disconnect that follows this navigation.
  res.cookie('st', "", { maxAge: 900000, httpOnly: false });
	res.statusCode = 302;
	//res.send();
  if (!req.session) {
    return res.redirect('/');
  }
  req.session.destroy();
  if (gPort == "80"){
    return res.redirect(gCasServer + "/logout?service=" + encodeURIComponent(gServerName));
  }else{
    return res.redirect(gCasServer + "/logout?service=" + encodeURIComponent(gServerName + ":" + gPort));
  }  
}

app.get('/loginSSO', casLogin);

app.get('/logout', fnLogout);
//TuanBA~VNPT~SSO~20250723~END

app.get("/downloadDocument", fnDownloadFile);
app.post("/downloadPDF", fnDownloadFile);
sub.on("message", fnRedisSubHandler);

io.on("connection", fnSocketHandler);

app.get("/", fnWebGetHandler);

app.post("/upload2", fnWebPostHandler);

app.post("/attachFilePDF", fnWebPostHandlerAttachFile);

// Storage cho upload dữ liệu CSV/Excel (C:/UPLOAD)
const storageData = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, "C:/UPLOAD/");
  },
  filename: (req, file, cb) => {
    const safeName = path.basename(String(file.originalname || "upload.dat")).replace(/[\r\n\0]/g, "_");
    cb(null, safeName);
  },
});

// Storage cho upload tài liệu hướng dẫn (C:/gov_document)
const storageDoc = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, "C:/gov_document/");
  },
  filename: (req, file, cb) => {
    const safeName = path.basename(String(file.originalname || "doc.pdf")).replace(/[\r\n\0]/g, "_");
    cb(null, safeName);
  },
});

const upload     = multer({ storage: storageData, limits: { fileSize: 50 * 1024 * 1024 } });
const uploadDoc  = multer({ storage: storageDoc, limits: { fileSize: 50 * 1024 * 1024 } });
// Route xử lý upload
app.post("/upload", upload.single("file"), (req, res) => {
  // NGUYENLT~ServerSidePermissionValidator~20260804~BEGIN
  // Bước 1: Xác thực SocketId - dùng fnGetTrustedUser để chặn socket PendingLogin
  var l_UploadSocketId = req.body && req.body.SocketId;
  var l_UploadTable    = req.body && req.body.table;
  var l_TrustedUploadUser = fnGetTrustedUser(l_UploadSocketId);
  if (!l_TrustedUploadUser) {
    if (req.file) fnSafeUnlink(req.file.path);
    fnSysLog("[SECURITY] /upload REJECTED: SocketId=" + l_UploadSocketId + " not authenticated.");
    return res.status(401).json({ error: "Unauthorized: Socket chưa được xác thực. Vui lòng đăng nhập lại." });
  }
  // Bước 2: Kiểm tra quyền UPLOAD cho user đã xác thực
  permissionValidator.fnCheckActionPermission(
    l_TrustedUploadUser, l_UploadTable, "UPLOAD", ClientStore,
    function(perm_result) {
      if (!perm_result.allowed) {
        if (req.file) fnSafeUnlink(req.file.path);
        fnSysLog("[SECURITY] /upload BLOCKED: user=" + l_TrustedUploadUser
          + " table=" + l_UploadTable + " reason=" + perm_result.reason);
        return res.status(403).json({ error: "Forbidden: " + perm_result.reason });
      }
      // Ghi đè user bằng trusted user từ server, không tin body.user từ client
      req.body.user = l_TrustedUploadUser;
      handleUpload(req, res, io, pub);
    }
  );
  // NGUYENLT~ServerSidePermissionValidator~20260804~END
});

// NGUYENLT~20260414~Decouple Document Upload Logic
app.post("/uploadDoc", uploadDoc.single("file"), (req, res) => {
  // NGUYENLT~ServerSidePermissionValidator~20260804~BEGIN
  var l_DocSocketId = req.body && req.body.SocketId;
  var l_TrustedDocUser = fnGetTrustedUser(l_DocSocketId);
  if (!l_TrustedDocUser) {
    if (req.file) fnSafeUnlink(req.file.path);
    fnSysLog("[SECURITY] /uploadDoc REJECTED: SocketId=" + l_DocSocketId + " not authenticated.");
    return res.status(401).json({ error: "Unauthorized: Socket chưa được xác thực." });
  }
  // NGUYENLT~ServerSidePermissionValidator~20260804~END

  if (!req.file) {
    return res.status(400).send("No file uploaded.");
  }
  const { SocketId } = req.body;
  const fileName = req.file.filename;

  if (SocketId) {
    io.to(SocketId).emit("SocketFrUploadDoc", JSON.stringify({
      UserHeader: {
        MyAction: "UPLOAD_DOC",
        SpecialMessage: {
          FileName: "C:/gov_document/" + fileName
        }
      }
    }));
  }

  res.status(200).json({ message: "Upload document successful", fileName: fileName });
});

// NGUYENLT~20260623~Upload Dataset to Lake
app.post("/uploadDataset", upload.single("file"), (req, res) => {
  // NGUYENLT~ServerSidePermissionValidator~20260804~BEGIN
  var l_DsSocketId = req.body && req.body.SocketId;
  var l_TrustedDsUser = fnGetTrustedUser(l_DsSocketId);
  if (!l_TrustedDsUser) {
    if (req.file) fnSafeUnlink(req.file.path);
    fnSysLog("[SECURITY] /uploadDataset REJECTED: SocketId=" + l_DsSocketId + " not authenticated.");
    return res.status(401).json({ error: "Unauthorized: Socket chưa được xác thực." });
  }
  // NGUYENLT~ServerSidePermissionValidator~20260804~END

  if (!req.file) {
    return res.status(400).send("No file uploaded.");
  }
  const { SocketId, DatasetName, DatasetDesc } = req.body;
  const user = l_TrustedDsUser;
  const fileName = req.file.filename;

  if (SocketId) {
    const l_JsonUser = {
      User: user,
      SocketChannel: "SocketFrUploadSum",
      MyAction: "UPLOAD",
      SpecialMission: "InferMetadata",
      SpecialMessage: {
        FileName: "C:/UPLOAD/" + fileName,
        DatasetName: DatasetName,
        DatasetDesc: DatasetDesc
      },
      SocketId: SocketId,
    };

    const l_JsonFinal = {
      UserHeader: l_JsonUser,
      Data: {
        UserData: l_JsonUser,
        ActionArray: [{}],
      },
    };
    
    pub.publish("SubToDB", JSON.stringify(l_JsonFinal));
  }

  res.status(200).json({ message: "Upload dataset successful, metadata inference started", fileName: fileName });
});

http.listen(gPort, function () {
  fnSysLog("listening on *:" + gPort);
});

//TuanBA~VNPT~ReloadRoles~20251003~BEGIN
//fnGetAllRoles("HOANGTH2");
//fnGetAllRoles("%");
fnReCacheRedis("%");// HaiTT change 20260722
//TuanBA~VNPT~ReloadRoles~20251003~END
fnClearStaleRecordLocks(); // 20261120

//PHUCDQ~AddDatabaseExplorerFunction~20260128~BEGIN
// call get all table info
fnGetAllTableInfo("%");
//PHUCDQ~AddDatabaseExplorerFunction~20260128~END

//Sonvh~FilterTableByScope~20260706~BEGIN
fnGetPermTables();
setInterval(fnGetPermTables,  5 * 60 * 1000);
//Sonvh~FilterTableByScope~20260706~END

fnGetAllKeyJoin("%")

process.on("uncaughtException", (err) => {
  console.error("Uncaught Exception:", err);
  logger.log("Uncaught Exception:" + err.stack);
});
process.on("unhandledRejection", (reason, promise) => {
  console.error("Unhandled Rejection:", reason);
  logger.log("Unhandled Rejection:" + reason);
});
