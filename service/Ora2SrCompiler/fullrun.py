"""
fullrun.py - regenerate, convert and load EVERY destination view of PARATB_ENGINE_CALCMAP001 (2026-11-19).

  python -I fullrun.py --state <dir> [--gen-workers 4] [--workers 6] [--phases A,BC,D] [--max-height N] [--views-file f]

Phases (each resumable from <dir>/state.json + events.jsonl):
  A   TBENGEN names for every purpose (PARGENTB_TABLE_LISTDYN001), one thread, before anything runs in parallel
  BC  height by height (children before parents):
        B  Python view generator, mode v3, purposes of one height in parallel; TBENGEN placeholders are rebuilt once
           per run; purposes whose objects are pinned by orphaned sessions are skipped (SKIPPED_ORPHAN_LOCK)
        C  convert-view (compile + G1 + G2 -> SR_ARTIFACT + TBL_CONVERTED_SS001) then load into StarRocks
           (executor.py = StateInsertData), views of one height in parallel; writes serialised under CONVERT_SS
      Interleaving keeps the gap between "view regenerated" and "view converted again" to minutes.
      CALCMAP_GEN / VIEW_CREATE leases are held (and refreshed) all along, so the PL/SQL generator cannot interleave.
  D   retry, one thread and with no concurrent DDL, of the views that did not end VERIFIED + loaded
  (B and C also exist as separate phases.)
UI lineage tree jobs (PR_INSERT_LISTTREE_VIEW_ONE, ~70 s each) are not queued by the bulk run.
"""
from __future__ import annotations

import argparse
import collections
import contextlib
import datetime as dt
import json
import sys
import threading
import time
import traceback
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from typing import Dict, List, Optional

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.stdout.reconfigure(encoding="utf-8")

from Ora2SrCompiler.catalog import normalize_type_family  # noqa: E402
from Ora2SrCompiler.cli import Config, _convert_one, load_catalog, ora_connect, sr_connect  # noqa: E402
from Ora2SrCompiler.convert import (CalcmapGraph, acquire_lock, apply_tbengen, load_listdyn, norm,  # noqa: E402
                                    plan_tbengen, release_lock)
from Ora2SrCompiler.executor import load_view, session_init_sql  # noqa: E402
from Ora2SrCompiler.placeholder_guard import DEFAULT_BACKUP, load_backup, repair as repair_placeholders  # noqa: E402
from Ora2SrCompiler.viewcreate import PlaceholderCache, gen_purpose  # noqa: E402
from Ora2SrCompiler.viewgen import GenData  # noqa: E402


class State:
    def __init__(self, folder: Path):
        self.folder = folder
        folder.mkdir(parents=True, exist_ok=True)
        self.path = folder / "state.json"
        self.lock = threading.Lock()
        self.data = json.loads(self.path.read_text(encoding="utf-8")) if self.path.exists() else {"views": {}, "purposes": {}, "phases": {}}
        self.events = open(folder / "events.jsonl", "a", encoding="utf-8")
        self._dirty = 0

    def view(self, vc: str) -> dict:
        return self.data["views"].setdefault(vc, {})

    def set_view(self, vc: str, **kw) -> None:
        with self.lock:
            self.view(vc).update(kw)
            self._event({"view": vc, **kw})

    def set_purpose(self, p: str, **kw) -> None:
        with self.lock:
            self.data["purposes"].setdefault(p, {}).update(kw)
            self._event({"purpose": p, **kw})

    def _event(self, d: dict) -> None:
        d["ts"] = dt.datetime.now().isoformat(timespec="seconds")
        self.events.write(json.dumps(d, ensure_ascii=False, default=str) + "\n")
        self.events.flush()
        self._dirty += 1
        if self._dirty >= 25:
            self.save()

    def save(self) -> None:
        tmp = self.path.with_suffix(".tmp")
        tmp.write_text(json.dumps(self.data, ensure_ascii=False, default=str), encoding="utf-8")
        for attempt in range(10):   # a reader holding state.json open (Windows) makes the replace fail for a moment
            try:
                tmp.replace(self.path)
                break
            except PermissionError:
                if attempt == 9:
                    return          # events.jsonl has everything; the next save writes state.json
                time.sleep(0.5)
        self._dirty = 0


class Lease:
    """Holds ENGINE_RUN_LOCK rows on a dedicated session and refreshes them (PL/SQL acquirers expire leases after 120 min)."""

    def __init__(self, cfg: Config, names: List[str]):
        self.cfg, self.names = cfg, names
        self.conn = ora_connect(cfg)
        self.stop = threading.Event()
        for n in names:
            acquire_lock(self.conn, 600, name=n)
        self.t = threading.Thread(target=self._refresh, daemon=True)
        self.t.start()

    def _refresh(self):
        while not self.stop.wait(900):
            for n in self.names:
                try:
                    acquire_lock(self.conn, 60, name=n)
                except Exception:  # noqa: BLE001
                    pass

    def close(self):
        self.stop.set()
        for n in self.names:
            release_lock(self.conn, n)
        self.conn.close()


class FullRun:
    def __init__(self, cfg: Config, state: State, gen_workers: int, workers: int, max_height: Optional[int],
                 only: Optional[List[str]], load_timeout: int, placeholder_backup: Optional[str] = DEFAULT_BACKUP):
        self.cfg, self.st = cfg, state
        self.placeholder_backup = load_backup(placeholder_backup) if placeholder_backup and Path(placeholder_backup).exists() else None
        self.gen_workers, self.workers = gen_workers, workers
        self.load_timeout = load_timeout
        self.init_sql = session_init_sql()
        conn = ora_connect(cfg)
        self.graph = CalcmapGraph.load(conn.cursor())
        conn.close()
        views = sorted(self.graph.rows_by_dest)
        if only:
            keep = {norm(v) for v in only}
            views = [v for v in views if v in keep]
        self.views = [v for v in views if max_height is None or self.graph.height(v) <= max_height]
        self.height = {v: self.graph.height(v) for v in self.views}
        # raw purpose codes per (normalised) view, as gen_purpose wants them
        self.purposes_of = {v: sorted({r.purpose_code for r in self.graph.rows_by_dest[v] if r.purpose_code}) for v in self.views}
        self.convert_lock = threading.Lock()
        self.convert_lease_conn = None
        self.mode = "v3"

    # -- phase A ------------------------------------------------------------------------------------------------------
    def phase_a(self):
        conn = ora_connect(self.cfg)
        cur = conn.cursor()
        acquire_lock(conn, 600)  # CONVERT_SS: PR_ENGINE_MAPTABLEDYN001_PARAM writes the same rows
        n = 0
        try:
            for p in sorted({p for v in self.views for p in self.purposes_of[v]}):
                names = set()
                for r in self.graph.rows_by_purpose.get(p, []):
                    names.update(x for x in (r.table_from, r.table_to, r.dest) if x)
                allocs = plan_tbengen(self.graph, p, load_listdyn(cur, names))
                if allocs:
                    apply_tbengen(cur, allocs)
                    conn.commit()
                    n += len(allocs)
        finally:
            release_lock(conn)
            conn.close()
        self.st.data["phases"]["A"] = {"done": True, "allocated": n}
        self.st.save()
        print(f"[A] TBENGEN names allocated: {n}")

    # -- phase B ------------------------------------------------------------------------------------------------------
    def orphan_pinned(self) -> set:
        """Objects held in the library cache by orphaned sessions: Python clients of this host whose OS process is
        gone while the server session still runs (killed G1 parses of 2026-11-18). DDL on these objects, or on what
        they reference, waits until the session dies, so such purposes are skipped and listed."""
        import socket
        import subprocess
        alive = set()
        for line in subprocess.run(["tasklist", "/FO", "CSV", "/NH"], capture_output=True, text=True).stdout.splitlines():
            parts = [x.strip('"') for x in line.split('","')]
            if len(parts) > 1:
                alive.add(parts[1])
        host = socket.gethostname().upper()
        conn = ora_connect(self.cfg)
        try:
            cur = conn.cursor()
            cur.execute("SELECT SID, PROCESS, MACHINE FROM V$SESSION WHERE USERNAME = USER AND PROGRAM LIKE '%python%' "
                        "AND STATUS = 'ACTIVE' AND SID <> SYS_CONTEXT('USERENV', 'SID')")
            sids = [sid for sid, proc, mach in cur.fetchall()
                    if (mach or "").upper().endswith(host) and (proc or "").split(":")[0] not in alive]
            pinned = set()
            for sid in sids:
                cur.execute("SELECT OBJECT FROM V$ACCESS WHERE SID = :1 AND OWNER = USER", [sid])
                pinned |= {r[0] for r in cur.fetchall()}
            self.st.data["phases"]["orphans"] = {"sids": sids, "pinned_objects": len(pinned)}
            return pinned
        finally:
            conn.close()

    # -- generation (phase B) -----------------------------------------------------------------------------------------
    def _gen_setup(self):
        self.cache = PlaceholderCache()
        self.gen_tls = threading.local()
        self.pinned = self.orphan_pinned()
        conn = ora_connect(self.cfg)
        cur = conn.cursor()
        cur.execute("SELECT UPPER(TRIM(ENGINE_TABLE_NAME)), NAME_TABLE FROM PARGENTB_TABLE_LISTDYN001 WHERE NAME_TABLE IS NOT NULL")
        self.tbengen = {}
        for e, n in cur.fetchall():
            self.tbengen.setdefault(e, n)
        conn.close()
        print(f"[B] orphaned sessions pin {len(self.pinned)} objects; purposes touching them are skipped", flush=True)

    def _touches_pinned(self, p: str) -> List[str]:
        """Only objects the run DDLs count: the view, its own placeholder and its child views' placeholders.
        Base tables a view merely reads need a shared lock, which a pinning session does not block."""
        hit = []
        for r in self.graph.rows_by_purpose.get(p, []):
            objs = {r.dest, self.tbengen.get(r.dest)} | {self.tbengen.get(c) for c in self.graph.children(r.dest) if self.graph.is_view(c)}
            hit += [o for o in objs if o and o in self.pinned]
        return sorted(set(hit))

    def _gen_one(self, p: str) -> List[str]:
        blocked = self._touches_pinned(p)
        if blocked:
            self.st.set_purpose(p, gen="SKIPPED_ORPHAN_LOCK", gen_error="; ".join(blocked[:5]))
            return []
        tls = self.gen_tls
        if not hasattr(tls, "conn"):
            tls.conn = ora_connect(self.cfg)
            tls.conn.call_timeout = 120000
            tls.data = GenData(tls.conn.cursor())
            tls.data.load_globals()
        t0 = time.time()
        try:
            res = gen_purpose(tls.conn, p, mode=self.mode, execute=True, data=tls.data, placeholders=self.cache)
            for v in res.views:  # the next heights read the new columns of these views
                tls.data.columns.pop(v.view_code, None)
            self.st.set_purpose(p, gen=res.status, gen_error=res.error, sec=round(time.time() - t0, 1), mode=self.mode,
                                views={v.view_code: (v.status, v.error) for v in res.views})
            return [v.view_code for v in res.views if v.status == "CREATED"]
        except Exception as e:  # noqa: BLE001
            with contextlib.suppress(Exception):
                tls.conn.close()
            del tls.conn
            self.st.set_purpose(p, gen="CRASH", gen_error=f"{type(e).__name__}: {str(e)[:500]}")
            return []

    def _gen_height(self, h: int, purposes: List[str]) -> List[str]:
        todo = [p for p in sorted(purposes) if self.st.data["purposes"].get(p, {}).get("gen") is None]
        t0 = time.time()
        created: List[str] = []
        with ThreadPoolExecutor(self.gen_workers) as ex:
            for views in ex.map(self._gen_one, todo):
                created += views
        self.st.save()
        c = collections.Counter(self.st.data["purposes"].get(p, {}).get("gen") for p in purposes)
        print(f"[B] height {h}: {len(todo)} purposes in {time.time() - t0:.0f}s {dict(c)}", flush=True)
        return created

    def _guard_placeholders(self, h: int) -> None:
        """Every placeholder that existed before the run must still exist after a height (see placeholder_guard.py)."""
        if not self.placeholder_backup:
            return
        conn = ora_connect(self.cfg)
        conn.call_timeout = 300000
        try:
            res = repair_placeholders(conn, self.placeholder_backup, True, log=lambda s: None)
        except Exception as e:  # noqa: BLE001
            res = {"error": str(e)[:300]}
        finally:
            conn.close()
        if res.get("missing") or res.get("temps_dropped") or res.get("failed") or res.get("error"):
            print(f"[B] height {h}: placeholder guard {res}", flush=True)
            self.st._event({"placeholder_guard": h, **res})

    def _purposes_by_height(self) -> Dict[int, List[str]]:
        by_h, seen = collections.defaultdict(list), set()
        for v in sorted(self.views, key=lambda x: self.height[x]):
            for p in self.purposes_of[v]:
                if p not in seen:
                    seen.add(p)
                    by_h[self.height[v]].append(p)
        return by_h

    def phase_b(self):
        self._gen_setup()
        lease = Lease(self.cfg, ["CALCMAP_GEN", "VIEW_CREATE"])
        try:
            for h, ps in sorted(self._purposes_by_height().items()):
                self._gen_height(h, ps)
                self._guard_placeholders(h)
        finally:
            lease.close()
        self.st.data["phases"]["B"] = {"done": True}
        self.st.save()

    # -- convert + load (phase C / D) ---------------------------------------------------------------------------------
    @contextlib.contextmanager
    def _critical(self):
        with self.convert_lock:
            acquire_lock(self.convert_lease_conn, 600)
            try:
                yield
            finally:
                release_lock(self.convert_lease_conn)

    def _refresh_sr_columns(self, tables: List[str]) -> None:
        if not tables:
            return
        conn = sr_connect(self.cfg)
        try:
            cur = conn.cursor()
            for i in range(0, len(tables), 500):
                chunk = tables[i:i + 500]
                cur.execute("SELECT TABLE_NAME, COLUMN_NAME, DATA_TYPE, COLUMN_TYPE FROM information_schema.columns "
                            "WHERE TABLE_SCHEMA = %s AND TABLE_NAME IN (" + ",".join(["%s"] * len(chunk)) + ") ORDER BY TABLE_NAME, ORDINAL_POSITION",
                            [self.cfg.sr_db] + chunk)
                fresh: Dict[str, dict] = {}
                for t, c, dtype, ctype in cur.fetchall():
                    fresh.setdefault(t.upper(), {})[c.upper()] = {"data_type": dtype, "column_type": ctype, "family": normalize_type_family(dtype)}
                    self.cat.sr_tables[t.upper()] = t
                self.cat.sr_columns.update(fresh)
        finally:
            conn.close()

    def _refresh_ora_columns(self, views: List[str]) -> None:
        """Same structure as catalog.load_catalog: regenerated views may have other columns now."""
        if not views:
            return
        conn = ora_connect(self.cfg)
        try:
            cur = conn.cursor()
            for i in range(0, len(views), 900):
                chunk = views[i:i + 900]
                binds = ",".join(f":{k + 1}" for k in range(len(chunk)))
                cur.execute(f"SELECT TABLE_NAME, COLUMN_NAME, DATA_TYPE, DATA_PRECISION, DATA_SCALE, CHAR_USED, CHAR_LENGTH, DATA_LENGTH, COLUMN_ID "
                            f"FROM USER_TAB_COLUMNS WHERE TABLE_NAME IN ({binds}) ORDER BY TABLE_NAME, COLUMN_ID", chunk)
                cols: Dict[str, dict] = {}
                order: Dict[str, list] = {}
                for tname, cname, dtype, prec, scale, cused, clen, dlen, cid in cur.fetchall():
                    ut, uc = tname.upper(), cname.upper()
                    cols.setdefault(ut, {})[uc] = {"data_type": dtype, "family": normalize_type_family(dtype), "precision": prec,
                                                   "scale": scale, "char_used": cused, "char_length": clen, "data_length": dlen, "col_id": cid}
                    order.setdefault(ut, []).append(uc)
                self.cat.ora_columns.update(cols)
                self.cat.ora_col_order.update(order)
                cur.execute(f"SELECT OBJECT_NAME, STATUS FROM USER_OBJECTS WHERE OBJECT_TYPE = 'VIEW' AND OBJECT_NAME IN ({binds})", chunk)
                for n, s in cur.fetchall():
                    self.cat.ora_view_status[n.upper()] = s
        finally:
            conn.close()

    def _conv_setup(self):
        boot = ora_connect(self.cfg)
        boot.call_timeout = 600000   # the whole column catalog (USER_TAB_COLUMNS) can take longer than the 8 s default
        sr0 = sr_connect(self.cfg)
        self.cat = load_catalog(self.cfg, boot, sr0, no_cache=True)
        boot.close()
        sr0.close()
        self.convert_lease_conn = ora_connect(self.cfg)
        self.conv_tls = threading.local()
        self.conv_args = argparse.Namespace(execute=True, cutover=True, no_ui_tree=True, skip_compile=False, any_status=False, force=False)

    def _conns(self):
        tls = self.conv_tls
        if not hasattr(tls, "ora"):
            tls.ora = ora_connect(self.cfg)
            tls.sr = sr_connect(self.cfg)
        else:
            try:
                tls.sr.ping(reconnect=True)
            except Exception:  # noqa: BLE001
                tls.sr = sr_connect(self.cfg)
            if not tls.ora.is_healthy():
                tls.ora = ora_connect(self.cfg)
        return tls.ora, tls.sr

    def _conv_one(self, vc: str) -> Optional[str]:
        ora, sr = self._conns()
        t0 = time.time()
        try:
            res = _convert_one(self.conv_args, ora, sr, self.cat, self.graph, vc, critical=self._critical)
            self.st.set_view(vc, convert=res.status, reason=res.reason_code, detail=(res.reason_detail or "")[:300],
                             artifact_ver=res.artifact_ver, conv_sec=round(time.time() - t0, 1), height=self.height[vc])
        except Exception as e:  # noqa: BLE001
            self.st.set_view(vc, convert="CRASH", reason=type(e).__name__, detail=str(e)[:300], height=self.height[vc])
            with contextlib.suppress(Exception):
                ora.rollback()
        purpose = (self.purposes_of.get(vc) or [None])[0]
        lr = load_view(ora, sr, self.cfg.sr_db, vc, purpose, self.init_sql, self.load_timeout)
        self.st.set_view(vc, load=lr.status, rows=lr.rows, load_sec=lr.seconds, load_error=lr.error, table=lr.table)
        return lr.table if lr.status == "SUCCESS" else None

    def _conv_height(self, h: int, views: List[str], retry: bool) -> None:
        def wanted(vc: str) -> bool:
            s = self.st.data["views"].get(vc, {})
            if not retry:
                return "load" not in s
            return s.get("load") != "SUCCESS" or s.get("convert") not in ("VERIFIED",)

        todo = [v for v in sorted(views) if wanted(v)]
        if not todo:
            return
        t0 = time.time()
        loaded = []
        with ThreadPoolExecutor(1 if retry else self.workers) as ex:
            for fut in as_completed([ex.submit(self._conv_one, v) for v in todo]):
                try:
                    t = fut.result()
                    if t:
                        loaded.append(t)
                except Exception:  # noqa: BLE001
                    traceback.print_exc()
        self._refresh_sr_columns(loaded)
        self.st.save()
        c = collections.Counter((self.st.data["views"][v].get("convert"), self.st.data["views"][v].get("load"))
                                for v in views if v in self.st.data["views"])
        print(f"[{'D' if retry else 'C'}] height {h}: {len(todo)} views in {time.time() - t0:.0f}s {dict(c)}", flush=True)

    def _views_by_height(self) -> Dict[int, List[str]]:
        by_h = collections.defaultdict(list)
        for v in self.views:
            by_h[self.height[v]].append(v)
        return by_h

    def phase_c(self, retry: bool = False):
        self._conv_setup()
        try:
            for h, vs in sorted(self._views_by_height().items()):
                self._conv_height(h, vs, retry)
        finally:
            self.convert_lease_conn.close()
        self.st.data["phases"]["D" if retry else "C"] = {"done": True}
        self.st.save()

    def phase_bc(self):
        """B and C interleaved height by height: a regenerated view loses its TBL_CONVERTED_SS001 row (as with the
        PL/SQL) and gets it back minutes later, instead of after the whole generation phase."""
        self._gen_setup()
        self._conv_setup()
        lease = Lease(self.cfg, ["CALCMAP_GEN", "VIEW_CREATE"])
        ph, vh = self._purposes_by_height(), self._views_by_height()
        try:
            for h in sorted(set(ph) | set(vh)):
                created = self._gen_height(h, ph.get(h, []))
                self._guard_placeholders(h)
                self._refresh_ora_columns(created)
                self._conv_height(h, vh.get(h, []), retry=False)
        finally:
            lease.close()
            self.convert_lease_conn.close()
        self.st.data["phases"]["BC"] = {"done": True}
        self.st.save()
    def summary(self) -> dict:
        vs = self.st.data["views"]
        out = {
            "views": len(self.views),
            "purpose_gen": dict(collections.Counter(p.get("gen") for p in self.st.data["purposes"].values())),
            "convert": dict(collections.Counter(vs.get(v, {}).get("convert") for v in self.views)),
            "load": dict(collections.Counter(vs.get(v, {}).get("load") for v in self.views)),
            "convert_reasons": dict(collections.Counter((vs.get(v, {}).get("reason") or "").split(":")[0]
                                                        for v in self.views if vs.get(v, {}).get("convert") != "VERIFIED").most_common(25)),
            "load_errors": dict(collections.Counter((vs.get(v, {}).get("load_error") or "")[:70]
                                                    for v in self.views if vs.get(v, {}).get("load") not in ("SUCCESS", None)).most_common(15)),
        }
        (self.st.folder / "summary.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
        return out


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--state", required=True)
    ap.add_argument("--phases", default="A,BC,D", help="comma list of A, B, C, BC (B and C interleaved by height), D")
    ap.add_argument("--gen-workers", type=int, default=3)
    ap.add_argument("--workers", type=int, default=6)
    ap.add_argument("--max-height", type=int, default=None)
    ap.add_argument("--views-file", default=None)
    ap.add_argument("--load-timeout", type=int, default=3600)
    ap.add_argument("--placeholder-backup", default=DEFAULT_BACKUP, help="TBENGEN_PLACEHOLDER_COLUMNS.jsonl.gz; empty = no guard")
    args = ap.parse_args()
    only = None
    if args.views_file:
        only = [ln.strip() for ln in Path(args.views_file).read_text(encoding="utf-8-sig").splitlines() if ln.strip()]
    cfg = Config()
    st = State(Path(args.state))
    run = FullRun(cfg, st, args.gen_workers, args.workers, args.max_height, only, args.load_timeout, args.placeholder_backup or None)
    print(f"plan: {len(run.views)} views, heights 1..{max(run.height.values()) if run.height else 0}", flush=True)
    t0 = time.time()
    phases = [x.strip().upper() for x in args.phases.split(",") if x.strip()]
    for ph in phases:
        if ph == "A":
            run.phase_a()
        elif ph == "B":
            run.phase_b()
        elif ph == "C":
            run.phase_c()
        elif ph == "BC":
            run.phase_bc()
        elif ph == "D":
            run.phase_c(retry=True)
        else:
            raise SystemExit(f"unknown phase {ph}")
    st.save()
    print(json.dumps(run.summary(), ensure_ascii=False, indent=1))
    print(f"total {time.time() - t0:.0f}s")
    return 0


if __name__ == "__main__":
    sys.exit(main())
