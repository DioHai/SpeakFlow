"""Synthetic files only. No models, network, audio hardware or local data."""
from contextlib import redirect_stdout
from io import StringIO
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
import wave

import preflight
from owned_model import server_args, server_environment


class PreflightTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        for files in [preflight.COURSE, *preflight.REQUIRED.values(), ["llama/mock.dll"]]:
            for file in files:
                p = self.root / file
                p.parent.mkdir(parents=True, exist_ok=True)
                p.write_bytes(b"GGUF" if file.endswith(".gguf") else b"MZ")
        (self.root / "audio").mkdir()
        for i in range(40):
            with wave.open(str(self.root / "audio" / f"{i}.wav"), "wb") as out:
                out.setparams((1, 2, 16000, 0, "NONE", "not compressed"))
                out.writeframes(bytes(32))

    def test_optional_and_warmup(self):
        self.assertEqual(preflight.resources(self.root), ([], []))
        (self.root / "audio/3.wav").unlink()
        errors, warnings = preflight.resources(self.root)
        self.assertFalse(errors)
        self.assertIn("3", warnings[0])
        p = self.root / "audio/1.wav"
        p.write_bytes(p.read_bytes()[:-1])
        self.assertIn("1, 3", preflight.resources(self.root)[0][0])

    def test_resources(self):
        (self.root / "models/asr/model.bin").write_bytes(b"version https://git-lfs.github.com/spec/v1")
        (self.root / "models/Qwen3-4B-Q4_K_M.gguf").write_bytes(b"bad!")
        (self.root / "llama/mock.dll").unlink()
        errors, warnings = preflight.resources(self.root)
        self.assertEqual(len(errors), 2)
        self.assertIn("DLL", warnings[0])
        self.assertNotIn(str(self.root), str(errors))

    def test_course_only_ignores_ai_and_warmup(self):
        (self.root / "audio/1.wav").unlink()
        (self.root / "models/asr/model.bin").unlink()
        with patch("preflight.socket.socket", side_effect=AssertionError("no network")), \
                patch("preflight.runtime_errors", side_effect=AssertionError("no AI")), \
                redirect_stdout(StringIO()) as out:
            self.assertTrue(preflight.inspect(course_only=True, root=self.root))
            self.assertIn("示范音", out.getvalue())
            self.assertNotIn("model.bin", out.getvalue())
            (self.root / "index.html").unlink()
            self.assertFalse(preflight.inspect(course_only=True, root=self.root))

    def test_profiles_use_only_local_environment(self):
        cpu, vulkan = preflight.profile("cpu"), preflight.profile()
        self.assertIn(".venv", str(preflight.runtime_errors(self.root, cpu)))
        venv = self.root / ".venv"
        (venv / "Scripts").mkdir(parents=True)
        (venv / "Scripts/python.exe").write_bytes(b"MZ")
        (venv / "pyvenv.cfg").write_bytes(b"version = 3.12")
        site = venv / "Lib/site-packages"
        site.mkdir(parents=True)
        self.assertIn("numpy", str(preflight.runtime_errors(self.root, cpu)))
        for name in ("numpy", "piper_tts", "ctranslate2", "faster_whisper", "onnxruntime"):
            (site / f"{name}.py").write_bytes(b"raise AssertionError('never import me')")
        for name in ("ggml.dll", "llama.dll", "ggml-base.dll", "ggml-cpu-x64.dll"):
            (self.root / "llama" / name).write_bytes(b"MZ")
        self.assertEqual(preflight.runtime_errors(self.root, cpu), [])
        self.assertIn("ggml-vulkan.dll", str(preflight.runtime_errors(self.root, vulkan)))
        (self.root / "llama/ggml-vulkan.dll").write_bytes(b"MZ")
        self.assertEqual(preflight.runtime_errors(self.root, vulkan), [])

    def test_loopback_check_and_redacted_report(self):
        with patch("preflight.socket.socket") as sock, redirect_stdout(StringIO()) as out:
            probe = sock.return_value.__enter__.return_value
            probe.bind.side_effect = OSError(str(self.root))
            self.assertFalse(preflight.inspect(root=self.root))
            probe.bind.assert_called_once_with(("127.0.0.1", 18765))
            self.assertFalse(probe.connect.called)
        self.assertNotIn(str(self.root), out.getvalue())
        self.assertIn("18765", out.getvalue())


class StartupTest(unittest.TestCase):
    def test_settings(self):
        for device, expected, device_name, layers in (
                ("cpu", (4, 2), "none", "0"), ("vulkan", (5, 4), "Vulkan0", "99")):
            selected = preflight.profile(device, 24)
            self.assertEqual((selected.threads, selected.asr_threads), expected)
            for cores in (0, 1, 2):
                low = preflight.profile(device, cores)
                self.assertEqual((low.threads, low.asr_threads), (1, 1))
            args = server_args(selected, 12345)
            for flag, value in (("--host", "127.0.0.1"), ("--port", "12345"), ("-ngl", layers),
                                ("--device", device_name), ("-t", str(expected[0])),
                                ("-tb", str(expected[0])), ("-np", "1")):
                self.assertEqual(args[args.index(flag) + 1], value)
            for flag in ("--offline", "--no-webui", "--no-slots"):
                self.assertIn(flag, args)
            for option in ("--no-op-offload", "--no-kv-offload", "--poll", "--poll-batch"):
                self.assertEqual(option in args, device == "cpu")
            self.assertNotIn("--api-key", args)
            self.assertNotIn("test-secret", args)
            with patch.dict(os.environ, LLAMA_ARG_HOST="unsafe", LLAMA_API_KEY="old"):
                child = server_environment(selected, "test-secret")
                self.assertNotIn("LLAMA_ARG_HOST", child)
                self.assertEqual(child["LLAMA_API_KEY"], "test-secret")
                self.assertEqual(os.environ["LLAMA_API_KEY"], "old")
        with self.assertRaises(ValueError):
            preflight.profile("private")
        with self.assertRaises(ValueError):
            server_args(preflight.profile(), 0)

    def test_check_is_never_launch_and_bad_args_are_private(self):
        with patch("preflight.inspect", return_value=True), patch("preflight.launch") as launch, \
                redirect_stdout(StringIO()) as out:
            for args in (["--check"], ["--check", "--cpu"], ["--check", "--course"]):
                self.assertEqual(preflight.main(args), 0)
            for args in (["--check", "--open"], ["--cpu", "--vulkan"], ["--course"],
                         ["--cpu", "--cpu"], ["--secret-marker"]):
                self.assertEqual(preflight.main(args), 2)
            launch.assert_not_called()
            self.assertNotIn("secret-marker", out.getvalue())
            launch.side_effect = RuntimeError("secret-marker")
            self.assertEqual(preflight.main(["--open", "--cpu"]), 1)
            self.assertNotIn("secret-marker", out.getvalue())
            self.assertEqual(launch.call_args.args[0].device, "cpu")

    @unittest.skipUnless(os.name == "nt", "Windows named mutex")
    def test_profile_switch_blocked_during_run_and_released_afterwards(self):
        cpu, vulkan = preflight.profile("cpu"), preflight.profile()
        saved_args, saved_path = sys.argv, sys.path
        with tempfile.TemporaryDirectory() as folder, patch("preflight.ROOT", Path(folder)), \
                patch("sys.executable", str(Path(folder) / preflight.VENV)), \
                patch("preflight.runpy.run_path") as run, redirect_stdout(StringIO()):
            def fake_run(path, run_name):
                self.assertEqual(sys.argv, ["dialog.py", "--cpu"])
                self.assertEqual(sys.path[0], folder)
                self.assertEqual(preflight.launch(vulkan, True), 1)
                raise RuntimeError("synthetic failure")

            run.side_effect = fake_run
            with self.assertRaisesRegex(RuntimeError, "synthetic failure"):
                preflight.launch(cpu, False)
            run.assert_called_once()
            self.assertIs(sys.argv, saved_args)
            self.assertIs(sys.path, saved_path)
            run.side_effect = lambda *a, **kw: self.assertEqual(sys.argv, ["dialog.py", "--vulkan", "--open"])
            self.assertEqual(preflight.launch(vulkan, True), 0)


@unittest.skipUnless(os.name == "nt", "Windows command launcher")
class CommandTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory(prefix="SpeakFlow test ")
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        for file in ("Start.cmd", "preflight.py"):
            shutil.copyfile(preflight.ROOT / file, self.root / file)
        for file in preflight.COURSE:
            (self.root / file).write_bytes(b"course")

    def invoke(self, code, *args, python=True):
        env = dict(os.environ, LLAMA_API_KEY="test-secret")
        # Force a known Python executable or no interpreter. Never install or run the AI.
        env["PATH"] = str(Path(sys.executable).parent) if python else str(self.root)
        cmd = [os.environ["COMSPEC"], "/d", "/c", "Start.cmd", *args]
        result = subprocess.run(cmd, cwd=self.root, env=env, timeout=10, stdin=subprocess.DEVNULL,
                                stdout=subprocess.PIPE, stderr=subprocess.STDOUT, encoding="utf8",
                                errors="replace", creationflags=subprocess.CREATE_NO_WINDOW)
        self.assertEqual(result.returncode, code, result.stdout)
        self.assertNotIn("test-secret", result.stdout)
        self.assertNotIn(str(self.root), result.stdout)
        self.assertNotIn("Traceback", result.stdout)
        self.assertFalse((self.root / "__pycache__").exists())
        return result.stdout

    def test_check_without_venv(self):
        before = set(self.root.iterdir())
        self.assertIn("课程", self.invoke(0, "--check", "--course"))
        for args in (("--ai", "--cpu"), ("--test", "--vulkan"), ("--check", "--cpu"),
                     ("--check", "--vulkan"), ("--check",)):
            report = self.invoke(1, *args)
            self.assertIn(".venv", report)
            self.assertIn("模型服务", report)
            self.assertIn("CPU" if "--cpu" in args else "VULKAN", report)
        self.assertEqual(set(self.root.iterdir()), before)
        (self.root / "catalog.js").unlink()
        self.assertIn("catalog.js", self.invoke(1, "--check", "--course"))

    def test_readback_does_not_require_llama_or_tts(self):
        for args in (("--check", "--readback"), ("--readback",), ("--test", "--readback")):
            report = self.invoke(1, *args)
            self.assertIn("models/asr", report)
            for name in ("Qwen", "llama", ".onnx"):
                self.assertNotIn(name, report)
        self.invoke(2, "--ai", "--readback")
        self.invoke(2, "--readback", "--vulkan")

    def test_direct_dialog_check_does_not_import_runtime(self):
        shutil.copyfile(preflight.ROOT / "dialog.py", self.root / "dialog.py")
        result = subprocess.run([sys.executable, "-B", "-S", "-X", "utf8", "dialog.py",
                                 "--check", "--course"], cwd=self.root, timeout=10,
                                stdout=subprocess.PIPE, stderr=subprocess.PIPE, encoding="utf8")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("未加载模型", result.stdout)

    def test_no_interpreter(self):
        self.assertIn("Course files found", self.invoke(0, "--check", "--course", python=False))
        self.assertIn("Missing model server", self.invoke(1, "--check", python=False))
        (self.root / "index.html").unlink()
        self.assertIn("index.html", self.invoke(1, "--check", "--course", python=False))
        self.assertIn("index.html", self.invoke(1, "--course", python=False))

    def test_usage_no_prompt(self):
        for args in (("--check", "--cpu", "--vulkan"), ("--ai", "--course"),
                     ("--test", "--open"), ("test-secret",)):
            self.invoke(2, *args)
