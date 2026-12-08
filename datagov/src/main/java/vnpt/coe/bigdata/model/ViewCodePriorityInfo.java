package vnpt.coe.bigdata.model;

public class ViewCodePriorityInfo {
    public String viewCode;
    public String status;
    public int priority;
    public int flagInsert;
    public int flagChangeCol;

    public ViewCodePriorityInfo(String viewCode, String status, int priority, int flagInsert, int flagChangeCol) {
        this.viewCode = viewCode;
        this.status = status;
        this.priority = priority;
        this.flagInsert = flagInsert;
        this.flagChangeCol = flagChangeCol;
    }

}
