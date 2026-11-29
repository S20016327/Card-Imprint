/* Vercel serverless — كل طلبات /api/* تُوجَّه إلى هذه الدالة عبر rewrite في vercel.json.
   نعيد استخدام معالج الخادم الكامل من server.js (نفس منطق الأمان والمسارات).
   المسار الأصلي يصل عبر ?__path= ويعيد المعالج بناءه. */
module.exports = require('../server.js');
