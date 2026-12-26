import os, sys, time, json, subprocess, io, wave, socket, secrets, http.client, re, base64
from pathlib import Path
from contextlib import contextmanager
os.chdir(Path(__file__).resolve().parent)
os.environ.update(HF_HUB_OFFLINE="1",HF_HUB_DISABLE_TELEMETRY="1",DO_NOT_TRACK="1",OMP_NUM_THREADS="4",LLAMA_OFFLINE="1")
import numpy as np
from faster_whisper import WhisperModel
from piper_tts import PiperVoice
now=time.perf_counter
log=Path("llama.log")
greeting="Welcome! What would you like to order?"
system="""You are the waiter in an American restaurant. Respond to the guest's latest words in simple spoken English. Stay in role, never speak for the guest. Use one short natural reply, at most 22 words. No labels, formatting or stage directions. Grilled chicken and cheeseburgers each come with fries or salad. Ask for the side only if missing. Respect changes. After the side, offer a drink. When asked for the check, bring it and ask about payment. Accept cards. Never invent items ordered. /no_think"""
system=system.replace("When asked for the check, bring it and ask about payment.",'Never say food is ready when taking orders. For the check simply say "Of course. Would you like to pay together or separately?"')
system=system.replace("Accept cards.",'If asked about cards answer "Yes, please tap your card here."')
def request(path,body=None):
    c=http.client.HTTPConnection("127.0.0.1",port,timeout=70)
    try:
        c.request("GET" if body is None else "POST",path,None if body is None else json.dumps(body),{"Content-Type":"application/json","Authorization":"Bearer "+key})
        r=c.getresponse()
        data=r.read()
        if r.status!=200: raise RuntimeError(f"llama HTTP {r.status}")
        return json.loads(data)
    finally: c.close()
@contextmanager
def engine():
    global port,key,asr,voice
    with socket.socket() as sock:
        sock.bind(("127.0.0.1",0))
        port=sock.getsockname()[1]
    key=secrets.token_hex(24)
    t=now()
    with log.open("w",encoding="utf8") as f:
        proc=subprocess.Popen(["llama/llama-server.exe","-m","models/Qwen3-4B-Q4_K_M.gguf","--host","127.0.0.1","--port",str(port),"--api-key",key,"--offline","--no-webui","--no-slots","--reasoning-budget","0","-ngl","99","-c","4096","-np","1","-t","5"],stdout=f,stderr=f)
        try:
            asr=WhisperModel("models/asr",device="cpu",compute_type="int8",cpu_threads=4,local_files_only=True)
            voice=PiperVoice.load("models/en_US-lessac-medium.onnx")
            while True:
                if proc.poll() is not None or now()-t>150: raise RuntimeError("See llama.log")
                try: request("/health");break
                except (OSError,RuntimeError): time.sleep(.25)
            print("Models loaded in %.2f s. Warming up..."%(now()-t),flush=True)
            turn("audio/1.wav",[])
            print("Ready including warmup in %.2f s"%(now()-t),flush=True)
            yield
        finally:
            if proc.poll() is None: proc.terminate()
            proc.wait()
def say(text):
    buf=io.BytesIO()
    with wave.open(buf,"wb") as w: voice.synthesize_wav(text,w)
    return buf.getvalue()
def turn(audio,history,scene=None):
    start=now()
    seg,_=asr.transcribe(audio,language="en",beam_size=3,condition_on_previous_text=False)
    text=" ".join(x.text.strip() for x in seg).strip()
    a=now()
    if not text: raise ValueError("没有听清，请重试")
    openings=["Good evening! Table for two?","Can I get you something to drink?",greeting,"Would you like any sauce with that?","How was everything?"]
    intro=system if scene is None else system+" Start at this stage: "+["seating and menus","drinks","main course","special requests","payment"][scene]+". Follow the guest if they change topics."
    msgs=[{"role":"system","content":intro},{"role":"assistant","content":greeting if scene is None else openings[scene]}]+history[-20:]+[{"role":"user","content":text}]
    reply=request("/v1/chat/completions",dict(messages=msgs,temperature=0,max_tokens=88,chat_template_kwargs={"enable_thinking":False}))["choices"][0]["message"]["content"]
    reply=re.sub(r"<think>.*?</think>","",reply,flags=re.S).strip()
    if not reply:raise ValueError("未生成回复，请重试")
    b=now()
    wav=say(reply)
    end=now()
    history.extend([msgs[-1],{"role":"assistant","content":reply}])
    return dict(text=text,reply=reply,ms=[round(1000*x) for x in (a-start,b-a,end-b,end-start)]),wav
def bench():
    folder=Path("samples")
    folder.mkdir(exist_ok=True)
    history=[]
    rows=[]
    (folder/"welcome.wav").write_bytes(say(greeting))
    for i in [17,19,13,35,37]:
        path=f"audio/{i}.wav"
        result,wav=turn(path,history)
        result.update(input=path,output=f"reply-{i}.wav")
        (folder/result["output"]).write_bytes(wav)
        rows.append(result)
        print(result,flush=True)
    (folder/"results.json").write_text(json.dumps(rows,indent=2),encoding="utf8")
if __name__=="__main__":
    with engine():
        if "--test" in sys.argv: bench()
        else:
            from localweb import serve
            serve(turn,say,greeting)

