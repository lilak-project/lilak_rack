"""agents backend — the Claude sessions on this Mac, one record each.

Started from scripts/new-rack-service.mjs, then given POST /api/report — so do
NOT re-run the generator with --sync (it would rewrite this file); change the
keys here by hand.

The report comes from Claude Code hooks (hook/claude_report.py) through the
portal proxy, carrying `Authorization: Bearer <report.key>`. The key is made here
on first start (0600, in this project's data folder) and is the only gate: a
report is never a person, so it is not a portal token. What is kept is short by
construction — a title, the state, one last line — never a transcript.
"""
import copy
import hmac
import os
import re
import secrets
import threading
import time
from datetime import datetime, timezone
from pathlib import Path

from fastapi import Body, Depends, FastAPI, Header, HTTPException

from rackstore.store import Document, mount_spa
from lilak_portal_auth import identity, is_manager, signed_in  # after rackstore: it puts the package on the path

import apps as applog          # not `apps`: that is the /api/apps route below
import scan

DATA = Path(os.environ.get("AGENTS_DATA_DIR", "./data"))
PROJECT = os.environ.get("PORTAL_PROJECT", "")
DIST = Path(os.environ.get("AGENTS_DIST_DIR", "./dist"))

# No history: every row is rebuilt from the transcripts, and per-row copies grew ~36k files a day.
DOC = Document(DATA / "data.json", keys=("sessions", "settings"))
# Outside the project folder (sync and export move only that), and a dot name besides.
KEY_FILE = Path(os.environ.get("AGENTS_KEY_FILE", (DATA.parent.parent if PROJECT else DATA) / ".report.key"))

app = FastAPI(title="agents")


def _manager_only(me: dict = Depends(identity)) -> dict:
    """Every session's cwd, questions and `reply` (which the coordinator carries to a
    session that can run a shell) are a manager's only: the store's signed_in routes
    are made manager routes for this one app."""
    signed_in(me)
    if not is_manager(me):
        raise HTTPException(403, "관리자만 볼 수 있습니다.")
    return me


app.dependency_overrides[signed_in] = _manager_only
DOC.mount(app, project=PROJECT)


def report_key() -> str:
    """The shared secret the hooks send; made once, readable by this user only."""
    if not KEY_FILE.exists():
        KEY_FILE.parent.mkdir(parents=True, exist_ok=True)
        KEY_FILE.write_text(secrets.token_urlsafe(32))
        KEY_FILE.chmod(0o600)
    return KEY_FILE.read_text().strip()


report_key()

# What a hook event says about the session. Notification is "waiting" unless it is a
# permission prompt; Stop leaves it to the user ("waiting").
STATE = {"SessionStart": "waiting", "UserPromptSubmit": "working", "Stop": "waiting",
         "SessionEnd": "ended"}
# Only these may be set by a report; the rest of a record (tags, note) is the user's.
FIELDS = {"title": 80, "cwd": 300, "branch": 120, "last": 200,
          "project": 80, "phase": 40, "doing": 200, "asks": 1200, "options": 400, "review": 600}
SECRETISH = re.compile(r"(lpm_[\w-]{8,}|sk-[\w-]{8,}|gh[pousr]_\w{8,}|[A-Za-z0-9_\-]{40,})")
MAX_ROWS = 200
FORGET_DAYS = 3


def _clip(v, n: int) -> str:
    s = " ".join(str(v or "").split())          # one line
    s = SECRETISH.sub("…", s)                   # nothing that looks like a key
    return s[:n]


def state_of(event: str, body: dict) -> str:
    if event == "Notification":
        kind = str(body.get("notification_type") or "")
        msg = str(body.get("message") or "")
        return "permission" if kind == "permission_prompt" or "permission" in msg.lower() else "waiting"
    return STATE.get(event, "")


def _prune(rows: list, now: datetime) -> list:
    """Ended or quiet for FORGET_DAYS goes; past MAX_ROWS the oldest go."""
    keep = []
    for r in rows:
        try:
            at = datetime.fromisoformat(str(r.get("at")).replace("Z", "+00:00"))
        except ValueError:
            at = now
        if (now - at).days >= FORGET_DAYS and r.get("state") in ("ended", "waiting", "idle", None):
            continue
        keep.append(r)
    keep.sort(key=lambda r: str(r.get("at") or ""), reverse=True)
    return keep[:MAX_ROWS]


@app.post("/api/report")
def report(body: dict = Body(...), authorization: str = Header(default="")) -> dict:
    """One hook event (or a session's own status) folded into its record."""
    _key_ok(authorization)
    sid = str(body.get("session_id") or "")
    if not re.fullmatch(r"[\w-]{8,80}", sid):
        raise HTTPException(400, "session_id가 필요합니다.")
    now = datetime.now(timezone.utc)
    stamp = now.isoformat(timespec="seconds").replace("+00:00", "Z")
    with DOC.lock:
        cur = DOC.read()
        new = copy.deepcopy(cur)
        rows = list(new.get("sessions") or [])
        rec = next((r for r in rows if r.get("id") == sid), None)
        if rec is None:
            rec = {"id": sid, "sid": sid, "createdAt": stamp}
            rows.insert(0, rec)
        st = state_of(str(body.get("hook_event_name") or ""), body)
        if st:
            rec["state"] = st
        for k, n in FIELDS.items():
            if k in body and body[k] is not None:
                rec[k] = _clip(body[k], n)
        if st == "working":                     # a new prompt: the last answer is old news
            rec.pop("review", None)
        rec["at"] = rec["updatedAt"] = rec["hookAt"] = stamp
        new["sessions"] = _prune(rows, now)
        DOC.write(new, "hook", replaces=cur)
    return {"ok": True, "state": rec.get("state")}


def _key_ok(authorization: str) -> None:
    given = authorization.removeprefix("Bearer ").strip()
    if not given or not hmac.compare_digest(given, report_key()):
        raise HTTPException(403, "보고 키가 맞지 않습니다.")


# ── replies written here, carried to the session by the coordinating session ──
# The user writes an answer in a record's `reply`. The coordinating Claude session,
# when the user tells it to, reads GET /api/outbox and sends each with its own
# session messaging, then POST /api/outbox/done. Such a message reaches the session
# as another session's words: it answers questions, it is never an approval (an
# approval is given in the app — `link` opens the session there).
@app.get("/api/outbox")
def outbox(authorization: str = Header(default="")) -> dict:
    _key_ok(authorization)
    rows = [r for r in DOC.read().get("sessions") or []
            if str(r.get("reply") or "").strip() and r.get("replySent") != r.get("reply")]
    return {"replies": [{"sid": r["id"], "app": r.get("app", ""), "title": r.get("title", ""),
                         "reply": r["reply"], "asks": r.get("asks", ""), "at": r.get("updatedAt", "")}
                        for r in rows]}


@app.get("/api/sids")
def sids(authorization: str = Header(default="")) -> dict:
    """Which sessions the board holds — for the coordinating session to add app ids and links."""
    _key_ok(authorization)
    return {"sessions": [{"sid": r["id"], "title": r.get("title", ""), "cwd": r.get("cwd", ""),
                          "at": r.get("at", ""), "app": r.get("app", "")}
                         for r in DOC.read().get("sessions") or []]}


@app.post("/api/outbox/done")
def outbox_done(body: dict = Body(...), authorization: str = Header(default="")) -> dict:
    _key_ok(authorization)
    sid, ok = str(body.get("sid") or ""), bool(body.get("ok", True))
    stamp = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    with DOC.lock:
        cur = DOC.read()
        new = copy.deepcopy(cur)
        rec = next((r for r in new.get("sessions") or [] if r.get("id") == sid), None)
        if rec is None:
            raise HTTPException(404, "그 세션이 없습니다.")
        if ok:
            rec["replySent"], rec["sentAt"] = rec.get("reply", ""), stamp
        else:
            rec["sendError"] = stamp
        DOC.write(new, "coordinator", replaces=cur)
    return {"ok": True}


@app.post("/api/apps")
def apps(body: dict = Body(...), authorization: str = Header(default="")) -> dict:
    """[{sid, app, link}] from the coordinating session (list_sessions/get_session): which app
    session a transcript is, and the link that opens it in the Claude app."""
    _key_ok(authorization)
    given = {str(x.get("sid")): x for x in body.get("apps") or [] if isinstance(x, dict) and x.get("sid")}
    n = 0
    with DOC.lock:
        cur = DOC.read()
        new = copy.deepcopy(cur)
        for r in new.get("sessions") or []:
            x = given.get(r.get("id"))
            if x:
                r["app"] = _clip(x.get("app"), 80)
                link = str(x.get("link") or "")
                r["link"] = link[:300] if re.match(r"^(claude|https)://", link) else ""
                n += 1
        if n:
            DOC.write(new, "coordinator", replaces=cur)
    return {"ok": True, "matched": n}


# ── reading the transcripts (no hooks needed) ────────────────────────────────
# Claude Code keeps every session's transcript under ~/.claude/projects. That is a
# folder outside the portal's, so the portal's manager approves it first (the inbox's
# "outside path"); until then nothing is read. Every SCAN_SEC the extracts (scan.py)
# are folded into the records: a question or a result that CHANGED is unseen again,
# and `since` is when the current one first appeared — what waits longest comes first.
TRANSCRIPTS = Path(os.environ.get("AGENTS_TRANSCRIPTS", Path.home() / ".claude" / "projects"))
SCAN_SEC = 60
WHY = "Claude 세션 상태판: 세션마다 묻는 질문·진행·검토할 것을 대화 기록 끝에서 짧게 뽑음"


def fold(found: list, now: datetime = None) -> int:
    """Lay scan results over the records; returns how many changed."""
    now = now or datetime.now(timezone.utc)
    stamp = now.isoformat(timespec="seconds").replace("+00:00", "Z")
    changed = 0
    with DOC.lock:
        cur = DOC.read()
        new = copy.deepcopy(cur)
        rows = list(new.get("sessions") or [])
        by = {r.get("id"): r for r in rows}
        for s in found:
            rec = by.get(s["sid"])
            if rec is None:
                rec = {"id": s["sid"], "sid": s["sid"], "createdAt": stamp}
                rows.insert(0, rec)
                by[s["sid"]] = rec
            before = dict(rec)
            for k in ("title", "cwd", "last", "at", "asks", "options", "review"):
                if s.get(k) or k in ("asks", "options", "review"):
                    rec[k] = s.get(k) or ""
            if str(rec.get("hookAt") or "") < s["at"]:      # a hook that spoke later knows better
                rec["state"] = s["state"]
            wants = rec.get("asks") or rec.get("review")
            if (rec.get("asks"), rec.get("review")) != (before.get("asks"), before.get("review")):
                rec["seen"] = False
                rec["since"] = s["at"] if wants else ""
            if rec != before:
                rec["updatedAt"] = stamp
                changed += 1
        if changed:
            new["sessions"] = _prune(rows, now)
            DOC.write(new, "scan", replaces=cur)
    return changed


# ── what the Claude app knows (apps.py) ──────────────────────────────────────
# The app's own end-of-turn summary (blocked / review_ready), who started whom and who
# messaged whom. Its folder is outside the portal's too, approved apart.
APPS_DIR = Path(os.environ.get("AGENTS_APPS", applog.ROOT))
APPS_WHY = "Claude 세션 상태판: 앱이 세션마다 남긴 상태 요약·시작한 세션·메시지 상대만 읽음"
APP_FIELDS = ("app", "link", "parent", "talks", "cat", "detail", "needs")


def fold_apps(found: list, now: datetime = None) -> int:
    """Lay the app's records over the rows (met by transcript id; a session the scan has not
    seen gets its own row). What it needs from the person, changed, is unseen again."""
    now = now or datetime.now(timezone.utc)
    stamp = now.isoformat(timespec="seconds").replace("+00:00", "Z")
    changed = 0
    with DOC.lock:
        cur = DOC.read()
        new = copy.deepcopy(cur)
        rows = list(new.get("sessions") or [])
        by = {r.get("id"): r for r in rows}
        for a in found:
            rec = next((by[s] for s in a["sids"] if s in by), None)
            if rec is None:
                if not a["sids"]:
                    continue
                rec = {"id": a["sids"][0], "sid": a["sids"][0], "createdAt": stamp, "state": "idle"}
                rows.insert(0, rec)
                by[rec["id"]] = rec
            before = dict(rec)
            for k in APP_FIELDS:
                rec[k] = a[k]
            if a["title"]:
                rec["title"] = a["title"]               # the name the person sees in the app
            if a["cwd"] and not rec.get("cwd"):
                rec["cwd"] = a["cwd"]
            if a["at"] > str(rec.get("at") or ""):
                rec["at"] = a["at"]
            if (rec.get("cat"), rec.get("needs")) != (before.get("cat"), before.get("needs")) and (a["needs"] or a["cat"] in ("blocked", "review_ready")):
                rec["seen"] = False
                rec["since"] = rec.get("since") or a["at"]
            if rec != before:
                rec["updatedAt"] = stamp
                changed += 1
        if changed:
            new["sessions"] = _prune(rows, now)
            DOC.write(new, "apps", replaces=cur)
    return changed


def _scan_loop() -> None:
    from lilak_portal_auth import reach
    while True:
        try:
            if TRANSCRIPTS.is_dir() and reach(TRANSCRIPTS, WHY):
                fold(scan.scan(TRANSCRIPTS))
            if APPS_DIR.is_dir() and reach(APPS_DIR, APPS_WHY):
                fold_apps(applog.read(APPS_DIR, scan.clip))
        except Exception as e:                       # noqa: BLE001 — try again next round
            print(f"[agents] scan failed: {e}", flush=True)
        time.sleep(SCAN_SEC)


if os.environ.get("AGENTS_SCAN", "1") == "1" and PROJECT:
    threading.Thread(target=_scan_loop, daemon=True, name="agents-scan").start()


# Must stay last: the catch-all would shadow /api/*.
mount_spa(app, DIST, name="agents")
