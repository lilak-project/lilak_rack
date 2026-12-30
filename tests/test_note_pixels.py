"""A picture's size off its header, a turned photo measured turned.

    service_manager/.venv/bin/python lilak_rack/tests/test_note_pixels.py
"""
import struct
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "note" / "backend"))
from pixels import pixels    # noqa: E402

SOF = b"\xff\xc0" + struct.pack(">HBHH", 17, 8, 300, 400) + bytes(10)


def exif(turn, e="<"):
    tiff = (b"II*\0" if e == "<" else b"MM\0*") + struct.pack(e + "IH", 8, 1) + struct.pack(e + "HHIHH", 0x0112, 3, 1, turn, 0)
    return b"\xff\xe1" + struct.pack(">H", len(tiff) + 8) + b"Exif\0\0" + tiff


class Pixels(unittest.TestCase):
    def test_each_kind(self):
        d = Path(tempfile.mkdtemp())
        pad = b"\xff\xe0" + struct.pack(">H", 60000) + bytes(59998)      # a long segment before the size
        for name, data, want in [
            ("a.png", b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR" + struct.pack(">II", 40, 30), [40, 30]),
            ("a.gif", b"GIF89a" + struct.pack("<HH", 7, 9), [7, 9]),
            ("a.jpg", b"\xff\xd8" + pad + SOF, [400, 300]),
            ("up.jpg", b"\xff\xd8" + exif(1) + SOF, [400, 300]),
            ("turned.jpg", b"\xff\xd8" + exif(6) + SOF, [300, 400]),
            ("turned-mm.jpg", b"\xff\xd8" + exif(8, ">") + SOF, [300, 400]),
            ("x.webp", b"RIFF\0\0\0\0WEBPVP8X" + bytes(8) + b"\x0f\0\0\x13\0\0", [16, 20]),
            ("a.svg", b"<svg/>", None), ("cut.jpg", b"\xff\xd8\xff", None), ("cut.png", b"\x89PNG\r\n\x1a\n", None),
        ]:
            (d / name).write_bytes(data)
            self.assertEqual(pixels(d / name), want, name)
        self.assertIsNone(pixels(d / "gone.png"))


if __name__ == "__main__":
    unittest.main()
