package vnpt.coe.bigdata.util;

import oracle.sql.TIMESTAMP;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.json.JSONObject;
import vnpt.coe.bigdata.model.ActionRequest;
import vnpt.coe.bigdata.model.TableDataResult;

import java.io.FileInputStream;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.io.InputStream;
import java.sql.*;
import java.sql.Date;
import java.util.*;
import java.util.stream.Collectors;

public class CommonUtil {
    private final static int BATCH_SIZE = 50;
    private final static Logger LOGGER = LogManager.getLogger(CommonUtil.class);

    public static boolean checkExistedTable(Connection connection, String database, String tableName) {
        if (tableName == null || tableName.trim().isEmpty()) {
            throw new IllegalArgumentException("Table name must not be null or empty.");
        }

        try {
            DatabaseMetaData metaData = connection.getMetaData();
            try (ResultSet tables = metaData.getTables(database, null, tableName, new String[] { "TABLE" })) {
                return tables.next(); // If there's at least one result, the table exists
            }
        } catch (SQLException e) {
            System.err.println("Error checking table existence: " + e.getMessage());
            return false;
        }
    }

    public static List<String> extractRowIdsFromJson(JSONObject mainData, ActionRequest action) {
//        LOGGER.info("Action - 3: Start execute extractRowIdsFromJson");
        List<String> ids = new ArrayList<>();

        try {
            JSONObject object = mainData
                    .getJSONArray("ActionArray")
                    .getJSONObject(0)
                    .getJSONObject(action.name());
            Iterator<String> keys = object.keys();

            List<String> relevantKeys = new ArrayList<>();
            while (keys.hasNext()) {
                relevantKeys.add(keys.next());
            }

            ids = extractRowIdsFromKeys(object, relevantKeys, action);

        } catch (Exception e) {
            LOGGER.error("Error extractRowIdsFromJson: {}", e.getMessage(), e);
        }
        return ids;
    }

    public static List<String> extractRowIdsFromKeys(JSONObject object, List<String> keys, ActionRequest action) {
        List<String> ids = new ArrayList<>();
        System.out.println(keys);
        for (String key : keys) {
            try {
                if (object.has(key)) {

                    String rowID;
                    if(action == ActionRequest.DELETE) {
                        rowID = object.getJSONObject(key).optString("Data", null);
                    } else {
                        rowID = object.getJSONObject(key).optString("Key", null);
                    }
                    if (rowID != null) {
                        ids.add(rowID);
                    }
                }
            } catch (Exception e) {
                LOGGER.warn("Error extracting row ID for key {}: {}", key, e.getMessage());
            }
        }
        return ids;
    }

    public static List<String> getColumnNames(String tableName, Connection connection) {
        List<String> columns = new ArrayList<>();
        String sql = String.format("SELECT * FROM %s", tableName);
        try (
                PreparedStatement preparedStatement = connection.prepareStatement(sql)) {
            ResultSetMetaData meta= preparedStatement.getMetaData();
            int columnCount = meta.getColumnCount();
            for(int i = 1; i <= columnCount; i++) {
                columns.add(meta.getColumnName(i));
            }
        } catch (Exception e) {
            LOGGER.error("Can not get meta data from table: {}", tableName);
        }
        return columns;
    }

    public static Map<String, String> getTableMetaData(String tableName, Connection connection) throws SQLException {
        String sql = String.format("SELECT * FROM %s", tableName);
        Map<String, String> tableMd = new HashMap<>();
        PreparedStatement preparedStatement = connection.prepareStatement(sql);
        ResultSetMetaData metaData = preparedStatement.getMetaData();
        int columnCount = metaData.getColumnCount();
        for (int i = 1; i <= columnCount; i++) {
            tableMd.put(metaData.getColumnName(i), String.valueOf(i));
        }
        return tableMd;
    };

    public static TableDataResult getTableDataWithColumns(PreparedStatement statement) throws SQLException {
        Map<Integer, String> columns = new HashMap<>();
        List<Map<String, Object>> rows = new ArrayList<>();

        try (ResultSet rs = statement.executeQuery()) {
            ResultSetMetaData metaData = rs.getMetaData();
            int columnCount = metaData.getColumnCount();

            for (int i = 1; i <= columnCount; i++) {
                columns.put(i, metaData.getColumnName(i));
            }
            Collection<String> columnNames = columns.values();

            while (rs.next()) {
                Map<String, Object> row = new LinkedHashMap<>();
                for (String columnName : columnNames) {
                    Object value = rs.getObject(columnName);
                    row.put(columnName, value);
                }
                rows.add(row);
            }
        }

        return new TableDataResult(columns, rows);
    }

    public static String buildSmartInsertSql(Map<Integer, String> columnMap, String tableName) {
        List<String> columns = new ArrayList<>(columnMap.values());

        String columnNames = String.join(", ", columns);
        String placeholders = columns.stream().map(col -> "?").collect(Collectors.joining(", "));

        return String.format("INSERT INTO %s (%s) VALUES (%s)",
                tableName, columnNames, placeholders);
    }

    public static Object convertValueIfNeeded(Object value, String columnName) throws SQLException {
        if (value != null) {
            // Trim if a string
            if (value instanceof String) {
                return ((String) value).trim();
            }

            // Handle Oracle TIMESTAMP
            if (value.getClass().getName().equals("oracle.sql.TIMESTAMP")) {
                try {
                    return ((TIMESTAMP) value).timestampValue();
                } catch (Exception e) {
                    throw new SQLException("Error converting oracle.sql.TIMESTAMP for column: " + columnName, e);
                }
            }

            if (value instanceof Date) {
                return new Timestamp(((Date) value).getTime());
            }
        }
        return value;
    }

    public static void bindRowToStatement(PreparedStatement stmt, Map<Integer, String> columnMap, Map<String, Object> row) throws SQLException {
        int index = 1;
        for (int i = 1; i <= columnMap.size(); i++) {
            String col = columnMap.get(i);
            Object value = row.get(col);
            value = convertValueIfNeeded(value, col);

            stmt.setObject(index++, value);
        }
    }

    /** Load properties from working directory first, falling back to classpath. */
    public static Properties getPropertiesFromClasspath(String propFileName) throws IOException {
        Properties props = new Properties();
        try (InputStream fileStream = new FileInputStream(propFileName)) {
            LOGGER.info("Using properties file from working directory: {}", propFileName);
            props.load(fileStream);
            return props;
        } catch (FileNotFoundException e) {
            LOGGER.info("Properties file '{}' not in working directory, loading from classpath", propFileName);
        }
        try (InputStream cpStream = CommonUtil.class.getClassLoader().getResourceAsStream(propFileName)) {
            if (cpStream == null) {
                throw new FileNotFoundException("Property file '" + propFileName + "' not found in working directory or classpath");
            }
            props.load(cpStream);
            return props;
        }
    }
}

