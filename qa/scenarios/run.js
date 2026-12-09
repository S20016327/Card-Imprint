'use strict';
/* مشغّل السيناريوهات — يطبع تقريرًا عربيًا مقروءًا ويُخرج JSON للتحويل إلى HTML. */
const fs = require('fs');
const path = require('path');
const { suite } = require('./suite.js');

const ONLY = process.argv[2] || '';
const OUT_JSON = process.argv[3] || path.join(__dirname, 'last-run.json');

(async () => {
  console.log('\n' + '═'.repeat(78));
  console.log('  سيناريوهات بصمة إبداع — تشغيل كامل على الخادم الحقيقي');
  console.log('═'.repeat(78) + '\n');

  const results = await suite.run(ONLY);
  let totalSteps = 0, okSteps = 0;

  for (const r of results) {
    const good = r.steps.filter(s => s.ok).length;
    totalSteps += r.steps.length; okSteps += good;
    const icon = r.ok ? '✅' : '❌';
    console.log(`${icon} ${r.name}`);
    console.log(`   ${r.meta.v} · ${r.meta.surf} · ${good}/${r.steps.length} خطوة · ${r.ms}ms`);
    if (!r.ok) {
      for (const s of r.steps.filter(x => !x.ok)) {
        console.log(`     ✗ ${s.label}`);
        console.log(`        متوقع: ${s.expect}  ·  حصلنا: ${String(s.got).slice(0, 90)}${s.note ? '  ·  ' + s.note : ''}`);
      }
      if (r.error) console.log(`     ⚠ استثناء: ${r.error}`);
    }
    console.log('');
  }

  const scenariosOk = results.filter(r => r.ok).length;
  console.log('─'.repeat(78));
  console.log(`  السيناريوهات: ${scenariosOk}/${results.length} ناجح`);
  console.log(`  الخطوات:      ${okSteps}/${totalSteps} ناجح`);
  console.log('─'.repeat(78) + '\n');

  fs.writeFileSync(OUT_JSON, JSON.stringify({ at: new Date().toISOString(), scenariosOk, totalScenarios: results.length, okSteps, totalSteps, results }, null, 1));
  console.log(`  التقرير: ${OUT_JSON}\n`);
  process.exit(scenariosOk === results.length ? 0 : 1);
})();
