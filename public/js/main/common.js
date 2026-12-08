function fnAddEWUploadFileType() {
let optionList = document.getElementById('rec_mode').options;
let options = [
    {
        text: 'Upload thủ công DSKH',
        value: 'EWTB_RB_TEMPL_CUST_MANUAL001'
    },
    {
        text: 'Vùng miền',
        value: 'EWTB_RB_TEMPL_REGION001',
    },
    {
        text: 'Phân khúc',
        value: 'EWTB_RB_TEMPL_SEGMENT001'
    },
    {
        text: 'Rủi ro ngành',
        value: 'EWTB_RB_TEMPL_INDUSTRY_RISK001'
    },
    {
        text: 'Công ty của khách hàng',
        value: 'EWTB_RB_TEMPL_CUST_COMPANY001'
    },
    {
        text: 'Khách hàng VIP',
        value: 'EWTB_RB_TEMPL_CUST_VIP001'
    },
    {
        text: 'Cơ cấu nợ Covid',
        value: 'EWTB_RB_TEMPL_COVID_STRUCT001'
    },
    {
        text: 'Thông tin hạch toán xóa nợ',
        value: 'EWTB_RB_TEMPL_DEBT_CLEAR001'
    },
    {
        text: 'Vị trí công tác của khách hàng',
        value: 'EWTB_RB_TEMPL_CUST_POSITION001'
    },
    {
        text: 'Loại hình hợp đồng lao động',
        value: 'EWTB_RB_TEMPL_CONTRACT_TYPE001'
    },
    {
        text: 'Loại hình công ty',
        value: 'EWTB_RB_TEMPL_COMPANY_TYPE001'
    },
    {
        text: 'Thời gian công tác',
        value: 'EWTB_RB_TEMPL_WORK_TIME001'
    },
    {
        text: 'Số người phụ thuộc',
        value: 'EWTB_RB_TEMPL_DEPENDANT001'
    },
    {
        text: 'Thu nhập của khách hàng',
        value: 'EWTB_RB_TEMPL_CUST_INCOME001'
    },
    {
        text: 'Tổng dư nợ phải trả hàng tháng / Tổng thu nhập của khách hàng (DTI)',
        value: 'EWTB_RB_TEMPL_CUST_DTI001'
    },
    {
        text: 'Khách hàng vay tín dụng có TSĐB hay không',
        value: 'EWTB_RB_TEMPL_COLLATERAL001'
    },
    {
        text: 'Phương pháp tính thu nhập',
        value: 'EWTB_RB_TEMPL_CAL_METHOD001'
    },
    {
        text: 'Nguồn thu của khách hàng',
        value: 'EWTB_RB_TEMPL_INCOME_SOURCE001'
    },
    {
        text: 'Hình thức trả thu nhập của khách hàng',
        value: 'EWTB_RB_TEMPL_PAY_METHOD001'
    },
    {
        text: 'Cảnh báo nợ sớm',
        value: 'EWTB_RB_TEMPL_EARLY_WARNING001'
    },
    {
        text: 'KH có doanh thu thuế trên CSS',
        value: 'EWTB_RB_TEMPL_INCOME_CSS001'
    },
    {
        text: 'Thuộc DS Blacklist của AML',
        value: 'EWTB_RB_TEMPL_AML_BLACKLIST001'
    },
    {
        text: 'Rủi ro phát sinh',
        value: 'EWTB_RB_TEMPL_RISK_ARISE001'
    }
];

options.forEach(option =>
    optionList.add(
        new Option(option.text, option.value, option.selected)
    )

);
}

function fnLoadSyncUserOption(){
    if(document.getElementById('synchronizer').options.length === 0){
        let optionList = document.getElementById('synchronizer').options;
        let sync_user_list = [...gAllObj["SyncUserOption"]];
       
        var options = []
        for(i =0 ; i < sync_user_list.length; i++){
            options.push({
                text: sync_user_list[i],
                value: sync_user_list[i]
            })
        }
        options.forEach(option =>
            optionList.add(
                new Option(option.text, option.value, option.selected)
            )
        );
        $('#synchronizer').selectpicker();
    }
    ;
}

function fnLoadSyncReportOption(){
    if(document.getElementById('reporter').options.length === 0){
        let optionList = document.getElementById('reporter').options;
        let sync_report_list = [...gAllObj["UserPrivileges"]["GetReport"]["ReportList"]];
       
        var options = []
        for(i =0 ; i < sync_report_list.length; i++){
            options.push({
                text: gAllObj["UserPrivileges"]["GetReport"]["ReportList"][i]['label'],
                value: gAllObj["UserPrivileges"]["GetReport"]["ReportList"][i]['value']
            })
        }
        options.forEach(option =>
            optionList.add(
                new Option(option.text, option.value, option.selected)
            )
        );
       
    }
}

function fnOnEnter(e) {
    if (e.keyCode === 13)
        fnLoginSubmit();
}

// $(function() {
    // $('#inpUser').keyup(function() {
        // this.value = this.value.toLocaleUpperCase();
    // });
// });
// remember login

function setCookie(cookieName, username, password) {
    let today = new Date();
    let expire = new Date();
    expire.setTime(today.getTime() + 3600000 * 24 * 15);
    let cookie = cookieName + "=" + encodeURIComponent(username);
    let cookie_pass = "password=" + encodeURIComponent(password);

    cookie += "; max-age=" + (14 * 24 * 60 * 60);
    cookie_pass += "; max-age=" + (14 * 24 * 60 * 60);
    document.cookie = cookie;
    document.cookie = cookie_pass;
}

function getCookie(name) {
    let cookieArr = document.cookie.split(";");

    for (let i = 0; i < cookieArr.length; i++) {
        let cookiePair = cookieArr[i].split("=");

        if (name === cookiePair[0].trim()) {
            return decodeURIComponent(cookiePair[1]);
        }
    }
    return null;
}

function checkCookie() {
    let cookieUsername = getCookie('MSB_DM');
    let cookiePass = getCookie('password');

    if (cookieUsername !== null && cookieUsername !== '') {
        document.getElementById('inpUser').value = cookieUsername;
        document.getElementById('inpPassword').value = cookiePass;
    } else {
        let l_username = document.getElementById('inpUser').value;
        let l_password = document.getElementById('inpPassword').value;
        let l_remember = document.getElementById('inpRemember').value;
        console.log(513, l_remember);
        if (l_remember) {
            console.log('check');
            setCookie('MSB_DM', l_username, l_password);
        }
    }
}

// HieuLD~20221215~enable/disable button~BEGIN
function fnGroupButtonHandle(l_RolePrivileges) {
	let disable_CSS = "background:linear-gradient(to bottom, #dfdfdf 5%, #ededed 100%);background-color:#dfdfdf; color: #FFF; cursor: not-allowed;";
	let enable_CSS = "cursor: pointer;";
	let item = l_RolePrivileges;
          if (item["7"] !== "1") {
	document.getElementById("btnTableSearch").disabled = true;
	document.getElementById('btnTableSearch').style.cssText = disable_CSS;
	} else {
	document.getElementById("btnTableSearch").disabled = false;
	document.getElementById('btnTableSearch').style.cssText = enable_CSS;
	}

 

	if (item["9"] !== "1") {
	document.getElementById("btnTableAdd").disabled = true;
	document.getElementById('btnTableAdd').style.cssText = disable_CSS;
	} else {
	document.getElementById("btnTableAdd").disabled = false;
	document.getElementById('btnTableAdd').style.cssText = enable_CSS;
	}

	if (item["10"] !== "1") {
	document.getElementById("btnTableCopy").disabled = true;
	document.getElementById('btnTableCopy').style.cssText = disable_CSS;


	} else {
	document.getElementById("btnTableCopy").disabled = false;
	document.getElementById('btnTableCopy').style.cssText = enable_CSS;

	}

	if (item["11"] !== "1") {
	document.getElementById("btnTableDel").disabled = true;
	document.getElementById('btnTableDel').style.cssText = disable_CSS;


	} else {
	document.getElementById("btnTableDel").disabled = false;
	document.getElementById('btnTableDel').style.cssText = enable_CSS;

	}

	if (item["12"] !== "1") {
	document.getElementById("btnTableUpload").disabled = true;
	document.getElementById('btnTableUpload').style.cssText = disable_CSS;
	} else {
	document.getElementById("btnTableUpload").disabled = false;
	document.getElementById('btnTableUpload').style.cssText = enable_CSS;

	}

	if (item["13"] !== "1") {
	document.getElementById("btnTableDownload").disabled = true;
	document.getElementById('btnTableDownload').style.cssText = disable_CSS;


	} else {
	document.getElementById("btnTableDownload").disabled = false;
	document.getElementById('btnTableDownload').style.cssText = enable_CSS;

	}

	if (item["14"] !== "1") {
	document.getElementById("btnTableSave").disabled = true;
	document.getElementById('btnTableSave').style.cssText = disable_CSS;
	} else {
	document.getElementById("btnTableSave").disabled = false;
	document.getElementById('btnTableSave').style.cssText = enable_CSS;
	}

    //HaiTT~Maker/Checker~20260417~BEGIN    
    if (item["15"] !== "1") {        
	    document.getElementById("btnApproveRequest").hidden = true;
	} else {        
        document.getElementById("btnApproveRequest").hidden = false;
        document.getElementById("btnApproveRequest").disabled = false;
        document.getElementById('btnApproveRequest').style.cssText = enable_CSS;
	}

    if (item["16"] !== "1") {        
	    document.getElementById("btnApproveAccept").hidden = true;
        document.getElementById("btnApproveReject").hidden = true;
	} else {           
        document.getElementById("btnApproveAccept").hidden = false;        
        document.getElementById("btnApproveAccept").disabled = false;
        document.getElementById('btnApproveAccept').style.cssText = enable_CSS;

        document.getElementById("btnApproveReject").hidden = false;     
        document.getElementById("btnApproveReject").disabled = false;
        document.getElementById('btnApproveReject').style.cssText = enable_CSS;
	}
    //HaiTT~Maker/Checker~20260417~END
}
//HieuLD~20221215~enable/disable button~END
function fileValidation() {
	let fileInput = document.getElementById('files');
	let filePath = fileInput.value;
	//let allowedExtensions = /(\.pdf)$/i;
	let allowedExtensions = ["pdf", "doc", "docx", "xls", "xlsx"];

	//if (!allowedExtensions.exec(filePath)) {
	if (!allowedExtensions.includes(/[^.]+$/.exec($("#files").val())[0])) {
		alert('File không đúng định dạng!');
		fileInput.value = '';
		return false;
	}
	return true;
}

  /* HIEULD~20223012~LOGOUT~START */
  function fnLogoutSubmit(){
    // Emit logout event to clear server maps immediately
    if (typeof socket !== 'undefined' && gAllObj && gAllObj["VarLists"] && gAllObj["VarLists"]["UserName"]) {
        socket.emit("user_logout", { UserId: gAllObj["VarLists"]["UserName"] });
    }
    //localStorage.removeItem('sessionId');
    localStorage.clear();
    window.location.href = "/";
	//TuanBA~VNPT~LogoutSSO~BEGIN
    // window.location.href = "/";
    if(getCookie("st")){
          window.location.href = "/logout?"+ new URLSearchParams({ username: gAllObj["VarLists"]["UserName"] }).toString();
    }else{
        window.location.href = "/";
    }
    //TuanBA~VNPT~LogoutSSO~END
}

/* HIEULD~20223012~LOGOUT~END */

//HIEULD~20223012~CLOSE NAV~START
document.addEventListener('click', function (e) {
	gAllObj["btnID"] = e.target.id;
    let x = e.target;
    let container = document.getElementById('sidebar');
    let button = document.getElementById('btnSidebarToggle');
    let buttonDismiss = document.getElementById('btnDismiss');
	// NGUYENLT~Change Password~START
    let changePasswordModal = document.getElementById('changePasswordModal');
    let buttonCloseChangePassword = document.getElementById('openPasswordModal');
    if(container){
        if (!container.contains(e.target) && !button.contains(e.target) || buttonDismiss.contains(e.target)) {
            fnSideBarDismiss();
        }
		//TuanBA~VNPT~20251110
		if(buttonCloseChangePassword){
		//TuanBA~VNPT~20251110
			if (!changePasswordModal.contains(e.target) && !buttonCloseChangePassword.contains(e.target)) {
				closeChangePasswordForm();
			}
		}
    }
	// NGUYENLT~Change Password~END

    //HIEULD~20221701~SELECT INPUT TAB 5~BEGIN
    let subTab1 = $("#subTabs-1")[0];
    let subTab2 = $("#subTabs-2")[0];
    let subTab3 = $("#subTabs-3")[0];
    let subTab4 = $("#subTabs-4")[0];
    let subTab5 = $("#subTabs-5")[0];
    let node_divTab2MultipleTab = document.getElementById('divTab2MultipleTab');
    if(x.hash === '#subTabs-4'){
        subTab1.parentNode.removeChild(subTab1);
        subTab2.parentNode.removeChild(subTab2);
        subTab3.parentNode.removeChild(subTab3);
        subTab5.parentNode.removeChild(subTab5);

        var l_ArrFieldList = [];
        if(gAllObj["fieldListDynamic"]){
            if(gAllObj["fieldListDynamic"].Data[0] && ((gAllObj["fieldListDynamic"].Data[0]['2']).toUpperCase() === 'SB - SE')){
                l_ArrFieldList =[15, 16, 17, 18, 24, 25];
                hiddenField(l_ArrFieldList);
            }
            else if(gAllObj["fieldListDynamic"].Data[0] && (gAllObj["fieldListDynamic"].Data[0]['2']).toUpperCase() === 'BO - SE'){
                l_ArrFieldList =[18];
                hiddenField(l_ArrFieldList);
            }
            else if(gAllObj["fieldListDynamic"].Data[0]
            && ((gAllObj["fieldListDynamic"].Data[0]['2']).toUpperCase() === 'SB - UNSE' || (gAllObj["fieldListDynamic"].Data[0]['2']).toUpperCase() === 'BO - UNSE')){
                l_ArrFieldList =[19, 20, 21, 22, 23];
                hiddenField(l_ArrFieldList);
            }
            else if(gAllObj["fieldListDynamic"].Data[0] && (gAllObj["fieldListDynamic"].Data[0]['2']).toUpperCase() === 'SB - UNSE'){
                l_ArrFieldList =[24, 25];
                hiddenField(l_ArrFieldList);
            }
        }
      
        node_divTab2MultipleTab.appendChild(subTab1);
        node_divTab2MultipleTab.appendChild(subTab2);
        node_divTab2MultipleTab.appendChild(subTab3);
        node_divTab2MultipleTab.appendChild(subTab5);
    }
});

function validateInputTab5(txtID,numberTxt){
    let html_option_str= "";
    if(numberTxt === 1){
        for(let i = 0; i<gAllObj['UserPrivileges']['WorkflowStatus']['MyArr'].length; i++){
            html_option_str += '<option value=' + gAllObj['UserPrivileges']['WorkflowStatus']['MyArr'][i].value +'>'+ gAllObj['UserPrivileges']['WorkflowStatus']['MyArr'][i].label +'</option>'
        }
    } else{
        if(gAllArr["DefTables"]["MainTable"][numberTxt]['editorParams'] !== undefined){
            resultCodeKey = Object.keys(gAllArr["DefTables"]["MainTable"][numberTxt]['editorParams']['values']);
            resultValueKey = Object.values(gAllArr["DefTables"]["MainTable"][numberTxt]['editorParams']['values']);
        }
       
        for(let i = 0; i<resultCodeKey.length; i++){
            html_option_str += '<option value=' +resultCodeKey[i] +'>'+ resultCodeKey[i] + ' - ' + resultValueKey[i] +'</option>'
        }
    }


    $('#'+txtID)
    .replaceWith('<select id="' + txtID +'" name="' + txtID + '">' + html_option_str +
    '</select>');
}


function hiddenField(fieldListArr){
    for(var idx = 1; idx <= 27; idx++){
        if(fieldListArr.includes(idx))
        {
            $("#lbl_txtColGen_"+ idx).css('display', 'none');
            $("#txtColGen_" +idx).css('display', 'none');
            $("#required_txtColGen_" + idx).css('display', 'none');
        }
    }
}
//HIEULD~20223012~CLOSE NAV~END

// CUONGNT~20231301~TIMEOUT~BEGIN
var timeout;
var timeout1;
// $(document).ready(function() {
//     timeout = setTimeout(function(){
//         $('#timeoutModal').modal('show');
//     }, 600000);
    
// });
/*
document.onmousemove = function(){
    fnClearTimeOut()
}
document.onmousedown = function(){
    fnClearTimeOut()
}
document.onkeydown = function(){
    fnClearTimeOut()
}
*/
// $(document).on('show.bs.modal','#timeoutModal', function () {
//     timeout1 = setTimeout(function(){
//     $('#timeoutModal').modal('show');
//         window.location.reload();
//     }, 30000000);
// });
// function fnClearTimeOut(){
//     clearTimeout(timeout);
//     clearTimeout(timeout1);
//     timeout = setTimeout(function(){
//         $('#timeoutModal').modal('show');
//     }, 6000000);
// }
// CUONGNT~20231301~TIMEOUT~END
