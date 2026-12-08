var gChartUpload;
gFlagFilter=1;
gReportFlagFilter=0;
var gSimulation;
var gAllValues={};
gAllValues["SQLReportEditor"]="";
gAllValues["SQLCellEditor"]="";
gAllValues["ReportSourceSystem"]="BI";
gAllValues["CurrentRowid"]="";
gAllValues["FlagChangeRelation"]="N";
gAllValues["FlagRefreshRelation"]="N";
gAllValues["CurrentUrl"]=window.location.href;
gAllValues["TreeChartSim"]={};
gAllValues["CurrentStatusValue"]="";
gAllObj["timeRetDualRMCIF"]=Date.now();
gAllObj["timeRetDualRMACC"]=Date.now();
gAllObj["timeDualRMCIF"]=Date.now();
gAllObj["timeDualRMACC"]=Date.now();

gAllObj["allDualListRMCIF"]=[];
gAllObj["allDualListRMACC"]=[];
gAllObj["arrDualListRMCIF"]=[];
gAllObj["arrDualListRMACC"]=[];
gAllObj["arrDualFinalRMCIF"]=[];
gAllObj["arrDualFinalRMACC"]=[];
gAllObj["retDualListRMCIF"]=[];
gAllObj["retDualListRMACC"]=[];
gAllObj["myDialogOrgHTML"]="";
gAllObj["AllUserMenuDone"]=[];
gAllObj["AllUserMenuTabsDone"]={};
gAllObj["AllUserTabFlag"]=0;
gAllObj["AllUserFinalTab"]="";
gAllObj["AllUserFinalTabForm"]="";
gAllObj["AllUserUpdateTabsOrg"]={"INSERT":{},"UPDATE":{}};
gAllObj["AllUserUpdateTabs"]=gAllObj["AllUserUpdateTabsOrg"];
gAllObj["AllUserMenuTabs"]=
{
  "GetUserCode":"GetUserCode",
  "GetUserTable":"GetUserTable",
  "GetUserField":"GetUserField",
  "GetReport":"GetReport",
  "GetTableRules":"GetTableRules",
  "GetTableTabs":"GetTableTabs"
};
gAllObj["CurrentTabsOn"]=0;
gAllObj["CurrentData2Meta"]={};
gAllObj["CurrentMeta"]={"MyTable":"","MyView":"","MyDesc":"","MyMenu":"","MyMenuType":"","MyCurrentTableObj":{},"MySelectedValue":""};
gAllObj["FlagHasFormData"]=0;
gAllObj["CurrentTab"]=0;
gAllObj["MainTableName"]="CPGTB_SALEPHONE_LOG001";
gAllObj["TableUpdate"]={};
gAllObj["TableData"]={};
gAllObj["TableData"]["Delete"]={};
gAllObj["TableData"]["Final"]={};
gAllObj["Login"]={};
gAllObj["ChartOptions"]={};
gAllObj["ChartOptions"]["width"]=1024;
gAllObj["ChartOptions"]["height"]=1024;
gAllObj["ChartOptions"]["Level"]=10;
gAllObj["ChartOptions"]["RadiusDiff"]=15;
gAllObj["ChartOptions"]["RadiusMain"]=12;
gAllObj["ChartOptions"]["RadiusMin"]=8;
gAllObj["ChartOptions"]["RadiusMax"]=14;
gAllObj["ChartOptions"]["LinkStrength"]=-120;
gAllObj["ChartOptions"]["LinkLength"]=120;
gAllObj["KeyVal"]={};
gAllObj["KeyVal"]["TreeType"]="Full";
gAllObj["KeyVal"]["NodeColors"]=[];
gAllObj["KeyVal"]["NodeColors"][0]="rgba(231, 37, 35, 1)";
gAllObj["KeyVal"]["NodeColors"][1]="rgba(231, 97, 35, 1)";
gAllObj["KeyVal"]["NodeColors"][2]="rgba(231, 37, 95, 1)";
gAllObj["KeyVal"]["NodeColors"][3]="rgba(231, 97, 95, 1)";
gAllObj["KeyVal"]["NodeColors"][4]="rgba(171, 37, 35, 1)";
gAllObj["KeyVal"]["NodeColors"][5]="rgba(171, 97, 35, 1)";
gAllObj["KeyVal"]["NodeColors"][6]="rgba(171, 37, 95, 1)";
gAllObj["KeyVal"]["NodeColors"][7]="rgba(171, 97, 95, 1)";
gAllObj["KeyVal"]["NodeColors"][8]="rgba(231, 37, 35, 0.75)";
gAllObj["KeyVal"]["NodeColors"][9]="rgba(231, 77, 35, 0.5)";
gAllObj["KeyVal"]["NodeColors"][10]="rgba(120, 0, 0, 1)";
gAllObj["KeyVal"]["NodeColors"][11]="rgba(160, 0, 0, 1)";
gAllObj["KeyVal"]["NodeColors"][12]="rgba(200, 0, 0, 1)";
gAllObj["KeyVal"]["NodeColors"][13]="rgba(240, 0, 0, 1)";
gAllObj["KeyVal"]["NodeColors"][14]="rgba(120, 0, 120, 1)";
gAllObj["KeyVal"]["NodeColors"][15]="rgba(160, 0, 120, 1)";
gAllObj["KeyVal"]["NodeColors"][16]="rgba(200, 0, 120, 1)";
gAllObj["KeyVal"]["NodeColors"][17]="rgba(240, 0, 120, 1)";
gAllObj["KeyVal"]["NodeColors"][18]="rgba(160, 120, 0, 1)";
gAllObj["KeyVal"]["NodeColors"][19]="rgba(200, 0, 0, 1)";
gAllObj["KeyVal"]["NodeColors"][20]="rgba(118, 0, 120, 1)";
gAllObj["KeyVal"]["NodeColors"][21]="rgba(0, 96, 185, 1)";
gAllObj["KeyVal"]["NodeColors"][22]="rgba(221, 82, 0, 1)";
gAllObj["KeyVal"]["NodeColors"][23]="rgba(0, 120, 0, 1)";
gAllObj["KeyVal"]["NodeColors"][24]="rgba(0, 166, 0, 1)";
gAllObj["KeyVal"]["NodeColors"][25]="rgba(125, 0, 72, 1)";
gAllObj["KeyVal"]["NodeColors"][26]="rgba(205, 40, 103, 1)";
gAllObj["ReportData"]={};
gAllObj["ReportMeta"]={};
gAllObj["SpecialData"]={};
gAllObj["CurrentColorCols"]={"20":"20"};
gAllObj["BackgroundColor"]={"red":"rgba(207,0,15,0.6)","green":"rgba(50,168,82,0.6)","blue":"rgba(15,15,200,0.6)","yellow":"rgba(247,232,10,0.6)","orange":"orange","black":"black","grey":"grey"};
gAllObj["SpecialData"]["ORDERKEY"]=
{
    "VWSEC_USERROLE_MENU":"A.MENU_SEQ",
    "VWSEC_USERROLE_MENUFIELDS":"A.TABLE_CODE,A.SEQ",
    "VWSEC_USERROLE_MENUCODES":"A.PURPOSE_CODE,A.LOV_SEQ"
};
/*
gAllObj["GetAllUserArray"] =  {
  condition: 'AND',
  rules: [{
    id: 'price',
    operator: 'less',
    value: 10.25
  }, {
    condition: 'OR',
    rules: [{
      id: 'category',
      operator: 'equal',
      value: 2
    }, {
      id: 'category',
      operator: 'equal',
      value: 1
    }]
  }]
};
*/

        
gAllObj["GetAllUserArray"]=
[
  {TableName:"VWSEC_USERROLE_MENUAUTHSTATUS",Code:"GetMenuStatus",Order:"ORDER BY A.MENUCODE,A.MYSEQ"},  
  {TableName:"VWSEC_USERROLE_MENU",Code:"GetUserMenu",Order:"ORDER BY A.MENU_SEQ"},
  {TableName:"VWSEC_USERROLE_MENUTABLES",Code:"GetUserTable"},
  {TableName:"VWSEC_USERROLE_MENUCODES",Code:"GetUserCode",Order:"ORDER BY A.PURPOSE_CODE,A.LOV_SEQ"},
  {TableName:"VWSEC_USERROLE_MENUFIELDS",Code:"GetUserField",Order:"ORDER BY A.TABLE_CODE,A.SEQ"},
  {TableName:"VWSEC_USERROLE_REPORTS",Code:"GetReport"},
  {TableName:"VWSEC_USERROLE_MENUTABLERULES",Code:"GetTableRules"},
  {TableName:"VWSEC_USERROLE_MENUTABS001",Code:"GetTableTabs"},
  {TableName:"VWMETA_WFW_TABLE001",Code:"GetWorkflowMeta",Order:"ORDER BY A.TABLE_CODE,A.SEQ"}  ,
  //TuanBA3~20221209~GetRolePrivileges
  {TableName:"VWSEC_ONLYROLE_PRIVILEGES",Code:"GetRolePrivileges",Order:"ORDER BY A.ROLE_CODE "},
  //TuanBA3~20221209~GetRolePrivileges 
];
gAllObj["GlobalCharts"]={};
gAllObj["SampleCharts"]={};
gAllObj["SampleCharts"]["RadialChart001"] = {
          series: [0, 0, 0],
          chart: {
            width: 300,
            height: 300,
            type: 'radialBar',
        },
        plotOptions: {
          radialBar: {
            dataLabels: {
              name: {
                fontSize: '22px',
              },
              value: {
                fontSize: '16px',
              },
              total: {
                show: true,
                label: 'Thời gian',
                formatter: function (w) {
                  // By default this function returns the average of all series. The below is just an example to show the use of custom formatter function
                  return fnGetTimeDiff()+" giây...";
                }
              }
            }
          }
        },
        texts: ['Data','Check','File'],
        labels: ['Data','Check','File'],
        };
gAllObj["SampleCharts"]["ProgressForceChart001"]=
{
  "nodes": [
    {
      "id": "a", "group": 1,
      "pieChart" : [
        { "color": 1, "percent": 40 },
        { "color": 2, "percent": 20 },
        { "color": 3, "percent": 20 },
        { "color": 4, "percent": 20 }
      ]
    },
    {
      "id": "b", "group": 2,
      "pieChart" : [
        { "color": 1, "percent": 33.33 },
        { "color": 2, "percent": 33.34 },
        { "color": 3, "percent": 33.33 }
      ]
    },
    {
      "id": "c", "group": 3,
      "pieChart" : [
        { "color": 1, "percent": 25 },
        { "color": 2, "percent": 25 },
        { "color": 3, "percent": 25 },
        { "color": 4, "percent": 25 }
      ]
    },
    {
      "id": "d", "group": 4,
      "pieChart" : [
        { "color": 1, "percent": 33.33 },
        { "color": 3, "percent": 33.33 },
        { "color": 4, "percent": 33.34 }
      ]
    },
    {
      "id": "e", "group": 1,
      "pieChart" : [
        { "color": 1, "percent": 100 }
      ]
    },
    {
      "id": "f", "group": 1,
      "pieChart" : [
        { "color": 1, "percent": 100 }
      ]
    },
    {
      "id": "g", "group": 2,
      "pieChart" : [
        { "color": 2, "percent": 50 },
        { "color": 3, "percent": 50 }
      ]
    },
    {
      "id": "h", "group": 3,
      "pieChart" : [
        { "color": 2, "percent": 50 },
        { "color": 3, "percent": 50 }
      ]
    },
    {
      "id": "i", "group": 4,
      "pieChart" : [
        { "color": 4, "percent": 100 }
      ]
    },
    {
      "id": "i1", "group": 4,"radius":10,
      "pieChart" : [
        { "color": 1, "percent": 100 }
      ]
    },
    {
      "id": "i2", "group": 4,"radius":10,
      "pieChart" : [
        { "color": 2, "percent": 100 }
      ]
    },
    {
      "id": "i3", "group": 4,"radius":10,
      "pieChart" : [
        { "color": 3, "percent": 100 }
      ]
    },
    {
      "id": "i4", "group": 4,"radius":10,
      "pieChart" : [
        { "color": 3, "percent": 100 }
      ]
    },
    {
      "id": "i5", "group": 4,"radius":10,
      "pieChart" : [
        { "color": 3, "percent": 100 }
      ]
    }

  ],
  "links": [
    {"source": "a", "target": "b", "value": 5},
    {"source": "a", "target": "c", "value": 5},
    {"source": "a", "target": "d", "value": 5},
    {"source": "a", "target": "e", "value": 5},
    {"source": "a", "target": "f", "value": 5},
    {"source": "b", "target": "c", "value": 15},
    {"source": "b", "target": "g", "value": 10},
    {"source": "c", "target": "d", "value": 5},
    {"source": "c", "target": "h", "value": 9},
    {"source": "d", "target": "i", "value": 5},
    {"source": "e", "target": "f", "value": 5},
    {"source": "h", "target": "g", "value": 6},
    {"source": "i1", "target": "i", "value": 5},
    {"source": "i2", "target": "i", "value": 5},
    {"source": "i3", "target": "i", "value": 5},
    {"source": "i4", "target": "i", "value": 5},
    {"source": "i5", "target": "i", "value": 5},    
  ]
};

gAllObj["UploadProgressOrg"]=[
      {primaryColor: "#1991EB", secondaryColor: "#EAF3FB", progress: "30", labelText: "Tải file"},
      {primaryColor: "#0154C8", secondaryColor: "#ECEDFF", progress: "0", labelText: "Kiểm tra"},
      {primaryColor: "#9B0696", secondaryColor: "#FBECFF", progress: "0", labelText: "Xử lý"},
    ];
gAllObj["UploadCountOrg"]=
{
  "upload":{"done":0,"sum":100},
  "check":{"done":0,"sum":100},
  "insert":{"done":0,"fail":0,"sum":100}
};
gAllObj["UploadCount"]=gAllObj["UploadCountOrg"];    
gAllObj["UploadProgressOrg2"]=
{
  type: "doughnut",
  data: {
    datasets: [
      {
        data: [
          0,
          100
        ],
        backgroundColor: [
          "#F7464A",
          "#46BFBD"
        ],
        
      },
      {
        data: [
          0,
          100
        ],
        backgroundColor: [
          "#F7464A",
          "#46BFBD"
        ],
      },
      {
        data: [
          0,
          100
        ],
        backgroundColor: [
          "#F7464A",
          "#46BFBD"
        ],
        
      },
      {
        data: [
          0,
          100
        ],
        backgroundColor: [
          "#F7464A",
          "#46BFBD"
        ],
        
      }
    ],
    labels: [
      "Red",
      "Green"
    ]
  },
  options: {
    responsive: true
  }
};    
gAllObj["UploadProgress"]=gAllObj["UploadProgressOrg"];
gAllObj["UploadProgress2"]=gAllObj["UploadProgressOrg2"];    
gAllObj["UserPrivileges"]={};
// 20261121: a role without any menu never gets GetUserMenu filled; code all over the shell reads its MenuObj
gAllObj["UserPrivileges"]["GetUserMenu"]={"MenuObj":{},"MenuArr":[],"MenuOrg":[],"MenuTable":{}};

gAllObj["UserPrivileges"]["WorkflowStatus"]={};
gAllObj["UserPrivileges"]["WorkflowStatus"]["MyArr"]=
[
        {
          "value":"SUBMIT",
          "label":"SUBMIT - Trình duyệt",
          "desc": "SUBMIT - Trình duyệt"          
        },
        {
          "value":"CANCEL",
          "label":"CANCEL - Hủy bỏ",
          "desc": "CANCEL - Hủy bỏ"          
        },        
];
gAllObj["UserPrivileges"]["WorkflowStatus"]["MyField"]="MYSTATUS";
gAllObj["UserPrivileges"]["WorkflowStatus"]["MyKey"]=
        {
          "SUBMIT":"Green",
          "CANCEL":"Red" 
        };

gAllObj["UserPrivileges"]["CurrentLOVs"]={};        
gAllObj["UserPrivileges"]["CurrentLOVs"]["MyField"]="PURPOSE";
gAllObj["UserPrivileges"]["CurrentLOVs"]["MyKey"]=gAllObj["UserPrivileges"]["WorkflowStatus"]["MyKey"];
gAllObj["UserPrivileges"]["CurrentLOVs"]["MyArr"]=gAllObj["UserPrivileges"]["WorkflowStatus"]["MyArr"];

gAllObj["Users"]=
{
  "HIENTT": {"pwd":"123123","name":"Trần Thu Hiền - VRB"},
  "VANPQ": {"pwd":"123123","name":"Phạm Quỳnh Vân - VRB"},
  "HONGDT": {"pwd":"123123","name":"Đặng Thu Hồng - VRB"},
  "HOANGTH2": {"pwd":"123123","name":"Trần Hữu Hoàng"},
  "MINHTTN": {"pwd":"123123","name":"Trịnh Thị Ngọc Minh"},
  "ADMIN001": {"pwd":"123123","name":"Quản trị viên 001"}
}

function fnCommonRowFormatter(row){
        var l_ColorCols=gAllObj["CurrentColorCols"];
        var l_gBGColor=gAllObj["BackgroundColor"];
        l_data=row.getData();
        //fnSysLog("fnCommonRowFormatter~l_data="+JSON.stringify(l_data));
        for (var l_key in l_ColorCols)
        {
          if (l_data.hasOwnProperty(l_key))
          {
            var l_org_value = l_data[l_key];
            if (l_org_value==null)
            {
              return ;
            }  
            var l_value=l_org_value.toLowerCase();
            
            
            if(l_gBGColor.hasOwnProperty(l_value)){
                fnSysLog("fnCommonRowFormatter~l_value="+l_value);
                row.getElement().style.backgroundColor =l_gBGColor[l_value];
            }

          }
        
        }
        /*
        if(row.getData().col == "blue"){
            row.getElement().style.backgroundColor = "#1e3b20";
        */
    }
function fnCommonFormatter(cell)
{
      var l_gBGColor=gAllObj["BackgroundColor"];  
      var l_org_value = cell.getValue();
     //var l_org_value =(cell.getValue() || "").trim()
      var l_org_Colname=cell.getColumn().getField();
      var l_org_ColTitle=cell.getColumn().getDefinition().title;
		//TuanBA~VNPT~HighlightFilteringText~20251009~BEGIN
		//var l_header_filter = cell.getColumn().getHeaderFilterValue();
		//if(l_header_filter){
		//	l_header_filter = l_header_filter.trim();
		//	l_org_value = l_org_value.replaceAll(l_header_filter, "<span style=background:yellow>"+l_header_filter+"</span>");
		//}
		
		//TuanBA~VNPT~HighlightManatoryCells~20251208~BEGIN
		var l_org_ColValidator=cell.getColumn().getDefinition().validator;
		if(l_org_ColValidator){
			if(!l_org_value){
				cell.getElement().style.backgroundColor="#fee2e2";
			}
		}
		
		//TuanBA~VNPT~FixCannotSearch~20260127~BEGIN
		if(!gAllObj["ColumnTriggerMenu"])gAllObj["ColumnTriggerMenu"] = [];
		//TuanBA~VNPT~FixCannotSearch~20260127~END
		
		if(gAllObj["ColumnTriggerMenu"].indexOf(gAllObj["CurrentMeta"]["MyMenu"]) != -1){
			const listFieldsWithData = gAllObj['UserPrivileges']['GetUserField']['TableFull'][gAllObj["CurrentMeta"]["MyView"]];
			const l_Trigger = gAllObj["UserPrivileges"]["GetColumnTrigger"];
			const l_Menu = gAllObj["CurrentMeta"]["MyMenu"];
			const l_ViewName = gAllObj["CurrentMeta"]["MyView"];
			const l_Index = cell.getField();
			if(l_Trigger[l_Menu].hasOwnProperty(l_ViewName)){
				if(listFieldsWithData[l_Index]){
					if(l_Trigger[l_Menu][l_ViewName].hasOwnProperty(listFieldsWithData[l_Index][5])){
					const l_TriggerColList = l_Trigger[l_Menu][l_ViewName][listFieldsWithData[l_Index][5]]
					const tempIndexObj = Object.keys(gTable.getColumnDefinitions()).map((key) => Number(gTable.getColumnDefinitions()[key]["field"]));
					// Get the mapping of Required field indices
					let requiredFieldsToMap;
					if(l_TriggerColList[cell.getValue()]){
					 requiredFieldsToMap = l_TriggerColList[cell.getValue()]["TriggerColumnCodeRequired"];
					}else{
					requiredFieldsToMap = [];
					}
					const requiredMapping = mapFieldsToIndices(listFieldsWithData, requiredFieldsToMap);                  
					  
					// Return array of Required field indices
					const triggerColumnCodeRequiredIndices = requiredFieldsToMap.map(fieldName => 
						requiredMapping[fieldName] ? requiredMapping[fieldName].index : null
					);
						  
					//Highlight mandatory fields
					triggerColumnCodeRequiredIndices.forEach((orgKey) => {
						try{
							const tempIndex = Object.keys(tempIndexObj).find(key => tempIndexObj[key] == orgKey);
						//if(!cell.getRow()['_row']['cells'][tempIndex].getValue()){
							cell.getRow()['_row']['cells'][tempIndex].getElement().style.backgroundColor = "#fee2e2";
						//}
						}catch(e){
							console.log("ErrorHighlightMandatoryFields~" + e)
						}
					  });
					}
				}
			}
		}
		//TuanBA~VNPT~HighlightManatoryCells~20251208~END
		
		if(l_org_value){
			var searchMask = cell.getColumn().getHeaderFilterValue();
			if(searchMask){				
				searchMask = searchMask.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');				
				var regEx = new RegExp(searchMask, "ig");
				//TuanBA~VNPT~ExcludeDropdownList~20251105~BEGIN
				//l_org_value = l_org_value.replace(regEx,(match) => {var replaceMask = "<span style=background:yellow>"+match+"</span>";return replaceMask;});
				if(cell._cell.column.definition.editorParams){
					if(!cell._cell.column.definition.editorParams.values[l_org_value]){
						l_org_value = l_org_value.replace(regEx,(match) => {var replaceMask = "<span style=background:yellow>"+match+"</span>";return replaceMask;});
					}
				}else{
					l_org_value = l_org_value.replace(regEx,(match) => {var replaceMask = "<span style=background:yellow>"+match+"</span>";return replaceMask;});
				}
				//TuanBA~VNPT~ExcludeDropdownList~20251105~END
			}
			//TuanBA~VNPT~HighlightTextForCHENHLECH~20260106~BEGIN
			if(gAllObj["CurrentMeta"]["MyMenu"] == 'CountEtltbl'
				|| gAllObj["CurrentMeta"]["MyMenu"] == 'CountCdcbl'){
				if(gAllObj['UserPrivileges']['GetUserField']['TableFull'][gAllObj["CurrentMeta"]["MyView"]][l_org_Colname][5] == "CHENH_LECH"){
					if(l_org_value != 0){
						let replaceMask = "<span style=background:yellow>"+l_org_value+"</span>";
						return replaceMask;
					}
				}
			}
			//TuanBA~VNPT~HighlightTextForCHENHLECH~20260106~END
		}
		//TuanBA~VNPT~HighlightFilteringText~20251009~END
      try 
      {
        l_fldnum=parseInt(l_org_Colname)-1;
        l_ArrFieldList=gAllArr["DefTableFields"]["MainTable"];
        l_fldColDef=l_ArrFieldList[l_fldnum];
		//TuanBA~VNPT~ReadOnlyAndHideColumnBasedOnParameter~20251031~ReadOnlySelectValue~BEGIN
        var objectValue = cell._cell.column.definition.editorParams.values;
        var displayValue = objectValue[l_org_value] || "";
        //TuanBA~VNPT~ReadOnlyAndHideColumnBasedOnParameter~20251031~ReadOnlySelectValue~END
        //fnSysLog("formatter~l_org_value="+l_org_value);
        //fnSysLog("formatter~l_org_Colname="+l_org_Colname);
        //fnSysLog("formatter~l_fldColDef="+l_fldColDef);
        //fnSysLog("formatter~l_org_ColTitle="+l_org_ColTitle);          
      }
      catch (e)
      {
		//TuanBA~VNPT~ReadOnlyAndHideColumnBasedOnParameter~20251031~ReadOnlySelectValue~BEGIN
        //fnSysLog("formatter~error="+e);
		//TuanBA~VNPT~ReadOnlyAndHideColumnBasedOnParameter~20251031~ReadOnlySelectValue~END
        return l_org_value;  
      }
      l_MyTable=gAllObj["CurrentMeta"]["MyTable"];
      
	   // if ( (l_MyTable !="LOGTB_UPLOAD_MULTIPLE001"))
      // {
         // //TUNGHT ADDED TO FIX XSS STORED ERROR 22DEC23 START
		  // if ((l_org_value != null || l_org_value != undefined) )
			// {
				// l_org_value= l_org_value.toString().replace(/[<]/g,"&#039" );
				// //return l_org_value;
				// //l_org_value = "test" + l_org_value;
				// //l_org_value = l_org_value.replace(/[&<"']/g,"_");
			// }
 
        // return l_org_value;
      // }
      if ((l_org_Colname=="5")&&(l_MyTable=="LOGTB_UPLOAD_MULTIPLE001"))
      {
        fnSysLog("Hyperlink="+gAllValues["CurrentUrl"]); 
        //l_Link=gAllValues["CurrentUrl"]+"download/"+l_org_value;
		//TUNGHT CHANGED GET LINK DOUNLOAD FROM IMPORT 21JUN23 START
		l_org_value=l_org_value.replace(/ /g,"_");
	
		l_onclick = "onclick=downloadImportFile('"+l_org_value+"') ";
		
        l_org_value=        "<a href='#' " + l_onclick + "  >" + l_org_value + "</a>";
		//TUNGHT CHANGED GET LINK DOUNLOAD FROM IMPORT 21JUN23 END
        return l_org_value;
      } 
	  
	 
	  //TuanBA~VNPT~ReadOnlyAndHideColumnBasedOnParameter~20251031~ReadOnlySelectValue~BEGIN 
      //if (!gAllObj["UserPrivileges"].hasOwnProperty("WorkflowStatus"))
      //{
      //  return l_org_value;
      //}
	  //
      //if ((l_org_value==null)||(l_fldColDef!=gAllObj["UserPrivileges"]["WorkflowStatus"]["MyField"]))
      //{
      //  return l_org_value;
      //}
      //var l_value=l_org_value.toUpperCase();
	  //TuanBA~VNPT~ReadOnlyAndHideColumnBasedOnParameter~20251031~ReadOnlySelectValue~END
      //TuanBA~VNPT~Commented~20251103~END
      //if (gAllObj["UserPrivileges"]["WorkflowStatus"]["MyKey"].hasOwnProperty(l_value))
      //{
      //  l_org_color=gAllObj["UserPrivileges"]["WorkflowStatus"]["MyKey"][l_value];
      //  l_color=l_org_color.toLowerCase();
      //  //fnSysLog("formatter~l_color="+l_color);
      //  if(l_gBGColor.hasOwnProperty(l_color)){
      //      //fnSysLog("formatter~l_value="+l_color);
      //      cell.getElement().style.backgroundColor=l_gBGColor[l_color];
      //  }        
      //}
	  //TuanBA~VNPT~Commented~20251103~END
	  
	  //TuanBA~VNPT~ReadOnlyAndHideColumnBasedOnParameter~20251031~ReadOnlySelectValue~BEGIN      
      // return l_org_value;
      if(displayValue){
        return displayValue;
      }
      else{
        return l_org_value;
      }
      //TuanBA~VNPT~ReadOnlyAndHideColumnBasedOnParameter~20251031~ReadOnlySelectValue~END
}
function fnMenuChangeTableFromStatus(pClass,pPurpose)
{
    l_purposeArr=gAllObj["UserPrivileges"]["GetMenuMatrix"]["MatrixPurpose"];  
}
function fnMenuTablePrepare(pClass)
{
    l_ObjTableDef=JSON.parse(JSON.stringify(gAllObj["UserPrivileges"]["GetUserField"]["TableDefArray"])); 
    l_ObjMenuTable=JSON.parse(JSON.stringify(gAllObj["UserPrivileges"]["GetUserMenu"]["MenuTable"])); 
    l_ObjDescTable=JSON.parse(JSON.stringify(gAllObj["UserPrivileges"]["GetUserTable"]["TableList"])); 
    l_ObjTableField=JSON.parse(JSON.stringify(gAllObj["UserPrivileges"]["GetUserField"]["TableFieldArray"]));   
    l_MyTable=l_ObjMenuTable[pClass]["MyTable"];
    l_MyView=l_ObjMenuTable[pClass]["MyView"];
    //fnSysLog("l_MyView..."+l_MyView);
    

    if ((l_ObjTableDef.hasOwnProperty(l_MyView))&&(l_ObjDescTable.hasOwnProperty(l_MyView))&&(l_ObjTableField.hasOwnProperty(l_MyView)))
    {
      l_Mode=gAllObj["Flags"]["ClientMode"];
      gAllObj["CurrentMeta"]["MyTable"]=l_MyTable;  
      gAllObj["CurrentMeta"]["MyView"]=l_MyView;  

      
      for (i=0;i<l_ObjTableDef[l_MyView].length;i++)
      {
        //fnSysLog("i="+i);
        if (l_ObjTableDef[l_MyView][i].hasOwnProperty("editorParams"))
        {
            //fnSysLog("Has LOV for i="+i);  
            l_tempObj=JSON.parse(JSON.stringify(l_ObjTableDef[l_MyView][i]));
            l_TempJsonObj=
            { 
              "field":l_tempObj.field 
              ,"sorter":l_tempObj.sorter
              ,"title":l_tempObj.title
              ,"hozAlign":l_tempObj.hozAlign
              ,"headerFilter":l_tempObj.headerFilter
              // NGUYENLT~PII autocomplete ADD HEADER PARAMETER
              ,"headerFilterParams":l_tempObj.headerFilterParams
              // NGUYENLT~PII autocomplete END ADD HEADER PARAMETER
              ,"editor":l_tempObj.editor
              ,"editorParams":l_tempObj.editorParams
              ,"formatter":fnFormatDataSource
              ,cellContext:fnCheckCellDblClick
            };
            l_ObjTableDef[l_MyView][i]=JSON.parse(JSON.stringify(l_TempJsonObj));
        }
        else 
        {
          if ((l_MyTable=="LOGTB_UPLOAD_MULTIPLE001")&&(i==5))  
          {
            //fnSysLog("Has Hyperlink for i="+i);  
            l_tempObj=JSON.parse(JSON.stringify(l_ObjTableDef[l_MyView][i]));
            l_TempJsonObj=
            { 
              "field":l_tempObj.field 
              ,"sorter":l_tempObj.sorter
              ,"title":l_tempObj.title
              ,"hozAlign":l_tempObj.hozAlign
              ,"headerFilter":l_tempObj.headerFilter
              ,"editor":l_tempObj.editor
              ,"editorParams":l_tempObj.editorParams
              ,"formatter":"link" 
              ,"formatterParams":{
                  labelField:l_tempObj.field,
                  urlPrefix:"http://localhost:8080/download/",
                  target:"_blank",
              }
              ,cellContext:fnCheckCellDblClick
            };
            l_ObjTableDef[l_MyView][i]=JSON.parse(JSON.stringify(l_TempJsonObj));
          } 
        }
      }
      l_DefTable=l_ObjTableDef[l_MyView];
      l_DescTable=l_ObjDescTable[l_MyView];
      gAllObj["CurrentMeta"]["MyDesc"]=l_DescTable;
      //fnSysLog("l_DescTable..."+l_DescTable);
      //fnSysLog("l_DefTable..."+JSON.stringify(l_DefTable));
      $("#divTableName001").html(l_DescTable);
      gAllArr["DefTables"]["MainTable"]=JSON.parse(JSON.stringify(l_DefTable));
      gAllArr["DataTables"]["MainTable"]=[];
      gAllArr["DefTableFields"]["MainTable"]=l_ObjTableField[l_MyView];

      
    }
}
function fnMenuClick(pClass)
{
	//TuanBA3~20230417~ClearReportTableBeforeLoading~BEGIN
    if(gTable){
      gTable.setData([]);
	  
    }
    //TuanBA3~20230417~ClearReportTableBeforeLoading~END
	
	 //fnSysLog("12345..."+pClass);
	// alert('1122');
   fnSysLog("Running..."+pClass);
  gAllObj["AllUserTabFlag"]=0;

  gAllObj["CurrentTabsOn"]=0;
   gAllObj["CurrentMeta"]["MyMenu"]=pClass;
          $( "#MainTabs001" ).tabs
        (
          {activate:fnTabClick},
          {active: 0}
        );      
  
  $("#btnDismiss").click();
  l_ObjTableDef=JSON.parse(JSON.stringify(gAllObj["UserPrivileges"]["GetUserField"]["TableDefArray"])); 
  l_ObjMenuTable=JSON.parse(JSON.stringify(gAllObj["UserPrivileges"]["GetUserMenu"]["MenuTable"])); 
  l_ObjDescTable=JSON.parse(JSON.stringify(gAllObj["UserPrivileges"]["GetUserTable"]["TableList"])); 
  l_ObjTableField=JSON.parse(JSON.stringify(gAllObj["UserPrivileges"]["GetUserField"]["TableFieldArray"])); 

  l_ObjMenuMatrix={};
  if (gAllObj["UserPrivileges"].hasOwnProperty("GetMenuMatrix"))
  {
   // fnSysLog("GetMenuMatrix..."+JSON.stringify(gAllObj["UserPrivileges"]["GetMenuMatrix"]["MatrixMenuItem"]));
    l_ObjMenuMatrix=JSON.parse(JSON.stringify(gAllObj["UserPrivileges"]["GetMenuMatrix"]["MatrixMenuItem"]));
  }  
  if (l_ObjMenuMatrix.hasOwnProperty(pClass))
  {
    l_CurrentMatrix=l_ObjMenuMatrix[pClass];
    gAllObj["UserPrivileges"]["CurrentLOVs"]["MyArr"]=[];
    gAllObj["UserPrivileges"]["CurrentLOVs"]["MyKey"]={};
    for (l_idx=0;l_idx<l_CurrentMatrix.length;l_idx++)
    {
      gAllObj["UserPrivileges"]["CurrentLOVs"]["MyArr"].push
      (
              {
                "value":l_CurrentMatrix[l_idx]["PurposeCode"],
                "label":l_CurrentMatrix[l_idx]["PurposeCode"]+" - "+l_CurrentMatrix[l_idx]["PurposeDesc"],
                "desc": l_CurrentMatrix[l_idx]["PurposeCode"]+" - "+l_CurrentMatrix[l_idx]["PurposeDesc"]        
              }      
      );
      
      gAllObj["UserPrivileges"]["CurrentLOVs"]["MyKey"][l_CurrentMatrix[l_idx]["PurposeCode"]]=l_CurrentMatrix[l_idx]["PurposeDesc"];      
    }

    if (l_CurrentMatrix.length>0)
    {
        fnCommonLOVs(); 
    }
  }


  l_ObjMenuStatus={};
  if (gAllObj["UserPrivileges"].hasOwnProperty("GetMenuStatus"))
  {
    l_ObjMenuStatus=JSON.parse(JSON.stringify(gAllObj["UserPrivileges"]["GetMenuStatus"]["MenuStatusItem"]));
  }  
  gAllObj["CurrentMeta"]["MyCurrentTableObj"]=l_ObjMenuTable;
  gAllObj["CurrentMeta"]["MyMenuType"]="Table";
  if (l_ObjMenuStatus.hasOwnProperty(pClass))
  {
    l_CurrentMenuStatus=l_ObjMenuStatus[pClass];
    gAllObj["UserPrivileges"]["WorkflowStatus"]["MyArr"]=[];
    gAllObj["UserPrivileges"]["WorkflowStatus"]["MyKey"]={};
    for (l_idx=0;l_idx<l_CurrentMenuStatus.length;l_idx++)
    {
      gAllObj["UserPrivileges"]["WorkflowStatus"]["MyArr"].push
      (
              {
                "value":l_CurrentMenuStatus[l_idx]["StatusCode"],
                "label":l_CurrentMenuStatus[l_idx]["StatusCode"]+" - "+l_CurrentMenuStatus[l_idx]["StatusDesc"],
                "desc": l_CurrentMenuStatus[l_idx]["StatusCode"]+" - "+l_CurrentMenuStatus[l_idx]["StatusDesc"]        
              }      
      );
      
      gAllObj["UserPrivileges"]["WorkflowStatus"]["MyKey"][l_CurrentMenuStatus[l_idx]["StatusCode"]]=l_CurrentMenuStatus[l_idx]["Color"];      
    }
    fnWorkflowDisplay();  
  }

  if (!l_ObjMenuTable.hasOwnProperty(pClass))
  {

      fnSysLog("Not Table ...");
      gAllObj["CurrentMeta"]["MyMenuType"]="Report";
      fnReportDisplay ();
  }
  else  
  {
     
    fnMenuTablePrepare(pClass);
    fnTableDisplay ();
  }

  //$('#MainTabs001 a[href="#mytabs-3"]').trigger('click');

  
}
gAllArr["SideMenuJsonText"] =
[
         
        {
          text: "Nhập liệu cho Sale",
          icon: "fa fa-book",
          class:"class-1",
          nodes: 
          [
            {
              text: "Nhập liệu cho Campaign",
              icon: "fa fa-table",
              class:"class-2"
            }
          ]  
        }        
];
gAllArr["TableAction"]=
				        {
				            "Select":"SELECT cast(a.rowid as varchar2(100)) myrowid,a.* FROM CPGTB_SALEPHONE_LOG001 A ",
				            "Where":" ",
				            "GroupBy":" ",
				            "Having":" ",
				            "OrderBy":" ",
				            "Paging":" OFFSET 0 ROWS FETCH NEXT 10000 ROWS ONLY "
				        };

gAllArr["TableActionSS"]=
				        {
				            "Select":"SELECT cast(a.rowid as varchar2(100)) myrowid,a.* FROM CPGTB_SALEPHONE_LOG001 A ",
				            "Where":" ",
				            "GroupBy":" ",
				            "Having":" ",
				            "OrderBy":" ",
				            "Paging":" limit 5000 "
				        };

gAllArr["TableActionAll"]=
{
    "Select":"SELECT cast(a.rowid as varchar2(100)) myrowid,a.* FROM CPGTB_SALEPHONE_LOG001 A ",
    "Where":" ",
    "GroupBy":" ",
    "Having":" ",
    "OrderBy":" ",
    "Paging":""
};

gAllArr["TableActionEditor"]=
{
    "Select":"SELECT cast(a.rowid as varchar2(100)) myrowid,a.* FROM VW_EDITORSQL A ",
    "Where":" ",
    "GroupBy":" ",
    "Having":" ",
    "OrderBy":" ",
    "Paging":""
};

gAllArr["DefTableFields"]["MainTable"]=[];    
gAllArr["DefTableFields"]["CampaignInput"]=
[
  "CAMPAIGN_CODE",
  "SALE_CODE",
  "CUSTOMER_CODE",
  "CUSTOMER_NAME",
  "SUGGESTED_PRODUCT",
  "CALL_SEQUENCE",
  "CALL_STATUS",
  "CALL_REMARKS",
  "MYID",
  "MYTIME"
];            
gAllArr["DefTableFields"]["StockHSX001"]=
[
    "STOCKCODE",
    "TRANDATE",
    "PRICEOPEN",
    "PRICEHIGH",
    "PRICELOW",
    "PRICECLOSE",
    "STOCKVOLUME",
    "COMPANYNAME",
    "REGISTERVOLUME",
    "CURRENTVOLUME",
    "REGISTERDATE",
    "PCTVOLUME",
    "RANKREGVOLUME",
    "FLAGUP"
];

gAllArr["DefTables"]["StockHSX002"]=
[	
		{formatter:"rowSelection", titleFormatter:"rowSelection", hozAlign:"center", headerSort:false, cellClick:fnCheckCellClick},								
		{	field:"StockCode"	,sorter:"string"	,title:"Mã chứng khoán"	,hozAlign:"center"	,headerFilter:"input"	}	,
		{	field:"TranDate"	,sorter:"number"	,title:"Ngày giao dịch"	,hozAlign:"center"	,headerFilter:"input"	}	,
		{	field:"PriceOpen"	,sorter:"number"	,title:"Giá Mở cửa"	,headerFilter:"input"	}	,
		{	field:"PriceHigh"	,sorter:"number"	,title:"Giá Cao nhất"	,headerFilter:"input"	}	,
		{	field:"PriceLow"	,sorter:"number"	,title:"Giá Thấp nhất"	,headerFilter:"input"	}	,
		{	field:"PriceClose"	,sorter:"number"	,title:"Giá Đóng cửa"	,headerFilter:"input"	}	,
		{	field:"StockVolume"	,sorter:"number"	,title:"Khối lượng giao dịch"	,formatter:"money"			,headerFilter:"input"	}	,
		{	field:"CompanyName"	,sorter:"string"	,title:"Tên Doanh nghiệp"	,headerFilter:"input"	}	,
		{	field:"RegisterVolume"	,sorter:"number"	,title:"Khối lượng lưu ký"	,formatter:"money"			,headerFilter:"input"	}	,
		{	field:"CurrentVolume"	,sorter:"number"	,title:"Khối lượng lưu hành"	,formatter:"money"			,headerFilter:"input"	}	,
		{	field:"RegisterDate"	,sorter:"string"	,title:"Ngày lưu ký"	,hozAlign:"center"	,headerFilter:"input"	}	,
		{	field:"PctVolume"	,sorter:"number"	,title:"Tỷ trọng khối lượng"	,hozAlign:"center"	,headerFilter:"input"	}	,
		{	field:"RankRegVolume"	,sorter:"number"	,title:"Phân hạng quy mô"	,formatter:"star"	,formatterParams:"{stars:6}"	,hozAlign:"center"	,headerFilter:"select"	}	,
		{	field:"FlagUp"	,sorter:"number"	,title:"Giá Lên"	,formatter:"tickCross"		,hozAlign:"center"	,headerFilter:"input"	}	
]									
;

gAllArr["DefTables"]["MainTable"]=[];
gAllArr["DefTables"]["StockHSX001"]=
[	
		{formatter:"rowSelection", titleFormatter:"rowSelection", hozAlign:"center", headerSort:false, cellClick:fnCheckCellClick},								
		{	field:"1"	,sorter:"string"	,title:"Mã chứng khoán"	,hozAlign:"center"	,headerFilter:"input",validator:"required"	}	,
		{	field:"2"	,sorter:"number"	,title:"Ngày giao dịch"	,hozAlign:"center"	,headerFilter:"input",validator:"required"	}	,
		{	field:"3"	,sorter:"number"	,title:"Giá Mở cửa"	,headerFilter:"input",validator:"required"	}	,
		{	field:"4"	,sorter:"number"	,title:"Giá Cao nhất"	,headerFilter:"input"	}	,
		{	field:"5"	,sorter:"number"	,title:"Giá Thấp nhất"	,headerFilter:"input"	}	,
		{	field:"6"	,sorter:"number"	,title:"Giá Đóng cửa"	,headerFilter:"input",validator:"required"	}	,
		{	field:"7"	,sorter:"number"	,title:"Khối lượng giao dịch"	,formatter:"money"			,headerFilter:"input"	}	,
		{	field:"8"	,sorter:"string"	,title:"Tên Doanh nghiệp"	,headerFilter:"input"	}	,
		{	field:"9"	,sorter:"number"	,title:"Khối lượng lưu ký"	,formatter:"money"			,headerFilter:"input"	}	,
		{	field:"10"	,sorter:"number"	,title:"Khối lượng lưu hành"	,formatter:"money"			,headerFilter:"input"	}	,
		{	field:"11"	,sorter:"string"	,title:"Ngày lưu ký"	,hozAlign:"center"	,headerFilter:"input"	}	,
		{	field:"12"	,sorter:"number"	,title:"Tỷ trọng khối lượng"	,hozAlign:"center"	,headerFilter:"input"	}	,
		{	field:"13"	,sorter:"number"	,title:"Phân hạng quy mô"	,formatter:"star"	,formatterParams:"{stars:6}"	,hozAlign:"center"	,headerFilter:"select"	}	,
		{	field:"14"	,sorter:"number"	,title:"Giá Lên"	,formatter:"tickCross"		,hozAlign:"center"	,headerFilter:"input"	}	
]									
;


gAllArr["ListOfValues"]={};
gAllArr["ListOfValues"]["ChartType"]=
[
  {
      "value":"SunBurst",
      "label":"SunBurst - Đồ thị đồng tâm",
      "desc":"SunBurst"
  },
  {
      "value":"Tree",
      "label":"Tree - Đồ thị cây",
      "desc":"Tree"
  },
  {
      "value":"Bar",
      "label":"Bar - Đồ thị thanh",
      "desc":"Bar"
  }      
]; 
gAllArr["ListOfValues"]["TreeType"]=
[
  {
      "value":"Full",
      "label":"Full - Đầy đủ",
      "desc":"Full"
  },
  {
      "value":"Table",
      "label":"Table - Chỉ hiện bảng",
      "desc":"Table"
  },
  {
      "value":"PII",
      "label":"PII - Chỉ hiện PII",
      "desc":"PII"
  }      
]; 
gAllArr["ListOfValues"]["ReportList"]=
[
  {
      "value":"RPT001",
      "label":"RPT001 - Báo cáo dự trữ thanh khoản",
      "desc":"Báo cáo dự trữ thanh khoản"
  }
];  
gAllArr["ListOfValues"]["PhoneStatus"]=
[
  {
      "value":"Không liên lạc được",
      "label":"Không liên lạc được",
      "desc":"Khách không nhấc máy, báo nhầm số hoặc thuê bao"
  },
  {
      "value":"Hẹn gọi lại sau",
      "label":"Hẹn gọi lại sau",
      "desc":"Khách hàng nhấc máy nhưng yêu cầu gọi lại lúc khác"
  },
  {
      "value":"Từ chối",
      "label":"Từ chối",
      "desc":"Khách hàng từ chối không mở thẻ"
  },
  {
      "value":"Quan tâm",
      "label":"Quan tâm",
      "desc":"Khách hàng nghe tư vấn, đặt câu hỏi và/hoặc bày tỏ cần suy nghĩ thêm"
  },
  {
      "value":"Đồng ý mua",
      "label":"Đồng ý mua",
      "desc":"Khách hàng đồng ý mở thẻ nhưng chưa nộp hồ sơ"
  },
  {
      "value":"Đã cung cấp một phần thông tin",
      "label":"Đã cung cấp một phần thông tin",
      "desc":"Khách hàng đã nộp một phần hồ sơ (chú thích những hồ sơ còn thiếu ở cột Note bên cạnh)"
  },        
  {
      "value":"Đã cung cấp đủ thông tin",
      "label":"Đã cung cấp đủ thông tin",
      "desc":"Khách hàng đã nộp đủ hồ sơ"
  },                    
];
  

//TuanBA~VNPT~Commented~20251105~BEGIN
//gAllArr["DefTables"]["CampaignInput"]=
//[ 
//    {formatter:"rowSelection", titleFormatter:"rowSelection", hozAlign:"center", headerSort:false, cellClick:fnCheckCellClick}, 
//    { field:"0" ,sorter:"string"  ,title:"RowID", visible:false } ,              
//    { field:"1" ,sorter:"string"  ,title:"Loại số liệu" ,headerFilter:"input",editor:"select", editorParams:
//                {
//                    values:
//                      {
//                        "1. Thực tế":"1. Thực tế (tự động) Dòng tiền thực tế",
//                        "2. Nhu cầu Vốn":"2. Nhu cầu Vốn (nhập liệu) Nhu cầu Vốn",
//                        "3. Biến động Lớn":"3. Biến động Lớn (nhập liệu) Các giao dịch đặc biệt",
//                        "4. Giả định":"4. Giả định",
//                        "5. Thống kê lịch sử":"5. Thống kê lịch sử (tự động) Thống kê lịch sử",
//                        "6. Dự báo": "6. Dự báo (tự động) Sinh ra từ mô hình",
//                        "7. StressTest": "7. StressTest (tự động) Sinh ra từ StressTest",
//                        "8. Trước phê duyệt": "8. Trước phê duyệt: Cho phép chỉnh sửa",
//                        "9. Sau phê duyệt": "9. Sau phê duyệt: Chốt dữ liệu",
//                        "10.Thời gian thực": "10.Thời gian thực: Kết nối Realtime",
//                        "11.Khác": "11.Khác (nhập liệu) Tình huống khác"
//                      }
//                }
//            ,validator:"required",formatter:fnFormatDataSource
//          } ,
//    { field:"2" ,sorter:"string"  ,title:"Nhóm Tài sản" ,headerFilter:"input",editor:"select", editorParams:
//                {
//                    values:
//                      {
//                        "A. Tài sản Có":"Assets",
//                        "B. Tài sản Nợ":"Liabilities",
//                        "C. Vốn chủ sở hữu":"Equity"
//                      }
//                }
//            ,validator:"required" } ,
//    { field:"3" ,sorter:"string"  ,title:"Phân hệ" ,headerFilter:"input",editor:"select", editorParams:
//                {
//                    values:
//                      {
//                        "CASA":"Gửi không kỳ hạn",
//                        "FD":"Gửi có kỳ hạn",
//                        "LN":"Vay",
//                        "MM":"Thị trường tiền tệ",
//                        "FX":"Ngoại hối",
//                        "Bond":"Trái phiếu"
//                      }
//                }
//            ,validator:"required" } ,                        
//    { field:"4" ,sorter:"string"  ,title:"Tên Dòng tiền" ,headerFilter:"input" } ,
//    { field:"5" ,sorter:"string"  ,title:"Từ ngày"  ,headerFilter:"input" } ,
//    { field:"6" ,sorter:"string"  ,title:"Đến ngày"  ,headerFilter:"input" } ,
//    { field:"7" ,sorter:"string"  ,title:"Nhóm kỳ hạn" ,headerFilter:"input",editor:"select", editorParams:
//                {
//                    values:
//                      {
//                        "00D":"Không kỳ hạn",
//                        "O/N":"Qua đêm",
//                        "01D":"01 ngày",
//                        "01W":"02-07 ngày",
//                        "02W":"08-14 ngày",
//                        "03W":"15-21 ngày",
//                        "01M":"22-31 ngày",
//                        "03M":"01-03 tháng",
//                        "06M":"04-06 tháng",
//                        "12M":"07-12 tháng",
//                        "OVR":"trên 12 tháng"
//                      }
//                }
//            ,validator:"required" } ,
//    { field:"8",sorter:"string"  ,title:"Mã tiền tệ"  ,hozAlign:"center"} ,        
//    { field:"9" ,sorter:"number"  ,title:"Số tiền Nguyên tệ"  ,hozAlign:"center",formatter:"money"} ,
//    { field:"10" ,sorter:"number"  ,title:"Số tiền Quy đổi"  ,hozAlign:"center",formatter:"money"} ,
//    { field:"11" ,sorter:"string"  ,title:"Vốn đối ứng" ,headerFilter:"input",editor:"select", editorParams:
//                    {
//                        values:
//                          {
//                            "1. Theo Lãi suất":"1. Theo Lãi suất",
//                            "2. Gửi KKH NHNN":"2. Tiền gửi KKH tại NHNN",
//                            "3. Gửi KKH TCTD":"3. Tiền gửi KKH tại TCTD khác",
//                            "4. Cho vay/Gửi CKH TCTD":"4. Cho vay/Tiền gửi CKH tại TCTD đáo hạn",
//                            "5. Tài khoản Nostro":"5. Tài khoản Nostro",
//                            "6. Dự trữ thanh toán":"6. Dự trữ thanh toán cho các nhu cầu đột xuất",
//                            "7. Trái phiếu CP":"7. Bán TPCP trong vùng đệm thanh khoản",
//                            "8. Khác":"8. Nguồn khác"
//                          }
//                    }
//                ,validator:"required" } 
//]                 
//;
//TuanBA~VNPT~Commented~20251105~END

gAllArr["DefTables"]["CampaignAdmin"]=
[ 
    {formatter:"rowSelection", titleFormatter:"rowSelection", hozAlign:"center", headerSort:false, cellClick:fnCheckCellClick}, 
    { field:"0" ,sorter:"string"  ,title:"RowID", visible:false } ,              
    { field:"1" ,sorter:"string"  ,title:"Mã Campaign" ,hozAlign:"center"  ,headerFilter:"input"} ,
    { field:"2" ,sorter:"string"  ,title:"Mã Sale" ,hozAlign:"center"  ,headerFilter:"input"} ,
    { field:"3" ,sorter:"number"  ,title:"Mã Khách hàng" ,headerFilter:"input" } ,
    { field:"4" ,sorter:"string"  ,title:"Tên Khách hàng" ,headerFilter:"input" } ,
    { field:"5" ,sorter:"string"  ,title:"Sản phẩm đề xuất"  ,headerFilter:"input" } ,
    { field:"6" ,sorter:"number"  ,title:"Cuộc gọi thứ" ,headerFilter:"input",editor:true} ,
    { field:"7" ,sorter:"string"  ,title:"Trạng thái cuộc gọi" ,headerFilter:"input",editor:"select", editorParams:
                {
                    values:
                      {
                        "Không liên lạc được":"Khách không nhấc máy, báo nhầm số hoặc thuê bao",
                        "Hẹn gọi lại sau":"Khách hàng nhấc máy nhưng yêu cầu gọi lại lúc khác",
                        "Từ chối":"Khách hàng từ chối không mở thẻ",
                        "Quan tâm":"Khách hàng nghe tư vấn, đặt câu hỏi và/hoặc bày tỏ cần suy nghĩ thêm",
                        "Đồng ý mua":"Khách hàng đồng ý mở thẻ nhưng chưa nộp hồ sơ",
                        "Đã cung cấp một phần thông tin":"Khách hàng đã nộp một phần hồ sơ (chú thích những hồ sơ còn thiếu ở cột Note bên cạnh)",
                        "Đã cung cấp đủ thông tin":"Khách hàng đã nộp đủ hồ sơ"
                      }
                }
            ,validator:"required" } ,
    { field:"8" ,sorter:"string"  ,title:"Chi tiết cuộc gọi" ,headerFilter:"input",editor:"autocomplete", editorParams:
                {
                    allowEmpty:true, showListOnEmpty:true, values:false
                }
            ,validator:"required" } ,
    { field:"9" ,sorter:"number"  ,title:"Mã tự động"  ,hozAlign:"center",formatter:"money"} ,
    { field:"10",sorter:"string"  ,title:"Thời gian"  ,hozAlign:"center"} 
]                 
;

gAllArr["DataTables"]["MainTableKeys"]={};
gAllArr["DataTables"]["MainTable"]=[];
gAllArr["DataTables"]["CampaignInput"]=
[                           
  {
    "0":"1",
    "1":"3. Biến động Lớn",
    "2":"A. Tài sản Có",
    "3":"MM",
    "4":"Tiền về từ Ngân hàng AAA",
    "5":"01/10/2021",
    "6":"01/12/2021",
    "7":"03M",
    "8":"VND",
    "9":"9000000000",
    "10":"9000000000",
    "11:":"1. Theo Lãi suất"
  },
  {
    "0":"2",
    "1":"2. Nhu cầu Vốn",
    "2":"B. Tài sản Nợ",
    "3":"FD",
    "4":"Trả gốc đến hạn",
    "5":"01/10/2021",
    "6":"02/10/2021",
    "7":"01D",
    "8":"VND",
    "9":"123000000000",
    "10":"123000000000",
    "11:":"5. Tài khoản Nostro"
  },  
  {
    "0":"3",
    "1":"6. Dự báo",
    "2":"B. Tài sản Nợ",
    "3":"FD",
    "4":"Trả gốc dự tính",
    "5":"",
    "6":"",
    "7":"06M",
    "8":"VND",
    "9":"840000000",
    "10":"840000000",
    "11:":"2. Gửi KKH NHNN"
  },    
  {
    "0":"4",
    "1":"1. Thực tế",
    "2":"A. Tài sản Có",
    "3":"LN",
    "4":"Vay thế chấp Nhà",
    "5":"",
    "6":"",
    "7":"03M",
    "8":"VND",
    "9":"65000000000",
    "10":"65000000000",
    "11:":"5. Tài khoản Nostro"
  }      
]; 

gAllArr["DataTables"]["StockHSX001"]=
[														
];														

gAllArr["DataTables"]["CandeStick001"] = 
[
	{
	  
	  x: ['2017-01-04', '2017-01-05', '2017-01-06', '2017-01-09', '2017-01-10', '2017-01-11', '2017-01-12', '2017-01-13', '2017-01-17', '2017-01-18', '2017-01-19', '2017-01-20', '2017-01-23', '2017-01-24', '2017-01-25', '2017-01-26', '2017-01-27', '2017-01-30', '2017-01-31', '2017-02-01', '2017-02-02', '2017-02-03', '2017-02-06', '2017-02-07', '2017-02-08', '2017-02-09', '2017-02-10', '2017-02-13', '2017-02-14', '2017-02-15'], 
	  
	  close: [116.019997, 116.610001, 117.910004, 118.989998, 119.110001, 119.75, 119.25, 119.040001, 120, 119.989998, 119.779999, 120, 120.080002, 119.970001, 121.879997, 121.940002, 121.949997, 121.629997, 121.349998, 128.75, 128.529999, 129.080002, 130.289993, 131.529999, 132.039993, 132.419998, 132.119995, 133.289993, 135.020004, 135.509995], 
	  
	  decreasing: {line: {color: '#f56c42'}}, 
	  
	  high: [116.510002, 116.860001, 118.160004, 119.43, 119.379997, 119.93, 119.300003, 119.620003, 120.239998, 120.5, 120.089996, 120.449997, 120.809998, 120.099998, 122.099998, 122.440002, 122.349998, 121.629997, 121.389999, 130.490005, 129.389999, 129.190002, 130.5, 132.089996, 132.220001, 132.449997, 132.940002, 133.820007, 135.089996, 136.270004], 
	  
	  increasing: {line: {color: '#42f56f'}}, 
	  
	  line: {color: 'rgba(233, 245, 66, 0.2)'}, 
	  
	  low: [115.75, 115.809998, 116.470001, 117.940002, 118.300003, 118.599998, 118.209999, 118.809998, 118.220001, 119.709999, 119.370003, 119.730003, 119.769997, 119.5, 120.279999, 121.599998, 121.599998, 120.660004, 120.620003, 127.010002, 127.779999, 128.160004, 128.899994, 130.449997, 131.220001, 131.119995, 132.050003, 132.75, 133.25, 134.619995], 
	  
	  open: [115.849998, 115.919998, 116.779999, 117.949997, 118.769997, 118.739998, 118.900002, 119.110001, 118.339996, 120, 119.400002, 120.449997, 120, 119.550003, 120.419998, 121.669998, 122.139999, 120.93, 121.150002, 127.029999, 127.980003, 128.309998, 129.130005, 130.539993, 131.350006, 131.649994, 132.460007, 133.080002, 133.470001, 135.520004], 
	  
	  type: 'candlestick', 
	  xaxis: 'x', 
	  yaxis: 'y'
	}
]	;

//TuanBA~VNPT~Commented~20251105~BEGIN
//gAllArr["DefTables"]["CandeStick001"]= 
//{
//  dragmode: 'zoom', 
//  margin: {
//    r: 10, 
//    t: 25, 
//    b: 40, 
//    l: 60
//  }, 
//  showlegend: false, 
//  xaxis: {
//    autorange: true, 
//    domain: [0, 1], 
//    range: ['2017-01-03 12:00', '2017-02-15 12:00'], 
//    rangeslider: {range: ['2017-01-03 12:00', '2017-02-15 12:00']}, 
//    title: 'Date', 
//    type: 'date'
//  }, 
//  yaxis: {
//    autorange: true, 
//    domain: [0, 1], 
//    /*range: [114.609999778, 137.410004222],*/ 
//    type: 'linear'
//  }
//};
//TuanBA~VNPT~Commented~20251105~END

gAllArr["DataTables"]["Progress001"] = 
[
  {
    "type": "sunburst",
    "ids":      ["FileDone" ,"FilePending","CheckDone"  ,"DataDone"             ,"DataFail" ],
    "labels":   ["File"     ,""           ,"Check"      ,"Data"                 ,"Fail"     ],
    "parents":  [""         ,""           ,"FileDone"   ,"CheckDone"            ,"CheckDone"],
    "values":   [0          ,100          ,0            ,0                      ,0          ],
    "leaf": {"opacity": 0.6},
    "marker": {"line": {"width": 2}},
    "branchvalues": 'total'
  }
];
gAllArr["DefTables"]["Progress001"] = 
{
  "margin": {"l": 0, "r": 0, "b": 0, "t": 0},
  sunburstcolorway:['rgba(0, 183, 0, 0.8)','rgba(0, 183, 0, 0.3)'],
};

gAllArr["DataTables"]["Products001"] = 
[
	{
	  "type": "sunburst",
	  "labels": 	["Gap =18"	,"Chênh lệch Gap","Tài sản Có (Vào)","Tài sản Nợ (Ra)"  , "Vay"			        , "Gửi"			         , "Tiền mặt"	       , "Đầu tư"		         , "Vốn chủ"			        , "Thế chấp", "Tín chấp","Thấu chi"	, "Trong hạn"	, "Quá hạn"	,"Trong hạn", "Quá hạn"	,"Kỳ hạn"	,"Không KH"	,"Tại quầy"	,"Chờ xử lý"	,"Trái phiếu"	,"Cổ phiếu"	,"Vốn điều lệ","Lợi nhuận"	],
	  "parents": 	[""				        , "Gap =18", "Gap =18"	 ,"Gap =18"    , "Tài sản Có (Vào)" , "Tài sản Nợ (Ra)"  , "Tài sản Có (Vào)", "Tài sản Có (Vào)"	 , "Tài sản Nợ (Ra)"	, "Vay"		  , "Vay"		, "Vay"		, "Thế chấp" 	, "Thế chấp","Tín chấp" , "Tín chấp","Gửi"		,"Gửi"		,"Tiền mặt"	,"Tiền mặt"	  	,"Đầu tư"		,"Đầu tư"	,"Vốn chủ"	,"Vốn chủ"		],
	  "values":  	[216				      , 18             , 108          	   ,90                 ,  49                , 59           	     , 36           	   , 23          	       , 31           	      , 25		   , 16		, 8			, 20 			, 1			,15			, 1			,46			,13			,10			,4	  			,15				,8			,19		,12			],
	  "leaf": {"opacity": 0.7},
	  "marker": {"line": {"width": 2}},
	  "branchvalues": 'total'
	}
];

gAllArr["DefTables"]["Products001"] = 
{
  "margin": {"l": 0, "r": 0, "b": 0, "t": 0},
};


gAllArr["DataTables"]["COST.CORR"]=
{
  "X":  
    [
    "Vay Thế chấp",
    "Vay Tín chấp",
    "Vay Thấu chi",
    "Thẻ tín dụng",
    "Gửi KKH",
    "Gửi CKH",
    "Bảo hiểm NT",
    "Bảo hiểm PNT",
    "Đầu tư"
    ],

  "Y":  
    [
    "Vay Thế chấp",
    "Vay Tín chấp",
    "Vay Thấu chi",
    "Thẻ tín dụng",
    "Gửi KKH",
    "Gửi CKH",
    "Bảo hiểm NT",
    "Bảo hiểm PNT",
    "Đầu tư"
    ],
  "Z":  
    [
      [
        1,
        0.608221047481809,
        0.734094117771918,
        0.563131265158441,
        0.43660222653141,
        0.415445124419301,
        0.642526240816267,
        0.64572826062607,
        0.666673699194
      ],
      [
        0,
        1,
        0.54863038380704,
        0.435320393353755,
        0.75248216766436,
        0.364198685048061,
        0.747518943455499,
        0.639683427032783,
        0.687806444202347
      ],
      [
        0,
        0,
        1,
        0.890640524475311,
        0.360239199941537,
        0.72996985153976,
        0.716963710410978,
        0.858029422527791,
        0.852124678726915
      ],
      [
        0,
        0,
        0,
        1,
        0.262279859367424,
        0.768147429645041,
        0.645768694879288,
        0.804547314985736,
        0.792474504520268
      ],
      [
        0,
        0,
        0,
        0,
        1,
        0.265200709607364,
        0.597228147407441,
        0.520122733914123,
        0.5566435523805
      ],
      [
        0,
        0,
        0,
        0,
        0,
        1,
        0.639130477847686,
        0.755010899934054,
        0.751858659539765
      ],
      [
        0,
        0,
        0,
        0,
        0,
        0,
        1,
        0.823653488019309,
        0.894863197637226
      ],
      [
        0,
        0,
        0,
        0,
        0,
        0,
        0,
        1,
        0.990173958523051
      ],
      [
        0,
        0,
        0,
        0,
        0,
        0,
        0,
        0,
        1
      ]
    ]
};


gJsonTreeNode=
{
  "nodes": [],
  "links": []  
};

gJsonTreeDemo=
{
  "nodes": [{
    "id": 1,
}, {
    "id": 2,
}, {
    "id": 3,
}, {
    "id": 4,
}, {
    "id": 5,
}, {
    "id": 6,
}, {
    "id": 7,
}, {
    "id": 8,
}],
  "links": [{
    source: 1,
    target: 2
}, {
    source: 1,
    target: 3
}, {
    source: 1,
    target: 4
}, {
    source: 2,
    target: 5
}, {
    source: 2,
    target: 6
}, {
    source: 1,
    target: 7
}, {
    source: 7,
    target: 8
}]  
};
gJsonTreeData=
{
    chart: {
        container: "#divChartProduct",
        levelSeparation:    20,
        siblingSeparation:  15,
        subTeeSeparation:   15,
        rootOrientation: "WEST",
        animateOnInit: true,
        animation: {
            nodeAnimation: "easeOutBounce",
            nodeSpeed: 700,
            connectorsAnimation: "bounce",
            connectorsSpeed: 700
        },
        node: {
            HTMLclass: "tennis-draw",
            drawLineThrough: true,
            collapsable: true
        },
        connectors: {
            type: "straight",
            style: {
                "stroke-width": 2,
                "stroke": "#ccc"
            }
        }
    },
    nodeStructure: {
        text: {
            name: "Thái Tông" ,
            desc: "Ông"
        },
        children: [
            {
                text: {
                    title: "1",
                    name: "Thánh Tông",
                    desc: "Bố"
                },
                HTMLclass: "first-draw",   
                children: [
                          {
                            text: {
                                title: "1.1",
                                name: "Nhân Tông",
                                desc: "Con"
                            },
                            HTMLclass: "first-draw"
                          }  
                ]
            },
            {
                text: {
                    title: "2",
                    name: "Ích Tắc",
                    desc: "Bố"
                },   
                HTMLclass: "first-draw",
                children: [
                          {
                            text: {
                                title: "2.1",
                                name: "Hữu Lượng",
                                desc: "Con"
                            }
                          }  
                ]
            },
            {
                text: {
                    title: "3",
                    name: "Nhật Duật",
                    desc: "Bố"
                },   
                HTMLclass: "first-draw"
            },
            {
                text: {
                    title: "4",
                    name: "Quang Khải",
                    desc: "Bố"
                },   
                HTMLclass: "first-draw"
            }
        ]                  
    }      
}    ;


gTemplFormatter=
[
  {
    "field": "1",
    "title": "flagmap dsb",
    "hozAlign": "left",
    "width": "25px"
  },
  {
    "field": "2",
    "title": "flagmap core",
    "hozAlign": "left",
    "width": "25px"
  },
  {
    "field": "3",
    "title": "flagmap gw",
    "hozAlign": "left",
    "width": "25px"
  },
  {
    "field": "4",
    "title": "flagmap citad",
    "hozAlign": "left",
    "width": "25px"
  },
  {
    "field": "5",
    "title": "Transaction SEQ",
    "hozAlign": "left",
    "width": "25px"
  },
  {
    "field": "6",
    "title": "Ngày giao dịch",
    "hozAlign": "left",
    "width": "25px"
  },
  {
    "field": "7",
    "title": "Mã giao dịch",
    "hozAlign": "left",
    "width": "25px"
  },
  {
    "field": "8",
    "title": "Loại GD",
    "hozAlign": "left",
    "width": "25px"
  },
  {
    "field": "9",
    "title": "Thông tin người chuyển - CIF",
    "hozAlign": "left",
    "width": "25px"
  },
  {
    "field": "10",
    "title": "Thông tin người chuyển - Tên KH",
    "hozAlign": "left",
    "width": "25px"
  },
  {
    "field": "11",
    "title": "Thông tin người chuyển - Mã trái chủ",
    "hozAlign": "left",
    "width": "25px"
  },
  {
    "field": "12",
    "title": "Thông tin người chuyển - TK ng chuyển",
    "hozAlign": "left",
    "width": "25px"
  },
  {
    "field": "13",
    "title": "Thông tin người nhận - CIF",
    "hozAlign": "left",
    "width": "25px"
  },
  {
    "field": "14",
    "title": "Thông tin người nhận - Tên KH",
    "hozAlign": "left",
    "width": "25px"
  },
  {
    "field": "15",
    "title": "Thông tin người nhận - Mã trái chủ",
    "hozAlign": "left",
    "width": "25px"
  },
  {
    "field": "16",
    "title": "Thông tin người nhận - TK ng nhận",
    "hozAlign": "left",
    "width": "25px"
  },
  {
    "field": "17",
    "title": "Loại Chuyển tiền/Phí/Thuế= AMOUNT/FEE/TAX",
    "hozAlign": "left",
    "width": "25px"
  },
  {
    "field": "18",
    "title": "Số tiền (là giá trị CN hoặc số tiền coupon, thực hiện quyền)",
    "hozAlign": "left",
    "width": "25px"
  },
  {
    "field": "19",
    "title": "Giờ hạch toán DSB",
    "hozAlign": "left",
    "width": "25px"
  },
  {
    "field": "20",
    "title": "Người hoạch toán",
    "hozAlign": "left",
    "width": "25px",
    "formatter": fnCommonFormatter
  },
  {
    "field": "21",
    "title": "RM_number",
    "hozAlign": "left",
    "width": "25px"
  },
  {
    "field": "22",
    "title": "Số seq",
    "hozAlign": "left",
    "width": "25px"
  },
  {
    "field": "23",
    "title": "Ngày giao dịch",
    "hozAlign": "left",
    "width": "25px"
  },
  {
    "field": "24",
    "title": "TK ghi có",
    "hozAlign": "left",
    "width": "25px"
  },
  {
    "field": "25",
    "title": "Tk ghi nợ",
    "hozAlign": "left",
    "width": "25px"
  },
  {
    "field": "26",
    "title": "Giờ hạch toán core",
    "hozAlign": "left",
    "width": "25px"
  },
  {
    "field": "27",
    "title": "User",
    "hozAlign": "left",
    "width": "25px"
  },
  {
    "field": "28",
    "title": "Trancode",
    "hozAlign": "left",
    "width": "25px"
  },
  {
    "field": "29",
    "title": "userid",
    "hozAlign": "left",
    "width": "25px"
  },
  {
    "field": "30",
    "title": "Nội dung giao dịch",
    "hozAlign": "left",
    "width": "25px"
  },
  {
    "field": "31",
    "title": "Đi CITAD HN hay HCM",
    "hozAlign": "left",
    "width": "25px"
  },
  {
    "field": "32",
    "title": "Transaction SEQ",
    "hozAlign": "left",
    "width": "25px"
  },
  {
    "field": "33",
    "title": "Số RM",
    "hozAlign": "left",
    "width": "25px"
  },
  {
    "field": "34",
    "title": "Ngày",
    "hozAlign": "left",
    "width": "25px"
  },
  {
    "field": "35",
    "title": "Số RM",
    "hozAlign": "left",
    "width": "25px"
  },
  {
    "field": "36",
    "title": "loại tiền CITAD",
    "hozAlign": "left",
    "width": "25px"
  },
  {
    "field": "37",
    "title": "TK người Nhận Citad",
    "hozAlign": "left",
    "width": "25px"
  },
  {
    "field": "38",
    "title": "Tên người Nhận citad",
    "hozAlign": "left",
    "width": "25px"
  }
];