/* بصمة إبداع · مكوّن الموقع الجغرافي عالي الدقة
   خريطة Leaflet مستضافة محليًا + بلاطات OpenStreetMap + تحديد GPS + إدخال يدوي متحقَّق.
   يُستخدم في: تسجيل المزوّد، تحرير فروع التاجر، وعرض الموقع للعميل.
   لا مفاتيح API ولا خدمات مدفوعة. الإحداثيات تُخزَّن بسبع خانات عشرية (≈1 سم). */
(function () {
  'use strict';
  const AR = () => (typeof LANG === 'undefined' ? true : LANG !== 'en');
  const gt = (ar, en) => (AR() ? ar : en);
  const escHtml = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const VENDOR = '/assets/vendor/leaflet/';

  /* ---- تحميل Leaflet مرة واحدة عند الحاجة فقط ---- */
  let leafletPromise = null;
  function loadLeaflet() {
    if (window.L) return Promise.resolve(window.L);
    if (leafletPromise) return leafletPromise;
    leafletPromise = new Promise((resolve, reject) => {
      const css = document.createElement('link');
      css.rel = 'stylesheet'; css.href = VENDOR + 'leaflet.css';
      document.head.appendChild(css);
      const js = document.createElement('script');
      js.src = VENDOR + 'leaflet.js'; js.async = true;
      js.onload = () => (window.L ? resolve(window.L) : reject(new Error('leaflet_missing')));
      js.onerror = () => reject(new Error('leaflet_load_failed'));
      document.head.appendChild(js);
    });
    return leafletPromise;
  }

  /* ---- أدوات جغرافية عامة ---- */
  const round7 = n => Math.round(Number(n) * 1e7) / 1e7;
  function validCoord(v, kind) {
    const lim = kind === 'lat' ? 90 : 180;
    const n = Number(v);
    if (v === '' || v === null || v === undefined || !Number.isFinite(n)) return null;
    if (n < -lim || n > lim) return null;
    return round7(n);
  }
  function directionsUrl(lat, lng, label) {
    const q = `${lat},${lng}`;
    const name = label ? `(${label})` : '';
    /* رابط عالمي يفتح تطبيق الخرائط الافتراضي على الجهاز */
    return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(q)}&travelmode=driving`;
  }
  function mapViewUrl(lat, lng) { return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`; }
  /* مسافة بالأمتار (Haversine) — لترتيب الفروع الأقرب */
  function distanceM(lat1, lng1, lat2, lng2) {
    const R = 6371000, toRad = d => (d * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1), dLng = toRad(lng2 - lng1);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    return Math.round(2 * R * Math.asin(Math.sqrt(a)));
  }
  function fmtDistance(m) {
    if (m == null) return '';
    return m < 1000 ? (AR() ? `${m} م` : `${m} m`) : (AR() ? `${(m / 1000).toFixed(1)} كم` : `${(m / 1000).toFixed(1)} km`);
  }
  function accuracyChip(acc) {
    if (acc == null) return { cls: '', text: gt('دقة غير معروفة', 'Accuracy unknown') };
    const a = Math.round(acc);
    if (a <= 20) return { cls: 'ok', text: gt(`دقة عالية ±${a} م`, `High accuracy ±${a} m`) };
    if (a <= 100) return { cls: 'warn', text: gt(`دقة متوسطة ±${a} م`, `Medium accuracy ±${a} m`) };
    return { cls: 'bad', text: gt(`دقة منخفضة ±${a} م — حرّك الدبوس يدويًا`, `Low accuracy ±${a} m — drag the pin`) };
  }
  const SOURCE_LABEL = { gps: ['تحديد تلقائي (GPS)', 'GPS fix'], map: ['اختيار على الخريطة', 'Picked on map'], manual: ['إدخال يدوي', 'Manual entry'] };

  /* ---- بطاقة موقع للقراءة فقط (عميل/كاشير) ---- */
  function staticCard(o) {
    const { name, city, address, lat, lng, distance } = o || {};
    if (lat == null || lng == null) return '';
    const addr = [address, city].filter(Boolean).join(' · ');
    const dist = distance != null ? `<span class="geo-chip gold">📏 ${escHtml(fmtDistance(distance))}</span>` : '';
    return `<div class="geo-static">
      <h4>📍 ${escHtml(name || gt('موقع الفرع', 'Branch location'))}</h4>
      <div class="addr">${escHtml(addr || gt('الموقع محدّد على الخريطة', 'Location pinned on the map'))}</div>
      <div class="geo-actions">
        <a class="geo-btn primary" href="${escHtml(directionsUrl(lat, lng, name))}" target="_blank" rel="noopener">🧭 ${gt('الاتجاهات', 'Directions')}</a>
        <a class="geo-btn" href="${escHtml(mapViewUrl(lat, lng))}" target="_blank" rel="noopener">🗺️ ${gt('عرض الخريطة', 'View map')}</a>
        ${dist}
        ${o.askDistance && distance == null ? `<button type="button" class="geo-btn" data-geo-dist="${lat},${lng}">📏 ${gt('كم يبعد عنّي؟', 'How far is it?')}</button>` : ''}
      </div>
      ${o.askDistance ? `<div class="geo-note" style="padding:10px 0 0">${gt('يُستخدم موقعك مرة واحدة عند الضغط فقط لحساب المسافة — لا يُحفظ ولا يُرسل لأي جهة.', 'Your location is used once, only when you tap, to compute the distance — never stored or sent anywhere.')}</div>` : ''}
    </div>`;
  }

  /* حساب المسافة عند الطلب فقط (لا تتبّع ولا تخزين) */
  document.addEventListener('click', ev => {
    const btn = ev.target.closest && ev.target.closest('[data-geo-dist]');
    if (!btn) return;
    if (!navigator.geolocation) { btn.textContent = gt('غير مدعوم في هذا المتصفح', 'Not supported here'); return; }
    const [la, ln] = btn.dataset.geoDist.split(',').map(Number);
    const label = btn.textContent; btn.disabled = true; btn.textContent = gt('جارٍ الحساب…', 'Measuring…');
    navigator.geolocation.getCurrentPosition(pos => {
      const d = distanceM(pos.coords.latitude, pos.coords.longitude, la, ln);
      btn.disabled = false; btn.textContent = '📏 ' + fmtDistance(d);
      btn.classList.add('gold');
    }, () => { btn.disabled = false; btn.textContent = label; if (typeof toast === 'function') toast(gt('تعذّر تحديد موقعك — تحقّق من إذن الموقع', 'Could not get your location — check the permission'), 'bad'); },
    { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 });
  });

  /* ---- المُنتقي التفاعلي ---- */
  function mount(el, opts) {
    opts = opts || {};
    const state = {
      lat: validCoord(opts.lat, 'lat'),
      lng: validCoord(opts.lng, 'lng'),
      address: opts.address || '',
      source: opts.source || null,
      accuracy: opts.accuracy == null ? null : Number(opts.accuracy)
    };
    const compact = !!opts.compact;
    const startLat = state.lat != null ? state.lat : 24.7136; /* الرياض — مركز افتراضي للعرض فقط، لا يُحفظ */
    const startLng = state.lng != null ? state.lng : 46.6753;
    const hasFix = state.lat != null && state.lng != null;

    el.innerHTML = `<div class="geo-wrap">
      <div class="geo-bar">
        <button type="button" class="geo-btn primary" data-act="gps">📍 ${gt('موقعي الحالي', 'Use my location')}</button>
        <button type="button" class="geo-btn" data-act="center">🎯 ${gt('توسيط الخريطة', 'Center map')}</button>
        <span class="spacer"></span>
        <span class="geo-chip" data-el="accChip">${gt('لم يُحدَّد بعد', 'Not set yet')}</span>
      </div>
      <div class="geo-search">
        <input type="search" data-el="search" autocomplete="off" placeholder="${gt('ابحث عن عنوان أو حي أو معلم… مثال: طريق الكورنيش، الدمام', 'Search an address, district or landmark… e.g. Corniche Rd, Dammam')}">
        <button type="button" class="geo-btn" data-act="search">🔎 ${gt('بحث', 'Search')}</button>
        <div class="geo-results" data-el="results" hidden></div>
      </div>
      <div class="geo-map${compact ? ' compact' : ''}" data-el="map">
        <div class="geo-map-fallback" data-el="fallback">${gt('جارٍ تحميل الخريطة…', 'Loading map…')}</div>
        <div class="geo-pin-hint">${gt('انقر على الخريطة أو اسحب الدبوس لتحديد الموقع بدقة', 'Click the map or drag the pin to set the exact spot')}</div>
      </div>
      <div class="geo-fields">
        <div class="geo-row">
          <div class="geo-field"><label>${gt('خط العرض (Latitude)', 'Latitude')}</label>
            <input class="mono" data-el="lat" type="number" step="0.0000001" min="-90" max="90" dir="ltr" inputmode="decimal" placeholder="26.4367000" value="${state.lat != null ? state.lat : ''}"></div>
          <div class="geo-field"><label>${gt('خط الطول (Longitude)', 'Longitude')}</label>
            <input class="mono" data-el="lng" type="number" step="0.0000001" min="-180" max="180" dir="ltr" inputmode="decimal" placeholder="50.1030000" value="${state.lng != null ? state.lng : ''}"></div>
        </div>
        <div class="geo-field"><label>${gt('العنوان (شارع / حي / معلم قريب)', 'Address (street / district / landmark)')}</label>
          <input data-el="addr" type="text" maxlength="300" placeholder="${gt('مثال: طريق الكورنيش، حي الشاطئ، بجوار…', 'e.g. Corniche Rd, Ash Shati district, next to…')}" value="${escHtml(state.address)}"></div>
      </div>
      <div class="geo-meta">
        <span class="geo-chip" data-el="srcChip">${gt('المصدر: غير محدد', 'Source: unset')}</span>
        <span class="geo-chip" data-el="precChip">${gt('الدقة المخزّنة: 7 خانات ≈ 1 سم', 'Stored precision: 7 decimals ≈ 1 cm')}</span>
        <a class="geo-btn" data-el="open" href="#" target="_blank" rel="noopener" hidden>🗺️ ${gt('افتح في الخرائط', 'Open in Maps')}</a>
        <button type="button" class="geo-btn" data-el="rev">📮 ${gt('استخراج العنوان', 'Fetch address')}</button>
        <button type="button" class="geo-btn" data-el="copy">📋 ${gt('نسخ الإحداثيات', 'Copy coordinates')}</button>
      </div>
      <div class="geo-err" data-el="err"></div>
      <div class="geo-note">${gt('لأعلى دقة: استخدم «موقعي الحالي» وأنت واقف عند باب المتجر، ثم اضبط الدبوس على المبنى نفسه. لا نحفظ موقعك الشخصي — نحفظ موقع الفرع فقط.', 'For best accuracy: use “Use my location” while standing at the store entrance, then fine-tune the pin onto the building. We store the branch location only, never your personal location.')}</div>
    </div>`;

    const q = s => el.querySelector(`[data-el="${s}"]`);
    const latI = q('lat'), lngI = q('lng'), addrI = q('addr'), errBox = q('err');
    const accChip = q('accChip'), srcChip = q('srcChip'), openA = q('open'), copyB = q('copy');
    const mapBox = q('map'), fallback = q('fallback');
    const searchI = q('search'), resultsBox = q('results'), revB = q('rev');
    let map = null, marker = null, circle = null, L = null;

    function emit() { if (typeof opts.onChange === 'function') opts.onChange(get()); }
    function get() {
      return {
        lat: state.lat, lng: state.lng,
        address: addrI.value.trim(),
        location_source: state.source,
        location_accuracy_m: state.accuracy
      };
    }
    function validate() {
      const la = latI.value.trim(), ln = lngI.value.trim();
      let msg = '';
      const okLat = validCoord(la, 'lat'), okLng = validCoord(ln, 'lng');
      latI.setAttribute('aria-invalid', la !== '' && okLat === null ? 'true' : 'false');
      lngI.setAttribute('aria-invalid', ln !== '' && okLng === null ? 'true' : 'false');
      if (la === '' || ln === '') msg = gt('حدّد خط العرض وخط الطول قبل الحفظ.', 'Set both latitude and longitude before saving.');
      else if (okLat === null) msg = gt('خط العرض غير صالح — بين -90 و90.', 'Invalid latitude — must be between -90 and 90.');
      else if (okLng === null) msg = gt('خط الطول غير صالح — بين -180 و180.', 'Invalid longitude — must be between -180 and 180.');
      else if (okLat === 0 && okLng === 0) msg = gt('الإحداثيات (0,0) غير صالحة.', 'Coordinates (0,0) are not valid.');
      errBox.textContent = msg;
      return msg === '';
    }
    function paint() {
      const a = accuracyChip(state.accuracy);
      accChip.className = 'geo-chip ' + a.cls;
      accChip.textContent = state.lat == null ? gt('لم يُحدَّد بعد', 'Not set yet') : a.text;
      const sl = SOURCE_LABEL[state.source];
      srcChip.textContent = sl ? (gt('المصدر: ', 'Source: ') + (AR() ? sl[0] : sl[1])) : gt('المصدر: غير محدد', 'Source: unset');
      const ok = state.lat != null && state.lng != null;
      openA.hidden = !ok;
      if (ok) openA.href = mapViewUrl(state.lat, state.lng);
      copyB.disabled = !ok;
    }
    function apply(lat, lng, source, accuracy, moveMap) {
      state.lat = lat; state.lng = lng;
      if (source) state.source = source;
      if (accuracy !== undefined) state.accuracy = accuracy;
      latI.value = lat == null ? '' : lat;
      lngI.value = lng == null ? '' : lng;
      if (map && marker && lat != null && lng != null) {
        marker.setLatLng([lat, lng]);
        if (circle) circle.setLatLng([lat, lng]);
        if (state.accuracy && circle) circle.setRadius(Math.max(state.accuracy, 5));
        if (moveMap) map.setView([lat, lng], Math.max(map.getZoom(), 17));
      }
      paint(); validate(); emit();
    }

    /* إدخال يدوي */
    const onInput = () => {
      const la = validCoord(latI.value, 'lat'), ln = validCoord(lngI.value, 'lng');
      if (la !== null && ln !== null) apply(la, ln, 'manual', state.accuracy, true);
      else { state.lat = la; state.lng = ln; paint(); validate(); emit(); }
    };
    latI.addEventListener('input', onInput);
    lngI.addEventListener('input', onInput);
    addrI.addEventListener('input', () => { validate(); emit(); });

    /* GPS عالي الدقة */
    el.querySelector('[data-act="gps"]').addEventListener('click', ev => {
      const btn = ev.currentTarget;
      if (!navigator.geolocation) { errBox.textContent = gt('المتصفح لا يدعم تحديد الموقع — استخدم الخريطة أو الإدخال اليدوي.', 'Geolocation is not supported — use the map or manual entry.'); return; }
      btn.disabled = true; const old = btn.textContent; btn.textContent = gt('جارٍ التحديد…', 'Locating…');
      navigator.geolocation.getCurrentPosition(
        pos => {
          btn.disabled = false; btn.textContent = old;
          const la = round7(pos.coords.latitude), ln = round7(pos.coords.longitude);
          apply(la, ln, 'gps', pos.coords.accuracy != null ? Math.round(pos.coords.accuracy * 10) / 10 : null, true);
        },
        err => {
          btn.disabled = false; btn.textContent = old;
          errBox.textContent = err && err.code === 1
            ? gt('تم رفض إذن الموقع. فعّله من إعدادات المتصفح أو حدّد الموقع على الخريطة.', 'Location permission denied. Enable it or pick the spot on the map.')
            : gt('تعذّر تحديد الموقع. حدّد الموقع على الخريطة يدويًا.', 'Could not get your location. Pick the spot on the map instead.');
        },
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
      );
    });
    el.querySelector('[data-act="center"]').addEventListener('click', () => {
      if (map && state.lat != null && state.lng != null) map.setView([state.lat, state.lng], 18);
    });
    copyB.addEventListener('click', async () => {
      const txt = `${state.lat},${state.lng}`;
      try { await navigator.clipboard.writeText(txt); } catch { const ta = document.createElement('textarea'); ta.value = txt; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); }
      if (typeof toast === 'function') toast(gt('نُسخت الإحداثيات', 'Coordinates copied'), 'ok');
    });

    /* بحث العناوين (Nominatim / OpenStreetMap — مجاني بلا مفتاح، طلب واحد في الثانية) */
    let lastCall = 0, searching = false;
    async function nominatim(url) {
      const wait = Math.max(0, 1100 - (Date.now() - lastCall));
      if (wait) await new Promise(r => setTimeout(r, wait));
      lastCall = Date.now();
      const r = await fetch(url, { headers: { 'Accept-Language': AR() ? 'ar' : 'en' } });
      if (!r.ok) throw new Error('geo_lookup_failed');
      return r.json();
    }
    function hideResults() { resultsBox.hidden = true; resultsBox.innerHTML = ''; }
    async function doSearch() {
      const term = searchI.value.trim();
      if (term.length < 3 || searching) return;
      searching = true; resultsBox.hidden = false;
      resultsBox.innerHTML = `<div class="geo-res-note">${gt('جارٍ البحث…', 'Searching…')}</div>`;
      try {
        const rows = await nominatim(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&addressdetails=1&q=${encodeURIComponent(term)}`);
        if (!rows.length) { resultsBox.innerHTML = `<div class="geo-res-note">${gt('لا نتائج — جرّب اسم الحي أو المدينة، أو حدّد الموقع على الخريطة.', 'No results — try the district or city name, or pin it on the map.')}</div>`; return; }
        resultsBox.innerHTML = rows.map((x, i) => `<button type="button" class="geo-res" data-i="${i}">
          <span class="t">${escHtml(x.display_name)}</span>
          <span class="c mono">${round7(x.lat)}, ${round7(x.lon)}</span></button>`).join('');
        resultsBox.querySelectorAll('.geo-res').forEach(btn => btn.addEventListener('click', () => {
          const x = rows[Number(btn.dataset.i)];
          const la = round7(x.lat), ln = round7(x.lon);
          if (!addrI.value.trim()) addrI.value = String(x.display_name || '').slice(0, 300);
          apply(la, ln, 'map', null, true);
          if (map) map.setView([la, ln], 18);
          if (marker) marker.setOpacity(1);
          hideResults(); searchI.value = '';
        }));
      } catch { resultsBox.innerHTML = `<div class="geo-res-note">${gt('تعذّر البحث الآن — حدّد الموقع على الخريطة أو أدخل الإحداثيات.', 'Search unavailable — pin the location on the map or enter coordinates.')}</div>`; }
      finally { searching = false; }
    }
    el.querySelector('[data-act="search"]').addEventListener('click', doSearch);
    searchI.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); doSearch(); } if (e.key === 'Escape') hideResults(); });
    searchI.addEventListener('input', () => { if (searchI.value.trim().length >= 4) { clearTimeout(searchI.__t); searchI.__t = setTimeout(doSearch, 900); } else hideResults(); });
    revB.addEventListener('click', async () => {
      if (state.lat == null || state.lng == null) { errBox.textContent = gt('حدّد الموقع أولًا ثم استخرج العنوان.', 'Pin the location first, then fetch the address.'); return; }
      revB.disabled = true; const old = revB.textContent; revB.textContent = gt('جارٍ الجلب…', 'Fetching…');
      try {
        const x = await nominatim(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&addressdetails=1&lat=${state.lat}&lon=${state.lng}`);
        if (x && x.display_name) { addrI.value = String(x.display_name).slice(0, 300); emit(); if (typeof toast === 'function') toast(gt('حُدّث العنوان — راجعه واحفظ', 'Address filled — review and save'), 'ok'); }
        else errBox.textContent = gt('لا عنوان مسجّل لهذه النقطة — اكتب العنوان يدويًا.', 'No address recorded for this point — type it manually.');
      } catch { errBox.textContent = gt('تعذّر جلب العنوان الآن — اكتبه يدويًا.', 'Could not fetch the address — type it manually.'); }
      finally { revB.disabled = false; revB.textContent = old; }
    });

    /* الخريطة */
    loadLeaflet().then(lib => {
      L = lib;
      fallback.remove();
      map = L.map(mapBox, { zoomControl: true, attributionControl: true }).setView([startLat, startLng], hasFix ? 17 : 11);
      const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19, attribution: '&copy; OpenStreetMap'
      });
      let tileErr = 0;
      tiles.on('tileerror', () => { if (++tileErr === 4) errBox.textContent = gt('تعذّر تحميل صور الخريطة (اتصال الشبكة). يمكنك ضبط الإحداثيات يدويًا والحفظ.', 'Map tiles failed to load (network). You can still set coordinates manually and save.'); });
      tiles.addTo(map);
      const icon = L.icon({
        iconUrl: VENDOR + 'images/marker-icon.png', iconRetinaUrl: VENDOR + 'images/marker-icon-2x.png',
        shadowUrl: VENDOR + 'images/marker-shadow.png', iconSize: [25, 41], iconAnchor: [12, 41], popupAnchor: [1, -34], shadowSize: [41, 41]
      });
      marker = L.marker([startLat, startLng], { draggable: true, icon, autoPan: true }).addTo(map);
      if (!hasFix) marker.setOpacity(0.45);
      circle = L.circle([startLat, startLng], { radius: state.accuracy || 15, color: '#135643', weight: 1, fillColor: '#135643', fillOpacity: 0.08 }).addTo(map);
      marker.on('dragend', () => { const p = marker.getLatLng(); marker.setOpacity(1); apply(round7(p.lat), round7(p.lng), 'map', state.accuracy, false); });
      map.on('click', e => { marker.setOpacity(1); apply(round7(e.latlng.lat), round7(e.latlng.lng), 'map', state.accuracy, false); });
      setTimeout(() => map.invalidateSize(), 120);
    }).catch(() => {
      fallback.textContent = gt('الخريطة غير متاحة الآن — أدخل الإحداثيات يدويًا أو استخدم «موقعي الحالي».', 'Map unavailable — enter coordinates manually or use “Use my location”.');
    });

    paint(); validate();
    return {
      get,
      validate,
      set(o) { apply(validCoord(o.lat, 'lat'), validCoord(o.lng, 'lng'), o.source || state.source, o.accuracy, true); if (o.address !== undefined) addrI.value = o.address; },
      reset() {
        state.lat = null; state.lng = null; state.source = null; state.accuracy = null;
        latI.value = ''; lngI.value = ''; addrI.value = ''; errBox.textContent = '';
        latI.setAttribute('aria-invalid', 'false'); lngI.setAttribute('aria-invalid', 'false');
        if (marker) marker.setOpacity(0.45);
        if (circle) circle.setRadius(15);
        paint(); emit();
      },
      refresh() { if (map) setTimeout(() => map.invalidateSize(), 60); },
      destroy() { if (map) map.remove(); el.innerHTML = ''; }
    };
  }

  window.BasmaGeo = { mount, staticCard, directionsUrl, mapViewUrl, distanceM, fmtDistance, validCoord, round7 };
})();
