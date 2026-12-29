"""Offline checks for the public Windows baseline. Never import model runtimes here."""
import ctypes
from dataclasses import dataclass
import hashlib
from importlib.machinery import PathFinder
import os
from pathlib import Path
import runpy
import shutil
import socket
import sys
import wave

ROOT = Path(__file__).resolve().parent
COURSE = ("index.html", "course.js", "study.js", "restaurant.js", "catalog.js", "app.js")
HOTEL = ("hotel.html", "hotel-course.js", "hotel.js")
REQUIRED = {
    "对话程序": ("dialog.py", "localweb.py", "live.js", "vad.js", "capture.js", "coach.js",
             "owned_model.py", "post_review.py", "speech_protocol.py", "conversation.js"),
    "模型服务": ("llama/llama-server.exe",),
    "本地对话": ("models/Qwen3-4B-Q4_K_M.gguf",),
    "英语识别": tuple("models/asr/" + file for file in
                    ("model.bin", "config.json", "tokenizer.json", "vocabulary.txt")),
    "语音合成": ("models/en_US-lessac-medium.onnx", "models/en_US-lessac-medium.onnx.json"),
}
VENV = ".venv/Scripts/python.exe"


@dataclass(frozen=True)
class Profile:
    device: str
    threads: int
    asr_threads: int
    startup_seconds: int

    @property
    def advice(self):
        if self.device == "cpu":
            return "CPU 推理较慢，仍需模型和系统内存。资源不足时可选 Start.cmd --course。"
        return "请核对 Vulkan 驱动和显存，也可手动改用 Start.cmd --ai --cpu 或 Start.cmd --course。"


def profile(device="vulkan", cores=None):
    """Keep one logical processor free where possible. These are per-stage limits."""
    if device not in ("cpu", "vulkan"):
        raise ValueError("Unknown inference device")
    if cores is None:
        cores = os.cpu_count() or 1
    available = max(1, cores - 1)
    if device == "cpu":
        return Profile(device, min(4, available), min(2, available), 240)
    return Profile(device, min(5, available), min(4, available), 150)


def readable(path, magic=None):
    try:
        with path.open("rb") as src:
            head = src.read(64)
        return bool(head) and not head.startswith(b"version https://git-lfs.") and (
            not magic or head.startswith(magic))
    except OSError:
        return False


def valid_wav(path):
    try:
        with wave.open(str(path), "rb") as audio:
            n = audio.getnframes()
            if n < 1 or audio.getframerate() <= 0:
                return False
            audio.setpos(n - 1)
            return len(audio.readframes(1)) == audio.getsampwidth() * audio.getnchannels()
    except (OSError, EOFError, wave.Error, ValueError, OverflowError):
        return False


def resources(root, course_only=False):
    """Return blocking issues and warnings separately. Warmup specifically uses 1.wav."""
    errors, warnings = [], []
    groups = {"课程": COURSE}
    if not course_only:
        groups.update(REQUIRED)
    for label, files in groups.items():
        for file in files:
            magic = b"GGUF" if file.endswith(".gguf") else b"MZ" if file.endswith(".exe") else None
            if not readable(root / file, magic):
                errors.append(f"{label}资源缺失或不可读 / {file}，按 README.md 放置完整文件")
    bad = [n for n in range(40) if not valid_wav(root / "audio" / f"{n}.wav")]
    if bad:
        message = "示范音缺失或损坏 / audio/ 下的编号 " + ", ".join(map(str, bad))
        message += "。请安装 Microsoft Zira Desktop 后用 Windows PowerShell 运行 .\\render.ps1"
        (errors if not course_only and 1 in bad else warnings).append(message)
    if not course_only and not any((root / "llama").glob("*.dll")):
        warnings.append("未找到配套 DLL，请核对 llama.cpp 压缩包是否完整解压")
    return errors, warnings


def local_summary(root=ROOT):
    """Allowlisted diagnostics, without environment values, names or transcripts."""
    return {
        "protocol": 2,
        "python": list(sys.version_info[:2]),
        "course": all(readable(root / name) for name in COURSE),
        "groups": {label: all(readable(root / name) for name in names)
                   for label, names in REQUIRED.items()},
        "audio": sum(valid_wav(root / "audio" / f"{n}.wav") for n in range(40)),
    }


def runtime_errors(root, selected, *, readback=False):
    """Inspect only the target environment, even if a system interpreter runs this check."""
    errors = []
    if not readable(root / VENV, b"MZ") or not readable(root / ".venv/pyvenv.cfg"):
        errors.append("缺少项目虚拟环境 .venv 或解释器不可读，请按 README.md 创建 Python x64 环境")
    else:
        site = str(root / ".venv/Lib/site-packages")
        missing = []
        modules = ("numpy", "faster_whisper", "ctranslate2", "onnxruntime", "av")
        for name in (modules if readback else ("numpy", "faster_whisper", "piper_tts", "ctranslate2", "onnxruntime")):
            spec = PathFinder.find_spec(name, [site])
            if spec is None or spec.loader is None:
                missing.append(name)
        if missing:
            errors.append("项目 .venv 缺少 " + ", ".join(missing) + "，请按 requirements.lock 安装依赖")
    if readback:
        for file in (*REQUIRED["英语识别"], "readback.py", "readback.js", "localweb.py",
                     "speech_protocol.py", "post_review.py", "coach.js", "prepare_speech.py"):
            if not readable(root / file):
                errors.append("跟读复核缺少 " + file)
        return errors
    directory = root / "llama"
    if readable(directory / "llama-server.exe", b"MZ"):
        for name in ("llama.dll", "ggml.dll", "ggml-base.dll"):
            if not readable(directory / name, b"MZ"):
                errors.append(f"模型服务缺少配套 DLL / llama/{name}，请完整解压对应版本")
        if not any(readable(path, b"MZ") for path in directory.glob("ggml-cpu*.dll")):
            errors.append("模型服务缺少 ggml-cpu 系列 DLL，请完整解压对应版本")
        if selected.device == "vulkan" and not readable(directory / "ggml-vulkan.dll", b"MZ"):
            errors.append("Vulkan 档缺少 ggml-vulkan.dll，请补齐 Vulkan 包或选择 CPU 档")
    return errors


def inspect(selected=None, course_only=False, root=ROOT):
    errors, warnings = resources(root, course_only)
    if all(readable(root / name) for name in COURSE):
        print("[课程] 餐厅页面就绪。Start.cmd --course 无需 Python、模型或麦克风。")
    else:
        print("[课程] 餐厅页面文件不完整。")
    if not all(readable(root / name) for name in HOTEL):
        warnings.append("酒店选修课页面不完整，仍可单独使用餐厅课")
    elif not all(valid_wav(root / "audio/hotel" / f"{n}.wav") for n in range(15)):
        warnings.append("酒店课示范音不完整，请运行 .\\render-hotel.ps1")
    if not course_only:
        selected = selected or profile()
        print(f"[AI] {selected.device.upper()}，对话 {selected.threads} 线程，英语识别 {selected.asr_threads} 线程。")
        print("[提示]", selected.advice)
        errors.extend(runtime_errors(root, selected))
        if sys.maxsize <= 2**32:
            errors.append("本地 AI 需要 Python x64")
        if sys.version_info[:2] not in ((3, 10), (3, 11), (3, 12)):
            warnings.append("当前检查器的 Python 版本未在参考范围内，请核对项目 .venv 的兼容性")
        probe_runtime(root, warnings)
    for message in warnings:
        print("[提示]", message)
    for message in errors:
        print("[错误]", message)
    print("基础检查结束。未加载模型，未访问麦克风。")
    if not course_only:
        print("未验证依赖载入、模型完整性、显存、驱动或实际推理。")
    return not errors


def probe_runtime(root, warnings):
    try:
        with socket.socket() as probe:
            probe.bind(("127.0.0.1", 18765))
    except OSError:
        warnings.append("18765 不可用，服务会尝试自动选择端口，请以启动后打印的地址为准")
    try:
        free = shutil.disk_usage(root).free / 2**30
        print(f"项目磁盘剩余 {free:.1f} GiB")
    except OSError:
        warnings.append("无法读取磁盘剩余空间")


def launch(selected, open_browser, *, readback=False):
    if os.name != "nt":
        print("此启动器需要 Windows。静态课可直接打开 index.html。")
        return 1
    if Path(sys.executable).resolve() != (ROOT / VENV).resolve():
        print("请用 Start.cmd 启动项目 .venv，避免从系统 Python 加载模型。")
        return 1
    # An open named handle guards the entire lifetime of this process, including warmup.
    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    create = kernel.CreateMutexW
    create.argtypes = (ctypes.c_void_p, ctypes.c_int, ctypes.c_wchar_p)
    create.restype = ctypes.c_void_p
    close = kernel.CloseHandle
    close.argtypes = (ctypes.c_void_p,)
    folder = os.path.normcase(str(ROOT))
    name = "Local\\SpeakFlow-" + hashlib.sha256(os.fsencode(folder)).hexdigest()
    ctypes.set_last_error(0)
    handle = create(None, False, name)
    exists = ctypes.get_last_error() == 183
    if not handle:
        print("无法检查重复启动，已取消加载。请检查 Windows 用户权限。")
        return 1
    try:
        if exists:
            print("此目录已有服务正在启动或运行，请查看原窗口中的访问地址。")
            return 1
        print("正在加载本地模型，预热完成后将显示访问地址。")
        # Isolated Python omits the project from sys.path. Add it only after checks.
        old_path, old_args = sys.path, sys.argv
        sys.path = [str(ROOT), *old_path]
        entry = "readback.py" if readback else "dialog.py"
        sys.argv = [entry, "--" + selected.device]
        if open_browser:
            sys.argv.append("--open")
        try:
            runpy.run_path(str(ROOT / entry), run_name="__main__")
        finally:
            sys.path, sys.argv = old_path, old_args
        return 0
    finally:
        close(handle)


def main(argv=None):
    args = list(sys.argv[1:] if argv is None else argv)
    modes = [arg for arg in args if arg in ("--open", "--serve", "--check")]
    targets = [arg for arg in args if arg in ("--course", "--cpu", "--vulkan", "--readback")]
    if (len(modes) > 1 or len(targets) > 1 or len(modes) + len(targets) != len(args)
            or "--course" in args and "--check" not in args):
        print("用法 / preflight.py [--check | --open | --serve] [--cpu | --vulkan | --readback]，静态检查用 --check --course。")
        return 2
    readback = "--readback" in args
    selected = profile("cpu" if "--cpu" in args or readback else "vulkan")
    try:
        if readback:
            valid = inspect(selected, course_only=True)
            issues = runtime_errors(ROOT, selected, readback=True)
            if sys.maxsize <= 2**32:
                issues.append("跟读复核需要 Python x64")
            for issue in issues:
                print("[错误]", issue)
            if not valid or issues:
                return 1
            print("[跟读] 识别文件已就绪。启动时核对摘要，仅读取本机英语识别组件。")
            if "--check" in args:
                return 0
            return launch(selected, "--open" in args, readback=True)
        if not inspect(selected, "--course" in args):
            return 1
        if "--check" in args:
            return 0
        return launch(selected, "--open" in args)
    except KeyboardInterrupt:
        print("已停止。")
        return 130
    except Exception:
        # Tracebacks from third-party packages can contain absolute paths and secrets.
        if "--check" in args:
            print("[错误] 无法完成检查，请核对本地文件和读取权限。")
        elif readback:
            print("[错误] 跟读复核未能启动。用 prepare_speech.py --check asr 核对资源及虚拟环境。")
        else:
            print("[错误] 启动或运行失败，请核对上方阶段对应的依赖、模型及配套 DLL。", selected.advice)
        return 1


if __name__ == "__main__":
    sys.exit(main())
