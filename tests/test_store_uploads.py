"""The rack store's uploads: a file in, the same file out, and nothing else.

    service_manager/.venv/bin/python lilak_rack/tests/test_store_uploads.py
"""
import os
import tempfile
import time
import unittest
from pathlib import Path

TMP = Path(tempfile.mkdtemp())
os.environ["PORTAL_SECRET_KEY"] = "test-secret"
os.environ["PORTAL_DATA_ROOT"] = str(TMP / "data")
os.environ.pop("PORTAL_PORT", None)

from fastapi import FastAPI                  # noqa: E402
from fastapi.testclient import TestClient    # noqa: E402
from jose import jwt                         # noqa: E402

from rackstore.store import mount_uploads    # noqa: E402

AUTH = {"Authorization": "Bearer " + jwt.encode(
    {"sub": "1", "username": "kim", "email": "kim@x", "role": "user", "portal": True,
     "exp": time.time() + 600}, "test-secret", algorithm="HS256")}


class Uploads(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        data = Path(os.environ["PORTAL_DATA_ROOT"])
        (data / "_portal").mkdir(parents=True)
        (data / "_portal" / "secret.key").write_text("test-secret")
        cls.root = TMP / "proj" / "uploads"
        app = FastAPI()
        mount_uploads(app, cls.root, cap_mb=1)
        cls.c = TestClient(app)
        pics = FastAPI()
        mount_uploads(pics, TMP / "pics" / "uploads", cap_mb=1, heads=(b"\xff\xd8\xff", b"\x89PNG"))
        cls.pics = TestClient(pics)

    def test_round_trip(self):
        r = self.c.post("/api/uploads", params={"name": "그림 1.png"}, content=b"\x89PNG", headers=AUTH)
        self.assertEqual(r.status_code, 200, r.text)
        got = r.json()
        self.assertEqual((got["name"], got["size"], got["type"], got["by"]), ("그림 1.png", 4, "image/png", "kim@x"))
        self.assertTrue((self.root / got["id"] / "그림 1.png").is_file())
        f = self.c.get(f"/api/uploads/{got['id']}/{got['name']}", headers=AUTH)
        self.assertEqual((f.status_code, f.content), (200, b"\x89PNG"))
        self.assertIn("inline", f.headers["content-disposition"])

    def test_name_cannot_leave_its_folder(self):
        r = self.c.post("/api/uploads", params={"name": "../../etc/passwd"}, content=b"x", headers=AUTH)
        self.assertEqual(r.json()["name"], "passwd")
        self.assertEqual(self.c.get("/api/uploads/../../x", headers=AUTH).status_code, 404)
        self.assertEqual(self.c.get("/api/uploads/notanid/x", headers=AUTH).status_code, 400)

    def test_needs_sign_in_and_a_size(self):
        self.assertEqual(self.c.post("/api/uploads", params={"name": "a"}, content=b"x").status_code, 401)
        self.assertEqual(self.c.post("/api/uploads", params={"name": "a"}, content=b"", headers=AUTH).status_code, 400)
        big = b"x" * (1024 * 1024 + 1)
        self.assertEqual(self.c.post("/api/uploads", params={"name": "a"}, content=big, headers=AUTH).status_code, 413)
        odd = {**AUTH, "content-length": "abc"}       # not a number: the bytes are counted, no 500
        self.assertEqual(self.c.post("/api/uploads", params={"name": "a"}, content=b"x", headers=odd).status_code, 200)
        self.assertEqual(self.c.post("/api/uploads", params={"name": "a"}, content=big, headers=odd).status_code, 413)

    def test_a_page_never_runs_at_the_portal(self):
        # An .html or .svg anyone uploads, opened from a link, must not run as the portal.
        for name, body in (("x.html", b"<script>alert(1)</script>"), ("x.svg", b"<svg onload=alert(1)/>"),
                           ("x.png.html", b"<script>1</script>"), ("noext", b"<script>1</script>")):
            got = self.c.post("/api/uploads", params={"name": name}, content=body, headers=AUTH).json()
            f = self.c.get(f"/api/uploads/{got['id']}/{got['name']}", headers=AUTH)
            self.assertEqual(f.status_code, 200)
            self.assertIn("attachment", f.headers["content-disposition"], name)
            self.assertEqual(f.headers["content-type"], "application/octet-stream", name)
            self.assertEqual(f.headers["x-content-type-options"], "nosniff")
            self.assertIn("sandbox", f.headers["content-security-policy"])
        # a picture still shows in place, as the type named for it, never sniffed
        got = self.c.post("/api/uploads", params={"name": "a.PNG"}, content=b"\x89PNG", headers=AUTH).json()
        f = self.c.get(f"/api/uploads/{got['id']}/{got['name']}", headers=AUTH)
        self.assertIn("inline", f.headers["content-disposition"])
        self.assertEqual((f.headers["content-type"], f.headers["x-content-type-options"]), ("image/png", "nosniff"))
        self.assertIn("default-src 'none'", f.headers["content-security-policy"])

    def test_heads_keep_out_other_files(self):
        ok = self.pics.post("/api/uploads", params={"name": "a.jpg"}, content=b"\xff\xd8\xff\xe0x", headers=AUTH)
        self.assertEqual(ok.status_code, 200, ok.text)
        bad = self.pics.post("/api/uploads", params={"name": "a.jpg"}, content=b"<svg/>", headers=AUTH)
        self.assertEqual(bad.status_code, 415)


if __name__ == "__main__":
    unittest.main()
