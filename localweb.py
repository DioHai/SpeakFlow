import base64,json,os,sys,threading,subprocess,re,time
from speech_protocol import Sessions,decode_input
from post_review import WorkQueue, ReviewSignal, clean, validate
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
import numpy as np

def create_server(turn,say,greeting,recognize,speak_stream,port=18765,reviewer=None,*,readback=False):
    sessions=Sessions()
    queue=WorkQueue()
    welcome=None if readback else say(greeting)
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
                token=sessions.open()
                page=Path("index.html").read_text(encoding="utf8")
                page=page.replace(next(l for l in page.splitlines() if 'http-equiv=' in l),'<meta name="session" content="'+token+'">')
                scripts = [] if readback else ["vad.js","conversation.js"]
                if Path("coach.js").is_file():scripts.append("coach.js")
                scripts.append("readback.js" if readback else "live.js")
                tags = ''.join(f'<script src="/{file}"></script>' for file in scripts)
                page=page.replace('</html>',tags+'</html>')
                return self.send("text/html; charset=utf-8",page.encode())
            if self.path=="/hotel.html":
                if not Path("hotel.html").is_file():return self.send_error(404)
                return self.send("text/html; charset=utf-8",Path("hotel.html").read_bytes())
            if (self.path in ("/course.js","/study.js","/catalog.js","/restaurant.js","/app.js",
                               "/coach.js","/hotel-course.js","/hotel.js")
                    or readback and self.path=="/readback.js"
                    or not readback and self.path in ("/live.js","/vad.js","/capture.js","/conversation.js")):
                if not Path(self.path[1:]).is_file():return self.send_error(404)
                return self.send("text/javascript; charset=utf-8",Path(self.path[1:]).read_bytes())
            if (self.path in {f"/audio/{i}.wav" for i in range(40)} or
                    self.path in {f"/audio/hotel/{i}.wav" for i in range(15)}):
                if not Path(self.path[1:]).is_file():return self.send_error(404)
                return self.send("audio/wav",Path(self.path[1:]).read_bytes())
            if not readback and self.path=="/talk.js":return self.send("text/javascript; charset=utf-8",Path("talk.js").read_bytes())
            if not readback and self.path=="/welcome":return self.send("audio/wav",welcome)
            self.send_error(404)
        def respond(self, data, code=200):
            self.send("application/json",json.dumps(data).encode(),code)

        def pcm(self, data):
            if not 8000 <= len(data) <= 960000 or len(data)%2:
                raise ValueError("请录制 1 到 30 秒的英语")
            pcm=np.frombuffer(data,dtype="<i2").astype(np.float32)/32768
            if np.max(np.abs(pcm))<.008:
                raise ValueError("音量太低，请再说一次")
            return pcm

        def review_sentence(self,page,number,generation):
            if reviewer is None:
                return self.respond({"error":"当前环境未启用本机点评"},503)
            try:
                size = int(self.headers.get("Content-Length",0))
                if not number or not 0 < size <= 4096:
                    raise ValueError()
                self.connection.settimeout(10)
                raw = self.rfile.read(size)
                if len(raw) != size:
                    raise ValueError()
                body = json.loads(raw.decode("utf8"))
                if not isinstance(body,dict) or set(body) != {"text"}:
                    raise ValueError()
                text = clean(body["text"])
            except (OSError,ValueError,RecursionError):
                return self.respond({"error":"请确认一条有效的英文句子"},400)
            cancel = ReviewSignal()
            result,code = {"error":"正在对话，请结束后再试"},409
            with queue.optional(cancel) as granted:
                if granted and sessions.reserve_review(page,number,generation,cancel):
                    try:
                        if not cancel.is_set():
                            review = validate(reviewer(text,cancel),text)
                            if not cancel.is_set():
                                result,code = {"turn":number,"review":review},200
                    except Exception:
                        result,code = {"error":"本次未取得可核对的点评，保留原有提示"},422
                    finally:
                        sessions.finish(page,number)
            if cancel.is_set():
                return self.respond({"error":"点评已中止"},409)
            return self.respond(result,code)

        def do_POST(self):
            if self.headers.get("Host")!=host or self.headers.get("Origin")!=origin:
                return self.send_error(403)
            page = sessions.find(self.headers.get("X-Session"))
            if page is None:
                return self.respond({"error":"页面已过期，请刷新后重试"},403)
            if self.path=="/diagnostics":
                from preflight import local_summary
                return self.respond(local_summary())
            with sessions.guard:
                generation = page.generation
            if self.path=="/quit":
                self.send("text/plain",b"bye")
                threading.Thread(target=server.shutdown).start()
                return
            raw_id = self.headers.get("X-Turn", "0")
            if not re.fullmatch(r"[0-9]{1,12}",raw_id):
                return self.respond({"error":"轮次无效"},400)
            number = int(raw_id)
            if self.path=="/reset":
                sessions.reset(page,number or page.high)
                return self.respond({"reset":True})
            if self.path=="/cancel" and number:
                return self.respond({"turn":number,"cancelled":sessions.cancel(page,number)})
            if readback and self.path!="/preview":
                return self.respond({"error":"跟读复核仅支持本机识别"},404)
            if self.path=="/review":
                return self.review_sentence(page,number,generation)
            if self.path not in ("/turn","/stream","/preview"):
                return self.send_error(404)
            if self.path!="/turn" and not number:
                return self.respond({"error":"缺少轮次编号"},400)
            scene = self.headers.get("X-Scene")
            if scene is not None and scene not in ("0","1","2","3","4"):
                return self.respond({"error":"场景无效"},400)
            scene = int(scene) if scene is not None else None
            try:
                n = int(self.headers.get("Content-Length","0"))
                if not 0<n<=1025536:
                    raise ValueError("请发送 30 秒以内的录音或一句文字")
                self.connection.settimeout(15)
                body = self.rfile.read(n)
                if len(body)!=n:
                    raise ValueError("未收到完整录音")
                history,typed = [],""
                if self.path=="/stream":
                    length = int(self.headers.get("X-Context-Bytes","0"))
                    history,typed,body = decode_input(body,length)
                pcm = None if typed else self.pcm(body)
            except (ValueError,TimeoutError):
                return self.respond({"error":"输入无效、声音过小或未传完，请重试"},400)

            legacy = self.path=="/turn"
            cancel = threading.Event() if legacy else sessions.start(page,number)
            if cancel is None:
                return self.respond({"error":"本轮已取消"},409)
            streaming = False
            def write(event):
                self.wfile.write(json.dumps(dict(event,turn=number)).encode()+b"\n")
                self.wfile.flush()
            try:
                queued = time.perf_counter()
                with queue.foreground():
                    if cancel.is_set():
                        return self.respond({"error":"本轮已取消"},409)
                    started = time.perf_counter()
                    if legacy:
                        with sessions.guard:
                            valid = generation == page.generation
                            revision = page.high
                            previous = list(page.history)
                        if not valid:
                            return self.respond({"error":"会话已重置"},409)
                        result,wav = turn(pcm,previous,scene)
                        with sessions.guard:
                            keep = revision == page.high and generation == page.generation
                            if keep:
                                page.history[:]=previous[-20:]
                        if not keep:
                            return self.respond({"error":"会话已重置"},409)
                        result["audio"]=base64.b64encode(wav).decode()
                        return self.respond(result)
                    text = typed or recognize(pcm)
                    if cancel.is_set():
                        return self.respond({"error":"本轮已取消"},409)
                    if self.path=="/preview":
                        return self.respond({"text":text,"turn":number})
                    self.send_response(200)
                    self.send_header("Content-Type","application/x-ndjson; charset=utf-8")
                    self.send_header("Cache-Control","no-store")
                    self.send_header("Connection","close")
                    self.end_headers()
                    streaming = True
                    for event in speak_stream(text,history,scene,cancel,started):
                        if cancel.is_set():
                            break
                        if event["type"]=="done":
                            event["queueMs"]=round((started-queued)*1000)
                        write(event)
            except (BrokenPipeError,ConnectionResetError):
                cancel.set()
            except Exception as exc:
                retryable = isinstance(exc,ValueError) and not streaming
                message = "没有听清，请重试" if retryable else "本地处理未完成，请重试或重启"
                if streaming:
                    try: write({"type":"error","error":message})
                    except OSError: pass
                else:
                    self.respond({"error":message},400 if retryable else 500)
            finally:
                if not legacy:
                    sessions.finish(page,number)
    class Server(ThreadingHTTPServer):
        # Pages request a burst of local scripts while the previous page is
        # still cancelling a turn. Keep these connections in a bounded queue.
        request_queue_size = 32
        def service_actions(self):
            with sessions.guard:
                sessions.expire()
    try: server=Server(("127.0.0.1",port),Handler)
    except OSError:
        if not port:raise
        server=Server(("127.0.0.1",0),Handler)
    host="127.0.0.1:"+str(server.server_port)
    origin="http://"+host
    return server

def serve(turn,say,greeting,recognize,speak_stream,reviewer=None,*,readback=False):
    with create_server(turn,say,greeting,recognize,speak_stream,reviewer=reviewer,readback=readback) as httpd:
        origin="http://127.0.0.1:"+str(httpd.server_port)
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

