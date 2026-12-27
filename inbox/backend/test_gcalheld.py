"""Google syncs waiting in activities, as cards of the inbox: who sees them, in which inbox, what a yes sends,
and a plan that changed. activities itself is faked (nothing goes to Google).

    service_manager/.venv/bin/python lilak_rack/inbox/backend/test_gcalheld.py
"""
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

TMP = Path(tempfile.mkdtemp())
ROOT = TMP / "root"
os.environ.update(PORTAL_SECRET_KEY="test-secret", PORTAL_DATA_ROOT=str(ROOT), INBOX_DATA_DIR=str(TMP / "data"),
                  INBOX_DIST_DIR=str(TMP / "dist"), INBOX_TIMER="0", PORTAL_PROJECT="mine")
os.environ.pop("PORTAL_PORT", None)
(TMP / "dist").mkdir()
(TMP / "dist" / "index.html").write_text("<html></html>")
sys.path.insert(0, str(Path(__file__).parent))
sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "lilak_portal_auth"))

from fastapi.testclient import TestClient      # noqa: E402

import approve as ap                           # noqa: E402
import gcalheld as gh                          # noqa: E402
import main                                    # noqa: E402

for p in ("inbox/projects/mine", "inbox/projects/other", "activities/projects/acts", "_portal"):
    (ROOT / p).mkdir(parents=True)
(ROOT / "inbox" / "service.json").write_text('{"entry_project": "other"}')
(ROOT / "activities" / "service.json").write_text('{"entry_project": "acts"}')
SETS = ROOT / "_portal" / "share_sets.json"
IN_SET = json.dumps({"sets": [{"name": "s", "members": {"inbox": "mine", "activities": "acts"}}]})
HELD = {"side": "main", "sig": "s1", "why": "지울 것이 5건", "since": "2026-12-22T07:22:00+09:00", "counts": {"delete_google": 5, "update_here": 1},
        "ops": [*({"op": "delete_google", "name": f"휴가 {i}", "when": "2026-12-24"} for i in range(5)), {"op": "update_here", "name": "회의"}]}


class Held(unittest.TestCase):
    def setUp(self):
        SETS.write_text(IN_SET)
        gh._kept.clear(), gh._newer.clear()
        self.me = {"authenticated": True, "username": "boss", "role": "manager", "via": None}
        main.app.dependency_overrides[main.signed_in] = lambda: self.me
        self.c = TestClient(main.app, headers={"Authorization": "Bearer x"})
        self.sent, self.held, self.plan = [], [dict(HELD)], dict(HELD)
        self.was = ap.call, gh._running
        ap.call, gh._running = self.fake, lambda proj: True

    def tearDown(self):
        ap.call, gh._running = self.was
        main.app.dependency_overrides.clear()

    def fake(self, auth, method, path, body=None, timeout=30):
        self.sent.append((method, path.rsplit("/", 1)[1], body))
        self.assertTrue(path.startswith("/pp/activities/acts/api/gcal/"))
        if path.endswith("/held"):
            return self.held
        if path.endswith("/plan"):
            return {"side": "main", "counts": self.plan["counts"], "ops": self.plan["ops"], "sig": self.plan["sig"]}
        if (body["counts"], body["sig"]) != (self.plan["counts"], self.plan["sig"]):
            e = ap.Refused("바뀜")
            e.code = 409
            raise e
        self.held = []
        return {"log": ["구글에서 지움: 휴가 0"]}

    def cards(self):
        return self.c.get("/api/pending").json()["items"]

    def yes(self, cid, action="approve"):
        return self.c.post(f"/api/inbox/{cid}/decide", json={"action": action})

    def test_a_card_with_its_numbers_and_names(self):
        c, = self.cards()
        self.assertEqual((c["kind"], c["actions"], c["does"], c["date"]), ("gcal", ["approve"], {"delete": 5, "make": 0, "change": 1}, "2026-12-22"))
        self.assertIn("행사용", c["title"])
        self.assertEqual(self.c.get("/api/badge").json(), {"count": 1})
        s = {x["k"]: x["text"] for x in self.c.get(f"/api/inbox/{c['id']}").json()["sections"]}
        self.assertEqual(list(s), ["why", "gc_delete", "gc_change"])
        self.assertTrue("구글에서 지움 (5)" in s["gc_delete"] and "휴가 4 · 2026-12-24" in s["gc_delete"] and "회의" in s["gc_change"])
        self.assertEqual(len(self.c.get("/api/gcal-held").json()), 1)
        self.assertEqual([m for m, *_ in self.sent], ["GET"])             # asked once, kept for the rest
        self.assertNotIn("inbox", main.DOC.read() and {k for k, v in main.DOC.read().items() if v})      # nothing written here

    def test_only_a_manager_themself_and_only_one_inbox(self):
        for me in ({"role": "user"}, {"via": "mcp-x"}):
            self.me = {"authenticated": True, "username": "u", "role": "manager", "via": None, **me}
            self.assertEqual(self.cards(), [])
            self.assertEqual(self.yes("gcal-main-" + "0" * 12).status_code, 409)
        self.me = {"authenticated": True, "username": "boss", "role": "admin", "via": None}
        SETS.write_text('{"sets": []}')                     # in no set: the inbox's own main project ("other"), not this one
        self.assertEqual(self.cards(), [])
        self.assertEqual(self.sent, [])

    def test_quiet_when_activities_is_away(self):
        gh._running = lambda proj: False
        self.assertEqual((self.cards(), self.sent), ([], []))
        gh._running, gh._kept = lambda proj: True, {}

        def down(*a, **k):
            self.sent.append("x")
            raise ap.Refused("502")
        ap.call = down
        self.assertEqual(self.cards() + self.cards(), [])
        self.assertEqual(len(self.sent), 1)                 # not asked again at once
        self.assertFalse(self.was[1]("acts"))               # no .port: not running

    def test_a_yes_sends_what_was_seen(self):
        c, = self.cards()
        self.assertEqual(self.yes(c["id"], "discard").status_code, 409)
        self.assertEqual(self.yes(c["id"]).status_code, 200)
        self.assertEqual(self.sent[-1], ("POST", "apply", {"side": "main", "counts": HELD["counts"], "sig": "s1"}))
        self.assertEqual(self.cards(), [])

    def test_a_plan_that_changed_is_shown_anew(self):
        c, = self.cards()
        self.plan = {"sig": "s2", "counts": {"delete_google": 2}, "ops": HELD["ops"][:2]}
        r = self.yes(c["id"])
        self.assertEqual(r.status_code, 409)
        new, = self.cards()
        self.assertEqual(new["does"], {"delete": 2, "make": 0, "change": 0})
        self.assertNotEqual(new["id"], c["id"])
        self.assertEqual(self.yes(c["id"]).status_code, 409)                # the old card is no yes to the new plan
        self.assertEqual(self.yes(new["id"]).status_code, 200)
        # Same numbers, other records: the card seen before is not a yes to these.
        self.held, self.plan = [dict(HELD)], dict(HELD)
        gh._kept.clear()
        c, = self.cards()
        self.held = [{**HELD, "ops": [{"op": "delete_google", "name": "다른 것"}]}]
        n = len([x for x in self.sent if x[1] == "apply"])
        self.assertEqual(self.yes(c["id"]).status_code, 409)
        self.assertEqual(len([x for x in self.sent if x[1] == "apply"]), n)

    def test_what_failed_is_said(self):
        c, = self.cards()
        ok = ap.call
        ap.call = lambda a, m, p, b=None, timeout=30: {"log": ["실패: delete_google 휴가 1 — 500"]} if p.endswith("/apply") else ok(a, m, p, b)
        r = self.yes(c["id"])
        self.assertEqual(r.status_code, 502)
        self.assertIn("1건", r.json()["detail"])


if __name__ == "__main__":
    unittest.main()
