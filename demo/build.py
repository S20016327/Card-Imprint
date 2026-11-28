#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""يبني معاينتين ذاتيتَي الاحتواء (ملف واحد لكل منهما) تعملان بدون خادم أو إنترنت:
   1) معاينة-البوابة.html        → البوابة الداخلية ثنائية اللغة (عربي افتراضي / EN بزر)
   2) معاينة-تطبيق-العميل.html   → تطبيق العميل المعزول ثنائي اللغة (عربي افتراضي / EN بزر)
   الأرقام لاتينية (0-9) في اللغتين.
"""
import re, base64, io, os
from PIL import Image
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
def rd(p): return open(os.path.join(ROOT, p), encoding='utf-8').read()

def embed_fonts(css):
    def uri(m):
        data = open(os.path.join(ROOT, 'assets/fonts', m.group(1)), 'rb').read()
        return "url(data:font/woff2;base64," + base64.b64encode(data).decode() + ")"
    return re.sub(r"url\('\.\./fonts/([^']+)'\)", uri, css)

def logo_uri(path, size=320):
    im = Image.open(os.path.join(ROOT, path)).convert('RGBA'); im.thumbnail((size, size))
    buf = io.BytesIO(); im.save(buf, 'PNG', optimize=True)
    return 'data:image/png;base64,' + base64.b64encode(buf.getvalue()).decode()
MARK = logo_uri('logo-mark.png'); LIGHT = logo_uri('logo-mark-light.png')
ICON = 'data:image/svg+xml;base64,' + base64.b64encode(rd('أيقونة-البصمة.svg').encode()).decode()

def split_page(fname):
    html = rd(fname)
    body = re.search(r'<body>(.*)</body>', html, re.S).group(1)
    inline = re.findall(r'<script>(.*?)</script>', body, re.S)
    body = re.sub(r'<script.*?</script>', '', body, flags=re.S)
    body = body.replace('<div id="toast"></div>', '')
    return body.strip(), '\n'.join(inline)

def navjs(s):
    s = s.replace("location.href = '/login.html?next=' + encodeURIComponent(location.pathname);", "basmaGo('login');")
    s = s.replace("location.href = '/login.html';", "basmaGo('login');")
    s = s.replace("location.href = r.role === 'provider' ? '/provider.html' : '/merchant.html'", "basmaGo(r.role === 'provider' ? 'provider' : 'merchant')")
    s = s.replace("location.origin", "window.__ORIGIN")
    s = re.sub(r"history\.replaceState\(null, '', '#' \+ page\);", "void 0;", s)
    return s

def tpl(s):  # escape for JS template literal
    return s.replace('\\', '\\\\').replace('`', '\\`').replace('${', '\\${')

FETCH_SHIM = """
const __realFetch = window.fetch ? window.fetch.bind(window) : null;
window.fetch = async function(path, opts){
  opts = opts || {};
  if(typeof path === 'string' && path.startsWith('/api/merchant/customers/export')){
    const qs = path.split('?')[1] || '';
    const includeAll = /[?&]include_all=1/.test(path);
    const r = await window.mockApi('/api/merchant/customers?' + qs + '&limit=5000', {});
    let rows = r.rows || [];
    if(!includeAll) rows = rows.filter(x => x.contact_consent === true); /* P2-2: consented only by default */
    const head = ['Name','Phone','Email','Status','Tier','Stamps','Source','Branch','Last visit'];
    const e = v => '"' + String(v ?? '').replace(/"/g,'""') + '"';
    const csv = '\\uFEFF' + [head.join(','), ...rows.map(x => [x.first_name,x.phone,x.email,x.status,x.tier,x.stamps_count,x.source,x.branch_name,x.last_visit_at].map(e).join(','))].join('\\n');
    return new Response(csv, {status:200, headers:{'Content-Type':'text/csv'}});
  }
  if(typeof path === 'string' && path.startsWith('/api/')){
    try { const data = await window.mockApi(path, opts); return new Response(JSON.stringify(data), {status:200, headers:{'Content-Type':'application/json'}}); }
    catch(err){ return new Response(JSON.stringify({error: err.message}), {status: err.status || 500, headers:{'Content-Type':'application/json'}}); }
  }
  return __realFetch ? __realFetch(path, opts) : Promise.reject(new Error('offline'));
};
"""
FIXFORMS = """
function fixForms(root){
  root.querySelectorAll('form').forEach(function(form){
    var btns=[].slice.call(form.querySelectorAll('button[type=submit],button:not([type])'));
    btns.forEach(function(btn){ if(btn.__fixed)return; btn.__fixed=true; btn.type='button';
      btn.addEventListener('click',function(ev){ ev.preventDefault(); form.dispatchEvent(new Event('submit',{cancelable:true})); }); });
    form.addEventListener('keydown',function(ev){ if(ev.key==='Enter'&&ev.target.tagName==='INPUT'){ ev.preventDefault(); form.dispatchEvent(new Event('submit',{cancelable:true})); } });
  });
}
"""
BADGE_CSS = "#demoBadge{position:fixed;bottom:14px;inset-inline-start:14px;z-index:9999;background:#0E4436;color:#F7ECD6;border:1px solid #DAAD53;border-radius:999px;padding:7px 14px;font-size:12px;font-weight:700;box-shadow:0 8px 24px rgba(14,68,54,.3);display:flex;gap:8px;align-items:center;font-family:'IBM Plex Sans Arabic',Tahoma,sans-serif;max-width:92vw}#demoBadge button{background:#DAAD53;color:#0E4436;border:none;border-radius:999px;padding:3px 10px;font-weight:800;cursor:pointer;font-size:11px}"

def logos(html):
    return html.replace('/logo-mark-light.png', LIGHT).replace('/logo-mark.png', MARK).replace('/logo-icon.png', ICON)

# ===================== 1) INTERNAL CONSOLE (AR default / EN toggle) =====================
console_css = embed_fonts(rd('assets/css/console.css'))
login_body, login_js = split_page('login.html')
merchant_body, _ = split_page('merchant.html')
provider_body, _ = split_page('provider.html')
console_js = navjs(rd('assets/js/console.js'))
merchant_js = navjs(rd('assets/js/merchant.js'))
provider_js = navjs(rd('assets/js/provider.js'))
login_js = navjs(login_js)
mock = rd('demo/mock.js')

parts = ['<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>بصمة ابداع — معاينة البوابة (عربي / EN)</title><link rel="icon" href="/logo-icon.png"><style>' + console_css + '</style><style>' + BADGE_CSS + '</style></head><body>']
parts.append('<div id="app"></div><div id="toast"></div><div id="demoBadge">🧪 معاينة بدون إنترنت · Offline preview <button onclick="location.reload()">إعادة · Reset</button></div>')
parts.append('<script>')
parts.append("window.__ORIGIN='https://basma.demo';window.__LANG='ar';window.__PARAM=null;")
parts.append(console_js)
parts.append(mock)
parts.append(FETCH_SHIM)
parts.append('const SCREENS={login:`' + tpl(login_body) + '`,merchant:`' + tpl(merchant_body) + '`,provider:`' + tpl(provider_body) + '`};')
parts.append('function runLogin(){' + login_js + '}')
parts.append('function runMerchant(){(function(){' + merchant_js + '\nwindow.onLangChange=onLangChange;\n})();}')
parts.append('function runProvider(){(function(){' + provider_js + '\nwindow.onLangChange=onLangChange;\n})();}')
parts.append(FIXFORMS)
parts.append("const RUNNERS={login:runLogin,merchant:runMerchant,provider:runProvider};function basmaGo(s,p){window.__PARAM=p||null;const app=document.getElementById('app');app.innerHTML=SCREENS[s]||SCREENS.login;document.querySelectorAll('.drawer,.modal,.overlay').forEach(e=>e.classList.remove('show'));try{RUNNERS[s]();}catch(e){console.error(e);}fixForms(app);window.scrollTo(0,0);}basmaGo('login');")
parts.append('</script></body></html>')
html1 = logos('\n'.join(parts))
open(os.path.join(ROOT, 'معاينة-البوابة.html'), 'w', encoding='utf-8').write(html1)
print('console preview:', round(len(html1.encode())/1024), 'KB')

# ===================== 2) CUSTOMER APP (AR default / EN toggle) =====================
portal_css = embed_fonts(rd('assets/css/portal.css'))
app_css = rd('assets/css/app.css')
app_body, _ = split_page('app.html')
shared_js = rd('assets/js/shared.js')
app_js = rd('assets/js/app.js')
parts = ['<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>محفظة بصمة ابداع — معاينة</title><link rel="icon" href="/logo-icon.png"><style>' + portal_css + '</style><style>' + app_css + '</style><style>' + BADGE_CSS + '</style></head><body>']
parts.append(app_body)
parts.append('<div id="toast"></div><div id="demoBadge">🧪 معاينة — جرّب 0500000005 · Preview <button onclick="location.reload()">إعادة · Reset</button></div>')
parts.append('<script>')
parts.append("window.__ORIGIN='https://basma.demo';window.__LANG='ar';")
parts.append(shared_js)
parts.append(mock)
parts.append(FETCH_SHIM)
parts.append(app_js)
parts.append(FIXFORMS)
parts.append('fixForms(document);')
parts.append('</script></body></html>')
html2 = logos('\n'.join(parts))
open(os.path.join(ROOT, 'معاينة-تطبيق-العميل.html'), 'w', encoding='utf-8').write(html2)
print('customer preview:', round(len(html2.encode())/1024), 'KB')
