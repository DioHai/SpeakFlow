"""Restaurant recording review using only the local English speech recognizer."""
import os
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parent


ASR_CONTEXT="Uh, um, uh, well, let me think. I'd like to order. Table for six. Pay by card or cash. Still water and iced tea. I wants coffee. She like fries. They wants one cup. Two bowl of soup."
def recognize(model, pcm):
    segments, _ = model.transcribe(pcm, language="en", beam_size=3,
                                   condition_on_previous_text=False,initial_prompt=ASR_CONTEXT,temperature=0.0)
    text = " ".join(segment.text.strip() for segment in segments).strip()
    if not text:
        raise ValueError("未能听清英语")
    return text


def main():
    os.chdir(ROOT)
    if str(ROOT) not in sys.path:
        sys.path.insert(0, str(ROOT))
    os.environ.update(HF_HUB_OFFLINE="1", HF_HUB_DISABLE_TELEMETRY="1", DO_NOT_TRACK="1",
                      OMP_NUM_THREADS="2", OPENBLAS_NUM_THREADS="1")
    from prepare_speech import FILES, prepare
    from preflight import profile

    for entry in FILES:
        if entry.group == "asr":
            prepare(ROOT, entry, fetch=False)
    from faster_whisper import WhisperModel
    from localweb import serve

    model = WhisperModel(str(ROOT / "models" / "asr"), device="cpu", compute_type="int8",
                         cpu_threads=profile("cpu").asr_threads, local_files_only=True)
    print("餐厅跟读复核已就绪。关闭服务可点页面上方的「退出复核」，或按 Ctrl+C。", flush=True)
    serve(None, None, None, lambda pcm: recognize(model, pcm), None, readback=True)


if __name__ == "__main__":
    main()
