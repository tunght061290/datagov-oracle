DECLARE
    l_jsonObj001 Json_Object_T;
    l_jsonObj002 Json_Object_T;
    l_jsonObj003 Json_Object_T;
    
    
    l_jsonArr001 Json_Array_T;
    l_jsonArr002 Json_Array_T;
    l_jsonArr003 Json_Array_T;
    
    l_Clob001 Clob:= ' ';
    l_Clob002 Clob:= ' ';
    l_Clob003 Clob:= ' ';
 BEGIN
    l_Clob001:=
    '{
  "UserData": {
    "SocketChannel": "Data",
    "TableName": "CPGTB_SALEPHONE_LOG001",
    "MyAction": "UPDATE",
    "User": "HOANGTH2",
    "SpecialMission": "No",
    "SpecialMessage": {
      
    }
  },
  "ActionArray": [
    {
      "DELETE": {
        "2": {
          "Data": "AAAWvFAAQAAAPStAAA"
        }
      },
      "INSERT": {
        "0": {
          "Data": {
            "0": "",
            "1": "CrossSale001",
            "2": "HOANGTH2",
            "3": "123451",
            "4": "Phạm Văn An",
            "5": "Visa Travel",
            "6": 1,
            "7": "Từ chối",
            "8": "K thich",
            "9": null,
            "10": null
          }
        }
      },
      "UPDATE": {
        "1": {
          "Data": {
            "7": "Không liên lạc được"
          },
          "Key": "AAAWvFAAQAAAPStAAB"
        }
      }
    }
  ]
}';    
   --l_Clob001:=  l_jsonObj003.to_clob();
    PR_CRUD_HANDLER001('UPDATE',l_Clob001,l_Clob002);  
    PR_UPDATE_ALLTBCLOB001 ('RETURN.HANDLER',l_Clob002);
 END;