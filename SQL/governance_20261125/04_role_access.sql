-- DataGov platform v4.1 (2026-11-26): role -> menus (modules) and features of the NEW workspace, like the Data Platform
-- "Vai trò & truy cập module". Replaces the per-menu add/edit/delete flags of the old grid flow in the UI (those rows in
-- SECTB_ROLE_PRIVILEGES stay untouched for the legacy screens).
--   ITEM_TYPE MODULE : ITEM_CODE = a workspace page (explore, lineage, quality, security, sqlws, studio, vars, monitor)
--   ITEM_TYPE FEATURE: ITEM_CODE = TIER (VALUE_TEXT VIEWER|DA|DE|ADMIN: SQL Workspace / transform rights),
--                      STEWARD (confirm personal data, data-quality schedules, register tables)
-- No row for a role = the defaults of its tier. Changes are proposals (gate: ADMIN only).
-- Run: ...\python.exe SQL\governance_20261120\run_sql.py SQL\governance_20261125\04_role_access.sql   Undo: 96_rollback_role_access.sql
CREATE TABLE DG_ROLE_ACCESS (
  ROLE_CODE     VARCHAR2(100) NOT NULL,
  ITEM_TYPE     VARCHAR2(10) NOT NULL,
  ITEM_CODE     VARCHAR2(60) NOT NULL,
  ENABLED       CHAR(1) DEFAULT 'Y' NOT NULL,
  VALUE_TEXT    VARCHAR2(60),
  CREATED_USER  VARCHAR2(100),
  CREATED_TIME  DATE DEFAULT SYSDATE,
  UPDATED_USER  VARCHAR2(100),
  UPDATED_TIME  DATE,
  CONSTRAINT DG_ROLE_ACCESS_PK PRIMARY KEY (ROLE_CODE, ITEM_TYPE, ITEM_CODE),
  CONSTRAINT DG_ROLE_ACCESS_CK CHECK (ITEM_TYPE IN ('MODULE', 'FEATURE') AND ENABLED IN ('Y', 'N'))
);
COMMENT ON TABLE DG_ROLE_ACCESS IS 'DataGov: vai trò được thấy menu (MODULE) và dùng tính năng (FEATURE) nào trên giao diện mới; không có dòng = mặc định theo mức';

MERGE INTO DG_APPROVAL_GATE g USING (SELECT 'DG_ROLE_ACCESS' t FROM DUAL) s ON (g.TABLE_CODE = s.t)
WHEN NOT MATCHED THEN INSERT (TABLE_CODE, ENABLED, CHECKER_ROLES, ALLOW_SELF, NOTE, UPDATED_USER, UPDATED_TIME)
VALUES ('DG_ROLE_ACCESS', 'Y', 'ADMIN', 'N', 'Quyền menu / tính năng theo vai trò: chỉ ADMIN khác người đề xuất được duyệt', 'DG_PLATFORM_20261126', SYSTIMESTAMP);
