"""Who may do what in one conference project — roles of the service's own, laid over
the portal's project grant (the portal only says who may enter).

    admin    chair, secretariat: everything, and the sensitive bundle
    loc      participants and programme, not who has which role, nor the sensitive bundle
    program  tracks, sessions, slots and contributions (stage 2), and the marks of tasks
             flagged `program` (the abstract)
    viewer   reads only

settings.roles is {email or account name: role}, kept in the project's document and
changed by an admin only. A portal manager is always admin; anyone not listed reads.
The server enforces it (guard, on every write rackstore's routes make); the screen
only hides what a role cannot use.
"""
from fastapi import HTTPException

from lilak_portal_auth import is_manager, say

ROLES = ("admin", "loc", "program", "viewer")
PROGRAM_KEYS = {"tracks", "sessions", "slots", "contributions"}


def role_of(me: dict, settings: dict) -> str:
    if is_manager(me):
        return "admin"
    given = (settings or {}).get("roles") or {}
    for name in (me.get("email"), me.get("username")):
        r = given.get(name) if name else None
        if r in ROLES:
            return r
    return "viewer"


def guard(me: dict, new: dict, cur: dict) -> None:
    """rackstore Document.mount's guard: refuse a write this caller's role may not make."""
    role = role_of(me, cur.get("settings") or {})
    lang = me.get("lang")
    if role == "admin":
        return
    if role == "viewer":
        raise HTTPException(403, say("이 학회에서는 읽기만 할 수 있습니다.", "You can only read this conference.", lang))
    changed = {k for k in set(new) | set(cur) if k != "version" and new.get(k, cur.get(k)) != cur.get(k)}
    if role == "program":
        if changed - PROGRAM_KEYS - {"marks"} or not _program_marks_only(new, cur):
            raise HTTPException(403, say("프로그램 위원은 발표·세션·배정과 프로그램 Task의 상태만 고칠 수 있습니다.",
                                         "The programme committee changes talks, sessions, slots and programme tasks only.", lang))
    new_roles = ((new.get("settings") or cur.get("settings") or {}).get("roles") or {})
    if new_roles != ((cur.get("settings") or {}).get("roles") or {}):
        raise HTTPException(403, say("역할은 관리자만 바꿀 수 있습니다.", "Only an admin changes roles.", lang))


def _program_marks_only(new: dict, cur: dict) -> bool:
    """Every mark added, changed or removed belongs to a task flagged `program` (as the
    tasks stand before this write: the committee cannot flag one itself)."""
    if "marks" not in new:
        return True
    program = {str(t.get("id")) for t in cur.get("tasks") or [] if isinstance(t, dict) and t.get("program")}
    old = {str(m.get("id")): m for m in cur.get("marks") or [] if isinstance(m, dict)}
    now = {str(m.get("id")): m for m in new.get("marks") or [] if isinstance(m, dict)}
    touched = [now.get(i) or old.get(i) for i in set(old) | set(now) if old.get(i) != now.get(i)]
    return all(str((m or {}).get("task")) in program for m in touched)
