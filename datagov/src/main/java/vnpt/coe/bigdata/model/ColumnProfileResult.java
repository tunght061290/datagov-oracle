package vnpt.coe.bigdata.model;

import java.util.Map;

public class ColumnProfileResult {

    public String tableName;
    public String columnName;
    public String dataType;

    public Long totalCount;
    public Long nullCount;
    public Double nullRatio;

    public Long distinctCount;
    public Double distinctRatio;

    public Long emptyCount;
    public Double emptyRatio;
    public Long nonEmptyCount;

    public Object minValue;
    public Object maxValue;
    public Double avgValue;
    public Double stddevValue;

    public Long stringLenMin;
    public Long stringLenMax;
    public Double stringLenAvg;

    public Map<String, Long> topValues;

    public String inferredType;
    public String classificationLabel;

    public Boolean piiFlag;
    public String piiReason;
    public String regexPattern;
    public Double regexMatchRate;
    public String inferredFrom;

    public Boolean isSafeKey;

    @Override
    public String toString() {
        return "ColumnProfileResult{" +
                "tableName='" + tableName + '\'' +
                ", columnName='" + columnName + '\'' +
                ", dataType='" + dataType + '\'' +
                ", totalCount=" + totalCount +
                ", nullCount=" + nullCount +
                ", nullRatio=" + nullRatio +
                ", distinctCount=" + distinctCount +
                ", distinctRatio=" + distinctRatio +
                ", emptyCount=" + emptyCount +
                ", emptyRatio=" + emptyRatio +
                ", nonEmptyCount=" + nonEmptyCount +
                ", minValue=" + minValue +
                ", maxValue=" + maxValue +
                ", avgValue=" + avgValue +
                ", stddevValue=" + stddevValue +
                ", stringLenMin=" + stringLenMin +
                ", stringLenMax=" + stringLenMax +
                ", stringLenAvg=" + stringLenAvg +
                ", topValues=" + topValues +
                ", inferredType='" + inferredType + '\'' +
                ", classificationLabel='" + classificationLabel + '\'' +
                ", piiFlag=" + piiFlag +
                ", piiReason='" + piiReason + '\'' +
                ", regexPattern='" + regexPattern + '\'' +
                ", regexMatchRate=" + regexMatchRate +
                ", inferredFrom='" + inferredFrom + '\'' +
                ", isSafeKey=" + isSafeKey +
                '}';
    }
}
