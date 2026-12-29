"""Measure two local decoder settings on the 55 supplied lesson WAVs, never on user audio."""
import argparse
import io
import json
import math
import os
from pathlib import Path
import subprocess
import sys
import threading
import time
import wave

ROOT = Path(__file__).resolve().parent


def lessons():
    text = (ROOT / "course.js").read_text(encoding="utf-8-sig").split(chr(96))[1]
    restaurant = [line.partition("|")[0] for line in text.splitlines()]
    raw = (ROOT / "hotel-course.js").read_text(encoding="utf-8-sig").partition("=")[2].strip().removesuffix(";")
    hotel = [line["en"] for scene in json.loads(raw)["scenes"] for line in scene["lines"]]
    if (len(restaurant), len(hotel))!=(40,15):
        raise ValueError("课程数量与评测集不符")
    items = []
    for name, lines, prefix in (("restaurant", restaurant, "audio"), ("hotel", hotel, "audio/hotel")):
        for index, text in enumerate(lines):
            path = ROOT / prefix / f"{index}.wav"
            if path.is_symlink() or path.resolve()!=path or not path.is_file():
                raise ValueError("缺少课程示范音或输入路径不是普通文件")
            items.append((name, index, path, text))
    return items


def stats(elapsed):
    values = sorted(elapsed)
    return {"count": len(values), "p50": values[math.ceil(len(values)*.50)-1],
            "p95": values[math.ceil(len(values)*.95)-1], "max": values[-1]}


def score(rows):
    script = """const {measure}=require('./speech_quality.cjs');
      const input=JSON.parse(require('node:fs').readFileSync(0,'utf8'));
      const {counts,percent}=measure(input);
      process.stdout.write(JSON.stringify({counts,percent}));"""
    data = json.dumps(rows, ensure_ascii=True).encode()
    completed = subprocess.run(["node", "-e", script], cwd=ROOT, input=data, timeout=12,
                               capture_output=True, check=True)
    return json.loads(completed.stdout)


def offline(event, args):
    if event in ("socket.connect", "socket.getaddrinfo", "socket.sendto", "socket.sendmsg"):
        raise PermissionError("本地基准不允许外部连接")


def measure(compare=False, threads=2):
    sys.addaudithook(offline)
    sys.path.insert(0, str(ROOT))
    from prepare_speech import FILES, prepare
    for entry in FILES:
        prepare(ROOT, entry)
    records = lessons()
    os.environ.update(HF_HUB_OFFLINE="1", HF_HUB_DISABLE_TELEMETRY="1",
                      DO_NOT_TRACK="1", OPENBLAS_NUM_THREADS="1", MKL_NUM_THREADS="1")
    import dialog
    from faster_whisper.audio import decode_audio
    from speech_protocol import generate
    import base64
    now = time.perf_counter
    tick = lambda start: round(1000*(now()-start))
    start = now()
    dialog.asr = dialog.WhisperModel(str(ROOT/"models/asr"),device="cpu",compute_type="int8",
                                     cpu_threads=threads,local_files_only=True)
    asr_load = tick(start)
    start = now()
    dialog.voice = dialog.PiperVoice.load(ROOT/"models/en_US-lessac-medium.onnx")
    tts_load = tick(start)
    start = now()
    words = "A table for two, please."
    phrase = "Good evening! Please follow me."
    stream = list(generate(words, iter(["Good evening!", " Please follow me."]), dialog.say,
                           threading.Event(), start, start))
    audio = [base64.b64decode(t["audio"], validate=True) for t in stream if t["type"]=="audio"]
    if len(audio)!=2 or stream[-1]["reply"]!=phrase:
        raise ValueError("分段合成未按预期结束")
    seconds = 0.
    for buf in audio:
        with wave.open(io.BytesIO(buf)) as f:
            if f.getframerate()!=22050 or f.getnchannels()!=1 or f.getnframes()<2000:
                raise ValueError("合成波形参数不符合要求")
            seconds += f.getnframes()/f.getframerate()
    heard = [dialog.recognize(io.BytesIO(buf)) for buf in audio]
    result = dict(fixture="Zira / synthetic course WAV only", python=sys.version.split()[0],
                  cpu_threads=threads, asr_load_ms=asr_load, tts_load_ms=tts_load,
                  piper=dict(segments=len(audio),seconds=round(seconds,3),
                             first_ready_ms=stream[-1]["firstReady"],tts_ms=stream[-1]["ms"][2],
                             loopback=score([dict(id="s",status="ok",reference=phrase,
                                                  recognized=" ".join(heard))])["percent"]),
                  trials={})
    for beam in ([3,1] if compare else [3]):
        rows, elapsed = [], []
        for lesson, index, path, reference in records:
            pcm = decode_audio(str(path),sampling_rate=16000)
            start = now()
            try:
                if beam==3:
                    transcript = dialog.recognize(pcm)
                else:
                    pieces,_ = dialog.asr.transcribe(pcm,language="en",beam_size=beam,
                                                     condition_on_previous_text=False)
                    transcript = " ".join(s.text.strip() for s in pieces).strip()
            except ValueError:
                transcript = ""
            elapsed.append(tick(start))
            rows.append(dict(id=lesson+"-"+str(index),status="ok" if transcript else "error",
                             reference=reference,recognized=transcript))
        metric=score(rows)
        metric["inference_ms"]=stats(elapsed)
        metric["per_lesson"]={name:score([row for row in rows if row["id"].startswith(name)])["percent"]
                              for name in ("restaurant", "hotel")}
        result["trials"]["beam_"+str(beam)] = metric
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--compare", action="store_true", help="also test a greedy decoder")
    parser.add_argument("--threads", type=int, choices=[1,2,3,4], default=2)
    args = parser.parse_args()
    print(json.dumps(measure(args.compare, args.threads), ensure_ascii=True, indent=2))
