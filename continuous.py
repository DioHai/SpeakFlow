import subprocess,sys,json,base64,time,http.client,re,io,wave
from pathlib import Path
import numpy as np
from faster_whisper.audio import decode_audio
from urllib.parse import urlsplit
def gate(data):
    return json.loads(subprocess.check_output(['node','gate-test.cjs'],input=data.astype('<f4').tobytes()))
def load(b):
    return decode_audio(io.BytesIO(b),sampling_rate=16000)
out=Path('samples/live')
out.mkdir(exist_ok=True, parents=True)
p=subprocess.Popen(['cmd.exe','/d','/c','Start.cmd','--test'],stdout=subprocess.PIPE,text=True,encoding='utf-8',stdin=subprocess.DEVNULL)
try:
    for ln in p.stdout:
        print(ln.strip(),flush=True)
        if ln.startswith('http://127.0.0.1:'):
            origin=ln.strip()
            break
    token=''
    def call(path,body=None,scene=2):
        conn=http.client.HTTPConnection(urlsplit(origin).netloc,timeout=90)
        conn.request('GET' if body is None else 'POST',path,body,{'Origin':origin,'X-Session':token,'X-Scene':str(scene)})
        r=conn.getresponse()
        b=r.read()
        conn.close()
        assert r.status==200,(r.status,b[:80])
        return b
    html=call('/')
    assert b'/live.js' in html and b'course.js' in html and b'connect-src' not in html
    token=re.search(b'content="([a-f0-9]{40})"',html).group(1).decode()
    for f in ['app.js','course.js','live.js','vad.js','capture.js']:
        subprocess.run(['node','--check'],input=call('/'+f),check=True)
    course=call('/course.js').decode().split(chr(96))[1].splitlines()
    ai=load(call('/welcome'))
    rows=[]
    for i in (17,19,13,35,37):
        x=load(call('/audio/%d.wav'%i))
        idx=np.flatnonzero(abs(x)>.015)
        x=x[idx[0]:idx[-1]+1]
        speech=np.r_[np.zeros(8000),x,np.zeros(19200)]
        echo=np.zeros_like(speech)
        n=min(len(ai),len(echo),12000)
        echo[:n]=ai[:n]*.025
        assert not gate(echo)['events']
        result=gate(speech+echo)
        assert len(result['audio'])==1,result['events']
        interrupt,end=result['events'][0][1]-500,round(result['events'][1][1]-500-len(x)/16)
        pcm=base64.b64decode(result['audio'][0])
        start=time.perf_counter()
        row=json.loads(call('/turn',pcm))
        elapsed=round(1000*(time.perf_counter()-start))
        wav=base64.b64decode(row.pop('audio'))
        ai=load(wav)
        assert len(ai)>8000 and ai.std()>.004
        (out/f'{i}.wav').write_bytes(wav)
        norm=lambda s:re.findall('[a-z]+',s.lower())
        row.update(sentence=i,match=norm(row['text'])==norm(course[i].split('|')[0]),interrupt_ms=interrupt,silence_ms=end,http_ms=elapsed,total_ms=end+elapsed)
        rows.append(row)
        print(row,flush=True)
    call('/reset',b'')
    multi=gate(np.r_[speech,speech])
    assert len(multi['audio'])==2
    (out/'metrics.json').write_text(json.dumps(rows,indent=2),encoding='utf8')
finally:
    if p.poll() is None:
        try:call('/quit',b'')
        finally:p.wait(timeout=20)
    assert p.returncode==0
