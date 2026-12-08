#!/usr/bin/env bash
# -*- coding: utf-8 -*-
# رفع التزام v80 إلى GitHub — يُشغَّل بيدك، ولا يخزّن الرمز في أي ملف.
#
# الاستخدام:
#   GH_TOKEN=<رمز-جيت-هب> bash رفع-إلى-جيت-هب.sh
#
# الرمز المطلوب: Fine-grained token على مستودع S20016327/Card-Imprint
#   بصلاحية واحدة فقط: Contents = Read and write
#   (أو Classic token بصلاحية repo)
#
# بعد نجاح الرفع، Vercel مرتبط بالمستودع وسينشر تلقائيًا من فرع main.

set -euo pipefail

REPO="S20016327/Card-Imprint"
BRANCH="main"
EXPECTED="00a2aaa"   # التزام حزمة الأتمتة (v80)

if [ -z "${GH_TOKEN:-}" ]; then
  echo "✗ GH_TOKEN غير مضبوط. مثال:" >&2
  echo "  GH_TOKEN=ghp_xxx bash رفع-إلى-جيت-هب.sh" >&2
  exit 1
fi

cd "$(dirname "$0")"

HEAD_SHA="$(git rev-parse --short HEAD)"
echo "• الالتزام المحلي: $HEAD_SHA"
if [ "$HEAD_SHA" != "$EXPECTED" ]; then
  echo "⚠ تنبيه: الالتزام الحالي ليس $EXPECTED — تأكد أنك ترفع النسخة الصحيحة." >&2
fi

echo "• رفع $BRANCH إلى $REPO …"
git push "https://x-access-token:${GH_TOKEN}@github.com/${REPO}.git" "HEAD:${BRANCH}"

echo "• مسح بيانات الاعتماد المؤقتة من إعدادات git المحلية …"
git remote set-url origin "https://github.com/${REPO}.git"

REMOTE_SHA="$(git ls-remote "https://x-access-token:${GH_TOKEN}@github.com/${REPO}.git" "refs/heads/${BRANCH}" | cut -c1-7)"
echo "✓ صار فرع $BRANCH على GitHub عند: $REMOTE_SHA"
echo "✓ Vercel سينشر تلقائيًا خلال دقيقة تقريبًا."
