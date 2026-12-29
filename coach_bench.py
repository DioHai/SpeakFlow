import dialog as d
import subprocess,io,json,base64,re,time
from pathlib import Path
import numpy as np
from faster_whisper.audio import decode_audio
cases=[
 ("She want a salad.","she wants a salad"),
 ("I wants a cheeseburger.","i want a cheeseburger"),
 ("I would like order a pizza.","i would like to order a pizza"),
 ("I want two burger please.","i want two burgers please"),
 ("Can I to pay by card?","can i pay by card"),
 ("I want a orange juice.","i want an orange juice"),
 ("How much is the fries?","how much are the fries"),
 ("My friend don't like onions.","my friend doesn't like onions"),
 ("I want a coffee.",None),
 ("No onions, please.",None),
 ("Two burgers, please.",None),
 ("I'd like a salad, please.",None),
 ("Can I pay by card?",None),
 ("Does she want a drink?",None),
 ("The check, please.",None),
 ("Could we have some water?",None)]
def norm(s):return ' '.join(re.findall("[a-z']+",s.lower()))
folder=Path('samples/coach')
folder.mkdir(parents=True,exist_ok=True)
rows=[]
with d.engine():
 for i,(source,expected) in enumerate(cases):
    wav=d.say(source)
    (folder/f'in-{i}.wav').write_bytes(wav)
    sig=decode_audio(io.BytesIO(wav),sampling_rate=16000)
    idx=np.flatnonzero(abs(sig)>.015)
    sig=sig[idx[0]:idx[-1]+1]
    feed=np.r_[np.zeros(8000),sig,np.zeros(15000+8000)].astype('<f4')
    gate=json.loads(subprocess.check_output(['node','gate-test.cjs'],input=feed.tobytes()))
    if len(gate['audio'])!=1:raise ValueError((i,gate['events']))
    pcm=np.frombuffer(base64.b64decode(gate['audio'][0]),dtype='<i2').astype('float32')/32768
    result,response=d.turn(pcm,[],2)
    (folder/f'out-{i}.wav').write_bytes(response)
    result.update(source=source,expected=expected,gap=round(gate['events'][1][1]-500-len(sig)/16))
    rows.append(result)
    print(i,result['text'],result['ms'][-1],flush=True)
(folder/'inputs.json').write_text(json.dumps(rows,indent=2),encoding='utf8')
import coach_score
