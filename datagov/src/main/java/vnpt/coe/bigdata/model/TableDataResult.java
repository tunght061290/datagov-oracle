package vnpt.coe.bigdata.model;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

public class TableDataResult {
    private Map<Integer, String> columns;
    private List<Map<String, Object>> rows;

    public TableDataResult() {
        this.columns = new HashMap<>();
        this.rows = new ArrayList<>();
    }

    public TableDataResult(Map<Integer, String> columns, List<Map<String, Object>> rows) {
        this.columns = columns;
        this.rows = rows;
    }

    public Map<Integer, String> getColumns() {
        return columns;
    }

    public void setColumns(Map<Integer, String> columns) {
        this.columns = columns;
    }

    public List<Map<String, Object>> getRows() {
        return rows;
    }

    public void setRows(List<Map<String, Object>> rows) {
        this.rows = rows;
    }
}

