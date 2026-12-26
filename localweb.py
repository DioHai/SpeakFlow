import base64,json,os,sys,secrets,threading,subprocess
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
import numpy as np

def serve(turn,say,greeting):
    history=[]
    lock=threading.Lock()
    token=secrets.token_hex(20)
    welcome=say(greeting)
    class Handler(BaseHTTPRequestHandler):
        def log_message(self,*args):pass
        def send(self,kind,data,status=200):
            self.send_response(status)
            self.send_header("Content-Type",kind)
            self.send_header("Content-Length",str(len(data)))
            self.send_header("Cache-Control","no-store")
            self.send_header("Content-Security-Policy","default-src 'none'; style-src 'unsafe-inline'; script-src 'self'; worker-src 'self'; media-src 'self' blob: data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'")
            self.send_header("Referrer-Policy","no-referrer")
            self.end_headers()
            self.wfile.write(data)
        def do_GET(self):
            if self.headers.get("Host")!=host:return self.send_error(403)
            if self.path=="/":
                page=Path("index.html").read_text(encoding="utf8")
                page=page.replace(next(l for l in page.splitlines() if 'http-equiv=' in l),'<meta name="session" content="'+token+'">')
                page=page.replace('</html>','<script src="/vad.js"></script><script src="/live.js"></script></html>')
                return self.send("text/html; charset=utf-8",page.encode())
            if self.path in ("/course.js","/app.js","/live.js","/vad.js","/capture.js"):
                return self.send("text/javascript; charset=utf-8",Path(self.path[1:]).read_bytes())
            if self.path in {f"/audio/{i}.wav" for i in range(40)}:
                return self.send("audio/wav",Path(self.path[1:]).read_bytes())
            if self.path=="/talk.js":return self.send("text/javascript; charset=utf-8",Path("talk.js").read_bytes())
            if self.path=="/welcome":return self.send("audio/wav",welcome)
            self.send_error(404)
        def do_POST(self):
            if self.headers.get("Host")!=host or self.headers.get("Origin")!=origin or self.headers.get("X-Session")!=token:return self.send_error(403)
            with lock:
                if self.path=="/quit":
                    self.send("text/plain",b"bye")
                    threading.Thread(target=httpd.shutdown).start()
                    return
                if self.path=="/reset":
                    history.clear()
                    return self.send("text/plain",b"ok")
                if self.path!="/turn":return self.send_error(404)
                try:
                    n=int(self.headers.get("Content-Length",0))
                    if not 8000<=n<=1024000 or n%2:raise ValueError("请录制 1 到 30 秒的英语")
                    pcm=np.frombuffer(self.rfile.read(n),dtype="<i2").astype(np.float32)/32768
                    if np.max(np.abs(pcm))<.008:raise ValueError("音量太低，请再说一次")
                    scene=self.headers.get("X-Scene")
                    if scene is not None and scene not in "01234":raise ValueError("场景无效")
                    result,wav=turn(pcm,history,None if scene is None else int(scene))
                    del history[:-20]
                    result["audio"]=base64.b64encode(wav).decode()
                    self.send("application/json",json.dumps(result).encode())
                except Exception as ex:
                    self.send("application/json",json.dumps({"error":str(ex) if isinstance(ex,ValueError) else "本地处理失败，请重试或重启"}).encode(),400)
    try: server=ThreadingHTTPServer(("127.0.0.1",18765),Handler)
    except OSError:server=ThreadingHTTPServer(("127.0.0.1",0),Handler)
    with server as httpd:
        host="127.0.0.1:"+str(httpd.server_port)
        origin="http://"+host
        print(origin,flush=True)
        if "--open" in sys.argv:
            print("Open this address in Edge or Chrome if needed: "+origin,flush=True)
            for folder,exe in [("ProgramFiles(x86)","Microsoft/Edge/Application/msedge.exe"),("ProgramFiles","Google/Chrome/Application/chrome.exe")]:
                path=Path(os.environ.get(folder,""))/exe
                if path.is_file():
                    try:
                        subprocess.Popen([str(path),origin])
                        break
                    except OSError:continue
            else:
                try:os.startfile(origin)
                except OSError:print("Please open the address above manually.")
        try:httpd.serve_forever()
        except KeyboardInterrupt:pass

