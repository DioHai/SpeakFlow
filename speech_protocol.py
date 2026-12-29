"""Private per-page sessions and incremental synthesis for SpeakFlow."""
import base64
import http.client
import json
import re
import secrets
import threading
import time
from dataclasses import dataclass, field


@dataclass
class Page:
    touched: float
    history: list = field(default_factory=list)
    active: dict = field(default_factory=dict)
    high: int = 0
    generation: int = 0

    def clear(self):
        self.generation += 1
        for event in self.active.values():
            event.set()
        self.active.clear()
        self.history.clear()


class Sessions:
    def __init__(self, clock=time.monotonic, ttl=7200, capacity=32):
        self.clock, self.ttl, self.capacity = clock, ttl, capacity
        self.pages = {}
        self.guard = threading.Lock()

    def expire(self):
        for key, page in list(self.pages.items()):
            if self.clock() - page.touched >= self.ttl:
                self.pages.pop(key).clear()

    def open(self):
        with self.guard:
            self.expire()
            if len(self.pages) >= self.capacity:
                oldest = min(self.pages, key=lambda k: self.pages[k].touched)
                self.pages.pop(oldest).clear()
            token = secrets.token_hex(20)
            self.pages[token] = Page(self.clock())
            return token

    def find(self, token):
        with self.guard:
            self.expire()
            page = self.pages.get(token)
            if page:
                page.touched = self.clock()
            return page

    def reserve_review(self, page, number, generation, cancel):
        with self.guard:
            if (number <= page.high or generation != page.generation or page.active
                    or cancel.is_set() or not any(p is page for p in self.pages.values())):
                return False
            page.active = {number: cancel}
            page.high = number
            return True

    def start(self, page, number):
        with self.guard:
            if number <= page.high or not any(p is page for p in self.pages.values()):
                return None
            for event in page.active.values():
                event.set()
            event = threading.Event()
            page.active = {number: event}
            page.high = number
            return event

    def cancel(self, page, number):
        with self.guard:
            event = page.active.pop(number, None)
            if event is not None:
                event.set()
            page.high = max(number, page.high)
            return event is not None

    def finish(self, page, number):
        with self.guard:
            page.active.pop(number, None)

    def reset(self, page, through):
        with self.guard:
            if through < page.high:
                return
            page.clear()
            page.high = through


def decode_input(body, context_bytes):
    if not 0 < context_bytes <= min(65536, len(body)):
        raise ValueError("会话数据长度无效")
    try:
        envelope = json.loads(body[:context_bytes].decode("utf-8"))
    except (ValueError, RecursionError):
        raise ValueError("会话数据格式无效") from None
    if not isinstance(envelope, dict):
        raise ValueError("会话数据格式无效")
    pairs, typed = envelope.get("pairs"), envelope.get("text", "")
    if not isinstance(pairs, list) or len(pairs) > 10:
        raise ValueError("上下文过长")
    history = []
    for pair in pairs:
        if not (isinstance(pair, list) and len(pair) == 2 and
                all(isinstance(v, str) and 0 < len(v.strip()) <= 1024 for v in pair)):
            raise ValueError("对话记录格式无效")
        history += [{"role": role, "content": value}
                    for role, value in zip(("user", "assistant"), pair)]
    pcm = body[context_bytes:]
    if not isinstance(typed, str) or len(typed) > 512 or bool(typed.strip()) == bool(pcm):
        raise ValueError("请提交一段语音或一句文字")
    return history, typed.strip(), pcm


def deltas(lines):
    """HTTPResponse iterates complete SSE lines. Ignore any reasoning fields."""
    for raw in lines:
        if not raw.startswith(b"data:"):
            continue
        data = raw[5:].strip()
        if data == b"[DONE]":
            return
        if not data:
            continue
        message = json.loads(data)
        if "error" in message:
            raise RuntimeError("模型生成中断")
        for choice in message.get("choices", []):
            text = choice.get("delta", {}).get("content")
            if text:
                yield text
    raise RuntimeError("模型回复不完整")


def sentences(tokens):
    """Delay ambiguous dots until the next token, including prices and times."""
    buf = ""
    thinking = False
    for token in tokens:
        buf += token
        while True:
            if thinking:
                end = buf.find("</think>")
                if end < 0:
                    buf = buf[-7:]
                    break
                buf, thinking = buf[end + 8:], False
            start = buf.find("<think>")
            if start < 0:
                break
            prefix = buf[:start]
            if prefix.strip():
                yield prefix.strip()
            buf, thinking = buf[start + 7:], True
        if thinking:
            continue
        offset = 0
        for match in re.finditer(r"""[.!?]+["'”’)]*(?=\s+\S)""", buf):
            phrase = buf[offset:match.end()].strip()
            if re.search(r"(?i)(?:\b(?:mr|mrs|ms|dr|prof|st|vs|etc)|\b[a-z](?:\.[a-z])+|\b[a-z])\.$", phrase):
                continue
            if phrase:
                yield phrase
            offset = match.end()
        buf = buf[offset:]
    if thinking or "<think" in buf:
        raise RuntimeError("未收到完整答复")
    if buf.strip():
        yield buf.strip()


def local_tokens(port, key, messages, cancelled):
    connection = http.client.HTTPConnection("127.0.0.1", port, timeout=30)
    try:
        payload = dict(messages=messages, temperature=0, max_tokens=88, stream=True,
                       chat_template_kwargs={"enable_thinking": False})
        connection.request("POST", "/v1/chat/completions", json.dumps(payload),
                           {"Content-Type": "application/json", "Authorization": "Bearer " + key})
        with connection.getresponse() as response:
            if response.status != 200:
                raise RuntimeError("模型服务异常")
            for piece in deltas(response):
                if cancelled.is_set():
                    return
                yield piece
    finally:
        connection.close()


def generate(text, pieces, synthesize, cancelled, started, recognized, clock=time.perf_counter):
    yield {"type": "text", "text": text}
    reply = []
    first = None
    synthesis = 0
    first_token = None

    def measured():
        nonlocal first_token
        for piece in pieces:
            if first_token is None and piece.strip():
                first_token = round(max(0, clock() - recognized) * 1000)
            yield piece

    for phrase in sentences(measured()):
        if cancelled.is_set():
            return
        before = clock()
        wav = synthesize(phrase)
        ready = clock()
        if cancelled.is_set():
            return
        if first is None:
            first = round((ready - started) * 1000)
        synthesis += ready - before
        reply.append(phrase)
        yield {"type": "audio", "text": phrase, "audio": base64.b64encode(wav).decode("ascii")}
    if cancelled.is_set():
        return
    if not reply:
        raise RuntimeError("回答为空")
    end = clock()
    yield {"type": "done", "reply": " ".join(reply), "firstReady": first,
           "firstTokenMs": first_token,
           "ms": [round(seconds * 1000) for seconds in
                  (recognized - started, max(0, end - recognized - synthesis), synthesis, end - started)]}
