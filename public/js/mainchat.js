// const socket = io();
// var gUserList={};

// var userName = "";
// var gBytesAmount=0;
// var gOrgBytesAmount=0;

// fnLoginSubmit = function () 
// {

  // var l_username=$("#inpUser").val();
  // var l_password=$("#inpPassword").val();
  // var l_JsonObj={UserId:l_username,Password:l_password};
  // gAllObj["Login"]=l_JsonObj;

  
  // l_checkLogin=0;//fnSecUserApplyPrivileges();
  // fnSysLog("l_checkLogin="+l_checkLogin);
  // if (l_checkLogin==0)
  // {
    // socket.emit("login", l_JsonObj); 
  // }

// }

// function fnTableUpdate(pActionArr)
// {
  // l_JsonAction=pActionArr;
  // gAllArr["TableUpdate"]=l_JsonAction;
  // l_JsonUser={
              // "User":gAllObj["VarLists"]["UserName"],
              // "SocketChannel":"Data",
              // "MyAction":"UPDATE",
              // "TableName":gAllObj["CurrentMeta"]["MyTable"],
              // "SpecialMission":"No",
              // "SpecialMessage":{}
          // };

  // l_JsonFinal=        
      // {
        // "UserHeader":l_JsonUser,
        // "Data":
        // {
          // "UserData":l_JsonUser,
          // "ActionArray":
            // [
                // l_JsonAction
            // ]
        // }    
      // };
  // fnSysLog("Start Updating l_JsonFinal="+JSON.stringify(l_JsonFinal));
  // //fnSysLog("Start Updating...");    
  // socket.emit("DataIn", l_JsonFinal);
// }

// fnReportClick = function (pId) 
// {
  // l_id=pId;
  // l_reportName=$("#txtReportCode").val();
  
  // fnSysLog("l_id="+l_id);  
  // if (l_id=="btnReport2CSV")
  // {
    
    // gTableDetail.download("csv", l_report+".csv", {delimiter:","});
  // }  
  // if (l_id=="btnReport2PDF")
  // {
    // l_report=gAllObj["ReportMeta"]["Current"]["ReportCode"];

      // var doc = new jsPDF();
  
      // source = $('#content')[0];
      
      // specialElementHandlers = {
            // '#editor': function (element, renderer) {
                // return true
            // }
        // };
      
      // doc.fromHTML(
        // source,
        // 15,
        // 15, 
        // {
          // 'width': 170,
          // 'elementHandlers': specialElementHandlers
        // }
      // );
      // doc.save('sample-file.pdf')
      // gTableDetail.download("pdf", l_report+".pdf", {
        // orientation:"portrait", //set page orientation to portrait
        // title:l_reportName
        // });
  // }  
  // if (l_id=="btnReport2XLSX")
  // {
    // gTableDetail.download("xlsx",  l_report+".xlsx", {sheetName:"MyReport"});
  // }      
  // if (l_id=="btnReportSource")
  // {
    // fnSysLog("Start Sourcing...");
    // $("#divDualList").show();
      // var dsl = $('#divDualList').DualSelectList({

        // // Change Item from pure String to an Json Object.
        // // the "value" field will be displayed on the list.
        // 'candidateItems' : [{'id':0, 'value':'Item 01'},
                  // {'id':1, 'value':'Item 02'},
                  // {'id':2, 'value':'Item 03'},
                  // {'id':3, 'value':'Item 04'},
                  // {'id':4, 'value':'Item 05'} ],
        // 'selectionItems' : [{'id':5, 'value':'Item 06'},
                  // {'id':6, 'value':'Item 07'},
                  // {'id':7, 'value':'Item 08'} ],
        // 'colors' : {
          // 'itemText' : '#333333',
          // 'itemBackground' : 'rgb(237, 237, 237)',
          // 'itemHoverBackground' : 'rgb(137, 137, 137)'
        // }
      // });    
    
    // gDialog = $( "#divSrcDialog" ).dialog({
      // autoOpen: true,
      // height: 400,
      // width: 500,
      // modal: true,
      // buttons: {
        // "Save sources": function() {
          // fnSysLog("Saving sources...");
        // },
        // Cancel: function() {
          // dialog.dialog( "close" );
        // }
      // }
    // });
        
    // return;
  // }  
  // if (l_id=="btnReportSearch")
  // {
    
    // l_JsonAction=gAllArr["TableAction"];
    // l_JsonUser={
                // "User":gAllObj["VarLists"]["UserName"],
                // "SocketChannel":"Data",
                // "MyAction":"REPORT",
                // "TableName":l_reportName,
                // "SpecialMission":"GetReport",
                // "SpecialMessage":{}
            // };

    // l_JsonFinal=        
        // {
          // "UserHeader":l_JsonUser,
          // "Data":
          // {
            // "UserData":l_JsonUser,
            // "ActionArray":
              // [
                  // l_JsonAction
              // ]
          // }    
        // };
    // //fnSysLog("l_JsonFinal="+JSON.stringify(l_JsonFinal));
    // fnSysLog("Start Reporting..."+JSON.stringify(l_JsonFinal));    
    // socket.emit("DataIn", l_JsonFinal);      
    // return;
  // }
  // if (l_id=="btReportFilter")
  // {
    // fnReportTableFilter();
    // return;
  // }
    
// }
// fnTableSearch = function () 
// {
  // l_Arr=gTable.getHeaderFilters();
  // //fnSysLog("l_Arr="+JSON.stringify(l_Arr));
  // l_where=" ";
  // l_sep= " ";
  // l_ArrFieldList=gAllArr["DefTableFields"]["MainTable"];
  // if (l_Arr.length!=0)
  // {
    // l_where=" ";
    // for (i=0;i<l_Arr.length;i++)
    // {
      // l_field=l_Arr[i].field;
      // l_fldnum=parseInt(l_field)-1;
      // l_type=l_Arr[i].type;
      // l_value=l_Arr[i].value;
      // l_value='%'+l_value+'%';
      // l_where+=l_sep+l_ArrFieldList[l_fldnum]+" "+l_type+" "+"'"+l_value+"'";
      // l_sep=' AND ';
    // } 
  // }
  // l_tableName=gAllObj["CurrentMeta"]["MyTable"];
  // fnSysLog("User="+gAllObj["VarLists"]["UserName"]);  
    
    // if (l_Arr.length!=0)
    // {
      // l_where="WHERE ("+l_where+")";
    // }  
  
  // l_JsonAction=gAllArr["TableAction"];
  // l_JsonAction["Select"]="SELECT cast(a.rowid as varchar2(100)) myrowid,a.* FROM "+l_tableName+" A ";
  // l_JsonAction["Where"]=l_where;
  // gAllArr["TableAction"]=l_JsonAction;
  // l_JsonUser={
              // "User":gAllObj["VarLists"]["UserName"],
              // "SocketChannel":"Data",
              // "MyAction":"SELECT",
              // "TableName":l_tableName,
              // "SpecialMission":"No",
              // "SpecialMessage":{}
          // };

  // l_JsonFinal=        
      // {
        // "UserHeader":l_JsonUser,
        // "Data":
        // {
          // "UserData":l_JsonUser,
          // "ActionArray":
            // [
                // l_JsonAction
            // ]
        // }    
      // };
  // //fnSysLog("l_JsonFinal="+JSON.stringify(l_JsonFinal));
  // fnSysLog("Start Searching..."+JSON.stringify(l_JsonFinal));    
  // socket.emit("DataIn", l_JsonFinal);    
// }

// function fnSocketOnUser (data) {
  // //fnSysLog("UserList:"+JSON.stringify(data));
  // gAllObj["VarLists"]["UserList"]=data;
  // fnUserList2Array();
  // //fnSysLog("UserArray:"+JSON.stringify(gAllObj["VarLists"]["UserArray"]));
   // $( "#txtFriend" ).autocomplete({
      // source: gAllObj["VarLists"]["UserArray"]
    // });
// } 

// function fnUserList2Array()
// {
  // gAllObj["VarLists"]["UserArray"]=[];
  // for (var key in gAllObj["VarLists"]["UserList"])
  // {
    // gAllObj["VarLists"]["UserArray"].push(key);
  // } 
// }



// function fnSocketOnChat (data) {
  // //fnSysLog("Chat:"+JSON.stringify(data));
// }

// function fnSocketOnMetaData (data) {
  // //fnSysLog("MetaData:"+JSON.stringify(data).length);
  // l_action=data.Action;
  // if (l_action=="SetMode")
  // {
    // l_mode=data.Mode;
    // gAllObj["Flags"]["ClientMode"]=gAllObj["ConstLists"]["ClientMode"][l_mode];
    // if (l_mode=="login")
    // {
      // l_msg=data.Message;
      // fnForceLogout(l_msg);
    // }
  // }
  // if (l_action=="SetUser")
  // {
    // l_User=data.UserId;
    // gAllObj["VarLists"]["UserName"]=l_User;
    // gAllObj["Users"]={};
    // gAllObj["Users"][l_User]=data.UserData;
  // }  
// }
// function fnGetSpecialData(pUser,pTable,pCode,pCondition)
// {        
    // l_tablename=pTable;
    // l_JsonUser=
    // {
              // "User":pUser,
              // "TableName":l_tablename,
              // "SocketChannel":"Data",
              // "MyAction":"SELECT",
              // "SpecialMission":pCode,
              // "SpecialMessage":
              // {
              // }
        // };
    // l_JsonAction=
            // {
                // "Select":"SELECT cast('  ' as varchar2(100)) myrowid,a.* FROM "+l_tablename+" A ",
                // "Where":pCondition,
                // "GroupBy":" ",
                // "Having":" ",
                // "OrderBy":" ",
                // "Paging":" "
            // };        
    // l_JsonFinal=        
          // {
            // "UserHeader":l_JsonUser,
            // "Data":
            // {
              // "UserData":l_JsonUser,
              // "ActionArray":
              // [
                    // l_JsonAction
              // ]
            // }    
          // };        
    // fnSysLog("l_JsonFinal:"+JSON.stringify(l_JsonFinal));              
    // socket.emit("DataIn", l_JsonFinal);    
// }  
// function fnGetUserRights(pUser,pTable,pCode)
// {        
    // l_tablename=pTable;
    // l_JsonUser=
    // {
              // "User":pUser,
              // "TableName":l_tablename,
              // "SocketChannel":"Data",
              // "MyAction":"SELECT",
              // "SpecialMission":pCode,
              // "SpecialMessage":
              // {
              // }
        // };
    // l_JsonAction=
            // {
                // "Select":"SELECT cast('  ' as varchar2(100)) myrowid,a.* FROM "+l_tablename+" A ",
                // "Where":"",
                // "GroupBy":" ",
                // "Having":" ",
                // "OrderBy":" ORDER BY a.USER_CODE",
                // "Paging":" "
            // };
    // if (gAllObj["SpecialData"]["ORDERKEY"].hasOwnProperty(l_tablename))
    // {
      // l_JsonAction["OrderBy"]="ORDER BY "+gAllObj["SpecialData"]["ORDERKEY"][l_tablename];
    // }        
    // l_JsonFinal=        
          // {
            // "UserHeader":l_JsonUser,
            // "Data":
            // {
              // "UserData":l_JsonUser,
              // "ActionArray":
              // [
                    // l_JsonAction
              // ]
            // }    
          // };        
    // fnSysLog("l_JsonFinal:"+JSON.stringify(l_JsonFinal));              
    // socket.emit("DataIn", l_JsonFinal);    
// }

// function fnBuildUserPrivileges(pList)
// {
  // //fnSysLog("SpecialData:"+JSON.stringify(gAllObj["SpecialData"][pList]["Data"][0]["Data"]));    
  // l_DataArr=  gAllObj["SpecialData"][pList]["Data"][0]["Data"];
  // l_FieldArr=  gAllObj["SpecialData"][pList]["Data"][0]["FieldList"];
  // //fnSysLog("l_DataArr:"+JSON.stringify(l_DataArr));    
  // if (pList=="GetReport")
  // {
      
      // l_ReportObj={};
      // l_ReportArr=[];
      // for (i=0;i<l_DataArr.length;i++)
      // {
        
        // l_ReportObj[l_DataArr[i]["5"]]=l_DataArr[i]["6"];
        // l_ReportArr.push
        // (
        // {
          // "value":l_DataArr[i]["5"],
          // "label":l_DataArr[i]["5"] +" - " + l_DataArr[i]["6"],
          // "desc": l_DataArr[i]["5"] +" - " + l_DataArr[i]["6"]          
        // }
        // );
      // }
      // gAllObj["UserPrivileges"][pList]={};
      // gAllObj["UserPrivileges"][pList]["ReportList"]=JSON.parse(JSON.stringify(l_ReportArr));
      // gAllObj["UserPrivileges"][pList]["ReportKey"]=JSON.parse(JSON.stringify(l_ReportObj));
      // return;
  // }
  // if (pList=="GetTableRules")
  // {
      // l_TableObj={};
      // fnSysLog("GetTableRules:l_DataArr="+JSON.stringify(l_DataArr));
      // for (i=0;i<l_DataArr.length;i++)
      // {
        // l_TableObj[l_DataArr[i]["2"]]={"KeyField":l_DataArr[i]["3"],"ProcSQL":l_DataArr[i]["4"],"ExecSeq":l_DataArr[i]["5"],"ColorColumn":l_DataArr[i]["6"]};
      // }
      // gAllObj["UserPrivileges"][pList]={};
      // gAllObj["UserPrivileges"][pList]["TableRules"]=JSON.parse(JSON.stringify(l_TableObj));
      // fnSysLog("GetTableRules:"+JSON.stringify(l_TableObj));
      // return;
  // } 

  // if (pList=="GetUserTable")
  // {
      // l_TableObj={};
      // for (i=0;i<l_DataArr.length;i++)
      // {
        // l_TableObj[l_DataArr[i]["5"]]=l_DataArr[i]["7"];
      // }
      // gAllObj["UserPrivileges"][pList]={};
      // gAllObj["UserPrivileges"][pList]["TableList"]=JSON.parse(JSON.stringify(l_TableObj));

      // return;
  // }      
  // if (pList=="GetUserField")
  // {
      // l_TableObj={};
      // l_TableArr={};
      // l_FieldObj={};
      // l_FullObj={};
      // l_IndexObj={};
      // l_TableDefArr={};
      // l_Sorter= "string";
      // l_hozAlign="left";
      // l_validator="";
      // l_headerFilter="input";
      // l_formatter="";
      // l_editor="";
      // l_editorParams="";
      // for (k=1;k<l_FieldArr.length;k++)
      // {
        // l_FieldObj[l_FieldArr[k]["FieldName"]]=k;
      // }
      // gAllObj["UserPrivileges"][pList]={};
      // gAllObj["UserPrivileges"][pList]["FieldIndex"]=JSON.parse(JSON.stringify(l_FieldObj));
      // for (i=0;i<l_DataArr.length;i++)
      // {
        // l_FieldTableCode=l_DataArr[i][l_FieldObj["TABLE_CODE"]];
        // if (!l_TableObj.hasOwnProperty(l_FieldTableCode))
        // {
          // l_TableArr[l_FieldTableCode] =[];
          // l_TableObj[l_FieldTableCode] ={};
          // l_FullObj[l_FieldTableCode]  ={};
          // l_IndexObj[l_FieldTableCode]  ={};
          // l_TableDefArr[l_FieldTableCode]  =[];          
          // l_TempJsonObj={formatter:"rowSelection", titleFormatter:"rowSelection", hozAlign:"center", headerSort:false, 
          // cellClick:fnCheckCellClick,cellContext:fnCheckCellDblClick};
          // l_TableDefArr[l_FieldTableCode].push(l_TempJsonObj);          
        // }
        // fnSysLog("l_FieldTableCode:"+l_FieldTableCode);
        // fnSysLog("FIELD_CODE:"+l_DataArr[i][l_FieldObj["FIELD_CODE"]]);
        // l_TableArr[l_FieldTableCode].push(l_DataArr[i][l_FieldObj["FIELD_CODE"]]);
        // l_TableObj[l_FieldTableCode][l_DataArr[i][l_FieldObj["SEQ"]]]=l_DataArr[i][l_FieldObj["FIELD_CODE"]];
        // l_IndexObj[l_FieldTableCode][l_DataArr[i][l_FieldObj["FIELD_CODE"]]]=l_DataArr[i][l_FieldObj["SEQ"]];
        // l_FullObj[l_FieldTableCode][l_DataArr[i][l_FieldObj["SEQ"]]]=l_DataArr[i];
        // l_TempJsonObj={};
        // l_Sorter= "string";
        // l_hozAlign="left";
        // l_validator="";
        // l_headerFilter="input";
        // l_formatter="";
        // l_editor="input";
        // l_editorParams={};
        // l_editorLovObj={};
        // l_editorLovObjTbl={};
        // l_editorLovObjFld={};
        // l_editorLovTbl=l_DataArr[i][l_FieldObj["LOV_TABLE"]];
        // l_editorLovFld=l_DataArr[i][l_FieldObj["LOV_FIELD"]];
        // l_editorTempJson={};

        // if (l_DataArr[i][l_FieldObj["DATA_TYPE"]].indexOf("NUM")>=0)
        // {
            // l_Sorter="number"   ;
            // l_hozAlign= "right";
            
            // if ((l_DataArr[i][l_FieldObj["MYDECIMAL"]]!="0")&&(l_DataArr[i][l_FieldObj["MYDECIMAL"]]!="")&&(l_DataArr[i][l_FieldObj["MYDECIMAL"]]!=null))
            // {
              // l_formatter="money";  
            // }
        // }
        // if (l_DataArr[i][l_FieldObj["DATA_TYPE"]].indexOf("DATE")>=0)
        // {
            // l_Sorter="date"   ;
            // l_hozAlign= "center";
        // }
        // if (l_editorLovTbl!="")
        // {
            // l_editorLovObj=JSON.parse(JSON.stringify(gAllObj["UserPrivileges"]["GetUserCode"]["TableIndex"]));    
            // fnSysLog("l_editorLovObj:"+JSON.stringify(l_editorLovObj));
            // fnSysLog("l_editorLovTbl:"+l_editorLovTbl);
            // fnSysLog("l_editorLovFld:"+l_editorLovFld);
            // if (l_editorLovObj.hasOwnProperty(l_editorLovTbl))
            // {
              // l_editorLovObjTbl=l_editorLovObj[l_editorLovTbl];
              // if (l_editorLovObjTbl.hasOwnProperty(l_editorLovFld))
              // {
                // l_editorLovObjFld=l_editorLovObjTbl[l_editorLovFld];
                // fnSysLog("l_editorLovObjFld:"+JSON.stringify(l_editorLovObjFld));
                // l_editorParams={};
                // for (var l_key in l_editorLovObjFld) 
                // {
                  // fnSysLog("l_key:"+l_key);
                  // if (l_editorLovObjFld.hasOwnProperty(l_key)) 
                  // {
                      // l_editor="select";
                      // l_editorParams[l_key]=l_editorLovObjFld[l_key]["LOV_DESC"];

                  // }    
                // }
              // }
            // }
        // }
        // fnSysLog("l_editorParams:"+JSON.stringify(l_editorParams));
        // l_TempJsonObj=
        // { 
          // "field":l_DataArr[i][l_FieldObj["SEQ"]]
          // ,"sorter":l_Sorter
          // ,"title":l_DataArr[i][l_FieldObj["FIELD_DESC"]] 
          // ,"hozAlign":l_hozAlign
          // ,"headerFilter":l_headerFilter 
          // ,"validator":l_validator
          // ,"editor":l_editor
          // ,cellContext:fnCheckCellDblClick
        // };
        // if (l_formatter!="")
        // {
          // l_TempJsonObj["formatter"]=l_formatter;
        // }
        // if (l_editor=="select")
        // {
          // l_TempJsonObj["editor"]=l_editor;
          // l_TempJsonObj["validator"]="required";
          // /*l_TempJsonObj["formatter"]=fnFormatDataSource;*/
          // l_TempJsonObj["editorParams"]={values:l_editorParams};
        // }
        // l_TableDefArr[l_FieldTableCode].push(l_TempJsonObj);                
      // }
      
      // fnSysLog("l_TableDefArr:"+JSON.stringify(l_TableDefArr));
      // gAllObj["UserPrivileges"][pList]["TableField"]=JSON.parse(JSON.stringify(l_TableObj));
      // gAllObj["UserPrivileges"][pList]["TableFull"]=JSON.parse(JSON.stringify(l_FullObj));
      // gAllObj["UserPrivileges"][pList]["TableIndex"]=JSON.parse(JSON.stringify(l_IndexObj));
      // gAllObj["UserPrivileges"][pList]["TableDefArray"]=JSON.parse(JSON.stringify(l_TableDefArr));
      // gAllObj["UserPrivileges"][pList]["TableFieldArray"]=JSON.parse(JSON.stringify(l_TableArr));
      // return;
  // }      
  // if (pList=="GetUserCode")
  // {
      // l_TableObj={};
      // l_FieldObj={};
      // l_FullObj={};
      // l_IndexObj={};
      // for (k=1;k<l_FieldArr.length;k++)
      // {
        // l_FieldObj[l_FieldArr[k]["FieldName"]]=k;
      // }
      // gAllObj["UserPrivileges"][pList]={};
      // gAllObj["UserPrivileges"][pList]["FieldIndex"]=JSON.parse(JSON.stringify(l_FieldObj));
      // for (i=0;i<l_DataArr.length;i++)
      // {
        // l_DataSource=l_DataArr[i][l_FieldObj["DATA_SOURCE"]];
        // l_PurposeCode=l_DataArr[i][l_FieldObj["PURPOSE_CODE"]];
        // if (!l_TableObj.hasOwnProperty(l_DataSource))
        // {
          // l_TableObj[l_DataSource] ={};
          // l_FullObj[l_DataSource]  ={};
          // l_IndexObj[l_DataSource]  ={};
        // }
        // if (!l_TableObj[l_DataSource].hasOwnProperty(l_PurposeCode))
        // {
          // l_TableObj[l_DataSource][l_PurposeCode] ={};
          // l_FullObj[l_DataSource][l_PurposeCode]  ={};
          // l_IndexObj[l_DataSource][l_PurposeCode]  ={};
        // }        
        // l_TableObj[l_DataSource][l_PurposeCode][l_DataArr[i][l_FieldObj["LOV_SEQ"]]]=l_DataArr[i][l_FieldObj["LOV_CODE"]];
        // l_IndexObj[l_DataSource][l_PurposeCode][l_DataArr[i][l_FieldObj["LOV_CODE"]]]=
        // {
          // "LOV_SEQ":l_DataArr[i][l_FieldObj["LOV_SEQ"]],
          // "LOV_DESC":l_DataArr[i][l_FieldObj["LOV_DESC"]],
          // "MYCOLOR":l_DataArr[i][l_FieldObj["MYCOLOR"]],
          // "MYBACKGROUND":l_DataArr[i][l_FieldObj["MYBACKGROUND"]],
          // "MYTOOLTIP":l_DataArr[i][l_FieldObj["MYTOOLTIP"]]
        // }  ;
        // l_FullObj[l_DataSource][l_PurposeCode][l_DataArr[i][l_FieldObj["LOV_SEQ"]]]=l_DataArr[i];
      // }
      
      // gAllObj["UserPrivileges"][pList]["TableField"]=JSON.parse(JSON.stringify(l_TableObj));
      // gAllObj["UserPrivileges"][pList]["TableFull"]=JSON.parse(JSON.stringify(l_FullObj));
      // gAllObj["UserPrivileges"][pList]["TableIndex"]=JSON.parse(JSON.stringify(l_IndexObj));
      // return;
  // }          
  // if (pList=="GetUserMenu")
  // {
      // l_MenuArr=[];
      // l_Menu={};
      // l_SubMenu={};
      // l_Nodes=[];
      // l_MenuTables={};
      // l_FieldObj={};
      // for (k=1;k<l_FieldArr.length;k++)
      // {
        // l_FieldObj[l_FieldArr[k]["FieldName"]]=k;
      // }
      // gAllObj["UserPrivileges"][pList]={};
      // gAllObj["UserPrivileges"][pList]["FieldIndex"]=JSON.parse(JSON.stringify(l_FieldObj));
      // gAllObj["UserPrivileges"][pList]["OrgArr"]=JSON.parse(JSON.stringify(l_DataArr));
      // for (i=0;i<l_DataArr.length;i++)
      // {
        // if (l_DataArr[i]["10"]!=null)
        // {
          // l_MenuTables[l_DataArr[i]["5"]]={"MyTable":l_DataArr[i]["10"],"MyView":l_DataArr[i]["11"]}
        // }
        // if (l_DataArr[i]["6"]==null)
        // {
          // if (i>0)
          // {
            // l_Menu["nodes"]=JSON.parse(JSON.stringify(l_Nodes));
            // l_MenuArr.push(JSON.parse(JSON.stringify(l_Menu)));
          // }
          // l_Menu={          
                  // text: l_DataArr[i]["9"],
                  // icon: "fa "+l_DataArr[i]["13"],
                  // class:l_DataArr[i]["5"]+" clsMenuParent001",
                 // }; 
          // l_Nodes=[];
        // }
        // else 
        // {
          // l_SubMenu=
                // {          
                  // text: l_DataArr[i]["9"],
                  // icon: "fa "+l_DataArr[i]["13"],
                  // class:l_DataArr[i]["5"],
                // }; 
          // l_Nodes.push(JSON.parse(JSON.stringify(l_SubMenu)));      
        // }
      // }
      // if (i>0)
      // {
        // l_Menu["nodes"]=JSON.parse(JSON.stringify(l_Nodes));
        // l_MenuArr.push(JSON.parse(JSON.stringify(l_Menu)));
      // }
      
      // gAllObj["UserPrivileges"][pList]["MenuOrg"]=JSON.parse(JSON.stringify(l_DataArr));
      // gAllObj["UserPrivileges"][pList]["MenuArr"]=JSON.parse(JSON.stringify(l_MenuArr));

      // gAllObj["UserPrivileges"][pList]["MenuTable"]=JSON.parse(JSON.stringify(l_MenuTables));
      
      // gAllArr["SideMenuJsonText"] =gAllObj["UserPrivileges"][pList]["MenuArr"];
        // $('#divTreeMenu').bstreeview
          // (
            // { 
              // data: JSON.stringify(gAllArr["SideMenuJsonText"]),
              // indent:2
            // }
          // );
      // for (i=0;i<l_DataArr.length;i++)
      // {
        // if (l_DataArr[i]["6"]!=null)
        // {           
          // $(".bstreeview").on("click", "."+l_DataArr[i]["5"], function() {
                  // var classList = $(this).attr('class').split(/\s+/);
                  // $.each(classList, function(index, item) {
                      // if ((item != 'list-group-item') && (item != 'clsMenuParent001'))  {
                          // fnMenuClick(item);
                      // }
                  // });
                  
              // })        
        // }
      // }    
      // return;
  // }
// }
// function fnGetBkColor(pCol,pVal)
// {

              // l_return="";
              // l_ColumnName=pCol;
              // l_dataSource=pVal;
              // fnSysLog("Get Cell:"+l_ColumnName+"="+l_dataSource);  
              // l_ObjUserDef=JSON.parse(JSON.stringify(gAllObj["UserPrivileges"]));

              // l_ObjTableDef=JSON.parse(JSON.stringify(l_ObjUserDef["GetUserField"]["TableDefArray"])); 
              // l_ObjTableIndex=JSON.parse(JSON.stringify(l_ObjUserDef["GetUserField"]["TableField"])); 
              // l_ObjCodeIndex=JSON.parse(JSON.stringify(l_ObjUserDef["GetUserCode"]["TableIndex"])); 
              // l_CurrentTable=JSON.parse(JSON.stringify(gAllObj["CurrentMeta"]["MyTable"]));
              // l_CurrentField="";
              // l_CurrentFieldArr={};
              // l_NumCheck001=0;
              // if (l_ObjTableIndex.hasOwnProperty(l_CurrentTable))
              // {
                // l_NumCheck001+=1;
                // l_CurrentFieldArr=  l_ObjTableIndex[l_CurrentTable];
                // if (l_CurrentFieldArr.hasOwnProperty(l_ColumnName))
                // {
                  // l_CurrentField=  l_CurrentFieldArr[l_ColumnName];
                  // if (l_ObjCodeIndex.hasOwnProperty(l_CurrentTable))
                  // {
                    // l_NumCheck001+=1;
                    // l_ObjCodeTable=  l_ObjCodeIndex[l_CurrentTable];
                    // if (l_ObjCodeTable.hasOwnProperty(l_CurrentField))
                    // {
                       // l_NumCheck001+=1; 
                       // l_ObjCodeField=  l_ObjCodeTable[l_CurrentField];
                    // }
                  // }
                // }  
              // }
              // if (l_NumCheck001<4) 
              // {
                // return l_return;
              // }
              // fnSysLog("l_ObjCodeField:"+JSON.stringify(l_ObjCodeField));
              // if (l_ObjTableDef.hasOwnProperty(l_CurrentTable))
              // {
                // l_ArrCurrentTableFld=  l_ObjTableDef[l_CurrentTable];
                // if (l_ArrCurrentTableFld.hasOwnProperty(l_CurrentField))
                // {
                  // l_ObjCurrentFld=  l_ArrCurrentTableFld[l_CurrentField];
                  // if (l_ObjCurrentFld.hasOwnProperty("editorParams"))
                  // {
                    // l_ObjCurrentLov=  l_ObjCurrentFld["editorParams"];
                    // if (l_ObjCurrentLov.hasOwnProperty("values"))
                    // {
                      // l_ObjCurrentValues=  l_ObjCurrentLov["values"];
                      // if (l_ObjCurrentValues.hasOwnProperty(l_dataSource))
                      // {
                        // l_ObjCurrentValueFinal=  l_ObjCurrentValues[l_dataSource];
                        // if (l_ObjCurrentValueFinal.hasOwnProperty("MYBACKGROUND"))
                        // {
                          // if ((l_ObjCurrentValueFinal["MYBACKGROUND"]!=null) || (l_ObjCurrentValueFinal["MYBACKGROUND"]!=""))
                          // {
                              // //l_CellEle.style.backgroundColor = l_ObjCurrentValueFinal["MYBACKGROUND"];        
                              // l_return = l_ObjCurrentValueFinal["MYBACKGROUND"];        
                          // }                          
                        // }
                        
                      // }
                    // }
                  // }
                // } 
              // }
              
              // return l_return;
// }
// function fnFormatDataSource(cell)
  // {
              // var l_dataSource = cell.getValue();
              
              // var l_CellEle=cell.getElement();

              // var l_ColumnName=$(l_CellEle).attr('tabulator-field');
              
              // l_CellEle.style.backgroundColor="red";
              // return l_dataSource;              
              // l_bkCOLOR="";  
              // l_bkCOLOR=fnGetBkColor(l_ColumnName,l_dataSource);
              // if (l_bkCOLOR!="")
              // {
                // l_CellEle.style.backgroundColor=l_bkCOLOR;
              // }
              // return l_dataSource;              
  // }  
// function fnPrepareReport (pData)
// {
    // if (!pData.hasOwnProperty("Data"))
    // {
      // return;
    // }
    // l_DataArr=pData["Data"];
    // if (l_DataArr.length <=0)
    // {
      // return;
    // }      
    // l_MainObj=l_DataArr[0];

    // fnSysLog('l_MainObj:'+JSON.stringify(l_MainObj));

    // if (!pData.hasOwnProperty("UserHeader"))
    // {
      // return;
    // }     

    // l_UserHeader=pData["UserHeader"];
    // l_report=l_UserHeader["TableName"];
    // l_user=l_UserHeader["User"];

    // l_RuleObj=gAllObj["UserPrivileges"]["GetTableRules"]["TableRules"];

    
    // gAllObj["ReportData"]["Current"]={"ReportCode":l_report,"OrgData":JSON.parse(JSON.stringify(l_MainObj))};
    // gAllObj["ReportData"][l_report]={};
    
    // gAllObj["ReportMeta"]["Current"]={"ReportCode":l_report};
    // gAllObj["ReportMeta"][l_report]={};
    // gAllObj["ReportMeta"][l_report]["Org"]={};
    // gAllObj["ReportMeta"][l_report]["KeyVal"]={};

    // fnReportKeyVal001("CRITERIA_LIST",l_MainObj);
    // fnReportKeyVal001("BUCKET_LIST",l_MainObj);
    // fnReportKeyVal001("DATA_LIST",l_MainObj);
    // fnReportKeyVal001("COLGROUP_LIST",l_MainObj);
    // fnReportKeyVal001("REPORTONLY_LIST",l_MainObj);




    // fnReportBuildMeta001("COLGROUP_LIST",l_MainObj);
    // l_ColList=gAllObj["ReportMeta"][l_report]["KeyVal"]["REPORTONLY_LIST"];
    
    // //fnSysLog('gAllObj["ReportMeta"][l_report]["KeyVal"]:'+JSON.stringify(gAllObj["ReportMeta"][l_report]["KeyVal"]));
 
  
    // gAllObj["CurrentColorCols"]={};
    // l_report_view="";
    // if (l_MainObj.hasOwnProperty("TABLE_NAME"))
    // {
      // l_report_view=l_MainObj["TABLE_NAME"];
    // }
    // fnSysLog('l_report_view:'+l_report_view);
    // if (l_RuleObj.hasOwnProperty(l_report_view))
    // {
       // l_colorcolumn="";
       // l_viewrule=l_RuleObj[l_report_view];
       // if (l_viewrule.hasOwnProperty("ColorColumn"))
       // {
          // l_colorcolumn=l_viewrule["ColorColumn"];
       // }

       // if (l_ColList.hasOwnProperty(l_colorcolumn))
        // {
          // l_Index=l_ColList[l_colorcolumn]; 
          // l_strIndex=l_Index+"";
          // if (l_Index!=null)
          // {
            // gAllObj["CurrentColorCols"][l_strIndex]=l_strIndex;
          // }
        // }      
    // }     
    // fnSysLog('l_colorcolumn:'+l_colorcolumn);
    // fnSysLog('CurrentColorCols:'+JSON.stringify(gAllObj["CurrentColorCols"]));
    // fnReportBuildData001();
    // fnSysLog('ReportData:'+JSON.stringify(gAllObj["ReportData"]));
    // fnSysLog('ReportMeta:'+JSON.stringify(gAllObj["ReportMeta"]));



    // fnReportTableDisplay (l_report);

// }

// function fnReportColname2Val(pColname,pObj,pKey)
// {
  // l_report=gAllObj["ReportMeta"]["Current"]["ReportCode"];
  // l_result="";
  // if (!gAllObj["ReportMeta"][l_report]["KeyVal"].hasOwnProperty(pKey))
  // {
    // return l_result;
  // }
  // l_ColList=gAllObj["ReportMeta"][l_report]["KeyVal"][pKey];
  // if (!l_ColList.hasOwnProperty(pColname))
  // {
    // return l_result;
  // }  
  // l_Index=l_ColList[pColname];
  // if (pObj.hasOwnProperty(l_Index))
  // {
    // l_result=pObj[l_Index];
  // }    
  // return l_result;
// }
// function fnReportBuildData001()
// {
  // l_result ={};

  // l_report=gAllObj["ReportMeta"]["Current"]["ReportCode"];
  // l_objCurrent=gAllObj["ReportData"]["Current"]["OrgData"];

  
  // if (l_objCurrent.hasOwnProperty("REPORTONLY_LIST"))
  // {
    // l_data=gAllObj["ReportData"]["Current"]["OrgData"]["REPORTONLY_LIST"]["Data"];
    // gAllObj["ReportData"][l_report]["ReportTree"]=JSON.parse(JSON.stringify(l_data));
    // return ;
  // }
  // l_data=gAllObj["ReportData"]["Current"]["OrgData"]["DATA_LIST"]["Data"];
  // l_ValKey=gAllObj["ReportMeta"][l_report]["KeyVal"]["DATA_LIST"];
  // l_ColumnArray=gAllObj["ReportMeta"][l_report]["ColumnObjectArray"];
  

    // l_DataArr=[];
    // l_ChartArr=[];
    // l_ChartObjArr={};
    // l_DataObj={};
    // l_IndexObj=[];
    // l_DadChild ={};
    // l_ChildDad ={};
    // l_DescObj ={};    
    // l_RowObj={};
    // l_ChartObj={};

    // l_ChartKeyArr=[];
    // l_ChartDescArr=[];
    // l_ChartParentArr=[];
    // l_ChartValArr=[];
    // l_TreeDataArr={rootnode:"0",treenodes:{}};
    // l_DataObj={rootnode:"0",treenodes:{}};

    // l_NodeArr=[];
    // l_LinkArr=[];
    // l_IndexObj={};
    // l_NodeDataObj={};

    // l_MyID=0;
    // if (l_data.length>0)
    // {
      // l_MyID=l_data[0]["1"];
    // }
    // fnSysLog("l_data.length="+l_data.length);
    // for (i=0;i<l_data.length;i++)
    // {
      
      // if (l_MyID!=l_data[i]["1"])
      // {
          // l_DataArr.push(JSON.parse(JSON.stringify(l_RowObj)));
          
          // l_MyID=l_data[i]["1"];

             

          // l_ChartKeyArr.push(l_Val_MyID);
          // l_ChartDescArr.push(l_Val_Desc);
          // l_ChartParentArr.push(l_Val_Parent);
          // l_ChartValArr.push(l_Val_Value);


          // if (!l_TreeDataArr["treenodes"].hasOwnProperty(l_Val_MyID))
          // {
             // l_TreeDataArr["treenodes"][l_Val_MyID]={};
             // l_TreeDataArr["treenodes"][l_Val_MyID]["children"]=[];
          // }
          // l_TreeDataArr["treenodes"][l_Val_MyID]["id"] =l_Val_MyID;
          // l_TreeDataArr["treenodes"][l_Val_MyID]["title"]    =l_Val_LevelIndex;
          // l_TreeDataArr["treenodes"][l_Val_MyID]["name"]    =l_Val_Desc;
          // if (l_Val_Parent!=null)
          // {
            // if (!l_TreeDataArr["treenodes"].hasOwnProperty(l_Val_Parent))
            // {
               // l_TreeDataArr["treenodes"][l_Val_Parent]={};
               // l_TreeDataArr["treenodes"][l_Val_Parent]["children"]=[];
            // }
            // l_TreeDataArr["treenodes"][l_Val_Parent]["children"].push(JSON.parse(JSON.stringify(l_TreeDataArr["treenodes"][l_Val_MyID])));
          // }
          // if (l_Val_TreeLevel=="1")
          // {
            // l_TreeDataArr["rootnode"]    =l_Val_MyID;  
          // }


          // if (!l_DataObj["treenodes"].hasOwnProperty(l_Val_MyID))
          // {
             // l_DataObj["treenodes"][l_Val_MyID]={};
             // l_DataObj["treenodes"][l_Val_MyID]["children"]=[];
          // }
          // l_DataObj["treenodes"][l_Val_MyID]["data"] =JSON.parse(JSON.stringify(l_RowObj));
          // l_DataObj["treenodes"][l_Val_MyID]["id"]    =l_Val_MyID;
          // if (l_Val_Parent!=null)
          // {
            // if (!l_DataObj["treenodes"].hasOwnProperty(l_Val_Parent))
            // {
               // l_DataObj["treenodes"][l_Val_Parent]={};
               // l_DataObj["treenodes"][l_Val_Parent]["children"]=[];
            // }
            // l_DataObj["treenodes"][l_Val_Parent]["children"].push(JSON.parse(JSON.stringify(l_DataObj["treenodes"][l_Val_MyID])));
          // }
          // if (l_Val_TreeLevel=="1")
          // {
            // l_DataObj["rootnode"]    =l_Val_MyID;  
          // }

          // l_RowObj={};
          // l_NodeDataObj=
          // {
            // "MYID":l_Val_MyID,"CRITERIA_CODE":l_Val_Desc,"CRITERIA_NUMBER":l_Acy_Value
            // ,"CRITERIA_LEVEL_INDEX":l_Val_LevelIndex
            // ,"PARENT_ID":l_Val_Parent
            // ,"TREE_LEVEL":l_Val_TreeLevel
            // ,"id":l_NodeArr.length
          // } 
          // l_IndexObj[l_Val_MyID]=l_NodeArr.length;
          // l_NodeArr.push(JSON.parse(JSON.stringify(l_NodeDataObj)));
          
      // }   
      
          // l_fieldName="MYID";
          // l_Val_MyID=fnReportColname2Val(l_fieldName,l_data[i],"DATA_LIST");
          // l_fieldName="CRITERIA_CODE";
          // l_Val_Desc=fnReportColname2Val(l_fieldName,l_data[i],"DATA_LIST");      
          // l_fieldName="CRITERIA_NUMBER";
          // l_Val_Value=fnReportColname2Val(l_fieldName,l_data[i],"DATA_LIST");
          // l_fieldName="ACY_AMOUNT";
          // l_Acy_Value=fnReportColname2Val(l_fieldName,l_data[i],"DATA_LIST");             
          // l_fieldName="CRITERIA_LEVEL_INDEX";
          // l_Val_LevelIndex=fnReportColname2Val(l_fieldName,l_data[i],"DATA_LIST");                  
          // l_fieldName="PARENT_ID";
          // l_Val_Parent=fnReportColname2Val(l_fieldName,l_data[i],"DATA_LIST");  
          // l_fieldName="TIME_BUCKET";       
          // l_Val_Bucket=fnReportColname2Val(l_fieldName,l_data[i],"DATA_LIST");         
          // l_fieldName="TREE_LEVEL";       
          // l_Val_TreeLevel=fnReportColname2Val(l_fieldName,l_data[i],"DATA_LIST");        
          // l_fieldName="TREE_PATH_ID";       
          // l_Val_TreePath=fnReportColname2Val(l_fieldName,l_data[i],"DATA_LIST");               


          // if (l_Val_LevelIndex==null)
          // {
            // l_Val_LevelIndex=" ";
          // }

      // for (j=0;j<l_ColumnArray.length;j++)
      // {          
          // if ((l_ColumnArray[j]["BUCKET_CODE"]==null)&&(l_ColumnArray[j]["COLUMN_CODE"]!=null))
          // {

              // l_fieldName=l_ColumnArray[j]["COLUMN_CODE"];  
              // l_fieldValue=fnReportColname2Val(l_fieldName,l_data[i],"DATA_LIST");
              // l_RowObj[l_ColumnArray[j]["COLUMN_ID"]]= l_fieldValue;
              // if (l_fieldName=="CRITERIA_NUMBER")
              // {
                // l_RowObj[l_ColumnArray[j]["COLUMN_ID"]]= l_Acy_Value;
              // } 
                     
          // }
          // else if (l_ColumnArray[j]["BUCKET_CODE"]!=null)
          // {
              // if (l_ColumnArray[j]["BUCKET_CODE"]==l_Val_Bucket)
              // {
                  
                  // l_RowObj[l_ColumnArray[j]["COLUMN_ID"]]= l_Acy_Value;        
                  // l_RowObj[l_ColumnArray[j]["COLUMN_ID"]+"01"]= l_Acy_Value;        
              // }      
          // }

      // } 
      

    // }

    // {
        // l_DataArr.push(JSON.parse(JSON.stringify(l_RowObj)));
        // l_ChartKeyArr.push(l_Val_MyID);
        // l_ChartDescArr.push(l_Val_Desc);
        // l_ChartParentArr.push(l_Val_Parent);
        // l_ChartValArr.push(l_Val_Value);

          // if (!l_TreeDataArr["treenodes"].hasOwnProperty(l_Val_MyID))
          // {
             // l_TreeDataArr["treenodes"][l_Val_MyID]={};
             // l_TreeDataArr["treenodes"][l_Val_MyID]["children"]=[];
          // }

          // l_TreeDataArr["treenodes"][l_Val_MyID]["id"] =l_Val_MyID;
          // l_TreeDataArr["treenodes"][l_Val_MyID]["title"]    =l_Val_LevelIndex;
          // l_TreeDataArr["treenodes"][l_Val_MyID]["name"]    =l_Val_Desc;
          // if (l_Val_Parent!=null)
          // {
            // if (!l_TreeDataArr["treenodes"].hasOwnProperty(l_Val_Parent))
            // {
               // l_TreeDataArr["treenodes"][l_Val_Parent]={};
               // l_TreeDataArr["treenodes"][l_Val_Parent]["children"]=[];
            // }
            // l_TreeDataArr["treenodes"][l_Val_Parent]["children"].push(JSON.parse(JSON.stringify(l_TreeDataArr["treenodes"][l_Val_MyID])));
          // }
          // if (l_Val_TreeLevel=="1")
          // {
            // l_TreeDataArr["rootnode"]    =l_Val_MyID;  
          // }        


          // if (!l_DataObj["treenodes"].hasOwnProperty(l_Val_MyID))
          // {
             // l_DataObj["treenodes"][l_Val_MyID]={};
             // l_DataObj["treenodes"][l_Val_MyID]["children"]=[];
          // }
          // l_DataObj["treenodes"][l_Val_MyID]["data"] =JSON.parse(JSON.stringify(l_RowObj));
          // l_DataObj["treenodes"][l_Val_MyID]["id"]    =l_Val_MyID;
          // if (l_Val_Parent!=null)
          // {
            // if (!l_DataObj["treenodes"].hasOwnProperty(l_Val_Parent))
            // {
               // l_DataObj["treenodes"][l_Val_Parent]={};
               // l_DataObj["treenodes"][l_Val_Parent]["children"]=[];
            // }
            // l_DataObj["treenodes"][l_Val_Parent]["children"].push(JSON.parse(JSON.stringify(l_DataObj["treenodes"][l_Val_MyID])));
          // }
          // if (l_Val_TreeLevel=="1")
          // {
            // l_DataObj["rootnode"]    =l_Val_MyID;  
          // }


          // l_NodeDataObj=
          // {
            // "MYID":l_Val_MyID,"CRITERIA_CODE":l_Val_Desc,"CRITERIA_NUMBER":l_Acy_Value
            // ,"CRITERIA_LEVEL_INDEX":l_Val_LevelIndex
            // ,"PARENT_ID":l_Val_Parent
            // ,"TREE_LEVEL":l_Val_TreeLevel
            // ,"id":l_NodeArr.length
          // } 
          // l_IndexObj[l_Val_MyID]=l_NodeArr.length;
          // l_NodeArr.push(JSON.parse(JSON.stringify(l_NodeDataObj)));
          

    // }

    // for (i=0;i<l_NodeArr.length;i++)
    // {
      // l_NodeObj=l_NodeArr[i];
      // if ((l_IndexObj.hasOwnProperty(l_NodeObj["PARENT_ID"])))
      // {
        // l_ParentIdx=l_IndexObj[l_NodeObj["PARENT_ID"]];
        // if (i!=l_ParentIdx)
        // {
            // l_LinkArr.push({source:i,target:l_ParentIdx,value:i});   
        // }
          
      // }
    // }
    
    // l_ChartObjArr={KeyArr:l_ChartKeyArr,DescArr:l_ChartDescArr,ParentArr:l_ChartParentArr,ValArr:l_ChartValArr};

    // l_ChartTree={};
    // if (l_TreeDataArr["rootnode"]!="0")
    // {
      // l_ChartTree=fnBuildTree(l_TreeDataArr["rootnode"],l_TreeDataArr["treenodes"]);
      // l_ReportTree=fnBuildTreeReport(l_DataObj["rootnode"],l_DataObj["treenodes"]); 
    // }
    

    // gAllObj["ReportData"][l_report]["ReportTree"]=JSON.parse(JSON.stringify(l_ReportTree));
    // gAllObj["ReportData"][l_report]["ChartTree"]=JSON.parse(JSON.stringify(l_ChartTree));
    // gAllObj["ReportData"][l_report]["DataArray"]=JSON.parse(JSON.stringify(l_DataArr));
    // gAllObj["ReportData"][l_report]["ChartArray"]=JSON.parse(JSON.stringify(l_ChartObjArr));
    // gAllObj["ReportData"][l_report]["TreeNodeArr"]=JSON.parse(JSON.stringify(l_NodeArr));
    // gAllObj["ReportData"][l_report]["TreeLinkArr"]=JSON.parse(JSON.stringify(l_LinkArr));

    // fnSysLog("l_DataArr="+JSON.stringify(l_DataArr));
    // fnSysLog("l_DataObj="+JSON.stringify(l_DataObj));
    // fnSysLog("l_ReportTree="+JSON.stringify(l_ReportTree));
    // fnSysLog("l_TreeDataArr="+JSON.stringify(l_TreeDataArr));

// }

// function fnBuildTree(pId,pJsonTree)
// {
  
  // var l_NodeArr=pJsonTree[pId];
  // var l_ReJson={};
  // l_ReJson["text"]={"name":l_NodeArr["name"],"title":l_NodeArr["title"]};
  // l_ReJson["HTMLclass"]="first-draw"; 
  // if (l_NodeArr.hasOwnProperty("children"))
  // {
    // var l_childArr=l_NodeArr["children"];
    // //fnSysLog("ChartTree["+pId+"].childCount="+l_childArr.length);
    // if (l_childArr.length>0)
    // {
      // l_ReJson["children"]=[];  
    // }
    
    // var i=0;
    // for (i=0;i<l_childArr.length;i++)
    // {
      // var l_childID=l_childArr[i]["id"];
      // var l_childObj=fnBuildTree(l_childID,pJsonTree);
      // l_ReJson["children"].push(JSON.parse(JSON.stringify(l_childObj)));
    // }    
  // }  
  // //fnSysLog("ChartTree["+pId+"]="+JSON.stringify(l_ReJson));
  // return l_ReJson;
// }

// function fnBuildTreeReport(pId,pJsonTree)
// {
  // var l_NodeArr=pJsonTree[pId];
  // var l_ReJson={};
  // l_ReJson=JSON.parse(JSON.stringify(l_NodeArr["data"])); 
  // if (l_NodeArr.hasOwnProperty("children"))
  // {
    // var l_childArr=l_NodeArr["children"];
    // //fnSysLog("ChartTree["+pId+"].childCount="+l_childArr.length);
    // if (l_childArr.length>0)
    // {
      // l_ReJson["_children"]=[];  
    // }
    
    // var i=0;
    // for (i=0;i<l_childArr.length;i++)
    // {
      // var l_childID=l_childArr[i]["id"];
      // var l_childObj=fnBuildTreeReport(l_childID,pJsonTree);
      // l_ReJson["_children"].push(JSON.parse(JSON.stringify(l_childObj)));
    // }    
  // }  
  // //fnSysLog("ChartTree["+pId+"]="+JSON.stringify(l_ReJson));
  // return l_ReJson;
// }
// function fnDisplayDialog()
// {
    // gDialog = $( "#divUploadDialog" ).dialog({
      // autoOpen: true,      
      // modal: true,
      // height: 350,
      // width: 350,
      // /*      
      // buttons: {
        // Cancel: function() {
          // gDialog.dialog( "close" );
        // }
      // }
      // */
    // });
// }

// function fnCommonAssignJson(pSrc,pDest)
// {
  // var l_Dest=pDest;
  // for (var l_key in pSrc)
  // {
    // if ((pSrc.hasOwnProperty(l_key))&&(l_key!="formatter")) {
         // l_Dest[l_key]=pSrc[l_key];
    // }
  // }
  // return l_Dest;
// }
// function fnReportBuildMeta001(pKey,pObj)
// {
  // l_result ={};
  // if (!pObj.hasOwnProperty(pKey))
  // {
      // return;
  // }


  // l_report=gAllObj["ReportMeta"]["Current"]["ReportCode"];
  // l_data=pObj[pKey]["Data"];
  // l_ValKey=gAllObj["ReportMeta"][l_report]["KeyVal"][pKey];
  // l_IdxKeyArr=gAllObj["ReportMeta"][l_report]["Org"][pKey];
  // l_objCurrent=gAllObj["ReportData"]["Current"]["OrgData"];
  
  // if (pKey=="COLGROUP_LIST")
  // {       
    // l_ColumnArr=[];
    // l_ColumnObj={};
    // l_IndexObj=[];
    // l_DadChild ={};
    // l_ChildDad ={};
    // l_DescObj ={};    
    // l_ColumnObjArr=[];

    // //fnSysLog("l_data.length="+l_data.length);
    // for (i=0;i<l_data.length;i++)
    // {
      // l_fieldMYID=fnReportColname2Val("COLUMN_ID",l_data[i],pKey);
      // l_fieldPARENTID=fnReportColname2Val("PARENT_ID",l_data[i],pKey);
      // l_fieldCOLDESC=fnReportColname2Val("COLUMN_DESC",l_data[i],pKey);
      // l_fieldCOL_OTHER_DESC=fnReportColname2Val("COLUMN_OTHER_DESC",l_data[i],pKey);      
      // l_ChildDad[l_fieldMYID]={"MyParent":l_fieldPARENTID,"MyDesc":l_DescObj};
      // l_MyObj={};
      // for (var j in l_data[i])
      // {
          
          // if ((l_data[i].hasOwnProperty(j))&&(l_IdxKeyArr.hasOwnProperty(j)))
          // {
              // l_Idx2Key= l_IdxKeyArr[j].FieldName; 
              // l_MyObj[l_Idx2Key]=  l_data[i][j];
          // }   
          
      // } 
      // l_ColumnObjArr.push(l_MyObj);
      
      // //fnSysLog("l_data["+i+"].l_fieldMYID="+l_fieldMYID);  
      // //fnSysLog("l_data["+i+"].l_fieldPARENTID="+l_fieldPARENTID);  
      // //fnSysLog("l_data["+i+"].l_fieldCOLDESC="+l_fieldCOLDESC);  
      // //fnSysLog("l_data["+i+"].l_fieldCOL_OTHER_DESC="+l_fieldCOL_OTHER_DESC);  

      // l_IndexObj[l_fieldMYID]=i;      
      // if (!l_ColumnObj.hasOwnProperty(l_fieldMYID))
      // {
          // l_ColumnObj[l_fieldMYID]={ field:l_fieldMYID   ,title:l_fieldCOLDESC ,hozAlign:"right",width:"14px" };  
          // if (gReportFlagFilter==1)
          // {
            // l_ColumnObj[l_fieldMYID]["headerFilter"]="input";
          // }
          // if (l_fieldPARENTID==null)
          // {
            // if (l_fieldMYID=="CRITERIA_INDEX")
            // {
              // l_ColumnObj[l_fieldMYID]["width"]="8px";

            // }
            // else 
            // {
              // l_ColumnObj[l_fieldMYID]["width"]="25px";
            // }
            
            // l_ColumnObj[l_fieldMYID]["hozAlign"]="left";
            // l_ColumnObj[l_fieldMYID]["formatter"]="textarea";
            // if (l_fieldMYID=="CRITERIA_VALUE")
            // {
              // l_ColumnObj[l_fieldMYID]["formatter"]="money";
            // }            
          // }
          // else 
          // {
            // l_ColumnObj[l_fieldMYID]["formatter"]="money";
          // }
      // } 
      // else 
      // {
          // l_ColumnObj[l_fieldMYID]["title"]=l_fieldCOLDESC;

      // }
      
      // if (l_fieldCOL_OTHER_DESC!=null)
      // {
        // l_ColumnObj[l_fieldMYID]["columns"]=[{ field:l_fieldMYID+"01"   ,title:l_fieldCOL_OTHER_DESC ,hozAlign:"right",width:"14px","formatter":"money"}];
      // }      
      

  
    


      // if (l_fieldPARENTID!=null)
      // {
        // if (l_DadChild.hasOwnProperty(l_fieldPARENTID))
        // {
          // l_DadChild[l_fieldPARENTID][l_fieldMYID] =l_fieldCOLDESC;  
        // }
        // else
        // {
          // l_DadChild[l_fieldPARENTID]={};    
        // }        
        // if (!l_ColumnObj.hasOwnProperty(l_fieldPARENTID))
        // {
            // l_ColumnObj[l_fieldPARENTID]={ field:l_fieldPARENTID  ,title:l_fieldCOLDESC ,hozAlign:"right"};  
            // l_ColumnObj[l_fieldPARENTID]["columns"]=[];
        // }          
        // l_ColumnObj[l_fieldPARENTID]["columns"].push(JSON.parse(JSON.stringify(l_ColumnObj[l_fieldMYID])));
      // }      
    // }
    // for (i=0;i<l_data.length;i++)
    // {    
      // l_fieldMYID=fnReportColname2Val("COLUMN_ID",l_data[i],pKey);
      // l_fieldPARENTID=fnReportColname2Val("PARENT_ID",l_data[i],pKey);
      // l_fieldCOLDESC=fnReportColname2Val("COLUMN_DESC",l_data[i],pKey);      
      // l_fieldCOL_OTHER_DESC=fnReportColname2Val("COLUMN_OTHER_DESC",l_data[i],pKey);
      
      // if (l_objCurrent.hasOwnProperty("REPORTONLY_LIST"))
      // {
        // l_tempCols={"formatter":function (cell)
                              // {
                                          // var l_org_value = cell.getValue();
                                          // var l_value=l_org_value.toLowerCase();
                                          // var l_gBGColor=gAllObj["BackgroundColor"];
                                          
                                          // if(l_gBGColor.hasOwnProperty(l_value)){
                                              // fnSysLog("formatter~l_value="+l_value);
                                              // cell.getElement().css({"background-color":l_gBGColor[l_value]});
                                          // }
                                  
                                          
                                          // return l_org_value;
                              // }
                  // };
        // l_tempOrgCols=l_ColumnObj[l_fieldMYID];
        // fnSysLog("Before~l_tempCols="+JSON.stringify(l_tempCols));
        // l_tempCols=fnCommonAssignJson(l_tempOrgCols,l_tempCols);
        // fnSysLog("After~l_tempCols="+JSON.stringify(l_tempCols));
        // l_ColumnObj[l_fieldMYID]=l_tempCols;
      // } 

      // if (l_fieldPARENTID==null)
      // {
          // l_ColumnArr.push(l_ColumnObj[l_fieldMYID]);
      // }      
    // }    
    // gAllObj["ReportMeta"][l_report]["ColumnArray"]=JSON.parse(JSON.stringify(l_ColumnArr));

    // gAllObj["ReportMeta"][l_report]["ColumnObjectArray"]=JSON.parse(JSON.stringify(l_ColumnObjArr));    
    // //fnSysLog("l_ColumnArr="+JSON.stringify(l_ColumnArr));
    // //fnSysLog("l_ColumnObjArr="+JSON.stringify(l_ColumnObjArr));
    
    

    // return;
  // }  

  
// }
// function fnReportKeyVal001(pKey,pObj)
// {
  // l_result ={};
  // l_descArr ={};
  // l_report=gAllObj["ReportMeta"]["Current"]["ReportCode"];
  // if (!pObj.hasOwnProperty(pKey))
  // {
    // return;
  // }
  // l_data=pObj[pKey]["FieldList"];
  // gAllObj["ReportMeta"][l_report]["Org"][pKey]=JSON.parse(JSON.stringify(l_data));
  // for (i=0;i<l_data.length;i++)
  // {
    // l_result[l_data[i]["FieldName"]]=i;
  // }
  // gAllObj["ReportMeta"][l_report]["KeyVal"][pKey]=JSON.parse(JSON.stringify(l_result));
// }
// function fnDisplaySunChart001()
// {
  // $("#divChartProduct").html("");
  // $("#divChartProduct").show();
  // l_SunburstJson=JSON.parse(JSON.stringify(gAllArr["DataTables"]["Products001"]));

  // l_report=gAllObj["ReportMeta"]["Current"]["ReportCode"];
  // l_data=JSON.parse(JSON.stringify(gAllObj["ReportData"][l_report]["ChartArray"]));

  // l_SunburstJson[0]["ids"]=l_data["KeyArr"];
  // l_SunburstJson[0]["labels"]=l_data["DescArr"];
  // l_SunburstJson[0]["parents"]=l_data["ParentArr"];
  // l_SunburstJson[0]["values"]=l_data["ValArr"];

  // fnSysLog("l_SunburstJson:"+JSON.stringify(l_SunburstJson));        
  // fnSysLog("l_data:"+JSON.stringify(l_data));        

  // Plotly.newPlot('divChartProduct', l_SunburstJson, gAllArr["DefTables"]["Products001"]);


// }
// function fnDisplayRelationChart001(pID)
// {
  
  // l_Id="#"+pID;
  // //fnDisplayDialog();
  // $(l_Id).html("");
  // $(l_Id).show();
  // fnDrawForcePieChart001 (gAllObj["SampleCharts"]["ProgressForceChart001"],pID);
  
// }
// function fnInitDialogChart001()
// {
  // fnSysLog("fnInitDialogChart001:Start"); 
  // l_Data=gAllObj["SampleCharts"]["RadialChart001"];
  // gAllObj["GlobalCharts"]["DialogSunChart"] = new ApexCharts(document.querySelector("#divFileProgress"), l_Data);
  // gAllObj["GlobalCharts"]["DialogSunChart"].render();  
// }
// function fnDisplayDialogSunChart001()
// {
  
  // //$("#divFileProgress").show();
  // //fnSysLog("fnDisplayDialogSunChart001:start");
  // l_SunburstJson=JSON.parse(JSON.stringify(gAllArr["DataTables"]["Progress001"]));


  // if (gAllObj["UploadCount"]["upload"]["sum"]!=0)
  // {
    // gAllObj["UploadProgress2"]["data"]["datasets"][0]["data"][0]=100*gAllObj["UploadCount"]["upload"]["done"]/gAllObj["UploadCount"]["upload"]["sum"];
  // }
  // else
  // {
    // gAllObj["UploadProgress2"]["data"]["datasets"][0]["data"][0]=0;
  // }

  // if (gAllObj["UploadCount"]["check"]["sum"]!=0)
  // {
    // gAllObj["UploadProgress2"]["data"]["datasets"][1]["data"][0]=100*gAllObj["UploadCount"]["check"]["done"]/gAllObj["UploadCount"]["check"]["sum"];
  // }
  // else
  // {
    // gAllObj["UploadProgress2"]["data"]["datasets"][1]["data"][0]=0;
  // }

  // if (gAllObj["UploadCount"]["insert"]["sum"]!=0)
  // {
    // gAllObj["UploadProgress2"]["data"]["datasets"][2]["data"][0]=100*gAllObj["UploadCount"]["insert"]["done"]/gAllObj["UploadCount"]["insert"]["sum"];
    // gAllObj["UploadProgress2"]["data"]["datasets"][3]["data"][0]=100*gAllObj["UploadCount"]["insert"]["fail"]/gAllObj["UploadCount"]["insert"]["sum"];
  // }
  // else
  // {
    // gAllObj["UploadProgress2"]["data"]["datasets"][2]["data"][0]=0;
  // }    
  // l_SunBusrtData=JSON.parse(JSON.stringify(gAllObj["UploadProgress2"]));
  // //fnSysLog("l_SunBusrtData:"+JSON.stringify(l_SunBusrtData)); 
  // l_data=
  // {
    // "FileDone":l_SunBusrtData["data"]["datasets"][0]["data"][0],
    // "CheckDone":l_SunBusrtData["data"]["datasets"][1]["data"][0],
    // "DataDone":l_SunBusrtData["data"]["datasets"][2]["data"][0],
    // "DataFail":l_SunBusrtData["data"]["datasets"][3]["data"][0],
  // };

  // l_layout=JSON.parse(JSON.stringify(gAllArr["DefTables"]["Progress001"]));

  // l_FinalData=[l_data["DataDone"], l_data["CheckDone"],l_data["FileDone"]];

  // //fnSysLog("l_FinalData:"+JSON.stringify(l_FinalData));        
  // //fnSysLog("l_data:"+JSON.stringify(l_data));        
  // if (!gAllObj["GlobalCharts"].hasOwnProperty("DialogSunChart"))
  // {
    // fnInitDialogChart001();   
  // }
  // //Plotly.newPlot('divFileProgress', l_SunburstJson, l_layout);
  // gAllObj["GlobalCharts"]["DialogSunChart"].updateSeries(l_FinalData);
// }
// function fnData2Meta(pData)
// {
  // l_FieldArr=pData["Data"][0]["FieldList"];
  // l_DataArr=pData["Data"][0]["Data"];
  // l_FieldIdxJson={};
  // for (i=0;i<l_FieldArr.length;i++)
  // {
    // l_FieldIdxJson[l_FieldArr[i].FieldName]=i;
  // }
  // fnSysLog("l_FieldIdxJson:"+JSON.stringify(l_FieldIdxJson)); 
  // gAllObj["CurrentData2Meta"]["Meta"]={};
  // gAllObj["CurrentData2Meta"]["Data"]={};
  // gAllObj["CurrentData2Meta"]["Data"]["Origin"]=l_DataArr;
  // gAllObj["CurrentData2Meta"]["Meta"]["FieldList"]=l_FieldArr;
  // gAllObj["CurrentData2Meta"]["Meta"]["FieldIndex"]=l_FieldIdxJson;
// }
// function fnMeta2TreeChart()
// {
  // l_FieldIdxJson=gAllObj["CurrentData2Meta"]["Meta"]["FieldIndex"];
  // l_DataArr=gAllObj["CurrentData2Meta"]["Data"]["Origin"];
  // l_NodesObj={};
  // l_TableObj={};
  // l_FieldObj={};
  // l_RoleObj={};
  // l_NodesArray=[];
  // l_LinksArray=[];
  // l_PIIObj={};
  // l_TreeType=gAllObj["KeyVal"]["TreeType"];
  // fnSysLog("l_TreeType:"+l_TreeType);
  // for (i=0;i<l_DataArr.length;i++)
  // {
    // l_NodeIdx=0;
    // l_rowJson=l_DataArr[i];
    // l_RoleCode=l_rowJson[l_FieldIdxJson["ROLECODE"]];
    // l_TableName=l_rowJson[l_FieldIdxJson["FINAL_TABLE_DESC"]];
    // l_ColumnName=l_rowJson[l_FieldIdxJson["FINAL_FIELD_DESC"]];
    // l_FieldGroup=l_rowJson[l_FieldIdxJson["PROTECT_FIELDTYPE"]];
    // l_FieldProtect=l_rowJson[l_FieldIdxJson["PROTECTTYPE"]];

    // l_id=l_RoleCode+"."+l_TableName+"."+l_ColumnName;
    // if (!l_RoleObj.hasOwnProperty(l_RoleCode))
    // {
      // l_ItemJson={"id": l_RoleCode,"fontSize":"12px","fontStyle":"B", "desc":l_RoleCode, "itemtype":"ROLE", "radius":10, "group": 1,"pieChart" : [{ "color": 1, "percent": 100 }]};
      // l_NodesArray.push(l_ItemJson);
      // l_NodeIdx=l_NodesArray.length-1;
      // l_RoleObj[l_RoleCode]=l_NodeIdx; 
      // l_NodesObj[l_RoleCode]   = l_NodeIdx; 
    // }
    // if (!l_TableObj.hasOwnProperty(l_TableName))
    // {
      // l_ItemJson={"id": l_TableName,"fontSize":"10px","fontStyle":"B", "desc":l_TableName, "itemtype":"TABLE", "radius":3, "group": 2,"pieChart" : [{ "color": 2, "percent": 100 }]};
      // l_NodesArray.push(l_ItemJson);
      // l_NodeIdx=l_NodesArray.length-1;
      // l_TableObj[l_TableName]=l_NodeIdx; 
      // l_LinkJson={"source":l_TableName , "target": l_RoleCode, "value": 5,"linktype":"ROLE_TABLE"};   
      // l_LinksArray.push(l_LinkJson);
      // l_NodesObj[l_TableName]   = l_NodeIdx;   
    // } 
      // l_fieldColor=3;
      // if (l_FieldProtect=="MAP")
      // {
        // l_fieldColor=6;
        // if (l_FieldGroup!="")
        // {
          // if (!l_PIIObj.hasOwnProperty(l_FieldGroup))
          // {
            // l_PIIObj[l_FieldGroup]={};
          // }
          // l_PIIObj[l_FieldGroup][l_id]=l_id;
        // }        
      // }
      // else if (l_FieldProtect=="MASK")
      // {
        // l_fieldColor=0;
      // }

      // if (l_TreeType!="Table")
      // {
        // if ((l_FieldProtect=="MASK")||(l_FieldProtect=="MAP")||(l_TreeType!="PII"))
        // {
          // l_ItemJson={"id": l_id, "fontSize":"8px","fontStyle":"I","desc":l_ColumnName, "itemtype":"FIELD", "radius":3, "group": l_fieldColor,"pieChart" : [{ "color": l_fieldColor, "percent": 100 }]};
          // if ((l_FieldProtect=="MASK")||(l_FieldProtect=="MAP"))
          // {
            // l_ItemJson["radius"]=4;
            // l_ItemJson["fontSize"]="8px";
            // l_ItemJson["fontStyle"]="B";
          // }
          // l_NodesArray.push(l_ItemJson);
          // l_NodeIdx=l_NodesArray.length-1;
          // l_FieldObj[l_id]=l_NodeIdx; 
          // l_LinkJson={"source": l_id, "target":l_TableName , "value": 1,"linktype":"TABLE_FIELD"};   
          // l_LinksArray.push(l_LinkJson);
          // l_NodesObj[l_id]   = l_NodeIdx;          
        // }
        
      // }

             
  // }
  // /*
  // for (var l_key in l_PIIObj) {
    // if (l_PIIObj.hasOwnProperty(l_key)) {
        // l_prevId="";
        // for (var l_ColId001 in l_PIIObj[l_key]){
          // if (l_PIIObj[l_key].hasOwnProperty(l_ColId001)) {
            // for (var l_ColId002 in l_PIIObj[l_key]){
              // if ((l_ColId001!=l_ColId002)&&(l_PIIObj[l_key].hasOwnProperty(l_ColId001))) {
                // l_LinkJson={"source": l_ColId001, "target":l_ColId002 , "value": 2,"linktype":"MAP_LINK"};   
                // l_LinksArray.push(l_LinkJson);    
              // }
            // }
                        
          // }
        // }
    // }
  // }
  // */
  // l_FinalJson={nodes:l_NodesArray,links:l_LinksArray};
  // fnSysLog("l_FinalJson:"+JSON.stringify(l_FinalJson));
  // gAllObj["SampleCharts"]["ProgressForceChart001"]=l_FinalJson;
// }
// function fnSocketOnData (data) {

  // l_header=data.UserHeader;
  // fnSysLog("data.UserHeader:"+JSON.stringify(l_header));        
  // if (data.UserHeader.MyAction=="REPORT")
  // {
    // fnSysLog("Report:"+JSON.stringify(data)); 
    // fnPrepareReport(data);
  // }  
  // else if (data.UserHeader.MyAction=="SELECT")
  // {
    // if (data.UserHeader["SpecialMission"]=="No")
    // {
      // fnSysLog("Search case...");        
      // fnSysLog("Done Searching...");
      // l_tableData=data.Data[0].Data;
      // gAllArr["DataTables"]["MainTable"]=l_tableData;
      // fnData2Key();
      // gTable.setData(l_tableData);
      // fnSysLog("Done Setting Data...");
    // }
    // else 
    // {
      // fnSysLog("Other cases...");
      
      // gAllObj["SpecialData"][data.UserHeader["SpecialMission"]]  =data;
      // if (data.UserHeader["SpecialMission"]=="GetRelationChart")
      // {
        // fnSysLog(data.UserHeader["SpecialMission"]+"="+JSON.stringify(data));
        // fnData2Meta(data);
        // fnMeta2TreeChart();
        // fnDisplayRelationChart001("divChartProduct");
        // return;
      // }             
      // if (data.UserHeader["SpecialMission"]=="GetUserMenu")
      // {
        // fnGetUserRights(gAllObj["VarLists"]["UserName"],"VWSEC_USERROLE_MENUTABLES","GetUserTable");  
        // fnBuildUserPrivileges(data.UserHeader["SpecialMission"]);
      // }
      // if (data.UserHeader["SpecialMission"]=="GetUserCode")
      // {
        // fnGetUserRights(gAllObj["VarLists"]["UserName"],"VWSEC_USERROLE_MENUFIELDS","GetUserField"); 
        // fnBuildUserPrivileges(data.UserHeader["SpecialMission"]);
      // }
      // if (data.UserHeader["SpecialMission"]=="GetUserTable")
      // {
        // fnGetUserRights(gAllObj["VarLists"]["UserName"],"VWSEC_USERROLE_MENUCODES","GetUserCode");
        // fnBuildUserPrivileges(data.UserHeader["SpecialMission"]);
      // }
      // if (data.UserHeader["SpecialMission"]=="GetUserField")
      // {
        // fnGetUserRights(gAllObj["VarLists"]["UserName"],"VWSEC_USERROLE_REPORTS","GetReport");
        // fnBuildUserPrivileges(data.UserHeader["SpecialMission"]);
      // }      
      // if (data.UserHeader["SpecialMission"]=="GetReport")
      // {
        // fnGetUserRights(gAllObj["VarLists"]["UserName"],"VWSEC_USERROLE_MENUTABLERULES","GetTableRules");
        // fnBuildUserPrivileges(data.UserHeader["SpecialMission"]);
      // }
      // if (data.UserHeader["SpecialMission"]=="GetTableRules")
      // {
          // fnBuildUserPrivileges(data.UserHeader["SpecialMission"]);
          // //fnSysLog("UserPrivileges:"+JSON.stringify(gAllObj["UserPrivileges"]));
          // fnMenuClick("ReportDisplay");
          // return;          
      // }      

      // //fnSysLog("SpecialData:"+JSON.stringify(gAllObj["SpecialData"]));    
    // }
    
        
  // }
  // else
  // {
    // $("#btnTableSearch").click();
  // }

// }



// function fnSocketFrUploadSum (data) {
  // //pure text  
  // fnSysLog("fnSocketFrUploadSum:"+data);
  // l_JsonData=JSON.parse(data);
  // gAllObj["UploadCount"]["check"]["sum"]=100;
  // gAllObj["UploadCount"]["check"]["done"]=100;
  // gAllObj["UploadCount"]["insert"]["sum"]=l_JsonData["Data"];
  // fnDisplayDialogSunChart001();
  // //$( "#divUploadDialog" ).dialog('close');
// }

// function fnSocketFrUpload (data) {
  // //pure text  
  // //fnSysLog("fnSocketFrUpload:"+data);
  // l_JsonData=JSON.parse(data);
  // if (l_JsonData["Data"].length<=1)
  // {
    // gAllObj["UploadCount"]["insert"]["done"]+=l_JsonData["Data"][0];  
  // }
  // else 
  // {
    // gAllObj["UploadCount"]["insert"]["fail"]+=l_JsonData["Data"][0];
  // }
  
  // fnDisplayDialogSunChart001();
// }

// function fnSocketOnPlainText (data) {
  // //pure text  
  // fnSysLog("PlainText:"+data.length);
// }  

// function fnSocketOnNextHtml (data) {
  
  // fnSysLog("NextHtml:"+data.length);
  // gAllObj["VarLists"]["NextHtml"]=data;
  // fnParNextHtmlApply();
// }
// function fnSocketOnLoginCheck (data) {
  
  // fnSysLog("LoginCheck:"+JSON.stringify(data));
  // l_DataObj=data;
  // l_Check=l_DataObj.UserHeader["SpecialMessage"]["CheckReturn"];
  // if (l_Check==-1)
  // {
    // $("#inpPassword").addClass("txtError");
  // }
  // if (l_Check==1)
  // {
    // $("#inpUser").addClass("txtError");
  // }  
// }
// function fnSocketOnUpload (data) {
  
    
    // l_CurrAmt=gAllObj["UploadCount"]["upload"]["done"];
    // l_CurrAmt =l_CurrAmt + data.amount;
    
    // gAllObj["UploadCount"]["upload"]["done"]=l_CurrAmt;

    // //fnSysLog("UploadCount:"+JSON.stringify(gAllObj["UploadCount"]));
    
    // l_UploadPct=l_CurrAmt*100/gBytesAmount;
    // if (l_UploadPct>=100) 
    // {
      // l_UploadPct=100;
    // }
    // l_data=gAllObj["UploadProgress2"];
    // //fnSysLog("l_data:"+JSON.stringify(l_data));
    // l_data["data"]["datasets"][0]["data"][0]=l_UploadPct;
    // l_data["data"]["datasets"][0]["data"][1]=100-l_UploadPct;
    // gAllObj["UploadProgress2"]=l_data;
    

    // fnDisplayDialogSunChart001();
        
    // /*
    // var ctx = document.getElementById("cnvFileProgress").getContext("2d");
    // try 
    // {
      // gChartUpload.destroy();
    // }
    // catch (e)
    // {

    // }    
    // gChartUpload = new Chart(ctx, l_data);
    // */
    // //updateStatus(gBytesAmount);  
// }
// socket.on("ChatMessage",fnSocketOnChat);

// socket.on("MetaData",fnSocketOnMetaData);

// socket.on("Data",fnSocketOnData);

// socket.on("PlainText",fnSocketOnPlainText);

// socket.on("NextHtml",fnSocketOnNextHtml);

// socket.on("UpdateUserlist", fnSocketOnUser);

// socket.on("LoginCheck", fnSocketOnLoginCheck);

// socket.on("UploadProgress", fnSocketOnUpload);

// socket.on("SocketFrUpload", fnSocketFrUpload);

// socket.on("SocketFrUploadSum", fnSocketFrUploadSum);


