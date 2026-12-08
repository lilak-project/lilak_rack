"""An event's talks go to Google as a list in its description, and come back as nothing.
Run: python3 backend/test_gsync_program.py"""
from gsync import PROG, act_patch, canon_act, canon_ev, ev_body, program_text

pac = {"id": "p", "name": "27th NP-PAC", "start": "2026-12-08", "end": "2026-12-10", "comment": "bring the slides", "link": "https://x.y/z"}
talks = [
    {"name": "NP2612-SAMURAI78R1", "title": "T. ISOBE(RNC)", "start": "2026-12-08", "startTime": "10:05", "session": "SAMURAI-1"},
    {"name": "NP2612-SAMURAI85R1", "title": "S. KOYAMA(Tohoku Univ.)", "start": "2026-12-08", "startTime": "09:45", "session": "SAMURAI-1"},
    {"name": "Closed Session (5)", "title": "", "start": "2026-12-10", "startTime": "16:20", "session": "Closed Session"},
    {"name": "NP2612-RIRING14", "title": "T. YAMAGUCHI(Saitama Univ.)", "start": "2026-12-08", "startTime": "10:45", "session": "RI RING"},
]
text = program_text(talks)
assert text == "\n".join([
    "2026-12-08", "[SAMURAI-1]", "09:45 NP2612-SAMURAI85R1 · S. KOYAMA(Tohoku Univ.)", "10:05 NP2612-SAMURAI78R1 · T. ISOBE(RNC)",
    "[RI RING]", "10:45 NP2612-RIRING14 · T. YAMAGUCHI(Saitama Univ.)", "", "2026-12-10", "[Closed Session]", "16:20 Closed Session (5)"]), text
assert program_text([]) == ""

# No talks: the event reads as it always did — nothing new for every linked pair to disagree about.
assert "program" not in canon_act(pac, {}) and "program" not in canon_ev({"summary": "x", "start": {"date": "2026-12-08"}, "end": {"date": "2026-12-09"}})

# With talks: the list is in the description, between the comment and the link …
here = canon_act(pac, {}, text)
body = ev_body(here, "p")
assert body["description"] == f"bring the slides\n\n{PROG}\n{text}\n\n🔗 https://x.y/z", body["description"]
# … and what Google then holds reads the same as what was sent: the pair agrees, nothing to do next run.
there = canon_ev({"summary": body["summary"], "start": body["start"], "end": body["end"], "description": body["description"]})
assert there == here, (there, here)
# Coming back, the list is no part of the comment.
assert there["comment"] == "bring the slides" and act_patch(pac, there, "now")["comment"] == "bring the slides"
# A long list is cut at a whole line, and still reads the same both ways.
long = program_text([{"name": f"talk {i} " + "x" * 80, "start": "2026-12-08", "startTime": "09:00"} for i in range(200)])
assert len(long) <= 7002 and long.endswith("\n…")
b2 = ev_body(canon_act(pac, {}, long), "p")
assert canon_ev({"summary": "x", "start": b2["start"], "end": b2["end"], "description": b2["description"]})["program"] == long
print("ok")
