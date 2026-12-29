import dialog as d
from faster_whisper.audio import decode_audio
import json,re,sys,time,subprocess,io,wave
from pathlib import Path
import numpy as np
root=Path('samples/asr')
root.mkdir(exist_ok=True,parents=True)
prompt="Um, uh, well, let me see. A table for six. Pay by card or in cash? Still water, iced tea, the check. He want fries. I needs a minute. Two cup of soup."
def norm(s):return re.findall("[a-z']+",s.lower().replace("’","'"))
def synth(voice,s):
    b=io.BytesIO()
    with wave.open(b,'wb') as f:voice.synthesize_wav(s,f)
    return decode_audio(io.BytesIO(b.getvalue()),sampling_rate=16000)
def clip(x):
    idx=np.flatnonzero(abs(x)>.015)
    return x[idx[0]:idx[-1]+1]
def prepare(x):
    return np.r_[np.zeros(3500),clip(x),np.zeros(7200)].astype('float32')
def samples():
    voice=d.PiperVoice.load("models/en_US-lessac-medium.onnx")
    cases=[
    ('filler',["Um","Uh","Um, I'd like some soup.","Uh, can we get the check?","Well, um, two burgers please.","Let me think."]),
    ('sound',["A table for","A table for four.","Can I pay by card?","Can we pay by card?","Still water, please.","An iced tea, please.","Two teas, please.","Could we have the check?"]),
    ('grammar',["I wants a cheeseburger.","She want a salad.","I would like order a pizza.","Can I to pay by card?","I want two burger please.","My friend don't like onions.","He don't eat meat.","She like the chicken."]),
    ('control',["I want a cheeseburger.","She wants a salad.","Two burgers, please.","I would like to order a pizza.","Cash.","Yes.","No onions, please.","Can I use my card?"])]
    for category,items in cases:
        for text in items:yield category,text,prepare(synth(voice,text))
def recognize(model,x,**kwargs):
    t=time.perf_counter()
    seg,_=model.transcribe(x,language="en",beam_size=3,condition_on_previous_text=False,**kwargs)
    text=" ".join(s.text.strip() for s in seg)
    return text,round(1000*(time.perf_counter()-t))
if __name__=='__main__':
    model=d.WhisperModel("models/asr",device="cpu",compute_type="int8",cpu_threads=4,local_files_only=True)
    rows=[]
    for group,text,x in samples():
        out=[recognize(model,x,**options) for options in ({},{'initial_prompt':prompt,'temperature':0.0})]
        rows.append([group,text,out])
        if any(norm(a)!=norm(text) for a,t in out):print(text,'|',out,flush=True)
    (root/'probe.json').write_text(json.dumps(rows,indent=2))
    for k in (0,1):print(k,sum(norm(s)==norm(o[k][0]) for g,s,o in rows),np.mean([o[k][1] for g,s,o in rows]))
