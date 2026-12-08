"""Security & personal data: sensitive columns (decided / suggested by the scanner), masking policies, compliance report.

Decisions on a column (personal data or not, which type) are written by the browser as a change request on
DICT_COLUMNS001 (Java "proposeColumns"); masking policies as a change request on DG_MASK_POLICY ("proposeRows").
The list of personal-data columns (scanner HIGH/MEDIUM findings + the steward's decisions) is computed once and kept
for 3 minutes: ~44k rows, filtered and paged in memory.
"""
from __future__ import annotations

import datetime as dt
from collections import Counter

from . import core, masking
from .core import ApiError, route

TYPE_VI = {
    "phone_number": "Số điện thoại", "national_id_card": "CMND / CCCD", "passport_number": "Số hộ chiếu",
    "tax_id_number": "Mã số thuế", "person_name": "Họ tên", "full_name": "Họ tên", "first_name": "Tên", "last_name": "Họ",
    "home_address": "Địa chỉ", "location": "Vị trí", "date_of_birth": "Ngày sinh", "date_of_death": "Ngày mất",
    "gender": "Giới tính", "nationality": "Quốc tịch", "nationality_religion_political": "Dân tộc, tôn giáo, chính trị",
    "personal_media_binary": "Ảnh / tệp cá nhân", "email": "Email", "contract_date": "Ngày hợp đồng", "": "Chưa rõ loại",
}
SENSITIVE_TYPES = {"nationality_religion_political", "personal_media_binary"}
# 20261201: served stale while reloading in the background so overnight idle never causes a cold wait;
# clear() after a steward decision or ?refresh=1 still drops it at once. Display only: masking reads masking.py.
_universe = core.TTL(180, stale=86400 * 30)
_rules_cache = core.TTL(300, stale=86400 * 30)


def universe() -> list:
    def load():
        with core.ora(180000) as c:
            cur = c.cursor()
            cur.arraysize = 10000
            # Avoid expensive Oracle SORT GROUP BY on unindexed DS_PII_SCAN_RESULTS (~3.4s -> ~0.25s);
            # deduplicate with identical HIGH > MEDIUM and MAX(hits/sample) precedence in Python.
            cur.execute("SELECT FQN, COLUMN_NAME, PII_SUBTYPE, RISK_LEVEL, MATCH_COUNT, SAMPLE_SIZE"
                        " FROM DS_PII_SCAN_RESULTS WHERE RISK_LEVEL IN ('HIGH','MEDIUM')"
                        " AND PII_SUBTYPE IS NOT NULL")
            rows = {}
            for t, col, sub, rk_s, hits, sample in cur:
                sub_l = (sub or "").lower()
                if sub_l in ("", "null", "contract_date") or not t or not col:
                    continue
                k = (t.upper(), col.upper())
                rk = 1 if rk_s == "HIGH" else 2
                r = rows.get(k)
                if r is None:
                    rows[k] = {"t": k[0], "c": k[1], "sub": sub_l, "risk": "HIGH" if rk == 1 else "MEDIUM",
                               "hits": hits, "sample": sample, "tag": None, "pol": None, "status": "suggested"}
                else:
                    prev_rk = 1 if r["risk"] == "HIGH" else 2
                    if rk < prev_rk:
                        r["risk"] = "HIGH"
                        r["sub"] = sub_l
                    elif rk == prev_rk and sub_l > r["sub"]:
                        r["sub"] = sub_l
                    if hits is not None and (r["hits"] is None or hits > r["hits"]):
                        r["hits"] = hits
                    if sample is not None and (r["sample"] is None or sample > r["sample"]):
                        r["sample"] = sample
            cur.arraysize = 5000
            cur.execute("SELECT UPPER(TARGET_TABLE), UPPER(COLUMN_NAME), MAX(DATA_TAG), MAX(MASKING_POLICY) FROM DICT_COLUMNS001"
                        " WHERE TARGET_TABLE IS NOT NULL AND (DATA_TAG IS NOT NULL OR MASKING_POLICY IS NOT NULL)"
                        " GROUP BY UPPER(TARGET_TABLE), UPPER(COLUMN_NAME)")
            for t, col, tag, pol in cur:
                tag = (tag or "").upper()
                r = rows.get((t, col)) or {"t": t, "c": col, "sub": "", "risk": "", "hits": None, "sample": None}
                if tag not in ("BASIC", "SENSITIVE", "NONE") and not r.get("risk"):
                    continue
                r["tag"], r["pol"] = tag or None, (pol or "").upper() or None
                r["status"] = "confirmed" if tag in ("BASIC", "SENSITIVE") else "rejected" if tag == "NONE" else "suggested"
                rows[(t, col)] = r
            cur.execute("SELECT TABLE_NAME, COLUMN_NAME, DECISION, PII_CLASS, PII_TYPE, POLICY_CODE, DECIDED_BY, DECIDED_AT FROM DG_COLUMN_PII")
            for t, col, dec, cls, typ, pol, by, at in cur:
                r = rows.get((t, col)) or {"t": t, "c": col, "sub": "", "risk": "", "hits": None, "sample": None}
                r.update({"status": "rejected" if dec == "NONE" else "confirmed", "tag": "NONE" if dec == "NONE" else (cls or "BASIC"),
                          "pol": (pol or "").upper() or None, "decided_by": by, "decided_at": core.jsonable(at)})
                if typ:
                    r["sub"] = typ.lower()
                rows[(t, col)] = r
        return list(rows.values())
    return _universe.get("u", load)


def lake_universe(cat) -> list:
    """universe() + lake columns recognised by name (the scanner covered source systems), each row flagged in_lake"""
    def load():
        base = universe()
        seen = {(r["t"], r["c"]) for r in base}
        out = [dict(r, in_lake=r["t"] in cat.sr_tables) for r in base]
        for t, cols in cat.sr_columns.items():
            if t.startswith("TBENGEN_"):
                continue
            for c in cols:
                cu = str(c).upper()
                if (t, cu) in seen:
                    continue
                sub = masking.name_hint(cu)
                if sub:
                    out.append({"t": t, "c": cu, "sub": sub, "risk": "MEDIUM", "hits": None, "sample": None, "tag": None,
                                "pol": None, "status": "suggested", "by_name": True, "in_lake": True})
        return out
    # one key (it was ("lake", id(cat)): every catalog reload left another ~50k-row copy behind in memory)
    return _universe.get("lake", load)


def clear() -> None:
    _universe.clear()
    _rules_cache.clear()
    masking.clear_cache()


def _with_policy(r: dict, role: str) -> dict:
    r = dict(r)
    p = masking.policy_for({"type": r.get("sub") or "", "policy": r.get("pol")}) if r.get("status") != "rejected" else None
    r["type_vi"] = TYPE_VI.get(r.get("sub") or "", r.get("sub"))
    r["policy_code"] = p["policy_code"] if p else ""
    r["policy_name"] = p["policy_name"] if p else ""
    r["masked_for_me"] = bool(p and not masking.bypasses(p, role))
    return r


def _scoped(ctx) -> list:
    """scope=lake (default: tables on the lake, where masking applies) | source (scanned source systems) | all"""
    u = lake_universe(ctx.state.get_catalog())
    sc = ctx.arg("scope", "lake")
    return u if sc == "all" else [r for r in u if bool(r.get("in_lake")) == (sc != "source")]


@route("GET", "/security/summary")
def summary(ctx):
    if ctx.arg("refresh") == "1":
        clear()
    allu = lake_universe(ctx.state.get_catalog())
    sc = ctx.arg("scope", "lake")
    u = allu if sc == "all" else [r for r in allu if bool(r.get("in_lake")) == (sc != "source")]
    st = {}
    for s in ("suggested", "confirmed", "rejected"):
        rows = [r for r in u if r["status"] == s]
        st[s] = {"columns": len(rows), "tables": len({r["t"] for r in rows})}
    live = [r for r in u if r["status"] != "rejected"]
    cnt = Counter(r["sub"] for r in live)
    tabs = {}
    for r in live:
        tabs.setdefault(r["sub"], set()).add(r["t"])
    types = []
    for sub, n in cnt.most_common():
        p = masking.policy_for({"type": sub})
        types.append({"type": sub, "type_vi": TYPE_VI.get(sub, sub), "columns": n, "tables": len(tabs[sub]),
                      "policy": p["policy_name"] if p else "", "policy_code": p["policy_code"] if p else "",
                      "sensitive": sub in SENSITIVE_TYPES})
    with core.ora() as c:
        cur = c.cursor()
        cur.execute("SELECT COUNT(*) FROM PAR_TABLE_MAPMASK WHERE NVL(FLAG_MAPMASK,0) = 1")
        mapmask = cur.fetchone()[0]
        cur.execute("SELECT COUNT(*), SUM(CASE WHEN IS_ACTIVE = 'Y' THEN 1 ELSE 0 END) FROM SEC_RLS_CONFIG_DEF")
        rls = cur.fetchone()
    pol = masking.policies()
    scope = {"lake": {"columns": sum(1 for r in allu if r.get("in_lake") and r["status"] != "rejected"),
                      "tables": len({r["t"] for r in allu if r.get("in_lake") and r["status"] != "rejected"})},
             "source": {"columns": sum(1 for r in allu if not r.get("in_lake") and r["status"] != "rejected"),
                        "tables": len({r["t"] for r in allu if not r.get("in_lake") and r["status"] != "rejected"})}}
    return {"ok": True, "status": st, "types": types, "scope": scope, "scope_now": sc, "policies": len([p for p in pol if p.get("active") == "Y"]),
            "tables_pii": len({r["t"] for r in live}), "high": sum(1 for r in live if r["risk"] == "HIGH"),
            "mapmask": mapmask, "rls": {"tables": rls[0] or 0, "active": rls[1] or 0}, "role": ctx.role,
            "bypass": [p["policy_name"] for p in pol if masking.bypasses(p, ctx.role)], "can_decide": ctx.steward}


@route("GET", "/security/columns")
def columns(ctx):
    u = _scoped(ctx)
    status = ctx.arg("status", "suggested")
    sub = ctx.arg("type").lower()
    q = ctx.arg("q").upper()
    risk = ctx.arg("risk").upper()
    table = ctx.arg("table").upper()
    rows = [r for r in u if (status not in ("confirmed", "suggested", "rejected") or r["status"] == status)
            and (not sub or r["sub"] == sub) and (not risk or r["risk"] == risk) and (not table or r["t"] == table)
            and (not q or q in r["t"] or q in r["c"])]
    rows.sort(key=lambda r: (0 if r["risk"] == "HIGH" else 1, r["t"], r["c"]))
    size, page = ctx.int_arg("size", 50, 10, 500), ctx.int_arg("page", 1, 1, 100000)
    part = rows[(page - 1) * size: page * size]
    return {"ok": True, "total": len(rows), "page": page, "size": size, "items": [_with_policy(r, ctx.role) for r in part]}


@route("GET", "/security/policies")
def policies(ctx):
    masking.clear_cache()
    pol = masking.policies()
    per_type = Counter(r["sub"] for r in lake_universe(ctx.state.get_catalog()) if r["status"] != "rejected")
    out = []
    for p in pol:
        n = sum(k for sub, k in per_type.items() if (masking.policy_for({"type": sub}) or {}).get("policy_code") == p["policy_code"])
        q = {k: v for k, v in p.items() if k not in ("applies", "bypass")}
        q.update({"columns": n, "applies_list": p["applies"],
                  "applies_vi": [TYPE_VI.get(a, "Mọi loại DLCN khác" if a == "*" else a) for a in p["applies"]],
                  "mask_type_vi": masking.TYPES.get(p.get("mask_type"), p.get("mask_type")),
                  "example_before": _sample(p["applies"]),
                  "example": masking.mask_value(_sample(p["applies"]), p.get("mask_type"), p.get("keep_n"))})
        out.append(q)
    return {"ok": True, "items": out, "types": masking.TYPES,
            "pii_types": [{"code": k, "label": v} for k, v in TYPE_VI.items() if k and k != "contract_date"], "can_edit": ctx.admin}


def _sample(applies) -> str:
    a = applies[0] if applies else "*"
    return {"phone_number": "0912345678", "national_id_card": "001203004567", "passport_number": "C1234567",
            "tax_id_number": "0101234567", "email": "an.nguyen@vnpt.vn", "date_of_birth": "1990-05-17",
            "home_address": "12 Trần Duy Hưng, Cầu Giấy, Hà Nội", "location": "21.0285, 105.8542",
            "gender": "Nam"}.get(a, "Nguyễn Văn An" if "name" in a else "Giá trị mẫu 123")


@route("POST", "/security/preview")
def preview(ctx):
    mtype = ctx.arg("mask_type", "FULL").upper()
    if mtype not in masking.TYPES:
        raise ApiError(400, "Kiểu che không hợp lệ.")
    keep = ctx.int_arg("keep", 0, 0, 20) or None
    samples = ctx.body.get("samples") or []
    samples = [str(s)[:200] for s in samples][:10] if isinstance(samples, list) else []
    return {"ok": True, "items": [{"before": s, "after": masking.mask_value(s, mtype, keep)} for s in samples]}


@route("POST", "/security/refresh")
def refresh(ctx):
    clear()
    return {"ok": True}


def _pii_rules() -> list:
    def load():
        with core.ora(60000) as c:
            return core.fetch(c.cursor(), "SELECT COLUMN_RULE_ID, COLUMN_RULE_NAME, PII_TYPE, PII_LABEL, ACTIVE_STATUS, DBMS_LOB.SUBSTR(NOTE, 200, 1) NOTE"
                                          " FROM DICT_PII_RULE001 ORDER BY PII_TYPE, COLUMN_RULE_ID")
    return _rules_cache.get("rules", load)


@route("GET", "/security/report")
def report(ctx):
    """data for the personal-data compliance report (Nghị định 13/2023/NĐ-CP)"""
    live = [r for r in lake_universe(ctx.state.get_catalog()) if r["status"] != "rejected"]
    per_table = {}
    for r in live:
        x = per_table.setdefault(r["t"], {"table_name": r["t"], "columns": 0, "high": 0, "confirmed": 0, "types": set()})
        x["columns"] += 1
        x["high"] += 1 if r["risk"] == "HIGH" else 0
        x["confirmed"] += 1 if r["status"] == "confirmed" else 0
        x["types"].add(TYPE_VI.get(r["sub"], r["sub"]))
    rules = _pii_rules()
    with core.ora(180000) as c:
        cur = c.cursor()
        cur.arraysize = 2000
        cur.execute("SELECT ASSET_FQN, SOURCE_SYSTEM, DATA_OWNER, DATA_STEWARD, PERSONAL_DATA FROM DG_ASSET")
        assets = {r[0]: r for r in cur.fetchall()}
        access = core.fetch(cur, "SELECT USER_CODE, COUNT(*) runs, SUM(CASE WHEN MASKED_COLS IS NOT NULL THEN 1 ELSE 0 END) masked_runs,"
                                 " MAX(RUN_AT) last_run FROM DG_SQLWS_HISTORY WHERE RUN_AT > SYSTIMESTAMP - INTERVAL '30' DAY"
                                 " GROUP BY USER_CODE ORDER BY 2 DESC FETCH FIRST 30 ROWS ONLY")
        cur.execute("SELECT COUNT(*) FROM DICT_CHANGE_REQUEST WHERE TARGET_TABLE IN ('DICT_COLUMNS001','DG_MASK_POLICY') AND CR_STATUS = 'PENDING'")
        pending = cur.fetchone()[0]
    by_sys = {}
    for t, x in per_table.items():
        a = assets.get(t)
        x["types"] = ", ".join(sorted(x["types"]))
        x["owner"] = a[2] if a else None
        x["steward"] = a[3] if a else None
        x["registered"] = a is not None
        sysname = (a[1] if a and a[1] else t.split("_")[0])
        s = by_sys.setdefault(sysname, {"system": sysname, "tables": 0, "columns": 0, "high": 0, "confirmed": 0, "no_owner": 0})
        s["tables"] += 1
        s["columns"] += x["columns"]
        s["high"] += x["high"]
        s["confirmed"] += x["confirmed"]
        s["no_owner"] += 0 if x["owner"] else 1
    top = sorted(per_table.values(), key=lambda x: (-x["high"], -x["columns"]))[:50]
    return {"ok": True, "generated_at": core.jsonable(dt.datetime.now()), "rules": rules,
            "by_system": sorted(by_sys.values(), key=lambda s: -s["columns"])[:40], "top_tables": top,
            "access_30d": access, "pending": pending, "summary": summary(ctx)}


@route("POST", "/security/decide", tier="DA")
def decide(ctx):
    """steward / ADMIN: mark lake columns as personal data (PII, with type / class / optional policy) or not (NONE)"""
    ctx.need_steward("xác nhận cột dữ liệu cá nhân")
    items = ctx.body.get("items") or []
    if not isinstance(items, list) or not items or len(items) > 500:
        raise ApiError(400, "Chọn từ 1 đến 500 cột.")
    codes = {p["policy_code"] for p in masking.policies()}
    clean = []
    for it in items:
        t = str(it.get("table") or "").strip().upper()
        c = str(it.get("column") or "").strip().upper()
        dec = str(it.get("decision") or "").upper()
        if not t or not c or len(t) > 256 or len(c) > 256 or dec not in ("PII", "NONE"):
            raise ApiError(400, "Dữ liệu không hợp lệ: " + t + "." + c)
        typ = str(it.get("pii_type") or "").strip().lower()[:60] or None
        cls = str(it.get("pii_class") or "BASIC").upper()
        pol = str(it.get("policy") or "").strip().upper() or None
        if cls not in ("BASIC", "SENSITIVE"):
            cls = "BASIC"
        if pol and pol not in codes:
            raise ApiError(400, "Chính sách " + pol + " không tồn tại.")
        clean.append((t, c, dec, None if dec == "NONE" else cls, None if dec == "NONE" else typ, None if dec == "NONE" else pol,
                      str(it.get("note") or "")[:500] or None))
    unmasked = 0
    with core.ora() as conn:
        cur = conn.cursor()
        for t, c, dec, cls, typ, pol, note in clean:
            cur.execute("SELECT DECISION || ' ' || NVL(PII_TYPE,'') || ' ' || NVL(POLICY_CODE,'') FROM DG_COLUMN_PII WHERE TABLE_NAME = :1 AND COLUMN_NAME = :2", [t, c])
            old = cur.fetchone()
            new = f"{dec} {typ or ''} {pol or ''}".strip()
            cur.execute("MERGE INTO DG_COLUMN_PII d USING (SELECT :t TABLE_NAME, :c COLUMN_NAME FROM DUAL) s"
                        " ON (d.TABLE_NAME = s.TABLE_NAME AND d.COLUMN_NAME = s.COLUMN_NAME)"
                        " WHEN MATCHED THEN UPDATE SET DECISION = :d, PII_CLASS = :cl, PII_TYPE = :ty, POLICY_CODE = :p, NOTE = :n,"
                        " DECIDED_BY = :u, DECIDED_AT = SYSTIMESTAMP"
                        " WHEN NOT MATCHED THEN INSERT (TABLE_NAME, COLUMN_NAME, DECISION, PII_CLASS, PII_TYPE, POLICY_CODE, NOTE, DECIDED_BY)"
                        " VALUES (:t, :c, :d, :cl, :ty, :p, :n, :u)",
                        t=t, c=c, d=dec, cl=cls, ty=typ, p=pol, n=note, u=ctx.user)
            cur.execute("INSERT INTO DG_COLUMN_PII_LOG (TABLE_NAME, COLUMN_NAME, OLD_DECISION, NEW_DECISION, CHANGED_BY, NOTE)"
                        " VALUES (:1, :2, :3, :4, :5, :6)", [t, c, old[0] if old else None, new, ctx.user, note])
            unmasked += 1 if dec == "NONE" else 0
        conn.commit()
        if unmasked:
            core.notify(conn, role="ADMIN", kind="PII_UNMASK", title=f"{ctx.user} đánh dấu {unmasked} cột là không phải dữ liệu cá nhân",
                        body="Các cột này sẽ không còn bị che trong SQL Workspace và màn chạy thử. Xem ở Bảo mật & DLCN > Trường nhạy cảm (Đã loại trừ).",
                        link_kind="page", link_id="security", actor=ctx.user)
    clear()
    ctx.state.audit(ctx.ident, "security.decide", n=len(clean), unmasked=unmasked, items=[f"{t}.{c}={d}" for t, c, d, *_ in clean][:50])
    return {"ok": True, "saved": len(clean), "unmasked": unmasked}


@route("GET", "/security/log")
def log(ctx):
    t = ctx.arg("table").upper()
    with core.ora() as c:
        rows = core.fetch(c.cursor(), "SELECT TABLE_NAME, COLUMN_NAME, OLD_DECISION, NEW_DECISION, CHANGED_BY, CHANGED_AT, NOTE FROM DG_COLUMN_PII_LOG"
                          + (" WHERE TABLE_NAME = :1" if t else "") + " ORDER BY LOG_ID DESC FETCH FIRST 200 ROWS ONLY", [t] if t else [])
    return {"ok": True, "items": rows}
