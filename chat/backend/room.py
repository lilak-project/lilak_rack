"""What a chat room is, beside its messages (those stay in the portal's own chat, `/api/chat/*`).

Two files in the project's folder, neither there for a people room (whoever may enter the project):
  .owner     the portal username an agent room belongs to. The portal reads it too
             (permissions.owner_allows): only that account enters, because an agent acts on this computer.
  room.json  {"agent": "claude" | "codex"}
"""
import json
import os
from pathlib import Path

AGENTS = ("claude", "codex")


def read(folder: Path) -> dict:
    """The room. A file that is there but cannot be read raises, so a private room never opens by accident."""
    own, info = folder / ".owner", folder / "room.json"
    owner = own.read_text("utf-8").strip() if own.exists() else None
    if owner is None:
        return {"kind": "people", "owner": "", "agent": ""}
    return {"kind": "agent", "owner": owner, "agent": json.loads(info.read_text("utf-8"))["agent"]}


def may_enter(room: dict, username: str) -> bool:
    return room["kind"] == "people" or (bool(username) and room["owner"] == username)


def _put(path: Path, text: str) -> None:
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text(text, "utf-8")
    os.replace(tmp, path)


def change(folder: Path, want: dict, username: str) -> None:
    """Make it the room asked for by `username`, who becomes an agent room's owner. ValueError: no such kind or agent."""
    kind, agent = want.get("kind"), want.get("agent")
    if kind == "people":
        (folder / ".owner").unlink(missing_ok=True)
    elif kind == "agent" and agent in AGENTS and username:
        _put(folder / "room.json", json.dumps({"agent": agent}))
        _put(folder / ".owner", username)
    else:
        raise ValueError("kind/agent")
