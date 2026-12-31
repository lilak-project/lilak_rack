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
assert c.get("/api/room").json()["kind"] == "people"
assert c.put("/api/room", json={"kind": "people"}).status_code == 403          # no right to change it
as_("ann")
assert c.put("/api/room", json={"kind": "agent", "agent": "x"}).status_code == 400
r = c.put("/api/room", json={"kind": "agent", "agent": "claude", "owner": "bob"}).json()
assert (r["kind"], r["owner"], r["agent"]) == ("agent", "ann", "claude")        # the owner is who asked, never the body's
as_("bob")                                                                      # another manager
assert c.get("/api/room").status_code == 403
assert c.put("/api/room", json={"kind": "people"}).status_code == 403
(main.DATA / "room.json").write_text("{broken")                                                  # unreadable: shut, not open
as_("ann")
assert c.get("/api/room").status_code == 500
assert c.put("/api/room", json={"kind": "people"}).status_code == 500
(main.DATA / "room.json").write_text('{"agent": "codex"}')
assert c.put("/api/room", json={"kind": "people"}).json()["kind"] == "people"
as_("bob")
assert c.get("/api/room").status_code == 200
print("ok", Path(__file__).name)
