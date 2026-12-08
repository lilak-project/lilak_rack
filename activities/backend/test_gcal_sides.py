"""A talk inside a larger event is in neither Google calendar.
Run: python3 backend/test_gcal_sides.py"""
from gcal import SIDES

event = {"id": "a", "kind": "PAC", "name": "27th NP-PAC"}
talk = {"id": "b", "kind": "발표", "name": "NP2612-AVF92", "parent": {"id": "a"}}
etc = {"id": "c", "kind": "기타", "name": "dentist"}

assert SIDES["main"](event) and not SIDES["etc"](event)
assert SIDES["etc"](etc) and not SIDES["main"](etc)
# The talk: neither side, whatever its kind — so no sync plans to send it.
assert not SIDES["main"](talk) and not SIDES["etc"](talk)
assert not SIDES["etc"]({**etc, "parent": {"id": "a"}})
print("ok")
