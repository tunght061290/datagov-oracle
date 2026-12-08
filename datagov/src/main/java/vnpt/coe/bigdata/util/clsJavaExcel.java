package vnpt.coe.bigdata.util;

import io.lettuce.core.RedisClient;
import io.lettuce.core.RedisURI;
import io.lettuce.core.api.sync.RedisCommands;
import io.lettuce.core.pubsub.StatefulRedisPubSubConnection;
import org.dhatim.fastexcel.*;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import vnpt.coe.bigdata.database.ClsJavaJdbc;

import java.io.FileOutputStream;
import java.io.OutputStream;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.text.SimpleDateFormat;


public class clsJavaExcel {

    public static long g_Time_start = System.currentTimeMillis();
    public static long g_Time_end_validation = System.currentTimeMillis();
    public static long g_Time_end_query = System.currentTimeMillis();
    public static long g_Time_start_excel = System.currentTimeMillis();
    public static long g_Time_end = System.currentTimeMillis();

    public static RedisCommands<String, String> gRedis;
    public static RedisClient gClient;
    public static StatefulRedisPubSubConnection<String, String> gPubsub;


    private static int gHardFileLimit = 100;
    private static String timeStamp = "";
    public static ClsJavaJdbc gClsJavaJdbc001;

    public clsJavaExcel() throws Exception {

        try {
            gClsJavaJdbc001 = new ClsJavaJdbc();
        } catch (Exception e) {
            e.printStackTrace();
            return;
        }
        timeStamp = new SimpleDateFormat("yyyy.MM.dd.HH.mm.ss.SSS").format(new Timestamp(System.currentTimeMillis()));
        gClsJavaJdbc001.fnLog("clsJavaExcel: Start at :" + timeStamp);


    }

    public void fnRedisStart() throws Exception {
        gClient = RedisClient.create(RedisURI.Builder.redis(gClsJavaJdbc001.gRedisUrl, gClsJavaJdbc001.gRedisPort).build());
        gPubsub = gClient.connectPubSub();
        gRedis = gClient.connect().sync();
        gRedis.flushall();
    }

    public static String fnRightStr(String value, int length) {
        // To get right characters from a string, change the begin index.
        return value.substring(value.length() - length);
    }

    public static int fnRedisPubFile(int pFileCount, ResultSet pRs, JSONObject pMeta, int pRecLimit, int pStartIdx) throws Exception {
        int l_return = 0;
        int l_rowNum = 0;
        String l_sep001 = "";
        String l_sep002 = "";
        String l_rowString001 = "";
        String l_dataString001 = "";
        //try (OutputStream os = new FileOutputStream(pFileName); ) {
        try {
            JSONArray l_MetaArr = pMeta.getJSONArray("MetaArray");
            JSONObject l_MetaObj = pMeta.getJSONObject("MetaObject");

            timeStamp = new SimpleDateFormat("yyyy.MM.dd.HH.mm.ss.SSS").format(new Timestamp(System.currentTimeMillis()));
            gClsJavaJdbc001.fnLog("BEGIN: Pub data at :" + timeStamp);


            JSONArray l_ArrData001 = new JSONArray();
            JSONArray l_ArrRow001 = new JSONArray();
            JSONObject l_JsonObjPub001 = new JSONObject();

            l_dataString001 = "[";
            l_rowString001 = "[";
            l_sep001 = "";
            for (int cellnum = 0; cellnum < l_MetaArr.length(); cellnum++) {
                JSONObject l_JsonObj001 = l_MetaArr.getJSONObject(cellnum);
                //l_rowString001+=l_sep001+"\""+l_JsonObj001.getString("ColName")+"\"";
                //l_sep001=",";
                l_ArrRow001.put(l_JsonObj001.getString("ColName"));

            }
            l_rowString001 += "]";
            l_dataString001 += l_sep002 + l_rowString001;
            l_sep002 = ",";
            l_ArrData001.put(l_ArrRow001);
            while (pRs.next()) {
                l_rowNum += 1;
                if (l_rowNum % 100000 == 0) {
                    timeStamp = new SimpleDateFormat("yyyy.MM.dd.HH.mm.ss.SSS").format(new Timestamp(System.currentTimeMillis()));
                    gClsJavaJdbc001.fnLog("Pub data for " + (l_rowNum + pStartIdx) + "th rows at :" + timeStamp);
                }
                l_ArrRow001 = new JSONArray();

                //l_rowString001="[";
                //l_sep001="";

                for (int cellnum = 0; cellnum < l_MetaArr.length(); cellnum++) {

                    //l_rowString001+=l_sep001+"\""+gClsJavaJdbc001.fnGetFieldString(pRs,cellnum,l_MetaArr)+"\"";
                    //l_sep001=",";
                    l_ArrRow001.put(gClsJavaJdbc001.fnGetFieldString(pRs, cellnum, l_MetaArr));
                }
                //l_dataString001+=l_sep002+l_rowString001;
                l_ArrData001.put(l_ArrRow001);
                if (l_rowNum >= pRecLimit) {
                    break;
                }
            }// end while

            //l_dataString001+="]";
            l_JsonObjPub001.put("fileCount", pFileCount);
            l_JsonObjPub001.put("rowCountFrom", (pFileCount - 1) * pRecLimit);
            l_JsonObjPub001.put("rowCountTo", (pFileCount - 1) * pRecLimit + l_rowNum);
            l_JsonObjPub001.put("ArrJSON", l_ArrData001);


            l_JsonObjPub001.put("finalFile", 0);
            boolean l_RsClosed = (!pRs.next());
            if (l_RsClosed) {
                l_JsonObjPub001.put("finalFile", 1);
                l_return = 1;
            }
            l_dataString001 = l_JsonObjPub001.toString();

            gRedis.publish("ExcelPub001", l_dataString001);
            gClsJavaJdbc001.fnLog("Pub Data size=" + (l_dataString001.length()) + " at :" + timeStamp);

            timeStamp = new SimpleDateFormat("yyyy.MM.dd.HH.mm.ss.SSS").format(new Timestamp(System.currentTimeMillis()));
            gClsJavaJdbc001.fnLog("Pub Data  for " + (l_rowNum + pStartIdx) + "th rows at :" + timeStamp);
            gClsJavaJdbc001.fnLog("END: Pub Data at :" + timeStamp);

        } catch (Exception e) {
            e.printStackTrace();
            gClsJavaJdbc001.fnLog("" + e);
        }
        return l_return;

    }

    public static int fnWriteFile(String pFileName, ResultSet pRs, JSONObject pMeta, int pRecLimit, int pStartIdx) throws Exception {
        int l_return = 0;
        int l_rowNum = 0;
        try (OutputStream os = new FileOutputStream(pFileName);) {

            JSONArray l_MetaArr = pMeta.getJSONArray("MetaArray");
            JSONObject l_MetaObj = pMeta.getJSONObject("MetaObject");

            timeStamp = new SimpleDateFormat("yyyy.MM.dd.HH.mm.ss.SSS").format(new Timestamp(System.currentTimeMillis()));
            gClsJavaJdbc001.fnLog("BEGIN: Export file " + pFileName + " at :" + timeStamp);

            Workbook wb = new Workbook(os, "MyApplication", "1.0");
            Worksheet ws1 = wb.newWorksheet("Sheet1");


            for (int cellnum = 0; cellnum < l_MetaArr.length(); cellnum++) {
                JSONObject l_JsonObj001 = l_MetaArr.getJSONObject(cellnum);
                ws1.value(0, cellnum, l_JsonObj001.getString("ColName"));
            }

            while (pRs.next()) {
                l_rowNum += 1;
                if (l_rowNum % 100000 == 0) {
                    timeStamp = new SimpleDateFormat("yyyy.MM.dd.HH.mm.ss.SSS").format(new Timestamp(System.currentTimeMillis()));
                    gClsJavaJdbc001.fnLog("Export file " + pFileName + " for " + (l_rowNum + pStartIdx) + "th rows at :" + timeStamp);
                }

                for (int cellnum = 0; cellnum < l_MetaArr.length(); cellnum++) {
                    ws1.value(l_rowNum, cellnum, gClsJavaJdbc001.fnGetFieldString(pRs, cellnum, l_MetaArr));
                }
                if (l_rowNum >= pRecLimit) {
                    break;
                }
            }// end while

            wb.finish();
            boolean l_RsClosed = (!pRs.next());
            if (l_RsClosed) {
                l_return = 1;
            }
            timeStamp = new SimpleDateFormat("yyyy.MM.dd.HH.mm.ss.SSS").format(new Timestamp(System.currentTimeMillis()));
            gClsJavaJdbc001.fnLog("Export file " + pFileName + " for " + (l_rowNum + pStartIdx) + "th rows at :" + timeStamp);
            gClsJavaJdbc001.fnLog("END: Export file " + pFileName + "  at :" + timeStamp);

        } catch (Exception e) {
            e.printStackTrace();
            gClsJavaJdbc001.fnLog("" + e);
        }
        return l_return;

    }


    public static int fnRedisPubFormat(int pFileCount, ResultSet pRs, JSONObject pMeta, int pRecLimit, int pStartIdx) throws Exception {
        int l_return = 0;
        int l_rowNum = 0;
        String l_sep001 = "";
        String l_sep002 = "";
        String l_rowString001 = "";
        String l_dataString001 = "";
        //try (OutputStream os = new FileOutputStream(pFileName); ) {
        try {
            JSONArray l_MetaArr = pMeta.getJSONArray("MetaArray");
            JSONObject l_MetaObj = pMeta.getJSONObject("MetaObject");

            timeStamp = new SimpleDateFormat("yyyy.MM.dd.HH.mm.ss.SSS").format(new Timestamp(System.currentTimeMillis()));
            gClsJavaJdbc001.fnLog("BEGIN: Pub Format  data at :" + timeStamp);


            JSONArray l_ArrData001 = new JSONArray();
            JSONArray l_ArrRow001 = new JSONArray();
            JSONObject l_JsonObjPub001 = new JSONObject();

            l_dataString001 = "[";
            l_rowString001 = "[";
            l_sep001 = "";
            for (int cellnum = 0; cellnum < l_MetaArr.length(); cellnum++) {
                JSONObject l_JsonObj001 = l_MetaArr.getJSONObject(cellnum);
                //l_rowString001+=l_sep001+"\""+l_JsonObj001.getString("ColName")+"\"";
                //l_sep001=",";
                l_ArrRow001.put(l_JsonObj001.getString("ColName"));

            }
            l_rowString001 += "]";
            l_dataString001 += l_sep002 + l_rowString001;
            l_sep002 = ",";
            l_ArrData001.put(l_ArrRow001);
            while (pRs.next()) {
                l_rowNum += 1;
                if (l_rowNum % 100000 == 0) {
                    timeStamp = new SimpleDateFormat("yyyy.MM.dd.HH.mm.ss.SSS").format(new Timestamp(System.currentTimeMillis()));
                    gClsJavaJdbc001.fnLog("Pub Format  data for " + (l_rowNum + pStartIdx) + "th rows at :" + timeStamp);
                }
                l_ArrRow001 = new JSONArray();

                //l_rowString001="[";
                //l_sep001="";

                for (int cellnum = 0; cellnum < l_MetaArr.length(); cellnum++) {

                    //l_rowString001+=l_sep001+"\""+gClsJavaJdbc001.fnGetFieldString(pRs,cellnum,l_MetaArr)+"\"";
                    //l_sep001=",";
                    l_ArrRow001.put(gClsJavaJdbc001.fnGetFieldString(pRs, cellnum, l_MetaArr));
                }
                //l_dataString001+=l_sep002+l_rowString001;
                l_ArrData001.put(l_ArrRow001);
                if (l_rowNum >= pRecLimit) {
                    break;
                }
            }// end while

            //l_dataString001+="]";
            l_JsonObjPub001.put("fileCount", pFileCount);
            l_JsonObjPub001.put("rowCountFrom", (pFileCount - 1) * pRecLimit);
            l_JsonObjPub001.put("rowCountTo", (pFileCount - 1) * pRecLimit + l_rowNum);
            l_JsonObjPub001.put("ArrJSON", l_ArrData001);
            l_dataString001 = l_JsonObjPub001.toString();
            gClsJavaJdbc001.fnLog("Pub Format  Data size=" + (l_dataString001.length()) + " at :" + timeStamp);

            l_JsonObjPub001.put("finalFile", 0);
            boolean l_RsClosed = (!pRs.next());
            if (l_RsClosed) {
                l_JsonObjPub001.put("finalFile", 1);
                l_return = 1;
            }
            l_dataString001 = l_JsonObjPub001.toString();

            gRedis.publish("FormatPub001", l_dataString001);
            gClsJavaJdbc001.fnLog("Pub Format Data size=" + (l_dataString001.length()) + " at :" + timeStamp);
            timeStamp = new SimpleDateFormat("yyyy.MM.dd.HH.mm.ss.SSS").format(new Timestamp(System.currentTimeMillis()));
            gClsJavaJdbc001.fnLog("Pub Format Data  for " + (l_rowNum + pStartIdx) + "th rows at :" + timeStamp);
            gClsJavaJdbc001.fnLog("END: Pub Format  Data at :" + timeStamp);

        } catch (Exception e) {
            e.printStackTrace();
            gClsJavaJdbc001.fnLog("" + e);
        }
        return l_return;

    }

    public static void fnWriteAllFormats(ResultSet pRs) throws SQLException, JSONException {


        try {

            int l_FileCnt = 1;
            int l_rowCnt = 0;
            int l_Return = 0;
            int l_RecLimit = gClsJavaJdbc001.gRedisCache;
            gHardFileLimit = gClsJavaJdbc001.gHardFileLimit;
            String l_FormatDir = gClsJavaJdbc001.gFormatDir.trim();
            l_FormatDir = l_FormatDir.trim();
            if ((fnRightStr(l_FormatDir, 1) != "/") && (l_FormatDir != "")) {
                l_FormatDir += "/";
            }
            String l_FormatFile = gClsJavaJdbc001.gFormatDefaultFile;
            JSONObject l_Meta = gClsJavaJdbc001.fnGetMeta(pRs);

            //l_ExcelFile=l_ExcelDir+l_ExcelFile;
            boolean l_RsClosed = (!pRs.next());

            while (!l_RsClosed) {
                String l_pad = (l_FileCnt + 1000) + "";
                l_pad = fnRightStr(l_pad, 3);
                //String l_FinalExcelFile=l_ExcelFile+l_pad+".html";
                //l_Return=fnWriteFile(l_FinalExcelFile,pRs,l_Meta,l_RecLimit,l_rowCnt);
                l_Return = fnRedisPubFormat(l_FileCnt, pRs, l_Meta, l_RecLimit, l_rowCnt);
                l_RsClosed = (!pRs.next());
                if (l_Return == 0) {
                    l_rowCnt += l_RecLimit;
                    l_FileCnt += 1;
                } else {
                    gClsJavaJdbc001.fnLog("END: DONE Export Format  all " + l_FileCnt + " files  at :" + timeStamp);
                    break;
                }
                if (l_FileCnt >= gHardFileLimit) {
                    gClsJavaJdbc001.fnLog("END*: DONE Export Format  all " + l_FileCnt + " files  at :" + timeStamp);
                    break;
                }

            }


        } catch (SQLException e) {

            e.printStackTrace();
            gClsJavaJdbc001.fnLog("" + e);
            throw e;
        } catch (JSONException e) {

            e.printStackTrace();
            gClsJavaJdbc001.fnLog("" + e);
            throw e;
        } catch (Exception e) {

            e.printStackTrace();
            gClsJavaJdbc001.fnLog("" + e);

        }


    }

    public static void fnWriteAllFiles(String pExcelDir, String pFileName, ResultSet pRs) throws SQLException, JSONException {


        try {

            int l_FileCnt = 1;
            int l_rowCnt = 0;
            int l_Return = 0;
            int l_RecLimit = gClsJavaJdbc001.gRedisCache;
            gHardFileLimit = gClsJavaJdbc001.gHardFileLimit;
            String l_ExcelDir = gClsJavaJdbc001.gExcelDir.trim();
            l_ExcelDir = pExcelDir.trim();
            if ((fnRightStr(l_ExcelDir, 1) != "/") && (l_ExcelDir != "")) {
                l_ExcelDir += "/";
            }
            String l_ExcelFile = gClsJavaJdbc001.gExcelDefaultFile;
            JSONObject l_Meta = gClsJavaJdbc001.fnGetMeta(pRs);

            if (pFileName != null) {
                l_ExcelFile = pFileName;
            }
            l_ExcelFile = l_ExcelDir + l_ExcelFile;
            boolean l_RsClosed = (!pRs.next());

            while (!l_RsClosed) {
                String l_pad = (l_FileCnt + 1000) + "";
                l_pad = fnRightStr(l_pad, 3);
                String l_FinalExcelFile = l_ExcelFile + l_pad + ".xlsx";
                //l_Return=fnWriteFile(l_FinalExcelFile,pRs,l_Meta,l_RecLimit,l_rowCnt);
                l_Return = fnRedisPubFile(l_FileCnt, pRs, l_Meta, l_RecLimit, l_rowCnt);
                l_RsClosed = (!pRs.next());
                if (l_Return == 0) {
                    l_rowCnt += l_RecLimit;
                    l_FileCnt += 1;
                } else {
                    gClsJavaJdbc001.fnLog("END: DONE Export all " + l_FileCnt + " files  at :" + timeStamp);
                    break;
                }
                if (l_FileCnt >= gHardFileLimit) {
                    gClsJavaJdbc001.fnLog("END*: DONE Export all " + l_FileCnt + " files  at :" + timeStamp);
                    break;
                }

            }


        } catch (SQLException e) {

            e.printStackTrace();
            gClsJavaJdbc001.fnLog("" + e);
            throw e;
        } catch (JSONException e) {

            e.printStackTrace();
            gClsJavaJdbc001.fnLog("" + e);
            throw e;
        } catch (Exception e) {

            e.printStackTrace();
            gClsJavaJdbc001.fnLog("" + e);

        }


    }

    public static void fnTimeLineSummary() throws Exception {
        gClsJavaJdbc001.fnLog("Timelines summary:");
        long l_Duration_milis = g_Time_end_validation - g_Time_start;
        float l_Duration_seconds = l_Duration_milis / 1000f;

        gClsJavaJdbc001.fnLog("Connection validation duration :" + l_Duration_seconds + " seconds (=" + l_Duration_milis + " milliseconds)");
        l_Duration_milis = g_Time_start_excel - g_Time_end_validation;
        l_Duration_seconds = l_Duration_milis / 1000f;

        gClsJavaJdbc001.fnLog("Query duration :" + l_Duration_seconds + " seconds (=" + l_Duration_milis + " milliseconds)");
        l_Duration_milis = g_Time_end - g_Time_end_query;
        l_Duration_seconds = l_Duration_milis / 1000f;

        gClsJavaJdbc001.fnLog("Excel extraction duration :" + l_Duration_seconds + " seconds (=" + l_Duration_milis + " milliseconds)");
    }

    public static void fnQuery2Excel(String pPwd, String pSQL, String pExcelDir, String pFileName) throws SQLException, JSONException {
        try {
            String l_MsgConnection = gClsJavaJdbc001.fnGetConnection(pPwd);
            timeStamp = new SimpleDateFormat("yyyy.MM.dd.HH.mm.ss.SSS").format(new Timestamp(System.currentTimeMillis()));
            gClsJavaJdbc001.fnLog("BEGIN: Start executing Query  at :" + timeStamp);
            ResultSet l_rs = null;
            if (gClsJavaJdbc001.gCursor_Option.compareTo("Y") == 0) {
                timeStamp = new SimpleDateFormat("yyyy.MM.dd.HH.mm.ss.SSS").format(new Timestamp(System.currentTimeMillis()));
                gClsJavaJdbc001.fnLog("Query: Procedure & Cursor case  at :" + timeStamp);
                l_rs = gClsJavaJdbc001.performProc(pSQL);
            } else {
                l_rs = gClsJavaJdbc001.performQuery(pSQL);
            }

            g_Time_end_query = System.currentTimeMillis();
            timeStamp = new SimpleDateFormat("yyyy.MM.dd.HH.mm.ss.SSS").format(new Timestamp(System.currentTimeMillis()));
            gClsJavaJdbc001.fnLog("END: Done executing Query  at :" + timeStamp);
            g_Time_start_excel = System.currentTimeMillis();
            gClsJavaJdbc001.fnLog("BEGIN: Start Exporting Excel  at :" + timeStamp);
            fnWriteAllFiles(pExcelDir, pFileName, l_rs);
            g_Time_end = System.currentTimeMillis();
            timeStamp = new SimpleDateFormat("yyyy.MM.dd.HH.mm.ss.SSS").format(new Timestamp(System.currentTimeMillis()));
            gClsJavaJdbc001.fnLog("END: Done Exporting Excel at :" + timeStamp);
            if (l_rs != null) {
                l_rs.close();
                l_rs = null;
            }
            //gClsJavaJdbc001.fnCloseConnection();
        } catch (SQLException | JSONException e) {

            e.printStackTrace();
            gClsJavaJdbc001.fnLog("" + e);
            throw e;
        } catch (Exception e) {

            e.printStackTrace();
            gClsJavaJdbc001.fnLog("" + e);

        }
    }

}


