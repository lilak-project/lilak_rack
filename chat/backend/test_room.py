"""cd lilak_rack/chat/backend && ../../../service_manager/.venv/bin/python test_room.py"""
import os
import tempfile
from pathlib import Path

os.environ["CHAT_DATA_DIR"] = tempfile.mkdtemp()
from fastapi.testclient import TestClient      # noqa: E402

import main                                     # noqa: E402
from lilak_portal_auth import signed_in         # noqa: E402

c = TestClient(main.app)


def as_(name, role="manager"):
    main.app.dependency_overrides[signed_in] = lambda: {"authenticated": True, "username": name, "role": role, "lang": "en"}


assert c.get("/api/room").status_code == 401
as_("kim", "user")
assert (c.get("/api/room").json()["agent"], c.get("/api/room").json()["owner"]) == ("", None)
assert c.put("/api/room", json={"agent": ""}).status_code == 403                # no right to change it
as_("ann")
for bad in ({}, {"agent": "x"}, {"private": "yes"}, {"kind": "people"}):
    assert c.put("/api/room", json=bad).status_code == 400, bad
r = c.put("/api/room", json={"agent": "claude", "by": "bob"}).json()
assert (r["agent"], r["by"], r["owner"]) == ("claude", "ann", None)             # who asked, never the body's
as_("bob")                                                                      # an agent connected shuts nobody out
assert c.get("/api/room").json()["agent"] == "claude"
as_("ann")
r = c.put("/api/room", json={"private": True}).json()
assert (r["agent"], r["owner"]) == ("claude", "ann")                            # the agent stays connected
as_("bob")                                                                      # another manager
assert c.get("/api/room").status_code == 403
assert c.put("/api/room", json={"private": False}).status_code == 403
(main.DATA / ".access.json").write_text('{"people": {"bob": "2027-01-01"}}')         # asked in: enters, changes nothing
r = c.get("/api/room").json()
assert (r["owner"], r["can_change"]) == ("ann", False)
for want in ({"private": True}, {"private": False}, {"agent": "codex"}, {"agent": ""}):
    assert c.put("/api/room", json=want).status_code == 403, want
as_("kim", "user")
assert c.get("/api/room").status_code == 403
(main.DATA / "room.json").write_text("{broken")                                 # unreadable: shut, not open
as_("ann")
assert c.get("/api/room").status_code == 500
(main.DATA / "room.json").write_text('{"agent": "codex", "by": "ann"}')
r = c.put("/api/room", json={"agent": ""}).json()
assert (r["agent"], r["owner"]) == ("", "ann")                                  # taking the agent off does not open the room
assert c.put("/api/room", json={"private": False}).json()["owner"] is None
assert (main.DATA / ".opened").exists()                                         # from here on it may go into the groups' notes
c.put("/api/room", json={"private": True}); assert not (main.DATA / ".opened").exists()
c.put("/api/room", json={"private": False})
as_("bob")
assert c.get("/api/room").status_code == 200
print("ok", Path(__file__).name)
