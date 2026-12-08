package vnpt.coe.bigdata.service;

import org.apache.poi.ss.usermodel.*;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.math.BigDecimal;
import java.text.SimpleDateFormat;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Date;
import java.util.List;

public class DatasetUploadService {
    private static SimpleDateFormat format = new SimpleDateFormat("yyyy-MM-dd");

    // Các định dạng giờ chấp nhận để nhận diện TIMESTAMP (có phần giờ:phút:giây)
    private static final DateTimeFormatter[] TIMESTAMP_FORMATS = new DateTimeFormatter[]{
            DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss"),
            DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss"),
            DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm"),
            DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm")
    };

    public static JSONObject parseExcelToMetadata(String filePath, String datasetName, String datasetDesc, String username) throws Exception {
        File file = new File(filePath);
        try (FileInputStream fis = new FileInputStream(file);
             Workbook workbook = WorkbookFactory.create(fis)) {

            Sheet sheet = workbook.getSheetAt(0);
            Row headerRow = sheet.getRow(0);
            if (headerRow == null) {
                throw new Exception("Header row is missing");
            }

            int colCount = headerRow.getLastCellNum();
            List<List<String>> sampleData = new ArrayList<>();
            int maxRow = Math.min(sheet.getLastRowNum(), 100);

            for (int i = 1; i <= maxRow; i++) {
                Row row = sheet.getRow(i);
                if (row == null) continue;
                List<String> values = new ArrayList<>();
                for (int j = 0; j < colCount; j++) {
                    Cell cell = row.getCell(j, Row.MissingCellPolicy.CREATE_NULL_AS_BLANK);
                    values.add(getCellValue(cell));
                }
                sampleData.add(values);
            }

            JSONArray columns = inferColumns(headerRow, sampleData);

            JSONObject metadata = new JSONObject();
            metadata.put("columns", columns);

            String performClobResult = insertToOracleWaitState(datasetName, datasetDesc, metadata.toString(), filePath, username);

            JSONObject result = new JSONObject();
            result.put("metadata", metadata);
            result.put("datasetName", datasetName);
            result.put("insertResult", new JSONArray(performClobResult));

            return result;
        }
    }

    private static String getCellValue(Cell cell) {
        if (cell == null) return "";
        return switch (cell.getCellType()) {
            case STRING -> cell.getStringCellValue();
            case NUMERIC -> {
                if (DateUtil.isCellDateFormatted(cell)) {
                    java.time.LocalDateTime dt = cell.getLocalDateTimeCellValue();
                    if (cellFormatHasTimeComponent(cell)) {
                        // Giữ phần giờ:phút:giây -> để inferColumn nhận diện là TIMESTAMP
                        yield dt.format(DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss"));
                    }
                    yield dt.toLocalDate().toString();
                }
                yield BigDecimal.valueOf(cell.getNumericCellValue())
                        .stripTrailingZeros()
                        .toPlainString();
            }
            case BOOLEAN -> String.valueOf(cell.getBooleanCellValue());
            default -> "";
        };
    }

    /**
     * Kiểm tra format string của cell (vd "dd/mm/yyyy hh:mm:ss") có chứa ký tự giờ/phút/giây
     * hay không, để phân biệt cell chỉ chứa ngày với cell chứa cả ngày-giờ.
     */
    private static boolean cellFormatHasTimeComponent(Cell cell) {
        try {
            String fmt = cell.getCellStyle().getDataFormatString();
            if (fmt == null) return false;
            // Bỏ phần literal trong dấu nháy/ngoặc vuông trước khi kiểm tra ký tự giờ
            String cleaned = fmt.replaceAll("\"[^\"]*\"", "").replaceAll("\\[[^\\]]*\\]", "");
            return cleaned.toLowerCase().matches(".*[hms].*");
        } catch (Exception e) {
            return false;
        }
    }

    private static JSONArray inferColumns(Row headerRow, List<List<String>> data) throws JSONException {
        JSONArray result = new JSONArray();
        int colCount = headerRow.getLastCellNum();
        for (int col = 0; col < colCount; col++) {
            Cell headerCell = headerRow.getCell(col);
            String columnName = headerCell == null ? "COL_" + col : headerCell.getStringCellValue().replaceAll("[^a-zA-Z0-9_]", "_");

            List<String> values = new ArrayList<>();
            for (List<String> row : data) {
                if (col < row.size()) {
                    values.add(row.get(col));
                }
            }
            result.put(inferColumn(columnName.toUpperCase(), values));
        }
        return result;
    }

    /**
     * Suy luận kiểu dữ liệu Oracle cho 1 cột dựa trên dữ liệu mẫu.
     * Metadata sinh ra dùng đúng tên kiểu Oracle: NUMBER, NUMBER(p,s), VARCHAR2(n), DATE, TIMESTAMP.
     */
    private static JSONObject inferColumn(String columnName, List<String> values) throws JSONException {
        boolean isLong = true;
        boolean isDecimal = true;
        boolean isDate = true;       // chỉ có phần ngày (yyyy-MM-dd)
        boolean isTimestamp = true;  // có cả phần giờ:phút:giây
        int maxLength = 0;
        int maxIntegerDigits = 0; // số digit phần nguyên lớn nhất (dùng cho NUMBER decimal precision)
        int maxFractionDigits = 0; // số digit phần thập phân lớn nhất (dùng cho NUMBER decimal scale)
        boolean hasAnyValue = false;

        for (String value : values) {
            if (value == null || value.trim().isEmpty()) {
                continue;
            }
            hasAnyValue = true;
            maxLength = Math.max(maxLength, value.length());

            if (!value.matches("-?\\d+")) {
                isLong = false;
            } else {
                int digits = value.startsWith("-") ? value.length() - 1 : value.length();
                maxIntegerDigits = Math.max(maxIntegerDigits, digits);
            }

            if (value.matches("-?\\d+(\\.\\d+)?")) {
                int dotIdx = value.indexOf('.');
                if (dotIdx >= 0) {
                    int intPart = value.startsWith("-") ? dotIdx - 1 : dotIdx;
                    int fracPart = value.length() - dotIdx - 1;
                    maxIntegerDigits = Math.max(maxIntegerDigits, intPart);
                    maxFractionDigits = Math.max(maxFractionDigits, fracPart);
                }
            } else {
                isDecimal = false;
            }

            if (!isTimestampValue(value)) {
                isTimestamp = false;
            }
            if (!isDateOnlyValue(value)) {
                isDate = false;
            }
        }

        JSONObject colMeta = new JSONObject();
        colMeta.put("columnName", columnName);

        if (!hasAnyValue) {
            // Không có dữ liệu mẫu để suy luận -> mặc định VARCHAR2 an toàn
            colMeta.put("dataType", "VARCHAR2");
            colMeta.put("length", 50);
            return colMeta;
        }

        if (isLong) {
            // Số nguyên -> NUMBER không precision
            colMeta.put("dataType", "NUMBER");
        } else if (isDecimal) {
            // Số thực -> NUMBER(p,s)
            int precision = Math.max(maxIntegerDigits + maxFractionDigits, 1);
            int scale = Math.max(maxFractionDigits, 2);
            // Đảm bảo precision luôn >= scale để hợp lệ với Oracle
            precision = Math.max(precision, scale);
            colMeta.put("dataType", "NUMBER");
            colMeta.put("precision", precision);
            colMeta.put("scale", scale);
        } else if (isTimestamp) {
            // Có phần giờ:phút:giây -> TIMESTAMP
            colMeta.put("dataType", "TIMESTAMP");
        } else if (isDate) {
            // Chỉ có phần ngày -> DATE
            colMeta.put("dataType", "DATE");
        } else {
            // VARCHAR2 với buffer an toàn: round up(maxLength * 1.5), tối thiểu 50
            int length = Math.max((int) Math.ceil(maxLength * 1.5), 50);
            colMeta.put("dataType", "VARCHAR2");
            colMeta.put("length", length);
        }
        return colMeta;
    }

    /** Giá trị chỉ có phần ngày, không có giờ:phút:giây (yyyy-MM-dd) */
    private static boolean isDateOnlyValue(String value) {
        try {
            LocalDate.parse(value);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    /** Giá trị có cả phần giờ:phút:giây */
    private static boolean isTimestampValue(String value) {
        for (DateTimeFormatter f : TIMESTAMP_FORMATS) {
            try {
                LocalDateTime.parse(value, f);
                return true;
            } catch (Exception ignored) {
                // thử format kế tiếp
            }
        }
        return false;
    }

    private static String insertToOracleWaitState(String datasetName, String datasetDesc, String metadataStr, String filePath, String username) throws Exception {
        // TBL_IMPORT_DATASET
        JSONObject insertObj = new JSONObject();
        String date = format.format(new  Date());
        insertObj.put("1", "");
        insertObj.put("2", date);
        insertObj.put("3", datasetName);
        insertObj.put("4", datasetDesc);
        insertObj.put("5", metadataStr);
        insertObj.put("6", "CREATE");
        insertObj.put("7", "WAIT");
        insertObj.put("12", username);
        insertObj.put("17", filePath);
        insertObj.put("18", date);

        JSONObject dataObj = new JSONObject();
        dataObj.put("1", insertObj); // Row 1

        JSONObject actionObj = new JSONObject();
        actionObj.put("INSERT", new JSONObject().put("1", new JSONObject().put("Data", insertObj)));

        JSONArray actionArray = new JSONArray();
        actionArray.put(actionObj);

        JSONObject userHeader = new JSONObject();
        userHeader.put("User", username);
        userHeader.put("MyAction", "UPDATE");
        userHeader.put("TableName", "TBL_IMPORT_DATASET");
        userHeader.put("SpecialMission", "No");
        userHeader.put("SocketChannel", "Data");
        userHeader.put("SocketId", "Internal");

        JSONObject mainObj = new JSONObject();
        mainObj.put("UserData", userHeader);
        mainObj.put("ActionArray", actionArray);
        mainObj.put("TransferToTable", false);

        return MultiRun.gClsJavaJdbc001.performClob("UPDATE", mainObj.toString());
    }
}