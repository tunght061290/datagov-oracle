-- =====================================================================================================================
-- DataGov transform v5.1 (2026-11-26 evening) - fixes after the review of v5 (01_modern_transform_v5.sql)
--   * source sync engine v5.1 (dg/source_sync.py + dg/ss_loader.py + dg/source_needs.py):
--       FULL / PARTITION per table, Iceberg only when it holds exactly what SingleStore holds, per-key reconcile,
--       count check before any swap, budget per run, quiet hours while the SingleStore daily run works
--   * one chained daily job DAILY_PIPELINE_ALL (source sync -> vars -> one DAG DD+BR_T1+BR -> report -> history)
--     instead of four fixed-time lanes racing each other; models reading an incomplete source are skipped
--   * history merge = one partition-scoped INSERT OVERWRITE per history table and run (no full rebuild)
--   * VIEW_NAME of the report tables = LEGACY_VIEW_CODE (VW_*), like PR_SYNC_REPORT
--   * keyword groups win over PARTB_STATIC_ALLCODES_PRO (SingleStore VW_PARTB_STATIC_ALLCODES), source selectable
-- Idempotent. The DG_SOURCE_SYNC columns are also added by the engine itself (_ensure_sync_columns).
-- Rollback: code from E:\DATAGOV_ARCHIVE\v51_backup_20261126; the statements below only add columns / rows.
-- =====================================================================================================================

-- 1. DG_SOURCE_SYNC v5.1 columns
DECLARE
  PROCEDURE add_col(p_col VARCHAR2, p_type VARCHAR2) IS
    n NUMBER;
  BEGIN
    SELECT COUNT(*) INTO n FROM USER_TAB_COLUMNS WHERE TABLE_NAME = 'DG_SOURCE_SYNC' AND COLUMN_NAME = p_col;
    IF n = 0 THEN EXECUTE IMMEDIATE 'ALTER TABLE DG_SOURCE_SYNC ADD (' || p_col || ' ' || p_type || ')'; END IF;
  END;
BEGIN
  add_col('LAST_SOURCE', 'VARCHAR2(16)');      -- ICEBERG / SS / MIXED / - (nothing to copy)
  add_col('LAST_DETAIL', 'VARCHAR2(2000)');    -- reconcile summary of the last run
  add_col('SS_ROWS', 'NUMBER');                -- exact SingleStore row count at the last run
  add_col('NEED_INFO', 'VARCHAR2(2000)');      -- which partitions the models read (JSON)
  add_col('SS_BUDGET_ROWS', 'NUMBER');         -- per table override of the per-run SingleStore budget
  add_col('GROUPS', 'VARCHAR2(64)');           -- daily groups whose models read the table (DD,BR_T1,BR)
  add_col('KEY_COLUMNS', 'VARCHAR2(400)');     -- INCREMENTAL: primary key (default = SingleStore shard key)
END;
/

-- 2. SYNC_MODE values are now FULL / PARTITION (SS_FULL, ICEBERG_SYNC, SS_WINDOW are still accepted);
--    DATE_COLUMN = partition column for PARTITION, WINDOW_DAYS = how many newest keys are always refreshed.
--    The 261 sources of the active models were configured on 26/11 by the bootstrap (priority DD 10, BR_T1 20, BR 30).

-- 3. Settings
MERGE INTO DG_SETTING d USING (SELECT 'KEYWORD_GROUP_SOURCE' k FROM DUAL) s ON (d.SETTING_KEY = s.k)
 WHEN NOT MATCHED THEN INSERT (SETTING_KEY, SETTING_VALUE, NOTE, UPDATED_USER, UPDATED_TIME)
 VALUES ('KEYWORD_GROUP_SOURCE', 'SS',
         'Nguồn nhóm từ khóa @@ cho luồng hằng ngày: SS = bảng TBL_KEYWORD_GROUP của SingleStore (đã đồng bộ về StarRocks, cùng số liệu báo cáo hiện hành); ORACLE = VW_TBL_KEYWORD_GROUP',
         'CLAUDE_V51_20261126', SYSTIMESTAMP);
MERGE INTO DG_SETTING d USING (SELECT 'SOURCE_SYNC_QUIET_HOURS' k FROM DUAL) s ON (d.SETTING_KEY = s.k)
 WHEN NOT MATCHED THEN INSERT (SETTING_KEY, SETTING_VALUE, NOTE, UPDATED_USER, UPDATED_TIME)
 VALUES ('SOURCE_SYNC_QUIET_HOURS', '00:25-03:15',
         'Khung giờ không bắt đầu chép dữ liệu từ SingleStore (luồng SingleStore hằng ngày đang chạy). Để trống = không giới hạn',
         'CLAUDE_V51_20261126', SYSTIMESTAMP);

-- 4. Schedules: the four v5 lanes stay disabled; one chained job replaces them (created DISABLED - enable it
--    after the bootstrap load finished, see DG_PIPELINE_RUN phases SOURCE_SYNC / HIST_BACKFILL):
--      UPDATE DG_SCHEDULE SET ENABLED = 'Y' WHERE JOB_CODE = 'DAILY_PIPELINE_ALL';
MERGE INTO DG_SCHEDULE d USING (SELECT 'DAILY_PIPELINE_ALL' JOB_CODE FROM DUAL) s ON (d.JOB_CODE = s.JOB_CODE)
 WHEN NOT MATCHED THEN INSERT (JOB_CODE, JOB_TYPE, TARGET, CRON_EXPR, ENABLED, NOTIFY_ROLES, UPDATED_USER)
 VALUES ('DAILY_PIPELINE_ALL', 'PIPELINE', 'ALL', '30 3 * * *', 'N', 'ADMIN,VNPT_STEWARD', 'CLAUDE_V51_20261126');
UPDATE DG_SCHEDULE SET ENABLED = 'N'
 WHERE JOB_CODE IN ('SOURCE_SYNC_DAILY', 'DAILY_PIPELINE_DD', 'DAILY_PIPELINE_BR_T1', 'DAILY_PIPELINE_BR');
COMMIT;

-- 5. 27/11/2026 (user decision): sample data only, no daily data jobs
--    DG_SETTING SOURCE_SYNC_MODE = SAMPLE, SOURCE_SYNC_SAMPLE_ROWS = 2000 (set 27/11 08:5x)
--    DELETE FROM DG_SCHEDULE WHERE JOB_CODE IN ('SOURCE_SYNC_DAILY','DAILY_PIPELINE_DD','DAILY_PIPELINE_BR_T1',
--                                               'DAILY_PIPELINE_BR','DAILY_PIPELINE_ALL');   -- done 27/11
--    backup of the deleted rows: E:\DATAGOV_ARCHIVE\v51_backup_20261126\dg_schedule_daily_jobs_deleted_20261127.json

-- 6. 27/11/2026 INCIDENT (caused by this flow's overnight bootstrap, writer 10.165.11.204 = the DataGov box):
--    the SS -> SR loader carried the data inside INSERT statements (24 MB each, up to 8 streams x 3 tables, ~1 B rows);
--    every FE writes the whole statement to fe.audit.log -> ~39 GB audit / day, follower FE disks full, FE .124 down
--    ~08:53, every DDL / INSERT of the cluster hung until SR ops recovered it (SELECT kept working).
--    Fixes in dg/ss_loader.py + dg/source_sync.py: <= 2 MB per statement, 2 streams, SQL-text budget per run,
--    FE health gate (SHOW FRONTENDS: all alive, journal lag <= 5000) before the run, before every table and every 30 s
--    while copying -> stop, never retry; SAMPLE on DATETIME keys = last 30 days; no partitions on DATETIME columns.
--    Full loads stay off: they need Stream Load (10.165.11.204 -> CN :8040 is closed) or a feed the cluster pulls itself.
MERGE INTO DG_SETTING d USING (SELECT 'SOURCE_SYNC_SQL_MAX_MB' K FROM DUAL) s ON (d.SETTING_KEY = s.K)
 WHEN NOT MATCHED THEN INSERT (SETTING_KEY, SETTING_VALUE, NOTE, UPDATED_USER, UPDATED_TIME)
 VALUES ('SOURCE_SYNC_SQL_MAX_MB', '512', 'Hạn mức MB câu lệnh SQL / lượt đồng bộ nguồn (sự cố FE 27/11/2026)', 'CLAUDE_20261127', SYSTIMESTAMP);
COMMIT;
