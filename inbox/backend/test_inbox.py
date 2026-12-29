"""The inbox: dropped candidates taken in once and flattened
into records of the `inbox` class, kept undecided first then newest mail, an old discard dropped.

    service_manager/.venv/bin/python inbox/backend/test_inbox.py
"""
import copy
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

TMP = Path(tempfile.mkdtemp())
os.environ["PORTAL_SECRET_KEY"] = "test-secret"
os.environ["PORTAL_DATA_ROOT"] = str(TMP / "root")
os.environ["INBOX_DATA_DIR"] = str(TMP / "data")
os.environ["INBOX_DIST_DIR"] = str(TMP / "dist")
os.environ["INBOX_TIMER"] = "0"             # ticked by hand here
os.environ.pop("PORTAL_PORT", None)
(TMP / "dist").mkdir()
(TMP / "dist" / "index.html").write_text("<html></html>")
sys.path.insert(0, str(Path(__file__).parent))
sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "lilak_portal_auth"))   # the package, not its repo folder

import main                                    # noqa: E402
import approve as ap                           # noqa: E402


class Inbox(unittest.TestCase):
    def test_an_activitys_clock_times_say_they_are_korean(self):
        import approve
        self.assertEqual([approve.tz(k) for k in ("startTime", "endTime", "talkTime", "start", "place")],
                         [" (KST)", " (KST)", " (KST)", "", ""])

    def test_take_in_flatten_order_prune(self):
        main.DROP.mkdir(parents=True, exist_ok=True)
        (main.DROP / "a.json").write_text(json.dumps({
            "id": "a", "target": "note", "createdAt": "2026-10-31T10:00:00+09:00",
            "fields": {"title": "T", "tags": "#x #y", "body": "b"}, "source": {"from": "kim", "date": "2026-10-30", "subject": "S"}}))
        (main.DROP / "b.json").write_text(json.dumps({"id": "b", "target": "activity", "createdAt": "2026-10-31T09:00:00+09:00",
                                                      "fields": {"name": "Talk", "start": "2026-11-02"}}))
        (main.DROP / "bad.json").write_text("{half")
        self.assertTrue(main.tick())
        inbox = main.DOC.read()["inbox"]
        self.assertEqual([c["id"] for c in inbox], ["b", "a"])                       # newest first (b: no mail date, its day in)
        a = inbox[1]
        self.assertEqual((a["title"], a["noteTags"], a["from"], a["subject"], a["status"]), ("T", "#x #y", "kim", "S", "waiting"))
        self.assertNotIn("fields", a)
        self.assertTrue((main.DROP / "bad.json").exists())                           # half-written: next tick
        self.assertFalse(main.tick())                                                # nothing new
        # Decided ones go after the waiting; a discard older than the keep is dropped.
        with main.DOC.lock:
            d = main.DOC.read()
            n = copy.deepcopy(d)
            n["inbox"][0].update(status="approved", decidedAt="2026-10-31T11:00:00+09:00")
            n["inbox"][1].update(status="discarded", decidedAt="2000-01-01T00:00:00+09:00")
            main.DOC.write(n, replaces=d)
        main.tick()
        self.assertEqual([(c["id"], c["status"]) for c in main.DOC.read()["inbox"]], [("b", "approved")])

    def test_mail_stays_out_of_the_document_and_is_asked_for(self):
        main.DROP.mkdir(parents=True, exist_ok=True)
        (main.DROP / "m.json").write_text(json.dumps({"id": "m", "target": "note", "createdAt": "2026-11-03T10:00:00+09:00", "fields": {"title": "M"},
            "source": {"from": "kim", "threadId": "1a0f", "attachments": ["a.pdf"], "text": "hello"}}))
        main.tick()
        m = next(c for c in main.DOC.read()["inbox"] if c["id"] == "m")
        self.assertEqual((m["threadId"], m["attachments"]), ("1a0f", ["a.pdf"]))
        self.assertNotIn("text", m)
        self.assertEqual(main.inbox_mail("m", {})["text"], "hello")
        self.assertEqual(main.inbox_mail("nobody", {})["text"], "")
        with self.assertRaises(main.HTTPException):
            main.inbox_mail("../x", {})
        with main.DOC.lock:                                                          # leave the inbox as it was
            d = main.DOC.read()
            main.DOC.write({**d, "inbox": [c for c in d["inbox"] if c["id"] != "m"]}, replaces=d)

    def test_feedback_logged_once_decided_once_per_wording(self):
        def lines():
            return [json.loads(x) for x in main.FEEDBACK.read_text(encoding="utf-8").splitlines()] if main.FEEDBACK.exists() else []
        before = len(lines())
        row = {"id": "f", "status": "waiting", "feedback": "미팅이면 일정으로", "subject": "s"}
        main._log_feedback([row])
        self.assertEqual(len(lines()), before)                                       # not decided yet
        row["status"] = "discarded"
        main._log_feedback([row])
        main._log_feedback([row])
        self.assertEqual(len(lines()), before + 1)
        self.assertEqual(lines()[-1]["feedback"], "미팅이면 일정으로")
        row["feedback"] = "다시 쓴 말"
        main._log_feedback([row])
        self.assertEqual(len(lines()), before + 2)

    def test_badge_counts_what_is_still_to_be_decided(self):
        with main.DOC.lock:
            d = main.DOC.read()
            main.DOC.write({**d, "inbox": [{"id": "w1", "status": "waiting"}, {"id": "w2"}, {"id": "a", "status": "approved"},
                                           {"id": "d", "status": "discarded"}]}, replaces=d)
        self.assertEqual(main.badge({}), {"count": 2})
        with main.DOC.lock:
            d = main.DOC.read()
            main.DOC.write({**d, "inbox": []}, replaces=d)

    def test_undecided_first_then_newest_mail(self):
        rows = [
            {"id": "done-new", "status": "approved", "date": "2026-11-03"},
            {"id": "wait-old", "status": "waiting", "date": "2026-10-01"},
            {"id": "gone-mid", "status": "discarded", "date": "2026-10-28~30"},
            {"id": "wait-new", "status": "waiting", "date": "2026-11-02"},
            {"id": "done-old", "status": "checked", "createdAt": "2026-10-20T10:00:00+09:00"},
        ]
        self.assertEqual([c["id"] for c in main._order(rows)], ["wait-new", "wait-old", "done-new", "gone-mid", "done-old"])


class Decide(unittest.TestCase):
    """Cards, opening one, and deciding — the service calls made here (approve.py), faked."""

    def setUp(self):
        self.calls = []

        def fake(auth, method, path, body=None):
            self.calls.append((method, path, body))
            if path.endswith("/api/notes") and method == "POST":
                return {"id": "n1", "version": "v1"}
            if "/api/notes/" in path and method == "GET":
                return {"id": "old", "title": "있던 노트", "version": "v7", "body": "본문\n"}
            if path.endswith("/api/records"):
                return {"record": {"id": "a1"}}
            if path.endswith("/api/submit"):
                return {"id": "j1"}
            if "activities" in path and path.endswith("/api/data"):
                return {"activities": [{"id": "act", "name": "TAMU", "place": "College Station"}]}
            if "project_manager" in path:
                return {"projects": [{"id": "p1", "tags": ["STARK"]}]}
            return {}
        self.real, ap.call = ap.call, fake
        self.addCleanup(lambda: setattr(ap, "call", self.real))
        main.app.dependency_overrides[main.signed_in] = lambda: {"authenticated": True, "username": "u"}
        self.addCleanup(main.app.dependency_overrides.clear)
        self.put([
            {"id": "n", "target": "note", "status": "waiting", "title": "T", "body": "b", "noteTags": "#x",
             "project": {"svc": "project_manager", "proj": "projects", "id": "p1"}, "destProj": "notes-job", "from": "kim"},
            {"id": "u", "target": "activity", "status": "waiting", "mode": "update", "match": {"id": "act"}, "place": "Houston",
             "destProj": "activities"},
            {"id": "j", "target": "job", "status": "waiting", "recipe": "scan", "jobProject": "AToM-X", "params": '{"run": 1}',
             "destProj": "jobboard"},
            {"id": "bad", "target": "activity", "status": "waiting", "name": "no date"},
            {"id": "c", "target": "note", "status": "waiting", "mode": "checked", "title": "nothing new"},
            {"id": "old", "target": "note", "status": "approved", "title": "done"},
        ])
        from fastapi.testclient import TestClient
        self.c = TestClient(main.app)

    def put(self, rows):
        with main.DOC.lock:
            d = main.DOC.read()
            main.DOC.write({**d, "inbox": rows}, replaces=d)

    def test_a_purchase_fills_only_what_is_still_empty(self):
        rec = {"id": "b1", "kind": "purchase", "goods": "", "vendor": "사람이 적음", "price": "", "currency": "KRW", "received": False, "receivedOn": ""}
        sent = []

        def fake(auth, method, path, body=None):
            if path.endswith("/records/update"):
                sent.append((path, body))
                rec.update(body["fields"])
                return {}
            return {"reports": [{**rec, "id": "b2", "kind": "trip_plan"}, dict(rec)]}
        ap.call = fake
        c = {"id": "buy", "target": "purchase", "status": "waiting", "mode": "update", "match": {"id": "b1"}, "destProj": "paperwork", "title": "IPA",
             "fill": {"goods": "IPA", "vendor": "V", "price": 123400, "currency": "USD", "shipping": 0, "received": True, "receivedOn": "2026-12-23", "kind": "x"},
             "photos": ["f1"]}
        self.put([c, {**c, "id": "again"}, {**c, "id": "trip", "match": {"id": "b2"}}, {**c, "id": "none", "fill": {"kind": "x"}}])
        got = self.c.get("/api/inbox/buy").json()
        self.assertEqual((got["kind"], got["title"], got["actions"][0], got["purchase"], got["dest"]["movable"]),
                         ("purchase", "IPA", "update", {"id": "b1", "photos": ["f1"]}, False))
        rows = {r[0]: r[1:] for r in next(s for s in got["sections"] if s["k"] == "change")["rows"]}
        self.assertEqual((rows["가격"], rows["구매 업체"], rows["받음"]), (["", "123,400"], ["사람이 적음", "사람이 적음"], ["", "✓"]))
        r = self.c.post("/api/inbox/buy/decide", json={"action": "update"})
        self.assertEqual((r.status_code, r.json()["made"]), (200, {"svc": "paperwork", "proj": "paperwork", "id": "b1"}))
        self.assertEqual(sent, [("/pp/paperwork/paperwork/api/records/update", {"key": "reports", "id": "b1", "fields": {
            "goods": "IPA", "price": 123400, "shipping": 0, "received": True, "receivedOn": "2026-12-23", "currency": "USD"}})])
        for cid in ("again", "trip"):                              # all filled by now; not a purchase
            self.assertEqual(self.c.post(f"/api/inbox/{cid}/decide", json={"action": "update"}).status_code, 502, cid)
        self.assertTrue(self.c.get("/api/inbox/none").json()["blocked"])
        # a value of the wrong kind is never written, whatever else is right beside it; nor one that is no update
        rec.update(goods="", price="", bought="", received=False, qty="")
        bad = [{"goods": {"a": 1}}, {"goods": "x" * 2001}, {"price": "abc"}, {"price": True}, {"price": float("nan")}, {"qty": -3}, {"qty": 1.5},
               {"bought": ["x"]}, {"bought": "2026-02-30"}, {"received": "yes"}, {"currency": "BTC", "price": 1}]
        self.put([{**c, "id": f"bad{i}", "fill": {"memo": "ok", **f}} for i, f in enumerate(bad)] + [{**c, "id": "new", "mode": "new"}])
        for cid in [*(f"bad{i}" for i in range(len(bad))), "new"]:
            self.assertTrue(ap.blocked(self.status(cid)), cid)
            self.assertGreaterEqual(self.c.post(f"/api/inbox/{cid}/decide", json={"action": "update"}).status_code, 400, cid)
        self.assertEqual(len(sent), 1)

    def status(self, cid):
        return next(c for c in main.DOC.read()["inbox"] if c["id"] == cid)

    def test_pending_cards_carry_what_to_draw_and_nothing_decided(self):
        got = self.c.get("/api/pending").json()
        self.assertEqual(got["count"], 5)
        cards = {x["id"]: x for x in got["items"]}
        self.assertNotIn("old", cards)
        self.assertEqual((cards["n"]["actions"], cards["n"]["goes"]), (["approve", "hold", "discard"], "note/notes-job"))
        self.assertEqual(cards["u"]["actions"], ["update", "hold", "discard"])
        self.assertEqual(cards["c"]["actions"], ["check"])
        self.assertTrue(cards["bad"]["blocked"])
        # A job card says what a bundle of jobs is grouped by and ordered by; other kinds carry nothing of it.
        self.assertEqual((cards["j"]["job"]["recipe"], cards["j"]["job"]["project"]), ("scan", "AToM-X"))
        self.assertIn("at", cards["j"]["job"])
        self.assertNotIn("job", cards["n"])

    def test_opening_shows_what_it_makes_or_changes(self):
        n = self.c.get("/api/inbox/n").json()["sections"]
        self.assertIn("#x #STARK", n[0]["text"])                                     # the project's tags join the note's
        u = self.c.get("/api/inbox/u").json()["sections"][0]
        self.assertEqual(u["k"], "change")
        self.assertIn(["place", "College Station", "Houston"], u["rows"])

    def test_approving_makes_it_where_it_goes_then_saves_where_it_went(self):
        r = self.c.post("/api/inbox/n/decide", json={"action": "approve"})
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual([(m, p) for m, p, _ in self.calls if "note" in p],
                         [("POST", "/pp/note/notes-job/api/notes"), ("PUT", "/pp/note/notes-job/api/notes/n1")])
        self.assertEqual((self.status("n")["status"], self.status("n")["made"]), ("approved", {"svc": "note", "proj": "notes-job", "id": "n1"}))
        self.c.post("/api/inbox/u/decide", json={"action": "update"})
        self.assertIn(("POST", "/pp/activities/activities/api/records/update",
                       {"key": "activities", "id": "act", "fields": {"place": "Houston"}}), self.calls)
        self.c.post("/api/inbox/j/decide", json={"action": "approve"})
        self.assertEqual(self.status("j")["made"]["id"], "j1")

    def test_a_notes_updates_stand_in_the_order_they_came_whatever_order_they_are_approved_in(self):
        start = "처음 글\n\n## 업데이트 2026-12-20\n\n- 손으로 쓴 것\n\n## 메모\n\n사람이 쓴 메모\n"
        note = {"id": "old", "title": "N", "version": "v", "body": start}

        def fake(auth, method, path, body=None):
            if method == "PUT":
                note["body"] = body["body"]
            return dict(note)
        ap.call = fake

        def up(cid, day, made, **k):
            return {"id": cid, "target": "note", "status": "waiting", "mode": "update", "match": {"id": "old"}, "destProj": "note",
                    "body": f"- 내용은 {cid} 입니다", "createdAt": made, **({"from": "kim", "date": day, "subject": "S"} if day else {}), **k}
        # Two of one mail thread made in one second (n2 before n10), one with no mail, one older than what is there.
        rows = [up("20261228-1710-n2", "2026-12-28", "2026-12-28T17:10:00+09:00"), up("20261228-1710-n10", "2026-12-28", "2026-12-28T17:10:00+09:00"),
                up("p-1", "", "2026-12-29T01:22:43+09:00"), up("20261219-1010-n1", "2026-12-18", "2026-12-19T10:10:00+09:00"),
                up("20261227-1010-n1", "2026-12-27", "2026-12-27T10:10:00+09:00")]
        order = ["처음 글", "20261219-1010-n1", "손으로 쓴 것", "사람이 쓴 메모", "20261227-1010-n1", "20261228-1710-n2", "20261228-1710-n10", "p-1"]
        for turn in ([0, 1, 2, 3, 4], [4, 3, 2, 1, 0], [2, 0, 4, 1, 3]):
            note["body"] = start
            self.put(copy.deepcopy(rows))
            for i in turn:
                r = self.c.post(f"/api/inbox/{rows[i]['id']}/decide", json={"action": "update"})
                self.assertEqual(r.status_code, 200, r.text)
            at = [note["body"].index(x) for x in order]
            self.assertEqual(at, sorted(at), (turn, note["body"]))
            self.assertIn("## 업데이트 2026-12-20\n\n- 손으로 쓴 것\n\n## 메모\n\n사람이 쓴 메모\n", note["body"])      # a person's text: untouched
            self.assertEqual(note["body"].count("## 업데이트 "), 6)
            self.assertNotIn("\n\n\n", note["body"])
        self.assertIn("## 업데이트 2026-12-18\n", note["body"])                       # the day it came, not the day of the yes

    def test_a_second_yes_while_the_first_is_making_it_is_refused(self):
        seen = []
        slow = ap.call

        def during(auth, method, path, body=None):
            if path.endswith("/api/notes") and method == "POST":      # the first yes is in the middle of making it
                seen.append(self.c.post("/api/inbox/n/decide", json={"action": "approve"}).status_code)
            return slow(auth, method, path, body)
        ap.call = during
        self.assertEqual(self.c.post("/api/inbox/n/decide", json={"action": "approve"}).status_code, 200)
        self.assertEqual(seen, [409])
        self.assertEqual(sum(1 for m, p, _ in self.calls if m == "POST" and p.endswith("/api/notes")), 1)
        self.assertEqual(main._MAKING, set())

    def test_what_cannot_be_done_is_refused(self):
        self.assertEqual(self.c.post("/api/inbox/bad/decide", json={"action": "approve"}).status_code, 502)
        self.assertEqual(self.c.post("/api/inbox/c/decide", json={"action": "approve"}).status_code, 409)   # only [확인]
        self.assertEqual(self.c.post("/api/inbox/old/decide", json={"action": "discard"}).status_code, 409)
        self.assertEqual(self.status("bad")["status"], "waiting")

    def test_decided_lists_the_latest_decision_first(self):
        self.c.post("/api/inbox/c/decide", json={"action": "check"})
        self.c.post("/api/inbox/n/decide", json={"action": "discard"})
        got = self.c.get("/api/decided").json()
        self.assertEqual(got["count"], 3)                                            # and "old", decided before
        self.assertEqual([x["id"] for x in got["items"]][:2], ["n", "c"])
        self.assertEqual(got["items"][0]["actions"], ["restore"])
        self.assertEqual(len(self.c.get("/api/decided?limit=1").json()["items"]), 1)

    def test_check_discard_restore(self):
        self.c.post("/api/inbox/c/decide", json={"action": "check"})
        self.assertEqual(self.status("c")["status"], "checked")
        self.c.post("/api/inbox/n/decide", json={"action": "discard"})
        self.assertEqual(self.status("n")["status"], "discarded")
        self.c.post("/api/inbox/n/decide", json={"action": "restore"})
        self.assertEqual((self.status("n")["status"], self.status("n")["made"]), ("waiting", None))
        self.assertEqual(self.calls, [])                                             # none of these reach a service


    def as_(self, user, via=""):
        main.app.dependency_overrides[main.signed_in] = lambda: {"authenticated": True, "username": user, "via": via}

    def test_hold_with_a_comment_its_sender_reads_and_resubmits(self):
        self.as_("kim", "mcp-kim")
        r = self.c.post("/api/propose", json={"record": {"target": "note", "title": "T", "body": "b", "status": "approved",
                                                         "sender": {"user": "boss"}, "from": "MCP kim"}})
        self.assertEqual(r.status_code, 200, r.text)
        cid = r.json()["id"]
        x = self.status(cid)
        self.assertEqual((x["status"], x["sender"], x["round"]), ("waiting", {"user": "kim", "via": "mcp-kim"}, 0))  # not the caller's say
        self.as_("me")
        self.assertEqual(self.c.post(f"/api/inbox/{cid}/decide", json={"action": "hold"}).status_code, 400)   # a hold says why
        got = self.c.post(f"/api/inbox/{cid}/decide", json={"action": "hold", "text": "제목을 고쳐 주세요"}).json()
        self.assertEqual((got["status"], got["actions"], got["comments"][0]["text"], got["comments"][0]["by"]),
                         ("held", ["approve", "hold", "discard"], "제목을 고쳐 주세요", "me"))       # still up for a yes or no
        pend = self.c.get("/api/pending").json()
        self.assertEqual((pend["held"], cid in [i["id"] for i in pend["items"]]), (1, True))   # with the waiting ones
        self.assertNotIn(cid, [i["id"] for i in self.c.get("/api/decided").json()["items"]])
        # Only its sender reads it as theirs and resubmits; another token of the same person does not.
        self.assertEqual(self.c.get("/api/mine").json()["count"], 0)
        self.assertEqual(self.c.post(f"/api/inbox/{cid}/resubmit", json={"fields": {"title": "X"}}).status_code, 403)
        self.as_("kim", "other-token")
        self.assertEqual(self.c.get("/api/mine").json()["count"], 0)
        self.as_("kim")                                                              # the person: everything theirs
        self.assertEqual([i["id"] for i in self.c.get("/api/mine?status=held").json()["items"]], [cid])
        self.as_("kim", "mcp-kim")
        mine = self.c.get("/api/mine").json()["items"][0]
        self.assertEqual(mine["comments"][0]["text"], "제목을 고쳐 주세요")
        r = self.c.post(f"/api/inbox/{cid}/resubmit", json={"fields": {"title": "T2", "status": "approved", "comments": []},
                                                            "text": "고쳤습니다"})
        self.assertEqual(r.status_code, 200, r.text)
        x = self.status(cid)
        self.assertEqual((x["title"], x["status"], x["round"], [c["text"] for c in x["comments"]]),
                         ("T2", "waiting", 1, ["제목을 고쳐 주세요", "고쳤습니다"]))
        self.assertEqual(self.c.post(f"/api/inbox/{cid}/resubmit", json={"fields": {}}).status_code, 409)  # waiting already
        self.as_("me")
        self.assertEqual(len(self.c.post(f"/api/inbox/{cid}/comment", json={"text": "좋아요"}).json()["comments"]), 3)
        self.assertIn("approve", self.c.get(f"/api/inbox/{cid}").json()["actions"])   # up for a yes again

    def test_where_it_goes_is_shown_and_can_be_chosen_before_a_yes(self):
        root = TMP / "root"
        for proj in ("notes-job", "notes-man", "zz"):
            (root / "note" / "projects" / proj).mkdir(parents=True, exist_ok=True)
        (root / "_portal").mkdir(parents=True, exist_ok=True)
        (root / "_portal" / "share_sets.json").write_text(json.dumps({"sets": [
            {"name": "job", "members": {"note": "notes-job"}}, {"name": "man", "members": {"note": "notes-man"}}]}))
        self.addCleanup(lambda: (root / "_portal" / "share_sets.json").unlink())
        d = self.c.get("/api/inbox/n").json()["dest"]
        self.assertEqual(d, {"svc": "note", "proj": "notes-job", "set": "job", "chosen": True, "from": "chosen", "movable": True})
        got = self.c.get("/api/inbox/n/places").json()
        self.assertEqual(got["items"], [{"proj": "notes-job", "set": "job"}, {"proj": "notes-man", "set": "man"},
                                        {"proj": "zz", "set": ""}])
        self.assertEqual(self.c.post("/api/inbox/n/dest", json={"proj": "nope"}).status_code, 400)
        self.assertEqual(self.c.post("/api/inbox/n/dest", json={"proj": "notes-man"}).json()["dest"]["set"], "man")
        self.c.post("/api/inbox/n/decide", json={"action": "approve"})
        self.assertIn(("POST", "/pp/note/notes-man/api/notes"), [(m, p) for m, p, _ in self.calls])   # made where it was put
        # A change to a record where it is, or one decided, stays put.
        self.assertFalse(self.c.get("/api/inbox/u").json()["dest"]["movable"])
        self.assertEqual(self.c.post("/api/inbox/u/dest", json={"proj": "zz"}).status_code, 409)
        self.assertEqual(self.c.post("/api/inbox/n/dest", json={"proj": "zz"}).status_code, 409)

    def test_with_no_place_chosen_it_goes_to_the_deciders_home(self):
        root = TMP / "root"
        for proj in ("notes-job", "notes-mine"):
            (root / "note" / "projects" / proj).mkdir(parents=True, exist_ok=True)
        asked = []

        class R:
            def __init__(self, body): self.body = body
            def __enter__(self): return self
            def __exit__(self, *a): return False
            def read(self, *a): return self.body

        real = ap.urllib.request.urlopen

        def fake(req, timeout=None):
            if "/api/account/home" in req.full_url:
                asked.append(req.get_header("Authorization"))
                return R(json.dumps({"project": {"Bearer me": "notes-mine", "Bearer other": "gone"}.get(req.get_header("Authorization"), "")}).encode())
            return real(req, timeout=timeout)
        ap.urllib.request.urlopen = fake
        self.addCleanup(lambda: setattr(ap.urllib.request, "urlopen", real))
        ap._HOME.clear()
        self.put([{"id": "m", "target": "note", "status": "waiting", "title": "from mail"},
                  {"id": "x", "target": "note", "status": "waiting", "title": "chosen", "destProj": "notes-job"}])
        me = {"Authorization": "Bearer me"}
        d = self.c.get("/api/inbox/m", headers=me).json()["dest"]
        self.assertEqual((d["proj"], d["from"], d["chosen"]), ("notes-mine", "home", False))
        self.assertEqual(self.c.get("/api/inbox/x", headers=me).json()["dest"]["from"], "chosen")      # a chosen place wins
        self.assertEqual(self.c.get("/api/inbox/m", headers={"Authorization": "Bearer other"}).json()["dest"]["from"], "main")  # not a project of note
        self.c.get("/api/pending", headers=me)
        self.assertEqual(asked.count("Bearer me"), 1)                                # kept for a while, not asked per card
        self.c.post("/api/inbox/m/decide", json={"action": "approve"}, headers=me)
        self.assertIn(("POST", "/pp/note/notes-mine/api/notes"), [(m, p) for m, p, _ in self.calls])

    def test_a_mail_tasks_dropped_candidate_reaches_its_token_and_can_be_resubmitted(self):
        (TMP / "root" / "_portal").mkdir(parents=True, exist_ok=True)
        (TMP / "root" / "_portal" / "senders.json").write_text(json.dumps({"senders": {
            "5": {"token": "mail-task", "status": "approved"}, "6": {"token": "pending", "status": "waiting"}}}))
        self.addCleanup(lambda: (TMP / "root" / "_portal" / "senders.json").unlink())
        self.put([])
        main.DROP.mkdir(parents=True, exist_ok=True)
        for cid, via, user in (("m1", "mail-task", ""), ("m2", "pending", "kim"), ("m3", "mail-task", "kim")):
            (main.DROP / f"{cid}.json").write_text(json.dumps({
                "id": cid, "target": "note", "mode": "checked", "createdAt": "2026-11-27T10:00:00+09:00",
                "fields": {"title": "T"}, "source": {"from": "pawel", "subject": "S", "threadId": "t1"},
                "sender": {"user": user, "via": via}}))
        main.tick()
        self.assertEqual(self.status("m1")["sender"], {"user": "", "via": "mail-task"})
        self.assertNotIn("sender", self.status("m2"))                             # not a registered sender
        self.as_("kim", "mail-task")
        self.assertEqual(sorted(i["id"] for i in self.c.get("/api/mine").json()["items"]), ["m1", "m3"])
        self.as_("kim")                                                              # no account named: the token's alone
        self.assertEqual([i["id"] for i in self.c.get("/api/mine").json()["items"]], ["m3"])
        self.as_("me")
        self.c.post("/api/inbox/m1/decide", json={"action": "hold", "text": "제목"})
        self.as_("kim", "mail-task")
        r = self.c.post("/api/inbox/m1/resubmit", json={"fields": {"title": "T2", "mode": "", "subject": "x", "threadId": "z"}})
        self.assertEqual(r.status_code, 200, r.text)
        x = self.status("m1")
        self.assertEqual((x["title"], x["mode"], x["subject"], x["threadId"], x["status"]), ("T2", "checked", "S", "t1", "waiting"))

    def test_candidates_stamped_with_a_tokens_old_name_still_reach_it_after_the_mcp_rename(self):
        """The portal renamed every token mcp-… (2026-12-11) and left {old: new} in senders.json:
        a waiting or held candidate sent as "mail-task" is still mcp-mail's (my_proposals, hold, revise)."""
        root = TMP / "root" / "_portal"
        root.mkdir(parents=True, exist_ok=True)
        (root / "senders.json").write_text(json.dumps({"senders": {"5": {"token": "mail-task", "status": "approved"}}}))
        self.addCleanup(lambda: (root / "senders.json").unlink())
        self.put([])
        main.DROP.mkdir(parents=True, exist_ok=True)
        for cid, user in (("o1", ""), ("o2", "kim")):
            (main.DROP / f"{cid}.json").write_text(json.dumps({
                "id": cid, "target": "note", "createdAt": "2026-12-10T10:00:00+09:00",
                "fields": {"title": "T"}, "source": {"from": "p", "subject": "S"}, "sender": {"user": user, "via": "mail-task"}}))
        main.tick()
        # the rename: the token is now mcp-mail, its old name an alias
        (root / "senders.json").write_text(json.dumps({"senders": {"5": {"token": "mcp-mail", "status": "approved"}},
                                                       "aliases": {"mail-task": "mcp-mail"}}))
        self.as_("kim", "mcp-mail")
        self.assertEqual(sorted(i["id"] for i in self.c.get("/api/mine").json()["items"]), ["o1", "o2"])
        self.as_("me")
        self.c.post("/api/inbox/o1/decide", json={"action": "hold", "text": "고쳐 주세요"})
        self.as_("kim", "mcp-mail")
        self.assertEqual([i["id"] for i in self.c.get("/api/mine?status=held").json()["items"]], ["o1"])
        r = self.c.post("/api/inbox/o1/resubmit", json={"fields": {"title": "T2"}})
        self.assertEqual(r.status_code, 200, r.text)
        self.as_("kim", "someone-else")                                              # another token still sees none
        self.assertEqual(self.c.get("/api/mine").json()["count"], 0)
        # a task that drops one more on its old name before it restarts: still its sender
        (main.DROP / "o3.json").write_text(json.dumps({"id": "o3", "target": "note", "createdAt": "2026-12-11T10:00:00+09:00",
            "fields": {"title": "T"}, "source": {"from": "p", "subject": "S"}, "sender": {"user": "", "via": "mail-task"}}))
        main.tick()
        self.as_("kim", "mcp-mail")
        self.assertIn("o3", [i["id"] for i in self.c.get("/api/mine").json()["items"]])

    def test_a_sender_that_reads_nothing_back_cannot_be_held(self):
        self.as_("kim", "MCP bot")
        never = {"name": "bot", "mode": "never", "holdable": False}
        cid = self.c.post("/api/propose", json={"record": {"target": "note", "title": "T", "sendsAs": never}}).json()["id"]
        card = self.c.get(f"/api/inbox/{cid}").json()
        self.assertEqual((card["sendsAs"], card["actions"]), (never, ["approve", "discard"]))
        self.assertEqual(self.c.post(f"/api/inbox/{cid}/decide", json={"action": "hold", "text": "x"}).status_code, 409)
        self.assertEqual(self.status(cid)["status"], "waiting")
        self.as_("kim")                                                              # a person, not the MCP: sendsAs dropped
        cid = self.c.post("/api/propose", json={"record": {"target": "note", "title": "T", "sendsAs": never}}).json()["id"]
        self.assertEqual((self.status(cid).get("sendsAs"), "hold" in self.c.get(f"/api/inbox/{cid}").json()["actions"]), (None, True))


class Kinds(unittest.TestCase):
    """note_delete (into the bin, only if still as shown) and tags (each picked item's tags added)."""

    def setUp(self):
        self.calls, self.body = [], ""

        def fake(auth, method, path, body=None):
            self.calls.append((method, path, body))
            if "/api/notes/" in path and method == "GET":
                return {"id": path.rsplit("/", 1)[1], "title": "T", "version": "v3", "body": self.body}
            if path.endswith("/api/data"):
                return {"authors": [{"id": "a1", "name": "Kim", "tags": ["STARK"]}], "settings": {}}
            return {}
        self.real, ap.call = ap.call, fake
        self.addCleanup(lambda: setattr(ap, "call", self.real))
        main.app.dependency_overrides[main.signed_in] = lambda: {"authenticated": True, "username": "u"}
        self.addCleanup(main.app.dependency_overrides.clear)
        with main.DOC.lock:
            d = main.DOC.read()
            main.DOC.write({**d, "inbox": [
                {"id": "del", "target": "note_delete", "status": "waiting", "title": "Untitled", "noteId": "2026-11-19-x",
                 "destProj": "note", "excerpt": ""},
                {"id": "tg", "target": "tags", "status": "waiting", "remark": "r", "items": [
                    {"service": "authors", "project": "authors", "id": "a1", "title": "Kim", "add": ["#stark", "ELARK"]},
                    {"service": "note", "project": "note", "id": "n9", "title": "N", "add": ["ELARK"]}]},
            ]}, replaces=d)
        from fastapi.testclient import TestClient
        self.c = TestClient(main.app)

    def status(self, cid):
        return next(c for c in main.DOC.read()["inbox"] if c["id"] == cid)

    def test_a_note_delete_says_so_and_goes_to_the_bin_only_if_unchanged(self):
        card = next(x for x in self.c.get("/api/pending").json()["items"] if x["id"] == "del")
        self.assertEqual((card["actions"], card["title"]), (["trash", "hold", "discard"], "Untitled"))
        self.assertEqual(self.c.post("/api/inbox/del/decide", json={"action": "approve"}).status_code, 409)
        self.body = "someone wrote here"
        self.assertEqual(self.c.post("/api/inbox/del/decide", json={"action": "trash"}).status_code, 502)
        self.assertNotIn("DELETE", [m for m, _, _ in self.calls])
        self.body = "  \n"
        r = self.c.post("/api/inbox/del/decide", json={"action": "trash"})
        self.assertEqual(r.status_code, 200, r.text)
        self.assertIn(("DELETE", "/pp/note/note/api/notes/2026-11-19-x", None), self.calls)
        self.assertEqual(self.status("del")["made"]["id"], "2026-11-19-x")

    def test_a_note_up_for_the_bin_can_be_kept_with_a_title(self):
        card = next(x for x in self.c.get("/api/pending").json()["items"] if x["id"] == "del")
        self.assertTrue(card.get("retitle"))
        self.assertEqual(self.c.post("/api/inbox/del/decide", json={"action": "retitle", "title": "  "}).status_code, 502)
        r = self.c.post("/api/inbox/del/decide", json={"action": "retitle", "title": "Kept"})
        self.assertEqual(r.status_code, 200, r.text)
        self.assertIn(("PUT", "/pp/note/note/api/notes/2026-11-19-x", {"title": "Kept"}), self.calls)
        self.assertNotIn("DELETE", [m for m, _, _ in self.calls])
        self.assertEqual((self.status("del")["status"], self.status("del")["made"]["label"]), ("checked", "Kept"))

    def test_a_record_delete_goes_only_while_the_record_is_as_it_was(self):
        snap = {"id": "a1", "name": "Kim", "tags": ["STARK"]}
        with main.DOC.lock:
            d = main.DOC.read()
            main.DOC.write({**d, "inbox": d["inbox"] + [
                {"id": "rd", "target": "record_delete", "status": "waiting", "title": "authors authors a1",
                 "svc": "authors", "destProj": "authors", "key": "authors", "recordId": "a1", "snapshot": {**snap, "name": ""}}]},
                replaces=d)
        card = next(x for x in self.c.get("/api/pending").json()["items"] if x["id"] == "rd")
        self.assertEqual((card["actions"], card["goes"]), (["trash", "hold", "discard"], "authors/authors"))
        self.assertEqual(self.c.post("/api/inbox/rd/decide", json={"action": "trash"}).status_code, 502)   # named since
        self.assertFalse([c for c in self.calls if c[1].endswith("/records/delete")])
        with main.DOC.lock:
            d = main.DOC.read()
            n = copy.deepcopy(d)
            next(x for x in n["inbox"] if x["id"] == "rd")["snapshot"] = snap
            main.DOC.write(n, replaces=d)
        r = self.c.post("/api/inbox/rd/decide", json={"action": "trash"})
        self.assertEqual(r.status_code, 200, r.text)
        self.assertIn(("POST", "/pp/authors/authors/api/records/delete", {"key": "authors", "id": "a1"}), self.calls)

    def test_unused_files_go_to_the_notes_bin_only_while_still_unused(self):
        moved = []

        def fake(auth, method, path, body=None):
            self.calls.append((method, path, body))
            return {"deleted": list(moved)}
        ap.call = fake
        with main.DOC.lock:
            d = main.DOC.read()
            main.DOC.write({**d, "inbox": d["inbox"] + [
                {"id": "fd", "target": "file_delete", "status": "waiting", "title": "n1 · 쓰지 않는 파일 2개",
                 "noteId": "n1", "destProj": "note", "files": [{"name": "a.png", "bytes": 2048}, {"name": "b.png", "bytes": 10}]}]},
                replaces=d)
        card = next(x for x in self.c.get("/api/pending").json()["items"] if x["id"] == "fd")
        self.assertEqual((card["actions"], card["goes"]), (["trash", "hold", "discard"], "note/note"))
        sec = self.c.get("/api/inbox/fd").json()["sections"][0]
        self.assertEqual((sec["k"], sec["text"]), ("moves", "a.png  (2.0 KB)\nb.png  (10 B)"))
        r = self.c.post("/api/inbox/fd/decide", json={"action": "trash"})       # all named since (a binned note's too)
        self.assertEqual(r.status_code, 502)
        self.assertIn("휴지통에 있는", r.json()["detail"])                         # says why, and what to do
        self.assertEqual(self.status("fd")["status"], "waiting")
        moved.append({"note": "n1", "name": "a.png"})
        r = self.c.post("/api/inbox/fd/decide", json={"action": "trash"})
        self.assertEqual(r.status_code, 200, r.text)
        self.assertIn(("POST", "/pp/note/note/api/files/unused/delete",
                       {"files": [{"note": "n1", "name": "a.png"}, {"note": "n1", "name": "b.png"}]}), self.calls)
        self.assertEqual(self.status("fd")["made"]["label"], ".bin 으로 1개")

    def test_tags_are_added_to_the_picked_items_keeping_what_they_had(self):
        d = self.c.get("/api/inbox/tg").json()["sections"][0]
        self.assertEqual((d["k"], d["pick"], [r["add"] for r in d["rows"]]), ("items", True, [["stark", "ELARK"], ["ELARK"]]))
        r = self.c.post("/api/inbox/tg/decide", json={"action": "approve", "pick": [0]})
        self.assertEqual(r.status_code, 200, r.text)
        self.assertIn(("POST", "/pp/authors/authors/api/records/update",
                       {"key": "authors", "id": "a1", "fields": {"tags": ["STARK", "ELARK"]}}), self.calls)   # STARK had it
        self.assertFalse([c for c in self.calls if "/pp/note/" in c[1]])                                    # left out
        self.assertEqual((self.status("tg")["picked"], self.status("tg")["made"]["label"]), ([0], "태그 1건"))

    def test_tags_typed_beside_an_item_go_on_with_it_and_are_told_to_the_sender(self):
        r = self.c.post("/api/inbox/tg/decide", json={"action": "approve", "pick": [0],
                                                      "more": {"0": "#Gain, elark  gain,TPC", "1": "never", "7": "x"}})
        self.assertEqual(r.status_code, 200, r.text)
        self.assertIn(("POST", "/pp/authors/authors/api/records/update",
                       {"key": "authors", "id": "a1", "fields": {"tags": ["STARK", "ELARK", "Gain", "TPC"]}}), self.calls)
        self.assertFalse([c for c in self.calls if "/pp/note/" in c[1]])          # unticked: what was typed there too
        self.assertEqual(self.status("tg")["more"], {"0": ["Gain", "TPC"]})
        a, b = r.json()["tagged"]
        self.assertEqual((a["proposed"], a["added"], a["left_out"]), (["stark", "ELARK"], ["Gain", "TPC"], False))
        self.assertEqual((b["id"], b["proposed"], b["added"], b["left_out"]), ("n9", ["ELARK"], [], True))
        self.assertEqual(self.c.get("/api/inbox/tg").json()["sections"][0]["rows"][0]["more"], ["Gain", "TPC"])
        self.assertIn("more", main.KEPT)                                          # not a sender's to set

    def test_a_todo_done_ticks_its_one_line_through_the_notes_todos(self):
        """A sent mail did a todo (the mail task's todo_done): its line, word for word, is ticked by
        note's own PUT /api/todos; not there or twice → refused, waiting; ticked already → checked."""
        body = {"v": ""}
        puts = []

        def fake(auth, method, path, b=None):
            if method == "GET" and "/api/notes/" in path:
                return {"id": "n1", "version": "1", "body": body["v"]}
            if method == "PUT" and path.endswith("/api/todos"):
                puts.append(b)
                return {"ok": True}
            return {}
        ap.call = fake
        todo = "리뷰 답장 보내기 » 2026-12-20 #system"
        with main.DOC.lock:
            d = main.DOC.read()
            main.DOC.write({**d, "inbox": d["inbox"] + [main._flat(
                {"id": "td", "createdAt": "2026-12-11T00:00:00Z", "target": "note", "mode": "todo_done", "match": {"id": "n1"},
                 "fields": {"title": "할 일 노트", "todo": todo},
                 "source": {"from": "me", "date": "2026-12-10", "subject": "Re: review", "threadId": "abc"},
                 "remark": "보낸 메일에서 답장함"})]}, replaces=d)
        card = next(x for x in self.c.get("/api/pending").json()["items"] if x["id"] == "td")
        self.assertEqual((card["kind"], card["actions"], card["title"], card["blocked"]),
                         ("todo_done", ["done", "hold", "discard"], "할 일 노트", ""))
        self.assertNotIn("movable", [k for k, v in (card.get("dest") or {}).items() if v is True])
        rows = next(s for s in self.c.get("/api/inbox/td").json()["sections"] if s["k"] == "change")["rows"]
        self.assertEqual(rows[0][1], f"- [ ] {todo}")
        self.assertTrue(rows[0][2].startswith("- [x] 리뷰 답장 보내기 #system » 2026-12-20 ✓ "))
        body["v"] = "# t\n- [ ] 리뷰 답장 보내기 » 2026-12-20\n"                # its tail differs: not it
        self.assertEqual(self.c.post("/api/inbox/td/decide", json={"action": "done"}).status_code, 502)
        body["v"] = f"- [ ] {todo}\n- [ ] {todo}\n"                           # twice: which one?
        r = self.c.post("/api/inbox/td/decide", json={"action": "done"})
        self.assertEqual((r.status_code, self.status("td")["status"], puts), (502, "waiting", []))
        self.assertIn("2개", r.json()["detail"])
        body["v"] = f"# t\n\n- [x] 다른 일\n- [ ] {todo}\n"
        r = self.c.post("/api/inbox/td/decide", json={"action": "done"})
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual(puts, [{"id": "n1", "line": 3, "done": True, "text": "리뷰 답장 보내기 #system"}])
        self.assertEqual(self.status("td")["status"], "approved")
        # ticked already (as note writes it, with its day): closed as checked, nothing sent
        with main.DOC.lock:
            d = main.DOC.read()
            n = copy.deepcopy(d)
            next(x for x in n["inbox"] if x["id"] == "td")["status"] = "waiting"
            main.DOC.write(n, replaces=d)
        body["v"] = f"- [x] {todo} ✓ 2026-12-11\n"
        r = self.c.post("/api/inbox/td/decide", json={"action": "done"})
        self.assertEqual((r.status_code, self.status("td")["status"], len(puts)), (200, "checked", 1))

    def test_a_notes_tag_line_grows_or_one_is_put_first(self):
        self.assertEqual(ap.with_tags("#a #b\n\ntext", ["B", "c"]), "#a #b #c\n\ntext")
        self.assertEqual(ap.with_tags("text\nmore", ["c"]), "#c\n\ntext\nmore")
        self.assertEqual(ap.with_tags("", ["c"]), "#c\n")


if __name__ == "__main__":
    unittest.main()
