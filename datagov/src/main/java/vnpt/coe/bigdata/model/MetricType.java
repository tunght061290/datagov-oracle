package vnpt.coe.bigdata.model;

import java.util.List;

public enum MetricType {
    TOTAL_COUNT,
    NULL_COUNT,
    DISTINCT_COUNT,
    DISTINCT_RATIO,
    MIN,
    MAX,
    AVG,
    STDDEV,
    STRING_LENGTH,
    TOP_VALUES,
    EMPTY_COUNT,
    EMPTY_RATIO,
    INFERRED_TYPE,
    CLASSIFICATION,
    PII,
    ALL;

    public static boolean isAll(List<MetricType> metrics) {
        return metrics.contains(ALL);
    }
}
