"""Exercise the Windows Job using only short, silent Python sleepers owned by this test."""
from contextlib import contextmanager
import os
import subprocess
import sys
import unittest

from owned_model import attach, owned_server


SLEEP = [sys.executable, "-I", "-S", "-B", "-c", "import time; time.sleep(15)"]


def silent_spawn(args, **options):
    return subprocess.Popen(args, stdin=subprocess.DEVNULL,
                            creationflags=subprocess.CREATE_NO_WINDOW, **options)


@contextmanager
def sleeper():
    child = silent_spawn(SLEEP, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        yield child
    finally:
        if child.poll() is None:
            child.kill()
        child.wait(timeout=5)


@unittest.skipUnless(os.name == "nt", "Windows Job objects")
class WindowsJobTest(unittest.TestCase):
    def test_last_handle_closes_only_owned_child_three_times(self):
        with sleeper() as unrelated:
            for _ in range(3):
                with sleeper() as child:
                    release = attach(child)
                    try:
                        self.assertIsNone(child.poll())
                    finally:
                        release()
                    self.assertIsNotNone(child.wait(timeout=5))
                    release()  # Idempotent, even if another handle reused its value.
                    self.assertIsNone(unrelated.poll())
        self.assertIsNotNone(unrelated.poll())

    def test_warmup_exception_stops_real_child(self):
        with self.assertRaisesRegex(RuntimeError, "synthetic warmup"):
            with owned_server(SLEEP, subprocess.DEVNULL, spawn=silent_spawn) as child:
                self.assertIsNone(child.poll())
                raise RuntimeError("synthetic warmup")
        self.assertIsNotNone(child.poll())
