"""Headless smoke tests. Run in the project directory with Python + Playwright.
No model, external site, personal browser profile, microphone or audible output.
"""
import base64
from contextlib import contextmanager
import io
import os
from pathlib import Path
import sys
import threading
import wave

ROOT = Path(__file__).resolve().parent


def sample_audio():
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as f:
        f.setparams((1, 2, 16000, 0, "NONE", "none"))
        f.writeframes(b"\0\0" * 800)
    return buffer.getvalue()


@contextmanager
def loopback():
    from localweb import create_server

    audio = sample_audio()
    def reply(text, history, scene, cancel, start):
        yield dict(type="text", text=text)
        yield dict(type="audio", text="Welcome!", audio=base64.b64encode(audio).decode())
        yield dict(type="done", reply="Welcome!", firstReady=5, ms=[1, 2, 3, 6], count=len(history))

    def review(text, cancel):
        return dict(kind="acceptable", evidence=text, explanation="本机练习示例。",
                    rewrite=text, practice=["A tea, please.", "Two coffees, please."])

    with create_server(None, lambda _: audio, "Hi", lambda _: "Hello", reply, 0, review) as httpd:
        worker = threading.Thread(target=httpd.serve_forever, kwargs={"poll_interval": .05}, daemon=True)
        worker.start()
        try:
            yield "http://127.0.0.1:" + str(httpd.server_port) + "/"
        finally:
            httpd.shutdown()
            worker.join(timeout=3)
            assert not worker.is_alive()


@contextmanager
def isolated(browser, origin):
    context = browser.new_context(locale="zh-CN", service_workers="block",
                                  permissions=[], viewport={"width": 1180, "height": 850})
    errors = []
    def intercept(route):
        if route.request.url.startswith(origin):
            return route.continue_()
        errors.append("Unexpected external request")
        return route.abort()
    context.route("**/*", intercept)
    page = context.new_page()
    page.set_default_timeout(5000)
    # No native media request can escape the denied-permission exercise.
    page.add_init_script("""
    Object.defineProperty(navigator, 'mediaDevices', {value: {
      enumerateDevices: async () => [],
      getUserMedia: async () => {throw new DOMException('Test only', 'NotAllowedError')},
      addEventListener() {}
    }});
    """)
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.on("console", lambda msg: errors.append(msg.text[:165]) if msg.type == "error" else None)
    try:
        yield page
        assert not errors, errors
    except Exception:
        if errors:
            print("Page errors", errors[:6])
        raise
    finally:
        context.close()


def fits(page):
    for width in (320, 375, 768, 1180):
        page.set_viewport_size({"width": width, "height": 850})
        actual = page.evaluate("document.documentElement.scrollWidth")
        assert actual <= width + 1, (width, actual, page.evaluate("""
        Array.from(document.querySelectorAll('body *'))
        .filter(x=>x.getBoundingClientRect().right > innerWidth+2)
        .slice(0,8).map(e=>[e.tagName,e.id,e.textContent.slice(0,18)])"""))


def course(browser, screenshots):
    with isolated(browser, ROOT.as_uri() + "/") as page:
        page.goto((ROOT / "index.html").as_uri())
        q = page.locator
        assert q("#en").inner_text() == "Good evening! Table for two?"
        assert q("#tabs button").count() == 5
        assert q("#shortcuts button").count() == 3
        assert q("#list button").count() == 8
        assert page.evaluate("localStorage.length") == 0
        page.keyboard.press("ArrowRight")
        assert q("#role").inner_text().endswith("2 / 40")
        page.keyboard.press("Escape")
        q("#tabs button").nth(2).focus()
        page.keyboard.press("Enter")
        assert q("#tabs button:focus").get_attribute("aria-current") == "true"
        q("#list button").nth(2).click()
        assert q("#list button:focus").get_attribute("aria-current") == "true"
        q("#stop").click()
        q("#mode").select_option(index=2)
        assert q("#en").get_attribute("lang") == "zh-CN"
        assert q("#cn").inner_text() == ""
        q("#mode").select_option(index=0)
        initial = q("#en").evaluate("e=>parseFloat(getComputedStyle(e).fontSize)")
        q("#captionSize").select_option("extra")
        assert q("#en").evaluate("e=>parseFloat(getComputedStyle(e).fontSize)") > initial*1.4
        q("#contrast").click()
        assert q("#contrast").get_attribute("aria-pressed") == "true"
        q("#record").click()
        page.wait_for_function("document.querySelector('#msg').textContent.includes('无法录音')")
        assert q("#play").is_enabled()
        for button in q("#shortcuts button").all():
            button.click()
            assert q("details[open]>summary:focus").count() == 1
        q("details.practice").evaluate_all("els=>els.forEach(e=>e.open=true)")
        fits(page)
        print("PASS course navigation, focus, hidden captions, denied recording and 4 widths")
        if screenshots:
            q("#reset").click()
            page.evaluate("window.scrollTo(0,0)")
            page.set_viewport_size({"width": 375, "height": 905})
            page.screenshot(path=screenshots/"course-mobile.png")
            q("#contrast").click()
            q("#captionSize").select_option("normal")
            page.set_viewport_size({"width": 1180, "height": 930})
            page.reload()
            page.evaluate("window.scrollTo(0,0)")
            page.screenshot(path=screenshots/"course.png")


def second_lesson(browser, origin, screenshots=None):
    from playwright.sync_api import expect
    base = origin or ROOT.as_uri() + "/"
    with isolated(browser, base) as page:
        q = page.locator
        page.goto(origin or (ROOT / "index.html").as_uri())
        page.get_by_role("button", name="课程检索").click()
        menu = q('select[aria-label="选择预览课程"]')
        targets = q('[aria-label="课程检索结果"] button')
        menu.select_option("hotel")
        expected = targets.nth(1).inner_text().splitlines()[1]
        targets.nth(1).click()
        page.wait_for_url("**/hotel.html#at=*")
        expect(q("#en")).to_have_text(expected)
        assert q("#scenes button").count()==3
        assert q("#history").count()==0
        assert q('meta[name="session"]').count()==0
        q("#write").click()
        assert expected not in q("#en").inner_text()
        q("#draft").fill("A practice line")
        q("#dictation button[type=submit]").click()
        expect(q("#feedback")).to_contain_text("差异")
        q("#retry").click()
        expect(q("#draft")).to_have_value("")
        q("#draft").fill(expected)
        q("#dictation button[type=submit]").click()
        expect(q("#feedback")).to_contain_text("文字核对一致")
        q("#write").click()
        page.evaluate("document.querySelectorAll('details').forEach(e=>e.open=true)")
        fits(page)
        assert page.evaluate("localStorage.length")==0
        if screenshots:
            page.evaluate("document.querySelectorAll('details').forEach(e=>e.open=false);window.scrollTo(0,0)")
            page.screenshot(path=screenshots/"hotel.png")
        q("#libraryLink").click()
        menu.select_option("restaurant")
        targets.nth(2).click()
        page.wait_for_url("**/#at=*" if origin else "**/index.html#at=*")
        expect(q("#role")).to_contain_text("3 / 40")
        assert q("#history").count()==int(bool(origin))
        print("PASS two-way lesson switching, dictation, retry, isolation and 4 widths",
              "loopback" if origin else "file")


def study_storage(browser, origin):
    from playwright.sync_api import expect
    import json
    with isolated(browser, origin) as page:
        def button(text):
            return page.get_by_role("button", name=text, exact=True)
        def keys():
            return page.evaluate("Object.keys(localStorage).sort()")
        page.on("dialog", lambda d: d.accept())
        page.goto(origin+"#at=30")
        expect(page.locator("#role")).to_contain_text("4 / 40")
        button("进度与复习").click()
        button("收藏").click()
        button("加入复习").click()
        page.locator("summary").filter(has_text="本页备注").click()
        page.get_by_label("当前句本页备注").fill("fixture-private-note")
        assert keys()==[]
        button("启用本机进度").click()
        assert keys()==["speakflow.study.v1.restaurant.1"]
        with page.expect_download() as result:
            button("导出备份").click()
        backup = result.value.path().read_bytes()
        assert json.loads(backup)["cards"][0]["star"]
        assert b"fixture-private-note" not in backup
        assert "fixture-private-note" not in page.evaluate("JSON.stringify(localStorage)")
        page.locator("#hotelLink").click()
        page.wait_for_url("**/hotel.html")
        page.locator("#progressLink").click()
        button("启用本机进度").click()
        assert keys()==["speakflow.study.v1.hotel.1", "speakflow.study.v1.restaurant.1"]
        page.locator('input[type=file]').set_input_files(
            dict(name="other-course.json", mimeType="application/json", buffer=backup))
        expect(page.locator("#tools")).to_contain_text("课程版本不匹配")
        button("删除本机副本").click()
        assert keys()==["speakflow.study.v1.restaurant.1"]
        page.locator("#back").click()
        page.wait_for_url(origin)
        button("进度与复习").click()
        button("启用本机进度").click()
        button("恢复上次进度").click()
        expect(page.locator("#role")).to_contain_text("4 / 40")
        expect(button("取消收藏")).to_be_visible()
        button("删除本机副本").click()
        assert keys()==[]
        print("PASS opt-in progress, private notes, export, cross-lesson rejection, restore and scoped deletion")


def dialogue(browser, screenshots):
    import re
    from playwright.sync_api import expect
    with loopback() as origin, isolated(browser, origin) as page:
        page.goto(origin)
        q = page.locator
        assert q("#typeSend").is_enabled()
        opening = q("#history").inner_text()
        assert "Good evening!" in opening
        q("#typed").fill("A table for two, please.")
        q("#typeSend").click()
        expect(q("#history")).to_contain_text("Welcome!")
        expect(q("#typeSend")).to_be_enabled()
        assert "A table for two" in q("#history").inner_text()
        assert page.evaluate("localStorage.length") == 0
        page.evaluate("document.querySelectorAll('details').forEach(e=>e.open=true)")
        q("#showReport").click()
        expect(q("#report")).to_have_value(re.compile(r"[\s\S]{20}"))
        assert "table for two" not in q("#report").input_value()
        assert page.evaluate("!document.querySelector('#report').value.includes(document.querySelector('meta[name=session]').content)")
        q("#clearReport").click()
        assert not q("#report").input_value()
        fits(page)
        if screenshots:
            page.evaluate("document.querySelectorAll('details').forEach(e=>e.open=false);window.scrollTo(0,0)")
            page.screenshot(path=screenshots/"dialogue.png")
        page.on("dialog", lambda d: d.accept())
        q("#fresh").click()
        assert q("#history").inner_text() == opening
        assert page.evaluate("localStorage.length") == 0
        print("PASS real loopback, synthetic streamed reply, diagnostics redaction, reset and 4 widths")
        second_lesson(browser, origin)
        study_storage(browser, origin)


def main():
    import argparse
    from playwright.sync_api import sync_playwright
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--channel", default="msedge" if sys.platform=="win32" else "chromium")
    parser.add_argument("--screenshots", type=Path)
    parser.add_argument("--course-only", action="store_true")
    options = parser.parse_args()
    snapshots = options.screenshots.resolve() if options.screenshots else None
    if snapshots:
        snapshots.mkdir(parents=True, exist_ok=True)
    old = Path.cwd()
    try:
        os.chdir(ROOT)
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(
                channel=options.channel, headless=True,
                args=["--mute-audio", "--disable-background-networking", "--disable-sync",
                      "--use-fake-device-for-media-stream", "--no-first-run"])
            try:
                print("Headless", options.channel, browser.version)
                course(browser, snapshots)
                second_lesson(browser, None, snapshots)
                if not options.course_only:
                    dialogue(browser, snapshots)
            finally:
                browser.close()
    finally:
        os.chdir(old)


if __name__ == "__main__":
    main()
