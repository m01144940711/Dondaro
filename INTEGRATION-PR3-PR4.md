# تكامل DONDARO الآمن: PR #4 أولًا ثم افتتاح PR #3

الحالة: فرع تكامل للمراجعة فقط. **لا دمج في `main` ولا نشر حي.**
PR #3 وPR #4 يبقيان مفتوحين دون حذف أو إغلاق، وAFTER-ZERO لم تُلمس.

## الأساس المجمّد
- `main`: `7c9a4b78a0c797cc27bcb98d015149c51505a8c0`
- PR #4 `feat/human-scale-map`: `0bba8af6e270d16ae62307e499c4b78e86ed83f0`
- PR #3 `feat/calm-intro-menu`: `0f957a37f70c4569085a779c486cf9ff9a081b05`

## ما حُفظ من PR #4 أولًا
- `HUMAN_SCALE` المجمّد: مرجع خريطة 1152px، شخص 12×24px،
  `heightRatio=24/1152` (0.020833...) و`widthRatio=12/1152`، بلا سقف بكسل.
- `getHumanDimensions(displayedMapWidth, variant)` واختلاف 85%–115%.
- Bounding Box وارتكاز القدمين وDepth Sorting وأداء الشخصيات واختباراتها.
- دعم `mafia-boss.glb` و`guard-overcoat.glb` و`navy-suit.glb` مع
  fallback معلن إلى `citizen-male.glb`؛ ملفات GLB الواقعية الثلاثة
  غير متوفرة بعد، فلا ادعاء اكتمال الشخصيات الواقعية.

## ما نُقل من PR #3
- CSS وHTML وJS شاشة الافتتاح فقط: سواد بلا أيقونة، فيديو 7.5 ثانية
  (`INTRO_SCENE_MS=7500`)، قائمة بدء/استكمال/إعدادات/صوت/تخطي.
- تحميل حقيقي بأوزان video 50/map 30/icon 10/audio 10؛ الفشل حصته
  صفر ولا يُحسب مكتملًا، مع خطأ وإعادة محاولة، والبدء معطل حتى 100%.
- `handleIntroVideo` ومسار `/video/intro-calm.mp4` مع Range، وETag/version
  خاصان بالتكامل، واختبارات الافتتاح وفشل الموارد.
- إصلاحان مباشران موثقان في خطة التكامل: `object-fit:contain` لصور
  المركبات، وإزالة `47.4` من `STREET_X`.

## ضرورة موثقة: محاذاة مصادر PR #4
واجهة PR #4 المضمّنة على GitHub كانت أحدث من ملفات مصدرها
(`src/vehicles-ui.js` و`src/road-network.json` و`src/vehicle-system.js`):
تشغيل `tools/sync-ui.py` كما هو كان يرجع بصور SVG و68 مقطع طريق
ويكسر 5 اختبارات. لذلك حُدّثت هذه المصادر واختباراتها وأداة استخراج
الطرق إلى الحالة المضمّنة أصلًا في PR #4/PR #3، حتى تكون المزامنة
قابلة للتكرار ولا يضيع عمل سابق. هذا ليس نقلًا لنطاق PR #3 الجانبي
كاملًا؛ هو شرط حفظ PR #4 وتشغيل الاختبارات.

## ما تُرك ولماذا
- لم تُنسخ `src/ui.html` أو `src/worker.js` كاملة من أي فرع فوق الآخر.
- لم يُنقل مقياس PR #3 الأقدم (`getHumanDimensions(mapWidth)`)؛ المعتمد PR #4.
- `INTRO-IMPLEMENTATION.md` و`PR3-REVIEW.md` بقيا في PR #3 ولم يُكررا هنا.
- مشاكل main المنفصلة (8 مدن، CITY_TZ/geolocation، إصدار package،
  نطاق `npm run check`، توثيق قديم) لم تُخلط في هذا التكامل.

## تحقق
- `npm test`: 138 ناجح، 0 فاشل.
- `npm run check`: ناجح (يفحص `src/worker.js` فقط).
- `python3 test/asphalt-visual.py`: ناجح، 61 مقطعًا صالحًا.
- `python3 test/human-scale-visual.py`: ناجح.
- تشغيل `tools/sync-ui.py` مرتين بلا تغيير؛ `src/ui.html` مطابقة
  حرفيًا للواجهة المضمّنة داخل `src/worker.js`.
- فيديو KV وصورتا guard-car/bike-rider تُتحقق عبر معاينة منفصلة
  بلا D1 حتى لا تمس بيانات اللاعبين؛ رابطها في وصف PR.
- الحكم البصري النهائي على هاتف محمد قبل اعتماد الدمج؛ لا تثبيت على هاتفه.
