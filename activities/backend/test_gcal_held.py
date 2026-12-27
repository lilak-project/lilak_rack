"""A plan that waits for a person: the timer leaves what it would do, /held reads it,
and apply with the counts a person saw refuses a plan that changed since.
Run: GCAL_TIMER=0 python3 backend/test_gcal_held.py"""
import json
import os
import tempfile
from pathlib import Path

os.environ["GCAL_TIMER"] = "0"
import gcal
from fastapi import FastAPI
from fastapi.testclient import TestClient

OPS = [{"op": "delete_google", "key": f"main:{i}", "eid": f"e{i}", "name": f"휴가 {i}"} for i in range(5)]
PLAN = {"side": "main", "counts": {"delete_google": 5}, "ops": OPS}
done = []


class Fake:                                    # the sync, without Google or a store
    def __init__(self, *a):
        self.side = a[4]

    def plan(self):
        return PLAN

    def apply(self, p, **kw):
        done.append(p["counts"])
        return {"log": ["ok"]}


gcal.Sync = Fake
root = Path(tempfile.mkdtemp())
(root / "gcal").mkdir()
(root / "gcal" / "config.json").write_text(json.dumps({"calendars": {"main": "m", "etc": "e"}}))
(root / "gcal" / "token.json").write_text(json.dumps({"scope": gcal.WRITE}))
(root / "gcal" / "state-main.json").write_text(json.dumps(
    {"held": {"why": "지울 것이 5건", "counts": {"delete_google": 5},
              "ops": [{"op": "delete_google", "name": "휴가 0"}], "since": "2026-12-22T07:22:00+09:00"}}))
app = FastAPI()
gcal.mount_gcal(app, None, root)
app.dependency_overrides[gcal._manager] = lambda: {"username": "t", "role": "manager", "authenticated": True}
c = TestClient(app)

h = c.get("/api/gcal/held").json()
assert [x["side"] for x in h] == ["main"] and h[0]["ops"][0]["name"] == "휴가 0" and h[0]["since"], h
# The plan a person approved is no longer the plan: nothing is done. The numbers alone do not say so —
# five OTHER events to delete is another plan, and its fingerprint is another.
assert c.post("/api/gcal/apply", json={"side": "main", "counts": {"delete_google": 4}}).status_code == 409 and not done
other = {**PLAN, "ops": [{**o, "key": o["key"] + "x"} for o in OPS]}
assert gcal.plan_sig(other) != gcal.plan_sig(PLAN) and gcal.plan_sig({**PLAN, "ops": OPS[::-1]}) == gcal.plan_sig(PLAN)
assert c.post("/api/gcal/apply", json={"side": "main", "sig": gcal.plan_sig(other)}).status_code == 409 and not done
# A plan asked for again says its fingerprint too, so a yes to it is checked the same way.
assert c.post("/api/gcal/plan", json={"side": "main"}).json()["sig"] == gcal.plan_sig(PLAN)
# The same plan: done, and the hold is gone.
assert c.post("/api/gcal/apply", json={"side": "main", "sig": gcal.plan_sig(PLAN)}).status_code == 200 and done
assert c.get("/api/gcal/held").json() == []
print("ok")
