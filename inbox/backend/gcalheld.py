"""Google syncs that wait for a person, as cards of the inbox (2026-12-25).

activities' timer syncs its two calendars by itself, but a plan that deletes much or floods in is left
waiting (its GET /api/gcal/held). Its timer has no person's token to write here with, so the inbox asks
when a manager looks, as that manager (a delegated token), and shows what it hears. Nothing is kept here:
a card is there while the plan waits and goes when it is done, so there is no discard; not answering is
"later". A yes is POST /api/gcal/apply with the plan's `sig` and counts as the person saw them; when the plan is another by then
(409) the new one is asked for (POST /api/gcal/plan) and shown instead.

One inbox shows them: the one in the share set of activities' main project, else the inbox's own main one.
Anything amiss (no activities, not running, no permission, no answer) is no card, and no waiting for one.
"""
import hashlib
import json
import os
import re
import socket
import time
from pathlib import Path

import approve as ap
from lilak_portal_auth import is_manager
from rackstore.lang import say

ID = re.compile(r"gcal-(main|etc)-[0-9a-f]{12}")
KEEP, KEEP_BAD = 30, 60                 # s an answer is kept, and a silence (the inbox is read every 15 s)
OPS = {                                 # op -> (what it does to a record, in words)
    "delete_google": ("delete", "구글에서 지움", "Deleted on Google"),
    "delete_here": ("delete", "여기서 지움(휴지통)", "Deleted here (trash)"),
    "create_google": ("make", "구글에 만듦", "Made on Google"),
    "import": ("make", "구글에서 가져옴", "Brought in from Google"),
    "update_google": ("change", "구글을 고침", "Changed on Google"),
    "update_here": ("change", "여기를 고침", "Changed here"),
    "unlink": ("change", "연결만 끊음", "Link dropped only"),
    "relink": ("change", "연결 정보만 갱신", "Link info refreshed only"),
}
_kept: dict = {}                        # username -> (until, the plans waiting)
_newer: dict = {}                       # side -> (the held plan it replaces, the plan as it was asked for since)


def _place() -> str:
    """activities' main project, if this is the inbox its waiting syncs show in; else ''."""
    main, me = ap.main_project("activities"), os.environ.get("PORTAL_PROJECT", "")
    if not main or not me:
        return ""
    st = ap.set_of("activities", main)
    mine = [p for p in ap.projects("inbox") if ap.set_of("inbox", p) == st] if st else []
    return main if me in (mine or [ap.main_project("inbox")]) else ""


def _running(proj: str) -> bool:
    """Whether that project's backend is up: the portal would start one that is not, only to be asked this."""
    try:
        svc = Path(os.environ.get("PORTAL_DATA_ROOT", "")) / "activities"
        at = svc / ".run" / proj / ".port"
        port = int((at if at.is_file() else svc / "projects" / proj / ".port").read_text())     # an older portal's
        socket.create_connection(("127.0.0.1", port), timeout=0.5).close()
        return True
    except (OSError, ValueError):
        return False


def waiting(auth: str, me: dict, fresh: bool = False) -> list:
    """The plans waiting, for a manager who came themself (not an agent's token)."""
    if not auth or me.get("via") or not is_manager(me):
        return []
    who, now = str(me.get("username") or me.get("email") or ""), time.monotonic()
    hit = _kept.get(who)
    if hit and hit[0] > now and not fresh:
        return hit[1]
    proj, out, keep = _place(), [], KEEP
    if proj and _running(proj):
        try:
            got = ap.call(auth, "GET", f"/pp/activities/{proj}/api/gcal/held", timeout=3)
            out = [h for h in got if isinstance(h, dict) and h.get("side") in ("main", "etc")] if isinstance(got, list) else []
        except Exception:                  # noqa: BLE001 (an older activities, a refusal, a timeout)
            keep = KEEP_BAD
    out = [{**_newer[h["side"]][1], "since": h.get("since")} if _newer.get(h["side"], (None,))[0] == h else h for h in out]
    _kept[who] = (time.monotonic() + keep, out)
    return out


def _id(h: dict) -> str:
    """The side, and the plan as shown: a yes is to this plan, never to one that came in its place."""
    seen = json.dumps([h.get("since"), h.get("counts"), h.get("ops"), h.get("sig")], sort_keys=True, ensure_ascii=False)
    return f"gcal-{h['side']}-{hashlib.sha256(seen.encode()).hexdigest()[:12]}"


def _does(h: dict) -> dict:
    """{delete, make, change}: how many of each, for the button."""
    out = {"delete": 0, "make": 0, "change": 0}
    for op, n in (h.get("counts") or {}).items():
        out[OPS.get(op, ("change",))[0]] += int(n)
    return out


def card(h: dict) -> dict:
    """As approve.card has them, with `does` for the button; no discard, no hold."""
    side = say("행사용", "Events") if h["side"] == "main" else say("기타용", "Other")
    return {"id": _id(h), "kind": "gcal", "title": say("구글 동기화 대기", "Google sync waiting") + f" — {side}", "mode": "",
            "status": "waiting", "from": "activities", "date": str(h.get("since") or "")[:10],
            "createdAt": str(h.get("since") or ""), "subject": "", "remark": "",
            "actions": ["approve"], "blocked": "", "goes": f"activities/{ap.main_project('activities')}", "attachments": [],
            "decidedAt": "", "comments": [], "sender": None, "round": 0, "sendsAs": None, "does": _does(h)}


def sections(h: dict) -> list:
    """Why it waits, then what it would do by name: what goes, what is made, what changes."""
    out = [{"k": "why", "text": str(h.get("why") or "") + ("\n" + say("(처음 멈췄을 때의 까닭입니다. 계획이 그 뒤에 바뀌어, 아래는 방금 새로 읽은 것입니다.)",
                                                                    "(Why it first stopped. The plan changed since: below is the one just read.)")
                                                            if h.get("newer") else "")}]
    for group in ("delete", "make", "change"):
        blocks = []
        for op, n in (h.get("counts") or {}).items():
            g, ko, en = OPS.get(op, ("change", op, op))
            if g == group:
                names = [" · ".join(str(o[k]) for k in ("name", "when") if o.get(k)) for o in h.get("ops") or [] if o.get("op") == op]
                blocks.append("\n".join([f"{say(ko, en)} ({n})", *(f"  {x}" for x in names if x)]))
        if blocks:
            out.append({"k": f"gc_{group}", "text": "\n\n".join(blocks)})
    if len(out) == 1:
        out.append({"k": "gc_change", "text": say("이제 할 일이 없습니다. 승인하면 대기만 풀립니다.",
                                                  "Nothing left to do: a yes only ends the waiting.")})
    return out


def find(cid: str, auth: str, me: dict, fresh: bool = False) -> dict | None:
    return next((h for h in waiting(auth, me, fresh) if _id(h) == cid), None)


def apply(cid: str, auth: str, me: dict) -> dict:
    """The yes. Raises approve.Refused with what to tell; `code` 409 when the plan is another now."""
    h = find(cid, auth, me, fresh=True)
    if not h:
        raise _changed()
    base, side = f"/pp/activities/{_place()}/api/gcal", h["side"]
    try:
        # Google is called once an event: many take minutes.
        got = ap.call(auth, "POST", f"{base}/apply", {"side": side, "counts": h.get("counts") or {},
                                                          **({"sig": h["sig"]} if h.get("sig") else {})}, timeout=600)
    except ap.Refused as e:
        if getattr(e, "code", 0) != 409:
            raise
        # What waits, as activities left it (not a newer one laid over it before): the one to replace.
        now = ap.call(auth, "POST", f"{base}/plan", {"side": side}, timeout=120)
        _newer.pop(side, None)
        held = next((x for x in waiting(auth, me, fresh=True) if x["side"] == side), None)
        if held:
            ops = [{k: o[k] for k in ("op", "name", "when") if o.get(k)} for o in now.get("ops") or []]
            _newer[side] = (held, {**held, "counts": now.get("counts") or {}, "ops": ops, "sig": now.get("sig"), "newer": True})
        raise _changed() from None
    finally:
        _kept.clear()
    bad = [x for x in got.get("log") or [] if str(x).startswith("실패")]
    if bad:                                # the rest is done, and the timer tries these again
        raise ap.Refused(say(f"{len(bad)}건을 하지 못했습니다(나머지는 적용했고, 다음 동기화 때 다시 해 봅니다). ",
                             f"{len(bad)} failed (the rest is done; the next sync tries these again). ") + str(bad[0]))
    return {**card(h), "status": "approved", "actions": []}


def _changed() -> ap.Refused:
    e = ap.Refused(say("계획이 그 사이에 바뀌었거나 이미 처리되었습니다. 아무것도 적용하지 않았습니다. 목록을 다시 보고 승인하세요.",
                       "The plan changed, or is done already. Nothing was applied: look at the list again, then approve."))
    e.code = 409
    return e
