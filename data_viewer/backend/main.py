"""data_viewer backend — ROOT files on the host, read in the browser by JSROOT.

Started from scripts/new-rack-service.mjs, then given /api/root — so do NOT re-run
the generator with --sync (it would rewrite this file); change the keys here by hand.

The server never opens a .root itself (no ROOT, no PyROOT): it hands out byte ranges and
JSROOT in the page reads keys, histograms and trees from them, LILAK classes included
(the streamers are in the file).

    GET /api/root/info?path=   {path, name, size, mtime}
    GET /api/root?path=        the file; `Range: bytes=a-b[,c-d…]` → 206, several → multipart/byteranges

Where: the browsing tab's folders (settings.roots ∩ what the portal approved), checked by
rackstore.browse.in_roots on every request. A host read, so a portal manager's, like browsing.
"""
import os
from pathlib import Path

from fastapi import Depends, FastAPI, HTTPException
from fastapi.responses import FileResponse
from lilak_portal_auth import manager

from rackstore.browse import in_roots, mount_browse
from rackstore.lang import say
from rackstore.store import Document, mount_spa

DATA = Path(os.environ.get("ROOT_VIEW_DATA_DIR", "./data"))
PROJECT = os.environ.get("PORTAL_PROJECT", "")
DIST = Path(os.environ.get("ROOT_VIEW_DIST_DIR", "./dist"))
WHY = "ROOT 파일 보기 (.root를 브라우저 JSROOT로 읽기) / reading .root files in the browser"

DOC = Document(DATA / "data.json", keys=("files", "settings"), keep_days=30)

app = FastAPI(title="data_viewer")
DOC.mount(app, project=PROJECT)
mount_browse(app, DOC, why=WHY)


def root_file(path: str) -> Path:
    """An allowed, existing .root file — or the reason it is not."""
    q = in_roots(DOC, path, WHY)
    if q.suffix.lower() != ".root":
        raise HTTPException(400, say(f".root 파일만 열 수 있습니다: {q.name}", f"Only .root files open here: {q.name}"))
    if not q.is_file():
        raise HTTPException(404, say(f"파일이 없습니다: {q}", f"No such file: {q}"))
    return q


@app.get("/api/root/info")
def info(path: str, _: dict = Depends(manager)) -> dict:
    q = root_file(path)
    st = q.stat()
    return {"path": str(q), "name": q.name, "size": st.st_size, "mtime": st.st_mtime}


@app.get("/api/root")
def read(path: str, _: dict = Depends(manager)):
    # Starlette answers Range itself: one range → 206, several → multipart/byteranges
    # (sorted and merged, so the page finds each block by its Content-Range, not its order).
    return FileResponse(root_file(path), media_type="application/octet-stream")


# Must stay last: the catch-all would shadow /api/*.
mount_spa(app, DIST, name="data_viewer")
