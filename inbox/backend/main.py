"""inbox backend — the candidates waiting for a person's yes, one shared
document per portal project (a share set has its own: manage's, research's).

Something automatic proposes; a person decides. The Claude mail task drops
one file per candidate into `<project data>/inbox-drop/`:
    {id, createdAt, target: "note"|"activity", fields: {...},
     source: {from, subject, date, threadId, attachments: [names], text}, remark}
and every minute (and at start) they are taken in as records of the `inbox`
list — flat, so the kit's table and editor read them as any record: the
fields beside `target`, `status` (waiting | approved | checked | discarded),
`from`, `date`, `subject`, `remark` (the file goes to `inbox-drop/imported/`).
Besides yes and no a reviewer may hold one with a comment (status `held`, like a
pull request's "request changes"): it stays here, its sender (`sender`: the account
and the token it came through, stamped by POST /api/propose) reads the comments
(GET /api/mine) and resubmits it changed (POST /api/inbox/{id}/resubmit), which puts
it back to waiting. `comments` is [{by, via, at, text}] on the record.
The portal's MCP posts its proposals (a note, an activity, a job) straight in
as records. The page approves one by making it in the service it belongs to
and saving the record with `status`, `decidedAt` and `made` ({svc, proj, id}).
A discard is dropped after DISCARD_KEEP_DAYS. The list is kept undecided first,
then newest mail.

The mail's text stays in the imported file, out of the document every page load
carries; a page asks for it (GET /api/inbox/{id}/mail).

What shows the inbox elsewhere (the portal's Home and account menu) knows no
candidate's fields: GET /api/pending gives each waiting one as a card (approve.py),
GET /api/inbox/{id} what opening it shows, and POST /api/inbox/{id}/decide takes
the decision — making the record is done here, for the person deciding. Each
share set has an inbox project of its own, open to whoever is in the set
(the portal's permissions.follows_its_set).

A manager may write `feedback` on a candidate: how such a mail should have been
handled. Once decided it goes, with the candidate as it stood, onto
`inbox-feedback.jsonl`, which outlives the discards; the mail task learns from it.

Until 2026-11 this lived in project_manager; migrate.py moves a project's.
"""
import copy
import json
import os
import re
import shutil
import threading
import time
import uuid
from datetime import datetime, timedelta
from pathlib import Path

from fastapi import Body, Depends, FastAPI, HTTPException, Request
from lilak_portal_auth import signed_in

import approve as ap
import gcalheld

from rackstore.lang import mount_lang
from rackstore.store import Document, mount_spa

DATA = Path(os.environ.get("INBOX_DATA_DIR", "./data"))
PROJECT = os.environ.get("PORTAL_PROJECT", "")
DIST = Path(os.environ.get("INBOX_DIST_DIR", "./dist"))
DROP = DATA / "inbox-drop"
FEEDBACK = DATA / "inbox-feedback.jsonl"
DISCARD_KEEP_DAYS = 10

DOC = Document(DATA / "data.json", keys=("inbox", "settings",), keep_days=30)

async def _who(request: Request) -> None:
    """Whose request this is, for approve.home (async: set where the endpoint's thread copies it from)."""
    ap.AUTH.set(request.headers.get("authorization", ""))


app = FastAPI(title="inbox", dependencies=[Depends(_who)])
mount_lang(app)                    # gcalheld's words, in the page's language
DOC.mount(app, project=PROJECT)


def _flat(c: dict) -> dict:
    """A candidate as the file has it → a record: its fields beside its target
    (a note's tags as `noteTags`), its mail's sender, date and subject as
    `from`, `date`, `subject`."""
    if "fields" not in c and "source" not in c:
        return c
    out = {k: v for k, v in c.items() if k not in ("fields", "source")}
    for k, v in (c.get("fields") or {}).items():
        out["noteTags" if k == "tags" else k] = " ".join(v) if isinstance(v, list) else v
    src = c.get("source") or {}
    out.update({k: src.get(k) or "" for k in ("from", "date", "subject", "threadId")})
    out["attachments"] = [str(a) for a in src.get("attachments") or []]
    out.setdefault("status", "waiting")
    return out


def _order(inbox: list) -> list:
    """What is still to be decided first; within that and the rest, the newest
    mail first (no mail date: the day it came in)."""
    def when(c: dict) -> tuple:
        return (str(c.get("date") or c.get("createdAt") or "")[:10], str(c.get("createdAt") or ""), str(c.get("id")))
    rank = {"waiting": 0, "held": 1}
    return sorted(sorted(inbox, key=when, reverse=True), key=lambda c: rank.get(c.get("status", "waiting"), 2))


def _log_feedback(inbox: list) -> None:
    """Each decided candidate's feedback onto the log, once per wording."""
    worded = [c for c in inbox if str(c.get("feedback") or "").strip() and c.get("status", "waiting") != "waiting"]
    if not worded:
        return
    lines = FEEDBACK.read_text(encoding="utf-8").splitlines() if FEEDBACK.exists() else []
    logged = {(o.get("id"), o.get("feedback")) for o in map(json.loads, lines)}
    new = [c for c in worded if (c.get("id"), c.get("feedback")) not in logged]
    if new:
        FEEDBACK.parent.mkdir(parents=True, exist_ok=True)
        with FEEDBACK.open("a", encoding="utf-8") as f:
            for c in new:
                f.write(json.dumps(c, ensure_ascii=False) + "\n")


def _aliases() -> dict:
    """{old token name: its name now}: the portal renamed every token mcp-… (2026-12-11), and
    candidates sent before carry the old name in sender.via."""
    try:
        d = json.loads((Path(os.environ.get("PORTAL_DATA_ROOT", "")) / "_portal" / "senders.json").read_text("utf-8"))
        a = d.get("aliases") or {}
        return a if isinstance(a, dict) else {}
    except (OSError, ValueError, AttributeError):
        return {}


def _senders() -> set:
    """The token names registered (approved) as senders, from the portal's senders.json."""
    try:
        d = json.loads((Path(os.environ.get("PORTAL_DATA_ROOT", "")) / "_portal" / "senders.json").read_text("utf-8"))
        return {str(r.get("token")) for r in (d.get("senders") or {}).values() if r.get("status") == "approved" and r.get("token")}
    except (OSError, ValueError, AttributeError):
        return set()


def _dropped_sender(c: dict, known: set) -> dict:
    """A dropped candidate's `sender` kept only when it names a registered sender's token (`via`),
    so its comments reach that token (GET /api/mine, resubmit). Anything else is dropped."""
    s = c.get("sender")
    via = str(s.get("via") or "") if isinstance(s, dict) else ""
    if via and (via in known or _aliases().get(via) in known):      # a task still on its old token name
        return {**c, "sender": {"user": str(s.get("user") or ""), "via": str(s["via"])}, "round": c.get("round") or 0}
    return {k: v for k, v in c.items() if k != "sender"}


def tick() -> bool:
    """Take in what was dropped, flatten what came in before, drop old
    discards, keep the order. True when the document changed."""
    cutoff = (datetime.now().astimezone() - timedelta(days=DISCARD_KEEP_DAYS)).isoformat(timespec="seconds")
    files = sorted(DROP.glob("*.json")) if DROP.is_dir() else []
    known = _senders() if files else set()
    with DOC.lock:
        cur = DOC.read()
        inbox = [_flat(c) for c in copy.deepcopy(cur.get("inbox") or [])]   # never edit cur in place
        have = {str(c.get("id")) for c in inbox}
        for f in files:
            try:
                c = json.loads(f.read_text(encoding="utf-8"))
            except Exception:
                continue                   # half-written: the next tick takes it
            if isinstance(c, dict) and re.fullmatch(r"[A-Za-z0-9_-]{1,80}", str(c.get("id") or "")) \
                    and c.get("target") in ("note", "activity") and str(c["id"]) not in have:
                inbox.append(_flat(_dropped_sender(c, known)))
                have.add(str(c["id"]))
            (DROP / "imported").mkdir(parents=True, exist_ok=True)
            shutil.move(str(f), str(DROP / "imported" / f.name))
        _log_feedback(inbox)
        inbox = _order([c for c in inbox if not (c.get("status") == "discarded" and str(c.get("decidedAt") or "") < cutoff)])
        if inbox == (cur.get("inbox") or []):
            return False
        DOC.write({**cur, "inbox": inbox}, "inbox", replaces=cur)
        return True


def _ticker() -> None:
    while True:
        try:
            tick()
        except Exception as e:             # noqa: BLE001 — a bad file must not stop the inbox
            print(f"[inbox] tick failed: {e}", flush=True)
        time.sleep(60)


if os.environ.get("INBOX_TIMER", "1") != "0":
    threading.Thread(target=_ticker, daemon=True, name="inbox").start()


@app.get("/api/badge")
def badge(me: dict = Depends(signed_in)) -> dict:
    """The number on this service's icon: the candidates still to be decided, and a manager's waiting Google syncs."""
    return {"count": sum(1 for c in DOC.read().get("inbox") or [] if c.get("status", "waiting") == "waiting")
            + len(gcalheld.waiting(ap.AUTH.get(), me))}


@app.get("/api/gcal-held")
def gcal_held(me: dict = Depends(signed_in)) -> list:
    """The Google syncs waiting for a manager's yes, as cards opened (gcalheld.py), for this service's own page."""
    return [{**gcalheld.card(h), "sections": gcalheld.sections(h)} for h in gcalheld.waiting(ap.AUTH.get(), me)]


def _mail(cid: str) -> str:
    p = DROP / "imported" / f"{cid}.json"
    src = json.loads(p.read_text(encoding="utf-8")).get("source") or {} if p.is_file() else {}
    return str(src.get("text") or "")


def _one(cid: str) -> dict:
    if not re.fullmatch(r"[A-Za-z0-9_-]{1,80}", cid):
        raise HTTPException(404, "그 후보가 없습니다.")
    hit = next((c for c in DOC.read().get("inbox") or [] if str(c.get("id")) == cid), None)
    if not hit:
        raise HTTPException(404, "그 후보가 없습니다.")
    return copy.deepcopy(hit)


@app.get("/api/inbox/{cid}/mail")
def inbox_mail(cid: str, _: dict = Depends(signed_in)) -> dict:
    """The mail a candidate came from, as the task copied it ('' from before it did)."""
    if not re.fullmatch(r"[A-Za-z0-9_-]{1,80}", cid):
        raise HTTPException(404, "그 후보가 없습니다.")
    return {"text": _mail(cid)}


@app.get("/api/pending")
def pending(me: dict = Depends(signed_in)) -> dict:
    """The candidates still to be decided, oldest decision first as the list keeps them, as cards."""
    inbox = DOC.read().get("inbox") or []
    open_ = [c for c in inbox if c.get("status", "waiting") in ("waiting", "held")]   # held ones too: still undecided
    syncs = [gcalheld.card(h) for h in gcalheld.waiting(ap.AUTH.get(), me)]
    return {"count": sum(1 for c in open_ if c.get("status", "waiting") == "waiting") + len(syncs),
            "held": sum(1 for c in open_ if c.get("status") == "held"), "items": [*syncs, *(ap.card(c) for c in open_)]}


@app.get("/api/decided")
def decided(limit: int = 50, _: dict = Depends(signed_in)) -> dict:
    """What was decided, the latest decision first, as cards (a discard keeps DISCARD_KEEP_DAYS)."""
    done = [c for c in DOC.read().get("inbox") or [] if c.get("status", "waiting") not in ("waiting", "held")]
    done.sort(key=lambda c: str(c.get("decidedAt") or ""), reverse=True)
    return {"count": len(done), "items": [ap.card(c) for c in done[:max(1, min(limit, 500))]]}


@app.get("/api/inbox/{cid}")
def inbox_detail(cid: str, request: Request, me: dict = Depends(signed_in)) -> dict:
    """One candidate opened: its card, and what it makes (an update: before and after), the remark, the mail."""
    if gcalheld.ID.fullmatch(cid):
        h = gcalheld.find(cid, ap.AUTH.get(), me)
        if not h:
            raise HTTPException(404, "그 후보가 없습니다.")
        return {**gcalheld.card(h), "sections": gcalheld.sections(h)}
    c = _one(cid)
    return {**ap.card(c), "sections": ap.detail(c, request.headers.get("authorization", ""), _mail(cid))}


DECISION = {"check": "checked", "discard": "discarded", "restore": "waiting"}
# What a resubmit leaves as it was besides KEPT: what kind of candidate it is and the mail it came from.
AS_SENT = {"target", "mode", "match", "from", "date", "subject", "threadId", "attachments"}
# What a sender may not set on its own candidate, at proposing or resubmitting.
KEPT = {"id", "status", "sender", "comments", "round", "createdAt", "updatedAt", "decidedAt", "made", "picked", "more", "feedback"}


def _now() -> str:
    return datetime.now().astimezone().isoformat(timespec="seconds")


def _text(body: dict, need: bool = True) -> str:
    text = str(body.get("text") or "").strip()[:4000]
    if need and not text:
        raise HTTPException(400, "의견을 적어 주세요.")
    return text


def _comment(me: dict, text: str) -> dict:
    return {"by": me.get("username") or me.get("email") or "", "via": me.get("via") or "", "at": _now(), "text": text}


def _sent_by(c: dict, me: dict) -> bool:
    """Its sender's account; a token reads only what came through it, the person everything theirs.
    One dropped by a task with no account named (sender.user "") is its token's alone."""
    s = c.get("sender") or {}
    via = s.get("via")
    if via:
        via = _aliases().get(via, via)          # stamped with a token's old name: the same token
    if not s.get("user"):
        return bool(via) and via == me.get("via")
    return s["user"] == me.get("username") and (not me.get("via") or via == me["via"])


def _edit(cid: str, fn) -> dict:
    """`fn(record)` on one candidate, in the lock; it returns False when the change no longer applies."""
    with DOC.lock:
        cur = DOC.read()
        inbox = copy.deepcopy(cur.get("inbox") or [])
        x = next((r for r in inbox if str(r.get("id")) == cid), None)
        if x is None:
            raise HTTPException(404, "그 후보가 없습니다.")
        if fn(x) is False:
            raise HTTPException(409, "이 후보는 그새 바뀌었습니다. 다시 불러 오세요.")
        DOC.write({**cur, "inbox": _order(inbox)}, "inbox", replaces=cur)
    return ap.card(x)


@app.post("/api/propose")
def propose(body: dict = Body(...), me: dict = Depends(signed_in)) -> dict:
    """A candidate left by someone (the portal's MCP for a token): stamped with who sent it, waiting."""
    rec = body.get("record")
    if not isinstance(rec, dict) or not str(rec.get("target") or "").strip():
        raise HTTPException(400, "후보(record)와 그 target 이 필요합니다.")
    cid = str(rec.get("id") or f"p-{uuid.uuid4().hex}")
    if not re.fullmatch(r"[A-Za-z0-9_-]{1,80}", cid):
        raise HTTPException(400, "id 가 올바르지 않습니다.")
    now = _now()
    # sendsAs (who sent it, and whether it can be held) only from the portal's MCP, which calls with a
    # delegated token (via); a person calling this from a page could otherwise hide the hold button.
    drop = KEPT if me.get("via") else KEPT | {"sendsAs"}
    r = {**{k: v for k, v in rec.items() if k not in drop}, "id": cid, "status": "waiting", "createdAt": now,
         "updatedAt": now, "sender": {"user": me.get("username") or "", "via": me.get("via") or ""}, "round": 0}
    with DOC.lock:
        cur = DOC.read()
        if any(str(x.get("id")) == cid for x in cur.get("inbox") or []):
            raise HTTPException(409, "같은 id의 후보가 이미 있습니다.")
        DOC.write({**cur, "inbox": _order([r, *copy.deepcopy(cur.get("inbox") or [])])}, "inbox", replaces=cur)
    return ap.card(r)


@app.get("/api/mine")
def mine(status: str = "", me: dict = Depends(signed_in)) -> dict:
    """What this account (this token) sent, with what was said about it; `status` narrows (held: back to you)."""
    items = [c for c in DOC.read().get("inbox") or [] if _sent_by(c, me) and (not status or c.get("status", "waiting") == status)]
    return {"count": len(items), "items": [ap.card(c) for c in items]}


@app.get("/api/inbox/{cid}/places")
def places(cid: str, _: dict = Depends(signed_in)) -> dict:
    """Where a candidate could go instead: its service's projects, each with its share set."""
    c = _one(cid)
    svc, proj = ap.where(c)
    return {"svc": svc, "proj": proj, "movable": ap.movable(c),
            "items": [{"proj": p, "set": ap.set_of(svc, p)} for p in ap.projects(svc)]}


@app.post("/api/inbox/{cid}/dest")
def set_dest(cid: str, body: dict = Body(...), _: dict = Depends(signed_in)) -> dict:
    """Choose the project a yes makes it in (its `destProj`); the yes then asks the portal for that project."""
    c = _one(cid)
    proj = str(body.get("proj") or "")
    if not ap.movable(c):
        raise HTTPException(409, "이 후보는 들어갈 곳을 바꿀 수 없습니다.")
    if proj not in ap.projects(ap.where(c)[0]):
        raise HTTPException(400, "그 서비스에 그런 프로젝트가 없습니다.")
    return _edit(cid, lambda x: ap.movable(x) and x.update(destProj=proj) is None)


@app.post("/api/inbox/{cid}/comment")
def comment(cid: str, body: dict = Body(...), me: dict = Depends(signed_in)) -> dict:
    """A comment alone, where it stands — a reviewer's, or its sender's answer."""
    _one(cid)
    text = _text(body)
    return _edit(cid, lambda x: x.update(comments=[*(x.get("comments") or []), _comment(me, text)]))


@app.post("/api/inbox/{cid}/resubmit")
def resubmit(cid: str, body: dict = Body(...), me: dict = Depends(signed_in)) -> dict:
    """Its sender, having changed it: `fields` laid over it (not its status, sender, comments…), back to waiting."""
    c = _one(cid)
    if not _sent_by(c, me):
        raise HTTPException(403, "보낸 쪽만 다시 낼 수 있습니다.")
    fields = body.get("fields") or {}
    if not isinstance(fields, dict):
        raise HTTPException(400, "fields 는 객체여야 합니다.")
    fields = {k: v for k, v in fields.items() if k not in KEPT | AS_SENT and k != "sendsAs"}   # set at proposing only
    text = _text(body, need=False)

    def go(x):
        if x.get("status") != "held":
            return False
        x.update(fields, status="waiting", decidedAt="", round=(x.get("round") or 0) + 1, updatedAt=_now(),
                 comments=[*(x.get("comments") or []), *([_comment(me, text)] if text else [])])
    if c.get("status") != "held":
        raise HTTPException(409, "보류된 후보만 다시 낼 수 있습니다.")
    return _edit(cid, go)
_MAKING: set = set()      # candidates being made right now (one backend per project, so in memory is enough)


@app.post("/api/inbox/{cid}/decide")
def decide(cid: str, request: Request, body: dict = Body(...), me: dict = Depends(signed_in)) -> dict:
    """approve / update / trash (make it where it goes), check, discard or restore — what the card's
    actions offered. `pick` (a tags candidate): the indices of the items to do, the rest left out; `more`:
    {index: tags typed beside that item}, put on with those proposed and kept on the record (approve.tagged)."""
    act = str(body.get("action") or "")
    if gcalheld.ID.fullmatch(cid):         # not a record of this inbox: a Google sync that waits in activities
        if act != "approve":
            raise HTTPException(409, "이 후보에 지금 할 수 없는 일입니다.")
        try:
            return gcalheld.apply(cid, ap.AUTH.get(), me)
        except ap.Refused as e:
            raise HTTPException(409 if getattr(e, "code", 0) == 409 else 502, str(e)) from None
    c = _one(cid)
    if act == "hold":
        if "hold" not in ap.actions(c):
            raise HTTPException(409, "이 후보에 지금 할 수 없는 일입니다.")
        text = _text(body)
        return _edit(cid, lambda x: x.get("status", "waiting") in ("waiting", "held") and x.update(
            status="held", decidedAt=_now(), comments=[*(x.get("comments") or []), _comment(me, text)]) is None)
    # retitle: a note_delete kept with a title (`title`) — offered wherever trash is.
    ok = act in ap.actions(c) or (act == "retitle" and c.get("target") == "note_delete" and "trash" in ap.actions(c))
    if not ok:
        raise HTTPException(409, "이 후보에 지금 할 수 없는 일입니다.")
    now = datetime.now().astimezone().isoformat(timespec="seconds")
    making = act in ("approve", "update", "trash", "retitle", "done")
    pick = body.get("pick")
    pick = {int(i) for i in pick if isinstance(i, int) or str(i).isdigit()} if isinstance(pick, list) else None
    more = ap.more_tags(c, body.get("more"), pick) if c.get("target") == "tags" else {}
    if making:
        # Made outside the document's lock (a service call may take seconds), so the candidate
        # is claimed first: a second yes while the first is still making it is refused, and one
        # that arrives after it was decided finds it no longer waiting.
        with DOC.lock:
            if cid in _MAKING or _one(cid).get("status", "waiting") not in ("waiting", "held"):
                raise HTTPException(409, "이 후보는 이미 처리되었거나 지금 처리되고 있습니다.")
            _MAKING.add(cid)
    try:
        if making:
            try:
                if act == "retitle":       # kept, not deleted: checked, with the note it named
                    change = {"status": "checked", "decidedAt": now,
                              "made": ap.retitle(c, request.headers.get("authorization", ""), body.get("title"))}
                else:
                    change = {"status": "approved", "decidedAt": now, "made": ap.approve(c, request.headers.get("authorization", ""), pick, more,
                                                                                               DOC.read().get("inbox") or []),
                              **({"picked": sorted(pick)} if pick is not None else {}), **({"more": more} if more else {})}
            except ap.AlreadyDone:            # a todo_done ticked already: closed, nothing changed
                change = {"status": "checked", "decidedAt": now}
            except ap.Refused as e:
                raise HTTPException(502, str(e)) from None
        else:
            change = {"status": DECISION[act], "decidedAt": "" if act == "restore" else now,
                      **({"made": None} if act == "restore" else {})}
        with DOC.lock:
            cur = DOC.read()
            inbox = copy.deepcopy(cur.get("inbox") or [])
            for x in inbox:
                if str(x.get("id")) == cid:
                    x.update(change)
                    c = x
            DOC.write({**cur, "inbox": _order(inbox)}, "inbox", replaces=cur)
    finally:
        _MAKING.discard(cid)            # released only once the decision is written
    return ap.card(c)


# Must stay last: the catch-all would shadow /api/*.
mount_spa(app, DIST, name="inbox")
