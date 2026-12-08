--Sonvh ~ 20260415 ~ Update package spec/body cho luong CREATE VIEW theo tinh thanh
--Neu package spec hien tai co them routine khac, merge them vao spec ben duoi truoc khi chay.

CREATE OR REPLACE PACKAGE "C##DATADMIN".PKG_VNPT_SEC AS

    PROCEDURE SET_USER(p_username VARCHAR2);

    FUNCTION FN_GET_PREDICATE(p_schema VARCHAR2, p_table VARCHAR2) RETURN VARCHAR2;

    --Sonvh ~ 20260415 ~ Lay danh sach tinh thanh theo user tao view
    FUNCTION FN_GET_ASSIGNED_PROVINCES(p_username VARCHAR2) RETURN VARCHAR2;

    --Sonvh ~ 20260415 ~ Lay danh sach ma tinh 3 so dau de runtime filter du lieu
    FUNCTION FN_GET_ASSIGNED_PROVINCE_CODES(p_username VARCHAR2) RETURN VARCHAR2;

    --Sonvh ~ 20260415 ~ Cap quyen view cho tat ca role cua user tao view
    PROCEDURE PR_GRANT_VIEW_PERMISSION(
        p_username VARCHAR2,
        p_view_name VARCHAR2,
        p_owner VARCHAR2 DEFAULT 'vnptraw_daily'
    );

    PROCEDURE APPLY_POLICIES;

    --Sonvh ~ 20260415 ~ Tao view, cap quyen, gan policy va ghi log Oracle
    PROCEDURE PR_CREATE_VIEW_FLOW(
        p_username VARCHAR2,
        p_view_name VARCHAR2,
        p_view_name_vi VARCHAR2,
        p_select_sql CLOB
    );

END;
/

CREATE OR REPLACE PACKAGE BODY "C##DATADMIN".PKG_VNPT_SEC AS

    -- =========================================================================
    -- 1. SET_USER
    -- =========================================================================
    PROCEDURE SET_USER(p_username VARCHAR2) IS
    BEGIN
        DBMS_SESSION.SET_IDENTIFIER(LOWER(p_username));
    END;

    -- =========================================================================
    -- 2. FN_GET_PREDICATE
    -- =========================================================================
    FUNCTION FN_GET_PREDICATE(p_schema VARCHAR2, p_table VARCHAR2) RETURN VARCHAR2 IS
        v_user       VARCHAR2(100);
        v_perm_count NUMBER;
    BEGIN
        IF p_schema IS NOT NULL THEN NULL; END IF;

        v_user := SYS_CONTEXT('USERENV', 'CLIENT_IDENTIFIER');

        IF v_user IS NULL THEN
            RETURN '1=0';
        END IF;

        SELECT COUNT(*)
          INTO v_perm_count
          FROM SEC_USER_ROLES UR
          JOIN SEC_PERM_TABLES PT
            ON UR.ROLE_ID = PT.ROLE_ID
         WHERE LOWER(UR.USER_NAME) = LOWER(v_user)
           AND UPPER(PT.TABLE_NAME) = UPPER(p_table);

        IF v_perm_count = 0 THEN
            RAISE_APPLICATION_ERROR(
                -20001,
                'Table or view does not exists ' || v_user || ' -> ' || p_table
            );
        END IF;

        RETURN '1=1';
    END;

    -- =========================================================================
    -- 3. FN_GET_ASSIGNED_PROVINCES
    -- =========================================================================
    FUNCTION FN_GET_ASSIGNED_PROVINCES(p_username VARCHAR2) RETURN VARCHAR2 IS
        v_username         VARCHAR2(255);
        v_province_codes   VARCHAR2(1000);
    BEGIN
        v_username := LOWER(TRIM(p_username));

        IF v_username IS NULL THEN
            RETURN NULL;
        END IF;

        SELECT LISTAGG(x.department_name, ', ') WITHIN GROUP (ORDER BY x.department_name)
          INTO v_province_codes
          FROM (
                SELECT DISTINCT d.department_name
                  FROM hrm_staff s
                  LEFT JOIN (
                        SELECT SUBSTR(a.department_code, 1, 3) AS department_code,
                               SUBSTR(a.department_name, 12, 100) AS department_name
                          FROM hrm_department a
                         WHERE a.parent_code = '200'
                  ) d
                    ON LOWER(TRIM(SUBSTR(s.department_code, 1, 3))) = LOWER(TRIM(d.department_code))
                 WHERE LOWER(TRIM(REGEXP_REPLACE(s.work_email, '@vnpt.vn$', '', 1, 1, 'i'))) = v_username
                   AND d.department_name IS NOT NULL
          ) x;

        RETURN v_province_codes;
    EXCEPTION
        WHEN OTHERS THEN
            RETURN NULL;
    END;

    -- =========================================================================
    -- 3.1 FN_GET_ASSIGNED_PROVINCE_CODES
    -- =========================================================================
    FUNCTION FN_GET_ASSIGNED_PROVINCE_CODES(p_username VARCHAR2) RETURN VARCHAR2 IS
        v_username         VARCHAR2(255);
        v_province_codes   VARCHAR2(1000);
    BEGIN
        v_username := LOWER(TRIM(p_username));

        IF v_username IS NULL THEN
            RETURN NULL;
        END IF;

        SELECT LISTAGG(x.department_code, ',') WITHIN GROUP (ORDER BY x.department_code)
          INTO v_province_codes
          FROM (
                SELECT DISTINCT d.department_code
                  FROM hrm_staff s
                  LEFT JOIN (
                        SELECT SUBSTR(a.department_code, 1, 3) AS department_code,
                               SUBSTR(a.department_name, 12, 100) AS department_name
                          FROM hrm_department a
                         WHERE a.parent_code = '200'
                  ) d
                    ON LOWER(TRIM(SUBSTR(s.department_code, 1, 3))) = LOWER(TRIM(d.department_code))
                 WHERE LOWER(TRIM(REGEXP_REPLACE(s.work_email, '@vnpt.vn$', '', 1, 1, 'i'))) = v_username
                   AND d.department_code IS NOT NULL
          ) x;

        RETURN v_province_codes;
    EXCEPTION
        WHEN OTHERS THEN
            RETURN NULL;
    END;

    -- =========================================================================
    -- 4. PR_GRANT_VIEW_PERMISSION
    -- =========================================================================
    PROCEDURE PR_GRANT_VIEW_PERMISSION(
        p_username VARCHAR2,
        p_view_name VARCHAR2,
        p_owner VARCHAR2 DEFAULT 'vnptraw_daily'
    ) IS
        v_view_name        VARCHAR2(128);
        v_owner            VARCHAR2(128);
        v_province_codes   VARCHAR2(1000);
    BEGIN
        v_view_name := UPPER(TRIM(p_view_name));
        v_owner := LOWER(TRIM(NVL(p_owner, 'vnptraw_daily')));
        v_province_codes := FN_GET_ASSIGNED_PROVINCES(p_username);

        FOR r IN (
            SELECT DISTINCT role_id
              FROM SEC_USER_ROLES
             WHERE LOWER(user_name) = LOWER(TRIM(p_username))
        ) LOOP
            MERGE INTO SEC_PERM_TABLES t
            USING (
                SELECT r.role_id AS role_id,
                       v_owner AS owner,
                       v_view_name AS table_name,
                       v_province_codes AS assigned_province_codes
                  FROM dual
            ) s
               ON (t.role_id = s.role_id AND t.owner = s.owner AND t.table_name = s.table_name)
            WHEN MATCHED THEN
                UPDATE SET
                    t.allowallfields = 'Y',
                    t.flag_mapmask = 'N',
                    t.assigned_province_codes = s.assigned_province_codes
            WHEN NOT MATCHED THEN
                INSERT (
                    role_id,
                    owner,
                    table_name,
                    allowallfields,
                    flag_mapmask,
                    assigned_province_codes
                )
                VALUES (
                    s.role_id,
                    s.owner,
                    s.table_name,
                    'Y',
                    'N',
                    s.assigned_province_codes
                );
        END LOOP;
    END;

    -- =========================================================================
    -- 5. APPLY_POLICIES
    -- =========================================================================
    PROCEDURE APPLY_POLICIES IS
        v_policy_name VARCHAR2(200);
        v_func_schema VARCHAR2(30);
        v_func_name   VARCHAR2(60) := 'PKG_VNPT_SEC.FN_GET_PREDICATE';
        v_count       NUMBER;
        v_sql         VARCHAR2(32000);
    BEGIN
        v_func_schema := SYS_CONTEXT('USERENV', 'CURRENT_SCHEMA');

        FOR t IN (
            SELECT DISTINCT table_name
              FROM SEC_PERM_TABLES
             WHERE table_name IN (
                    SELECT object_name
                      FROM USER_OBJECTS
                     WHERE object_type IN ('TABLE', 'VIEW')
             )
        )
        LOOP
            BEGIN
                v_policy_name := 'POL_' || t.table_name;

                SELECT COUNT(*)
                  INTO v_count
                  FROM USER_POLICIES
                 WHERE object_name = t.table_name
                   AND policy_name = v_policy_name;

                IF v_count = 0 THEN
                    v_sql := 'BEGIN ' ||
                             'DBMS_RLS.ADD_POLICY (' ||
                             '  object_schema    => ''' || v_func_schema || ''', ' ||
                             '  object_name      => ''' || t.table_name || ''', ' ||
                             '  policy_name      => ''' || v_policy_name || ''', ' ||
                             '  function_schema  => ''' || v_func_schema || ''', ' ||
                             '  policy_function  => ''' || v_func_name || ''', ' ||
                             '  statement_types  => ''SELECT,INSERT,UPDATE,DELETE'', ' ||
                             '  update_check     => TRUE, ' ||
                             '  enable           => TRUE ' ||
                             '); END;';

                    DBMS_OUTPUT.PUT_LINE('Script policy: ' || v_sql);
                    EXECUTE IMMEDIATE v_sql;
                    DBMS_OUTPUT.PUT_LINE('Success: ' || t.table_name);
                END IF;
            EXCEPTION
                WHEN OTHERS THEN
                    DBMS_OUTPUT.PUT_LINE('Error ' || t.table_name || ': ' || SQLERRM);
            END;
        END LOOP;
    END;

    -- =========================================================================
    -- 6. PR_CREATE_VIEW_FLOW
    -- =========================================================================
    PROCEDURE PR_CREATE_VIEW_FLOW(
        p_username VARCHAR2,
        p_view_name VARCHAR2,
        p_view_name_vi VARCHAR2,
        p_select_sql CLOB
    ) IS
        v_view_name    VARCHAR2(128);
        v_exists       NUMBER;
        v_created      NUMBER := 0;
        v_cursor       INTEGER;
        v_result       INTEGER;
        v_create_sql   CLOB;
    BEGIN
        v_view_name := UPPER(TRIM(p_view_name));

        IF p_username IS NULL OR TRIM(p_username) IS NULL THEN
            RAISE_APPLICATION_ERROR(-20010, 'Missing creator username.');
        END IF;

        IF v_view_name IS NULL THEN
            RAISE_APPLICATION_ERROR(-20011, 'Missing view name.');
        END IF;

        IF p_select_sql IS NULL OR DBMS_LOB.GETLENGTH(p_select_sql) = 0 THEN
            RAISE_APPLICATION_ERROR(-20012, 'Missing SELECT SQL.');
        END IF;

        SET_USER(p_username);

        SELECT COUNT(*)
          INTO v_exists
          FROM USER_OBJECTS
         WHERE object_name = v_view_name
           AND object_type = 'VIEW';

        IF v_exists > 0 THEN
            RAISE_APPLICATION_ERROR(-20013, 'View already exists: ' || v_view_name);
        END IF;

        v_create_sql := 'CREATE VIEW ' || DBMS_ASSERT.SIMPLE_SQL_NAME(v_view_name) || ' AS ' || p_select_sql;

        v_cursor := DBMS_SQL.OPEN_CURSOR;
        BEGIN
            DBMS_SQL.PARSE(v_cursor, v_create_sql, DBMS_SQL.NATIVE);
            v_result := DBMS_SQL.EXECUTE(v_cursor);
            DBMS_SQL.CLOSE_CURSOR(v_cursor);
        EXCEPTION
            WHEN OTHERS THEN
                IF DBMS_SQL.IS_OPEN(v_cursor) THEN
                    DBMS_SQL.CLOSE_CURSOR(v_cursor);
                END IF;
                RAISE;
        END;

        v_created := 1;

        PR_GRANT_VIEW_PERMISSION(p_username, v_view_name, 'vnptraw_daily');
        APPLY_POLICIES;

        INSERT INTO TBL_VIEW_DDL_AUDIT_LOG (
            user_name,
            view_name,
            view_name_vi,
            ddl_action,
            sql_statement,
            execution_status,
            create_date
        )
        VALUES (
            p_username,
            v_view_name,
            p_view_name_vi,
            'CREATE VIEW',
            p_select_sql,
            'SUCCESS',
            SYSTIMESTAMP
        );
    EXCEPTION
        WHEN OTHERS THEN
            IF v_created = 1 THEN
                BEGIN
                    EXECUTE IMMEDIATE 'DROP VIEW ' || DBMS_ASSERT.SIMPLE_SQL_NAME(v_view_name);
                EXCEPTION
                    WHEN OTHERS THEN
                        NULL;
                END;
            END IF;
            RAISE;
    END;

END;
/
