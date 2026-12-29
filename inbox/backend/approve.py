"""What a candidate makes, and making it — on the server, so anything that shows
the inbox (this service's own page, the portal's Home and account menu) only
reads what comes from here and sends back a decision.

A candidate's `target` says which service it goes to; `destProj` which project
of it (left out: that service's main project). Yes makes the record there
through the portal, as the person deciding — with a token the portal delegates for
that one project and a few minutes (lilak_portal_auth.delegate), never the person's own:
  activity  POST activities/api/records         (an update: /api/records/update)
  note      POST note/api/notes, then PUT its body        (an update: the body grows by a `## 업데이트 <day>`
            part, put among those already there by when each came in, whatever order they are approved in)
  job       POST jobboard/api/submit
  note_delete  DELETE note/api/notes/{noteId}            (into the note bin, 30 days) — only if the
               note is still as the candidate showed it (its body = `excerpt`)
  record_delete  records/delete {key, id: recordId} in `svc` (the record's own service; its trash)
               — only if the record is still its `snapshot`
  file_delete  POST note/api/files/unused/delete {files: [{note: noteId, name}]} — the note service moves
               to notes/.bin/files/<date>/ only those still unused then (nothing is erased)
  note, mode todo_done  one open `- [ ] <todo>` line of note `match.id` ticked through the note's own
            PUT /api/todos (which stamps `✓ <day>`): the line must be there once, word for word (a due
            `» day` or `#system` tail included); already ticked → checked, missing or twice → refused
  purchase  the empty fields of paperwork's purchase `match.id` that `fill` ({field: value}) has a value for,
            read off its photos (`photos`, their ids): what a person has written since stays
  tags      each of `items` [{service, project, id, title, add}]: a rack record's `tags` grow
            (records/update), a note's first-line tag line grows (or one is put first);
            the person may leave items out (`pick`, their indices)
A candidate's `project` links a project_manager project, whose tags it then wears.
"""
import contextvars
import json
import os
import re
import time
import urllib.error
import urllib.request
from datetime import date, datetime, timezone
from pathlib import Path

SVC = {"activity": "activities", "note": "note", "job": "jobboard", "note_delete": "note", "file_delete": "note", "purchase": "paperwork"}
DELETES = ("note_delete", "record_delete", "file_delete")
TAG_LINE = re.compile(r"\s*(#[^\s#]+\s*)+")
# 발표: one talk inside a larger event — the event (`parent`, a link to that activity's record: {"id": …},
# as activities' editor keeps it), its session, who speaks, from where (activities def.js INNER).
INNER = ("parent", "session", "speaker", "affiliation")
ACTIVITY = ("name", "kind", "start", "startTime", "end", "endTime", "place", "link", "comment") + INNER
# an update may also touch the trip/talk side of an existing activity
UPDATABLE = ACTIVITY + ("tripKind", "tripStart", "tripEnd", "role", "title", "host", "talkDate", "talkTime")
# What a purchase candidate may fill (paperwork's def.jsx BUY), in the order shown.
PURCHASE = {"goods": "품목", "site": "구매 사이트", "vendor": "구매 업체", "price": "가격", "currency": "통화", "qty": "개수", "shipping": "배송비", "extra": "기타 비용", "bought": "구매일",
            "lead": "리드타임(일)", "received": "받음", "receivedOn": "받은 날", "inspected": "검수", "inspectedOn": "검수일", "memo": "메모"}
GMAIL = "https://mail.google.com/mail/u/0/"


class Refused(Exception):
    """What the service said, or why nothing was sent."""


class AlreadyDone(Refused):
    """A todo_done whose line is ticked already: nothing to do, the candidate is closed as checked."""


def tz(k: str) -> str:
    """An activity's clock times are Korean time: activities stores them so, and its Google sync
    sends them as Asia/Seoul whatever the calendar's own zone is. Said beside each one."""
    return " (KST)" if k in ("startTime", "endTime", "talkTime") else ""


def main_project(svc: str) -> str:
    """A service's main project, as the portal keeps it (registry.link_project)."""
    root = Path(os.environ.get("PORTAL_DATA_ROOT", ""))
    try:
        m = json.loads((root / svc / "service.json").read_text())
    except (OSError, ValueError):
        return ""
    if m.get("entry_project"):
        return m["entry_project"]
    projects = sorted(p.name for p in (root / svc / "projects").iterdir() if p.is_dir()) \
        if (root / svc / "projects").is_dir() else []
    return projects[0] if projects else ""


def call(auth: str, method: str, path: str, body=None, timeout: float = 30) -> dict:
    """One call to a service through the portal's own proxy, for the caller: with a
    token delegated for that service/project only (`auth` is the caller's own header,
    shown to the portal to ask for it, and goes no further)."""
    from lilak_portal_auth import delegate
    svc, proj = path.split("/")[2:4]
    try:
        auth = delegate(auth, f"{svc}/{proj}")
    except PermissionError as e:
        raise Refused(str(e)) from None
    url = f"http://127.0.0.1:{os.environ.get('PORTAL_PORT', '8025')}{path}"
    req = urllib.request.Request(url, method=method, headers={"Authorization": auth, "Accept": "application/json",
                                                              **({"Content-Type": "application/json"} if body is not None else {})},
                                 data=None if body is None else json.dumps(body).encode())
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        try:
            said = json.load(e).get("detail")
        except Exception:                  # noqa: BLE001
            said = None
        no = Refused(said or f"{path.split('/api/')[0]} → {e.code}")
        no.code = e.code
        raise no from None
    except (urllib.error.URLError, TimeoutError) as e:
        raise Refused(f"{path.split('/api/')[0]}: {e}") from None


def projects(svc: str) -> list[str]:
    """A service's projects, as the portal keeps them."""
    d = Path(os.environ.get("PORTAL_DATA_ROOT", "")) / svc / "projects"
    return sorted(p.name for p in d.iterdir() if p.is_dir()) if svc and d.is_dir() else []


def set_of(svc: str, proj: str) -> str:
    """The share set a project is in ('' for none), from the portal's share_sets.json."""
    try:
        sets = json.loads((Path(os.environ.get("PORTAL_DATA_ROOT", "")) / "_portal" / "share_sets.json").read_text("utf-8"))["sets"]
    except (OSError, ValueError, KeyError, TypeError):
        return ""
    return next((str(st.get("name") or "") for st in sets if (st.get("members") or {}).get(svc) == proj), "")


def movable(c: dict) -> bool:
    """Its place may be chosen before a yes: something new (not a change to, or deletion of, a record
    that is where it is), still open."""
    return c.get("status", "waiting") in ("waiting", "held") and c.get("target") in ("activity", "note", "job") \
        and c.get("mode") not in ("update", "checked", "todo_done")


# The Authorization of the request being served (set for every request in main.py): whose
# home a candidate with no chosen place goes to.
AUTH: contextvars.ContextVar = contextvars.ContextVar("inbox_auth", default="")
_HOME: dict = {}                     # (auth, svc) -> (expiry, project)


def home(svc: str) -> str:
    """Where the person looking (and deciding) writes to `svc`: their own home (portal
    GET /api/account/home — the account's override, then its home set's project). '' if they
    have none or it is not a project of `svc`. Kept 30 s: the inbox is read every 15."""
    auth = AUTH.get()
    if not auth or not svc:
        return ""
    hit = _HOME.get((auth, svc))
    if hit and hit[0] > time.monotonic():
        return hit[1]
    proj = ""
    try:
        req = urllib.request.Request(f"http://127.0.0.1:{os.environ.get('PORTAL_PORT', '8025')}/api/account/home?service={svc}",
                                     headers={"Authorization": auth, "Accept": "application/json"})
        with urllib.request.urlopen(req, timeout=5) as r:
            proj = str(json.load(r).get("project") or "")
    except Exception:                      # noqa: BLE001 — no home: the main project
        pass
    if proj not in projects(svc):
        proj = ""
    if len(_HOME) > 500:
        _HOME.clear()
    _HOME[(auth, svc)] = (time.monotonic() + 30, proj)
    return proj


def placed(c: dict) -> tuple[str, str, str]:
    """(service, project, why): chosen on the candidate, else the deciding person's home, else the
    service's main project. ("", "", "") for one that goes to several (tags)."""
    svc = str(c.get("svc") or "") if c.get("target") == "record_delete" else SVC.get(c.get("target"), "")
    if not svc:
        return "", "", ""
    if c.get("destProj"):
        return svc, str(c["destProj"]), "chosen"
    # Only a new record follows the person: a change or deletion is of a record that is where it is.
    h = home(svc) if movable(c) else ""
    return (svc, h, "home") if h else (svc, main_project(svc), "main")


def where(c: dict) -> tuple[str, str]:
    """(service, project) a candidate goes to ("", "" for one that goes to several: tags)."""
    return placed(c)[:2]


def _tag(t) -> str:
    return str(t or "").strip().lstrip("#").strip()


def tag_items(c: dict) -> list[dict]:
    """A tags candidate's items, each with the tags it adds (without `#`), in order."""
    out = []
    for it in c.get("items") or []:
        if isinstance(it, dict) and it.get("service") and it.get("id"):
            add = list(dict.fromkeys(x for x in map(_tag, it.get("add") or []) if x))
            out.append({**it, "add": add})
    return out


def more_tags(c: dict, more, pick=None) -> dict:
    """What the person typed beside a tags candidate's items: {"index": [tags]}, only for the items taken. As typed
    (`#` or not; spaces, commas), each once whatever its case, without what was proposed anyway."""
    out = {}
    for i, it in enumerate(tag_items(c)) if isinstance(more, dict) else ():
        said = more.get(str(i))
        words = re.split(r"[\s,#]+", " ".join(map(str, said)) if isinstance(said, list) else str(said or ""))
        have, new = {t.lower() for t in it["add"]}, []
        for t in words:
            if t and t.lower() not in have:
                have.add(t.lower())
                new.append(t[:80])
        if new and (pick is None or i in pick):
            out[str(i)] = new[:20]
    return out


def tagged(c: dict) -> list:
    """A decided tags candidate, item by item: what was proposed, what the person added to it, and whether they
    left the item out. Its sender reads this (GET /api/mine) to propose the next ones more alike."""
    no, pick, more = c.get("status") == "discarded", c.get("picked"), c.get("more") or {}
    return [{"service": it["service"], "project": it.get("project") or "", "id": it["id"], "title": it.get("title") or "",
             "proposed": it["add"], "added": more.get(str(i)) or [], "left_out": no or (pick is not None and i not in pick)}
            for i, it in enumerate(tag_items(c))]


def with_tags(body: str, add: list) -> str:
    """A note's body with `add` on its first-line tag line (made the first line if it has none)."""
    lines = body.split("\n")
    if lines and TAG_LINE.fullmatch(lines[0] or ""):
        have = {m.lower() for m in re.findall(r"#([^\s#]+)", lines[0])}
        new = [t for t in add if t.lower() not in have]
        if new:
            lines[0] = lines[0].rstrip() + " " + " ".join(f"#{t}" for t in new)
        return "\n".join(lines)
    line = " ".join(f"#{t}" for t in add)
    return f"{line}\n\n{body}" if body.strip() else f"{line}\n"


def _words(v) -> list:
    return [t.lstrip("#") for t in str(v or "").split() if t.lstrip("#")]


def from_line(c: dict) -> str:
    line = ", ".join(str(c[k]) for k in ("from", "date") if c.get(k)) + (f", 「{c['subject']}」" if c.get("subject") else "")
    if re.fullmatch(r"[0-9a-f]+", str(c.get("threadId") or "")):
        line += f" {GMAIL}#all/{c['threadId']}"
    return line


def jobs_params(c: dict):
    try:
        p = json.loads(c.get("params") or "{}")
    except ValueError:
        return None
    return p if isinstance(p, dict) else None


def project_tags(c: dict, auth: str) -> list:
    """The tags of the project_manager project the candidate links ([] for none)."""
    p = c.get("project")
    p = p[0] if isinstance(p, list) and p else p
    if not isinstance(p, dict) or not p.get("id"):
        return []
    proj = p.get("proj") or main_project("project_manager")
    try:
        d = call(auth, "GET", f"/pp/project_manager/{proj}/api/data")
    except Refused:
        return []
    hit = next((x for x in d.get("projects") or [] if x.get("id") == p["id"]), None)
    return list((hit or {}).get("tags") or [])


def _ref(v) -> dict | None:
    """A proposal's parent (the event's record id, or a link already) as the record keeps it."""
    v = v.get("id") if isinstance(v, dict) else v
    return {"id": str(v).strip()} if str(v or "").strip() else None


def _show(v) -> str:
    """A value as the decision screen shows it: a link by its id."""
    return str(v.get("id") or "") if isinstance(v, dict) else str(v or "")


def _fits(k: str, v) -> bool:
    """Whether a value is what paperwork keeps in that field: anyone signed in can leave a candidate."""
    if k in ("received", "inspected"):
        return v is True
    if k in ("price", "shipping", "extra", "qty", "lead"):
        return type(v) in ((int,) if k in ("qty", "lead") else (int, float)) and 0 <= v < 1e12      # not a bool, not NaN
    if not isinstance(v, str):
        return False
    if k in ("bought", "receivedOn", "inspectedOn"):
        try:
            return date.fromisoformat(v).isoformat() == v
        except ValueError:
            return False
    return v in ("KRW", "USD", "EUR", "JPY") if k == "currency" else len(v) <= 2000


def _fill(c: dict) -> dict:
    f = c.get("fill") if isinstance(c.get("fill"), dict) else {}
    return {k: f[k] for k in PURCHASE if not _empty(f.get(k)) and _fits(k, f[k])}        # 0 (free shipping) is a value


def _misfits(c: dict) -> list:
    f = c.get("fill") if isinstance(c.get("fill"), dict) else {}
    return [name for k, name in PURCHASE.items() if not _empty(f.get(k)) and not _fits(k, f[k])]


def _empty(v) -> bool:
    return v is None or v == "" or v is False


def fills(c: dict, rec: dict) -> dict:
    """What a purchase candidate changes on the record as it is now: its empty fields only. The currency
    goes with a price it fills (a new purchase says KRW already)."""
    f = _fill(c)
    out = {k: v for k, v in f.items() if k != "currency" and _empty(rec.get(k))}
    if "price" in out and f.get("currency"):
        out["currency"] = f["currency"]
    return out


def came(c: dict) -> tuple:
    """When a candidate came in, as the inbox's order has it: its mail's day (none: the day it was made),
    then when it was made, then its id (a mail task's …-n1, …-n2 are made in one second)."""
    try:
        made = datetime.fromisoformat(str(c.get("createdAt") or "")).astimezone(timezone.utc).isoformat()
    except ValueError:
        made = ""
    day = str(c.get("date") or c.get("createdAt") or "")[:10]
    return day, made, [int(x) if x.isdigit() else 0 for x in re.split(r"(\d+)", str(c.get("id") or ""))[1::2]]


_UPDATE = re.compile(r"^## 업데이트 (\d{4}-\d{2}-\d{2})[ \t]*$", re.M)
_SOURCE = re.compile(r"^출처: [^「\n]*?(\d{4}-\d{2}-\d{2})", re.M)


def put_update(body: str, c: dict, earlier: list) -> str:
    """`body` with the update `c` before the first update part that came in later, else at the end. Nothing
    already there is moved. A part's time is that of the candidate it was made from (`earlier`: this note's
    approved updates), found by its source line and text; a part of no known one has its source line's day,
    or its heading's."""
    def time_of(part: str, day: str) -> tuple:
        def like(x: dict) -> int:
            src = from_line(x)
            lines = {ln.strip() for ln in str(x.get("body") or "").splitlines() if len(ln.strip()) > 8}
            return (1000 if src and f"출처: {src}" in part else 0) + sum(ln in part for ln in lines)
        best = max(earlier, key=like, default=None)
        if best is not None and like(best):
            return came(best)
        src = _SOURCE.search(part)
        return (src.group(1) if src else day), "", []
    heads, mine, add = list(_UPDATE.finditer(body)), came(c), changes(c)["add"]
    for i, h in enumerate(heads):
        end = heads[i + 1].start() if i + 1 < len(heads) else len(body)
        if time_of(body[h.start():end], h.group(1)) > mine:
            return body[:h.start()].rstrip() + add + "\n" + body[h.start():]
    return body.rstrip() + add


def changes(c: dict) -> dict:
    """What an update lays over: the activity's filled fields, or the note's added part."""
    if c.get("target") == "activity":
        return {k: (_ref(c[k]) if k == "parent" else str(c[k])) for k in UPDATABLE if _show(c.get(k))}
    src = from_line(c)
    return {"add": f"\n\n## 업데이트 {came(c)[0] or date.today().isoformat()}\n\n{str(c.get('body') or '').strip()}\n"
                   + (f"\n출처: {src}\n" if src else "")}


def makes(c: dict, tags: list) -> dict:
    """{record} for an activity, {title, text} for a note, {job} for a job."""
    if c.get("target") == "job":
        return {"job": {"recipe": str(c.get("recipe") or ""), "project": str(c.get("jobProject") or ""),
                        "params": jobs_params(c) or {}, **({"server": str(c["server"])} if c.get("server") else {})}}
    if c.get("target") == "activity":
        rec = {k: (_ref(c.get(k)) if k == "parent" else str(c.get(k) or "")) for k in ACTIVITY}
        return {"record": {**rec, "repeat": None, **({"tags": tags} if tags else {})}}
    src = from_line(c)
    every = " ".join(f"#{t}" for t in dict.fromkeys(_words(c.get("noteTags")) + list(tags)))
    return {"title": str(c.get("title") or "").strip(),
            "text": f"{every}\n\n{str(c.get('body') or '').strip()}\n" + (f"\n출처: {src}\n" if src else "")}


def blocked(c: dict) -> str:
    """Why yes cannot be pressed yet ('' when it can)."""
    t = c.get("target")
    if t == "note_delete":
        return "" if c.get("noteId") else "지울 노트가 없습니다"
    if t == "record_delete":
        return "" if c.get("svc") and c.get("key") and c.get("recordId") else "지울 기록이 없습니다"
    if t == "file_delete":
        return "" if c.get("files") else "옮길 파일이 없습니다"
    if t == "purchase":
        if bad := _misfits(c):
            return f"값의 형식이 맞지 않습니다: {', '.join(bad)}"
        return "" if c.get("mode") == "update" and (c.get("match") or {}).get("id") and _fill(c) else "채울 구매나 내용이 없습니다"
    if t == "tags":
        return "" if any(it["add"] for it in tag_items(c)) else "붙일 태그가 없습니다"
    if c.get("mode") == "todo_done":
        return "" if (c.get("match") or {}).get("id") and str(c.get("todo") or "").strip() else "체크할 노트와 할 일 줄이 필요합니다"
    if t == "job":
        return "" if c.get("recipe") and c.get("jobProject") and jobs_params(c) is not None \
            else "잡에는 recipe, project, 그리고 JSON으로 된 params가 필요합니다"
    if c.get("mode") == "update":
        ok = changes(c) if t == "activity" else str(c.get("body") or "").strip()
        return "" if ok else "바꿀 내용이 없습니다"
    if t == "activity":
        return "" if c.get("name") and re.fullmatch(r"\d{4}-\d{2}-\d{2}", str(c.get("start") or "")) \
            else "일정에는 이름과 시작 날짜(YYYY-MM-DD)가 필요합니다"
    if t == "note":
        return "" if str(c.get("title") or "").strip() else "노트에는 제목이 필요합니다"
    return "알 수 없는 종류입니다"


def current(c: dict, auth: str) -> dict:
    """The record an update is about, as its service has it now."""
    svc, proj = where(c)
    mid = str((c.get("match") or {}).get("id") or "")
    if c.get("target") == "note":
        return call(auth, "GET", f"/pp/{svc}/{proj}/api/notes/{urllib.request.quote(mid, safe='')}")
    key = "reports" if c.get("target") == "purchase" else "activities"
    rec = next((x for x in call(auth, "GET", f"/pp/{svc}/{proj}/api/data").get(key) or []
                if str(x.get("id")) == mid and (key == "activities" or x.get("kind") == "purchase")), None)
    if not rec:
        raise Refused("가리키는 기록이 이제 없습니다")
    return rec


def _note_path(proj: str, nid: str) -> str:
    return f"/pp/note/{proj}/api/notes/{urllib.request.quote(str(nid), safe='')}"


def retitle(c: dict, auth: str, title: str) -> dict:
    """An untitled note kept after all: it gets a title instead of going to the bin."""
    svc, proj = where(c)
    title = str(title or "").strip()[:200]
    if not title:
        raise Refused("제목이 비어 있습니다")
    try:
        call(auth, "PUT", _note_path(proj, c["noteId"]), {"title": title})
    except Refused:
        raise Refused("그 노트가 이제 없습니다") from None
    return {"svc": svc, "proj": proj, "id": str(c["noteId"]), "label": title}


def trash(c: dict, auth: str) -> dict:
    """A note or a record into its bin — only if it is still what the candidate showed (a note's
    body then, `excerpt`; a record whole, `snapshot`)."""
    svc, proj = where(c)
    if c.get("target") == "file_delete":
        # Moved, not erased, and only what no note names by now: the note service checks again.
        note = str(c.get("noteId") or "")
        got = call(auth, "POST", f"/pp/note/{proj}/api/files/unused/delete",
                   {"files": [{"note": note, "name": str(f.get("name") or "")} for f in c.get("files") or []]})
        n = len(got.get("deleted") or [])
        if not n:
            raise Refused("옮기지 않았습니다: 이 파일들은 이제 쓰지 않는 파일이 아닙니다. 노트가 쓰고 있거나(휴지통에 있는 "
                          "노트도 되살릴 수 있어 쓰는 것으로 봅니다) 파일이 없어졌습니다. 이 후보는 버림으로 닫아 주세요.")
        return {"svc": svc, "proj": proj, "id": note, "label": f".bin 으로 {n}개"}
    if c.get("target") == "record_delete":
        key, rid = str(c["key"]), str(c["recordId"])
        now = next((r for r in call(auth, "GET", f"/pp/{svc}/{proj}/api/data").get(key) or []
                    if isinstance(r, dict) and str(r.get("id")) == rid), None)
        if now is None:
            raise Refused("그 기록이 이제 없습니다")
        if json.dumps(now, sort_keys=True, ensure_ascii=False) != json.dumps(c.get("snapshot"), sort_keys=True, ensure_ascii=False):
            raise Refused("그사이 기록이 바뀌어 지우지 않았습니다. 그 서비스에서 열어 확인하세요.")
        call(auth, "POST", f"/pp/{svc}/{proj}/api/records/delete", {"key": key, "id": rid})
        return {"svc": svc, "proj": proj, "id": rid, "label": "휴지통"}
    try:
        n = call(auth, "GET", _note_path(proj, c["noteId"]))
    except Refused:
        raise Refused("그 노트가 이제 없습니다") from None
    if str(n.get("body") or "").strip() != str(c.get("excerpt") or "").strip():
        raise Refused("그사이 노트에 내용이 생겨 지우지 않았습니다. 노트를 열어 확인하세요.")
    call(auth, "DELETE", _note_path(proj, c["noteId"]))
    return {"svc": svc, "proj": proj, "id": str(c["noteId"]), "label": "휴지통"}


def add_tags(c: dict, auth: str, pick=None, more=None) -> dict:
    """Each picked item's tags (and `more`, more_tags) added where it is; what was done, and what was refused."""
    done, failed = [], []
    for i, it in enumerate(tag_items(c)):
        it["add"] = it["add"] + ((more or {}).get(str(i)) or [])
        if (pick is not None and i not in pick) or not it["add"]:
            continue
        svc, proj, rid = str(it["service"]), str(it.get("project") or main_project(str(it["service"]))), str(it["id"])
        try:
            if svc == "note":
                n = call(auth, "GET", _note_path(proj, rid))
                body = with_tags(str(n.get("body") or ""), it["add"])
                if body != n.get("body"):
                    call(auth, "PUT", _note_path(proj, rid), {"baseVersion": n["version"], "body": body})
            else:
                doc = call(auth, "GET", f"/pp/{svc}/{proj}/api/data")
                key, rec = next(((k, r) for k, rows in doc.items() if isinstance(rows, list)
                                 for r in rows if isinstance(r, dict) and str(r.get("id")) == rid), (None, None))
                if not rec:
                    raise Refused("그 기록이 이제 없습니다")
                have = [str(x) for x in rec.get("tags") or []]
                new = [x for x in it["add"] if x.lower() not in {h.lower() for h in have}]
                if new:
                    call(auth, "POST", f"/pp/{svc}/{proj}/api/records/update", {"key": key, "id": rid, "fields": {"tags": have + new}})
            done.append({"svc": svc, "proj": proj, "id": rid})
        except Refused as e:
            failed.append({"svc": svc, "proj": proj, "id": rid, "why": str(e)})
    if not done:
        raise Refused("; ".join(f"{f['svc']}/{f['id']}: {f['why']}" for f in failed) or "고른 항목이 없습니다")
    return {"svc": "", "proj": "", "id": "", "label": f"태그 {len(done)}건" + (f", 실패 {len(failed)}건" if failed else ""),
            "done": done, "failed": failed}


# A note's checkbox line, as note's TODO_RE reads it; its done and due marks as DONE_RE and DUE_RE.
_BOX = re.compile(r"^\s*[-*]\s+\[([ xX])\]\s(.*)$")
_DONE = re.compile(r"\s*[✓✅]\s*\d{4}-\d{1,2}-\d{1,2}")
_DUE = re.compile(r"\s*(?:»|📅|>>)\s*\d{4}-\d{1,2}-\d{1,2}")


def todo_place(body: str, todo: str) -> int:
    """The one line of `body` that is `- [ ] <todo>` word for word (its index). AlreadyDone when it is
    only there ticked (`- [x] <todo>`, a `✓ day` after it); Refused when it is not there or twice."""
    want = str(todo or "").strip()
    open_, done = [], []
    for i, ln in enumerate(str(body or "").splitlines()):
        m = _BOX.match(ln)
        if not m:
            continue
        if m.group(1) == " " and m.group(2).rstrip() == want:
            open_.append(i)
        elif m.group(1) != " " and _DONE.sub("", m.group(2)).rstrip() == want:
            done.append(i)
    if len(open_) == 1:
        return open_[0]
    if len(open_) > 1:
        raise Refused(f"노트에 같은 할 일 줄이 {len(open_)}개 있어 어느 것인지 정할 수 없습니다. 노트에서 직접 체크해 주세요.")
    if done:
        raise AlreadyDone("이미 체크된 할 일입니다.")
    raise Refused("그 할 일 줄이 노트에 없습니다(글이 바뀌었거나 지워졌습니다). 노트에서 확인해 주세요.")


def todo_done(c: dict, auth: str) -> dict:
    """Tick the candidate's todo line through note's own PUT /api/todos, which checks the line is still
    what was read and stamps the day; a line moved by an edit in between is read again, once."""
    svc, proj = where(c)
    nid = str(c["match"]["id"])
    for again in (False, True):
        try:
            n = call(auth, "GET", _note_path(proj, nid))
        except Refused:
            raise Refused("그 노트가 이제 없습니다") from None
        i = todo_place(n.get("body"), c.get("todo"))
        try:
            call(auth, "PUT", f"/pp/note/{proj}/api/todos",
                 {"id": nid, "line": i, "done": True, "text": _DUE.sub("", str(c["todo"])).strip()})
        except Refused:
            if again:
                raise
            continue                       # the note moved on between the read and the tick: read it again
        return {"svc": svc, "proj": proj, "id": nid, "label": "할 일 체크"}
    raise Refused("노트가 계속 바뀌어 체크하지 못했습니다")


def approve(c: dict, auth: str, pick=None, more=None, inbox=()) -> dict:
    """Make it where it goes; the `made` the candidate is saved with. `inbox`: every candidate, for the
    order of a note's updates."""
    why = blocked(c)
    if why:
        raise Refused(why)
    if c.get("mode") == "todo_done":
        return todo_done(c, auth)
    if c.get("target") in DELETES:
        return trash(c, auth)
    if c.get("target") == "tags":
        return add_tags(c, auth, pick, more)
    svc, proj = where(c)
    if not svc or not proj:
        raise Refused(f"{c.get('target')} 를 받을 서비스나 프로젝트가 없습니다")
    base = f"/pp/{svc}/{proj}/api"
    t = c.get("target")
    if c.get("mode") == "update":
        rid = str(c["match"]["id"])
        if t == "purchase":
            fields = fills(c, current(c, auth))
            if not fields:
                raise Refused("채울 칸이 이미 다 채워져 있습니다. 이 후보는 버림으로 닫아 주세요.")
            call(auth, "POST", f"{base}/records/update", {"key": "reports", "id": rid, "fields": fields})
        elif t == "activity":
            call(auth, "POST", f"{base}/records/update", {"key": "activities", "id": rid, "fields": changes(c)})
        else:
            n = current(c, auth)
            earlier = [x for x in inbox if x.get("status") == "approved" and x.get("target") == "note" and x.get("mode") == "update"
                       and str((x.get("match") or {}).get("id")) == rid and (x.get("made") or {}).get("proj", proj) == proj]
            call(auth, "PUT", f"{base}/notes/{urllib.request.quote(rid, safe='')}",
                 {"baseVersion": n["version"], "body": put_update(str(n["body"]), c, earlier)})
    elif t == "job":
        # Submitted as the person approving: the job is theirs, the agent only asked.
        rid = call(auth, "POST", f"{base}/submit", makes(c, [])["job"])["id"]
    elif t == "activity":
        rid = call(auth, "POST", f"{base}/records", {"key": "activities", "record": makes(c, project_tags(c, auth))["record"]})["record"]["id"]
    else:
        out = makes(c, project_tags(c, auth))
        n = call(auth, "POST", f"{base}/notes", {"title": out["title"]})
        call(auth, "PUT", f"{base}/notes/{urllib.request.quote(str(n['id']), safe='')}", {"baseVersion": n["version"], "body": out["text"]})
        rid = n["id"]
    return {"svc": svc, "proj": proj, "id": rid}


def title(c: dict) -> str:
    if c.get("target") == "tags":
        return str(c.get("title") or f"태그 {len(tag_items(c))}건")
    return str((c.get("title") if c.get("target") in ("note", "purchase") + DELETES else c.get("name")) or c.get("matchName")
               or c.get("subject") or "")


def actions(c: dict) -> list:
    """The buttons a candidate has where it stands."""
    s = c.get("status", "waiting")
    if s == "discarded":
        return ["restore"]
    if s not in ("waiting", "held"):           # held: sent back with comments, still up for a yes or no
        return []
    # A sender registered as not reading what is said back (sendsAs.holdable false) cannot be held;
    # a mail found to hold nothing new (checked) only when a sender would read the comment.
    hold = ["hold"] if (c.get("sendsAs") or {}).get("holdable", True) is not False else []
    if c.get("mode") == "checked":
        return ["check", *(hold if c.get("sender") else [])]
    if c.get("target") in DELETES:
        return ["trash", *hold, "discard"]    # a word that says it deletes, not "approve"
    if c.get("mode") == "todo_done":
        return ["done", *hold, "discard"]     # ticks a line, makes nothing
    return ["update" if c.get("mode") == "update" else "approve", *hold, "discard"]


def card(c: dict) -> dict:
    """One candidate as anything that shows the inbox draws it: no field it must know."""
    out = {"id": c.get("id"), "kind": "todo_done" if c.get("mode") == "todo_done" else c.get("target"), "title": title(c), "mode": c.get("mode") or "",
           "status": c.get("status", "waiting"), "from": c.get("from") or "", "date": c.get("date") or "",
           "createdAt": c.get("createdAt") or "",
           "subject": c.get("subject") or "", "remark": c.get("remark") or "", "actions": actions(c),
           "blocked": blocked(c) if c.get("status", "waiting") in ("waiting", "held") and c.get("mode") != "checked" else "",
           "goes": "/".join(where(c)), "attachments": c.get("attachments") or [], "decidedAt": c.get("decidedAt") or "",
           # Hold · comment: what the reviewers said, who sent it (to read them and resubmit), how many times.
           "comments": c.get("comments") or [], "sender": c.get("sender") or None, "round": c.get("round") or 0,
           "sendsAs": c.get("sendsAs") or None}
    # Where a yes makes it, and whether that may still be changed (POST /api/inbox/{id}/dest).
    svc, proj, why = placed(c)
    if svc:
        out["dest"] = {"svc": svc, "proj": proj, "set": set_of(svc, proj), "chosen": why == "chosen", "from": why,
                       "movable": movable(c)}
    # An untitled note up for the bin can be kept with a title instead (decide `retitle`).
    if c.get("target") == "note_delete" and "trash" in out["actions"]:
        out["retitle"] = True
    if c.get("made"):
        out["made"] = c["made"]
    if c.get("target") == "tags" and c.get("status") in ("approved", "discarded"):
        out["tagged"] = tagged(c)
    # Which purchase, and the photos already read for it: its sender does not read the same ones again.
    if c.get("target") == "purchase":
        out["purchase"] = {"id": str((c.get("match") or {}).get("id") or ""), "photos": c.get("photos") or []}
    # A job: what the inbox screen bundles it by (same recipe and project, sent close together) and
    # the order a bundle's yes goes in — the order they were sent (to the second; within one, by the
    # parameters, numbers as numbers), which becomes jobrun's queue order.
    if c.get("target") == "job":
        out["job"] = {"recipe": str(c.get("recipe") or ""), "project": str(c.get("jobProject") or ""),
                      "at": str(c.get("createdAt") or ""), "params": str(c.get("params") or "")}
    return out


def _size(n) -> str:
    n = int(n or 0)
    return f"{n} B" if n < 1024 else f"{n / 1024:.1f} KB" if n < 1 << 20 else f"{n / (1 << 20):.1f} MB"


def detail(c: dict, auth: str, mail: str) -> list:
    """What opening a candidate shows, as sections: {k, text} (mono text) or {k, rows: [[field, old, new]]}."""
    out = []
    try:
        if c.get("mode") == "todo_done":
            todo = str(c.get("todo") or "").strip()
            after = f"- [x] {_DUE.sub('', todo).strip()}{''.join(_DUE.findall(todo))} ✓ {date.today().isoformat()}"
            out.append({"k": "change", "title": str(c.get("title") or (c.get("match") or {}).get("id") or ""),
                        "rows": [["todo", f"- [ ] {todo}", after]]})
            try:
                todo_place(call(auth, "GET", _note_path(where(c)[1], str(c["match"]["id"]))).get("body"), todo)
            except AlreadyDone as e:
                out.append({"k": "remark", "text": str(e)})
        elif c.get("target") == "note_delete":
            out.append({"k": "deletes", "title": str(c.get("title") or ""), "text": str(c.get("excerpt") or "").strip() or "—"})
        elif c.get("target") == "file_delete":
            out.append({"k": "moves", "title": f"{where(c)[1]} · {c.get('noteId') or 'files/'}",
                        "text": "\n".join(f"{f.get('name')}  ({_size(f.get('bytes'))})" for f in c.get("files") or [])})
        elif c.get("target") == "record_delete":
            out.append({"k": "deletes", "title": f"{c.get('svc')}/{where(c)[1]} · {c.get('key')}",
                        "text": json.dumps(c.get("snapshot") or {}, ensure_ascii=False, indent=1)})
        elif c.get("target") == "tags":
            # `pick`: a waiting one's items can be left out (their indices go back with the decision).
            out.append({"k": "items", "pick": c.get("status", "waiting") == "waiting",
                        "rows": [{"i": i, "title": str(it.get("title") or it["id"]),
                                  "where": f"{it['service']}/{it.get('project') or main_project(str(it['service']))}",
                                  "add": it["add"], "more": (c.get("more") or {}).get(str(i)) or []} for i, it in enumerate(tag_items(c))]})
        elif c.get("mode") == "update" and (c.get("match") or {}).get("id"):
            cur = current(c, auth)
            if c.get("target") == "purchase":
                ch = fills(c, cur) if c.get("status", "waiting") in ("waiting", "held") else {}
                say = lambda v: "✓" if v is True else "" if _empty(v) else f"{v:,}" if isinstance(v, (int, float)) else str(v)
                out.append({"k": "change", "title": str(cur.get("goods") or title(c)),
                            "rows": [[name, say(cur.get(k)), say(ch.get(k, cur.get(k)))] for k, name in PURCHASE.items()
                                     if k in ch or not _empty(cur.get(k))]})
            elif c.get("target") == "activity":
                ch = changes(c)
                out.append({"k": "change", "title": str(cur.get("name") or ""),
                            "rows": [[k + tz(k), _show(cur.get(k)), _show(ch.get(k, cur.get(k)))]
                                     for k in UPDATABLE if k in ch or (k != "name" and cur.get(k))]})
            else:
                out.append({"k": "adds", "title": str(cur.get("title") or ""), "text": changes(c)["add"].strip()})
        elif c.get("mode") != "checked":
            m = makes(c, project_tags(c, auth))
            text = (f"{m['job']['recipe']}{' @ ' + m['job']['server'] if m['job'].get('server') else ''}\n"
                    f"project: {m['job']['project']}\n{json.dumps(m['job']['params'], ensure_ascii=False, indent=2)}"
                    if "job" in m else "\n".join(f"{k}: {', '.join(v) if isinstance(v, list) else _show(v)}{tz(k)}"
                                                 for k, v in m["record"].items() if v)
                    if "record" in m else f"{m['title']}\n\n{m['text']}")
            out.append({"k": "makes", "text": text})
    except Refused as e:
        out.append({"k": "error", "text": str(e)})
    if c.get("remark"):
        out.append({"k": "remark", "text": str(c["remark"])})
    if c.get("feedback"):
        out.append({"k": "feedback", "text": str(c["feedback"])})
    if mail or c.get("subject"):
        link = f"{GMAIL}#all/{c['threadId']}" if re.fullmatch(r"[0-9a-f]+", str(c.get("threadId") or "")) else ""
        out.append({"k": "mail", "text": mail, "link": link, "subject": c.get("subject") or "",
                    "attachments": c.get("attachments") or []})
    return out
