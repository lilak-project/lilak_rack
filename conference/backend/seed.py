"""The default tasks a conference project starts with (default_tasks.json), put in once."""
import json
import uuid
from pathlib import Path


def seed_tasks(doc, path: Path) -> bool:
    """Write the default tasks into a project that has none and was never seeded. True if it did."""
    try:
        defaults = json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return False
    if not defaults:
        return False
    with doc.lock:
        cur = doc.read()
        settings = cur.get("settings") or {}
        if cur.get("tasks") or settings.get("tasksSeeded"):
            return False
        tasks = [{**t, "id": t.get("id") or uuid.uuid4().hex, "order": t.get("order", i + 1)} for i, t in enumerate(defaults)]
        doc.write({"tasks": tasks, "settings": {**settings, "tasksSeeded": True}}, "conference", replaces=cur)
    return True
