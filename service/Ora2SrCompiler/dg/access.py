"""Roles: which menus (modules) of the new workspace a role sees, which features it may use, who has the role, and which
parameter tables it may read / propose changes to. Modelled on the Data Platform "Vai trò & truy cập module".

  DG_ROLE_ACCESS   MODULE rows (explore, lineage, ... ) and FEATURE rows (TIER = VIEWER|DA|DE|ADMIN, STEWARD); no row =
                   the default of the role's tier. Changes go through proposals (proposeRows, gate ADMIN).
  SECTB_USER_DEF   one role per user (role change = proposal on SECTB_USER_DEF, existing screen).
  SECTB_ROLE_PRIVILEGES  data access to parameter tables, shown with two levels only: Xem / Đề xuất sửa (the new flow:
                   every change is a proposal; the old add / edit / delete flags are set together).
The TIER feature feeds studio_auth (SQL Workspace, transform screen); STEWARD feeds Ctx.steward.
"""
from __future__ import annotations

import re

from Ora2SrCompiler import studio_auth
from Ora2SrCompiler.studio_auth import DEFAULT_ROLE_TIERS, DEFAULT_TIER, TIER_ORDER

from . import core
from .core import ApiError, route

# 20261126: Retired / internal / legacy CalcMap / SingleStore / banking template tables hidden from parameter-table permissions
RETIRED_PARAM_RE = re.compile(
    r"^(SECTB_|SEC_PERM_|SEC_ROLE|SEC_USER_ROLES|DG_|DQ_|DATATB_RB_|DATTB_STRESSTEST_|PARTB_STRESSTEST_|"
    r"LOGTB_UPLOAD_MULTIPLE|LOGTB_ENGINE_|PARATB_ENGINE_CALCMAP|PARGENTB_TABLE_LISTDYN|PARGEN_AUTO_FUNCTION|"
    r"PARAMTB_RMPAR_JOBSCHEDULER|ALLTB_DEF_|PARTB_STATIC_ALLCODES|PARTB_MENU_DEF|PARTB_MENUROLE_|"
    r"PARTB_MENUFUNCTION_|PARTB_MENUTAB_|PARTB_MESSAGE_|PARTB_COL_TRIGGER_|PARTB_DATA_SOURCE_DEF|"
    r"PARTB_ENGINE_EOD|PARTB_RULE_|PARTB_WORK_CRITERIA|PARTB_ERROR_VIEWS|PARTB_LIST_KPI_STORAGE|PARTB_REPORT_COLGROUP001|"
    r"PARTB_SEC_|PARTB_TAXONOMY_|PARTB_ETL_|PARTB_ELT_|PARTB_EXTRACTOR_|PARTB_JOB_LISTS|PARTB_TABLE_CONFIG_STATUS|PARTB_TASK_LIST|"
    r"PAR_DGTB_|PAR_DQ_|PAR_TEMPL_|PAR_ETL_TABLES|PAR_FIELDDEF|PAR_TABLEDEF|PAR_MAPMASK_|PAR_TABLE_MAPMASK|"
    r"DICTIONARY_|DICT_COLUMNS|DICT_PII_RULE|DICT_FIELDS_MAPPING|DICT_GLOSSARY|DICT_PROTECT|"
    r"TBL_BUSINESS_GLOSSARY|TBL_BUSINESS_RULE|DRD_BUSINESS_RULE|DATA_BUSINESS_TAXONOMY|VW_DATAGOV_|VWSEC_|"
    r"TABLE_PROFILE_OUTPUT|VW_DICT_METADATA_|TBL_QUERY_EDITOR_LOG|VW_QUERY_LOG_DAILY_STAT|TBL_MANAGE_URL_CONN|"
    r"TBL_MANAGE_DATA_REFERENCE|TBL_MANAGE_TBL|TBL_EXCEPTION_VIEW|TBL_GETALL_TREE|TBL_VIEW_RUN_TREE_ALL|TBL_VIEW_INSERT_ONLY|"
    r"TBL_TARGET_KPI_RUN_ALL|TBL_INFO_KPI_OPTI|TBL_IMPORT_PROCEDURE_KPI|TBL_FORMUALA_KPI_URD|TBL_KPI_KEY_COLUMN_JOIN|"
    r"TB_CALCHK_|TBL_SQL_LINEAGE|TBL_CHK_COUNT_PRD|TBL_RESULT_TEST_KPI_OLD_NEW|"
    r"VWPAR_AUTO_VIEW_|VWPAR_COND_|VWDA_COND_|VW_CDC_|VW_ETL_|VW_METACALMAP_|VW_KW_KPI_REVERSE|VW_COUNT_FIELD_9610|"
    r"VW_GET_DATAPOINT_MAPPING|GET_DATAPOINT_MAPPING_VIEWCALC|REVIEW_CONF_SQL_KPI|"
    r"HIS_RUN_VIEW|FREQ_RUN_KPI_PERIODIC|METADATA_BANG_NGUON|METADATA_VIEW|METADATA_NHANSU|METADATA_KPI)",
    re.I,
)

TIER_VI = {"ADMIN": "Quản trị", "DE": "Kỹ sư dữ liệu", "DA": "Phân tích dữ liệu", "VIEWER": "Chỉ xem"}
# code, label, group, what it is, minimum tier that gets it by default
MODULES = [
    ("explore", "Danh mục dữ liệu", "Quản trị dữ liệu", "Tìm bảng, xem hồ sơ, thuật ngữ, đề xuất sửa mô tả", "VIEWER"),
    ("lineage", "Lineage & tác động", "Quản trị dữ liệu", "Dòng chảy dữ liệu, phân tích ảnh hưởng", "VIEWER"),
    ("quality", "Chất lượng dữ liệu", "Quản trị dữ liệu", "Quy tắc, kết quả kiểm tra, lịch & cảnh báo", "VIEWER"),
    ("security", "Bảo mật & DLCN", "Quản trị dữ liệu", "Trường nhạy cảm, chính sách che, báo cáo tuân thủ", "DA"),
    ("sqlws", "SQL Workspace", "Khai thác & Vận hành", "Truy vấn nhanh trên kho (chỉ đọc, có che dữ liệu)", "DA"),
    ("studio", "Biến đổi dữ liệu", "Khai thác & Vận hành", "Model SQL, chạy thử, nạp & lập lịch", "DA"),
    ("vars", "Tham số dùng chung", "Khai thác & Vận hành", "Biến @@ dùng trong mọi câu SQL", "DA"),
    ("monitor", "Giám sát & lịch chạy", "Khai thác & Vận hành", "Tiến trình nạp, lỗi, lịch chạy", "VIEWER"),
]
ALWAYS = ["home", "inbox"]
STEWARD_DEFAULT = {"VNPT_STEWARD", "STEWARD_ADMIN"}
_cache = core.TTL(60)
_menus_cache = core.TTL(120, stale=3600)


def base_tier(role: str) -> str:
    for tier, roles in DEFAULT_ROLE_TIERS.items():
        if role.upper() in roles:
            return tier
    return DEFAULT_TIER


def _rows() -> dict:
    """{ROLE: {(TYPE, CODE): (enabled, value, rid)}}"""
    def load():
        out = {}
        with core.ora() as c:
            cur = c.cursor()
            cur.execute("SELECT ROLE_CODE, ITEM_TYPE, ITEM_CODE, ENABLED, VALUE_TEXT, ROWIDTOCHAR(ROWID) FROM DG_ROLE_ACCESS")
            for r, t, code, en, val, rid in cur:
                out.setdefault(r.upper(), {})[(t, code)] = (en == "Y", val, rid)
        return out
    return _cache.get("rows", load)


def effective(role: str) -> dict:
    role = (role or "").upper()
    bt = base_tier(role)
    rows = _rows().get(role, {})
    tier = bt
    t = rows.get(("FEATURE", "TIER"))
    if t and t[0] and (t[1] or "") in TIER_ORDER and bt != "ADMIN":
        tier = t[1]
    admin = tier == "ADMIN" or bt == "ADMIN"
    mods = {}
    for code, _l, _g, _d, mt in MODULES:
        r = rows.get(("MODULE", code))
        mods[code] = True if admin else (r[0] if r else TIER_ORDER.get(tier, 0) >= TIER_ORDER.get(mt, 0))
    s = rows.get(("FEATURE", "STEWARD"))
    steward = admin or (s[0] if s else role in STEWARD_DEFAULT)
    return {"role": role, "tier": tier, "base_tier": bt, "admin": admin, "modules": mods, "steward": steward}


def _tier_override(role: str):
    """hook for studio_auth: the tier of a role as set on the Roles page (never changes an ADMIN-tier role)"""
    try:
        e = effective(role)
        return e["tier"] if e["tier"] != e["base_tier"] else None
    except Exception:
        return None


studio_auth.TIER_OVERRIDE = _tier_override


def clear() -> None:
    _cache.clear()
    _menus_cache.clear()


@route("GET", "/access/me")
def me(ctx):
    e = effective(ctx.role)
    if ctx.ident.tier in ("ADMIN", "SERVICE"):
        e["modules"] = {k: True for k in e["modules"]}
        e["admin"] = True
    e["modules"].update({k: True for k in ALWAYS})
    e["modules"]["admin"] = e["admin"]
    return {"ok": True, **e}


@route("GET", "/access/roles")
def roles(ctx):
    with core.ora() as c:
        rows = core.fetch(c.cursor(), "SELECT r.ROLE_CODE, r.ROLE_DESC, r.ROLE_STATUS, ROWIDTOCHAR(r.ROWID) rid,"
                          " (SELECT COUNT(*) FROM SECTB_USER_DEF u WHERE u.ROLE_CODE = r.ROLE_CODE) users"
                          " FROM SECTB_ROLE_DEF r ORDER BY r.ROLE_CODE")
    for r in rows:
        e = effective(r["role_code"])
        r.update({"tier": e["tier"], "tier_vi": TIER_VI.get(e["tier"], e["tier"]), "modules": sum(1 for v in e["modules"].values() if v),
                  "modules_total": len(MODULES), "steward": e["steward"]})
    return {"ok": True, "items": rows, "can_edit": ctx.admin}


@route("GET", "/access/role")
def role(ctx):
    rc = ctx.arg("role").upper()
    if not rc:
        raise ApiError(400, "Chọn vai trò.")
    rows = {}
    with core.ora() as c:
        cur = c.cursor()
        cur.execute("SELECT ITEM_TYPE, ITEM_CODE, ENABLED, VALUE_TEXT, ROWIDTOCHAR(ROWID) FROM DG_ROLE_ACCESS WHERE ROLE_CODE = :1", [rc])
        for t, code, en, val, rid in cur:
            rows[(t, code)] = (en == "Y", val, rid)
        info = core.fetch(cur, "SELECT ROLE_CODE, ROLE_DESC, ROLE_STATUS, ROWIDTOCHAR(ROWID) rid FROM SECTB_ROLE_DEF WHERE ROLE_CODE = :1", [rc])
        users = core.fetch(cur, "SELECT USER_CODE, USER_DESC, USER_EMAIL, USER_STATUS, PROVINCE_CODE, ROWIDTOCHAR(ROWID) rid FROM SECTB_USER_DEF"
                                " WHERE ROLE_CODE = :1 ORDER BY USER_CODE", [rc])
        cur.execute("SELECT SETTING_VALUE FROM DG_SETTING WHERE SETTING_KEY = 'DEFAULT_CHECKERS'")
        chk = cur.fetchone()
        cur.execute("SELECT COUNT(*) FROM DICT_CHANGE_REQUEST WHERE TARGET_TABLE IN ('DG_ROLE_ACCESS','SECTB_ROLE_PRIVILEGES','SECTB_USER_DEF')"
                    " AND CR_STATUS = 'PENDING' AND DBMS_LOB.INSTR(PAYLOAD_JSON, :r) > 0", [rc])
        pending = cur.fetchone()[0]
    if not info:
        raise ApiError(404, "Không có vai trò " + rc)
    bt = base_tier(rc)
    tier = bt
    t_row = rows.get(("FEATURE", "TIER"))
    if t_row and t_row[0] and (t_row[1] or "") in TIER_ORDER and bt != "ADMIN":
        tier = t_row[1]
    admin = tier == "ADMIN" or bt == "ADMIN"
    mods_map = {}
    for code, _l, _g, _d, mt in MODULES:
        r = rows.get(("MODULE", code))
        mods_map[code] = True if admin else (r[0] if r else TIER_ORDER.get(tier, 0) >= TIER_ORDER.get(mt, 0))
    s_row = rows.get(("FEATURE", "STEWARD"))
    e = {"role": rc, "tier": tier, "base_tier": bt, "admin": admin, "modules": mods_map,
         "steward": admin or (s_row[0] if s_row else rc in STEWARD_DEFAULT)}
    from . import masking
    bypass = [{"code": p["policy_code"], "name": p["policy_name"], "rid": p["rid"], "roles": p.get("bypass_roles") or ""}
              for p in masking.policies()]
    for b in bypass:
        b["on"] = rc in [x.strip().upper() for x in b["roles"].split(",") if x.strip()]
    mods = []
    for code, label, group, desc, mt in MODULES:
        r = rows.get(("MODULE", code))
        mods.append({"code": code, "label": label, "group": group, "desc": desc, "enabled": e["modules"][code],
                     "explicit": bool(r), "rid": r[2] if r else "", "default_tier": mt})
    feats = {k: {"explicit": bool(rows.get(("FEATURE", k))), "rid": rows[("FEATURE", k)][2] if rows.get(("FEATURE", k)) else "",
                 "value": rows[("FEATURE", k)][1] if rows.get(("FEATURE", k)) else None} for k in ("TIER", "STEWARD")}
    return {"ok": True, "role": info[0], "effective": e, "tier_vi": TIER_VI, "modules": mods, "features": feats, "users": users,
            "approver": rc in [x.strip().upper() for x in ((chk[0] if chk else "") or "").split(",")],
            "bypass": bypass, "pending": pending, "can_edit": ctx.admin, "locked": e["base_tier"] == "ADMIN"}


def _active_menus() -> list:
    def load():
        with core.ora() as c:
            cur = c.cursor()
            cur.arraysize = 1000
            raw = core.fetch(cur, "SELECT m.MENU_ID, m.PARENT_ID, m.MENU_CODE, m.MENU_DESC_VN, UPPER(TRIM(m.MENU_TABLE_NAME)) MENU_TABLE_NAME, p.MENU_DESC_VN parent_name"
                                  " FROM PARTB_MENU_DEF m LEFT JOIN PARTB_MENU_DEF p ON p.MENU_ID = m.PARENT_ID"
                                  " WHERE m.MENU_ACTION_TYPE = 'TABLE'"
                                  "   AND EXISTS (SELECT 1 FROM USER_OBJECTS o WHERE o.OBJECT_NAME = UPPER(TRIM(m.MENU_TABLE_NAME)) AND o.OBJECT_TYPE IN ('TABLE','VIEW'))"
                                  " ORDER BY p.MENU_SEQ NULLS LAST, p.MENU_DESC_VN, m.MENU_SEQ, m.MENU_DESC_VN")
        out, seen = [], set()
        for m in raw:
            tbl = (m.get("menu_table_name") or "").strip().upper()
            if not tbl or RETIRED_PARAM_RE.match(tbl) or tbl in seen:
                continue
            seen.add(tbl)
            out.append(m)
        return out
    return _menus_cache.get("m", load)


@route("GET", "/access/tables")
def tables(ctx):
    """active business parameter tables (menus of type TABLE, excluding retired/internal legacy tables) with level: none / view / propose"""
    rc = ctx.arg("role").upper()
    menus = _active_menus()
    with core.ora() as c:
        cur = c.cursor()
        cur.arraysize = 1000
        priv = core.fetch(cur, "SELECT ROWIDTOCHAR(ROWID) rid, FUNCTION_CODE, NVL(FLAG_ALLOW,0) a, NVL(FLAG_ADD,0) + NVL(FLAG_UPDATE,0) + NVL(FLAG_DELETE,0) w"
                               " FROM SECTB_ROLE_PRIVILEGES WHERE ROLE_CODE = :1 AND FUNCTION_TYPE = 'MENU'", [rc])
    by = {p["function_code"]: p for p in priv}
    filtered = []
    for m in menus:
        row = dict(m)
        p = by.get(row["menu_code"])
        row["rid"] = p["rid"] if p else ""
        row["level"] = "none" if not p or not p["a"] else ("propose" if p["w"] else "view")
        filtered.append(row)
    parents = {p["function_code"]: {"rid": p["rid"], "function_code": p["function_code"], "a": p["a"]} for p in priv}
    return {"ok": True, "items": filtered, "can_edit": ctx.admin, "parents": parents}


@route("GET", "/access/users")
def users(ctx):
    rc = ctx.arg("role").upper()
    with core.ora() as c:
        rows = core.fetch(c.cursor(), "SELECT USER_CODE, USER_DESC, USER_EMAIL, USER_STATUS, PROVINCE_CODE FROM SECTB_USER_DEF"
                          " WHERE ROLE_CODE = :1 ORDER BY USER_CODE", [rc])
    return {"ok": True, "items": rows}


@route("GET", "/access/all-users")
def all_users(ctx):
    ctx.need_admin("xem danh sách người dùng")
    with core.ora() as c:
        rows = core.fetch(c.cursor(), "SELECT USER_CODE, USER_DESC, ROLE_CODE, USER_STATUS, ROWIDTOCHAR(ROWID) rid FROM SECTB_USER_DEF ORDER BY USER_CODE")
    return {"ok": True, "items": rows}


@route("POST", "/access/refresh")
def refresh(ctx):
    clear()
    return {"ok": True}
