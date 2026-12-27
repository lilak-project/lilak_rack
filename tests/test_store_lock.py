"""Reads beside saves: neither may meet the other's files half way (a thread that dies there loses what it had to say)."""
import copy, tempfile, threading, time
from pathlib import Path
from rackstore.store import Document

doc = Document(Path(tempfile.mkdtemp()) / "data.json", keys=("runs",))
with doc.lock:
    doc.write({"runs": [{"id": str(i), "n": 0} for i in range(20)]})
bad, end = [], time.time() + 3


def go(fn):
    try:
        while time.time() < end:
            fn()
    except Exception as e:  # noqa: BLE001
        bad.append(repr(e))


def save(i):
    with doc.lock:
        cur = doc.read(); new = copy.deepcopy(cur); new["runs"][i]["n"] += 1
        doc.write(new, replaces=cur)


ts = [threading.Thread(target=go, args=(lambda i=i: save(i),)) for i in range(3)] + [threading.Thread(target=go, args=(doc.read,)) for _ in range(5)]
[t.start() for t in ts]; [t.join(20) for t in ts]
assert not bad and not any(t.is_alive() for t in ts), bad[:3]
print("ok")
