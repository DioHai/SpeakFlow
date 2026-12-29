"""Offline protocol checks. No model imports or network calls."""
import json
import threading
import unittest

from speech_protocol import Sessions, decode_input, deltas, generate, sentences


class TestSpeech(unittest.TestCase):
    def test_session_isolation_and_cancel(self):
        now = [0]
        sessions = Sessions(lambda: now[0], ttl=5, capacity=2)
        token = sessions.open()
        a, b = sessions.find(token), sessions.find(sessions.open())
        a.history.append("local")
        self.assertEqual(b.history, [])
        first = sessions.start(a, 1)
        second = sessions.start(a, 2)
        self.assertTrue(first.is_set())
        sessions.cancel(a, 1)
        self.assertFalse(second.is_set())
        sessions.reset(a, 1)
        self.assertFalse(second.is_set())
        sessions.reset(a, 3)
        self.assertTrue(second.is_set())
        self.assertEqual(a.history, [])
        sessions.cancel(a, 4)
        self.assertIsNone(sessions.start(a, 4))
        other = sessions.start(b, 1)
        sessions.reset(a, 5)
        self.assertFalse(other.is_set())
        now[0] += 5
        self.assertIsNone(sessions.find(token))
        self.assertTrue(other.is_set())

    def test_byte_count_and_input_rules(self):
        prefix = json.dumps({"pairs": [["两人", "Here you go."]]}, ensure_ascii=False).encode()
        history, typed, pcm = decode_input(prefix + b"\x00\xff", len(prefix))
        self.assertEqual(history[0], {"role": "user", "content": "两人"})
        self.assertEqual(history[1]["role"], "assistant")
        self.assertFalse(typed)
        self.assertEqual(pcm, b"\x00\xff")
        text = b'{"pairs":[],"text":"Tea please"}'
        self.assertEqual(decode_input(text, len(text))[1], "Tea please")
        for invalid, n in [(text+b"x", len(text)), (prefix, len(prefix)), (b"[]", 2),
                           (text, 65537), (prefix, 1), (b"{}", 2)]:
            with self.assertRaises(ValueError):
                decode_input(invalid, n)

    def test_token_boundaries(self):
        full = "<think>omit. completely</think>Hi, Dr. Smith. It's $12.50 at 3:15 p.m. today! Ready?"
        expected = ["Hi, Dr. Smith.", "It's $12.50 at 3:15 p.m. today!", "Ready?"]
        for cut in range(len(full)+1):
            self.assertEqual(list(sentences([full[:cut], full[cut:]])), expected)
        self.assertEqual(list(sentences(iter(full))), expected)
        with self.assertRaises(RuntimeError):
            list(sentences(["<think>never expose"]))

    def test_stream_and_truncation(self):
        raw = [b'data: {"choices":[{"delta":{"role":"assistant"}}]}', b'\n',
               b'data: {"choices":[{"delta":{"content":"All set. Water?"}}]}']
        with self.assertRaises(RuntimeError):
            list(deltas(raw))
        cancelled = threading.Event()
        synth = []
        def say(text):
            synth.append(text)
            return b"fake"
        stream = generate("Hi", deltas(raw + [b"data: [DONE]"]), say, cancelled, 0, 0)
        self.assertEqual(next(stream)["type"], "text")
        self.assertEqual(synth, [])
        self.assertEqual(next(stream)["text"], "All set.")
        cancelled.set()
        self.assertEqual(list(stream), [])
        self.assertEqual(synth, ["All set."])
        cancelled.clear()
        events = list(generate("Hi", ["Yes. ", "Any dessert?"], say, cancelled, 0, 0))
        self.assertEqual([e["type"] for e in events], ["text", "audio", "audio", "done"])
        self.assertEqual(events[-1]["reply"], "Yes. Any dessert?")
        self.assertGreaterEqual(events[-1]["firstTokenMs"], 0)

    def test_model_clock_starts_after_recognition(self):
        ticks = iter([2.25, 2.5, 2.75, 3.0])
        result = list(generate("Tea", [" ", "OK."], lambda _: b"wav", threading.Event(),
                               1.0, 2.0, lambda: next(ticks)))
        self.assertEqual(result[-1]["firstTokenMs"], 250)
        self.assertEqual(result[-1]["firstReady"], 1750)
        self.assertEqual(result[-1]["ms"], [1000, 750, 250, 2000])
