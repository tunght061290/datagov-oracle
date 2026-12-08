package vnpt.coe.bigdata.model.factory;

import vnpt.coe.bigdata.model.Notification;

public interface NotificationSender {
    boolean send(Notification notification);
}
