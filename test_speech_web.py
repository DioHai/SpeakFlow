"""Loopback integration tests with synthetic PCM and stubbed models."""
import http.client
import json
import re
import threading
import unittest
from concurrent.futures import ThreadPoolExecutor

from localweb import create_server


class Loopback(unittest.TestCase):
    def attach(self, server):
        self.host = "127.0.0.1:" + str(server.server_port)
        self.pcm = b"\x00\x20"*16000
        self.addCleanup(server.server_close)
        threading.Thread(target=server.serve_forever, kwargs={"poll_interval": .05}, daemon=True).start()
        self.addCleanup(server.shutdown)

    def request(self, path, token=None, data=b"", status=200, **headers):
        connection = http.client.HTTPConnection(self.host, timeout=3)
        try:
            headers.update({"Origin": "http://"+self.host, "X-Session": token or ""})
            connection.request("GET" if token is None else "POST", path, data, headers)
            response = connection.getresponse()
            self.assertEqual(response.status, status)
            return response.read()
        finally:
            connection.close()


class ReadbackTests(Loopback):
    def setUp(self):
        self.calls = []
        def transcribe(samples):
            self.calls.append(len(samples))
            return "Two teas."
        self.attach(create_server(None, None, None, transcribe, None, 0, readback=True))
        self.html = self.request("/")
        self.token = re.search(br'content="([a-f0-9]{40})"', self.html)[1].decode()

    def test_readback_routes(self):
        self.assertIn(b"/readback.js", self.html)
        self.assertIn(b"/coach.js", self.html)
        self.assertNotIn(b"/live.js", self.html)
        self.assertIn(b"SpeakFlowReadback", self.request("/readback.js"))
        for path in ("/live.js", "/welcome", "/talk.js", "/conversation.js", "/capture.js"):
            self.request(path, status=404)
        for path in ("/turn", "/stream", "/review"):
            self.request(path, self.token, self.pcm, 404, **{"X-Turn":"1"})
        self.assertFalse(self.calls)

    def test_preview_requires_session_audio_and_valid_turn(self):
        opts = {"X-Turn":"1"}
        self.request("/preview", "invalid", self.pcm, 403, **opts)
        self.request("/preview", self.token, self.pcm, 400)
        for raw in (bytes(16000), self.pcm[:7998], self.pcm[:9011], self.pcm*31):
            self.request("/preview", self.token, raw, 400, **opts)
        self.request("/cancel", self.token, **opts)
        self.request("/preview", self.token, self.pcm, 409, **opts)
        data = self.request("/preview", self.token, self.pcm, **{"X-Turn":"2"})
        self.assertEqual(json.loads(data), {"text":"Two teas.", "turn":2})
        self.assertEqual(self.calls, [16000])


class HTTPTests(Loopback):
    def setUp(self):
        self.entered, self.resume = threading.Event(), threading.Event()
        def legacy(pcm, history, scene):
            if scene == 4:
                self.entered.set()
                if not self.resume.wait(3):
                    raise RuntimeError("test timeout")
            count = len(history)
            history.extend([{}, {}])
            return {"count": count}, b"wave"

        def speak(text, history, scene, cancel, start):
            yield {"type": "text", "text": text}
            yield {"type": "audio", "text": "Hi.", "audio": "d2F2ZQ=="}
            yield {"type": "done", "reply": "Hi.", "ms": [0, 0, 0, 0], "count": len(history)}

        self.review_started = threading.Event()

        def review(text, cancel):
            if text == "Slow":
                self.review_started.set()
                if not cancel.wait(2):
                    raise RuntimeError("review timeout")
            if text == "Bad":
                return {}
            return {"kind": "acceptable", "evidence": text, "explanation": "可用的简短点餐表达。",
                    "rewrite": text, "practice": ["Coffee, please.", "Two teas, please."]}

        self.attach(create_server(legacy, lambda _: b"wave", "Hi", lambda _: "Tea", speak, 0, review))

    def page(self):
        html = self.request("/")
        self.assertIn(b"/conversation.js", html)
        return re.search(br'content="([a-f0-9]{40})"', html)[1].decode()

    def test_hotel_is_a_separate_static_lesson(self):
        page = self.request("/hotel.html")
        self.assertIn(b"hotel-course.js", page)
        self.assertNotIn(b'name="session"', page)
        self.assertNotIn(b"/live.js", page)
        self.assertIn(b"SpeakFlowHotelPack", self.request("/hotel-course.js"))
        self.assertIn(b"createPanel", self.request("/hotel.js"))
        for path in ("/audio/hotel/15.wav", "/audio/hotel/01.wav",
                     "/audio/hotel/../1.wav", "/hotel.html?extra", "/render-hotel.ps1"):
            self.request(path, status=404)

    def test_parallel_lesson_assets(self):
        assets = ("/coach.js", "/study.js", "/app.js", "/live.js", "/hotel.html",
                  "/hotel.js", "/hotel-course.js", "/catalog.js", "/restaurant.js",
                  "/vad.js", "/course.js", "/conversation.js")
        with ThreadPoolExecutor(max_workers=8) as pool:
            loaded = list(pool.map(self.request, assets * 2))
        self.assertTrue(all(loaded))
        self.assertEqual(loaded[:len(assets)], loaded[len(assets):])

    def test_isolation(self):
        a, b = self.page(), self.page()
        self.assertNotEqual(a, b)
        self.request("/turn", "invalid", self.pcm, 403)
        self.request("/turn", a, self.pcm, 400, **{"X-Scene": "12"})
        for token, count in [(a, 0), (b, 0), (a, 2)]:
            self.assertEqual(json.loads(self.request("/turn", token, self.pcm))["count"], count)
        self.request("/reset", a)
        self.assertEqual(json.loads(self.request("/turn", b, self.pcm))["count"], 2)

    def test_preview_cancel_and_stream(self):
        token = self.page()
        preview = self.request("/preview", token, self.pcm, **{"X-Turn": "1"})
        self.assertEqual(json.loads(preview), {"turn": 1, "text": "Tea"})
        self.request("/cancel", token, **{"X-Turn": "2"})
        prefix = json.dumps({"pairs":[["你好","Hi."]]},ensure_ascii=False).encode()
        options = {"X-Turn":"2", "X-Context-Bytes":str(len(prefix))}
        self.request("/stream", token, prefix+self.pcm, 409, **options)
        options["X-Turn"] = "3"
        output = self.request("/stream", token, prefix+self.pcm, **options)
        rows = [json.loads(line) for line in output.splitlines()]
        self.assertEqual([row["type"] for row in rows], ["text", "audio", "done"])
        self.assertEqual(rows[-1]["count"], 2)
        self.assertTrue(all(row["turn"] == 3 for row in rows))
        self.request("/stream", token, prefix+self.pcm, 409, **options)
        self.assertEqual(json.loads(self.request("/turn", token, self.pcm))["count"], 0)

    def test_reset_while_legacy_is_running(self):
        from concurrent.futures import ThreadPoolExecutor
        token = self.page()
        with ThreadPoolExecutor(max_workers=1) as executor:
            active = executor.submit(self.request, "/turn", token, self.pcm, 409, **{"X-Scene": "4"})
            try:
                self.assertTrue(self.entered.wait(2))
                self.request("/reset", token)
            finally:
                self.resume.set()
            active.result(timeout=3)
        self.assertEqual(json.loads(self.request("/turn", token, self.pcm))["count"], 0)

    def test_diagnostics_are_limited(self):
        token = self.page()
        self.request("/diagnostics", "invalid", status=403)
        report = json.loads(self.request("/diagnostics", token))
        self.assertEqual(set(report), {"protocol", "python", "course", "groups", "audio"})
        self.assertTrue(0 <= report["audio"] <= 40)
        self.assertTrue(all(isinstance(v, bool) for v in report["groups"].values()))
        self.assertNotIn(token, json.dumps(report))

    def test_local_review_does_not_change_history(self):
        a = self.page()
        self.request("/review", a, b'{"text":"Tea","pairs":[]}', 400, **{"X-Turn":"1"})
        self.request("/review", a, b'{"text":"Bad"}', 422, **{"X-Turn":"2"})
        data = self.request("/review", a, b'{"text":"Tea"}', 200, **{"X-Turn":"3"})
        self.assertEqual(json.loads(data)["review"]["rewrite"], "Tea")
        self.assertEqual(json.loads(self.request("/turn", a, self.pcm))["count"], 0)

    def test_other_page_can_interrupt_optional_work(self):
        from concurrent.futures import ThreadPoolExecutor
        a, b = self.page(), self.page()
        with ThreadPoolExecutor(max_workers=1) as executor:
            slow = executor.submit(self.request, "/review", a, b'{"text":"Slow"}', 409, **{"X-Turn":"1"})
            self.assertTrue(self.review_started.wait(2))
            self.assertEqual(json.loads(self.request("/turn", b, self.pcm))["count"], 0)
            slow.result(timeout=3)
