"""chat backend — one chat room per portal project.

The messages are the portal's (`/api/chat/*`, room "chat/<project>"): its chat window, unread
counts, mentions and rights work there, and a room can be talked in while this service is
stopped. Here is only what the room is (room.py).
"""
import os
from pathlib import Path
from threading import Lock

from fastapi import Body, Depends, FastAPI, HTTPException

import room
from lilak_portal_auth import is_admin_here, is_manager, say, signed_in
from rackstore.store import mount_spa

DATA = Path(os.environ.get("CHAT_DATA_DIR", "./data"))
DIST = Path(os.environ.get("CHAT_DIST_DIR", "./dist"))
LOCK = Lock()

app = FastAPI(title="chat")


def current(me: dict) -> dict:
    try:
        r = room.read(DATA)
    except (OSError, ValueError, KeyError, AttributeError, TypeError):
        raise HTTPException(500, say("방 정보를 읽지 못했습니다.", "The room's settings cannot be read.", me.get("lang")))
    if not room.may_enter(r, me.get("username") or ""):
        raise HTTPException(403, say("이 방은 주인만 볼 수 있습니다.", "Only its owner may see this room.", me.get("lang")))
    return r


def may_change(me: dict) -> bool:
    return is_manager(me) or is_admin_here(me)


@app.get("/api/room")
def get_room(me: dict = Depends(signed_in)) -> dict:
    return {**current(me), "can_change": may_change(me), "can_agent": is_manager(me)}


@app.put("/api/room")
def put_room(want: dict = Body(...), me: dict = Depends(signed_in)) -> dict:
    with LOCK:
        current(me)
        if not may_change(me) or (want.get("kind") == "agent" and not is_manager(me)):
            raise HTTPException(403, say("이 방을 바꿀 권한이 없습니다.", "You may not change this room.", me.get("lang")))
        try:
            room.change(DATA, want, me["username"])
        except ValueError:
            raise HTTPException(400, say("방 종류나 agent가 올바르지 않습니다.", "Not a kind of room or agent.", me.get("lang")))
    return get_room(me)


# Must stay last: the catch-all would shadow /api/*.
mount_spa(app, DIST, name="chat", idle=True)
