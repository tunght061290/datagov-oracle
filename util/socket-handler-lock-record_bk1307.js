

//   socket.on("disconnect", () => {
//     for (const [recordId, lockerId] of Object.entries(recordLocks)) {
//       if (lockerId === socket.id) {
//         delete recordLocks[recordId];
//         io.emit("record_unlocked", { recordId });
//       }
//     }
//   });


fnSocketOnReloadCacheHtml = function (data) {
    var fs = require('fs');
    try {
        data = fs.readFile(__dirname + '/public/html/' + gFileTable, { encoding: 'utf8', flag: 'r' },
            function (err, data) {
                if (err)
                    console.log(err);
                else
                    ClientStore.set("htmlTable", data);
            });

    } catch (err) {
        console.log(err);
        // fnSysLog(err);
    }
    try {
        data = fs.readFile(__dirname + '/public/html/' + gFileLogin, { encoding: 'utf8', flag: 'r' },
            function (err, data) {
                if (err)
                    console.log(err);
                else
                    ClientStore.set("htmlLogin", data);
            });

    } catch (err) {
        fnSysLog(err);
    }

}



function handleSocket(io, socket, ClientStore, gAllObj, logger) {
    var client = ClientStore;

    socket.on("get_all_locks", function () {
        sendAllKeyLock(client, io);
    });

    socket.on("lock_record", function (recordId) {
        const lockKey = "record_lock:" + recordId;

        client.get(lockKey, function (err, exists) {
            if (exists) {
                sendAllKeyLock(client, io);

                // socket.emit("lock_failed", { recordId: recordId, lockedBy: exists });
            } else {
                client.set(lockKey, socket.id, 'EX', 3600 * 2);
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
    socket.on('reloadCacheHtmlTable', fnSocketOnReloadCacheHtml);
    // Handle reconnect with sessionId trungnt4 fix lỗi login f5
    socket.on('restore_session', function (data) {

        var sessionId = data.sessionId;
        var userId;

        ClientStore.get("session:" + sessionId, function (err, result) {
            if (err) {
                logger.log("~~~~get session error=" + err);
            }

            userId = result;

            if (userId) {
                ClientStore.get("session_UserData:" + sessionId, function (errD, UserData) {
                    logger.log("~~~~get session_UserData error=" + errD);
                    socket.emit('session_restored', { success: true, userId: userId });
                    io.emit('UpdateUserlist', gAllObj["User2Socket"]);

                    var l_obj = {
                        "Action": "SetMode",
                        "UserId": userId,
                        "Mode": "table"
                    };
                    socket.emit('MetaData', l_obj);

                    var UserData_Parse = {};
                    try {
                        UserData_Parse = JSON.parse(UserData);
                    } catch (err) {
                        console.error('Lỗi parse JSON:', err);
                        logger.log('Lỗi parse JSON:' + err.toString());
                        ClientStore.get("GlobalUser~" + userId, function (err, value) {
                            if (err) {
                                console.error("Lỗi khi get", err);
                            } else {
                                console.log(JSON.parse(value).Role);
                                var Role = JSON.parse(value).Role;
                                UserData_Parse = { "User": userId, "name": null, "role": Role };
                            }
                        });
                    }
                    l_obj = { "Action": "SetUser", "UserId": userId, "UserData": UserData_Parse };



                    socket.emit('MetaData', l_obj);

                    ClientStore.get("htmlTable", function (err, reply) {
                        socket.emit('NextHtml', reply);
                    });

                    var pUser = userId;

                    ClientStore.get("GlobalUser~" + pUser, function (err, reply) {
                        if (err) {
                            logger.log("~~~~get GlobalUser error=" + err);
                        }

                        var l_DataObj = JSON.parse(reply);
                        var l_Role = null;

                        if (l_DataObj) {
                            if (l_DataObj["Role"]) {
                                l_Role = l_DataObj["Role"];
                            }
                        }

                        if (!l_Role) {
                            l_Role = 'VNPT_PARAM';
                        }

                        ClientStore.get("GlobalRole~" + l_Role, function (err, reply) {
                            logger.log("~~~~get GlobalRole error=" + err);
                            socket.emit('NewUserMeta', reply);
                            io.to(gAllObj["User2Socket"][pUser]).emit('NewUserMeta', reply);
                        });
                    });
                });
            } else {
                socket.emit('session_restored', { success: false });
            }
        });
    });

}
function sendAllKeyLock(client, io) {
    client.keys("record_lock:*", function (err, keys) {
        if (err || !keys || keys.length === 0) {
            io.emit("all_locks", []);
            return;
        }

        var result = [];
        var pending = keys.length;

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
module.exports = {
    handleSocket: handleSocket,
    sendAllKeyLock: handleSocket,
    unlockRecord: unlockRecord
}