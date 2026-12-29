"""No live downloads. Exercise verification, opt-in, short responses and file ownership."""
import hashlib
import io
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from urllib.request import Request

from prepare_speech import Asset, AssetError, FILES, Redirects, prepare


class Response(io.BytesIO):
    def __init__(self, body, header=None):
        super().__init__(body)
        self.status = 206 if header else 200
        self.headers = {"Content-Range":header}


class Transport:
    def __init__(self, *responses):
        self.responses = iter(responses)
        self.ranges = []

    def open(self, request, timeout):
        self.ranges.append(request.get_header("Range"))
        return next(self.responses)


class Preparation(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.entry = Asset("asr","synthetic.bin",6,hashlib.sha256(b"sample").hexdigest())
        self.target = self.root/self.entry.path
        sleep = patch("prepare_speech.time.sleep")
        sleep.start()
        self.addCleanup(sleep.stop)

    def test_plan_and_check_are_offline(self):
        self.assertEqual(len(set(f.path for f in FILES)),6)
        self.assertTrue(all(f.url.startswith("https://huggingface.co/") for f in FILES))
        with patch("prepare_speech.build_opener",side_effect=AssertionError):
            with self.assertRaises(AssetError):
                prepare(self.root,self.entry)
        self.assertFalse(self.target.parent.exists())

    def test_short_read_resume_and_skip_verified(self):
        transport = Transport(Response(b"sam"), Response(b"ple","bytes 3-5/6"))
        prepare(self.root,self.entry,True,transport)
        self.assertEqual(transport.ranges,[None,"bytes=3-"])
        self.assertEqual(self.target.read_bytes(), b"sample")
        prepare(self.root,self.entry,True,transport)
        self.assertEqual(transport.ranges,[None,"bytes=3-"])

    def test_server_can_ignore_resume(self):
        transport = Transport(Response(b"sam"),Response(b"sample"))
        prepare(self.root,self.entry,True,transport)
        self.assertEqual(self.target.read_bytes(),b"sample")
        self.assertEqual([self.target],list(self.target.parent.iterdir()))

    def test_content_and_range_failures_leave_no_partial(self):
        for responses in ((Response(b"bogus!"),),(Response(b"sample!"),),
                          (Response(b"sam"),Response(b"ple","bytes 2-4/6"))):
            with self.assertRaises(AssetError):
                prepare(self.root,self.entry,True,Transport(*responses))
            self.assertEqual(list(self.target.parent.iterdir()),[])

    def test_existing_different_file_never_replaced(self):
        self.target.parent.mkdir(parents=True)
        self.target.write_bytes(b"custom")
        with self.assertRaises(AssetError):
            prepare(self.root,self.entry,True,Transport())
        self.assertEqual(self.target.read_bytes(),b"custom")

    def test_redirects_and_paths(self):
        for url in ("http://huggingface.co/a","https://hf.co.example.invalid/a",
                    "https://user@huggingface.co/a","https://huggingface.co:444/a"):
            with self.assertRaises(AssetError):
                Redirects().redirect_request(Request(self.entry.url),None,302,None,{},url)
        with self.assertRaises(AssetError):
            prepare(self.root,Asset("asr","../outside",6,self.entry.sha256),True,Transport())
