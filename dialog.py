import os, sys, time, json, io, wave, socket, secrets, http.client, re, base64
from pathlib import Path
from contextlib import contextmanager
from preflight import main as preflight, profile

if __name__ == "__main__":
    args = sys.argv[1:]
    if "--check" in args:
        raise SystemExit(preflight(args))
    if (any(arg not in ("--open", "--test", "--cpu", "--vulkan") for arg in args)
            or len(args) != len(set(args)) or {"--cpu", "--vulkan"}.issubset(args)
            or {"--open", "--test"}.issubset(args)):
        print("用法 / dialog.py [--open | --test] [--cpu | --vulkan]")
        raise SystemExit(2)
selected = profile("cpu" if __name__ == "__main__" and "--cpu" in sys.argv else "vulkan")

from speech_protocol import local_tokens, generate
from owned_model import owned_server, server_args, server_environment
os.chdir(Path(__file__).resolve().parent)
os.environ.update(HF_HUB_OFFLINE="1",HF_HUB_DISABLE_TELEMETRY="1",DO_NOT_TRACK="1",OMP_NUM_THREADS=str(selected.asr_threads),LLAMA_OFFLINE="1")
import numpy as np
from faster_whisper import WhisperModel
from piper_tts import PiperVoice
now=time.perf_counter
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
    # Do not retain the model's request logs or the learner's conversation.
    print(f"[1/4] 启动本机模型服务，{selected.device.upper()}，{selected.threads} 线程…",flush=True)
    with open(os.devnull,"w") as f:
        with owned_server(server_args(selected,port),f,env=server_environment(selected,key)) as proc:
            print("[2/4] 加载英语识别…",flush=True)
            asr=WhisperModel("models/asr",device="cpu",compute_type="int8",cpu_threads=selected.asr_threads,local_files_only=True)
            print("[3/4] 加载音色并等待模型…",flush=True)
            voice=PiperVoice.load("models/en_US-lessac-medium.onnx")
            while True:
                if proc.poll() is not None or now()-t>selected.startup_seconds:
                    raise RuntimeError("模型服务未启动。" + selected.advice)
                try: request("/health");break
                except (OSError,RuntimeError): time.sleep(.25)
            print("[4/4] 加载耗时 %.2f 秒，正在预热…"%(now()-t),flush=True)
            turn("audio/1.wav",[])
            print("预热完成，累计 %.2f 秒"%(now()-t),flush=True)
            yield
def say(text):
    buf=io.BytesIO()
    with wave.open(buf,"wb") as w: voice.synthesize_wav(text,w)
    return buf.getvalue()
ASR_CONTEXT="Uh, um, uh, well, let me think. I'd like to order. Table for six. Pay by card or cash. Still water and iced tea. I wants coffee. She like fries. They wants one cup. Two bowl of soup."
def recognize(audio,beam=3,verbatim=True):
    options=dict(initial_prompt=ASR_CONTEXT,temperature=0.0) if verbatim else {}
    seg,_=asr.transcribe(audio,language="en",beam_size=beam,condition_on_previous_text=False,**options)
    text=" ".join(x.text.strip() for x in seg).strip()
    if not text: raise ValueError("没有听清，请重试")
    return text

def messages(text,history,scene):
    openings=["Good evening! Table for two?","Can I get you something to drink?",greeting,"Would you like any sauce with that?","How was everything?"]
    intro=system if scene is None else system+" Start at this stage: "+["seating and menus","drinks","main course","special requests","payment"][scene]+". Follow the guest if they change topics."
    return [{"role":"system","content":intro},{"role":"assistant","content":greeting if scene is None else openings[scene]}]+history[-20:]+[{"role":"user","content":text}]

def speak_stream(text,history,scene,cancelled,started):
    recognized=now()
    tokens=local_tokens(port,key,messages(text,history,scene),cancelled)
    try:
        yield from generate(text,tokens,say,cancelled,started,recognized)
    finally:
        tokens.close()

def stream_turn(audio,history,scene,beam=3,verbatim=True):
    """Benchmark adapter using the same recognizer and streaming generator."""
    import threading
    start=now()
    text=recognize(audio,beam,verbatim)
    elapsed=round(1000*(now()-start))
    for item in speak_stream(text,history,scene,threading.Event(),start):
        yield dict(item,kind=item["type"],asr=elapsed)

def turn(audio,history,scene=None):
    start=now()
    text=recognize(audio)
    a=now()
    msgs=messages(text,history,scene)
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
            from post_review import ask
            serve(turn,say,greeting,recognize,speak_stream,lambda text,cancel: ask(port,key,text,cancel))

