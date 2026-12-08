package vnpt.coe.bigdata.service.function;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.util.Iterator;

import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.json.JSONObject;
import vnpt.coe.bigdata.database.ConnPoolHikari;


public class StateApprove {
    private static final Logger LOGGER = LogManager.getLogger(StateApprove.class);

    public static boolean isApprove(String l_MainDataString) {
        try {
            JSONObject mainData = new JSONObject(l_MainDataString);

            String action = mainData.getJSONObject("UserData").getString("MyAction");

            return action.startsWith("APPROVE");

        } catch (Exception e) {
            LOGGER.error("Error get action approve data: {}", e.getMessage());
            return false;
        }
    }

    public void process(String mainDataString) {
        Connection oracleConn = null;
        try {
            LOGGER.info("tthai - StateApprove - process");
            oracleConn = ConnPoolHikari.getOracleConn();
            JSONObject mainData = new JSONObject(mainDataString);
            String user_request = mainData.getJSONObject("UserData").getString("User");
            String tableName = mainData.getJSONObject("UserData").getString("TableName");
            String action = mainData.getJSONObject("UserData").getString("MyAction");
            JSONObject approveObject = mainData
                    .getJSONArray("ActionArray")
                    .getJSONObject(0)
                    .getJSONObject("APPROVE");
            Iterator<String> keys = (Iterator<String>) approveObject.keys();
            while (keys.hasNext()) {
                String key = keys.next();
                String keyObj = approveObject.getJSONObject(key).getString("Key");
                if(action.equals("APPROVE_REQUEST")){
                    processApproveRequest(oracleConn, tableName, keyObj, user_request);
                } else if(action.equals("APPROVE_ACCEPT")){
                    processApproveAccept(oracleConn, tableName, keyObj, user_request);
                } else if(action.equals("APPROVE_REJECT")){
                    processApproveReject(oracleConn, tableName, keyObj, user_request);
                }

            }

        } catch (Exception e) {
            LOGGER.error("Error process Sync: {}", e.getMessage());
        } finally {
            try {
                if (oracleConn != null) oracleConn.close();
            } catch (Exception e) {
                LOGGER.warn("Error closing connections", e);
            }
        }
    }

    private void processApproveRequest(Connection oracleConn, String tableName, String keyObj, String user_request){
        PreparedStatement statement = null;
        ResultSet resultSet = null;
        try {
            int status_approve = -1;
            statement = oracleConn.prepareStatement("SELECT APPROVED_STATUS FROM " + tableName + " A WHERE A.ROWID = ?");
            statement.setString(1, keyObj);
            resultSet = statement.executeQuery();
            if(resultSet.next()){
                status_approve = resultSet.getInt("APPROVED_STATUS"); // 0: DRAFT | 1: PENDING | 2: APPROVE | 3:REJECT
            }

            if(status_approve == 1 || status_approve == 2){
                return;
            }

            try {
                if(resultSet != null) resultSet.close();
            } catch (Exception e) {
            }

            try {
                if(statement != null) statement.close();
            } catch (Exception e) {
            }

            statement = oracleConn.prepareStatement("UPDATE " + tableName + " A SET APPROVED_STATUS = 1, APPROVE_REQUEST_USER = ?, APPROVE_REQUEST_TIME=sysdate WHERE A.ROWID = ?");
            statement.setString(1, user_request);
            statement.setString(2, keyObj);
            statement.executeUpdate();
        } catch (Exception e) {
            LOGGER.error("Error processApproveReques: {}", e.getMessage());
        }
    }

    private void processApproveAccept(Connection oracleConn, String tableName, String keyObj, String user_request){
        PreparedStatement statement = null;
        ResultSet resultSet = null;
        try {
            int status_approve = -1;
            statement = oracleConn.prepareStatement("SELECT APPROVED_STATUS FROM " + tableName + " A WHERE A.ROWID = ?");
            statement.setString(1, keyObj);
            resultSet = statement.executeQuery();
            if(resultSet.next()){
                status_approve = resultSet.getInt("APPROVED_STATUS"); // 0: DRAFT | 1: PENDING | 2: APPROVE | 3:REJECT
            }

            if(status_approve != 1){
                return;
            }

            try {
                if(resultSet != null) resultSet.close();
            } catch (Exception e) {
            }

            try {
                if(statement != null) statement.close();
            } catch (Exception e) {
            }

            statement = oracleConn.prepareStatement("UPDATE " + tableName + " A SET APPROVED_STATUS = 2, APPROVE_ACCEPT_USER = ?, APPROVE_ACCEPT_TIME=sysdate WHERE A.ROWID = ?");
            statement.setString(1, user_request);
            statement.setString(2, keyObj);
            int result = statement.executeUpdate();

        } catch (Exception e) {
            LOGGER.error("Error processApproveReques: {}", e.getMessage());
        }
    }

    private void processApproveReject(Connection oracleConn, String tableName, String keyObj, String user_request){
        PreparedStatement statement = null;
        ResultSet resultSet = null;
        try {
            int status_approve = -1;
            statement = oracleConn.prepareStatement("SELECT APPROVED_STATUS FROM " + tableName + " A WHERE A.ROWID = ?");
            statement.setString(1, keyObj);
            resultSet = statement.executeQuery();
            if(resultSet.next()){
                status_approve = resultSet.getInt("APPROVED_STATUS"); // 0: DRAFT | 1: PENDING | 2: APPROVE | 3:REJECT
            }

            if(status_approve == 0 || status_approve == 3){
                return;
            }

            try {
                if(resultSet != null) resultSet.close();
            } catch (Exception e) {
            }

            try {
                if(statement != null) statement.close();
            } catch (Exception e) {
            }

            statement = oracleConn.prepareStatement("UPDATE " + tableName + " A SET APPROVED_STATUS = 3, APPROVE_ACCEPT_USER = ?, APPROVE_ACCEPT_TIME=sysdate WHERE A.ROWID = ?");
            statement.setString(1, user_request);
            statement.setString(2, keyObj);
            int result = statement.executeUpdate();
            LOGGER.info("processApproveReject2:" + tableName+"-"+ keyObj+"-"+user_request+"-"+status_approve+"-"+result);
        } catch (Exception e) {
            LOGGER.error("Error processApproveReques: {}", e.getMessage());
        }
    }
}
