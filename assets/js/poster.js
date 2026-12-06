/* بصمة إبداع · مولّد بطاقة QR للطباعة (A5/A4/A6/مربع) — يعمل بالكامل في المتصفح، بلا أي خدمة خارجية.
   ثلاث قوالب: basma (هوية بصمة إبداع) · minimal (نظيف) · photo (يستخدم صورة كرت المتجر إن وُجدت).
   المخرجات: طباعة/PDF من المتصفح، تنزيل PNG، مشاركة عبر واتساب (Web Share إن توفّر). */
(function () {
  'use strict';
  const AR = () => (typeof LANG === 'undefined' ? true : LANG !== 'en');
  const gt = (a, e) => (AR() ? a : e);
  const escH = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const SIZES = {
    a5: { w: 148, h: 210, label: gt('A5 · 148×210 مم', 'A5 · 148×210 mm') },
    a4: { w: 210, h: 297, label: gt('A4 · 210×297 مم', 'A4 · 210×297 mm') },
    a6: { w: 105, h: 148, label: gt('A6 · 105×148 مم', 'A6 · 105×148 mm') },
    square: { w: 148, h: 148, label: gt('مربع · 148×148 مم', 'Square · 148×148 mm') }
  };
  const TEMPLATES = {
    basma: gt('هوية بصمة إبداع', 'Basma identity'),
    minimal: gt('نظيف وهادئ', 'Minimal'),
    photo: gt('بصورة المتجر', 'With store photo')
  };
  const MM = 96 / 25.4; /* بكسل CSS لكل مم عند 96dpi */

  const state = {
    size: 'a5', template: 'basma', branchId: '', data: null,
    merchant: null, program: null, branch: null, brand: null, cardImage: null, color: '#135643'
  };

  function qrSvg(text, boxPx) {
    if (typeof qrcode !== 'function') return '';
    const qr = qrcode(0, 'M');
    qr.addData(String(text)); qr.make();
    const n = qr.getModuleCount();
    const cell = Math.max(2, Math.floor((boxPx || 200) / (n + 8)));
    const pad = cell * 4, size = n * cell + pad * 2;
    let rects = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) rects += `<rect x="${pad + c * cell}" y="${pad + r * cell}" width="${cell}" height="${cell}"/>`;
    return `<svg viewBox="0 0 ${size} ${size}" width="100%" height="100%" role="img" aria-label="QR" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="#fff"/><g fill="#0d1f19">${rects}</g></svg>`;
  }

  /* نسبة تباين بسيطة لاختيار لون النص فوق لون الهوية */
  function readable(hex) {
    const h = String(hex || '#135643').replace('#', '');
    const r = parseInt(h.slice(0, 2), 16) || 19, g = parseInt(h.slice(2, 4), 16) || 86, b = parseInt(h.slice(4, 6), 16) || 67;
    return (0.299 * r + 0.587 * g + 0.114 * b) > 160 ? '#10221b' : '#ffffff';
  }

  function stampRow(required, color) {
    const n = Math.min(Math.max(Number(required) || 8, 3), 12);
    let out = '';
    for (let i = 0; i < n; i++) out += `<span class="pstamp" style="border-color:${color}">${i === n - 1 ? '★' : i + 1}</span>`;
    return out;
  }

  /* ---------- القوالب ---------- */
  function layout() {
    const sz = SIZES[state.size] || SIZES.a5;
    const wMm = sz.w, hMm = sz.h;
    const m = state.merchant || {}, pr = state.program || {}, br = state.branch || {};
    const name = m.name || gt('متجرك', 'Your store');
    const logo = (br.logo_url || m.logo_url) ? (br.logo_url || m.logo_url) : null;
    const joinUrl = br.join_url || (location.origin + '/');
    const reward = pr.reward_text || gt('هدية مجانية بعد اكتمال الأختام', 'A free gift when your card is complete');
    const required = pr.stamps_required || 8;
    const color = state.color || '#135643';
    const onColor = readable(color);
    const qrBox = Math.round(Math.min(wMm, hMm) * MM * 0.42);
    const qr = qrSvg(joinUrl, qrBox);
    const brandMark = `<svg viewBox="0 0 64 64" width="100%" height="100%" aria-hidden="true"><circle cx="32" cy="32" r="30" fill="none" stroke="${onColor}" stroke-width="3" opacity=".55"/><path d="M32 12c8 10 14 15 14 22a14 14 0 0 1-28 0c0-7 6-12 14-22z" fill="none" stroke="${onColor}" stroke-width="3.4" stroke-linejoin="round"/><circle cx="32" cy="38" r="4.4" fill="${onColor}"/></svg>`;

    const foot = `<div class="pfoot"><span>${escH(joinUrl.replace(/^https?:\/\//, ''))}</span><span class="pbrand">بصمة إبداع</span></div>`;

    if (state.template === 'minimal') {
      return `<div class="sheet tpl-minimal" style="width:${wMm}mm;height:${hMm}mm;--c:${color}">
        <div class="mhead"><div class="mlogo">${logo ? `<img src="${escH(logo)}" alt="">` : escH(name.slice(0, 1))}</div><div><div class="mname">${escH(name)}</div><div class="msub">${escH(br.name || gt('بطاقة الولاء', 'Loyalty card'))}</div></div></div>
        <div class="mqr">${qr}</div>
        <div class="mcall">${gt('امسح الرمز<br>واحصل على كرت الولاء', 'Scan the code<br>and get your loyalty card')}</div>
        <div class="mstamps">${stampRow(required, color)}</div>
        <div class="mreward">${escH(reward)}</div>
        ${foot}
      </div>`;
    }

    if (state.template === 'photo') {
      const img = state.cardImage ? `<div class="ph" style="background-image:url('${escH(state.cardImage)}')"></div>` : `<div class="ph ph-fallback" style="--c:${color}">${brandMark}</div>`;
      return `<div class="sheet tpl-photo" style="width:${wMm}mm;height:${hMm}mm;--c:${color};--on:${onColor}">
        ${img}
        <div class="pcity">${escH(br.city || m.city || '')}</div>
        <div class="ppanel">
          <div class="ptop"><div class="plogo">${logo ? `<img src="${escH(logo)}" alt="">` : brandMark}</div><div><div class="mname">${escH(name)}</div><div class="msub">${escH(br.name || '')}</div></div></div>
          <div class="prow"><div class="pqrbox">${qr}</div><div class="ptxt"><div class="pcall">${gt('امسح · سجّل · اجمع', 'Scan · Join · Collect')}</div><div class="mreward">${escH(reward)}</div><div class="mstamps sm">${stampRow(required, color)}</div></div></div>
          ${foot}
        </div>
      </div>`;
    }

    /* basma */
    return `<div class="sheet tpl-basma" style="width:${wMm}mm;height:${hMm}mm;--c:${color};--on:${onColor}">
      <div class="bhead">
        <div class="bmark">${brandMark}</div>
        <div class="btitles"><div class="bbrand">بصمة إبداع</div><div class="btag">${gt('كرت ولاء يعيش في محفظة جوال عميلك', "A loyalty card that lives in your customer's phone")}</div></div>
      </div>
      <div class="bbody">
        <div class="blogo">${logo ? `<img src="${escH(logo)}" alt="">` : `<div class="ph-initial">${escH(name.slice(0, 1))}</div>`}</div>
        <div class="bname">${escH(name)}</div>
        <div class="bsub">${escH(br.name || br.city || '')}</div>
        <div class="bstamps">${stampRow(required, color)}</div>
        <div class="breward">${escH(reward)}</div>
        <div class="bqr">${qr}</div>
        <div class="bcall">${gt('امسح الرمز بكاميرا جوالك', 'Scan with your phone camera')}</div>
        <div class="bsteps">${gt('١ مسح · ٢ تسجيل · ٣ جمع الأختام', '1 Scan · 2 Join · 3 Collect stamps')}</div>
      </div>
      <div class="bfoot"><span>${escH(joinUrl.replace(/^https?:\/\//, ''))}</span><span>بصمة إبداع</span></div>
    </div>`;
  }

  function writeCss() {
    if (document.getElementById('posterCss')) return;
    const st = document.createElement('style');
    st.id = 'posterCss';
    st.textContent = `
    #posterStage{display:flex;justify-content:center;padding:18px;background:#eef1ee;border-radius:14px;overflow:auto}
    .sheet{background:#fff;box-shadow:0 10px 34px rgba(12,40,30,.16);border-radius:4mm;overflow:hidden;position:relative;display:flex;flex-direction:column;font-family:var(--font-body,system-ui),Tahoma,sans-serif;color:#12211b}
    .sheet .pfoot{display:flex;justify-content:space-between;align-items:center;font-size:2.6mm;color:#7d8b84;padding:2mm 6mm 3mm}
    .sheet .pbrand{font-weight:800;color:var(--c,#135643)}
    .pstamp{display:inline-flex;align-items:center;justify-content:center;width:7mm;height:7mm;border:0.5mm solid;border-radius:50%;font-size:2.8mm;color:#5d6b64;margin:0 .6mm}
    .mstamps,.bstamps{display:flex;flex-wrap:wrap;justify-content:center;gap:.6mm}
    .mstamps.sm .pstamp{width:5mm;height:5mm;font-size:2mm}
    /* basma */
    .tpl-basma{background:linear-gradient(#fff 0%,#fff 58%,#f7f4ec 58%,#f7f4ec 100%)}
    .bhead{display:flex;gap:3mm;align-items:center;padding:6mm 6mm 3mm;background:var(--c);color:var(--on)}
    .bmark{width:11mm;height:11mm;flex:0 0 auto}
    .bbrand{font-size:5mm;font-weight:800;font-family:var(--font-display,serif),serif;letter-spacing:.2px}
    .btag{font-size:2.6mm;opacity:.85;margin-top:.6mm}
    .bbody{flex:1;display:flex;flex-direction:column;align-items:center;padding:5mm 6mm;text-align:center}
    .blogo{width:22mm;height:22mm;border-radius:50%;overflow:hidden;background:#fff;border:0.8mm solid var(--c);display:flex;align-items:center;justify-content:center;margin-top:1mm}
    .blogo img{width:100%;height:100%;object-fit:cover}
    .ph-initial{font-size:10mm;font-weight:800;color:var(--c)}
    .bname{font-size:5.4mm;font-weight:800;margin-top:3mm;line-height:1.25}
    .bsub{font-size:2.8mm;color:#6d7a74;margin:.8mm 0 3mm}
    .breward{font-size:3mm;color:#33463d;margin:3mm 0 4mm;line-height:1.5;max-width:88%}
    .bqr{width:44mm;height:44mm;border:0.6mm solid #dfe6e1;border-radius:3mm;padding:1.6mm;background:#fff}
    .bcall{font-size:2.9mm;font-weight:700;margin-top:2.4mm;color:#12211b}
    .bsteps{font-size:2.5mm;color:#7d8b84;margin-top:1mm}
    .bfoot{display:flex;justify-content:space-between;font-size:2.5mm;color:#7d8b84;background:#f7f4ec;padding:3mm 6mm}
    /* minimal */
    .tpl-minimal{padding:8mm;border:0.8mm solid var(--c);box-sizing:border-box}
    .mhead{display:flex;gap:3mm;align-items:center}
    .mlogo{width:14mm;height:14mm;border-radius:3mm;background:var(--c);color:#fff;display:flex;align-items:center;justify-content:center;overflow:hidden;font-size:6mm;font-weight:800}
    .mlogo img{width:100%;height:100%;object-fit:cover}
    .mname{font-size:4.8mm;font-weight:800}
    .msub{font-size:3mm;color:#6d7a74}
    .mqr{flex:1;display:flex;align-items:center;justify-content:center;padding:6mm 0}
    .mqr svg{width:52mm;height:52mm}
    .mcall{text-align:center;font-size:4.2mm;font-weight:800;line-height:1.4;color:var(--c)}
    .mstamps{margin:5mm 0 3mm}
    .mreward{font-size:2.8mm;color:#4a5a52;text-align:center;line-height:1.5}
    /* photo */
    .tpl-photo{background:#0f1b16}
    .tpl-photo .ph{position:absolute;inset:0;background-size:cover;background-position:center}
    .tpl-photo .ph-fallback{display:flex;align-items:center;justify-content:center;background:linear-gradient(150deg,var(--c),#0b1712)}
    .tpl-photo .ph-fallback svg{width:36mm;height:36mm}
    .pcity{position:absolute;top:6mm;inset-inline-start:6mm;background:rgba(0,0,0,.42);color:#fff;font-size:2.6mm;padding:1mm 3mm;border-radius:99px}
    .ppanel{position:relative;margin-top:auto;background:#fff;border-radius:5mm 5mm 0 0;padding:5mm 5mm 0;box-shadow:0 -6px 24px rgba(0,0,0,.18)}
    .ptop{display:flex;gap:3mm;align-items:center;margin-bottom:3mm}
    .plogo{width:12mm;height:12mm;border-radius:50%;overflow:hidden;background:#f2f5f3;display:flex;align-items:center;justify-content:center}
    .plogo img{width:100%;height:100%;object-fit:cover}
    .plogo svg{width:8mm;height:8mm}
    .prow{display:flex;gap:4mm;align-items:center}
    .pqrbox{width:34mm;height:34mm;border:0.6mm solid #e2e8e4;border-radius:3mm;padding:1.4mm;flex:0 0 auto}
    .ptxt{flex:1;min-width:0}
    .pcall{font-size:4mm;font-weight:800;color:var(--c)}
    .ptxt .mreward{text-align:start;margin:1.4mm 0 2mm;font-size:2.6mm}
    /* طباعة */
    @media print{
      body *{visibility:hidden!important}
      #posterStage,#posterStage *{visibility:visible!important}
      #posterStage{position:absolute;inset:0;background:#fff;padding:0;display:block}
      .sheet{box-shadow:none;border-radius:0;margin:0 auto;page-break-after:always}
      @page{margin:0}
    }`;
    document.head.appendChild(st);
  }

  function stageSel() { return document.getElementById('posterStage'); }

  function render() {
    const stage = stageSel(); if (!stage) return;
    writeCss();
    stage.innerHTML = layout();
    const note = document.getElementById('posterSizeNote');
    if (note) note.textContent = (SIZES[state.size] || SIZES.a5).label;
  }

  function fitStage() {
    /* تصغير المعاينة فقط على الشاشات الصغيرة — الطباعة تبقى بالمقاس الحقيقي */
    const stage = stageSel(); if (!stage) return;
    const sheet = stage.querySelector('.sheet'); if (!sheet) return;
    const sz = SIZES[state.size] || SIZES.a5;
    const realPx = sz.w * MM;
    const avail = stage.clientWidth - 36;
    const scale = Math.min(1, avail / realPx);
    sheet.style.transform = scale < 1 ? `scale(${scale})` : '';
    sheet.style.transformOrigin = 'top center';
    stage.style.height = scale < 1 ? (sz.h * MM * scale + 20) + 'px' : '';
  }

  /* ---------- إخراج PNG بدقة 300dpi: رسم أصلي على canvas (لا foreignObject ⇒ لا تلوّث ولا فشل) ----------
     كل المقاسات أدناه بالمليمتر ثم تُحوّل إلى بكسل بـ M() — لا خلط بين وحدتين. */
  const DPI = 300;
  const MM2 = DPI / 25.4;
  const M = mm => Math.round(mm * MM2);
  const FAM = '"Tajawal","Segoe UI",Tahoma,Arial,sans-serif';
  const fnt = (mm, weight) => `${weight || 400} ${Math.round(mm * MM2)}px ${FAM}`;

  async function toDataUrl(url) {
    if (!url) return null;
    if (/^data:/.test(url)) return url;
    try {
      const r = await fetch(url, { mode: 'cors' });
      if (!r.ok) return null;
      const b = await r.blob();
      return await new Promise(res => { const fr = new FileReader(); fr.onload = () => res(String(fr.result)); fr.onerror = () => res(null); fr.readAsDataURL(b); });
    } catch (e) { return null; }
  }
  function loadImg(src) {
    return new Promise(res => { if (!src) return res(null); const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; });
  }
  function roundRect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function ctext(ctx, str, cx, cy, mmSize, color, weight) {
    ctx.fillStyle = color; ctx.font = fnt(mmSize, weight); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(str == null ? '' : str), cx, cy);
  }
  function wrapLines(ctx, text, maxPx, mmSize, weight) {
    ctx.font = fnt(mmSize, weight);
    const words = String(text || '').split(/\s+/); const lines = []; let cur = '';
    for (const w of words) { const t = cur ? cur + ' ' + w : w; if (ctx.measureText(t).width > maxPx && cur) { lines.push(cur); cur = w; } else cur = t; }
    if (cur) lines.push(cur);
    return lines.slice(0, 3);
  }
  function drawQr(ctx, url, x, y, sidePx) {
    if (typeof qrcode !== 'function' || !url) return;
    const qr = qrcode(0, 'M'); qr.addData(String(url)); qr.make();
    const n = qr.getModuleCount(); const cell = Math.floor(sidePx / (n + 8)); const off = Math.round((sidePx - cell * n) / 2);
    ctx.fillStyle = '#fff'; ctx.fillRect(x, y, sidePx, sidePx);
    ctx.fillStyle = '#0d1f19';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) ctx.fillRect(x + off + c * cell, y + off + r * cell, cell, cell);
  }
  /* أختام دائرية — rPx نصف القطر بالبكسل */
  function drawStamps(ctx, cx, cy, required, color, rPx) {
    const n = Math.min(Math.max(Number(required) || 8, 3), 12);
    const gap = rPx * 2 + M(1.4);
    const startX = cx - ((n - 1) * gap) / 2;
    for (let i = 0; i < n; i++) {
      const x = startX + i * gap;
      ctx.beginPath(); ctx.arc(x, cy, rPx, 0, Math.PI * 2);
      ctx.strokeStyle = color; ctx.lineWidth = Math.max(1.5, rPx * 0.14); ctx.stroke();
      ctx.fillStyle = '#5d6b64'; ctx.font = `600 ${Math.round(rPx * 0.95)}px ${FAM}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(i === n - 1 ? '★' : String(i + 1), x, cy);
    }
  }
  function drawDrop(ctx, cx, cy, sizePx, color) {
    const r = sizePx / 2;
    ctx.save(); ctx.translate(cx, cy);
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.strokeStyle = color; ctx.lineWidth = Math.max(1, sizePx * 0.045); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.60);
    ctx.bezierCurveTo(r * 0.46, -r * 0.10, r * 0.42, r * 0.12, r * 0.26, r * 0.36);
    ctx.lineTo(-r * 0.26, r * 0.36);
    ctx.bezierCurveTo(-r * 0.42, r * 0.12, -r * 0.46, -r * 0.10, 0, -r * 0.60);
    ctx.closePath(); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, r * 0.14, r * 0.13, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill();
    ctx.restore();
  }
  function clipCircleImage(ctx, img, cx, cy, r) {
    if (!img) return false;
    ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
    ctx.drawImage(img, cx - r, cy - r, r * 2, r * 2); ctx.restore(); return true;
  }

  async function pngBlob() {
    const sz = SIZES[state.size] || SIZES.a5;
    const W = M(sz.w), H = M(sz.h);
    const m = state.merchant || {}, pr = state.program || {}, br = state.branch || {};
    const name = m.name || gt('متجرك', 'Your store');
    const color = state.color || '#135643';
    const onColor = readable(color);
    const joinUrl = br.join_url || (location.origin + '/');
    const reward = pr.reward_text || gt('هدية مجانية بعد اكتمال الأختام', 'A free gift when your card is complete');
    const required = pr.stamps_required || 8;
    const logoImg = await loadImg(await toDataUrl(br.logo_url || m.logo_url || null));
    const photoImg = state.template === 'photo' ? await loadImg(await toDataUrl(state.cardImage || null)) : null;

    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';

    const footer = (bgColor, fgColor) => {
      const fy = H - M(6.5);
      if (bgColor) { ctx.fillStyle = bgColor; ctx.fillRect(0, H - M(13), W, M(13)); }
      ctx.fillStyle = fgColor || '#7d8b84'; ctx.font = fnt(2.5, 500); ctx.textAlign = 'start';
      ctx.fillText(joinUrl.replace(/^https?:\/\//, ''), M(6), fy);
      ctx.textAlign = 'end'; ctx.fillStyle = color; ctx.font = fnt(2.5, 800); ctx.fillText('بصمة إبداع', W - M(6), fy);
      ctx.textAlign = 'center';
    };

    if (state.template === 'minimal') {
      ctx.strokeStyle = color; ctx.lineWidth = M(0.8); ctx.strokeRect(M(4), M(4), W - M(8), H - M(8));
      const r = M(7), cx = M(8) + r, cy = M(8) + r;
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill();
      if (!clipCircleImage(ctx, logoImg, cx, cy, r - M(0.6))) ctext(ctx, name.slice(0, 1), cx, cy, 6.5, '#fff', 800);
      ctx.textAlign = 'start';
      ctx.fillStyle = '#12211b'; ctx.font = fnt(4.6, 800); ctx.fillText(name, cx + r + M(4), cy - M(1.8));
      ctx.fillStyle = '#6d7a74'; ctx.font = fnt(2.9, 500); ctx.fillText(br.name || gt('بطاقة الولاء', 'Loyalty card'), cx + r + M(4), cy + M(2.6));
      let y = M(32);
      const qs = M(50); drawQr(ctx, joinUrl, (W - qs) / 2, y, qs); y += qs + M(10);
      ctext(ctx, gt('امسح الرمز', 'Scan the code'), W / 2, y, 5, color, 800); y += M(7);
      ctext(ctx, gt('واحصل على كرت الولاء', 'and get your loyalty card'), W / 2, y, 5, color, 800); y += M(12);
      drawStamps(ctx, W / 2, y, required, color, M(3.4)); y += M(11);
      wrapLines(ctx, reward, W - M(24), 3, 500).forEach((ln, i) => ctext(ctx, ln, W / 2, y + i * M(5), 3, '#4a5a52', 500));
      footer(null);
    } else if (state.template === 'photo') {
      const phH = Math.round(H * 0.50);
      if (photoImg) {
        const s = Math.max(W / photoImg.width, phH / photoImg.height);
        ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, phH); ctx.clip();
        ctx.drawImage(photoImg, (W - photoImg.width * s) / 2, (phH - photoImg.height * s) / 2, photoImg.width * s, photoImg.height * s);
        ctx.restore();
      } else {
        const g = ctx.createLinearGradient(0, 0, W, phH); g.addColorStop(0, color); g.addColorStop(1, '#0b1712');
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, phH); drawDrop(ctx, W / 2, phH / 2, M(34), 'rgba(255,255,255,.85)');
      }
      if (br.city) {
        ctx.font = fnt(2.8, 600);
        const pw = ctx.measureText(String(br.city)).width + M(7), ph = M(8.4);
        ctx.fillStyle = 'rgba(0,0,0,.42)'; roundRect(ctx, M(6), M(6), pw, ph, ph / 2); ctx.fill();
        ctext(ctx, br.city, M(6) + pw / 2, M(6) + ph / 2, 2.8, '#fff', 600);
      }
      /* لوحة بيضاء سفلية */
      ctx.fillStyle = '#fff'; roundRect(ctx, 0, phH - M(4), W, H - phH + M(4), M(5)); ctx.fill();
      let y = phH + M(9);
      const r = M(6), lx = M(6) + r;
      ctx.beginPath(); ctx.arc(lx, y, r, 0, Math.PI * 2); ctx.fillStyle = '#f2f5f3'; ctx.fill();
      if (!clipCircleImage(ctx, logoImg, lx, y, r)) drawDrop(ctx, lx, y, r * 1.4, color);
      ctx.textAlign = 'start';
      ctx.fillStyle = '#12211b'; ctx.font = fnt(4.6, 800); ctx.fillText(name, lx + r + M(3.4), y - M(1.8));
      ctx.fillStyle = '#6d7a74'; ctx.font = fnt(2.8, 500); ctx.fillText(br.name || '', lx + r + M(3.4), y + M(2.8));
      y += r + M(5);
      const qs = M(36); const qx = M(6), qy = y;
      ctx.strokeStyle = '#e2e8e4'; ctx.lineWidth = M(0.5); roundRect(ctx, qx - M(1.4), qy - M(1.4), qs + M(2.8), qs + M(2.8), M(2.5)); ctx.stroke();
      drawQr(ctx, joinUrl, qx, qy, qs);
      const tx = qx + qs + M(6), tw = W - tx - M(6);
      ctx.textAlign = 'start'; ctx.fillStyle = color; ctx.font = fnt(4.2, 800);
      ctx.fillText(gt('امسح · سجّل · اجمع', 'Scan · Join · Collect'), tx, qy + M(5));
      wrapLines(ctx, reward, tw, 2.8, 500).forEach((ln, i) => { ctx.fillStyle = '#4a5a52'; ctx.font = fnt(2.8, 500); ctx.fillText(ln, tx, qy + M(12) + i * M(4.8)); });
      drawStamps(ctx, tx + tw / 2, qy + qs - M(4), required, color, M(2.8));
      footer('#f7f4ec');
    } else {
      const headH = M(22);
      ctx.fillStyle = color; ctx.fillRect(0, 0, W, headH);
      drawDrop(ctx, W - M(11), headH / 2, M(11), onColor);
      ctx.textAlign = 'end'; ctx.fillStyle = onColor; ctx.font = fnt(5, 800); ctx.fillText('بصمة إبداع', W - M(20), headH * 0.40);
      ctx.globalAlpha = 0.88; ctx.font = fnt(2.6, 500);
      ctx.fillText(gt('كرت ولاء يعيش في محفظة جوال عميلك', 'Loyalty card in your customer phone'), W - M(20), headH * 0.68); ctx.globalAlpha = 1;
      /* الجسم */
      const bodyTop = headH + M(9);
      const r = M(11), cx = W / 2, cy = bodyTop + r;
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
      ctx.strokeStyle = color; ctx.lineWidth = M(0.8); ctx.stroke();
      if (!clipCircleImage(ctx, logoImg, cx, cy, r - M(0.5))) ctext(ctx, name.slice(0, 1), cx, cy, 10, color, 800);
      let y = cy + r + M(8);
      ctext(ctx, name, cx, y, 5.4, '#12211b', 800); y += M(7);
      if (br.name || br.city) { ctext(ctx, br.name || br.city, cx, y, 2.9, '#6d7a74', 500); y += M(7); }
      y += M(3);
      drawStamps(ctx, cx, y, required, color, M(3.2)); y += M(12);
      const lines = wrapLines(ctx, reward, W * 0.82, 3, 500);
      lines.forEach((ln, i) => ctext(ctx, ln, cx, y + i * M(5), 3, '#33463d', 500));
      y += lines.length * M(5) + M(6);
      const qs = Math.min(M(44), W - M(24));
      const qx = (W - qs) / 2;
      ctx.strokeStyle = '#dfe6e1'; ctx.lineWidth = M(0.6); roundRect(ctx, qx - M(2), y - M(2), qs + M(4), qs + M(4), M(3)); ctx.stroke();
      drawQr(ctx, joinUrl, qx, y, qs); y += qs + M(8);
      ctext(ctx, gt('امسح الرمز بكاميرا جوالك', 'Scan with your phone camera'), cx, y, 3.1, '#12211b', 700); y += M(6);
      ctext(ctx, gt('١ مسح · ٢ تسجيل · ٣ جمع الأختام', '1 Scan · 2 Join · 3 Collect stamps'), cx, y, 2.6, '#7d8b84', 500);
      /* شريط سفلي بلون الهوية الخفيف */
      ctx.fillStyle = '#f7f4ec'; ctx.fillRect(0, H - M(62), W, M(62) * 0);
      footer('#f7f4ec');
    }
    return await new Promise(res => cv.toBlob(b => res(b), 'image/png'));
  }

  async function download() {
    try {
      const b = await pngBlob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(b);
      a.download = `basma-poster-${state.size}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    } catch (e) { if (window.toast) toast(gt('تعذّر إنشاء الصورة — استخدم زر الطباعة ثم «حفظ كـ PDF»', 'Could not build the image — use Print → Save as PDF'), 'bad'); }
  }

  async function share() {
    const sz = SIZES[state.size] || SIZES.a5;
    const text = gt(`بطاقة QR جاهزة للطباعة (${sz.label}) — لصالح ${(state.merchant || {}).name || ''}\n${(state.branch || {}).join_url || ''}`,
      `Print-ready QR card (${sz.label}) for ${(state.merchant || {}).name || ''}\n${(state.branch || {}).join_url || ''}`);
    try {
      const blob = await pngBlob();
      const file = new File([blob], `basma-poster-${state.size}.png`, { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], text });
        return;
      }
      /* بديل: نزّل الصورة ثم افتح واتساب بنص جاهز */
      await download();
      window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank');
    } catch (e) {
      window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank');
    }
  }

  window.BasmaPoster = { state, render, fitStage, download, share, SIZES, TEMPLATES, writePrint() { render(); window.print(); }, setData(d) { Object.assign(state, d); render(); fitStage(); } };
})();
