"""Synthesize speech offline, then drive the page's gate against the local streaming server."""
from dialog import Path,PiperVoice,np,io,wave,json,subprocess,sys
from faster_whisper.audio import decode_audio
folder=Path('samples/semantic')
folder.mkdir(parents=True,exist_ok=True)
voice=PiperVoice.load("models/en_US-lessac-medium.onnx")
cases=[
 ('link',"I'd like",1500,"the grilled chicken, please."),
 ('link',"Could I have",1800,"a glass of water?"),
 ('link',"Can I get a burger with",2100,"no onions, please?"),
 ('link',"I want to order",1700,"a salad."),
 ('link',"I'd like a coffee and",2400,"a sandwich."),
 ('link',"Let me think",2200,"I'll have the fish."),
 ('link',"Um",1900,"two burgers, please."),
 ('link',"A table for",1650,"two, please."),
 ('link',"I would like",2600,"an iced tea."),
 ('limit',"Could we have",3200,"the check?"),
 ('pair',"No, thanks.",1500,"Can I pay by card?"),
 ('pair',"Two burgers, please.",1600,"No onions, please."),
 ('single',"I'd like a salad, please.",0,""),
 ('single',"Can we have the check?",0,""),
 ('single',"Together, please.",0,""),
 ('single',"Still water, please.",0,""),
 ('single',"I'll have the grilled chicken.",0,""),
 ('single',"Yes.",0,""),
 ('single',"Cash.",0,""),
 ('single',"A table for four.",0,""),
 ('link',"We'd like to try",1850,"the tomato soup."),
 ('link',"Can you bring us",2250,"a little more bread?")]
def render(text):
    b=io.BytesIO()
    with wave.open(b,'wb') as f:voice.synthesize_wav(text,f)
    x=decode_audio(io.BytesIO(b.getvalue()),sampling_rate=16000)
    idx=np.flatnonzero(abs(x)>.015)
    return x[idx[0]:idx[-1]+1]
manifest=[]
for i,(kind,a,pause,b) in enumerate(cases):
    x=render(a)
    first=len(x)/16
    if b:x=np.r_[x,np.zeros(pause*16),render(b)]
    with wave.open(str(folder/f'{i}.wav'),'wb') as f:
        f.setparams((1,2,16000,0,'NONE','NONE'))
        f.writeframes((x.clip(-1,1)*32767).astype('<i2').tobytes())
    manifest.append(dict(i=i,kind=kind,a=a,b=b,pause=pause,first=first))
(folder/'cases.json').write_text(json.dumps(manifest,indent=2),encoding='utf8')
p=subprocess.Popen([sys.executable,'-X','utf8','-u','dialog.py'],stdout=subprocess.PIPE,text=True)
try:
    for line in p.stdout:
        if line.startswith('http://127.0.0.1:'):
            subprocess.run(['node','semantic_bench.cjs',line.strip()],check=True)
            break
    else:raise RuntimeError("Service startup failed")
finally:
    try:p.wait(timeout=5)
    except subprocess.TimeoutExpired:
        import http.client
        from urllib.parse import urlsplit
        import re
        u=line.strip()
        c=http.client.HTTPConnection(urlsplit(u).netloc)
        c.request('GET','/')
        token=re.search(b'content="([a-f0-9]{40})"',c.getresponse().read()).group(1).decode()
        c.request('POST','/quit',b'',{'Origin':u,'X-Session':token})
        c.getresponse().read()
        p.wait(timeout=20)
