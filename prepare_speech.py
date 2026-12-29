"""Prepare the pinned local speech components. No network access without --fetch."""
from argparse import ArgumentParser
from dataclasses import dataclass
import hashlib
from http.client import IncompleteRead
import os
from pathlib import Path
import shutil
import tempfile
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

ROOT = Path(__file__).resolve().parent
ASR = "https://huggingface.co/Systran/faster-whisper-base.en/resolve/3d3d5dee26484f91867d81cb899cfcf72b96be6c/"
VOICE = "https://huggingface.co/rhasspy/piper-voices/resolve/6992629d6fdfcf57cbf19cae34e747a532a390f6/en/en_US/lessac/medium/"
BLOCK = 128 * 1024


@dataclass(frozen=True)
class Asset:
    group: str
    name: str
    length: int
    sha256: str

    @property
    def path(self):
        return Path("models", "asr", self.name) if self.group=="asr" else Path("models", self.name)

    @property
    def url(self):
        return (ASR if self.group=="asr" else VOICE) + self.name


FILES = (
    Asset("asr","config.json",2227,"f3bc3821e9fc76a27bae538e11ae5b677dcdd352b4600429ce7951d398569aeb"),
    Asset("asr","tokenizer.json",2128466,"929c5252409436dce1b38a75d1abbcb5e132d170d8e324e4e04ed915fa2d22df"),
    Asset("asr","vocabulary.txt",422309,"ff77588746d3a2595d32ab5b69ffd7b95ce2441ac57533cb66fc3eb575a115cf"),
    Asset("asr","model.bin",145216508,"2a166925539a16005f14ff328359f9b9adb9dc4fb631bb3b227526862e93e2ef"),
    Asset("tts","en_US-lessac-medium.onnx.json",4885,"efe19c417bed055f2d69908248c6ba650fa135bc868b0e6abb3da181dab690a0"),
    Asset("tts","en_US-lessac-medium.onnx",63201294,"5efe09e69902187827af646e1a6e9d269dee769f9877d17b16b1b46eeaaf019f"),
)


class AssetError(Exception):
    pass


class Redirects(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        link = urlsplit(newurl)
        host = link.hostname or ""
        if (link.scheme!="https" or link.username is not None or link.password is not None
                or link.port not in (None, 443) or not (
                    host=="huggingface.co" or host.endswith((".huggingface.co",".hf.co")))):
            raise AssetError("跳转域名不在允许范围内")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def destination(root, entry):
    current = root.resolve(strict=True)
    for part in entry.path.parts:
        if part in (".", "..") or Path(part).anchor:
            raise AssetError("文件名无效")
        current /= part
        if current.is_symlink() or getattr(current,"is_junction",lambda:False)() or current.resolve()!=current:
            raise AssetError("目标不能是链接或目录联接")
    return current


def matches(entry, path):
    if not path.is_file() or path.stat().st_size!=entry.length:
        return False
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda:stream.read(BLOCK), b""):
            digest.update(chunk)
    return digest.hexdigest()==entry.sha256


def transfer(entry, target, opener):
    """Resume only our own temporary file on transient failures, checking the range."""
    retryable = (TimeoutError, ConnectionError, URLError, IncompleteRead)
    for index in range(4):
        start = target.tell()
        req = Request(entry.url, headers={"Accept-Encoding":"identity","User-Agent":"SpeakFlow-Assets/1.0"})
        if start:
            req.add_header("Range", f"bytes={start}-")
        try:
            with opener.open(req, timeout=35) as response:
                if response.status==206:
                    expected = f"bytes {start}-{entry.length-1}/{entry.length}"
                    if response.headers.get("Content-Range")!=expected:
                        raise AssetError("续传范围不一致")
                elif response.status==200:
                    target.seek(0)
                    target.truncate()
                else:
                    raise AssetError("未收到可校验的资源文件")
                while True:
                    block = response.read(BLOCK)
                    if not block:
                        break
                    if target.tell()+len(block)>entry.length:
                        raise AssetError("下载长度超过清单")
                    target.write(block)
                if target.tell()==entry.length:
                    return
        except HTTPError as exc:
            exc.close()
            if exc.code not in (408, 429, 500, 502, 503, 504):
                raise AssetError("资源请求失败，HTTP "+str(exc.code)) from None
        except retryable:
            pass
        if index<3:
            time.sleep(index+1)
    raise AssetError("连接中断或响应不完整，未安装")


def prepare(root, entry, fetch=False, opener=None):
    path = destination(root, entry)
    if path.exists():
        if matches(entry, path):
            return "已校验，保留原文件"
        raise AssetError("本地内容与清单不符，未覆盖。请用新目录核实版本")
    if not fetch:
        raise AssetError("缺失")
    if shutil.disk_usage(root).free < entry.length + (8 << 20):
        raise AssetError("目标磁盘空间不足")
    path.parent.mkdir(parents=True, exist_ok=True)
    staging = None
    try:
        with tempfile.NamedTemporaryFile(dir=path.parent, prefix=".speakflow-", suffix=".part",
                                         delete=False) as out:
            staging = Path(out.name)
            transfer(entry, out, opener or build_opener(Redirects()))
            out.flush()
            os.fsync(out.fileno())
        if not matches(entry, staging):
            raise AssetError("文件校验未通过，未安装")
        if destination(root, entry)!=path:
            raise AssetError("目标已变化")
        # No replace semantics, even when another preparation process wins a race.
        if os.name=="nt":
            staging.rename(path)
            staging = None
        else:
            os.link(staging, path)
        return "已安装，SHA-256 匹配"
    finally:
        if staging is not None:
            staging.unlink(missing_ok=True)


def main(argv=None):
    parser = ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--fetch", action="store_true", help="download and verify missing pinned files")
    mode.add_argument("--check", action="store_true", help="verify local content only")
    parser.add_argument("group", nargs="?", choices=("asr","tts","both"), default="both")
    args = parser.parse_args(argv)
    entries = [x for x in FILES if args.group in (x.group,"both")]
    print(f"语音组件 · {len(entries)} 个文件 · {sum(x.length for x in entries)/1e6:.1f} MB")
    print("仅准备识别与合成资源，不启动模型、不采集声音。")
    failures = 0
    for entry in entries:
        print(entry.path.as_posix(), flush=True)
        if not (args.fetch or args.check):
            print(entry.url, entry.length, entry.sha256)
            continue
        try:
            print(prepare(ROOT, entry, args.fetch), flush=True)
        except AssetError as exc:
            failures += 1
            print("[未通过]", exc, flush=True)
        except (OSError, ValueError) as exc:
            failures += 1
            print("[未通过] 请检查本地权限和连接", type(exc).__name__, flush=True)
    if not (args.fetch or args.check):
        print("仅列计划。--check 核对文件，--fetch 明确下载缺失项。")
    return int(bool(failures))


if __name__=="__main__":
    raise SystemExit(main())
