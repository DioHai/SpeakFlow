"""Offline test inputs only. The two generated course packs are optional for source checkouts."""
from contextlib import redirect_stdout
from importlib.util import find_spec
import io
from pathlib import Path
import shutil
import struct
import subprocess
import tempfile
import unittest
from unittest.mock import patch
import wave

import speech_benchmark as bench


def tone(rate=22050, channels=1, silent=False):
    import numpy as np
    memory = io.BytesIO()
    with wave.open(memory, "wb") as audio:
        audio.setparams((channels, 2, rate, 0, "NONE", "not compressed"))
        samples = 8000 * np.sin(2 * np.pi * np.arange(rate) * 440 / rate)
        if silent:
            samples.fill(0)
        audio.writeframes(samples.repeat(channels).astype("<i2").tobytes())
    return memory.getvalue()


class OfflineInput(unittest.TestCase):
    def test_failure_does_not_print_paths_or_accept_input_files(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(bench, "ROOT", Path(folder)), \
                patch("sys.argv", ["speech_benchmark.py"]), redirect_stdout(io.StringIO()) as output:
            self.assertEqual(bench.main(), 1)
            with patch("sys.argv", ["speech_benchmark.py", folder]):
                self.assertEqual(bench.main(), 2)
            self.assertNotIn(folder, output.getvalue())
            self.assertEqual(list(Path(folder).iterdir()), [])

    @unittest.skipUnless(shutil.which("node"), "requires Node.js")
    def test_truncated_frame_packet(self):
        result = subprocess.run(["node", "benchmark-gate.cjs"], cwd=bench.ROOT,
                                input=struct.pack("<I", 4000) + bytes(8),
                                capture_output=True, timeout=10)
        self.assertEqual(result.returncode, 1)
        self.assertEqual(result.stdout, b"")
        self.assertNotIn(str(bench.ROOT).encode(), result.stderr)


@unittest.skipUnless(find_spec("av") and find_spec("numpy"), "requires project .venv")
class OfflineAudio(unittest.TestCase):
    def test_resample_one_second(self):
        import numpy as np
        samples = bench.decode(tone())
        self.assertEqual((len(samples), samples.dtype), (16000, np.dtype("<f4")))
        crossings = np.count_nonzero((samples[1:] >= 0) & (samples[:-1] < 0))
        self.assertLessEqual(abs(crossings - 440), 1)

    def test_reject_wrong_format_damage_and_silence(self):
        for invalid in (tone(rate=16000), tone(channels=2), tone()[:-8], tone(silent=True)):
            with self.assertRaises(ValueError):
                bench.decode(invalid)

    @unittest.skipUnless(shutil.which("node") and (bench.ROOT / "audio/0.wav").exists()
                         and (bench.ROOT / "audio/hotel/0.wav").exists(), "render both course packs first")
    def test_both_full_courses(self):
        result = bench.benchmark()
        self.assertTrue(result["passed"], result)
        self.assertEqual(result["files"], 55)
        self.assertEqual(result["pairs"], {"continued": 55, "separated": 55})
        self.assertEqual(result["falseStarts"], {"noise": 0, "headphoneEcho": 0, "speakerEcho": 0})
        for lane in result["lanes"].values():
            self.assertEqual(lane["singleTurns"], 55)
            self.assertEqual(lane["onsetMs"]["n"], 55)
            self.assertEqual(lane["endMs"]["n"], 55)
            self.assertEqual(lane["clippedInitial"], 0)
            self.assertGreaterEqual(lane["onsetMs"]["min"], 0)
        self.assertGreaterEqual(result["lanes"]["speaker"]["onsetMs"]["p50"],
                                result["lanes"]["headphones"]["onsetMs"]["p50"])
