"""Read Claude Code's own transcripts (~/.claude/projects/*/<session>.jsonl) and say,
for each recent session, what it is waiting for — without hooks.

Only the end of each file is read (TAIL), and only short extracts leave this
module: the title, one line of the last answer, the question it asks (with its
choices, when it asked through AskUserQuestion) or the result it reported. Never
the conversation itself.

What a transcript can tell, and how sure it is:
  - an AskUserQuestion with no answer yet        → a question, with its options (sure)
  - the last thing is the assistant's text        → its turn ended: a question when its last
                                                    paragraph asks something, else a result to check
  - a tool call with no result for a while        → probably waiting for permission (a guess:
                                                    the hooks' Notification is the sure way)
  - a prompt or a tool result, recently           → working
"""
import json
import re
from datetime import datetime, timezone
from pathlib import Path

TAIL = 1024 * 1024
RECENT_DAYS = 3
WORKING_MIN = 10          # a tool or a prompt this recent: still working
PERMISSION_SEC = 45       # a tool call unanswered this long: probably waiting for an Allow
GUESS_REVIEW_H = 12       # a result guessed (no **확인할 것** paragraph) counts only this fresh
SECRETISH = re.compile(r"(lpm_[\w-]{8,}|sk-[\w-]{8,}|gh[pousr]_\w{8,}|[A-Za-z0-9_\-]{40,})")
ASKS = re.compile(r"(\?|？|까요|할까|될까|주세요|알려 ?주|정해 ?주|골라 ?주)\s*[.)」』*]*\s*$")
PEER = "Another Claude session sent a message"
# The rule in ~/.claude/CLAUDE.md: a turn that needs the user ends with these headed
# paragraphs. Read first; the last-paragraph guess is the fallback.
ASK_HEAD = re.compile(r"^\W*(답이 필요한 것|정해 주실 것|결정할 것|결정이 필요한 것|여쭐 것)\W*$")
LOOK_HEAD = re.compile(r"^\W*(확인할 것|확인하실 것|검토할 것|해 주실 일)\W*$")
ANY_HEAD = re.compile(r"^\s*(\*\*[^*]+\*\*:?|#{1,4} .+)\s*$")


def section(text: str, head: re.Pattern) -> str:
    """The lines under the first heading `head` matches, up to the next heading."""
    lines = (text or "").splitlines()
    for i, ln in enumerate(lines):
        if head.match(ln.strip()):
            body = []
            for nxt in lines[i + 1:]:
                if ANY_HEAD.match(nxt) and body:
                    break
                body.append(nxt)
            return "\n".join(body).strip()
    return ""


def clip(s: str, n: int) -> str:
    s = SECRETISH.sub("…", str(s or "")).strip()
    return s if len(s) <= n else s[: n - 1] + "…"


def _ts(o: dict):
    try:
        return datetime.fromisoformat(str(o.get("timestamp")).replace("Z", "+00:00"))
    except ValueError:
        return None


def _lines(path: Path) -> list:
    with open(path, "rb") as f:
        f.seek(0, 2)
        size = f.tell()
        f.seek(max(0, size - TAIL))
        data = f.read().decode("utf-8", "replace").splitlines()
    return data[1:] if size > TAIL else data


def _paragraphs(text: str) -> list:
    return [p.strip() for p in re.split(r"\n\s*\n", text or "") if p.strip()]


def summarize(path: Path, now: datetime = None) -> dict:
    """One session's state from the end of its transcript (None: nothing usable)."""
    now = now or datetime.now(timezone.utc)
    with open(path, "rb") as f:
        auto = b"<scheduled-task" in f.read(16384)      # a scheduled task's run: nobody to answer
    title = ai = cwd = last_text = ""
    last_ts = None
    last_kind = ""                      # text | tool | prompt | result
    pending = {}                        # tool_use id -> (name, input, ts)
    for line in _lines(path):
        try:
            o = json.loads(line)
        except ValueError:
            continue
        t = o.get("type")
        if t == "custom-title":
            title = o.get("customTitle") or title
        elif t == "ai-title":
            ai = o.get("aiTitle") or ai
        if t not in ("assistant", "user") or o.get("isSidechain"):
            continue
        cwd = o.get("cwd") or cwd
        ts = _ts(o) or last_ts
        content = (o.get("message") or {}).get("content")
        if t == "user":
            if isinstance(content, list) and any(isinstance(c, dict) and c.get("type") == "tool_result" for c in content):
                for c in content:
                    if isinstance(c, dict) and c.get("type") == "tool_result":
                        pending.pop(c.get("tool_use_id"), None)
                last_kind = "result"
            else:
                text = content if isinstance(content, str) else " ".join(
                    c.get("text", "") for c in content or [] if isinstance(c, dict))
                if not text.strip() or text.lstrip().startswith("<"):
                    continue            # reminders and harness notes, not a prompt
                last_kind = "prompt"    # a person's or a peer session's message: work starts
            last_ts = ts
            continue
        for c in content or []:
            if not isinstance(c, dict):
                continue
            if c.get("type") == "text" and c.get("text", "").strip():
                last_text, last_kind, last_ts = c["text"], "text", ts
            elif c.get("type") == "tool_use":
                pending[c.get("id")] = (c.get("name"), c.get("input") or {}, ts)
                last_kind, last_ts = "tool", ts
    if not last_ts:
        return None
    out = {"sid": path.stem, "title": clip(title or ai, 80), "cwd": cwd,
           "at": last_ts.isoformat(timespec="seconds").replace("+00:00", "Z"),
           "last": clip((last_text.strip().splitlines() or [""])[0], 200),
           "asks": "", "options": "", "review": "", "state": "idle"}
    if auto:
        out["state"] = "auto"
        return out
    age = (now - last_ts).total_seconds()
    ask = next(((n, i) for n, i, _ in pending.values() if n == "AskUserQuestion"), None)
    if ask:
        qs = ask[1].get("questions") or []
        out["state"] = "waiting"
        out["asks"] = clip("\n".join(q.get("question", "") for q in qs), 1200)
        out["options"] = clip(" / ".join(o.get("label", "") for q in qs for o in q.get("options") or []), 400)
        return out
    if pending and last_kind == "tool" and age > PERMISSION_SEC:
        name = next(iter(pending.values()))[0]
        out["state"] = "permission"
        out["asks"] = clip(f"{name} 실행 허락을 기다리는 것으로 보임 (추정)", 200)
        return out
    if last_kind in ("tool", "result", "prompt") and age < WORKING_MIN * 60:
        out["state"] = "working"
        return out
    if last_kind == "text":
        out["state"] = "waiting"
        asks, look = section(last_text, ASK_HEAD), section(last_text, LOOK_HEAD)
        if asks or look:
            out["asks"], out["review"] = clip(asks, 1200), clip(look, 600)
            return out
        paras = _paragraphs(last_text)
        if paras and ASKS.search(paras[-1]):
            out["asks"] = clip(paras[-1], 1200)
        elif age < GUESS_REVIEW_H * 3600:
            out["review"] = clip(paras[0] if paras else last_text, 600)
    return out


def scan(root: Path, now: datetime = None) -> list:
    """Every session touched in the last RECENT_DAYS, newest first."""
    now = now or datetime.now(timezone.utc)
    cutoff = now.timestamp() - RECENT_DAYS * 86400
    out = []
    for p in root.glob("*/*.jsonl"):
        try:
            if p.stat().st_mtime < cutoff:
                continue
            s = summarize(p, now)
        except OSError:
            continue
        if s:
            out.append(s)
    out.sort(key=lambda s: s["at"], reverse=True)
    return out
