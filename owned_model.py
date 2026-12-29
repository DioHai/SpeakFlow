"""Supervise just the model server launched by this instance."""
from contextlib import contextmanager
import ctypes as c
import os
import subprocess


def server_args(profile, port):
    """llama.cpp b7950. Force the selected device instead of retrying on another one."""
    if not isinstance(port, int) or not 1 <= port <= 65535:
        raise ValueError("Invalid loopback port")
    args = ["llama/llama-server.exe", "-m", "models/Qwen3-4B-Q4_K_M.gguf",
            "--host", "127.0.0.1", "--port", str(port), "--offline", "--no-webui",
            "--no-slots", "--reasoning-budget", "0", "-c", "4096", "-np", "1",
            "-t", str(profile.threads), "-tb", str(profile.threads)]
    if profile.device == "vulkan":
        return args + ["--device", "Vulkan0", "-ngl", "99"]
    if profile.device == "cpu":
        return args + ["--device", "none", "-ngl", "0", "--no-kv-offload",
                       "--no-op-offload", "--poll", "0", "--poll-batch", "0"]
    raise ValueError("Unknown inference device")


def server_environment(profile, key):
    """Avoid exposing the one-time key in the command line or inheriting other model settings."""
    env = {k: v for k, v in os.environ.items() if not k.upper().startswith("LLAMA_")}
    env.update(LLAMA_API_KEY=key, LLAMA_OFFLINE="1", OMP_NUM_THREADS=str(profile.threads))
    return env


class BasicLimits(c.Structure):
    _fields_ = [
        ("ProcessTime", c.c_int64), ("JobTime", c.c_int64), ("LimitFlags", c.c_uint32),
        ("MinimumWorkingSetSize", c.c_size_t), ("MaximumWorkingSetSize", c.c_size_t),
        ("ActiveProcessLimit", c.c_uint32), ("Affinity", c.c_size_t),
        ("PriorityClass", c.c_uint32), ("SchedulingClass", c.c_uint32),
    ]


class ExtendedLimits(c.Structure):
    _fields_ = [
        ("Basic", BasicLimits), ("IoInfo", c.c_uint64 * 6),
        ("ProcessMemoryLimit", c.c_size_t), ("JobMemoryLimit", c.c_size_t),
        ("PeakProcessMemoryUsed", c.c_size_t), ("PeakJobMemoryUsed", c.c_size_t),
    ]


def attach(proc):
    if os.name != "nt":
        return lambda: None
    # The Popen handle refers to the exact child, even if it has exited.
    # https://learn.microsoft.com/en-us/windows/win32/procthread/job-objects
    kernel = c.WinDLL("kernel32", use_last_error=True)
    handle = c.c_void_p
    create = kernel.CreateJobObjectW
    create.argtypes, create.restype = (handle, c.c_wchar_p), handle
    configure = kernel.SetInformationJobObject
    configure.argtypes = (handle, c.c_int, handle, c.c_uint32)
    assign = kernel.AssignProcessToJobObject
    assign.argtypes = (handle, handle)
    close = kernel.CloseHandle
    close.argtypes = (handle,)
    job = create(None, None)
    if not job:
        raise c.WinError(c.get_last_error())
    try:
        limits = ExtendedLimits()
        limits.Basic.LimitFlags = 0x2000  # JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
        if not configure(job, 9, c.byref(limits), c.sizeof(limits)):
            raise c.WinError(c.get_last_error())
        if not assign(job, int(proc._handle)):
            raise c.WinError(c.get_last_error())
    except BaseException:
        close(job)
        raise
    def release():
        nonlocal job
        if job:
            close(job)
            job = None
    return release


@contextmanager
def owned_server(args, log, spawn=subprocess.Popen, bind=attach, *, env=None):
    options = {} if env is None else {"env": env}
    proc = spawn(args, stdout=log, stderr=log, **options)
    release = None
    try:
        try:
            release = bind(proc)
        except (AttributeError, OSError) as error:
            raise RuntimeError("无法启用模型退出保护，已取消启动。可选择静态课。") from error
        yield proc
    finally:
        try:
            if proc.poll() is None:
                proc.terminate()
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait(timeout=5)
        finally:
            if release is not None:
                release()
