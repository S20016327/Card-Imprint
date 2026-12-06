#!/usr/bin/env bash
# ══════════════════════════════════════════════════════════════════════════════
#  تفعيل النطاق في التطبيق — أمر واحد، بعد شراء النطاق وربطه في Vercel.
#  الاستخدام:
#     bash tools/set-domain.sh imprint-cr.com
#  يفعل ثلاثًا: يستبدل اسم vercel.app في كل صفحات HTML والخريطة،
#  يُضيف redirect دائم من النطاق القديم إلى الجديد في vercel.json، ثم يُذكّرك بالنشر.
# ══════════════════════════════════════════════════════════════════════════════
set -euo pipefail
NEW="${1:-}"
OLD="basma-portal-imprint-cr.vercel.app"
if [ -z "$NEW" ]; then echo "الاستخدام: bash tools/set-domain.sh imprint-cr.com"; exit 1; fi
if ! echo "$NEW" | grep -qE '^[a-z0-9.-]+\.[a-z]{2,}$'; then echo "نطاق غير صالح: $NEW"; exit 1; fi
echo "→ استبدال $OLD  بـ  $NEW"
grep -rl "$OLD" --include='*.html' --include='*.xml' --include='*.txt' . 2>/dev/null | grep -v node_modules | while read -r f; do
  sed -i "s|${OLD}|${NEW}|g" "$f"; echo "   ✓ $f"
done
node -e '
const fs=require("fs");const p="vercel.json";const d=JSON.parse(fs.readFileSync(p,"utf8"));
const OLD="basma-portal-imprint-cr.vercel.app", NEW=process.argv[1];
d.routes = d.routes.filter(r=>!(r.has&&r.has.some(h=>h.value===OLD)));
d.routes.unshift({src:"/(.*)",has:[{type:"host",value:OLD}],status:308,dest:`https://${NEW}/$1`});
fs.writeFileSync(p, JSON.stringify(d,null,2));
console.log("   ✓ vercel.json: redirect 308 من "+OLD);
' "$NEW"
python3 -c "
import sys
n=sys.argv[1]
t=open('robots.txt').read()
import re
t=re.sub(r'Sitemap: .*', 'Sitemap: https://'+n+'/sitemap.xml', t)
open('robots.txt','w').write(t)
print('   ✓ robots.txt')
" "$NEW"
echo ""
echo "الخطوة التالية — النشر:"
echo "  git add -A && git commit -m 'domain: $NEW' && git push"
echo "ثم في Vercel: Settings → Domains → أضف $NEW واسمح بالـ redirect."
