
var fs = require('fs')
var express = require("express");
var app = require('express')();
var gAllObj={};
gAllObj["GetAllUserArray"]=
[
  {TableName:"VWSEC_ONLYROLE_USER",Code:"GetUserRole",Order:"ORDER BY A.ROLE_CODE"},
  {TableName:"VWSEC_ONLYROLE_MENUAUTHSTATUS",Code:"GetMenuStatus",Order:"ORDER BY A.ROLE_CODE,A.MENUCODE,A.MYSEQ"},  
  {TableName:"VWSEC_ONLYROLE_MENU",Code:"GetUserMenu",Order:"ORDER BY A.ROLE_CODE, A.MENU_SEQ"},
  {TableName:"VWSEC_ONLYROLE_MENUTABLES",Code:"GetUserTable",Order:"ORDER BY A.ROLE_CODE "},
  {TableName:"VWSEC_ONLYROLE_MENUCODES",Code:"GetUserCode",Order:"ORDER BY A.ROLE_CODE,A.PURPOSE_CODE,A.LOV_SEQ"},
  {TableName:"VWSEC_ONLYROLE_MENUFIELDS",Code:"GetUserField",Order:"ORDER BY A.ROLE_CODE,A.TABLE_CODE,A.SEQ"},
  {TableName:"VWSEC_ONLYROLE_REPORTS",Code:"GetReport",Order:"ORDER BY A.ROLE_CODE "},
  {TableName:"VWSEC_ONLYROLE_MENUTABLERULES",Code:"GetTableRules",Order:"ORDER BY A.ROLE_CODE "},
  {TableName:"VWSEC_ONLYROLE_MENUTABS001",Code:"GetTableTabs",Order:"ORDER BY A.ROLE_CODE "},
  {TableName:"VWSEC_WFWROLE_TABLE001",Code:"GetWorkflowMeta",Order:"ORDER BY A.ROLE_CODE, A.TABLE_CODE,A.SEQ"} ,
  {TableName:"VWSEC_ONLYROLE_MENUMATRIX001",Code:"GetMenuMatrix",Order:"ORDER BY A.ROLE_CODE, A.PURPOSE_CODE"} ,
  {TableName:"VWSEC_ONLYROLE_MENUMATRIXCOLS001",Code:"GetMenuMatrixCols",Order:"ORDER BY A.ROLE_CODE, A.PURPOSE_CODE,A.SEQ"} , 
  //TuanBA3~20221209~GetRolePrivileges
  {TableName:"VWSEC_ONLYROLE_PRIVILEGES",Code:"GetRolePrivileges",Order:"ORDER BY A.ROLE_CODE "},
  //TuanBA3~20221209~GetRolePrivileges 
  //TuanBA~VNPT~AddColumnTrigger~20251211~BEGIN
  {TableName:"VWSEC_ONLYROLE_COL_TRIGGER_DYNAMIC",Code:"GetColumnTrigger",Order:"ORDER BY A.ROLE_CODE "},
  //TuanBA~VNPT~AddColumnTrigger~20251211~END
  //Sonvh ~ 20260525 ~ Cache quyền cột (SEC_PERM_COLUMNS) theo role, dùng cho frontend build SELECT
  {TableName:"VW_PERM_COL_ROLE",Code:"GetPermittedColumns",Order:"ORDER BY A.ROLE_CODE, A.TABLE_NAME, A.COLUMN_NAME"},
];

// 20261120: ioredis wrapper (was node-redis v3): logs errors, reconnects and re-subscribes, never crashes the
// process on a dropped connection; host/port from DG_REDIS_HOST / DG_REDIS_PORT (default 127.0.0.1:6379).
var redis=require("./util/redisClient");
var ClientStore = redis.createClient({ name: "authorcache-store" });
var sub = redis.createClient({ name: "authorcache-sub" });
var pub = redis.createClient({ name: "authorcache-pub" });


sub.subscribe('SubCliLoad');
sub.subscribe('SubSrvLoad');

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

var gRoleInterval =gParams.RoleInterval;



app.use("/css",  express.static(__dirname + '/public/css'));
app.use("/js", express.static(__dirname + '/public/js'));
app.use("/img",  express.static(__dirname + '/public/img'));
app.use("/fonts",  express.static(__dirname + '/public/fonts'));
app.use("/html",  express.static(__dirname + '/public/html'));

//===HaiTT~DynamicLOV~fnGetDynamicLovTables~20260722~BEGIN ===
function fnGetDynamicLovTables() {
  var l_JsonUser = {
    "User":           "ALL",
    "TableName":      "GetDynamicLovMeta",
    "SocketChannel":  "Data",
    "MyAction":       "SELECT",
    "SpecialMission": "GetDynamicLovMeta",
    "SpecialMessage": { "CodeArray": ["GetDynamicLovMeta"] }
  };
  var l_JsonFinal = {
    "UserHeader": l_JsonUser,
    "Data": {
      "UserData": l_JsonUser,
      "ActionArray": [{
        "Select": "SELECT DISTINCT LOV_TABLE, LOV_FIELD FROM VWSEC_ONLYROLE_MENUFIELDS WHERE LOV_TABLE IS NOT NULL AND TRIM(LOV_TABLE) != 'PARTB_STATIC_ALLCODES'",
        "Where": " ", "GroupBy": " ", "Having": " ", "OrderBy": " ORDER BY LOV_TABLE", "Paging": " "
      }]
    }
  };
  fnSysLog("fnGetDynamicLovTables: querying LOV tables...");
  pub.publish("SubToDB", JSON.stringify(l_JsonFinal));
}
//===HaiTT~DynamicLOV~fnGetDynamicLovTables~20260722~END ===

function fnGetAllRights(pUser,pRole,pArr,pCode)
{        
    
    l_ActionArray=[];
    l_CodeArray=[];

    for (i=0;i<pArr.length;i++)
    {
      l_myRow=pArr[i];
      l_Tablename=" ";
      l_Where= " ";
      l_Order= " ";
      l_GroupBy= " ";
      l_Having= " ";
      l_Paging=" ";
      l_Code=" ";
      if (l_myRow.hasOwnProperty("TableName"))
      {
        l_Tablename=l_myRow["TableName"];
        l_Code=l_Tablename;
        if (l_myRow.hasOwnProperty("Where"))
        {
          l_Where=l_myRow["Where"];
        }        
        if (l_myRow.hasOwnProperty("Order"))
        {
          l_Order=l_myRow["Order"];
        } 
        if (l_myRow.hasOwnProperty("GroupBy"))
        {
          l_GroupBy=l_myRow["GroupBy"];
        } 
        if (l_myRow.hasOwnProperty("Having"))
        {
          l_Having=l_myRow["Having"];
        }  
        if (l_myRow.hasOwnProperty("Paging"))
        {
          l_Paging=l_myRow["Paging"];
        }
        if (l_myRow.hasOwnProperty("Code"))
        {
          l_Code=l_myRow["Code"];
        }                           
        l_JsonAction=
            {
                "Select":"SELECT cast('  ' as varchar2(100)) myrowid,a.* FROM "+l_Tablename+" A ",
                "Where":l_Where,
                "GroupBy":l_GroupBy,
                "Having":l_Having,
                "OrderBy":l_Order,
                "Paging":l_Paging
            }; 
        l_CodeArray.push(l_Code);          
        l_ActionArray.push(l_JsonAction);                     
      }
    }

    l_JsonUser=
    {
              "User":pUser,
              "TableName":pCode,
              "SocketChannel":"Data",
              "MyAction":"SELECT",
              "SpecialMission":pCode,
              "SpecialMessage":
              {
                "CodeArray":l_CodeArray
              }
    };

      
    l_JsonFinal=        
          {
            "UserHeader":l_JsonUser,
            "Data":
            {
              "UserData":l_JsonUser,
              "ActionArray":l_ActionArray
            }    
          };        
    fnSysLog("l_JsonFinal");              
    pub.publish("SubToDB", JSON.stringify(l_JsonFinal));      
}



function fnRedisSubHandler(channel, message) {
  fnSysLog("Message= " + message.length + " on channel " + channel + " arrived!");
  if (channel=="SubSrvLoad")
  {
	  		fnSysLog("Before Parse Message");
	  		ClientStore.set("GlobalRolesOrg",message);	
	  		l_DataObj=JSON.parse(message);
	  		fnSysLog("After Parse Message");

	  		l_UserID=l_DataObj.UserHeader["User"];
	  		l_UserID=l_UserID.trim();
	  		l_SpecialMission=l_DataObj.UserHeader["SpecialMission"];
	  		l_SpecialMessage=l_DataObj.UserHeader["SpecialMessage"];
			  l_SocketChannel=l_DataObj.UserHeader["SocketChannel"];	 
			  l_DataMain=l_DataObj["Data"];      
        fnSysLog("Message= " + message.length + " on channel " + channel + " arrived!=========>" + l_SpecialMission);
			if (l_SpecialMission=="GetAllRoles")
			{
				l_ObjRole={};
				l_ObjUser={};
				if (l_SpecialMessage.hasOwnProperty("CodeArray"))
				{
					l_CodeArray=l_SpecialMessage["CodeArray"];
					for (i=0;i<l_CodeArray.length;i++)
					{
						l_DataCode=l_CodeArray[i];
						if (!l_DataMain[i] || !l_DataMain[i]["Data"] || !l_DataMain[i]["FieldList"]) continue;
						l_DataArray=l_DataMain[i]["Data"];
						l_FieldArray=l_DataMain[i]["FieldList"];
						l_FieldObj={};
						for (j=1;j<l_FieldArray.length;j++)
						{
								l_FieldObj[l_FieldArray[j]["FieldName"]]=j+"";
						}

						//fnSysLog("l_FieldArray:"+JSON.stringify(l_FieldArray));
						//fnSysLog("l_FieldObj:"+JSON.stringify(l_FieldObj));
						for (k=0;k<l_DataArray.length;k++)
						{
							l_DataRow=l_DataArray[k];
							l_RoleCode=l_DataRow[l_FieldObj["ROLE_CODE"]];
							if (!l_ObjRole.hasOwnProperty(l_RoleCode))
							{
								l_ObjRole[l_RoleCode]={};
							}
							if (l_DataCode!="GetUserRole")
							{
								if (!l_ObjRole[l_RoleCode].hasOwnProperty(l_DataCode))
								{
									l_ObjRole[l_RoleCode][l_DataCode]={"Data":[],"FieldList":l_FieldArray};
								}
								l_ObjRole[l_RoleCode][l_DataCode]["Data"].push(l_DataRow);
							}
							else
							{
								l_User=l_DataRow[l_FieldObj["USER_CODE"]];
								fnSysLog("l_ObjUser:"+l_User);
								if (!l_ObjUser.hasOwnProperty(l_User))
								{
									l_ObjUser[l_User]={"Role":l_RoleCode,"OrgData":l_DataRow};
								}	
							}
						}
					}
					for (var l_key001 in l_ObjUser)
					{
						fnSysLog("l_ObjUser["+l_key001+"]:"+JSON.stringify(l_ObjUser[l_key001]).length);
						ClientStore.set("GlobalUser~"+l_key001,JSON.stringify(l_ObjUser[l_key001]));
					}					
					
					for (var l_key in l_ObjRole)
					{
						fnSysLog("l_ObjRole["+l_key+"]:"+JSON.stringify(l_ObjRole[l_key]).length);
						ClientStore.set("GlobalRole~"+l_key,JSON.stringify(l_ObjRole[l_key]));
					}
				}
				//TuanBA~VNPT~ReloadRoles~20251003~BEGIN
				if(l_UserID != "%"){
				   pub.publish("SubReloadRoles", l_UserID); 
				}
				//TuanBA~VNPT~ReloadRoles~20251003~END				
			}
      //===HaiTT~DynamicLOV~GetDynamicLovMeta~20260722~BEGIN ===
      if (l_SpecialMission == "GetDynamicLovMeta") {
        if (!l_DataMain || !l_DataMain[0] || !l_DataMain[0]["Data"] || !l_DataMain[0]["FieldList"]) {
          fnSysLog("fnGetDynamicLovMeta: empty response");
          return;
        }
        var l_LovMetaData = l_DataMain[0]["Data"];
        var l_FieldArr    = l_DataMain[0]["FieldList"];
        var l_FldObj      = {};
        
        for (j = 0; j < l_FieldArr.length; j++) {
          l_FldObj[l_FieldArr[j]["FieldName"]] = j + "";
        }
        var l_LovMap      = {};
        var l_ActionArray = [];
        var l_CodeArray   = [];
        for (k = 0; k < l_LovMetaData.length; k++) {
          var l_LovTable = l_LovMetaData[k][l_FldObj["LOV_TABLE"]];
          var l_LovField = l_LovMetaData[k][l_FldObj["LOV_FIELD"]];
          if (!l_LovTable || l_LovMap.hasOwnProperty(l_LovTable)) continue;
          var l_Cols     = l_LovField ? l_LovField.split(",").map(function(s){ return s.trim(); }) : [];
          var l_KeyCol   = l_Cols[0] || l_LovField;
          var l_LabelCol = l_Cols[1] || null;
          l_LovMap[l_LovTable] = { keyCol: l_KeyCol, labelCol: l_LabelCol };
          var l_SelectCols = (l_LabelCol && l_LabelCol !== l_KeyCol)
                             ? l_KeyCol + ", " + l_LabelCol : l_KeyCol;

          l_CodeArray.push("DynamicLov~" + l_LovTable);
          l_ActionArray.push({
            "Select":  "SELECT DISTINCT " + l_SelectCols + " FROM " + l_LovTable,
            "Where": " ", "GroupBy": " ", "Having": " ",
            "OrderBy": " ORDER BY " + (l_LabelCol || l_KeyCol), "Paging": " "
          });
          fnSysLog("DynamicLOV will query: " + l_LovTable + "," + l_SelectCols);
        }
        if (l_ActionArray.length === 0) return;
        gAllObj["DynamicLovMap"] = l_LovMap;
        var l_DynUser = {
          "User": "ALL", "TableName": "GetDynamicLov", "SocketChannel": "Data",
          "MyAction": "SELECT", "SpecialMission": "GetDynamicLov",
          "SpecialMessage": { "CodeArray": l_CodeArray }
        };
        pub.publish("SubToDB", JSON.stringify({
          "UserHeader": l_DynUser,
          "Data": { "UserData": l_DynUser, "ActionArray": l_ActionArray }
        }));
        fnSysLog("DynamicLOV batch sent: " + l_CodeArray.length + " tables");
      }
      //===HaiTT~DynamicLOV~GetDynamicLovMeta~20260722~END ===	 		
      //===HaiTT~DynamicLOV~GetDynamicLov~20260722~BEGIN ===
      if (l_SpecialMission == "GetDynamicLov") {
        var l_CodeArr = l_SpecialMessage["CodeArray"];
        var l_LovMap  = gAllObj["DynamicLovMap"];
        var l_Result  = {};
        for (i = 0; i < l_CodeArr.length; i++) {
          var l_TblName = l_CodeArr[i].replace("DynamicLov~", "");
          var l_KeyCol  = l_LovMap && l_LovMap[l_TblName] ? l_LovMap[l_TblName].keyCol : null;
          if (!l_KeyCol || !l_DataMain[i] || !l_DataMain[i]["Data"]) {
            fnSysLog("DynamicLOV SKIPPED (lỗi/timeout query): " + l_TblName);
            continue;
          }
          var l_Data   = l_DataMain[i]["Data"];
          var l_LovObj = {};
          for (k = 0; k < l_Data.length; k++) {
            var l_Key   = l_Data[k]["0"];
            var l_Label = l_Key;
            if (l_Key != null && l_Key !== "") {
              l_LovObj[l_Key] = {
                LOV_DESC: (l_Label != null && l_Label !== "" && l_Label !== l_Key) ? l_Label : l_Key
              };
            }
          }
          l_Result[l_TblName] = {};
          l_Result[l_TblName][l_KeyCol] = l_LovObj;
          fnSysLog("DynamicLOV cached: " + l_TblName + " → " + Object.keys(l_LovObj).length + " items");
        }
        
        ClientStore.get("GlobalDynamicLov", function(err, oldReply) {
          var l_Merged = {};
          if (!err && oldReply) {
            try { l_Merged = JSON.parse(oldReply); } catch (e) { l_Merged = {}; }
          }
          for (var tbl in l_Result) {
            l_Merged[tbl] = l_Result[tbl];   // ghi đè/thêm đúng bảng mới, giữ nguyên các bảng khác
          }
          var l_MergedJson = JSON.stringify(l_Merged);
          ClientStore.set("GlobalDynamicLov", l_MergedJson, function(errSet) {
            if (errSet) {
              fnSysLog("GlobalDynamicLov SET FAILED: " + errSet.message);
              return;
            }
            pub.publish("SubReloadDynamicLov", l_MergedJson);
            fnSysLog("GlobalDynamicLov cached to Redis ✅ (merged, tổng " + Object.keys(l_Merged).length + " bảng)");
          });
        });        
      }
      //===HaiTT~DynamicLOV~GetDynamicLov~20260722~END ===			
      //===HaiTT~DynamicLOV~GetDynamicLovRebuild~20260722~BEGIN ===      
      if (l_SpecialMission == "GetDynamicLovRebuild") {
        var l_RebuildTable = l_DataObj.UserHeader["RebuildTable"];
        var l_KeyCol       = l_DataObj.UserHeader["KeyCol"];
        var l_LabelCol     = l_DataObj.UserHeader["LabelCol"];
        var l_NewData      = l_DataMain[0]["Data"];
        var l_NewLov       = {};
        for (k = 0; k < l_NewData.length; k++) {
          var l_Key   = l_NewData[k]["0"];
          var l_Label = l_Key;
          if (l_Key != null && l_Key !== "") {
            l_NewLov[l_Key] = {
              LOV_DESC: (l_Label != null && l_Label !== "" && l_Label !== l_Key) ? l_Label : l_Key
            };
          }
        }
        ClientStore.get("GlobalDynamicLov", function(err, reply) {
          var l_Current = reply ? JSON.parse(reply) : {};
          if (!l_Current[l_RebuildTable]) l_Current[l_RebuildTable] = {};
          l_Current[l_RebuildTable][l_KeyCol] = l_NewLov;
          ClientStore.set("GlobalDynamicLov", JSON.stringify(l_Current));
          pub.publish("SubReloadDynamicLov", JSON.stringify(l_Current));
          fnSysLog("DynamicLOV rebuilt: " + l_RebuildTable + " → " + Object.keys(l_NewLov).length + " items");
        });
      }
      //===HaiTT~DynamicLOV~GetDynamicLovRebuild~20260722~END ===   		
	}  		  
  if (channel=="SubCliLoad")
  {
	  		fnSysLog("Before Parse Message");	
	  		l_DataObj=JSON.parse(message);
	  		//fnSysLog("After Parse Message:"+message);
	  	
	  		l_UserID=l_DataObj.UserHeader["User"];
	  		l_UserID=l_UserID.trim();
	  		l_SpecialMission=l_DataObj.UserHeader["SpecialMission"];
	  		l_SpecialMessage=l_DataObj.UserHeader["SpecialMessage"];
			  l_SocketChannel=l_DataObj.UserHeader["SocketChannel"];
				
			if (l_SpecialMission=="GetAllRoles")
			{
				fnGetAllRights(l_UserID,"",gAllObj["GetAllUserArray"],l_SpecialMission);	
			}	 		
  }

  
}

function fnPeriodAllRight()
{
	fnSysLog("Periodic call");
	fnGetAllRights("ALL","",gAllObj["GetAllUserArray"],"GetAllRoles");
  //===HaiTT~DynamicLOV~StartupQuery~20260722~BEGIN ===
  fnGetDynamicLovTables();
  //===HaiTT~DynamicLOV~StartupQuery~20260722~END ===
}

sub.on("message",fnRedisSubHandler );
//setInterval(fnPeriodAllRight, 1000*60*gRoleInterval);
