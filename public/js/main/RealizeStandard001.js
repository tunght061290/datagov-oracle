//ALL THE DATA BEFORE CONNECTING TO THE SERVER
var gTable;
var gTableIDE;
var gTableIDEAll;
var key_lock = "";
fnCallForceNetwork = function (nodes, links) {
  $("#divChartProduct").html("");
  $("#divChartProduct").hide();
  $("#svgChartTree").show();
  var index = 10;
  var svg = d3.select("svg"),
    width = +svg.attr("width"),
    height = +svg.attr("height"),
    node,
    link;

  var defs = svg.append("svg:defs");

  defs
    .append("svg:pattern")
    .attr("id", "vit-icon")
    .attr("width", 1)
    .attr("height", 1)
    .append("svg:image")
    .attr(
      "xlink:href",
      "http://66.media.tumblr.com/avatar_1c725152c551_128.png"
    )
    .attr("width", 48)
    .attr("height", 48)
    .attr("x", 0)
    .attr("y", 0);

  var simulation = d3
    .forceSimulation()
    .force(
      "link",
      d3
        .forceLink()
        .id(function (d) {
          return d.id;
        })
        .distance(100)
    )
    .force("collide", d3.forceCollide(50))
    .force("charge", d3.forceManyBody())
    .force("center", d3.forceCenter(width / 2, height / 2));

  link = svg.selectAll(".link").data(links, function (d) {
    return d.target.id;
  });

  link = link.enter().append("line").attr("class", "link");

  node = svg.selectAll(".node").data(nodes, function (d) {
    return d.id;
  });

  node = node
    .enter()
    .append("g")
    .attr("class", "node")
    .call(
      d3
        .drag()
        .on("start", dragstarted)
        .on("drag", dragged)
        .on("end", dragended)
    );

  node
    .append("circle")
    .attr("r", (d) => (d.id === 1 ? 24 : 14))
    .style("fill", function (d) {
      if (d.id === 1) {
        return "url(#vit-icon)";
      } else {
        return "teal";
      }
    });

  node
    .append("text")
    .attr("dx", 10)
    .attr("dy", ".35em")
    .text(function (d) {
      return d.CRITERIA_CODE;
    });

  simulation.nodes(nodes).on("tick", ticked);

  simulation.force("link").links(links);

  function ticked() {
    link
      .attr("x1", function (d) {
        return d.source.x;
      })
      .attr("y1", function (d) {
        return d.source.y;
      })
      .attr("x2", function (d) {
        return d.target.x;
      })
      .attr("y2", function (d) {
        return d.target.y;
      });

    node.attr("transform", function (d) {
      return "translate(" + d.x + ", " + d.y + ")";
    });
  }

  function dragstarted(d) {
    if (!d3.event.active) simulation.alphaTarget(0.3).restart();
  }

  function dragged(d) {
    d.fx = d3.event.x;
    d.fy = d3.event.y;
  }

  function dragended(d) {
    if (!d3.event.active) simulation.alphaTarget(0);
    d.fx = undefined;
    d.fy = undefined;
  }
};
fnSysLog = function (msg) {
  l_caller = arguments.callee.caller.toString();
  l_pos = l_caller.indexOf("(");
  l_caller = l_caller.substring(0, l_pos);
  l_time = Date.now();
  console.log(l_time + "~" + l_caller + ":" + msg);
};
function fnCheckCellEdit(e, cell) {
  var cellValue = cell.getValue();
  fnSysLog("Cell Edit=" + cellValue);
  cell.getRow().toggleSelect();
}
function fnCheckCellClick(e, cell) {
  e.preventDefault();
  e.stopPropagation();
  var cellValue = cell.getValue();
  fnSysLog("Cell Click=" + cellValue);
  cell.getRow().toggleSelect();
}
function fnCheckCellDblClick(e, cell) {
  var cellValue = cell.getValue();
  fnSysLog("Cell right Click=" + cellValue);
  $("#divCodeDialog").show();
  $("#txaPLSQL").val(cellValue);
  gDialog = $("#divCodeDialog").dialog({
    autoOpen: true,
    modal: true,
    height: 500,
    width: 500,
    /*
	      buttons: {
	        Cancel: function() {
	          gDialog.dialog( "close" );
	        }
	      }
	      */
  });
  var editor = CodeMirror.fromTextArea(document.getElementById("txaPLSQL"), {
    lineNumbers: true,
    matchBrackets: true,
    indentUnit: 4,
    mode: "text/x-plsql",
  });
}
function fnParArr2Obj(pListName) {
  if (!(pListName in gAllArr["ConstLists"])) {
    return;
  }
  l_MyArr = gAllArr["ConstLists"][pListName];
  l_MyObj = {};
  fnSysLog("l_MyArr.length=" + l_MyArr.length);
  for (i = 0; i < l_MyArr.length; i++) {
    l_MyObj[l_MyArr[i]] = i;
  }
  fnSysLog("l_MyArr=" + JSON.stringify(l_MyArr));
  fnSysLog("l_MyObj=" + JSON.stringify(l_MyObj));
  //gAllObj["ConstLists"][pListName]=l_MyObj;
  return l_MyObj;
}

gAllObj = {};
gAllArr = {};
gAllObj["cellData"] = [];
gAllArr["VarLists"] = {};
gAllArr["ConstLists"] = {};
gAllArr["ConstLists"]["ClientMode"] = [
  "login",
  "table",
  "message",
  "dashboard",
];
gAllArr["DefTables"] = {};
gAllArr["DataTables"] = {};
gAllArr["DefTableFields"] = {};

gAllObj["VarLists"] = {};
gAllObj["VarLists"]["DomParser"] = new DOMParser();
gAllObj["VarLists"]["UserName"] = "";
gAllObj["VarLists"]["CurrHtml"] = "";
gAllObj["VarLists"]["NextHtml"] = "";
gAllObj["VarLists"]["PrevHtml"] = "";

gAllObj["VarLists"]["UserList"] = {};
gAllObj["VarLists"]["UserArray"] = [];

gAllObj["ConstLists"] = {};
gAllObj["ConstLists"]["ClientMode"] = fnParArr2Obj("ClientMode");

gAllObj["Flags"] = {};
gAllObj["Flags"]["ClientMode"] = gAllObj["ConstLists"]["ClientMode"]["login"];

//TuanBA~VNPT~ChangeUploadTemplate~20251014~BEGIN
gAllObj['UploadExcludeCols'] = ['CREATED_TIME','CREATED_USER','UPDATED_TIME', 'UPDATED_USER',
								'CUST_ROWID','MANAGE_ROW_ID', 'NEXT_WFW_ROWID', 'NEXT_TABLE_ROWID',
								'ORG_ROWID','ROW_ID', 'WFW_ROWID','SCHEDULE_ROWID','DELETE_ROWID',
								'MYID','MYTIME'
							];
gAllObj['DownloadExcludeCols'] = ['CREATED_TIME','CREATED_USER','UPDATED_TIME', 'UPDATED_USER',
								'CUST_ROWID','MANAGE_ROW_ID', 'NEXT_WFW_ROWID', 'NEXT_TABLE_ROWID',
								'ORG_ROWID','ROW_ID', 'WFW_ROWID','SCHEDULE_ROWID','DELETE_ROWID',
								'MYID','MYTIME'
							];
//TuanBA~VNPT~ChangeUploadTemplate~20251014~END

//xpUpdate 13/11/24
function resetCodeInput() {
  hideEditorErrorMessage();
  // document.getElementById('sqlEditor').innerText = '';
  codeMirrorInstance.setValue("");
}

function initSQLSyntaxHighlighting() {
  const codeInput = document.getElementById("codeInput");
  codeInput.addEventListener("input", () => {
    const text = codeInput.innerText;
    const highlightedCode = highlightSQLSyntax(text);

    // Chèn lại nội dung với các thẻ HTML được áp dụng
    codeInput.innerHTML = highlightedCode;

    //Con trỏ luôn nằm ở cuối sau khi thay đổi nội dung
    placeCaretAtEnd(codeInput);
  });
}

function highlightSQLSyntax(text) {
  return text
    .replace(
      /\b(SELECT|FROM|WHERE|AND|OR|INSERT|UPDATE|DELETE|JOIN|LEFT JOIN|RIGHT JOIN|INNER JOIN|ON)\b/gi,
      '<span class="keyword">$1</span>'
    ) // Làm nổi bật từ khóa SQL
    .replace(/\b(\d+)\b/g, '<span class="number">$1</span>') // Làm nổi bật số
    .replace(/'([^']*)'/g, "<span class=\"string\">'$1'</span>"); // Làm nổi bật chuỗi
}

//Đặt con trỏ vào cuối văn bản
function placeCaretAtEnd(element) {
  const range = document.createRange();
  const selection = window.getSelection();
  range.selectNodeContents(element);
  range.collapse(false);
  selection.removeAllRanges();
  selection.addRange(range);
  element.focus();
}

//xpUpdate 191124
//function loadTables() {
//  const tables = [
//    "users","orders"
//  ];
//  const datalist = document.getElementById("tableList");
//  datalist.innerHTML = "";
//  tables.forEach((table) => {
//    const option = document.createElement("option");
//    option.value = table;
//    datalist.appendChild(option);
//  });
//}

function fnData2Key() {
  gAllObj["TableData"]["Delete"] = {};
  gAllObj["TableData"]["Final"] = {};
  l_DataArr = gAllArr["DataTables"]["MainTable"];
  //fnSysLog("------------- " + gAllArr["DataTables"]["MainTable"]);
  l_DataKeys = {};
  for (i = 0; i < l_DataArr.length; i++) {
    l_Key = "";
    if (l_DataArr[i].hasOwnProperty("0")) {
      l_Key = l_DataArr[i]["0"];
      l_DataKeys[l_Key] = JSON.parse(JSON.stringify(l_DataArr[i]));
    }
  }
  gAllArr["DataTables"]["MainTableKeys"] = l_DataKeys;
  //fnSysLog("l_DataKeys="+JSON.stringify(l_DataKeys));
}
function fnForm2Table() {
  //TuanBA3~20221209~FixUpdateFromSingleTab~BEGIN
  //l_DivId="divFormContainer";
  l_DivId = "#divFormContainer";
  //TuanBA3~20221209~FixUpdateFromSingleTab~END
  if (gAllObj["AllUserFinalTab"] != "") {
    l_DivId =
      "#" + gAllObj["AllUserFinalTab"] + " #" + gAllObj["AllUserFinalTabForm"];
  }
  //fnSysLog("l_DivId="+l_DivId);
  //fnSysLog("AllUserFinalTab="+gAllObj["AllUserFinalTab"]);
  //fnSysLog("AllUserFinalTabForm="+gAllObj["AllUserFinalTabForm"]);

  var lArrRows = gTable.getSelectedRows();
  l_CurrRow = {};
  gAllObj["FlagHasFormData"] = 0;
  //fnSysLog("lArrRows="+JSON.stringify(lArrRows));
  if (lArrRows.length > 0) {
    gAllObj["CurrentSelectedRow"] = lArrRows[0];
    l_CurrRow = lArrRows[0].getData();
    gAllObj["CurrentSelectedData"] = l_CurrRow;
    gAllObj["FlagHasFormData"] = 1;
  } else {
    return;
  }

  l_FinalData = gAllObj["CurrentSelectedData"];
  $(l_DivId + " .txtFormField").each(function () {
    l_value = $(this).val();
    l_id = $(this).attr("id");
    l_colid = l_id.replace("txtColGen_", "");
    if (l_FinalData.hasOwnProperty(l_colid)) {
      l_FinalData[l_colid] = l_value;
    }
  });
  //fnSysLog("l_FinalData:"+JSON.stringify(l_FinalData));
  lArrRows[0].update(l_FinalData);
}
function fnTableGetChanges(pKey, pData) {
  gAllObj["AllUserUpdateTabs"] = JSON.parse(
    JSON.stringify(gAllObj["AllUserUpdateTabsOrg"])
  );
  l_FinalChanges = {};
  l_FinalWorkflow = {};
  l_FinalMain = {};
  l_Key = pKey;
  l_NewObj = pData;
  l_OrgArr = gAllArr["DataTables"]["MainTableKeys"];
  //fnSysLog("l_OrgArr="+JSON.stringify(l_OrgArr));
  l_OrgObj = {};
  if (l_OrgArr.hasOwnProperty(l_Key)) {
    l_OrgObj = l_OrgArr[l_Key];
  }

  //fnSysLog("l_NewObj="+JSON.stringify(l_NewObj));
  //fnSysLog("l_OrgObj="+JSON.stringify(l_OrgObj));
  l_count_wf = 0;
  for (var l_Fld in l_NewObj) {
    if (!l_OrgObj.hasOwnProperty(l_Fld)) {
      l_FinalChanges[l_Fld] = l_NewObj[l_Fld];
    } else {
      if (l_NewObj[l_Fld] != l_OrgObj[l_Fld]) {
        l_FinalChanges[l_Fld] = l_NewObj[l_Fld];
      }
    }
	//TuanBA~VNPT~AddDateEditor~20251013~BEGIN
		if (gAllObj['UserPrivileges']['GetUserField']['TableFull'][gAllObj["CurrentMeta"]["MyView"]][l_Fld]) {
			if (gAllObj['UserPrivileges']['GetUserField']['TableFull'][gAllObj["CurrentMeta"]["MyView"]][l_Fld][7] === 'DATE'
				&& l_CurrData[l_Fld]) {
					var dateBeforeConvert = moment(l_NewObj[l_Fld]).toDate('MM/DD/YYYY');
					l_FinalChanges[l_Fld] = moment(dateBeforeConvert).format('YYYY-MM-DD');
			}
		}
		//TuanBA~VNPT~AddDateEditor~20251013~END
  }

  l_WFMeta = {};
  if (gAllObj["UserPrivileges"].hasOwnProperty("GetWorkflowMeta")) {
    l_WFMeta = gAllObj["UserPrivileges"]["GetWorkflowMeta"]["WorkflowObj"];
  }
  l_WFStatus = {};
  if (gAllObj["UserPrivileges"].hasOwnProperty("GetMenuStatus")) {
    l_WFStatus = gAllObj["UserPrivileges"]["GetMenuStatus"]["MenuStatusItem"];
  }

  l_ArrFieldList = gAllArr["DefTableFields"]["MainTable"];
  l_CurrentMenu = gAllObj["CurrentMeta"]["MyMenu"];

  //fnSysLog("l_WFMeta="+JSON.stringify(l_WFMeta));
  //fnSysLog("l_WFStatus="+JSON.stringify(l_WFStatus));
  //fnSysLog("l_CurrentMenu="+l_CurrentMenu);

  for (var l_Fld in l_FinalChanges) {
    l_fldnum = parseInt(l_Fld) - 1;
    l_fldColDef = l_ArrFieldList[l_fldnum];
    //fnSysLog("l_fldColDef="+l_fldColDef);
    if (
      l_WFMeta.hasOwnProperty(l_fldColDef) &&
      l_WFStatus.hasOwnProperty(l_CurrentMenu)
    ) {
      l_count_wf += 1;
      l_fldnum = parseInt(l_Fld) + 4;
      l_fldstr = l_fldnum + "";
      l_FinalWorkflow[l_fldstr] = l_FinalChanges[l_Fld];
    } else {
      l_fldnum = parseInt(l_Fld) - 4;
      l_fldstr = l_fldnum + "";
      l_FinalMain[l_fldstr] = l_FinalChanges[l_Fld];
    }
  }
  l_JsonChanges = {
    WorkflowCount: l_count_wf,
    Main: l_FinalMain,
    Workflow: l_FinalWorkflow,
  };
  gAllObj["AllUserUpdateTabs"] = JSON.parse(JSON.stringify(l_JsonChanges));
  //fnSysLog("l_JsonChanges="+JSON.stringify(l_JsonChanges));
  return l_FinalChanges;
}
function fnSaveRow2Data(pDataJson) {
  
  lArrRows = pDataJson;
  var l_FinalChangeArr = {};
  var l_FinalUpdate = {};
  var l_FinalUpdateMain = {};
  var l_FinalInsert = {};
  var l_FinalInsertMain = {};
  var l_FinalDelete = {};
  var l_wfInsertCnt = 0;
  var l_wfUpdateCnt = 0;
  var l_FinalApprove = {};
  l_ArrApprove = gAllObj["TableData"]["Approve"] || {};
  l_ArrDelete = gAllObj["TableData"]["Delete"];
  l_ObjFields =
    gAllObj["UserPrivileges"]["GetUserField"]["TableIndex"][
      gAllObj["CurrentMeta"]["MyTable"]
    ];
  l_CurrRow = {};

  for (i = 0; i < lArrRows.length; i++) {
    l_CurrRow = lArrRows[i];
    l_CurrData = l_CurrRow.getData();
    l_Position = l_CurrRow.getPosition();
    l_action = "";
    l_rowid = "";
    if (l_CurrData.hasOwnProperty("0")) {
      l_rowid = l_CurrData["0"];
      if (l_rowid == null) {
        l_rowid = "";
      }
    }
    //fnSysLog("l_rowid=*"+l_rowid+"*");
    if (l_rowid.trim() == "") {
      if (
        gAllObj["CurrentMeta"]["MyTable"] === "PARATB_ENGINE_CALCMAP001" &&
        (l_CurrData[
          gAllObj["UserPrivileges"]["GetUserField"]["TableIndex"][
            gAllObj["CurrentMeta"]["MyTable"]
          ]["PURPOSE_CODE"]
        ] ===
          l_CurrData[
            gAllObj["UserPrivileges"]["GetUserField"]["TableIndex"][
              gAllObj["CurrentMeta"]["MyTable"]
            ]["DESTINATION_VIEW"]
          ] ||
          l_CurrData[
            gAllObj["UserPrivileges"]["GetUserField"]["TableIndex"][
              gAllObj["CurrentMeta"]["MyTable"]
            ]["TABLE_TO"]
          ] ===
            l_CurrData[
              gAllObj["UserPrivileges"]["GetUserField"]["TableIndex"][
                gAllObj["CurrentMeta"]["MyTable"]
              ]["DESTINATION_VIEW"]
            ] ||
          l_CurrData[
            gAllObj["UserPrivileges"]["GetUserField"]["TableIndex"][
              gAllObj["CurrentMeta"]["MyTable"]
            ]["TABLE_FROM"]
          ] ===
            l_CurrData[
              gAllObj["UserPrivileges"]["GetUserField"]["TableIndex"][
                gAllObj["CurrentMeta"]["MyTable"]
              ]["DESTINATION_VIEW"]
            ])
      ) {
        $("#IdCheck_CALCMAP001").modal("show");
      } else {
        l_action = "INSERT";
        l_FinalInsert[l_Position] = {};
        l_FinalInsertMain[l_Position] = {};

        l_WFMeta = {};
        if (gAllObj["UserPrivileges"].hasOwnProperty("GetWorkflowMeta")) {
          l_WFMeta =
            gAllObj["UserPrivileges"]["GetWorkflowMeta"]["WorkflowObj"];
        }
        l_WFStatus = {};
        if (gAllObj["UserPrivileges"].hasOwnProperty("GetMenuStatus")) {
          l_WFStatus =
            gAllObj["UserPrivileges"]["GetMenuStatus"]["MenuStatusItem"];
        }
        l_ArrFieldList = gAllArr["DefTableFields"]["MainTable"];
        l_CurrentMenu = gAllObj["CurrentMeta"]["MyMenu"];
        l_FinalInsert[l_Position]["Data"] = l_CurrData;
        l_FinalWorkflow = {};
        l_FinalMain = {};
        l_count_wf = 0;
        if (l_WFStatus.hasOwnProperty(l_CurrentMenu)) {
          l_wfInsertCnt = 1;
          for (var l_Fld in l_CurrData) {
            l_fldnum = parseInt(l_Fld) - 1;
            l_fldColDef = l_ArrFieldList[l_fldnum];
            if (l_Fld == "0") {
              l_fldnum = l_fldnum;
            } else if (
              l_WFMeta.hasOwnProperty(l_fldColDef) &&
              l_WFStatus.hasOwnProperty(l_CurrentMenu)
            ) {
              l_count_wf += 1;
              l_fldnum = parseInt(l_Fld) + 4;
              l_fldstr = l_fldnum + "";
              l_FinalWorkflow[l_fldstr] = l_CurrData[l_Fld];
            } else {
              l_fldnum = parseInt(l_Fld) - 4;
              l_fldstr = l_fldnum + "";
              l_FinalMain[l_fldstr] = l_CurrData[l_Fld];
            }
			//TuanBA~VNPT~AddDateEditor~20251013~BEGIN
			if (gAllObj['UserPrivileges']['GetUserField']['TableFull'][gAllObj["CurrentMeta"]["MyView"]][l_Fld]) {
				if  (gAllObj['UserPrivileges']['GetUserField']['TableFull'][gAllObj["CurrentMeta"]["MyView"]][l_Fld][7] === 'DATE'
					&& l_CurrData[l_Fld]) {
						var dateBeforeConvert = moment(l_CurrData[l_Fld]).toDate('MM/DD/YYYY');
						l_FinalMain[l_Fld] = moment(dateBeforeConvert).format('YYYY-MM-DD');
				}
				else {
					l_FinalMain[l_Fld] = l_CurrData[l_Fld];
				}
			}
			//TuanBA~VNPT~AddDateEditor~20251013~END
          }
          l_FinalInsert[l_Position]["Data"] = l_FinalWorkflow;
          l_FinalInsertMain[l_Position]["Data"] = l_FinalMain;
        }
		//TuanBA~VNPT~AddDateEditor~20251013~BEGIN
		else {
			//TuanBA~VNPT~UpdateFromView~20250718~BEGIN
			l_CurrView = gAllObj['CurrentMeta']['MyView'];
			l_CurrTable = gAllObj['CurrentMeta']['MyTable'];
			
			var l_FldIndex;
			for (var l_Fld in l_CurrData) {
				l_FldName = gAllObj['UserPrivileges']['GetUserField']['TableField'][gAllObj['CurrentMeta']['MyView']][l_Fld];
				if (gAllObj["UserPrivileges"]["GetUserField"]["TableIndex"][l_CurrTable][l_FldName]){
					l_FldIndex = gAllObj["UserPrivileges"]["GetUserField"]["TableIndex"][l_CurrTable][l_FldName];	
				}else{
					l_FldIndex = false;
				}
				//TuanBA~VNPT~UpdateFromView~20250718~END
				if (l_FldIndex) {
					if (gAllObj['UserPrivileges']['GetUserField']['TableFull'][l_CurrTable][l_FldIndex]) {
						if  (gAllObj['UserPrivileges']['GetUserField']['TableFull'][l_CurrTable][l_FldIndex][7] === 'DATE'
							&& l_CurrData[l_Fld]) {
								var dateBeforeConvert = moment(l_CurrData[l_Fld]).toDate('MM/DD/YYYY');
								l_FinalMain[l_FldIndex] = moment(dateBeforeConvert).format('YYYY-MM-DD');
						}
						else {
							l_FinalMain[l_FldIndex] = l_CurrData[l_Fld];
						}
					}
				}
			}
			l_FinalInsert[l_Position]["Data"] = l_FinalMain;
		}
		//TuanBA~VNPT~AddDateEditor~20251013~END
      }
    } else {
      if (l_ArrDelete.hasOwnProperty(l_rowid)) {
        l_action = "DELETE";
        l_FinalDelete[l_Position] = {};
        l_FinalDelete[l_Position]["Data"] = l_rowid;
      } else if (l_ArrApprove.hasOwnProperty(l_rowid)) {
        l_action = "APPROVE";
        l_FinalApprove[l_Position] = {};
        l_FinalApprove[l_Position]["Key"] = l_rowid;
        l_FinalApprove[l_Position]["Data"] = l_CurrData;

    } else {
        if (
          gAllObj["CurrentMeta"]["MyTable"] === "PARATB_ENGINE_CALCMAP001" &&
          (l_CurrData[
            gAllObj["UserPrivileges"]["GetUserField"]["TableIndex"][
              gAllObj["CurrentMeta"]["MyTable"]
            ]["PURPOSE_CODE"]
          ] ===
            l_CurrData[
              gAllObj["UserPrivileges"]["GetUserField"]["TableIndex"][
                gAllObj["CurrentMeta"]["MyTable"]
              ]["DESTINATION_VIEW"]
            ] ||
            l_CurrData[
              gAllObj["UserPrivileges"]["GetUserField"]["TableIndex"][
                gAllObj["CurrentMeta"]["MyTable"]
              ]["TABLE_TO"]
            ] ===
              l_CurrData[
                gAllObj["UserPrivileges"]["GetUserField"]["TableIndex"][
                  gAllObj["CurrentMeta"]["MyTable"]
                ]["DESTINATION_VIEW"]
              ] ||
            l_CurrData[
              gAllObj["UserPrivileges"]["GetUserField"]["TableIndex"][
                gAllObj["CurrentMeta"]["MyTable"]
              ]["TABLE_FROM"]
            ] ===
              l_CurrData[
                gAllObj["UserPrivileges"]["GetUserField"]["TableIndex"][
                  gAllObj["CurrentMeta"]["MyTable"]
                ]["DESTINATION_VIEW"]
              ])
        ) {
          $("#IdCheck_CALCMAP001").modal("show");
        } else {
          l_action = "UPDATE";
          l_FinalUpdate[l_Position] = {};

          l_FinalUpdate[l_Position]["Key"] = l_rowid;
          l_ChangedData = fnTableGetChanges(l_rowid, l_CurrData);
          l_FullData = JSON.parse(JSON.stringify(gAllObj["AllUserUpdateTabs"]));
          if (l_FullData.WorkflowCount > 0) {
            l_wfUpdateCnt = 1;
            l_ChangedData = l_FullData.Workflow;
            if (l_ObjFields.hasOwnProperty("ORG_ROWID")) {
              l_RowId_Pos = l_ObjFields["ORG_ROWID"] + "";
              l_rowid = l_CurrData[l_RowId_Pos];
            }
            l_FinalUpdateMain[l_Position] = {
              Key: l_rowid,
              Data: l_FullData.Main,
            };
          }
          l_FinalUpdate[l_Position]["Data"] = l_ChangedData;
        }
      }
    }
  }
  l_FinalChangeArr = [];
  l_FinalChangeArr.push({
    INSERT: l_FinalInsert,
    DELETE: l_FinalDelete,
    UPDATE: l_FinalUpdate,
    APPROVE: l_FinalApprove,
  });
  if (l_wfUpdateCnt + l_wfInsertCnt > 0) {
    l_FinalChangeArr.push({
      INSERT: l_FinalInsertMain,
      DELETE: {},
      UPDATE: l_FinalUpdateMain,
    });
  }
  return l_FinalChangeArr;
}

function fnGetRow2Data(pDataJson, pValue) {
  lArrRows = pDataJson;
  var l_FinalChangeArr = {};
  var l_FinalUpdate = {};
  var l_FinalInsert = {};
  var l_FinalDelete = {};

  l_CurrRow = {};
  for (i = 0; i < lArrRows.length; i++) {
    l_CurrRow = lArrRows[i];
    l_Index = l_CurrRow.getPosition(true);
    l_CurrData = l_CurrRow.getData();
    l_action = "";
    l_rowid = "";
    //fnSysLog("l_Index="+l_Index);
    //fnSysLog("l_CurrData="+JSON.stringify(l_CurrData));
    if (l_CurrData.hasOwnProperty("0")) {
      l_rowid = l_CurrData["0"];
    }
    if (l_CurrData.hasOwnProperty("1")) {
      gTable.updateRow(l_Index, { 1: pValue });
    }
  }

  return l_FinalChangeArr;
}

async function fnAttachFilePDF() {
  fnAttachTrigger();
}

async function fnAttachTrigger() {
  let formData = new FormData();
  //fnSysLog("files.files.length:" + files.files, length);
  l_CurrentUser = gAllObj["VarLists"]["UserName"];
  var l_file = files.files[0];
  var l_extension = l_file.name.split(".").slice(-1, 4).join(".");
  var m = new Date();
  var dateString =
    m.getUTCFullYear() +
    ("0" + (m.getUTCMonth() + 1)).slice(-2) +
    ("0" + m.getUTCDate()).slice(-2) +
    "_" +
    ("0" + m.getHours()).slice(-2) +
    ("0" + m.getUTCMinutes()).slice(-2) +
    ("0" + m.getUTCSeconds()).slice(-2);
  var filenameAttach =
    l_CurrentUser +
    "_" +
    l_file.name.split(".")[0] +
    "_" +
    dateString +
    "." +
    l_extension;
  newFile = new File([l_file], filenameAttach);
  //fnSysLog("12345: " + newFile.name)
  formData.append("file", newFile);
  l_CurrentTable = JSON.parse(
    JSON.stringify(gAllObj["CurrentMeta"]["MyTable"])
  );
  formData.append("table", l_CurrentTable);
  formData.append("user", l_CurrentUser);
  if (newFile.size > 5 * 1024 * 1024) {
    $("#attachAlertContent").text("Kích thước file nhỏ hơn 5mb");
    $("#modalAttach").modal("show");
    return;
  }

  const result = await fetch("/attachFilePDF", {
    method: "POST",
    body: formData,
  });

  if (result.status == 200) {
    fnSetRowIdAndFilename(
      l_CurrentUser,
      gAllObj["CurrentSelectedData"][
        gAllArr["DefTableFields"]["MainTable"].indexOf("ORG_ROWID") + 1
      ],
      newFile.name
    );
    $("#attachAlertContent").text(`Đính kèm file: ${l_file.name} thành công`);
    $("#modalAttach").modal("show");
  } else {
    $("#attachAlertContent").text(`Đính kèm file thất bại!`);
    $("#modalAttach").modal("show");
  }
  return;
}

async function fnUploadMultiple() {
 // console.log("--------------123_test");
  lMenuClass = gAllObj["CurrentMeta"]["MyMenu"];
  let formData = new FormData();
  fnSysLog("fleUpload.files.length:" + fleUpload.files.length);
  gDialog = $("#divUploadDialog").dialog({
    autoOpen: true,
    modal: true,
    height: 350,
    width: 350,
  });
  gBytesAmount = 0;
  l_time = Date.now();
  for (i = 0; i < fleUpload.files.length; i++) {
    let formData = new FormData();
    l_file = fleUpload.files[i];
    fnSysLog("l_file:[" + i + "]=" + l_file);

    //TUNGHT ADD 19JUL23
    var listFieldObj = gAllArr["DefTableFields"]["MainTable"];

    //TuanBA3~20230519~RemoveMYIDAndMYTIMEfromValidation~BEGIN
    const forDeletion = ["MYID", "MYTIME", "DATA_POINT"];
    listFieldObj = listFieldObj.filter((item) => !forDeletion.includes(item));
    //TuanBA3~20230519~RemoveMYIDAndMYTIMEfromValidation~END
    //END

    var l_extension = l_file.name.split(".").slice(-1, 4).join(".");
    var m = new Date();
    var dateString =
      m.getUTCFullYear() +
      ("0" + (m.getUTCMonth() + 1)).slice(-2) +
      ("0" + m.getUTCDate()).slice(-2) +
      "_" +
      ("0" + m.getHours()).slice(-2) +
      ("0" + m.getUTCMinutes()).slice(-2) +
      ("0" + m.getUTCSeconds()).slice(-2);
    var filename =
      l_file.name.split(".")[0] + "_" + dateString + "." + l_extension;
    newFile = new File([l_file], filename);
    //fnSysLog("12345: " + newFile.name)
    formData.append("file", newFile);
    l_CurrentTable = JSON.parse(
      JSON.stringify(gAllObj["CurrentMeta"]["MyTable"])
    );
    l_CurrentUser = gAllObj["VarLists"]["UserName"];
    formData.append("uploadtime", l_time);
    formData.append("uploadtype", lMenuClass);
    formData.append("table", l_CurrentTable);
    formData.append("user", l_CurrentUser);
    gBytesAmount += l_file.size;
    gOrgBytesAmount = gBytesAmount;

    $("#divFileProgress").show();
    l_data = JSON.parse(JSON.stringify(gAllObj["UploadProgressOrg2"]));
    gAllObj["UploadProgress2"] = l_data;

    gAllObj["UploadCount"] = JSON.parse(
      JSON.stringify(gAllObj["UploadCountOrg"])
    );
    gAllObj["UploadCount"]["upload"]["sum"] = gOrgBytesAmount;
    fnDisplayDialogSunChart001();
    //if(gAllObj["CurrentMeta"]["MyTable"] === "LOGTB_UPLOAD_MULTIPLE001") {
    const result = await fetch("/attachFilePDF", {
      method: "POST",
      body: formData,
    });

    if (result.status == 200) {
      $("#commonAlertContent").text("Tài liệu đã được tải lên");
      $("#commonModal").modal("show");
    } else {
      $("#commonAlertContent").text("Có sự cố trong quá trình xử lý File");
      $("#commonModal").modal("show");
    }
    // } else {
    // fetch('/upload', {
    // method: "POST",
    // body: formData
    // });
    // }
  }

  $("#fleUpload").val("");
  return;
}

// async function fnUploadTrigger() {
// lMenuClass=gAllObj["CurrentMeta"]["MyMenu"];
// fnSysLog("lMenuClass:"+lMenuClass);

// {
// fnUploadMultiple();
// return;
// }
// let formData = new FormData();
// fnSysLog("fleUpload.files.length:"+fleUpload.files.length);
// var l_file=fleUpload.files[0];
// formData.append("file", l_file);
// l_CurrentTable=JSON.parse(JSON.stringify(gAllObj["CurrentMeta"]["MyTable"]));
// l_CurrentUser=gAllObj["VarLists"]["UserName"];
// formData.append("table", l_CurrentTable);
// formData.append("user", l_CurrentUser);
// gBytesAmount = l_file.size;
// gOrgBytesAmount=gBytesAmount;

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

// $("#divFileProgress").show();
// l_data=JSON.parse(JSON.stringify(gAllObj["UploadProgressOrg2"]));
// gAllObj["UploadProgress2"]=l_data;

// gAllObj["UploadCount"]=JSON.parse(JSON.stringify(gAllObj["UploadCountOrg"]));
// gAllObj["UploadCount"]["upload"]["sum"]=gOrgBytesAmount;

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
// fnSysLog("Befor fetch" + $("#fleUpload").val())
// fetch('/upload', {
// method: "POST",
// body: formData
// });
// fnDisplayDialogSunChart001();
async function fnUploadTrigger() {
  let formData = new FormData();
  var validExts = [".xlsx"];
  var validExts1 = [".xls"];
  fnSysLog("fleUpload.files.length:" + fleUpload.files, length);
  //var l_file = convertDateExcel(fleUpload.files[0]);
  var l_file = fleUpload.files[0];
  //var l_file = convertDateExcel(l_file_1);
  //var l_file = await convertDateExcel(l_file_1);
  var fileExt = l_file.name;
  fileExt = fileExt.substring(fileExt.lastIndexOf(".")).toLowerCase();
  if (fileExt != ".xls" && fileExt != ".xlsx") {
    fnSysLog(
      "Invalid file selected, valid files are of " +
        validExts.toString() +
        " types."
    );
    $("#commonAlertContent").text(
      "File upload cần có định dạng là .xls hoặc .xlsx"
    );
    $("#commonModal").modal("show");
    return;
  }

  //$("#uploadProgressPopup").modal("show");
  //  $("#progress_line").css("width", "10%");
  let result = await parseExcel(fleUpload.files[0]).then(function (result) {
    return result;
  });
  if (result) {
    //console.log(" vao upload------------------------  -1");
    l_CurrentUser = gAllObj["VarLists"]["UserName"];
    var m = new Date();
    var dateString =
      m.getUTCFullYear() +
      ("0" + (m.getUTCMonth() + 1)).slice(-2) +
      ("0" + m.getUTCDate()).slice(-2) +
      "_" +
      ("0" + m.getHours()).slice(-2) +
      ("0" + m.getUTCMinutes()).slice(-2) +
      ("0" + m.getUTCSeconds()).slice(-2);
    var filenameAttach =
      l_CurrentUser +
      "_" +
      l_file.name.split(".")[0] +
      "_" +
      dateString +
      ".xlsx";
    newFile = new File([l_file], filenameAttach);
    formData.append("file", newFile);
    l_CurrentTable = JSON.parse(
      JSON.stringify(gAllObj["CurrentMeta"]["MyTable"])
    );
    if (l_CurrentTable === "EWTB_RB_FILE_IMPORT002") {
      l_CurrentTable = $("#rec_mode").val();
    }
    formData.append("table", l_CurrentTable);
    formData.append("user", l_CurrentUser);
    formData.append("SocketId", socket.id);

    gBytesAmount = l_file.size;
    gOrgBytesAmount = gBytesAmount;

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

    $("#divFileProgress").show();
    // lync add
    $(".snippet").show();
    // end lync
    l_data = JSON.parse(JSON.stringify(gAllObj["UploadProgressOrg2"]));
    gAllObj["UploadProgress2"] = l_data;

    gAllObj["UploadCount"] = JSON.parse(
      JSON.stringify(gAllObj["UploadCountOrg"])
    );
    gAllObj["UploadCount"]["upload"]["sum"] = gOrgBytesAmount;
    /*
			var ctx = document.getElementById("cnvFileProgress").getContext("2d");

			try
			{modal
			gChartUpload.destroy();
			}
			catch (e)
			{

			}
			gChartUpload = new Chart(ctx, l_data);
			*/
    fnSysLog("Befor fetch" + $("#fleUpload").val());
    //TuanBA3~FixDuplicateUpload
    //await fetch('/upload', {

    //console.log("upload------------------------0");
    const resultApi = await fetch("/upload", {
      method: "POST",
      body: formData,
    });
    // console.log("upload------------------------1");
    if (resultApi.status === 200) {
      fnUploadDoneMessage(0);
      // console.log("upload------------------------2");
    } else {
      // NGUYENLT~ServerSidePermissionValidator~20260804~BEGIN
      // Xử lý lỗi trả về từ HTTP endpoint (401, 403 do thiếu quyền)
      try {
        const errJson = await resultApi.json();
        $("#commonAlertContent").html("Upload thất bại:<br>" + (errJson.error || resultApi.statusText));
      } catch (e) {
        $("#commonAlertContent").text("Upload thất bại: Lỗi server " + resultApi.status);
      }
      $("#commonModal").modal("show");
      
      // Ẩn tất cả UI upload
      if (typeof gDialog !== "undefined" && gDialog && gDialog.dialog) {
        try { gDialog.dialog("close"); } catch (e) {}
      }
      $("#divFileProgress").hide();
      $(".snippet").hide();
      $("#uploadProgressPopup").modal("hide");
      $.LoadingOverlay("hide");
      // NGUYENLT~ServerSidePermissionValidator~20260804~END
    }
    //fnDisplayDialogSunChart001();
    fnSysLog("After fetch" + $("#fleUpload").val());
  } else {
    $("#commonAlertContent").text(gAllObj["ErrorMessage"]);
    $("#commonModal").modal("show");
    // $("#messageError").text(gAllObj["ErrorMessage"]);
    // $("#modalWarningErrorData").modal("show");
  }
  $("#fleUpload").val("");
  //CuongNT~20230112~update function fnUploadTrigger~End
  return;
}

// NGUYENLT~20260414~Decouple Document Upload Logic
async function fnUploadDocTrigger() {
    let formData = new FormData();
    var l_file = fleUpload.files[0];
    if (!l_file) {
        alert("Vui lòng chọn file!");
        return;
    }
    var fileExt = l_file.name.substring(l_file.name.lastIndexOf(".")).toLowerCase();
    let allowedExts = [".pdf", ".doc", ".docx", ".xls", ".xlsx"];
    if (!allowedExts.includes(fileExt)) {
        $("#commonAlertContent").text("File upload chỉ chấp nhận các định dạng: .pdf, .doc, .docx, .xls, .xlsx");
        $("#commonModal").modal("show");
        return;
    }

    l_CurrentUser = gAllObj["VarLists"]["UserName"];
    var m = new Date();
    var dateString = m.getUTCFullYear() + ("0" + (m.getUTCMonth() + 1)).slice(-2) + ("0" + m.getUTCDate()).slice(-2) +
        "_" + ("0" + m.getHours()).slice(-2) + ("0" + m.getUTCMinutes()).slice(-2) + ("0" + m.getUTCSeconds()).slice(-2);

    // Lấy tên file gốc (không kèm extension)
    var rawBaseName = l_file.name.split(".")[0];
    // Nếu tên file đã bắt đầu bằng prefix của user hiện tại thì loại bỏ để tránh duplicate
    var userPrefix = l_CurrentUser + "_";
    if (rawBaseName.startsWith(userPrefix)) {
        rawBaseName = rawBaseName.substring(userPrefix.length);
    }
    var filenameAttach = l_CurrentUser + "_" + rawBaseName + "_" + dateString + fileExt;
    newFile = new File([l_file], filenameAttach);

    formData.append("user", l_CurrentUser);
    formData.append("SocketId", socket.id);
    formData.append("file", newFile);

    toastr.info("Đang tải tài liệu lên, vui lòng đợi...", "Thông báo", { timeOut: 2000 });

    try {
        const response = await fetch("/uploadDoc", {
            method: "POST",
            body: formData,
        });

        if (response.ok) {
            // Success handles via socket event SocketFrUploadDoc in mainchat.js
        } else {
            toastr.error("Tải tập tin lên thất bại!");
        }
    } catch (error) {
        console.error("Upload error:", error);
        toastr.error("Có lỗi xảy ra trong quá trình tải lên!");
    }
    $("#fleUpload").val("");
}

// NGUYENLT~20260623~Upload Dataset Trigger
async function fnUploadDatasetTrigger() {
    let formData = new FormData();
    var l_file = document.getElementById("fleUploadDataset").files[0];
    if (!l_file) {
        alert("Vui lòng chọn file!");
        return;
    }
    var datasetName = $("#txtDatasetName").val();
    var datasetDesc = $("#txtDatasetDesc").val();

    if (!datasetName) {
        alert("Vui lòng nhập Tên dataset!");
        return;
    }

    var fileExt = l_file.name.substring(l_file.name.lastIndexOf(".")).toLowerCase();
    let allowedExts = [".xlsx"];
    if (!allowedExts.includes(fileExt)) {
        $("#commonAlertContent").text("File upload chỉ chấp nhận định dạng: .xlsx");
        $("#commonModal").modal("show");
        return;
    }

    l_CurrentUser = gAllObj["VarLists"]["UserName"];
    var m = new Date();
    var dateString = m.getUTCFullYear() + ("0" + (m.getUTCMonth() + 1)).slice(-2) + ("0" + m.getUTCDate()).slice(-2) +
        "_" + ("0" + m.getHours()).slice(-2) + ("0" + m.getUTCMinutes()).slice(-2) + ("0" + m.getUTCSeconds()).slice(-2);

    var filenameAttach = l_CurrentUser + "_" + l_file.name.split(".")[0] + "_" + dateString + fileExt;
    let newFile = new File([l_file], filenameAttach);

    formData.append("user", l_CurrentUser);
    formData.append("SocketId", socket.id);
    formData.append("DatasetName", datasetName);
    formData.append("DatasetDesc", datasetDesc);
    formData.append("file", newFile);

    toastr.info("Đang xử lý dataset, vui lòng đợi...", "Thông báo", { timeOut: 2000 });

    try {
        const response = await fetch("/uploadDataset", {
            method: "POST",
            body: formData,
        });

        if (response.ok) {
            toastr.success("Tải dataset thành công, đang infer metadata...");
            $("#uploadDatasetModal").modal("hide");
        } else {
            toastr.error("Tải dataset lên thất bại!");
        }
    } catch (error) {
        console.error("Upload error:", error);
        toastr.error("Có lỗi xảy ra trong quá trình tải lên!");
    }
    $("#fleUploadDataset").val("");
    $("#txtDatasetName").val("");
    $("#txtDatasetDesc").val("");
}

async function fnUploadFile() {
  if (gAllObj["CurrentMeta"]["MyTable"] === "LOGTB_UPLOAD_MULTIPLE001") {
    if ($("#fleUpload").val() == "") {
      $("#modalWarningNotFile").modal("show");
    } else {
      fnUploadMultiple();
      return;
    }
  } else {
    if ($("#fleUpload").val() == "") {
      $("#modalWarningNotFile").modal("show");
    } else {
      if (typeof l_MyId !== "undefined" && l_MyId === "btnUploadDoc") {
        fnUploadDocTrigger();
      } else {
        fnUploadTrigger();
      }
    }
  }
}
const columnNameGLOSSARY_TERM = "GLOSSARY_TERM";
const hasColumnNamesGLOSSARY_TERM = new Set();
async function parseExcel(file) {
  var reader = new FileReader();
  if (!file) {
    gAllObj["ErrorMessage"] = `Bạn chưa chọn file!`;
    return false;
  }

  reader.readAsBinaryString(file);

  // var fileExt = file.name;
  // fileExt = fileExt.substring(fileExt.lastIndexOf('.') + 1);
  let myPromise;
  myPromise = new Promise(function (resolve) {
    reader.onload = function (e) {
      var data = e.target.result;
      var workbook = XLSX.read(data, {
        type: "binary",
        cellDates: true,
      });
      const wsname = workbook.SheetNames[0];
      const ws = workbook.Sheets[wsname];
	  
	  //TuanBA~VNPT~ChangeUploadTemplate~20251014~BEGIN
	  var listFieldObjOrg = gAllArr['DefTableFields']['MainTable'];
	  //TuanBA~VNPT~ExcludeHiddenFields~20260311~BEGIN
	  //TuanBA~VNPT~ChangeUploadTemplate~20251014~END
      //var listFieldObj = gAllArr["DefTableFields"]["MainTable"];
	  //TuanBA~VNPT~ChangeUploadTemplate~20251014~END
	  var listFieldObj = [];
	  gAllArr["DefTableFields"]["MainTable"].forEach((element,index) => {
					if (!gAllObj['DownloadExcludeCols'].includes(element)&&gAllObj['UserPrivileges']['GetUserField']['TableFull'][gAllObj['CurrentMeta']['MyTable']][index+1][17]!=="Y") {
						listFieldObj.push(element);
					}
				});
	  //TuanBA~VNPT~ExcludeHiddenFields~20260311~END		
      if (
        gAllObj["CurrentMeta"]["MyTable"] ===
        "VWFW_EWTB_RB_CUST_ALLOC_IMPORT001"
      ) {
        listFieldObj = [
          "MAKER",
          "CHECKER",
          "CONTRACT_NUMBER",
          "PROVINCE_CITY",
          "ALLOCATION_STATUS",
          "NON_ALLOCATION_REASON",
          "CIF_NO",
          "CUSTOMER_NAME",
        ];
      }
      //TuanBA3~20230519~RemoveMYIDAndMYTIMEfromValidation~BEGIN

      let forDeletion; // Khai báo biến bên ngoài khối if-else

      if (gAllObj["CurrentMeta"]["MyTable"] === "ALLTB_DEF_TABLEPOINT_MAP") {
        forDeletion = ["MYID", "MYTIME", "DATA_POINT"];
      } else {
		//TuanBA~VNPT~ChangeUploadTemplate~20251014~BEGIN
        //forDeletion = [
        //  "MYID",
        //  "MYTIME",
        //  "UPDATED_TIME",
        //  "CREATED_USER",
        //  "UPDATED_USER",
        //];
		forDeletion = gAllObj['UploadExcludeCols'];
		//TuanBA~VNPT~ChangeUploadTemplate~20251014~END
      }

      //const forDeletion = ['MYID', 'MYTIME'];
      listFieldObj = listFieldObj.filter((item) => !forDeletion.includes(item));
      //TuanBA3~20230519~RemoveMYIDAndMYTIMEfromValidation~END
      var listFieldType = gAllArr["DefTables"]["MainTable"];
	  
	  //TuanBA~VNPT~ChangeUploadTemplate~20251014~BEGIN
	  listFieldIndex = listFieldObjOrg.map((item,index) => listFieldObj.includes(item) ? index : undefined).filter(x => x+1);
	  
      //const listType = listFieldType.map((obj) => {
      //  return obj.sorter;
      //});
      //listType.shift();
	  
	  var listFieldType = gAllArr["DefTables"]["MainTable"];
		const listType = listFieldType.filter((el,i) => listFieldIndex.some(j => i === j+1)).map(obj => {
		return obj.sorter;
	  });
	  //TuanBA~VNPT~ChangeUploadTemplate~20251014~END

      workbook.SheetNames.forEach(function (sheetName) {
        let header = XLSX.utils
          .sheet_to_json(workbook.Sheets[sheetName], {
            header: 1,
            defval: "",
          })[0]
          .filter((str) => str !== "");
        //trim col bo khoang trang o cot
        // let header = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { header: 1, defval: "" })[0]
        // .map(str => typeof str === 'string' ? str.trim() : str)
        // .filter(str => str !== '');

        var XL_row_object = XLSX.utils.sheet_to_row_object_array(
          workbook.Sheets[sheetName]
        );
		
		//TuanBA~VNPT~ChangeUploadTemplate~20251014~BEGIN
		XL_row_object.shift();
		//TuanBA~VNPT~ChangeUploadTemplate~20251014~END
					
        var json_object = JSON.stringify(XL_row_object);
		//TuanBA~VNPT~ChangeUploadTemplate~20251014~BEGIN
		//if (XL_row_object.length<1) {
		if (!XL_row_object.length) {
		//TuanBA~VNPT~ChangeUploadTemplate~20251014~BEGIN
						
          gAllObj["ErrorMessage"] = `File không chứa dữ liệu!`;
          resolve(false);
          $("#uploadProgressPopup").modal("hide");
          return;
        }

        // lync add
        for (let i = 0; i < header.length; i++) {
          if (header[i].trim() !== listFieldObj[i].trim()) {
            gAllObj["ErrorMessage"] = `Trường dữ liệu không hợp lệ!!`;
            resolve(false);
            $("#uploadProgressPopup").modal("hide");
            return;
          }
        }
        // end lync

        if (header.length !== listFieldObj.length) {
          gAllObj["ErrorMessage"] = `Trường dữ liệu không hợp lệ!`;
          resolve(false);
          $("#uploadProgressPopup").modal("hide");
          return;
        }
		//TuanBA~VNPT~ValidateMandatory~20251017~BEGIN
		let fieldDefList = gAllObj['UserPrivileges']['GetUserField']['TableFull'][gAllObj["CurrentMeta"]["MyView"]];
		let mandatoryCol = Object.keys(fieldDefList).map((key) => fieldDefList[key]).filter(el => el["11"] === "Y").map(item => item["5"]);
		let mandatoryTitle = Object.keys(fieldDefList).map((key) => fieldDefList[key]).filter(el => el["11"] === "Y").map(item => item["6"]);
		let data_check = JSON.parse(json_object);
		for (let i=0;i< data_check.length;i++){
				let row = data_check[i];
				for (let j=0;j< mandatoryCol.length;j++){
					if(typeof row[mandatoryCol[j]] == "undefined"){
						gAllObj["ErrorMessage"] = `Trường "${mandatoryTitle[j]}" không được bỏ trống!`;
						resolve(false);
						$("#uploadProgressPopup").modal("hide");
					}else if(typeof row[mandatoryCol[j]] == "string"){
						if(row[mandatoryCol[j]].trim().length == 0){
							gAllObj["ErrorMessage"] = `Trường "${mandatoryTitle[j]}" không được bỏ trống!`;
							resolve(false);
							$("#uploadProgressPopup").modal("hide");
						}
					}
				}
			}
		//TuanBA~VNPT~ValidateMandatory~20251017~END
        //TrungNT validate 300625
        if ("PARATB_ENGINE_CALCMAP001" == gAllObj["CurrentMeta"]["MyTable"]) {
          let data_check_connect_by = JSON.parse(json_object);
          for (let i = 0; i < data_check_connect_by.length; i++) {
            let row = data_check_connect_by[i];
            if (row["PURPOSE_CODE"] == row["TABLE_FROM"] && row["TABLE_FROM"]) {
              gAllObj[
                "ErrorMessage"
              ] = `Trường dữ liệu không hợp lệ - PURPOSE_CODE phải khác TABLE_FROM`;
              resolve(false);
              $("#uploadProgressPopup").modal("hide");
            }
            if (row["PURPOSE_CODE"] == row["TABLE_TO"] && row["TABLE_TO"]) {
              gAllObj[
                "ErrorMessage"
              ] = `Trường dữ liệu không hợp lệ - PURPOSE_CODE phải khác TABLE_TO`;
              resolve(false);
              $("#uploadProgressPopup").modal("hide");
            }
            if (row["DESTINATION_VIEW"] == row["TABLE_TO"] && row["TABLE_TO"]) {
              gAllObj[
                "ErrorMessage"
              ] = `Trường dữ liệu không hợp lệ - DESTINATION_VIEW phải khác TABLE_TO`;
              resolve(false);
              $("#uploadProgressPopup").modal("hide");
            }
            if (
              row["DESTINATION_VIEW"] == row["TABLE_FROM"] &&
              row["TABLE_FROM"]
            ) {
              gAllObj[
                "ErrorMessage"
              ] = `Trường dữ liệu không hợp lệ - DESTINATION_VIEW phải khác TABLE_FROM`;
              resolve(false);
              $("#uploadProgressPopup").modal("hide");
            }
            if (
              row["DESTINATION_VIEW"] === row["PURPOSE_CODE"] &&
              row["PURPOSE_CODE"]
            ) {
              gAllObj[
                "ErrorMessage"
              ] = `Trường dữ liệu không hợp lệ - DESTINATION_VIEW phải khác PURPOSE_CODE`;
              resolve(false);
              $("#uploadProgressPopup").modal("hide");
            }
            // if (
              // row["FIELD_FORMULA"] &&
              // row["FIELD_FORMULA"].toUpperCase().includes("EXISTS")
            // ) {
              // gAllObj[
                // "ErrorMessage"
              // ] = `Vui lòng không dùng EXISTS, bạn h chuyển sang dùng join`;
              // resolve(false);
              // $("#uploadProgressPopup").modal("hide");
            // }
          }
        }

        for (let i = 0; i < header.length; i++) {
          if (header[i].trim() !== listFieldObj[i].trim()) {
            gAllObj["ErrorMessage"] = `Trường dữ liệu không hợp lệ!!`;
            resolve(false);
            $("#uploadProgressPopup").modal("hide");
            return;
          }
        }

        /* for (let i = 0; i < header.length; i++) {
						if (header[i] !== listFieldObj[i]) {
							gAllObj["ErrorMessage"] = `Trường dữ liệu không hợp lệ!!`;
							resolve(false);
							$("#uploadProgressPopup").modal("hide");
							return;
						}
					} */
        var rowError = new Set();
        XL_row_object.shift();
        for (let [j, row] of XL_row_object.entries()) {
          // for (let i = 0; i < listType.length; i++) {
          // switch (listType[i]) {
          // case "string":
          // break;
          // case "number":
          // if (isNaN(row[listFieldObj[i]]) && row[listFieldObj[i]]) {
          // rowError.add(j+3);
          // }
          // break;
          // case "date":
          // if (!(Object.prototype.toString.call(row[listFieldObj[i]]) === '[object Date]')) {
          // rowError.add(j+3);
          // }
          // break;
          // }
          // if (rowError.size) {
          // gAllObj["ErrorMessage"] = `Dữ liệu không hợp lệ tại dòng ${Array.from(rowError.values())}`;
          // resolve(false);
          // $("#uploadProgressPopup").modal("hide");
          // }
          // }
          //CHECK DUPLICAGE IN EXCEL FILE

          //BANG 2
          if (header.indexOf("GLOSSARY_TERM") !== -1) {
            if (
              typeof row.GLOSSARY_TERM == "undefined" ||
              row.GLOSSARY_TERM === null
            ) {
            } else {
              // for(let rowIndex = 0; rowIndex < XL_row_object.length; rowIndex++){
              const value = XL_row_object[j][columnNameGLOSSARY_TERM];
              if (value === null || value === undefined) {
                continue; // Bỏ qua các giá trị null/undefined
              }

              if (
                hasColumnNamesGLOSSARY_TERM.has(
                  String(XL_row_object[j][columnNameGLOSSARY_TERM])
                )
              ) {
                gAllObj[
                  "ErrorMessage"
                ] = `Cột ${columnNameGLOSSARY_TERM} tồn tại giá trị trùng nhau! Vui lòng kiểm tra lại!`;
                resolve(false);
                $("#uploadProgressPopup").modal("hide");
                return;
              } else {
                hasColumnNamesGLOSSARY_TERM.add(
                  String(XL_row_object[j][columnNameGLOSSARY_TERM])
                );
              }
            }
          }
        }

        //////////END
      });
      resolve(true);
    };
    reader.onerror = function (ex) {
      gAllObj["ErrorMessage"] = `Dữ liệu không hợp lệ!}`;
      $("#uploadProgressPopup").modal("hide");
      console.log(ex);
      resolve(false);
    };
  });
  return await myPromise;
}

//TuanBA~VNPT~ChangeUploadTemplate~20251014~BEGIN
//function fnTableDownLoad(p_rows, p_ArrFieldList,   isTemplate){
//CuongNT~Update function download~27/02/2023~Start
function fnTableDownLoad(p_rows, p_ArrFieldList, p_descriptionRow, isTemplate) {
	if(gAllObj["CurrentMeta"]["MyMenuType"] === 'Report'){
		l_TableName = gAllObj["ReportData"]['Current']['OrgData']['TABLE_NAME'];
	}else{
		l_TableName = gAllObj["CurrentMeta"]["MyView"]
	}
	
	let commonCodeField = [];
	let commonCodeFinal = [];

	let dateFieldList = [];
	let timestampFieldList = [];
	if (isTemplate) {
		commonCodeFinal = Object.values(gAllObj['UserPrivileges']['GetUserField']['TableFull'][l_TableName])
		.filter(el => el["14"] !== null && !l_excludeCols.includes(el["5"]) && p_ArrFieldList.includes(el["5"])).map(item => {return {fieldName: item["5"], commonCode:item["14"], comment:""}});
	}
//TuanBA~VNPT~ChangeUploadTemplate~20251014~END
  if (p_rows.length || isTemplate) {
    const data = [];
    var m = new Date();
    var dateString =
      m.getUTCFullYear() +
      ("0" + (m.getUTCMonth() + 1)).slice(-2) +
      ("0" + m.getUTCDate()).slice(-2) +
      "_" +
      ("0" + m.getHours()).slice(-2) +
      ("0" + m.getUTCMinutes()).slice(-2) +
      ("0" + m.getUTCSeconds()).slice(-2);
	//TuanBA~VNPT~ChangeUploadTemplate~20251014~BEGIN
	let filename = "";
    //const filename =
    //  l_User + "_" + gAllObj["CurrentMeta"]["MyDesc"] + "_" + dateString;
	if (isTemplate) {
		filename = "Template" + "_" + gAllObj["CurrentMeta"]["MyDesc"] + "_" + dateString;
	}else{
		filename = l_User + "_" + gAllObj["CurrentMeta"]["MyDesc"] + "_" + dateString;
		//filename = l_User + "_" + gAllObj["CurrentMeta"]["MyDesc"];
	}
	//TuanBA~VNPT~ChangeUploadTemplate~20251014~END

    data.push(p_ArrFieldList);
    //TuanBA~VNPT~ChangeUploadTemplate~20251014~BEGIN
	data.push(p_descriptionRow);
	//TuanBA~VNPT~ChangeUploadTemplate~20251014~END
    //data.push(p_FieldType);
    data.push(...p_rows);

    const book = XLSX.utils.book_new();
    const sheet = XLSX.utils.aoa_to_sheet(data);

	//TuanBA~VNPT~ChangeUploadTemplate~20251014~BEGIN
	//TuanBA3~AddCommentToExcelFile
	if (isTemplate) {
		//ListExcludingScreen
		const excludingScreen = ["PARATB_ENGINE_CALCMAP001","FREQ_RUN_KPI_PERIODIC"];
		
		//ListIncludingScreen
		const includingScreen = ["METADATA_NHANSU",
								"METADATA_VIEW",
								"METADATA_VIEW_HISTORY",
								"METADATA_VIEW_DEPENDENCY",
								"METADATA_BANG_NGUON",
								"METADATA_VIEW_BANG",
								"METADATA_KPI",
								"METADATA_KPI_VIEW",
								"TBL_BUSINESS_GLOSSARY"];
		//TuanBA3~GetCommonCodeListName
		commonCodeField = Object.values(gAllObj['UserPrivileges']['GetUserField']['TableFull'][l_TableName])
		.filter(el => el["14"] !== null && !l_excludeCols.includes(el["5"]) && p_ArrFieldList.includes(el["5"])).map(item => item["14"]);

		for (i = 0; i < commonCodeFinal.length; i++) {
			commonCodeFinal[i].comment=commonCodeFinal[i].fieldName + "\n" 
			+ $.map(gAllObj['UserPrivileges']['GetUserCode']['TableFull']['PARTB_STATIC_ALLCODES'][commonCodeField[i]], 
			//function(x){return x["7"] + ". " + x["6"] + " : " + x["5"]}).join('\n');
			function(x){return "   " + x["6"] + " : " + x["5"]}).join('\n');
		}
		commonCodeFinal.sort((a,b) => (a.fieldName > b.fieldName) ? 1 : ((b.fieldName > a.fieldName) ? -1 : 0))

		if(commonCodeFinal.length > 0 
		//&& !excludingScreen.includes(gAllObj["CurrentMeta"]["MyTable"])
		&& includingScreen.includes(gAllObj["CurrentMeta"]["MyTable"])
		){
			sheet.A1.c = [];
			sheet.A1.c.push({a:"Datagov App", t:"List giá trị upload:\n\n" 
							+ $.map(commonCodeFinal, function(x){return x.comment}).join('\n\n')});
		}
	}
	//TuanBA~VNPT~ChangeUploadTemplate~20251014~END

    XLSX.utils.book_append_sheet(book, sheet);
    XLSX.writeFile(book, `${filename}.xlsx`);
  } else {
    $("#modalWarningNoData").modal("show");
  }
  //CuongNT~Update function download~27/02/2023~End
}
//xpupdate 13/11
// function openDialog() {
// 	$("#dialogModal").modal("show");
// }

// function closeDialog(){
// 	$("#dialogModal").modal("hide");
// }

function fnTableCRUD(me) {
  checkSession();
  d = new Date();
  yourDate = [
    d.getFullYear(),
    ("0" + (d.getMonth() + 1)).slice(-2),
    ("0" + d.getDate()).slice(-2),
  ].join("-");
  indexOfMyID = gAllArr["DefTableFields"]["MainTable"].indexOf("MYID") + 1;
  indexOfMyTime = gAllArr["DefTableFields"]["MainTable"].indexOf("MYTIME") + 1;
  indexOfCreatedTime =
    gAllArr["DefTableFields"]["MainTable"].indexOf("CREATED_TIME") + 1;
  indexOfUpdatedTime =
    gAllArr["DefTableFields"]["MainTable"].indexOf("UPDATED_TIME") + 1;
  indexOfCreatedUser =
    gAllArr["DefTableFields"]["MainTable"].indexOf("CREATED_USER") + 1;
  indexOfUpdatedUser =
    gAllArr["DefTableFields"]["MainTable"].indexOf("UPDATED_USER") + 1;
  //TUNGHT Add
  indexOfDatapoint =
    gAllArr["DefTableFields"]["MainTable"].indexOf("DATA_POINT") + 1;

  l_MyId = me.id;
  l_User = gAllObj["VarLists"]["UserName"];
  l_disabled = $("#" + l_MyId).hasClass("disabled");
  fnSysLog("l_MyId:" + l_MyId);
  fnSysLog("l_User:" + l_User);
  fnSysLog("l_disabled:" + l_disabled);
  if (l_disabled) {
    return;
  }
  if (l_MyId == "btnTableUpload" || l_MyId == "btnUploadDoc") {
    $("#uploadModal").modal("show");
  }
  if (l_MyId == "btnUploadDataset") {
    $("#uploadDatasetModal").modal("show");
  }
  if (l_MyId == "btnTableDownloadTemplate") {
    //CuongNT~Update function download~27/02/2023~Start
	
	//TuanBA~VNPT~ChangeUploadTemplate~20251014~BEGIN
	l_excludeCols = gAllObj['UploadExcludeCols'];
	//TuanBA~VNPT~ChangeUploadTemplate~20251014~END
	
    l_descriptionRow = [];
    l_index_row = [];

    for (i = 1; i < gTable.getColumnDefinitions().length; i++) {
	  //TuanBA~VNPT~ChangeUploadTemplate~20251014~BEGIN
      //if (
      //  gTable.getColumnDefinitions()[i].title !== "wfw rowid" &&
      //  gTable.getColumnDefinitions()[i].title !== "org rowid"
      //) {
	  if (!l_excludeCols.includes(gAllArr["DefTableFields"]["MainTable"][i - 1])
		  //TuanBA~VNPT~ExcludeHiddenFields~20260311~BEGIN
		  &&gAllObj['UserPrivileges']['GetUserField']['TableFull'][gAllObj['CurrentMeta']['MyTable']][i][17]!=="Y"
		  //TuanBA~VNPT~ExcludeHiddenFields~20260311~END
	  ){
	  //TuanBA~VNPT~ChangeUploadTemplate~20251014~END
        l_descriptionRow.push(gTable.getColumnDefinitions()[i].title);
        l_index_row.push(gTable.getColumnDefinitions()[i].field);
      }
    }
    var l_ArrFieldList = [];
    gAllArr["DefTableFields"]["MainTable"].forEach((element,index) => {
      //TuanBA~VNPT~ChangeUploadTemplate~20251014~BEGIN
	  //if (element !== 'WFW_ROWID' && element !== 'ORG_ROWID') {
	  if (!l_excludeCols.includes(element)
		  //TuanBA~VNPT~ExcludeHiddenFields~20260311~BEGIN
		&&gAllObj['UserPrivileges']['GetUserField']['TableFull'][gAllObj['CurrentMeta']['MyTable']][index+1][17]!=="Y"  
		//TuanBA~VNPT~ExcludeHiddenFields~20260311~BEGIN
	  ) {
	  //TuanBA~VNPT~ChangeUploadTemplate~20251014~END
        l_ArrFieldList.push(element);
      }
    });

    //tunght added export column tyle start 20jul23 start
    var listFieldType = gAllArr["DefTables"]["MainTable"];
    const listType = listFieldType.map((obj) => {
      return obj.sorter;
    });
    listType.shift();
    var listFieldTypeFinal = [];
    listType.forEach((element) => {
      listFieldTypeFinal.push(element);
    });
    //fnSysLog("lArrRows=" + listFieldTypeFinal);
    //tunght added export column tyle start 20jul23 end

    if (
      gAllObj["CurrentMeta"]["MyTable"] === "VWFW_EWTB_RB_CUST_ALLOC_IMPORT001"
    ) {
      l_ArrFieldList = [
        "MAKER",
        "CHECKER",
        "CONTRACT_NUMBER",
        "PROVINCE_CITY",
        "ALLOCATION_STATUS",
        "NON_ALLOCATION_REASON",
        "CIF_NO",
        "CUSTOMER_NAME",
      ];
      l_descriptionRow = [
        "Maker",
        "Checker",
        "Số hợp đồng",
        "Tỉnh/Thành phố",
        "Phân bổ",
        "Lý do không phân bổ",
        "Mã KH",
        "Tên KH",
      ];
    }
    let index_my_id = l_ArrFieldList.indexOf("MYID");
    if (index_my_id !== -1) {
      l_ArrFieldList.splice(index_my_id, 1);
      l_descriptionRow.splice(index_my_id, 1);
    }
    let index_my_time = l_ArrFieldList.indexOf("MYTIME");
    if (index_my_time !== -1) {
      l_ArrFieldList.splice(index_my_time, 1);
      l_descriptionRow.splice(index_my_time, 1);
    }

    let index_UPDATED_TIME = l_ArrFieldList.indexOf("UPDATED_TIME");
    if (index_UPDATED_TIME !== -1) {
      l_ArrFieldList.splice(index_UPDATED_TIME, 1);
      l_descriptionRow.splice(index_UPDATED_TIME, 1);
    }

    let index_CREATED_USER = l_ArrFieldList.indexOf("CREATED_USER");
    if (index_CREATED_USER !== -1) {
      l_ArrFieldList.splice(index_CREATED_USER, 1);
      l_descriptionRow.splice(index_CREATED_USER, 1);
    }

    let index_UPDATED_USER = l_ArrFieldList.indexOf("UPDATED_USER");
    if (index_UPDATED_USER !== -1) {
      l_ArrFieldList.splice(index_UPDATED_USER, 1);
      l_descriptionRow.splice(index_UPDATED_USER, 1);
    }

    if (gAllObj["CurrentMeta"]["MyTable"] === "ALLTB_DEF_TABLEPOINT_MAP") {
      let index_data_point = l_ArrFieldList.indexOf("DATA_POINT");
      if (index_data_point !== -1) {
        l_ArrFieldList.splice(index_data_point, 1);
        l_descriptionRow.splice(index_data_point, 1);
      }
    }

    // l_ArrFieldList = [...gAllArr["DefTableFields"]["MainTable"]];

    l_ArrFieldList.unshift("");
    l_descriptionRow.unshift("");
    //listFieldTypeFinal.unshift('');
	//TuanBA~VNPT~ChangeUploadTemplate~20251014~BEGIN
    //fnTableDownLoad([], l_ArrFieldList, true);
	fnTableDownLoad([], l_ArrFieldList, l_descriptionRow, true);
	//TuanBA~VNPT~ChangeUploadTemplate~20251014~END
  }
  if (l_MyId == "btnTableDownload") {
    if (gAllObj["CurrentMeta"]["MyTable"] == "PARTB_ELT_SCHEDULER001") {
      gTable.download("csv", "DBScheduler.csv", {}, "all");
    } else if (gAllObj["CurrentMeta"]["MyTable"] == "PARTB_TASK_LIST001") {
      gTable.download("csv", "Tasklist.csv", {}, "all");
    } else if (gAllObj["CurrentMeta"]["MyTable"] == "PARTB_EXTRACTOR_LIST001") {
      gTable.download("csv", "EXTRACTOR_LIST.csv", {}, "all");
    } else if (
      gAllObj["CurrentMeta"]["MyTable"] == "PARTB_EXTRACTOR_SYSTEM001"
    ) {
      gTable.download("csv", "EXTRACTOR_SYSTEM.csv", {}, "all");
    } else {
		//TuanBA~VNPT~ChangeDownloadTemplate~20251015~BEGIN
    //  let tableData = gTable.getData().map((row) => {
    //    Object.keys(row).forEach((key) => {
    //      if (row[key] === null) row[key] = "";
    //    });
    //    return row;
    //  });
	//
    //  //gTable.setData(tableData);  // Cập nhật dữ liệu trước khi xuất
    //  //gTable.download("xlsx", l_User+"_"+gAllObj["CurrentMeta"]["MyDesc"]+".xlsx", {sheetName:gAllObj["CurrentMeta"]["MyDesc"]});
	//
    //  gTable.setData(tableData); // Cập nhật dữ liệu trước khi xuất
    //  gTable.download(
    //    "xlsx",
    //    l_User + "_" + gAllObj["CurrentMeta"]["MyDesc"] + ".xlsx",
    //    {
    //      sheetName: "Sheet1",
    //      documentProcessing: function (workbook) {
    //        let sheetName = workbook.SheetNames[0];
    //        let sheet = workbook.Sheets[sheetName];
    //        console.log(sheet);
    //        // Dòng tiêu đề là dòng 1 (A1, B1, C1, ...)
    //        const range = XLSX.utils.decode_range(sheet["!ref"]);
    //        for (let C = range.s.c; C <= range.e.c; ++C) {
    //          let cellAddress = XLSX.utils.encode_cell({ r: 0, c: C });
    //          let cell = sheet[cellAddress];
    //          if (cell && cell.v && typeof cell.v === "string") {
    //            cell.v = cell.v.toUpperCase();
    //          }
    //        }
    //        return workbook;
    //      },
    //    }
    //  );
			l_excludeCols = gAllObj['DownloadExcludeCols'];
			l_descriptionRow = [];
			l_index_row = ['0'];
			for (i = 1; i < gTable.getColumnDefinitions().length; i++) {
				//TuanBA3~20240626~EB~RemoveFieldNotInDatabase~BEGIN
				if (!l_excludeCols.includes(gAllArr["DefTableFields"]["MainTable"][i - 1])&&gAllObj['UserPrivileges']['GetUserField']['TableFull'][gAllObj['CurrentMeta']['MyTable']][i][17]!=="Y") {
				//TuanBA3~20240626~EB~RemoveFieldNotInDatabase~END
					l_descriptionRow.push(gTable.getColumnDefinitions()[i].title);
					l_index_row.push(gTable.getColumnDefinitions()[i].field)
				}
			}

			var l_arr_row = [];
			l_row = {};
			if (gTable.getData("active").length) {
				let l_arr_row_raw,l_arr_row;
				if(gTable.getSelectedData().length > 0){
					l_arr_row_raw = gTable.getSelectedData().map(Object.values);
				}else{
					l_arr_row_raw = gTable.getData("active").map(Object.values);
				}				
				l_arr_row = l_arr_row_raw.map(item => l_index_row.map((i) => {if (i == 0){return null}else{return item[i]}}));

				var l_ArrFieldList = [];
				gAllArr["DefTableFields"]["MainTable"].forEach((element,index) => {
					if (!l_excludeCols.includes(element)&&gAllObj['UserPrivileges']['GetUserField']['TableFull'][gAllObj['CurrentMeta']['MyTable']][index+1][17]!=="Y") {
						l_ArrFieldList.push(element);
					}
				});
				l_ArrFieldList.unshift('');
				l_descriptionRow.unshift('');
				fnTableDownLoad(l_arr_row, l_ArrFieldList, l_descriptionRow, false);
			} else {
				$("#modalWarningNoData").modal("show");
			}
			//TuanBA~VNPT~ChangeDownloadTemplate~20251015~END
    }

    //PARTB_EXTRACTOR_SYSTEM001

    //xpupdate-080124
    //  actionName =  "EXPORT";
    //  actionUser = l_User;
    //  actionTable = gAllObj["CurrentMeta"]["MyTable"];
    //  payload = "";
    // doAudit(actionName, actionUser, actionTable, payload);
  }
  if (l_MyId == "btnTableDel") {
    var lArrRows = gTable.getSelectedRows();
    l_CurrRow = {};
    fnSysLog("lArrRows=" + lArrRows);
    for (i = 0; i < lArrRows.length; i++) {
      l_CurrRow = lArrRows[i];
      l_CurrData = JSON.parse(JSON.stringify(l_CurrRow.getData()));
      l_CurrPos = l_CurrRow.getPosition();
      var l_rowElement = l_CurrRow.getElement();
      l_rowElement.style.color = "#e3222f";
      var l_role = gAllObj["Users"][gAllObj["VarLists"]["UserName"]].role;
      // Pentest rule (82a7bf40): a user deletes only rows he created (CREATED_USER); ADMIN / VNPT_ADMIN /
      // SYSTEMOWNER delete any row. The server enforces the same rule (ClsJavaJdbc.enforceCrudRowRules); this
      // check only warns before saving. Compared trimmed and case-insensitively (SSO ids differ in case).
      var l_DeleteAnyRoles = ["ADMIN", "VNPT_ADMIN", "SYSTEMOWNER"];
      var l_IsDeleteAdmin = l_DeleteAnyRoles.indexOf(String(l_role || "").trim().toUpperCase()) !== -1;
      var l_HasOwnerCol = indexOfCreatedUser > 0 &&
        gAllArr["DefTableFields"]["MainTable"].includes("CREATED_USER");
      var l_RowOwner = l_HasOwnerCol ? String(l_CurrData[indexOfCreatedUser] == null ? "" : l_CurrData[indexOfCreatedUser]).trim().toUpperCase() : "";
      var l_IsNewRow = !l_CurrData.hasOwnProperty("0") || String(l_CurrData["0"] == null ? "" : l_CurrData["0"]).trim() === "";
      if (l_HasOwnerCol && !l_IsDeleteAdmin && !l_IsNewRow &&
          l_RowOwner !== String(l_User || "").trim().toUpperCase()) {
        l_rowElement.style.color = "";
        $("#IdNoDelete").modal("show");
        continue;
      }
      if (l_CurrData.hasOwnProperty("0")) {
        l_rowid = l_CurrData["0"];
        gAllObj["TableData"]["Delete"][l_rowid] = l_CurrPos;
      }
    }
    fnSysLog(
      'gAllObj["TableData"]["Delete"]' +
        JSON.stringify(gAllObj["TableData"]["Delete"])
    );
  }
  if (l_MyId == "btnTableAdd") {
    l_CurrRow = {};
    //TuanBA3~20221230~AddCreatedTimeWhenAddNewRow~BEGIN
    if (indexOfCreatedUser !== 0) {
      l_CurrRow[String(indexOfCreatedUser)] = l_User;
    }
    if (indexOfMyID !== 0) {
      l_CurrRow[String(indexOfMyID)] = 1;
    }
    if (indexOfMyTime !== 0) {
      l_CurrRow[String(indexOfMyTime)] = yourDate;
    }
    if (indexOfCreatedTime !== 0) {
      l_CurrRow[String(indexOfCreatedTime)] = yourDate;
    }
    //TUNGHT ADD
    if (indexOfDatapoint !== 0) {
      l_CurrRow[String(indexOfDatapoint)] = 1;
    }
    //TuanBA3~20221230~AddCreatedTimeWhenAddNewRow~END
    gTable.addRow(l_CurrRow, true).then(fnEventAfterAddRow);
  }
  if (l_MyId == "btnTableCopy") {
    fnSysLog("Preparing Copy");
    var lArrRows = gTable.getSelectedRows();
    l_CurrRow = {};
    l_CurrArr = [];
    //fnSysLog("lArrRows="+JSON.stringify(lArrRows));
    if (lArrRows.length > 0) {
      for (j = 0; j < lArrRows.length; j++) {
        gAllObj["CurrentSelectedRow"] = lArrRows[j];
        l_CurrRow = JSON.parse(JSON.stringify(lArrRows[j].getData()));
        l_CurrRow["0"] = "";
        gAllObj["CurrentSelectedData"] = l_CurrRow;
        l_CurrArr.push(l_CurrRow);
        lArrRows[j].deselect();
      }
    } else {
      return;
    }
    for (j = 0; j < l_CurrArr.length; j++) {
      gTable.addRow(l_CurrArr[j], true).then(fnEventAfterAddRow);
    }
  }
  if (l_MyId == "btnTableSave") {
    $("#confirmSaveModal").modal("show");
  }

  if (l_MyId == "btnFormSave") {
    $("#confirmFormSaveModal").modal("show");
  }
  if (l_MyId == "btnTableReloadCache") {
    socket.emit("reloadCacheHtmlTable", {});
    toastr.success("Thành công!");
  }

  //HaiTT~Maker/Checker~20260417~BEGIN
  if (l_MyId == "btnApproveRequest" || l_MyId == "btnApproveAccept" || l_MyId == "btnApproveReject") {
    fnSysLog("Preparing send request approve");
    gAllObj["TableData"]["Approve"] = gAllObj["TableData"]["Approve"] || {};

    var selectedRows = gTable.getSelectedRows();
    selectedRows.forEach(function (row) {
        var rowData = row.getData();
        var rowId = rowData["0"]; // field "0" là rowid theo code của bạn
        if (rowId && rowId.trim() !== "") {
            gAllObj["TableData"]["Approve"][rowId] = true;           
        }
    });    
    l_DataArr = fnSaveRow2Data(selectedRows);
    var action_type = "";
    if (l_MyId == "btnApproveRequest") {
      action_type = "APPROVE_REQUEST";
    }
    else if (l_MyId == "btnApproveAccept") {
      action_type = "APPROVE_ACCEPT";
    }
    else if (l_MyId == "btnApproveReject") {
      action_type = "APPROVE_REJECT";
    }       
    fnTableApprove(l_DataArr, action_type);   

    if (l_MyId == "btnApproveRequest") {
      toastr.success("Gửi phê duyệt thành công!");
    }
    else if (l_MyId == "btnApproveAccept") {
      toastr.success("Phê duyệt thành công!");
    }
    else if (l_MyId == "btnApproveReject") {
      toastr.success("Từ chối duyệt thành công!");
    }  
  }
  //HaiTT~Maker/Checker~20260417~END
}

// lync validate purpose_code = DYNAMIC_SYSTEMVAR
function isValidLovCode(purpose_code, lov_code) {
  if (purpose_code === "DYNAMIC_SYSTEMVAR") {
    // Regex kiểm tra @@xxx@@, trong đó xxx là ít nhất 1 ký tự không phải @
    const regex = /^@@[^@]+@@$/;
    return regex.test(lov_code);
  }
  // Nếu không phải DYNAMIC SYSTEMVAR thì không cần kiểm tra gì thêm
  return true;
}

function fnSwitchChange(el) {
  el.value = el.checked ? "isTable" : "isView";
  console.log("Giá trị value của switch:", el.value);
  gAllObj["FlagToTable"] = el.value;
}

//TuanBA~VNPT~AddDatabaseSearchType~20251006~BEGIN
//function fnDBSearchTypeSwitchChange(el) {
function fnDBSearchTypeSwitchChange(id) {
  //el.value = el.checked ? "searchLike":"searchEqual";
  //gAllObj["DBSearchType"] = el.value;
  var activeSpan = $(`#${id}`).find('.activeSpan');
	if (!activeSpan.hasClass("active")) { 
		activeSpan.css('left', '50%');
		activeSpan.addClass('active');
		gAllObj["DBSearchType"] = "searchEqual";    
	}else if (activeSpan.hasClass("active")) {
		activeSpan.css('left', '0');
		activeSpan.removeClass('active');
		gAllObj["DBSearchType"] = "searchLike";
	}
}
//TuanBA~VNPT~AddDatabaseSearchType~20251006~END

function fnSqlLineage()
{
  l_JsonUser = {
    "User": gAllObj["VarLists"]["UserName"],
    "SocketChannel": "Data",
    "MyAction": "SELECT",
    "TableName": "",
    "SpecialMission": "No",
    "SpecialMessage": {},
    "SocketId": socket.id
}
  sql = codeMirrorInstance.getValue().trim();
  if(sql.trim() === ""){
    const dialog = document.getElementById('sqlCheckDialog');
    dialog.showModal();
    return;
  }
  l_JsonFinal=        
  {
    "UserHeader":l_JsonUser,
    "Data":
    {
      "0": "",
      "1": sql
    }    
  };

  $("#uploadProgressPopup").modal("show");
  $(".snippet").hide();
  $("#progress_line").css("width", "40%");
  socket.emit("DataVisual", l_JsonFinal);
  setTimeout(function() {
  $("#uploadProgressPopup").modal("hide");
}, 2500);

}


//TruongTX~Visualize~20251001~BEGIN
function fnVisualSQL(){
var lArrRows = gTable.getSelectedRows();
if (lArrRows.length == 0) {
    toastr.info("Bạn chưa chọn bản ghi nào !");
    return;
  }
  const columns = gTable.getColumns();
lArrRows.forEach((row) => {
    const rowData = row.getData();
    columns.forEach((col, index) => {
      const def = col.getDefinition();
      const title = def.title;
      const field = def.field;
      if (title === "mytime" && field) {
        let dmytime = new Date();
        newDate = [
          dmytime.getFullYear(),
          ("0" + (dmytime.getMonth() + 1)).slice(-2),
          ("0" + dmytime.getDate()).slice(-2),
        ].join("-");
        rowData[field] = newDate;
      }
      let value_lov_code = rowData[field];
      if (typeof value_lov_code === "string") {
        value_lov_code = value_lov_code.trim();
        rowData[field] = value_lov_code;
      }
      let _cellError = row.getCell(field);
      if (typeof _cellError.getElement === "function") {
        _cellError.getElement().style.backgroundColor = "transparent";
      }
      //console.log(`- Cột: ${title}, Giá trị: ${rowData[field]}`);
    });
    // row.update(rowData);
   // let sqlCode = rowData[3];
    //let sqlStatement = rowData[4];
    console.log("l_JsonUser: ",l_JsonUser);
    if(gAllObj["CurrentMeta"]["MyMenu"] === "GenTbldyn"){
      l_JsonFinal=        
          {
            "UserHeader":l_JsonUser,
            "Data":
            {
              "0": rowData[[gAllArr["DefTableFields"]['MainTable'].indexOf('PURPOSE_CODE') + 1]],
              "1": rowData[[gAllArr["DefTableFields"]['MainTable'].indexOf('FINAL_SQL_ORACLE') + 1]]
            }    
          };
    }else if(gAllObj["CurrentMeta"]["MyMenu"] === "ColumnLineageGroup"){
      l_JsonFinal=        
          {
            "UserHeader":l_JsonUser,
            "Data":
            {
              "0": rowData[[gAllArr["DefTableFields"]['MainTable'].indexOf('PURPOSE_CODE') + 1]],
              "1": rowData[[gAllArr["DefTableFields"]['MainTable'].indexOf('FINAL_SQL_SINGLESTORE_GROUP') + 1]]
            }    
          };
    }
  });
  $("#uploadProgressPopup").modal("show");
  $(".snippet").hide();
  $("#progress_line").css("width", "40%");
  socket.emit("DataVisual", l_JsonFinal);
  setTimeout(function() {
  $("#uploadProgressPopup").modal("hide");
}, 2500);
//$("#btnTableSearch").click();
fnSysLog("DataVisual: "+JSON.stringify(l_JsonFinal));      
}
//TruongTX~Visualize~20251001~END

function fnSave() {
  var lArrRows = gTable.getSelectedRows();
 
  // lync add check bang ma chung
  const columns = gTable.getColumns();
  let check_bangmachung = false;
  let check_purpose_code = "";
  let check_lov_code = "";
  lArrRows.forEach((row) => {
    const rowData = row.getData();
    columns.forEach((col, index) => {
      const def = col.getDefinition();
      const title = def.title;
      const field = def.field;
	  
      // lync fix update mytime and update time
      let dmytime = new Date();
      newDate = [
        dmytime.getFullYear(),
        ("0" + (dmytime.getMonth() + 1)).slice(-2),
        ("0" + dmytime.getDate()).slice(-2),
      ].join("-");

      if (indexOfUpdatedTime == 0) {
        if (title === "mytime" && field) {
          rowData[field] = newDate;
        }
      } else {
        if (title === "updated time" && field) {
          rowData[field] = newDate;
        }
      }
      // end lync 
	  
      //if (title === 'lov code' || title === 'purpose code' || title === 'destination view' || title === 'lov value') {
      let value_lov_code = rowData[field];
      if (typeof value_lov_code === "string") {
        value_lov_code = value_lov_code.trim();
        rowData[field] = value_lov_code;
      }

      //  //xp update
      //   if(gAllObj["CurrentMeta"]["MyTable"]  == 'TBL_MANGAGE_URL_CONN' && title === "user string"){
      //     if(rowData[field] = "ACTIVE"){

      //     }

      //   }

      let _cellError = row.getCell(field);
      if (typeof _cellError.getElement === "function") {
        _cellError.getElement().style.backgroundColor = "transparent";
      }
      if (
        gAllObj["CurrentMeta"]["MyTable"] === "PARTB_STATIC_ALLCODES" &&
        title === "purpose code"
      ) {
        check_purpose_code = rowData[field];
      }
      if (
        gAllObj["CurrentMeta"]["MyTable"] === "PARTB_STATIC_ALLCODES" &&
        title === "lov code"
      ) {
        check_lov_code = rowData[field];
      }

      if (
        gAllObj["CurrentMeta"]["MyTable"] === "PARTB_STATIC_ALLCODES" &&
        check_lov_code
      ) {
        if (!isValidLovCode(check_purpose_code, check_lov_code)) {
          check_bangmachung = true;
          $("#commonAlertContent").text(
            `⚠️ Trường lov code phải có định dạng @@VALUE@@ khi purpose code là DYNAMIC_SYSTEMVAR`
          );
          $("#commonModal").modal("show");
          return;
        }
      }

      if (
        gAllObj["CurrentMeta"]["MyTable"] === "PARTB_STATIC_ALLCODES" &&
        !value_lov_code &&
        (title === "lov code" ||
          title === "purpose code" ||
          title === "lov value")
      ) {
        //_cellError.getElement().style.backgroundColor = gAllObj["BackgroundColor"]['red']; // 
        //_cellError.getElement().click();
        check_bangmachung = true;
        $("#commonAlertContent").text(
          `⚠️ Trường ${title} không được để trống!`
        );
        $("#commonModal").modal("show");
        return;
      }
      //}

      if (title === "view code") {
        key_lock = rowData[field];
      }
      //console.log(`- Cột: ${title}, Giá trị: ${rowData[field]}`);
    });
    // ✅ cập nhật lại dòng
    row.update(rowData);
  });

  if (check_bangmachung) {
    return;
  }
  // end lync
  /*
	function isHeaderFilterActive() {
		let filters = gTable.getHeaderFilters();
		return filters.some(filter => filter.value !== "" && filter.value !== null);
	}

	var lArrRows;

	if (isHeaderFilterActive()) {

		lArrRows = gTable.getRows("visible");

	} else {
		lArrRows = gTable.getSelectedRows();
	}
	*/

  var counter = 0;
  gAllObj["FlagHasFormData"] = 0;
  l_DataArr = fnSaveRow2Data(lArrRows);
  fnSysLog("l_DataArr_2============== 1: " + JSON.stringify(l_DataArr));
  //TuanBA3~20221230~AddUpdatedTimeWhenSave~BEGIN

  // if(        gAllObj["CurrentMeta"]["MyTable"] == "VWPAR_AUTO_VIEW_INSERT004"
  // )
  // {
  //   let tempInsert = l_DataArr[0].INSERT;

  //   l_DataArr[0].INSERT = l_DataArr[0].UPDATE;

  //   l_DataArr[0].UPDATE = tempInsert;

  //   fnSysLog("l_DataArr_2============== 2: " + JSON.stringify(l_DataArr));
  // }
	
	//TuanBA~VNPT~ValidateMandatory~20251017~BEGIN
	var lAllRows = gTable.getRows();
	for (x = 0; x < lAllRows.length; x++) {
		lAllRows[x]['_row'].getElement().style.backgroundColor = '';
		for (y = 0; y < lAllRows[x]['_row']['cells'].length; y++) {
			lAllRows[x]['_row']['cells'][y].getElement().style.backgroundColor = 'transparent';
		}
	};
	//TuanBA~VNPT~ValidateMandatory~20251017~END
	
  for (j = 0; j < lArrRows.length; j++) {
    if (l_DataArr[0]["INSERT"][lArrRows[j].getPosition()] !== undefined) {
      //not allow to change UPDATED_TIME
      if (indexOfUpdatedTime !== 0) {
        delete l_DataArr[0]["INSERT"][lArrRows[j].getPosition()]["Data"][
          String(indexOfUpdatedTime)
        ];
      }
      //not allow to change CREATED_USER
      if (indexOfCreatedUser !== 0) {
        l_DataArr[0]["INSERT"][lArrRows[j].getPosition()]["Data"][
          String(indexOfCreatedUser)
        ] = l_User;
      }
      //delete UPDATED_USER
      if (indexOfUpdatedUser !== 0) {
        delete l_DataArr[0]["INSERT"][lArrRows[j].getPosition()]["Data"][
          String(indexOfUpdatedUser)
        ];
      }
    }
    if (l_DataArr[0]["UPDATE"][lArrRows[j].getPosition()] !== undefined) {
      // trungnt4 : fix disable sau khi click button save form bảng mã chung
      let selectedRows = gTable.getSelectedRows();
      if (
        selectedRows &&
        gAllObj["CurrentMeta"]["MyTable"] == "PARTB_STATIC_ALLCODES"
      ) {
        selectedRows.forEach((row) => {
          let rowData = row.getData();
          // Thêm thuộc tính disabled
          rowData.disabled = true;
          row.getElement().classList.add("disabled-row");
          // Cập nhật lại dữ liệu của row
          row.update(rowData);
        });
        selectedRows = null;
      }

      //end trungnt4 fix
      if (
        JSON.stringify(
          l_DataArr[0]["UPDATE"][lArrRows[j].getPosition()]["Data"]
        ) !== "{}"
      ) {
        //not allow to change MyID
        if (indexOfMyID !== 0) {
          delete l_DataArr[0]["UPDATE"][lArrRows[j].getPosition()]["Data"][
            String(indexOfMyID)
          ];
        }
        //TUNGHT Add

        if (indexOfDatapoint !== 0) {
          delete l_DataArr[0]["UPDATE"][lArrRows[j].getPosition()]["Data"][
            String(indexOfDatapoint)
          ];
        }

        //not allow to change CreatedTime
        if (indexOfCreatedTime !== 0) {
          delete l_DataArr[0]["UPDATE"][lArrRows[j].getPosition()]["Data"][
            String(indexOfCreatedTime)
          ];
        }
        //not allow to change CREATED_USER
        if (indexOfCreatedUser !== 0) {
          delete l_DataArr[0]["UPDATE"][lArrRows[j].getPosition()]["Data"][
            String(indexOfCreatedUser)
          ];
        }
        if (
          JSON.stringify(
            l_DataArr[0]["UPDATE"][lArrRows[j].getPosition()]["Data"]
          ) !== "{}"
        ) {
          if (indexOfUpdatedUser !== 0) {
            l_DataArr[0]["UPDATE"][lArrRows[j].getPosition()]["Data"][
              String(indexOfUpdatedUser)
            ] = l_User;
          }
          // lync fix update mytime and update time
          if (indexOfMyTime !== 0 && indexOfUpdatedTime == 0) {
          	l_DataArr[0]['UPDATE'][lArrRows[j].getPosition()]['Data'][String(indexOfMyTime)] = yourDate;
          };
		  // end lync
		  
          if (indexOfUpdatedTime !== 0) {
            l_DataArr[0]["UPDATE"][lArrRows[j].getPosition()]["Data"][
              String(indexOfUpdatedTime)
            ] = yourDate;
          }
        }
      }
    }
  }
  l_ArrDelete2 = gAllObj["TableData"]["Delete"];
  console.log(Object.keys(l_ArrDelete2).length);

	//TuanBA~VNPT~ValidateMandatory~20251017~BEGIN
	tempObject = gAllObj['UserPrivileges']['GetUserField']['TableFull'][gAllObj["CurrentMeta"]["MyView"]];
	//TuanBA~VNPT~FixChangingColumnSequence~20251021~BEGIN
	tempIndexObj = Object.keys(gTable.getColumnDefinitions()).map((key) => Number(gTable.getColumnDefinitions()[key]["field"]));
	//TuanBA~VNPT~FixChangingColumnSequence~20251021~END
	for (i = 0; i < lArrRows.length; i++) {
		//TuanBA~VNPT~AddColumnTrigger~20251209~BEGIN 
		var mandatoryFieldList=[];
		var mandatoryFieldListDynamic=[];
		var mandatoryFieldListFinal=[];
		//TuanBA~VNPT~AddColumnTrigger~20251209~END 
		for (let j = 1; j <= Object.keys(tempObject).length; j++) {
			if (tempObject[j][11] === "Y" && lArrRows[i]["_row"]["cells"][j]) {
				lArrRows[i]["_row"]["cells"][j]["column"]["definition"]["validator"] = 'required';
				//TuanBA~VNPT~AddColumnTrigger~20251209~BEGIN 
				mandatoryFieldList.push(String(j));
				//TuanBA~VNPT~AddColumnTrigger~20251209~END			
			}
			//TuanBA~VNPT~AddColumnTrigger~20251209~BEGIN 
      if(!gAllObj["ColumnTriggerMenu"])gAllObj["ColumnTriggerMenu"] = [];
			 if(gAllObj["ColumnTriggerMenu"].indexOf(gAllObj["CurrentMeta"]["MyMenu"]) != -1){
			  let tempIndex = Object.keys(tempIndexObj).find(key => tempIndexObj[key] === j);
				if(lArrRows[i]["_row"]["cells"][tempIndex]){
				  const l_Trigger = gAllObj["UserPrivileges"]["GetColumnTrigger"];
				  const l_Menu = gAllObj["CurrentMeta"]["MyMenu"];
				  const l_ViewName = gAllObj["CurrentMeta"]["MyView"];
				  if(l_Trigger[l_Menu].hasOwnProperty(l_ViewName)){
					if(l_Trigger[l_Menu][l_ViewName].hasOwnProperty(tempObject[tempIndex][5])){
					  const l_TriggerColList = l_Trigger[l_Menu][l_ViewName][tempObject[tempIndex][5]];
					  if(lArrRows[i]["_row"]["cells"][tempIndex].value){
						  // Get the mapping of Required field indices
						  //TuanBA~20260203
						  let requiredFieldsToMap;
						  if(l_TriggerColList[lArrRows[i]["_row"]["cells"][tempIndex].value]){
							requiredFieldsToMap = l_TriggerColList[lArrRows[i]["_row"]["cells"][tempIndex].value]["TriggerColumnCodeRequired"];
						  }else{
							requiredFieldsToMap = [];
						  }
						  const requiredMapping = mapFieldsToIndices(tempObject, requiredFieldsToMap);                  
						  
						  // Return array of Required field indices
						  mandatoryFieldListDynamic = requiredFieldsToMap.map(fieldName => 
							requiredMapping[fieldName] ? requiredMapping[fieldName].index : null
						  );
						  
					}    
					}
				  }
				}
			  }
			//TuanBA~VNPT~AddColumnTrigger~20251209~END
		}
		//TuanBA~VNPT~AddColumnTrigger~20251209~BEGIN
		mandatoryFieldListFinal = [...mandatoryFieldList, ...mandatoryFieldListDynamic];
		//TuanBA~VNPT~AddColumnTrigger~20251209~END
		
		//TuanBA~VNPT~FixChangingColumnSequence~20251021~BEGIN
		//for (var index = 0; index < lArrRows[i]["_row"]["cells"].length; index++) {
		//	if(!(lArrRows[i]["_row"]["data"][0] in gAllObj["TableData"]["Delete"]) && lArrRows[i]["_row"]["data"][0]){
		//		if ((!lArrRows[i]["_row"]["cells"][index].value) && lArrRows[i]["_row"]["cells"][index]["column"]["definition"]["validator"] === "required") {				
		//				counter += 1;
		//				lArrRows[i]['_row']['cells'][index].getElement().style.backgroundColor = gAllObj["BackgroundColor"]['red'];
		//			}
		//		else if (index > 0){
		//			if (tempObject[index][7].indexOf("NUMBER") !== -1 && lArrRows[i]["_row"]["cells"][index].value !== ""){
		//				if (isNaN(lArrRows[i]["_row"]["cells"][index].value)) {
		//					lArrRows[i]['_row']['cells'][index].getElement().style.backgroundColor = gAllObj["BackgroundColor"]['red'];
		//					$('#freezeModalFix').modal('hide');
		//					$("#commonAlertContent").text("Vui lòng nhập định dạng số!");
		//					$("#commonModal").modal("show");
		//					return;
		//				}
		//			}
		//			else if (tempObject[index][7].indexOf("DATE") !== -1 ){
		//				if (lArrRows[i]["_row"]["cells"][index].value == "Invalid date") {
		//					lArrRows[i]['_row']['cells'][index].getElement().style.backgroundColor = gAllObj["BackgroundColor"]['red'];
		//					$('#freezeModalFix').modal('hide');
		//					$("#commonAlertContent").text("Vui lòng nhập đúng định dạng ngày!");
		//					$("#commonModal").modal("show");
		//					return;
		//				}
		//			}
		//			// else if (gAllArr['DefTables']['MainTable'][index]['editorParams']
		//			// 		&& tempObject[index][17] !== "Y" && tempObject[index][27] !== "Y" ){
		//			// 	if (!Object.keys(gAllArr['DefTables']['MainTable'][index]['editorParams']['values']).includes(lArrRows[i]["_row"]["cells"][index].value)) {
		//			// 		lArrRows[i]['_row']['cells'][index].getElement().style.backgroundColor = gAllObj["BackgroundColor"]['red'];
		//			// 		$('#freezeModalFix').modal('hide');
		//			// 		$("#commonAlertContent").text("Vui lòng chọn giá trị trong Dropdown list!");
		//			// 		$("#commonModal").modal("show");
		//			// 		return;
		//			// 	}
		//			// }
		//			else {
		//				lArrRows[i]['_row']['cells'][index].getElement().style.backgroundColor = "transparent";
		//			}				
		//		}
		//	}
		//}
		for (var index = 1; index < lArrRows[i]["_row"]["cells"].length; index++) {
			let tempIndex = Object.keys(tempIndexObj).find(key => tempIndexObj[key] === index);
			if(!(lArrRows[i]["_row"]["data"][0] in gAllObj["TableData"]["Delete"]) 
				//TuanBA~VNPT~FixNotValidatingMandatoryWhenAddNewRow~20251113~BEGIN
				//&& lArrRows[i]["_row"]["data"][0]
				//TuanBA~VNPT~FixNotValidatingMandatoryWhenAddNewRow~20251113~END
			){
				
				//TuanBA~VNPT~FixHiddenCol~20251103~BEGIN
				if(!tempIndex){
					continue;
				}
				//TuanBA~VNPT~FixHiddenCol~20251103~END
				
				//TuanBA~VNPT~AddColumnTrigger~20251211~BEGIN
					//if ((!lArrRows[i]["_row"]["cells"][tempIndex].value) && lArrRows[i]["_row"]["cells"][tempIndex]["column"]["definition"]["validator"] === "required") {				
					if ((!lArrRows[i]["_row"]["cells"][tempIndex].value) && mandatoryFieldListFinal.indexOf(String(index)) != -1){
				//TuanBA~VNPT~AddColumnTrigger~20251211~END
					counter += 1;
						lArrRows[i]['_row']['cells'][tempIndex].getElement().style.backgroundColor = gAllObj["BackgroundColor"]['red'];
					}
				else if (index > 0){
					if (tempObject[index][7].indexOf("NUMBER") !== -1 && lArrRows[i]["_row"]["cells"][tempIndex].value !== ""){
						if (isNaN(lArrRows[i]["_row"]["cells"][tempIndex].value) && lArrRows[i]["_row"]["cells"][tempIndex].value!=undefined) {
							lArrRows[i]['_row']['cells'][tempIndex].getElement().style.backgroundColor = gAllObj["BackgroundColor"]['red'];
							$('#freezeModalFix').modal('hide');
							$("#commonAlertContent").text("Vui lòng nhập định dạng số!");
							$("#commonModal").modal("show");
							return;
						}
					}
					else if (tempObject[index][7].indexOf("DATE") !== -1 ){
						if (lArrRows[i]["_row"]["cells"][tempIndex].value == "Invalid date") {
							lArrRows[i]['_row']['cells'][tempIndex].getElement().style.backgroundColor = gAllObj["BackgroundColor"]['red'];
							$('#freezeModalFix').modal('hide');
							$("#commonAlertContent").text("Vui lòng nhập đúng định dạng ngày!");
							$("#commonModal").modal("show");
							return;
						}
					}
					// else if (gAllArr['DefTables']['MainTable'][index]['editorParams']
					// 		&& tempObject[index][17] !== "Y" && tempObject[index][27] !== "Y" ){
					// 	if (!Object.keys(gAllArr['DefTables']['MainTable'][index]['editorParams']['values']).includes(lArrRows[i]["_row"]["cells"][tempIndex].value)) {
					// 		lArrRows[i]['_row']['cells'][tempIndex].getElement().style.backgroundColor = gAllObj["BackgroundColor"]['red'];
					// 		$('#freezeModalFix').modal('hide');
					// 		$("#commonAlertContent").text("Vui lòng chọn giá trị trong Dropdown list!");
					// 		$("#commonModal").modal("show");
					// 		return;
					// 	}
					// }
					else {
						lArrRows[i]['_row']['cells'][tempIndex].getElement().style.backgroundColor = "transparent";
					}				
				}
			}
		}
		//TuanBA~VNPT~FixChangingColumnSequence~20251021~END
	}
	if (counter >= 1) {
		$('#freezeModalFix').modal('hide');
		$("#commonAlertContent").text("Các trường Mandatory không được bỏ trống!");
		$("#commonModal").modal("show");
		return;
	}
	//TuanBA~VNPT~ValidateMandatory~20251017~END

	//TuanBA~VNPT~ValidateInputDICT_PII_RULE001~20251106~BEGIN
	if (gAllObj["CurrentMeta"]["MyView"] === 'DICT_PII_RULE001' &&
		Object.keys(l_ArrDelete2).length === 0) {
		tempObject = gAllObj['UserPrivileges']['GetUserField']['TableFull'][gAllObj["CurrentMeta"]["MyView"]];
		for (i = 0; i < lArrRows.length; i++) {
			// for (let j = 1; j <= Object.keys(tempObject).length; j++) {
			//     if (tempObject[j][11] === "Y" && lArrRows[i]["_row"]["cells"][j]) {
			//         lArrRows[i]["_row"]["cells"][j]["column"]["definition"]["validator"] = 'required';
			//     }
			// }
			let rowData = lArrRows[i].getData(); // Lấy dữ liệu của hàng hiện tại
			
			
			let ruleName = rowData[3] ? String(rowData[3]).trim() : "";
			let ruleType = rowData[4] ? String(rowData[4]).trim() : "";
			let ruleLabel = rowData[5] ? String(rowData[5]).trim() : "";
			let ruleStatus = rowData[7] ? String(rowData[7]).trim() : "";
			//transparent cell
			let ruleNameCell = lArrRows[i].getCell(3);
			let ruleTypeCell = lArrRows[i].getCell(4);
			let ruleLabelCell = lArrRows[i].getCell(5);
			let ruleStatusCell = lArrRows[i].getCell(7);

			ruleNameCell.getElement().style.backgroundColor = "transparent";
			ruleTypeCell.getElement().style.backgroundColor = "transparent";
			ruleStatusCell.getElement().style.backgroundColor = "transparent";

			if (ruleName === "") {

				if (ruleNameCell) {
					ruleNameCell.getElement().style.backgroundColor = gAllObj["BackgroundColor"]['red']; // 🔴 Tô đỏ ô bị lỗi
					ruleNameCell.getElement().click();
				}  
				$("#commonAlertContent").text("⚠️ Trường Tên dữ liệu không được để trống!");
				$("#commonModal").modal("show");
				return;
			}
			if (ruleType === "") {
				if (ruleTypeCell) {
					ruleTypeCell.getElement().style.backgroundColor = gAllObj["BackgroundColor"]['red']; // 🔴 Tô đỏ ô bị lỗi
					ruleTypeCell.getElement().click();
				}
				$("#commonAlertContent").text("⚠️ Trường Thẻ dữ liệu không được để trống!");
				$("#commonModal").modal("show");	
				return;
			}

			if (ruleLabel === "") {
				if (ruleLabelCell) {
					ruleLabelCell.getElement().style.backgroundColor = gAllObj["BackgroundColor"]['red']; // 🔴 Tô đỏ ô bị lỗi
					ruleLabelCell.getElement().click();
				}
				$("#commonAlertContent").text("⚠️ Trường Nhãn dữ liệu không được để trống!");
				$("#commonModal").modal("show");	
				return;
			}

			if (ruleStatus === "") {
				if (ruleStatusCell) {
					ruleStatusCell.getElement().style.backgroundColor = gAllObj["BackgroundColor"]['red'];	 // 🔴 Tô đỏ ô bị lỗi

					ruleStatusCell.getElement().click();
				}		
				$("#commonAlertContent").text("⚠️ Trường Hiệu lực không được để trống!");
				$("#commonModal").modal("show");	
				return;
			}
		}		
	}
	//TuanBA~VNPT~ValidateInputDICT_PII_RULE001~20251106~END

	//NGUYENLT~PII ADDED VALIDDATE FIELDS WHEN INPUT DATA*TAXONOMY START
	if ((gAllObj["CurrentMeta"]["MyView"] === 'DATA_DOMAIN_TAXONOMY' 
		|| gAllObj["CurrentMeta"]["MyView"] === 'DATA_BUSINESS_TAXONOMY' 
		|| gAllObj["CurrentMeta"]["MyView"] === 'DATA_REGION_TAXONOMY') &&
		Object.keys(l_ArrDelete2).length === 0) {
		tempObject = gAllObj['UserPrivileges']['GetUserField']['TableFull'][gAllObj["CurrentMeta"]["MyView"]];
    for (i = 0; i < lArrRows.length; i++) {
        // for (let j = 1; j <= Object.keys(tempObject).length; j++) {
        //     if (tempObject[j][11] === "Y" && lArrRows[i]["_row"]["cells"][j]) {
        //         lArrRows[i]["_row"]["cells"][j]["column"]["definition"]["validator"] = 'required';
        //     }
        // }
		let rowData = lArrRows[i].getData(); // Lấy dữ liệu của hàng hiện tại
		
		let hierarchyType = rowData[2] ? String(rowData[2]).trim() : "";
		let hierarchyName = rowData[4] ? String(rowData[4]).trim() : "";
		//transparent cell
		let hierarchyTypeCell = lArrRows[i].getCell(2);
		let hierarchyNameCell = lArrRows[i].getCell(4);

		hierarchyTypeCell.getElement().style.backgroundColor = "transparent";
		hierarchyNameCell.getElement().style.backgroundColor = "transparent";

		if (hierarchyType === "") {

			if (hierarchyTypeCell) {
				hierarchyTypeCell.getElement().style.backgroundColor = gAllObj["BackgroundColor"]['red']; // 🔴 Tô đỏ ô bị lỗi
				// hierarchyTypeCell.getElement().click();
			}  
            $("#commonAlertContent").text("⚠️ Trường Loại phân cấp không được để trống!");
            $("#commonModal").modal("show");
            return;
        }
		if (hierarchyName === "") {
			if (hierarchyNameCell) {
				hierarchyNameCell.getElement().style.backgroundColor = gAllObj["BackgroundColor"]['red']; // 🔴 Tô đỏ ô bị lỗi
				hierarchyNameCell.getElement().click();
			}
			$("#commonAlertContent").text("⚠️ Trường Tên phân cấp không được để trống!");
			$("#commonModal").modal("show");	
			return;
		}

	}
	
	}
  if (
    gAllObj["CurrentMeta"]["MyView"] === "VWPAR_AUTO_VIEW_INSERT001" &&
    Object.keys(l_ArrDelete2).length === 0
  ) {
	
    //tempObject = gAllObj['UserPrivileges']['GetUserField']['TableFull'][gAllObj["CurrentMeta"]["MyView"]];
    for (i = 0; i < lArrRows.length; i++) {
      let rowData = lArrRows[i].getData(); // Lấy dữ liệu của hàng hiện tại
	  console.log("rowData",rowData);  
	  fnSysLog("rowData11:"+rowData);

      let fieldTablename = rowData[6] ? String(rowData[6]).trim() : "";
      let finalsqlSS = rowData[11] ? String(rowData[11]).trim() : "";
      //transparent cell
      let fieldTablenameCell = lArrRows[i].getCell(6);
      let fieldfinalsqlSSCell = lArrRows[i].getCell(11);
      fieldTablenameCell.getElement().style.backgroundColor = "transparent";
      fieldfinalsqlSSCell.getElement().style.backgroundColor = "transparent";

      //CHECK NULL Table name

      if (fieldTablename === "") {
        //console.log('get cell value is: ' + lArrRows[i].getCell());
        //let purposeCell = lArrRows[i].getCell(3);

        if (fieldTablenameCell) {
          fieldTablenameCell.getElement().style.backgroundColor =
            gAllObj["BackgroundColor"]["red"]; // 
          fieldTablenameCell.getElement().click();
        }
        $("#commonAlertContent").text(
          "⚠️ Trường Table Name không được để trống!"
        );
        $("#commonModal").modal("show");
        return;
      }

      //CHECK NULL Final Sql Singlestore

      //if (finalsqlSS === "") {
        //console.log('get cell value is: ' + lArrRows[i].getCell());
        // let fieldTypeCell = lArrRows[i].getCell(6);

      //  if (fieldfinalsqlSSCell) {
      //    fieldfinalsqlSSCell.getElement().style.backgroundColor =
      //      gAllObj["BackgroundColor"]["red"]; // 
      //    fieldfinalsqlSSCell.getElement().click();
      //  }
      //  $("#commonAlertContent").text(
      //    "⚠️ Trường Final Sql Singlestore không được để trống!"
      //  );
      //  $("#commonModal").modal("show");
      //  return;
      // }
    }
  }

  //TUNGHT ADDED VALIDATE FIELDS WHEN INPUT PARATB_ENGINE_CALCMAP001 START
  if (
    gAllObj["CurrentMeta"]["MyView"] === "PARATB_ENGINE_CALCMAP001" &&
    Object.keys(l_ArrDelete2).length === 0
  ) {
    tempObject =
      gAllObj["UserPrivileges"]["GetUserField"]["TableFull"][
        gAllObj["CurrentMeta"]["MyView"]
      ];
    for (i = 0; i < lArrRows.length; i++) {
      for (let j = 1; j <= Object.keys(tempObject).length; j++) {
        if (tempObject[j][11] === "Y" && lArrRows[i]["_row"]["cells"][j]) {
          lArrRows[i]["_row"]["cells"][j]["column"]["definition"]["validator"] =
            "required";
        }
      }

      let rowData = lArrRows[i].getData(); // Lấy dữ liệu của hàng hiện tại

      let fieldPurpose = rowData[3] ? String(rowData[3]).trim() : "";
      let fieldType = rowData[6] ? String(rowData[6]).trim() : "";
      let tableFrom = rowData[9] ? String(rowData[9]).trim() : "";
      let tableTo = rowData[10] ? String(rowData[10]).trim() : "";
      let fieldFrom = rowData[11] ? String(rowData[11]).trim() : "";
      let fieldTo = rowData[12] ? String(rowData[12]).trim() : "";
      let fieldFormula = rowData[13] ? String(rowData[13]).trim() : "";
      let fieldDesView = rowData[15] ? String(rowData[15]).trim() : "";
      //transparent cell
      let purposeCell = lArrRows[i].getCell(3);
      let fieldTypeCell = lArrRows[i].getCell(6);
      let fieldDesViewCell = lArrRows[i].getCell(15);
      let tableFromCell = lArrRows[i].getCell(9);
      let tableToCell = lArrRows[i].getCell(10);
      let fieldFromCell = lArrRows[i].getCell(11);
      let fieldToCell = lArrRows[i].getCell(12);
      let fieldFormulaCell = lArrRows[i].getCell(13);

      purposeCell.getElement().style.backgroundColor = "transparent";
      fieldTypeCell.getElement().style.backgroundColor = "transparent";
      fieldDesViewCell.getElement().style.backgroundColor = "transparent";
      tableFromCell.getElement().style.backgroundColor = "transparent";
      tableToCell.getElement().style.backgroundColor = "transparent";
      fieldFromCell.getElement().style.backgroundColor = "transparent";
      fieldToCell.getElement().style.backgroundColor = "transparent";
      fieldFormulaCell.getElement().style.backgroundColor = "transparent";

      //updatecode_060725
      // if (row['FIELD_FORMULA'] && row['FIELD_FORMULA'].toUpperCase().includes('EXISTS')) {
      // 	$("#commonAlertContent").text("Vui lòng không dùng EXISTS, bạn hãy chuyển sang dùng join");
      // 	$("#commonModal").modal("show");
      // 	return;
      // }

      //CHECK NULL Purpose code

      if (fieldPurpose === "") {
        //console.log('get cell value is: ' + lArrRows[i].getCell());
        //let purposeCell = lArrRows[i].getCell(3);

        if (purposeCell) {
          purposeCell.getElement().style.backgroundColor =
            gAllObj["BackgroundColor"]["red"]; // 
          purposeCell.getElement().click();
        }
        $("#commonAlertContent").text(
          "⚠️ Trường PURPOSE CODE không được để trống!"
        );
        $("#commonModal").modal("show");
        return;
      }

      //CHECK NULL fieldType

      if (fieldType === "") {
        //console.log('get cell value is: ' + lArrRows[i].getCell());
        // let fieldTypeCell = lArrRows[i].getCell(6);

        if (fieldTypeCell) {
          fieldTypeCell.getElement().style.backgroundColor =
            gAllObj["BackgroundColor"]["red"]; // 
          // fieldTypeCell.getElement().click();
        }
        $("#commonAlertContent").text(
          "⚠️ Trường FIELD TYPE không được để trống!"
        );
        $("#commonModal").modal("show");
        return;
      }

      //CHECK NULL fieldDesView

      if (fieldDesView === "") {
        //console.log('get cell value is: ' + lArrRows[i].getCell());
        //let fieldDesViewCell = lArrRows[i].getCell(15);

        if (fieldDesViewCell) {
          fieldDesViewCell.getElement().style.backgroundColor =
            gAllObj["BackgroundColor"]["red"]; // 
          fieldDesViewCell.getElement().click();
        }
        $("#commonAlertContent").text(
          "⚠️ Trường DESTINATION VIEW không được để trống!"
        );
        $("#commonModal").modal("show");
        return;
      }

      //Validate 1
      if (
        fieldType.startsWith("UNION") &&
        (tableFrom === "" || tableTo === "")
      ) {
        if (tableFrom === "" || tableFrom === undefined) {
          tableFromCell.getElement().style.backgroundColor =
            gAllObj["BackgroundColor"]["red"]; // 
          tableFromCell.getElement().click();
        } else if (tableFrom !== null && tableFrom !== undefined) {
          tableFromCell.getElement().style.backgroundColor = "transparent";
        }
        if (tableTo === "" || tableTo === undefined) {
          tableToCell.getElement().style.backgroundColor =
            gAllObj["BackgroundColor"]["red"]; // 
          tableToCell.getElement().click();
        } else if (tableTo !== "" && tableTo !== undefined) {
          tableToCell.getElement().style.backgroundColor = "transparent";
        }

        $("#commonAlertContent").text(
          "⚠️ Khi FIELD TYPE là 'UNION%', bạn phải nhập TABLE FROM và TABLE TO!"
        );
        $("#commonModal").modal("show");
        return;
      }
      /*
		// Validate 2: Kiểm tra nếu FIELD_TYPE chứa "JOIN" và TABLE_FROM, TABLE_TO, FIELD_FROM, FIELD_TO đều rỗng
		else if (fieldType.includes("JOIN") && (tableFrom === "" || tableTo === "" || fieldFrom === "" || fieldTo === "")) {

			if (tableFrom === "") {
				tableFromCell.getElement().style.backgroundColor = gAllObj["BackgroundColor"]['red']; // 
				tableFromCell.getElement().click();
			} else {
				tableFromCell.getElement().style.backgroundColor = "transparent";
			}
			if (tableTo === "") {
				tableToCell.getElement().style.backgroundColor = gAllObj["BackgroundColor"]['red']; // 
				tableToCell.getElement().click();
			}else {
				tableToCell.getElement().style.backgroundColor = "transparent";
			}
			if (fieldFrom === "") {
				fieldFromCell.getElement().style.backgroundColor = gAllObj["BackgroundColor"]['red']; // 
				fieldFromCell.getElement().click();
			} else {
				fieldFromCell.getElement().style.backgroundColor = "transparent";
			}
			if (fieldTo === "") {
				fieldToCell.getElement().style.backgroundColor = gAllObj["BackgroundColor"]['red']; // 
				fieldToCell.getElement().click();
			}else {
				fieldToCell.getElement().style.backgroundColor = "transparent";
			}

			$("#commonAlertContent").text("⚠️ Khi FIELD TYPE là 'JOIN%', bạn phải nhập TABLE FROM, TABLE TO, FIELD FROM và FIELD TO!");
			$("#commonModal").modal("show");
			return;
		}
		*/
      //Validate 3
      else if (
        fieldType.startsWith("SUM") &&
        (tableFrom === "" || fieldFormula === "")
      ) {
        if (tableFrom === "") {
          tableFromCell.getElement().style.backgroundColor =
            gAllObj["BackgroundColor"]["red"]; // 
          tableFromCell.getElement().click();
        } else {
          tableFromCell.getElement().style.backgroundColor = "transparent";
        }
        if (fieldFormula === "") {
          fieldFormulaCell.getElement().style.backgroundColor =
            gAllObj["BackgroundColor"]["red"]; // 
          fieldFormulaCell.getElement().click();
        } else {
          fieldFormulaCell.getElement().style.backgroundColor = "transparent";
        }

        // The view generator silently skips a SUM row without TABLE FROM or FIELD FORMULA (the column would vanish)
        $("#commonAlertContent").text(
          "⚠️ Khi FIELD TYPE là 'SUM', bạn phải nhập TABLE FROM và FIELD FORMULA !"
        );
        $("#commonModal").modal("show");
        return;
      }
      //Validate 4
      else if (
        fieldType.includes("WHERE") &&
        (tableFrom === "" || fieldFormula === "")
      ) {
        if (tableFrom === "") {
          tableFromCell.getElement().style.backgroundColor =
            gAllObj["BackgroundColor"]["red"]; // 
          tableFromCell.getElement().click();
        } else {
          tableFromCell.getElement().style.backgroundColor = "transparent";
        }
        if (fieldFormula === "") {
          fieldFormulaCell.getElement().style.backgroundColor =
            gAllObj["BackgroundColor"]["red"]; // 
          fieldFormulaCell.getElement().click();
        } else {
          fieldFormulaCell.getElement().style.backgroundColor = "transparent";
        }

        $("#commonAlertContent").text(
          "⚠️ Khi FIELD TYPE là 'WHERE', bạn phải nhập TABLE FROM và FIELD FORMULA !"
        );
        $("#commonModal").modal("show");
        return;
      }
      //Validate 5
      else if (
        fieldType.startsWith("HAVING") &&
        (tableFrom === "" || fieldFormula === "")
      ) {
        if (tableFrom === "") {
          tableFromCell.getElement().style.backgroundColor =
            gAllObj["BackgroundColor"]["red"]; // 
          tableFromCell.getElement().click();
        } else {
          tableFromCell.getElement().style.backgroundColor = "transparent";
        }
        if (fieldFormula === "") {
          fieldFormulaCell.getElement().style.backgroundColor =
            gAllObj["BackgroundColor"]["red"]; // 
          fieldFormulaCell.getElement().click();
        } else {
          fieldFormulaCell.getElement().style.backgroundColor = "transparent";
        }

        $("#commonAlertContent").text(  
          "⚠️ Khi FIELD TYPE là 'HAVING', bạn phải nhập TABLE FROM và FIELD FORMULA !"
        );
        $("#commonModal").modal("show");
        return;
      }
      //Validate 6
      else if (
        fieldType.includes("ORDER") &&
        (tableFrom === "" || fieldFormula === "")
      ) {
        if (tableFrom === "") {
          tableFromCell.getElement().style.backgroundColor =
            gAllObj["BackgroundColor"]["red"]; // 
          tableFromCell.getElement().click();
        } else {
          tableFromCell.getElement().style.backgroundColor = "transparent";
        }
        if (fieldFormula === "") {
          fieldFormulaCell.getElement().style.backgroundColor =
            gAllObj["BackgroundColor"]["red"]; // 
          fieldFormulaCell.getElement().click();
        } else {
          fieldFormulaCell.getElement().style.backgroundColor = "transparent";
        }

        $("#commonAlertContent").text(
          "⚠️ Khi FIELD TYPE là 'ORDER BY', bạn phải nhập TABLE FROM và FIELD FORMULA !"
        );
        $("#commonModal").modal("show");
        return;
      }
      //Validate 7
      else if (
        fieldType.includes("GROUP") &&
        (tableFrom === "" || fieldFormula === "")
      ) {
        if (tableFrom === "") {
          tableFromCell.getElement().style.backgroundColor =
            gAllObj["BackgroundColor"]["red"]; // 
          tableFromCell.getElement().click();
        } else {
          tableFromCell.getElement().style.backgroundColor = "transparent";
        }
        if (fieldFormula === "") {
          fieldFormulaCell.getElement().style.backgroundColor =
            gAllObj["BackgroundColor"]["red"]; // 
          fieldFormulaCell.getElement().click();
        } else {
          fieldFormulaCell.getElement().style.backgroundColor = "transparent";
        }

        $("#commonAlertContent").text(
          "⚠️ Khi FIELD TYPE là 'GROUP BY', bạn phải nhập TABLE FROM và FIELD FORMULA !"
        );
        $("#commonModal").modal("show");
        return;
      }
      //Validate 8
      /*
		else if (fieldType.includes("JOIN") && fieldFormula !== "") {
			let element = fieldFormulaCell.getElement(); // Lấy phần tử DOM của ô
			element.style.backgroundColor = gAllObj["BackgroundColor"]['red']; // 

			// Kích hoạt chế độ chỉnh sửa ô và focus vào ô bị lỗi
			setTimeout(() => {
				if (fieldFormulaCell) {
					fieldFormulaCell.getElement().click(); // Click vào ô để mở chỉnh sửa
					//$("#commonModal").modal("hide"); // Đóng modal khi bắt đầu sửa lỗi
				}
			}, 100);

			// Hiển thị cảnh báo
			$("#commonAlertContent").text("⚠️ Khi FIELD TYPE là '%JOIN', bạn không được nhập FIELD FORMULA !");
			$("#commonModal").modal("show");



			return;
		}
		*/

      //Validate 9
      else if (fieldType.includes("SELECT") && fieldFormula !== "") {
        let element = fieldFormulaCell.getElement(); // Lấy phần tử DOM của ô
        element.style.backgroundColor = gAllObj["BackgroundColor"]["red"]; // 

        // Kích hoạt chế độ chỉnh sửa ô và focus vào ô bị lỗi
        setTimeout(() => {
          if (fieldFormulaCell) {
            fieldFormulaCell.getElement().click(); // Click vào ô để mở chỉnh sửa
            //$("#commonModal").modal("hide"); // Đóng modal khi bắt đầu sửa lỗi
          }
        }, 100);

        // Hiển thị cảnh báo
        $("#commonAlertContent").text(
          "⚠️ Khi FIELD TYPE là 'SELECT', bạn không được nhập FIELD FORMULA !"
        );
        $("#commonModal").modal("show");

        return;
      }
      /*
		//Validate 10
		if (fieldType.startsWith("SELECT") && (tableFrom === "" || fieldFrom === "")) {

			if (tableFrom === "" || tableFrom === undefined) {
				tableFromCell.getElement().style.backgroundColor = gAllObj["BackgroundColor"]['red']; // 
				tableFromCell.getElement().click();
			} else if (tableFrom !== null && tableFrom !== undefined) {
				tableFromCell.getElement().style.backgroundColor = "transparent";
			}
			if (fieldFrom === "") {
				fieldFromCell.getElement().style.backgroundColor = gAllObj["BackgroundColor"]['red']; // 
				fieldFromCell.getElement().click();
			} else {
				fieldFromCell.getElement().style.backgroundColor = "transparent";
			}

            $("#commonAlertContent").text("⚠️ Khi FIELD TYPE là 'SELECT%', bạn phải nhập TABLE FROM và FIELD FROM!");
            $("#commonModal").modal("show");
            return;
        }
		*/
    }
  }
  //TUNGHT ADDED VALIDATE FIELDS WHEN INPUT PARATB_ENGINE_CALCMAP001 END
  
  //Sonvh ADDED VALIDATE FIELDS WHEN INPUT TBL_MANGAGE_URL_CONN BEGIN
  if (gAllObj["CurrentMeta"]["MyView"] === 'TBL_MANGAGE_URL_CONN' &&
		Object.keys(l_ArrDelete2).length === 0) {
		tempObject = gAllObj['UserPrivileges']['GetUserField']['TableFull'][gAllObj["CurrentMeta"]["MyView"]];
    for (i = 0; i < lArrRows.length; i++) {
      
			let rowData = lArrRows[i].getData(); // Lấy dữ liệu của hàng hiện tại
			
			
			let ruleJdbcString = rowData[2] ? String(rowData[2]).trim() : "";
			let ruleJdbcValue = rowData[3] ? String(rowData[3]).trim() : "";
			let ruleUserString = rowData[4] ? String(rowData[4]).trim() : "";
			let ruleUserValue = rowData[5] ? String(rowData[5]).trim() : "";
      let rulePassString = rowData[6] ? String(rowData[6]).trim() : "";
      let rulePassValue = rowData[7] ? String(rowData[7]).trim() : "";
      let ruleDesciptionConn = rowData[8] ? String(rowData[8]).trim() : "";
      let ruleStatus = rowData[9] ? String(rowData[9]).trim() : "";
			// transparent cell
      let ruleJdbcStringCell = lArrRows[i].getCell(2);
      let ruleJdbcValueCell  = lArrRows[i].getCell(3);
      let ruleUserStringCell = lArrRows[i].getCell(4);
      let ruleUserValueCell  = lArrRows[i].getCell(5);
      let rulePassStringCell = lArrRows[i].getCell(6);
      let rulePassValueCell  = lArrRows[i].getCell(7);
      let ruleDescCell       = lArrRows[i].getCell(8);
      let ruleStatusCell     = lArrRows[i].getCell(9);

      // reset background
      ruleJdbcStringCell.getElement().style.backgroundColor = "transparent";
      ruleJdbcValueCell.getElement().style.backgroundColor  = "transparent";
      ruleUserStringCell.getElement().style.backgroundColor = "transparent";
      ruleUserValueCell.getElement().style.backgroundColor  = "transparent";
      rulePassStringCell.getElement().style.backgroundColor = "transparent";
      rulePassValueCell.getElement().style.backgroundColor  = "transparent";
      ruleDescCell.getElement().style.backgroundColor       = "transparent";
      ruleStatusCell.getElement().style.backgroundColor     = "transparent";

      /* ===== VALIDATE ===== */

      // JDBC STRING
      if (ruleJdbcString === "") {
        ruleJdbcStringCell.getElement().style.backgroundColor =
          gAllObj["BackgroundColor"]["red"];
        ruleJdbcStringCell.getElement().click();

        $("#commonAlertContent").text("Trường JDBC STRING không được để trống!");
        $("#commonModal").modal("show");
        return;
      }

      // JDBC VALUE
      if (ruleJdbcValue === "") {
        ruleJdbcValueCell.getElement().style.backgroundColor =
          gAllObj["BackgroundColor"]["red"];
        ruleJdbcValueCell.getElement().click();

        $("#commonAlertContent").text("Trường JDBC VALUE không được để trống!");
        $("#commonModal").modal("show");
        return;
      }

      // USER STRING
      if (ruleUserString === "") {
        ruleUserStringCell.getElement().style.backgroundColor =
          gAllObj["BackgroundColor"]["red"];
        ruleUserStringCell.getElement().click();

        $("#commonAlertContent").text("Trường USER STRING không được để trống!");
        $("#commonModal").modal("show");
        return;
      }

      // USER VALUE
      if (ruleUserValue === "") {
        ruleUserValueCell.getElement().style.backgroundColor =
          gAllObj["BackgroundColor"]["red"];
        ruleUserValueCell.getElement().click();

        $("#commonAlertContent").text("Trường USER VALUE không được để trống!");
        $("#commonModal").modal("show");
        return;
      }

      // PASSWORD STRING
      if (rulePassString === "") {
        rulePassStringCell.getElement().style.backgroundColor =
          gAllObj["BackgroundColor"]["red"];
        rulePassStringCell.getElement().click();

        $("#commonAlertContent").text("Trường PASS STRING không được để trống!");
        $("#commonModal").modal("show");
        return;
      }

      // PASSWORD VALUE
      if (rulePassValue === "") {
        rulePassValueCell.getElement().style.backgroundColor =
          gAllObj["BackgroundColor"]["red"];
        rulePassValueCell.getElement().click();

        $("#commonAlertContent").text("Trường PASS VALUE không được để trống!");
        $("#commonModal").modal("show");
        return;
      }

      // DESCRIPTION CONN
      if (ruleDesciptionConn === "") {
        ruleDescCell.getElement().style.backgroundColor =
          gAllObj["BackgroundColor"]["red"];
        ruleDescCell.getElement().click();

        $("#commonAlertContent").text("Trường DESCRIPTION CONN không được để trống!");
        $("#commonModal").modal("show");
        return;
      }

      // STATUS
      if (ruleStatus === "") {
        ruleStatusCell.getElement().style.backgroundColor =
          gAllObj["BackgroundColor"]["red"];
        ruleStatusCell.getElement().click();

        $("#commonAlertContent").text("Trường STATUS không được để trống!");
        $("#commonModal").modal("show");
        return;
      }
    }
    /// Tính count active
    let tableFullData = gTable.getData();

    if (tableFullData.length <=  l_DataArr.length){
      toastr.info("Vui lòng bấm TÌM để tải đầy đủ dữ liệu trước khi LƯU!");
      return;
    }
    else {
      let countActive = 0;

      tableFullData.forEach(rowData => {
        let ruleStatus = rowData["10"]
          ? String(rowData["10"]).trim().toUpperCase()
          : "";

        if (ruleStatus === "ACTIVE") {
          countActive++;
        }
      });
      
      if (countActive > 1) {
        $("#commonAlertContent").text("Chỉ có một CONNECTION được ACTIVE cùng thời điểm!");
        $("#commonModal").modal("show");
        return;
      }
    }

	}
  //Sonvh ADDED VALIDATE FIELDS WHEN INPUT TBL_MANGAGE_URL_CONN END
  
  //TuanBA3~20221230~AddUpdatedTimeWhenSave~END
  gAllObj["TableData"]["Final"] = l_DataArr;
  //fnSysLog("l_DataArr=" + JSON.stringify(l_DataArr));

  // lync add
  if (lArrRows.length == 0) {
    toastr.info("Bạn chưa chọn bản ghi nào !");
    return;
  }
  //if (gAllObj["CurrentMeta"]["MyView"] === 'VWPAR_AUTO_VIEW_INSERT001'){
  // form này view code là key chính,
  // end lync


  //Sonvh~20260714~FreqRunFinalView~BEGIN
  if (gAllObj["CurrentMeta"]["MyTable"] === "FREQ_RUN_FINAL_VIEW") {
    var _freqDeleteMap  = gAllObj["TableData"]["Delete"] || {};
    var _freqDeleteKeys = Object.keys(_freqDeleteMap);
    // Lọc ra các dòng INSERT/UPDATE (không phải dòng đang bị xóa)
    var _freqInsertRows = lArrRows.filter(function(row) {
      return !(_freqDeleteMap.hasOwnProperty(row.getData()["0"]));
    });
    if (_freqDeleteKeys.length > 0 && _freqInsertRows.length === 0) {
      // Trường hợp chỉ có DELETE → cascade cleanup trước rồi mới xóa FREQ
      fnHandleFreqDelete(_freqDeleteKeys, l_DataArr);
    } else {
      // INSERT/UPDATE (hoặc mixed — xử lý phần INSERT/UPDATE)
      fnHandleFreqSave(_freqInsertRows, l_DataArr);
    }
    return;
  }
  //Sonvh~20260714~FreqRunFinalView~END

  fnTableUpdate(l_DataArr);
}

//Sonvh ~ 20260809 ~ Validate 1 dong tham so CALCMAP001 (dong bo rule voi fnSave/fnGetRow2Data)
function fnValidateCalcMapRow(pRow) {
  var purposeCode = pRow["PURPOSE_CODE"] ? String(pRow["PURPOSE_CODE"]).trim() : "";
  var fieldType = pRow["FIELD_TYPE"] ? String(pRow["FIELD_TYPE"]).trim() : "";
  var tableFrom = pRow["TABLE_FROM"] ? String(pRow["TABLE_FROM"]).trim() : "";
  var tableTo = pRow["TABLE_TO"] ? String(pRow["TABLE_TO"]).trim() : "";
  var fieldFormula = pRow["FIELD_FORMULA"] ? String(pRow["FIELD_FORMULA"]).trim() : "";
  var destinationView = pRow["DESTINATION_VIEW"] ? String(pRow["DESTINATION_VIEW"]).trim() : "";

  if (purposeCode === "") return "Trường PURPOSE CODE không được để trống!";
  if (fieldType === "") return "Trường FIELD TYPE không được để trống!";
  if (destinationView === "") return "Trường DESTINATION VIEW không được để trống!";

  if (purposeCode === tableFrom && tableFrom) return "PURPOSE_CODE phải khác TABLE_FROM";
  if (purposeCode === tableTo && tableTo) return "PURPOSE_CODE phải khác TABLE_TO";
  if (destinationView === tableTo && tableTo) return "DESTINATION_VIEW phải khác TABLE_TO";
  if (destinationView === tableFrom && tableFrom) return "DESTINATION_VIEW phải khác TABLE_FROM";
  if (destinationView === purposeCode) return "DESTINATION_VIEW phải khác PURPOSE_CODE";

  if (fieldType.startsWith("UNION") && (tableFrom === "" || tableTo === "")) {
    return "Khi FIELD TYPE là 'UNION%', bạn phải nhập TABLE FROM và TABLE TO!";
  } else if (fieldType.startsWith("SUM") && (tableFrom === "" || fieldFormula === "")) {
    return "Khi FIELD TYPE là 'SUM', bạn phải nhập TABLE FROM và FIELD FORMULA !";
  } else if (fieldType.includes("WHERE") && (tableFrom === "" || fieldFormula === "")) {
    return "Khi FIELD TYPE là 'WHERE', bạn phải nhập TABLE FROM và FIELD FORMULA !";
  } else if (fieldType.startsWith("HAVING") && (tableFrom === "" || fieldFormula === "")) {
    return "Khi FIELD TYPE là 'HAVING', bạn phải nhập TABLE FROM và FIELD FORMULA !";
  } else if (fieldType.includes("ORDER") && (tableFrom === "" || fieldFormula === "")) {
    return "Khi FIELD TYPE là 'ORDER BY', bạn phải nhập TABLE FROM và FIELD FORMULA !";
  } else if (fieldType.includes("GROUP") && (tableFrom === "" || fieldFormula === "")) {
    return "Khi FIELD TYPE là 'GROUP BY', bạn phải nhập TABLE FROM và FIELD FORMULA !";
  } else if (fieldType.includes("SELECT") && fieldFormula !== "") {
    return "Khi FIELD TYPE là 'SELECT', bạn không được nhập FIELD FORMULA !";
  }

  return null;
}

//Sonvh ~ 20260809 ~ Validate toan bo tham so CALCMAP001 truoc khi Import
function fnValidateCalcMapRows(pRows) {
  for (var i = 0; i < pRows.length; i++) {
    var err = fnValidateCalcMapRow(pRows[i]);
    if (err) {
      return { ok: false, rowIndex: i, message: "Dòng " + (i + 1) + ": " + err };
    }
  }
  return { ok: true };
}

// Sonvh~20260714~FreqRunFinalView: intercept fnSave cho màn hình FREQ_RUN_FINAL_VIEW
function fnHandleFreqSave(lArrRows, dataArr) {
  // Dùng TableIndex để map tên cột Oracle (FIELD_CODE) → SEQ key trong row data
  // def.field = SEQ (số thứ tự), không phải tên cột — phải dùng TableIndex
  var myView  = gAllObj["CurrentMeta"]["MyView"] || gAllObj["CurrentMeta"]["MyTable"];
  var tblIdx  = ((gAllObj["UserPrivileges"]["GetUserField"] || {})["TableIndex"] || {})[myView] || {};
  var vcKey   = tblIdx["VIEW_CODE"];   // SEQ của cột VIEW_CODE
  var freqKey = tblIdx["FREQUENCY"];   // SEQ của cột FREQUENCY
  var stKey   = tblIdx["STATUS"];      // SEQ của cột STATUS

  var hasError = false;
  lArrRows.forEach(function(row) {
    var d = row.getData();
    if (freqKey !== undefined && (!d[freqKey] || d[freqKey].toString().trim() === "")) {
      $("#commonAlertContent").text("Trường FREQUENCY không được để trống!");
      $("#commonModal").modal("show");
      hasError = true;
    }
    if (stKey !== undefined && (d[stKey] === null || d[stKey] === undefined || d[stKey].toString().trim() === "")) {
      $("#commonAlertContent").text("Trường STATUS không được để trống!");
      $("#commonModal").modal("show");
      hasError = true;
    }
  });
  if (hasError) return;

  var viewCodes = [];
  if (vcKey !== undefined) {
    lArrRows.forEach(function(row) {
      var vc = row.getData()[vcKey];
      if (vc && vc.toString().trim()) viewCodes.push(vc.toString().trim().toUpperCase());
    });
  }

  if (viewCodes.length === 0) {
    fnTableUpdate(dataArr);
    return;
  }

  gAllObj["_freqPendingDataArr"] = dataArr;

  var l_JsonUser = {
    User:           l_User,
    SocketChannel:  "CheckFreqDatasetResult",
    SocketId:       socket.id,
    SpecialMission: "CheckFreqDataset",
    MyAction:       "SELECT",
    TableName:      "FREQ_RUN_FINAL_VIEW",
    SpecialMessage: {}
  };
  socket.emit("CheckFreqDataset", { UserHeader: l_JsonUser, Data: { ViewCodes: viewCodes } });
}

// Sonvh~20260714~FreqRunFinalView: xử lý DELETE — cleanup metadata trước khi xóa FREQ
function fnHandleFreqDelete(rowIds, dataArr) {
  gAllObj["_freqPendingDataArr"] = dataArr;
  var l_JsonUser = {
    User:           l_User,
    SocketChannel:  "DeleteFreqDatasetResult",
    SocketId:       socket.id,
    SpecialMission: "DeleteFreqDataset",
    MyAction:       "DELETE",
    TableName:      "FREQ_RUN_FINAL_VIEW",
    SpecialMessage: {}
  };
  $("#uploadProgressPopup").modal("show");
  $(".snippet").hide();
  $("#progress_line").css("width", "40%");
  socket.emit("DeleteFreqDataset", { UserHeader: l_JsonUser, Data: { RowIds: rowIds } });
}

// Sonvh~20260714~FreqRunFinalView: hiện popup nhập tên tiếng Việt
function fnShowFreqRegisterPopup(items) {
  var tbody = document.getElementById("freqRegisterTableBody");
  tbody.innerHTML = "";
  items.forEach(function(item) {
    var tr = document.createElement("tr");
    if (item.isRegistered) {
      tr.innerHTML =
        '<td>' + (item.tableName || "") + '</td>' +
        '<td style="color:#888;background:#f5f5f5"><em>' + (item.datasetNameVi || "(chưa có tên)") + '</em></td>';
    } else {
      tr.innerHTML =
        '<td>' + (item.tableName || "") + '</td>' +
        '<td><input type="text" class="form-control freq-vi-name"' +
        ' data-view-code="' + (item.viewCode || "") + '"' +
        ' data-table-name="' + (item.tableName || "") + '"' +
        ' placeholder="Nhập tên tiếng Việt..." /></td>';
    }
    tbody.appendChild(tr);
  });
  gAllObj["_freqCheckItems"] = items;
  $("#freqRegisterModal").modal("show");
}

// Sonvh~20260714~FreqRunFinalView: xử lý khi nhấn "Xác nhận & Lưu" trong popup
function fnConfirmFreqRegister() {
  var registrationItems = [];
  var hasEmpty = false;

  document.querySelectorAll("#freqRegisterTableBody .freq-vi-name").forEach(function(input) {
    if (!input.value.trim()) {
      hasEmpty = true;
      input.style.border = "1px solid red";
    } else {
      input.style.border = "";
      registrationItems.push({
        viewCode:     input.dataset.viewCode,
        tableName:    input.dataset.tableName,
        datasetNameVi: input.value.trim()
      });
    }
  });

  if (hasEmpty) {
    alert("Vui lòng nhập tên tiếng Việt cho tất cả các mục còn trống.");
    return;
  }

  $("#freqRegisterModal").modal("hide");

  var l_JsonUser = {
    User:           l_User,
    SocketChannel:  "RegisterFreqDatasetResult",
    SocketId:       socket.id,
    SpecialMission: "RegisterFreqDataset",
    MyAction:       "UPDATE",
    TableName:      "FREQ_RUN_FINAL_VIEW",
    SpecialMessage: {}
  };
  $("#uploadProgressPopup").modal("show");
  $(".snippet").hide();
  $("#progress_line").css("width", "40%");
  socket.emit("RegisterFreqDataset", {
    UserHeader: l_JsonUser,
    Data: { RegistrationItems: registrationItems }
  });
}
// END Sonvh~20260714~FreqRunFinalView

function fnFormSaveData() {
  if (
    gAllObj["CurrentTab"] == 1 &&
    gAllObj["FlagHasFormData"] == 1 &&
    gAllObj.hasOwnProperty("CurrentSelectedRow")
  ) {
    fnForm2Table();
  }
  var lArrRows = gTable.getSelectedRows();
  lArrRows.splice(1, lArrRows.length - 1);

  gAllObj["FlagHasFormData"] = 0;
  l_DataArr = fnSaveRow2Data(lArrRows);
  //TuanBA3~20221230~AddUpdatedTimeWhenSave~BEGIN
  for (j = 0; j < lArrRows.length; j++) {
    if (l_DataArr[0]["INSERT"][lArrRows[j].getPosition()] !== undefined) {
      //not allow to change UPDATED_TIME
      if (indexOfUpdatedTime !== 0) {
        delete l_DataArr[0]["INSERT"][lArrRows[j].getPosition()]["Data"][
          String(indexOfUpdatedTime)
        ];
      }
      //not allow to change CREATED_USER
      if (indexOfCreatedUser !== 0) {
        l_DataArr[0]["INSERT"][lArrRows[j].getPosition()]["Data"][
          String(indexOfCreatedUser)
        ] = l_User;
      }
      //delete UPDATED_USER
      if (indexOfUpdatedUser !== 0) {
        delete l_DataArr[0]["INSERT"][lArrRows[j].getPosition()]["Data"][
          String(indexOfUpdatedUser)
        ];
      }
    }
    if (l_DataArr[0]["UPDATE"][lArrRows[j].getPosition()] !== undefined) {
      if (
        JSON.stringify(
          l_DataArr[0]["UPDATE"][lArrRows[j].getPosition()]["Data"]
        ) !== "{}"
      ) {
        //not allow to change MyID
        if (indexOfMyID !== 0) {
          delete l_DataArr[0]["UPDATE"][lArrRows[j].getPosition()]["Data"][
            String(indexOfMyID)
          ];
        }
        //not allow to change CreatedTime
        if (indexOfCreatedTime !== 0) {
          delete l_DataArr[0]["UPDATE"][lArrRows[j].getPosition()]["Data"][
            String(indexOfCreatedTime)
          ];
        }
        //not allow to change CREATED_USER
        if (indexOfCreatedUser !== 0) {
          delete l_DataArr[0]["UPDATE"][lArrRows[j].getPosition()]["Data"][
            String(indexOfCreatedUser)
          ];
        }
        if (
          JSON.stringify(
            l_DataArr[0]["UPDATE"][lArrRows[j].getPosition()]["Data"]
          ) !== "{}"
        ) {
          if (indexOfUpdatedUser !== 0) {
            l_DataArr[0]["UPDATE"][lArrRows[j].getPosition()]["Data"][
              String(indexOfUpdatedUser)
            ] = l_User;
          }
          //if (indexOfMyTime !== 0){
          //	l_DataArr[0]['UPDATE'][lArrRows[j].getPosition()]['Data'][String(indexOfMyTime)]=yourDate;
          //}
          if (indexOfUpdatedTime !== 0) {
            l_DataArr[0]["UPDATE"][lArrRows[j].getPosition()]["Data"][
              String(indexOfUpdatedTime)
            ] = yourDate;
          }
        }
      }
    }
  }
  //TuanBA3~20221230~AddUpdatedTimeWhenSave~END
  gAllObj["TableData"]["Final"] = l_DataArr;
  fnSysLog("l_DataArr=" + JSON.stringify(l_DataArr));
  fnTableUpdate(l_DataArr);
  $("#ui-id-1").click();
}
//THIBN~20230312~ add popup confirm form save~BEGIN

function fnEventAfterAddRow(pRow) {
  var l_rowElement = pRow.getElement();
  l_rowElement.style.color = "#136308";
  $(l_rowElement).find(":checkbox").click();
}
function fnSecUserApplyPrivileges() {
  l_User = gAllObj["VarLists"]["UserName"];
  if (!gAllObj["Users"].hasOwnProperty(l_User)) {
    $("#inpUser").addClass("txtError");
    return -1;
  }
  if (gAllObj["Users"][l_User].pwd != gAllObj["Login"].Password) {
    $("#inpPassword").addClass("txtError");
    return 1;
  }

  return 0;
}

function fnParCurrHtmlApply() {
  l_CurrHtml = document.documentElement.innerHTML;
  gAllObj["VarLists"]["PrevHtml"] = l_CurrHtml;
  gAllObj["VarLists"]["PrevDoc"] = document;
  gAllObj["VarLists"]["CurrHtml"] = l_CurrHtml;
  gAllObj["VarLists"]["CurrDoc"] = document;
}

function fnParNextHtmlApply() {
  l_NextHtml = gAllObj["VarLists"]["NextHtml"];
  //fnSysLog('l_NextHtml:'+l_NextHtml);
  if (l_NextHtml.length <= 10) {
    return;
  }
  l_Parser = gAllObj["VarLists"]["DomParser"];
  l_NextDoc = l_Parser.parseFromString(l_NextHtml, "text/html");
  fnParCurrHtmlApply;

  l_BodyHtml = l_NextDoc.body.innerHTML;
  //fnSysLog('l_BodyHtml:'+l_BodyHtml);
  document.body.innerHTML = l_BodyHtml;

  gAllObj["VarLists"]["CurrDoc"] = l_NextDoc;
  l_Mode = gAllObj["Flags"]["ClientMode"];
  fnParHtmlModeApply(l_Mode);
  //$("#txtFriend").val(gAllObj["VarLists"]["UserName"]);
}

function fnSidebarToggleClick() {
  $("#sidebar").addClass("active");
  $(".overlay").addClass("active");
}

function fnParHtmlModeApply(pMode) {
  setTimeout(() => {
    changeTagDivToA();
  }, 700);

  if (pMode == gAllObj["ConstLists"]["ClientMode"]["table"]) {
    $("#sidebar").mCustomScrollbar({
      theme: "minimal",
    });

    $("#MainTabs001").tabs({ activate: fnTabClick });
    l_User = gAllObj["VarLists"]["UserName"];
    $("#lblUserName").html(
      gAllObj["Users"][gAllObj["VarLists"]["UserName"]].User
    );
    $("#lblUserRole").html(
      gAllObj["Users"][gAllObj["VarLists"]["UserName"]].role
    );
    if (gAllObj["Users"][gAllObj["VarLists"]["UserName"]].role == "ADMIN") {
      $("#btnTableReloadCache").show();
    } else {
      $("#btnTableReloadCache").hide();
    }
    if (gAllObj["VarLists"]["UserName"].indexOf("ADMIN") >= 0) {
      $("#btnTableDownload").removeClass("disabled");
      gAllArr["DefTables"]["MainTable"] = gAllArr["DefTables"]["CampaignAdmin"];
    }
  }
}

fnSideBarDismiss = function () {
  $("#sidebar").removeClass("active");
  $(".overlay").removeClass("active");
};
fnReportTableFilter = function () {
  l_report = gAllObj["ReportMeta"]["Current"]["ReportCode"];
  if (gReportFlagFilter == 1) {
    for (
      i = 0;
      i < gAllObj["ReportMeta"][l_report]["ColumnArray"].length;
      i++
    ) {
      gAllObj["ReportMeta"][l_report]["ColumnArray"][i]["headerFilter"] = false;
    }
    gReportFlagFilter = 0;
  } else {
    gReportFlagFilter = 1;
    for (
      i = 0;
      i < gAllObj["ReportMeta"][l_report]["ColumnArray"].length;
      i++
    ) {
      gAllObj["ReportMeta"][l_report]["ColumnArray"][i]["headerFilter"] =
        "input";
    }
  }
  gTable.setColumns(gAllObj["ReportMeta"][l_report]["ColumnArray"]);
};
fnTableFilter = function () {
  fnDisplayAdvancedFilter();
  return;
  if (gFlagFilter == 1) {
    gFlagFilter = 0;
    for (i = 1; i < gAllArr["DefTables"]["MainTable"].length; i++) {
      gAllArr["DefTables"]["MainTable"][i]["headerFilter"] = false;
    }
  } else {
    gFlagFilter = 1;
    for (i = 1; i < gAllArr["DefTables"]["MainTable"].length; i++) {
      gAllArr["DefTables"]["MainTable"][i]["headerFilter"] = "input";
    }
  }
  gTable.setColumns(gAllArr["DefTables"]["MainTable"]);
};
fnTableFilterOld = function () {
  if (gFlagFilter == 1) {
    gFlagFilter = 0;
    for (i = 1; i < gAllArr["DefTables"]["MainTable"].length; i++) {
      gAllArr["DefTables"]["MainTable"][i]["headerFilter"] = false;
    }
  } else {
    gFlagFilter = 1;
    for (i = 1; i < gAllArr["DefTables"]["MainTable"].length; i++) {
      gAllArr["DefTables"]["MainTable"][i]["headerFilter"] = "input";
    }
  }
  gTable.setColumns(gAllArr["DefTables"]["MainTable"]);
};
function fnCommonLOVs() {
  fnSysLog(
    "MyArr..." +
      JSON.stringify(gAllObj["UserPrivileges"]["CurrentLOVs"]["MyArr"])
  );
  $("#txtFriend").autocomplete({
    minLength: 0,
    source: gAllObj["UserPrivileges"]["CurrentLOVs"]["MyArr"],
  });
  $("#txtFriend").blur(function () {
    l_val = $(this).val();
    fnSysLog("l_val=" + l_val);
    gAllValues["CurrentStatusValue"] = l_val;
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
    if (l_Status == "P") {
      l_ObjMenuItem = JSON.parse(
        JSON.stringify(
          gAllObj["UserPrivileges"]["GetMenuMatrix"]["MatrixPurpose"]
        )
      );
      fnSysLog("l_ObjMenuItem..." + JSON.stringify(l_ObjMenuItem));
      if (l_ObjMenuItem.hasOwnProperty(l_val)) {
        l_ViewCode = l_ObjMenuItem[l_val]["ViewCode"];
        fnSysLog("l_ViewCode..." + l_ViewCode);
        gAllObj["UserPrivileges"]["GetUserMenu"]["MenuTable"][l_MenuClass][
          "MyTable"
        ] = l_ViewCode;
        gAllObj["UserPrivileges"]["GetUserMenu"]["MenuTable"][l_MenuClass][
          "MyView"
        ] = l_ViewCode;
      }
      l_ObjMenuTable = JSON.parse(
        JSON.stringify(gAllObj["UserPrivileges"]["GetUserMenu"]["MenuTable"])
      );
      l_MyTable = l_ObjMenuTable[l_MenuClass]["MyTable"];
      l_MyView = l_ObjMenuTable[l_MenuClass]["MyView"];
      fnSysLog("l_MyView..." + l_MyView);
      fnMenuTablePrepare(l_MenuClass);
      fnTableDisplay();
      return;
    }
    if (l_Status == "R") {
      l_ObjMenuItem = JSON.parse(
        JSON.stringify(
          gAllObj["UserPrivileges"]["GetMenuMatrix"]["MatrixPurpose"]
        )
      );
      fnSysLog("l_ObjMenuItem..." + JSON.stringify(l_ObjMenuItem));
      return;
    }
  });
}
function fnWorkflowDisplay() {
  $("#txtFriend").autocomplete({
    minLength: 0,
    source: gAllObj["UserPrivileges"]["WorkflowStatus"]["MyArr"],
  });
  $("#txtFriend").change(function () {
    l_val = $(this).val();
    fnSysLog("l_val=" + l_val);
    l_KeyObj = gAllObj["UserPrivileges"]["WorkflowStatus"]["MyKey"];
    if (l_KeyObj.hasOwnProperty(l_val)) {
      l_Desc = l_KeyObj[l_val];
      fnSysLog("l_Desc=" + l_Desc);
      var lArrRows = gTable.getSelectedRows();
      for (i = 0; i < lArrRows.length; i++) {
        l_CurrData = lArrRows[i].getData();
        if (l_CurrData.hasOwnProperty("1")) {
          lArrRows[i].update({ 1: l_val });
        }
      }
      fnSysLog("l_DataArr=" + JSON.stringify(l_DataArr));
    }
  });
}
function fnReportDisplay() {
  //TuanBA3~20230228~AddHeatmapReport~START
  $("#divReportName001").html("Báo cáo");
  $("#txtReportCode").val("");
  $("#divReportList001").hide();
  $("#divReportChartBox").hide();
  $("#divReportTreeBox").hide();
  $("#divReportContainer").show();
  //TuanBA3~20230228~AddHeatmapReport~END
  $("#divChartSliderDialog").hide();
  $("#divCodeDialog").hide();
  $("#divFilterDialog").hide();
  $("#divTablePanel001").hide();
  $("#divReportPanel001").show();
  $("#divTablePanel002").hide();
  $("#divReportPanel002").show();
  $(".clsReportForm001").show();
  $(".clsTableForm001").hide();
  //HIEULD ~ HiddenTabInReportView ~ BEGIN
  $("#tabDetail").hide();
  $("#tabVisualize").hide();
  //HIEULD ~ HiddenTabInReportView ~ END
  $("#txtReportCode").autocomplete({
    minLength: 0,
    source: gAllObj["UserPrivileges"]["GetReport"]["ReportList"],
  });
  $("#txtReportCode").change(function () {
    l_val = $(this).val();
    l_KeyObj = gAllObj["UserPrivileges"]["GetReport"]["ReportKey"];
    if (l_KeyObj.hasOwnProperty(l_val)) {
      l_Desc = l_KeyObj[l_val];
      $("#divReportName001").html("Báo cáo: " + l_Desc);
    }
  });

  $("#txtChartType").change(function () {
    l_val = $(this).val();
    l_report = gAllObj["ReportMeta"]["Current"]["ReportCode"];
    l_TreeArr = gAllObj["ReportData"][l_report]["ChartTree"];
    gJsonTreeData["nodeStructure"] = JSON.parse(JSON.stringify(l_TreeArr));
    fnSysLog("gJsonTreeData=" + JSON.stringify(gJsonTreeData));

    if (l_val == "Tree") {
      $("#divChartProduct").html("");

      new Treant(gJsonTreeData);
    } else if (l_val == "SunBurst") {
      fnDisplaySunChart001();
    }
  });
  $("#txtTreeType").change(function () {
    l_val = $(this).val();
    gAllObj["KeyVal"]["TreeType"] = l_val;
    fnMeta2TreeChart();
    fnDisplayRelationChart001("divChartProduct");
  });
}

//TuanBA~VNPT~AddDateEditor~20251013~BEGIN
function dateEditor(cell, onRendered, success, cancel, editorParams) {
	var setCalsClearButton = function (year, month, elem) {
		var afterShow = function () {
			var d = new $.Deferred();
			var cnt = 0;
			setTimeout(function () {
				if (elem.dpDiv[0].style.display === "block") {
					d.resolve();
				}
				if (cnt >= 500) {
					d.reject("datepicker show timeout");
				}
				cnt++;
			}, 10);
			return d.promise();
		}();

		afterShow.done(function () {

			$('.ui-datepicker').css('z-index', 2000);
			var buttonPane = $(elem).datepicker("widget").find(".ui-datepicker-buttonpane");
			var btn = $('<button class="ui-datepicker-current ui-state-default ui-priority-primary ui-corner-all" type="button">Clear</button>');
			btn.off("click").on("click", function () {
				$.datepicker._clearDate(elem.input[0]);
			});
			btn.appendTo(buttonPane);
		});
	}

	const options = { year: 'numeric', month: '2-digit', day: '2-digit' };
	var cellValue = cell.getValue(),
		cellOldValue = cell.getOldValue(),
		input = document.createElement("input"),
		today = new Date();
	var cellOriginalValue = cellValue;
	
	if (cellOldValue === null) {
		if (cellValue === null) {
			usDate = today.toLocaleString('us-US', options);
			usDate = usDate.replace(/,/g, '');
			cellConvertedValue = today.toLocaleString('es-ES', options);
		}
		else{
			usDate = new Date(cellValue).toLocaleString('us-US', options);
			usDate = usDate.replace(/,/g, '');
			cellConvertedValue = new Date(cellValue).toLocaleString('es-ES', options);
		}
	}
	else {
		usDate = cellValue;
		cellConvertedValue = new Date(cellValue).toLocaleString('es-ES', options);
	};
	input.setAttribute("type", "text");

	input.style.padding = "4px";
	input.style.width = "100%";
	input.style.boxSizing = "border-box";

	//TuanBA~VNPT~ReadOnlyAndHideColumnBasedOnParameter~20251031~readOnlyDatePicker~BEGIN
	if (gAllObj['UserPrivileges']['GetUserField']['TableFull'][gAllObj["CurrentMeta"]["MyView"]][cell._cell.column.field]["27"] === "Y") {
		//TuanBA~VNPT~FixReadonlyDateColumn~20251103~BEGIN
		cancel();
		//TuanBA~VNPT~FixReadonlyDateColumn~20251103~END
		return false;
	}
	//TuanBA~VNPT~ReadOnlyAndHideColumnBasedOnParameter~20251031~~readOnlyDatePicker~END

	input.value = typeof cellValue !== "undefined" ? cellConvertedValue : "";

	onRendered(function () {
		input.style.height = "100%";
		$(input).datepicker({
			dateFormat: "dd/mm/yy",
			defaultDate: usDate,
			showButtonPanel: true,
			beforeShow: function (inst, elem) {
				setCalsClearButton(null, null, elem);
			},
			onChangeMonthYear: setCalsClearButton,
			onClose: onChange
		}); //turn input into datepicker
		input.focus();
	});

	function onChange(e) {
		if (((cellValue === null || typeof cellValue === "undefined") && input.value !== "") || input.value != cellConvertedValue) {
			if(input.value){
				var dateMomentObject = moment(input.value, "DD/MM/YYYY");
				var dateObject = dateMomentObject.toDate();
				//TuanBA~VNPT~TabulatorChangeToLuxon.jsInsteadOfMoment.js~20251103~BEGIN
				//var finalDate = moment(dateObject).format("MM/DD/YYYY");
				var finalDate = moment(dateObject).format("YYYY-MM-DD");
				//TuanBA~VNPT~TabulatorChangeToLuxon.jsInsteadOfMoment.js~20251103~END
				success(finalDate);
			}
			else{
				success(null);
			}
		} else {
			input.value = cellOriginalValue;
			cancel();
		}
	}
	return input;
}
//TuanBA~VNPT~AddDateEditor~20251013~END

//TuanBA~VNPT~AddAsteriskforMandatoryFields~20251208~BEGIN
function requiredHeaderFormatter(cell, formatterParams, onRendered) {
            const column = cell.getColumn();
            const definition = column.getDefinition();
            const title = cell.getValue();
            
            // Check if column has required validator
            const hasRequired = definition.validator && (
                definition.validator === 'required' ||
                (Array.isArray(definition.validator) && definition.validator.includes('required')) ||
                (typeof definition.validator === 'object' && definition.validator.type === 'required')
            );
            
            if (hasRequired) {
                return  `<span class="required-header-text">${title}</span><span class="required-header-asterisk">*</span>`;
            }
            
            return title;
        }		
//TuanBA~VNPT~AddAsteriskforMandatoryFields~20251208~END

//TuanBA~VNPT~AddColumnTrigger~20251211~BEGIN 
function mapFieldsToIndices(data, fieldNames) {
  const result = {};
  
  for (const key in data) {
    const fieldName = data[key]["5"];
    
    if (fieldNames.includes(fieldName)) {
      result[fieldName] = {
        index: data[key]["4"],
        // description: data[key]["6"],
        // dataType: data[key]["7"],
        // size: data[key]["8"]
      };
    }
  }
  
  return result;
}

function mapFieldsToIndicesValues(data, fieldNames, orgObject) {
  const result = {};
  
  for (const key in data) {
    const fieldName = data[key]["5"];
    
    if (fieldNames.includes(fieldName)) {
      result[data[key]["4"]] = orgObject[fieldName];
      };
  }  
  return result;
}
//TuanBA~VNPT~AddColumnTrigger~20251211~END

function fnTableDisplay() {  
  fnGetRoleLogin();
  //TuanBA~VNPT~AddDatabaseSearchType~20251006~BEGIN
  if(!gAllObj["DBSearchType"]){
	gAllObj["DBSearchType"] = "searchLike";
  }
  //TuanBA~VNPT~AddDatabaseSearchType~20251006~END
  //TruongTX~Visualize~20251001~BEGIN
  fnProcessBtnVisual();
  //TruongTX~Visualize~20251001~END
  $("#divTablePanel001").show();
  $("#divReportPanel001").hide();
  $(".clsReportForm001").hide();
  $(".clsTableForm001").show();
  $("#divFileUpload001").hide();
  $("#divFileProgress").hide();

  $("#btnTableUpload").removeClass("disabled");
  $("#btnTableDownload").removeClass("disabled");
  $("#btnTableAdd").removeClass("disabled");
  $("#btnTableSave").removeClass("disabled");
  $("#btnTableCopy").removeClass("disabled");
  $("#btnTableDel").removeClass("disabled");
  //HIEULD ~ HiddenTabInReportView ~ BEGIN
  $("#tabDetail").show();
  $("#tabVisualize").hide();
  $("#btnTableReloadCache").removeClass("disabled");
  
  console.log(gAllObj)
  console.log(gAllArr)
  //HIEULD ~ HiddenTabInReportView ~ END
  //fnSysLog("before fnWorkflowDisplay...");
  //fnWorkflowDisplay();
  //fnSysLog("after fnWorkflowDisplay...");
  l_org_cols = gAllArr["DefTables"]["MainTable"];
  //fnSysLog("xpUp-------------l_org_cols " + JSON.stringify(l_org_cols));
  l_final_cols = [];
  l_final_cols.push(l_org_cols[0]);
  //fnSysLog("xpUp-------------l_final_cols " + JSON.stringify(l_final_cols));
  
	//TuanBA~VNPT~AddDateEditor~20251013~BEGIN
	let listFieldsWithData = gAllObj['UserPrivileges']['GetUserField']['TableFull'][gAllObj["CurrentMeta"]["MyView"]];
	//TuanBA~VNPT~AddDateEditor~20251013~END
	//TuanBA~VNPT~SQLEditorParam~20251020~BEGIN
	let editorCol = Object.keys(listFieldsWithData).map((key) => listFieldsWithData[key]).filter(el => el["21"] === "SQL").map(item => item["5"]);
	//TuanBA~VNPT~SQLEditorParam~20251020~END
	//TuanBA~VNPT~ReadOnlyAndHideColumnBasedOnParameter~20251031~BEGIN
	let hiddenCol = Object.keys(listFieldsWithData).map((key) => listFieldsWithData[key]).filter(el => el["17"] === "Y").map(item => item["5"]);
	let readonlyCol = Object.keys(listFieldsWithData).map((key) => listFieldsWithData[key]).filter(el => el["27"] === "Y").map(item => item["5"]);
	//TuanBA~VNPT~ReadOnlyAndHideColumnBasedOnParameter~20251031~END	
	
  for (i = 1; i < l_org_cols.length; i++) {    
    l_org_myCol = l_org_cols[i];
    
    //===HaiTT: DynamicLOV~SetEditorParams~20260722~BEGIN ===
    (function() {
        var dynamicMap = gAllObj["DynamicLovMap"];
        
        if (!dynamicMap) {      
          if (fnMenuNeedsDynamicLov() && !gAllObj["DynamicLovRequested"]) {
              gAllObj["DynamicLovRequested"] = true;   // chặn gọi lặp nhiều lần cho mỗi field
              console.log("tthai==dynamicMap missing, đang xin lại từ server...");
              socket.emit("RequestDynamicLov");
          }              
          return;
        }

        var currentView = gAllObj["CurrentMeta"]["MyView"];
        var fieldIdx    = gAllObj["UserPrivileges"]["GetUserField"]["FieldIndex"];
        var tableFull   = gAllObj["UserPrivileges"]["GetUserField"]["TableFull"];
        if (!tableFull || !tableFull[currentView]) return;

        var currentField = gAllArr["DefTableFields"]["MainTable"][i - 1];
        var tableIndex   = gAllObj["UserPrivileges"]["GetUserCode"]["TableIndex"];

        for (var seq in tableFull[currentView]) {
            var row       = tableFull[currentView][seq];
            var fieldCode = row[fieldIdx["FIELD_CODE"]];
            if (fieldCode !== currentField) continue;

            var lovTable = row[fieldIdx["LOV_TABLE"]];
            if (!lovTable || !dynamicMap.hasOwnProperty(lovTable)) break;

            var keyCol = dynamicMap[lovTable].keyCol;
            if (!tableIndex[lovTable] || !tableIndex[lovTable][keyCol]) break;

            var lovData   = tableIndex[lovTable][keyCol];
            var lovValues = {};
            for (var k in lovData) {
                lovValues[k] = lovData[k]["LOV_DESC"];
            }

            // ① editorParams
            gAllArr["DefTables"]["MainTable"][i]["editorParams"] = {
                values:       lovValues,
                autocomplete: true,
                allowEmpty:   true,
                listOnEmpty:  true,
                clearable:    true
            };
            gAllArr["DefTables"]["MainTable"][i]["editor"] = "list";

            // ② validator
            (function(capturedValues) {
                gAllArr["DefTables"]["MainTable"][i]["validator"] = [{
                    type: function(cell, value) {
                        if (value === null || value === undefined || value === "") return true;
                        return capturedValues.hasOwnProperty(value);
                    },
                    parameters: {}
                }];
            })(lovValues);

            // ③ headerFilter
            (function(capturedValues) {
                gAllArr["DefTables"]["MainTable"][i]["headerFilter"]       = "autocomplete";
                gAllArr["DefTables"]["MainTable"][i]["headerFilterParams"] = {
                    values:      capturedValues,
                    allowEmpty:  true,
                    listOnEmpty: true,
                    freetext:    true,
                    clearable:   false
                };
                gAllArr["DefTables"]["MainTable"][i]["headerFilterFunc"] = function(headerValue, rowValue) {
                    if (capturedValues[rowValue]) {
                        return rowValue.toLowerCase().includes(headerValue.toLowerCase().trim());
                    }
                };
            })(lovValues);

            console.log("=== DynamicLOV SetEditorParams:", currentField, "←", lovTable, Object.keys(lovValues).length, "items");
            break;
        }
    })();
    //===HaiTT: DynamicLOV~SetEditorParams~END ===

    l_final_myCol = { formatter: fnCommonFormatter };
    if (
    //  (gAllObj["CurrentMeta"]["MyTable"] === "PARATB_ENGINE_CALCMAP001" && gAllArr["DefTables"]["MainTable"][i]["title"] === "field formula") ||
    //  (gAllObj["CurrentMeta"]["MyTable"] === "VWPAR_AUTO_VIEW_REGISTRY001" && gAllArr["DefTables"]["MainTable"][i]["title"] === "final sql code") ||
    //  (gAllObj["CurrentMeta"]["MyTable"] === "VWPAR_AUTO_VIEW_REGISTRY001" && gAllArr["DefTables"]["MainTable"][i]["title"] === "final sql code ss") ||
    //  (gAllObj["CurrentMeta"]["MyTable"] === "PARGEN_AUTO_FUNCTION001" && gAllArr["DefTables"]["MainTable"][i]["title"] === "sql code") ||
	//	
	//  (gAllObj["CurrentMeta"]["MyTable"] === "VWPAR_AUTO_VIEW_INSERT001" && gAllArr["DefTables"]["MainTable"][i]["title"] === "final sql singlestore") ||
	//	
    //  (gAllObj["CurrentMeta"]["MyTable"] === "VWPAR_AUTO_VIEW_INSERT001" && gAllArr["DefTables"]["MainTable"][i]["title"] === "final sql singlestore group")	||
	//	
    //   (gAllObj["CurrentMeta"]["MyTable"] === "VWPAR_AUTO_VIEW_INSERT001" && gAllArr["DefTables"]["MainTable"][i]["title"] === "final sql oracle")	
		//TuanBA~VNPT~SQLEditorParam~20251020~BEGIN
		editorCol.includes(listFieldsWithData[i][5])	   
		//TuanBA~VNPT~SQLEditorParam~20251020~END
	
    ) {
	  //TuanBA~VNPT~HighlightFilteringText~20251009~BEGIN
      //l_final_myCol = { cellDblClick: fnCellSQLDblClick };
	  l_final_myCol = {formatter: fnCommonFormatter, cellDblClick: fnCellSQLDblClick };
	  //TuanBA~VNPT~HighlightFilteringText~20251009~END
    }

    if((gAllObj["CurrentMeta"]["MyTable"] === "VWPAR_AUTO_VIEW_INSERT001" && gAllArr["DefTables"]["MainTable"][i]["title"] === "final sql singlestore") ||
        (gAllObj["CurrentMeta"]["MyTable"] === "VWPAR_AUTO_VIEW_INSERT001" && gAllArr["DefTables"]["MainTable"][i]["title"] === "final sql oracle"))
    {
      l_final_myCol = {
        formatter: function(cell) {
            const cellValue = cell.getValue();
            
            // Nếu giá trị là null/empty, chỉ hiển thị icon book
            if (!cellValue || cellValue.toString().trim() === "") {
                return `<div class="icon-book-query" style="cursor:pointer; margin-right:8px; font-size:16px; display:flex; justify-content:center; align-items:center">
                          <span class="fa fa-eye"></span>
                        </div>`;
            }
            
            // Nếu có dữ liệu, hiển thị icon book + dữ liệu
            const commonFormatted = fnCommonFormatter(cell);
        
            // Thêm icon book vào trước kết quả từ fnCommonFormatter
            const iconHtml = `<div class="icon-book-query" style="cursor:pointer; margin-right:8px; font-size:16px; display:flex; justify-content:center; align-items:center">
                                <span class="fa fa-eye"></span>
                              </div>`;
            
            // Nếu commonFormatted là HTML element, chúng ta cần xử lý khác
            if (commonFormatted instanceof HTMLElement) {
                const wrapper = document.createElement("div");
                wrapper.style.display = "flex";
                wrapper.style.alignItems = "center";
                wrapper.innerHTML = iconHtml;
                wrapper.appendChild(commonFormatted);
                return wrapper;
            } else {
                // Nếu là string
                return iconHtml + commonFormatted;
            }
          }
      }
    }

    if (
		( gAllObj["CurrentMeta"]["MyTable"] === "PARGEN_AUTO_FUNCTION001" &&
      gAllArr["DefTables"]["MainTable"][i]["title"] === "sql code" ) ||
	   ( gAllObj["CurrentMeta"]["MyTable"] === "VWPAR_AUTO_VIEW_INSERT001" &&
      gAllArr["DefTables"]["MainTable"][i]["title"] === "final sql singlestore group" )
	  )
	  
	{
      gAllArr["DefTables"]["MainTable"][i]["editor"] = "textarea";
      gAllArr["DefTables"]["MainTable"][i]["formatter"] = "textarea"; // Cho phép HTML hiển thị
      gAllArr["DefTables"]["MainTable"][i]["formatterParams"] = {
        cssWhiteSpace: "pre-wrap",
      };
    }
	//TuanBA~VNPT~AddMultiSelect~20251112~BEGIN
	let multiSelectFlag = false;
	//TuanBA~VNPT~AddMultiSelect~20251112~END
	
	//TuanBA~VNPT~MetadataFunctionGetStaffList~20251016~BEGIN
	const metadataScreen = 		["ManageMetadataView"
								,"ManageMetadataViewHistory"
								,"ManageMetadataViewDependency"
								,"TableList"
								,"KPIList"
								,"ManageReviewConfigResult"
								,"ManageReviewConfigResultHistory"
								,"MappingKPIView"
                ,"CleansingData"
                ,"fncFreqRunKpiAgain"
                ,"DataDictionary"
								];                
	const metadataStaffField = 	["NGUOI_CHU_TRI"
								,"NGUOI_THUC_HIEN"
								,"NGUOI_PHOI_HOP"
								,"NGUOI_THAY_DOI"
								,"NGUOI_TAO"
								,"REVIEWED_BY"
								,"NGUOI_REVIEW_DAILY"
								,"NGUOI_TEST"
								,"NGUOI_QC"
								];
	//TuanBA~VNPT~MultiSelectFieldList~20251212~BEGIN
	const multiSelectField = 	["TAN_SUAT", "LIST_TOPIC", "CLEANSING_TYPE", "RUN_KPI_TH"
								];
	//TuanBA~VNPT~MultiSelectFieldList~20251212~End

	//TuanBA3~VNPT~GetAdditionalInfoForDataQuality~20260212~BEGIN
	const datagovDQScreen = 	["DQrules"]
	
	const datagovDataQualitySystemField 		= ["SYSTEM"];
	const datagovDataQualityTableField 	 		= ["TABLE_NAME"];
	const datagovDataQualityTableDescField  	= ["TABLE_DESCRIPTION"];
	const datagovDataQualityColumnField 		= ["COLUMN_NAME"];
	const datagovDataQualityColumnDescField 	= ["COLUMN_DESCRIPTION"];
	const datagovDataQualityDQDimensionField 	= ["DQ_DIMENSION"];
	const datagovDataQualityDepartmentField 	= ["DEPARTMENT"];
	
	if (datagovDQScreen.includes(gAllObj["CurrentMeta"]["MyMenu"])) {
		//SystemList
		//if (datagovDataQualitySystemField.includes(gAllArr["DefTableFields"]["MainTable"][i - 1])) {
		//	gAllArr["DefTables"]["MainTable"][i]["editorParams"] = { values: gAllObj["DatagovQualityRuleSystemList"], autocomplete: true};
		//	//gAllArr["DefTables"]["MainTable"][i]["editor"] = "autocomplete";
		//}
		
		//TableList
		//if (datagovDataQualityTableField.includes(gAllArr["DefTableFields"]["MainTable"][i - 1])) {
		//	gAllArr["DefTables"]["MainTable"][i]["editorParams"] = { values: gAllObj["DatagovQualityRuleTableList"], autocomplete: true};
		//	//gAllArr["DefTables"]["MainTable"][i]["editor"] = "autocomplete";
		//}
		
		//TableDescList
		//if (datagovDataQualityTableDescField.includes(gAllArr["DefTableFields"]["MainTable"][i - 1])) {
		//	gAllArr["DefTables"]["MainTable"][i]["editorParams"] = { values: gAllObj["DatagovQualityRuleTableDescList"], autocomplete: true};
		//	//gAllArr["DefTables"]["MainTable"][i]["editor"] = "autocomplete";
		//}
		
		//ColumnList
		//if (datagovDataQualityColumnField.includes(gAllArr["DefTableFields"]["MainTable"][i - 1])) {
		//	gAllArr["DefTables"]["MainTable"][i]["editorParams"] = { values: gAllObj["DatagovQualityRuleColumnList"], autocomplete: true};
		//	//gAllArr["DefTables"]["MainTable"][i]["editor"] = "autocomplete";
		//}
		
		//ColumnDescList
		//if (datagovDataQualityColumnDescField.includes(gAllArr["DefTableFields"]["MainTable"][i - 1])) {
		//	gAllArr["DefTables"]["MainTable"][i]["editorParams"] = { values: gAllObj["DatagovQualityRuleColumnDescList"], autocomplete: true};
		//	//gAllArr["DefTables"]["MainTable"][i]["editor"] = "autocomplete";
		//}
		
		//DQDimensionList
		if (datagovDataQualityDQDimensionField.includes(gAllArr["DefTableFields"]["MainTable"][i - 1])) {
			gAllArr["DefTables"]["MainTable"][i]["editorParams"] = { values: gAllObj["DatagovQualityRuleDimensionList"], autocomplete: true};
			//gAllArr["DefTables"]["MainTable"][i]["editor"] = "autocomplete";
		}
		
		//DepartmentList
		if (datagovDataQualityDepartmentField.includes(gAllArr["DefTableFields"]["MainTable"][i - 1])) {
			gAllArr["DefTables"]["MainTable"][i]["editorParams"] = { values: gAllObj["DatagovQualityRuleDepartmentList"], autocomplete: true};
			//gAllArr["DefTables"]["MainTable"][i]["editor"] = "autocomplete";
		}
	}	
	//TuanBA3~VNPT~GetAdditionalInfoForDataQuality~20260212~END	
	if (metadataScreen.includes(gAllObj["CurrentMeta"]["MyMenu"])) {    
		if (metadataStaffField.includes(gAllArr["DefTableFields"]["MainTable"][i - 1])) {
			gAllArr["DefTables"]["MainTable"][i]["editorParams"] = { values: gAllObj["MetadataStaffList"], autocomplete: true};
			//gAllArr["DefTables"]["MainTable"][i]["editor"] = "autocomplete";
		}
		
		
		//TuanBA~VNPT~MultiSelectFieldList~20251212~BEGIN    
		if (multiSelectField.includes(gAllArr["DefTableFields"]["MainTable"][i - 1])) {      
			multiSelectFlag = true;
		}
		//TuanBA~VNPT~MultiSelectFieldList~20251212~END
	}	
	//TuanBA~VNPT~MetadataFunctionGetStaffList~20251016~END	
	
	//TuanBA~VNPT~GetAdditionalInfoForDatagovScreen~20251101~BEGIN
	if (datagovScreen.includes(gAllObj["CurrentMeta"]["MyMenu"])) {
		//getStaffList
		if (datagovBusinessStewardField.includes(gAllArr["DefTableFields"]["MainTable"][i - 1])) {
			gAllArr["DefTables"]["MainTable"][i]["editorParams"] = { values: gAllObj["DatagovStaffBusinessStewardList"], autocomplete: true};
			//gAllArr["DefTables"]["MainTable"][i]["editor"] = "autocomplete";
		}
		
		//getDepartmentList
		if (datagovDepartmentField.includes(gAllArr["DefTableFields"]["MainTable"][i - 1])) {
			gAllArr["DefTables"]["MainTable"][i]["editorParams"] = { values: gAllObj["DatagovDepartmentList"], autocomplete: true};
			//gAllArr["DefTables"]["MainTable"][i]["editor"] = "autocomplete";
		}
		
		//getHierarchyList
		if (datagovBusinessField.includes(gAllArr["DefTableFields"]["MainTable"][i - 1])) {
			gAllArr["DefTables"]["MainTable"][i]["editorParams"] = { values: gAllObj["DatagovHierarchyBusinessList"], autocomplete: true};
			//gAllArr["DefTables"]["MainTable"][i]["editor"] = "autocomplete";
		}
		if (datagovSectorField.includes(gAllArr["DefTableFields"]["MainTable"][i - 1])) {
			gAllArr["DefTables"]["MainTable"][i]["editorParams"] = { values: gAllObj["DatagovHierarchySectorList"], autocomplete: true};
			//gAllArr["DefTables"]["MainTable"][i]["editor"] = "autocomplete";
		}
		if (datagovRegionField.includes(gAllArr["DefTableFields"]["MainTable"][i - 1])) {
			gAllArr["DefTables"]["MainTable"][i]["editorParams"] = { values: gAllObj["DatagovHierarchyRegionList"], autocomplete: true};
			//gAllArr["DefTables"]["MainTable"][i]["editor"] = "autocomplete";
		}
		
		//getBusinessGlossary
		if (datagovGlossaryRelatedField.includes(gAllArr["DefTableFields"]["MainTable"][i - 1])) {
			gAllArr["DefTables"]["MainTable"][i]["editorParams"] = { values: gAllObj["DatagovBusinessGlossaryList"], multiselect: true};
			multiSelectFlag = true;
			//gAllArr["DefTables"]["MainTable"][i]["editor"] = "autocomplete";
		}
	}	
	//TuanBA~VNPT~GetAdditionalInfoForDatagovScreen~20251101~END
	
	//TuanBA3~VNPT~GetAdditionalInfoForDataPermitScreen~20260203~BEGIN
	if (dataPermitRoleScreen.includes(gAllObj["CurrentMeta"]["MyMenu"])) {
		//getRoleList
		if (dataPermitRoleField.includes(gAllArr["DefTableFields"]["MainTable"][i - 1])) {
			gAllArr["DefTables"]["MainTable"][i]["editorParams"] = { values: gAllObj["DataPermitRoleList"], autocomplete: true};
			//gAllArr["DefTables"]["MainTable"][i]["editor"] = "autocomplete";
		}
	}
	
	if (dataPermitTableScreen.includes(gAllObj["CurrentMeta"]["MyMenu"])) {
		//getTableList
		if (dataPermitTableField.includes(gAllArr["DefTableFields"]["MainTable"][i - 1])) {
			gAllArr["DefTables"]["MainTable"][i]["editorParams"] = { values: gAllObj["DataPermitTableList"], autocomplete: true};
			//gAllArr["DefTables"]["MainTable"][i]["editor"] = "autocomplete";
		}
	}
	
	if (dataPermitProtectLinkScreen.includes(gAllObj["CurrentMeta"]["MyMenu"])) {
		//getProtectLinkList
		if (dataPermitProtectLinkField.includes(gAllArr["DefTableFields"]["MainTable"][i - 1])) {
			gAllArr["DefTables"]["MainTable"][i]["editorParams"] = { values: gAllObj["DataPermitProtectLinkList"], autocomplete: true};
			//gAllArr["DefTables"]["MainTable"][i]["editor"] = "autocomplete";
		}
	}
	//TuanBA3~VNPT~GetAdditionalInfoForDataPermitScreen~20260203~END

	//Sonvh ~ 20260514 ~ Gắn editorParams cho AGENT_PARENT_CODE / DEPARTMENT_CODE / FILTER_TYPE
	if (agentParentCodeScreen.includes(gAllObj["CurrentMeta"]["MyMenu"])) {
		if (manualFilterTypeField.includes(gAllArr["DefTableFields"]["MainTable"][i - 1])) {
			//Sonvh ~ 20260528 ~ FILTER_TYPE: dropdown 2 option DEPT_TREE / PHANVUNG_ID
			gAllArr["DefTables"]["MainTable"][i]["editorParams"] = {
				values: manualFilterTypeValues,
				listOnEmpty: true,
				clearable: false
			};
			gAllArr["DefTables"]["MainTable"][i]["editor"] = "list";
		}
		if (agentParentCodeField.includes(gAllArr["DefTableFields"]["MainTable"][i - 1])) {
			gAllArr["DefTables"]["MainTable"][i]["editorParams"] = { values: gAllObj["AgentParentCodeList"] || {}, autocomplete: true, listOnEmpty: true};
			gAllArr["DefTables"]["MainTable"][i]["editor"] = "list";
		}
		if (agentDeptCodeField.includes(gAllArr["DefTableFields"]["MainTable"][i - 1])) {
			//Sonvh ~ 20260514 ~ editorParams function: lọc dept theo agent_parent_code của cùng row khi editor mở
			var deptEditorFn = function(cell) {
				var rowData = cell.getRow().getData();
				var pIdx = gAllArr["DefTableFields"]["MainTable"].indexOf("AGENT_PARENT_CODE") + 1;
				var parentCode = rowData[pIdx];
				return {
					values: parentCode ? fnGetDeptsByParent(parentCode) : {},
					autocomplete: true,
					listOnEmpty: true,
					clearable: true,
					allowEmpty: true
				};
			};
			deptEditorFn.values = gAllObj["AgentDeptCodeAllList"] || {}; // Cho formatter hiển thị tên
			gAllArr["DefTables"]["MainTable"][i]["editorParams"] = deptEditorFn;
			gAllArr["DefTables"]["MainTable"][i]["editor"] = "list";
		}
	}

	//Sonvh ~ 20260705 ~ SCOPE_CODE hien thi ten tinh thay vi COD cho SecRoleProvManual
	if (provinceExtScreen.includes(gAllObj["CurrentMeta"]["MyMenu"])) {
		if (provinceExtField.includes(gAllArr["DefTableFields"]["MainTable"][i - 1])) {
			gAllArr["DefTables"]["MainTable"][i]["editorParams"] = {
				values: gAllObj["ProvinceList"] || {},
				autocomplete: true,
				listOnEmpty: true
			};
			gAllArr["DefTables"]["MainTable"][i]["editor"] = "list";
		}
	}

  if (gAllArr["DefTables"]["MainTable"][i]["editorParams"] !== undefined) {
    //ADD MULTI VALUE FOR DROPDOWN LIST FIELD START 15NOV2023
    if((gAllObj["CurrentMeta"]["MyTable"] === "ALLTB_DEF_TABLEPOINT_MAP" &&
        gAllArr["DefTables"]["MainTable"][i]["title"] === "campaign")
		    //TuanBA~VNPT~AddMultiSelect~20251112~BEGIN
		    || multiSelectFlag
		    //TuanBA~VNPT~AddMultiSelect~20251112~END
      ){
        gAllArr["DefTables"]["MainTable"][i]["editor"] = "list";
        gAllArr["DefTables"]["MainTable"][i]["editorParams"]["listOnEmpty"] =
          "true";
        gAllArr["DefTables"]["MainTable"][i]["editorParams"]["multiselect"] =
          "true";
        //gAllArr["DefTables"]["MainTable"][i]['editorParams']['autocomplete'] = 'false';
		
		    //TuanBA~VNPT~SortValueOfMultiSelect~20251113~BEGIN
        gAllArr["DefTables"]["MainTable"][i]["mutator"] = function(value, data, type, params, component) {
          // Sort whenever value changes
          if (Array.isArray(value)) {
            return value.slice().sort();
          }
          return value;
        };
        //TuanBA~VNPT~SortValueOfMultiSelect~20251113~END
        
        //TuanBA~VNPT~AddHeaderFilterForMultiselectField~20251212~BEGIN
        gAllArr["DefTables"]["MainTable"][i]["headerFilter"] = "list";
        gAllArr["DefTables"]["MainTable"][i]["headerFilterParams"]["clearable"] = "false";			
        gAllArr["DefTables"]["MainTable"][i]["headerFilterParams"]["multiselect"] = "true"
		    gAllArr["DefTables"]["MainTable"][i]["headerFilterFunc"] = function(headerValue, rowValue, rowData, filterParams){
														//NoFilter
														if(headerValue.length == 0){
															return true;
														}
														
														//NullCell
														if(!rowValue){
															return false;
														}
														
														let rowValueSet;
														if (Array.isArray(rowValue)){
															rowValueSet = new Set(rowValue);
														}
														else{
															rowValueSet = new Set(rowValue.split(","));
														}
														
														return headerValue.every(element => rowValueSet.has(element));
												};
		    //TuanBA~VNPT~AddHeaderFilterForMultiselectField~20251212~END
      } else {
        gAllArr["DefTables"]["MainTable"][i]["editor"] = "list";
        gAllArr["DefTables"]["MainTable"][i]["editorParams"]["autocomplete"] =
          "true";
		    //TuanBACommented~20251112
        //gAllArr["DefTables"]["MainTable"][i]["editorParams"]["multiselect"] =
        //  "false";
        gAllArr["DefTables"]["MainTable"][i]["editorParams"]["listOnEmpty"] =
          "true";
        gAllArr["DefTables"]["MainTable"][i]["editorParams"]["clearable"] =
          "true";
        //TuanBA~VNPT~AllowClearingSelectedValue~20251211~BEGIN
        gAllArr["DefTables"]["MainTable"][i]["editorParams"]["allowEmpty"] =
              "true";
		    //TuanBA~VNPT~AllowClearingSelectedValue~20251211~END  
      }
      //ADD MULTI VALUE FOR DROPDOWN LIST FIELD END 15NOV2023

      //gAllArr["DefTables"]["MainTable"][i]['editorParams']['valuesLookupField'] = 'ADD_INFO';

      //TuanBA~VNPT~AddColumnTrigger~20251211~BEGIN 
      // gAllArr["DefTables"]["MainTable"][i]["cellEdited"] = function (cell) {
      //     console.log("After edit, this cell value is: " + cell.getValue());
      //   };
      if(!gAllObj["ColumnTriggerMenu"])gAllObj["ColumnTriggerMenu"] = [];
      if(gAllObj["ColumnTriggerMenu"].indexOf(gAllObj["CurrentMeta"]["MyMenu"]) != -1){
        const l_Trigger = gAllObj["UserPrivileges"]["GetColumnTrigger"];
        const l_Menu = gAllObj["CurrentMeta"]["MyMenu"];
        const l_ViewName = gAllObj["CurrentMeta"]["MyView"];
        if(l_Trigger[l_Menu].hasOwnProperty(l_ViewName)){
          if(l_Trigger[l_Menu][l_ViewName].hasOwnProperty(listFieldsWithData[i][5])){
            const l_TriggerColList = l_Trigger[l_Menu][l_ViewName][listFieldsWithData[i][5]]
            gAllArr["DefTables"]["MainTable"][i]["cellEdited"] = function (cell) {
                //Reset Styling
                cell.getRow()['_row'].getElement().style.backgroundColor = '';
                for (y = 0; y < cell.getRow()['_row']['cells'].length; y++) {
					        if(cell.getRow()['_row']['cells'][y].getComponent().getColumn().getDefinition().validator){
                    try {
                      
                      select.style.background = "#fee2e2";
                    } catch (e){
                      cell.getRow()['_row']['cells'][y].getElement().style.backgroundColor = '#fee2e2';
                    }					
					        } else {					
						        cell.getRow()['_row']['cells'][y].getElement().style.backgroundColor = 'transparent';
					        }
                }
	              const tempIndexObj = Object.keys(gTable.getColumnDefinitions()).map((key) => Number(gTable.getColumnDefinitions()[key]["field"]));
                  
                // Get the mapping of Required field indices
		            //TuanBA~20260203
                let requiredFieldsToMap;

                if (l_TriggerColList[cell.getValue()]){
                  requiredFieldsToMap = l_TriggerColList[cell.getValue()]["TriggerColumnCodeRequired"];
                } else {
                  requiredFieldsToMap = [];
                }
                const requiredMapping = mapFieldsToIndices(listFieldsWithData, requiredFieldsToMap);                  
                  
                // Return array of Required field indices
                const triggerColumnCodeRequiredIndices = requiredFieldsToMap.map(fieldName => 
                  requiredMapping[fieldName] ? requiredMapping[fieldName].index : null
                );
                  
                //Highlight mandatory fields
                triggerColumnCodeRequiredIndices.forEach((orgKey) => {
                  try {
                    const tempIndex = Object.keys(tempIndexObj).find(key => tempIndexObj[key] == orgKey);
                    //if(!cell.getRow()['_row']['cells'][tempIndex].getValue()){
                    cell.getRow()['_row']['cells'][tempIndex].getElement().style.backgroundColor = "#fee2e2";
                    //}
                  } catch(e){
                    console.log("ErrorHighlightMandatoryFields~" + e)
                  }
                });
                  
                //Get list of AutoFill values
				        //TuanBA~20260203
                let autofillFieldsToMap;
                let autofillMapping;
                if  (l_TriggerColList[cell.getValue()]){
                  autofillFieldsToMap = Object.keys(l_TriggerColList[cell.getValue()]["TriggerAutofill"]);
                  autofillMapping = mapFieldsToIndicesValues(listFieldsWithData, autofillFieldsToMap, l_TriggerColList[cell.getValue()]["TriggerAutofill"]);
                } else  {
                  autofillFieldsToMap = [];
                  autofillMapping = {};
                }

                triggerAutofillValues = {};
                Object.keys(autofillMapping).forEach((orgKey) => {
                  try{
                    const tempIndex = Object.keys(tempIndexObj).find(key => tempIndexObj[key] == orgKey);
                    triggerAutofillValues[tempIndex] = autofillMapping[orgKey];
                  }catch(e){
                    triggerAutofillValues[orgKey] = autofillMapping[orgKey];
                    console.log("ErrorGettingAutofillFields~" + e)
                  }
                });

                //AutoFill values
                Object.keys(triggerAutofillValues).forEach((tempKey) => {
                  try{
                    if(triggerAutofillValues[tempKey]){
                      cell.getRow()["_row"]['cells'][tempKey].setValue(triggerAutofillValues[tempKey])
                    }else{
                      cell.getRow()["_row"]['cells'][tempKey].setValue("");
                    }
                    cell.getRow()["_row"]['cells'][tempKey].getElement().style.backgroundColor = "";
                  }catch(e){
                    console.log("ErrorAutofillFields~" + e)
                  }
                })
            };
          }
        }
      } else {
        gAllArr["DefTables"]["MainTable"][i]["cellEdited"] = function (cell) {
          console.log("After edit, this cell value is: " + cell.getValue());
        };
      }
      //TuanBA~VNPT~AddColumnTrigger~20251211~END

	  //Sonvh ~ 20260528 ~ Khi đổi FILTER_TYPE: clear field không liên quan
	  if (agentParentCodeScreen.includes(gAllObj["CurrentMeta"]["MyMenu"]) &&
		  manualFilterTypeField.includes(gAllArr["DefTableFields"]["MainTable"][i - 1])) {
		const originalFilterTypeCellEdited = gAllArr["DefTables"]["MainTable"][i]["cellEdited"];
		gAllArr["DefTables"]["MainTable"][i]["cellEdited"] = function(cell) {
			if (typeof originalFilterTypeCellEdited === "function") {
				originalFilterTypeCellEdited.call(this, cell);
			}
			var row = cell.getRow();
			var filterType = (cell.getValue() || "").toUpperCase();
			var agentIdx   = gAllArr["DefTableFields"]["MainTable"].indexOf("AGENT_PARENT_CODE") + 1;
			var deptIdx    = gAllArr["DefTableFields"]["MainTable"].indexOf("DEPARTMENT_CODE") + 1;
			var pvIdx      = gAllArr["DefTableFields"]["MainTable"].indexOf("PHANVUNG_ID") + 1;

			function clearCell(idx) {
				if (idx <= 0) return;
				var c = row.getCell(String(idx));
				if (c) { c.setValue(""); } else { var u = {}; u[String(idx)] = ""; row.update(u); }
			}

			if (filterType === "PHANVUNG_ID") {
				clearCell(agentIdx);
				clearCell(deptIdx);
			} else {
				// DEPT_TREE
				clearCell(pvIdx);
			}
		};
	  }

	  //Sonvh ~ 20260514 ~ Khi đổi AGENT_PARENT_CODE, clear DEPARTMENT_CODE nếu dept không thuộc parent mới
	  if (agentParentCodeScreen.includes(gAllObj["CurrentMeta"]["MyMenu"]) &&
		  agentParentCodeField.includes(gAllArr["DefTableFields"]["MainTable"][i - 1])) {
		const originalAgentParentCellEdited = gAllArr["DefTables"]["MainTable"][i]["cellEdited"];
		gAllArr["DefTables"]["MainTable"][i]["cellEdited"] = function(cell) {
			if (typeof originalAgentParentCellEdited === "function") {
				originalAgentParentCellEdited.call(this, cell);
			}

			var deptIdx = gAllArr["DefTableFields"]["MainTable"].indexOf("DEPARTMENT_CODE") + 1;
			if (deptIdx <= 0) return;

			var row = cell.getRow();
			var rowData = row.getData();
			var parentCode = cell.getValue();
			var deptCode = rowData[deptIdx];

			if (deptCode && !fnIsDeptInParent(deptCode, parentCode)) {
				var deptCell = row.getCell(String(deptIdx));
				if (deptCell) {
					deptCell.setValue("");
				} else {
					var updateData = {};
					updateData[String(deptIdx)] = "";
					row.update(updateData);
				}
			}
		};
	  }

      l_final_myCol = {
        formatter: function (cell) {
			//TuanBA~VNPT~AddMultiSelect~20251112~BEGIN
			var errorValueFlag = 0;
			var errorValueDisplay;
			var cellValueInitial = cell.getValue();					
			//TuanBA~VNPT~AddMultiSelect~20251112~END
          if (cell._cell.column.definition.editorParams) {
            initialValue = cell._cell.value;
            if (initialValue === "ASSIGN") {
              initialValue = "Phân bổ";
            } else if (initialValue === "SUBMIT") {
              initialValue = "Trình phê duyệt";
            } else if (initialValue === "REJECT") {
              initialValue = "Từ chối";
            } else if (initialValue === "APPROVE") {
              initialValue = "Phê duyệt";
            } else if (initialValue === "DRAFT") {
              initialValue = "Lưu nháp";
            }
            var objectValue = cell._cell.column.definition.editorParams.values;
            if (typeof objectValue == "undefined") {
              return initialValue || "";
            }
            var select = document.createElement("select");
            select.style.width = "100%";
            select.style.border = "none";
            select.style.background = "none";
			
			//TuanBA~VNPT~AddMultiSelect~20251112~BEGIN
			//displayValue = objectValue[cell.getValue()] || initialValue || "";			
            //select.innerHTML =
            //  "<option value=" +
            //  cell.getValue() +
            //  ">" +
            //  displayValue +
            //  "</option>";
			if(gAllArr["DefTables"]["MainTable"][cell.getField()].editorParams.multiselect){
				if(!Array.isArray(cellValueInitial)){
					if(cell.getValue()){
						cellValueInitial = cell.getValue().split(",");
					}else{
						cellValueInitial = "";
					}
				}
				displayValue = "";
				for(var x=0;x<cellValueInitial.length;x++){
					if(typeof objectValue[cellValueInitial[x]] == 'undefined'){
						errorValueFlag = 0;
						errorValueDisplay = cellValueInitial[x];
					}
					displayValue += objectValue[cellValueInitial[x]] || errorValueDisplay || "";
					if (x<cellValueInitial.length-1) {
						displayValue += ',';
					}
				}							
			}else{
				// NGUYENLT~PII FIX CLEARABLE
				if (cellValueInitial === null || typeof cellValueInitial === 'undefined' || cellValueInitial === '') {
					displayValue = initialValue || "";
					//TuanBA~VNPT~HighlightMandatoryCells~20251208~BEGIN
					var l_org_ColValidator=cell.getColumn().getDefinition().validator;
					if(l_org_ColValidator){
						select.style.background = "#fee2e2";					
					}				
					//TuanBA~VNPT~HighlightMandatoryCells~20251208~END
				} else {
					if(typeof objectValue[cellValueInitial] == 'undefined'){
						errorValueFlag = 1;								
						errorValueDisplay = cellValueInitial;
					}
					displayValue = objectValue[cellValueInitial] || errorValueDisplay || "";							
				}
				// NGUYENLT~PII FIX CLEARABLE
			}
			if(errorValueFlag == 1){
				select.style.background = gAllObj["BackgroundColor"]['red'];
			}
			
			//TuanBA~ExcludingThamSoTinhToan~20251113~BEGIN
			if ( gAllObj["CurrentMeta"]["MyTable"] === "PARATB_ENGINE_CALCMAP001"){
				select.style.background = "none";
				displayValue = objectValue[cell.getValue()] || initialValue || "";	
			}
			//TuanBA~ExcludingThamSoTinhToan~20251113~BEGIN
			
			select.innerHTML = "<option value='" + cellValueInitial + "'>" + displayValue + "</option>";	  
			//TuanBA~VNPT~AddMultiSelect~20251112~END  
            return select;
          }
        },
		//TuanBA~VNPT~AddMultiSelect~20251112~BEGIN
		"tooltip": function (e, cell) {
			var errorValueFlag = 0;
			var cellValueInitial = cell.getValue();
			var errorValueDisplay;
	
			if(cell._cell.column.definition.editorParams){
				var objectValue = cell._cell.column.definition.editorParams.values;
				if(gAllArr["DefTables"]["MainTable"][cell.getField()].editorParams.multiselect){
					if(!Array.isArray(cellValueInitial)){
						if(cell.getValue()){
							cellValueInitial = cell.getValue().split(",");
						}else{
							cellValueInitial = "";
						}
					}
					displayValue = "";
					for(var x=0;x<cellValueInitial.length;x++){
						if(typeof objectValue[cellValueInitial[x]] == 'undefined'){
							errorValueFlag = 0;
						}
						displayValue += objectValue[cellValueInitial[x]] || errorValueDisplay || "";
						if (x<cellValueInitial.length-1) {
							displayValue += ',';
						}
					}							
				}else{
					// NGUYENLT~PII FIX CLEARABLE
					if (cellValueInitial === null || typeof cellValueInitial === 'undefined' || cellValueInitial === '') {
						displayValue = "";
					} else {
						if(typeof objectValue[cellValueInitial] == 'undefined'){
							errorValueFlag = 0;
						}
						displayValue = objectValue[cellValueInitial] || errorValueDisplay || "";
					}	
					// NGUYENLT~PII FIX CLEARABLE
				}
				
				//TuanBA~ExcludingThamSoTinhToan~20251113~BEGIN
				if ( gAllObj["CurrentMeta"]["MyTable"] === "PARATB_ENGINE_CALCMAP001"){
					displayValue = objectValue[cell.getValue()] || initialValue || "";	
				}
				//TuanBA~ExcludingThamSoTinhToan~20251113~END
				
				var el = document.createElement("div");
				el.innerHTML= displayValue;
				return el;
			}
		}
		//TuanBA~VNPT~AddMultiSelect~20251112~END
      };	  
    }

    //TUNGHT ADD TO SET DATE PICKER FOR A DATE FIELD 19OCT2023 START
    if (gAllObj["CurrentMeta"]["MyTable"] === "DG_SQL_VALIDATE") {
      if (gAllArr["DefTables"]["MainTable"][i]["sorter"] === "date") {
        gAllArr["DefTables"]["MainTable"][i]["editor"] = "date";
      }
    }
    //TUNGHT ADD TO SET DATE PICKER FOR A DATE FIELD 19OCT2023 END

    for (var l_key in l_org_myCol) {
		//TuanBA~VNPT~ReadOnlyAndHideColumnBasedOnParameter~20251031~BEGIN
		// if ((l_key!="formatter")&&(l_key!="cellDblClick"))
		// {
		// 	l_final_myCol[l_key]=l_org_myCol[l_key];
		// }
		if (hiddenCol.includes(listFieldsWithData[i][5])){
			l_final_myCol['visible'] = false;
		}
		else if (l_key != "formatter" && l_key !== 'editor'	&& l_key!="cellDblClick"){
			l_final_myCol[l_key] = l_org_myCol[l_key];
		} else if (l_key === 'editor') {
			if (readonlyCol.includes(listFieldsWithData[i][5])) {
				l_final_myCol[l_key] = l_org_myCol[l_key];
				l_final_myCol[l_key] = false;
			} else {
				l_final_myCol[l_key] = l_org_myCol[l_key];
			}
		} else if (l_key != "formatter") {
			l_final_myCol[l_key] = l_org_myCol[l_key];
		}

		if (listFieldsWithData[i] && listFieldsWithData[i][11] === "Y") {
			l_final_myCol["validator"] = 'required';
			//TuanBA~VNPT~AddAsteriskforMandatoryFields~20251208~BEGIN
			l_final_myCol["titleFormatter"] = requiredHeaderFormatter;
			//TuanBA~VNPT~AddAsteriskforMandatoryFields~20251208~END
		}

		if (l_final_myCol["editorParams"] !== undefined) {
			if (!l_final_myCol["editable"] || !l_final_myCol["editable"].isCustomWrapper) {
				var orgEditable = l_final_myCol["editable"];
				l_final_myCol["editable"] = function(cell) {
					var isEditable = true;
					if (typeof orgEditable === "function") {
						isEditable = orgEditable(cell);
					} else if (typeof orgEditable !== "undefined") {
						isEditable = orgEditable;
					}
					if (!isEditable) return false;

          //===HaiTT~DynamicLOV~AllowEditDynamicColumn~20260722~BEGIN ===
          var dynamicMap = gAllObj["DynamicLovMap"];
          if (dynamicMap) {
            var currentView = gAllObj["CurrentMeta"]["MyView"];
            var fieldIdx    = gAllObj["UserPrivileges"]["GetUserField"]["FieldIndex"];
            var tableFull   = gAllObj["UserPrivileges"]["GetUserField"]["TableFull"];
            var currentField = gAllArr["DefTableFields"]["MainTable"][parseInt(cell.getField()) - 1];

            if (tableFull && tableFull[currentView]) {
              for (var seq in tableFull[currentView]) {
                var row = tableFull[currentView][seq];
                if (row[fieldIdx["FIELD_CODE"]] !== currentField) continue;
                var lovTable = row[fieldIdx["LOV_TABLE"]];
                if (lovTable && dynamicMap.hasOwnProperty(lovTable)) {
                  return true;   // cột dùng bảng dynamic → luôn cho phép edit, kể cả khi giá trị hiện tại đang lỗi
                }
                break;
              }
            }
          }
          //===HaiTT~DynamicLOV~AllowEditDynamicColumn~20260722~END ===

					var cellValueInitial = cell.getValue();
					var objectValue = cell.getColumn().getDefinition().editorParams.values;
					if (typeof objectValue !== 'undefined') {
						if (cell.getColumn().getDefinition().editorParams.multiselect) {
							if (!Array.isArray(cellValueInitial)) {
								cellValueInitial = cellValueInitial ? cellValueInitial.split(",") : [];
							}
							for (var x = 0; x < cellValueInitial.length; x++) {
								if (typeof objectValue[cellValueInitial[x]] == 'undefined') {
									return false;
								}
							}
						} else {
							if (cellValueInitial !== null && typeof cellValueInitial !== 'undefined' && cellValueInitial !== '' && typeof objectValue[cellValueInitial] == 'undefined') {
								return false;
							}
						}
					}
					return true;
				};
				l_final_myCol["editable"].isCustomWrapper = true;
			}
		}
		//TuanBA~VNPT~ReadOnlyAndHideColumnBasedOnParameter~20251031~END
		//TuanBA~VNPT~AddDateEditor~20251013~BEGIN
		if (listFieldsWithData[i] && listFieldsWithData[i][7] === "DATE") {
			l_final_myCol["formatter"] = convertDate;
			l_final_myCol['sorter'] = "date";
			//TuanBA~VNPT~TabulatorChangeToLuxon.jsInsteadOfMoment.js~20251103~BEGIN
			//l_final_myCol['sorterParams'] = {format:"YYYY-MM-DD", alignEmptyValues:"top", };
			l_final_myCol['sorterParams'] = {format:"yyyy-MM-dd", alignEmptyValues:"top"};
			//TuanBA~VNPT~TabulatorChangeToLuxon.jsInsteadOfMoment.js~20251103~END
			l_final_myCol['editor'] = dateEditor;
			l_final_myCol["headerFilterFunc"] = customDateHeaderFilter;
		}
		//TuanBA~VNPT~AddDateEditor~20251013~END
		//TuanBA~VNPT~AddTimeStampDisplay~20250708~BEGIN
		if (listFieldsWithData[i] && listFieldsWithData[i][7].indexOf("TIMESTAMP") > -1) {
			l_final_myCol["formatter"] = convertTimeStamp;
			l_final_myCol["editable"] = false;
			l_final_myCol["headerFilterFunc"] = customTimestampHeaderFilter;

      if(gAllObj["CurrentMeta"]["MyTable"] === "TB_NOTIFICATION" && gAllArr["DefTableFields"]["MainTable"][i - 1] === "SEND_TIME"){
        l_final_myCol["formatter"] = convertTimeStamp;
        l_final_myCol["editable"] = true;
        l_final_myCol["headerFilterFunc"] = customTimestampHeaderFilter;
      }
		};
		//TuanBA~VNPT~AddTimeStampDisplay~20250708~END
		//TuanBA~VNPT~MetadataFunctionGetStaffList~20251016~BEGIN
		if (metadataScreen.includes(gAllObj["CurrentMeta"]["MyMenu"])) {
			if (metadataStaffField.includes(gAllArr["DefTableFields"]["MainTable"][i - 1])) {
				l_final_myCol["headerFilter"] = "autocomplete";
				l_final_myCol["headerFilterParams"] = {values: gAllObj["MetadataStaffList"], allowEmpty:true, listOnEmpty:true, freetext:true, clearable:false};
				l_final_myCol["headerFilterFunc"] = function(headerValue, rowValue, rowData, filterParams){
														if(gAllObj["MetadataStaffList"][rowValue]){
															//return gAllObj["MetadataStaffList"][rowValue].toLowerCase().includes(headerValue.toLowerCase().trim());
															return rowValue.toLowerCase().includes(headerValue.toLowerCase().trim());
														}
													}
			}
		}
		//TuanBA~VNPT~MetadataFunctionGetStaffList~20251016~END
		
		//TuanBA3~VNPT~GetAdditionalInfoForDataQuality~20260212~BEGIN
		if (datagovDQScreen.includes(gAllObj["CurrentMeta"]["MyMenu"])) {
			//SystemList
			if (datagovDataQualitySystemField.includes(gAllArr["DefTableFields"]["MainTable"][i - 1])) {
				//l_final_myCol["headerFilter"] = "autocomplete";
				//l_final_myCol["headerFilterParams"] = {values: gAllObj["DatagovQualityRuleSystemList"], allowEmpty:true, listOnEmpty:true, freetext:true, clearable:false};
				//l_final_myCol["headerFilterFunc"] = function(headerValue, rowValue, rowData, filterParams){
				//										if(gAllObj["DatagovQualityRuleSystemList"][rowValue]){
				//											//return gAllObj["DatagovQualityRuleSystemList"][rowValue].toLowerCase().includes(headerValue.toLowerCase().trim());
				//											return rowValue.toLowerCase().includes(headerValue.toLowerCase().trim());
				//										}
				//									}
				//TuanBA~AddDataQualityScreenFunction~20260224~BEGIN
				
				//l_final_myCol["formatter"] = function(cell) {
				//				const row    = cell.getRow();
				//				const data   = row.getData();
				//				const system = data["3"] || "";
				//				const tbl    = data["4"]    || "";
				//
				//				let select;
				//
				//				select = buildSelect(gAllObj["DatagovQualityRuleSystemList"], system, "Chọn Hệ thống…", false);
				//				select.addEventListener("change", () => {
				//					row.update({ "3": select.value, "4": "", "6": "", "7": "", "8": "" });
				//					// Value was modified - check the checkbox
				//					const rowElement = row.getElement();
				//					const checkbox = rowElement.querySelector('input[type="checkbox"]');
				//					if (checkbox && !checkbox.checked) {
				//						checkbox.checked = true;
				//						checkbox.dispatchEvent(new Event('change', { bubbles: true }));
				//					}
				//					gTable.redraw(true);
				//				});
				//				
				//				return select;
				//			};
				l_final_myCol["formatter"] = cell => dropdownFormatter(cell, 1);			
				l_final_myCol["editor"] = false;
				//TuanBA~AddDataQualityScreenFunction~20260224~END
			}
			
			//TableList
			if (datagovDataQualityTableField.includes(gAllArr["DefTableFields"]["MainTable"][i - 1])) {
				//l_final_myCol["headerFilter"] = "autocomplete";
				//l_final_myCol["headerFilterParams"] = {values: gAllObj["DatagovQualityRuleTableList"], allowEmpty:true, listOnEmpty:true, freetext:true, clearable:false};
				//l_final_myCol["headerFilterFunc"] = function(headerValue, rowValue, rowData, filterParams){
				//										if(gAllObj["DatagovQualityRuleTableList"][rowValue]){
				//											//return gAllObj["DatagovQualityRuleTableList"][rowValue].toLowerCase().includes(headerValue.toLowerCase().trim());
				//											return rowValue.toLowerCase().includes(headerValue.toLowerCase().trim());
				//										}
				//									}
				//TuanBA~AddDataQualityScreenFunction~20260224~BEGIN
				//l_final_myCol["formatter"] = function(cell) {
				//				const row    = cell.getRow();
				//				const data   = row.getData();
				//				const system = data["3"] || "";
				//				const tbl    = data["4"]    || "";
				//
				//				let select;
				//
				//				select = buildSelect(gAllObj["DatagovQualityRuleTableList"](system).sort((a, b) => a.localeCompare(b)), tbl, "Chọn Bảng…", !system);
				//				select.addEventListener("change", () => {
				//					const newTbl = select.value;
				//					row.update({ "4": newTbl, "6": "", "7": gAllObj["DatagovQualityRuleTableDesc"](system, newTbl), "8": "" });
				//					// Value was modified - check the checkbox
				//					const rowElement = row.getElement();
				//					const checkbox = rowElement.querySelector('input[type="checkbox"]');
				//					if (checkbox && !checkbox.checked) {
				//						checkbox.checked = true;
				//						checkbox.dispatchEvent(new Event('change', { bubbles: true }));
				//					}
				//					gTable.redraw(true);
				//				});
				//				
				//				return select;
				//			};
				l_final_myCol["formatter"] = cell => dropdownFormatter(cell, 2);				
				l_final_myCol["editor"] = false;
				//TuanBA~AddDataQualityScreenFunction~20260224~END
			}
			
			//TableDescList
			//if (datagovDataQualityTableDescField.includes(gAllArr["DefTableFields"]["MainTable"][i - 1])) {
			//	l_final_myCol["headerFilter"] = "autocomplete";
			//	l_final_myCol["headerFilterParams"] = {values: gAllObj["DatagovQualityRuleTableDescList"], allowEmpty:true, listOnEmpty:true, freetext:true, clearable:false};
			//	l_final_myCol["headerFilterFunc"] = function(headerValue, rowValue, rowData, filterParams){
			//											if(gAllObj["DatagovQualityRuleTableDescList"][rowValue]){
			//												//return gAllObj["DatagovQualityRuleTableDescList"][rowValue].toLowerCase().includes(headerValue.toLowerCase().trim());
			//												return rowValue.toLowerCase().includes(headerValue.toLowerCase().trim());
			//											}
			//										}
			//}
			
			//ColumnList
			if (datagovDataQualityColumnField.includes(gAllArr["DefTableFields"]["MainTable"][i - 1])) {
				//l_final_myCol["headerFilter"] = "autocomplete";
				//l_final_myCol["headerFilterParams"] = {values: gAllObj["DatagovQualityRuleColumnList"], allowEmpty:true, listOnEmpty:true, freetext:true, clearable:false};
				//l_final_myCol["headerFilterFunc"] = function(headerValue, rowValue, rowData, filterParams){
				//										if(gAllObj["DatagovQualityRuleColumnList"][rowValue]){
				//											//return gAllObj["DatagovQualityRuleColumnList"][rowValue].toLowerCase().includes(headerValue.toLowerCase().trim());
				//											return rowValue.toLowerCase().includes(headerValue.toLowerCase().trim());
				//										}
				//									}
				//TuanBA~AddDataQualityScreenFunction~20260224~BEGIN
				//l_final_myCol["formatter"] = function(cell) {
				//				const row    = cell.getRow();
				//				const data   = row.getData();
				//				const system = data["3"] || "";
				//				const tbl    = data["4"]    || "";
				//
				//				let select;
				//
				//				select = buildSelect(gAllObj["DatagovQualityRuleColumnList"](system, tbl).sort((a, b) => a.localeCompare(b)), data["6"] || "", "Chọn Trường…", !tbl);
				//				select.addEventListener("change", () => {
				//					const newCol = select.value;
				//					row.update({ "6": newCol, "8": gAllObj["DatagovQualityRuleColumnDesc"](system, tbl, newCol) });
				//					// Value was modified - check the checkbox
				//					const rowElement = row.getElement();
				//					const checkbox = rowElement.querySelector('input[type="checkbox"]');
				//					if (checkbox && !checkbox.checked) {
				//						checkbox.checked = true;
				//						checkbox.dispatchEvent(new Event('change', { bubbles: true }));
				//					}
				//				});
				//				
				//				return select;
				//			};
				l_final_myCol["formatter"] = cell => dropdownFormatter(cell, 3);			
				l_final_myCol["editor"] = false;
				//TuanBA~AddDataQualityScreenFunction~20260224~END
			}
			
			//ColumnDescList
			//if (datagovDataQualityColumnDescField.includes(gAllArr["DefTableFields"]["MainTable"][i - 1])) {
			//	l_final_myCol["headerFilter"] = "autocomplete";
			//	l_final_myCol["headerFilterParams"] = {values: gAllObj["DatagovQualityRuleColumnDescList"], allowEmpty:true, listOnEmpty:true, freetext:true, clearable:false};
			//	l_final_myCol["headerFilterFunc"] = function(headerValue, rowValue, rowData, filterParams){
			//											if(gAllObj["DatagovQualityRuleColumnDescList"][rowValue]){
			//												//return gAllObj["DatagovQualityRuleColumnDescList"][rowValue].toLowerCase().includes(headerValue.toLowerCase().trim());
			//												return rowValue.toLowerCase().includes(headerValue.toLowerCase().trim());
			//											}
			//										}
			//}
			
			//DQDimensionList
			if (datagovDataQualityDQDimensionField.includes(gAllArr["DefTableFields"]["MainTable"][i - 1])) {
				l_final_myCol["headerFilter"] = "autocomplete";
				l_final_myCol["headerFilterParams"] = {values: gAllObj["DatagovQualityRuleDimensionList"], allowEmpty:true, listOnEmpty:true, freetext:true, clearable:false};
				l_final_myCol["headerFilterFunc"] = function(headerValue, rowValue, rowData, filterParams){
														if(gAllObj["DatagovQualityRuleDimensionList"][rowValue]){
															//return gAllObj["DatagovQualityRuleDimensionList"][rowValue].toLowerCase().includes(headerValue.toLowerCase().trim());
															return rowValue.toLowerCase().includes(headerValue.toLowerCase().trim());
														}
													}
			}
			
			//DepartmentList
			if (datagovDataQualityDepartmentField.includes(gAllArr["DefTableFields"]["MainTable"][i - 1])) {
				l_final_myCol["headerFilter"] = "autocomplete";
				l_final_myCol["headerFilterParams"] = {values: gAllObj["DatagovQualityRuleDepartmentList"], allowEmpty:true, listOnEmpty:true, freetext:true, clearable:false};
				l_final_myCol["headerFilterFunc"] = function(headerValue, rowValue, rowData, filterParams){
														if(gAllObj["DatagovQualityRuleDepartmentList"][rowValue]){
															//return gAllObj["DatagovQualityRuleDepartmentList"][rowValue].toLowerCase().includes(headerValue.toLowerCase().trim());
															return rowValue.toLowerCase().includes(headerValue.toLowerCase().trim());
														}
													}
			}
		}	
		//TuanBA3~VNPT~GetAdditionalInfoForDataQuality~20260212~END
		
		//TuanBA~VNPT~GetAdditionalInfoForDatagovScreen~20251101~BEGIN
		if (datagovScreen.includes(gAllObj["CurrentMeta"]["MyMenu"])) {
			//getStaffList
			if (datagovBusinessStewardField.includes(gAllArr["DefTableFields"]["MainTable"][i - 1])) {
				l_final_myCol["headerFilter"] = "autocomplete";
				l_final_myCol["headerFilterParams"] = {values: gAllObj["DatagovStaffBusinessStewardList"], allowEmpty:true, listOnEmpty:true, freetext:true, clearable:false};
				l_final_myCol["headerFilterFunc"] = function(headerValue, rowValue, rowData, filterParams){
														if(gAllObj["DatagovStaffBusinessStewardList"][rowValue]){
															//return gAllObj["DatagovStaffBusinessStewardList"][rowValue].toLowerCase().includes(headerValue.toLowerCase().trim());
															return rowValue.toLowerCase().includes(headerValue.toLowerCase().trim());
														}
													}
			}
			
			//getDepartmentList
			if (datagovDepartmentField.includes(gAllArr["DefTableFields"]["MainTable"][i - 1])) {
				l_final_myCol["headerFilter"] = "autocomplete";
				l_final_myCol["headerFilterParams"] = {values: gAllObj["DatagovDepartmentList"], allowEmpty:true, listOnEmpty:true, freetext:true, clearable:false};
				l_final_myCol["headerFilterFunc"] = function(headerValue, rowValue, rowData, filterParams){
														if(gAllObj["DatagovDepartmentList"][rowValue]){
															return rowValue.toLowerCase().includes(headerValue.toLowerCase().trim());
														}
													}
			}
			
			//getHierarchyList
			if (datagovBusinessField.includes(gAllArr["DefTableFields"]["MainTable"][i - 1])) {
				l_final_myCol["headerFilter"] = "autocomplete";
				l_final_myCol["headerFilterParams"] = {values: gAllObj["DatagovHierarchyBusinessList"], allowEmpty:true, listOnEmpty:true, freetext:true, clearable:false};
				l_final_myCol["headerFilterFunc"] = function(headerValue, rowValue, rowData, filterParams){
														if(gAllObj["DatagovHierarchyBusinessList"][rowValue]){
															return rowValue.toLowerCase().includes(headerValue.toLowerCase().trim());
														}
													};
				l_final_myCol['editor'] = false;
				l_final_myCol["cellClick"] = handleDomainClick;
			}
			if (datagovSectorField.includes(gAllArr["DefTableFields"]["MainTable"][i - 1])) {
				l_final_myCol["headerFilter"] = "autocomplete";
				l_final_myCol["headerFilterParams"] = {values: gAllObj["DatagovHierarchySectorList"], allowEmpty:true, listOnEmpty:true, freetext:true, clearable:false};
				l_final_myCol["headerFilterFunc"] = function(headerValue, rowValue, rowData, filterParams){
														if(gAllObj["DatagovHierarchySectorList"][rowValue]){
															return rowValue.toLowerCase().includes(headerValue.toLowerCase().trim());
														}
													};
				l_final_myCol['editor'] = false;
				l_final_myCol["cellClick"] = handleDomainClick;
			}
			if (datagovRegionField.includes(gAllArr["DefTableFields"]["MainTable"][i - 1])) {
				l_final_myCol["headerFilter"] = "autocomplete";
				l_final_myCol["headerFilterParams"] = {values: gAllObj["DatagovHierarchyRegionList"], allowEmpty:true, listOnEmpty:true, freetext:true, clearable:false};
				l_final_myCol["headerFilterFunc"] = function(headerValue, rowValue, rowData, filterParams){
														if(gAllObj["DatagovHierarchyRegionList"][rowValue]){
															return rowValue.toLowerCase().includes(headerValue.toLowerCase().trim());
														}
													};
				l_final_myCol['editor'] = false;
				l_final_myCol["cellClick"] = handleDomainClick;
			}
			
			//getBusinessGlossary
			//TuanBA~VNPT~ChangeToCommonMultiSelectHeaderFilter~20251212~BEGIN
			//if (datagovGlossaryRelatedField.includes(gAllArr["DefTableFields"]["MainTable"][i - 1])) {
			//	l_final_myCol["headerFilter"] = "list";
			//	l_final_myCol["headerFilterParams"] = {values: gAllObj["DatagovBusinessGlossaryList"], clearable:false, multiselect: true};
			//	l_final_myCol["headerFilterFunc"] = function(headerValue, rowValue, rowData, filterParams){
			//												//NoFilter
			//												if(headerValue.length == 0){
			//													return true;
			//												}
			//												
			//												//NullCell
			//												if(!rowValue){
			//													return false;
			//												}
			//												
			//												const rowValueSet = new Set(rowValue.split(","));													
			//												return headerValue.every(element => rowValueSet.has(element));
			//										}
			//}
			// if(l_final_myCol["headerFilterParams"]){
			// 	l_final_myCol["headerFilterParams"]["values"] = gAllObj["DatagovBusinessGlossaryList"];
			// }else{
			// 	l_final_myCol["headerFilterParams"] = {values: gAllObj["DatagovBusinessGlossaryList"], clearable:false, multiselect: true};
			// }
			//TuanBA~VNPT~ChangeToCommonMultiSelectHeaderFilter~20251212~END
		}
		//TuanBA~VNPT~GetAdditionalInfoForDatagovScreen~20251101~END
		
		//TuanBA3~VNPT~KeywordGroupFunctionGetCommonCode~20260115~BEGIN
		if (keywordGroupScreen.includes(gAllObj["CurrentMeta"]["MyMenu"])) {
			if (keywordGroupField.includes(gAllArr["DefTableFields"]["MainTable"][i - 1])) {
				l_final_myCol['editor'] = false;
				l_final_myCol["cellClick"] = handleDomainClick;
			}
		}
		//TuanBA3~VNPT~KeywordGroupFunctionGetCommonCode~20260115~END
		
		//TuanBA3~VNPT~GetAdditionalInfoForDataPermitScreen~20260203~BEGIN
		if (dataPermitRoleScreen.includes(gAllObj["CurrentMeta"]["MyMenu"])) {
			//getRoleList
			if (dataPermitRoleField.includes(gAllArr["DefTableFields"]["MainTable"][i - 1])) {
				l_final_myCol["headerFilter"] = "autocomplete";
				l_final_myCol["headerFilterParams"] = {values: gAllObj["DataPermitRoleList"], allowEmpty:true, listOnEmpty:true, freetext:true, clearable:false};
				l_final_myCol["headerFilterFunc"] = function(headerValue, rowValue, rowData, filterParams){
														if(gAllObj["DataPermitRoleList"][rowValue]){
															return rowValue.toLowerCase().includes(headerValue.toLowerCase().trim());
														}
													}				
			}
		}
		
		if (dataPermitTableScreen.includes(gAllObj["CurrentMeta"]["MyMenu"])) {
			//getTableList
			if (dataPermitTableField.includes(gAllArr["DefTableFields"]["MainTable"][i - 1])) {
				l_final_myCol["headerFilter"] = "autocomplete";
				l_final_myCol["headerFilterParams"] = {values: gAllObj["DataPermitTableList"], allowEmpty:true, listOnEmpty:true, freetext:true, clearable:false};
				l_final_myCol["headerFilterFunc"] = function(headerValue, rowValue, rowData, filterParams){
														if(gAllObj["DataPermitTableList"][rowValue]){
															return rowValue.toLowerCase().includes(headerValue.toLowerCase().trim());
														}
													}				
			}
		}
		
		if (dataPermitProtectLinkScreen.includes(gAllObj["CurrentMeta"]["MyMenu"])) {
			//getTableList
			if (dataPermitProtectLinkField.includes(gAllArr["DefTableFields"]["MainTable"][i - 1])) {
				l_final_myCol["headerFilter"] = "autocomplete";
				l_final_myCol["headerFilterParams"] = {values: gAllObj["DataPermitProtectLinkList"], allowEmpty:true, listOnEmpty:true, freetext:true, clearable:false};
				l_final_myCol["headerFilterFunc"] = function(headerValue, rowValue, rowData, filterParams){
														if(gAllObj["DataPermitProtectLinkList"][rowValue]){
															return rowValue.toLowerCase().includes(headerValue.toLowerCase().trim());
														}
													};
				l_final_myCol["editable"] = function(cell) {
					//Get index of PROTECTLINK field
					let rowMeta = gAllObj['UserPrivileges']['GetUserField']['TableFull'][gAllObj["CurrentMeta"]["MyView"]];
					let orgKey;
					for (const key in rowMeta) {
						const fieldName = rowMeta[key]["5"];
						
						if (fieldName == "PROTECTLINK") {
							orgKey = rowMeta[key]["4"] - 1;
						}
					  }
				//	const tempIndexObj = Object.keys(gTable.getColumnDefinitions()).map((key) => Number(gTable.getColumnDefinitions()[key]["field"]));
				//	const tempIndex = Object.keys(tempIndexObj).find(key => tempIndexObj[key] == orgKey);
                        // Only editable when type is "MAP"
                        var protectTypeValue = cell.getRow().getData()[orgKey];
                        return protectTypeValue === "MAP";
                    };
			}
		}
		//TuanBA3~VNPT~GetAdditionalInfoForDataPermitScreen~20260203~END

		//Sonvh ~ 20260514 ~ Header filter autocomplete cho AGENT_PARENT_CODE và DEPARTMENT_CODE
		if (agentParentCodeScreen.includes(gAllObj["CurrentMeta"]["MyMenu"])) {
			if (agentParentCodeField.includes(gAllArr["DefTableFields"]["MainTable"][i - 1])) {
				l_final_myCol["headerFilter"] = "autocomplete";
				l_final_myCol["headerFilterParams"] = {values: gAllObj["AgentParentCodeList"] || {}, allowEmpty:true, listOnEmpty:true, freetext:true, clearable:false};
				l_final_myCol["headerFilterFunc"] = function(headerValue, rowValue, rowData, filterParams){
					if(gAllObj["AgentParentCodeList"] && gAllObj["AgentParentCodeList"][rowValue]){
						return rowValue.toLowerCase().includes(headerValue.toLowerCase().trim());
					}
				};
			}
			if (agentDeptCodeField.includes(gAllArr["DefTableFields"]["MainTable"][i - 1])) {
				l_final_myCol["headerFilter"] = "autocomplete";
				l_final_myCol["headerFilterParams"] = {values: gAllObj["AgentDeptCodeAllList"] || {}, allowEmpty:true, listOnEmpty:true, freetext:true, clearable:false};
				l_final_myCol["headerFilterFunc"] = function(headerValue, rowValue, rowData, filterParams){
					if(gAllObj["AgentDeptCodeAllList"] && gAllObj["AgentDeptCodeAllList"][rowValue]){
						return rowValue.toLowerCase().includes(headerValue.toLowerCase().trim());
					}
				};
			}
		}
		//Sonvh ~ 20260514 ~ END
    
    }

    if((gAllObj["CurrentMeta"]["MyTable"] === "VWPAR_AUTO_VIEW_INSERT001" && gAllArr["DefTables"]["MainTable"][i]["title"] === "final sql singlestore") ||
        (gAllObj["CurrentMeta"]["MyTable"] === "VWPAR_AUTO_VIEW_INSERT001" && gAllArr["DefTables"]["MainTable"][i]["title"] === "final sql oracle"))
    {
      l_final_myCol = {
        ...l_final_myCol,
        cellClick: function(e, cell) {
            e.preventDefault();
            e.stopPropagation();

            const columnDef = cell.getColumn().getDefinition();
            const row = cell.getRow();
            const rowData = row.getData()

            const valueCond = rowData["3"] != null ? rowData["3"] : rowData["4"]
            const fieldQuery = columnDef.title === "final sql singlestore" ? 'FINAL_SQL_SINGLESTORE' : 'FINAL_SQL_ORACLE'
            
            const target = e.target;
            if (target.closest(".icon-book-query")) {      
                fnSendSQLQuery(fieldQuery, valueCond);
            }
        },
        editor: false
      }
    }

    l_final_cols.push(l_final_myCol);
  //   l_final_cols.forEach(function(col) {
  //     if (col.headerFilter) {
  //       col.headerFilterFunc = function(headerValue, rowValue, rowData, filterParams) {
  //         if (rowValue == null || headerValue == null) return false;
  //         return rowValue.toString().trim().toLowerCase().includes(headerValue.trim().toLowerCase());
  //      };
  //     }
  // });
  
    //fnSysLog("xpUp-------------l_final_cols1 " + JSON.stringify(l_final_cols));
  }
  //fnSysLog("before Tabulator...");
  
	//TuanBA~VNPT~ReadOnlyAndHideColumnBasedOnParameter~20251031~ReadOnlySelectValue~BEGIN
	for (var l_cols of l_final_cols) {
		if (l_cols['editor'] === false && l_cols['editable'] !== false && l_cols['editorParams']) {
			l_cols['formatter'] = fnCommonFormatter;
		}
	}
    //TuanBA~VNPT~ReadOnlyAndHideColumnBasedOnParameter~20251031~ReadOnlySelectValue~BEGIN
  
	// // Lấy phần tử select box
	// let options = document.getElementById("filter-field");

	// // Xóa nội dung cũ để tránh lặp
	// options.innerHTML = "";

	// if (Array.isArray(l_final_cols) && l_final_cols.length > 0) {
	// 	// Lấy các giá trị "title" từ mảng l_final_cols
	// 	l_final_cols.forEach(item => {
	// 		if (item.title && typeof item.title === "string" && item.title.trim() !== "") {  // Kiểm tra xem title có hợp lệ không
	// 			let option = document.createElement("option");
	// 			option.text = item.title;  // Gán title làm nội dung hiển thị
	// 			option.value = item.title.toLowerCase().replace(/\s+/g, "_");  // Gán giá trị option sau khi thay dấu cách bằng dấu gạch dưới
	// 			options.add(option);  // Thêm option vào select
	// 		}
	// 	});
	// } else {
	// 	console.warn("l_final_cols không phải là mảng hợp lệ hoặc rỗng");
	// }

	// let typeEl = document.getElementById("filter-type");
	// let valueEl = document.getElementById("filter-value");

	// //Custom filter example
	// function customFilter(data) {
	// 	return data.car && data.rating < 3;
	// }

	// function updateFilter() {
	// 	var fieldE2 = document.getElementById("filter-field");
	// 	var typeEl = document.getElementById("filter-type");
	// 	var valueEl = document.getElementById("filter-value");

	// 	//options.value = "";
	// 	//typeEl.value = "=";
	// 	//valueEl.value = "";
	// 	// gTable.clearFilter();
	// 	// Kiểm tra nếu các phần tử tồn tại trước khi truy cập thuộc tính
	// 	if (!fieldE2 || !typeEl || !valueEl) {
	// 		console.error("Lỗi: Một trong các phần tử fieldE2, typeEl hoặc valueEl không tồn tại.");
	// 		return;
	// 	}

	// 	if (fieldE2.selectedIndex === -1 || typeEl.selectedIndex === -1) {
	// 		console.error("Lỗi: Không có option nào được chọn.");
	// 		return;
	// 	}

	// 	// Lấy giá trị tên trường cần lọc từ fieldE2
	// 	console.error("truong nhap vao1", fieldE2);
	// 	console.error("truong nhap vao2", fieldE2.options[fieldE2.selectedIndex].value);
	// 	var filterField = fieldE2.options[fieldE2.selectedIndex].text;
	// 	var typeVal = typeEl.options[typeEl.selectedIndex].value;

	// 	// Tạo đối tượng để map các tên cột với index
	// 	var columnMap = {};
	// 	gAllArr["DefTables"]["MainTable"].forEach((col, index) => {
	// 		columnMap[col.title] = index; // Map tên cột với index

	// 	});

	// 	// In ra columnMap và giá trị filterField để kiểm tra
	// 	console.log("columnMap:", columnMap);
	// 	console.log("Giá trị filterField:", filterField);

	// 	// Lấy index của cột từ tên trường (filterField)
	// 	var columnIndex = columnMap[filterField];
	// 	console.error("columnMap[filterField] " + columnMap[filterField]);
	// 	if (columnIndex === undefined) {
	// 		console.error("Lỗi: Không tìm thấy index cho trường " + filterField);
	// 		return;
	// 	}

	// 	// Tạo filter function nếu chọn lọc theo function
	// 	var filter = filterField == "function" ? customFilter : filterField;

	// 	if (filterField === "function") {
	// 		typeEl.disabled = true;
	// 		valueEl.disabled = true;
	// 	} else {
	// 		typeEl.disabled = false;
	// 		valueEl.disabled = false;
	// 	}

	// 	// Kiểm tra nếu filterVal tồn tại và áp dụng filter
	// 	if (filterField) {
	// 		gTable.setFilter(columnIndex, typeVal, valueEl.value);  // Tránh lỗi nếu valueEl.value undefined
	// 	}



	// }
	// //Update filters on value change
	// document.getElementById("filter-field").addEventListener("change", updateFilter);
	// document.getElementById("filter-type").addEventListener("change", updateFilter);
	// document.getElementById("filter-value").addEventListener("keyup", updateFilter);
	// // Xóa bộ lọc khi nhấn nút "Clear Filters"
	// document.getElementById("filter-clear").addEventListener("click", function () {
	// 	options.value = "";
	// 	typeEl.value = "=";
	// 	valueEl.value = "";
	// 	gTable.clearFilter();
	// });
	// function trimOnlyFilter(headerValue, rowValue) {
	// 	//if (!rowValue) return false;
	// 	if (!rowValue || typeof rowValue !== "string") {
	// 		if (typeof rowValue === "function") return false; // tránh lỗi
	// 		rowValue = rowValue?.toString?.() || "";
	// 	}

	// 	// Trim đầu và cuối, giữ nguyên dấu cách ở giữa
	// 	const cleanedRow = rowValue.toString().trim().toLowerCase();
	// 	const cleanedInput = headerValue.toString().trim().toLowerCase();

	// 	return cleanedRow.includes(cleanedInput);
	// }
	// // Gán hàm filter vào các cột có headerFilter
	// l_final_cols2 = l_final_cols.map(col => {
	// 	if (col.headerFilter) {
	// 		return {
	// 			...col,
	// 			headerFilterFunc: trimOnlyFilter
	// 		};
	// 	}
	// 	return col;
	// });
	// //console.log(l_final_cols);
  
// l_final_cols.forEach(function(col) {
//     if (col.headerFilter) {
//         col.headerFilterFunc = function(headerValue, rowValue, rowData, filterParams) {
//             if (rowValue == null) return false;
//             return rowValue.toString().trim().toLowerCase().includes(headerValue.trim().toLowerCase());
//         }
//     }
// });
	//TuanBA~VNPT~FixReinitializingTableWithoutDestroying~20251017~BEGIN
  console.log(l_final_cols)
	if(gTable)gTable.destroy();
	//TuanBA~VNPT~FixReinitializingTableWithoutDestroying~20251017~END
  gTable = new Tabulator("#divTableList001", {
    //selectable:true,
    layout: "fitDataFill", // fitData
    placeholder: "No Data Available",
    height: "600px",
    virtualDom: true,
    pagination: "local",
    paginationSize: 20,
    paginationSizeSelector: [3, 6, 8, 20, 50, 100, 500, 1000],
    movableColumns: true,
    paginationCounter: "rows",
    //history:true,
    columns: l_final_cols,
    data: gAllArr["DataTables"]["MainTable"],
    columnDefaults: {
      tooltip: true,
      maxWidth: 600,
    },
	//TuanBA~VNPT~ValidateMandatory~20251017~BEGIN
	validationMode : "highlight"
	//TuanBA~VNPT~ValidateMandatory~20251017~END	
  });
  //~NGUYENLT ADD EVENT CELL EDITED TO SELECT ROW
	initWithTabulatorEvents(gTable);
	//~NGUYENLT END EDIT CELL EDITED TO SELECT ROW
  
  //TuanBA~VNPT~HighlightFilteringText~20251009~BEGIN
  gTable.on("dataFiltered", function(filters, rows) {setTimeout(function(){	  	
		//TuanBA~VNPT~AddMultiSelect~20251112~END
		//Sort filter values when header filter changes
		filters.forEach(function(filter) {
			if (Array.isArray(filter.value) && filter.value.length > 0) {
				//Sort values 
				filter.value.sort();
			}
		});
		//TuanBA~VNPT~AddMultiSelect~20251112~END
	
	  if(gTable.getData("active").length >0){		  
		  gTable.redraw(true);
		  if(!gAllObj["TableFilter"]){
			  if(gTable.getHeaderFilters().length>0){
				if (gTable.getHeaderFilters()[0].field > 7){
					gTable.scrollToColumn(gTable.getHeaderFilters()[0].field-5);
				}else{
					gTable.scrollToColumn(1,"right");
				}
			  }
		  }else{
			  const newFilter = getDifference(gAllObj["TableFilter"], gTable.getHeaderFilters(), "value");
			  if(newFilter.length>0){
				if (newFilter[0].field > 7){
					gTable.scrollToColumn(newFilter[0].field-5);
				}else{
					gTable.scrollToColumn(1,"right");
				}
			  }
		  }		  
		  gAllObj["TableFilter"] = gTable.getHeaderFilters();
		  }
		}
		,100);
	  });
  //TuanBA~VNPT~HighlightFilteringText~20251009~END
  
	//TuanBA~VNPT~20250106~ExpandScrollbarWhenHovering~BEGIN
    // Add scrollbar expansion on hover detection
    gTable.on("tableBuilt", function() {
        const tableHolder = document.querySelector("#divTableList001 .tabulator-tableholder");
           
        if (tableHolder) {
            const scrollbarWidth = 30; // Approximate scrollbar detection zone
            let expandTimeout;
            
            tableHolder.addEventListener('mousemove', function(e) {
                const rect = tableHolder.getBoundingClientRect();
                const distanceFromRight = rect.right - e.clientX;
                const distanceFromBottom = rect.bottom - e.clientY;
                
                // Check if mouse is near scrollbar area
                const nearVerticalScrollbar = distanceFromRight <= scrollbarWidth && distanceFromRight >= 0;
                const nearHorizontalScrollbar = distanceFromBottom <= scrollbarWidth && distanceFromBottom >= 0;
                
                if (nearVerticalScrollbar || nearHorizontalScrollbar) {
                    clearTimeout(expandTimeout);
                    tableHolder.classList.add('scrollbar-hover');
                } else {
                    // Add small delay before shrinking
                    clearTimeout(expandTimeout);
                    expandTimeout = setTimeout(() => {
                        tableHolder.classList.remove('scrollbar-hover');
                    }, 100);
                }
            });
               
            tableHolder.addEventListener('mouseleave', function() {
            clearTimeout(expandTimeout);
			expandTimeout = setTimeout(() => {
				tableHolder.classList.remove('scrollbar-hover');
			}, 100);
            });
        }
    });
	//TuanBA~VNPT~20250106~ExpandScrollbarWhenHovering~END
	
	//TuanBA~AddDataQualityScreenFunction~20260224~BEGIN
	// Re-render dependent cells when data changes
	//gTable.on("dataChanged", function() {
	//	const datagovDQScreen = 	["DQrules"];
	//	if (datagovDQScreen.includes(gAllObj["CurrentMeta"]["MyMenu"])) {
	//		gTable.redraw(true);
	//	}
	//});
	//TuanBA~AddDataQualityScreenFunction~20260224~END
	
  // Xóa tất cả bộ lọc trước khi hiển thị màn hình
  // options.value = "";
  // valueEl.value = "";
  //TuanBA3~20221216~Enable/DisableButtonsBasedOnRolePrivileges~BEGIN
  //fnSysLog('l_CurrentMenu:' + gAllObj["CurrentMeta"]["MyMenu"]);
  //fnSysLog('l_CurrentMenuPrivileges:' + JSON.stringify(gAllObj["UserPrivileges"]["GetRolePrivileges"][gAllObj["CurrentMeta"]["MyMenu"]]));
  fnGroupButtonHandle(
    gAllObj["UserPrivileges"]["GetRolePrivileges"][
      gAllObj["CurrentMeta"]["MyMenu"]
    ]
  );
  //TuanBA3~20221216~Enable/DisableButtonsBasedOnRolePrivileges~END

  fnSysLog("after Tabulator...");
  $("#chkGenRule").checkToggler({
    labelOn: "Chạy Rule",
    labelOff: "Không Chạy Rule",
  });
  $("#chkAuthInput").checkToggler({
    labelOn: "Duyệt",
    labelOff: "Nhập Liệu",
  });
  fnSysLog("END...");
}

//TuanBA~VNPT~HighlightFilteringText~20251009~BEGIN
function getDifference(array1, array2, key) {
  const diff1 = array1.filter(obj1 => !array2.some(obj2 => obj1[key] === obj2[key]));
  const diff2 = array2.filter(obj2 => !array1.some(obj1 => obj2[key] === obj1[key]));
  return [...diff1, ...diff2];
}
//TuanBA~VNPT~HighlightFilteringText~20251009~END

// NGUYENLT~PII add function initWithTabulatorEvents
function initWithTabulatorEvents(table) {
    // If you have access to the Tabulator instance, you can use its events
    const originalValues = new Map();
    
    // Store original data
    table.on("dataLoaded", function() {
        const data = table.getData();
        data.forEach((row, index) => {
            Object.keys(row).forEach(field => {
                originalValues.set(`${index}-${field}`, row[field]);
            });
        });
    });
    
    // Handle cell edits
    table.on("cellEdited", function(cell) {
        const row = cell.getRow();
        const field = cell.getField();
        const newValue = cell.getValue();
        const rowIndex = row.getPosition();
        
        const originalValue = originalValues.get(`${rowIndex}-${field}`);
        
        if (newValue !== originalValue) {
            // Value was modified - check the checkbox
            const rowElement = row.getElement();
            const checkbox = rowElement.querySelector('input[type="checkbox"]');
            if (checkbox && !checkbox.checked) {
                checkbox.checked = true;
                checkbox.dispatchEvent(new Event('change', { bubbles: true }));
            }
        }
    });

	
	// table.on("rowSelected", function(row){
	// 	table.moveRow(row, table.getRows()[0], true);
	// });
}
// NGUYENLT~PII end


//updatexp
function hideEditorErrorMessage() {
  const errorDiv = document.getElementById("Editor_errorMessage");
  if (errorDiv) {
    errorDiv.style.display = "none";
  }
}

function fnShowTabulator(data) {
  //fnSysLog('0000000000000');
  const l_Json = JSON.stringify(data);

  //fnSysLog('19/11.xp ------------- l_Json: ' + l_Json);

  const convert_json = JSON.parse(l_Json);

  let vFieldList = convert_json.Data[0].FieldList;

  let executedTime = convert_json.Data[0].ExecutedTime;
  const infoDiv = document.getElementById("Editor_time");
  infoDiv.textContent = "Executed time: " + executedTime/1000 + " Seconds";
  infoDiv.style.display = "block";
  const vTransformData = vFieldList.map((item, index) => ({
    title: item.FieldName,
    field: index.toString(),
    headerFilter: "input",
  }));

  //fnSysLog('111111111111');
  let vData = convert_json.Data[0].Data;
  //fnSysLog('222222222');
  //fnSysLog('18/11.xp ------------- vTransformData: ' + JSON.stringify(vTransformData));
  //fnSysLog('18/11.xp ------------- vData: ' + JSON.stringify(vData));

  //update 0204
  l_ErrMsg = data.Data[0];
  if (l_ErrMsg && "msgErrSS" in l_ErrMsg) {
    const msgErrSS = data.Data[0]?.msgErrSS;
    let sqlTextF = msgErrSS.replace("limit 1000", " ");
    const tableDiv = document.getElementById("divTableList002");
    const errorDiv = document.getElementById("Editor_errorMessage");
    tableDiv.style.display = "none";
    errorDiv.textContent = "Faill: " + sqlTextF;
    errorDiv.style.display = "block";
    infoDiv.style.display = "none";
  } else {
	//TuanBA~VNPT~FixReinitializingTableWithoutDestroying~20251017~BEGIN
	if(gTableIDE)gTableIDE.destroy();
	//TuanBA~VNPT~FixReinitializingTableWithoutDestroying~20251017~END
    gTableIDE = new Tabulator("#divTableList002", {
      //selectable:true,
      //layout: "fitData",
	  layout: "fitDataFill",
      placeholder: "No Data Available",

      pagination: "local",
      paginationSize: 20,
      paginationSizeSelector: [3, 6, 8, 20, 50, 100, 1000],
      movableColumns: true,
      paginationCounter: "rows",
      history: true,
      columns: vTransformData,

      data: vData,
      columnDefaults: {
        tooltip: true,
        maxWidth: 300,
      },
      validationMode: "highlight",
    });
    hideEditorErrorMessage();

    // gTableIDEAll = new Tabulator
    // (
    //     "#divTableList003",
    //     {
    //     	//selectable:true,
    // 		layout:"fitData",
    // 		placeholder:"No Data Available",

    //         pagination:"local",
    //         paginationSize:20,
    // 		paginationSizeSelector:[3, 6, 8, 20,50,100,500,1000],
    // 		movableColumns:true,
    // 		paginationCounter:"rows",
    //         history:true,
    //         columns:vTransformData,
    //         data:vData,
    // 		columnDefaults:{
    // 			tooltip:true,
    // 			maxWidth:300,
    // 		},
    // 		validationMode: "highlight"
    //     }
    // );
  }
}

//TuanBA~VNPT~AddTimeStampDisplay~20251013~BEGIN
var convertTimeStamp = function (cell, formatterParams, onRendered) {
	const options = { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' };
	// const today = (new Date()).toLocaleDateString('es-ES', options);
	cellValue = cell.getValue();
	// var localDate = new Date(cellValue);
	if (cellValue) {
		var localDate = new Date(cellValue).toLocaleString('es-ES', options);
		return localDate = localDate.replace(/,/g, '');
	}
	return cellValue;
}

function customTimestampHeaderFilter(headerValue, rowValue, rowData, filterParams){
	const options1 = { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' };
	if(rowValue){
		var localDt = new Date(rowValue).toLocaleString('es-ES', options1);
		var finallocalDt = localDt.replace(/,/g, '');

		if(finallocalDt.indexOf(headerValue) != -1){
			return true;
		}
	}
}
//TuanBA~VNPT~AddTimeStampDisplay~20251013~END
//TuanBA~VNPT~AddDateEditor~20251013~BEGIN
var convertDate = function (cell, formatterParams, onRendered) {
	const options = { year: 'numeric', month: '2-digit', day: '2-digit' };
	// const today = (new Date()).toLocaleDateString('es-ES', options);
	cellValue = cell.getValue();
	// var localDate = new Date(cellValue);
	if (cellValue) {
		var localDate = new Date(cellValue).toLocaleString('es-ES', options);
		return localDate = localDate.replace(/,/g, '');
	}
	return cellValue;
}

function customDateHeaderFilter(headerValue, rowValue, rowData, filterParams){
	//headerValue - the value of the header filter element
	//rowValue - the value of the column in this row
	//rowData - the data for the row being filtered
	//filterParams - params object passed to the headerFilterFuncParams property
	if(rowValue){
		var dateMomentObj = moment(rowValue, "YYYY-MM-DD");
		var dateObj = dateMomentObj.toDate();
		var finalDt = moment(dateObj).format("DD/MM/YYYY");
		if(finalDt.indexOf(headerValue) != -1){
			return true;
		}
	}
  }
//TuanBA~VNPT~AddDateEditor~20251013~END

function fnReportTableDisplay(l_report) {
  $("#divAllDialogs").hide();
  $("#divFileUpload001").hide();
  $("#inputHide").hide();
  $("#divTab2SingleTab").hide();

  l_report = gAllObj["ReportMeta"]["Current"]["ReportCode"];
  l_Data = gAllObj["ReportData"][l_report]["DataArray"];
  l_objCurrentOrgData = gAllObj["ReportData"]["Current"]["OrgData"];
  if (l_objCurrentOrgData.hasOwnProperty("REPORTONLY_LIST")) {
    l_DataTree = gAllObj["ReportData"][l_report]["ReportTree"];
  } else {
    l_DataTree = [gAllObj["ReportData"][l_report]["ReportTree"]];
  }

  l_Columns = gAllObj["ReportMeta"][l_report]["ColumnArray"];
  //l_Columns=gTemplFormatter;

  fnSysLog("l_Columns:" + JSON.stringify(l_Columns));
  fnSysLog("l_Data:" + JSON.stringify(l_Data));
  fnSysLog("l_DataTree:" + JSON.stringify(l_DataTree));
	//TuanBA~VNPT~FixReinitializingTableWithoutDestroying~20251017~BEGIN
	if(gTable)gTable.destroy();
	//TuanBA~VNPT~FixReinitializingTableWithoutDestroying~20251017~END
  gTable = new Tabulator("#divReportList001", {
    //selectable:true,
    rowFormatter: fnCommonRowFormatter,
    layout: "fitData",
    pagination: "local",
    paginationSize: 1000,
    movableColumns: true,
    resizableColumns: true,
    columns: l_Columns,
    data: l_DataTree,
    dataTree: true,
    dataTreeStartExpanded: true,
  });
	//TuanBA~VNPT~FixReinitializingTableWithoutDestroying~20251017~BEGIN
	if(gTableDetail)gTableDetail.destroy();
	//TuanBA~VNPT~FixReinitializingTableWithoutDestroying~20251017~END
  gTableDetail = new Tabulator("#divReportForm001", {
    //selectable:true,
    layout: "fitData",
    pagination: "local",
    paginationSize: 500,
    movableColumns: true,
    columns: l_Columns,
    data: l_DataTree,
  });
}

function fnAllTable2Form(pMeta, pData, pDiv) {
  var l_html_str = " ";
  for (i = 1; i < pMeta.length; i++) {
    l_ColIdx = pMeta[i].field;
    l_ColDesc = pMeta[i].title;
    l_ColumnName = "txtColGen_" + l_ColIdx;
    l_value = "";
    l_Required = "";
    l_type = "text";
    l_hiddenlbl = "";
    l_edit = "";
    l_ClsRequired = "myUnRequired";
    if (l_ColIdx == "0") {
      l_type = "hidden";
      l_hiddenlbl = "hidden";
    } else {
      l_type = "text";
      l_hiddenlbl = "";
    }
    if (pMeta[i].hasOwnProperty("validator")) {
		//TuanBA~VNPT~ReadOnlyAndHideColumnBasedOnParameter~20251031~BEGIN
		// l_ClsRequired = "myRequired";
		// // HIEULD~LBL~20231601~BEGIN
		// l_Required = "";
		// // l_Required=" (*)";
		// // HIEULD~LBL~20231601~END
		if(pMeta[i]["validator"] == 'required'){
			l_ClsRequired = "myRequired";
			l_Required = "required";
		}
		//TuanBA~VNPT~ReadOnlyAndHideColumnBasedOnParameter~20251031~END
    }
    if (pData.hasOwnProperty(l_ColIdx)) {
      l_value = pData[l_ColIdx];
    }
    if (pMeta[i].hasOwnProperty("editor")) {
		//TuanBA~VNPT~ReadOnlyAndHideColumnBasedOnParameter~20251031~BEGIN
		// l_edit = "";
		if (readonlyCol.includes(gAllArr['DefTableFields']['MainTable'][i-1])) {
			l_edit = "disabled";
		} else {
			l_edit = "";
		}
		//TuanBA~VNPT~ReadOnlyAndHideColumnBasedOnParameter~20251031~END	
    } else {
      l_edit = "disabled";
    }

    if (l_value == "null" || l_value == null) {
      l_value = "";
    }
    l_html_str += "\n";
    // HIEULD-20231201-VALIDATE NOTIFY- BEGIN
    // l_html_str+=' <div class="field '+l_ClsRequired+' "> '+'\n'+
    // '    <label '+l_hiddenlbl+' >'+l_ColDesc+l_Required+'</label> '+'\n'+
    // '    <input '+l_edit+' id="'+l_ColumnName+'" type="'+l_type+'" class=" txtFormField " placeholder="'+l_ColDesc+'" value="'+l_value+'" required=""> '+'\n'+
    // ' </div> ';
    l_html_str +=
      ' <div class="field ' +
      l_ClsRequired +
      ' "> ' +
      "\n" +
      '    <label id="lbl_' +
      l_ColumnName +
      '" class="required" ' +
      l_hiddenlbl +
      " >" +
      l_ColDesc +
      l_Required +
      "</label> " +
      "\n" +
      "    <input " +
      l_edit +
      ' id="' +
      l_ColumnName +
      '" type="' +
      l_type +
      '" class=" txtFormField " placeholder="' +
      l_ColDesc +
      '" value="' +
      l_value +
      '" required=""> ' +
      "\n" +
      '    <small id="' +
      "required_" +
      l_ColumnName +
      '" class="requiredTxt"></small> ' +
      "\n" +
      " </div> ";
    // HIEULD-20231201-VALIDATE NOTIFY- BEGIN
  }
  $("#" + pDiv).html(l_html_str);
}
function fnConvLovJson2Array(pMeta) {
  l_Array = [];
  l_Json = pMeta["values"];
  for (var l_key in l_Json) {
    l_temp = {
      value: l_key,
      label: l_key + " - " + l_Json[l_key],
      desc: l_key + " - " + l_Json[l_key],
    };
    l_Array.push(l_temp);
  }
  return l_Array;
}
function fnTable2Form(pMeta, pData) {
  fnSysLog("pMeta=" + JSON.stringify(pMeta));
  var l_html_str = " ";
  
	//TuanBA~VNPT~ReadOnlyAndHideColumnBasedOnParameter~20251031~BEGIN
	let currentTableMeta = gAllObj['UserPrivileges']['GetUserField']['TableFull'][gAllObj['CurrentMeta']['MyTable']];
	let hiddenCol = Object.keys(currentTableMeta).map((key) => currentTableMeta[key]).filter(el => el["17"] === "Y").map(item => item["5"]);
	let readonlyCol = Object.keys(currentTableMeta).map((key) => currentTableMeta[key]).filter(el => el["27"] === "Y").map(item => item["5"]);
	//TuanBA~VNPT~ReadOnlyAndHideColumnBasedOnParameter~20251031~END	
  
  for (i = 1; i < pMeta.length; i++) {
    l_ColIdx = pMeta[i].field;
    l_ColDesc = pMeta[i].title;
    l_ColumnName = "txtColGen_" + l_ColIdx;
    l_value = "";
    l_Required = "";
    l_type = "text";
    l_hiddenlbl = "";
    l_edit = "";
    l_ClsRequired = "myUnRequired";
    if (l_ColIdx == "0") {
      l_type = "hidden";
      l_hiddenlbl = "hidden";
    } else {
      l_type = "text";
      l_hiddenlbl = "";
    }
    if (pMeta[i].hasOwnProperty("validator")) {
      l_ClsRequired = "myRequired";
      l_Required = " (*)";
    }
    if (pData.hasOwnProperty(l_ColIdx)) {
      l_value = pData[l_ColIdx];
    }
    if (pMeta[i].hasOwnProperty("editor")) {
      l_edit = "";
    } else {
      l_edit = "disabled";
    }

    if (l_value == "null" || l_value == null) {
      l_value = "";
    }
    l_html_str += "\n";
    l_html_str +=
      ' <div class="field ' +
      l_ClsRequired +
      ' "> ' +
      "\n" +
      "    <label " +
      l_hiddenlbl +
      " >" +
      l_ColDesc +
      l_Required +
      "</label> " +
      "\n" +
      "    <input " +
      l_edit +
      ' id="' +
      l_ColumnName +
      '" type="' +
      l_type +
      '" class=" txtFormField " placeholder="' +
      l_ColDesc +
      '" value="' +
      l_value +
      '" required=""> ' +
      "\n" +
      " </div> ";
  }
  $("#divFormContainer").html(l_html_str);
  $("#btnFormRequired").click();
  l_ArrFieldList = gAllArr["DefTableFields"]["MainTable"];
  for (i = 1; i < pMeta.length; i++) {
    l_ColIdx = pMeta[i].field;
    l_ColumnName = "txtColGen_" + l_ColIdx;
    l_ColDesc = pMeta[i].title;
    l_fldnum = parseInt(l_ColIdx) - 1;
    l_fldColDef = l_ArrFieldList[l_fldnum];
    fnSysLog("l_ColumnName:" + l_ColumnName);
    fnSysLog("l_fldColDef:" + l_fldColDef);
    if (l_fldColDef == "MYSTATUS") {
      fnSysLog("MYSTATUS case");
      $("#divFormContainer")
        .find("#" + l_ColumnName)
        .autocomplete({
          minLength: 0,
          source: gAllObj["UserPrivileges"]["WorkflowStatus"]["MyArr"] /*,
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
    if (pMeta[i].hasOwnProperty("editorParams")) {
      fnSysLog(
        "pMeta[" +
          i +
          ']["editorParams"]=' +
          JSON.stringify(pMeta[i]["editorParams"])
      );
      l_TempLOV = fnConvLovJson2Array(pMeta[i]["editorParams"]);
      $("#divFormContainer")
        .find("#" + l_ColumnName)
        .autocomplete({
          minLength: 0,
          source: l_TempLOV /*,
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
  }
}
function fnTable2AllForm(pMeta, pData, pDiv, pEdit) {
  var l_html_str = " ";
	//TuanBA~VNPT~ReadOnlyAndHideColumnBasedOnParameter~20250708~BEGIN
	var HTMLFieldList = gAllObj['UserPrivileges']['GetUserField']['TableFull'][gAllObj['ViewTabName']];
	var arrayReadOnly = Object.keys(HTMLFieldList).map((key) => HTMLFieldList[key]).filter(el => el["27"]==="Y").map(item => item["5"]);
	//TuanBA~VNPT~ReadOnlyAndHideColumnBasedOnParameter~20250708~END
  for (i = 1; i < pMeta.length; i++) {
    l_ColIdx = pMeta[i].field;
    l_ColDesc = pMeta[i].title;
    l_ColumnName = "txtColGen_" + l_ColIdx;
    l_value = "";
    l_Required = "";
    l_type = "text";
    l_hiddenlbl = "";
    l_edit = "";
    l_ClsRequired = "myUnRequired";
    if (l_ColIdx == "0") {
      l_type = "hidden";
      l_hiddenlbl = "hidden";
    } else {
		//TuanBA~VNPT~ReadOnlyAndHideColumnBasedOnParameter~20251031~BEGIN
		//l_type="text";
		if(gAllObj['UserPrivileges']['GetUserField']['TableFull'][gAllObj['ViewTabName']][i][7] === "DATE"){
			l_type = "date";
		}else if(gAllObj['UserPrivileges']['GetUserField']['TableFull'][gAllObj['ViewTabName']][i][7] === "NUMBER"){
			l_type = "number";
		}else{
			l_type = "text";
		}
		//TuanBA~VNPT~ReadOnlyAndHideColumnBasedOnParameter~20251031~END
		l_hiddenlbl = "";
    }
    if (pMeta[i].hasOwnProperty("validator")) {
      l_ClsRequired = "myRequired";
      l_Required = " (*)";
    }
    if (pData.hasOwnProperty(l_ColIdx)) {
      l_value = pData[l_ColIdx];
    }
    //TuanBA~VNPT~ReadOnlyAndHideColumnBasedOnParameter~20250708~BEGIN
	//if (pMeta[i].hasOwnProperty("editor"))
	if (pMeta[i].hasOwnProperty("editor")
		&& !arrayReadOnly.includes(gAllObj['UserPrivileges']['GetUserField']['TableFull'][gAllObj['ViewTabName']][pMeta[i]["field"]][5]))
	//TuanBA~VNPT~ReadOnlyAndHideColumnBasedOnParameter~20250708~END
	{
      l_edit = "";
    } else {
      l_edit = "disabled";
    }
    if (pEdit == "N") {
      l_edit = "disabled";
    }
    if (l_value == "null" || l_value == null) {
      l_value = "";
    }
    l_html_str += "\n";
    l_html_str +=
      ' <div class="field ' +
      l_ClsRequired +
      ' "> ' +
      "\n" +
      "    <label " +
      l_hiddenlbl +
      " >" +
      l_ColDesc +
      l_Required +
      "</label> " +
      "\n" +
      "    <input " +
      l_edit +
      ' id="' +
      l_ColumnName +
      '" type="' +
      l_type +
      '" class=" txtFormField " placeholder="' +
      l_ColDesc +
      '" value="' +
      l_value +
      '" required=""> ' +
      "\n" +
      " </div> ";
  }
  $("#" + pDiv).html(l_html_str);
  l_ArrFieldList = gAllArr["DefTableFields"]["MainTable"];
  for (i = 1; i < pMeta.length; i++) {
    l_ColIdx = pMeta[i].field;
    l_ColumnName = "txtColGen_" + l_ColIdx;
    l_ColDesc = pMeta[i].title;
    l_fldnum = parseInt(l_ColIdx) - 1;
    l_fldColDef = l_ArrFieldList[l_fldnum];
    fnSysLog("l_ColumnName:" + l_ColumnName);
    fnSysLog("l_fldColDef:" + l_fldColDef);
    if (l_fldColDef == "MYSTATUS") {
      fnSysLog("MYSTATUS case");
      $("#" + pDiv)
        .find("#" + l_ColumnName)
        .autocomplete({
          minLength: 0,
          source: gAllObj["UserPrivileges"]["WorkflowStatus"]["MyArr"] /*,
				        focus: function( event, ui ) {
				          event.preventDefault();
				          $('#txt').val(ui.item.label);
				        },
				        select: function( event, ui ) {
				         event.preventDefault();
				         $('#txt').val(ui.item.label);
				        }
				        */,
        });
    }
    if (pMeta[i].hasOwnProperty("editorParams")) {
      fnSysLog(
        "pMeta[" +
          i +
          ']["editorParams"]=' +
          JSON.stringify(pMeta[i]["editorParams"])
      );
      l_TempLOV = fnConvLovJson2Array(pMeta[i]["editorParams"]);
      $("#" + pDiv)
        .find("#" + l_ColumnName)
        .autocomplete({
          minLength: 0,
          source: l_TempLOV /*,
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
  }
}
function fnTabAllTabs(pCurrRow) {
  $("#divTab2MultipleTab").hide();
  $("#divTab2SingleTab").show();
  l_CurrentMenu = gAllObj["CurrentMeta"]["MyMenu"];

  if (gAllObj["UserPrivileges"]["GetTableTabs"]) {
    l_CurrentMenuTabs = gAllObj["UserPrivileges"]["GetTableTabs"]["TableList"];
  } else {
    l_CurrentMenuTabs = {};
  }

  fnSysLog("l_CurrentMenuTabs:" + JSON.stringify(l_CurrentMenuTabs));
  if (!l_CurrentMenuTabs.hasOwnProperty(l_CurrentMenu)) {
    gAllObj["AllUserTabFlag"] = 0;
    l_CurrRow = pCurrRow;
    fnTable2Form(gAllArr["DefTables"]["MainTable"], l_CurrRow);
    return;
  }
  gAllObj["AllUserTabFlag"] = 1;
  $("#divTab2MultipleTab").show();
  $("#divTab2SingleTab").hide();
  l_MyMenuTabs = l_CurrentMenuTabs[l_CurrentMenu];
  fnGetAllTabs(
    gAllObj["VarLists"]["UserName"],
    l_MyMenuTabs,
    "GetAllTableTabs"
  );
  if (gAllObj["CurrentTabsOn"] == 1) {
    return;
  }
  gAllObj["AllUserTabFlag"] = 1;
  gAllObj["CurrentTabsOn"] = 1;
  l_cnt = 0;
  l_Html_UL = "";
  l_Html_UL = "<ul>" + "\n";
  l_Html_Div = "" + "\n";
  l_idx = "";
  l_CurrentTabCode = "";
  l_CurrentTabForm = "";
  fnSysLog("AllUserTabFlag:" + gAllObj["AllUserTabFlag"]);
  for (l_idx in l_MyMenuTabs) {
    l_cnt += 1;
    l_strCnt = "" + l_cnt;
    l_CurrentTabCode = "subTabs-" + l_strCnt;
    l_CurrentTabForm = "divTabsForm" + l_strCnt;
    fnSysLog("l_CurrentTabForm:" + l_CurrentTabForm);
    if (l_MyMenuTabs.hasOwnProperty(l_strCnt)) {
      l_MyTab = l_MyMenuTabs[l_strCnt];
      l_Html_UL +=
        '<li><a class="my-tab" href="#subTabs-' +
        l_cnt +
        '">' +
        l_MyTab["TabDesc"] +
        "</a></li>" +
        "\n";
      l_Html_Div +=
        '<div id="subTabs-' +
        l_strCnt +
        '" class="container-fluid display-table">' +
        "\n";
      l_Html_Div +=
        '     <div  class="container clsTableForm001  col-md-12 my-page">' +
        "\n";
      l_Html_Div += '     	<div class="d-flex justify-content-center">' + "\n";
      l_Html_Div +=
        '					<div id="divTabsForm' + l_strCnt + '" class="ui form">' + "\n";
      l_Html_Div += "					</div>" + "\n";
      l_Html_Div += "     	</div>" + "\n";
      l_Html_Div += "     </div>";
      l_Html_Div += "</div>" + "\n";
    }
  }
  gAllObj["AllUserFinalTab"] = l_CurrentTabCode;
  gAllObj["AllUserFinalTabForm"] = l_CurrentTabForm;
  fnSysLog("AllUserFinalTab=" + gAllObj["AllUserFinalTab"]);
  fnSysLog("AllUserFinalTabForm=" + gAllObj["AllUserFinalTabForm"]);

  l_Html_UL += "</ul>" + "\n";
  l_Html_UL += l_Html_Div;
  //fnSysLog("l_Html_UL:"+l_Html_UL);
  $("#divTab2MultipleTab").html("");
  $("#divTab2MultipleTab").html(l_Html_UL);
  $("#divTab2MultipleTab").tabs();
}
function fnGetSelectedRows() {
  if (gTable !== undefined) {
    var lArrRows = gTable.getSelectedRows();
    l_CurrRow = {};
    l_AllJson = [];
    gAllObj["FlagHasFormData"] = 0;
    for (m = 0; m < lArrRows.length; m++) {
      l_TempRow = lArrRows[m];
      l_TempJson = JSON.parse(JSON.stringify(lArrRows[m].getData()));
      l_AllJson.push(l_TempJson);
      if (m == 0) {
        gAllObj["CurrentSelectedRow"] = l_TempRow;
        l_CurrRow = l_TempJson;
        gAllObj["CurrentSelectedData"] = l_TempJson;
        gAllObj["FlagHasFormData"] = 1;
      }
    }
    l_ReturnJson = { AllRows: l_AllJson, CurrentRow: l_CurrRow };
    return l_ReturnJson;
  }
}
function fnTabClick(event, ui) {
  let cellData = gAllObj["cellData"];
  gAllObj["cellData"] = [];
  if (cellData.length > 0) {
    uiTab = 1;
    // HIEULD~ViewHistoryByIcon~begin
    //fnGetDataHistory(cellData[0]._row.data[gAllArr["DefTableFields"]['MainTable'].indexOf("WFW_ROWID") + 1]);
    // HIEULD~ViewHistoryByIcon~end
  } else {
    uiTab = ui.newTab.index();
  }
  //fnSysLog(ui.newTab.index());
  if (ui.newTab.index() == 0) {
    if (
      gAllObj["CurrentTab"] == 1 &&
      gAllObj["FlagHasFormData"] == 1 &&
      gAllObj.hasOwnProperty("CurrentSelectedRow")
    ) {
      fnForm2Table();
    }
    gAllObj["FlagHasFormData"] = 0;
    gAllObj["CurrentTab"] = ui.newTab.index();
    $("#divTab2SingleTab").hide();
    $("#mytabs-3").hide();
  }

  if (ui.newTab.index() == 2) {
    if (gTable.getSelectedRows().length < 1 && cellData.length < 1) {
      $("#commonAlertContent").text("Cần chọn 01 bản ghi để xem chi tiết");
      $("#commonModal").modal("show");
      $("#MainTabs001").tabs({ activate: fnTabClick }, { active: 0 });
      return;
    }

    if (gAllObj["CurrentMeta"]["MyMenuType"] == "Report") {
      fnSysLog("Preparing Chart Data");
      //fnStockData2Chart();
      fnSysLog("Drawing Chart");
      fnSwapChartTree(1);
      //Plotly.newPlot('divChartCandle', gAllArr["DataTables"]["CandeStick001"], gAllArr["DefTables"]["CandeStick001"]);
      //Plotly.newPlot('divChartProduct', gAllArr["DataTables"]["Products001"], gAllArr["DefTables"]["Products001"]);
      fnDisplaySunChart001();
      $("#txtChartType").autocomplete({
        minLength: 0,
        source: gAllArr["ListOfValues"]["ChartType"] /*,
				        focus: function( event, ui ) {
				          event.preventDefault();
				          $('#txt').val(ui.item.label);
				        },
				        select: function( event, ui ) {
				         event.preventDefault();
				         $('#txt').val(ui.item.label);
				        }*/,
      });
      fnSysLog("Done Chart");
      gAllObj["CurrentTab"] = ui.newTab.index();
      return;
    }
    l_TableName = $("#txtFriend").val();
    if (gAllObj["CurrentMeta"]["MyMenuType"] == "Table") {
      //fnDisplayRelationChart001("divChartProduct");
      fnSwapChartTree(0);
      $("#txtTreeType").autocomplete({
        minLength: 0,
        source: gAllArr["ListOfValues"]["TreeType"] /*,
				        focus: function( event, ui ) {
				          event.preventDefault();
				          $('#txt').val(ui.item.label);
				        },
				        select: function( event, ui ) {
				         event.preventDefault();
				         $('#txt').val(ui.item.label);
				        }*/,
      });
      var lArrRows = fnGetSelectedRows();
      fnSysLog("lArrRows=" + JSON.stringify(lArrRows));
      l_TableName = "";
      if (lArrRows.CurrentRow.hasOwnProperty("1")) {
        l_TableName = lArrRows.CurrentRow["1"];
      }
      l_CurrentTable = JSON.parse(
        JSON.stringify(gAllObj["CurrentMeta"]["MyTable"])
      );
      l_CurrentView = "VWTREE_" + l_CurrentTable;
      if (l_CurrentTable == "SEC_ROLEFIELD") {
        fnGetSpecialData(
          gAllObj["VarLists"]["UserName"],
          "VWSEC_MATRIX_ROLEFIELDKEY002",
          "GetRelationChart",
          " WHERE ROLECODE='" + l_TableName.trim() + "' "
        );
      } else if (l_CurrentTable == "PARTB_RULE_CRITERIA_MAP") {
        if (lArrRows.CurrentRow.hasOwnProperty("3")) {
          l_TableName = lArrRows.CurrentRow["3"];
        }
        fnGetSpecialData(
          gAllObj["VarLists"]["UserName"],
          l_CurrentView,
          "GetRelationTree",
          " WHERE PURPOSE_CODE IS NULL OR PURPOSE_CODE='" +
            l_TableName.trim() +
            "' ",
          " ORDER BY myroot,tree_level,my_code"
        );
      }
/* 	  else if (l_CurrentTable == "PARATB_ENGINE_CALCMAP001") {
        if (lArrRows.CurrentRow.hasOwnProperty("15")) {
          l_TableName = lArrRows.CurrentRow["15"];
		  fnGetSpecialData(gAllObj["VarLists"]["UserName"], l_TableName, "GetRelationTree", " WHERE 1=1", " ORDER BY FINAL_CODE,TREE_LEVEL ");
          // fnGetSpecialData(
            // gAllObj["VarLists"]["UserName"],
            // l_CurrentView,
            // "GetRelationTree",
            // " WHERE FINAL_ROOT_CODE IN (SELECT B.FINAL_ROOT_CODE  FROM " +
              // l_CurrentView +
              // " B WHERE B.TREE_PATH_ID||'/' LIKE '%/" +
              // l_TableName.trim() +
              // "/%') ",
            // " ORDER BY FINAL_ROOT_CODE,TREE_LEVEL,CRITERIA_SEQ"
          // );
        }
      } */
	  
		else  if (l_CurrentTable=="PARATB_ENGINE_CALCMAP001")
        		{
							if (lArrRows.CurrentRow.hasOwnProperty("15"))
							{
								l_TableName=lArrRows.CurrentRow["15"];
								fnGetSpecialData(gAllObj["VarLists"]["UserName"],l_CurrentView,"GetRelationTree"," WHERE FINAL_ROOT_CODE IN (SELECT B.FINAL_ROOT_CODE  FROM "+l_CurrentView+" B WHERE B.TREE_PATH_ID||'/' LIKE '%/"+l_TableName.trim()+"/%') "," ORDER BY FINAL_ROOT_CODE,TREE_LEVEL,CRITERIA_SEQ");
							}        			
        			
        		}


	  else {
        if (lArrRows.CurrentRow.hasOwnProperty("2")) {
          l_TableName = lArrRows.CurrentRow["2"];
        }
        fnGetSpecialData(
          gAllObj["VarLists"]["UserName"],
          l_CurrentView,
          "GetRelationTree",
          " WHERE DIVISION_CODE IS NULL OR DIVISION_CODE='" +
            l_TableName.trim() +
            "' ",
          " ORDER BY myroot,tree_level,my_code"
        );
      }

      gAllObj["CurrentMeta"]["MySelectedValue"] = l_TableName;
      return;
    }
  }
}

function fnSwapChartTree(pChart) {
  if (pChart == 1) {
    $("#divReportChartBox").show();
    $("#divReportTreeBox").hide();
  } else {
    $("#divReportChartBox").hide();
    $("#divReportTreeBox").show();
  }
}
function fnNvlJson(pJson, pKey, pValue) {
  l_Return = pValue;
  if (pJson.hasOwnProperty(pKey)) {
    l_Return = pJson[pKey];
  }
  return l_Return;
}
function fnRequiredClick() {
  $("#divFormContainer .myUnRequired").toggle();
}
function fnHeatMapChart() {}
function fnStockData2Chart() {
  l_Arr = gTable.getHeaderFilters();
  l_field = "";
  if (l_Arr.length > 0) {
    for (i = 0; i < l_Arr.length; i++) {
      l_field = l_Arr[i].field;
      l_value = l_Arr[i].value;
      if (l_field == "1" && l_value != "") {
        break;
      }
    }
  }

  l_ArrData = gAllArr["DataTables"]["MainTable"];
  if (l_field == "1" && l_ArrData.length > 0) {
    l_Date = [];
    l_Open = [];
    l_High = [];
    l_Low = [];
    l_Close = [];
    i = 0;
    for (i = l_ArrData.length - 1; i >= 0; i--) {
      if (i == l_ArrData.length - 1) {
        l_StartDate = l_ArrData[i]["2"];
      }
      if (i == 0) {
        l_EndDate = l_ArrData[i]["2"];
      }
      l_Date.push(l_ArrData[i]["2"]);
      l_Open.push(l_ArrData[i]["3"]);
      l_High.push(l_ArrData[i]["4"]);
      l_Low.push(l_ArrData[i]["5"]);
      l_Close.push(l_ArrData[i]["6"]);
    }
    //fnSysLog("l_Date:"+JSON.stringify(l_Date));
    gAllArr["DefTables"]["CandeStick001"]["xaxis"]["range"][0] = l_StartDate;
    gAllArr["DefTables"]["CandeStick001"]["xaxis"]["range"][1] = l_EndDate;
    gAllArr["DefTables"]["CandeStick001"]["xaxis"]["rangeslider"]["range"][0] =
      l_StartDate;
    gAllArr["DefTables"]["CandeStick001"]["xaxis"]["rangeslider"]["range"][1] =
      l_EndDate;
    gAllArr["DataTables"]["CandeStick001"][0]["x"] = l_Date;
    gAllArr["DataTables"]["CandeStick001"][0]["close"] = l_Close;
    gAllArr["DataTables"]["CandeStick001"][0]["open"] = l_Open;
    gAllArr["DataTables"]["CandeStick001"][0]["high"] = l_High;
    gAllArr["DataTables"]["CandeStick001"][0]["low"] = l_Low;
  }
}

function fnForceLogout(pMsg) {
  alert("System:" + pMsg);
  localStorage.removeItem("sessionId");
  localStorage.removeItem("clickedClass");
  location.reload(true);
}

function fnGetStartTime() {
  gAllValues["StartUploadTime"] = Date.now();
}

function fnGetCurrentTime() {
  gAllValues["CurrentUploadTime"] = Date.now();
}

function fnGetTimeDiff() {
  if (!gAllValues.hasOwnProperty("StartUploadTime")) {
    fnGetStartTime();
  }

  fnGetCurrentTime();

  l_diff = gAllValues["CurrentUploadTime"] - gAllValues["StartUploadTime"];
  //fnSysLog("l_diff="+l_diff);
  return l_diff / 1000;
}
//update220625
function checkSession() {
  let sessionId = localStorage.getItem("sessionId");
  if (!sessionId) {
    location.reload();
  }
}

function fnDisplayAdvancedFilter() {
  var rules_widgets = gAllObj["ConditionRules"];

  $("#divFilterDialog").show();
  gDialog = $("#divFilterDialog").dialog({
    autoOpen: true,
    modal: true,
    height: 500,
    width: 800,
  });

  $("#divQueryBuilder").queryBuilder({
    //plugins: ['bt-tooltip-errors'],

    filters: [
      {
        id: "name",
        label: "Name",
        type: "string",
      },
      {
        id: "category",
        label: "Category",
        type: "integer",
        input: "select",
        values: {
          1: "Books",
          2: "Movies",
          3: "Music",
          4: "Tools",
          5: "Goodies",
          6: "Clothes",
        },
        operators: [
          "equal",
          "not_equal",
          "in",
          "not_in",
          "is_null",
          "is_not_null",
        ],
      },
      {
        id: "in_stock",
        label: "In stock",
        type: "integer",
        input: "radio",
        values: {
          1: "Yes",
          0: "No",
        },
        operators: ["equal"],
      },
      {
        id: "price",
        label: "Price",
        type: "double",
        validation: {
          min: 0,
          step: 0.01,
        },
      },
      {
        id: "id",
        label: "Identifier",
        type: "string",
        placeholder: "____-____-____",
        operators: ["equal", "not_equal"],
        validation: {
          format: /^.{4}-.{4}-.{4}$/,
        },
      },
    ],

    rules: rules_widgets,
  });

  $("#btnReset").on("click", function () {
    $("#divQueryBuilder").queryBuilder("reset");
  });

  $("#btnSet").on("click", function () {
    $("#divQueryBuilder").queryBuilder("setRules", rules_widgets);
  });

  $("#btnGet").on("click", function () {
    var result = $("#divQueryBuilder").queryBuilder("getRules");

    if (!$.isEmptyObject(result)) {
      alert(JSON.stringify(result, null, 2));
    }
  });
}

// THIBN~20231901~function download-start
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

//TuanBA~VNPT~TreeViewPopUp~20251111~BEGIN
let selectedGTableCell = null;

//TuanBA~VNPT~GetAdditionalInfoForDatagovScreen~20251101~BEGIN
const datagovScreen 				= ["DataBusinessGlossary", "DataUserList", "DictField"];
const datagovBusinessStewardField 	= ["BUSINESS_STEWARD"];
const datagovDepartmentField 		= ["DATA_OWNER","DEPARTMENT_CODE"];
const datagovBusinessField 			= ["BUSINESS_CODE"];
const datagovSectorField 			= ["SECTOR_CODE"];
const datagovRegionField 			= ["REGION_CODE"];
const datagovGlossaryRelatedField 	= ["GLOSSARY_RELATED", "BUSINESS_TERM"];

//TuanBA3~VNPT~KeywordGroupFunctionGetCommonCode~20260115~BEGIN
const keywordGroupScreen 			= ["fnTBL_KEYWORD_GROUP"];
const keywordGroupField 			= ["GROUP_VALUE"];
//TuanBA3~VNPT~KeywordGroupFunctionGetCommonCode~20260115~END

//TuanBA3~VNPT~GetAdditionalInfoForDataPermitScreen~20260203~BEGIN
const dataPermitRoleScreen 			= ["SecRoleUser"];
const dataPermitRoleField 			= ["ROLE_ID"];

const dataPermitTableScreen 		= ["SecRoleUserTblCol"];
const dataPermitTableField 			= ["PERM_TABLE_ID"];

const dataPermitProtectLinkScreen 	= ["DictFieldPerm"];
const dataPermitProtectLinkField 	= ["PROTECTLINK"];
//TuanBA3~VNPT~GetAdditionalInfoForDataPermitScreen~20260203~END

//Sonvh ~ 20260514 ~ Khai báo màn hình và field cho agent_parent_code / department_code cascading
const agentParentCodeScreen = ["SecRoleUserManual"]; // Kiểm tra lại menu code trong DB
const agentParentCodeField  = ["AGENT_PARENT_CODE"];
const agentDeptCodeField    = ["DEPARTMENT_CODE"];
//Sonvh ~ 20260528 ~ FILTER_TYPE dropdown cho SecRoleUserManual
const manualFilterTypeField  = ["FILTER_TYPE"];
const manualFilterTypeValues = {"DEPT_TREE": "Phân quyền phòng ban", "PHANVUNG_ID": "Phân quyền vùng"};

//Sonvh ~ 20260705 ~ SCOPE_CODE dropdown (ten tinh) cho SecRoleProvManual
const provinceExtScreen = ["SecRoleProvManual"];
const provinceExtField  = ["SCOPE_CODE"];

// Function to handle domain cell click
function handleDomainClick(e, cell) {
	$("#treeViewTitle").text("Chọn " + gTable.getColumnDefinitions()[cell.getField()]["title"]);
	if(datagovBusinessField.includes(gAllArr["DefTableFields"]["MainTable"][cell.getField()-1])){
		treeData = gAllObj["DatagovHierarchyBusinessListTree"];
	}else if(datagovSectorField.includes(gAllArr["DefTableFields"]["MainTable"][cell.getField()-1])){
		treeData = gAllObj["DatagovHierarchySectorListTree"];
	}
	else if(datagovRegionField.includes(gAllArr["DefTableFields"]["MainTable"][cell.getField()-1])){
		treeData = gAllObj["DatagovHierarchyRegionListTree"];
	}
	//TuanBA3~VNPT~KeywordGroupFunctionGetCommonCode~20260115~BEGIN
	else if(keywordGroupField.includes(gAllArr["DefTableFields"]["MainTable"][cell.getField()-1])){
		treeData = gAllObj["KeywordGroupListTree"];
	}
	//TuanBA3~VNPT~KeywordGroupFunctionGetCommonCode~20260115~END
	else{
		return;
	}
    // Store the cell that was clicked
    selectedGTableCell = cell;
    const domainId = cell.getValue();
	const fieldName = gTable.getColumnDefinitions()[cell.getField()]["title"];
	//TuanBA3~VNPT~KeywordGroupFunctionGetCommonCode~20260115~BEGIN
	//showTreeViewAndSelect(domainId, fieldName, false);
	if(keywordGroupField.includes(gAllArr["DefTableFields"]["MainTable"][cell.getField()-1])){
		showTreeViewAndSelect(domainId, fieldName, true);
	}else{
		showTreeViewAndSelect(domainId, fieldName, false);
	}
	//TuanBA3~VNPT~KeywordGroupFunctionGetCommonCode~20260115~END
}

// Function to show tree view and select row by domain ID
function showTreeViewAndSelect(domainId, fieldName, descOption) {
    // Destroy existing table if it exists
    if (treeViewTable) {
        treeViewTable.destroy();
        treeViewTable = null;
    }
    
    // Show the modal popup
    document.getElementById("treeViewModal").style.display = "block";
    
    // Create new tree view table
	//TuanBA3~VNPT~KeywordGroupFunctionGetCommonCode~20260115~BEGIN
	if(descOption){
		treeViewTable = new Tabulator("#treeViewTable", {
			data: treeData,
			height: "500px",
			layout: "fitDataStretch",
			dataTree: true,
			dataTreeStartExpanded: true,
			dataTreeChildField: "_children",
			dataTreeFilter: true,
			dataTreeChildIndent: 25,
			selectable: 1,
			selectableRangeMode: "click",
			
			// Clear cache when filtering completes
			dataFiltered: function() {
				filterCache = {};
			},
			
			columns: [
				{
					title: "Mã " + fieldName,
					field: "domainId",
					widthGrow: 1,
					hozAlign: "left",
					headerFilter: "input",
					headerFilterFunc: deepTreeFilterWithChild,
					headerFilterFuncParams: { field: "domainId" },
					cellDblClick: function(e, cell) {
						e.preventDefault();
						e.stopPropagation();
										   
						const selectedObj = cell.getRow().getData();					
						const selectedDomainId = selectedObj.domainName;
						
						if (selectedGTableCell) {
							try {
								selectedGTableCell.setValue(selectedDomainId);
								
								// Force table redraw
								//gTable.redraw(true);
								toastr.success(selectedObj["domainName"]
											, "Đã chọn giá trị:"
											, {
												positionClass: 'toast-top-center',"preventDuplicates": true,
											}
								);
								
								setTimeout(() => {
									closeTreeView();
								}, 100);
							} catch (error) {
								console.error("Error updating row:", error);
							}
						} else {
							console.log("No row selected in gTable");
						}
					}
				},
				{
					title: "Giá trị " + fieldName,
					field: "domainName",
					widthGrow: 1,
					responsive: 0,
					headerFilter: "input",
					headerFilterFunc: deepTreeFilter,
					headerFilterFuncParams: { field: "domainName" },
					cellDblClick: function(e, cell) {
						e.preventDefault();
						e.stopPropagation();
						
						const selectedObj = cell.getRow().getData();					
						const selectedDomainId = selectedObj.domainName;
						
						 if (selectedGTableCell) {
							try {
								selectedGTableCell.setValue(selectedDomainId);
								
								// Force table redraw
								//gTable.redraw(true);
								toastr.success(selectedObj["domainName"]
											, "Đã chọn giá trị:"
											, {
												positionClass: 'toast-top-center',"preventDuplicates": true,
											}
								);
								
								setTimeout(() => {
									closeTreeView();
								}, 100);
							} catch (error) {
								console.error("Error updating row:", error);
							}
						} else {
							console.log("No row selected in gTable");
						}
					}
				},
				{
					title: "Mô tả " + fieldName,
					field: "domainDesc",
					widthGrow: 2,
					responsive: 0,
					headerFilter: "input",
					headerFilterFunc: deepTreeFilter,
					headerFilterFuncParams: { field: "domainDesc" },
					cellDblClick: function(e, cell) {
						e.preventDefault();
						e.stopPropagation();
						
						const selectedObj = cell.getRow().getData();					
						const selectedDomainId = selectedObj.domainName;
						
						 if (selectedGTableCell) {
							try {
								selectedGTableCell.setValue(selectedDomainId);
								
								// Force table redraw
								//gTable.redraw(true);
								toastr.success(selectedObj["domainName"]
											, "Đã chọn giá trị:"
											, {
												positionClass: 'toast-top-center',"preventDuplicates": true,
											}
								);
								
								setTimeout(() => {
									closeTreeView();
								}, 100);
							} catch (error) {
								console.error("Error updating row:", error);
							}
						} else {
							console.log("No row selected in gTable");
						}
					}
				}
			]
		})
	}else{
		treeViewTable = new Tabulator("#treeViewTable", {
			data: treeData,
			height: "500px",
			layout: "fitDataStretch",
			dataTree: true,
			dataTreeStartExpanded: true,
			dataTreeChildField: "_children",
			dataTreeFilter: true,
			dataTreeChildIndent: 25,
			selectable: 1,
			selectableRangeMode: "click",
			
			// Clear cache when filtering completes
			dataFiltered: function() {
				filterCache = {};
			},
			
			columns: [
				{
					title: "Mã " + fieldName,
					field: "domainId",
					widthGrow: 1,
					hozAlign: "left",
					headerFilter: "input",
					headerFilterFunc: deepTreeFilterWithChild,
					headerFilterFuncParams: { field: "domainId" },
					cellDblClick: function(e, cell) {
						e.preventDefault();
						e.stopPropagation();
										   
						const selectedObj = cell.getRow().getData();					
						const selectedDomainId = selectedObj.domainId;
						
						if (selectedGTableCell) {
							try {
								selectedGTableCell.setValue(selectedDomainId);
								
								// Force table redraw
								//gTable.redraw(true);
								toastr.success(selectedObj["domainId"] + " - " + selectedObj["domainName"]
											, "Đã chọn giá trị:"
											, {
												positionClass: 'toast-top-center',"preventDuplicates": true,
											}
								);
								
								setTimeout(() => {
									closeTreeView();
								}, 100);
							} catch (error) {
								console.error("Error updating row:", error);
							}
						} else {
							console.log("No row selected in gTable");
						}
					}
				},
				{
					title: "Tên " + fieldName,
					field: "domainName",
					widthGrow: 2,
					responsive: 0,
					headerFilter: "input",
					headerFilterFunc: deepTreeFilter,
					headerFilterFuncParams: { field: "domainName" },
					cellDblClick: function(e, cell) {
						e.preventDefault();
						e.stopPropagation();
						
						const selectedObj = cell.getRow().getData();					
						const selectedDomainId = selectedObj.domainId;
						
						 if (selectedGTableCell) {
							try {
								selectedGTableCell.setValue(selectedDomainId);
								
								// Force table redraw
								//gTable.redraw(true);
								toastr.success(selectedObj["domainId"] + " - " + selectedObj["domainName"]
											, "Đã chọn giá trị:"
											, {
												positionClass: 'toast-top-center',"preventDuplicates": true,
											}
								);
								
								setTimeout(() => {
									closeTreeView();
								}, 100);
							} catch (error) {
								console.error("Error updating row:", error);
							}
						} else {
							console.log("No row selected in gTable");
						}
					}
				}
			]
		})
	};
    
    // Expand all rows to ensure full tree is visible
    setTimeout(() => {
        treeViewExpandAll();
        
        // Auto resize columns after data is loaded
        treeViewTable.redraw(true);
        
        // Find and select the row
        const allRows = treeViewTable.getRows();
        
        function findRowById(rows, id) {
            for (let row of rows) {
                if (row.getData().domainId === id) {
                    return row;
                }
                const children = row.getTreeChildren();
                if (children.length > 0) {
                    const found = findRowById(children, id);
                    if (found) return found;
                }
            }
            return null;
        }
        
        const targetRow = findRowById(allRows, domainId);
        
        if (targetRow) {
            // Deselect all rows first
            treeViewTable.deselectRow();
            // Select the target row
            targetRow.select();
            
            // Scroll to the selected row
            targetRow.scrollTo();
        } else {
            console.log(`Domain ${domainId} row not found in tree view`);
        }
    }, 100);
}

// Function to close the tree view modal
function closeTreeView() {
    document.getElementById("treeViewModal").style.display = "none";
}

// Close modal when clicking outside of it
window.onclick = function(event) {
    const modal = document.getElementById("treeViewModal");
    if (event.target === modal) {
        closeTreeView();
    }
}

// Nested tree data structure
let treeData = [];

// Cache for filter results to improve performance
let filterCache = {};
let treeViewTable = null;

// Custom header filter function that searches through entire tree
function deepTreeFilter(headerValue, rowValue, rowData, filterParams) {
    if (!headerValue) {
        return true; // No filter applied
    }

    const field = filterParams.field;
    const searchValue = headerValue.toString().toLowerCase();
    
    // Check cache first
    const cacheKey = `${rowData.domainId}_${field}_${searchValue}`;
    if (filterCache[cacheKey] !== undefined) {
        return filterCache[cacheKey];
    }

    // Check if current row matches
    const currentValue = rowData[field];
    if (currentValue && currentValue.toString().toLowerCase().includes(searchValue)) {
        filterCache[cacheKey] = true;
        return true;
    }

    // Check if any children match (recursive)
    if (rowData._children && rowData._children.length > 0) {
        for (let child of rowData._children) {
            if (searchInTree(child, field, searchValue)) {
                filterCache[cacheKey] = true;
                return true;
            }
        }
    }

    filterCache[cacheKey] = false;
    return false;
}

// Custom header filter function that searches through entire tree
function deepTreeFilterWithChild(headerValue, rowValue, rowData, filterParams) {
    if (!headerValue) {
        return true; // No filter applied
    }

    const field = filterParams.field;
    const searchValue = headerValue.toString().toLowerCase();
    
    // Check cache first
    const cacheKey = `${rowData.domainId}_${field}_${searchValue}`;
    if (filterCache[cacheKey] !== undefined) {
        return filterCache[cacheKey];
    }

    // Check if current row matches
    const currentValue = rowData[field];
    if (currentValue && currentValue.toString().toLowerCase().includes(searchValue)) {
        filterCache[cacheKey] = true;
        return true;
    }

    // Check if any ancestor matches (show all children of matching parents)
    if (hasMatchingAncestor(rowData, field, searchValue)) {
        filterCache[cacheKey] = true;
        return true;
    }

    // Check if any children match (recursive)
    if (rowData._children && rowData._children.length > 0) {
        for (let child of rowData._children) {
            if (searchInTree(child, field, searchValue)) {
                filterCache[cacheKey] = true;
                return true;
            }
        }
    }

    filterCache[cacheKey] = false;
    return false;
}

// Check if any ancestor node matches the filter
function hasMatchingAncestor(node, field, searchValue) {
    // This function checks if the node is a descendant of a matching parent
    // We need to traverse up, but Tabulator doesn't provide parent references
    // Instead, we'll check during tree traversal if we're inside a matching branch
    return checkIfInMatchingBranch(treeData, node.domainId, field, searchValue);
}

// Check if a node is within a matching branch
function checkIfInMatchingBranch(nodes, targetId, field, searchValue) {
    for (let node of nodes) {
        const nodeValue = node[field];
        const nodeMatches = nodeValue && nodeValue.toString().toLowerCase().includes(searchValue);
        
        if (nodeMatches && isDescendant(node, targetId)) {
            return true;
        }
        
        if (node._children) {
            if (checkIfInMatchingBranch(node._children, targetId, field, searchValue)) {
                return true;
            }
        }
    }
    return false;
}

// Check if a node is a descendant of another node
function isDescendant(parentNode, targetId) {
    if (parentNode.domainId === targetId) {
        return true;
    }
    if (parentNode._children) {
        for (let child of parentNode._children) {
            if (isDescendant(child, targetId)) {
                return true;
            }
        }
    }
    return false;
}

// Recursive function to search through tree
function searchInTree(node, field, searchValue) {
    // Check current node
    const nodeValue = node[field];
    if (nodeValue && nodeValue.toString().toLowerCase().includes(searchValue)) {
        return true;
    }

    // Check children
    if (node._children && node._children.length > 0) {
        for (let child of node._children) {
            if (searchInTree(child, field, searchValue)) {
                return true;
            }
        }
    }

    return false;
}

// Control functions
function treeViewExpandAll() {
    if (treeViewTable) {
        treeViewTable.getRows().forEach(row => {
            if (row.getTreeChildren().length > 0) {
                row.treeExpand();
            }
        });
    }
}

function treeViewCollapseAll() {
    if (treeViewTable) {
        treeViewTable.getRows().forEach(row => {
            if (row.getTreeChildren().length > 0) {
                row.treeCollapse();
            }
        });
    }
}

function treeViewClearFilters() {
    if (treeViewTable) {
        treeViewTable.clearHeaderFilter();
        filterCache = {};
    }
}

function treeViewClearValue(){
	if (selectedGTableCell) {
		try {
            selectedGTableCell.setValue("");
            toastr.success("Đã xóa giá trị trong ô", "Thành công", {positionClass: 'toast-top-center',"preventDuplicates": true,});
			setTimeout(() => {closeTreeView();}, 100);
            } catch (error) {
                console.error("Error updating row:", error);
            }
    } else {
        console.log("No row selected in gTable");
    }
}
//TuanBA~VNPT~TreeViewPopUp~20251111~END

//TuanBA~AddDataQualityScreenFunction~20260224~BEGIN
// ─── Helpers ───────────────────────────────────────────────────────────────
function buildSelect(options, value, placeholder, disabled) {
  const sel = document.createElement("select");
  if (disabled) sel.disabled = true;

  const empty = document.createElement("option");
  empty.value = ""; empty.textContent = disabled ? "______" : placeholder;
  sel.appendChild(empty);

  options.forEach(o => {
    const opt = document.createElement("option");
    opt.value = o; opt.textContent = o;
    if (o === value) opt.selected = true;
    sel.appendChild(opt);
  });
  return sel;
}

// ─── Custom cell formatter ─────────────────────────────────────────────────
//function dropdownFormatter(cell, fieldIndex) {
//  const row    = cell.getRow();
//  const data   = row.getData();
//  const system = data["3"] || "";
//  const tbl    = data["4"]    || "";
//
//  let select;
//
//  if (fieldIndex === 1) {
//    select = buildSelect(gAllObj["DatagovQualityRuleSystemList"], system, "Chọn Hệ thống…", false);
//	select.addEventListener("change", () => {
//		row.update({ "3": select.value, "4": "", "6": "", "7": "", "8": "" });		
//		gTable.redraw(true);
//	});
//  }
//
//  if (fieldIndex === 2) {
//    select = buildSelect(gAllObj["DatagovQualityRuleTableList"](system).sort((a, b) => a.localeCompare(b)), tbl, "Chọn Bảng…", !system);
//	select.addEventListener("change", () => {
//		const newTbl = select.value;
//		row.update({ "4": newTbl, "6": "", "7": gAllObj["DatagovQualityRuleTableDesc"](system, newTbl), "8": "" });		
//		gTable.redraw(true);
//	});
//  }
//
//	if (fieldIndex === 3) {
//		select = buildSelect(gAllObj["DatagovQualityRuleColumnList"](system, tbl).sort((a, b) => a.localeCompare(b)), data["6"] || "", "Chọn Trường…", !tbl);
//		select.addEventListener("change", () => {
//			const newCol = select.value;
//			row.update({ "6": newCol, "8": gAllObj["DatagovQualityRuleColumnDesc"](system, tbl, newCol) });
//		});
//	}
//	// Value was modified - check the checkbox
//	const rowElement = row.getElement();
//	const checkbox = rowElement.querySelector('input[type="checkbox"]');
//	if (checkbox && !checkbox.checked) {
//		checkbox.checked = true;
//		checkbox.dispatchEvent(new Event('change', { bubbles: true }));
//	}
//		
//	return select;
//}
// ─── Custom cell formatter ─────────────────────────────────────────────────
function dropdownFormatter(cell, fieldIndex) {
  const row    = cell.getRow();
  const data   = row.getData();
  const system = data["3"] || "";
  const tbl    = data["4"]    || "";

  if (fieldIndex === 1) {
    return buildSearchableDropdown(gAllObj["DatagovQualityRuleSystemList"], system, "______", false, val => {
      row.update({ "3": val, "4": "", "6": "", "7": "", "8": ""  });
      gTable.redraw(true);
    });
  }

  if (fieldIndex === 2) {
    return buildSearchableDropdown(gAllObj["DatagovQualityRuleTableList"](system).sort((a, b) => a.localeCompare(b)), tbl, "______", !system, val => {
      row.update({ "4": val, "6": "", "7": gAllObj["DatagovQualityRuleTableDesc"](system, val), "8": "" });
      gTable.redraw(true);
    });
  }

  if (fieldIndex === 3) {
    return buildSearchableDropdown(gAllObj["DatagovQualityRuleColumnList"](system, tbl).sort((a, b) => a.localeCompare(b)), data["6"] || "", "______", !tbl, val => {
      row.update({ "6": val, "8": gAllObj["DatagovQualityRuleColumnDesc"](system, tbl, val) });
    });
  }
  // Value was modified - check the checkbox
	const rowElement = row.getElement();
	const checkbox = rowElement.querySelector('input[type="checkbox"]');
	if (checkbox && !checkbox.checked) {
		checkbox.checked = true;
		checkbox.dispatchEvent(new Event('change', { bubbles: true }));
	}
}

// ─── Searchable dropdown (panel portaled to <body> to escape overflow:hidden) ─
let activePanel  = null;   // the floating .sd-panel currently open
let activeWrapper = null;  // the .sd-wrapper that owns it

// Close on outside click
document.addEventListener("mousedown", e => {
  if (!activePanel) return;
  if (!activePanel.contains(e.target) && !activeWrapper.contains(e.target)) {
    closePanel();
  }
});

// Reposition on scroll / resize
window.addEventListener("scroll", repositionPanel, true);
window.addEventListener("resize", repositionPanel);

function repositionPanel() {
  if (!activePanel || !activeWrapper) return;
  const inputRow = activeWrapper.querySelector(".sd-input-row");
  if (!inputRow) return;
  const rect = inputRow.getBoundingClientRect();
  const spaceBelow = window.innerHeight - rect.bottom;
  const spaceAbove = rect.top;

  activePanel.style.width = Math.max(rect.width, 180) + "px";
  activePanel.style.left  = rect.left + "px";

  if (spaceBelow >= 150 || spaceBelow >= spaceAbove) {
    activePanel.style.top    = (rect.bottom + 2) + "px";
    activePanel.style.bottom = "";
  } else {
    activePanel.style.top    = "";
    activePanel.style.bottom = (window.innerHeight - rect.top + 2) + "px";
  }
}

function closePanel() {
  if (activePanel) {
    activePanel.remove();
    activePanel = null;
  }
  if (activeWrapper) {
    activeWrapper.classList.remove("open");
    activeWrapper = null;
  }
}

function buildSearchableDropdown(options, currentValue, placeholder, disabled, onSelect) {
  const wrapper = document.createElement("div");
  wrapper.className = "sd-wrapper" + (disabled ? " disabled" : "");

  // ── Trigger row (stays in the cell) ──
  const inputRow = document.createElement("div");
  inputRow.className = "sd-input-row";

  const display = document.createElement("input");
  display.className   = "sd-input";
  display.type        = "text";
  display.readOnly    = true;
  display.placeholder = disabled ? "______" : placeholder;
  display.value       = currentValue || "";

  const chevron = document.createElement("span");
  chevron.className   = "sd-chevron";
  chevron.textContent = "▼";

  inputRow.appendChild(display);
  inputRow.appendChild(chevron);
  wrapper.appendChild(inputRow);

  if (!disabled) {
    inputRow.addEventListener("mousedown", e => {
      e.preventDefault();
      e.stopPropagation();

      // Toggle: close if already open for this wrapper
      if (activeWrapper === wrapper) { closePanel(); return; }
      closePanel();

      // ── Build the floating panel and attach to <body> ──
      const panel = document.createElement("div");
      panel.className = "sd-panel";

      const search = document.createElement("input");
      search.className   = "sd-search";
      search.type        = "text";
      search.placeholder = "Tìm kiếm…";
      search.autocomplete = "off";
	  search.style.fontStyle = "italic";

      const list = document.createElement("ul");
      list.className = "sd-list";

      // Clear / placeholder item
      const clearLi = document.createElement("li");
      clearLi.dataset.value  = "";
      clearLi.textContent    = placeholder;
      clearLi.style.color    = "var(--muted)";
      clearLi.style.fontStyle = "italic";	  
	  clearLi.style.fontWeight = "bold";
      list.appendChild(clearLi);

      options.forEach(o => {
        const li = document.createElement("li");
        li.dataset.value = o;
        li.textContent   = o;
        if (o === currentValue) li.classList.add("active");
        list.appendChild(li);
      });

      const noResults = document.createElement("li");
      noResults.className     = "no-results";
      noResults.textContent   = "No results";
      noResults.style.display = "none";
      list.appendChild(noResults);

      panel.appendChild(search);
      panel.appendChild(list);
      document.body.appendChild(panel);

      activePanel   = panel;
      activeWrapper = wrapper;
      wrapper.classList.add("open");
      repositionPanel();

      // Filter logic
      search.addEventListener("input", () => {
        const q = search.value.toLowerCase();
        let any = false;
        list.querySelectorAll("li[data-value]").forEach(li => {
          if (li === clearLi) return;
          const text  = li.dataset.value.toLowerCase();
          const match = !q || text.includes(q);
          li.style.display = match ? "" : "none";
          if (match) {
            any = true;
			if (!q) {
              // No query — restore plain text, strip any leftover <mark> tags
              li.textContent = li.dataset.value;
            } else {
				const safe = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
				li.innerHTML = li.dataset.value.replace(
				  new RegExp(`(${safe})`, "gi"), "<mark>$1</mark>"
				);
			  }
          }
        });
        noResults.style.display = any ? "none" : "";
      });

      // Selection
      list.addEventListener("mousedown", e => {
        e.preventDefault();
        const li = e.target.closest("li[data-value]");
        if (!li || li.classList.contains("no-results")) return;
        const val = li.dataset.value;
        display.value = val;
        closePanel();
        onSelect(val);
      });

      // Focus search
      search.focus();
    });
  }

  return wrapper;
}

//TuanBA~AddDataQualityScreenFunction~20260224~END

// NGUYENLT~20260414~Document Management Function
async function fnDownloadGuide() {
    let l_MenuCode = gAllObj["CurrentMeta"]["MyMenu"];
    if (!l_MenuCode) {
        alert("Không xác định được mã màn hình!");
        return;
    }
    // Use cached metadata instead of querying database
    let guidePath = "";
    if (gAllObj['UserPrivileges']['GetUserMenu']['MenuObj'][l_MenuCode]['Document']) {
        guidePath = gAllObj['UserPrivileges']['GetUserMenu']['MenuObj'][l_MenuCode]['Document'];
    }
    if (guidePath) {
        if (guidePath.startsWith('http')) {
            window.open(guidePath, '_blank');
        } else {
            let filename = guidePath
                .replace('C:/gov_document/', '')
                .replace('C:/UPLOAD/', '')
                .replace('/UPLOAD/', '');
            let downloadUrl = "/downloadDocument?filename=" + encodeURIComponent(filename) + "&SocketId=" + socket.id;
            
            fetch(downloadUrl)
                .then(response => {
                    if (response.status === 401 || response.status === 403) {
                        response.json().then(err => {
                            if (typeof toastr !== "undefined") {
                                toastr.warning(err.error || "Bạn không có quyền tải file này.");
                            } else {
                                alert(err.error || "Bạn không có quyền tải file này.");
                            }
                        });
                    } else if (response.ok) {
                        response.blob().then(blob => {
                            const url = window.URL.createObjectURL(blob);
                            const a = document.createElement('a');
                            a.style.display = 'none';
                            a.href = url;
                            let finalName = filename;
                            const cd = response.headers.get("content-disposition");
                            if (cd && cd.indexOf("filename=") !== -1) {
                                let parts = cd.split("filename=");
                                if (parts.length > 1) {
                                    finalName = parts[1].replace(/"/g, "");
                                }
                            }
                            a.download = finalName;
                            document.body.appendChild(a);
                            a.click();
                            window.URL.revokeObjectURL(url);
                        });
                    } else {
                        if (typeof toastr !== "undefined") {
                            toastr.error("Lỗi khi tải file từ máy chủ.");
                        } else {
                            alert("Lỗi khi tải file từ máy chủ.");
                        }
                    }
                })
                .catch(err => {
                    console.error("Lỗi tải file:", err);
                    if (typeof toastr !== "undefined") toastr.error("Lỗi kết nối khi tải file");
                });
        }
    } else {
        alert("Màn hình này chưa có tài liệu hướng dẫn.");
    }
}
