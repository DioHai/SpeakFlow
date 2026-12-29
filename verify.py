import sys,subprocess,re,http.client,json,base64,io,wave,time
from pathlib import Path
from faster_whisper.audio import decode_audio
from urllib.parse import urlsplit
p=subprocess.Popen([sys.executable,"-X","utf8","-u","dialog.py"],stdout=subprocess.PIPE,text=True,encoding="utf-8")
try:
    for line in p.stdout:
        print(line.strip(),flush=True)
        if line.startswith('http://127.0.0.1:'):
            origin=line.strip()
            break
    def call(path,body=None,code=200):
        c=http.client.HTTPConnection(urlsplit(origin).netloc,timeout=90)
        c.request("GET" if body is None else "POST",path,body,{"Origin":origin,"X-Session":token})
        r=c.getresponse()
        data=r.read()
        c.close()
        assert r.status==code,(r.status,data[:100])
        return data
    token=""
    call('/turn',b'',403)
    token=re.search(b'content="([a-f0-9]{40})"',call('/')).group(1).decode()
    assert b'MediaRecorder' in call('/talk.js')
    call('/turn',bytes(32000),400)
    folder=Path("samples")
    folder.mkdir(exist_ok=True)
    (folder/"welcome.wav").write_bytes(call('/welcome'))
    rows=[]
    script=Path("course.js").read_text(encoding='utf8').split(chr(96))[1].splitlines()
    for i in (17,19,13,35,37):
        source=f"audio/{i}.wav"
        pcm=(decode_audio(source).clip(-1,1)*32767).astype('<i2').tobytes()
        start=time.perf_counter()
        row=json.loads(call('/turn',pcm))
        row['http_ms']=round((time.perf_counter()-start)*1000)
        wav=base64.b64decode(row.pop('audio'))
        with wave.open(io.BytesIO(wav)) as f:
            assert f.getnframes()>f.getframerate() and len(set(f.readframes(f.getnframes())))>100
        row.update(input=source,output=f'reply-{i}.wav',expected=script[i].split('|')[0])
        norm=lambda s:re.findall('[a-z]+',s.lower())
        row["match"]=norm(row['expected'])==norm(row['text'])
        print(row['match'],row['text'],row['reply'],row['ms'],row['http_ms'],flush=True)
        (folder/row["output"]).write_bytes(wav)
        rows.append(row)
    (folder/"results.json").write_text(json.dumps(rows,indent=2),encoding="utf8")
    call('/reset',b'')
finally:
    if p.poll() is None:
        try:call('/quit',b'')
        finally:p.wait(timeout=15)
    assert p.returncode==0

