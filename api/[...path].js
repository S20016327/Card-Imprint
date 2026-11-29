/* Vercel serverless — كل طلبات /api/* تصل إلى هذه الدالة (catch-all).
   نعيد استخدام معالج الخادم الكامل من server.js (نفس منطق الأمان والمسارات).
   الملفات الثابتة والصفحات تخدمها Vercel أصلًا من جذر المستودع. */
module.exports = require('../server.js');
