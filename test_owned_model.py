"""In-memory process doubles. Does not spawn any process or load models."""
import ctypes
import subprocess
import unittest

from owned_model import ExtendedLimits, owned_server


class Child:
    def __init__(self):
        self.log = []
        self.running = True
        self.stubborn = False

    def poll(self):
        return None if self.running else 0

    def terminate(self):
        self.log.append("stop")
        if not self.stubborn:
            self.running = False

    def wait(self, timeout):
        self.log.append(("wait", timeout))
        if self.running:
            raise subprocess.TimeoutExpired("test", timeout)

    def kill(self):
        self.log.append("kill")
        self.running = False


class OwnershipTests(unittest.TestCase):
    def setUp(self):
        self.proc = Child()

    def start(self, denied=False):
        def spawn(args, stdout, stderr):
            self.assertEqual(args, ["mock"])
            return self.proc

        def bind(proc):
            self.assertIs(proc, self.proc)
            if denied:
                raise OSError("denied")
            return lambda: proc.log.append("close")

        return owned_server(["mock"], None, spawn, bind)

    def test_layout(self):
        if ctypes.sizeof(ctypes.c_void_p) == 8:
            self.assertEqual(ctypes.sizeof(ExtendedLimits), 144)

    def test_warmup_failure(self):
        with self.assertRaises(ValueError):
            with self.start():
                raise ValueError("no input")
        self.assertEqual(self.proc.log, ["stop", ("wait", 5), "close"])

    def test_stubborn_child(self):
        self.proc.stubborn = True
        with self.start():
            pass
        self.assertEqual(self.proc.log, ["stop", ("wait", 5), "kill", ("wait", 5), "close"])

    def test_exited_child(self):
        with self.start() as proc:
            proc.running = False
        self.assertEqual(self.proc.log, [("wait", 5), "close"])

    def test_no_guard(self):
        with self.assertRaisesRegex(RuntimeError, "退出保护"):
            with self.start(denied=True):
                self.fail("should not start")
        self.assertEqual(self.proc.log, ["stop", ("wait", 5)])

    def test_repeated_starts(self):
        for _ in range(3):
            self.proc = Child()
            with self.start():
                pass
            self.assertEqual(self.proc.log, ["stop", ("wait", 5), "close"])
