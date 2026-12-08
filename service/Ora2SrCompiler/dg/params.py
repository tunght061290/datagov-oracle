"""Shared @@ variables: the value each one has right now on the lake (evaluated), for the "Tham số dùng chung" page.
The definitions and edits stay where they are (PARTB_STATIC_ALLCODES / _PRO through proposals; the studio catalog)."""
from __future__ import annotations

import datetime as dt
import re

from . import core
from .core import route

_cache = core.TTL(300, stale=86400 * 30)
_NAME = re.compile(r"^@@([A-Za-z0-9_]+)@@$")


def _cell(v):
    if isinstance(v, (dt.datetime, dt.date)):
        return v.isoformat(sep=" ") if isinstance(v, dt.datetime) else v.isoformat()
    return v if v is None or isinstance(v, (int, float, str)) else str(v)


def _evaluate(cat) -> dict:
    """value of every variable right now: use StarRocks-evaluated values from load_dynamic_vars directly,
    evaluating any remaining expressions on StarRocks first, then Oracle FROM DUAL."""
    out, sr_e, ora_e = {}, [], []
    for tok, info in cat.dynamic_vars.items():
        m = _NAME.match(tok)
        name = m.group(1).upper() if m else tok.upper()
        info = info if isinstance(info, dict) else {"value": info, "kind": "LITERAL"}
        kind = (info.get("kind") or "").upper()
        val = info.get("value")
        sr_expr = info.get("sr_expr") or val
        pre_now = info.get("now")
        out[name] = {"kind": kind, "expr": sr_expr, "problem": info.get("problem"), "now": pre_now}
        if pre_now is not None or not val:
            continue
        if kind in ("LAKE_LITERAL", "LITERAL"):
            out[name]["now"] = str(val).strip("'")
        elif kind in ("LAKE_EXPR", "STARROCKS_VERIFIED", "STARROCKS_EVAL"):
            sr_e.append((name, str(sr_expr)))
        else:
            ora_e.append((name, str(val)))
    _batch(sr_e, out, lambda: core.sr(), "SET time_zone = '+07:00'", "SELECT {cols}", "SELECT ({e})", "`v{k}`")
    _batch(ora_e, out, lambda: core.ora(30000), None, "SELECT {cols} FROM DUAL", "SELECT ({e}) FROM DUAL", "v{k}")
    return out


def _batch(exprs, out, connect, init, many, one, alias):
    if not exprs:
        return
    with connect() as conn:
        cur = conn.cursor()
        if init:
            cur.execute(init)
        for i in range(0, len(exprs), 40):
            part = exprs[i:i + 40]
            try:
                cur.execute(many.format(cols=", ".join(f"({e}) AS " + alias.format(k=k) for k, (_, e) in enumerate(part))))
                row = cur.fetchone()
                for k, (n, _) in enumerate(part):
                    out[n]["now"] = _cell(row[k])
            except Exception:
                for n, e in part:
                    try:
                        cur.execute(one.format(e=e))
                        out[n]["now"] = _cell(cur.fetchone()[0])
                    except Exception as ex:
                        out[n]["problem"] = out[n]["problem"] or ("Không tính được: " + str(ex).splitlines()[0][:200])
        cur.close()


@route("GET", "/params/eval")
def evaluate(ctx):
    cat = ctx.state.get_catalog()
    vals = _cache.get(getattr(cat, "catalog_hash", "x"), lambda: _evaluate(cat))
    return {"ok": True, "at": core.jsonable(dt.datetime.now()), "items": vals}
