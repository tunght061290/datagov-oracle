function fnSocketOnReloadCacheHtml(ClientStore) {
  var fs = require("fs");
  const path = require("path");
  const currentDir = __dirname;
  const parentDir = path.dirname(currentDir);
  var gParams = require("./../MainParams.js");
  var gFileLogin = gParams.HtmlLogin;
  var gFileTable = gParams.HtmlTable;
  try {
    data = fs.readFile(
      parentDir + "/public/html/" + gFileTable,
      { encoding: "utf8", flag: "r" },
      function (err, data) {
        if (err) console.log(err);
        else ClientStore.set("htmlTable", data);
      }
    );
  } catch (err) {
    console.log(err);
    // fnSysLog(err);
  }
  try {
    data = fs.readFile(
      parentDir + "/public/html/" + gFileLogin,
      { encoding: "utf8", flag: "r" },
      function (err, data) {
        if (err) console.log(err);
        else ClientStore.set("htmlLogin", data);
      }
    );
  } catch (err) {
    fnSysLog(err);
  }
}

function handleSocket(io, socket, ClientStore, gAllObj, logger, pub) {
  let client = ClientStore;
  function trustedUser() {
    if (gAllObj && gAllObj["PendingLogin"] && gAllObj["PendingLogin"][socket.id]) return null;
    return (gAllObj && gAllObj["Socket2User"] && gAllObj["Socket2User"][socket.id]) || null;
  }
  function safeOnlineUsers() {
    var out = {};
    var m = (gAllObj && gAllObj["User2Socket"]) || {};
    Object.keys(m).forEach(function (u) { out[u] = 1; });
    return out;
  }
  socket.on("get_all_locks", function () {
    if (!trustedUser()) return;
    sendAllKeyLock(client, io);
  });
  socket.on("lock_record", function (recordId) {
    if (!trustedUser()) return;
    var rid = String(recordId == null ? "" : recordId).trim();
    if (!rid || rid.length > 128 || /[\s*]/.test(rid)) return;
    const lockKey = "record_lock:" + rid;
    client.get(lockKey, function (err, exists) {
      if (exists) {
        sendAllKeyLock(client, io);
      } else {
        client.set(lockKey, socket.id, "EX", 3600 * 2);
        sendAllKeyLock(client, io);
      }
    });
  });

  // socket.on("unlock_record", function (recordId) {
  // // khong dung
  //   const lockKey = "record_lock:" + recordId;

  //   client.get(lockKey, function (err, lockerId) {
  //     if (lockerId === socket.id) {
  //       client.del(lockKey, function (errDel) {
  //         if (!errDel) {
  //           io.emit("record_unlocked", { recordId: recordId });
  //         }
  //       });
  //     }
  //   });
  // });

  // socket.on("disconnect", function () {
  //   client.keys("record_lock:*", function (err, keys) {
  //     if (err || !keys || keys.length === 0) return;

  //     keys.forEach(function (key) {
  //       client.get(key, function (errGet, lockerId) {
  //         if (lockerId === socket.id) {
  //           client.del(key, function (errDel) {
  //             const recordId = key.split(":")[1];
  //             io.emit("record_unlocked", { recordId: recordId });
  //           });
  //         }
  //       });
  //     });
  //   });
  // });

  //trungnt4 : thêm reload cache html table file
  socket.on("reloadCacheHtmlTable", function (data) {
    var u = trustedUser();
    if (!u) return;
    ClientStore.get("GlobalUser~" + u, function (err, reply) {
      if (err || !reply) return;
      try {
        var meta = JSON.parse(reply);
        if (meta.Role === "ADMIN" || meta.Role === "VNPT_ADMIN") fnSocketOnReloadCacheHtml(ClientStore);
      } catch (e) {}
    });
  });
  // Handle reconnect with sessionId trungnt4 fix lỗi login f5
  socket.on("restore_session", async (payload) => {
    var sessionId = payload && typeof payload.sessionId === "string" ? payload.sessionId.trim() : "";
    if (!sessionId || sessionId.length > 128) return;
    var userId;
    ClientStore.get(`session:${sessionId}`, function (err, result) {
      if (err) {
        logger.log("~~~~get session error=" + err);
      }
      userId = result;
      if (userId) {
        // NGUYENLT~PreventSessionRestoreIfActive~20260602~BEGIN
        if (gAllObj["User2Socket"] && gAllObj["User2Socket"].hasOwnProperty(userId)) {
          var l_ActiveSession = gAllObj["User2Session"] ? gAllObj["User2Session"][userId] : null;
          if (l_ActiveSession && l_ActiveSession !== sessionId) {
            logger.log("restore_session rejected: user " + userId + " already active on session " + l_ActiveSession);
            var l_DataObj = {
              UserHeader: {
                User: userId,
                SpecialMessage: {
                  CheckReturn: 2,
                  IsRestore: true
                }
              }
            };
            socket.emit("LoginCheck", l_DataObj);
            // Optionally delete invalid session keys to force clean state
            ClientStore.del(`session:${sessionId}`);
            ClientStore.del(`session_UserData:${sessionId}`);
            return;
          }
        }
        // NGUYENLT~PreventSessionRestoreIfActive~20260602~END

        ClientStore.get(
          `session_UserData:${sessionId}`,
          function (errD, UserData) {
            logger.log("~~~~get session_UserData error=" + errD);
            gAllObj["Socket2User"][socket.id] = userId;
            gAllObj["User2Socket"][userId] = socket.id;
            if (!gAllObj["Socket2Session"]) gAllObj["Socket2Session"] = {};
            if (!gAllObj["User2Session"]) gAllObj["User2Session"] = {};
            gAllObj["Socket2Session"][socket.id] = sessionId;
            gAllObj["User2Session"][userId] = sessionId;
            ClientStore.set("Socket2User", JSON.stringify(gAllObj["Socket2User"]));
            ClientStore.set("User2Socket", JSON.stringify(gAllObj["User2Socket"]));

            socket.emit("session_restored", { success: true, userId: userId });
            io.emit("UpdateUserlist", safeOnlineUsers());
            var l_obj = { Action: "SetMode", UserId: userId, Mode: "table" };
            socket.emit("MetaData", l_obj);
            var UserData_Parse = {};
            try {
              UserData_Parse = UserData ? JSON.parse(UserData) : {};
            } catch (err) {
              console.error("Lỗi parse JSON:", err);
              logger.log("Lỗi parse JSON:" + err.toString());
              UserData_Parse = { User: userId };
            }
            l_obj = {
              Action: "SetUser",
              UserId: userId,
              UserData: UserData_Parse,
            };

            socket.emit("MetaData", l_obj);
            // 20261120: same source as a fresh login (the file on disk), not the startup copy in Redis.
            // The menus below are loaded only after NextHtml is sent: NextHtml replaces the whole page body,
            // so menus that arrived first would be wiped (empty sidebar after F5).
            var pUser = userId;
            require("./htmlFileCache").get("htmlTable", function (errHtml, html) {
              socket.emit("NextHtml", html);
              ClientStore.get("GlobalUser~" + pUser, fnRestoreUserMeta);
            });
            function fnRestoreUserMeta(err, reply) {
              if (err) {
                logger.log("~~~~get GlobalUser error=" + err);
              }
              l_DataObj = JSON.parse(reply);
              var l_Role = null;
              if (l_DataObj) {
                if (l_DataObj["Role"]) {
                  l_Role = l_DataObj["Role"];
                }
              }
              if (!l_Role) {
                l_Role = "VNPT_PARAM";
              }
			  
			  //PHUCDQ~AddDatabaseExplorerFunction~20260128~BEGIN
              // Call get all table info in ClientStore
              fnGetAllTableInfoInClientStore(ClientStore, io, gAllObj, socket, pUser, pub);
              //PHUCDQ~AddDatabaseExplorerFunction~20260128~END
              fnGetAllKeyJoinERDInClientStore(ClientStore, io, gAllObj,socket, pUser);
			  
              ClientStore.get("GlobalRole~" + l_Role, function (err, reply) {
                logger.log("~~~~get GlobalRole error=" + err);
                socket.emit("NewUserMeta", reply);
              });
            }
          }
        );
      } else {
        socket.emit("session_restored", { success: false });
      }
    });
  });
  //end trungnt4 fix
}
function sendAllKeyLock(client, io) {
  client.keys("record_lock:*", function (err, keys) {
    if (err || !keys || keys.length === 0) {
      io.emit("all_locks", []);
      return;
    }

    let result = [];
    let pending = keys.length;

    keys.forEach(function (key, index) {
      client.get(key, function (errGet, value) {
        const recordId = key.split(":")[1];
        result.push({ recordId: recordId, lockedBy: value });

        pending--;
        if (pending === 0) {
          io.emit("all_locks", result);
        }
      });
    });
  });
}
function unlockRecord(client, recordId) {
  const lockKey = "record_lock:" + recordId;

  client.get(lockKey, function (err, lockerId) {
    client.del(lockKey, function (errDel) {
      // if (!errDel) {
      //     io.emit("record_unlocked", { recordId: recordId });
      // }
    });
  });
}

//PHUCDQ~AddDatabaseExplorerFunction~20260128~BEGIN
// Get all table info in ClientStore
function fnGetAllTableInfoInClientStore(ClientStore, io, gAllObj, socket, pUser, pub) {
  //Sonvh~FilterTableByScope~20260706~BEGIN
  var scopeKey = "UserScope_" + (pUser || "").toLowerCase();
  ClientStore.get(scopeKey, function(err, cachedScope) {
    if (cachedScope !== null && cachedScope !== undefined) {
      fnEmitFilteredTableInfoLocal(ClientStore, socket, cachedScope);
    } else if (pub) {
      // Scope chưa cache → query DB, kết quả trả về qua SubFrJava → index.js emit
      var safeUser = (pUser || "").toLowerCase().replace(/[^a-z0-9_.@-]/g, "");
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
    } else {
      ClientStore.get("AllTableInfo", function(err2, reply) {
        socket.emit("AllTableInfo", reply);
      });
    }
  });
  //Sonvh~FilterTableByScope~20260706~END
}

function fnEmitFilteredTableInfoLocal(ClientStore, socket, userScope) {
  //Sonvh~FilterTableByScope~20260706~BEGIN
  var scope = (userScope || "TD").toUpperCase();
  if (!scope || scope === "TD") {
    ClientStore.get("AllTableInfo", function(err, reply) {
      socket.emit("AllTableInfo", reply);
    });
    return;
  }
  ClientStore.get("AllTableInfo", function(err, allReply) {
    ClientStore.get("PermTables", function(err2, permReply) {
      if (!allReply) return;
      if (!permReply) { socket.emit("AllTableInfo", JSON.stringify([])); return; }
      var allTables = JSON.parse(allReply);
      var permMap   = JSON.parse(permReply);
      var permList  = permMap[scope] || [];
      if (permList.length === 0) { socket.emit("AllTableInfo", JSON.stringify([])); return; }
      var permSet  = new Set(permList.map(function(t){ return t.toUpperCase(); }));
      var filtered = allTables.filter(function(t){ return permSet.has((t.name || "").toUpperCase()); });
      socket.emit("AllTableInfo", JSON.stringify(filtered));
    });
  });
  //Sonvh~FilterTableByScope~20260706~END
}
//PHUCDQ~AddDatabaseExplorerFunction~20260128~END
function fnGetAllKeyJoinERDInClientStore(ClientStore, io,gAllObj, socket, pUser){
  ClientStore.get("AllKeyJoinERD", function (err, reply) {
    console.log("GetAllKeyJoinERDInClientStore: After Parse reply in socket-handler-lock-record.js");
    socket.emit("AllKeyJoinERD", reply);
  })
}

module.exports = {
  handleSocket,
  sendAllKeyLock,
  unlockRecord,
};
