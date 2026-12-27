"""conference backend — one conference per portal project (nusym2027 first).

The document holds `participants` (stage 2 adds tracks, sessions, slots and
contributions beside them) and `settings` (which holds the service's own roles,
roles.py). Every write the store's routes make passes roles.guard. A record's files
go through rackstore's uploads (the project's uploads/ folder).
"""
import os
from pathlib import Path

from fastapi import Depends, FastAPI, HTTPException

from lilak_portal_auth import say, signed_in
from rackstore.store import Document, mount_spa, mount_uploads
from roles import ROLES, guard, role_of
from secure import mount_secure
from seed import seed_tasks

DATA = Path(os.environ.get("CONFERENCE_DATA_DIR", "./data"))
PROJECT = os.environ.get("PORTAL_PROJECT", "")
DIST = Path(os.environ.get("CONFERENCE_DIST_DIR", "./dist"))

DOC = Document(DATA / "data.json", keys=("participants", "tasks", "marks", "settings"), keep_days=30)

# A project with no tasks yet gets the default ones once (default_tasks.json), so a new
# conference starts with the usual steps; settings.tasksSeeded keeps it from coming back
# after someone deletes them.
seed_tasks(DOC, Path(__file__).with_name("default_tasks.json"))

app = FastAPI(title="conference")
DOC.mount(app, project=PROJECT, guard=guard)


def role(me: dict) -> str:
    with DOC.lock:
        return role_of(me, DOC.read().get("settings") or {})


def not_viewer(me: dict = Depends(signed_in)) -> dict:
    """A file may be added by anyone who may change the records."""
    if role(me) == "viewer":
        raise HTTPException(403, say("이 학회에서는 읽기만 할 수 있습니다.", "You can only read this conference.", me.get("lang")))
    return me


mount_uploads(app, DATA / "uploads", writer=not_viewer)
# The sensitive bundle: its own store, routes, files and access log (secure.py). Before
# the catch-all, as every /api/ route.
mount_secure(app, DATA, role)


@app.get("/api/role")
def my_role(me: dict = Depends(signed_in)) -> dict:
    """The caller's role here, for the screen to show only what it can use."""
    return {"role": role(me), "roles": list(ROLES)}


# Must stay last: the catch-all would shadow /api/*.
mount_spa(app, DIST, name="conference", idle=True)
