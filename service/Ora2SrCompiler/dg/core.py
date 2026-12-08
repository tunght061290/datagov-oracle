"""Shared plumbing of the DataGov platform API (/api/studio/dg/*): routes, connections, identity, small caches."""
from __future__ import annotations

import atexit
import datetime as dt
import logging
import threading
import time
from contextlib import contextmanager
from typing import Any, Callable, Dict, Optional, Tuple

import oracledb

from Ora2SrCompiler.cli import Config, sr_connect_ro
from Ora2SrCompiler.studio_auth import TIER_ORDER

LOG = logging.getLogger("dg")
ADMIN_ROLES = {"ADMIN", "VNPT_ADMIN", "SYSTEMOWNER"}
STEWARD_ROLES = {"VNPT_STEWARD", "STEWARD_ADMIN"}


class ApiError(Exception):
    def __init__(self, code: int, message: str):
        super().__init__(message)
        self.code = code
        self.message = message


class Ctx:
    """one request: who asks, what they sent, and the studio state (catalog, graph, config)"""

    def __init__(self, ident, state, qs: Dict[str, list], body: dict):
        self.ident = ident
        self.state = state
        self.qs = qs or {}
        self.body = body or {}

    @property
    def user(self) -> str:
        return self.ident.user

    @property
    def role(self) -> str:
        return (self.ident.role or "").upper()

    @property
    def admin(self) -> bool:
        return self.ident.tier in ("ADMIN", "SERVICE") or self.role in ADMIN_ROLES

    @property
    def steward(self) -> bool:
        if self.admin:
            return True
        try:   # 20261126: STEWARD feature of the role (DG_ROLE_ACCESS), default VNPT_STEWARD / STEWARD_ADMIN
            from .access import effective
            return bool(effective(self.role)["steward"])
        except Exception:
            return self.role in STEWARD_ROLES

    def arg(self, name: str, default: str = "", maxlen: int = 400) -> str:
        if name in self.body:
            v = self.body.get(name)
        else:
            v = (self.qs.get(name) or [default])[0]
        return ("" if v is None else str(v)).strip()[:maxlen]

    def int_arg(self, name: str, default: int, lo: int, hi: int) -> int:
        try:
            v = int(self.arg(name, str(default)))
        except ValueError:
            v = default
        return max(lo, min(hi, v))

    def need_admin(self, what: str = "thực hiện thao tác này") -> None:
        if not self.admin:
            raise ApiError(403, f"Chỉ quản trị hệ thống (ADMIN) được {what}.")

    def need_steward(self, what: str = "thực hiện thao tác này") -> None:
        if not self.steward:
            raise ApiError(403, f"Chỉ quản trị viên hoặc người quản lý dữ liệu (steward) được {what}.")


# ---------------------------------------------------------------- routes
ROUTES: Dict[Tuple[str, str], Tuple[str, Callable[[Ctx], Any]]] = {}
PREFIX = "/api/studio/dg"


def route(method: str, path: str, tier: str = "VIEWER"):
    def deco(fn):
        ROUTES[(method, PREFIX + path)] = (tier, fn)
        return fn
    return deco


def dispatch(method: str, path: str, ident, state, qs: dict, body: dict) -> Any:
    entry = ROUTES.get((method, path))
    if entry is None:
        raise ApiError(404, f"Không có API {path}")
    tier, fn = entry
    if TIER_ORDER.get(ident.tier, -1) < TIER_ORDER.get(tier, 0):
        raise ApiError(403, f"Vai trò {ident.role or '?'} ({ident.tier}) không dùng được chức năng này (cần {tier}).")
    # 20261126: menus switched off for the role on the Roles page are closed on the server too
    mod = next((m for pre, m in MODULE_OF.items() if path.startswith(PREFIX + pre)), None)
    if mod and ident.tier not in ("ADMIN", "SERVICE"):
        try:
            from .access import effective
            allowed = effective(ident.role)["modules"].get(mod, True)
        except Exception:
            allowed = True
        if not allowed:
            raise ApiError(403, f"Vai trò {ident.role or '?'} không được dùng mục này (Quản trị hệ thống > Vai trò & phân quyền).")
    return fn(Ctx(ident, state, qs, body))


MODULE_OF = {"/sqlws/": "sqlws", "/lineage/": "lineage", "/security/": "security", "/harvest/": "explore", "/dq/": "quality",
             "/params/": "vars", "/transform/": "studio"}


# ---------------------------------------------------------------- connections
_POOL: Optional[oracledb.ConnectionPool] = None
_POOL_LOCK = threading.Lock()
_CFG: Optional[Config] = None


def init(cfg: Config) -> None:
    global _CFG
    _CFG = cfg


def close_pool() -> None:
    global _POOL
    with _POOL_LOCK:
        p, _POOL = _POOL, None
    if p is not None:
        try:
            p.close(force=True)
        except Exception:
            pass


atexit.register(close_pool)


def _pool() -> oracledb.ConnectionPool:
    global _POOL
    with _POOL_LOCK:
        if _POOL is None:
            dsn = (_CFG or Config()).get("oracle", "dsn", required=True)
            user, rest = dsn.split("/", 1)
            password, cs = rest.rsplit("@", 1)
            _POOL = oracledb.create_pool(user=user, password=password, dsn=cs, min=1, max=6, increment=1,
                                         getmode=oracledb.POOL_GETMODE_TIMEDWAIT, wait_timeout=20000)
        return _POOL


@contextmanager
def ora(timeout_ms: int = 60000):
    conn = _pool().acquire()
    conn.call_timeout = timeout_ms
    try:
        yield conn
    finally:
        try:
            conn.rollback()
        except Exception:
            pass
        _pool().release(conn)


@contextmanager
def sr(db: Optional[str] = None):
    conn = sr_connect_ro(_CFG or Config(), db)
    try:
        yield conn
    finally:
        conn.close()


def lob(v) -> str:
    if v is None:
        return ""
    return v.read() if hasattr(v, "read") else str(v)


def jsonable(v):
    if v is None or isinstance(v, (int, float, bool, str)):
        return v
    if isinstance(v, (dt.datetime, dt.date)):
        return v.isoformat(sep=" ", timespec="seconds") if isinstance(v, dt.datetime) else v.isoformat()
    if hasattr(v, "read"):
        return v.read()
    return str(v)


def fetch(cur, sql: str, params=None, limit: Optional[int] = None) -> list:
    cur.execute(sql, params or [])
    names = [d[0].lower() for d in cur.description]
    out = []
    for row in cur:
        out.append({n: jsonable(v) for n, v in zip(names, row)})
        if limit and len(out) >= limit:
            break
    return out


def notify(conn, *, user: Optional[str] = None, role: Optional[str] = None, kind: str, title: str, body: str = "",
           link_kind: str = "", link_id: str = "", actor: str = "SYSTEM") -> None:
    """in-app notification (DG_NOTIFICATION, read by the bell); e-mail / Teams stay with the Java Notifier"""
    try:
        cur = conn.cursor()
        cur.execute("INSERT INTO DG_NOTIFICATION (RECIPIENT_USER, RECIPIENT_ROLE, KIND, TITLE, BODY, LINK_KIND, LINK_ID, ACTOR)"
                    " VALUES (:1, :2, :3, :4, :5, :6, :7, :8)",
                    [user, role, kind[:30], title[:400], body[:2000], link_kind[:30], link_id[:200], actor[:100]])
        conn.commit()
    except Exception as e:  # a notification must never break the job that sends it
        LOG.warning("notification not written: %s", e)


# ---------------------------------------------------------------- tiny TTL cache
class TTL:
    """Values kept `seconds`. 20261126: stale > 0 = past that, for `stale` more seconds the old value is still returned
    at once while one background thread reloads it (pages never wait for a reload); a key missing altogether is loaded
    by one caller while the others wait for it (no duplicate multi-second loads). clear() wins over a reload in flight.
    Leave stale at 0 for anything a permission or a masking decision depends on."""

    def __init__(self, seconds: float, stale: float = 0):
        self.seconds = seconds
        self.stale = stale
        self._v: Dict[Any, Tuple[float, Any]] = {}
        self._lock = threading.Lock()
        self._keylocks: Dict[Any, threading.Lock] = {}
        self._loading: set = set()
        self._gen = 0

    def get(self, key, loader: Callable[[], Any]):
        now = time.time()
        with self._lock:
            hit = self._v.get(key)
            if hit and now - hit[0] < self.seconds:
                return hit[1]
            if hit and self.stale and now - hit[0] < self.seconds + self.stale:
                if key not in self._loading:
                    self._loading.add(key)
                    threading.Thread(target=self._reload, args=(key, loader, self._gen), daemon=True,
                                     name="ttl-reload").start()
                return hit[1]
            kl = self._keylocks.setdefault(key, threading.Lock())
            gen = self._gen
        with kl:
            with self._lock:
                hit = self._v.get(key)
                if hit and time.time() - hit[0] < self.seconds:
                    return hit[1]
            val = loader()
            with self._lock:
                if gen == self._gen:
                    self._v[key] = (time.time(), val)
            return val

    def _reload(self, key, loader, gen) -> None:
        try:
            t = time.time()
            val = loader()
            with self._lock:
                if gen == self._gen:
                    self._v[key] = (t, val)
        except Exception as e:  # keep the old value; the next request after expiry tries again
            LOG.warning("cache reload failed: %s", e)
        finally:
            with self._lock:
                self._loading.discard(key)

    def peek(self, key, default=None):
        with self._lock:
            hit = self._v.get(key)
            return hit[1] if hit and time.time() - hit[0] < self.seconds else default

    def put(self, key, val) -> None:
        with self._lock:
            self._v[key] = (time.time(), val)

    def clear(self, key=None) -> None:
        with self._lock:
            if key is None:
                self._v.clear()
                self._gen += 1
            else:
                self._v.pop(key, None)
