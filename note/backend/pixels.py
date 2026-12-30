"""How many pixels a picture is, read off its header: the editor leaves each picture its room before it
arrives, and so need not fetch them all. As the browser shows it: a phone's photo turned by its EXIF is
measured turned. None for what is not known (an svg, a broken file) — the page then asks for the picture."""
import struct
from functools import lru_cache
from pathlib import Path


def _turned(exif: bytes) -> bool:
    e = "<" if exif[:2] == b"II" else ">"
    at, = struct.unpack_from(e + "I", exif, 4)
    n, = struct.unpack_from(e + "H", exif, at)
    for i in range(n):
        tag, _, _, v = struct.unpack_from(e + "HHIH", exif, at + 2 + 12 * i)
        if tag == 0x0112:
            return 5 <= v <= 8
    return False


def _jpeg(f):
    turned = False
    f.seek(2)
    while True:
        b = f.read(1)
        while b == b"\xff":
            b = f.read(1)
        if not b or b in b"\xd9\xda":
            return None
        n, = struct.unpack(">H", f.read(2))
        if 0xC0 <= b[0] <= 0xCF and b[0] not in (0xC4, 0xC8, 0xCC):
            _, h, w = struct.unpack(">BHH", f.read(5))
            return [h, w] if turned else [w, h]
        if b == b"\xe1":
            seg = f.read(n - 2)
            if seg[:6] == b"Exif\0\0":
                try:
                    turned = _turned(seg[6:])
                except struct.error:
                    pass
        else:
            f.seek(n - 2, 1)


@lru_cache(maxsize=4096)
def _read(path: str, _mtime: int):
    with open(path, "rb") as f:
        h = f.read(30)
        if h[:8] == b"\x89PNG\r\n\x1a\n":
            return list(struct.unpack(">II", h[16:24]))
        if h[:4] == b"GIF8":
            return list(struct.unpack("<HH", h[6:10]))
        if h[:4] == b"RIFF" and h[8:12] == b"WEBP":
            if h[12:16] == b"VP8X":
                return [1 + int.from_bytes(h[24:27], "little"), 1 + int.from_bytes(h[27:30], "little")]
            if h[12:16] == b"VP8 ":
                return [v & 0x3FFF for v in struct.unpack("<HH", h[26:30])]
            if h[12:16] == b"VP8L":
                v = int.from_bytes(h[21:25], "little")
                return [1 + (v & 0x3FFF), 1 + (v >> 14 & 0x3FFF)]
            return None
        return _jpeg(f) if h[:2] == b"\xff\xd8" else None


def pixels(p: Path):
    try:
        wh = _read(str(p), p.stat().st_mtime_ns)
    except (OSError, struct.error):
        return None
    return wh if wh and all(wh) else None
