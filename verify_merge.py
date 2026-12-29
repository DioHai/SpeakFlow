"""Exercise both Windows launch profiles using only bundled synthetic course audio."""
import subprocess, re, json, http.client, io, base64, wave, time
from urllib.parse import urlsplit
from faster_whisper.audio import decode_audio

def check(profile):
    p=subprocess.Popen(['cmd.exe','/d','/c','Start.cmd','--test',profile],
                       stdin=subprocess.DEVNULL,stdout=subprocess.PIPE,encoding='utf8',errors='replace')
    for line in p.stdout:
        if re.fullmatch(r'http://127\.0\.0\.1:\d+',line.strip()):
            url=line.strip()
            break
        print(line.strip(),flush=True)
    else: raise RuntimeError((profile,p.wait()))
    token=''
    def call(path,data=None,turn=1,size=0):
        c=http.client.HTTPConnection(urlsplit(url).netloc,timeout=90)
        try:
            c.request('GET' if data is None else 'POST',path,data,
                      {'Origin':url,'X-Session':token,'X-Turn':str(turn),'X-Scene':'2','X-Context-Bytes':str(size)})
            r=c.getresponse()
            body=r.read()
            assert r.status==200,(path,r.status,body[:140])
            return body
        finally:c.close()
    html=call('/')
    token=re.search(b'content="([a-f0-9]{40})"',html).group(1).decode()
    try:
        for page in (html,call('/hotel.html')):
            for file in re.findall(rb'<script src="([^"]+)"',page):
                assert call('/'+file.decode().lstrip('/'))
        for prefix,count in [('',40),('hotel/',15)]:
            for i in range(count):
                with wave.open(io.BytesIO(call('/audio/'+prefix+str(i)+'.wav'))) as wav:
                    assert wav.getnframes()>0
        pairs=[]
        for i,index in enumerate([17,19,13,35,37],1):
            x=decode_audio(io.BytesIO(call(f'/audio/{index}.wav')),sampling_rate=16000)
            pcm=(x.clip(-1,1)*32767).astype('<i2').tobytes()
            t=time.perf_counter()
            if profile=='--readback':
                if i==1:
                    subprocess.run(['node','test-readback.cjs',url],input=pcm,check=True,timeout=35)
                text=json.loads(call('/preview',pcm,i))['text']
                assert text
                print(i,text,round(time.perf_counter()-t,2),flush=True)
            else:
                ctx=json.dumps(dict(pairs=pairs)).encode()
                events=[json.loads(s) for s in call('/stream',ctx+pcm,i,len(ctx)).splitlines()]
                assert events[0]['type']=='text' and events[-1]['type']=='done' and len(events)>2
                for e in events[1:-1]:
                    with wave.open(io.BytesIO(base64.b64decode(e['audio']))) as f:
                        assert len(set(f.readframes(f.getnframes())))>50
                pairs.append([events[0]['text'],events[-1]['reply']])
                print(i,*pairs[-1],events[-1]['firstReady'],flush=True)
    finally:
        call('/quit',b'',20)
        assert p.wait(timeout=20)==0

if __name__=='__main__':
    import sys
    for mode in sys.argv[1:] or ['--readback','--vulkan']:
        check(mode)
