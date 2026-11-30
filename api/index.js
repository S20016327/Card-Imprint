/* Vercel serverless — كل طلبات /api/* تُوجَّه إلى هذه الدالة عبر rewrite في vercel.json.
   نعيد استخدام معالج الخادم الكامل من server.js (نفس منطق الأمان والمسارات).
   المسار الأصلي يصل عبر ?__path= ويعيد المعالج بناءه.
   bodyParser: false — نقرأ الجسم الخام بأنفسنا، وهو لازم للتحقق من توقيع HMAC لويبهوك الكاشير
   (إعادة تحليل الجسم ثم تسلسله تُفسد التوقيع). readBody/readRawBody يتعاملان مع الدفق. */
const handler = require('../server.js');
module.exports = handler;
module.exports.config = { api: { bodyParser: false } };
