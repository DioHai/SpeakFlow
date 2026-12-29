"""Offline fixture check. Read only the two bundled courses, never an input device."""
import io
import json
from pathlib import Path
import struct
import subprocess
import sys
import wave

ROOT = Path(__file__).resolve().parent
PACKS = (("restaurant", "audio", 40), ("hotel", "audio/hotel", 15))
RATE = 16000
MAX_SECONDS = 12


def decode(data):
    """Validate the complete PCM input before PyAV opens an in-memory WAV stream."""
    import av
    import numpy as np

    with wave.open(io.BytesIO(data), "rb") as src:
        count = src.getnframes()
        if (src.getparams()[:3] != (1, 2, 22050) or src.getcomptype() != "NONE"
                or not 1 <= count <= MAX_SECONDS * 22050
                or len(src.readframes(count)) != 2 * count):
            raise ValueError("WAV")
    resampler = av.AudioResampler(format="s16", layout="mono", rate=RATE)
    blocks = []
    with av.open(io.BytesIO(data), mode="r", format="wav") as container:
        for frame in container.decode(audio=0):
            blocks.extend(part.to_ndarray().ravel() for part in resampler.resample(frame))
        blocks.extend(part.to_ndarray().ravel() for part in resampler.resample(None))
    pcm = np.concatenate(blocks).astype("<f4") / np.float32(32768)
    if (abs(len(pcm) - count * RATE / 22050) > 1 or len(pcm) < 4000
            or not np.isfinite(pcm).all() or pcm.std() < .008):
        raise ValueError("PCM")
    return pcm


def fixtures():
    packet = bytearray()
    courses = {}
    for course, directory, count in PACKS:
        samples = 0
        for i in range(count):
            file = ROOT / directory / f"{i}.wav"
            if (not file.is_file() or file.resolve() != file
                    or file.stat().st_size > 1024 * 1024):
                raise ValueError("fixture")
            pcm = decode(file.read_bytes())
            samples += len(pcm)
            packet.extend(struct.pack("<I", len(pcm)))
            packet.extend(pcm.tobytes())
        courses[course] = {"files": count, "decodedSamples": samples}
    return packet, courses


def benchmark():
    packet, courses = fixtures()
    proc = subprocess.run(["node", "benchmark-gate.cjs"], cwd=ROOT, input=packet,
                          stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=60, check=True)
    report = json.loads(proc.stdout)
    if report["files"] != sum(item["files"] for item in courses.values()):
        raise ValueError("fixture count")
    return {"courses": courses, "sourceHz": 22050, "targetHz": RATE, **report}


def main():
    if len(sys.argv) != 1:
        print("用法 / .venv\\Scripts\\python.exe -I -B -X utf8 speech_benchmark.py")
        return 2
    try:
        result = benchmark()
    except ImportError:
        print("缺少 PyAV 或 NumPy，请使用装有 requirements.lock 的项目虚拟环境。")
        return 1
    except (FileNotFoundError, subprocess.SubprocessError):
        print("无法运行离线检测，请检查 Node.js、benchmark-gate.cjs 和课程文件。")
        return 1
    except Exception:
        print("离线检测未完成，请检查 40 个餐厅和 15 个酒店示范音的格式与完整性。")
        return 1
    print(json.dumps(result, indent=2))
    return 0 if result["passed"] else 1


if __name__ == "__main__":
    sys.exit(main())
