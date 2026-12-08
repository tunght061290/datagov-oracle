"""DataGov platform API (2026-11-25), served by studio_server under /api/studio/dg/*.

The browser reaches it through Node's authenticated /api/studio proxy (X-Studio-Token -> user + role), like the
transform screen. Reads are done here; changes to governed tables (masking policies, permissions, ...) are sent by the
browser as change requests through the existing Java "proposeRows" operation, so maker/checker still applies.

Modules: sqlws (SQL Workspace), masking, security (sensitive columns, policies, compliance report), access (role x
menu permissions), params (shared @@ variables), lineage (global lineage, impact), harvest (metadata harvest of the
lake), dq (scheduled data-quality runs, blocking gate), scheduler (cron thread for harvest / DQ).
"""
from . import core  # noqa: F401
from . import sqlws, masking, security, access, lineage, harvest, dq, params, transform, scheduler, search, source_sync, parity  # noqa: F401  (register routes)
from .core import ApiError, dispatch  # noqa: F401


def start(state, cron_match) -> None:
    """called once by studio_server.main(): connection pool config + the scheduler thread"""
    core.init(state.cfg)
    scheduler.start(state, cron_match)

    def warm():   # 20261201: warm all slow first-read caches at startup so every screen opens warm
        for name, fn in (
            ("security", lambda: security.lake_universe(state.get_catalog())),
            ("harvest", lambda: harvest._COUNTS.get("c", harvest._counts)),
            ("params", lambda: params._cache.get(getattr(state.get_catalog(), "catalog_hash", "x"), lambda: params._evaluate(state.get_catalog()))),
            ("transform", lambda: transform.warm(state)),
        ):
            try:
                fn()
            except Exception as e:
                core.LOG.warning("warm-up %s failed: %s", name, e)
    import threading
    threading.Thread(target=warm, name="dg-warm", daemon=True).start()
