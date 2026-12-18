# bein cash

منصة مكافآت كاملة باسم **bein cash**: واجهة عصرية + خادم Node.js حقيقي + قاعدة بيانات SQLite، مع حسابات، أرصدة، عروض، إحالات، طلبات سحب، ولوحة تحكم إدارية.

## ما تم تنفيذه

- **Backend حقيقي** (Node.js بدون أي حزم خارجية) في مجلد `server/`:
  - مصادقة بالتسجيل/الدخول/الخروج مع تشفير كلمات المرور (`scrypt`) وجلسات آمنة عبر Cookie (`HttpOnly` + `SameSite`).
  - قاعدة بيانات SQLite (مدمجة في Node.js عبر `node:sqlite`) تشمل: المستخدمين، الأرصدة، الجلسات، العروض، إكمال العروض، طلبات السحب، المعاملات، عمولات الإحالة، تذاكر الدعم، وسجل التدقيق.
  - أرصدة لكل مستخدم: متاح، معلّق (Holding)، مدى الحياة، وعمولات الإحالة.
  - طلبات سحب حقيقية مع خصم فوري من الرصيد المتاح، حد أدنى للسحب، ومنع طلبين متزامنين.
  - لوحة إدارة لمراجعة السحب (موافقة / دفع / رفض مع استرجاع الرصيد)، مراجعة إكمال العروض (اعتماد يضيف الرصيد + عمولة 5% للمُحيل)، إدارة المستخدمين والعروض وتذاكر الدعم.
  - حماية أساسية: ترويسات أمان + CSP، حماية CSRF عبر فحص Origin، تحديد معدل الطلبات، منع الوصول لملفات الخادم والقاعدة.
- **ربط كل الواجهات بالـ API** مع بقاء وضع معاينة (Preview) يعمل على GitHub Pages بدون خادم.
- صفحات جديدة: `transactions/`، `leaderboard/`، `support/`، بالإضافة إلى `admin.html` الكاملة، وتحديث `dashboard` و`offers` و`offerwalls` و`cashout` و`referrals` و`rewards` و`profile` و`settings` و`login` و`register`.

## التشغيل المحلي

المتطلب الوحيد: **Node.js 24 أو أحدث** (يحتاج `node:sqlite`).

```powershell
cd "C:\Users\ahmed\Documents\Default Project\bein-cash"
node server/src/server.js
```

ثم افتح: http://localhost:3000

- أنشئ حسابًا جديدًا من صفحة **Create account**، أو استخدم حساب المدير الافتراضي:
  - البريد: `admin@beincash.local`
  - كلمة المرور: `Admin#12345`
- **غيّر بيانات المدير فورًا** عبر نسخ `server/.env.example` إلى `server/.env` وتعديل `ADMIN_EMAIL` و`ADMIN_PASSWORD` قبل أول تشغيل (تُنشأ بيانات المدير عند أول تشغيل فقط).
- لوحة الإدارة: http://localhost:3000/admin.html

### متغيرات البيئة

| المتغير | الوصف | الافتراضي |
| --- | --- | --- |
| `PORT` | منفذ الخادم | `3000` |
| `HOST` | عنوان الاستماع | `0.0.0.0` |
| `NODE_ENV` | `production` لتفعيل Cookie آمن | `development` |
| `DB_PATH` | مسار ملف SQLite | `server/data/bein-cash.db` |
| `ADMIN_EMAIL` | بريد المدير عند أول تشغيل | `admin@beincash.local` |
| `ADMIN_PASSWORD` | كلمة مرور المدير عند أول تشغيل | `Admin#12345` |

## النشر

> GitHub Pages يستضيف الملفات الثابتة فقط ولا يشغّل Node.js. لذلك:
> - **GitHub Pages** = واجهة للمعاينة (تعمل تلقائيًا في وضع Preview).
> - **الخادم (Render / Railway / VPS / Docker)** = الموقع الكامل مع الحسابات والسحب الحقيقي.

### Docker

```bash
docker build -t bein-cash .
docker run -d -p 3000:3000 -e ADMIN_PASSWORD="غيّرها" -v bein-cash-data:/var/data -e DB_PATH=/var/data/bein-cash.db --name bein-cash bein-cash
```

### Render

المستودع يحتوي على `render.yaml` جاهز (Web Service + قرص دائم للقاعدة). بعد ربط المستودع بـ Render:
1. اضبط `ADMIN_PASSWORD` من لوحة Render.
2. تأكد أن القرص مثبت على `/var/data` ومتغير `DB_PATH=/var/data/bein-cash.db`.
3. افتح رابط الخدمة — سيقدّم الموقع والـ API من نفس النطاق.

### VPS

```bash
NODE_ENV=production ADMIN_PASSWORD="..." node server/src/server.js
```
ضع Nginx/Caddy أمامه مع HTTPS.

## ملاحظات مهمة قبل الإنتاج

- **المدفوعات الفعلية**: لوحة الإدارة تسجّل الموافقة والدفع، لكن تحويل الأموال (PayPal/Bitcoin/بنك) يتم يدويًا أو بربط API مزوّد الدفع لاحقًا. لا يوجد مزوّد دفع مربوط تلقائيًا.
- **مزوّدات العروض**: العروض الحالية بيانات أولية في قاعدة البيانات. لربط حوائط عروض حقيقية (AdGate/BitLabs/OfferToro...) اربط الـ postback الخاص بكل مزوّد بنقطة النهاية المناسبة ثم اعتمد الإكمال.
- **الاستعادة / 2FA / حذف الحساب**: غير مفعّلة بعد (تظهر كإشعارات أو توجيه للدعم).

## روابط GitHub Pages (وضع المعاينة)

- https://asamy1020-cmyk.github.io/bein-cash/
- https://asamy1020-cmyk.github.io/bein-cash/dashboard.html
- https://asamy1020-cmyk.github.io/bein-cash/cashout/
- https://asamy1020-cmyk.github.io/bein-cash/earn/offerwalls/
- https://asamy1020-cmyk.github.io/bein-cash/earn/offers/
- https://asamy1020-cmyk.github.io/bein-cash/referrals/
- https://asamy1020-cmyk.github.io/bein-cash/rewards/
- https://asamy1020-cmyk.github.io/bein-cash/transactions/
- https://asamy1020-cmyk.github.io/bein-cash/leaderboard/
- https://asamy1020-cmyk.github.io/bein-cash/support/
- https://asamy1020-cmyk.github.io/bein-cash/profile/
- https://asamy1020-cmyk.github.io/bein-cash/settings/
- https://asamy1020-cmyk.github.io/bein-cash/register/
- https://asamy1020-cmyk.github.io/bein-cash/login/
- https://asamy1020-cmyk.github.io/bein-cash/admin.html
