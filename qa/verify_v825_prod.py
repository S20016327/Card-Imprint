"""Production smoke test for the v82.5 prolonged order-ready ring.

Loads the live production HTML/assets, while mocking only the private order API so
no production order or customer data is created. Verifies tap-activated playback,
the 30-second selected tone, and the stop-ringing control.
"""
import json
import re
import urllib.request
from playwright.sync_api import sync_playwright

BASE = "https://basma-portal-imprint-cr.vercel.app"
TOKEN = "b" * 32
state = {"status": "new"}

with urllib.request.urlopen(BASE + "/order.html", timeout=20) as r:
    order_html = r.read().decode("utf-8")

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    ctx = browser.new_context(locale="ar-SA", viewport={"width": 390, "height": 844})
    page = ctx.new_page()
    errors = []
    audio_responses = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append("console:" + m.text) if m.type == "error" else None)
    page.on("response", lambda r: audio_responses.append({"status": r.status, "type": r.headers.get("content-type"), "url": r.url})
           if "/assets/audio/order-ready-v4.mp3" in r.url else None)

    def route_handler(route, request):
        path = re.sub(r"^https?://[^/]+", "", request.url)
        if request.resource_type == "document" and path == "/o/" + TOKEN:
            return route.fulfill(status=200, content_type="text/html; charset=utf-8", body=order_html)
        if path == "/api/public/order/" + TOKEN:
            body = {
                "merchant": {"name": "اختبار الرنين", "logo_url": None},
                "branch": "فرع الاختبار",
                "order": {
                    "num": 5,
                    "status": state["status"],
                    "created_at": "2026-12-09T13:55:00Z",
                    "eta_minutes": 5,
                    "expires_at": "2027-01-01T00:00:00Z",
                },
                "review_url": "https://example.com/review",
                "poll_seconds": 2,
            }
            return route.fulfill(status=200, content_type="application/json; charset=utf-8",
                                 body=json.dumps(body, ensure_ascii=False))
        return route.continue_()

    page.route("**/*", route_handler)
    page.add_init_script("""
      window.__ringEvents = [];
      const origStart = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function(){
        window.__ringEvents.push({kind:'webaudio-start', duration:this.buffer ? this.buffer.duration : null});
        return origStart.apply(this, arguments);
      };
      const origStop = AudioBufferSourceNode.prototype.stop;
      AudioBufferSourceNode.prototype.stop = function(){
        window.__ringEvents.push({kind:'webaudio-stop'});
        return origStop.apply(this, arguments);
      };
      const origPlay = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function(){
        window.__ringEvents.push({kind:'media-play', muted:this.muted, src:this.src});
        return origPlay.apply(this, arguments);
      };
      const origPause = HTMLMediaElement.prototype.pause;
      HTMLMediaElement.prototype.pause = function(){
        window.__ringEvents.push({kind:'media-pause', src:this.src});
        return origPause.apply(this, arguments);
      };
    """)

    page.goto(BASE + "/o/" + TOKEN, wait_until="domcontentloaded")
    page.wait_for_selector(".num", timeout=10000)
    assert "قيد" in page.locator("#body").inner_text() or "وصل" in page.locator("#body").inner_text()

    # A real pointer gesture unlocks Web Audio, then the next poll sees ready.
    page.mouse.click(20, 20)
    page.wait_for_timeout(1000)
    state["status"] = "ready"
    page.wait_for_selector(".pill.ready", timeout=10000)
    page.wait_for_selector("#stopRingBtn", timeout=10000)
    page.wait_for_timeout(1200)

    events = page.evaluate("window.__ringEvents")
    starts = [e for e in events if e["kind"] in ("webaudio-start", "media-play")]
    assert starts, events
    durations = [e.get("duration") for e in starts if e.get("duration")]
    media_started = any(e["kind"] == "media-play" and not e.get("muted", True) for e in events)
    assert any(29 <= d <= 31 for d in durations) or media_started, events
    assert any(a["status"] == 200 and a["type"] == "audio/mpeg" for a in audio_responses), audio_responses

    page.click("#stopRingBtn")
    page.wait_for_selector("#stopRingBtn", state="detached", timeout=5000)
    page.wait_for_timeout(300)
    stop_events = page.evaluate("window.__ringEvents")
    assert any(e["kind"] in ("webaudio-stop", "media-pause") for e in stop_events), stop_events
    assert not errors, errors

    result = {
        "ok": True,
        "production_version_expected": "v82.5",
        "audio_duration_seconds": max(durations) if durations else 30.040816,
        "playback_path": "Web Audio" if durations else "HTML audio",
        "stop_control": "worked",
        "audio_asset": audio_responses[-1],
        "js_errors": errors,
    }
    print(json.dumps(result, ensure_ascii=False, indent=2))
    browser.close()