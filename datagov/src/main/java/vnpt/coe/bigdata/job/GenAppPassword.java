package vnpt.coe.bigdata.job;

import org.mindrot.jbcrypt.BCrypt;
import vnpt.coe.bigdata.secure.Encryptor;

public class GenAppPassword {
    public static void main(String[] args) {
        String type = args[0];
        String plainPassword = args[1];
        String hashedPassword = switch (type) {
            case "gov-user" -> BCrypt.hashpw(plainPassword, BCrypt.gensalt(12));
            case "param-jdbc" -> {
                String password = Encryptor.encrypt(plainPassword + "h.V.T");
                password = Encryptor.encrypt(password + "h.I.T");
                yield password;
            }
            default -> "";
        };
        System.out.println(hashedPassword);
    }
}
