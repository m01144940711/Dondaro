# ربط حساب Google/Gmail بـDONDARO — إعداد محمد (خطوة واحدة)

الكود جاهز على فرع `feat/google-account-link` للمراجعة فقط، من غير دمج أو نشر حي.
لا كلمة سر Gmail عندنا أبدًا: الدخول عبر Google OAuth/OpenID Connect،
ونحفظ فقط هوية Google الفريدة (`sub`) والبريد لربطها بتقدم اللاعب.

## الخطوة الوحيدة المطلوبة من محمد
1. افتح https://console.cloud.google.com/apis/credentials واختر/أنشئ مشروعًا.
2. OAuth consent screen: External، اسم التطبيق DONDARO، وبريدك للدعم.
3. Create Credentials ← OAuth client ID ← Web application.
4. Authorized redirect URIs (بالضبط):
   - `https://dondaro-integration-preview.m01144940711.workers.dev/auth/google/callback`
   - `https://dondaro.m01144940711.workers.dev/auth/google/callback` (للنشر الحي لاحقًا بعد موافقتك)
5. انسخ Client ID وClient Secret وضعهما في Cloudflare Secrets فقط
   (Workers ← dondaro-integration-preview ← Settings ← Variables and Secrets):
   `GOOGLE_CLIENT_ID` و`GOOGLE_CLIENT_SECRET`. لا ترسلهما في الشات أبدًا.

## الأمان المنفذ
- `state` عشوائي مخزن مهشّمًا، صالح 10 دقائق، استعمال واحد، ومربوط بالمتصفح
  الذي بدأ التدفق بكوكي مؤقت HttpOnly/Secure/SameSite=Lax يُحذف عند العودة
  (منع Login CSRF)، مع `nonce` مربوط بالتدفق نفسه.
- تحقق `id_token` عند Google: `aud` و`iss` و`sub` و`exp` و`iat` و`nonce`
  و`email_verified` و`azp` إن وُجد.
- نفس Google لا يرتبط بحسابين، وإعادة ربط حساب مربوط بهوية مختلفة مرفوضة بلا تأكيد.
- جلسة كوكي HttpOnly/Secure/SameSite=Lax صالحة 30 يومًا، وبصمة الجلسة فقط
  في القاعدة. تسجيل الخروج يُبطل كل جلسات اللاعب ويدوّر رمز اللاعب نفسه،
  فلا يعمل الرمز القديم بعده؛ العودة بتسجيل الدخول بـGoogle إن كان مربوطًا
  (الواجهة تحذّر قبل الخروج إن لم يكن مربوطًا). إلغاء الربط من الإعدادات
  دون فقد التقدم.
- جداول `sessions`/`oauth_states` وأعمدة `google_sub`/`google_email` تُنشأ تلقائيًا
  عند أول استعمال (فهرس فريد على `google_sub`)، بتهيئة آمنة عند التزامن
  لكل قاعدة على حدة مع تحقق من اكتمال الأعمدة والفهرس.
