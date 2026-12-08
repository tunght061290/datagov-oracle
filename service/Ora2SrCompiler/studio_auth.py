"""
studio_auth.py - Who may do what in SQL Studio (2026-11-19).

Trust chain
  browser --(X-Studio-Token, issued over the authenticated Socket.IO session)--> Node index.js /api/studio proxy
  Node resolves token -> user (Redis studio_tkt:<token>) -> role (Redis GlobalUser~<user>.Role), drops every
  identity header the browser sent and forwards X-Studio-User / X-Studio-Role / X-Studio-Internal-Key.
  studio_server.py (127.0.0.1 only) accepts a request only with the shared internal key, so the identity headers
  can come from Node or from the Java bridge (role SERVICE) and nobody else.

Tiers (lowest -> highest): VIEWER < DA < DE < ADMIN; SERVICE is the Java bridge (machine principal).
The role -> tier map below is the default; [studio_roles] in ora2sr.ini overrides it per tier.
"""
from __future__ import annotations

import hmac
import os
import re
import secrets
from dataclasses import dataclass, field
from pathlib import Path
from typing import Dict, FrozenSet, Iterable, Optional

HERE = Path(__file__).resolve().parent

TIER_ORDER = {"NONE": -1, "VIEWER": 0, "DA": 1, "DE": 2, "ADMIN": 3, "SERVICE": 4}

# Role codes in SECTB_ROLE_DEF (VWSEC_ONLYROLE_USER) -> Studio tier. Unlisted roles get default_tier.
DEFAULT_ROLE_TIERS: Dict[str, Iterable[str]] = {
    "ADMIN": ("ADMIN", "VNPT_ADMIN", "SYSTEMOWNER"),
    # No dedicated Data Engineer role exists yet: VNPT_DE / DE are reserved for it.
    "DE": ("VNPT_DE", "DE", "VNPT_EXTRACTOR", "VNPT_IT_JOB", "VNPT_PARAM_ADMIN"),
    "DA": ("VNPT_DA", "DA", "VNPT_DA_PARAM", "VNPT_PARAM", "VNPT_LEAD", "VNPT_USE_EDITOR", "VNPT_STEWARD",
           "STEWARD_ADMIN", "VNPT_CREATE_VIEW", "VNPT_IT", "ADMIN_BI"),
    "VIEWER": ("VNPT_VIEWER", "VNPT_VIEWER_BGD", "VNPT_READ", "RBVIEWER", "RBADMIN"),
}
DEFAULT_TIER = "VIEWER"

# Capability -> minimum tier.
CAPABILITIES: Dict[str, str] = {
    "studio.read": "VIEWER",       # models, catalog, variables, DAG, analyze, format, compile-validate, lineage, job history
    "calcmap.read": "VIEWER",
    "studio.preview": "DA",        # run the SELECT on StarRocks and see real rows (LIMIT <= 1000)
    "studio.sandbox_db": "DA",     # compile / preview against a sandbox SR database
    "calcmap.validate": "DA",      # parse Excel, dry-run validation, generate SQL in memory
    "model.save_own": "DA",        # save a model the user created that is not in production
    "model.save_any": "DE",        # save any model: production, someone else's, or a CalcMap view switched to SQL
    "calcmap.write": "ADMIN",      # legacy CalcMap table write restricted to ADMIN only
    "job.run": "DE",               # load a view / a DAG of named views into StarRocks
    "job.schedule": "DE",          # cron schedule of a model
    "job.vars": "DE",              # freeze variable snapshot, transform-sql (writes SR logs)
    "admin.cache": "DE",           # reload catalog + graph (about 2 minutes of Oracle/SR load)
    "job.run_all": "ADMIN",        # DAG without a view/purpose filter = the whole warehouse
    "service.override": "SERVICE",  # run-view-pv with caller SQL / table name, synchronous runs
}

_USER_RE = re.compile(r"[^A-Za-z0-9_.@\-]")


@dataclass(frozen=True)
class Identity:
    user: str
    role: str
    tier: str
    caps: FrozenSet[str] = field(default_factory=frozenset)

    def can(self, cap: str) -> bool:
        return cap in self.caps

    @property
    def rank(self) -> int:
        return TIER_ORDER.get(self.tier, -1)

    def as_dict(self) -> dict:
        return {"user": self.user, "role": self.role, "tier": self.tier, "capabilities": sorted(self.caps)}


def caps_for_tier(tier: str) -> FrozenSet[str]:
    rank = TIER_ORDER.get(tier, -1)
    if rank < 0:
        return frozenset()
    return frozenset(c for c, need in CAPABILITIES.items() if rank >= TIER_ORDER[need])


class RoleMap:
    def __init__(self, cfg=None):
        self.role_to_tier: Dict[str, str] = {}
        tiers = {t: list(v) for t, v in DEFAULT_ROLE_TIERS.items()}
        default_tier = DEFAULT_TIER
        if cfg is not None:
            for t in ("ADMIN", "DE", "DA", "VIEWER"):
                raw = cfg.get("studio_roles", t.lower())
                if raw is not None:
                    tiers[t] = [x for x in re.split(r"[,\s]+", raw) if x]
            dt_raw = (cfg.get("studio_roles", "default_tier") or "").strip().upper()
            if dt_raw in TIER_ORDER and dt_raw != "SERVICE":
                default_tier = dt_raw
        # Lower tiers first so that a role listed twice ends up with the higher tier.
        for t in ("VIEWER", "DA", "DE", "ADMIN"):
            for r in tiers.get(t, []):
                self.role_to_tier[r.strip().upper()] = t
        self.default_tier = default_tier

    def tier_of(self, role: str) -> str:
        return self.role_to_tier.get((role or "").strip().upper(), self.default_tier)


def clean_user(raw: Optional[str]) -> str:
    return _USER_RE.sub("", (raw or "").strip())[:128]


def key_file_path(cfg=None) -> Path:
    p = None
    if cfg is not None:
        p = cfg.get("studio", "internal_key_file")
    return Path(p) if p else HERE / ".studio_internal_key"


def load_or_create_internal_key(cfg=None) -> str:
    """Shared secret between Node / Java and studio_server.py. Created on first start (git-ignored file)."""
    env = os.environ.get("ORA2SR_STUDIO_INTERNAL_KEY")
    if env and len(env.strip()) >= 32:
        return env.strip()
    path = key_file_path(cfg)
    try:
        val = path.read_text(encoding="utf-8").strip()
        if len(val) >= 32:
            return val
    except OSError:
        pass
    val = secrets.token_hex(32)
    path.write_text(val, encoding="utf-8")
    return val


def key_matches(expected: str, presented: Optional[str]) -> bool:
    if not expected or not presented:
        return False
    return hmac.compare_digest(expected.encode("utf-8"), presented.strip().encode("utf-8"))


TIER_OVERRIDE = None   # set by dg.access: role -> tier from DG_ROLE_ACCESS (or None)


def resolve_identity(headers, role_map: RoleMap) -> Optional[Identity]:
    """Identity from the headers Node / Java set (call only after key_matches)."""
    user = clean_user(headers.get("X-Studio-User"))
    role = (headers.get("X-Studio-Role") or "").strip().upper()[:64]
    if not user:
        return None
    tier = "SERVICE" if role == "SERVICE" else role_map.tier_of(role)
    # 20261126: tier chosen on the Roles page (DG_ROLE_ACCESS, see dg/access.py); never lowers an ADMIN-tier role
    if TIER_OVERRIDE is not None and tier not in ("SERVICE", "ADMIN"):
        try:
            t = TIER_OVERRIDE(role)
            if t in TIER_ORDER and t != "SERVICE":
                tier = t
        except Exception:
            pass
    return Identity(user=user, role=role, tier=tier, caps=caps_for_tier(tier))


# Route -> capability needed to call it at all (finer checks live in the handlers).
GET_ROUTES = {
    "/api/studio/me": "studio.read",
    "/api/studio/health": "studio.read",
    "/api/studio/models": "studio.read",
    "/api/studio/catalog/tables": "studio.read",
    "/api/studio/catalog/columns": "studio.read",
    "/api/studio/variables": "studio.read",
    "/api/studio/dag": "studio.read",
    "/api/studio/calcmap/template-xlsx": "calcmap.read",
    "/api/studio/jobs/history": "studio.read",
    "/api/studio/monitor/overview": "studio.read",
    "/api/studio/monitor/runs": "studio.read",
}
GET_PREFIX_ROUTES = (
    ("/api/studio/monitor/model/", "studio.read"),
    ("/api/studio/models/", "studio.read"),
    ("/api/studio/calcmap/", "calcmap.read"),
    ("/api/studio/jobs/status/", "studio.read"),
)
POST_ROUTES = {
    "/api/studio/analyze": "studio.read",
    "/api/studio/format": "studio.read",
    "/api/studio/compile-validate": "studio.read",
    "/api/studio/lineage": "studio.read",
    "/api/studio/preview": "studio.preview",
    "/api/studio/save": "model.save_own",
    "/api/studio/variables": "model.save_own",
    "/api/studio/variables/preview": "model.save_own",
    "/api/studio/calcmap/parse-excel": "calcmap.validate",
    "/api/studio/calcmap/save": "calcmap.validate",   # dry_run=false additionally needs calcmap.write
    "/api/studio/calcmap/generate-sql": "calcmap.validate",
    "/api/studio/jobs/freeze-vars": "job.vars",
    "/api/studio/jobs/transform-sql": "job.vars",
    "/api/studio/jobs/run-view-pv": "job.run",
    "/api/studio/jobs/daily-dag": "job.run",
    "/api/studio/jobs/schedule": "job.schedule",
    "/api/studio/refresh-cache": "admin.cache",
}


def required_cap(method: str, path: str) -> Optional[str]:
    # 20261125: DataGov platform API (package dg): each route declares its own minimum tier / role check
    if path.startswith("/api/studio/dg/") and method in ("GET", "POST"):
        return "studio.read"
    if method == "GET":
        if path in GET_ROUTES:
            return GET_ROUTES[path]
        for prefix, cap in GET_PREFIX_ROUTES:
            if path.startswith(prefix):
                return cap
        return None
    if method == "POST":
        return POST_ROUTES.get(path)
    return None


_CRON_FIELD_RE = re.compile(r"^(\*|\*/\d{1,2}|\d{1,2}(-\d{1,2})?)(,(\*|\*/\d{1,2}|\d{1,2}(-\d{1,2})?))*$")
_CRON_RANGES = ((0, 59), (0, 23), (1, 31), (1, 12), (0, 7))


def validate_cron(expr: str) -> Optional[str]:
    """None when expr is a 5-field cron the studio poller understands, else a message."""
    parts = (expr or "").split()
    if len(parts) != 5:
        return "Biểu thức cron phải có đúng 5 trường: phút giờ ngày tháng thứ"
    for f, (lo, hi) in zip(parts, _CRON_RANGES):
        if not _CRON_FIELD_RE.match(f):
            return f"Trường cron '{f}' không hợp lệ (hỗ trợ *, N, */N, a-b, a,b)"
        for n in re.findall(r"\d+", f.replace("*/", "")):
            if not lo <= int(n) <= hi:
                return f"Giá trị {n} ngoài khoảng {lo}-{hi} trong trường '{f}'"
        if f.startswith("*/") and int(f[2:]) == 0:
            return "Bước */0 không hợp lệ"
    return None
