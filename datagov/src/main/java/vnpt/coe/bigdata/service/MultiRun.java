package vnpt.coe.bigdata.service;

import io.lettuce.core.api.sync.RedisCommands;
import vnpt.coe.bigdata.service.governance.GovernanceService;
import org.apache.commons.lang3.time.StopWatch;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.dhatim.fastexcel.reader.Cell;
import org.dhatim.fastexcel.reader.CellType;
import org.dhatim.fastexcel.reader.ReadableWorkbook;
import org.dhatim.fastexcel.reader.Row;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.mindrot.jbcrypt.BCrypt;
import vnpt.coe.bigdata.database.ConnPoolHikari;
import vnpt.coe.bigdata.database.ClsJavaJdbc;
import vnpt.coe.bigdata.model.AES;
import vnpt.coe.bigdata.service.function.*;
import vnpt.coe.bigdata.util.CommonUtil;
import vnpt.coe.bigdata.util.clsJavaExcel;

import java.io.*;
import java.math.BigDecimal;
import java.sql.*;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.concurrent.*;
import java.util.stream.Stream;

public class MultiRun implements Runnable {
    private Thread t;
    private String lType;
    private String lUser;
    private String lQuery;
    private static String[] lUpdateArr;
    private static RedisCommands<String, String> lredis;
    private static String timeStamp;
    public static ClsJavaJdbc gClsJavaJdbc001;
    public static clsJavaExcel gClsExcel;
    public static int gHardFileLimit;
    private final static Logger LOGGER = LogManager.getLogger(MultiRun.class);

    public MultiRun(String pType, String pUser, String pQuery, RedisCommands<String, String> gRedis) {
        //super("my extending thread");
        lUser = pUser;
        lType = pType;
        lQuery = pQuery;
        lredis = gRedis;
        //gClsJavaJdbc001.fnLog("my thread created" + this);
        //start();
    }

    public static String fnRightStr(String value, int length) {

        return value.substring(value.length() - length);
    }

    public static String fnRedisUploadSetStatus(String pKey, int pRowNum, String pValue) throws Exception {
        String l_StrStatusKey = pKey;
        String l_StatusArr_Str = pValue;
        String l_JsonStatusStr = "";
        lredis.set(l_StrStatusKey, l_StatusArr_Str);

        LOGGER.info("fnRedisUploadSetStatus  : Done Setting");
        return l_JsonStatusStr;
    }

    public static String fnRedisUploadSetData(String pStrJsonOrg, JSONArray pArrJsonData, int pRowNum) throws Exception {
        LOGGER.info("BEGIN: fnRedisUploadSetData ~");
        JSONObject l_JsonObjMain = new JSONObject(pStrJsonOrg);
        JSONObject l_JsonObjUserHeader = l_JsonObjMain.getJSONObject("UserHeader");
        JSONObject l_JsonObjData = l_JsonObjMain.getJSONObject("Data");

        JSONObject l_MainMessageObj = l_JsonObjUserHeader.getJSONObject("SpecialMessage");
        String l_HeaderUser = l_JsonObjUserHeader.getString("User");
        String l_MainTableString = l_MainMessageObj.getString("TableName");
        String l_StrKey = l_HeaderUser + "~" + l_MainTableString + "~" + pRowNum;
        lredis.sadd("UploadKeys", l_StrKey);
        String l_StrDataArrKey = "DATA_ARRAY." + l_StrKey;
        String l_StrStatusKey = "STATUS." + l_StrKey;
        int l_length = pArrJsonData.length();
        String l_DataArr_Str = pArrJsonData.toString();
        String l_JsonObjStr = "";
        lredis.set(l_StrDataArrKey, l_DataArr_Str);
        String l_StatusArr_Str = "{\"sum\":" + l_length + ",\"done\":0,\"fail\":0}";
        String l_JsonStatusStr = fnRedisUploadSetStatus(l_StrStatusKey, pRowNum, l_StatusArr_Str);

        return l_StrKey;
    }


    /**
     * pub json to redis "SubToDB"
     * @param pStrJsonOrg
     * @param pArrJsonData
     * @param pRowNum
     * @throws Exception
     * @throws IOException
     * @throws JSONException
     */
    public static void fnPubJson2Upload(String pStrJsonOrg, JSONArray pArrJsonData, int pRowNum) throws Exception, IOException, JSONException {
        LOGGER.info("BEGIN: fnPubJson2Upload ~  at :");
        JSONObject l_JsonObjMain = new JSONObject(pStrJsonOrg);
        JSONObject l_JsonObjUserHeader = l_JsonObjMain.getJSONObject("UserHeader");
        JSONObject l_JsonObjData = l_JsonObjMain.getJSONObject("Data");

        JSONObject l_MainMessageObj = l_JsonObjUserHeader.getJSONObject("SpecialMessage");
        String l_StrKey = "";
        try {
            l_StrKey = fnRedisUploadSetData(pStrJsonOrg, pArrJsonData, pRowNum);
        } catch (Exception e) {
            LOGGER.error("fnPubJson2Upload Error : {}", String.valueOf(e));
        }
        String l_JsonKeyStr = "{\"key\":\"" + l_StrKey + "\",\"rownum\":\"" + pRowNum + "\"}";
        LOGGER.info("BEGIN: fnPubJson2Upload ~l_JsonKeyStr={} at :", l_JsonKeyStr);
        JSONObject l_JsonKey = new JSONObject(l_JsonKeyStr);
        LOGGER.info("END  : fnPubJson2Upload ~l_JsonKeyStr={} at :", l_JsonKeyStr);
        l_JsonObjUserHeader.put("SpecialMission", "UploadDB");

        JSONArray l_DummyArray = new JSONArray();

        String l_JsonDataStr = pArrJsonData.toString();
        LOGGER.info("     : fnPubJson2Upload pArrJsonData.size = {}  at :", l_JsonDataStr.length());

        l_JsonObjData.put("KeyInfor", l_JsonKey);
        //l_JsonObjData.put("ActionArray",pArrJsonData);
        l_JsonObjData.put("ActionArray", l_DummyArray);
        l_JsonObjMain.put("Data", l_JsonObjData);
        l_JsonObjMain.put("UserHeader", l_JsonObjUserHeader);
        String l_Final_Str = l_JsonObjMain.toString();
        double l_Size = ((double) l_Final_Str.length() / (1024 * 1024));
        LOGGER.info("     : fnPubJson2Upload l_Size = {} MB  at :", l_Size);
        lredis.publish("SubToDB", l_Final_Str);
        LOGGER.info("END  : fnPubJson2Upload ~  at :");
    }

    /**
     * Đọc json, pub data in redis.
     * @param pFileName
     * @param pRecLimit
     * @param pRowCount
     * @param pStrJson
     * @throws IOException
     * @throws Exception
     */
    public static void fnReadExcel2Json(String pFileName, int pRecLimit, int pRowCount, String pStrJson) throws IOException, Exception {
        String l_FinalExcelFile = pFileName;
        int l_rowStart = pRowCount;

        LOGGER.info("BEGIN: fnReadExcel2Json ~ Read file {} at :", l_FinalExcelFile);
        var file = new File(l_FinalExcelFile);
        int l_RecLimit = pRecLimit;
        int l_return = 0;
        int l_rowNum = 0;


        JSONObject l_JsonObjMain = new JSONObject();
        JSONArray l_JsonArrMeta = new JSONArray();
        JSONArray l_JsonArrData = new JSONArray();
        JSONArray l_JsonArrRow = new JSONArray();
        JSONArray l_JsonArr1st = new JSONArray();

        long l_RowBegin = 0;
        long l_RowEnd = 0;
        long l_ColBegin = 0;
        long l_ColEnd = 0;
        int l_SheetIndex = -1;
        String l_cellStr = "";
        String l_rowStr = "";
        long l_currRow = 0;
        long l_currCol = 0;


        org.apache.poi.ss.usermodel.Workbook POIworkbook = new org.apache.poi.xssf.usermodel.XSSFWorkbook(l_FinalExcelFile);
        org.apache.poi.ss.usermodel.Sheet POIsheet = POIworkbook.getSheetAt(0);

        int l_RowCountPOI = POIsheet.getPhysicalNumberOfRows();

        LOGGER.info("fnReadExcel2Json ~ l_RowCountPOI={}", l_RowCountPOI);
        try {
            // pub data of UserHeader and rowCount to redis "SubFrUploadSum"
            fnPub2UploadSum(pStrJson, l_RowCountPOI);
        } catch (Exception e) {
            LOGGER.info("Error  : fnReadExcel2Json ~ l_RowCountPOI error= {}", String.valueOf(e));
        }

        try (InputStream inputStream = new FileInputStream(file)) {
            try (ReadableWorkbook excel = new ReadableWorkbook(inputStream)) {
                var it = excel.getSheets().iterator();
                LOGGER.info("BEGIN: fnReadExcel2Json ~ Loop sheet at :");
                while (it.hasNext()) {
                    org.dhatim.fastexcel.reader.Sheet sheetDef = it.next();


                    try (Stream<Row> data = sheetDef.openStream()) {
                        var rowIt = data.iterator();


                        while (rowIt.hasNext()) {
                            Row row = rowIt.next();

                            l_currRow += 1;
                            l_ColEnd = row.getCellCount();
                            l_JsonArrRow = new JSONArray();
                            //gClsJavaJdbc001.fnLog("     : fnReadExcel2Json ~ l_currRow="+l_currRow+" ~  l_ColEnd="+l_ColEnd+" at :");
                            for (int i = 0; i < row.getCellCount(); i++) {
                                Cell cell = row.getCell(i);


                                if (cell != null) {


                                    //gClsJavaJdbc001.fnLog("cellAddr :"+cellAddr);
                                    /*
                                    String cellAddr = cell.getAddress().toString();
                                    char l_ColStr = cellAddr.charAt(0);
                                    char l_AChar='A';
                                    int l_ColIdx = (int) l_ColStr - (int) l_AChar;
                                    if (l_ColIdx>l_JsonArrRow.length())
                                    {
                                    	int l_CurrCol=l_JsonArrRow.length()-1;
                                    	for (int k=l_CurrCol;k<l_ColIdx-1;k++)
                                    	{
                                    		l_JsonArrRow.put("");
                                    	}
                                    }
                                    */
                                    if (cell.getType() == CellType.NUMBER) {

                                        BigDecimal n = cell.asNumber();
                                        //gClsJavaJdbc001.fnLog("     : fnReadExcel2Json ~ number case (i)="+i+"=*"+n+"* at :");
                                        l_JsonArrRow.put(n);

                                    } else if (cell.getType() == CellType.STRING) {
                                        String s = cell.asString();
                                        //gClsJavaJdbc001.fnLog("     : fnReadExcel2Json ~ number case (i)="+i+"=*"+s+"* ~ length="+s.length()+" at :");
                                        l_JsonArrRow.put(s.trim());
                                    } else {
                                        //gClsJavaJdbc001.fnLog("     : fnReadExcel2Json ~ funny case i="+i+" at :");
                                        l_JsonArrRow.put("");
                                    }
                                } else {
                                    //gClsJavaJdbc001.fnLog("     : fnReadExcel2Json ~ null case i="+i+" at :");
                                    l_JsonArrRow.put("");
                                }
                            }
                            l_JsonArrData.put(l_JsonArrRow);


                            l_rowNum += 1;
                            if (l_rowNum == 1) {
                                l_JsonArr1st = l_JsonArrRow;
                                l_rowStr = l_JsonArr1st.toString();
                                LOGGER.info("     : fnReadExcel2Json ~ number of columns=" + l_ColEnd + "  at :");
                                LOGGER.info("     : fnReadExcel2Json ~ l_rowStr=" + l_rowStr + "  at :");
                            }
                            if (l_rowNum % l_RecLimit == 0) {
                                LOGGER.info("BEGIN: fnReadExcel2Json ~ Loop Split l_rowNum=" + l_rowNum + "  at :");
                                fnPubJson2Upload(pStrJson, l_JsonArrData, l_rowNum);
                                LOGGER.info("END  : fnReadExcel2Json ~ Loop Split l_rowNum=" + l_rowNum + "  at :");
                                l_JsonArrData = new JSONArray();
                                l_JsonArrData.put(l_JsonArr1st);
                            }
                        }
                    } catch (Throwable e) {
                        LOGGER.error("Error  : fnReadExcel2Json ~ Data error= " + e);
                        throw new RuntimeException("Data error", e);

                    }
                }

                LOGGER.info("BEGIN: fnReadExcel2Json ~ end  Split l_rowNum=" + l_rowNum + "  at :");

                fnPubJson2Upload(pStrJson, l_JsonArrData, l_rowNum);

                LOGGER.info("END  : fnReadExcel2Json ~ end  Split l_rowNum=" + l_rowNum + "  at :");
                LOGGER.info("END  : fnReadExcel2Json ~ Loop l_rowNum=" + l_rowNum + " at :");
            } catch (Throwable e) {
                LOGGER.error("Error  : fnReadExcel2Json ~ Workbook error= ", e);
                throw new RuntimeException("Workbook error", e);
            }
        } catch (Throwable e) {
            LOGGER.info("Error  : fnReadExcel2Json ~ proc error= ", e);
        }

        LOGGER.info("END  : fnReadExcel2Json ~ Read file " + l_FinalExcelFile + " at :");
    }

    public static int fnWritePub2Excel(JSONObject pJsonObj, String pFileName, int pRecLimit, int pRowCount) throws Exception {
        int l_return = 0;
        int l_rowNum = 0;
        JSONObject l_JsonObjMain = pJsonObj;
        JSONArray l_JsonArrData = l_JsonObjMain.getJSONArray("ArrJSON");

        int l_rowcountAll = l_JsonArrData.length();
        int l_fileCount = l_JsonObjMain.getInt("fileCount");
        int l_romCountFr = l_JsonObjMain.getInt("rowCountFrom");
        int l_romCountTo = l_JsonObjMain.getInt("rowCountTo");
        int l_rowStart = pRowCount;


        int l_RecLimit = pRecLimit;
        int l_rowEnd = Math.min(l_rowcountAll, l_rowStart + pRecLimit);
        //int l_FileCnt=(int)(l_romCountTo/l_RecLimit);

        timeStamp = new SimpleDateFormat("yyyy.MM.dd.HH.mm.ss.SSS").format(new Timestamp(System.currentTimeMillis()));
        LOGGER.info("fnWritePub2Excel: Get Pub l_rowcountAll={}~l_romCountFr={}~l_romCountTo={}~l_fileCount={}~l_RecLimit={}~l_rowStart={}~l_rowEnd={}", l_rowcountAll, l_romCountFr, l_romCountTo, l_fileCount, l_RecLimit, l_rowStart, l_rowEnd);

        String l_FinalExcelFile = pFileName;

        JSONArray l_JsonArrRow001 = l_JsonArrData.getJSONArray(0);
        JSONArray l_JsonArrRow002 = new JSONArray();
        try (OutputStream os = new FileOutputStream(l_FinalExcelFile);) {

            timeStamp = new SimpleDateFormat("yyyy.MM.dd.HH.mm.ss.SSS").format(new Timestamp(System.currentTimeMillis()));
            LOGGER.info("BEGIN: Export file {} at :", l_FinalExcelFile);

            org.dhatim.fastexcel.Workbook wb = new org.dhatim.fastexcel.Workbook(os, "MyApplication", "1.0");
            org.dhatim.fastexcel.Worksheet ws1 = wb.newWorksheet("Sheet1");


            for (int cellnum = 0; cellnum < l_JsonArrRow001.length(); cellnum++) {
                ws1.value(0, cellnum, l_JsonArrRow001.getString(cellnum));
            }

            for (l_rowNum = l_rowStart; l_rowNum < l_rowEnd; l_rowNum++) {

                if (l_rowNum % 100000 == 0) {
                    timeStamp = new SimpleDateFormat("yyyy.MM.dd.HH.mm.ss.SSS").format(new Timestamp(System.currentTimeMillis()));
                    LOGGER.info("Export file {} for {}th rows at :", l_FinalExcelFile, l_rowNum + l_romCountFr);
                }
                l_JsonArrRow002 = l_JsonArrData.getJSONArray(l_rowNum);
                for (int cellnum = 0; cellnum < l_JsonArrRow002.length(); cellnum++) {
                    ws1.value(l_rowNum, cellnum, l_JsonArrRow002.getString(cellnum));
                }
            }// end while

            wb.finish();


            timeStamp = new SimpleDateFormat("yyyy.MM.dd.HH.mm.ss.SSS").format(new Timestamp(System.currentTimeMillis()));
            LOGGER.info("Export file {} for {}th rows at :", l_FinalExcelFile, l_rowNum + l_romCountFr);
            LOGGER.info("END: Export file {}  at :", l_FinalExcelFile);

        } catch (Exception e) {
            LOGGER.error(e);
        }
        if ((l_rowEnd + 1) >= l_rowcountAll) {
            l_return = 1;
        }
        return l_return;

    }

    public static String fnCheckUser(String pPwd) throws Exception {
        final String secretKey = "Check#$%^*&^*1233ssshh!!";
        String encryptedString = "";
        try {
            encryptedString = AES.encrypt(pPwd, secretKey);
            String decryptedString = AES.decrypt(encryptedString, secretKey);
        } catch (Exception e) {
            LOGGER.error(e);
            throw e;
        }

        return encryptedString;
    }

    public static void fnPub2UploadSum(String pStrJson, int pRowCount) throws JSONException {
        try {
            JSONObject l_JsonObjMain = new JSONObject(pStrJson);
            JSONObject l_JsonObjUserHeader = l_JsonObjMain.getJSONObject("UserHeader");

            String l_MainActionString = l_JsonObjUserHeader.getString("MyAction");
            String l_MainTaskString = l_JsonObjUserHeader.getString("SpecialMission");
            String l_UserHeaderString = l_JsonObjUserHeader.toString();
            String l_Final_Str = "{\"UserHeader\":" + l_UserHeaderString + "," + "\"Data\":" + pRowCount + "}";
            lredis.publish("SubFrUploadSum", l_Final_Str);

        } catch (JSONException e) {
            LOGGER.error(e);
        }
    }

    /**
     * SubToDb Sub from Redis -> push to Db
     * @param pStrJson
     * @throws SQLException
     * @throws JSONException
     */
    public static void fnPub2DB(String pStrJson) throws SQLException, JSONException {
        StopWatch watch = new StopWatch();
        watch.start();
        try {
            JSONObject lJsonObjMain = new JSONObject(pStrJson);
            validatePasswordUser(lJsonObjMain);
            validateImportData(lJsonObjMain);
            String socketId = "socket";
            String requestId = "request";
            try {
                socketId = lJsonObjMain.getJSONObject("UserHeader").getString("SocketId");
                requestId = lJsonObjMain.getJSONObject("UserHeader").getString("RequestId");
            } catch (Exception ignore){

            }
            int i = 1;
            // 20261120: the full (pretty-printed) message only at DEBUG - uploads made this line megabytes long
            LOGGER.info("socketId {} - requestId {} - fnPub2DB start, {} chars", socketId, requestId, pStrJson.length());
            LOGGER.debug("fnPub2DB message: {}", pStrJson);
            LOGGER.info("{} - {} - Step {} - Start handle fnPub2DB",socketId, requestId, i++);
            JSONObject lJsonObjUserHeader = lJsonObjMain.getJSONObject("UserHeader");
            String username = "";
            if (lJsonObjUserHeader.has("User")) {
                username = lJsonObjUserHeader.getString("User");
            }

            String tabulatorIDE = null;

            String lMainActionString = lJsonObjUserHeader.getString("MyAction");
            String lMainTaskString = lJsonObjUserHeader.getString("SpecialMission");
            String lUserHeaderString = lJsonObjUserHeader.toString();
            /**
             * Luồng upload excel: User upload file excel từ hệ thống, Node js sẽ đẩy file vào một folder trên server -> Gửi request đến redis "SubToDb"
             * -> đọc file excel xong đẩy lại các row thành json request đến -> redis "SubToDb" thành các request riêng biệt
             * -> Có pub info request đến redis ""
             */

            // Sonvh ~ 20260714 ~ FREQ_RUN_FINAL_VIEW: check registration status
            if (lMainTaskString.equals("CheckFreqDataset")) {
                LOGGER.info("{} - {} - CheckFreqDataset start", socketId, requestId);
                String result = gClsJavaJdbc001.checkFreqDatasetInfo(pStrJson);
                String lFinalStr = "{\"UserHeader\":" + lUserHeaderString + ",\"Data\":" + result + "}";
                lredis.publish("SubFrJava", lFinalStr);
                return;
            }

            // Sonvh ~ 20260714 ~ FREQ_RUN_FINAL_VIEW: register metadata + permissions
            if (lMainTaskString.equals("RegisterFreqDataset")) {
                LOGGER.info("{} - {} - RegisterFreqDataset start", socketId, requestId);
                // 20261120: on a gated table the side steps wait for the approval of the save that follows
                JSONObject deferred = GovernanceService.deferIfGated(lMainTaskString, lJsonObjUserHeader, pStrJson);
                if (deferred != null) {
                    lredis.publish("SubFrJava", "{\"UserHeader\":" + lUserHeaderString + ",\"Data\":" + deferred + "}");
                    return;
                }
                String result = gClsJavaJdbc001.registerFreqDataset(pStrJson);
                GovernanceService.captureReplayResult(result);
                String lFinalStr = "{\"UserHeader\":" + lUserHeaderString + ",\"Data\":" + result + "}";
                lredis.publish("SubFrJava", lFinalStr);
                return;
            }

            // Sonvh ~ 20260714 ~ FREQ_RUN_FINAL_VIEW: cascade delete TBL_DATASET_INFO + SEC_PERM_TABLES
            if (lMainTaskString.equals("DeleteFreqDataset")) {
                LOGGER.info("{} - {} - DeleteFreqDataset start", socketId, requestId);
                JSONObject deferred = GovernanceService.deferIfGated(lMainTaskString, lJsonObjUserHeader, pStrJson);
                if (deferred != null) {
                    lredis.publish("SubFrJava", "{\"UserHeader\":" + lUserHeaderString + ",\"Data\":" + deferred + "}");
                    return;
                }
                String result = gClsJavaJdbc001.deleteFreqDatasetAndMetadata(pStrJson);
                GovernanceService.captureReplayResult(result);
                String lFinalStr = "{\"UserHeader\":" + lUserHeaderString + ",\"Data\":" + result + "}";
                lredis.publish("SubFrJava", lFinalStr);
                return;
            }
            // END Sonvh ~ 20260714

            // Sonvh ~ 20260723 ~ AddSchemaSelectSS: lấy danh sách bảng/cột theo schema SingleStore cho Database Explorer sidebar
            if (lMainTaskString.equals("GetAllTableInfoSS")) {
                LOGGER.info("{} - {} - GetAllTableInfoSS start", socketId, requestId);
                String result = gClsJavaJdbc001.getAllTableInfoSS(pStrJson);
                String lFinalStr = "{\"UserHeader\":" + lUserHeaderString + ",\"Data\":" + result + "}";
                lredis.publish("SubFrJava", lFinalStr);
                return;
            }
            // END Sonvh ~ 20260723

            // 20261120: governance API (change requests / approvals / gates) - see service.governance.GovernanceService
            if (lMainTaskString.equals("DgGov")) {
                JSONObject govResult = GovernanceService.handle(lJsonObjUserHeader, lredis);
                String lFinalStr = "{\"UserHeader\":" + lUserHeaderString + ",\"Data\":" + govResult.toString() + "}";
                lredis.publish("SubFrJava", lFinalStr);
                return;
            }

            LOGGER.info("{} - {} - Step {} - Start handle UploadExcel",socketId, requestId, i++);
            if (lMainTaskString.equals("UploadExcel")) {
                StopWatch watchUploadExcel = new StopWatch();
                watchUploadExcel.start();
                LOGGER.info("Call fnReadExcel2Json");
                JSONObject lMainMessageObj = lJsonObjUserHeader.getJSONObject("SpecialMessage");
                String lMainFileString = lMainMessageObj.getString("FileName");
                fnReadExcel2Json(lMainFileString, gClsJavaJdbc001.gUploadLineSize, 1, pStrJson);
                watchUploadExcel.stop();
                LOGGER.info("UploadExcel()~ username {}, Process time {} (s)", username, watchUploadExcel.getTime(TimeUnit.SECONDS));
                return;
            }

            // NGUYENLT~20260623~Handle InferMetadata
            LOGGER.info("{} - {} - Step {} - Start handle InferMetadata",socketId, requestId, i++);
            if (lMainTaskString.equals("InferMetadata")) {
                JSONObject lMainMessageObj = lJsonObjUserHeader.getJSONObject("SpecialMessage");
                String lMainFileString = lMainMessageObj.getString("FileName");
                String lDatasetName = lMainMessageObj.optString("DatasetName", "NewDataset");
                String lDatasetDesc = lMainMessageObj.optString("DatasetDesc", "");

                try {
                    JSONObject metadataResult = DatasetUploadService.parseExcelToMetadata(lMainFileString, lDatasetName, lDatasetDesc, username);
                    String lFinalStr = "{\"UserHeader\":" + lUserHeaderString + "," + "\"Data\":" + metadataResult.toString() + "}";
                    lredis.publish("SubFrUploadSum", lFinalStr);
                } catch (Exception e) {
                    LOGGER.error("InferMetadata failed", e);
                    String errorRes = new JSONObject().put("error", e.getMessage() == null ? e.toString() : e.getMessage()).toString();
                    String lFinalStr = "{\"UserHeader\":" + lUserHeaderString + "," + "\"Data\":" + errorRes + "}";
                    lredis.publish("SubFrUploadSum", lFinalStr);
                }
                return;
            }

            LOGGER.info("{} - {} - Step {} - Start handle CheckUser",socketId, requestId, i++);
            if (lMainTaskString.equals("CheckUser")) {
                JSONObject lMainMessageObj = lJsonObjUserHeader.getJSONObject("SpecialMessage");
                String lMainMessageString = lMainMessageObj.getString("OrgPwd");
                String lMainFlagString = lMainMessageObj.getString("GetData");
                String l_ret = fnCheckUser(lMainMessageString);
                LOGGER.info("l_ret:{}", l_ret);
                lMainMessageObj.put("EncPwd", l_ret);
                lJsonObjUserHeader.put("SpecialMessage", lMainMessageObj);
                if (!lMainFlagString.equals("Y")) {
                    lUserHeaderString = lJsonObjUserHeader.toString();
                    String l_ret_Str = "{\"UserHeader\":" + lUserHeaderString + "," + "\"Data\"" + ":{}}";
                    lredis.publish("SubFrSpecial", l_ret_Str);
                    return;
                }
            }

            JSONObject lJsonObjData = lJsonObjMain.getJSONObject("Data");
            // Row-level CRUD guards (rowid-only keys, users delete only their own rows) BEFORE any step reads the
            // request: lake sync of deleted rows, performClob, convert and static-code sync all see the same rows.
            if (gClsJavaJdbc001.enforceCrudRowRules(lJsonObjData)) {
                LOGGER.warn("{} - {} - CRUD request trimmed by row-level guards", socketId, requestId);
            }
            JSONObject lJsonObjData002 = lJsonObjMain.getJSONObject("Data");
            String lMainDataString = lJsonObjData.toString();

            String lMsgConnection = gClsJavaJdbc001.fnGetDefaultConnection();

            LOGGER.info("{} - {} - Step {} - Start handle UploadDB", socketId, requestId, i++);
            if (!lMsgConnection.isEmpty()) {
                LOGGER.warn("Error Connection:{}", lMsgConnection);
                if (lMainTaskString.equals("UploadDB")) {
                    JSONArray lJsonArrData = lJsonObjData.getJSONArray("ActionArray");
                    int lArrSize = lJsonArrData.length();
                    String lFinalStr = "{\"UserHeader\":" + lUserHeaderString + "," + "\"Data\":[" + lArrSize + ",-1]}";
                    lredis.publish("SubFrUpload", lFinalStr);
                }
                return;
            }

            if (lMainTaskString.equals("UploadDB")) {
                LOGGER.info("UploadDB case!");
                JSONArray l_JsonArrData = lJsonObjData002.getJSONArray("ActionArray");
                LOGGER.info("fnPub2DB()~~~ UploadDB ~~~ lArrSize: {}", lJsonObjData002);
                int lArrSize = l_JsonArrData.length();
                if ((lArrSize <= 0) && (lJsonObjData.has("KeyInfor"))) {
                    JSONObject lJsonKeyInfor = lJsonObjData.getJSONObject("KeyInfor");
                    String lDataKeyStr = lJsonKeyInfor.getString("key");
                    lDataKeyStr = "DATA_ARRAY." + lDataKeyStr;
                    try {
                        String lGetRedisArrStr = lredis.get(lDataKeyStr);
                        JSONArray lGetRedisArrJson = new JSONArray(lGetRedisArrStr);
                        JSONArray lTempDummy = new JSONArray();
                        lredis.set(lDataKeyStr, lTempDummy.toString());
                        lJsonObjData002.put("ActionArray", lGetRedisArrJson);
                        lMainDataString = lJsonObjData002.toString();

                    } catch (Exception e) {
                        LOGGER.error("Error l_getRedisArr:{}", String.valueOf(e));
                    }
                }
            }

            LOGGER.info("{} - {} - Step {} - Start get result", socketId, requestId, i++);

            String lReturn = "{}";
            JSONObject govHold = null;   // 20261120: set when the save became a change request
            String govDenied = null;     // 20261120: set when table-level rights refuse the request
            //String l_tblName ="";
            //l_tblName = lJsonObjUserHeader.getString("TableName");
            //gClsJavaJdbc001.fnLog("1.excel --------------l_tblName: " + l_tblName);
            //JSONObject jsonObj = new JSONObject(lJsonObjMain);
            //JSONObject data = lJsonObjMain.getJSONObject("Data");
            // JSONArray actionArray = data.getJSONArray("ActionArray");
            //gClsJavaJdbc001.fnLog("2.excel --------------pStrJson: " + pStrJson);
            // 2. check insert exists in ActionArray
            //boolean hasInsert = actionArray.toString().contains("\"INSERT\"");

            // gClsJavaJdbc001.fnLog("hasInsert --------------: " + hasInsert);
//                if (hasInsert && gClsJavaJdbc001.isCheckConnSS) {
//                    if("VW_GEN_GEN_TABLES_REPLACE".equals(l_tblName)) {
//                    	 gClsJavaJdbc001.fnLog("3.excel --------------hasInsert: " + hasInsert);
//        	        	gClsJavaJdbc001.fnProcessCreateTBLSS(pStrJson);
//        	        }
//                } else {
//                    System.out.println("Statement no Insert " );
//                }

            try {
                if (lJsonObjMain.has("UserHeader")) {
                    if (lJsonObjUserHeader.has("TabulatorIDE")) {
                        tabulatorIDE = lJsonObjUserHeader.getString("TabulatorIDE");
                    } else if (lJsonObjUserHeader.has("TabulatorIDEAll")) {
                        tabulatorIDE = lJsonObjUserHeader.getString("TabulatorIDEAll");
                    }
                }
                LOGGER.info("tabulatorIDE --------------jva_before: {}", tabulatorIDE);
                String queryEngine = lJsonObjUserHeader.optString("QueryEngine", "");
                if (tabulatorIDE != null && ClsJavaJdbc.isCheckConnSS) {
                    Long startTime = System.currentTimeMillis();
                    LOGGER.info("{} - {} - Step {} - Start handle query tabulatorIDE", socketId, requestId, i++);
                    LOGGER.info("fnPub2DB()~ tabulatorIDE ~ {}", tabulatorIDE);
                    final String dataStringFinal = lMainDataString;
                    final String tabulatorIDEFinal = tabulatorIDE;
                    final String queryEngineFinal = queryEngine;
                    lReturn = runAsyncWithTimeout(() -> {
                        LOGGER.info("Execute performClobIDE in single thread");
                        return gClsJavaJdbc001.performClobIDE(dataStringFinal, tabulatorIDEFinal, queryEngineFinal);
                    }, 360, "performClobIDE");
                    Long endTime = System.currentTimeMillis();
                    insertQueryLog(lJsonObjMain, lReturn, startTime, endTime);
                    tabulatorIDE = null;
                } else if ((govDenied = GovernanceService.checkAccess(lMainActionString, lJsonObjUserHeader)) != null) {
                    // 20261120: table-level rights (DG_SETTING AUTHZ_MODE=ENFORCE): write outside the role's menus refused
                    JSONObject special = lJsonObjUserHeader.optJSONObject("SpecialMessage");
                    if (special == null) {
                        special = new JSONObject();
                        lJsonObjUserHeader.put("SpecialMessage", special);
                    }
                    special.put("DgGov", new JSONObject().put("Status", "DENIED").put("Message", govDenied));
                    lUserHeaderString = lJsonObjUserHeader.toString();
                    lReturn = "[]";
                } else if ((govHold = GovernanceService.holdIfGated(lMainActionString, lJsonObjUserHeader, lJsonObjMain)) != null) {
                    // 20261120: maker/checker - the table needs approval: the save was stored as a change request
                    // (or refused when storing failed); nothing was written and no post-save hook runs.
                    JSONObject special = lJsonObjUserHeader.optJSONObject("SpecialMessage");
                    if (special == null) {
                        special = new JSONObject();
                        lJsonObjUserHeader.put("SpecialMessage", special);
                    }
                    special.put("DgGov", govHold);
                    lUserHeaderString = lJsonObjUserHeader.toString();
                    lReturn = "[]";
                } else {
                    List<Map<String, Object>> myids = new ArrayList<>();
                    if(SyncTblToLake.isSyncTblToLake(lMainDataString)) {
                        myids = SyncTblToLake.getDeletedRows(lJsonObjData);
                    }
                    LOGGER.info("{} - {} - Step {} - Start performClob", socketId, requestId, i++);
                    lReturn = gClsJavaJdbc001.performClob(lMainActionString, lMainDataString);

                    // 20261120: a write may have touched users/roles/menus/permissions: let the watcher look now
                    // (sub-second cache refresh for UI edits instead of waiting for the next 15 s poll).
                    if (!"SELECT".equalsIgnoreCase(lMainActionString)) {
                        vnpt.coe.bigdata.executor.CacheChangeWatcher.checkSoon();
                    }

                    if (SyncTblToLake.isSyncConfigChanged(lMainDataString)) {
                        SyncTblToLake.loadConfigFromDb();
                    }

                    // TODO convert view to SingleStore
                   /* String performanceConvert = gClsJavaJdbc001.performConvertToSingleStore(lMainDataString);
                    LOGGER.info("gClsJavaJdbc001.performConvertToSingleStore :" + performanceConvert);*/

                    String finalMaindatastring = lMainDataString;
                    LOGGER.info("{} - {} - Step {} - Start performConvertToSingleStore", socketId, requestId, i++);
                    String performanceConvert = runAsyncWithTimeout(() -> {
                        LOGGER.info("Execute performConvertToSingleStore in single thread");
                        return gClsJavaJdbc001.performConvertToSingleStore(finalMaindatastring);
                    }, 180, "performConvertToSingleStore");

                    LOGGER.info("gClsJavaJdbc001.performConvertToSingleStore result :{}", performanceConvert);

                    // TODO performSyncParTBStaticAllCodes

                    LOGGER.info("{} - {} - Step {} - Start performSyncParTBStaticAllCodesSS", socketId, requestId, i++);
                    String finalReturn = lReturn;
                    String performSync = runAsyncWithTimeout(() -> {
                        LOGGER.info("Execute performSyncParTBStaticAllCodes in single thread");
                        return gClsJavaJdbc001.performSyncParTBStaticAllCodes(finalReturn, finalMaindatastring);
                    }, 360, "performConvertToSingleStore");

                    LOGGER.info("gClsJavaJdbc001.performSyncParTBStaticAllCodes result :{}", performSync);


                    LOGGER.info("{} - {} - Step {} - Start performInsertData", socketId, requestId, i++);
                    if (StateInsertData.isInsertData(lMainDataString)) {
                        String finalStringInsert = lMainDataString;
                        String performInsertData = runAsyncWithTimeout(() -> {
                            return StateInsertData.processInsertData(finalStringInsert);
                        }, 36000, "performInsertData");
                        if(!performInsertData.equals("OK")) {
                            lJsonObjUserHeader.getJSONObject("SpecialMessage").put("InsertData", performInsertData);
                            lUserHeaderString = lJsonObjUserHeader.toString();
                        }
                        LOGGER.info("===============> performInsertData result :{}", performInsertData);
                    }

                    LOGGER.info("{} - {} - Step {} - Start createTableMetaData", socketId, requestId, i++);
                    if (CreateTableMetadataSS.isCreateMetaData(lMainDataString)) {
                        String input = lMainDataString;
                        runAsyncWithTimeout(() -> {
                            CreateTableMetadataSS createTableMetaDataSS = new CreateTableMetadataSS();
                            createTableMetaDataSS.process(input);
                            return "Ok";
                        }, 36000, "createTableMetaData");
                        LOGGER.info("===============> createTableMetaData : Done");
                    }

                    LOGGER.info("{} - {} - Step {} - Start syncTblToLake", socketId, requestId, i++);
                    if (SyncTblToLake.isSyncTblToLake(lMainDataString)) {
                        String input = lMainDataString;
                        List<Map<String, Object>> finalMyids = myids;
                        runAsyncWithTimeout(() -> {
                            SyncTblToLake syncTblToLake  = new SyncTblToLake ();
                            syncTblToLake.process(input, finalMyids);
                            return "Ok";
                        }, 36000, "syncTbToLake");
                        LOGGER.info("===============> syncTblToLake : Done");
                    }

                    LOGGER.info("{} - {} - Step {} - Start processProfiling", socketId, requestId, i++);
                    if (ProcessProfiling.isProcessProfiling(lMainDataString)) {
                        ProcessProfiling processProfiling = new ProcessProfiling();
                        processProfiling.processAsynchronously();
                        LOGGER.info("===============> processProfiling : Check triggered");
                    }

                    LOGGER.info("{} - {} - Step {} - Start processSyncTableData", socketId, requestId, i++);
                    if (ProcessSyncTableData.isSyncTableData(lMainDataString)) {
                        String inputSync = lMainDataString;
                        runAsyncWithTimeout(() -> {
                            ProcessSyncTableData processSyncTableData = new ProcessSyncTableData();
                            processSyncTableData.process(inputSync);
                            return "Ok";
                        }, 36000, "processSyncTableData");
                        LOGGER.info("===============> processSyncTableData : Done");
                    }

                    LOGGER.info("{} - {} - Step {} - Start check changeConnection", socketId, requestId, i++);
                    if (ChangeConnectionBI.isChangeConnectionBI(lMainDataString)) {
                        runAsyncWithTimeout(() -> {
                            ChangeConnectionBI changeConnectionBI  = new ChangeConnectionBI();
                            changeConnectionBI.changeConnectionBI();
                            return "Ok";
                        }, 36000, "changeConnectionBI");
                        LOGGER.info("===============> changeConnectionBI : Done");
                    }

                    LOGGER.info("{} - {} - Step {} - Start check Approve", socketId, requestId, i++);
                    if (StateApprove.isApprove(lMainDataString)) {
                        String input = lMainDataString;
                        runAsyncWithTimeout(() -> {
                            StateApprove stateApprove = new StateApprove();
                            stateApprove.process(input);
                            return "Ok";
                        }, 36000, "stateApprove");
                        LOGGER.info("===============> StateApprove : Done");
                    }

                    // NGUYENLT~20260623~Handle Dataset Import Approval
                    LOGGER.info("{} - {} - Step {} - Start check Dataset Import Approval", socketId, requestId, i++);
                    if (DatasetImportToLakeService.isDatasetApproval(lMainDataString)) {
                        String input = lMainDataString;
                        runAsyncWithTimeout(() -> {
                            DatasetImportToLakeService.processDatasetImport(input);
                            return "Ok";
                        }, 36000, "datasetImportToLake");
                        LOGGER.info("===============> DatasetImportToLakeService : Triggered");
                    }
                }

            } catch (Exception e) {
                e.printStackTrace();
                LOGGER.error("fnPub2DB()~ Exception ~ {}", e.getMessage());
                if (lMainTaskString.equals("UploadDB")) {
                    JSONArray lJsonArrData = lJsonObjData.getJSONArray("ActionArray");
                    int lArrSize = lJsonArrData.length();
                    String lFinalStr = "{\"UserHeader\":" + lUserHeaderString + "," + "\"Data\":[" + lArrSize + ",-1]}";
                    LOGGER.error("fnPub2DB()~~~ UploadDB ~~~ l_Final_Str: {}", lFinalStr);
                    lredis.publish("SubFrUpload", lFinalStr);
                }
            }

            LOGGER.info("{} - {} - Step {} - Done. Query complete", socketId, requestId, i++);
            GovernanceService.captureReplayResult(lReturn);   // 20261120: an approved change request reads its outcome here
            String lFinalStr = "{\"UserHeader\":" + lUserHeaderString + "," + "\"Data\":" + lReturn + "}";
//            LOGGER.warn("==================================> Final string response: {}", l_Final_Str);
            if (lMainTaskString.equals("UploadDB")) {
                LOGGER.info("{} - {} - Step {} - Start: pub result to redis", socketId, requestId, i++);
                lredis.publish("SubFrUpload", lFinalStr);
                LOGGER.info("{} - {} - Step {} - Response: publish result to redis", socketId, requestId, i++);
                return;
            }
            if (!lMainTaskString.equals("No")) {
                LOGGER.info("{} - {} - Step {} - Start: pub result to redis", socketId, requestId, i++);
                lredis.publish("SubFrSpecial", lFinalStr);
                LOGGER.info("{} - {} - Step {} - Response: publish result to redis", socketId, requestId, i++);
                return;
            }
            LOGGER.info("{} - {} - Step {} - Start: pub result to redis", socketId, requestId, i++);
            // 20261120: straight to SubFrJava. "SubFrDB" was a pure relay (Java received its own answer back through
            // Redis, spawned a task and re-published it unchanged): every result crossed Redis twice. The SubFrDB
            // handler stays for anything that still publishes there.
            lredis.publish("SubFrJava", lFinalStr);
            double lSize = ((double) lFinalStr.length() / (1024 * 1024));
            LOGGER.info("Done. Publish to SubFrDB completed!lReturn= {} MB at:", lSize);
            LOGGER.info("{} - {} - Step {} - Response: publish result to redis", socketId, requestId, i++);
        } catch (Exception e) {
            e.printStackTrace();
            LOGGER.info("Error in fnPub2DB {}", e.getMessage(), e);
        } finally {
            watch.stop();
            LOGGER.info("Finished processing fnPub2DB Total time: {}s", watch.getTime(TimeUnit.SECONDS));
        }
    }

    public static void insertQueryLog(JSONObject objectData, String lReturn, Long startTime, Long endTime) throws SQLException, JSONException {
        JSONArray arr = new JSONArray(lReturn);
        String msgErrSS = null;
        if (arr.length() > 0) {
            JSONObject obj = arr.getJSONObject(0);
            msgErrSS = obj.optString("msgErrSS", null);
        }
        String status = "SUCCESS";
        if(msgErrSS != null) {
            status = "ERROR";
        }
        String user = objectData
                .optJSONObject("UserHeader")
                .optString("User", null);

        String actionData = null;

        JSONObject dataObj = objectData.optJSONObject("Data");
        if (dataObj != null) {
            JSONArray actionArray = dataObj.optJSONArray("ActionArray");
            if (actionArray != null && actionArray.length() > 0) {
                JSONObject action = actionArray.optJSONObject(0);
                if (action != null) {
                    actionData = action.optString("Select", null);
                }
            }
        }
        String sql = """
            INSERT INTO TBL_QUERY_EDITOR_LOG (START_TIME, DURATION_MS,USER_NAME, STATUS,
            ERROR_MESSAGE, QUERY_TEXT) VALUES (?, ?, ?, ?, ?, ?)
        """;

        try (Connection conn = ConnPoolHikari.getOracleConn();
             PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setTimestamp(1, new Timestamp(startTime));
            ps.setLong(2, endTime - startTime);
            ps.setString(3, user);
            ps.setString(4,status);
            ps.setString(5, msgErrSS);
            ps.setString(6, actionData);

            ps.executeUpdate();
        } catch (Exception e) {
            LOGGER.error("Error when insertQueryLog {}", e.getMessage(), e);
        }
    }


    public static void validatePasswordUser(JSONObject jsonObjectMain) {
        if (jsonObjectMain == null) return;

        // Get UserHeader
        JSONObject userHeader = jsonObjectMain.optJSONObject("UserHeader");
        if (userHeader == null) return;

        // Process only SECTB_USER_DEF table
        String tableName = userHeader.optString("TableName", "");
        if (!"SECTB_USER_DEF".equalsIgnoreCase(tableName)) {
            return;
        }

        // Get Data -> ActionArray
        JSONObject data = jsonObjectMain.optJSONObject("Data");
        if (data == null) return;

        JSONArray actionArray = data.optJSONArray("ActionArray");
        if (actionArray == null) return;

        // Loop action blocks
        for (int i = 0; i < actionArray.length(); i++) {
            JSONObject actionBlock = actionArray.optJSONObject(i);
            if (actionBlock == null) continue;

            // INSERT block
            JSONObject insertObj = actionBlock.optJSONObject("INSERT");
            if (insertObj != null) {
                hashPasswordInRows(insertObj);
            }

            // UPDATE block
            JSONObject updateObj = actionBlock.optJSONObject("UPDATE");
            if (updateObj != null) {
                hashPasswordInRows(updateObj);
            }
        }
    }

    // Function that hashes field "3" for all rows
    private static void hashPasswordInRows(JSONObject actionObj) {
        try {
            for (Iterator it = actionObj.keys(); it.hasNext(); ) {
                String key = it.next().toString();
                JSONObject rowObject = actionObj.optJSONObject(key);
                if (rowObject == null) continue;

                JSONObject dataObject = rowObject.optJSONObject("Data");
                if (dataObject == null) continue;

                // Password assumed in "3"
                if (dataObject.has("3")) {
                    String plainPassword = dataObject.optString("3");
                    if (plainPassword != null && !plainPassword.isEmpty()) {
                        String hashed = BCrypt.hashpw(plainPassword, BCrypt.gensalt(12));
                        dataObject.put("3", hashed);
                    }
                }
            }
        } catch (Exception e) {
            e.printStackTrace();
        }

    }


    // 20261120: one shared pool instead of a new executor (= a new OS thread) created and destroyed for every step of
    // every request. Cached + daemon: same unbounded semantics as before, threads are reused and named.
    private static final java.util.concurrent.atomic.AtomicInteger ASYNC_SEQ = new java.util.concurrent.atomic.AtomicInteger();
    private static final ExecutorService ASYNC_POOL = Executors.newCachedThreadPool(r -> {
        Thread t = new Thread(r, "dg-step-" + ASYNC_SEQ.incrementAndGet());
        t.setDaemon(true);
        return t;
    });

    private static String runAsyncWithTimeout(Callable<String> task, int timeoutSeconds, String taskName) {
        Future<String> future = ASYNC_POOL.submit(task);
        try {
            return future.get(timeoutSeconds, TimeUnit.SECONDS);
        } catch (TimeoutException e) {
            LOGGER.warn("{} timeout after {} seconds", taskName, timeoutSeconds);
            future.cancel(true);
            return "";
        } catch (Exception e) {
            LOGGER.error("Error while executing {}", taskName, e);
            return "";
        }
    }

    private static String getRoleCode(String userCode, Connection conn) throws Exception {
        String sql =
                "SELECT ROLE_CODE " +
                        "FROM SECTB_USER_DEF " +
                        "WHERE USER_CODE = ?";
        try (
                PreparedStatement ps = conn.prepareStatement(sql)
        ) {

            ps.setString(1, userCode);

            try (ResultSet rs = ps.executeQuery()) {
                if (rs.next()) {
                    return rs.getString("ROLE_CODE");
                }
            }
        }
        return "";
    }

    public static void validateImportData(JSONObject request) throws Exception {
        try (Connection conn = ConnPoolHikari.getOracleConn()) {
            JSONObject userHeader = request.getJSONObject("UserHeader");

            String tableName = userHeader.optString("TableName");

            if (!"TBL_IMPORT_DATASET".equalsIgnoreCase(tableName)) {
                return;
            }
            String userCode = userHeader.optString("User");
            JSONObject data = request.getJSONObject("Data");
            JSONArray actionArray = data.getJSONArray("ActionArray");
            Map<String, String> tableMd = CommonUtil.getTableMetaData("TBL_IMPORT_DATASET", conn);

            String importStatusKey = tableMd.getOrDefault("IMPORT_STATUS", "7");

            for (int i = 0; i < actionArray.length(); i++) {

                JSONObject actionObj = actionArray.getJSONObject(i);
                boolean hasInsert = actionObj.has("INSERT") && actionObj.getJSONObject("INSERT").length() > 0;
                boolean hasDelete = actionObj.has("DELETE") && actionObj.getJSONObject("DELETE").length() > 0;
                if (hasInsert || hasDelete) {
                    actionObj.remove("INSERT");
                    actionObj.remove("DELETE");
                }
                if (actionObj.has("UPDATE")) {
                    JSONObject updates = actionObj.getJSONObject("UPDATE");
                    Iterator<String> updateKeys = updates.keys();
                    while (updateKeys.hasNext()) {

                        String rowKey = updateKeys.next();

                        JSONObject updateRow =
                                updates.getJSONObject(rowKey);

                        JSONObject updateData =
                                updateRow.getJSONObject("Data");

                        if (!updateData.has(importStatusKey)) {
                            continue;
                        }

                        String newStatus =
                                updateData.optString(importStatusKey, "");

                        newStatus = newStatus.toUpperCase();

                        if ("COMPLETED".equals(newStatus)) {
                            updateData.remove(importStatusKey);
                            continue;
                        }

                        boolean isAdmin = DatasetImportToLakeService.ALLOWED_ROLES.contains(getRoleCode(userCode, conn));

                        if (!isAdmin && ("APPROVED".equals(newStatus) || "REJECTED".equals(newStatus))) {
                            updateData.remove(importStatusKey);
                        }
                    }
                }
            }
        } catch (Exception e) {
            e.printStackTrace();
        }

    }

    public static void fnPub2AllExcel(String pStrJson) throws SQLException, JSONException {

        JSONObject l_JsonObjMain = new JSONObject(pStrJson);
        JSONArray l_JsonArrData = l_JsonObjMain.getJSONArray("ArrJSON");

        int l_rowcountAll = l_JsonArrData.length();
        int l_fileCount = l_JsonObjMain.getInt("fileCount");
        int l_romCountFr = l_JsonObjMain.getInt("rowCountFrom");
        int l_romCountTo = l_JsonObjMain.getInt("rowCountTo");

        try {

            int l_FileCnt = 1;
            int l_rowCnt = 0;
            int l_Return = 0;
            int l_RecLimit = gClsJavaJdbc001.gExcelRecLimit;
            l_FileCnt += (int) (l_romCountFr / l_RecLimit);

            gHardFileLimit = gClsJavaJdbc001.gHardFileLimit;
            String l_ExcelDir = gClsJavaJdbc001.gExcelDir.trim();
            l_ExcelDir = l_ExcelDir.trim();
            if ((fnRightStr(l_ExcelDir, 1) != "/") && (l_ExcelDir != "")) {
                l_ExcelDir += "/";
            }
            String l_ExcelFile = gClsJavaJdbc001.gExcelDefaultFile;
            //JSONObject l_Meta=gClsJavaJdbc001.fnGetMeta(pRs);

            l_ExcelFile = l_ExcelDir + l_ExcelFile;
            boolean l_RsClosed = ((l_rowCnt + 1) >= l_rowcountAll);
            timeStamp = new SimpleDateFormat("yyyy.MM.dd.HH.mm.ss.SSS").format(new Timestamp(System.currentTimeMillis()));
            LOGGER.info("fnPub2AllExcel: Start with l_rowCnt= {}  at :", l_rowCnt);
            while (!l_RsClosed) {
                String l_pad = (l_FileCnt + 1000) + "";
                l_pad = fnRightStr(l_pad, 3);
                String l_FinalExcelFile = l_ExcelFile + l_pad + ".xlsx";
                //l_Return=fnWriteFile(l_FinalExcelFile,pRs,l_Meta,l_RecLimit,l_rowCnt);
                //l_Return=fnRedisPubFile(l_FileCnt,pRs,l_Meta,l_RecLimit,l_rowCnt);
                timeStamp = new SimpleDateFormat("yyyy.MM.dd.HH.mm.ss.SSS").format(new Timestamp(System.currentTimeMillis()));
                LOGGER.info("fnPub2AllExcel: Get Pub l_rowcountAll={}~l_romCountFr={}~l_romCountTo={}~l_rowCnt={}~l_RecLimit={}~l_FileCnt={}~gHardFileLimit={}", l_rowcountAll, l_romCountFr, l_romCountTo, l_rowCnt, l_RecLimit, l_FileCnt, gHardFileLimit);

                l_Return = fnWritePub2Excel(l_JsonObjMain, l_FinalExcelFile, l_RecLimit, l_rowCnt);
                l_RsClosed = ((l_rowCnt + 1) >= l_rowcountAll);
                if ((l_Return == 0) && (!l_RsClosed)) {
                    l_rowCnt += l_RecLimit;
                    l_FileCnt += 1;
                } else {
                    LOGGER.info("END: DONE Export all {} files  at :", l_FileCnt);
                    break;
                }
                if (l_FileCnt >= gHardFileLimit) {
                    LOGGER.info("END*: DONE Export until limit ={} files  at :", gHardFileLimit);
                    break;
                }
            }

        } catch (SQLException | JSONException e) {
            LOGGER.error(e);
            throw e;
        } catch (Exception e) {
            LOGGER.error(e);
        }

    }

    public void run() {
        try {
            gClsJavaJdbc001 = new ClsJavaJdbc();
        } catch (Exception e) {
            e.printStackTrace();
            return;
        }
        try {
            LOGGER.info("message:Sub lType({}) ={}", lUser, lType);
            if (lType.equals("SubToDB")) {
                timeStamp = new SimpleDateFormat("yyyy.MM.dd.HH.mm.ss").format(new Timestamp(System.currentTimeMillis()));
                LOGGER.info("message:Sub received SubToDB({})~length={} at:", lUser, lQuery.length());
                fnPub2DB(lQuery);
            }
            if (lType.equals("SubFrDB")) {
                timeStamp = new SimpleDateFormat("yyyy.MM.dd.HH.mm.ss").format(new Timestamp(System.currentTimeMillis()));
                LOGGER.info("message:Sub received SubFrDB({})~length={} at:", lUser, lQuery.length());
                lredis.publish("SubFrJava", lQuery);
            }
            if (lType.equals("SubUpdatePwdInDB")) {
                LOGGER.info("message:Sub received SubUpdatePwdInDB({})~length={} at:", lUser, lQuery.length());
                fnChangePassword(lQuery);
            }
        } catch (Exception e) {
            timeStamp = new SimpleDateFormat("yyyy.MM.dd.HH.mm.ss").format(new Timestamp(System.currentTimeMillis()));
            LOGGER.info("my thread({})  interrupted at ", lUser);
        }
        timeStamp = new SimpleDateFormat("yyyy.MM.dd.HH.mm.ss").format(new Timestamp(System.currentTimeMillis()));
        LOGGER.info("My thread({}) run is over at  ", lUser);
    }

    private void fnChangePassword(String jsonString) throws JSONException {
        String sql = "UPDATE SECTB_USER_DEF SET USER_PASSWORD = ? WHERE USER_CODE = ? ";
        try (Connection oraCnn = ConnPoolHikari.getOracleConn();
             PreparedStatement preparedStatement = oraCnn.prepareStatement(sql)) {
            JSONObject userInfo = new JSONObject(jsonString);
            String userId = userInfo.getString("userId");
            String newPass = userInfo.getString("newPass");
            String hashPassword = BCrypt.hashpw(newPass, BCrypt.gensalt(12));
            preparedStatement.setString(1, hashPassword);
            preparedStatement.setString(2, userId);
            preparedStatement.executeUpdate();
        } catch (Exception e) {
            e.printStackTrace();
            LOGGER.error("Error when update password: ", e);
        }
    }

    public void start() {
        if (t == null) {
            t = new Thread(this, "");
            t.start();
        }
    }
}
