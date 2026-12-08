CREATE OR REPLACE FUNCTION FN_GET_ALIAS_NEW_V2 (
    P_DESVIEW      IN VARCHAR2,
    P_TABLE_FROM   IN VARCHAR2,   -- Giữ tham số này để không làm hỏng code chỗ khác đang gọi
    P_TABLE_TO     IN VARCHAR2,   -- ĐÂY LÀ TRỌNG TÂM: Tên bảng cần tìm Alias
    P_PURPOSE_CODE IN VARCHAR2,
    P_FIELD_SEQ    IN NUMBER      -- Thứ tự dòng Join
) RETURN VARCHAR2 AS
    v_Alias VARCHAR2(500) := NULL;
BEGIN
    -- Bảo vệ lớp 1: Nếu không truyền tên bảng cần tìm, return NULL
    IF TRIM(P_TABLE_TO) IS NULL THEN
        RETURN NULL;
    END IF;

    ----------------------------------------------------------------------------
    -- BƯỚC 1: Tìm trực tiếp tại bước Join hiện tại
    ----------------------------------------------------------------------------
    BEGIN
        SELECT a.alias INTO v_Alias
        FROM LOG_ALIAS_MAP a
        WHERE a.purpose_code = P_PURPOSE_CODE
          AND a.destination_view = P_DESVIEW
          AND a.table_to = P_TABLE_TO
          AND (P_FIELD_SEQ IS NULL OR a.field_seq = P_FIELD_SEQ)
        ORDER BY a.field_seq DESC
        FETCH FIRST 1 ROW ONLY;
    EXCEPTION WHEN NO_DATA_FOUND THEN
        v_Alias := NULL;
    END;

    ----------------------------------------------------------------------------
    -- BƯỚC 2: Tìm trong Lịch Sử (Xử lý Chain Join)
    ----------------------------------------------------------------------------
    IF v_Alias IS NULL THEN
        BEGIN
            SELECT a.alias INTO v_Alias
            FROM LOG_ALIAS_MAP a
            WHERE a.purpose_code = P_PURPOSE_CODE
              AND a.destination_view = P_DESVIEW
              AND a.table_to = P_TABLE_TO -- Vẫn tìm chính bảng này
              AND a.field_seq < P_FIELD_SEQ -- Nhưng ở trong các bước trước đó
            ORDER BY a.field_seq DESC -- Lấy Alias gần nhất với hiện tại
            FETCH FIRST 1 ROW ONLY;
        EXCEPTION WHEN NO_DATA_FOUND THEN
            v_Alias := NULL;
        END;
    END IF;

    ----------------------------------------------------------------------------
    -- BƯỚC 3: Dự phòng tìm theo cấu hình bảng gốc (Mặc định)
    ----------------------------------------------------------------------------
    IF v_Alias IS NULL THEN
        BEGIN
            SELECT a.alias INTO v_Alias
            FROM LOG_ALIAS_MAP a
            WHERE a.purpose_code = P_PURPOSE_CODE
              AND a.destination_view = P_DESVIEW
              AND a.table_to = P_TABLE_TO
              AND a.table_from IS NULL
            FETCH FIRST 1 ROW ONLY;
        EXCEPTION WHEN NO_DATA_FOUND THEN
            v_Alias := NULL;
        END;
    END IF;

    RETURN v_Alias;
END;
/
