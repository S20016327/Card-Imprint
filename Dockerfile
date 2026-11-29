# بصمة إبداع — صورة حاوية عالمية (Cloud Run / Railway / Fly / أي مستضيف حاويات)
# الخادم عديم الحالة وصفر تبعيات npm ⇒ لا خطوة تثبيت.
FROM node:20-alpine
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080
WORKDIR /app
COPY --chown=node:node . .
USER node
EXPOSE 8080
# Cloud Run يحقن PORT=8080 تلقائيًا؛ الخادم يقرأه من البيئة.
CMD ["node", "server.js"]
