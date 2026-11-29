#!/usr/bin/env python3
"""Claude Code hook → the portal's agents service (one short report per event).

Wired in ~/.claude/settings.json for SessionStart, UserPromptSubmit, Stop,
Notification and SessionEnd. Reads the hook's JSON on stdin and posts
{session_id, hook_event_name, title, cwd, branch, last, notification_type}.

Never in Claude's way: standard library only, a 2 s timeout, every error
swallowed, nothing printed (a SessionStart / UserPromptSubmit hook's stdout
would land in the conversation), always exit 0. No prompt text and no transcript
leave this machine — only the session's title and one line of its last answer.

    AGENTS_REPORT_URL  default http://127.0.0.1:8025/pp/agents/sessions/api/report
    AGENTS_REPORT_KEY  default: read from data/agents/.report.key
"""
import json
import os
import sys
import urllib.request
from pathlib import Path

URL = os.environ.get("AGENTS_REPORT_URL", "http://127.0.0.1:8025/pp/agents/sessions/api/report")
KEY_FILE = Path(os.environ.get("AGENTS_REPORT_KEY_FILE",
                               Path.home() / "web_service/data/agents/.report.key"))
TAIL = 4 * 1024 * 1024        # how much of the transcript's end is read for the title and last line


def tail_lines(path: str):
    try:
        with open(path, "rb") as f:
            f.seek(0, 2)
            size = f.tell()
            f.seek(max(0, size - TAIL))
            data = f.read().decode("utf-8", "replace")
    except OSError:
        return []
    return data.splitlines()[1:] if size > TAIL else data.splitlines()


def title_and_last(path: str):
    title = ai = last = ""
    for line in tail_lines(path):
        if '"custom-title"' in line or '"ai-title"' in line or '"assistant"' in line:
            try:
                o = json.loads(line)
            except ValueError:
                continue
            t = o.get("type")
            if t == "custom-title":
                title = o.get("customTitle") or title
            elif t == "ai-title":
                ai = o.get("aiTitle") or ai
            elif t == "assistant":
                for c in (o.get("message") or {}).get("content") or []:
                    if isinstance(c, dict) and c.get("type") == "text" and c.get("text", "").strip():
                        last = c["text"]
    first = next((ln for ln in last.strip().splitlines() if ln.strip()), "")
    return title or ai, first


def branch_of(cwd: str) -> str:
    """The checked-out branch, read from .git/HEAD walking up — no git process."""
    p = Path(cwd or "/")
    for d in [p, *p.parents]:
        head = d / ".git" / "HEAD"
        if head.is_file():
            ref = head.read_text().strip()
            return f"{d.name}:{ref.rsplit('/', 1)[-1] if ref.startswith('ref:') else ref[:8]}"
    return ""


def main() -> None:
    hook = json.load(sys.stdin)
    event = hook.get("hook_event_name") or ""
    out = {"session_id": hook.get("session_id"), "hook_event_name": event,
           "cwd": hook.get("cwd"), "notification_type": hook.get("notification_type"),
           "message": (hook.get("message") or "")[:200] if event == "Notification" else None}
    if event in ("SessionStart", "Stop", "SessionEnd"):
        title, last = title_and_last(hook.get("transcript_path") or "")
        if title:
            out["title"] = title
        if event == "Stop" and last:
            out["last"] = last
        out["branch"] = branch_of(hook.get("cwd") or "")
    key = os.environ.get("AGENTS_REPORT_KEY") or KEY_FILE.read_text().strip()
    req = urllib.request.Request(URL, data=json.dumps(out).encode(), method="POST",
                                 headers={"Content-Type": "application/json",
                                          "Authorization": f"Bearer {key}"})
    urllib.request.urlopen(req, timeout=2).read()


if __name__ == "__main__":
    try:
        main()
    except Exception:            # noqa: BLE001 — a report is never worth a broken session
        pass
    sys.exit(0)
