"""What the Claude app itself knows of each Code-tab session: one JSON per session under
~/Library/Application Support/Claude/claude-code-sessions/<account>/<org>/local_<id>.json.

Only these leave this module, each short: the app's session id and its transcript ids
(to meet the scan's rows), the title, last activity, the app's own end-of-turn summary
(status — blocked / review_ready / completed —, one line of detail, what it needs from
the person), who started it, and whom it messaged (counts). The file also holds prompts,
tool settings and queued messages; none of that is read out.
"""
import json
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path.home() / "Library" / "Application Support" / "Claude" / "claude-code-sessions"
RECENT_DAYS = 3           # as main.FORGET_DAYS: older rows are dropped there anyway


def _iso(ms) -> str:
    try:
        return datetime.fromtimestamp(float(ms) / 1000, timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    except (TypeError, ValueError, OverflowError, OSError):
        return ""


def one(d: dict, clip) -> dict:
    """The kept fields of one app session record (None: not a usable one)."""
    app = str(d.get("sessionId") or "")
    if not app.startswith("local_") or d.get("isArchived"):
        return None
    s = d.get("postTurnSummary") or {}
    # A summary of an older turn says nothing about now.
    fresh = s and d.get("postTurnSummaryFor") == d.get("lastAssistantUuid")
    parent = (d.get("spawnedFrom") or {}).get("sessionId") or d.get("forkedFromSessionId") or ""
    talks = Counter(str(r.get("targetSessionId")) for r in d.get("peerReceipts") or []
                    if isinstance(r, dict) and str(r.get("targetSessionId") or "").startswith("local_"))
    cli = [str(x) for x in [d.get("cliSessionId"), *(d.get("priorCliSessionIds") or [])] if x]
    return {"app": app, "sids": cli, "title": clip(d.get("title") or "", 80),
            "at": _iso(d.get("lastActivityAt")), "cwd": clip(d.get("cwd") or "", 300),
            "cat": str(s.get("status_category") or "") if fresh else "",
            "detail": clip(s.get("status_detail") or "", 300) if fresh else "",
            "needs": clip(s.get("needs_action") or "", 600) if fresh else "",
            "parent": parent if str(parent).startswith("local_") else "",
            "talks": dict(talks.most_common(20)),
            "link": f"claude://claude.ai/epitaxy/{app}"}


def read(root: Path = ROOT, clip=lambda s, n: str(s)[:n], now: datetime = None) -> list:
    now = now or datetime.now(timezone.utc)
    cutoff = now.timestamp() - RECENT_DAYS * 86400
    out = []
    for f in root.glob("*/*/local_*.json"):
        try:
            if f.is_symlink() or f.stat().st_mtime < cutoff:
                continue
            x = one(json.loads(f.read_text()), clip)
        except (OSError, ValueError):
            continue
        if x:
            out.append(x)
    return out
