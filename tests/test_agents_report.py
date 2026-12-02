"""agents: POST /api/report takes a hook event only with the report key, folds it
into one record per session, and keeps it short (no key-like text).

    service_manager/.venv/bin/python lilak_rack/tests/test_agents_report.py
"""
import os
import sys
import tempfile
from pathlib import Path

os.environ["AGENTS_DATA_DIR"] = tempfile.mkdtemp()
os.environ["AGENTS_SCAN"] = "0"
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "agents" / "backend"))

from fastapi.testclient import TestClient  # noqa: E402

import main as agents  # noqa: E402


def main():
    c = TestClient(agents.app)
    key = agents.report_key()
    post = lambda body, k=key: c.post("/api/report", json=body, headers={"Authorization": f"Bearer {k}"})  # noqa: E731
    sid = "abcd1234-0000-0000-0000-000000000001"
    assert post({"session_id": sid}, "wrong").status_code == 403
    assert c.post("/api/report", json={"session_id": sid}).status_code == 403
    assert post({"session_id": "x"}).status_code == 400
    assert post({"session_id": sid, "hook_event_name": "UserPromptSubmit"}).json()["state"] == "working"
    assert post({"session_id": sid, "hook_event_name": "Notification",
                 "notification_type": "permission_prompt"}).json()["state"] == "permission"
    post({"session_id": sid, "hook_event_name": "Stop", "title": "t",
          "last": "done with token lpm_abcdefghijklmnop\nsecond line " + "x" * 400})
    recs = agents.DOC.read()["sessions"]
    assert len(recs) == 1 and recs[0]["state"] == "waiting", recs
    assert "lpm_" not in recs[0]["last"] and "\n" not in recs[0]["last"] and len(recs[0]["last"]) <= 200
    assert agents.KEY_FILE.name == ".report.key" and agents.KEY_FILE.stat().st_mode & 0o777 == 0o600
    store_is_managers_only(c)
    scan_and_fold()
    app_records()
    print("ok")


def scan_and_fold():
    """A transcript's end says what the session waits for; fold keeps 'seen' until it changes."""
    import json
    import scan
    from datetime import datetime, timezone, timedelta
    root = Path(tempfile.mkdtemp())
    (root / "p").mkdir()
    now = datetime(2026, 11, 29, 12, 0, tzinfo=timezone.utc)
    ts = lambda m: (now - timedelta(minutes=m)).isoformat().replace("+00:00", "Z")  # noqa: E731
    def write(name, rows):
        (root / "p" / f"{name}.jsonl").write_text("\n".join(json.dumps(r) for r in rows))
    a = lambda m, *c: {"type": "assistant", "timestamp": ts(m), "cwd": "/w", "message": {"content": list(c)}}  # noqa: E731
    u = lambda m, c: {"type": "user", "timestamp": ts(m), "message": {"content": c}}  # noqa: E731
    write("sess-ask-0001", [{"type": "custom-title", "customTitle": "home"},
        a(30, {"type": "tool_use", "id": "q1", "name": "AskUserQuestion",
               "input": {"questions": [{"question": "어느 쪽?", "options": [{"label": "A"}, {"label": "B"}]}]}})])
    write("sess-q-00002", [u(40, "do it"), a(20, {"type": "text", "text": "끝냈습니다.\n\n이대로 진행할까요?"})])
    write("sess-r-00003", [u(40, "do it"), a(25, {"type": "text", "text": "고쳤습니다. 테스트 통과.\n\n파일: x.py"})])
    write("sess-w-00004", [u(2, "go"), a(1, {"type": "tool_use", "id": "t1", "name": "Bash", "input": {}}),
        u(1, [{"type": "tool_result", "tool_use_id": "t1", "content": "ok"}])])
    write("sess-p-00005", [u(5, "go"), a(3, {"type": "tool_use", "id": "t2", "name": "Bash", "input": {}})])
    got = {s["sid"]: s for s in scan.scan(root, now)}
    assert got["sess-ask-0001"]["asks"] == "어느 쪽?" and got["sess-ask-0001"]["options"] == "A / B", got["sess-ask-0001"]
    assert got["sess-ask-0001"]["title"] == "home"
    assert got["sess-q-00002"]["asks"] == "이대로 진행할까요?" and not got["sess-q-00002"]["review"]
    assert got["sess-r-00003"]["review"].startswith("고쳤습니다") and not got["sess-r-00003"]["asks"]
    assert got["sess-w-00004"]["state"] == "working"
    assert got["sess-p-00005"]["state"] == "permission"
    agents.fold(list(got.values()), now)
    rec = lambda sid: next(r for r in agents.DOC.read()["sessions"] if r["id"] == sid)  # noqa: E731
    assert rec("sess-q-00002")["since"] == ts(20) and rec("sess-q-00002")["seen"] is False
    with agents.DOC.lock:                     # the user ticks it
        import copy
        cur = agents.DOC.read(); new = copy.deepcopy(cur)
        for r in new["sessions"]:
            if r["id"] == "sess-q-00002":
                r["seen"] = True
        agents.DOC.write(new, "t", replaces=cur)
    agents.fold(list(got.values()), now)
    assert rec("sess-q-00002")["seen"] is True          # same question: stays seen
    got["sess-q-00002"]["asks"] = "다른 질문?"
    agents.fold(list(got.values()), now)
    assert rec("sess-q-00002")["seen"] is False          # a new question comes back up
    # the headed paragraphs the CLAUDE.md rule asks for win over the guess
    txt = "고쳤습니다.\n\n**답이 필요한 것**\n1. A로 갈까요, B로 갈까요?\n\n**확인할 것**\n- 화면을 봐 주세요."
    write("sess-h-00006", [u(9, "go"), a(8, {"type": "text", "text": txt})])
    h = scan.summarize(root / "p" / "sess-h-00006.jsonl", now)
    assert h["asks"] == "1. A로 갈까요, B로 갈까요?" and h["review"] == "- 화면을 봐 주세요.", h
    # a scheduled task's run has nobody to answer
    write("sess-s-00007", [u(9, '<scheduled-task name="x">run'), a(8, {"type": "text", "text": "결과입니다. 할까요?"})])
    sc = scan.summarize(root / "p" / "sess-s-00007.jsonl", now)
    assert sc["state"] == "auto" and not sc["asks"] and not sc["review"], sc
    # a reply written on the board is listed for the coordinator until it is marked sent
    key = {"Authorization": f"Bearer {agents.report_key()}"}
    c = TestClient(agents.app)
    with agents.DOC.lock:
        import copy
        cur = agents.DOC.read(); new = copy.deepcopy(cur)
        for r in new["sessions"]:
            if r["id"] == "sess-q-00002":
                r["reply"] = "B로 해줘"
        agents.DOC.write(new, "t", replaces=cur)
    assert c.get("/api/outbox").status_code == 403
    out = c.get("/api/outbox", headers=key).json()["replies"]
    assert [x["sid"] for x in out] == ["sess-q-00002"] and out[0]["reply"] == "B로 해줘"
    assert c.post("/api/outbox/done", json={"sid": "sess-q-00002"}, headers=key).status_code == 200
    assert c.get("/api/outbox", headers=key).json()["replies"] == []
    assert c.post("/api/apps", json={"apps": [{"sid": "sess-q-00002", "app": "local_x", "link": "javascript:alert(1)"}]},
                  headers=key).json()["matched"] == 1
    assert rec("sess-q-00002")["link"] == ""             # only claude:// or https:// links



def store_is_managers_only(c):
    """The store's own routes (read everything, write `reply`) are a manager's only."""
    from lilak_portal_auth import identity
    for role, want in (("user", 403), ("manager", 200)):
        agents.app.dependency_overrides[identity] = lambda role=role: {"authenticated": True, "role": role, "email": "x@y"}
        assert c.get("/api/data").status_code == want, role
        r = c.post("/api/records/update", json={"key": "sessions", "id": "nope", "patch": {"reply": "rm -rf"}})
        assert (r.status_code == 403) == (want == 403), (role, r.status_code)
    del agents.app.dependency_overrides[identity]
    assert c.get("/api/data").status_code == 401



def app_records():
    """The app's own records: only the kept fields, a stale summary dropped, folded by transcript id."""
    import json
    from datetime import datetime, timezone
    import apps
    root = Path(tempfile.mkdtemp()) / "acct" / "org"
    root.mkdir(parents=True)
    base = {"sessionId": "local_p1", "cliSessionId": "sess-q-00002", "title": "부모", "lastActivityAt": 1795900000000,
            "postTurnSummary": {"status_category": "blocked", "needs_action": "A로 갈지 정하기", "status_detail": "x"},
            "postTurnSummaryFor": "u1", "lastAssistantUuid": "u1", "promptAppendSnapshot": {"append": "SECRET PROMPT"},
            "peerReceipts": [{"targetSessionId": "local_k1"}, {"targetSessionId": "local_k1"}]}
    (root / "local_p1.json").write_text(json.dumps(base))
    (root / "local_k1.json").write_text(json.dumps({"sessionId": "local_k1", "cliSessionId": "new-cli-0001", "title": "자식",
        "spawnedFrom": {"sessionId": "local_p1"}, "postTurnSummary": {"status_category": "review_ready"},
        "postTurnSummaryFor": "old", "lastAssistantUuid": "new"}))
    (root / "local_x1.json").write_text(json.dumps({"sessionId": "local_x1", "cliSessionId": "gone-0001", "isArchived": True}))
    now = datetime.fromtimestamp(1795900000, timezone.utc)   # one clock for the read and the fold: the real one prunes these
    found = {a["app"]: a for a in apps.read(root.parent.parent, now=now)}
    assert set(found) == {"local_p1", "local_k1"}, found                    # archived left out
    assert "SECRET" not in json.dumps(found, ensure_ascii=False)
    assert found["local_p1"]["talks"] == {"local_k1": 2} and found["local_p1"]["cat"] == "blocked"
    assert found["local_k1"]["cat"] == "" and found["local_k1"]["parent"] == "local_p1"   # stale summary dropped
    agents.fold_apps(list(found.values()), now=now)
    rec = lambda sid: next(r for r in agents.DOC.read()["sessions"] if r["id"] == sid)  # noqa: E731
    q, k = rec("sess-q-00002"), rec("new-cli-0001")
    assert q["app"] == "local_p1" and q["title"] == "부모" and q["needs"] == "A로 갈지 정하기" and q["seen"] is False
    assert q["link"] == "claude://claude.ai/epitaxy/local_p1" and k["parent"] == "local_p1"


if __name__ == "__main__":
    main()
