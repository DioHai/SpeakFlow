import base64,json,subprocess,re,time,http.client,io,wave
from statistics import mean
from pathlib import Path
import numpy as np
from faster_whisper.audio import decode_audio
from urllib.parse import urlsplit
import sys
adaptive='--adaptive' in sys.argv
folder=Path("samples/endpoint" if adaptive else "samples/stream")
plans={}
folder.mkdir(parents=True,exist_ok=True)
samples=[]
script=Path("course.js").read_text(encoding="utf8").split(chr(96))[1].splitlines()
norm=lambda x:re.findall("[a-z]+",x.lower())
for i in [17,19,13,35,37]:
    x=decode_audio(f"audio/{i}.wav",sampling_rate=16000)
    idx=np.flatnonzero(abs(x)>.015)
    x=x[idx[0]:idx[-1]+1]
    signal=np.r_[np.zeros(8000),x,np.zeros(25000)].astype('<f4')
    if adaptive:
        trace=json.loads(subprocess.check_output(["node","gate-test.cjs","--adaptive"],input=signal.tobytes()))
        assert len(trace['audio'])==1 and trace['probes']
        plans[i]=(trace['probes'],trace['events'][-1][1],500+len(x)/16)
    gate=json.loads(subprocess.check_output(["node","gate-test.cjs"],input=signal.tobytes()))
    assert len(gate["audio"])==1
    samples.append((i,base64.b64decode(gate["audio"][0]),round(gate["events"][1][1]-500-len(x)/16)))
p=subprocess.Popen(['cmd.exe','/d','/c','Start.cmd','--test'],stdout=subprocess.PIPE,text=True,stdin=subprocess.DEVNULL)
token=''
try:
    for line in p.stdout:
        if line.startswith("http://127.0.0.1:"):
            origin=line.strip();break
    sequence=0
    def call(path,body=None,beam=1,provisional=False):
        global sequence
        sequence+=1
        c=http.client.HTTPConnection(urlsplit(origin).netloc,timeout=90)
        c.request('GET' if body is None else 'POST',path,body,{'Origin':origin,'X-Session':token,'X-Scene':'2','X-Context-Bytes':str(len(ctx)),'X-Turn':str(sequence)})
        if provisional:return c
        res=c.getresponse()
        assert res.status==200
        return res
    ctx=b'[]'
    token=re.search(b'content="([a-f0-9]{40})"',call('/').read()).group(1).decode()
    rows=[]
    history=[]
    for n,(i,audio,gap) in enumerate(samples*2):
        if n==len(samples):history=[]
        ctx=json.dumps({'pairs':history}).encode()
        variants=['fixed','adaptive'] if adaptive else ['old','stream3']
        for mode in variants[::(-1 if n%2 else 1)]:
            send_at=confirmed=gap
            payload=audio
            if mode=='adaptive':
                probes,end,tail=plans[i]
                zero=time.perf_counter()-probes[0]['start']/1000
                def until(t):time.sleep(max(0,zero+t/1000-time.perf_counter()))
                for probe in probes[:-1]:
                    until(probe['start'])
                    connection=call('/stream',ctx+base64.b64decode(probe['pcm']),3,True)
                    until(probe['cancel'])
                    connection.close()
                until(probes[-1]['start'])
                payload=base64.b64decode(probes[-1]['pcm'])
                send_at=round(probes[-1]['start']-tail)
                confirmed=round(end-tail)
            start=time.perf_counter()
            elapsed=lambda:round((time.perf_counter()-start)*1000)
            res=call('/turn' if mode=='old' else '/stream',ctx+payload,3)
            chunks=[]
            if mode=='old':
                r=json.loads(res.read())
                chunks.append((elapsed(),r['audio']))
                text,reply,asr=r['text'],r['reply'],r['ms'][0]
                history.append([text,reply])
            else:
                done=False
                for line in res:
                    event=json.loads(line)
                    assert 'error' not in event,event
                    event['kind']=event['type']
                    if event['kind']=='text':text,asr=event['text'],elapsed()
                    if event['kind']=='audio':chunks.append((elapsed(),event['audio']))
                    if event['kind']=='done':reply=event['reply'];done=True
                assert done
            total=elapsed()
            durations=[]
            for k,(ms,data) in enumerate(chunks):
                wav=base64.b64decode(data)
                with wave.open(io.BytesIO(wav)) as f:
                    durations.append(round(1000*f.getnframes()/f.getframerate()))
                    assert len(set(f.readframes(f.getnframes())))>50
                (folder/f'{n}-{i}-{mode}-{k}.wav').write_bytes(wav)
            row=dict(i=i,mode=mode,asr=asr,first=chunks[0][0],total=total,gap=gap,text=text,match=norm(text)==norm(script[i].split('|')[0]),reply=reply,arrival=[t for t,_ in chunks],duration=durations)
            print(i,mode,asr,row['first'],total,len(chunks),row['match'],flush=True)
            if adaptive:
                row.update(send_at=send_at,confirmed=confirmed,ready=max(confirmed,send_at+row['first']),complete=max(confirmed,send_at+total),withdrawn=len(plans[i][0])-1 if mode=='adaptive' else 0)
                if mode=='fixed':history.append([text,reply])
            rows.append(row)
    (folder/'metrics.json').write_text(json.dumps(rows,indent=2),encoding='utf8')
    for mode in variants:
        group=[r for r in rows if r['mode']==mode]
        if adaptive:print(mode,*[mean(r[k] for r in group) for k in ('send_at','confirmed','ready','complete')])
        print(mode,*[mean(r[k] for r in group) for k in ('asr','first','total','gap')])
finally:
    if p.poll() is None:
        try:call('/quit',b'').read()
        finally:p.wait(timeout=20)
