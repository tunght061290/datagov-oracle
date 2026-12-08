window.onload = function()
{
    l_Mode=gAllObj["Flags"]["ClientMode"];
    gAllArr["DefTables"]["MainTable"]=gAllArr["DefTables"]["CampaignInput"];
    gAllArr["DataTables"]["MainTable"]=gAllArr["DataTables"]["CampaignInput"];
    gAllArr["DefTableFields"]["MainTable"]=gAllArr["DefTableFields"]["CampaignInput"];
};

