"""conference: the service's own roles, and the sensitive bundle, are enforced by the server, not only the screen.

    service_manager/.venv/bin/python lilak_rack/tests/test_conference_roles.py
"""
import os
import sys
import tempfile
import time
import unittest
from pathlib import Path

TMP = Path(tempfile.mkdtemp())
os.environ["PORTAL_SECRET_KEY"] = "test-secret"
os.environ["PORTAL_DATA_ROOT"] = str(TMP / "data")
os.environ["CONFERENCE_DATA_DIR"] = str(TMP / "proj")
os.environ.pop("PORTAL_PORT", None)
HERE = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(HERE / "conference" / "backend"), str(HERE / "rackstore")]

from fastapi.testclient import TestClient    # noqa: E402
from jose import jwt                         # noqa: E402


def auth(email, role="user"):
    return {"Authorization": "Bearer " + jwt.encode(
        {"sub": email, "username": email.split("@")[0], "email": email, "role": role, "portal": True,
         "exp": time.time() + 600}, "test-secret", algorithm="HS256")}


ADMIN, LOC, PROG, VIEW, BOSS = (auth("a@x"), auth("l@x"), auth("p@x"), auth("v@x"), auth("m@x", "manager"))


class Roles(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        data = Path(os.environ["PORTAL_DATA_ROOT"])
        (data / "_portal").mkdir(parents=True)
        (data / "_portal" / "secret.key").write_text("test-secret")
        import main
        cls.c = TestClient(main.app)
        # a portal manager is admin from the start, and gives the roles
        v = cls.c.get("/api/data", headers=BOSS).json()["version"]
        r = cls.c.put("/api/data", json={"baseVersion": v, "settings": {"roles": {"a@x": "admin", "l@x": "loc", "p@x": "program"}}}, headers=BOSS)
        assert r.status_code == 200, r.text

    def put(self, who, body):
        v = self.c.get("/api/data", headers=who).json()["version"]
        return self.c.put("/api/data", json={"baseVersion": v, **body}, headers=who)

    def test_each_role_is_told_its_role(self):
        got = {k: self.c.get("/api/role", headers=h).json()["role"] for k, h in
               {"a": ADMIN, "l": LOC, "p": PROG, "v": VIEW, "m": BOSS}.items()}
        self.assertEqual(got, {"a": "admin", "l": "loc", "p": "program", "v": "viewer", "m": "admin"})

    def test_writes_by_role(self):
        one = {"participants": [{"id": "p1", "person": {"label": "Kim"}, "attend": "invite"}]}
        self.assertEqual(self.put(VIEW, one).status_code, 403, "a viewer only reads")
        self.assertEqual(self.put(PROG, one).status_code, 403, "the programme committee does not change participants")
        self.assertEqual(self.put(LOC, one).status_code, 200, "LOC changes participants")
        self.assertEqual(self.c.post("/api/records", json={"key": "participants", "record": {"id": "p2"}}, headers=VIEW).status_code, 403)
        self.assertEqual(self.c.post("/api/records/delete", json={"key": "participants", "id": "p1"}, headers=PROG).status_code, 403)

    def test_only_an_admin_changes_roles(self):
        self.assertEqual(self.put(LOC, {"settings": {"roles": {"l@x": "admin"}}}).status_code, 403)
        self.assertEqual(self.put(ADMIN, {"settings": {"roles": {"a@x": "admin", "l@x": "loc", "p@x": "program", "v@x": "viewer"}}}).status_code, 200)

    def test_files_follow_the_roles(self):
        self.assertEqual(self.c.post("/api/uploads", params={"name": "a.png"}, content=b"\x89PNG", headers=VIEW).status_code, 403)
        self.assertEqual(self.c.post("/api/uploads", params={"name": "a.png"}, content=b"\x89PNG", headers=LOC).status_code, 200)

    def test_sensitive_bundle_is_admin_only_and_logged(self):
        rec = {"passportNo": "M1234567", "birthDate": "1990-01-02", "cardNo": "4111111111111111"}
        for who in (LOC, PROG, VIEW):
            self.assertEqual(self.c.put("/api/secure/p1", json=rec, headers=who).status_code, 403)
            self.assertEqual(self.c.get("/api/secure/p1", headers=who).status_code, 403)
            self.assertEqual(self.c.get("/api/secure/log", headers=who).status_code, 403)
            self.assertEqual(self.c.post("/api/secure/uploads", params={"name": "passport.pdf"}, content=b"%PDF", headers=who).status_code, 403)
        put = self.c.put("/api/secure/p1", json=rec, headers=ADMIN).json()
        self.assertNotIn("cardNo", put, "no card number is kept, whatever is sent")
        self.assertEqual(self.c.get("/api/secure/p1", headers=BOSS).json()["passportNo"], "M1234567")
        up = self.c.post("/api/secure/uploads", params={"name": "passport.pdf"}, content=b"%PDF", headers=ADMIN).json()
        self.assertEqual(self.c.get(f"/api/secure/uploads/{up['id']}/{up['name']}", headers=LOC).status_code, 403)
        self.assertEqual(self.c.get(f"/api/secure/uploads/{up['id']}/{up['name']}", headers=ADMIN).status_code, 200)
        # nowhere in the document, its search or its tags
        doc = self.c.get("/api/data", headers=ADMIN).text
        self.assertNotIn("M1234567", doc)
        self.assertNotIn("secure", self.c.get("/api/data", headers=ADMIN).json())
        # every request a line: who, what, about whom
        log = self.c.get("/api/secure/log", headers=ADMIN).json()
        self.assertEqual([x["what"] for x in log[:4]], ["file-read", "file-upload", "read", "write"])
        self.assertEqual({x["who"] for x in log[:4]}, {"a@x", "m@x"})
        # nothing of it outside the three sensitive paths (no daily backup, no history):
        # a second save would copy the first into backups/ if the store kept them
        self.c.put("/api/secure/p1", json={**rec, "note": "again"}, headers=ADMIN)
        proj = Path(os.environ["CONFERENCE_DATA_DIR"])
        outside = [p for p in proj.rglob("*") if p.is_file() and not any(
            part in ("data_secure", "uploads_secure") for part in p.relative_to(proj).parts)
            and p.name != "secure_access.jsonl" and "M1234567" in p.read_text(errors="ignore")]
        self.assertEqual(outside, [])
        # and no daily copy of the store is made at all (it would hold yesterday's passports tomorrow)
        self.assertEqual(list((proj / "backups").glob("data_secure-*")), [])

    def test_task_statuses_by_role(self):
        tasks = [{"id": "abs", "name": "abstract", "program": True, "statuses": [{"key": "none"}, {"key": "oral", "done": True}]},
                 {"id": "visa", "name": "visa", "statuses": [{"key": "need"}, {"key": "granted", "done": True}]}]
        self.assertEqual(self.put(LOC, {"tasks": tasks}).status_code, 200, "LOC defines tasks")
        self.assertEqual(self.put(PROG, {"tasks": tasks[:1]}).status_code, 403, "the programme committee does not define tasks")
        mark = lambda t, st: {"id": f"p1:{t}", "participant": "p1", "task": t, "status": st}
        self.assertEqual(self.put(VIEW, {"marks": [mark("visa", "granted")]}).status_code, 403, "a viewer only reads")
        self.assertEqual(self.put(PROG, {"marks": [mark("visa", "granted")]}).status_code, 403, "not a programme task")
        self.assertEqual(self.put(PROG, {"marks": [mark("abs", "oral")]}).status_code, 200, "a programme task")
        self.assertEqual(self.put(LOC, {"marks": [mark("abs", "oral"), mark("visa", "granted")]}).status_code, 200, "LOC moves any task")
        self.assertEqual(self.put(PROG, {"marks": [mark("abs", "none")]}).status_code, 403, "removing the visa mark is not the committee's")

    def test_default_tasks_go_in_once(self):
        import json
        from rackstore.store import Document
        from seed import seed_tasks
        d = Document(TMP / "seed" / "data.json", keys=("participants", "tasks", "marks", "settings"))
        f = TMP / "defaults.json"
        f.write_text(json.dumps([{"id": "indico", "name": "Indico"}, {"id": "visa", "name": "Visa"}]))
        self.assertTrue(seed_tasks(d, f))
        self.assertEqual([(t["id"], t["order"]) for t in d.read()["tasks"]], [("indico", 1), ("visa", 2)])
        d.write({"tasks": []}, "x", replaces=d.read())
        self.assertFalse(seed_tasks(d, f), "deleted tasks do not come back")


if __name__ == "__main__":
    unittest.main()
