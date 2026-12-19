# ERU Hub v3 — Platform hardening plan

This branch is an additive foundation for the requested platform upgrade. It is not a claim that all eight feature groups are already implemented.

## Baseline audit (18 Dec 2026)

- The live D1 database already contains `users`, `sessions`, `otps`, `identities`, `bans`, `messages`, `reports`, `announcements`, `push_subs`, `push_jobs`, `drive_files`, `drive_folders`, `audit`, and the exam settings table.
- The current registration handler inserts into `users` before email delivery and OTP verification. This must be replaced with a pending-registration flow.
- The current OAuth providers are Google and GitHub. Facebook requires a separate Meta app, callback URL registration, and server-side credentials; never put the client secret in frontend code.
- Current sessions are 45-day bearer tokens stored as hashes in D1. There is no trusted-device verification flow yet.
- Current Drive integration uses a service account with `drive.readonly` and a Changes API cursor polled by Cron. This cannot support upload, folder creation, rename, move, or delete.
- The Worker still exposes a generic `/api/hooks/drive` hook and admin status labels it as an Instinct webhook. Remove both if external hook ingestion is no longer required.
- Push delivery already has a durable `push_jobs` table and optional Cloudflare Queue. Chunk processing currently sends sequentially; use bounded concurrency and retain queue retries rather than fire-and-forget fan-out.
- The site is published on GitHub Pages. A repository `_headers` file will not automatically configure response headers on GitHub Pages. CSP/security headers need a supported edge/CDN configuration or a hosting migration; meta CSP is only a partial fallback.
- Existing `bans` stores device/IP hashes only. It is not a reliable hardware-ban system and does not represent email or university-ID bans.
- Existing wall attachments, DM conversations, per-user notification history, privacy settings, appeals, and security-event tables are not present in D1.

## Security decisions

1. Do not fingerprint hardware or treat IP as a person identifier. Use a random, revocable trusted-device credential plus risk signals (IP/ASN changes, UA changes, rate limits, Turnstile) and email verification. Hash credentials at rest.
2. Do not permanently ban automatically from a single heuristic or honeypot hit. Record events, rate-limit, challenge, revoke the affected session when confidence is high, and require admin review for account/device bans.
3. Never log passwords, OTPs, OAuth tokens, session tokens, raw private-message payloads, or full request bodies. Security alerts go to the owner role only.
4. A DM report should disclose the review scope before submission and store a bounded conversation excerpt only after explicit confirmation. Unreported conversations remain private.
5. Use server-side authorization for every admin, privacy, file, and DM operation. Client-side hiding is not access control.
6. Use content-type allowlists plus magic-byte inspection, size limits, image re-encoding, malware scanning where available, and private object storage for uploads. Never serve uploaded HTML/SVG as active same-origin content.
7. For notification reliability, persist the in-app notification first; push is a best-effort wake-up channel with retries and stale-subscription cleanup.

## Delivery phases

### Phase 0 — Safe foundation
- Back up D1 and apply `schema-upgrade.sql` once.
- Keep existing data and endpoints working.
- Add tests/migrations before wiring any new feature to the schema.

### Phase 1 — Authentication and privacy
- Pending registration + OTP transaction; failed email must not create a user.
- Trusted-device challenge and session revocation.
- Facebook OAuth after Meta app credentials and callback registration are configured.
- Separate HTML email templates for verification, password reset, new-device alert, and appeal decisions.
- Profile privacy, university-ID visibility, and DM policy enforced in the Worker.

### Phase 2 — Messaging and uploads
- DM request/accept/reject/block state machine.
- Per-message expiry starts on acceptance for request-held messages.
- Delivery/read receipts with server-side transitions.
- Upload pipeline using private object storage, byte sniffing, re-encoding and size limits.
- Explicit DM report consent and bounded report snapshots.

### Phase 3 — Drive and announcements
- Remove the unused external hook and its admin UI status.
- Upgrade service-account scopes only after confirming the Drive folder sharing and least-privilege needs.
- Admin Drive API operations with audit records and confirmation for destructive actions.
- Drive Changes API polling remains the reliable baseline; push notifications/watch can reduce latency but require channel renewal and a fallback poll.
- Persist per-user notifications before queueing Push.

### Phase 4 — Security operations and release
- Owner-only security event center, appeals, account/device revocation, and risk-based throttling.
- Edge security headers/CSP, CSRF review, input/output encoding, OAuth state/PKCE where supported, and endpoint authorization tests.
- Test migration on a copy of D1, then staging Worker, then production with rollback plan.

## Important deployment note — updated 19 Dec 2026

This branch contains the additive D1 schema, an integrated Worker source snapshot, and the corresponding frontend/API changes for the hardening features described below. These are branch changes, not proof that the features are live in Production.

- The migration tables are present only in the isolated Staging D1 database; none of the 21 migration tables is present in Production D1.
- The hardening Worker and frontend changes have not been deployed to Production. The deployed Production Worker remains on the baseline implementation.
- Production data and settings were inspected read-only during the latest review. No Production D1 writes, migrations, Worker deployments, secret changes, or frontend publication were performed.
- Before Production rollout, take and verify a restorable D1 backup, review the additive migration against the live schema, and coordinate the migration, Worker version, frontend hosting, and provider configuration.
- Facebook OAuth remains disabled until the Meta app credentials and callback are configured. Manual runtime acceptance remains unverified and must not be described as passed.

The migration is intentionally additive, but it must still be applied only after backup and a reviewed rollout plan.

## تحديث التنفيذ — 18 ديسمبر 2026

### المرحلة الأولى: التسجيل والتحقق من البريد
- أُعدّ Patch لمعالجة التسجيل باستخدام `pending_registrations` بدل إنشاء صف في `users` قبل التحقق.
- إرسال OTP أصبح شرطًا سابقًا لحفظ طلب التسجيل المعلّق؛ وفي حالة فشل البريد يُحذف OTP الذي لم يتم تسليمه.
- إنشاء الحساب النهائي وربطه بالـ OTP يتم داخل D1 batch، مع claim أحادي الاستخدام لمنع اعتماد نفس الكود بالتزامن مرتين.
- إعادة إرسال الكود تدعم طلبات التسجيل المعلّقة، مع الحفاظ على مسار التحقق للحسابات القديمة غير المتحققة.
- أُضيف اختبار SQL محلي أساسي واختبار JavaScript syntax لنسخة Worker المحلية؛ هذه اختبارات دخانية وليست اختبار تكامل على D1.

**الحالة:** التعديل محفوظ كـ patch في `worker/registration-hardening.patch.js` ولم يُدمج بعد في Worker الإنتاج. يعتمد على تطبيق `schema-upgrade.sql` أولًا على قاعدة اختبار. لم يتم تعديل قاعدة الإنتاج أو نشر Worker في هذه المرحلة.

### ما يلزم قبل النشر
1. إنشاء نسخة اختبار من D1 وتطبيق migration عليها.
2. اختبار التسجيل، فشل البريد، إعادة الإرسال، OTP منتهي الصلاحية، الكود الخاطئ، والتحقق المتزامن.
3. اختبار تسجيل الدخول والحسابات القديمة وOAuth قبل أي نشر.
4. أخذ نسخة احتياطية من قاعدة الإنتاج ثم اعتماد migration ونشر Worker بموافقة صريحة.

### المرحلة الأولى — الجزء الثاني: الأجهزة الموثوقة

- أُضيف Patch لتحدي بريد إلكتروني قبل إنشاء أي Session عند تسجيل الدخول من متصفح غير موثوق.
- الجهاز الموثوق يحصل على credential عشوائي من الخادم؛ المخزن في D1 هو SHA-256 hash فقط، والـ credential نفسه لا يُعاد إرساله في استجابات قائمة الأجهزة.
- مدة الثقة 90 يومًا، مع إعادة التحقق إذا تغير User-Agent المسجل. تغيّر المتصفح أو تحديثه قد يطلب تحققًا جديدًا؛ عنوان IP لا يُستخدم وحده كهوية ثابتة بسبب تغيّر الشبكات.
- تم شمول تسجيل الدخول بكلمة المرور وتبادل OAuth في التصميم، وإضافة واجهة تحقق عربية/إنجليزية مع إعادة إرسال الرمز.
- أُضيفت واجهة إدارة الأجهزة في صفحة الحساب لإظهار آخر نشاط وإلغاء الثقة.
- أُضيف جدول `session_device_links` لربط الجلسات بالأجهزة؛ إلغاء جهاز يلغي جلساته النشطة فقط، وميزة تسجيل الخروج من كل الأجهزة تلغي الثقة والجلسات كلها.
- التحدي صالح 10 دقائق، ورمز البريد محدود المحاولات ومعدل الإرسال. لا تُنشأ جلسة عند بدء التحدي.

**الحالة:** التعديلات محفوظة كـ patches وتعديلات واجهة على الفرع. لم يتم دمجها في Worker الإنتاج أو نشرها. لم تُطبّق Migration على أي قاعدة إنتاج. فحص JavaScript المتاح محليًا لنسخة Worker الأساسية نجح، وتم التحقق محليًا من DDL الخاص بربط الجلسات والأجهزة فقط؛ لا ندّعي اكتمال اختبار التكامل أو اختبار المتصفح.

**نقاط اختبار إلزامية قبل النشر:** جهاز جديد، جهاز موثوق، User-Agent مختلف، OTP خاطئ/منتهي، إعادة الإرسال، محاولتا تحقق متزامنتان، إلغاء جهاز آخر، إلغاء الجهاز الحالي، logout-all، وتسجيل الدخول عبر Google/GitHub.



### المرحلة الرابعة — Security Sentinel (Patch أولي)

- أُضيف `worker/security-sentinel.patch.js` كمرجع دمج مبدئي لتسجيل أحداث أمنية محددة: فشل الدخول، حدود المحاولات، تحدي جهاز جديد، فشل تحقق الجهاز، رفض الصلاحيات، ورفض CSRF/الرفع عند ربط نقاط القرار.
- التخزين يعتمد على HMAC لعناوين IP وUser-Agent ولا يحفظ القيم الخام. كما أن مسار الطلب فقط يُسجّل بدون Query String.
- تفاصيل الحدث تمر عبر قائمة سماح صغيرة؛ لا يتم تخزين Request Body أو كلمات المرور أو OTP أو Tokens أو محتوى المحادثات.
- أُضيفت واجهتا API مقترحتان للمالك فقط: قراءة الأحداث والإحصائيات، وتعليم الحدث كمراجع. التحقق من صلاحية المالك يتم داخل Worker وليس بمجرد إخفاء لوحة التحكم.
- تكرار الحدث المطابق خلال 30 ثانية يتم تجميعه لتقليل ضوضاء السجل وضغط الكتابة.

**الحالة المحدّثة:** تم الوصول إلى مصدر Worker المنشور على Cloudflare ونسخه إلى `worker/index.js` بصيغة JavaScript نظيفة (من دون غلاف multipart). تم دمج helpers الخاصة بـ Sentinel ومساري قراءة الأحداث ومراجعتها داخل نسخة الفرع، مع تسجيل فشل تسجيل الدخول، وحدود محاولات الدخول/OTP، وفشل CAPTCHA، ورفض صلاحيات الإدارة. كما تم حذف مسار Webhook القديم الخاص بـ Instinct وإزالة فحصه من حالة الإدارة. ما زالت هذه التعديلات على فرع التطوير فقط؛ لم تُطبّق Migration على D1 ولم يتم النشر أو اختبار التشغيل على staging.

**قبل الدمج:** مطابقة أسماء دوال المصادقة/الاستجابة في Worker الفعلي، اختبار صلاحية owner مع حسابات حقيقية في staging، مراجعة استعلام التصفية والترقيم، إضافة استدعاءات telemetry إلى نقاط القرار الصحيحة، ثم بناء لوحة الإدارة واختبار أن الطالب/المشرف لا يستطيعان قراءة سجل المالك.


### تحديث واجهة Security Sentinel

- أُضيف تبويب «مركز الأمان» إلى `admin.html` ويظهر فقط عندما تكون رتبة الحساب `owner`.
- الواجهة تعرض إحصائيات آخر 7 أيام، وتصفية حسب مستوى الخطورة، والأحداث مع الوقت والمسار والمنطقة التقريبية، وتسمح بتعليم الحدث كمُراجع.
- الواجهة لا تعرض IP hash أو UA hash ولا أي بيانات اعتماد. مع ذلك، إخفاء التبويب ليس حماية كافية؛ API المالك في Worker هو حد الصلاحية الأساسي.
- تم فحص Syntax لسكريبتات `admin.html` وملف Sentinel patch بنجاح باستخدام محلل JavaScript (compile-only)، وليس اختبار تشغيل داخل المتصفح.

**الحالة الحالية:** الواجهة والـ patch محفوظان على الفرع. لم يتم توصيل Worker الفعلي، ولم يتم اختبار API أو D1 أو صلاحيات المالك على staging، ولم يتم النشر.


### مراجعة فعلية لدمج Security Sentinel — 18 ديسمبر 2026

تمت مراجعة نسخة `worker/index.js` المحفوظة على فرع التطوير ومقارنتها بمخطط D1 وواجهة الإدارة:

- مسارا `POST /api/admin/security/events` و`POST /api/admin/security/review` موجودان في جدول التوجيه الفعلي.
- القراءة والمراجعة محميتان داخل Worker بشرط `role === 'owner'`؛ إخفاء التبويب في الواجهة طبقة إضافية فقط.
- واجهة الإدارة تستخدم نفس المسارين، وتعرض التبويب للمالك فقط.
- نقاط التسجيل الموجودة حاليًا تشمل فشل تسجيل الدخول، تجاوز حدود الدخول/OTP، فشل Turnstile، ورفض صلاحيات الإدارة. الأنواع الأخرى في قائمة السماح ليست كلها موصولة بعد بنقاط التنفيذ.
- تم فحص صياغة ملف Worker بعد التعديل باستخدام محلل JavaScript بنجاح. هذا فحص Syntax فقط، وليس تشغيلًا على Cloudflare أو اختبارًا لقاعدة D1.
- تم تحسين تجميع الأحداث المتكررة ليشمل هوية الحساب إن كانت معروفة، حتى لا يؤدي اشتراك أكثر من حساب في عنوان IP واحد إلى إسقاط أحداث حساب آخر.

**المتبقي قبل اعتبار المرحلة مكتملة:** تطبيق Migration على قاعدة اختبار، اختبار API بحساب owner وحساب admin وحساب طالب، اختبار مراجعة الحدث والتصفية، إضافة التسجيل لنقاط OTP والجهاز/الرفع/CSRF بعد دمج تلك الميزات فعليًا، ثم اختبار Worker على staging. لا يوجد نشر إنتاج أو تغيير في قاعدة الإنتاج.


### المرحلة الأولى — دمج التسجيل الآمن في Worker الفعلي

- تم دمج منطق `pending_registrations` في `worker/index.js` بدل بقائه في ملف Patch فقط.
- طلب التسجيل يرسل رمز التحقق أولًا، ثم يحفظ بيانات التسجيل المعلّقة؛ لا يتم إنشاء أو تعديل حساب المستخدم النهائي قبل نجاح التحقق.
- فشل إرسال البريد يحذف رمز OTP الذي لم يتم تسليمه. وعند التحقق، يتم اعتماد الرمز لمرة واحدة وربط إنشاء/تحديث المستخدم واستهلاك الرمز داخل D1 batch.
- مسار إعادة الإرسال يدعم طلب التسجيل المعلّق، مع الإبقاء على التوافق مع الحسابات القديمة غير المتحققة.
- تم فحص Syntax لملف Worker بعد الدمج بنجاح.

**ما لم يتم بعد:** لم تُطبّق Migration على قاعدة D1 اختبارية، ولم يتم اختبار حالات التسجيل والبريد وOTP بالتشغيل الفعلي. لذلك الدمج محفوظ على فرع التطوير فقط ولا يعني أن التسجيل الجديد أصبح منشورًا أو جاهزًا للإنتاج.

### المرحلة الثانية — دمج الأجهزة الموثوقة في Worker الفعلي

تم دمج مسارات الأجهزة الموثوقة داخل `worker/index.js` على فرع التطوير:

- تسجيل الدخول بكلمة المرور وGoogle/GitHub يمرّان بنفس سياسة الجهاز الموثوق بعد تحديد الحساب.
- الجهاز غير المعروف لا يحصل على Session مباشرة؛ ينشأ تحدٍ مرتبط بالحساب والجهاز، ويُرسل OTP إلى البريد المسجل.
- بعد نجاح OTP فقط، يُنشأ سجل الجهاز ويصدر Session، ويُعاد Credential عشوائي للمتصفح. قاعدة البيانات تحتفظ بهاش الـ Credential فقط.
- الثقة صالحة لمدة 90 يومًا. تغيّر User-Agent يطلب تحققًا جديدًا، بينما تغيّر IP وحده لا يسقط الثقة.
- إضافة واجهات عرض الأجهزة وإلغاء جهاز محدد، مع حذف الجلسات المرتبطة بالجهاز الملغى.
- «تسجيل الخروج من كل الأجهزة» يحذف جلسات الحساب ويلغي الأجهزة الموثوقة.
- إعادة إرسال OTP تمدد صلاحية التحدي المحدد فقط، ولا تؤثر على تحديات أخرى للحساب.
- أضيفت أحداث Sentinel لتحديات الأجهزة ومحاولات التحقق الفاشلة، دون تسجيل OTP أو Tokens أو IP/User-Agent الخام.
- تمت مطابقة أسماء المسارات مع واجهة `account.html` و`me.html`؛ الواجهة ترسل Credential مع تسجيل الدخول العادي وOAuth، ولا تحفظه إلا بعد نجاح التحقق.

**التحقق المنفذ:** فحص Syntax لملف Worker بعد الدمج بنجاح، وفحص وجود الدوال والمسارات ومطابقة أسماء واجهة الدخول وإدارة الأجهزة مع الـ API.

**حدود التحقق:** لم يتم تشغيل التدفق على D1، ولم تُختبر رسائل البريد أو OAuth أو إلغاء الجلسات على staging. لم تُطبّق Migration، ولم يتم نشر Worker أو تحديث الإنتاج. يجب اختبار وجود وفهرسة `sessions.token_hash` قبل تطبيق قيد المفتاح الأجنبي الخاص بـ `session_device_links`.

### المرحلة الثالثة — الرسائل الخاصة وإعدادات الخصوصية (تنفيذ على فرع التطوير)

تم بناء طبقة أولى للرسائل الخاصة داخل Worker وواجهة مستقلة chat.html:

- طلب مراسلة باسم المستخدم مع رسالة افتتاحية محدودة، ومنع إنشاء محادثة مع النفس أو مستخدم غير موجود.
- احترام سياسة المستلم: الجميع (قبول تلقائي)، الطلبات (قبول يدوي)، أو مغلق.
- قبول/رفض الطلب، مع منع المحادثات المكررة النشطة بين نفس الحسابين بقيد فريد على الزوج المرتب من معرفي المستخدمين.
- لا يمكن قراءة الرسائل أو إرسالها إلا لعضوي المحادثة بعد قبولها. حظر أي طرف يمنع التواصل ويغلق المحادثة النشطة.
- مدة المحادثة 24 ساعة من وقت القبول؛ الرسائل تُخفى بعد انتهاء المدة، ويغلق Worker المحادثات المنتهية ويحذف محتوى الرسائل المنتهي دوريًا مع إبقاء بلاغات المستخدمين التي تم إنشاؤها صراحة.
- علامات القراءة، تفاعلات محددة، إشعارات دائمة عامة بلا معاينة لنص الرسالة، ومعدل إرسال/طلبات/بلاغات محدود.
- البلاغ فقط هو الذي ينشئ Snapshot: آخر 10 رسائل كحد أقصى، وبحد أقصى 300 حرف لكل رسالة. القراءة الإدارية للبلاغات محمية بصلاحية الإدارة، ولا توجد واجهة إدارية عامة تعرض المحادثات الخاصة.
- إعدادات الخصوصية تتيح إخفاء الملف الشخصي، وإظهار رقم الجامعة اختياريًا، والتحكم في استقبال الرسائل. تم ربط إخفاء الملف وإظهار رقم الجامعة بمسار بطاقة المستخدم العامة.
- أضيفت واجهة الخصوصية إلى me.html، ورابط الرسائل الخاصة، وصفحة محادثات جديدة chat.html.

التحقق المنفذ: فحص Syntax لملفات Worker وواجهات الحساب والمحادثة، ومطابقة أسماء المسارات مع استدعاءات الواجهة. لم تُختبر الاستعلامات على D1 حقيقي أو إرسال الإشعارات أو سلوك الجلسات على staging.

المتبقي قبل النشر: تطبيق Migration على قاعدة اختبار بعد مطابقة المخطط الأساسي، واختبار كل حالات الطلب/القبول/الرفض/الحظر/انتهاء الـ24 ساعة والبلاغات بحسابين تجريبيين، ثم اختبار تحميل الصفحة والمحادثات على staging. المرفقات غير مفعّلة بعد؛ لن يتم إظهار خيار رفع ملفات قبل تجهيز تسليم خاص وآمن لملفات R2 والتحقق من فحصها. لا يوجد نشر Worker أو تطبيق Migration أو تعديل لبيانات الإنتاج.


تحديث لاحق: تمت إضافة API لسجل الإشعارات وقراءة إشعار واحد أو تحديد الكل كمقروء، وربط الإشعارات الشخصية بجرس التنبيهات في الشريط العلوي. كما أصبح الملف الخاص يخفي هوية صاحبه في منشوراته العامة وبطاقات الاقتباس، مع استمرار ظهور المنشور نفسه؛ وتظل هوية صاحب الحساب ظاهرة له وللإدارة.


تمت مراجعة بنية D1 الحالية بقراءة فقط: الجداول الأساسية الحالية موجودة، وعمود sessions.token_hash معرف كمفتاح أساسي؛ لذلك شكل المفتاح الأجنبي في session_device_links متوافق مع تعريف الجدول الحالي. لم يتم تنفيذ أي كتابة أو Migration. ما زال اختبار Migration كاملًا على قاعدة staging مطلوبة قبل أي نشر.


كما أُضيف تبويب إداري مستقل لبلاغات الرسائل الخاصة: لا يظهر فيه محتوى أي محادثة إلا بعد بلاغ صريح، ويمكن للإدارة فتح اللقطة المحدودة وتغيير حالة البلاغ مع تسجيل إجراء المراجعة في سجل التدقيق. تمت إضافة تفضيل إشعارات الرسائل الخاصة ضمن إعدادات إشعارات المتصفح.


### مراجعة إيقاف الحساب والتظلمات

تمت إضافة مسار طلب مراجعة إيقاف الحساب مع إثبات ملكية البريد برمز OTP، ورسالة استجابة عامة لا تكشف إن كان البريد مرتبطًا بحساب موقوف. يمكن للإدارة استعراض الطلبات واتخاذ قرار موافقة أو رفض مرة واحدة، والموافقة ترفع الإيقاف عن الحساب دون إنشاء جلسة تلقائيًا. القرار يُسجل في Audit.


كما أُضيف تحكم مستقل في تفضيل إشعارات الرسائل الخاصة على مستوى الحساب، بجانب اختيار أنواع إشعارات Push لكل جهاز. عند إيقاف التفضيل العام لا تُنشأ إشعارات خاصة جديدة في السجل ولا تُرسل تنبيهات Push لها. وتم تنظيف رسالة طلب المراسلة غير المقبول عند رفض الطلب أو حظر الطرف الآخر؛ لأن هذه الرسائل لا يبدأ لها عداد الـ24 ساعة إلا بعد القبول.


كما تم تشديد البلاغات: لا يمكن اختيار رسالة منتهية أو محذوفة كرسالة مُبلّغ عنها، ولا تدخل الرسائل المنتهية في لقطة البلاغ حتى لو لم تكن مهمة التنظيف الدورية قد حذفتها بعد.


### نتيجة اختبار D1 التجريبي

- أُنشئت قاعدة مستقلة باسم `eru-voice-staging-qa`، وأُعيد إنشاء هيكل الجداول الأساسي فيها من تعريفات `sqlite_master` فقط؛ لم تُنسخ أي بيانات إنتاج.
- كشف التطبيق الأول خطأ ترتيب في تعريف قيد `CHECK` داخل `dm_conversations`. نُقل القيد إلى نهاية تعريف الأعمدة، ثم نجح تطبيق جميع أوامر الترقية الـ37.
- نجحت إعادة تشغيل ملف الترقية مرة ثانية دون أخطاء، ما يؤكد قابلية إعادة التطبيق على هذه القاعدة التجريبية.
- اختبارات D1 التجريبية رفضت المحادثة المكررة النشطة، وترتيب المستخدمين غير الصحيح، وحالة المحادثة غير المسموحة، والرسالة الأطول من الحد. كما أعاد `pragma_foreign_key_check` نتيجة فارغة.
- اختُبر الحذف المتسلسل للمستخدمين التجريبيين؛ حُذفت بيانات المحادثات والأجهزة المرتبطة، ونُظّف سجل التظلم التجريبي الذي يحتفظ بالمستخدم كـ NULL وفق تصميمه.
- هذه اختبارات مخطط وقواعد بيانات فقط؛ لم يُنشر Worker تجريبي ولم تُختبر بعد تدفقات البريد أو OAuth أو المتصفح.


### عامل اختبار Worker منفصل

- نُشر Worker تجريبي مستقل باسم `eru-student-hub-api-staging-qa` مرتبط حصريًا بقاعدة `eru-voice-staging-qa`، ولا يحتوي أي أسرار أو ربط بقاعدة الإنتاج.
- يحتوي مساري فحص للقراءة فقط: `/health` و`/schema-check`. يعرض الفحص الثاني ملخصًا عدديًا فقط عن وجود الجداول وفحص المفاتيح الأجنبية، دون كشف أسماء الجداول أو بيانات المستخدمين.
- تم التحقق من إعدادات الربط عبر Cloudflare API. لم يكتمل بعد طلب HTTP فعلي للمسارين من متصفح خارجي؛ لذلك لا تُعد هذه الخطوة اختبار تشغيل كاملًا.
