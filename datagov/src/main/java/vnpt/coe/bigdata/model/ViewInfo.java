package vnpt.coe.bigdata.model;

public class ViewInfo {
    private final String view;

    private final Integer lever;

    public ViewInfo(String view, Integer lever) {
        this.view = view;
        this.lever = lever;
    }

    public String getView() {
        return view;
    }

    public Integer getLever() {
        return lever;
    }
}

