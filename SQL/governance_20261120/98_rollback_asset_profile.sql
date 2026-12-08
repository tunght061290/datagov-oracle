-- Rollback of 02_asset_profile.sql (asset cards, scorecard view, approval gate of DG_ASSET).
-- DG_ASSET content (owners, classification, certification) is lost: export it first if it matters.
-- Change requests about DG_ASSET stay in DICT_CHANGE_REQUEST as history (approving one would then fail with ORA-942).
BEGIN EXECUTE IMMEDIATE 'DROP VIEW VW_DG_ASSET_SCORECARD'; EXCEPTION WHEN OTHERS THEN NULL; END;
/
BEGIN EXECUTE IMMEDIATE 'DROP TABLE DG_ASSET PURGE'; EXCEPTION WHEN OTHERS THEN NULL; END;
/
BEGIN EXECUTE IMMEDIATE q'[DELETE FROM DG_APPROVAL_GATE WHERE TABLE_CODE = 'DG_ASSET']'; COMMIT; EXCEPTION WHEN OTHERS THEN NULL; END;
/
