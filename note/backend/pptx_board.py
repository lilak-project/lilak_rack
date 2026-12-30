"""A pptx (Google 슬라이드's export) as note slides that keep their layout
(2026-12-30). Each slide becomes one ```slide block: its text boxes, pictures
and tables as `[box x y w h …]` at the place they had, in points, each box's
words plain markdown under it (reading.jsx / board.js draw it).

    ```slide 720x405
    [box 66 0 182 23 18]
    CsI(Tl)+MPPC
    [box 73 30 127 134 crop=11.1,34.9,36.4,23.5]
    ![[gs-2-1.png]]
    ```

Only what a slide is drawn from: positions (a placeholder's from its layout or
master when the slide does not say), text with bullets, bold, italic, size and
alignment, cropped pictures, tables. Colours, fonts, shapes' fills, animations
are left behind; the PDF (Google's) is the look.
"""
import posixpath
import re
import zipfile
import xml.etree.ElementTree as ET

NS = {
    "a": "http://schemas.openxmlformats.org/drawingml/2006/main",
    "p": "http://schemas.openxmlformats.org/presentationml/2006/main",
    "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
}
REL = "{http://schemas.openxmlformats.org/package/2006/relationships}Relationship"
RID = "{%s}id" % NS["r"]
EMBED = "{%s}embed" % NS["r"]
EMU = 12700                      # per point
PIC_EXT = {"png", "jpg", "jpeg", "gif", "webp", "svg"}


def _pt(v) -> float:
    return round(int(v) / EMU, 1)


def _num(x: float) -> str:
    return f"{x + 0.0:g}" if x else "0"            # never `-0`


class _Pkg:
    def __init__(self, z: zipfile.ZipFile):
        self.z = z

    def xml(self, name):
        return ET.fromstring(self.z.read(name))

    def rels(self, part):
        d, b = posixpath.split(part)
        name = posixpath.join(d, "_rels", b + ".rels")
        if name not in self.z.namelist():
            return {}
        return {r.get("Id"): (r.get("Type", "").rsplit("/", 1)[-1], posixpath.normpath(posixpath.join(d, r.get("Target", ""))))
                for r in self.xml(name).iter(REL)}


def _xfrm(el):
    x = el.find("a:xfrm", NS) if el is not None else None
    if x is None:
        return None
    off, ext = x.find("a:off", NS), x.find("a:ext", NS)
    if off is None or ext is None:
        return None
    return [int(off.get("x", 0)), int(off.get("y", 0)), int(ext.get("cx", 0)), int(ext.get("cy", 0))]


def _ph(sp):
    ph = sp.find(".//p:nvPr/p:ph", NS)
    return None if ph is None else (ph.get("type", "body"), ph.get("idx", ""))


def _placeholders(pkg, part):
    """Where each placeholder of a layout or master stands, and its type size
    (pt): by type, and by idx."""
    out = {}
    for sp in pkg.xml(part).iter("{%s}sp" % NS["p"]):
        ph, at = _ph(sp), _xfrm(sp.find("p:spPr", NS))
        if not ph:
            continue
        d = sp.find("p:txBody/a:lstStyle/a:lvl1pPr/a:defRPr", NS)
        size = int(d.get("sz")) / 100 if d is not None and d.get("sz") else None
        for key in [("type", ph[0])] + ([("idx", ph[1])] if ph[1] else []):
            had = out.get(key, {})
            out[key] = {"at": had.get("at") or at, "size": had.get("size") or size}
    return out


def _esc(t: str) -> str:
    """Words as words: what markdown or the note would read as marks."""
    t = re.sub(r"([\\`*_\[\]$#<>~=|])", r"\\\1", t)
    return re.sub(r"^(\s*)(\d+)\.(\s)", r"\1\2\\.\3", re.sub(r"^(\s*)([-+])(\s)", r"\1\\\2\3", t))


def _runs(p) -> tuple:
    """A paragraph's words with their marks, and the size of its first run (pt)."""
    out, size = [], None
    for el in p:
        tag = el.tag.split("}")[1]
        if tag == "br":
            out.append("<br>")
        elif tag in ("r", "fld"):
            t = "".join(x.text or "" for x in el.iter("{%s}t" % NS["a"]))
            if not t:
                continue
            rp = el.find("a:rPr", NS)
            if rp is not None and size is None and rp.get("sz"):
                size = int(rp.get("sz")) / 100
            w = _esc(t)
            lead, core, tail = re.match(r"^(\s*)(.*?)(\s*)$", w, re.S).groups()
            if core and rp is not None and rp.get("b") == "1":
                core = f"**{core}**"
            if core and rp is not None and rp.get("i") == "1":
                core = f"*{core}*"
            out.append(lead + core + tail)
    return "".join(out).replace("<br>", "  \n"), size


def _text(body, default=18.0) -> tuple:
    """A text box's words as markdown, its type size, and its alignment."""
    lines, size, align = [], None, ""
    for p in body.findall("a:p", NS):
        words, s = _runs(p)
        size = size or s
        pp = p.find("a:pPr", NS)
        if pp is not None and not align and pp.get("algn") in ("ctr", "r"):
            align = "center" if pp.get("algn") == "ctr" else "right"
        if not words.strip():
            lines.append("")
            continue
        lvl = int(pp.get("lvl", 0)) if pp is not None else 0
        bullet = pp is not None and (pp.find("a:buChar", NS) is not None or pp.find("a:buAutoNum", NS) is not None)
        if bullet:
            mark = "1." if pp.find("a:buAutoNum", NS) is not None else "-"
            lines.append("  " * lvl + f"{mark} {words}")
        else:
            lines.append(words)
    while lines and not lines[-1]:
        lines.pop()
    while lines and not lines[0]:
        lines.pop(0)
    # a run of words is a paragraph each: markdown joins lines that touch
    md, last = [], None
    for l in lines:
        item = bool(re.match(r"\s*(-|\d+\.)\s", l))
        if md and l and last is not None and not (item and last):
            md.append("")
        md.append(l)
        last = item if l else None
    return "\n".join(md), size or default, align


def _table(frame) -> str:
    rows = []
    for tr in frame.iter("{%s}tr" % NS["a"]):
        cells = [_text(tc.find("a:txBody", NS))[0].replace("\n\n", " ").replace("\n", " ").replace("|", "\\|") if tc.find("a:txBody", NS) is not None else ""
                 for tc in tr.findall("a:tc", NS)]
        rows.append("| " + " | ".join(cells) + " |")
    if not rows:
        return ""
    n = rows[0].count(" | ") + 1
    return "\n".join([rows[0], "|" + " --- |" * n, *rows[1:]])


def convert(path, save) -> tuple:
    """(markdown, width, height, first words) of the pptx at `path`. Each picture
    goes to `save(name, data)` once, as `gs-<slide>-<n>.<ext>`."""
    with zipfile.ZipFile(path) as z:
        pkg = _Pkg(z)
        pres = pkg.xml("ppt/presentation.xml")
        sz = pres.find("p:sldSz", NS)
        W, H = (_pt(sz.get("cx")), _pt(sz.get("cy"))) if sz is not None and sz.get("cx") else (720, 405)   # Google's own
        prels = pkg.rels("ppt/presentation.xml")
        order = [prels[s.get(RID)][1] for s in pres.iterfind("p:sldIdLst/p:sldId", NS) if s.get(RID) in prels]
        slides, first = [], ""
        for k, part in enumerate(order, 1):
            rels = pkg.rels(part)
            layout = next((t for kind, t in rels.values() if kind == "slideLayout"), None)
            inherit = {}
            if layout:
                master = next((t for kind, t in pkg.rels(layout).values() if kind == "slideMaster"), None)
                mine, theirs = _placeholders(pkg, layout), _placeholders(pkg, master) if master else {}
                inherit = {k: {"at": (mine.get(k) or {}).get("at") or (theirs.get(k) or {}).get("at"),
                               "size": (mine.get(k) or {}).get("size") or (theirs.get(k) or {}).get("size")}
                           for k in {*mine, *theirs}}
            boxes, pics = [], 0

            def walk(tree, at=lambda r: r):
                nonlocal pics, first
                for el in tree:
                    tag = el.tag.split("}")[1]
                    if tag == "grpSp":
                        g = el.find("p:grpSpPr/a:xfrm", NS)
                        if g is None:
                            walk(el, at)
                            continue
                        off, ext, co, ce = (g.find(f"a:{n}", NS) for n in ("off", "ext", "chOff", "chExt"))
                        o = [int(off.get("x")), int(off.get("y")), int(ext.get("cx")), int(ext.get("cy"))]
                        c = [int(co.get("x")), int(co.get("y")), int(ce.get("cx")) or 1, int(ce.get("cy")) or 1]
                        sx, sy = o[2] / c[2], o[3] / c[3]
                        walk(el, lambda r, o=o, c=c, sx=sx, sy=sy, up=at: up(
                            [o[0] + (r[0] - c[0]) * sx, o[1] + (r[1] - c[1]) * sy, r[2] * sx, r[3] * sy]))
                        continue
                    if tag == "sp":
                        ph = _ph(el)
                        base = (ph and (inherit.get(("idx", ph[1])) or inherit.get(("type", ph[0])))) or {}
                        r = _xfrm(el.find("p:spPr", NS)) or base.get("at")
                        body = el.find("p:txBody", NS)
                        if not r or body is None:
                            continue
                        title = ph and ph[0] in ("title", "ctrTitle")
                        md, size, align = _text(body, base.get("size") or (28.0 if title else 18.0))
                        if not md.strip():
                            continue
                        anchor = (body.find("a:bodyPr", NS).get("anchor") if body.find("a:bodyPr", NS) is not None else "") or ""
                        opts = [_num(size)] + ([align] if align else []) + (["middle"] if anchor == "ctr" else ["bottom"] if anchor == "b" else [])
                        first = first or re.sub(r"[*\\]", "", md.split("\n")[0]).strip()
                        boxes.append((at(r), opts, md))
                    elif tag == "pic":
                        r = _xfrm(el.find("p:spPr", NS))
                        blip = el.find("p:blipFill/a:blip", NS)
                        target = rels.get(blip.get(EMBED)) if blip is not None else None
                        if not r or not target:
                            continue
                        ext = target[1].rsplit(".", 1)[-1].lower()
                        if ext not in PIC_EXT:
                            continue
                        pics += 1
                        name = f"gs-{k}-{pics}.{'jpg' if ext == 'jpeg' else ext}"
                        save(name, z.read(target[1]))
                        opts = []
                        crop = el.find("p:blipFill/a:srcRect", NS)
                        if crop is not None and any(crop.get(s) for s in "ltrb"):
                            opts.append("crop=" + ",".join(_num(round(int(crop.get(s, 0)) / 1000, 1)) for s in "ltrb"))
                        boxes.append((at(r), opts, f"![[{name}]]"))
                    elif tag == "graphicFrame":
                        tbl = el.find(".//a:tbl", NS)
                        x = el.find("p:xfrm", NS)
                        if tbl is None or x is None:
                            continue
                        off, ext = x.find("a:off", NS), x.find("a:ext", NS)
                        r = [int(off.get("x")), int(off.get("y")), int(ext.get("cx")), int(ext.get("cy"))]
                        boxes.append((at(r), ["12"], _table(tbl)))

            tree = pkg.xml(part).find("p:cSld/p:spTree", NS)
            if tree is not None:
                walk(tree)
            lines = [f"```slide {_num(W)}x{_num(H)}"]
            for r, opts, md in boxes:
                lines.append("[box " + " ".join([*(_num(_pt(v)) for v in r), *opts]) + "]")
                lines.append(md)
            lines.append("```")
            slides.append("\n".join(lines))
    return "\n\n---\n\n".join(slides) + "\n", W, H, first


if __name__ == "__main__":          # a check: a slide of a box, a bullet, a crop
    import io
    import tempfile
    P = '<?xml version="1.0"?><p:presentation xmlns:p="%s" xmlns:r="%s"><p:sldIdLst><p:sldId r:id="rId1"/></p:sldIdLst><p:sldSz cx="9144000" cy="5143500"/></p:presentation>' % (NS["p"], NS["r"])
    S = ('<p:sld xmlns:p="%s" xmlns:a="%s" xmlns:r="%s"><p:cSld><p:spTree>'
         '<p:sp><p:nvSpPr><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="127000" y="254000"/><a:ext cx="1270000" cy="635000"/></a:xfrm></p:spPr>'
         '<p:txBody><a:bodyPr anchor="ctr"/><a:p><a:pPr algn="ctr"/><a:r><a:rPr sz="2400" b="1"/><a:t>Title #1 *x*</a:t></a:r></a:p>'
         '<a:p><a:pPr lvl="1"><a:buChar char="-"/></a:pPr><a:r><a:t>item</a:t></a:r></a:p></p:txBody></p:sp>'
         '<p:pic><p:blipFill><a:blip r:embed="rId2"/><a:srcRect l="10000" t="5000"/></p:blipFill><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="12700" cy="25400"/></a:xfrm></p:spPr></p:pic>'
         '</p:spTree></p:cSld></p:sld>') % (NS["p"], NS["a"], NS["r"])
    R = lambda *t: '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + "".join(  # noqa: E731
        f'<Relationship Id="{i}" Type="x/{k}" Target="{g}"/>' for i, k, g in t) + "</Relationships>"
    b = io.BytesIO()
    with zipfile.ZipFile(b, "w") as z:
        z.writestr("ppt/presentation.xml", P)
        z.writestr("ppt/_rels/presentation.xml.rels", R(("rId1", "slide", "slides/slide1.xml")))
        z.writestr("ppt/slides/slide1.xml", S)
        z.writestr("ppt/slides/_rels/slide1.xml.rels", R(("rId2", "image", "../media/image1.png")))
        z.writestr("ppt/media/image1.png", b"png")
    with tempfile.NamedTemporaryFile(suffix=".pptx") as t:
        t.write(b.getvalue()); t.flush()
        got = {}
        md, w, h, first = convert(t.name, lambda n, d: got.__setitem__(n, d))
    assert (w, h) == (720, 405) and got == {"gs-1-1.png": b"png"}, (w, h, got)
    assert "[box 10 20 100 50 24 center middle]\n**Title \\#1 \\*x\\***\n\n  - item" in md, md
    assert "[box 0 0 1 2 crop=10,5,0,0]\n![[gs-1-1.png]]" in md, md
    assert first == "Title #1 x", first
    print("pptx_board ok")
