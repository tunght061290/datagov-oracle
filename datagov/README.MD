# APP DATAGOV
## Cấu hình
* Khi chạy ở local bằng resource:
  * ./src/main/resource/log4j2.xml
  * ./src/main/resource/ParamJdbc.properties
* Khi muốn chạy cấu hình ParamJdbc ở ngoài
  * Đặt file ParamJdbc.properties ở thư mục cùng cấp khi chạy command
## Triển khai
* Build
    ```bash
    mvn clean compile assembly:single
    ```
* Run  
    ```bash
    java -cp datagov-2.0.0-jar-with-dependencies.jar vnpt.coe.bigdata.Application
    ```
  
* Chạy trên server
  * Copy file target/datagov-2.0.0-jar-with-dependencies.jar vào thư mục java trên server để cập nhật java mới