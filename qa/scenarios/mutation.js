'use strict';
/* ═══════════════════════════════════════════════════════════════════════════════
   اختبار الطفرة — «من يحرس الحارس؟»

   حزمة اختبار خضراء لا تعني شيئًا إن كانت لا تفشل حين يُكسر الكود.
   هذا الملف يكسر الخادم عمدًا في ٥ مواضع معروفة، ويتأكد أن الحزمة تصطاد
   كل كسر. إن نجحت الحزمة وكسرٌ قائم → الحزمة أغفلت شيئًا، وهذا ما نبحث عنه.

   التشغيل: node qa/scenarios/mutation.js
   ═══════════════════════════════════════════════════════════════════════════════ */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const ROOT = path.resolve(__dirname, '../..');
const SERVER = path.join(ROOT, 'server.js');
const BACKUP = path.join('/tmp', 'server.js.mutation-backup');

const MUTATIONS = [
  {
    name: 'حاجز اكتمال الكرت (لا ٩/٨)',
    find: 'if (cntN >= reqN) {',
    replace: 'if (cntN >= reqN + 5) {',
    scenario: 'S06',
    catches: 'منع تجاوز الحد',
  },
  {
    name: 'فحص «أدوار الفريق» في سطح الكاشير',
    find: "await requireFeature(merchant, 'team_roles', 'أدوار الفريق لم تعد متاحة في باقة المتجر');",
    replace: '',
    scenario: 'S06',
    catches: 'سحب «أدوار الفريق»',
  },
  {
    name: 'فلتر الفترة السابقة في المقارنة الشهرية',
    find: 'created_at=gte.${sincePrev}&created_at=lt.${sinceNow}`).catch',
    replace: 'created_at=gte.${sincePrev}`).catch',
    scenario: 'S01',
    catches: 'أختام الفترة السابقة',
  },
  {
    name: 'فلتر voided_at (الأختام الملغاة تُحسب)',
    find: 'stamps?merchant_id=eq.${merchantId}&voided_at=is.null&select=id,created_at&created_at=gte.${sinceNow}',
    replace: 'stamps?merchant_id=eq.${merchantId}&select=id,created_at&created_at=gte.${sinceNow}',
    scenario: 'S01',
    catches: '',
    optional: true,
  },
  {
    /* ملاحظة صادقة: تغيير جذر المسار في سطر واحد لا يكسر شيئًا، لأن سطح
       التاجر يُعاد فتحه في 2719 ويُعيد requireRole('merchant') فيرفض الكاشير.
       فهذه الطفرة تُكتب على شكل «فتح الباب» فعليًا: تجاوز الفحص في المسار
       الحقيقي — وهي الطريقة الواقعية التي يقع بها هذا الخطأ. */
    name: 'تسريب دور: تمرير جلسة الكاشير كأنها مالك',
    find: "const s = await requireRole(req, 'merchant'); const mid = s.merchant_id;",
    replace: "const s = (req.headers.cookie || '').includes('basma_portal_staff') ? { sub: 'x', merchant_id: (await requireRole(req, 'staff')).merchant_id } : await requireRole(req, 'merchant'); const mid = s.merchant_id;",
    scenario: 'S06',
    catches: 'عزل الكاشير',
  },
];

function run(scenario) {
  try {
    execSync(`node qa/scenarios/run.js ${scenario}`, { cwd: ROOT, stdio: 'pipe', timeout: 120000 });
    return { ok: true, out: '' };
  } catch (e) {
    return { ok: false, out: String(e.stdout || '') };
  }
}

(async () => {
  console.log('\n' + '═'.repeat(70));
  console.log('  اختبار الطفرة — هل تصطاد الحزمة الكسر؟');
  console.log('═'.repeat(70) + '\n');

  fs.copyFileSync(SERVER, BACKUP);
  let caught = 0, total = 0, missed = [], skipped = [];

  try {
    for (const m of MUTATIONS) {
      const src = fs.readFileSync(BACKUP, 'utf8');
      if (!src.includes(m.find)) {
        console.log(`⏭  ${m.name} — النص المستهدف غير موجود (تغيّر الكود؟)`);
        skipped.push(m.name);
        continue;
      }
      total++;
      fs.writeFileSync(SERVER, src.replace(m.find, m.replace));
      const r = run(m.scenario);
      const icon = r.ok ? '🔴 لم تُصطَد' : '✅ اصطادتها';
      console.log(`${icon} · ${m.name}`);
      if (!r.ok) {
        caught++;
        const line = String(r.out).split('\n').find(l => l.includes('✗'));
        if (line) console.log(`      ${line.trim().slice(0, 90)}`);
      } else {
        missed.push(m.name);
      }
      fs.copyFileSync(BACKUP, SERVER);
    }
  } finally {
    fs.copyFileSync(BACKUP, SERVER);
  }

  console.log('\n' + '─'.repeat(70));
  console.log(`  اصطادت الحزمة ${caught}/${total} كسرًا متعمّدًا`);
  if (missed.length) console.log(`  ⚠ كسور مرّت بصمت: ${missed.join(' · ')}`);
  console.log('─'.repeat(70) + '\n');
  process.exit(missed.length === 0 ? 0 : 1);
})();
