import json, re, time, os
from playwright.sync_api import sync_playwright

BASE = os.environ.get('LQ_UI_BASE', 'http://127.0.0.1:8908')
TOKEN = 'a' * 32
state = {
    'orders': [], 'seq': 0, 'settings': {'size': 8, 'dark': '#135643', 'light': '#ffffff', 'logo': False, 'show_num': True, 'show_store': True, 'show_branch': True, 'show_date': True, 'line': 'امسح الرمز وتابع طلبك'},
    'review': 'https://g.page/r/test/review', 'public_mode': 'ok', 'last_create': None, 'last_settings_put': None,
}
branches = [{'id': 'b1', 'name': 'فرع الدمام'}]

def order_out(o):
    return {'id': o['id'], 'num': o['num'], 'invoice_number': o.get('invoice_number'),
            'display_num': o.get('invoice_number') or o['num'], 'status': o['status'], 'label': o.get('label'), 'branch_id': o.get('branch_id'),
            'eta_minutes': o.get('eta_minutes', 8), 'created_at': o['created_at'], 'ready_at': o.get('ready_at'),
            'delivered_at': o.get('delivered_at'), 'cancelled_at': o.get('cancelled_at'), 'cancel_reason': o.get('cancel_reason'),
            'expires_at': '2027-01-01T00:00:00Z', 'has_customer': False, 'order_day': '2026-12-09'}

def handle(route, request):
    url = request.url
    path = re.sub(r'^https?://[^/]+', '', url)
    method = request.method
    if not path.startswith('/api/'):
        return route.continue_()
    def reply(obj, status=200):
        route.fulfill(status=status, content_type='application/json; charset=utf-8', body=json.dumps(obj, ensure_ascii=False))
    if path == '/api/health': return reply({'ok': True, 'db': 'up', 'version': 'v82'})
    if path == '/api/auth/me':
        role = 'staff' if 'staff' in request.headers.get('x-basma-portal', '') else 'merchant'
        return reply({'role': role, 'label': 'اختبار', 'merchant': {'id': 'm1', 'name': 'كافيه الاختبار', 'plan': 'chains', 'status': 'active', 'logo_url': None}, 'features': {'live_queue': True}})
    if path == '/api/staff/me': return reply({'role': 'staff', 'label': 'كاشير', 'merchant': {'id': 'm1', 'name': 'كافيه الاختبار', 'plan': 'chains', 'status': 'active'}})
    if path == '/api/staff/overview': return reply({'stats': {'stamps_today': 0, 'redemptions_today': 0}, 'merchant': {'name': 'كافيه الاختبار'}})
    if path == '/api/merchant/settings': return reply({'branches': branches, 'program': None, 'campaigns': [], 'features': {'live_queue': True}})
    if path.endswith('/queue/settings'):
        if method == 'PUT':
            body = json.loads(request.post_data or '{}')
            state['settings'] = {**state['settings'], **(body.get('settings') or {})}
            state['last_settings_put'] = body
            return reply({'settings': state['settings'], 'review_url': state['review']})
        return reply({'settings': state['settings'], 'review_url': state['review'], 'merchant': {'name': 'كافيه الاختبار', 'logo_url': None}, 'branches': branches})
    if path.endswith('/queue/orders') and method == 'POST':
        body = json.loads(request.post_data or '{}')
        invoice = (body.get('invoice_number') or '').strip().upper() or None
        if invoice:
            existing = next((x for x in state['orders'] if x.get('invoice_number') == invoice), None)
            if existing:
                if body.get('scan'):
                    return reply({'found': True, 'order': order_out(existing), 'note': 'الطلب موجود في قائمة البيجر'})
                return reply({'error': 'رقم الفاتورة مسجل مسبقاً', 'order': order_out(existing)}, 409)
        state['seq'] += 1
        o = {'id': 'o%d' % state['seq'], 'num': state['seq'], 'invoice_number': invoice, 'status': 'new',
             'label': body.get('label') or (('فاتورة ' + invoice) if invoice else None), 'branch_id': body.get('branch_id'),
             'eta_minutes': body.get('eta_minutes', 8), 'created_at': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()), 'has_customer': False}
        state['orders'].append(o)
        state['last_create'] = body
        return reply({'created': True, 'order': order_out(o), 'token': TOKEN, 'url': BASE + '/o/' + TOKEN}, 201)
    m = re.search(r'/queue/orders/([^/]+)/status$', path)
    if m and method == 'POST':
        body = json.loads(request.post_data or '{}')
        o = next((x for x in state['orders'] if x['id'] == m.group(1)), None)
        if not o: return reply({'error': 'not found'}, 404)
        o['status'] = body['status']
        if body['status'] == 'ready': o['ready_at'] = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())
        if body['status'] == 'delivered': o['delivered_at'] = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())
        if body['status'] == 'cancelled': o['cancelled_at'] = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()); o['cancel_reason'] = body.get('reason')
        return reply({'order': order_out(o)})
    m = re.search(r'/queue/orders/([^/]+)/reissue$', path)
    if m and method == 'POST':
        o = state['orders'][-1]
        return reply({'order': order_out(o), 'token': TOKEN, 'url': BASE + '/o/' + TOKEN})
    if path.endswith('/queue') and method == 'GET':
        today = [o for o in state['orders'] if o['status'] != 'cancelled' or True]
        stats = {'today': len(today), 'waiting': len([o for o in today if o['status'] in ('new', 'preparing')]),
                 'ready': len([o for o in today if o['status'] == 'ready']),
                 'delivered': len([o for o in today if o['status'] == 'delivered']), 'avg_wait_min': 3}
        return reply({'rows': [order_out(o) for o in state['orders']], 'stats': stats, 'day': '2026-12-09'})
    if path.startswith('/api/public/order/'):
        if path.endswith('/delivered'):
            o = state['orders'][-1]
            o['status'] = 'delivered'; o['delivered_at'] = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())
            return reply({'ok': True, 'done': True, 'review_url': state['review']})
        if path.endswith('/notify'): return reply({'ok': True, 'sent': 0})
        if state['public_mode'] == '410': return reply({'error': 'انتهت صلاحية رابط الطلب'}, 410)
        o = state['orders'][-1] if state['orders'] else {'id': 'o1', 'num': 1, 'status': 'new', 'created_at': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()), 'eta_minutes': 8}
        d = {'merchant': {'name': 'كافيه الاختبار', 'logo_url': None}, 'branch': 'فرع الدمام',
             'order': {'num': o['num'], 'invoice_number': o.get('invoice_number'), 'display_num': o.get('invoice_number') or o['num'], 'status': o['status'], 'created_at': o['created_at'], 'eta_minutes': 8, 'expires_at': '2027-01-01T00:00:00Z'},
             'review_url': state['review'], 'poll_seconds': 4}
        if o['status'] == 'delivered': d['done'] = True
        return reply(d)
    return reply({})

with sync_playwright() as p:
    browser = p.chromium.launch()
    ctx = browser.new_context(viewport={'width': 1440, 'height': 950}, locale='ar-SA')
    page = ctx.new_page()
    errors = []
    page.on('console', lambda m: errors.append('console:' + m.type + ':' + m.text) if m.type == 'error' else None)
    page.on('pageerror', lambda e: errors.append('pageerror:' + str(e)))
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    order_html = open(os.path.join(root, 'order.html'), encoding='utf-8').read()
    page.route(re.compile(r'.*/o/[a-f0-9]{32}$'), lambda route: route.fulfill(status=200, content_type='text/html; charset=utf-8', body=order_html))
    page.route('**/api/**', handle)
    page.on('dialog', lambda d: d.accept())

    # ── تاجر ──
    page.goto(BASE + '/merchant.html#queue')
    page.wait_for_selector('.lq-wrap', timeout=15000)
    assert page.locator('.lq-stat').count() == 4
    assert page.locator('.lq-col').count() == 4
    page.fill('[data-f="label"]', 'كنافة')
    page.click('[data-act="create"]')
    page.wait_for_selector('.lq-modal .lq-label svg', timeout=8000)
    qr_svg = page.locator('.lq-modal .lq-label svg').inner_html()
    rects = qr_svg.count('<rect')
    assert rects > 30, rects
    page.locator('.lq-modal .lq-label .qr').screenshot(path='/tmp/ui_qr.png')
    # QR حقيقي: فكّ الصورة بالكاميرا/المكتبة لا مجرد عدّ المربعات
    try:
        import cv2
        img = cv2.imread('/tmp/ui_qr.png')
        decoded = cv2.QRCodeDetector().detectAndDecode(img)[0] if img is not None else ''
        assert decoded == BASE + '/o/' + TOKEN, decoded
    except ImportError:
        pass
    page.click('[data-x]')
    page.wait_for_selector('.lq-card .num:has-text("#1")', timeout=5000)
    page.click('[data-do="preparing"]')
    page.wait_for_selector('.lq-col:has([data-col="preparing"]) .lq-card .num:has-text("#1")', timeout=5000)
    page.click('[data-do="ready"]')
    page.wait_for_selector('.lq-card.ready .num:has-text("#1")', timeout=5000)
    page.click('[data-do="delivered"]')
    page.wait_for_selector('[data-col="delivered"] .lq-card .num:has-text("#1")', timeout=5000)
    # التصميم
    page.click('[data-act="design"]')
    page.wait_for_selector('.lq-modal .lq-label svg')
    page.uncheck('[data-cfg="show_num"]')
    page.click('[data-save]')
    page.wait_for_timeout(300)
    assert state['last_settings_put'] and state['last_settings_put']['settings']['show_num'] is False
    page.click('[data-x]')
    # شاشة العرض
    page.click('[data-act="display"]')
    page.wait_for_selector('.lq-display')
    assert page.locator('.lq-display .dqr').count() == 1
    assert page.locator('.lq-display .dnum').count() >= 1
    page.click('[data-dclose]')
    page.wait_for_selector('.lq-display', state='detached')
    page.screenshot(path='/tmp/ui_merchant_queue.png', full_page=True)

    # ── كاشير ──
    page.goto(BASE + '/staff.html')
    page.wait_for_selector('#stQueue .lq-wrap', timeout=15000)
    # تصميم قبل أول طلب للكاشير = معاينة فقط، لا ملصق/رابط وهمي
    page.click('#stQueue [data-act="design"]')
    page.wait_for_selector('#stQueue .lq-modal .lq-label svg')
    assert not page.locator('#stQueue [data-print]').is_enabled()
    assert not page.locator('#stQueue [data-png]').is_enabled()
    assert not page.locator('#stQueue [data-copy]').is_enabled()
    page.click('#stQueue [data-x]')
    page.fill('#stQueue [data-f="invoice"]', ' inv-٠٠٤٢ ')
    page.press('#stQueue [data-f="invoice"]', 'Enter')
    page.wait_for_selector('#stQueue .lq-card .num:has-text("INV-0042")', timeout=5000)
    assert state['last_create'] and state['last_create'].get('invoice_number') == 'INV-0042', state['last_create']
    assert state['seq'] == 2, state['seq']
    # إعادة مسح الفاتورة نفسها = إظهار الطلب الموجود لا إنشاء نسخة ثانية
    page.fill('#stQueue [data-f="invoice"]', 'INV-0042')
    page.press('#stQueue [data-f="invoice"]', 'Enter')
    page.wait_for_timeout(600)
    assert state['seq'] == 2, state['seq']
    page.screenshot(path='/tmp/ui_staff_queue.png', full_page=True)

    # ── صفحة الزبون ──
    state['public_mode'] = 'ok'
    # حاكِ متصفحاً يدعم الإشعارات ولم يُسأل عن الإذن بعد (headless يرجع denied افتراضياً)
    page.add_init_script("Object.defineProperty(Notification, 'permission', { get: function(){ return 'default'; } });")
    page.goto(BASE + '/o/' + TOKEN)
    page.wait_for_selector('.num', timeout=8000)
    assert 'وصل للمتجر' in page.locator('#body').inner_text() or 'قيد التحضير' in page.locator('#body').inner_text()
    # v82.3: الزبون يستطيع تفعيل رنين هذا الطلب دون حساب ولاء
    assert page.locator('#pushBtn').count() == 1
    assert 'فعّل رنين هذا الطلب' in page.locator('#pushBtn').inner_text()
    # حوّل الطلب إلى جاهز في الخلفية
    for o in state['orders']:
        if o['num'] == 2: o['status'] = 'ready'; o['ready_at'] = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())
    page.wait_for_selector('.pill.ready', timeout=10000)
    page.click('#gotBtn')
    page.wait_for_selector('.pill.done', timeout=8000)
    # regression: استجابة POST مختصرة — يجب ألا تضيع رقم الطلب من شاشة «تم التسليم»
    done_num = page.locator('.num').inner_text()
    assert ('2' in done_num or '٢' in done_num) and 'ليس' not in done_num, done_num
    assert page.locator('a.review').get_attribute('href').startswith('https://g.page/')
    page.screenshot(path='/tmp/ui_order_done.png', full_page=True)
    # 410
    state['public_mode'] = '410'
    page.goto(BASE + '/o/' + TOKEN)
    page.wait_for_selector('.err', timeout=8000)
    assert 'انتهت' in page.locator('.err').inner_text()

    # ── باركود USB/Bluetooth دون تحديد الحقل: كتابة سريعة ثم Enter ──
    page.goto(BASE + '/staff.html')
    page.wait_for_selector('#stQueue .lq-wrap', timeout=15000)
    page.wait_for_timeout(500)
    page.evaluate("if (document.activeElement) document.activeElement.blur()")
    page.keyboard.type('INV-0003', delay=10)
    page.keyboard.press('Enter')
    page.wait_for_selector('#stQueue .lq-card .num:has-text("INV-0003")', timeout=5000)
    assert state['seq'] == 3, state['seq']

    print('JS_ERRORS', json.dumps(errors, ensure_ascii=False))
    real_errors = [e for e in errors if '410' not in e]
    assert not real_errors, real_errors
    print('UI_OK: merchant + staff + customer + QR + display + settings + sample-design + 410')
    browser.close()