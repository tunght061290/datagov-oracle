package vnpt.coe.bigdata.service.function;

import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.json.JSONObject;
import vnpt.coe.bigdata.connect.RedisBI;
import vnpt.coe.bigdata.database.ConnPoolHikari;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;

public class ChangeConnectionBI {
    private static final Logger LOGGER = LogManager.getLogger(ChangeConnectionBI.class);

    private static final String TABLE_NAME = "TBL_MANAGE_URL_CONN";

    public static boolean isChangeConnectionBI(String mainDataString) {
        try {
            JSONObject mainData = new JSONObject(mainDataString);

            String tableName = mainData.getJSONObject("UserData").getString("TableName");

            String action = mainData.getJSONObject("UserData").getString("MyAction");

            return (action.equals("UPDATE") || action.equals("UPLOAD")) && TABLE_NAME.equals(tableName);
        } catch (Exception e) {
            LOGGER.error("Error get is change connection: {}", e.getMessage());
            return false;
        }
    }

    public void changeConnectionBI(){
        try (Connection conn = ConnPoolHikari.getOracleConn();
             PreparedStatement preparedStatement = conn.prepareStatement("SELECT * FROM " + TABLE_NAME + " WHERE status = 'ACTIVE' FETCH FIRST 1 ROW ONLY ");){
            ResultSet resultSet = preparedStatement.executeQuery();
            if(resultSet.next()){
                String datasource =  resultSet.getString("DESCRIPTION_CONN");
                String message = String.format("{\"action\":\"changeConnection\",\"metadata\":{\"datasource-name\":\"%s\"}}", datasource);
                RedisBI.publishMessage(message);
                RedisBI.publishMessage("{\"action\":\"syncPrivileges\",\"metadata\":null}");
            }
        } catch (Exception e) {
            LOGGER.error("Error when change connection: {}", e.getMessage());
        }
    }
}
