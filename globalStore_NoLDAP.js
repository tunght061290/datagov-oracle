
var fs = require('fs')
var express = require("express");
var app = require('express')();
// NGUYENLT~Hash Password~BEGIN
const bcrypt = require('bcrypt'); 
// NGUYENLT~Hash Password~END

// 20261120: ioredis wrapper (was node-redis v3): logs errors, reconnects and re-subscribes, never crashes the
// process on a dropped connection; host/port from DG_REDIS_HOST / DG_REDIS_PORT (default 127.0.0.1:6379).
var redis=require("./util/redisClient");
var ClientStore = redis.createClient({ name: "globalstore-store" });
var sub = redis.createClient({ name: "globalstore-sub" });
var pub = redis.createClient({ name: "globalstore-pub" });

sub.subscribe('SubFrSpecial');
sub.subscribe('SubCheckUser');
//TuanBA~VNPT~SSO~20250723~BEGIN
sub.subscribe('SubCheckUserCAS');
//TuanBA~VNPT~SSO~20250723~END
sub.subscribe('SubGetPwd');
//TuanBA~VNPT~ReloadRoles~20251003~BEGIN
sub.subscribe('SubReloadRoles');
//TuanBA~VNPT~ReloadRoles~20251003~END
// NGUYENLT~Change Password~BEGIN
sub.subscribe('SubChangePassword');	
// NGUYENLT~Change Password~END


function fnSysLog(message) {
    var error001 = new Error();
    var frame = error001.stack.split("\n")[2]; 
    var lineNumber = frame.split(":").reverse()[1];
    var functionName = frame.split(" ")[5];
    console.log(Date.now()+"~"+functionName + ":" + lineNumber + " " + message);
}


var gParams = require("./MainParams.js");
var gPort=gParams.Port;
var gFileLogin =gParams.HtmlLogin;
var gFileTable =gParams.HtmlTable;
var gFileDashboard =gParams.HtmlDashboard;
var gFileMessage =gParams.HtmlMessage;


app.use("/css",  express.static(__dirname + '/public/css'));
app.use("/js", express.static(__dirname + '/public/js'));
app.use("/img",  express.static(__dirname + '/public/img'));
app.use("/fonts",  express.static(__dirname + '/public/fonts'));
app.use("/html",  express.static(__dirname + '/public/html'));




function fnCachingHtmls()
{

	fnSysLog('Running');

	fnSysLog('Start');
	
	fnSysLog('done fs');
	try {
	   data = fs.readFile(__dirname + '/public/html/'+gFileLogin, {encoding:'utf8',flag:'r'},
	   	function (err,data)
	   	{
	   		if (err)
	   			fnSysLog(err);	
	   		else
	   			ClientStore.set("htmlLogin",data);
	   		fnSysLog('done Login');
	   	});
	} catch (err) {
	  fnSysLog(err);
	}
	
	
	try {
	   data = fs.readFile(__dirname + '/public/html/'+gFileTable, {encoding:'utf8',flag:'r'},
	   	function (err,data)
	   	{
	   		if (err)
	   			fnSysLog(err);	
	   		else
	   			ClientStore.set("htmlTable",data);
	   		fnSysLog('done Table');
	   	});
	  
	} catch (err) {
	  fnSysLog(err);
	}
	
	try {
	   data = fs.readFile(__dirname + '/public/html/'+gFileDashboard,  {encoding:'utf8',flag:'r'},
	   	function (err,data)
	   	{
	   		if (err)
	   			fnSysLog(err);	
	   		else
	   			ClientStore.set("htmlDashboard",data);
	   		fnSysLog('done Dashboard');
	   	});
	   
	} catch (err) {
	  fnSysLog(err);
	}
	
	try {
	   data = fs.readFile(__dirname + '/public/html/'+gFileMessage,  {encoding:'utf8',flag:'r'},
	   	function (err,data)
	   	{
	   		if (err)
	   			fnSysLog(err);	
	   		else
	   			ClientStore.set("htmlMessage",data);
	   		fnSysLog('done Message');
	   	});
	   
	} catch (err) {
	  fnSysLog(err);
	}	
	
	
	fnSysLog('done Caching');

}



var SAFE_USER_RE = /^[A-Za-z0-9_.@%\-]{1,64}$/;
function fnGetUserList(pUser)
{
	var rawUser = String((pUser && pUser.User) || "").trim();
	if (!SAFE_USER_RE.test(rawUser)) {
		fnSysLog("[SECURITY] fnGetUserList rejected unsafe User=" + rawUser.slice(0, 40));
		return;
	}
	var l_JsonAction=
				        {
				            "Select":"SELECT cast(a.rowid as varchar2(100)) myrowid,a.* FROM SECTB_USER_DEF A ",
				            "Where":" WHERE USER_STATUS = 'Enable' AND USER_CODE like '"+rawUser+"' ",
				            "GroupBy":" ",
				            "Having":" ",
				            "OrderBy":" ORDER BY a.USER_CODE",
				            "Paging":" "
				        };	
	var l_JsonUser=pUser;

  	var l_JsonFinal=        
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
    pub.publish("SubToDB", JSON.stringify(l_JsonFinal));  
}

function fnGetUserEditor(pUser)
{
	var rawUser = String((pUser && pUser.User) || "").trim();
	if (!SAFE_USER_RE.test(rawUser)) {
		fnSysLog("[SECURITY] fnGetUserEditor rejected unsafe User=" + rawUser.slice(0, 40));
		return;
	}
	var l_JsonAction=
				        {
				            "Select":"SELECT cast(a.rowid as varchar2(100)) myrowid,a.* FROM vw_EDITORSQL A ",
				            "Where":" WHERE USER_CODE like '"+rawUser+"' ",
				            "GroupBy":" ",
				            "Having":" ",
				            "OrderBy":" ORDER BY a.USER_CODE",
				            "Paging":" "
				        };	
	var l_JsonUser=pUser;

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
	  fnSysLog("23/11 pub -------------- " +JSON.stringify(l_JsonFinal));
    pub.publish("SubToDB", JSON.stringify(l_JsonFinal));  
}

function fnRedisSubHandler(channel, message) {
  fnSysLog("Message= " + message.length + " on channel " + channel + " arrived!");
  if (channel=="SubFrSpecial")
  {	

	  		fnSysLog("Before Parse Message");	
			  const dataRegex = /"Data":\s*}/;
			  //fnSysLog("-------------------message: " + JSON.stringify(message)); 
			  if (dataRegex.test(message)) {
				//xpupdate fix lỗi json trả về Data null thêm 
				message = message.replace(dataRegex, '"Data":{} }');
			}	
	  		l_DataObj=JSON.parse(message);
	  		fnSysLog("After Parse Message");
	  		
	  		l_UserID=l_DataObj.UserHeader["User"];
	  		l_UserID=l_UserID.trim();
	  		l_SpecialMission=l_DataObj.UserHeader["SpecialMission"];
	  		l_SpecialMessage=l_DataObj.UserHeader["SpecialMessage"];
			l_SocketChannel=l_DataObj.UserHeader["SocketChannel"];
			//fnSysLog("l_DataObj.UserHeader="+JSON.stringify(l_DataObj.UserHeader));  	
		// 	fnGetUserEditor	({
		// 		"User":l_UserID,
		// 		"TableName":"VW_EDITORSQL",
		// 		"SocketChannel":"Data",
		// 		"MyAction":"SELECT",
		// 		"SpecialMission":"UserEditor",
		// 		"SpecialMessage":{}
		// });
		
		if (l_SpecialMission=="UserList")
		{
			fnSubHandlerUserList(channel,message);	
		}
		//PHUCDQ~AddDatabaseExplorerFunction~20260128~BEGIN
		// handle set redis all table info
		else if (l_SpecialMission == "GetAllTableInfo"){
			fnSubHandlerAllTableInfo(channel, message)
		}
		//PHUCDQ~AddDatabaseExplorerFunction~20260128~END		
		else if (l_SpecialMission == "GetAllKeyJoin") {
			fnSubHandlerAllKeyJoin(channel, message);
		}
		//Sonvh~FilterTableByScope~20260706~BEGIN
		else if (l_SpecialMission == "GetPermTables") {
			fnSubHandlerPermTables(channel, message);
		}
		else if (l_SpecialMission == "GetUserScope") {
			fnSubHandlerUserScope(channel, message);
		}
		//Sonvh~FilterTableByScope~20260706~END
		// else if(l_SpecialMission=="UserEditor"){
			
		// }	
		else 
		{
			pub.publish("SubFrJava",message);    
		}

  		
	}
	if (channel=="SubCheckUser")
	{
  		fnSubHandlerCheckUser(channel,message);
	}
	//TuanBA~VNPT~SSO~20250723~BEGIN
	if (channel=="SubCheckUserCAS")
	{
  		fnSubHandlerCheckUserCAS(channel,message);
	}
	//TuanBA~VNPT~SSO~20250723~END
	//TuanBA~VNPT~ReloadRoles~20251003~BEGIN
	if (channel=="SubReloadRoles")
	{
		fnReloadRoles(message);	
	}
	//TuanBA~VNPT~ReloadRoles~20251003~END
//   if (channel=="SubEditorUser")
// 	{
// 			fnSubEditorUser(channel,message);
// 	}

	// NGUYENLT~Change Password~BEGIN
	  if (channel=="SubChangePassword") {
			fnSubChangePassword(message);
	  }
	// NGUYENLT~Change Password~END
  
  
}
// NGUYENLT~Change Password~BEGIN
function fnSubChangePassword(message) {
	console.log("Processing Change Password Request");
	let l_DataObj = JSON.parse(message);
	let l_UserID = l_DataObj.userId;
	let l_OldPass = l_DataObj.oldPass;
	let l_NewPass = l_DataObj.newPass;
	let l_SocketId = l_DataObj.socketId;
	
	ClientStore.get("UserList", function(err, reply) {
		let l_RedisObj = JSON.parse(reply);
		if (l_RedisObj.hasOwnProperty(l_UserID)) {
			let l_UserObj = l_RedisObj[l_UserID];
			// NGUYENLT~Hash Password~BEGIN
			if (!bcrypt.compareSync(l_OldPass, l_UserObj.Pwd)) {
				// Mật khẩu cũ không đúng
				pub.publish("SubChangePasswordResponse", JSON.stringify({
					"status": "Failure",
					"userId": l_UserID,
					"socketId": l_SocketId
				}));
			} else {
				// True password, change to new password in Redis
				let hashedNewPass = bcrypt.hashSync(l_NewPass, 10);
				l_UserObj.Pwd = hashedNewPass;
				l_RedisObj[l_UserID] = l_UserObj;
				ClientStore.set("UserList", JSON.stringify(l_RedisObj), function() {
					pub.publish("SubChangePasswordResponse", JSON.stringify({
						"status": "Success",
						"userId": l_UserID,
						"socketId": l_SocketId
					}));
				});
				pub.publish("SubUpdatePwdInDB", JSON.stringify({
					"userId": l_UserID,
					"newPass": l_NewPass,
					"socketId": l_SocketId
				}));
				console.log("Password changed successfully for user " + l_UserID);
			}
			// NGUYENLT~Hash Password~END
		} else {
			// Người dùng không tồn tại
			pub.publish("SubChangePasswordResponse", JSON.stringify({
				"status": "Failure",
				"userId": l_UserID,
				"socketId": l_SocketId
			}));
		}
	});
}
// NGUYENLT~Change Password~END

function fnJsonArray2Obj(pArr)
{
	l_return={};
	l_obj={};
	l_FieldArr=pArr[0].FieldList;
	l_DataArr=pArr[0].Data;
	l_UserTemp="";
	for (i=0;i<l_DataArr.length;i++)
	{
		for (var j in l_DataArr[i])
		{
			if (l_FieldArr[j].FieldName=="USER_CODE")
			{	
				l_obj[l_DataArr[i][j]]={"User":l_DataArr[i][j]};
				l_UserTemp=l_DataArr[i][j];
			}
			if (l_FieldArr[j].FieldName=="USER_PASSWORD")
			{
				l_obj[l_UserTemp]["Pwd"]=l_DataArr[i][j];
			}
			if (l_FieldArr[j].FieldName=="USER_DESC")
			{
				l_obj[l_UserTemp]["Name"]=l_DataArr[i][j];
			}
			if (l_FieldArr[j].FieldName=="ROLE_CODE")
			{
				l_obj[l_UserTemp]["Role"]=l_DataArr[i][j];
			}									
		}
			
	}
	return l_obj;
}
function fnSubHandlerUserList(channel,message)
{
  	fnSysLog("Before Parse Message");	
  	l_DataObj=JSON.parse(message);
  	fnSysLog("After Parse Message");
  	
  		l_UserID=l_DataObj.UserHeader["User"];
  		l_UserID=l_UserID.trim();
  		l_SpecialMission=l_DataObj.UserHeader["SpecialMission"];
  		l_SpecialMessage=l_DataObj.UserHeader["SpecialMessage"];
		l_SocketChannel=l_DataObj.UserHeader["SocketChannel"];
		fnSysLog("l_DataObj.UserHeader="+JSON.stringify(l_DataObj.UserHeader));
		//io.to(gAllObj["User2Socket"][l_UserID]).emit(l_SocketChannel, l_DataObj);
		if (l_UserID=="%")
		{
			fnSysLog('Get All User');
			l_PureData=l_DataObj.Data;
			if (l_PureData.length<=0)
			{
				fnSysLog("Empty l_PureData");
				return;	
			}
			fnSysLog("Before fnJsonArray2Obj");
			l_RedisObj=fnJsonArray2Obj(l_PureData);
			fnSysLog("After fnJsonArray2Obj");
			ClientStore.set("UserList",JSON.stringify(l_RedisObj));	
			fnSysLog("After setting UserList");
			//TuanBA~VNPT~ReloadRoles~20251003~BEGIN
			if(l_SpecialMessage.hasOwnProperty("UserId")){
				pub.publish("RecacheRedisDone", JSON.stringify(l_SpecialMessage));
			}
			//TuanBA~VNPT~ReloadRoles~20251003~END
		}
		else 
		{
			fnSysLog('Check a User');
			l_PureData = l_DataObj.Data;
			
			fnSysLog("After l_PureData.length="+(l_PureData ? l_PureData.length : 0));

			if (l_PureData && l_PureData.length>0 && l_PureData[0].Data && l_PureData[0].Data.length>0)
			{
				fnSysLog("Before fnJsonArray2Obj");
				l_UserObj=fnJsonArray2Obj(l_PureData);
				
				ClientStore.get("UserList", 
					function(err, reply) 
					{
						fnSysLog("Before l_RedisObj");
						l_RedisObj=reply ? JSON.parse(reply) : {};
						for (var key in l_UserObj)
						{
							l_RedisObj[key]=l_UserObj[key];
						}
						ClientStore.set("UserList",JSON.stringify(l_RedisObj));
						fnSysLog("Done updating Redis.UserList");
	    			}
	    		);	
						var actualUserObj;
						for (var key in l_UserObj) { actualUserObj = l_UserObj[key]; break; }
						l_RetObj={"User":actualUserObj["User"],"name":actualUserObj["Name"],"role":actualUserObj["Role"]};
						 // NGUYENLT~Hash Password~BEGIN
						//if (l_SpecialMessage.EncPwd!=actualUserObj.Pwd)
						if (!l_SpecialMessage.EncPwd || !actualUserObj.Pwd || !bcrypt.compareSync(l_SpecialMessage.EncPwd, actualUserObj.Pwd)) 
						// NGUYENLT~Hash Password~END	
						{
							l_DataObj.UserHeader["SpecialMessage"]["CheckReturn"]=-1;
						}
						else
						{
							l_DataObj.UserHeader["SpecialMessage"]["CheckReturn"]=0;
							l_DataObj.UserHeader["SpecialMessage"]["ObjReturn"]=l_RetObj;								
						}

			}	
			else
			{
				l_DataObj.UserHeader["SpecialMessage"]["CheckReturn"]=1;
				
			}		
			pub.publish("SubLoginCheck", JSON.stringify(l_DataObj));
		
				
		}
}

//PHUCDQ~AddDatabaseExplorerFunction~20260128~BEGIN
function fnSubHandlerAllTableInfo(channel, message)
{
		fnSysLog("Before Parse Message for table info");	
  	l_DataObj=JSON.parse(message);
  	fnSysLog("After Parse Message for table info");

		l_UserID=l_DataObj.UserHeader["User"];
		l_UserID=l_UserID.trim();
		l_SpecialMission=l_DataObj.UserHeader["SpecialMission"];
		l_SpecialMessage=l_DataObj.UserHeader["SpecialMessage"];
		l_SocketChannel=l_DataObj.UserHeader["SocketChannel"];
		fnSysLog("l_DataObj.UserHeader="+JSON.stringify(l_DataObj.UserHeader));

		if (l_UserID=="%"){
			fnSysLog('Get All Table Info');
			if (!l_DataObj || !l_DataObj.Data || !l_DataObj.Data[0] || !l_DataObj.Data[0].Data) {
				fnSysLog("Empty or invalid l_DataObj for table info");
				return;
			}
			l_PureData=l_DataObj.Data[0].Data;
			if (l_PureData.length<=0){
				fnSysLog("Empty l_PureData for table info");
				return;	
			}

			fnSysLog("Before Caching Table Info");
			l_RedisObj = fnConvertTableInfoToSchema(l_PureData);
			fnSysLog("After Caching Table Info");
			
			ClientStore.set("AllTableInfo",JSON.stringify(l_RedisObj));	
			fnSysLog("After setting AllTableInfo");
		}
}

// Function convert raw table info data to schema format
function fnConvertTableInfoToSchema(dataArray) {
  if (!dataArray || !Array.isArray(dataArray)) return [];
  
  var tableMap = new Map(); // Map nhanh hơn Object với dataset lớn
  
  // Duyệt 1 lần, nhóm columns theo table
  for (var i = 0, len = dataArray.length; i < len; i++) {
    var row = dataArray[i];
    var tableName = row[1];
    var columnName = row[2];
    
    // Skip nếu không có tên table hoặc column
    if (!tableName || !columnName) continue;
    
    // Tạo table nếu chưa có
    if (!tableMap.has(tableName)) {
      tableMap.set(tableName, {
        name: tableName,
        children: []
      });
    }
    
    // Thêm column vào table
    tableMap.get(tableName).children.push({
      name: columnName
    });
  }
  
  // Chuyển Map thành Array
  return Array.from(tableMap.values());
}

//PHUCDQ~AddDatabaseExplorerFunction~20260128~END

//Sonvh~FilterTableByScope~20260706~BEGIN
function fnSubHandlerPermTables(channel, message) {
	fnSysLog("fnSubHandlerPermTables: start");
	try {
		var l_DataObj = JSON.parse(message);
		if (!l_DataObj || !l_DataObj.Data || !l_DataObj.Data[0] || !l_DataObj.Data[0].Data) {
			fnSysLog("fnSubHandlerPermTables: empty data or invalid format");
			return;
		}
		var l_PureData = l_DataObj.Data[0].Data;
		if (l_PureData.length <= 0) { fnSysLog("fnSubHandlerPermTables: empty data"); return; }

		// Build { SCOPE_CODE: [TABLE_NAME, ...] }
		var permMap = {};
		for (var i = 0; i < l_PureData.length; i++) {
			var scope = (l_PureData[i][1] || "").trim().toUpperCase();
			var table = (l_PureData[i][2] || "").trim().toUpperCase();
			if (!scope || !table) continue;
			if (!permMap[scope]) permMap[scope] = [];
			permMap[scope].push(table);
		}
		ClientStore.set("PermTables", JSON.stringify(permMap));
		fnSysLog("fnSubHandlerPermTables: cached " + l_PureData.length + " rows");
	} catch (e) {
		fnSysLog("fnSubHandlerPermTables ERROR: " + e.message);
	}
}

function fnSubHandlerUserScope(channel, message) {
	fnSysLog("fnSubHandlerUserScope: start");
	try {
		var l_DataObj = JSON.parse(message);
		var pUser = "";
		if (l_DataObj && l_DataObj.UserHeader && l_DataObj.UserHeader.User) {
			pUser = l_DataObj.UserHeader.User.toLowerCase();
		}
		
		var l_PureData = null;
		if (l_DataObj && l_DataObj.Data && l_DataObj.Data[0] && l_DataObj.Data[0].Data) {
			l_PureData = l_DataObj.Data[0].Data;
		}

		// Mặc định TD nếu user không có role nào
		var scope = "TD";
		if (l_PureData && l_PureData.length > 0 && l_PureData[0][1]) {
			scope = (l_PureData[0][1] || "TD").trim().toUpperCase();
		}

		var scopeKey = "UserScope_" + pUser;
		ClientStore.set(scopeKey, scope, "EX", 300); // cache 5 phút
		fnSysLog("fnSubHandlerUserScope: user=" + pUser + " scope=" + scope);

		// Thông báo index.js để emit AllTableInfo với scope vừa cache
		var notifyMsg = JSON.stringify({
			UserHeader: {
				User: pUser,
				SpecialMission: "GetUserScopeDone",
				SocketChannel: "Data",
				MyAction: "SELECT",
				TableName: "scope",
				SocketId: ""
			},
			Data: {}
		});
		pub.publish("SubFrJava", notifyMsg);
	} catch(e) {
		fnSysLog("fnSubHandlerUserScope ERROR: " + e.message);
	}
}
//Sonvh~FilterTableByScope~20260706~END

function fnSubHandlerAllKeyJoin(channel, message) {
    fnSysLog("Before Parse Message for key join");	
    l_DataObj=JSON.parse(message);
    fnSysLog("After Parse Message for key join");

    l_UserID=l_DataObj.UserHeader["User"];
    l_UserID=l_UserID.trim();
    l_SpecialMission=l_DataObj.UserHeader["SpecialMission"];
    
    if (l_UserID=="%") {
        fnSysLog('Get All Key Join ERD');
        if (!l_DataObj || !l_DataObj.Data || !l_DataObj.Data[0] || !l_DataObj.Data[0].Data) {
            fnSysLog("Empty or invalid l_DataObj for key join");
            return;
        }
        l_PureData=l_DataObj.Data[0].Data; 
        if (l_PureData.length<=0){
            fnSysLog("Empty l_PureData for key join");
            return;	
        }

        fnSysLog("Before Caching Key Join ERD");
        l_RedisObj = fnConvertKeyJoinToERD(l_PureData);
        fnSysLog("After Caching Key Join ERD");
        
        ClientStore.set("AllKeyJoinERD",JSON.stringify(l_RedisObj));	
        fnSysLog("After setting AllKeyJoinERD");
    }
}

// Function convert raw keyjoin data to ERD format
function fnConvertKeyJoinToERD(rawJoins) {
    if (!rawJoins || !Array.isArray(rawJoins)) return { relationships: [], keyToTable: {}, raw: [] };
    
    var relationships = [];
    var keyToTable = {};
    var uniqueEdges = new Set();
    
    for (var i = 0; i < rawJoins.length; i++) {
        var join = rawJoins[i];
        var fieldFrom = join[2];
        var fieldTo = join[3];
        
        if (fieldFrom && fieldTo) {
            var sourceNode = join[0] + "_" + fieldFrom;
            var targetNode = join[1] + "_" + fieldTo;
            
            // Đảm bảo không trùng lặp các cặp quan hệ 2 chiều (vd: A->B và B->A là một)
            var edgeKey = sourceNode < targetNode ? sourceNode + "||" + targetNode : targetNode + "||" + sourceNode;
            if (!uniqueEdges.has(edgeKey)) {
                uniqueEdges.add(edgeKey);
                relationships.push({
                    source: sourceNode,
                    target: targetNode
                });
            }
            
            keyToTable[sourceNode] = join[0];
            keyToTable[targetNode] = join[1];
        }
    }
    
    return {
        relationships: relationships,
        keyToTable: keyToTable,
        raw: rawJoins // Keep original for reference
    };
}

function fnSubHandlerCheckUser(channel,message)
{
	fnSysLog("Before Parse Message");	
  	l_DataObj=JSON.parse(message);
  	fnSysLog("After Parse Message");
  	
  		l_UserID=l_DataObj.UserHeader["User"];
  		l_UserID=l_UserID.trim();
  		l_SpecialMission=l_DataObj.UserHeader["SpecialMission"];
  		l_SpecialMessage=l_DataObj.UserHeader["SpecialMessage"];
		l_SocketChannel=l_DataObj.UserHeader["SocketChannel"];
		fnSysLog("l_DataObj.UserHeader="+JSON.stringify(l_DataObj.UserHeader));	
			fnSysLog('Check a User');
		//fnSysLog("23/11 -----------------sub___fnSubHandlerCheckUser : "+JSON.stringify(l_DataObj));	

			ClientStore.get("UserList", 
				function(err, reply) 
				{
					fnSysLog("Before l_RedisObj");
					l_RedisObj=reply ? JSON.parse(reply) : {};
					//TuanBA~VNPT~Commented
					//fnSysLog("After l_RedisObj:"+reply);
					if (l_RedisObj && l_RedisObj.hasOwnProperty(l_UserID))
					{
						l_UserObj=l_RedisObj[l_UserID];
						l_RetObj={"User":l_UserObj["User"],"name":l_UserObj["Name"],"role":l_UserObj["Role"]};
						// NGUYENLT~Hash Password~BEGIN
						// 20261127: If cached Redis password hash does not match, re-fetch user from Oracle once
						// so password resets in SECTB_USER_DEF take effect immediately without stale Redis cache.
						if (!l_SpecialMessage.EncPwd || !l_UserObj.Pwd || !bcrypt.compareSync(l_SpecialMessage.EncPwd, l_UserObj.Pwd)) 
						// NGUYENLT~Hash Password~END	
						{
							l_DataObj.UserHeader["SpecialMessage"]["GetData"]="Y";
							l_DataObj.UserHeader["SpecialMission"]="UserList";
							fnGetUserList(l_DataObj.UserHeader);
						}
						else
						{
							l_DataObj.UserHeader["SpecialMessage"]["CheckReturn"]=0;
							l_DataObj.UserHeader["SpecialMessage"]["ObjReturn"]=l_RetObj;
							pub.publish("SubLoginCheck", JSON.stringify(l_DataObj));
						}
					}
					else 
					{
						l_DataObj.UserHeader["SpecialMessage"]["GetData"]="Y";
						l_DataObj.UserHeader["SpecialMission"]="UserList";
						fnGetUserList(l_DataObj.UserHeader);	
						//fnGetUserEditor(l_DataObj.UserHeader);				

					}	
					
					fnSysLog("Done Checking:"+l_UserID);
    			}
    		);
}

//TuanBA~VNPT~SSO~20250723~BEGIN
function fnSubHandlerCheckUserCAS(channel,message)
{
	fnSysLog("Before Parse Message");	
  	l_DataObj=JSON.parse(message);
	fnSysLog("channel="+channel);	
	fnSysLog("message="+JSON.stringify(l_DataObj));	
  	fnSysLog("After Parse Message");
  	
  		l_UserID=l_DataObj.UserHeader["User"];
  		l_UserID=l_UserID.trim();
  		l_SpecialMission=l_DataObj.UserHeader["SpecialMission"];
  		l_SpecialMessage=l_DataObj.UserHeader["SpecialMessage"];
		l_SocketChannel=l_DataObj.UserHeader["SocketChannel"];
		fnSysLog("l_DataObj.UserHeader="+JSON.stringify(l_DataObj.UserHeader));	
			fnSysLog('Check a User');
		//fnSysLog("23/11 -----------------sub___fnSubHandlerCheckUser : "+JSON.stringify(l_DataObj));	

			ClientStore.get("UserList", 
				function(err, reply) 
				{
					fnSysLog("Before l_RedisObj");
					l_RedisObj=JSON.parse(reply);
					//fnSysLog("After l_RedisObj:"+reply);
					if (l_RedisObj.hasOwnProperty(l_UserID))
					{
						l_UserObj=l_RedisObj[l_UserID];
						l_RetObj={"User":l_UserObj["User"],"name":l_UserObj["Name"],"role":l_UserObj["Role"]};
						
						l_DataObj.UserHeader["SpecialMessage"]["CheckReturn"]=0;
						l_DataObj.UserHeader["SpecialMessage"]["ObjReturn"]=l_RetObj;
						
						//TuanBA~VNPT~RejectNormalLoginIfNotAdmin~20251114~BEGIN
						//pub.publish("SubLoginCheck", JSON.stringify(l_DataObj));
						pub.publish("SubLoginCheckCAS", JSON.stringify(l_DataObj));
						//TuanBA~VNPT~RejectNormalLoginIfNotAdmin~20251114~END
					}
					else 
					{
						l_DataObj.UserHeader["SpecialMessage"]["GetData"]="Y";
						fnGetUserList(l_DataObj.UserHeader);	
						//fnGetUserEditor(l_DataObj.UserHeader);				

					}	
					
					fnSysLog("Done Checking:"+l_UserID);
    			}
    		);
}
//TuanBA~VNPT~SSO~20250723~END

function fnGetUserEditor(channel,message)
{
	fnSysLog("Before Parse Message");	
  	l_DataObj=JSON.parse(message);
  	fnSysLog("After Parse Message");
  	
  		l_UserID=l_DataObj.UserHeader["User"];
  		l_UserID=l_UserID.trim();
  		l_SpecialMission=l_DataObj.UserHeader["SpecialMission"];
  		l_SpecialMessage=l_DataObj.UserHeader["SpecialMessage"];
		l_SocketChannel=l_DataObj.UserHeader["SocketChannel"];
		fnSysLog("l_DataObj.UserHeader="+JSON.stringify(l_DataObj.UserHeader));	
			fnSysLog('Check a User');
		//fnSysLog("24/11 -----------------sub___fnGetUserEditor : "+JSON.stringify(l_DataObj));	

			
}

//TuanBA~VNPT~ReloadRoles~20251003~BEGIN
function fnReloadRoles(message){
	fnSysLog("Reload Roles!");
	let userArray = message.split("~");
	fnGetUserList(
			{
              "User":"%",
              "TableName":"SECTB_USER_DEF",
              "SocketChannel":"Data",
              "MyAction":"SELECT",
              "SpecialMission":"UserList",
              "SpecialMessage":{"UserId": userArray[0], "SocketId": userArray[1]}
        	}	);
}
//TuanBA~VNPT~ReloadRoles~20251003~BEGIN

sub.on("message",fnRedisSubHandler );
fnGetUserList(
			{
              "User":"%",
              "TableName":"SECTB_USER_DEF",
              "SocketChannel":"Data",
              "MyAction":"SELECT",
              "SpecialMission":"UserList",
              "SpecialMessage":{}
        	}	);

// fnGetUserEditor	({
// 		"User":"%",
// 		"TableName":"VW_EDITORSQL",
// 		"SocketChannel":"Data",
// 		"MyAction":"SELECT",
// 		"SpecialMission":"UserEditor",
// 		"SpecialMessage":{}
// });

fnCachingHtmls();