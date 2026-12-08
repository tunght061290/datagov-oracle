package vnpt.coe.bigdata;

import io.lettuce.core.RedisClient;
import io.lettuce.core.RedisURI;
import io.lettuce.core.api.sync.RedisCommands;
import io.lettuce.core.pubsub.StatefulRedisPubSubConnection;
import io.lettuce.core.pubsub.RedisPubSubListener;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import vnpt.coe.bigdata.database.ClsJavaJdbc;
import vnpt.coe.bigdata.executor.CacheChangeWatcher;
import vnpt.coe.bigdata.executor.SchedulerEngine;
import vnpt.coe.bigdata.executor.SyncTableSchedulerEngine;
import vnpt.coe.bigdata.service.*;

import java.io.*;
import java.sql.*;
import java.text.DecimalFormat;
import java.text.SimpleDateFormat;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;


public class Application implements RedisPubSubListener<String, String> {
    // Create a connection to the Redis
    public RedisClient gClient;

    private StatefulRedisPubSubConnection<String, String> gPubSub;
    private RedisCommands<String, String> gRedis;

    private BlockingQueue<ChannelMessage> gChannelMessages = new LinkedBlockingQueue<>();
    public static ClsJavaJdbc gClsJavaJdbc001;

    private String timeStamp;

    private static final ExecutorService executor = Executors.newFixedThreadPool(50);
    private static final DecimalFormat df = new DecimalFormat("#.##");
    private volatile boolean isRunning = true;
    private final AtomicInteger gThreadCount = new AtomicInteger(0);
    private final static Logger LOGGER = LogManager.getLogger(Application.class);
    private static SchedulerEngine schedulerEngine;
    private static SyncTableSchedulerEngine syncTableSchedulerEngine;

    private Properties getPropertiesFromClasspath(String propFileName)
            throws IOException {
        // loading xmlProfileGen.properties from the classpath
        Properties props = new Properties();
        InputStream inputStream = this.getClass().getClassLoader()
                .getResourceAsStream(propFileName);

        if (inputStream == null) {
            throw new FileNotFoundException("property file '" + propFileName
                    + "' not found in the classpath");
        }

        props.load(inputStream);

        return props;
    }

    public static void main(String[] args) throws Exception {

        try {
            gClsJavaJdbc001 = new ClsJavaJdbc();
            gClsJavaJdbc001.fnStartPool();
        } catch (Exception e) {
            e.printStackTrace();
            return;
        }

        // 20261120: -Ddatagov.noSchedulers=true for a staging/test JVM: it must never send notifications or run
        // table syncs a second time next to production.
        if (Boolean.getBoolean("datagov.noSchedulers")) {
            LOGGER.warn("datagov.noSchedulers=true: SchedulerEngine and SyncTableSchedulerEngine NOT started");
        } else {
            int pollInterval = 10;   // Poll mỗi 10 giây
            int workerThreads = 5;   // 5 thread xử lý song song
            schedulerEngine = new SchedulerEngine(pollInterval, workerThreads);
            schedulerEngine.start();
            LOGGER.info("SchedulerEngine started (poll={}s, workers={})", pollInterval, workerThreads);

            int syncPollInterval = 60; // Poll mỗi 60 giây cho bảng đồng bộ
            int syncWorkerThreads = 5; // 5 thread cho đồng bộ
            syncTableSchedulerEngine = new SyncTableSchedulerEngine(syncPollInterval, syncWorkerThreads);
            syncTableSchedulerEngine.start();
            LOGGER.info("SyncTableSchedulerEngine started (poll={}s, workers={})", syncPollInterval, syncWorkerThreads);
        }

        Application pPubSubExcel = new Application();
        pPubSubExcel.openConnection();
        pPubSubExcel.processMessages();
    }

    public Application() throws Exception {

        String host = gClsJavaJdbc001.gRedisUrl;
        int port = gClsJavaJdbc001.gRedisPort;

        gClient = RedisClient.create(RedisURI.Builder.redis(host, port).build()); // 20261120: lettuce 7 (was 2.3.3)
        LOGGER.info("clsPubSubExcel:AFTER: DONE Redis, port:{}", port);
        gPubSub = gClient.connectPubSub();
        LOGGER.info("clsPubSubExcel:AFTER: DONE Redis PUBSUB, port:{}", port);
        gPubSub.addListener(this);
        LOGGER.info("clsPubSubExcel:AFTER: DONE Redis listener, port:{}", port);

        gPubSub.sync().subscribe("SubToDB"); // Web --> Nodejs.Pub --> Redis.Sub --> DB.Proc
        gPubSub.sync().subscribe("SubFrDB"); // DB.Proc --> Redis.Sub --> Nodejs.Sub --> Web
        gPubSub.sync().subscribe("SubUpdatePwdInDB"); // NodeJs.Pub --> Java Change Password -> DB
        LOGGER.info("clsPubSubExcel:AFTER: DONE Redis subscribe, port:{}", port);

    }

    public void processMessages() {
        Runtime.getRuntime().addShutdownHook(new Thread(() -> {
            System.out.println("Shutting down executor...");
            isRunning = false;
            executor.shutdown();
            try {
                if (!executor.awaitTermination(10, TimeUnit.SECONDS)) {
                    executor.shutdownNow();
                }
            } catch (InterruptedException e) {
                executor.shutdownNow();
                Thread.currentThread().interrupt();
            }

            CacheChangeWatcher.stop();

            // Tắt SchedulerEngine an toàn
            if (schedulerEngine != null) {
                schedulerEngine.stop();
                System.out.println("SchedulerEngine stopped.");
            }
            
            // Tắt SyncTableSchedulerEngine an toàn
            if (syncTableSchedulerEngine != null) {
                syncTableSchedulerEngine.stop();
                System.out.println("SyncTableSchedulerEngine stopped.");
            }
        }));

        while (isRunning) {
            try {
                ChannelMessage cm = gChannelMessages.take();
                double l_Size = cm.message.length() / (1024 * 1024.0);
                LOGGER.info("clsPubSubExcel:Going to run: channel:{} with Pub size={} MB at ", cm.channel, l_Size);
                if (cm.channel.equals("SubToDB")) {
                    int threadId = gThreadCount.incrementAndGet();
                    String mySQL = "";
                    String myUser = String.valueOf(threadId);
                    timeStamp = new SimpleDateFormat("yyyy.MM.dd.HH.mm.ss").format(new Timestamp(System.currentTimeMillis()));
                    LOGGER.info("clsPubSubExcel: Thread ({}) Inside SubToDB at {}", gThreadCount, timeStamp);
                    executor.submit(new MultiRun("SubToDB", myUser, cm.message, gRedis));
                }

                if (cm.channel.equals("SubFrDB")) {
                    int threadId = gThreadCount.incrementAndGet();
                    String mySQL = "";
                    String myUser = String.valueOf(threadId);
                    timeStamp = new SimpleDateFormat("yyyy.MM.dd.HH.mm.ss").format(new Timestamp(System.currentTimeMillis()));
                    LOGGER.info("clsPubSubExcel: Thread ({}) Inside SubFrDB at {}", gThreadCount, timeStamp);
                    executor.submit(new MultiRun("SubFrDB", myUser, cm.message, gRedis));
                }

                if (cm.channel.equals("SubUpdatePwdInDB")) {
                    int threadId = gThreadCount.incrementAndGet();
                    String mySQL = "";
                    String myUser = String.valueOf(threadId);
                    timeStamp = new SimpleDateFormat("yyyy.MM.dd.HH.mm.ss").format(new Timestamp(System.currentTimeMillis()));
                    LOGGER.info("clsPubSubExcel: Thread ({}) Inside SubUpdatePwdInDB at {}", gThreadCount, timeStamp);
                    executor.submit(new MultiRun("SubUpdatePwdInDB", myUser, cm.message, gRedis));
                }


            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                break;
            } catch (Exception ex) {
                LOGGER.error("Exception in processMessages: {}", ex.getMessage(), ex);
            }
        }
    }

    public void openConnection() throws Exception {
        gRedis = gClient.connect().sync();
        // 20261120: was gRedis.flushall() - every Java restart wiped UserList, roles, cached HTML and all login
        // sessions, which is why a restart needed "Recache Redis"/"Refresh HTML" and logged every user out.
        // Only the upload buffers owned by Java are transient; everything else belongs to the Node services.
        try {
            List<String> stale = gRedis.keys("DATA_ARRAY.*");
            if (stale != null && !stale.isEmpty()) {
                gRedis.del(stale.toArray(new String[0]));
            }
            LOGGER.info("openConnection: cleared {} stale DATA_ARRAY.* keys (no FLUSHALL)", stale == null ? 0 : stale.size());
        } catch (Exception e) {
            LOGGER.warn("openConnection: could not clear DATA_ARRAY.* keys: {}", e.getMessage());
        }
        try {
            Properties prop = vnpt.coe.bigdata.util.CommonUtil.getPropertiesFromClasspath("ParamJdbc.properties");
            CacheChangeWatcher.start(prop, gClient.connect().sync());
        } catch (Exception e) {
            LOGGER.error("CacheChangeWatcher not started: {}", e.getMessage(), e);
        }
        vnpt.coe.bigdata.service.governance.GovernanceService.warmUp();   // 20261126: workspace caches, background
    }

    @Override
    public void message(String channel, String message) {
        gChannelMessages.add(new ChannelMessage(channel, message));
    }

    @Override
    public void message(String pattern, String channel, String message) {
    }

    @Override
    public void subscribed(String channel, long count) {
    }

    @Override
    public void psubscribed(String pattern, long count) {
    }

    @Override
    public void unsubscribed(String channel, long count) {
    }

    @Override
    public void punsubscribed(String pattern, long count) {
    }

    private class ChannelMessage {
        private String channel;
        private String message;

        public ChannelMessage(String channel, String message) {
            this.channel = channel;
            this.message = message;
        }
    }
}
