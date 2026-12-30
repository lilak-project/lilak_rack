"""The tex note's two rules, checked. Run: python backend/test_note.py

A tex note's folder is named by the note id, which comes from the client —
so the one thing worth a test is that an id can never point outside the
project's files folder.
"""
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import tempfile                              # noqa: E402
# A folder of its own each run, not a fixed one in /tmp that another run (or
# another user) may hold.
os.environ.setdefault("NOTE_DATA_DIR", tempfile.mkdtemp(prefix="note-test-"))

from fastapi import HTTPException            # noqa: E402
from backend.main import (AUTH_RE, BIB_KEY, FILES, NOT_WORDS, PROJ_RE, REC_NAME, TAG_RE, TEX_AT,            # noqa: E402
                          _braced, _files, _name_key, _no_code, _proj_key, _rewrite, _safe_rel,
                          _sub_outside_code)

# ── code is not prose: `#include` in a fence is not a tag ─────────────────
_code = """#real

```c++
#include <vector>      // #notatag +notaproject
```

~~~
#tilde
~~~

#after and `#inline` and ``#double`` done
"""
assert len(_no_code(_code)) == len(_code), "a blank keeps the text's shape"
assert [m.group(1) for m in TAG_RE.finditer(_no_code(_code))] == ["real", "after"]
assert [m.group(1) for m in PROJ_RE.finditer(_no_code(_code))] == []
# The fence itself, and the prose around it, come back untouched by a rename.
_ren = _sub_outside_code(TAG_RE, lambda m: f"{m.group(0)}!", _code)
assert "#include <vector>      // #notatag" in _ren and "#real!" in _ren and "#after!" in _ren
assert "`#inline`" in _ren, "inline code is code too"
# A fence nobody closed runs to the end, which is markdown's own rule.
assert [m.group(1) for m in TAG_RE.finditer(_no_code("#a\n```\n#b\n#c"))] == ["a"]
# An indented fence closes with its own mark.
assert [m.group(1) for m in TAG_RE.finditer(_no_code("  ```\n#in\n  ```\n#out"))] == ["out"]


# Each note keeps its files beside it, `notes/<note>/`; `files/` is the old shared one.
from backend.main import NOTES as _NN   # noqa: E402
assert _files() == FILES
assert _files("2026-10-31-paper") == _NN / "2026-10-31-paper"

for bad in ("..", "../..", "a/b", "a\\b", ".hidden", "../../etc"):
    try:
        _files(bad)
    except HTTPException:
        continue
    raise AssertionError(f"accepted {bad!r}")

# What an error line says, and which line of the NOTE it happened on — the
# body is main.tex, so the engine's line number is the editor's.
m = TEX_AT.search("error: main.tex:298: Unable to load picture or PDF file 'fig.pdf'")
assert m and int(m.group(1)) == 298, m
assert m.group(2) == "Unable to load picture or PDF file 'fig.pdf'", m.group(2)
assert TEX_AT.search("error: pdf: image inclusion failed for \"a.eps\" (page=1).") is None

# `+STARK` names a project; `C++`, a bullet `+ `, a number `+3` do not.
assert [m.group(1) for m in PROJ_RE.finditer("+STARK 와 (+ELARK), C++ a+b\n+ 목록 +3 명")] == ["STARK", "ELARK"]

# A name with spaces is called with them run into `_`.
assert _proj_key("STARK + CRIB") == _proj_key("stark_crib") == "stark_crib"
assert _proj_key("TAMU TeXAT 실험") == "tamu_texat_실험"

# A zip keeps its own layout: `img/fig1.png` is what the body already writes.
# The parts are cleaned, and a path that tries to leave the folder cannot.
for rel, want in (("img/fig1.png", "img/fig1.png"),
                  ("Pictures/sub/a.pdf", "Pictures/sub/a.pdf"),
                  ("a/../b.tex", "a/b.tex"),
                  ("./main.tex", "main.tex"),
                  ("sec\\intro.tex", "sec/intro.tex"),
                  ("../../etc/passwd", "etc/passwd"),
                  ("..", "file"), ("", "file"),
                  ("/abs/x.png", "abs/x.png")):
    got = _safe_rel(rel)
    assert got == want, (rel, got, want)
# Deep enough to be a disk and not a manuscript: only the tail is kept.
assert _safe_rel("/".join("abcdefghijkl") + "/x.png").count("/") == 7

# A tex note's drop goes where its kind belongs; a markdown note's stays flat.
from backend.main import TEX_DIRS            # noqa: E402
assert TEX_DIRS[".png"] == "img" and TEX_DIRS[".sty"] == "style"
assert TEX_DIRS[".tex"] == "section" and ".bib" not in TEX_DIRS

# An EPS is the one path an import rewrites, because no engine can place one.
moved = {"img/fig1.eps": "img/fig1.pdf"}
body, n = _rewrite(
    r"\includegraphics{img/fig1.eps}" "\n"
    r"\includegraphics[width=1cm]{./img/fig1.eps}" "\n", moved)
assert body.count("img/fig1.pdf") == 2 and ".eps" not in body, body
assert "./img" not in body, body
assert n >= 1, n

# `@article{KEY,` — what a .bib calls a paper.
assert BIB_KEY.findall("@article{ELARK2026,\n title={a}}\n@book{ b2 , x}") == ["ELARK2026", "b2"]

# A bibtex title keeps its own braces: `{ELARK}` is how a bib says "do not
# lowercase this", and stopping at the first `}` is half a title.
src = "title = {The {ELARK} array,\n  and its {DAQ}}, year = {2026},"
assert _braced(src, src.index("{")) == "The {ELARK} array, and its {DAQ}", _braced(src, src.index("{"))
assert _braced("{a}", 0) == "a"

# A note deleted waits in the bin (the rack services' one, rackstore's Bin) and
# comes back byte for byte.
from backend.main import BIN, NOTES, _restore, delete_note   # noqa: E402
NOTES.mkdir(parents=True, exist_ok=True)
f = NOTES / "bin-check.md"
f.write_text("---\ntitle: Bin check\n---\n\nbody #x\n", encoding="utf-8")
raw = f.read_text(encoding="utf-8")
delete_note("bin-check", {"email": "kim@x"})
assert not f.exists()
entry = next(t for t in BIN.list() if t["record"]["id"] == "bin-check")
assert entry["record"]["title"] == "Bin check" and entry["by"] == "kim@x", entry
_restore("notes", "bin-check", entry, {})
assert f.read_text(encoding="utf-8") == raw
BIN.drop("notes", "bin-check")
f.unlink()

# ── a markdown note's folder does not show the manuscripts' own ──────────
from backend.main import NOTES as _N, list_files   # noqa: E402
_N.mkdir(parents=True, exist_ok=True)
FILES.mkdir(parents=True, exist_ok=True)
(_N / "a-paper.md").write_text("---\ntitle: p\n---\n", encoding="utf-8")
(_N / "a-paper" / "img").mkdir(parents=True, exist_ok=True)
(_N / "a-paper" / "img" / "fig1.png").write_bytes(b"x")
(FILES / "shared.png").write_bytes(b"y")
_shared = [f["name"] for f in list_files("", {})["files"]]
assert "shared.png" in _shared, _shared
assert not any(n.startswith("a-paper/") for n in _shared), _shared
# The paper's own folder still shows the paper's own files.
assert [f["name"] for f in list_files("a-paper", {})["files"]] == ["img/fig1.png"]
(_N / "a-paper.md").unlink()

# ── per-note folders: found, copied lines, unused, delete and restore ─────
from backend.main import _file_at, _unused, drop_unused, Unused   # noqa: E402
(_N / "ha.md").write_text("---\ntitle: ha\n---\n![[a.png|440]]\n", encoding="utf-8")
(_N / "ho.md").write_text("---\ntitle: ho\n---\n![[ha/b.png]]\n![[old.png]]\n", encoding="utf-8")
(_N / "ha").mkdir(exist_ok=True)
for _x in ("a.png", "b.png", "c.png"):
    (_N / "ha" / _x).write_bytes(b"p")
(FILES / "old.png").write_bytes(b"o")
(FILES / "stray.png").write_bytes(b"s")
assert next(_file_at("a.png", "ha")) == (_N / "ha" / "a.png").resolve()
assert next(_file_at("ha/b.png", "ho")) == (_N / "ha" / "b.png").resolve()     # a line copied from ha
assert next(_file_at("old.png", "ho")) == (FILES / "old.png").resolve()        # not moved yet
assert not list(_file_at("../ha.md", "ho")) and not list(_file_at("x/../../ha.md"))
_un = {(u["note"], u["name"]) for u in _unused()}
assert ("ha", "c.png") in _un and ("", "stray.png") in _un, _un
assert ("ha", "a.png") not in _un and ("ha", "b.png") not in _un and ("", "old.png") not in _un, _un
assert drop_unused(Unused(files=[{"note": "ha", "name": "c.png"}, {"note": "ha", "name": "a.png"}]), {})["deleted"] \
    == [{"note": "ha", "name": "c.png"}]                                          # a.png is used: kept
assert not (_N / "ha" / "c.png").exists() and (_N / "ha" / "a.png").exists()
delete_note("ha", {"email": "kim@x"})
assert not (_N / "ha").exists() and (_N / ".bin" / "ha" / "a.png").exists()
_restore("notes", "ha", {"text": "x"}, {})
assert (_N / "ha" / "a.png").exists()
for _x in ("ha.md", "ho.md"):
    (_N / _x).unlink()
from backend.main import record_begin, _rec, drop_record   # noqa: E402
_rn = record_begin(".webm", "ha", {})["name"]
assert (_N / "ha" / _rn).is_file() and _rec(_rn, "ha") == _N / "ha" / _rn
drop_record(_rn, "ha", {})
assert not (_N / "ha" / _rn).exists()
# A1: a note called "files" in the trash does not take the unused-file keep with it.
(_N / "keep.md").write_text("---\ntitle: k\n---\nx\n", encoding="utf-8")
(_N / "keep").mkdir(exist_ok=True)
(_N / "keep" / "z.png").write_bytes(b"z")
drop_unused(Unused(files=[{"note": "keep", "name": "z.png"}]), {})
(_N / "files.md").write_text("---\ntitle: f\n---\nx\n", encoding="utf-8")
(_N / "files").mkdir(exist_ok=True)
delete_note("files", {"email": "kim@x"})
assert any((_N / ".bin" / ".files").rglob("z.png")), "the keep went with the note"
BIN.drop("notes", "files")
(_N / "keep.md").unlink()
# A2: one file however its name is spelled.
import unicodedata as _ud   # noqa: E402
(_N / "sp.md").write_text("---\ntitle: s\n---\n![](my%20pic.png) ![[A.PNG]] ![[" + _ud.normalize("NFD", "한글.png") + "]]\n", encoding="utf-8")
(_N / "sp").mkdir(exist_ok=True)
for _x in ("my pic.png", "a.png", _ud.normalize("NFC", "한글.png")):
    (_N / "sp" / _x).write_bytes(b"s")
assert not [u for u in _unused() if u["note"] == "sp"], _unused()
(_N / "sp.md").unlink()
# A3: a note in the trash still owns its pictures.
(_N / "tr.md").write_text("---\ntitle: t\n---\n![[t.png]]\n", encoding="utf-8")
(FILES / "t.png").write_bytes(b"t")
delete_note("tr", {"email": "kim@x"})
assert ("", "t.png") not in {(u["note"], u["name"]) for u in _unused()}
BIN.drop("notes", "tr")
assert ("", "t.png") in {(u["note"], u["name"]) for u in _unused()}
# A4: split-files.py moves what a note shows and leaves what none does.
import subprocess as _sp   # noqa: E402
_pj = Path(tempfile.mkdtemp(prefix="split-")) / "data" / "note" / "projects" / "p"
(_pj / "notes").mkdir(parents=True)
(_pj / "files" / "orphan-tex").mkdir(parents=True)
(_pj / "notes" / "n.md").write_text("![](my%20pic.png)\n", encoding="utf-8")
(_pj / "files" / "my pic.png").write_bytes(b"m")
(_pj / "files" / "stray.png").write_bytes(b"s")
(_pj / "files" / "orphan-tex" / "a.tex").write_text("x")
_sp.run([sys.executable, str(Path(__file__).resolve().parents[1] / "scripts" / "split-files.py"), "--apply", str(_pj)],
        check=True, capture_output=True)
assert (_pj / "notes" / "n" / "my pic.png").is_file()
assert (_pj / "files" / "stray.png").is_file() and (_pj / "files" / "orphan-tex" / "a.tex").is_file()
# The slides PDF is drawn in the asker's language: the ticket carries it on to the page.
from backend.main import _ticket, use_ticket   # noqa: E402
(_N / "lg.md").write_text("---\ntitle: l\n---\n", encoding="utf-8")
assert use_ticket(_ticket("lg"), "en").headers["location"].endswith("&lang=en")
assert "lang" not in use_ticket(_ticket("lg"), "e<n").headers["location"]
(_N / "lg.md").unlink()
# A slide file is only kept (no converter here): /api/files/slides counts the ones with no PDF yet,
# and one whose PDF a note shows is not an unused file.
import backend.main as _m   # noqa: E402
from fastapi.testclient import TestClient   # noqa: E402
from lilak_portal_auth import signed_in as _si   # noqa: E402
_m.app.dependency_overrides[_si] = lambda: {"authenticated": True, "username": "t"}
(_N / "dk.md").write_text("---\ntitle: d\n---\n", encoding="utf-8")
_c = TestClient(_m.app)
assert _c.post("/api/file?note=dk", files={"f": ("talk.pptx", b"PK")}).json() == {"name": "talk.pptx"}
(_N / "dk" / "done.odp").write_bytes(b"PK")
(_N / "dk" / "done.pdf").write_bytes(b"%PDF")
assert [(f["note"], f["name"]) for f in _c.get("/api/files/slides").json()["files"]] == [("dk", "talk.pptx")]
(_N / "dk.md").write_text("---\ntitle: d\n---\n![[done.pdf|slides]] ![[talk.pptx]]\n", encoding="utf-8")
assert not [u for u in _unused() if u["note"] == "dk"], _unused()      # done.odp goes with its PDF
# A PDF note: its `pdf:` names the file (and so its odp), with nothing in the body.
(_N / "dk.md").write_text("---\ntitle: d\npdf: done.pdf\nratio: 1280x720\n---\n![[talk.pptx]]\n", encoding="utf-8")
assert not [u for u in _unused() if u["note"] == "dk"], _unused()
# A markdown note's file list is its own folder (not the old shared one), with an old
# shared picture it still shows (#: "없는 파일 12개" on a note whose files were all there).
(_N / "dk.md").write_text("---\ntitle: d\n---\n![[done.pdf]] ![[legacy.png]]\n", encoding="utf-8")
(FILES / "legacy.png").write_bytes(b"L")
_names = [f["name"] for f in _c.get("/api/files", params={"note": "dk"}).json()["files"]]
assert {"done.pdf", "talk.pptx", "legacy.png"} <= set(_names) and "shared.png" not in _names, _names
(FILES / "legacy.png").unlink()
(_N / "dk.md").unlink()

# gdoc unescape: a typed `- ` at a line's start becomes a list item; `1\\.` stays text
assert _m._gdoc_unescape("   \\- You will see") == "   - You will see"
assert _m._gdoc_unescape("\t\\- setup") == "\t- setup"
assert _m._gdoc_unescape("1\\. not a list") == "1\\. not a list"
assert _m._gdoc_unescape("a \\- b") == "a - b"
# Google import is the host's (a file beside models/): off, there is no such thing here.
_m.GDOC_ON = _N.parent / "gdoc-import.on"
_m.GDOC_ON.unlink(missing_ok=True)
(_N / "off.md").write_text("---\ntitle: Off\n---\n", encoding="utf-8")
assert _c.get("/api/gdoc").json() == {"on": False}
assert _c.post("/api/notes/off/gdoc", json={"url": "https://docs.google.com/document/d/FAKEdoc0000000000000000000000000000000000000/edit"}).status_code == 404
(_N / "off.md").unlink()
_m.GDOC_ON.write_text("")
assert _c.get("/api/gdoc").json() == {"on": True}
# Google 문서 mirror: pictures out of the markdown into files, the note locked, a
# second update writes over it, an address that is not a Google doc refused.
_png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
_gd = {"md": f"# **Manual**\n\ntext ![][image1]\n\n[image1]: <data:image/png;base64,{_png}>\n", "pdf": "%PDF-1.4"}
_m._gdoc_get = lambda doc, fmt, dest: dest.write_bytes(_gd[fmt].encode())
(_N / "gd.md").write_text("---\ntitle: Untitled\n---\n", encoding="utf-8")
_url = "https://docs.google.com/document/d/FAKEdoc0000000000000000000000000000000000000/edit?tab=t.0"
assert _c.post("/api/notes/gd/gdoc", json={"url": "https://evil.example/document/d/abc"}).status_code == 400
_g = _c.post("/api/notes/gd/gdoc", json={"url": _url}).json()
assert _g["title"] == "Manual" and not _g["fields"].get("readonly"), _g["fields"]
assert "![[gdoc-image1.png]]" in _g["body"] and "data:image" not in _g["body"] and "# Manual" in _g["body"], _g["body"]
assert (_N / "gd" / "gdoc-image1.png").is_file() and not (_N / "gd" / "gdoc.pdf").exists()
_gd["md"] = "# Manual\n\nnew text\n"
_g = _c.post("/api/notes/gd/gdoc", json={}).json()          # 업데이트: the note's own address
assert "new text" in _g["body"] and not (_N / "gd" / "gdoc-image1.png").exists(), _g["body"]
assert not _g["fields"].get("readonly")                       # a mirror is a note to write in
assert _c.delete("/api/notes/gd").status_code == 200
_m._atomic_write(_N / "gd.md", _m._join({"title": "Manual", "date": "2026-12-30", "readonly": True, "locked_by": "x", "locked_via": "gdoc",
                 "gdoc": "https://docs.google.com/document/d/FAKEdoc0000000000000000000000000000000000000/edit"}, "old\n"))
_g = _c.post("/api/notes/gd/gdoc", json={}).json()          # a mirror locked before: the lock goes
assert not _g["fields"].get("readonly") and "locked_via" not in _g["fields"], _g["fields"]
# A Google 슬라이드: a slide note of ```slide boards, from its pptx.
def _deck(dest):
    import zipfile as Z
    ns = 'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
    rel = lambda i, k, t: f'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="{i}" Type="x/{k}" Target="{t}"/></Relationships>'
    with Z.ZipFile(dest, "w") as z:
        z.writestr("ppt/presentation.xml", f'<p:presentation {ns}><p:sldIdLst><p:sldId r:id="rId1"/></p:sldIdLst><p:sldSz cx="9144000" cy="5143500"/></p:presentation>')
        z.writestr("ppt/_rels/presentation.xml.rels", rel("rId1", "slide", "slides/slide1.xml"))
        z.writestr("ppt/slides/slide1.xml", f'<p:sld {ns}><p:cSld><p:spTree><p:sp><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="127000" cy="127000"/></a:xfrm></p:spPr><p:txBody><a:p><a:r><a:t>Deck title</a:t></a:r></a:p></p:txBody></p:sp>'
                   '<p:pic><p:blipFill><a:blip r:embed="rId2"/></p:blipFill><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="127000" cy="127000"/></a:xfrm></p:spPr></p:pic></p:spTree></p:cSld></p:sld>')
        z.writestr("ppt/slides/_rels/slide1.xml.rels", rel("rId2", "image", "../media/image1.png"))
        z.writestr("ppt/media/image1.png", b"png")
_m._gdoc_get = lambda doc, fmt, dest, kind="document": _deck(dest) if fmt == "pptx" else dest.write_bytes(_gd[fmt].encode())
_g = _c.post("/api/notes/gd/gdoc", json={"url": "https://docs.google.com/presentation/d/FAKEdeck000000000000000000000000000000000000/edit"}).json()
assert _g["title"] == "Deck title" and _g["fields"]["mode"] == "slide" and _g["fields"]["ratio"] == "720x405", _g["fields"]
assert _g["body"].startswith("```slide 720x405\n[box 0 0 10 10 18]\nDeck title\n[box 0 0 10 10]\n![[gs-1-1.png]]") and (_N / "gd" / "gs-1-1.png").is_file(), _g["body"]
_g = _c.post("/api/notes/gd/gdoc", json={"url": "https://docs.google.com/document/d/FAKEdoc0000000000000000000000000000000000000/edit"}).json()
assert "mode" not in _g["fields"] and not (_N / "gd" / "gs-1-1.png").exists(), _g["fields"]   # a document again: no slide look left
# Release review N1: a note's own words and files are never lost to a pull.
_B = lambda: [t for t in _m.BIN.list() if t["record"]["id"].startswith("own-가져오기전-")]   # noqa: E731
(_N / "own.md").write_text("---\ntitle: Mine\n---\nmy own words\n", encoding="utf-8")
(_N / "own").mkdir(exist_ok=True)
(_N / "own" / "gdoc-image1.png").write_bytes(b"MY PICTURE")        # the person's, under a name a pull uses
(_N / "own" / "gdoc-image9.png").write_bytes(b"MINE TOO")          # theirs, a name no pull wrote
_DOC = {"url": "https://docs.google.com/document/d/FAKEdoc0000000000000000000000000000000000000/edit"}
_gd["md"] = "# Manual\n\n![][image1]\n\n[image1]: <data:image/png;base64,iVBORw0KGgo=>\n"
assert _c.post("/api/notes/own/gdoc", json=_DOC).status_code == 409    # not asked: nothing happens
assert "my own words" in (_N / "own.md").read_text(encoding="utf-8") and not _B()
_g = _c.post("/api/notes/own/gdoc", json={**_DOC, "replace": True}).json()
assert _g["title"] == "Manual" and len(_B()) == 1 and "my own words" in _B()[0]["text"], _B()
_aside = _N / ".bin" / _B()[0]["record"]["id"]
assert (_aside / "gdoc-image1.png").read_bytes() == b"MY PICTURE"          # their picture, kept aside
assert (_N / "own" / "gdoc-image9.png").read_bytes() == b"MINE TOO"         # not the pull's: left alone
_gd["md"] = "# Manual\n\nno pictures now\n"
_g = _c.post("/api/notes/own/gdoc", json={}).json()                        # 업데이트, nothing edited: no bin
assert len(_B()) == 1 and not (_N / "own" / "gdoc-image1.png").exists() and (_N / "own" / "gdoc-image9.png").exists()
_t0 = (_N / "own.md").read_text(encoding="utf-8")
(_N / "own.md").write_text(_t0.rstrip() + "\n\nedited here\n", encoding="utf-8")   # edited by hand since
import time as _t; _t.sleep(1.1)                                         # the bin's name is to the second
_c.post("/api/notes/own/gdoc", json={})                                    # edited since: its words go to the bin
assert len(_B()) == 2 and any("edited here" in t["text"] for t in _B()), _B()
(_N / "own.md").unlink()
(_N / "gd.md").unlink()
__import__("shutil").rmtree(_N / "gd")

# 도움말: only the files the globs find, looked up, never joined; release notes newest first.
_h = Path(tempfile.mkdtemp())
(_h / "service_manager/docs/releases").mkdir(parents=True)
(_h / "service_manager/docs/portal.md").write_text("---\ntitle: 포털 사용법\n---\n본문", encoding="utf-8")
(_h / "service_manager/docs/releases/2026-12-01-a.md").write_text("---\ntitle: 12월 1일\n---\nx", encoding="utf-8")
(_h / "service_manager/docs/releases/2026-12-10-b.md").write_text("x", encoding="utf-8")
(_h / "note").mkdir()
(_h / "note/HELP.md").write_text("# note\n", encoding="utf-8")
(_h / "secret.md").write_text("no", encoding="utf-8")
_m.HELP_ROOT = _h
_docs = _c.get("/api/help").json()["docs"]
assert [d["path"] for d in _docs] == ["service_manager/docs/portal.md", "note/HELP.md",
                                     "service_manager/docs/releases/2026-12-10-b.md",
                                     "service_manager/docs/releases/2026-12-01-a.md"], _docs
assert _docs[1]["title"] == "note 사용법" and _docs[2]["date"] == "2026-12-10"
assert _c.get("/api/help/note/HELP.md").json()["body"] == "# note\n"
for bad in ("secret.md", "../secret.md", "note/../secret.md", "service_manager/docs/../../secret.md"):
    assert _c.get(f"/api/help/{bad}").status_code == 404, bad
# 폴더 열기 only for a page on the portal's own computer (the proxy's x-lilak-same-host).
assert _c.get("/api/where", headers={"x-lilak-same-host": "0"}).json()["local"] is False
assert _c.get("/api/where", headers={"x-lilak-same-host": "1"}).json()["local"] is True
assert _c.get("/api/where").json()["local"] is True          # a portal that does not say yet
assert _c.post("/api/reveal", headers={"x-lilak-same-host": "0"}).status_code == 403
print("note folders ok")

# Two "+new" at once: both notes are made, under different names, and both
# saves land (each writer its own .tmp).
from concurrent.futures import ThreadPoolExecutor  # noqa: E402
from backend.main import NOTES as _N, NewBody, new_note  # noqa: E402
with ThreadPoolExecutor(4) as ex:
    _made = list(ex.map(lambda _: new_note(NewBody(title="같이"), {})["id"], range(4)))
assert len(set(_made)) == 4, _made
for _i in _made:
    assert (_N / f"{_i}.md").read_text(encoding="utf-8").startswith("---"), _i
    (_N / f"{_i}.md").unlink()

# #agent finds what is inside it (#agent/rack), not what merely starts the same.
from backend.main import tagged   # noqa: E402
(_N / "tree-check.md").write_text("---\ntitle: t\n---\n\n#Agent/rack\n\n- [ ] 할 일 #agent/note\n", encoding="utf-8")
(_N / "tree-other.md").write_text("---\ntitle: o\n---\n\n#agents\n", encoding="utf-8")
_got = tagged(tag="agent", project="", _={})["items"]
assert {x["key"] for x in _got} == {"notes", "todos"} and all(x["rec"]["id"] == "tree-check" for x in _got), _got
(_N / "tree-check.md").unlink()
(_N / "tree-other.md").unlink()

# A template saved from a note keeps the body alone, and the note made from
# it gets its own title and date rather than the template's.
from backend.main import TEMPLATES, TemplateBody, save_template   # noqa: E402
assert save_template(TemplateBody(name="회의 록", body="---\ntitle: x\n---\n\n## 논의\n\n#회의\n"), {}) == {"name": "회의 록"}
assert (TEMPLATES / "회의 록.md").read_text(encoding="utf-8") == "## 논의\n\n#회의\n"
_t = new_note(NewBody(title="그 회의", template="회의 록"), {})
assert _t["title"] == "그 회의" and "## 논의" in _t["body"], _t
(_N / f"{_t['id']}.md").unlink()
(TEMPLATES / "회의 록.md").unlink()
try:
    save_template(TemplateBody(name="  ", body="x"), {})
    raise AssertionError("a nameless template was saved")
except HTTPException as e:
    assert e.status_code == 400

# ── a save adds one final newline at most: reading and saving back changes nothing
from backend.main import _join, _split                                          # noqa: E402
_once = _join({"title": "t"}, "본문")
assert _once.endswith("본문\n") and _join(*_split(_once)) == _once, _once

# ── `@사람`: the name run together, without case, is the key ───────────────
# The same rule as the screen's (racklist tags.js nameKey): the two have to
# agree or a mention found here would not be the one shown there.
assert _name_key("Jung Woo Lee") == "jungwoolee"
assert _name_key("F.-K. Thielemann") == _name_key("F. K. Thielemann")
assert _name_key("이정우") == "이정우"

_names = lambda t: [m.group(1) for m in AUTH_RE.finditer(_no_code(t))]  # noqa: E731
# A mention starts a word; an address's `@` has a letter in front of it.
assert _names("고마워요 @이정우 그리고 @JungWooLee") == ["이정우", "JungWooLee"]
assert _names("@이정우 가 처음") == ["이정우"]
assert _names("(@이정우)") == ["이정우"]
assert _names("kim@jinr.ru 로 보냈다") == []
assert _names("a@b.com @이정우") == ["이정우"]
assert _names("```\n@이정우\n```") == []

# ── search finds a note by its title, and a body line still wins ──
from backend.main import search   # noqa: E402
_f = NOTES / "search-check.md"
_f.write_text("---\ntitle: 제목만 있는 낱말\ndate: 2026-11-03\n---\n\n본문 줄\n", encoding="utf-8")
assert [(h["id"], h["text"]) for h in search("제목만 있는", {})["hits"]] == [("search-check", "")]
assert search("본문 줄", {})["hits"][0]["text"] == "본문 줄"
_f.unlink()

# ── a due day written without its zero is still a due day ──
from backend.main import _todo_text   # noqa: E402
assert _todo_text("보내기 #TAMU » 2026-11-4") == ("보내기 #TAMU", "2026-11-04", "")
assert _todo_text("끝 » 2026-11-04 ✓ 2026-1-2") == ("끝", "2026-11-04", "2026-01-02")
from backend.main import URGENT_RE  # noqa: E402
assert all(URGENT_RE.search(s) for s in ["!! 보내기", "보내기 !!", "보내기 !! #TAMU"])
assert not any(URGENT_RE.search(s) for s in ["좋다!!", "!!!", "![[그림]]", "a!! b"])


# ── a recording is the only file the note lets you delete ─────────────────
assert REC_NAME.match("rec-20261110-093000.webm") and REC_NAME.match("rec-20261110-093000-2.m4a")
for bad in ("pic.png", "../rec-20261110-093000.webm", "rec-20261110-093000.webm/x", "rec-x.webm"):
    assert not REC_NAME.match(bad), bad
assert NOT_WORDS.match("[BLANK_AUDIO]") and NOT_WORDS.match("(음악)") and not NOT_WORDS.match("안녕 (웃음)")
# ── the slide PDF's ticket: one note, for a while, then never again ───────
import time as _t                          # noqa: E402
from backend import main as _m           # noqa: E402
_tk = _m._ticket("deck")
assert _m._ticket_for(_tk) == "deck" and _m._ticket_for("") is None and _m._ticket_for("nope") is None
_m.TICKETS[_tk] = ("deck", _t.time() - 1)
assert _m._ticket_for(_tk) is None
# ── a save keeps the first line's indentation, and settles in one round ───
from backend.main import _join, _split   # noqa: E402
_once = _join({"title": "t"}, "\n\n    code\nnext")
assert _split(_once)[1] == "    code\nnext\n"
assert _join(*_split(_once)) == _once
# ── a leaving page's save, merged against what it was handed ──────────────
from backend.main import _merge3   # noqa: E402
_b = "# 회의\n- [ ] 보내기\n- [ ] 확인\n\n메모\n"
assert _merge3(_b, _b + "새 문단\n", _b.replace("[ ] 보내기", "[x] 보내기")) == "# 회의\n- [x] 보내기\n- [ ] 확인\n\n메모\n새 문단\n"
assert _merge3(_b, _b.replace("메모", "내 메모"), _b.replace("메모", "받아쓴 말")) == "# 회의\n- [ ] 보내기\n- [ ] 확인\n\n내 메모\n받아쓴 말\n"
assert _merge3("a\nb\nc", "a\n1\nb\nc", "a\nb\n2\nc") == "a\n1\nb\n2\nc"
assert _merge3(_b, _b, "x") == "x" and _merge3(_b, "y", _b) == "y" and _merge3(_b, "z", "z") == "z"
print("note: ok")

# ── review: comments kept through saves, evidence written in ──────────────
from backend.main import NOTES as _RN, SaveBody, ReviewBody, ReplyBody, StateBody, CiteBody, add_review, cite, note_units, put_note, reply_review, review_state   # noqa: E402
_RN.mkdir(parents=True, exist_ok=True)
(_RN / "rv.md").write_text("---\ntitle: rv\n---\n\n첫 문장은 3 MeV. 둘째.\n", encoding="utf-8")
_me = {"authenticated": True, "username": "jw"}
_r = add_review("rv", ReviewBody(text="근거?", level="sentence", n=1), _me)
reply_review("rv", _r["id"], ReplyBody(text="고침", via="agent"), _me)
_v = note_units("rv", "paragraph", _me)
assert _v["units"][0]["comments"][0]["replies"][0]["via"] == "agent" and _v["units"][0]["needs"]
# a save that never saw the comment does not take it away
put_note("rv", SaveBody(fields={}, body="첫 문장은 3 MeV. 둘째.\n"), _me)
_u = note_units("rv", "sentence", _me)["units"][0]
assert _u["comments"][0]["id"] == _r["id"]
_n = cite("rv", CiteBody(level="sentence", n=1, hash=_u["hash"], key="kim2026"), _me)
assert _n["body"] == "첫 문장은 3 MeV [@kim2026]. 둘째.\n"
_u = note_units("rv", "sentence", _me)
assert _u["units"][0]["keys"] == ["kim2026"] and _u["units"][0]["comments"]        # the hash ignores the mark
# one piece rewritten in Review: only if it is still what the page showed
from backend.main import PieceBody, edit_piece   # noqa: E402
_was = _u["units"][1]["text"]
assert edit_piece("rv", PieceBody(level="sentence", n=2, was=_was, text="둘째는 고침."), _me)["body"].endswith("둘째는 고침.\n")
try:
    edit_piece("rv", PieceBody(level="sentence", n=2, was=_was, text="x"), _me)
    raise AssertionError("an edit over a changed piece went through")
except HTTPException as e:
    assert e.status_code == 409
review_state("rv", _r["id"], StateBody(state="resolved"), _me)
assert note_units("rv", "doc", _me)["counts"]["resolved"] == 1
(_RN / "rv.md").unlink()
print("review ok")

# ── read-only: locked against everything that writes what the note says ───
from backend.main import LockBody, TodoBody, lock_note, set_todo   # noqa: E402
(_RN / "lk.md").write_text("---\ntitle: lk\n---\n\n- [ ] 일\n", encoding="utf-8")
_a, _b = {"authenticated": True, "username": "a"}, {"authenticated": True, "username": "b"}
_n = lock_note("lk", LockBody(on=True, via="agent"), _a)
assert _n["fields"]["readonly"] and _n["fields"]["locked_by"] == "a" and _n["fields"]["locked_via"] == "agent"
for _try in (lambda: put_note("lk", SaveBody(body="바뀜\n"), _b),
             lambda: set_todo(TodoBody(id="lk", line=0, done=True), _b),
             lambda: delete_note("lk", _b),
             lambda: lock_note("lk", LockBody(on=False), _b),           # not the one who locked it
             lambda: lock_note("lk", LockBody(on=True, via="x"), _b)):  # nor take it over by locking again
    try:
        _try()
        raise AssertionError("a locked note was changed")
    except HTTPException as e:
        assert e.status_code in (403, 423)
assert lock_note("lk", LockBody(on=True), _a)["fields"]["locked_by"] == "a"          # the locker may again
# how it is looked at may still change, and a save never unlocks it
assert put_note("lk", SaveBody(fields={"mode": "slide"}), _b)["fields"]["readonly"]
assert not lock_note("lk", LockBody(on=False), {"authenticated": True, "username": "m", "role": "manager"})["fields"].get("readonly")
assert put_note("lk", SaveBody(body="바뀜\n"), _b)["body"] == "바뀜\n"
(_RN / "lk.md").unlink()
print("lock ok")

# ── a code note: all code, so no tags and no people in it ─────────────────
from backend.main import _read   # noqa: E402
(_RN / "cd.md").write_text("---\ntitle: cd\nformat: code\nlang: cpp\n---\n\n#include <x>\n@decor\n", encoding="utf-8")
assert _read(_RN / "cd.md")["tags"] == [] and _read(_RN / "cd.md")["authors"] == []
(_RN / "cd.md").unlink()
print("code ok")

# ── a title with `#` or `%`: the id stays an address (no fragment, no escape) ──
from backend.main import _slug   # noqa: E402
assert _slug("규칙 (초안) — 이슈 #43, 100%") == "규칙 (초안) — 이슈 43, 100"
_made = new_note(NewBody(title="계획 (#6)"), {"authenticated": True})
assert "#" not in _made["id"] and _made["title"] == "계획 (#6)"
(_N / f"{_made['id']}.md").unlink()
print("slug ok")

# ── a review round (#6): held still, suggestions decided by the owner ─────
from backend.main import RoundBody, DecideBody, review_round, decide_review   # noqa: E402
_own, _rev = {"authenticated": True, "username": "own"}, {"authenticated": True, "username": "rev"}
_mk = new_note(NewBody(title="rr"), _own)
assert _mk["fields"]["owner"] == "own"
_id = _mk["id"]
put_note(_id, SaveBody(body="The beam was 5 MeV. It worked well.\n"), _own)
# Who may open one: the owner (or a manager) — not anyone, on a note with an owner.
try:
    review_round(_id, RoundBody(action="open"), _rev)
    raise AssertionError("a reviewer held someone else's note still")
except HTTPException as e:
    assert e.status_code == 403
from backend.main import REVIEWS   # noqa: E402
_n = review_round(_id, RoundBody(action="open"), _own)
assert _n["fields"]["review_round"]["by"] == "own" and (REVIEWS / _id).is_dir()
try:
    put_note(_id, SaveBody(body="changed\n"), _own)
    raise AssertionError("a note under review was changed")
except HTTPException as e:
    assert e.status_code == 423 and "review" in e.detail
_b = _n["body"]
_s = add_review(_id, ReviewBody(kind="suggest", text="6 MeV", start=_b.index("5 MeV"), end=_b.index("5 MeV") + 5), _rev)
assert add_review(_id, ReviewBody(kind="suggest", text="x ", start=0, end=3), _rev)["text"] == "x "   # spaces kept
_d = add_review(_id, ReviewBody(kind="delete", start=_b.index(" It worked"), end=_b.index("well.") + 5), _rev)
_c = add_review(_id, ReviewBody(text="why?", start=0, end=8), _rev)
assert _s["anchor"]["level"] == "range" and _s["round"]
try:
    decide_review(_id, DecideBody(accept=True), _s["id"], _rev) if False else decide_review(_id, _s["id"], DecideBody(accept=True), _rev)
    raise AssertionError("a reviewer accepted their own suggestion")
except HTTPException as e:
    assert e.status_code == 403
_n = decide_review(_id, _s["id"], DecideBody(accept=True), _own)
assert _n["body"] == "The beam was 6 MeV. It worked well.\n"
_n = decide_review(_id, _d["id"], DecideBody(accept=True), _own)
assert _n["body"] == "The beam was 6 MeV.\n"
assert next(r for r in _n["fields"]["reviews"] if r["id"] == _s["id"])["original"] == "5 MeV"
# the comment still finds its piece
assert _c["id"] in [c["id"] for c in note_units(_id, "sentence", _own)["units"][0]["comments"]]
_n = review_round(_id, RoundBody(action="close"), _own)
assert "review_round" not in _n["fields"] and _n["fields"]["review_rounds"][0].get("closed")
put_note(_id, SaveBody(body="free again\n"), _own)
# 원문 보기, and back to it (stage 3): what stood is kept as a round of its own
from backend.main import round_original   # noqa: E402
_r0 = _n["fields"]["review_rounds"][0]["id"]
assert round_original(_id, _r0, _own)["body"] == "The beam was 5 MeV. It worked well.\n"
for _bad in ("../x", "nope"):
    try:
        round_original(_id, _bad, _own)
        raise AssertionError("a bad round id was read")
    except HTTPException as e:
        assert e.status_code == 400
try:
    review_round(_id, RoundBody(action="revert", round=_r0), _rev)
    raise AssertionError("a reviewer reverted the note")
except HTTPException as e:
    assert e.status_code == 403
_n = review_round(_id, RoundBody(action="revert", round=_r0), _own)
assert _n["body"] == "The beam was 5 MeV. It worked well.\n"
_back = _n["fields"]["review_rounds"][-1]
assert _back["revert_of"] == _r0 and round_original(_id, _back["id"], _own)["body"] == "free again\n"
assert len(_n["fields"]["reviews"]) == 4                     # the comments stay
# only a round this note lists: a note made later under a deleted one's name reads no old text
try:
    round_original(_id, "20000101-000000", _own)
    raise AssertionError("a round the note does not list was read")
except HTTPException as e:
    assert e.status_code == 404
(_RN / f"{_id}.md").unlink()

# A note with no owner (made before owners): whoever opens a round on it
# becomes its owner (the user's rule) — and decides; another may not.
_mgr = {"authenticated": True, "username": "boss", "role": "manager"}
(_RN / "old.md").write_text("---\ntitle: old\n---\n\nOld text here.\n", encoding="utf-8")
_n = review_round("old", RoundBody(action="open"), _rev)
assert _n["fields"]["owner"] == "rev"
_s = add_review("old", ReviewBody(kind="suggest", text="New", start=0, end=3), _own)
try:
    decide_review("old", _s["id"], DecideBody(accept=True), _own)
    raise AssertionError("someone else decided on the opener's note")
except HTTPException as e:
    assert e.status_code == 403
assert decide_review("old", _s["id"], DecideBody(accept=True), _rev)["body"] == "New text here.\n"
try:
    review_round("old", RoundBody(action="close"), _own)
    raise AssertionError("someone else closed the round")
except HTTPException as e:
    assert e.status_code == 403
_n = review_round("old", RoundBody(action="close"), _rev)
assert "review_round" not in _n["fields"]

# A locked note: no round opens on it, and no decision changes it.
from backend.main import LockBody, lock_note   # noqa: E402
_n = review_round("old", RoundBody(action="open"), _mgr)
_s = add_review("old", ReviewBody(kind="delete", start=0, end=4), _rev)
lock_note("old", LockBody(on=True), _mgr)
try:
    decide_review("old", _s["id"], DecideBody(accept=True), _mgr)
    raise AssertionError("a decision changed a locked note")
except HTTPException as e:
    assert e.status_code == 423
review_round("old", RoundBody(action="close"), _mgr)
try:
    review_round("old", RoundBody(action="open"), _mgr)
    raise AssertionError("a round opened on a locked note")
except HTTPException as e:
    assert e.status_code == 423
(_RN / "old.md").unlink()

# /state is a comment's: open or resolved, by its writer, the owner or a manager.
# A decided suggestion opened again would be taken again — elsewhere: the
# reviewers' case, "alpha beta. alpha gamma." went to "ZZ beta. ZZ gamma.".
from backend.main import StateBody as _SB, review_state as _rs   # noqa: E402
_x = {"authenticated": True, "username": "stranger"}
_mk = new_note(NewBody(title="st"), _own)["id"]
put_note(_mk, SaveBody(body="alpha beta. alpha gamma.\n"), _own)
review_round(_mk, RoundBody(action="open"), _own)
_s = add_review(_mk, ReviewBody(kind="suggest", text="ZZ", start=0, end=5), _rev)
_c = add_review(_mk, ReviewBody(text="why?", start=6, end=10), _rev)
assert _c["who"] == "rev"
for _st in ("resolved", "open"):
    try:
        _rs(_mk, _s["id"], _SB(state=_st), _x)
        raise AssertionError("a suggestion's state was set by hand")
    except HTTPException as e:
        assert e.status_code == 409
assert decide_review(_mk, _s["id"], DecideBody(accept=True), _own)["body"] == "ZZ beta. alpha gamma.\n"
try:
    _rs(_mk, _s["id"], _SB(state="open"), _own)              # not even its owner: decided is decided
    raise AssertionError("a decided suggestion was opened again")
except HTTPException as e:
    assert e.status_code == 409
try:
    decide_review(_mk, _s["id"], DecideBody(accept=True), _own)
    raise AssertionError("a suggestion was taken twice")
except HTTPException as e:
    assert e.status_code == 409
try:
    _rs(_mk, _c["id"], _SB(state="resolved"), _x)
    raise AssertionError("a stranger resolved someone's comment")
except HTTPException as e:
    assert e.status_code == 403
assert _rs(_mk, _c["id"], _SB(state="resolved"), _rev)["state"] == "resolved"     # its writer
assert _rs(_mk, _c["id"], _SB(state="open"), _own)["state"] == "open"             # the owner
assert _rs(_mk, _c["id"], _SB(state="resolved"), {**_x, "role": "manager"})["state"] == "resolved"
# an owner seen by email at one time and by account name at another is one owner
_n = review_round(_mk, RoundBody(action="close"), {"authenticated": True, "username": "own", "email": "own@x"})
assert "review_round" not in _n["fields"]
(_RN / f"{_mk}.md").unlink()

# `owner: ""` is no owner: whoever opens a round becomes it (the user's rule)
(_RN / "blank.md").write_text("---\ntitle: blank\nowner: ''\n---\n\nText.\n", encoding="utf-8")
assert review_round("blank", RoundBody(action="open"), _rev)["fields"]["owner"] == "rev"
(_RN / "blank.md").unlink()
# One review: a suggestion and why (2026-11-30); an empty suggestion is not a deletion.
from backend.main import undo_review, reply_review, ReplyBody, review_state, StateBody   # noqa: E402
_mk = new_note(NewBody(title="un"), _own)["id"]
put_note(_mk, SaveBody(body="one two three. four five.\n"), _own)
review_round(_mk, RoundBody(action="open"), _own)
_s = add_review(_mk, ReviewBody(kind="suggest", text="TWO", why="capitals", start=4, end=7), _rev)
assert _s["why"] == "capitals" and _s["text"] == "TWO"
try:
    add_review(_mk, ReviewBody(kind="suggest", text="", start=4, end=7), _rev)
    raise AssertionError("an empty suggestion was kept")
except HTTPException as e:
    assert e.status_code == 400
_d = add_review(_mk, ReviewBody(kind="delete", why="not needed", start=15, end=19), _rev)
assert _d["text"] == "" and _d["why"] == "not needed"
# Taken back by who decides: accepted → the words back; refused → open again.
assert decide_review(_mk, _s["id"], DecideBody(accept=True), _own)["body"] == "one TWO three. four five.\n"
assert decide_review(_mk, _d["id"], DecideBody(accept=True), _own)["body"] == "one TWO three.  five.\n"
for _who_ in (_rev, _x):
    try:
        undo_review(_mk, _s["id"], _who_)
        raise AssertionError("someone else took back the owner's decision")
    except HTTPException as e:
        assert e.status_code == 403
_n = undo_review(_mk, _d["id"], _own)
assert _n["body"] == "one TWO three. four five.\n"
assert next(r for r in _n["fields"]["reviews"] if r["id"] == _d["id"])["state"] == "open"
_n = undo_review(_mk, _s["id"], {**_x, "role": "manager"})
assert _n["body"] == "one two three. four five.\n"
try:
    undo_review(_mk, _s["id"], _own)                       # open: nothing to take back
    raise AssertionError("an open suggestion was taken back")
except HTTPException as e:
    assert e.status_code == 409
decide_review(_mk, _s["id"], DecideBody(accept=False), _own)
assert undo_review(_mk, _s["id"], _own)["body"] == "one two three. four five.\n"     # refused: open again, text as it was
# Accepted, then the words round it changed: not taken back, and why.
decide_review(_mk, _s["id"], DecideBody(accept=True), _own)
review_round(_mk, RoundBody(action="close"), _own)
put_note(_mk, SaveBody(body="one TWO 3. four five.\n"), _own)
try:
    undo_review(_mk, _s["id"], _own)
    raise AssertionError("a changed place was overwritten")
except HTTPException as e:
    assert e.status_code == 409
# Replies: anyone signed in, with who and when; not on a locked note.
_r = reply_review(_mk, _s["id"], ReplyBody(text="agreed"), _x)
assert _r["replies"][-1]["who"] == "stranger" and _r["replies"][-1]["at"]
lock_note(_mk, LockBody(on=True), _own)
try:
    reply_review(_mk, _s["id"], ReplyBody(text="x"), _x)
    raise AssertionError("a reply went onto a locked note")
except HTTPException as e:
    assert e.status_code == 423
try:
    undo_review(_mk, _s["id"], _own)
    raise AssertionError("a locked note's decision was taken back")
except HTTPException as e:
    assert e.status_code == 423
try:
    add_review(_mk, ReviewBody(text="x", start=0, end=3), _x)
    raise AssertionError("a review went onto a locked note")
except HTTPException as e:
    assert e.status_code == 423
lock_note(_mk, LockBody(on=False), _own)
_c2 = add_review(_mk, ReviewBody(text="a comment", start=0, end=3), _x)
lock_note(_mk, LockBody(on=True), _own)
try:
    review_state(_mk, _c2["id"], StateBody(state="resolved"), _own)
    raise AssertionError("a locked note's comment was resolved")
except HTTPException as e:
    assert e.status_code == 423
lock_note(_mk, LockBody(on=False), _own)
# A suggestion whose place is gone (another accepted suggestion rewrote the
# words round it) is not put onto the same words somewhere else.
_gn = new_note(NewBody(title="gn"), _own)["id"]
put_note(_gn, SaveBody(body="Our data were bad. Other data stay.\n"), _own)
review_round(_gn, RoundBody(action="open"), _own)
_A = add_review(_gn, ReviewBody(kind="suggest", text="These numbers were fine.", start=0, end=18), _rev)
_B = add_review(_gn, ReviewBody(kind="suggest", text="DATA", start=4, end=8), _rev)
decide_review(_gn, _A["id"], DecideBody(accept=True), _own)
try:
    decide_review(_gn, _B["id"], DecideBody(accept=True), _own)
    raise AssertionError("a gone place's suggestion changed other words")
except HTTPException as e:
    assert e.status_code == 409
assert "Other data stay." in decide_review(_gn, _B["id"], DecideBody(accept=False), _own)["body"]
(_RN / f"{_gn}.md").unlink()
(_RN / f"{_mk}.md").unlink()

import shutil   # noqa: E402
shutil.rmtree(REVIEWS, ignore_errors=True)
print("round ok")

# An attachment is never a page at the portal's address: html, svg and a
# disguised name go down as files; a picture is shown, with nosniff.
from backend.main import get_file, FILES   # noqa: E402
FILES.mkdir(parents=True, exist_ok=True)
for _nm in ("x.html", "x.svg", "x.png.html", "x.png"):
    (FILES / _nm).write_bytes(b"<script>1</script>")
    _r = get_file(_nm, "", _own)
    _cd = _r.headers.get("content-disposition", "")
    assert _r.headers["x-content-type-options"] == "nosniff"
    if _nm == "x.png":
        assert _cd.startswith("inline") and _r.media_type == "image/png"
    else:
        assert _cd.startswith("attachment") and _r.media_type == "application/octet-stream", _nm
    (FILES / _nm).unlink()
print("files ok")

# ── ★ from an agent: a save that hands back the fields with `favorite` sets it,
# one that hands them back without it takes it off; a save of the body alone
# (fields left out) keeps it as it was ────────────────────────────────────
(_RN / "fav.md").write_text("---\ntitle: fav\n---\n\nwords\n", encoding="utf-8")
assert put_note("fav", SaveBody(fields={"favorite": True}), _me)["fields"].get("favorite") is True
assert put_note("fav", SaveBody(body="more words\n"), _me)["fields"].get("favorite") is True
assert "favorite" not in put_note("fav", SaveBody(fields={}), _me)["fields"]
(_RN / "fav.md").unlink()
print("favorite ok")
