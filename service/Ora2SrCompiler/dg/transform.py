"""Transform models (Biến đổi dữ liệu): the list page (search, subject, status, schedule) and the subject of a model.

Subjects = the data domains of the glossary (DATA_DOMAIN_TAXONOMY, HIERARCHY_TYPE = DOMAIN): one list shared by the
catalog, the glossary and the transform models (no second taxonomy)."""
from __future__ import annotations

from . import core
from .core import ApiError, route


_cache = core.TTL(60, stale=86400 * 30)


def clear() -> None:
    _cache.clear()


def _subjects(cur) -> list:
    return core.fetch(cur, "SELECT HIERARCHY_CODE code, HIERARCHY_NAME name, HIERARCHY_PARENT parent, HIERARCHY_DESC description"
                           " FROM DATA_DOMAIN_TAXONOMY WHERE HIERARCHY_TYPE = 'DOMAIN' ORDER BY HIERARCHY_NAME")


def _load_models(state) -> dict:
    with core.ora() as c:
        cur = c.cursor()
        cur.arraysize = 5000
        rows = core.fetch(cur, "SELECT m.VIEW_CODE, m.VIEW_NAME_VI, m.DESCRIPTION, m.SUBJECT_CODE, m.MATERIALIZATION, m.EXEC_MODE,"
                               " m.INCREMENTAL_KEYS, m.CRON_EXPR, m.SCHEDULE_ENABLED, m.IS_ACTIVE,"
                               " NVL(m.PIPELINE_GROUP, 'CUSTOM') PIPELINE_GROUP, NVL(m.RUN_LEVEL, 1) RUN_LEVEL,"
                               " m.PUBLISH_TARGET, m.HIST_TARGET, m.LEGACY_VIEW_CODE, m.SERVICE_TYPE,"
                               " m.LAST_RUN_AT, m.LAST_RUN_STATUS, m.LAST_RUN_ROWS, m.LAST_RUN_SEC,"
                               " SUBSTR(m.LAST_RUN_ERROR, 1, 300) LAST_RUN_ERROR, m.CREATED_USER, m.UPDATED_USER, m.CREATED_AT, m.UPDATED_AT"
                               " FROM DG_SQL_MODEL m WHERE NVL(m.IS_ACTIVE, 'Y') = 'Y'"
                               " ORDER BY CASE WHEN m.PUBLISH_TARGET IS NOT NULL THEN 0 WHEN m.HIST_TARGET IS NOT NULL THEN 1 ELSE 2 END,"
                               " NVL(m.UPDATED_AT, m.CREATED_AT) DESC NULLS LAST, m.VIEW_CODE ASC")
        subs = _subjects(cur)
    g = state.get_graph()
    names = {s["code"]: s["name"] for s in subs}
    groups_count = {}
    reports_count = 0
    hists_count = 0
    for r in rows:
        vc = (r["view_code"] or "").upper()
        info = g.model_info.get(vc) or {}
        r["kind"] = "RPT" if vc.startswith("RPT_") else "DM" if vc.startswith("DM_") else "OTHER"
        r["status"] = info.get("status") or ""
        r["up"] = len(g.parents_of.get(vc, ()))
        r["down"] = len(g.children_of.get(vc, ()))
        r["subject_name"] = names.get(r.get("subject_code") or "", "")
        pg = (r.get("pipeline_group") or "CUSTOM").upper()
        groups_count[pg] = groups_count.get(pg, 0) + 1
        if r.get("publish_target"):
            reports_count += 1
        if r.get("hist_target"):
            hists_count += 1
    return {
        "rows": rows, "subjects": subs,
        "groups_count": groups_count, "reports_count": reports_count, "hists_count": hists_count,
    }


def warm(state) -> None:
    _cache.get("models", lambda: _load_models(state))


@route("GET", "/transform/models")
def models(ctx):
    if ctx.arg("refresh") == "1":
        clear()
    base = _cache.get("models", lambda: _load_models(ctx.state))
    me_up = ctx.user.upper()
    items = [dict(r, mine=(r.get("created_user") or "").upper() == me_up) for r in base["rows"]]
    return {
        "ok": True, "items": items, "subjects": base["subjects"],
        "groups_count": base["groups_count"], "reports_count": base["reports_count"], "hists_count": base["hists_count"],
        "me": ctx.user, "can_write": ctx.ident.can("model.save_own"),
    }


@route("POST", "/transform/subject", tier="DA")
def set_subject(ctx):
    vc = ctx.arg("view_code").upper()
    code = ctx.arg("subject_code") or None
    with core.ora() as c:
        cur = c.cursor()
        cur.execute("SELECT CREATED_USER FROM DG_SQL_MODEL WHERE UPPER(VIEW_CODE) = :1", [vc])
        r = cur.fetchone()
        if not r:
            raise ApiError(404, "Không có model " + vc)
        if (r[0] or "").upper() != ctx.user.upper() and not ctx.ident.can("model.save_any"):
            raise ApiError(403, "Chỉ người tạo model hoặc DE/ADMIN được đổi chuyên đề.")
        if code:
            cur.execute("SELECT COUNT(*) FROM DATA_DOMAIN_TAXONOMY WHERE HIERARCHY_TYPE = 'DOMAIN' AND HIERARCHY_CODE = :1", [code])
            if not cur.fetchone()[0]:
                raise ApiError(400, "Chuyên đề không tồn tại.")
        cur.execute("UPDATE DG_SQL_MODEL SET SUBJECT_CODE = :1 WHERE UPPER(VIEW_CODE) = :2", [code, vc])
        c.commit()
    info = ctx.state.get_graph().model_info.get(vc)
    if info is not None:
        info["subject_code"] = code or ""
    clear()
    ctx.state.audit(ctx.ident, "transform.subject", view_code=vc, subject=code)
    return {"ok": True}


@route("GET", "/transform/subjects")
def subjects(ctx):
    with core.ora() as c:
        return {"ok": True, "items": _subjects(c.cursor())}
