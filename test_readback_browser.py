"""Optional end-to-end ASR test with local course audio and a headless Edge profile.

Requires an already-prepared .venv and English model. Does not fetch anything.
The synthetic microphone plays into a MediaStream, never into the speakers.
"""
import argparse
from contextlib import contextmanager
from pathlib import Path
from queue import Queue, Empty
import re
import subprocess
import threading

from test_browser import fits, isolated, ROOT
from owned_model import attach


@contextmanager
def running():
    python = ROOT / ".venv/Scripts/python.exe"
    command = [str(python), "-I", "-B", "-X", "utf8", "-u", "preflight.py", "--serve", "--readback"]
    child = subprocess.Popen(command, cwd=ROOT, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                             stderr=subprocess.STDOUT, encoding="utf8", errors="replace",
                             creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    try:
        release = attach(child)
    except Exception:
        child.terminate()
        child.wait(timeout=5)
        raise
    ready = Queue()

    def listen():
        for line in child.stdout:
            if "Error:" in line:
                print("Local server:", line.strip()[:160], flush=True)
            if re.fullmatch("http://127[.]0[.]0[.]1:[0-9]{1,5}", line.strip()):
                ready.put(line.strip() + "/")
        ready.put(None)

    thread = threading.Thread(target=listen, daemon=True)
    thread.start()
    try:
        try:
            origin = ready.get(timeout=40)
        except Empty:
            raise AssertionError("Follow-up server was not ready within 40 s") from None
        assert origin, "Run Start.cmd --check --readback and verify the local ASR files."
        yield origin
        assert child.wait(timeout=12) == 0
    finally:
        release()
        if child.poll() is None:
            child.terminate()
            child.wait(timeout=10)
        thread.join(timeout=5)
        if not thread.is_alive():
            child.stdout.close()


def exercise(browser, origin, output):
    with isolated(browser, origin) as page:
        q = page.locator
        posts = []
        page.on("request", lambda request: posts.append(request.url[len(origin):])
                if request.method == "POST" else None)
        page.goto(origin)
        assert q("#checkClip").is_disabled() and q("#typed").count() == 0
        assert page.evaluate("localStorage.length") == 0
        page.evaluate("""async()=>{
            const context = new AudioContext();
            await Promise.race([context.resume(), new Promise((_,fail)=>setTimeout(()=>fail(Error("audio timeout")),5000))]);
            const file = await (await fetch('/audio/1.wav',{signal:AbortSignal.timeout(6000)})).arrayBuffer();
            const decoded = await context.decodeAudioData(file);
            navigator.mediaDevices.getUserMedia = async()=>{
                const source = context.createBufferSource();
                const target = context.createMediaStreamDestination();
                source.buffer = decoded;
                source.connect(target);
                window.testTrack = target.stream.getAudioTracks()[0];
                source.onended=()=>{setTimeout(()=>window.testEnd=true,200)};
                source.start(context.currentTime+.18);
                return target.stream;
            };
        }""")
        q("#next").click()
        q("#stop").click()
        q("#record").click()
        page.wait_for_function("!!window.testEnd", timeout=14000)
        q("#record").click()
        page.wait_for_function("!document.querySelector('#checkClip').disabled")
        assert page.evaluate("window.testTrack.readyState") == "ended"
        assert posts == [], posts
        q("#checkClip").click()
        page.wait_for_function("!!document.querySelector('#transcript').textContent", timeout=35000)
        original = q("#transcript").inner_text()
        assert "table by the window" in original.lower(), original
        assert posts == ["preview"], posts
        q("#readbackReview summary").click()
        fits(page)
        if output:
            output.mkdir(parents=True, exist_ok=True)
            page.screenshot(path=str(output / "readback.png"), full_page=True)
        q("#readbackReview textarea").fill("I would like a iced tea.")
        q("#readbackReview").get_by_text("按修正稿复查", exact=True).click()
        assert "an iced tea" in q("#readbackReview").inner_text()
        assert q("#transcript").inner_text() == original and posts == ["preview"]
        q("#clearReadback").click()
        assert q("#transcript").inner_text() == "" and q("#checkClip").is_enabled()
        assert q("#readbackReview textarea").count() == 0
        # Hold a deliberately late result in the browser while moving to a new line.
        page.evaluate("""()=>{
            const real = window.fetch;
            window.fetch = (url, options) => url === '/preview' ?
              new Promise(resolve=>{window.late = ()=>resolve(new Response(
                JSON.stringify({turn:Number(options.headers['X-Turn']),text:'OLD'})))})
              : real(url,options);
        }""")
        q("#checkClip").click()
        page.wait_for_function("!!window.late")
        q("#next").click()
        page.evaluate("async()=>{window.late();await new Promise(done=>requestAnimationFrame(done))}")
        q("#stop").click()
        assert q("#checkClip").is_disabled() and q("#transcript").inner_text() == ""
        q("#prev").click()
        q("#stop").click()
        assert q("#checkClip").is_enabled()
        q("#removeClips").click()
        assert q("#checkClip").is_disabled() and q("#mine").is_disabled()
        assert page.evaluate("localStorage.length") == 0
        page.on("dialog", lambda dialog: dialog.accept())
        q("#quitReadback").click()
        page.wait_for_function("document.querySelector('#quitReadback').textContent==='复核已退出'")
        assert posts == ["preview", "cancel", "quit"], posts
        print("PASS local Edge MediaRecorder, real CPU ASR, opt-in, editing, stale results, cleanup and quit")


def main():
    from playwright.sync_api import sync_playwright
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--screenshots", type=Path)
    args = parser.parse_args()
    with running() as origin, sync_playwright() as engine:
        browser = engine.chromium.launch(channel="msedge", headless=True, args=[
            "--mute-audio", "--disable-background-networking", "--disable-sync", "--no-first-run",
            "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required"])
        try:
            exercise(browser, origin, args.screenshots)
        finally:
            browser.close()
    print("PASS server stopped cleanly")


if __name__ == "__main__":
    main()
