# خطة تجهيز ونشر ERU Hub — مراجعة 19 ديسمبر 2026

## 1. الوضع الحالي المؤكد

### Production
- الواجهة الحالية منشورة على GitHub Pages من المستودع `abdallah1959/eru-hub`، والرابط الأساسي المستخدم في إعدادات Worker هو `https://abdallah1959.github.io/eru-hub/`.
- ملف `voice-config.js` في `main` يوجّه الواجهة إلى Worker الإنتاجي `eru-student-hub-api`.
- Worker الإنتاجي مربوط بقاعدة D1 الإنتاجية `eru-voice`. فحص القراءة فقط أظهر 23 جدولًا أساسيًا، ولا توجد به جداول الـ21 التي يضيفها `schema-upgrade.sql`.
- حساب Owner الإنتاجي موجود ويطابق إعداد `OWNER_EMAIL`. لا تخلط بينه وبين حساب Owner التجريبي في Staging.
- إعدادات الإنتاج الحالية تشمل Google وGitHub OAuth، والبريد عبر GAS، وTurnstile، وWeb Push. لا توجد بيانات اعتماد Facebook OAuth؛ لذلك يجب أن يظل زر Facebook غير متاح حتى إعداد Meta App والـcallback والـsecrets.
- Worker الإنتاجي الحالي لا يحتوي على ميزات Hardening الجديدة (DM وTrusted Devices وSentinel وغيرها). لا تُعلن هذه الميزات كمتاحة قبل نشر النسخة الجديدة.

### Staging
- Cloudflare Pages project: `eru-hub-staging-qa`.
- رابط الواجهة: `https://eru-hub-staging-qa.pages.dev`.
- المشروع مضبوط على الفرع `feature/staging-frontend` كـproduction branch داخل مشروع Staging فقط. هذا لا يجعله Production الحقيقي.
- ملف `voice-config.js` في هذا الفرع يوجّه إلى Worker Staging، وليس Worker الإنتاج.
- Worker Staging مربوط بقاعدة `eru-voice-staging-qa` فقط. فحص القراءة أكد وجود 44 جدولًا إجمالًا، وكل جداول الـ21 الجديدة موجودة، ونتيجة `PRAGMA foreign_key_check` فارغة.
- يوجد حساب Owner تجريبي وحساب Admin تجريبي منفصلان. لا توجد بلاغات DM محفوظة حاليًا، ولذلك اختبار صلاحيات البلاغات الآلي لم يُشغّل بعد.

### GitHub
- PR #2: `feature/platform-hardening` إلى `main`، ما زال Draft ومفتوحًا.
- PR #3: `feature/apps-script-mail-staging` إلى `feature/platform-hardening`، ما زال Draft ومفتوحًا. محتواه خاص بترحيل بريد Staging، وليس إعداد بريد Production.
- نجاح GitHub Actions على hardening commit `7fbb140919e851910f183d7f995b70ad35253760` لا يغطي تلقائيًا كل commits الواجهة أو PR #3. يجب إعادة التحقق من أحدث head قبل الدمج.

## 2. قرار الاستضافة

الواجهة الإنتاجية ما زالت على GitHub Pages، بينما مشروع Cloudflare Pages الحالي مخصص لـStaging فقط. قبل الإطلاق يجب اختيار مسار واحد:

1. **الإبقاء على GitHub Pages:** لا نعتمد على ملف `_headers` لتطبيق HTTP security headers هناك. يلزم تقييم طبقة CDN/edge أو آلية استضافة مدعومة لتطبيقها.
2. **إنشاء مشروع Cloudflare Pages مستقل للإنتاج:** يربط بفرع `main` بعد الدمج، مع ضبط الدومين وبيئة الإنتاج والـheaders. لا يُنشأ أو يُربط تلقائيًا قبل موافقة منفصلة.

لا يتم تغيير DNS أو الدومين أو ربط Production Pages ضمن هذه المرحلة.

## 3. ترتيب النشر المقترح

هذا ترتيب تحضيري فقط؛ لا يتم تنفيذ أي خطوة إنتاجية دون موافقة صريحة:

1. تثبيت نطاق الإصدار ومراجعة PR #2، والتأكد أن نسخة Worker والواجهة متطابقتان في عقود API والميزات.
2. حسم استضافة الواجهة الإنتاجية وإعداد Security Headers، مع مراجعة CSP بحيث لا يعطل السكربتات الحالية أو Turnstile أو OAuth.
3. إعداد قائمة Production bindings المطلوبة ومقارنتها بالإعدادات الحالية. لا تُنسخ أسرار Staging إلى Production.
4. أخذ D1 backup قابل للاستعادة وتسجيل bookmark/نسخة ما قبل التغيير، ثم مراجعة SQL migration على نسخة مستعادة.
5. تطبيق migration على Production مرة واحدة فقط بعد الموافقة، ثم فحص الجداول والـindexes وForeign Keys.
6. نشر Worker المتوافق مع المخطط الجديد، مع التأكد أن DB binding ما زال يشير إلى Production D1.
7. نشر الواجهة التي تتصل بعنوان Worker الإنتاجي، لا Staging Worker.
8. مراجعة سجلات النشر ومراقبة الأخطاء والقدرة على الرجوع إلى Worker السابق.

## 4. خطة الرجوع

- قبل migration: الرجوع يكون بإلغاء النشر الجديد وإبقاء النسخة السابقة.
- بعد migration: لا نحذف الجداول الجديدة عشوائيًا ولا نشغّل SQL عكسيًا غير مراجع. نرجع Worker والواجهة إلى الإصدارات السابقة مع إبقاء الجداول الإضافية ما دامت متوافقة.
- استعادة نسخة D1 الاحتياطية قرار استرجاع بيانات منفصل وقد يفقد بيانات كُتبت بعد النسخة؛ لا يتم إلا بعد تحديد نقطة الاستعادة وموافقة صاحب المشروع.
- نسجل deployment IDs وcommit SHAs ووقت النشر قبل أي تغيير.

## 5. عناصر مؤجلة لما بعد الإطلاق حسب قرار صاحب المشروع

- اختبارات قبول التفاعل التي تتطلب دخول المستخدم أو استخدام حسابات متعددة.
- اختبار الصلاحيات الفعلي Owner/Admin وخصوصية بلاغات DM وSentinel.
- اختبار Facebook OAuth بعد تهيئة Meta App.
- التحقق اليدوي من تدفق OTP والبريد على أجهزة وحسابات اختبار.

هذه العناصر مؤجلة وليست ناجحة أو معتمدة. يجب عدم وضع علامة Passed عليها في تقرير الإطلاق.

## 6. حدود العمل

- لا نشر Worker أو Pages Production.
- لا تعديل Secrets أو bindings الإنتاج.
- لا migration أو كتابة على Production D1.
- لا تغيير DNS أو domains.
- لا دمج PRs أو إغلاقها.
- أي خطوة من هذه تحتاج موافقة صريحة منفصلة.
