"""What a chat room is, beside its messages (those stay in the portal's own chat, `/api/chat/*`).

There are no kinds of room: one with an agent connected is an agent room (2027-01-01). Files in the
project's folder, each there only when it says something, and neither changes the other:
  room.json  {"agent": "claude" | "codex", "by": username}  the agent connected, and who connected it
             (it acts with that account's rights). The portal reads it too (chat.py `_agent`).
  .owner     the username the room is private to. The portal reads it too (permissions.owner_allows):
             only that account enters, and who was asked in. Not there: whoever may enter the project.
  .opened    when a private room was opened (the file's time): the portal keeps what was said before out of
             the groups' notes (room_tidy.py).
The groups and the people asked in are the portal's (`.access.json`, service_manager app/rooms.py), which also
judges them before a request gets here; read here only so its answer is not refused again.
"""
import json
import os
from pathlib import Path

AGENTS = ("claude", "codex")


def read(folder: Path) -> dict:
    """The room. A file that is there but cannot be read raises, so a private room never opens by accident."""
    own, info = folder / ".owner", folder / "room.json"
    r = json.loads(info.read_text("utf-8")) if info.exists() else {}
    return {"agent": r.get("agent") or "", "by": r.get("by") or "", "owner": own.read_text("utf-8").strip() if own.exists() else None,
            "asked": _asked(folder)}


def _asked(folder: Path) -> list:
    try:
        return list(json.loads((folder / ".access.json").read_text("utf-8")).get("people") or {})
    except (OSError, ValueError, AttributeError, TypeError):
        return []


def may_enter(room: dict, username: str) -> bool:
    return room["owner"] is None or (bool(username) and username in (room["owner"], *room["asked"]))


def _put(path: Path, text: str) -> None:
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text(text, "utf-8")
    os.replace(tmp, path)


def change(folder: Path, want: dict, username: str) -> None:
    """`agent`: connect one ('' takes it off); `private`: only `username` sees the room, or whoever may enter.
    Only what is in `want` changes. ValueError: nothing asked, or not a value it can have."""
    agent, private = want.get("agent"), want.get("private")
    if not username or (agent is None and private is None) or agent not in (None, "", *AGENTS) or private not in (None, True, False):
        raise ValueError("agent/private")
    if agent:
        _put(folder / "room.json", json.dumps({"agent": agent, "by": username}))
    elif agent == "":
        (folder / "room.json").unlink(missing_ok=True)
    if private:
        _put(folder / ".owner", username)
        (folder / ".opened").unlink(missing_ok=True)
    elif private is False:
        if (folder / ".owner").exists():
            _put(folder / ".opened", "")
        (folder / ".owner").unlink(missing_ok=True)
