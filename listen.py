from dialog import WhisperModel,Path,np,json,wave
from faster_whisper.audio import decode_audio
model=WhisperModel("models/asr",device="cpu",compute_type="int8",cpu_threads=4,local_files_only=True)
d=Path("samples")
rows=json.loads((d/"results.json").read_text())
with wave.open(str(d/"restaurant.wav"),"wb") as mix:
    mix.setparams((1,2,22050,0,"NONE","NONE"))
    def append(path):
        sig=decode_audio(str(path),sampling_rate=22050)
        mix.writeframes((sig.clip(-1,1)*32767).astype("<i2").tobytes()+bytes(22050))
    append(d/"welcome.wav")
    for row in rows:
        append(row["input"])
        path=d/row["output"]
        append(path)
        segments,_=model.transcribe(str(path),language="en",beam_size=3)
        row["reheard"]=" ".join(s.text.strip() for s in segments)
        print(row["reheard"])
    print(mix.getnframes()/22050,np.mean([r["ms"] for r in rows],axis=0))
(d/"results.json").write_text(json.dumps(rows,indent=2),encoding="utf8")
