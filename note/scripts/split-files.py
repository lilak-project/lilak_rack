#!/usr/bin/env python3
"""Move a note project's shared `files/` into each note's own folder (2026-12-02).

    notes/ha.md + files/a.png   ->   notes/ha.md + notes/ha/a.png

- a file one note shows moves into that note's folder;
- a file several notes show is copied into each of them;
- a file no note shows stays in `files/` (the portal's tidy asks about it later),
  or with --drop-unused is deleted;
- a tex note's old folder `files/<note>/` moves to `notes/<note>/` (no note of that name: stays).
Everything in `files/` is zipped first to <data>/_backups/note-files-<project>-<time>.zip.

    split-files.py <project dir> [...]            what it would do
    split-files.py --apply <project dir> [...]    do it
    split-files.py --apply --drop-unused <dir>    and delete what no note shows (zipped first)
"""
import re
import shutil
import sys
import unicodedata
import zipfile
from urllib.parse import unquote
from datetime import datetime
from pathlib import Path

EMBED = re.compile(r"!\[\[([^\]\n|]+)")
MDIMG = re.compile(r"!\[[^\]\n]*\]\(([^)\s]+)\)")


def same(name: str) -> str:
    """As the note service compares names (main._same): `%20`, NFD/NFC and case aside."""
    return unicodedata.normalize("NFC", unquote(name.strip())).casefold()


def plan(proj: Path):
    notes, files = proj / "notes", proj / "files"
    users: dict = {}
    for p in sorted(notes.glob("*.md")):
        text = p.read_text(encoding="utf-8", errors="replace")
        for n in EMBED.findall(text) + MDIMG.findall(text):
            users.setdefault(same(n), set()).add(p.stem)
    out = []                                    # (what, source, [destinations])
    if not files.is_dir():
        return out
    for f in sorted(files.iterdir()):
        if f.name.startswith("."):
            continue
        if f.is_dir():
            out.append(("folder", f, [notes / f.name] if (notes / f.name).with_suffix(".md").is_file() else []))
        else:
            out.append(("file", f, [notes / u / f.name for u in sorted(users.get(same(f.name), ()))]))
    return out


def free(dst: Path) -> Path:
    """A name not taken in that folder (the note's own may already hold one)."""
    n, stem, ext = 1, dst.stem, dst.suffix
    while dst.exists():
        dst, n = dst.with_name(f"{stem}-{n}{ext}"), n + 1
    return dst


def main(argv):
    apply, drop = "--apply" in argv, "--drop-unused" in argv
    for arg in [a for a in argv if not a.startswith("--")]:
        proj = Path(arg).expanduser().resolve()
        steps = plan(proj)
        moved = sum(1 for w, _, d in steps if w == "file" and len(d) == 1)
        copied = sum(1 for w, _, d in steps if w == "file" and len(d) > 1)
        dropped = sum(1 for w, _, d in steps if not d)
        folders = sum(1 for w, _, d in steps if w == "folder" and d)
        print(f"{proj.name}: move {moved}, copy {copied} (to each note), {'delete' if drop else 'leave'} {dropped}, tex folders {folders}")
        for w, src, dst in steps:
            if not dst or len(dst) > 1:
                print(f"   {('delete' if drop and w == 'file' else 'leave ') if not dst else 'copy  '} {src.name}{'/' if w == 'folder' else ''}"
                      + (f"  -> {', '.join(d.parent.name for d in dst)}" if dst else ""))
        if not apply or not steps:
            continue
        backups = proj.parents[2] / "_backups"          # data/note/projects/<p> -> data/_backups
        backups.mkdir(parents=True, exist_ok=True)
        zpath = backups / f"note-files-{proj.name}-{datetime.now():%Y%m%d-%H%M%S}.zip"
        with zipfile.ZipFile(zpath, "w", zipfile.ZIP_DEFLATED) as z:
            for f in (proj / "files").rglob("*"):
                if f.is_file():
                    z.write(f, f.relative_to(proj).as_posix())
        print(f"   backup {zpath}")
        for w, src, dst in steps:
            if not dst and not (drop and w == "file"):
                continue                      # no note shows it: it stays where it is
            if w == "folder":
                if dst:
                    dst[0].mkdir(parents=True, exist_ok=True)
                    for f in sorted(src.rglob("*")):
                        if f.is_file():
                            to = free(dst[0] / f.relative_to(src))
                            to.parent.mkdir(parents=True, exist_ok=True)
                            f.rename(to)
                shutil.rmtree(src)
                continue
            for d in dst:
                d.parent.mkdir(parents=True, exist_ok=True)
                to = d if not d.exists() else free(d)
                if to != d:
                    print(f"   ! {d.parent.name} already had {d.name}; kept as {to.name}")
                shutil.copy2(src, to)
            src.unlink()
        print("   done")


if __name__ == "__main__":
    main(sys.argv[1:])
