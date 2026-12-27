"""A talk inside a larger event is in neither Google calendar.
Run: python3 backend/test_gcal_sides.py"""
from gcal import SIDES

event = {"id": "a", "kind": "PAC", "name": "27th NP-PAC"}
talk = {"id": "b", "kind": "발표", "name": "NP2612-AVF92", "parent": {"id": "a"}}
etc = {"id": "c", "kind": "기타", "name": "dentist"}

assert SIDES["main"](event) and not SIDES["etc"](event)
assert SIDES["etc"](etc) and not SIDES["main"](etc)
# 휴일, a day off of one's own: the 기타 calendar too. 행사 (brought in from the 행사 calendar) stays there.
assert SIDES["etc"]({**etc, "kind": "휴일"}) and not SIDES["main"]({**etc, "kind": "휴일"})
assert SIDES["main"]({**etc, "kind": "행사"}) and not SIDES["etc"]({**etc, "kind": "행사"})
# The talk: neither side, whatever its kind — so no sync plans to send it.
assert not SIDES["main"](talk) and not SIDES["etc"](talk)
assert not SIDES["etc"]({**etc, "parent": {"id": "a"}})
# Not going (absence): neither side, so a sync takes its Google event away; any other part stays.
assert not SIDES["main"]({**event, "role": "absence"}) and not SIDES["etc"]({**etc, "role": "absence"})
assert SIDES["main"]({**event, "role": "attend"})
print("ok")
