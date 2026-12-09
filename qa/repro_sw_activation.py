"""Reproduce first-visit push activation race on the order page.

The service worker deliberately takes 2.5 seconds to install. PushManager is
instrumented to reject exactly like a browser when subscribe() is called before
an active worker exists. The order API is mocked; no production data changes.
"""
import json
import os
import re
import urllib.request
from playwright.sync_api import sync_playwright

BASE = os.environ.get("LQ_BASE", "https://basma-portal-imprint-cr.vercel.app")
TOKEN = "c" * 32

local_order = os.environ.get("LQ_ORDER_FILE")
if local_order:
    with open(local_order, encoding="utf-8") as f:
        order_html = f.read()
else:
    with urllib.request.urlopen(BASE + "/order.html", timeout=20) as r:
        order_html = r.read().decode("utf-8")

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    ctx = browser.new_context(locale="ar-SA", viewport={"width": 390, "height": 844})
    ctx.grant_permissions(["notifications"], origin=BASE)
    page = ctx.new_page()
    dialogs = []
    page.on("dialog", lambda d: (dialogs.append(d.message), d.accept()))

    delayed_sw = """
      self.addEventListener('install', function(e){
        e.waitUntil(new Promise(function(resolve){ setTimeout(resolve, 2500); }));
      });
    """

    def handle(route, request):
        path = re.sub(r"^https?://[^/]+", "", request.url)
        if path == "/sw.js":
            return route.fulfill(status=200, content_type="application/javascript", body=delayed_sw)
        if request.resource_type == "document" and path == "/o/" + TOKEN:
            return route.fulfill(status=200, content_type="text/html; charset=utf-8", body=order_html)
        if path == "/api/public/order/" + TOKEN:
            body = {
                "merchant": {"name": "اختبار", "logo_url": None},
                "branch": "فرع الاختبار",
                "order": {"num": 1, "status": "new", "created_at": "2026-12-09T14:00:00Z",
                          "eta_minutes": 5, "expires_at": "2027-01-01T00:00:00Z"},
                "review_url": "https://example.com", "poll_seconds": 30,
            }
            return route.fulfill(status=200, content_type="application/json; charset=utf-8",
                                 body=json.dumps(body, ensure_ascii=False))
        if path == "/api/public/order/" + TOKEN + "/push/config":
            return route.fulfill(status=200, content_type="application/json",
                                 body=json.dumps({"enabled": True, "public_key": "QUJDREVGRw"}))
        if path == "/api/public/order/" + TOKEN + "/push/subscribe":
            return route.fulfill(status=200, content_type="application/json", body='{"enabled":true}')
        return route.continue_()

    page.route("**/*", handle)
    page.add_init_script("""
      Object.defineProperty(Notification, 'permission', {get:function(){ return 'default'; }});
      Notification.requestPermission = function(){ return Promise.resolve('granted'); };
      window.__activeAtSubscribe = null;
      PushManager.prototype.subscribe = async function(){
        const reg = await navigator.serviceWorker.getRegistration();
        window.__activeAtSubscribe = !!(reg && reg.active);
        if (!reg || !reg.active) {
          throw new Error("Failed to execute 'subscribe' on 'PushManager': Subscription failed - no active Service Worker");
        }
        return {
          endpoint: 'https://push.example/test',
          toJSON: function(){ return {endpoint:this.endpoint, keys:{p256dh:'x', auth:'y'}}; }
        };
      };
    """)
    page.goto(BASE + "/o/" + TOKEN, wait_until="domcontentloaded")
    page.wait_for_selector("#pushBtn", timeout=10000)
    page.click("#pushBtn")
    page.wait_for_timeout(7000)
    body = page.locator("#body").inner_text()
    result = {
        "active_service_worker_at_subscribe": page.evaluate("window.__activeAtSubscribe"),
        "success_hint_visible": "رنين هذا الجهاز مفعّل لهذا الطلب" in body,
        "dialogs": dialogs,
        "ok": False,
    }
    result["ok"] = bool(result["active_service_worker_at_subscribe"] and result["success_hint_visible"] and not dialogs)
    print(json.dumps(result, ensure_ascii=False, indent=2))
    browser.close()
    raise SystemExit(0 if result["ok"] else 1)