"""Global lineage (table level) and impact analysis over every active v5 transform model of the platform.

Graph = the studio's UnifiedGraph (DG_SQL_MODEL + SR_ARTIFACT + their source tables, refreshed with the
studio catalog). A node is a model (DM_/RPT_) or a table; an edge goes from a source to the model that reads it.
"""
from __future__ import annotations

from collections import deque

from . import core
from .core import ApiError, route

MAX_NODES = 160


def _node(g, cat, name: str) -> dict:
    info = g.model_info.get(name)
    if info:
        final = name.startswith("RPT_") or bool(info.get("publish_target"))
        return {"id": name, "kind": "report" if final else "model", "label": info.get("description") or "",
                "status": info.get("status") or info.get("last_run_status") or "",
                "scheduled": bool(info.get("schedule_enabled")), "cron": info.get("cron_expr") or "",
                "last_run": info.get("last_run_status") or "", "table": info.get("target_table") or name,
                "pipeline_group": info.get("pipeline_group") or "", "publish_target": info.get("publish_target") or "",
                "updated_by": info.get("updated_user") or "", "updated_at": info.get("updated_at") or "",
                "subject": info.get("subject_code") or ""}
    in_lake = name in cat.sr_tables
    return {"id": name, "kind": "table" if in_lake else "source", "label": "", "status": "", "scheduled": False,
            "table": name, "in_lake": in_lake, "cols": len(cat.sr_columns.get(name, {}))}


def _clean(n: str) -> str:
    return (n or "").strip().upper()


@route("GET", "/lineage/search")
def search(ctx):
    g = ctx.state.get_graph()
    cat = ctx.state.get_catalog()
    q = _clean(ctx.arg("q"))
    if len(q) < 2:
        return {"ok": True, "items": []}
    names = set(g.model_info) | set(g.parents_of) | set(g.children_of)
    hits = sorted((n for n in names if q in n), key=lambda n: (not n.startswith(q), len(n), n))[:30]
    items = []
    for n in hits:
        d = _node(g, cat, n)
        d["up"] = len(g.parents_of.get(n, ()))
        d["down"] = len(g.children_of.get(n, ()))
        items.append(d)
    return {"ok": True, "items": items}


@route("GET", "/lineage/graph")
def graph(ctx):
    g = ctx.state.get_graph()
    cat = ctx.state.get_catalog()
    root = _clean(ctx.arg("node"))
    if not root:
        raise ApiError(400, "Chọn một bảng hoặc model.")
    up, down = ctx.int_arg("up", 2, 0, 8), ctx.int_arg("down", 2, 0, 8)
    ckey = (id(g), root, up, down)

    def build():
        nodes = {root: 0}
        edges = set()
        truncated = False
        for direction, depth_max, nbrs in (("up", up, g.parents_of), ("down", down, g.children_of)):
            dq = deque([(root, 0)])
            seen = {root}
            while dq:
                cur, d = dq.popleft()
                if d >= depth_max:
                    continue
                for nb in sorted(nbrs.get(cur, ())):
                    edges.add((nb, cur) if direction == "up" else (cur, nb))
                    if nb in seen:
                        continue
                    seen.add(nb)
                    if len(nodes) >= MAX_NODES:
                        truncated = True
                        continue
                    nodes.setdefault(nb, -(d + 1) if direction == "up" else d + 1)
                    dq.append((nb, d + 1))
        out_nodes = []
        for n, lvl in nodes.items():
            x = _node(g, cat, n)
            x["level"] = lvl
            x["up"] = len(g.parents_of.get(n, ()))
            x["down"] = len(g.children_of.get(n, ()))
            out_nodes.append(x)
        out_edges = [{"from": a, "to": b} for a, b in edges if a in nodes and b in nodes]
        return {"ok": True, "root": root, "nodes": out_nodes, "edges": out_edges, "truncated": truncated,
                "found": root in g.model_info or root in g.parents_of or root in g.children_of}

    return _graph_cache.get(ckey, build)


@route("GET", "/lineage/impact")
def impact(ctx):
    """everything downstream of a node: what breaks or must be re-run if it changes"""
    g = ctx.state.get_graph()
    cat = ctx.state.get_catalog()
    root = _clean(ctx.arg("node"))
    ckey = (id(g), root)

    def build():
        depth = {root: 0}
        dq = deque([root])
        while dq and len(depth) < 20000:
            cur = dq.popleft()
            for nb in g.children_of.get(cur, ()):
                if nb not in depth:
                    depth[nb] = depth[cur] + 1
                    dq.append(nb)
        items = []
        for n, d in depth.items():
            if n == root:
                continue
            x = _node(g, cat, n)
            x["depth"] = d
            items.append(x)
        items.sort(key=lambda x: (x["depth"], x["id"]))
        by_depth = {}
        for x in items:
            by_depth[x["depth"]] = by_depth.get(x["depth"], 0) + 1
        return {"ok": True, "root": root, "total": len(items), "by_depth": by_depth,
                "reports": sum(1 for x in items if x["kind"] == "report"),
                "scheduled": sum(1 for x in items if x.get("scheduled")),
                "failing": sum(1 for x in items if (x.get("last_run") or "").upper() in ("FAIL", "FAILED", "ERROR")),
                "items": items[:2000]}

    return _impact_cache.get(ckey, build)


# ---------------------------------------------------------------- 20261126: fast cached browse list + column-level lineage
_KIND_ORDER = {"report": 0, "model": 1, "table": 2, "source": 3}
_graph_cache = core.TTL(300, stale=86400 * 30)
_impact_cache = core.TTL(300, stale=86400 * 30)
_cols_cache = core.TTL(3600, stale=86400 * 30)   # 1h fresh + 30d SWR; cleared on model save
_list_idx = {"gid": 0, "rows": [], "counts": {}}


def invalidate(view_code: str = "") -> None:
    """Drop cached lineage entries after a model is saved or changed."""
    _graph_cache.clear()
    _impact_cache.clear()
    _list_idx["gid"] = 0
    if view_code:
        _cols_cache.clear(view_code.strip().upper())
    else:
        _cols_cache.clear()


def _browse_index(g, cat):
    gid = id(g)
    if _list_idx["gid"] == gid and _list_idx["rows"]:
        return _list_idx["rows"], _list_idx["counts"]
    names = set(g.model_info) | set(g.parents_of) | set(g.children_of)
    rows = []
    counts = {}
    for n in names:
        info = g.model_info.get(n)
        k = ("report" if (n.startswith("RPT_") or info.get("publish_target")) else "model") if info \
            else ("table" if n in cat.sr_tables else "source")
        u = len(g.parents_of.get(n, ()))
        d = len(g.children_of.get(n, ()))
        rows.append((n, k, u, d))
        counts[k] = counts.get(k, 0) + 1
    rows.sort(key=lambda x: (-(x[2] + x[3]), x[0]))
    _list_idx["gid"] = gid
    _list_idx["rows"] = rows
    _list_idx["counts"] = counts
    return rows, counts


@route("GET", "/lineage/list")
def browse(ctx):
    """every node of the graph (tables, views, models), filtered, most connected first - the left list of the page"""
    g = ctx.state.get_graph()
    cat = ctx.state.get_catalog()
    q = _clean(ctx.arg("q"))
    kind = ctx.arg("kind")
    size, off = ctx.int_arg("limit", 200, 20, 1000), ctx.int_arg("offset", 0, 0, 10 ** 6)
    all_rows, all_counts = _browse_index(g, cat)
    if not q and not kind:
        return {"ok": True, "total": len(all_rows), "counts": all_counts,
                "items": [{"id": n, "kind": k, "up": u, "down": d} for n, k, u, d in all_rows[off:off + size]]}
    out = [r for r in all_rows if (not kind or r[1] == kind) and (not q or q in r[0])]
    if q:
        out.sort(key=lambda x: (0 if x[0].startswith(q) else 1, -(x[2] + x[3]), x[0]))
    counts = {}
    for _, k, _, _ in out:
        counts[k] = counts.get(k, 0) + 1
    return {"ok": True, "total": len(out), "counts": counts,
            "items": [{"id": n, "kind": k, "up": u, "down": d} for n, k, u, d in out[off:off + size]]}


def _model_sql(name: str) -> str:
    with core.ora() as c:
        cur = c.cursor()
        cur.execute("SELECT SQL_ORACLE FROM DG_SQL_MODEL WHERE UPPER(VIEW_CODE) = :1 AND NVL(IS_ACTIVE, 'Y') = 'Y'", [name])
        r = cur.fetchone()
        return core.lob(r[0]) if (r and r[0]) else ""


@route("GET", "/lineage/columns")
def columns(ctx):
    """column-level lineage of one model / view: single-qualify AST + in-memory schema (0 SR round-trips)"""
    from Ora2SrCompiler.studio_engine import extract_column_lineage_oracle
    from Ora2SrCompiler.cli import sr_connect_ro
    name = _clean(ctx.arg("node"))
    g = ctx.state.get_graph()
    if name not in g.model_info:
        raise ApiError(400, "Nguồn gốc từng cột có cho model / view. " + name + " là bảng: chọn một model dùng nó (phía phải sơ đồ).")

    def load():
        sql = _model_sql(name)
        if not sql.strip():
            raise ApiError(404, "Không lấy được câu SQL của " + name + ".")
        res = extract_column_lineage_oracle(
            sql,
            target_view_code=name,
            sr_conn=None,
            sr_conn_fn=lambda: sr_connect_ro(core._CFG or ctx.state.cfg),
            cat=ctx.state.get_catalog(),
            compact_edges=True,
        )
        res.pop("schema_tables", None)
        return res
    res = _cols_cache.get(name, load)
    return {"ok": True, "node": name, **res}


def warm_top(state, limit: int = 30) -> None:
    """Background startup warm-up: pre-build the 3,000-node browse index and precompute column-level
    lineage for the top most-connected models/reports so first-click column lineage is instant (<20ms)."""
    import logging
    import time as _t
    log = logging.getLogger("dg.lineage")
    try:
        t0 = _t.perf_counter()
        g = state.get_graph()
        cat = state.get_catalog()
        rows, _ = _browse_index(g, cat)
        top_models = [n for n, k, _u, _d in rows if k in ("report", "model")][:limit]
        if not top_models:
            return
        from Ora2SrCompiler.studio_engine import extract_column_lineage_oracle
        sql_by_name = {}
        with core.ora() as c:
            cur = c.cursor()
            binds = {f"v{i}": n for i, n in enumerate(top_models)}
            ph = ",".join(f":{k}" for k in binds)
            cur.execute(
                f"SELECT UPPER(VIEW_CODE), SQL_ORACLE FROM DG_SQL_MODEL "
                f"WHERE UPPER(VIEW_CODE) IN ({ph}) AND NVL(IS_ACTIVE, 'Y') = 'Y'",
                binds,
            )
            for vc, clob in cur.fetchall():
                if vc and clob:
                    sql_by_name[str(vc).upper()] = core.lob(clob)
        warmed = 0
        for name in top_models:
            sql = sql_by_name.get(name) or ""
            if not sql.strip() or _cols_cache.peek(name) is not None:
                continue
            try:
                res = extract_column_lineage_oracle(
                    sql, target_view_code=name, sr_conn=None, sr_conn_fn=None, cat=cat, compact_edges=True
                )
                res.pop("schema_tables", None)
                _cols_cache.put(name, res)
                warmed += 1
            except Exception:
                pass
        log.info("lineage warm_top: %d/%d top models cached in %.1fs", warmed, len(top_models), _t.perf_counter() - t0)
    except Exception as e:
        log.warning("lineage warm_top skipped: %s", e)
