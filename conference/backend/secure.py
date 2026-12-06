"""The sensitive bundle — passport, birth date, nationality in detail, and the files that
go with them (a passport copy, a receipt). Never in the project's document, so never in
its list, search, tags or what MCP reads (/api/data): a store of its own in the same
project folder, reached only at /api/secure/…, by an admin only (roles.py), each request
written to an access log.

    <project data>/data_secure/        the records, one per participant (keyed by the participant's id)
    <project data>/uploads_secure/     their files
    <project data>/secure_access.jsonl who read or wrote what, when (one line a request)

These three stay on this computer for now: whether the portal's sync carries them is
to be decided (note "NuSYM2027 학회 운영 서비스 — 조사와 설계안", 6절).
No card or account number is stored anywhere: payment detail is not a field.
"""
import json
from datetime import datetime, timezone
from pathlib import Path

from fastapi import Body, Depends, FastAPI, HTTPException

from lilak_portal_auth import say, signed_in
from rackstore.store import Document, mount_uploads

# What a sensitive record may hold; anything else sent is dropped.
FIELDS = ("passportName", "passportNo", "passportExpiry", "birthDate", "nationality", "nationalityDetail",
          "files", "note")


def mount_secure(app: FastAPI, data: Path, role) -> None:
    """`role(me)`: the caller's role in this conference (main.role)."""
    # keep_days=0: no daily copy in the project's shared backups/ and no .history — every
    # byte of it stays in data_secure/ (a deleted record still waits in data_secure/.trash).
    store = Document(data / "data_secure.json", keys=("secure",), keep_days=0)
    log_file = data / "secure_access.jsonl"

    def log(me: dict, what: str, about: str) -> None:
        line = {"at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                "who": me.get("email") or me.get("username") or "", "what": what, "about": about}
        data.mkdir(parents=True, exist_ok=True)
        with log_file.open("a", encoding="utf-8") as f:
            f.write(json.dumps(line, ensure_ascii=False) + "\n")

    def admin_only(me: dict = Depends(signed_in)) -> dict:
        if role(me) != "admin":
            raise HTTPException(403, say("민감 정보는 관리자만 봅니다.", "Only an admin sees sensitive information.", me.get("lang")))
        return me

    def ok_id(pid: str) -> str:
        if not pid or len(pid) > 80 or any(c in pid for c in "/\\\x00"):
            raise HTTPException(400, "id")
        return pid

    @app.get("/api/secure/log")
    def read_log(limit: int = 200, me: dict = Depends(admin_only)) -> list:
        """The newest lines of the access log, newest first."""
        try:
            lines = log_file.read_text(encoding="utf-8").splitlines()
        except OSError:
            return []
        return [json.loads(x) for x in reversed(lines[-max(1, min(limit, 2000)):]) if x.strip()]

    @app.get("/api/secure/{pid}")
    def read_one(pid: str, me: dict = Depends(admin_only)) -> dict:
        ok_id(pid)
        with store.lock:
            rec = next((r for r in store.read().get("secure") or [] if str(r.get("id")) == pid), None)
        log(me, "read", pid)
        return rec or {"id": pid}

    @app.put("/api/secure/{pid}")
    def write_one(pid: str, body: dict = Body(...), me: dict = Depends(admin_only)) -> dict:
        ok_id(pid)
        rec = {"id": pid, **{k: body[k] for k in FIELDS if k in body}}
        with store.lock:
            cur = store.read()
            rows = [r for r in cur.get("secure") or [] if str(r.get("id")) != pid]
            store.write({"secure": [rec] + rows}, me.get("email") or me.get("username") or "", replaces=cur)
        log(me, "write", pid)
        return rec

    mount_uploads(app, data / "uploads_secure", prefix="/api/secure/uploads", reader=admin_only, writer=admin_only,
                  seen=lambda me, uid, name, what: log(me, f"file-{what}", f"{uid}/{name}"))
