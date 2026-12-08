import vnpt.coe.bigdata.database.ClsJavaJdbc;
import vnpt.coe.bigdata.service.MultiRun;

import java.sql.SQLException;

public class TestPubSubExcel {
    public static void main(String[] args) throws Exception {
        MultiRun.gClsJavaJdbc001 = new ClsJavaJdbc();
        String json = """
                {
                  "Data": {
                    "UserData": {
                      "SocketChannel": "Data",
                      "TableName": "PARATB_ENGINE_CALCMAP001",
                      "MyAction": "UPLOAD",
                      "User": "NGUYENLT",
                      "SpecialMission": "UploadExcel",
                      "SocketId": "_y-muk3bB6PARv9kAAAD",
                      "SpecialMessage": {
                        "TableName": "PARATB_ENGINE_CALCMAP001",
                        "GetData": "N",
                        "FileName": "C:\\\\UPLOAD\\\\NGUYENLT_NGUYENLT_TEST_UPLOAD_20260702_103108.xlsx",
                        "Error": {}
                      }
                    },
                    "ActionArray": [{}]
                  },
                  "UserHeader": {
                    "SocketChannel": "Data",
                    "TableName": "PARATB_ENGINE_CALCMAP001",
                    "MyAction": "UPLOAD",
                    "User": "NGUYENLT",
                    "SpecialMission": "UploadExcel",
                    "SocketId": "_y-muk3bB6PARv9kAAAD",
                    "SpecialMessage": {
                      "TableName": "PARATB_ENGINE_CALCMAP001",
                      "GetData": "N",
                      "FileName": "C:\\\\UPLOAD\\\\NGUYENLT_NGUYENLT_TEST_UPLOAD_20260702_103108.xlsx",
                      "Error": {}
                    }
                  }
                }
                """;
        MultiRun.fnPub2DB(json);
    }
}
