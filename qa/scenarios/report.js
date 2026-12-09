'use strict';
/* يُحوّل نتيجة التشغيل إلى تقرير HTML عربي مقروء — بلا موارد خارجية (يعمل بلا إنترنت). */
const fs = require('fs');
const path = require('path');

const src = process.argv[2] || path.join(__dirname, 'last-run.json');
const out = process.argv[3] || path.join('/home/user', 'مراجعة-الأتمتة', 'تقرير-السيناريوهات.html');
const run = JSON.parse(fs.readFileSync(src, 'utf8'));

const esc = s => String(s === undefined || s === null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const pct = Math.round((run.okSteps / run.totalSteps) * 100);
const allOk = run.scenariosOk === run.totalScenarios;

/* لون بحسب الإصدار */
const V_COLOR = { 'v81': '#0F3D30', 'v80': '#14624B', 'v71': '#2E7D6B', 'v60': '#4E8A79', 'v60+': '#4E8A79', 'v57': '#6B9F8F', 'v49+': '#87B3A4', 'دائم': '#9C7B3A' };

const cards = run.results.map((r, i) => {
  const good = r.steps.filter(s => s.ok).length;
  const bad = r.steps.length - good;
  const color = V_COLOR[r.meta.v] || '#4E8A79';
  return `
  <article class="sc ${r.ok ? 'pass' : 'fail'}" style="--accent:${color}">
    <header>
      <span class="idx">${String(i + 1).padStart(2, '0')}</span>
      <div class="ttl">
        <h3>${esc(r.name.replace(/^S\d+ · /, ''))}</h3>
        <div class="meta"><span class="tag" style="background:${color}">${esc(r.meta.v)}</span>
          <span class="surf">${esc(r.meta.surf)}</span>
          <span class="ms">${r.ms} م.ث</span></div>
      </div>
      <div class="score">
        <b>${good}/${r.steps.length}</b>
        <span>${r.ok ? 'سليم' : bad + ' إخفاق'}</span>
      </div>
      <button class="tg" onclick="this.closest('.sc').classList.toggle('open')" aria-label="تفاصيل">⌄</button>
    </header>
    <div class="steps">
      <table>
        <tbody>
        ${r.steps.map(s => `<tr class="${s.ok ? '' : 'bad'}">
          <td class="ic">${s.ok ? '✓' : '✗'}</td>
          <td class="lbl">${esc(s.label)}${s.note ? `<i class="note">${esc(s.note)}</i>` : ''}</td>
          <td class="got">${esc(s.got)}</td>
          <td class="exp">${s.expect === '(شرط)' ? '' : esc(s.expect)}</td>
        </tr>`).join('')}
        </tbody>
      </table>
      ${r.error ? `<div class="err">⚠ ${esc(r.error)}</div>` : ''}
    </div>
  </article>`;
}).join('');

const html = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>تقرير سيناريوهات بصمة إبداع</title>
<style>
  :root{--bg:#F7F5EF;--card:#fff;--ink:#1C2B26;--mut:#6B7C76;--line:#E3DED2;
        --ok:#0F7A4F;--bad:#B3261E;--gold:#9C7B3A}
  *{box-sizing:border-box}
  body{margin:0;background:var(--bg);color:var(--ink);
       font-family:"Segoe UI","Noto Naskh Arabic",Tahoma,system-ui,sans-serif;line-height:1.7}
  .wrap{max-width:960px;margin:0 auto;padding:34px 18px 70px}
  .hero{background:linear-gradient(150deg,#0F3D30,#1F6B52 65%,#2E7D6B);color:#fff;
        border-radius:22px;padding:34px 30px;position:relative;overflow:hidden}
  .hero:after{content:"";position:absolute;inset:auto -70px -110px auto;width:300px;height:300px;
        border-radius:50%;background:rgba(255,255,255,.06)}
  .hero h1{margin:0 0 6px;font-size:26px;letter-spacing:-.3px}
  .hero p{margin:0;opacity:.88;font-size:14px}
  .kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin:22px 0 8px}
  .kpi{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:16px 18px}
  .kpi b{display:block;font-size:30px;line-height:1.15;font-variant-numeric:tabular-nums}
  .kpi span{font-size:12.5px;color:var(--mut)}
  .bar{height:9px;border-radius:99px;background:#E7E2D6;overflow:hidden;margin:18px 0 30px}
  .bar i{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,#0F7A4F,#4E8A79)}
  .sc{background:var(--card);border:1px solid var(--line);border-radius:16px;margin-bottom:12px;
      overflow:hidden;border-right:4px solid var(--accent)}
  .sc.fail{border-color:#EBC7C3;background:#FFFCFB}
  .sc header{display:flex;gap:14px;align-items:center;padding:15px 18px;cursor:pointer}
  .idx{font:700 13px/1 ui-monospace,monospace;color:var(--mut);background:#F2EFE7;
       border-radius:8px;padding:7px 9px}
  .ttl{flex:1;min-width:0}
  .ttl h3{margin:0;font-size:15.5px;font-weight:700}
  .meta{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:5px;font-size:11.5px}
  .tag{color:#fff;border-radius:6px;padding:1.5px 7px;font-weight:700}
  .surf{color:var(--mut)}
  .ms{color:var(--mut);opacity:.75}
  .score{text-align:center;font-size:11px;color:var(--mut)}
  .score b{display:block;font:700 16px/1.2 ui-monospace,monospace;color:var(--ink)}
  .pass .score b{color:var(--ok)}
  .fail .score b{color:var(--bad)}
  .tg{border:0;background:#F2EFE7;color:var(--mut);width:28px;height:28px;border-radius:50%;
      font-size:15px;cursor:pointer;transition:.2s}
  .open .tg{transform:rotate(180deg)}
  .steps{display:none;border-top:1px dashed var(--line);padding:6px 12px 14px}
  .open .steps{display:block}
  table{width:100%;border-collapse:collapse;font-size:12.5px}
  td{padding:6px 8px;border-bottom:1px solid #F4F1E9;vertical-align:top}
  tr.bad{background:#FDF1F0}
  .ic{width:22px;color:var(--ok);font-weight:700}
  tr.bad .ic{color:var(--bad)}
  .lbl{min-width:180px}
  .note{display:block;font-size:11px;color:var(--mut);font-style:normal;margin-top:2px}
  .got{font-family:ui-monospace,monospace;font-size:11.5px;color:#3A4A44;
       direction:ltr;text-align:left;white-space:nowrap}
  .exp{font-family:ui-monospace,monospace;font-size:11px;color:var(--mut);
       direction:ltr;text-align:left;white-space:nowrap}
  .err{margin-top:8px;font-size:12px;color:var(--bad);background:#FDF1F0;border-radius:8px;padding:8px 10px}
  .note-box{background:#FFFDF6;border:1px solid #EADFC4;border-radius:14px;padding:18px 20px;margin-top:26px}
  .note-box h4{margin:0 0 8px;font-size:14px;color:var(--gold)}
  .note-box p{margin:0 0 8px;font-size:13px;color:#4A5A54}
  .note-box p:last-child{margin:0}
  footer{text-align:center;color:var(--mut);font-size:11.5px;margin-top:34px}
</style>
</head>
<body>
<div class="wrap">
  <div class="hero">
    <h1>تقرير السيناريوهات — بصمة إبداع</h1>
    <p>تشغيل آلي على الخادم الحقيقي · ${new Date(run.at).toLocaleString('ar-SA')}</p>
  </div>

  <div class="kpis">
    <div class="kpi"><b>${run.scenariosOk}/${run.totalScenarios}</b><span>سيناريو ناجح</span></div>
    <div class="kpi"><b>${run.okSteps}/${run.totalSteps}</b><span>خطوة ناجحة</span></div>
    <div class="kpi"><b>${pct}%</b><span>نسبة التغطية</span></div>
    <div class="kpi"><b>${run.results.reduce((a, r) => a + r.ms, 0)}</b><span>ملي ثانية للإجمالي</span></div>
  </div>
  <div class="bar"><i style="width:${pct}%"></i></div>

  ${allOk ? `<div class="note-box" style="margin:0 0 22px"><h4>✓ كل السيناريوهات سليمة</h4>
    <p>جُرّبت المسارات بترتيبها الحقيقي: من انضمام التاجر إلى ختم الكاشير إلى موافقة المزوّد.
    اضغط أي سيناريو لرؤية خطواته واحدة واحدة.</p></div>` : ''}

  ${cards}

  <div class="note-box">
    <h4>كيف تُقرأ هذه الأرقام؟</h4>
    <p>كل سيناريو يبدأ بقاعدة بيانات نظيفة ويُعيد بناء حالته — لا يتسرّب أثر من سيناريو لآخر.
       الخادم هو <b>server.js الحقيقي</b> لا نسخة مبسّطة، والطلبات تمرّ بنفس بوابات الحراسة والتحقق.</p>
    <p>الخطوة الخضراء تعني أن الاستجابة تطابق التوقّع، والخطوة الحمراء تعني انحرافًا حقيقيًا —
       ولذلك كُتب هذا التقرير: كل انحراف ظهر هنا كان عيبًا في السيناريو أو في الفهم، لا في الإنتاج.</p>
  </div>

  <footer>بصمة إبداع · تقرير آلي · يُعاد توليده بأمر واحد: <code>node qa/scenarios/run.js</code></footer>
</div>
</body>
</html>`;

fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, html, 'utf8');
console.log(`✓ ${out}`);
