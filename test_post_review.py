import json
import threading
import unittest
from unittest.mock import Mock

from post_review import ReviewSignal, WorkQueue, ask, validate
from speech_protocol import Sessions


def response():
    return {"kind": "grammar", "evidence": "wants", "explanation": "主语 I 后使用动词原形。",
            "rewrite": "I want two soups without onion.",
            "practice": ["I want a bowl of soup.", "They want water."]}


class ReviewTests(unittest.TestCase):
    original = "I wants two soups without onion."

    def test_evidence_and_anchors(self):
        self.assertEqual(validate(response(), self.original), response())
        changes = [
            {"evidence": "something else"}, {"rewrite": "I want two soups with onion."},
            {"rewrite": "I want three soups without onion."},
            {"rewrite": "I want two salads without onion."},
            {"rewrite": "I want two soups without onion. Pay now."},
            {"kind": "acceptable"}, {"kind": "unclear"}, {"kind": "made up"},
            {"practice": ["Hi"]}, {"practice": ["Hi!", "hi?"]},
            {"explanation": "<iframe>"}, {"extra": False},
        ]
        for change in changes:
            with self.subTest(change=change):
                with self.assertRaises(ValueError):
                    validate(dict(response(), **change), self.original)

    def test_only_confirmed_sentence_to_loopback(self):
        class Reply:
            status = 200
            def __enter__(self):
                return self
            def __exit__(self, *args):
                pass
            def read(self, n):
                return json.dumps({"choices": [{"finish_reason": "stop",
                    "message": {"content": json.dumps(response())}}]}).encode()

        client = Mock()
        client.getresponse.return_value = Reply()
        connect = Mock(return_value=client)
        result = ask(9876, "test-only", self.original, ReviewSignal(), connection=connect)
        connect.assert_called_once_with("127.0.0.1", 9876, timeout=12)
        sent = json.loads(client.request.call_args.args[2])
        self.assertEqual(len(sent["messages"]), 2)
        self.assertEqual(json.loads(sent["messages"][1]["content"]), {"utterance": self.original})
        client.close.assert_called_once()
        self.assertEqual(result, response())

    def test_primary_work_has_priority(self):
        queue, signal = WorkQueue(), ReviewSignal()
        channel = Mock()
        signal.attach(channel)
        entered = threading.Event()
        def work():
            with queue.foreground():
                entered.set()
        worker = threading.Thread(target=work, daemon=True)
        with queue.optional(signal) as allowed:
            self.assertTrue(allowed)
            with queue.optional(ReviewSignal()) as second:
                self.assertFalse(second)
            worker.start()
            self.assertTrue(signal.wait(2))
            self.assertFalse(entered.is_set())
        worker.join(timeout=2)
        channel.shutdown.assert_called_once()
        self.assertTrue(entered.is_set())
        with queue.foreground():
            with queue.optional(ReviewSignal()) as during:
                self.assertFalse(during)
        self.assertEqual(queue.live, 0)

    def test_review_cannot_replace_active_speech(self):
        sessions = Sessions()
        page = sessions.find(sessions.open())
        voice = sessions.start(page, 1)
        sig = ReviewSignal()
        self.assertFalse(sessions.reserve_review(page, 2, 0, sig))
        self.assertFalse(voice.is_set())
        sessions.finish(page, 1)
        self.assertTrue(sessions.reserve_review(page, 2, 0, sig))
        self.assertIsNotNone(sessions.start(page, 3))
        self.assertTrue(sig.is_set())
        sessions.reset(page, 4)
        self.assertFalse(sessions.reserve_review(page, 5, 0, ReviewSignal()))
        cancelled = ReviewSignal()
        cancelled.set()
        with self.assertRaises(InterruptedError):
            cancelled.attach(Mock())
