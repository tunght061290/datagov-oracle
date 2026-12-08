"""
fullrun_reset.py - put purposes (and their views) of a fullrun state back to "not done" (2026-11-19).

  python -I fullrun_reset.py <state_dir> [--skipped] [--gen-errors] [--crash] [--purposes-file f] [--execute]

state.json is first rebuilt from events.jsonl (state.json is saved every 25 events, so after a stopped run the
events are ahead of it). Then the selected purposes are removed from "purposes" and their destination views from
"views", so the next `fullrun.py --phases BC,D` regenerates, converts and loads them again. A copy of state.json
is kept as state.json.<timestamp>.bak and a {"purpose": p, "reset": ...} event is appended for each purpose.

  --skipped      gen = SKIPPED_ORPHAN_LOCK
  --gen-errors   at least one destination view ended ERROR (CREATE VIEW failed)
  --crash        gen = CRASH
"""
from __future__ import annotations

import argparse
import collections
import datetime as dt
import json
import shutil
import sys
from pathlib import Path


def replay(state_dir: Path) -> dict:
    data = json.loads((state_dir / "state.json").read_text(encoding="utf-8"))
    purposes, views = {}, {}
    for line in open(state_dir / "events.jsonl", encoding="utf-8"):
        e = json.loads(line)
        e.pop("ts", None)
        if "purpose" in e:
            p = e.pop("purpose")
            if e.get("reset"):
                purposes.pop(p, None)
            else:
                purposes.setdefault(p, {}).update(e)
        elif "view" in e:
            v = e.pop("view")
            if e.get("reset"):
                views.pop(v, None)
            else:
                views.setdefault(v, {}).update(e)
    data["purposes"], data["views"] = purposes, views
    return data


def main() -> int:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser()
    ap.add_argument("state_dir")
    ap.add_argument("--skipped", action="store_true")
    ap.add_argument("--gen-errors", action="store_true")
    ap.add_argument("--crash", action="store_true")
    ap.add_argument("--purposes-file")
    ap.add_argument("--execute", action="store_true")
    a = ap.parse_args()
    d = Path(a.state_dir)
    data = replay(d)
    P, V = data["purposes"], data["views"]
    pick = {}
    for p, s in P.items():
        if a.skipped and s.get("gen") == "SKIPPED_ORPHAN_LOCK":
            pick[p] = "SKIPPED_ORPHAN_LOCK"
        elif a.crash and s.get("gen") == "CRASH":
            pick[p] = "CRASH"
        elif a.gen_errors and any(st != "CREATED" for st, _ in (s.get("views") or {}).values()):
            pick[p] = "GEN_ERROR"
    if a.purposes_file:
        for ln in Path(a.purposes_file).read_text(encoding="utf-8-sig").splitlines():
            if ln.strip() in P:
                pick.setdefault(ln.strip(), "LISTED")
    views = set()
    for p in pick:
        views |= {(v or "").strip().upper() for v in (P[p].get("views") or {})}
    # a SKIPPED purpose was never generated, so its destination views come from the calcmap
    if any(r == "SKIPPED_ORPHAN_LOCK" for r in pick.values()):
        from Ora2SrCompiler.cli import Config, ora_connect
        conn = ora_connect(Config())
        cur = conn.cursor()
        sk = [p for p, r in pick.items() if r == "SKIPPED_ORPHAN_LOCK"]
        for i in range(0, len(sk), 500):
            part = sk[i:i + 500]
            cur.execute("SELECT DISTINCT UPPER(TRIM(DESTINATION_VIEW)) FROM PARATB_ENGINE_CALCMAP001 WHERE PURPOSE_CODE IN (" +
                        ",".join(f":{j + 1}" for j in range(len(part))) + ") AND DESTINATION_VIEW IS NOT NULL", part)
            views |= {r[0] for r in cur.fetchall()}
        conn.close()
    views &= set(V)
    print(f"replayed: {len(P)} purposes, {len(V)} views")
    print(f"reset: {len(pick)} purposes {dict(collections.Counter(pick.values()))}, {len(views)} views "
          f"{dict(collections.Counter((V[v].get('convert'), V[v].get('load')) for v in views))}")
    if not a.execute:
        print("(dry-run)")
        return 0
    stamp = dt.datetime.now().strftime("%Y%m%d_%H%M%S")
    shutil.copy2(d / "state.json", d / f"state.json.{stamp}.bak")
    for p in pick:
        P.pop(p, None)
    for v in views:
        V.pop(v, None)
    tmp = d / "state.tmp"
    tmp.write_text(json.dumps(data, ensure_ascii=False, default=str), encoding="utf-8")
    tmp.replace(d / "state.json")
    ts = dt.datetime.now().isoformat(timespec="seconds")
    with open(d / "events.jsonl", "a", encoding="utf-8") as f:
        for p, why in pick.items():
            f.write(json.dumps({"purpose": p, "reset": why, "ts": ts}, ensure_ascii=False) + "\n")
        for v in sorted(views):
            f.write(json.dumps({"view": v, "reset": "PURPOSE_RESET", "ts": ts}, ensure_ascii=False) + "\n")
    print(f"written; backup state.json.{stamp}.bak")
    return 0


if __name__ == "__main__":
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    sys.exit(main())
