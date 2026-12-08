package vnpt.coe.bigdata.connect;

import io.lettuce.core.RedisClient;
import io.lettuce.core.RedisURI;
import io.lettuce.core.api.sync.RedisCommands;
import vnpt.coe.bigdata.util.CommonUtil;

import java.util.Properties;

public class RedisBI {
    private static RedisCommands<String, String> lRedis;
    private static String redisChannel = "Bis:AdminChannel";

    static {
        try {
            Properties properties = CommonUtil.getPropertiesFromClasspath("ParamJdbc.properties");
            String redisUrlBi =  properties.getProperty("RedisUrlBI");
            Integer redisPortBi = Integer.parseInt(properties.getProperty("RedisPortBI"));
            String redisPasswordBi = properties.getProperty("RedisPasswordBI");
            redisChannel = properties.getProperty("RedisChannelBI");
            // 20261120: lettuce 7 (was com.lambdaworks 2.3.3); the password goes into the URI instead of auth()
            RedisURI.Builder uri = RedisURI.Builder.redis(redisUrlBi, redisPortBi);
            if (redisPasswordBi != null && !redisPasswordBi.trim().equals("")) {
                uri.withPassword(redisPasswordBi.toCharArray());
            }
            RedisClient gClient = RedisClient.create(uri.build());
            lRedis = gClient.connect().sync();
        } catch (Exception ignore) {

        }
    }

    public static void publishMessage(String message){
        lRedis.publish(redisChannel, message);
    }
}
